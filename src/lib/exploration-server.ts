import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { siteStage } from '@/lib/destination-rules';
import { alarmLevel, budgetLines, FINANCE, HEAD, isManagerTitle, lateBy, listOf, MAIN, nextDue, num, RISK, text } from '@/lib/exploration-rules';
import { budgetCodec } from '@/lib/finance-datasets';
import { financePurchaseInvoicePrefix } from '@/lib/finance-purchase-posting';
import { approvedLeave } from '@/lib/leave-days';
import { dubaiToday, fileResponse, financeSeat, parseData, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, clean, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { cleanMedia } from '@/lib/media-privacy';
import { parseProjectJson } from '@/lib/project-workspace';
import { dutyState } from '@/lib/training-links';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';

/*
 * What every Exploration register shares: who belongs to the team and who may
 * decide, the records and files, the people with their certificates, the watch
 * over the teams in the field, and the one snapshot the pages load.
 */

/** The name Finance's budgets and purchase requests carry for this department. */
export const DEPARTMENT = 'Exploration';
const DEPTS = ['Exploration', 'Exploration Office'];
const same = (a: unknown, b: unknown) => !!text(a) && normalizeAccess(a) === normalizeAccess(b);
const working = (row: Row) => normalizeAccess(row.status || 'active') === 'active';

/* ── Who may do what ───────────────────────────────────────────────────── */

export type Account = AccessActor & { username: string; name: string; email?: string };
export async function accountList(): Promise<Account[]> {
  const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
  return users.flatMap(user => user?.name && normalizeAccess(user.status || 'active') === 'active' ? [user as Account] : []);
}
type Person = AccessActor & { username?: string; email?: unknown };
/** HR names the Exploration Office Manager in the job title; that person may sit in another department. */
export function isTitleManager(db: SqlJsDatabase, user: Person): boolean {
  const cards = queryAll(db, 'employees').filter(row => working(row) && [row.role, row.designation].some(isManagerTitle));
  if (!cards.length) return false;
  const email = text(user.email) || text(queryAll(db, 'erp_users').find(row => same(row.username, user.username))?.email);
  return cards.some(card => same(card.email, email) || (!text(card.email) && same(card.name, user.name)));
}
/** The people the exact place of a find is shown to. */
export const inTeam = (db: SqlJsDatabase, user: Person) => inDepartment(user, ...DEPTS) || isTitleManager(db, user);
export const isExplorationStaff = (db: SqlJsDatabase, user: Person) => hasOrganizationAccess(user) || inTeam(db, user);
const ownHead = (db: SqlJsDatabase, user: Person) => (inDepartment(user, ...DEPTS) && normalizeAccess(user.role) === 'manager') || isTitleManager(db, user);
export const EXPLORATION_SEATS: Record<string, (db: SqlJsDatabase, user: Person) => boolean> = {
  [RISK]: isExplorationStaff, [HEAD]: (db, user) => hasOrganizationAccess(user) || ownHead(db, user), [FINANCE]: (_db, user) => financeSeat(user), [MAIN]: (_db, user) => hasOrganizationAccess(user),
};
export const hasOwnHead = (db: SqlJsDatabase, accounts: Account[]) => accounts.some(user => !hasOrganizationAccess(user) && ownHead(db, user));

/** The people who hold a seat; the department's own people come before the organisation's managers. */
export function seatHolders(db: SqlJsDatabase, accounts: Account[], seat: string, except: unknown[] = []): Account[] {
  const all = accounts.filter(user => EXPLORATION_SEATS[seat]?.(db, user) && !except.some(who => same(who, user.username) || same(who, user.name)));
  const own = all.filter(user => !hasOrganizationAccess(user) && !isSystemAdministrator(user));
  const people = all.filter(user => !isSystemAdministrator(user));
  return own.length ? own : people.length ? people : all;
}
/** What a person opens by job title; whoever covers that person gets the approvals page. */
export const explorationDoors = (db: SqlJsDatabase, user: Person, covered: string[] = []) => isTitleManager(db, user) ? ['exploration', 'exploration-approvals'] : covered.some(username => isTitleManager(db, { username })) ? ['exploration-approvals'] : [];

/* ── Records and files ─────────────────────────────────────────────────── */

export const expRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM exploration_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveExpRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM exploration_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO exploration_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
/** The next number of a series; the department's history is read too, so a deleted record's number never comes back. */
export function nextNumberIn(db: SqlJsDatabase, log: string, refs: unknown[], prefix: string, pad: number) {
  const seen = [...refs, ...(db.exec(`SELECT DISTINCT entityId FROM ${log} WHERE entityId LIKE ?`, [prefix + '%'])[0]?.values.flat() || [])];
  const top = Math.max(0, ...seen.map(ref => Number(text(ref).startsWith(prefix) ? text(ref).slice(prefix.length) : NaN)).filter(Number.isInteger));
  return prefix + String(top + 1).padStart(pad, '0');
}
/** EXP-2026-034 */
export const nextExpNumber = (db: SqlJsDatabase, refs: unknown[], prefix: string, pad = 3) => nextNumberIn(db, 'exploration_audit_log', refs, prefix, pad);

const GPX_LIMIT = 5 * 1024 * 1024;
const isGpx = (item: Row) => /\.gpx$/i.test(clean(item?.name, 240));
/** Dropped files split into GPX tracks and everything else. */
function splitFiles(files: unknown): { tracks: { name: string; xml: string; bytes: Uint8Array }[]; rest: string } {
  const list = parseProjectJson<unknown>(files, []);
  const all = Array.isArray(list) ? list as Row[] : [];
  if (all.length > 10) refuse('Attach up to 10 files at a time.');
  return {
    rest: JSON.stringify(all.filter(item => !isGpx(item))),
    tracks: all.filter(isGpx).map(item => {
      const bytes = Buffer.from(String(item?.data || '').split(',')[1] || '', 'base64');
      if (!bytes.length || bytes.length > GPX_LIMIT) refuse('A GPX file must be up to 5 MB.', 413);
      return { name: clean(item.name, 240).replace(/[\r\n]/g, ''), xml: bytes.toString('utf8'), bytes: new Uint8Array(bytes) };
    }),
  };
}
/** The GPX files among the dropped files. */
export const tracksOf = (files: unknown) => splitFiles(files).tracks;
export interface FileRules { video?: boolean; gpx?: boolean; private?: boolean }
/** Saves the dropped files on a record. `private` takes the place out of pictures and clips. */
export function saveExpFiles(cmd: ProjectCommand, files: unknown, recordId: string, rules: FileRules = {}): string[] {
  const { tracks, rest } = splitFiles(files);
  if (tracks.length && !rules.gpx) refuse('Attach PDF, JPG or PNG files.', 415);
  return [...tracks, ...checkedFiles(rest, rules.video)].map(({ name, bytes }) => {
    const id = randomUUID();
    const content = rules.private ? cleanMedia(name, bytes) : bytes;
    cmd.db.run('INSERT INTO exploration_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [id, recordId, name, content.length, cmd.actorName, cmd.now, content]);
    return id;
  });
}
export const hasExpFiles = (db: SqlJsDatabase, recordId: string) => db.exec('SELECT 1 FROM exploration_files WHERE recordId = ? LIMIT 1', [recordId]).length > 0;

/* ── People ────────────────────────────────────────────────────────────── */

export const NO_END = '2999-12-31';
/**
 * The team: every active Exploration employee, and whoever was added. HR owns
 * the person; a certificate in Training is the proof and wins over the card.
 */
export function memberRows(db: SqlJsDatabase, today: string): Row[] {
  const staff = queryAll(db, 'employees').filter(row => row.name);
  const cards = tableRows(db, 'exploration_team').filter(card => !Number(card.removed || 0));
  const ids = [...new Set([...staff.filter(row => working(row) && DEPTS.some(dept => same(row.dept, dept))).map(row => text(row.id)), ...cards.map(card => text(card.id))])];
  return ids.map((id): Row => {
    const card = cards.find(row => row.id === id) || {};
    const person = staff.find(row => row.id === id);
    if (!person) return { ...card, id, outside: true, active: Number(card.active ?? 1) !== 0, leave: [] };
    const aid = dutyState(db, id, 'First aid', today);
    const rope = dutyState(db, id, 'Rope access', today);
    return {
      ...card, id, empId: id, name: person.name, phone: card.phone || person.phone || '', active: working(person), listed: !!card.id,
      ...(aid.state === 'none' ? {} : { firstAid: card.firstAid && card.firstAid !== 'None' ? card.firstAid : aid.course, aidUntil: aid.until || NO_END, aidFrom: 'Training' }),
      ...(rope.state === 'none' ? {} : { ropeLevel: hasLevel(card.ropeLevel) ? card.ropeLevel : rope.course, ropeUntil: rope.until || NO_END, ropeFrom: 'Training' }),
      leave: approvedLeave(db, person, today, `${Number(today.slice(0, 4)) + 1}-12-31`),
    };
  });
}
const hasLevel = (value: unknown) => !!text(value) && value !== 'None';

/* ── Money ─────────────────────────────────────────────────────────────── */

/** Equipment requests with the stage Finance has taken their purchase to. */
export function equipmentRows(db: SqlJsDatabase): Row[] {
  const purchases = queryAll(db, 'purchase_requests');
  const invoices = queryAll(db, 'supplier_invoices').filter(row => row.status === 'Paid');
  return expRecords(db, 'equipment').map((row): Row => {
    if (!row.purchaseId) return row;
    const invoice = invoices.find(item => text(item.reference) === financePurchaseInvoicePrefix + text(row.purchaseId));
    const at = text(purchases.find(item => item.id === row.purchaseId)?.status);
    return { ...row, finance: invoice ? 'Paid' : ['Ordered', 'Received'].includes(at) ? 'LPO issued' : at === 'Rejected' ? 'Rejected by Finance' : 'With Finance', ...(invoice ? { paidAmount: num(invoice.totalAmount) || num(row.amount) } : {}) };
  });
}
export const linesNow = (db: SqlJsDatabase, today: string) =>
  budgetLines({ lines: expRecords(db, 'line'), missions: tableRows(db, 'exploration_missions'), equipment: equipmentRows(db), costs: expRecords(db, 'cost') }, today.slice(0, 4));
/** What Finance has given Exploration for the year (active budgets). */
export const financeBudget = (db: SqlJsDatabase, year: string) => queryAll(db, 'finance_budgets')
  .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
  .filter(budget => DEPTS.some(dept => same(dept, budget.department)) && budget.status === 'Active' && String(budget.fiscalYear) === year)
  .reduce((sum, budget) => sum + num(budget.totalAllocated), 0);

/* ── Links with Destinations ───────────────────────────────────────────── */

/** The sites Destinations keeps closed today, by their id there. */
export function closedThere(db: SqlJsDatabase, today: string): string[] {
  const ids = tableRows(db, 'exploration_sites').map(site => text(site.destId)).filter(Boolean);
  if (!ids.length) return [];
  const warnings = tableRows(db, 'warnings');
  return ids.filter(id => siteStage(id, warnings, today) === 'Closed');
}
/** Fines written on routes that were handed over, without who was fined. */
export function routeFines(db: SqlJsDatabase): Row[] {
  const sites = new Map(tableRows(db, 'exploration_sites').filter(site => site.destId).map(site => [text(site.destId), site]));
  return sites.size ? tableRows(db, 'fines').filter(fine => sites.has(text(fine.destId))).map((fine): Row => {
    const site = sites.get(text(fine.destId))!;
    return { id: `fine:${text(fine.id)}`, ref: text(fine.fineNo) || text(fine.id), siteId: site.id, place: site.name, what: text(fine.violationCategory) || 'Fine', at: fine.dateTime, amount: num(fine.amount), status: text(fine.status), paymentStatus: text(fine.paymentStatus) };
  }) : [];
}

/* ── Alerts ────────────────────────────────────────────────────────────── */

export interface Alert { users: string[]; title: string; message: string; dedupeKey?: string }
export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users)) {
    try {
      await addNotification({ user, type: 'exploration', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[exploration alert]', cause); }
  }
}
const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
export const teamsOut = (db: SqlJsDatabase) => expRecords(db, 'team').filter(team => team.status === 'Out');
/**
 * Who must hear about a team that is late or asked for help. Each stage is told
 * once for each due time. The ERP tells people; it never calls the rescue itself.
 */
export function fieldAlerts(db: SqlJsDatabase, accounts: Account[], now: number, teams = teamsOut(db)): Alert[] {
  return teams.flatMap((team): Alert[] => {
    const level = alarmLevel(team, now);
    if (!level) return [];
    const heads = seatHolders(db, accounts, HEAD).map(user => user.username);
    const duty = accounts.filter(user => same(user.username, team.dutyOfficer)).map(user => user.username);
    const main = accounts.filter(user => hasOrganizationAccess(user) && !isSystemAdministrator(user)).map(user => user.username);
    const users = [...(duty.length ? duty : heads), ...(level > 1 ? heads : []), ...(level > 2 ? main : [])];
    const asked = ['Need help', 'SOS'].includes(text(team.lastMessage));
    const last = team.lastPosition ? ` Last position: ${team.lastPosition}.` : '';
    return [{
      users: [...new Set(users)], title: asked ? `${team.lastMessage}: ${team.name}` : level === 3 ? 'No contact for 2 hours' : 'Missed check-in',
      message: asked ? `${team.name} on ${team.missionName} sent "${team.lastMessage}" at ${clock(Date.parse(text(team.lastAt)))}.${last}${level === 3 ? ' Call Police search and rescue, 999.' : ''}`
        : `${team.name} on ${team.missionName} was due at ${clock(nextDue(team))} and is ${lateBy(team, now)} minutes late.${last}${level === 3 ? ' Call Police search and rescue, 999.' : ' Call the team now.'}`,
      dedupeKey: `exp-late:${team.id}:${team.lastAt || 'start'}:${level}`,
    }];
  });
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Exploration access is required.';
const HISTORY = 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM exploration_audit_log ORDER BY date DESC, rowid DESC LIMIT 4000';

/** Everything the Exploration pages show, or one stored file with `?file=`. Finance reads what it signs only. */
export async function explorationRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me = { ...user, username };
    const team = inTeam(db, me);
    const staff = team || hasOrganizationAccess(user);
    const finance = !staff && financeSeat(user);
    if (!staff && !finance) return NextResponse.json({ error: DENIED }, { status: 403 });
    const today = dubaiToday();
    const now = new Date();
    const missions = tableRows(db, 'exploration_missions').filter(row => staff || listOf(row.chain).includes(FINANCE));
    const equipment = equipmentRows(db);
    const changes = expRecords(db, 'budget-change');
    const open = new Set([...missions, ...equipment, ...changes].map(row => text(row.id)));

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'exploration_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!staff && !open.has(text(file.recordId))) return NextResponse.json({ error: DENIED }, { status: 403 });
      // Only the team may learn from a picture where it was taken.
      return fileResponse(team ? file : { ...file, content: cleanMedia(text(file.name), file.content) }, req.nextUrl.searchParams.has('show'));
    }

    const accounts = await accountList();
    const seats = Object.entries(EXPLORATION_SEATS).filter(([, holds]) => holds(db, me)).map(([seat]) => seat);
    // A decision may also be made for somebody who is out of office.
    const covering: { seat: string; who: string[] }[] = [];
    for (const [seat, holds] of Object.entries(EXPLORATION_SEATS)) {
      if (seats.includes(seat)) continue;
      const pick = await pickApprover({ ...me, name: user.name || undefined }, person => holds(db, person), [], 'reading');
      if (pick?.onBehalfOf) covering.push({ seat, who: [pick.onBehalfOf, text(pick.profile.name)] });
    }
    const visible = (rows: Row[]) => staff ? rows : rows.filter(row => open.has(text(row.recordId)));
    const base = {
      today, now: now.toISOString(), staff, places: team, seats, covering, ownHead: hasOwnHead(db, accounts), names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
      officers: accounts.filter(person => !isSystemAdministrator(person)).map((person): Row => ({ id: person.username, name: person.name, dept: person.dept || '' })),
      missions, equipment, budgetChanges: changes, lines: linesNow(db, today), financeBudget: financeBudget(db, today.slice(0, 4)), costs: expRecords(db, 'cost'),
      decisions: expRecords(db, 'decision').filter(row => staff || open.has(text(row.refId))),
      files: visible(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM exploration_files ORDER BY uploadedAt DESC')),
      comments: visible(expRecords(db, 'comment')), history: visible(sqlRows(db, HISTORY)),
    };
    if (!staff) return base;

    // The job looks every two minutes; opening a page looks at once.
    await sendAlerts(fieldAlerts(db, accounts, now.getTime()), 'system');
    const spots = team ? new Map(expRecords(db, 'find-place').map(row => [row.id, row])) : new Map<unknown, Row>();
    return {
      ...base,
      teams: expRecords(db, 'team'), checkins: expRecords(db, 'checkin'), reroutes: expRecords(db, 'reroute'),
      sites: tableRows(db, 'exploration_sites'), surveys: expRecords(db, 'survey'), checks: expRecords(db, 'check'), warnings: expRecords(db, 'warning'), closedThere: closedThere(db, today),
      finds: tableRows(db, 'exploration_petroglyphs').map((find): Row => { const spot = spots.get(find.id); return { ...find, ...(spot ? { latitude: spot.latitude, longitude: spot.longitude } : {}) }; }),
      findChecks: expRecords(db, 'find-check'), protections: expRecords(db, 'protection'),
      reports: tableRows(db, 'exploration_reports'), incidents: expRecords(db, 'incident'), fines: routeFines(db),
      members: memberRows(db, today), kit: expRecords(db, 'kit'), kitChecks: expRecords(db, 'kit-check'), schedules: expRecords(db, 'report'),
      employees: queryAll(db, 'employees').filter(row => working(row) && row.name).map((row): Row => ({ id: row.id, name: row.name, dept: row.dept || '' })),
      courses: tableRows(db, 'training_courses').filter(row => !Number(row.softDeleted || 0) && row.name && row.status === 'Published').map((row): Row => ({ id: row.id, name: row.name })),
      training: tableRows(db, 'training_enrollments').filter(row => ['Requested', 'Manager approved', 'Enrolled', 'Waitlisted'].includes(text(row.status))).map((row): Row => ({ empId: row.studentId, course: row.courseName, session: row.batchName || '', status: row.status })),
    };
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface ExplorationCommand extends ProjectCommand {
  today: string;
  staff: boolean;
  /** In the team itself: may see and type the exact place of a find. */
  team: boolean;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  covering: string[];
  accounts: Account[];
  alerts: Alert[];
}
const DECISIONS = ['approve', 'return', 'reject'];

/** One change to an Exploration register: one transaction, one audit line and one line in the department's history. */
export async function explorationCommand(req: NextRequest, area: string, run: (cmd: ExplorationCommand) => CommandResult) {
  const seats: string[] = [];
  const covering: string[] = [];
  const accounts: Account[] = [];
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, 'exploration-' + area, base => {
    const me = { ...base.user, username: base.username };
    const cmd: ExplorationCommand = { ...base, seats, covering, accounts, alerts, staff: isExplorationStaff(base.db, me), team: inTeam(base.db, me), today: dubaiToday() };
    // Finance signs money and may write on it; everything else belongs to the team and its approvers.
    if (!cmd.staff && !(DECISIONS.includes(cmd.action) && seats.length) && !(area === 'notes' && seats.includes(FINANCE))) refuse(DENIED, 403);
    const result = run(cmd);
    putRow(cmd.db, 'exploration_audit_log', { id: `XAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...new Set([...result.stamps, 'exploration_records', 'exploration_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    accounts.push(...await accountList());
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of Object.entries(EXPLORATION_SEATS)) {
      if (holds(cmd.db, me)) { seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, person => holds(cmd.db, person), [], { module: 'Exploration', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats.push(seat);
      covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
  if (response.ok && alerts.length) await sendAlerts(alerts, by);
  return response;
}

/** Tells whoever must act next, or named people, once the change is saved. */
export function alertSeat(cmd: ExplorationCommand, seat: string, title: string, message: string, except: unknown[] = []) {
  cmd.alerts.push({ users: seatHolders(cmd.db, cmd.accounts, seat, [cmd.username, ...except]).map(user => user.username), title, message });
}
export function alertPeople(cmd: ExplorationCommand, people: unknown[], title: string, message: string) {
  const users = cmd.accounts.filter(user => user.username !== cmd.username && people.some(who => same(who, user.username) || same(who, user.name))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message });
}
