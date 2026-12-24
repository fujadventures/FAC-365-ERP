import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover, type DecisionItem } from '@/lib/approval-engine';
import { accountList, employeeOf, lineManager, sendAlerts, type Account, type Alert } from '@/lib/asset-server';
import { budgetCodec } from '@/lib/finance-datasets';
import { approvedLeave } from '@/lib/leave-days';
import { financePurchaseInvoicePrefix } from '@/lib/finance-purchase-posting';
import { dubaiToday, fileResponse, financeSeat, parseData, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { FINANCE, HEAD, hoursOf, impactDue, learnedOn, LINE, MAIN, num, SETTINGS, sessionLive, text, trainersOf, type TrainingSettings } from '@/lib/training-rules';

/*
 * What every Training register shares: who may read and decide, the records and
 * files, the people (HR's employees and the outside trainees), the money from
 * Finance, the alerts, and the two payloads: the department's and "my training".
 */

export const SETTINGS_KEY = 'training_v2';
/** The name Finance's budgets and purchase requests carry for this department. */
export const DEPARTMENT = 'Training';
export const DENIED = 'Training workspace access is required.';
const sameAs = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);

/* ── Seats ─────────────────────────────────────────────────────────────── */

export const isTrainingStaff = (user: AccessActor) => hasOrganizationAccess(user) || inDepartment(user, DEPARTMENT);
export const headSeat = (user: AccessActor) => hasOrganizationAccess(user) || (inDepartment(user, DEPARTMENT) && normalizeAccess(user.role) === 'manager');
export const TRAINING_SEATS: Record<string, (user: AccessActor) => boolean> = { [HEAD]: headSeat, [FINANCE]: financeSeat, [MAIN]: hasOrganizationAccess };
/** Who holds a seat; the department's own manager comes before the organisation's managers. */
export function seatHolders(accounts: Account[], seat: string, except: unknown[] = []): Account[] {
  const all = accounts.filter(user => TRAINING_SEATS[seat]?.(user) && !except.some(who => sameAs(who, user.username) || sameAs(who, user.name)));
  const own = all.filter(user => !hasOrganizationAccess(user));
  const people = all.filter(user => normalizeAccess(user.role) !== 'super admin');
  return own.length ? own : people.length ? people : all;
}

/* ── Records and files ─────────────────────────────────────────────────── */

export const trainingRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM training_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveTrainingRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM training_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO training_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
/** The days a class did not take place: written by the trainer, or stopped by the last weather decision of that day. */
export function offDaysOf(db: SqlJsDatabase, sessionId: unknown): string[] {
  const own = (kind: string) => trainingRecords(db, kind).filter(row => row.sessionId === sessionId);
  const weather = new Map(own('weather').sort((a, b) => text(a.at).localeCompare(text(b.at))).map(row => [text(row.day), row.result]));
  return [...new Set([...own('no-class').filter(row => row.off).map(row => text(row.day)), ...[...weather].filter(([, result]) => result === 'No-go').map(([at]) => at)])].sort();
}
export function saveTrainingFiles(cmd: Pick<ProjectCommand, 'db' | 'actorName' | 'now'>, files: unknown, recordId: string): number {
  const all = checkedFiles(files);
  for (const { name, bytes } of all) cmd.db.run('INSERT INTO training_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return all.length;
}
export const live = (db: SqlJsDatabase, table: string) => tableRows(db, table).filter(row => !Number(row.softDeleted || 0));

export function trainingSettings(db: SqlJsDatabase): TrainingSettings & { address: string; traineesPerTrainer: number } {
  const known = { ...SETTINGS, address: '', traineesPerTrainer: 0 };
  const saved = parseData(queryAll(db, 'training_settings').find(row => row.key === SETTINGS_KEY)?.value);
  return { ...known, ...Object.fromEntries(Object.keys(known).filter(key => saved[key] !== undefined && saved[key] !== null).map(key => [key, saved[key]])) } as typeof known;
}
/** The members of the groups HR does not know: { 'Field staff': [employee ids] }. */
export const namedGroups = (db: SqlJsDatabase): Row => { const { id: _id, createdAt: _at, ...groups } = trainingRecords(db, 'groups')[0] || {}; return groups; };

/* ── People ────────────────────────────────────────────────────────────── */

export const activeStaff = (db: SqlJsDatabase): Row[] => queryAll(db, 'employees').filter(row => text(row.name) && !/inactive|left|terminated|resigned/i.test(text(row.status)));

/* ── Money ─────────────────────────────────────────────────────────────── */

/** Training's costs with the stage Finance has taken their purchase to. */
export function costRows(db: SqlJsDatabase): Row[] {
  const purchases = new Map(queryAll(db, 'purchase_requests').map(row => [text(row.id), row]));
  const paid = new Map(queryAll(db, 'supplier_invoices').filter(row => row.status === 'Paid' && text(row.reference).startsWith(financePurchaseInvoicePrefix)).map(row => [text(row.reference).slice(financePurchaseInvoicePrefix.length), row]));
  return tableRows(db, 'training_expenses').map((cost): Row => {
    if (!cost.purchaseId) return cost;
    const invoice = paid.get(text(cost.purchaseId));
    const at = text(purchases.get(text(cost.purchaseId))?.status);
    return {
      ...cost, ...(at === 'Rejected' ? { status: 'Rejected' } : {}), finance: invoice ? 'Paid' : ['Ordered', 'Received'].includes(at) ? 'LPO issued' : at === 'Rejected' ? 'Rejected by Finance' : 'With Finance',
      ...(invoice ? { paidAmount: num(invoice.totalAmount) || num(cost.amount), paidAt: invoice.paidDate || invoice.paymentDate || '' } : {}),
    };
  });
}
/** What Finance has given Training for the year (active budgets). */
export const financeBudget = (db: SqlJsDatabase, year: string) => queryAll(db, 'finance_budgets')
  .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
  .filter(budget => sameAs(budget.department, DEPARTMENT) && budget.status === 'Active' && String(budget.fiscalYear) === year)
  .reduce((sum, budget) => sum + num(budget.totalAllocated), 0);

/* ── Alerts ────────────────────────────────────────────────────────────── */

export async function sendTrainingAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users.filter(Boolean))) {
    try {
      await addNotification({ user, type: 'training', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[training alert]', cause); }
  }
}

/* ── Reading ───────────────────────────────────────────────────────────── */

type Reader = AccessActor & { username: string; name?: string };
const FILES = 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM training_files ORDER BY uploadedAt DESC';
/** The managers this account decides for while they are away. */
async function coversFor(me: Reader, managers: string[], item: DecisionItem | 'reading' = 'reading'): Promise<string[]> {
  const picked = await Promise.all([...new Set(managers.filter(Boolean))].map(name => pickApprover(me, profile => sameAs(profile.username, name), [], item)));
  return picked.flatMap(pick => pick?.onBehalfOf ? [pick.onBehalfOf] : []);
}

/** The courses, classes and certificates of the person who is signed in, and what waits for them as a manager or a trainer. */
async function myTraining(db: SqlJsDatabase, me: Reader, accounts: Account[]): Promise<Row> {
  const today = dubaiToday();
  const person = employeeOf(db, me);
  const id = text(person?.id);
  const enrolments = tableRows(db, 'training_enrollments');
  const mine = enrolments.filter(row => !!id && row.studentId === id);
  const covered = await coversFor(me, enrolments.filter(row => row.status === 'Requested' && row.waitingFor === LINE).map(row => text(row.managerUser)));
  const forMe = (row: Row) => [me.username, ...covered].some(name => sameAs(row.managerUser, name));
  const staff = activeStaff(db);
  const team = staff.filter(row => row.id !== id && sameAs(lineManager(db, accounts, row.id)?.username, me.username));
  const impact = trainingRecords(db, 'impact');
  const trainer = live(db, 'training_trainers').find(row => id && row.empId === id && row.status !== 'Inactive');
  const sessions = tableRows(db, 'training_batches');
  const teaching = trainer ? sessions.filter(row => row.status !== 'Cancelled' && trainersOf(row).includes(text(trainer.id))) : [];
  const own = new Set([...mine.map(row => row.batchId), ...teaching.map(row => row.id)]);
  const results = tableRows(db, 'training_assessment_results');
  const pupils = trainer ? results.filter(row => row.trainerId === trainer.id || teaching.some(session => session.id === row.batchId)) : [];
  const files = sqlRows(db, FILES);
  const courses = live(db, 'training_courses').filter(row => row.status === 'Published' || mine.some(item => item.courseId === row.id));
  const certificates = tableRows(db, 'training_certificates').filter(row => id && row.studentId === id);
  const mayRead = new Set([...mine, ...certificates, ...results.filter(row => row.studentId === id), ...pupils].map(row => text(row.id)));
  // What a trainer writes about the own classes.
  const [daily, injuries] = ['daily', 'injury'].map(kind => trainingRecords(db, kind).filter(row => teaching.some(session => session.id === row.sessionId)));
  [...daily, ...injuries].forEach(row => mayRead.add(text(row.id)));
  const answered = new Set(trainingRecords(db, 'feedback').map(row => row.enrollmentId));
  const students = live(db, 'training_students');
  const attends = new Set(mine.filter(row => ['Enrolled', 'Passed'].includes(text(row.status))).map(row => row.courseId));
  const materials = live(db, 'training_materials').filter(row => attends.has(row.courseId) || teaching.some(session => session.courseId === row.courseId));
  materials.forEach(row => mayRead.add(text(row.id)));
  return {
    today, settings: trainingSettings(db), me: person ? { id, name: person.name, dept: person.dept, role: person.role } : null,
    courses: courses.map((row): Row => Object.fromEntries(['id', 'code', 'name', 'category', 'syllabus', 'hours', 'validMonths', 'prerequisites', 'passMark', 'practicalHours', 'practicalSignoff', 'checklist', 'audience', 'status', 'duty'].map(key => [key, row[key]]))),
    sessions: sessions.filter(row => own.has(row.id) || (sessionLive(row, today) && row.status === 'Open')).map(({ checkCode: _code, ...row }): Row => ({ ...row, offDays: offDaysOf(db, row.id), taken: enrolments.filter(item => item.batchId === row.id && ['Enrolled', 'Passed', 'Failed'].includes(text(item.status))).length })),
    enrollments: mine, results: results.filter(row => row.studentId === id), certificates, attendance: tableRows(db, 'training_attendance').filter(row => row.studentId === id || teaching.some(session => session.id === row.sessionId)),
    fitness: trainingRecords(db, 'fitness').filter(row => id && row.studentId === id).map(({ note: _note, ...row }) => row), materials, feedback: trainingRecords(db, 'feedback').filter(row => mine.some(item => item.id === row.enrollmentId)),
    team: team.map(row => ({ id: row.id, name: row.name, dept: row.dept })), waiting: enrolments.filter(row => row.status === 'Requested' && row.waitingFor === LINE && forMe(row)),
    teamEnrollments: enrolments.filter(row => team.some(member => member.id === row.studentId)),
    impactDue: enrolments.filter(row => impactDue(row, impact, today) && team.some(member => member.id === row.studentId)),
    trainer: trainer || null, teaching: teaching.map(row => row.id), pupils: enrolments.filter(row => teaching.some(session => session.id === row.batchId)).map((row): Row => {
      const student = row.kind === 'Outside' ? students.find(one => one.id === row.studentId) : undefined;
      return { id: row.id, studentId: row.studentId, studentName: row.studentName, batchId: row.batchId, courseId: row.courseId, status: row.status, kind: row.kind, group: row.group, answered: answered.has(row.id), consentAt: row.consentAt,
        ...(student ? { birthDate: student.birthDate, guardian: student.guardian, guardianPhone: student.guardianPhone, emergencyContact: student.emergencyContact } : {}) };
    }), daily, injuries, pupilResults: pupils,
    weather: trainingRecords(db, 'weather').filter(row => own.has(row.sessionId)), files: files.filter(row => mayRead.has(text(row.recordId))),
  };
}

/** What the department's pages show. Without `staff` it is only the money, for Finance. */
export function departmentSnapshot(db: SqlJsDatabase, accounts: Account[], staff: boolean): Row {
  const today = dubaiToday();
  const year = today.slice(0, 4);
  const courses = live(db, 'training_courses');
  const sessions = tableRows(db, 'training_batches');
  const enrollments = tableRows(db, 'training_enrollments');
  const attendance = tableRows(db, 'training_attendance');
  const results = tableRows(db, 'training_assessment_results');
  const transfers = trainingRecords(db, 'transfer');
  const refunds = trainingRecords(db, 'refund');
  const costs = costRows(db);
  const invoices = tableRows(db, 'training_invoices');
  const payments = tableRows(db, 'training_payments');
  const moneyIds = new Set([...transfers, ...refunds, ...costs, ...invoices, ...payments].map(row => text(row.id)));
  const visible = (rows: Row[]) => staff ? rows : rows.filter(row => moneyIds.has(text(row.recordId)));
  const base = {
    today, now: new Date().toISOString(), staff, settings: trainingSettings(db), names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
    ownHead: accounts.some(person => headSeat(person) && !hasOrganizationAccess(person)),
    invoices, payments, costs, transfers, refunds, budgets: tableRows(db, 'training_budgets'), financeBudget: financeBudget(db, year),
    // Finance sees what an hour of training costs, not who was in the room.
    hoursYear: enrollments.filter(row => learnedOn(row, sessions).startsWith(year)).reduce((sum, row) => sum + hoursOf(row, { courses, sessions, attendance, results }), 0),
    courses: staff ? courses : courses.map((row): Row => ({ id: row.id, name: row.name, code: row.code, price: row.price, status: row.status })),
    files: visible(sqlRows(db, FILES)), comments: visible(trainingRecords(db, 'comment')),
    history: visible(sqlRows(db, 'SELECT entityId AS recordId, entityType AS entity, action, actor, details, createdDate AS date FROM training_audit_log ORDER BY createdDate DESC, rowid DESC LIMIT 4000')),
  };
  if (!staff) return base;
  const bookings = queryAll(db, 'asset_requests');
  const answered = new Set(trainingRecords(db, 'feedback').map(row => row.enrollmentId));
  return {
    ...base, sessions: sessions.map(({ checkCode: _code, ...row }): Row => ({ ...row, offDays: offDaysOf(db, row.id), ...(row.gearRequest ? { gearStatus: bookings.find(item => item.id === row.gearRequest)?.status || 'Removed' } : {}) })), enrollments: enrollments.map((row): Row => ({ ...row, answered: answered.has(row.id) })), attendance, results,
    bookings: trainingRecords(db, 'booking'), daily: trainingRecords(db, 'daily'), injuries: trainingRecords(db, 'injury'),
    // Only the days: the kind of leave stays in HR.
    trainees: live(db, 'training_students'), trainers: live(db, 'training_trainers').map((row): Row => ({ ...row, leave: text(row.empId) ? approvedLeave(db, { id: row.empId, name: row.name }, today, '9999-12-31') : [] })), certificates: tableRows(db, 'training_certificates'), materials: live(db, 'training_materials'),
    staffList: activeStaff(db).map((row): Row => ({ id: row.id, name: row.name, dept: row.dept, role: row.role || row.designation, joinDate: row.joinDate, email: row.email, manager: lineManager(db, accounts, row.id)?.name || '' })),
    fitness: trainingRecords(db, 'fitness'), rules: trainingRecords(db, 'rule'), groups: namedGroups(db), weather: trainingRecords(db, 'weather'), feedback: trainingRecords(db, 'feedback').map(({ enrollmentId: _who, id: _id, ...row }): Row => row), impact: trainingRecords(db, 'impact'),
    reports: trainingRecords(db, 'report'), checks: trainingRecords(db, 'qr-check'),
    kits: tableRows(db, 'asset_kits').map((row): Row => ({ id: row.id, name: row.name })),
    suppliers: queryAll(db, 'suppliers').filter(row => sameAs(row.status || 'active', 'active')).map((row): Row => ({ id: row.id, name: row.name })),
  };
}

/**
 * Everything the Training pages show. `?view=mine` answers any signed-in person
 * with their own learning, `?file=` returns one stored file. Finance reads the
 * money of the department and nothing about the people.
 */
export async function trainingRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me: Reader = { ...user, username, name: user.name || undefined };
    const staff = isTrainingStaff(user);
    const finance = !staff && financeSeat(user);
    const accounts = await accountList();
    const fileId = req.nextUrl.searchParams.get('file');
    const mine = req.nextUrl.searchParams.get('view') === 'mine';
    if (fileId) {
      const file = queryById(db, 'training_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      const money = () => finance && [...tableRows(db, 'training_expenses'), ...tableRows(db, 'training_payments'), ...trainingRecords(db, 'transfer'), ...trainingRecords(db, 'refund'), ...tableRows(db, 'training_invoices')].some(row => row.id === file.recordId);
      if (!staff && !money() && !((await myTraining(db, me, accounts)).files as Row[]).some(row => row.id === fileId)) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }
    if (mine) return myTraining(db, me, accounts);
    if (!staff && !finance) return NextResponse.json({ error: DENIED }, { status: 403 });

    return departmentSnapshot(db, accounts, staff);
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface TrainingCommand extends ProjectCommand {
  settings: ReturnType<typeof trainingSettings>;
  today: string;
  staff: boolean;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  /** Whom this account covers for: usernames and names. */
  covering: string[];
  accounts: Account[];
  alerts: Alert[];
  /** Equipment alerts, sent under the Assets heading. */
  assetAlerts: Alert[];
  /** The employee behind the account. */
  empId: string;
}
const DECISIONS = ['approve', 'return', 'reject'];
/** What anybody with a login may do: ask for a course, take part, and decide or teach where they are named. The handlers check the name. */
const OPEN: Record<string, string[]> = {
  enrolments: ['request', 'nominate', 'cancel', ...DECISIONS], sessions: ['check-in', 'check-in-mode', 'attendance', 'finish', 'weather', 'daily', 'injury'], assessments: ['log-hours', 'record', 'sign', 'send-back'], evaluation: ['feedback', 'class-feedback', 'impact'],
  budget: [...DECISIONS],
};
export const logTraining = (cmd: Pick<TrainingCommand, 'db' | 'actorName' | 'now'>, entity: string, id: unknown, action: string, details: string) =>
  putRow(cmd.db, 'training_audit_log', { id: `TAUD-${randomUUID()}`, entityType: entity, entityId: text(id), action, actor: cmd.actorName, details: details.slice(0, 500), createdDate: cmd.now });

/** One change to a Training register: one transaction, one audit line and one line in the department's history. */
export async function trainingCommand(req: NextRequest, area: string, run: (cmd: TrainingCommand) => CommandResult) {
  const extra = { seats: [] as string[], covering: [] as string[], accounts: [] as Account[], alerts: [] as Alert[], assetAlerts: [] as Alert[] };
  let by = '';
  const response = await projectCommand(req, 'training-' + area, base => {
    const cmd: TrainingCommand = { ...base, ...extra, today: dubaiToday(), staff: isTrainingStaff(base.user), settings: trainingSettings(base.db), empId: text(employeeOf(base.db, { ...base.user, username: base.username })?.id) };
    const financeNote = area === 'notes' && cmd.seats.includes(FINANCE);
    if (!cmd.staff && !OPEN[area]?.includes(cmd.action) && !financeNote) refuse(DENIED, 403);
    const result = run(cmd);
    logTraining(cmd, area, result.target, cmd.action, result.details);
    return { ...result, stamps: [...new Set([...result.stamps, 'training_courses', 'training_enrollments', 'training_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    extra.accounts.push(...await accountList());
    const me: Reader = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of Object.entries(TRAINING_SEATS)) {
      if (holds(me)) { extra.seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Training', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      extra.seats.push(seat);
      extra.covering.push(pick.onBehalfOf, text(pick.profile.name));
    }
    if (area !== 'enrolments' || !DECISIONS.includes(cmd.action)) return;
    const wanted = text(tableRows(cmd.db, 'training_enrollments').find(row => row.id === cmd.body.id)?.managerUser);
    for (const name of await coversFor(me, [wanted], { module: 'Training', id: cmd.body.id })) extra.covering.push(name, text(extra.accounts.find(user => sameAs(user.username, name))?.name));
  });
  if (response.ok) {
    await sendTrainingAlerts(extra.alerts, by);
    await sendAlerts(extra.assetAlerts, by);
  }
  return response;
}

/** Tells whoever must act next, or named people, once the change is saved. */
export function alertSeat(cmd: TrainingCommand, seat: string, title: string, message: string, dedupeKey?: string) {
  cmd.alerts.push({ users: seatHolders(cmd.accounts, seat, [cmd.username]).map(user => user.username), title, message, ...(dedupeKey ? { dedupeKey } : {}) });
}
/** People by username, name or employee id. */
export function alertPeople(cmd: TrainingCommand, people: unknown[], title: string, message: string, dedupeKey?: string) {
  const staff = queryAll(cmd.db, 'employees');
  const logins = queryAll(cmd.db, 'erp_users');
  const users = people.filter(Boolean).flatMap(who => {
    const person = staff.find(row => row.id === who);
    const login = person && logins.find(row => sameAs(row.email, person.email));
    return cmd.accounts.filter(user => (person ? sameAs(user.username, login?.username) || sameAs(user.email, person.email) || sameAs(user.name, person.name) : sameAs(who, user.username) || sameAs(who, user.name)) && user.username !== cmd.username);
  }).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message, ...(dedupeKey ? { dedupeKey } : {}) });
}
export const alertTeam = (cmd: TrainingCommand, title: string, message: string, dedupeKey?: string) => {
  const team = cmd.accounts.filter(user => inDepartment(user, DEPARTMENT));
  const users = (team.length ? team : seatHolders(cmd.accounts, HEAD)).map(user => user.username).filter(user => user !== cmd.username);
  if (users.length) cmd.alerts.push({ users, title, message, ...(dedupeKey ? { dedupeKey } : {}) });
};
