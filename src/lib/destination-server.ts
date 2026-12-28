import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, saveDb } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { budgetLines, FINANCE, HEAD, MAIN, maskId, missedCheckIn, num, rangerStage, SETTINGS, shiftActive, siteStage, SUPERVISOR, warningOpen, type DestinationSettings } from '@/lib/destination-rules';
import { gpsOf, nextDue, teamStage } from '@/lib/exploration-rules';
import { expRecords } from '@/lib/exploration-server';
import { budgetCodec } from '@/lib/finance-datasets';
import { paidPurchases } from '@/lib/finance-purchase-posting';
import { dubaiToday, fileResponse, financeSeat, parseData, saveRow, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, nextRef, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import type { FieldTeam } from '@/lib/site-map';
import { approvedLeave } from '@/lib/leave-days';
import { dutyState } from '@/lib/training-links';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';

/*
 * What every Destinations register shares: who may read and decide, the newer
 * records (destination_records) and files (destination_files), the money taken
 * from Finance, the alerts, and the one snapshot the pages load.
 */

export const SETTINGS_KEY = 'destinations_v2';
/** The name Finance's budgets and purchase requests carry for this department. */
export const DEPARTMENT = 'Destination';
const DEPTS = ['Destination', 'Destination Admin', 'Rangers'];
const isRole = (user: AccessActor, role: string) => normalizeAccess(user.role) === role;

export const isDestinationStaff = (user: AccessActor) => hasOrganizationAccess(user) || inDepartment(user, ...DEPTS);
export const supervisorSeat = (user: AccessActor) => hasOrganizationAccess(user) || (inDepartment(user, ...DEPTS) && (isRole(user, 'supervisor') || isRole(user, 'manager')));
export const headSeat = (user: AccessActor) => hasOrganizationAccess(user) || (inDepartment(user, 'Destination', 'Destination Admin') && isRole(user, 'manager'));
export const DESTINATION_SEATS: Record<string, (user: AccessActor) => boolean> = { [SUPERVISOR]: supervisorSeat, [HEAD]: headSeat, [FINANCE]: financeSeat, [MAIN]: hasOrganizationAccess };

/* ── Records and files ─────────────────────────────────────────────────── */

export const destRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM destination_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]) => ({ createdAt, ...parseData(data), id }));

export function saveDestRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM destination_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO destination_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}

/** The next number of a series; the history is read too, so a deleted record's number never comes back. */
export const nextDestNumber = (db: SqlJsDatabase, refs: unknown[], prefix: string) => nextRef([
  ...refs, ...(db.exec('SELECT DISTINCT entityId FROM destination_audit_log WHERE entityId LIKE ?', [prefix + '%'])[0]?.values.flat() || []),
], prefix);

export function saveDestFiles(cmd: ProjectCommand, files: unknown, recordId: string) {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) {
    cmd.db.run('INSERT INTO destination_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)',
      [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  }
  return list.length;
}
export const hasDestFiles = (db: SqlJsDatabase, recordId: string) => db.exec('SELECT 1 FROM destination_files WHERE recordId = ? LIMIT 1', [recordId]).length > 0;

export function destinationSettings(db: SqlJsDatabase): DestinationSettings {
  const saved = parseData(queryAll(db, 'destination_settings').find(row => row.key === SETTINGS_KEY)?.value);
  return { ...SETTINGS, ...Object.fromEntries(Object.keys(SETTINGS).filter(key => saved[key] !== undefined && saved[key] !== null).map(key => [key, saved[key]])) } as DestinationSettings;
}

export const liveSites = (db: SqlJsDatabase) => tableRows(db, 'destinations').filter(row => !Number(row.softDeleted || 0));

/* ── Rangers ───────────────────────────────────────────────────────────── */

const onLeaveNow = (db: SqlJsDatabase, person: Row, today: string) => approvedLeave(db, person, today, today).length > 0;

/** The active employees of the Rangers department, with their radio and certificate on top. HR stays the owner of the person. */
export function rangerRows(db: SqlJsDatabase, today: string): Row[] {
  const cards = tableRows(db, 'destination_rangers');
  return queryAll(db, 'employees').filter(row => normalizeAccess(row.dept) === 'rangers' && normalizeAccess(row.status || 'active') === 'active' && row.name).map((person): Row => {
    const card = cards.find(row => row.empId === person.id) || {};
    // A certificate in Training is the proof; the date typed on the card counts only until there is one.
    const aid = dutyState(db, person.id, 'First aid', today);
    return { rangerNo: '', radio: '', certificationExpiry: '', ...card, ...(aid.state === 'none' ? {} : { certificationExpiry: aid.until, certificateFrom: 'Training' }), id: person.id, empId: person.id, name: person.name, phone: card.phone || person.phone || '', onLeave: onLeaveNow(db, person, today) };
  });
}

/* ── Money, with what Finance has paid ─────────────────────────────────── */

/** Works and stock orders with the stage Finance has taken their purchase to. */
function withPurchase(db: SqlJsDatabase, rows: Row[]): Row[] {
  const purchases = new Map(queryAll(db, 'purchase_requests').map(row => [String(row.id), row]));
  const paid = paidPurchases(queryAll(db, 'supplier_invoices'));
  return rows.map((row): Row => {
    if (!row.purchaseId) return row;
    const invoice = paid.get(String(row.purchaseId));
    const at = String(purchases.get(String(row.purchaseId))?.status || '');
    return {
      ...row, finance: invoice ? 'Paid' : ['Ordered', 'Received'].includes(at) ? 'LPO issued' : at === 'Rejected' ? 'Rejected by Finance' : 'With Finance',
      ...(invoice ? { paidAmount: num(invoice.totalAmount) || num(row.approvedCost) || num(row.cost), paidAt: invoice.paidDate || invoice.paymentDate || '' } : {}),
    };
  });
}
export const workRows = (db: SqlJsDatabase) => withPurchase(db, tableRows(db, 'destination_work_orders').filter(row => !Number(row.softDeleted || 0)));
export const orderRows = (db: SqlJsDatabase) => withPurchase(db, destRecords(db, 'order'));
export const linesNow = (db: SqlJsDatabase, today: string) =>
  budgetLines({ budgets: tableRows(db, 'destination_budgets'), works: workRows(db), orders: orderRows(db), costs: tableRows(db, 'destination_costs') }, today);

/** What Finance has given Destinations for the year (active budgets). */
export const financeBudget = (db: SqlJsDatabase, year: string) => queryAll(db, 'finance_budgets')
  .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
  .filter(budget => DEPTS.some(dept => normalizeAccess(dept) === normalizeAccess(budget.department)) && budget.status === 'Active' && String(budget.fiscalYear) === year)
  .reduce((sum, budget) => sum + num(budget.totalAllocated), 0);

/* ── Accounts and alerts ───────────────────────────────────────────────── */

export type Account = AccessActor & { username: string; name: string };
export async function accountList(): Promise<Account[]> {
  const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
  return users.flatMap(user => user?.name && normalizeAccess(user.status || 'active') === 'active' ? [user as Account] : []);
}
/** The people who hold a seat; the department's own manager comes before the organisation's managers. */
export function seatHolders(accounts: Account[], seat: string, except: unknown[] = []): Account[] {
  const skip = except.map(normalizeAccess).filter(Boolean);
  const all = accounts.filter(user => DESTINATION_SEATS[seat]?.(user) && !skip.includes(normalizeAccess(user.username)) && !skip.includes(normalizeAccess(user.name)));
  const own = all.filter(user => !hasOrganizationAccess(user) && !isSystemAdministrator(user));
  const people = all.filter(user => !isSystemAdministrator(user));
  return own.length ? own : people.length ? people : all;
}

export interface Alert { users: string[]; title: string; message: string; dedupeKey?: string }
export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users)) {
    try {
      await addNotification({ user, type: 'destination', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[destination alert]', cause); }
  }
}

/* ── What the clock changes ────────────────────────────────────────────── */

/**
 * Keeps the stored words the dashboards read in step with the calendar: a
 * warning whose last day has passed ends (a closure never does), each site
 * carries its current stage, and each ranger card says who is on duty.
 */
export function syncStages(db: SqlJsDatabase, today: string, now: string): boolean {
  let changed = false;
  const warnings = tableRows(db, 'warnings');
  for (const warning of warnings) {
    const until = String(warning.reviewDate || '').slice(0, 10);
    if (!warningOpen(warning) || !until || until >= today || warning.accessRestriction === 'Close site') continue;
    Object.assign(warning, { status: 'Closed', endedAt: until });
    saveRow(db, 'warnings', String(warning.id), { status: 'Closed', endedAt: until, updatedDate: now });
    changed = true;
  }
  for (const site of liveSites(db)) {
    const stage = siteStage(site.id, warnings, today);
    if (site.status === stage) continue;
    saveRow(db, 'destinations', String(site.id), { status: stage });
    changed = true;
  }
  const shifts = tableRows(db, 'destination_assignments').filter(shiftActive);
  const rangers = rangerRows(db, today);
  for (const card of tableRows(db, 'destination_rangers')) {
    const person = rangers.find(row => row.id === card.empId);
    const stage = rangerStage(shifts.find(row => row.rangerId === card.empId), person?.onLeave === true, Date.parse(now));
    const word = !person ? 'Off duty' : stage === 'On patrol' || stage === 'Missed check-in' ? 'On duty' : stage;
    if (card.availability === word) continue;
    saveRow(db, 'destination_rangers', String(card.id), { availability: word });
    changed = true;
  }
  return changed;
}

const apart = (a: Row | undefined, b: Row | undefined) => a && b && num(a.latitude) && num(b.latitude) ? Math.hypot(num(a.latitude) - num(b.latitude), num(a.longitude) - num(b.longitude)) : Infinity;
/** The ranger on duty closest to a place: the same site first, then by the sites' own coordinates. */
export function nearestShift(shifts: Row[], sites: Row[], destId: unknown, notRanger?: unknown): Row | undefined {
  const at = sites.find(site => site.id === destId);
  return shifts.filter(row => shiftActive(row) && row.rangerId !== notRanger)
    .map(row => ({ row, far: row.destId === destId ? -1 : apart(at, sites.find(site => site.id === row.destId)) })).sort((a, b) => a.far - b.far)[0]?.row;
}
/** Rangers who gave no sign: the supervisors, and the ranger nearest to the place. */
export function missedAlerts(db: SqlJsDatabase, accounts: Account[], now: number, shifts = tableRows(db, 'destination_assignments'), sites = liveSites(db)): Alert[] {
  return shifts.filter(shift => missedCheckIn(shift, now)).map((shift): Alert => {
    const near = nearestShift(shifts, sites, shift.destId, shift.rangerId);
    return {
      users: [...seatHolders(accounts, SUPERVISOR), ...accounts.filter(person => near && normalizeAccess(person.name) === normalizeAccess(near.rangerName))].map(person => person.username),
      title: 'Missed check-in', message: `${shift.rangerName} at ${shift.destName} has given no sign. Call now${near ? `, or send ${near.rangerName}` : ''}.`, dedupeKey: `dest-missed:${shift.id}:${shift.lastSeen || 'start'}`,
    };
  });
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Destinations workspace access is required.';

/** Everything the Destinations pages show, or one stored file with `?file=`. Finance reads the budget registers only. */
/** The rows the TV screen counts. */
export const destinationRows = (db: SqlJsDatabase) => ({
  sites: liveSites(db), counts: destRecords(db, 'count'), warnings: tableRows(db, 'warnings'), incidents: tableRows(db, 'incidents'), shifts: tableRows(db, 'destination_assignments'), inspections: tableRows(db, 'inspections'),
});

/** The exploration teams that are out now, for the map: a name, a place, the next check-in and the trail. */
export function fieldTeams(db: SqlJsDatabase, now: number): FieldTeam[] {
  const has = (table: string) => sqlRows(db, `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '${table}'`).length > 0;
  if (!has('exploration_records') || !has('exploration_sites')) return [];
  const sites = tableRows(db, 'exploration_sites');
  return expRecords(db, 'team').filter(team => team.status === 'Out').flatMap(team => {
    const site = sites.find(row => row.id === team.siteId);
    const spot = gpsOf(team.lastPosition) || (num(site?.gpsLat) && num(site?.gpsLng) ? { latitude: num(site?.gpsLat), longitude: num(site?.gpsLng) } : null);
    const due = nextDue(team);
    return spot && Number.isFinite(due) ? [{ id: String(team.id), name: String(team.name || 'Team'), ...spot, dueAt: new Date(due).toISOString(), stage: teamStage(team, now), ...(Array.isArray(site?.track) && site.track.length > 1 ? { trail: site.track as [number, number][] } : {}) }] : [];
  });
}

export async function destinationRead(req: NextRequest) {
  return projectRead(req, async (db, { user }) => {
    const staff = isDestinationStaff(user);
    const finance = !staff && financeSeat(user);
    if (!staff && !finance) return NextResponse.json({ error: DENIED }, { status: 403 });
    const today = dubaiToday();
    const now = new Date();
    const changes = destRecords(db, 'budget-change');
    const open = new Set(changes.map(row => String(row.id)));

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'destination_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!staff && !open.has(String(file.recordId))) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }

    if (syncStages(db, today, now.toISOString())) saveDb();
    const accounts = await accountList();
    const visible = (rows: Row[]) => staff ? rows : rows.filter(row => open.has(String(row.recordId)));
    const sites = liveSites(db);
    const base = {
      today, now: now.toISOString(), settings: destinationSettings(db), names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
      ownHead: accounts.some(person => headSeat(person) && !hasOrganizationAccess(person)),
      lines: linesNow(db, today), financeBudget: financeBudget(db, today.slice(0, 4)), budgetChanges: changes, decisions: destRecords(db, 'decision').filter(row => staff || row.type === 'Budget'),
      files: visible(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM destination_files ORDER BY uploadedAt DESC')),
      comments: visible(destRecords(db, 'comment')),
      history: visible(sqlRows(db, 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM destination_audit_log ORDER BY date DESC LIMIT 4000')),
    };
    if (!staff) return { ...base, sites: sites.map((site): Row => ({ id: site.id, destNo: site.destNo, name: site.name })) };

    const shifts = tableRows(db, 'destination_assignments');
    // The server looks every two minutes too; opening the page only makes it sooner.
    await sendAlerts(missedAlerts(db, accounts, now.getTime(), shifts, sites), 'system');

    const offenders = new Map(destRecords(db, 'offender').map(row => [String(row.id), row]));
    const plain = (value: unknown) => normalizeAccess(value).replace(/[\s-]/g, '');
    const times = new Map<string, number>();
    const fines = tableRows(db, 'fines');
    for (const fine of fines) if (fine.status !== 'Cancelled') { const id = plain(offenders.get(String(fine.id))?.idNo); if (id) times.set(id, (times.get(id) || 0) + 1); }
    const full = supervisorSeat(user);
    return {
      ...base, sites, warnings: tableRows(db, 'warnings'), counts: destRecords(db, 'count'), entries: destRecords(db, 'entry'), ratings: destRecords(db, 'rating'), water: destRecords(db, 'water'),
      rangers: rangerRows(db, today), shifts, scans: destRecords(db, 'scan'), observations: destRecords(db, 'observation'), overtime: destRecords(db, 'overtime'), reopens: destRecords(db, 'reopen'),
      inspections: tableRows(db, 'inspections'), checklists: destRecords(db, 'checklist'), incidents: tableRows(db, 'incidents'), alertRules: destRecords(db, 'alert-rules'),
      // An identity number and a phone reach supervisors only; everyone else sees the last digits.
      fines: fines.map((fine): Row => {
        const card = offenders.get(String(fine.id));
        return { ...fine, idNo: full ? card?.idNo || '' : maskId(card?.idNo), phone: full ? card?.phone || '' : '', times: times.get(plain(card?.idNo)) || 0 };
      }),
      works: workRows(db), contractors: destRecords(db, 'contractor'), items: tableRows(db, 'destination_facilities'), orders: orderRows(db), costs: tableRows(db, 'destination_costs'),
      suppliers: queryAll(db, 'suppliers').filter(row => normalizeAccess(row.status || 'active') === 'active').map((row): Row => ({ id: row.id, name: row.name })),
      reports: destRecords(db, 'report'), fieldTeams: fieldTeams(db, now.getTime()),
    };
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface DestinationCommand extends ProjectCommand {
  settings: DestinationSettings;
  today: string;
  staff: boolean;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  covering: string[];
  accounts: Account[];
  /** Sent to the bell after the change is saved. */
  alerts: Alert[];
}

const DECISIONS = ['approve', 'return', 'reject'];

/** One change to a Destinations register: one transaction, one audit line and one line in the department's history. */
export async function destinationCommand(req: NextRequest, area: string, run: (cmd: DestinationCommand) => CommandResult) {
  const seats: string[] = [];
  const covering: string[] = [];
  const accounts: Account[] = [];
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, 'destination-' + area, base => {
    const cmd: DestinationCommand = { ...base, seats, covering, accounts, alerts, staff: isDestinationStaff(base.user), settings: destinationSettings(base.db), today: dubaiToday() };
    // Finance signs budget changes and may write on them; everything else belongs to the department and its approvers.
    if (!cmd.staff && !(DECISIONS.includes(cmd.action) && seats.length) && !(area === 'notes' && seats.includes(FINANCE))) refuse(DENIED, 403);
    const result = run(cmd);
    syncStages(cmd.db, cmd.today, cmd.now);
    putRow(cmd.db, 'destination_audit_log', { id: `DAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...new Set([...result.stamps, 'destinations', 'destination_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    accounts.push(...await accountList());
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of Object.entries(DESTINATION_SEATS)) {
      if (holds(me)) { seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Destinations', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats.push(seat);
      covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
  if (response.ok && alerts.length) await sendAlerts(alerts, by);
  return response;
}

/** Tells whoever must act next, or named people, once the change is saved. */
export function alertSeat(cmd: DestinationCommand, seat: string, title: string, message: string) {
  cmd.alerts.push({ users: seatHolders(cmd.accounts, seat, [cmd.username]).map(user => user.username), title, message });
}
export function alertPeople(cmd: DestinationCommand, people: unknown[], title: string, message: string) {
  const wanted = people.map(normalizeAccess).filter(Boolean);
  const users = cmd.accounts.filter(user => user.username !== cmd.username && [user.username, user.name].some(name => wanted.includes(normalizeAccess(name)))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message });
}
