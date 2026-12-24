import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { accountList, type Account, type Alert } from '@/lib/asset-server';
import { dubaiToday, fileResponse, financeSeat, parseData, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { autoPoints } from '@/lib/strategy-auto';
import { criterionRows, FINANCE, GM, listOf, num, OWNER, STRATEGY, text, type Point } from '@/lib/strategy-rules';

/*
 * What every Strategy register shares: who may decide, the records and files,
 * and the one snapshot the pages load. People outside the Strategy office see
 * only what they own or sign.
 */

export type { Account, Alert } from '@/lib/asset-server';
const OFFICE = ['strategy', 'strategy & innovation'];
export const same = (a: unknown, b: unknown) => !!text(a) && normalizeAccess(a) === normalizeAccess(b);

/* ── Who may do what ───────────────────────────────────────────────────── */

export const inOffice = (user: AccessActor) => OFFICE.includes(normalizeAccess(user.dept));
export const isStrategyStaff = (user: AccessActor) => inOffice(user) || hasOrganizationAccess(user);
/** The General Manager in person; an administrator helps out but is not the General Manager. */
export const isGm = (user: AccessActor) => hasOrganizationAccess(user) && !isSystemAdministrator(user);
export const STRATEGY_SEATS: Record<string, (user: AccessActor) => boolean> = { [STRATEGY]: isStrategyStaff, [FINANCE]: financeSeat, [GM]: hasOrganizationAccess };

/** The people who hold a seat, without the named ones: the office first, then the General Manager, administrators only when nobody else is left. */
export function seatHolders(accounts: Account[], seat: string, except: unknown[] = []): Account[] {
  const all = accounts.filter(user => STRATEGY_SEATS[seat]?.(user) && !except.some(who => same(who, user.username) || same(who, user.name)));
  const people = all.filter(user => !isSystemAdministrator(user));
  const own = seat === STRATEGY ? people.filter(inOffice) : people;
  return own.length ? own : people.length ? people : all;
}
/** The seats a request really passes. A seat only its sender could fill is left out, but somebody else always decides. */
export function chainFor(accounts: Account[], seats: string[], sender: string): string[] {
  const filled = (seat: string) => accounts.some(user => !same(user.username, sender) && !isSystemAdministrator(user) && (seat === STRATEGY ? inOffice(user) : STRATEGY_SEATS[seat]?.(user)));
  const chain = seats.filter(filled);
  return chain.length ? chain : filled(GM) ? [GM] : [STRATEGY];
}

/* ── Records and files ─────────────────────────────────────────────────── */

export const stRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM strategy_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveStRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM strategy_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO strategy_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
/** The next number of a series; the history is read too, so a deleted record's number never comes back. */
export function nextStNumber(db: SqlJsDatabase, refs: unknown[], prefix: string, pad = 2) {
  const seen = [...refs, ...(db.exec('SELECT DISTINCT entityId FROM strategy_audit_log WHERE entityId LIKE ?', [prefix + '%'])[0]?.values.flat() || [])];
  return prefix + String(Math.max(0, ...seen.map(ref => Number(text(ref).startsWith(prefix) ? text(ref).slice(prefix.length) : NaN)).filter(Number.isInteger)) + 1).padStart(pad, '0');
}
export function saveStFiles(cmd: Pick<ProjectCommand, 'db' | 'actorName' | 'now'>, files: unknown, recordId: string): number {
  const all = checkedFiles(files);
  for (const { name, bytes } of all) cmd.db.run('INSERT INTO strategy_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return all.length;
}

/* ── Rows with what other registers say about them ─────────────────────── */

/** Initiatives with their project's own progress and cost. */
export function initiativeRows(db: SqlJsDatabase): Row[] {
  const rows = tableRows(db, 'strategy_initiatives');
  if (!rows.some(row => row.projectId)) return rows.map(row => ({ ...row, done: num(row.progress), spentNow: num(row.spent) }));
  const projects = new Map(queryAll(db, 'projects').map(row => [text(row.id), row]));
  return rows.map((row): Row => {
    const project = projects.get(text(row.projectId));
    return {
      ...row, done: row.reportedAt || !project ? num(row.progress) : num(project.completion ?? project.progress), spentNow: project ? num(project.spent) : num(row.spent),
      ...(project ? { projectNumber: text(project.projectNumber) || text(project.id), projectName: project.name, projectStatus: project.status } : {}),
    };
  });
}
export interface StrategyRows { goals: Row[]; initiatives: Row[]; kpis: Row[]; readings: Row[]; updates: Row[]; reminders: Row[]; auto: Record<string, Point[]>; targets: Row[]; risks: Row[]; actions: Row[]; criteria: Row[]; evidence: Row[]; assessments: Row[]; processes: Row[]; reviews: Row[] }
/** Every register as it stands, for the pages, the packs and the daily job. */
export function strategyRows(db: SqlJsDatabase, today: string): StrategyRows {
  const kpis = tableRows(db, 'strategy_kpis');
  return {
    goals: tableRows(db, 'strategy_goals'), initiatives: initiativeRows(db), kpis, readings: tableRows(db, 'strategy_kpi_readings'), updates: stRecords(db, 'update'), reminders: stRecords(db, 'reminder'), auto: autoPoints(db, kpis, today),
    targets: stRecords(db, 'target'), risks: tableRows(db, 'risks'), actions: stRecords(db, 'action'), criteria: criterionRows(stRecords(db, 'criterion'), today.slice(0, 4)), evidence: stRecords(db, 'evidence'), assessments: stRecords(db, 'assessment'),
    processes: tableRows(db, 'biz_processes'), reviews: stRecords(db, 'review'),
  };
}

/* ── People outside the office ─────────────────────────────────────────── */

type Person = AccessActor & { username?: string };
const isPerson = (user: Person, who: unknown) => same(who, user.username) || same(who, user.name);
/** The part of the registers one person owns, answers for or signs. */
export function ownRows(all: StrategyRows, user: Person, finance = financeSeat(user)): StrategyRows {
  const mine = (...who: unknown[]) => who.some(name => isPerson(user, name));
  const initiatives = all.initiatives.filter(row => mine(row.lead, row.benefitOwner, row.createdBy) || (finance && listOf(row.chain).includes(FINANCE)));
  const kpis = all.kpis.filter(row => mine(row.owner));
  const mineInit = initiatives.filter(row => mine(row.lead));
  const actions = all.actions.filter(row => mine(row.owner));
  const ids = new Set([...kpis, ...mineInit].map(row => text(row.id)));
  const criteria = all.criteria.filter(row => mine(row.lead));
  return {
    goals: all.goals.filter(row => mine(row.owner)), initiatives, kpis, actions, readings: all.readings.filter(row => ids.has(text(row.kpiId))), updates: all.updates.filter(row => ids.has(text(row.initiativeId))),
    reminders: all.reminders.filter(row => ids.has(text(row.sourceId))), auto: Object.fromEntries(Object.entries(all.auto).filter(([id]) => ids.has(id))), targets: all.targets.filter(row => ids.has(text(row.kpiId))),
    risks: all.risks.filter(row => mine(row.owner)), criteria, evidence: all.evidence.filter(row => criteria.some(item => item.key === row.criterion)), assessments: criteria.length ? all.assessments : [],
    processes: all.processes.filter(row => mine(row.owner)), reviews: all.reviews.filter(row => mine(row.chair)),
  };
}
/** The Strategy pages a person outside the office gets because something there is theirs. */
export function strategyDoors(db: SqlJsDatabase, user: Person): string[] {
  if (isStrategyStaff(user)) return [];
  const has = (sql: string) => (db.exec(sql, [normalizeAccess(user.username), normalizeAccess(user.name)])[0]?.values.length || 0) > 0;
  const named = (field: string) => `lower(trim(coalesce(${field},''))) IN (?1, ?2)`;
  const inData = (field: string) => named(`json_extract(data, '$.${field}')`);
  const finance = financeSeat(user) && initiativeRows(db).some(row => listOf(row.chain).includes(FINANCE));
  const year = dubaiToday().slice(0, 4);
  return [
    has(`SELECT 1 FROM strategy_goals WHERE ${named('owner')} LIMIT 1`) && 'goals',
    (finance || has(`SELECT 1 FROM strategy_initiatives WHERE ${named('lead')} OR ${inData('benefitOwner')} LIMIT 1`)) && 'initiatives',
    (has(`SELECT 1 FROM strategy_kpis WHERE ${named('owner')} LIMIT 1`) || has(`SELECT 1 FROM strategy_initiatives WHERE ${named('lead')} LIMIT 1`)) && 'kpis-enter-readings',
    (has(`SELECT 1 FROM risks WHERE ${named('owner')} LIMIT 1`) || has(`SELECT 1 FROM strategy_records WHERE kind = 'action' AND ${inData('owner')} LIMIT 1`)) && 'risks',
    criterionRows(stRecords(db, 'criterion'), year).some(row => isPerson(user, row.lead)) && 'excellence',
    has(`SELECT 1 FROM biz_processes WHERE ${named('owner')} LIMIT 1`) && 'processes',
    has(`SELECT 1 FROM strategy_records WHERE kind = 'review' AND ${inData('chair')} LIMIT 1`) && 'reviews',
  ].filter((page): page is string => !!page).map(page => 'strategy-' + page);
}

/** Whether the person behind a change may read a record, to comment on it or add a file. */
export function mayRead(cmd: Pick<StrategyCommand, 'db' | 'user' | 'username' | 'staff' | 'today'>, id: string) {
  const all = strategyRows(cmd.db, cmd.today);
  return seen(idsOf(cmd.staff ? all : ownRows(all, { ...cmd.user, username: cmd.username })), id);
}

/* ── Alerts ────────────────────────────────────────────────────────────── */

export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users)) {
    try {
      await addNotification({ user, type: 'strategy', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[strategy alert]', cause); }
  }
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Strategy access is required.';
const HISTORY = 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM strategy_audit_log ORDER BY date DESC, rowid DESC LIMIT 4000';
const idsOf = (rows: StrategyRows) => new Set([
  ...[rows.goals, rows.initiatives, rows.kpis, rows.risks, rows.actions, rows.processes, rows.reviews, rows.evidence, rows.targets].flat().map(row => text(row.id)), ...rows.criteria.map(row => text(row.key)),
]);
/** A line of Updates carries its source's id, so whoever may see the KPI or initiative may see the line. */
const seen = (ids: Set<string>, id: unknown) => ids.has(text(id)) || ids.has(text(id).replace(/:\d{4}-\d{2}$/, ''));

/** Everything the Strategy pages show, or one stored file with `?file=`. */
export async function strategyRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me = { ...user, username };
    const seats = Object.entries(STRATEGY_SEATS).filter(([, holds]) => holds(user)).map(([seat]) => seat);
    // A decision may also be made for somebody who is out of office.
    const covering: { seat: string; who: string[] }[] = [];
    for (const [seat, holds] of Object.entries(STRATEGY_SEATS)) {
      if (seats.includes(seat)) continue;
      const pick = await pickApprover({ ...me, name: user.name || undefined }, holds, [], 'reading');
      if (pick?.onBehalfOf) covering.push({ seat, who: [pick.onBehalfOf, text(pick.profile.name)] });
    }
    // Whoever stands in for the office or the General Manager reads what they read, to be able to decide.
    const staff = isStrategyStaff(user) || covering.some(item => item.seat !== FINANCE);
    const finance = seats.includes(FINANCE) || covering.length > 0;
    const today = dubaiToday();
    const all = strategyRows(db, today);
    const rows = staff ? all : ownRows(all, me, finance);
    const ids = idsOf(rows);
    if (!staff && !ids.size && !finance) return NextResponse.json({ error: DENIED }, { status: 403 });

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'strategy_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!staff && !seen(ids, file.recordId)) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }

    const accounts = await accountList();
    const visible = (list: Row[]) => staff ? list : list.filter(row => seen(ids, row.recordId));
    return {
      today, now: new Date().toISOString(), staff, seats, covering, names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
      officers: accounts.filter(person => !isSystemAdministrator(person)).map((person): Row => ({ id: person.username, name: person.name, dept: person.dept || '' })),
      goalNames: Object.fromEntries(all.goals.map(goal => [text(goal.id), text(goal.title)])), vision: stRecords(db, 'vision')[0] || {},
      ...rows, decisions: stRecords(db, 'decision').filter(row => staff || seen(ids, row.refId)),
      files: visible(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM strategy_files ORDER BY uploadedAt DESC')),
      changes: stRecords(db, 'change').filter(row => staff || seen(ids, row.refId)),
      comments: visible(stRecords(db, 'comment')), history: visible(sqlRows(db, HISTORY)), schedules: staff ? stRecords(db, 'report') : [], old: staff ? stRecords(db, 'old').filter(row => !row.personal || same(row.by, username)).map(({ mark: _mark, ...row }): Row => row) : [],
      oldRows: staff ? { improvements: tableRows(db, 'improvements'), innovations: tableRows(db, 'innovations'), op_plans: tableRows(db, 'op_plans') } : {},
      projects: staff ? queryAll(db, 'projects').filter(row => !Number(row.softDeleted || 0)).map((row): Row => ({ id: row.id, number: row.projectNumber || row.id, name: row.name, status: row.status })) : [],
      departments: [...new Set(queryAll(db, 'employees').map(row => text(row.dept)).filter(Boolean))].sort(),
    };
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface StrategyCommand extends ProjectCommand {
  today: string;
  staff: boolean;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  covering: string[];
  accounts: Account[];
  alerts: Alert[];
}
const DECISIONS = ['approve', 'return', 'reject'];

/** One change to a Strategy register: one transaction, one audit line and one line in the department's history. Each register checks who may do what. */
export async function strategyCommand(req: NextRequest, area: string, run: (cmd: StrategyCommand) => CommandResult) {
  const seats: string[] = [];
  const covering: string[] = [];
  const accounts: Account[] = [];
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, 'strategy-' + area, base => {
    const cmd: StrategyCommand = { ...base, seats, covering, accounts, alerts, staff: isStrategyStaff(base.user), today: dubaiToday() };
    const result = run(cmd);
    putRow(cmd.db, 'strategy_audit_log', { id: `SAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...new Set([...result.stamps, 'strategy_records', 'strategy_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    accounts.push(...await accountList());
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of Object.entries(STRATEGY_SEATS)) {
      if (holds(cmd.user)) { seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Strategy', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats.push(seat);
      covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
  if (response.ok && alerts.length) await sendAlerts(alerts, by);
  return response;
}

/** Tells whoever must act next, or named people, once the change is saved. */
export function alertSeat(cmd: StrategyCommand, seat: string, title: string, message: string, owner?: unknown) {
  if (seat === OWNER) return alertPeople(cmd, [owner], title, message);
  cmd.alerts.push({ users: seatHolders(cmd.accounts, seat, [cmd.username]).map(user => user.username), title, message });
}
export function alertPeople(cmd: StrategyCommand, people: unknown[], title: string, message: string) {
  const users = cmd.accounts.filter(user => user.username !== cmd.username && people.some(who => isPerson(user, who))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message });
}
