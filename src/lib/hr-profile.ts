import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import jobDescriptions from '@/data/job-descriptions.json';
import { canAccessAssets, type AccessActor } from '@/lib/access-policy';
import { assetsHeldBy, holds, knownNames } from '@/lib/asset-holders';
import { createRequest, isLifeSafety, patchAsset, usageLimitReached, writeAssetHistory } from '@/lib/asset-ops';
import { queryAll, queryById, upsert } from '@/lib/db';
import { resolveDocScope, type DocScope } from '@/lib/employee-doc-access';
import { canViewEmployeeDoc, docStatus } from '@/lib/employee-docs';
import { resolveHrScope, scopeHrRows, type HrScope } from '@/lib/hr-access';
import { payrollBanks, savePayrollBank, validIban } from '@/lib/hr-payroll-banks';
import { adoptedPayrollIds, payrollProjection } from '@/lib/hr-payroll-store';
import {
  BANK_FIELDS, CHANGE_FIELDS, cleanEmiratesId, completeness, CONTRACTS, GENDERS, LEAVE_TYPES, LETTERS, MARITAL, needsAction, papersOf, PRIVATE_FIELDS, REGISTER_FIELDS, sameName, STATUSES, text, VISAS, WORK_FIELDS, type DetailChange, type Rec,
} from '@/lib/hr-profile-rules';
import { hrVersion, saveHrRecord } from '@/lib/hr-record-store';
import type { JobDocument } from '@/lib/job-description-tree';
import { directReports, recentQuarters, scorecardOf } from '@/lib/kpi-scorecard';
import { dubaiToday, parseData } from '@/lib/marketing-server';
import { cardOf } from '@/lib/my-job';
import { trainingCourses } from '@/lib/training-links';
import { clean, dateField, refuse, type CommandResult, type ProjectCommand } from '@/lib/project-records';

/*
 * The employee profile. The shared `employees` register is readable by every
 * signed-in account, so everything private lives in hr_employee_profiles and
 * hr_employee_records and leaves the server only through this file:
 *   private details   HR and the employee
 *   job, attendance   HR, the employee and their manager
 *   salary and bank   HR, Finance payroll staff and the employee
 *   HR notes          HR only, and never about oneself
 */

const documents = jobDescriptions.documents as unknown as JobDocument[];
const pick = (row: Rec, fields: readonly string[]): Rec => Object.fromEntries(fields.map(field => [field, row[field] ?? '']));

/* ── Who may see what ──────────────────────────────────────────────────── */

export interface ProfileAccess { open: boolean; own: boolean; manage: boolean; private: boolean; work: boolean; pay: boolean; notes: boolean; assets: boolean; bank: boolean }
export interface ProfileReach { hr: boolean; own: string[]; scope: HrScope; docs: DocScope; viewer: AccessActor; can: (id: string) => ProfileAccess }

export async function profileReach(db: SqlJsDatabase, user: AccessActor & { username: string }): Promise<ProfileReach> {
  const actor = { ...user, role: user.role || '', dept: user.dept || '', name: user.name || '' };
  const [scope, docs] = [await resolveHrScope(actor), await resolveDocScope(actor)];
  const own = scope.ownEmpIds.map(String);
  return {
    hr: scope.isHrAdmin, own, scope, docs, viewer: user,
    can: id => {
      const mine = own.includes(id);
      const team = scope.teamEmpIds.map(String).includes(id) || own.includes(text(profileOf(db, id).data.managerId));
      const manage = scope.isHrAdmin;
      return {
        own: mine, manage, private: manage || mine, work: manage || mine || team, pay: scope.isPayrollStaff || mine, notes: manage && !mine,
        assets: canAccessAssets(user), bank: scope.isPayrollStaff && !mine, open: manage || mine || team || scope.isPayrollStaff,
      };
    },
  };
}

/* ── Reading ───────────────────────────────────────────────────────────── */

export function profileOf(db: SqlJsDatabase, id: string): { data: Rec; version: number } {
  const row = db.exec('SELECT data, version FROM hr_employee_profiles WHERE empId = ?', [id])[0]?.values[0];
  return { data: parseData(row?.[0]), version: Number(row?.[1] || 0) };
}

const objectOf = (value: unknown): Rec => value && typeof value === 'object' && !Array.isArray(value) ? value as Rec : {};

const records = (db: SqlJsDatabase, id: string, kind: string): Rec[] =>
  (db.exec('SELECT id, data, createdBy, createdAt FROM hr_employee_records WHERE empId = ? AND kind = ? AND removedAt IS NULL ORDER BY createdAt DESC, rowid DESC', [id, kind])[0]?.values || [])
    .map(([key, data, createdBy, createdAt]) => ({ ...parseData(data), id: key, createdBy, createdAt }));

const CHANGE_OPEN = ['Pending', 'Manager Approved', 'HR Processing'];
/** The changes the employee asked for that HR has not decided. Bank values reach only the people who may see pay. */
function openChanges(db: SqlJsDatabase, id: string, pay: boolean): DetailChange[] {
  const now: Rec = { ...queryById(db, 'employees', id), ...profileOf(db, id).data, ...(pay ? pick(payrollBanks(db).find(row => text(row.empId) === id) as Rec ?? {}, BANK_FIELDS) : {}) };
  return records(db, id, 'change').filter(row => !row.decided && CHANGE_OPEN.includes(text(queryById(db, 'hr_service_requests', text(row.requestId))?.status))).map(row => ({
    id: text(row.id), requestId: text(row.requestId), by: text(row.createdBy), at: text(row.createdAt),
    fields: Object.entries(objectOf(row.changes)).map(([key, value]) => {
      const hidden = BANK_FIELDS.includes(key) && !pay;
      return { key, label: CHANGE_FIELDS[key] || key, was: hidden ? '' : text(now[key]), now: hidden ? 'Seen by payroll staff' : text(value) };
    }),
  }));
}

export const liveDocs = (db: SqlJsDatabase) => queryAll(db, 'employee_documents').filter(row => !row.deletedAt && !['Deleted', 'Replaced'].includes(text(row.status)));
/** `assignedEmp` holds "نعم" (yes) in the imported register, so it never names anyone. */
const holderOf = (asset: Rec) => [asset.custodian, asset.assignedTo].map(text).find(name => name && name !== 'نعم') || '';
const knownAs = (db: SqlJsDatabase, employee: Rec) => knownNames(db).find(person => person.id === text(employee.id))!;

function reportingLine(db: SqlJsDatabase, employee: Rec, profile: Rec) {
  const employees = queryAll(db, 'employees');
  const id = text(employee.id);
  const card = cardOf(employee, documents);
  const accounts = queryAll(db, 'erp_users');
  const address = text(employee.email).toLowerCase();
  const account = address ? accounts.find(row => text(row.email).toLowerCase() === address) : undefined;
  const boss = account?.managerUsername ? text(accounts.find(row => row.username === account.managerUsername)?.email).toLowerCase() : '';
  const manager = employees.find(row => text(profile.managerId) && text(row.id) === text(profile.managerId))
    ?? (card ? employees.find(row => cardOf(row, documents)?.title === card.reportsTo) : undefined)
    ?? (boss ? employees.find(row => text(row.email).toLowerCase() === boss) : undefined);
  const recorded = new Map((db.exec('SELECT empId, data FROM hr_employee_profiles')[0]?.values || []).map(([key, data]) => [String(key), text(parseData(data).managerId)]));
  const byCard = new Set(directReports(employees, employee).map(row => text(row.id)));
  const face = (row: Rec) => ({ id: text(row.id), name: text(row.name), role: text(row.role) });
  return {
    manager: manager && text(manager.id) !== id ? face(manager) : null,
    team: employees.filter(row => text(row.id) !== id && (recorded.get(text(row.id)) ? recorded.get(text(row.id)) === id : byCard.has(text(row.id)))).map(face),
    card: card ? { code: card.code, title: card.title, unit: card.unit, reportsTo: card.reportsTo } : null,
  };
}

export function profileSnapshot(db: SqlJsDatabase, id: string, can: ProfileAccess, reach: ProfileReach): Rec | null {
  const employee = queryById(db, 'employees', id);
  if (!employee) return null;
  const today = dubaiToday();
  const { data: profile, version } = profileOf(db, id);
  const mine = (table: string) => queryAll(db, table).filter(row => text(row.empId) === id);
  const work = <T,>(read: () => T[]): T[] => can.work ? read() : [];
  const adopted = can.pay ? adoptedPayrollIds(db) : new Set<string>();
  const bank = can.pay ? payrollBanks(db).find(row => text(row.empId) === id) : undefined;
  const files = can.work || can.pay ? liveDocs(db).filter(row => text(row.empId) === id && canViewEmployeeDoc(reach.viewer as never, {
    empId: id, empEmail: text(employee.email), empDept: text(employee.dept), category: text(row.category),
  } as never, reach.docs)) : [];
  return {
    today, can,
    employee: { ...pick(employee, ['id', 'avatar', 'name', 'dept', 'role', 'email', 'status', 'join', ...(can.work ? REGISTER_FIELDS : [])]), _version: hrVersion(db, 'employees', id) },
    profile: { ...(can.work ? pick(profile, WORK_FIELDS) : {}), ...(can.private ? pick(profile, PRIVATE_FIELDS) : {}), version },
    ...reportingLine(db, employee, profile),
    complete: can.private ? completeness(employee, profile, can.pay ? !!bank?.iban : null) : null,
    papers: can.private ? papersOf(employee, profile, today) : [],
    changes: can.private ? openChanges(db, id, can.pay) : [],
    scorecards: work(() => recentQuarters(new Date(today + 'T12:00:00Z')).map(period => scorecardOf(db, employee, period))),
    reviews: work(() => mine('performance_reviews')).sort((a, b) => Number(b.year) - Number(a.year) || text(b.reviewDate).localeCompare(text(a.reviewDate))),
    attendance: work(() => mine('attendance')).sort((a, b) => text(b.date).localeCompare(text(a.date))).slice(0, 400),
    leaves: work(() => mine('leave_requests')).sort((a, b) => text(b.from).localeCompare(text(a.from))),
    balance: can.work ? mine('leave_balances').find(row => text(row.year) === today.slice(0, 4)) ?? null : null,
    payroll: can.pay ? scopeHrRows('payroll', [...mine('payroll').filter(row => !adopted.has(text(row.id))), ...payrollProjection(db).filter(row => text(row.empId) === id)], reach.scope)
      .map(row => pick(row as Rec, ['id', 'month', 'year', 'basic', 'allowances', 'overtime', 'bonus', 'deductions', 'netPay', 'status', 'paymentDate'])) : [],
    bank: bank ? pick(bank as Rec, ['iban', 'bankName', 'reviewedBy', 'reviewedAt', 'version']) : null,
    documents: files.map(row => ({ ...pick(row, ['id', 'name', 'category', 'type', 'docNumber', 'issueDate', 'expiryDate', 'uploadedBy', 'uploadDate', 'fileSize', 'version']), status: docStatus(text(row.expiryDate), today) })),
    assets: work(() => assetsHeldBy(db, id).map(row => pick(row, ['id', 'assetTag', 'name', 'cat', 'status', 'condition', 'location', 'serialNumber']))),
    assetRequests: work(() => mine('asset_requests')).map(row => pick(row, ['id', 'assetCat', 'assetType', 'purpose', 'status', 'submittedDate', 'requiredDate', 'returnDate'])),
    requests: work(() => [
      ...mine('hr_service_requests').map((row): Rec => ({ ...pick(row, ['id', 'type', 'details', 'status', 'submittedBy', 'submittedDate', 'completedDate']), ref: row.id, answer: text(parseData(row.hrApproval).note) })),
      ...mine('hr_doc_requests').map((row): Rec => ({ ...pick(row, ['id', 'type', 'status', 'submittedBy', 'submittedDate', 'completedDate']), details: row.subject || row.description, ref: row.reqNo || row.id })),
    ]).sort((a, b) => text(b.submittedDate).localeCompare(text(a.submittedDate))),
    courses: work(() => [...trainingCourses(db, id), ...records(db, id, 'course')]),
    history: work(() => records(db, id, 'history')),
    activity: work(() => queryAll(db, 'hr_activities').filter(row => text(row.empId) === id)).map(row => pick(row, ['id', 'description', 'user', 'date'])).sort((a, b) => text(b.date).localeCompare(text(a.date))),
    notes: can.notes ? records(db, id, 'note') : [],
  };
}

/** What HR chooses from in the employee form. */
export function profileLists(db: SqlJsDatabase): Rec {
  return {
    people: queryAll(db, 'employees').map(row => ({ id: text(row.id), name: text(row.name) })).sort((a, b) => a.name.localeCompare(b.name)),
    cards: documents.map(card => ({ code: card.code, title: card.title, unit: card.unit })),
    // The imported asset register names its holders in Arabic; the Arabic name links them to a person.
    holders: [...new Set(queryAll(db, 'assets').map(holderOf).filter(name => /[\u0600-\u06FF]/.test(name)))].sort(),
  };
}

/** Papers and documents that have expired or expire within 60 days, by employee. */
export function profileSummary(db: SqlJsDatabase): Rec {
  const today = dubaiToday();
  const byEmployee: Record<string, number> = {};
  const add = (id: string, n: number) => { if (n) byEmployee[id] = (byEmployee[id] || 0) + n; };
  const employees = queryAll(db, 'employees');
  for (const employee of employees) add(text(employee.id), papersOf(employee, profileOf(db, text(employee.id)).data, today).filter(needsAction).length);
  const known = new Set(employees.map(row => text(row.id)));
  for (const doc of liveDocs(db)) if (known.has(text(doc.empId)) && ['Expired', 'Expiring Soon'].includes(docStatus(text(doc.expiryDate), today))) add(text(doc.empId), 1);
  return { papers: Object.values(byEmployee).reduce((sum, n) => sum + n, 0), byEmployee };
}

/* ── Changing ──────────────────────────────────────────────────────────── */

type Action = (cmd: ProjectCommand, reach: ProfileReach) => CommandResult;
const DENIED = 'Only HR can change this profile.';

function target(cmd: ProjectCommand): Rec {
  return queryById(cmd.db, 'employees', clean(cmd.body.id, 80)) ?? refuse('Employee not found.', 404);
}
function addRecord(cmd: ProjectCommand, empId: unknown, kind: string, data: Rec) {
  cmd.db.run('INSERT INTO hr_employee_records (id, empId, kind, data, createdBy, createdAt) VALUES (?,?,?,?,?,?)', [randomUUID(), text(empId), kind, JSON.stringify(data), cmd.actorName, cmd.now]);
}
/** The HR activity feed is open to all staff: it says that something changed, never what. */
function logHr(cmd: ProjectCommand, employee: Rec, type: string, description: string) {
  const row = { id: 'HA-' + randomUUID(), type, description, user: cmd.actorName, details: text(employee.id), date: cmd.now.slice(0, 16).replace('T', ' '), empId: text(employee.id) };
  if (!upsert(cmd.db, 'hr_activities', row)) throw new Error('Activity could not be saved.');
}
const attempt = <T,>(run: () => T): T => { try { return run(); } catch (cause) { return refuse(cause instanceof Error ? cause.message : 'This could not be saved.', 409); } };
const done = (employee: Rec, details: string, stamps: string[] = [], body: Rec = {}): CommandResult => ({ target: text(employee.id), details, stamps: ['employees', 'hr_activities', ...stamps], body: { id: text(employee.id), ...body } });

const oneOf = (value: unknown, options: string[], label: string): string => { const v = clean(value, 80); return !v || options.includes(v) ? v : refuse(`Choose a listed ${label}.`); };
const address = (value: unknown, label: string): string => { const v = clean(value, 200); return !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : refuse(`${label} is not a valid address.`); };
function photo(value: unknown): string {
  const v = String(value ?? '');
  if (!v) return '';
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) refuse('Use a JPG, PNG or WebP photo.');
  return v.length <= 400_000 ? v : refuse('This photo is too large. Use a smaller one.');
}

/** The fields a job history keeps, with what they are called. */
const TRACKED: [string, string][] = [['dept', 'Department'], ['role', 'Job title'], ['status', 'Status'], ['jobCode', 'Job card'], ['probationEnd', 'Probation end'], ['managerId', 'Manager'], ['contractType', 'Contract'], ['contractEnd', 'Contract end'], ['grade', 'Grade'], ['workLocation', 'Work location']];
const PROFILE_DATES: [string, string][] = [['birthDate', 'Date of birth'], ['contractEnd', 'Contract end'], ['emiratesIdExpiry', 'Emirates ID expiry'], ['passportExpiry', 'Passport expiry'], ['visaExpiry', 'Visa expiry'], ['labourCardExpiry', 'Labour card expiry'], ['insuranceExpiry', 'Insurance expiry']];

const save: Action = (cmd, reach) => {
  if (!reach.hr) refuse(DENIED, 403);
  const { db } = cmd;
  const today = dubaiToday();
  const id = clean(cmd.body.id, 80);
  const existing = id ? target(cmd) : null;
  const before = existing ? profileOf(db, id) : { data: {} as Rec, version: 0 };
  if (existing && Number(cmd.body.profileVersion || 0) !== before.version) refuse('This profile changed in another session. Refresh before saving.', 409);
  const sentRow = objectOf(cmd.body.employee);
  const sentProfile = objectOf(cmd.body.profile);
  // Only the fields that were sent change; the rest keep what is on record.
  const row: Rec = { ...pick(existing ?? {}, REGISTER_FIELDS), ...Object.fromEntries(REGISTER_FIELDS.filter(key => key in sentRow).map(key => [key, clean(sentRow[key], 2000)])) };
  const keys = [...WORK_FIELDS, ...PRIVATE_FIELDS];
  const profile: Rec = { ...before.data, ...Object.fromEntries(keys.filter(key => key in sentProfile).map(key => [key, clean(sentProfile[key], 1000)])) };

  if (!row.name || !row.dept || !row.role) refuse('Give the name, department and job title.');
  row.email = address(row.email, 'Work email');
  profile.personalEmail = address(profile.personalEmail, 'Personal email');
  const others = queryAll(db, 'employees').filter(other => text(other.id) !== id);
  // The work email ties a login to its own salary and leave, so two people never share one.
  if (row.email && others.some(other => text(other.email).toLowerCase() === text(row.email).toLowerCase())) refuse('Another employee already uses this work email.', 409);
  row.status = oneOf(row.status, STATUSES, 'status') || 'Active';
  row.visa = oneOf(row.visa, VISAS, 'visa type');
  row.join = dateField(row.join, 'Joining date');
  row.probationEnd = dateField(row.probationEnd, 'Probation end');
  for (const [key, label] of PROFILE_DATES) profile[key] = dateField(profile[key], label);
  if (profile.birthDate && text(profile.birthDate) > `${Number(today.slice(0, 4)) - 15}${today.slice(4)}`) refuse('Check the date of birth.');
  if (row.join && row.probationEnd && text(row.probationEnd) < text(row.join)) refuse('Probation cannot end before the joining date.');
  if (row.join && profile.contractEnd && text(profile.contractEnd) < text(row.join)) refuse('The contract cannot end before the joining date.');
  if (row.jobCode && !documents.some(card => card.code === row.jobCode)) refuse('Job card not found.');
  profile.gender = oneOf(profile.gender, GENDERS, 'gender');
  profile.maritalStatus = oneOf(profile.maritalStatus, MARITAL, 'marital status');
  profile.contractType = oneOf(profile.contractType, CONTRACTS, 'contract type');
  if (profile.dependants && !/^\d{1,2}$/.test(text(profile.dependants))) refuse('Dependants must be a whole number.');
  if (profile.emiratesId) profile.emiratesId = cleanEmiratesId(profile.emiratesId) ?? refuse('An Emirates ID has 15 digits and starts with 784.');
  if (profile.managerId) {
    if (text(profile.managerId) === id) refuse('A person cannot report to themself.');
    if (!others.some(other => text(other.id) === text(profile.managerId))) refuse('Manager not found.');
    // Walk up from the new manager: meeting this person again would be a circle.
    let up = text(profileOf(db, text(profile.managerId)).data.managerId);
    for (let hops = 0; id && up && hops < 50; hops += 1) {
      if (up === id) refuse('This manager already reports to this person.');
      up = text(profileOf(db, up).data.managerId);
    }
  }

  const numbers = queryAll(db, 'employees').map(other => Number(/^E(\d{1,6})$/.exec(text(other.id))?.[1] || 0));
  const saved = attempt(() => saveHrRecord(db, 'employees', {
    ...(existing ? {} : { tasks: 0, perf: 0, color: '#005172', access: {}, files: [] }),
    ...row, ...('avatar' in sentRow ? { avatar: photo(sentRow.avatar) } : {}),
    id: id || 'E' + String(Math.max(0, ...numbers) + 1).padStart(3, '0'),
    ...(existing ? { _version: cmd.body.employeeVersion } : {}),
  }, existing, true)) as Rec;
  db.run('INSERT INTO hr_employee_profiles (empId, data, version, updatedBy, updatedAt) VALUES (?,?,?,?,?) ON CONFLICT(empId) DO UPDATE SET data = excluded.data, version = excluded.version, updatedBy = excluded.updatedBy, updatedAt = excluded.updatedAt',
    [text(saved.id), JSON.stringify(profile), before.version + 1, cmd.username, cmd.now]);

  const was: Rec = { ...existing, ...before.data };
  const now: Rec = { ...row, ...profile };
  const show = (key: string, value: unknown) => (key === 'managerId' ? text(queryById(db, 'employees', text(value))?.name) : text(value)) || 'Not set';
  if (!existing) addRecord(cmd, saved.id, 'history', { title: 'Employee record created', details: `${text(row.role)} · ${text(row.dept)}` });
  else for (const [key, label] of TRACKED) if (text(was[key]) !== text(now[key])) addRecord(cmd, saved.id, 'history', { title: `${label} changed`, details: `${show(key, was[key])} → ${show(key, now[key])}` });
  const changed: string[] = [...REGISTER_FIELDS, ...keys].filter(key => text(was[key]) !== text(now[key]));
  if ('avatar' in sentRow && text(sentRow.avatar) !== text(existing?.avatar)) changed.push('photo');
  logHr(cmd, saved, 'Employee', existing ? `Employee profile updated: ${text(saved.name)}` : `Employee added: ${text(saved.name)}`);
  // Field names only: the audit log never repeats private values.
  return done(saved, `${existing ? 'updated' : 'created'}: ${changed.join(', ') || 'no field changed'}`, [], { employee: saved });
};

const setPhoto: Action = (cmd, reach) => {
  if (!reach.hr) refuse(DENIED, 403);
  const employee = target(cmd);
  const avatar = photo(cmd.body.avatar);
  attempt(() => saveHrRecord(cmd.db, 'employees', { id: employee.id, avatar, _version: cmd.body.employeeVersion }, employee, true));
  logHr(cmd, employee, 'Employee', `Employee photo changed: ${text(employee.name)}`);
  return done(employee, 'photo changed');
};

const addNote: Action = (cmd, reach) => {
  const employee = target(cmd);
  if (!reach.can(text(employee.id)).notes) refuse('Only HR can write notes, and not about themself.', 403);
  addRecord(cmd, employee.id, 'note', { text: clean(cmd.body.text, 2000) || refuse('Write the note.') });
  // No activity line: the feed is open to all staff, and a note is not.
  return { target: text(employee.id), details: 'HR note added', stamps: [], body: {} };
};

const addCourse: Action = (cmd, reach) => {
  if (!reach.hr) refuse(DENIED, 403);
  const employee = target(cmd);
  const course = {
    name: clean(cmd.body.name, 200) || refuse('Give the course name.'), provider: clean(cmd.body.provider, 200),
    completedOn: dateField(cmd.body.completedOn, 'Completed on', true), expiresOn: dateField(cmd.body.expiresOn, 'Valid until'), hours: clean(cmd.body.hours, 10), certificateNo: clean(cmd.body.certificateNo, 100),
  };
  if (text(course.completedOn) > dubaiToday()) refuse('The completion date cannot be in the future.');
  if (course.expiresOn && text(course.expiresOn) < text(course.completedOn)) refuse('The certificate cannot expire before the course was completed.');
  if (course.hours && !(Number(course.hours) > 0 && Number(course.hours) <= 2000)) refuse('Training hours must be a number above zero.');
  addRecord(cmd, employee.id, 'course', course);
  logHr(cmd, employee, 'Employee', `Training recorded: ${text(employee.name)}`);
  return done(employee, `course added: ${course.name}`);
};

const removeCourse: Action = (cmd, reach) => {
  if (!reach.hr) refuse(DENIED, 403);
  const employee = target(cmd);
  const course = records(cmd.db, text(employee.id), 'course').find(row => row.id === cmd.body.recordId) ?? refuse('Course not found.', 404);
  cmd.db.run('UPDATE hr_employee_records SET removedAt = ? WHERE id = ?', [cmd.now, text(course.id)]);
  logHr(cmd, employee, 'Employee', `Training record removed: ${text(employee.name)}`);
  return done(employee, `course removed: ${text(course.name)}`);
};

/* Assets: the same patch and history helpers as /api/assets/ops. */
const actorOf = (cmd: ProjectCommand) => ({ username: cmd.username, name: cmd.actorName, role: cmd.user.role || '', dept: cmd.user.dept || '' });
const assetOf = (cmd: ProjectCommand): Rec => queryById(cmd.db, 'assets', clean(cmd.body.assetId, 80)) ?? refuse('Asset not found.', 404);

const giveAsset: Action = (cmd, reach) => {
  if (!canAccessAssets(reach.viewer)) refuse('The Assets team hands out assets. Send them a request.', 403);
  const employee = target(cmd);
  const asset = assetOf(cmd);
  const holder = holderOf(asset);
  if (text(employee.status) === 'Inactive') refuse('This employee is inactive.', 409);
  if (holds(asset, knownAs(cmd.db, employee))) refuse('This person already holds this asset.', 409);
  if (holder) refuse(`${holder} holds this asset. Take it back first.`, 409);
  if (text(asset.quarantineStatus) === 'quarantined' || !['', 'active', 'available', 'in stock'].includes(text(asset.status).toLowerCase())) refuse(`This asset cannot be handed out: ${text(asset.status) || 'quarantined'}.`, 409);
  if (isLifeSafety(asset) && usageLimitReached(asset)) refuse('This safety item has reached its use limit.', 409);
  attempt(() => patchAsset(cmd.db, text(asset.id), { status: 'Issued', custodian: employee.name, assignedTo: employee.name, assignedEmp: employee.id, usageCount: Number(asset.usageCount || 0) + 1, lastScannedAt: cmd.now }, actorOf(cmd), 'Issued'));
  writeAssetHistory(cmd.db, { assetId: text(asset.id), assetName: text(asset.name), action: 'Issued', actor: actorOf(cmd), details: `Handed to ${text(employee.name)}` });
  logHr(cmd, employee, 'Employee', `Asset handed to ${text(employee.name)}`);
  return done(employee, `asset issued: ${text(asset.assetTag) || text(asset.id)}`, ['assets']);
};

const returnAsset: Action = (cmd, reach) => {
  if (!canAccessAssets(reach.viewer)) refuse('The Assets team takes assets back.', 403);
  const employee = target(cmd);
  const asset = assetOf(cmd);
  if (!holds(asset, knownAs(cmd.db, employee))) refuse('This person does not hold this asset.', 409);
  const condition = oneOf(cmd.body.condition, ['Good', 'Fair', 'Damaged'], 'condition') || refuse('Choose the condition.');
  attempt(() => patchAsset(cmd.db, text(asset.id), { status: condition === 'Damaged' ? 'Under repair' : 'Active', condition, custodian: '', assignedTo: '', assignedEmp: '', lastScannedAt: cmd.now }, actorOf(cmd), 'Returned'));
  writeAssetHistory(cmd.db, { assetId: text(asset.id), assetName: text(asset.name), action: 'Returned', actor: actorOf(cmd), details: `Returned by ${text(employee.name)} · Condition: ${condition}` });
  logHr(cmd, employee, 'Employee', `Asset returned by ${text(employee.name)}`);
  return done(employee, `asset returned: ${text(asset.assetTag) || text(asset.id)}`, ['assets']);
};

const askAsset: Action = (cmd, reach) => {
  const employee = target(cmd);
  if (!reach.can(text(employee.id)).work) refuse('You can ask for assets for yourself or your team.', 403);
  const what = clean(cmd.body.what, 200) || refuse('Say which asset is needed.');
  const purpose = clean(cmd.body.purpose, 1000) || refuse('Say what it is for.');
  const requiredDate = dateField(cmd.body.neededBy, 'Needed by');
  attempt(() => createRequest(cmd.db, { empId: employee.id, empName: employee.name, dept: employee.dept, assetType: what, purpose, requiredDate }, actorOf(cmd)));
  logHr(cmd, employee, 'Request', `Asset requested for ${text(employee.name)}`);
  return done(employee, `asset requested: ${what}`, ['asset_requests']);
};

function serviceRequest(cmd: ProjectCommand, reach: ProfileReach, employee: Rec, type: string, details: string): Rec {
  const last = Math.max(0, ...queryAll(cmd.db, 'hr_service_requests').map(row => Number(/^SR-(\d{1,6})$/.exec(text(row.id))?.[1] || 0)));
  const row = {
    id: 'SR-' + String(last + 1).padStart(3, '0'), empId: employee.id, empName: employee.name, dept: employee.dept, type, details, status: 'Pending', requiresManager: type === 'Attendance Correction',
    managerApproval: null, hrApproval: null, submittedBy: cmd.actorName, submittedDate: dubaiToday(), completedDate: '', files: [],
  };
  attempt(() => saveHrRecord(cmd.db, 'hr_service_requests', row, null, reach.hr));
  return row;
}

const askLetter: Action = (cmd, reach) => {
  const employee = target(cmd);
  if (!reach.can(text(employee.id)).work) refuse('You can ask for yourself or your team.', 403);
  const type = oneOf(cmd.body.type, LETTERS, 'request') || refuse('Choose what is needed.');
  const details = clean(cmd.body.details, 2000) || refuse('Write the details.');
  const row = serviceRequest(cmd, reach, employee, type, details);
  logHr(cmd, employee, 'Request', `Request submitted: ${text(employee.name)} (${type})`);
  return done(employee, `${type} requested: ${row.id}`, ['hr_service_requests'], { ref: row.id });
};

/** The person's own leave. The dates, the balance and the approvals follow HR's own leave rules. */
const askLeave: Action = (cmd, reach) => {
  const employee = target(cmd);
  if (!reach.can(text(employee.id)).own) refuse('You can apply for your own leave only.', 403);
  const type = oneOf(cmd.body.type, LEAVE_TYPES, 'leave type') || refuse('Choose the leave type.');
  const from = dateField(cmd.body.from, 'First day') || refuse('Choose the first day.');
  const to = dateField(cmd.body.to, 'Last day') || refuse('Choose the last day.');
  if (to < from) refuse('The last day must be after the first day.');
  const reason = clean(cmd.body.reason, 1000) || refuse('Write the reason.');
  const last = Math.max(0, ...queryAll(cmd.db, 'leave_requests').map(row => Number(/^LV-(\d{1,6})$/.exec(text(row.id))?.[1] || 0)));
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const row = {
    id: 'LV-' + String(last + 1).padStart(3, '0'), empId: employee.id, empName: employee.name, dept: employee.dept, type, from, to, days, reason, status: 'Pending',
    managerApproval: null, hrReview: null, submittedBy: cmd.actorName, submittedDate: dubaiToday(), files: [],
  };
  attempt(() => saveHrRecord(cmd.db, 'leave_requests', row, null, reach.hr));
  logHr(cmd, employee, 'Leave', `Leave requested: ${text(employee.name)}`);
  return done(employee, `leave requested: ${row.id} · ${days} days`, ['leave_requests', 'leave_balances'], { ref: row.id });
};

export const WITHDRAWN = 'Withdrawn by the employee';
/** Before the manager decided. HR's rules know no other way to free the reserved days than a closed request. */
const withdrawLeave: Action = (cmd, reach) => {
  const employee = target(cmd);
  const row = queryById(cmd.db, 'leave_requests', clean(cmd.body.leaveId, 80));
  if (!row || text(row.empId) !== text(employee.id)) return refuse('Leave request not found.', 404);
  if (!reach.can(text(employee.id)).own) refuse('You can withdraw your own leave only.', 403);
  if (row.status !== 'Pending') refuse('Only a request that waits for the manager can be withdrawn. Ask HR.', 409);
  attempt(() => saveHrRecord(cmd.db, 'leave_requests', { id: row.id, status: 'Rejected', managerApproval: JSON.stringify({ by: cmd.actorName, date: dubaiToday(), note: WITHDRAWN }), _version: hrVersion(cmd.db, 'leave_requests', text(row.id)) }, row, reach.hr));
  logHr(cmd, employee, 'Leave', `Leave request withdrawn: ${text(employee.name)}`);
  return done(employee, `leave withdrawn: ${text(row.id)}`, ['leave_requests', 'leave_balances']);
};

const PHONE = /^\+?[\d\s()-]{7,20}$/;
/** A new value the way the record keeps it. HR's own save checks everything once more when the change is approved. */
function changedValue(key: string, value: unknown): string {
  const v = clean(value, 1000);
  if (!v) return '';
  if (/Expiry$/.test(key)) return dateField(v, CHANGE_FIELDS[key]);
  if (key === 'emiratesId') return cleanEmiratesId(v) ?? refuse('An Emirates ID has 15 digits and starts with 784.');
  if (key === 'personalEmail') return address(v, 'Personal email');
  if (/phone$/i.test(key)) return PHONE.test(v) ? v : refuse('Check the phone number.');
  if (key === 'maritalStatus') return oneOf(v, MARITAL, 'marital status');
  if (key === 'dependants') return /^\d{1,2}$/.test(v) ? v : refuse('Dependants must be a whole number.');
  if (key === 'iban') return validIban(v) ? v.replace(/\s/g, '').toUpperCase() : refuse('This is not a valid UAE IBAN.');
  return v;
}

/** The employee asks; nothing on the record changes here. */
const askChange: Action = (cmd, reach) => {
  const { db } = cmd;
  const employee = target(cmd);
  const id = text(employee.id);
  if (!reach.can(id).own) refuse('You can ask to change your own details only.', 403);
  if (openChanges(db, id, true).length) refuse('HR still has your last change. Wait until it is decided.', 409);
  const bank = payrollBanks(db).find(row => text(row.empId) === id) as Rec | undefined;
  const now: Rec = { ...employee, ...profileOf(db, id).data, ...pick(bank ?? {}, BANK_FIELDS) };
  const sent = objectOf(cmd.body.changes);
  if (Object.keys(sent).some(key => !Object.hasOwn(CHANGE_FIELDS, key))) refuse('This detail cannot be changed here.');
  const changes = Object.fromEntries(Object.entries(sent).map(([key, value]) => [key, changedValue(key, value)] as const).filter(([key, value]) => value !== text(now[key])));
  const keys = Object.keys(changes);
  if (!keys.length) refuse('Nothing is different from your record.');
  if (BANK_FIELDS.some(key => key in changes)) {
    // The two belong together: payroll pays to both.
    for (const key of BANK_FIELDS) changes[key] = changes[key] ?? text(now[key]);
    if (BANK_FIELDS.some(key => !changes[key])) refuse('Give the bank name and the IBAN together.');
  }
  // A manager can read this request too, so it names the details and never repeats them.
  const row = serviceRequest(cmd, reach, employee, 'Data Update', `Change of: ${keys.map(key => CHANGE_FIELDS[key]).join(', ')}. HR sees and approves it in the employee profile.`);
  addRecord(cmd, id, 'change', { requestId: row.id, changes });
  logHr(cmd, employee, 'Request', `Request submitted: ${text(employee.name)} (Data Update)`);
  return done(employee, `change asked: ${keys.join(', ')} · ${text(row.id)}`, ['hr_service_requests'], { ref: row.id });
};

/** HR approves or refuses the asked change. Approving writes it with HR's own save, so every rule of the profile holds. */
const decideChange: Action = (cmd, reach) => {
  const { db } = cmd;
  const employee = target(cmd);
  const id = text(employee.id);
  if (!reach.hr) refuse('Only HR can decide this change.', 403);
  if (reach.can(id).own) refuse('A colleague in HR must decide your own change.', 403);
  const record = records(db, id, 'change').find(row => row.id === cmd.body.changeId) ?? refuse('Change not found.', 404);
  const request = queryById(db, 'hr_service_requests', text(record.requestId));
  if (!request || record.decided || !CHANGE_OPEN.includes(text(request.status))) return refuse('This change is already decided.', 409);
  const yes = cmd.body.decision === 'approve';
  if (!yes && cmd.body.decision !== 'refuse') refuse('Choose approve or refuse.');
  const note = clean(cmd.body.reason, 1000);
  if (!yes && !note) refuse('Write the reason.');
  const changes = objectOf(record.changes);
  if (yes) {
    const own = Object.fromEntries(Object.entries(changes).filter(([key]) => !BANK_FIELDS.includes(key)));
    const { phone, ...profile } = own;
    if (Object.keys(own).length) save({ ...cmd, body: { id, profileVersion: profileOf(db, id).version, employeeVersion: hrVersion(db, 'employees', id), employee: phone === undefined ? {} : { phone }, profile } }, reach);
    if ('iban' in changes) {
      if (cmd.body.checked !== 'Yes') refuse('Check the bank letter first, then confirm it.');
      const bank = payrollBanks(db).find(row => text(row.empId) === id) as Rec | undefined;
      attempt(() => savePayrollBank(db, { empId: id, iban: changes.iban, bankName: changes.bankName, version: Number(bank?.version || 0), reviewConfirmed: true }, cmd.username));
    }
  }
  db.run('UPDATE hr_employee_records SET data = ? WHERE id = ?', [JSON.stringify({ requestId: record.requestId, changes: Object.fromEntries(Object.keys(changes).map(key => [key, yes ? 'Saved' : 'Not saved'])), decided: yes ? 'Approved' : 'Refused', decidedBy: cmd.actorName, decidedAt: cmd.now, note }), text(record.id)]);
  attempt(() => saveHrRecord(db, 'hr_service_requests', {
    id: request.id, status: yes ? 'Completed' : 'Rejected', completedDate: dubaiToday(), hrApproval: JSON.stringify({ by: cmd.actorName, date: dubaiToday(), ...(note ? { note } : {}) }), _version: hrVersion(db, 'hr_service_requests', text(request.id)),
  }, request, true));
  logHr(cmd, employee, 'Request', `Details change ${yes ? 'approved' : 'refused'}: ${text(employee.name)}`);
  return done(employee, `change ${yes ? 'approved' : 'refused'}: ${Object.keys(changes).join(', ')}`, ['hr_service_requests']);
};

export const PROFILE_ACTIONS: Record<string, Action> = {
  save, photo: setPhoto, note: addNote, course: addCourse, 'remove-course': removeCourse, 'give-asset': giveAsset, 'return-asset': returnAsset, 'ask-asset': askAsset, letter: askLetter,
  leave: askLeave, 'withdraw-leave': withdrawLeave, change: askChange, 'decide-change': decideChange,
};
