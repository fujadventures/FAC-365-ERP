import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { isWorkingDay, policyFromSettings, type AttendancePolicy } from '@/lib/attendance';
import { liveSites } from '@/lib/destination-server';
import { accountList, nextNumberIn, type Account } from '@/lib/exploration-server';
import { budgetCodec } from '@/lib/finance-datasets';
import { financePurchaseInvoicePrefix } from '@/lib/finance-purchase-posting';
import { dubaiToday, fileResponse, financeSeat, parseData, records as marketingRecords, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { trainingSettings } from '@/lib/training-server';
import { checkedFiles, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import {
  budgetLines, day, FINANCE, happyShare, HEAD, MAIN, meterSince, num, REPLY_DAYS, SERVICES, serviceOf, serviceStage, SETTINGS, shiftDays, text, type ServiceResult, type ServicesSettings,
} from '@/lib/services-rules';

/*
 * What every Services register shares: who belongs to the team and who may
 * decide, the records and files, the money Finance keeps, the feedback that
 * Marketing hands over, and the one snapshot the pages load.
 */

/** The name Finance's budgets and purchase requests carry for this department. */
export const DEPARTMENT = 'Services';
const DEPTS = ['Services', 'Services Portal', 'Permits'];
const same = (a: unknown, b: unknown) => !!text(a) && normalizeAccess(a) === normalizeAccess(b);

/* ── Who may do what ───────────────────────────────────────────────────── */

export const isServicesStaff = (user: AccessActor) => hasOrganizationAccess(user) || inDepartment(user, ...DEPTS);
const ownHead = (user: AccessActor) => inDepartment(user, ...DEPTS) && normalizeAccess(user.role) === 'manager';
export const SERVICES_SEATS: Record<string, (user: AccessActor) => boolean> = {
  [HEAD]: user => hasOrganizationAccess(user) || ownHead(user), [FINANCE]: financeSeat, [MAIN]: user => hasOrganizationAccess(user),
};
export const hasOwnHead = (accounts: Account[]) => accounts.some(user => !hasOrganizationAccess(user) && ownHead(user));
/** The people who hold a seat; the department's own manager comes before the organisation's managers. */
export function seatHolders(accounts: Account[], seat: string, except: unknown[] = []): Account[] {
  const all = accounts.filter(user => SERVICES_SEATS[seat]?.(user) && !except.some(who => same(who, user.username) || same(who, user.name)));
  const own = all.filter(user => !hasOrganizationAccess(user) && !isSystemAdministrator(user));
  const people = all.filter(user => !isSystemAdministrator(user));
  return own.length ? own : people.length ? people : all;
}
export const staffNames = (accounts: Account[]) => accounts.filter(user => inDepartment(user, ...DEPTS)).map(user => user.username);

/* ── Records and files ─────────────────────────────────────────────────── */

export const svcRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM services_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveSvcRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM services_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO services_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
/** The next number of a series (INS-0612); a deleted record's number never comes back. */
export const nextSvcNumber = (db: SqlJsDatabase, refs: unknown[], prefix: string, pad = 4) => nextNumberIn(db, 'services_audit_log', refs, prefix, pad);
export function saveSvcFiles(cmd: ProjectCommand, files: unknown, recordId: string): number {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) cmd.db.run('INSERT INTO services_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return list.length;
}
export const servicesSettings = (db: SqlJsDatabase): ServicesSettings => ({ grace: num(svcRecords(db, 'settings')[0]?.grace ?? SETTINGS.grace) });
export const operatorRows = (db: SqlJsDatabase) => tableRows(db, 'service_tourism_companies');

/* ── Working days (the week and the holidays come from the HR settings) ─── */

export const workPolicy = (db: SqlJsDatabase): AttendancePolicy => policyFromSettings(Object.fromEntries(queryAll(db, 'erp_settings').map(row => [text(row.key), text(row.value)])));
/** Whole working days after `from`, up to and with `to`. The same day is 0. */
export function workDays(from: unknown, to: unknown, policy: AttendancePolicy): number {
  let count = 0;
  for (let at = shiftDays(day(from), 1); at <= day(to); at = shiftDays(at, 1)) if (isWorkingDay(at, policy)) count++;
  return count;
}
export function addWorkDays(from: string, days: number, policy: AttendancePolicy): string {
  let at = from;
  for (let left = days, guard = 0; left > 0 && guard < 400; guard++) { at = shiftDays(at, 1); if (isWorkingDay(at, policy)) left--; }
  return at;
}
/** The Dubai day of a saved moment; a plain date stays as it is. */
export const dubaiDay = (value: unknown) => text(value).length > 10 ? new Date(Date.parse(text(value)) + 4 * 3600000).toISOString().slice(0, 10) : day(value);

/* ── Money: Finance owns it, these rows only read it ───────────────────── */

/** The invoices Services asked for, as they stand in Finance now. */
export function invoiceRows(db: SqlJsDatabase): Row[] {
  const asked = svcRecords(db, 'invoice');
  if (!asked.length) return [];
  const invoices = new Map(queryAll(db, 'customer_invoices').map(row => [row.id, row]));
  const receipts = new Map(queryAll(db, 'receipts').map(row => [row.id, row]));
  const paid = new Map<string, { amount: number; method: string; date: string; receiptNo: string }>();
  for (const part of queryAll(db, 'receipt_allocations')) {
    const receipt = receipts.get(part.receiptId);
    const before = paid.get(text(part.invoiceId));
    paid.set(text(part.invoiceId), { amount: num(before?.amount) + num(part.amount), method: text(receipt?.paymentMethod) || text(before?.method), date: [day(receipt?.date), text(before?.date)].sort().pop() || '', receiptNo: text(receipt?.receiptNo) || text(before?.receiptNo) });
  }
  return asked.map((ask): Row => {
    const invoice = invoices.get(ask.id);
    const money = paid.get(text(ask.id));
    // A draft that Finance deleted is gone for good, so it reads as cancelled.
    return {
      ...ask, status: invoice ? invoice.status : 'Cancelled', invoiceNo: invoice && invoice.status !== 'Draft' ? invoice.invoiceNo : '', date: day(invoice?.date) || day(ask.askedAt), dueDate: day(invoice?.dueDate), totalAmount: num(invoice?.totalAmount) || num(ask.total),
      paidAmount: num(money?.amount), paidBy: money?.method || '', paidOn: invoice?.status === 'Paid' ? money?.date || '' : '', receiptNo: money?.receiptNo || '',
    };
  });
}
/** Purchases with the stage Finance has taken them to. */
export function purchaseRows(db: SqlJsDatabase): Row[] {
  const purchases = queryAll(db, 'purchase_requests');
  const paid = queryAll(db, 'supplier_invoices').filter(row => row.status === 'Paid');
  return svcRecords(db, 'purchase').map((row): Row => {
    const invoice = paid.find(item => text(item.reference) === financePurchaseInvoicePrefix + text(row.purchaseId));
    const at = text(purchases.find(item => item.id === row.purchaseId)?.status);
    return { ...row, finance: invoice ? 'Paid' : ['Ordered', 'Received'].includes(at) ? 'LPO issued' : at === 'Rejected' ? 'Rejected by Finance' : 'With Finance', ...(invoice ? { paidAmount: num(invoice.totalAmount) || num(row.amount) } : {}) };
  });
}
export const linesNow = (db: SqlJsDatabase, today: string) => budgetLines({ lines: svcRecords(db, 'line'), purchases: purchaseRows(db), costs: svcRecords(db, 'cost') }, today.slice(0, 4));
/** What Finance has given Services for the year (active budgets). */
export const financeBudget = (db: SqlJsDatabase, year: string) => queryAll(db, 'finance_budgets')
  .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
  .filter(budget => DEPTS.some(dept => same(dept, budget.department)) && budget.status === 'Active' && String(budget.fiscalYear) === year)
  .reduce((sum, budget) => sum + num(budget.totalAllocated), 0);

/* ── Links with other departments ──────────────────────────────────────── */

/** Guest messages Marketing handed to Services. They stay the one Marketing record; this only reads them. */
export const SERVICES_TEAM = 'Services';
export const handedOver = (db: SqlJsDatabase): Row[] => marketingRecords(db, 'message').filter(row => row.team === SERVICES_TEAM && row.teamRef).map((row): Row => ({
  id: row.id, ref: row.teamRef, fromMarketing: true, name: text(row.from) || 'Guest', description: row.message, kind: row.serviceKind || (row.feeling === 'Positive' ? 'Compliment' : 'Complaint'), channel: row.source, location: row.serviceSite || '',
  submittedDate: row.teamAt || row.receivedAt, due: row.serviceDue || '', status: row.status === 'Closed' ? 'Closed' : row.repliedAt ? 'Replied' : row.serviceStatus || 'New', investigation: row.serviceNote || '', owner: row.serviceOwner || '',
  response: row.reply || '', repliedAt: row.repliedAt || '', repliedBy: row.repliedBy || '', closedDate: row.closedAt || '', linkedKind: row.serviceLinkKind || '', linkedId: row.serviceLinkId || '', teamNote: row.teamNote || '', marketingRef: row.id, rating: row.rating || '',
}));
export const feedbackRows = (db: SqlJsDatabase): Row[] => [...tableRows(db, 'service_complaints').map((row): Row => ({ ...row, ref: row.id })), ...handedOver(db)];
/** Government requests with their reply letter as it stands in Administration. */
export function requestRows(db: SqlJsDatabase): Row[] {
  const letters = new Map(tableRows(db, 'admin_letters').map(row => [row.id, row]));
  return tableRows(db, 'service_gov_requests').map((row): Row => {
    const letter = letters.get(row.letterId);
    return { ...row, letter: letter ? { id: letter.id, letterNo: letter.letterNo || row.letterNumber, status: letter.status, sentDate: letter.sentDate || '', date: letter.date || '' } : null };
  });
}
/** Fines this department asked Destinations to confirm, by their id there, without the offender's papers. */
const finesNow = (db: SqlJsDatabase) => new Map(tableRows(db, 'fines').map(row => [text(row.id), row]));
export const violationRows = (db: SqlJsDatabase): Row[] => {
  const fines = finesNow(db);
  return svcRecords(db, 'violation').map((row): Row => {
    const fine = fines.get(text(row.fineId));
    return { ...row, ...(fine ? { fineNo: fine.fineNo || fine.id, amount: num(fine.amount), fineStatus: fine.status, invoiceId: fine.invoiceId || '', status: fine.status === 'Cancelled' ? 'Cancelled' : 'Open' } : {}) };
  });
};

/* ── How fast each service is given ────────────────────────────────────── */

/** Working days for every case that has both a start and an end on record this year; the days a customer took to pay do not count. */
export function serviceTimes(db: SqlJsDatabase, today: string, policy: AttendancePolicy): Record<string, number[]> {
  const year = today.slice(0, 4);
  const times: Record<string, number[]> = Object.fromEntries(SERVICES.map(service => [service.id, []]));
  const invoices = new Map(invoiceRows(db).map(row => [row.id, row]));
  for (const permit of tableRows(db, 'permits')) {
    const service = serviceOf(permit);
    if (!service || !permit.sentAt || !permit.issuedAt || !dubaiDay(permit.issuedAt).startsWith(year)) continue;
    const paidOn = text(invoices.get(permit.invoiceId)?.paidOn);
    const waited = permit.approvedAt && paidOn ? workDays(dubaiDay(permit.approvedAt), paidOn, policy) : 0;
    times[service].push(Math.max(0, workDays(dubaiDay(permit.sentAt), dubaiDay(permit.issuedAt), policy) - waited));
  }
  for (const guide of tableRows(db, 'service_guides')) if (guide.sentAt && guide.licensedAt && dubaiDay(guide.licensedAt).startsWith(year)) times.guide.push(workDays(dubaiDay(guide.sentAt), dubaiDay(guide.licensedAt), policy));
  for (const item of feedbackRows(db)) if (item.kind === 'Complaint' && item.submittedDate && item.repliedAt && dubaiDay(item.repliedAt).startsWith(year)) times.complaint.push(workDays(dubaiDay(item.submittedDate), dubaiDay(item.repliedAt), policy));
  return times;
}
export function servicePerformance(db: SqlJsDatabase, today: string, policy: AttendancePolicy): ServiceResult[] {
  const times = serviceTimes(db, today, policy);
  const saved = new Map(svcRecords(db, 'standard').map(row => [row.id, row]));
  const faces = meterSince(svcRecords(db, 'meter'), today);
  const shopper = svcRecords(db, 'mystery').filter(row => day(row.date).startsWith(today.slice(0, 4)));
  return SERVICES.map((service): ServiceResult => {
    const own = saved.get('std:' + service.id) || {};
    const target = num(own.target) || service.days;
    const taken = times[service.id];
    const visits = shopper.filter(row => row.service === service.name);
    return {
      ...service, target, count: taken.length, actual: taken.length ? taken.reduce((a, b) => a + b, 0) / taken.length : null, onTime: taken.length ? taken.filter(n => n <= target).length / taken.length : null, happy: happyShare(faces.filter(row => row.service === service.name)),
      mystery: visits.length ? visits.reduce((sum, row) => sum + num(row.score), 0) / visits.length : null, status: serviceStage(taken, target), fix: text(own.fix), fixOwner: text(own.fixOwner), fixDue: day(own.fixDue),
    };
  });
}

/* ── Alerts ────────────────────────────────────────────────────────────── */

export interface Alert { users: string[]; title: string; message: string; dedupeKey?: string }
export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users)) {
    try {
      await addNotification({ user, type: 'services', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[services alert]', cause); }
  }
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Services access is required.';
const HISTORY = 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM services_audit_log ORDER BY date DESC, rowid DESC LIMIT 4000';

/** Everything the Services pages show, or one stored file with `?file=`. Finance reads the money it signs only. */
export async function servicesRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me = { ...user, username };
    const staff = isServicesStaff(me);
    if (!staff && !financeSeat(user)) return NextResponse.json({ error: DENIED }, { status: 403 });
    const today = dubaiToday();
    const changes = svcRecords(db, 'budget-change');
    const purchases = purchaseRows(db);
    const invoices = invoiceRows(db);
    const open = new Set([...changes, ...purchases, ...invoices].map(row => text(row.id)));

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'services_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!staff && !open.has(text(file.recordId))) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }

    const accounts = await accountList();
    const seats = Object.entries(SERVICES_SEATS).filter(([, holds]) => holds(me)).map(([seat]) => seat);
    // A decision may also be made for somebody who is out of office.
    const covering: { seat: string; who: string[] }[] = [];
    for (const [seat, holds] of Object.entries(SERVICES_SEATS)) {
      if (seats.includes(seat)) continue;
      const pick = await pickApprover({ ...me, name: user.name || undefined }, holds, [], 'reading');
      if (pick?.onBehalfOf) covering.push({ seat, who: [pick.onBehalfOf, text(pick.profile.name)] });
    }
    const visible = (rows: Row[]) => staff ? rows : rows.filter(row => open.has(text(row.recordId)));
    const base = {
      today, now: new Date().toISOString(), staff, seats, covering, ownHead: hasOwnHead(accounts), names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
      budgetChanges: changes, purchases, invoices, lines: linesNow(db, today), financeBudget: financeBudget(db, today.slice(0, 4)), costs: svcRecords(db, 'cost'),
      files: visible(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM services_files ORDER BY uploadedAt DESC')),
      comments: visible(svcRecords(db, 'comment')), history: visible(sqlRows(db, HISTORY)),
    };
    if (!staff) return base;
    const guides = tableRows(db, 'service_guides');
    return {
      ...base, settings: servicesSettings(db), webAddress: trainingSettings(db).address,
      officers: accounts.filter(person => !isSystemAdministrator(person)).map((person): Row => ({ id: person.username, name: person.name, dept: person.dept || '' })), team: accounts.filter(person => inDepartment(person, ...DEPTS)).map(person => person.name),
      sites: liveSites(db).map((site): Row => ({ id: site.id, name: site.name, latitude: site.latitude ?? '', longitude: site.longitude ?? '' })),
      permits: tableRows(db, 'permits'), operators: operatorRows(db), guides, guideHours: svcRecords(db, 'guide-hours'),
      inspections: svcRecords(db, 'inspection'), violations: violationRows(db), reviews: svcRecords(db, 'review'), notices: svcRecords(db, 'notice'), rules: svcRecords(db, 'fee-rule'), requests: svcRecords(db, 'paper-request'), reminders: svcRecords(db, 'reminder'),
      government: requestRows(db), feedback: feedbackRows(db), meter: svcRecords(db, 'meter'), mystery: svcRecords(db, 'mystery'), services: servicePerformance(db, today, workPolicy(db)),
    };
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface ServicesCommand extends ProjectCommand {
  today: string;
  staff: boolean;
  settings: ServicesSettings;
  policy: AttendancePolicy;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  covering: string[];
  accounts: Account[];
  alerts: Alert[];
}
const DECISIONS = ['approve', 'return', 'reject'];

/** One change to a Services register: one transaction, one audit line and one line in the department's history. */
export async function servicesCommand(req: NextRequest, area: string, run: (cmd: ServicesCommand) => CommandResult) {
  const seats: string[] = [];
  const covering: string[] = [];
  const accounts: Account[] = [];
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, 'services-' + area, base => {
    const cmd: ServicesCommand = { ...base, seats, covering, accounts, alerts, staff: isServicesStaff({ ...base.user, username: base.username }), today: dubaiToday(), settings: servicesSettings(base.db), policy: workPolicy(base.db) };
    // Finance signs money and may write on it; everything else belongs to the team and its approvers.
    if (!cmd.staff && !(DECISIONS.includes(cmd.action) && seats.length) && !(area === 'notes' && seats.includes(FINANCE))) refuse(DENIED, 403);
    const result = run(cmd);
    putRow(cmd.db, 'services_audit_log', { id: `SAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...new Set([...result.stamps, 'services_records', 'services_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    accounts.push(...await accountList());
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of Object.entries(SERVICES_SEATS)) {
      if (holds(me)) { seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Services', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats.push(seat);
      covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
  if (response.ok && alerts.length) await sendAlerts(alerts, by);
  return response;
}

/** Tells whoever must act next, or named people, once the change is saved. */
export function alertSeat(cmd: ServicesCommand, seat: string, title: string, message: string, except: unknown[] = []) {
  cmd.alerts.push({ users: seatHolders(cmd.accounts, seat, [cmd.username, ...except]).map(user => user.username), title, message });
}
export function alertPeople(cmd: ServicesCommand, people: unknown[], title: string, message: string) {
  const users = cmd.accounts.filter(user => user.username !== cmd.username && people.some(who => same(who, user.username) || same(who, user.name))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message });
}

/** One number series for feedback, whether it was logged here or came from the Marketing inbox. */
export const nextFeedbackNumber = (db: SqlJsDatabase) => nextSvcNumber(db, [...tableRows(db, 'service_complaints').map(row => row.id), ...marketingRecords(db, 'message').map(row => row.teamRef)], 'CMP-');
/** What Marketing writes on a message it hands to Services: the number and the last day for a reply. */
export const handOver = (db: SqlJsDatabase, now: string, feeling: unknown): Row => ({ teamRef: nextFeedbackNumber(db), teamAt: now, serviceDue: feeling === 'Positive' ? '' : addWorkDays(dubaiDay(now), REPLY_DAYS, workPolicy(db)) });
export const servicesPeople = (accounts: Account[]) => [...new Set([...staffNames(accounts), ...seatHolders(accounts, HEAD).map(user => user.username)])];
