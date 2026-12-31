import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { canAccessAssets, hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { assetsHeldBy, holderLinks, holderPerson, holds, knownNames, leaversOf } from '@/lib/asset-holders';
import { pickApprover } from '@/lib/approval-engine';
import {
  completeness, custodyId, custodyOf, decodeTag, placeOf, placeText, assetStage, checkDue, downtimeOf, groupOf, healthParts, healthScore, holderOf, isQuarantined, isSafety, jobCost, jobDone, jobStage, list, MANAGER, num, quarantineReason, siteOf, SUPERVISOR, text, type Row,
} from '@/lib/asset-rules';
import { dubaiToday, fileResponse, parseData, saveRow, sqlRows, tableRows, unpack } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, nextRef, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand } from '@/lib/project-records';
import { dutyState } from '@/lib/training-links';
import { qrOf } from '@/lib/asset-qr';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';

/*
 * What every Assets register shares: who may read, change and decide, the files
 * and small records, the approvals, the alerts, and the one snapshot the pages load.
 */

const DEPTS = ['Assets', 'Asset Management', 'Maintenance'];
export const SETTINGS_ID = 'assets-settings';
export const SYSTEM = 'system';

/* ── Seats ─────────────────────────────────────────────────────────────── */

const sameAs = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);
export const employeeOf = (db: SqlJsDatabase, user: AccessActor & { email?: unknown }): Row | undefined => {
  const username = user.username || '';
  const email = text(queryAll(db, 'erp_users').find(row => sameAs(row.username, username))?.email) || text(user.email);
  return email ? queryAll(db, 'employees').find(row => sameAs(row.email, email)) : undefined;
};
/** The people who run the register: the Assets departments, the organisation's managers, and an employee whose job is assets (they may sit in Finance). */
export function isAssetsStaff(db: SqlJsDatabase, user: AccessActor): boolean {
  if (hasOrganizationAccess(user) || inDepartment(user, ...DEPTS)) return true;
  const card = employeeOf(db, user);
  return !!card && !/inactive|left|terminated/i.test(text(card.status)) && /\bassets?\b/i.test(`${text(card.role)} ${text(card.designation)}`);
}
export const isAssetsManager = (user: AccessActor) => hasOrganizationAccess(user) || (inDepartment(user, ...DEPTS) && normalizeAccess(user.role) === 'manager');

export type Account = AccessActor & { username: string; name: string; email?: string; managerUsername?: string };
export async function accountList(): Promise<Account[]> {
  const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
  return users.flatMap(user => user?.name && normalizeAccess(user.status || 'active') === 'active' ? [user as Account] : []);
}
/** The Assets manager if there is one, otherwise the Main Manager. */
export function managersOf(accounts: Account[], except: unknown[] = []): Account[] {
  const all = accounts.filter(user => isAssetsManager(user) && !except.some(who => sameAs(who, user.username) || sameAs(who, user.name)));
  const own = all.filter(user => !hasOrganizationAccess(user));
  const people = all.filter(user => !isSystemAdministrator(user));
  return own.length ? own : people.length ? people : all;
}
const staffOf = (db: SqlJsDatabase, accounts: Account[]) => accounts.filter(user => !hasOrganizationAccess(user) && isAssetsStaff(db, user));
/** The requester's line manager as HR and the accounts record it, or undefined. */
export function lineManager(db: SqlJsDatabase, accounts: Account[], person: unknown): Account | undefined {
  const employees = queryAll(db, 'employees');
  const named = accounts.find(user => sameAs(user.username, person) || sameAs(user.name, person));
  const employee = employees.find(row => named ? sameAs(row.email, named.email) : sameAs(row.name, person) || row.id === person);
  const account = named || (employee && accounts.find(user => sameAs(user.email, employee.email)));
  const managerId = employee ? text(parseData(db.exec('SELECT data FROM hr_employee_profiles WHERE empId = ?', [text(employee.id)])[0]?.values[0]?.[0]).managerId) : '';
  const boss = employees.find(row => managerId && text(row.id) === managerId);
  // The login check leaves the manager out of an account, so it is read from the accounts register.
  const above = account && (account.managerUsername || queryAll(db, 'erp_users').find(row => sameAs(row.username, account.username))?.managerUsername);
  const found = accounts.find(user => boss ? sameAs(user.email, boss.email) : sameAs(user.username, above));
  return found && !sameAs(found.username, account?.username) ? found : undefined;
}

/* ── Records and files ─────────────────────────────────────────────────── */

export const assetRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM asset_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveAssetRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM asset_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO asset_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
export interface AssetSettings { address: string }
export const assetSettings = (db: SqlJsDatabase): AssetSettings => ({ address: text(assetRecords(db, 'settings').find(row => row.id === SETTINGS_ID)?.address) });

export function saveAssetFiles(cmd: Pick<ProjectCommand, 'db' | 'actorName' | 'now'>, files: unknown, recordId: string): string[] {
  return checkedFiles(files).map(({ name, bytes }) => {
    const id = randomUUID();
    cmd.db.run('INSERT INTO asset_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [id, recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
    return id;
  });
}

/** The next number of a series. The history is read too, so a removed record's number never comes back. */
export const nextAssetRef = (db: SqlJsDatabase, refs: unknown[], prefix: string) => nextRef([
  ...refs, ...(db.exec('SELECT DISTINCT assetNo FROM asset_audit_log WHERE assetNo LIKE ?', [prefix + '%'])[0]?.values.flat() || []),
], prefix);

/** One line in the field history the register has always kept. */
export function logAsset(cmd: Pick<ProjectCommand, 'db' | 'actorName' | 'now' | 'user'>, entry: { entity: string; id: string; ref?: unknown; action: string; field?: string; from?: unknown; to?: unknown; reason?: string; group?: string }) {
  const show = (value: unknown) => value === null || value === undefined ? null : typeof value === 'object' ? JSON.stringify(value) : String(value);
  putRow(cmd.db, 'asset_audit_log', {
    id: `AAL-${randomUUID()}`, entity: entry.entity, entityId: entry.id, assetNo: text(entry.ref) || null, action: entry.action, field: entry.field || null, oldValue: show(entry.from), newValue: show(entry.to),
    actor: cmd.actorName, actorRole: cmd.user.role || null, reason: entry.reason?.slice(0, 500) || null, correlationId: entry.group || null, createdAt: cmd.now,
  });
}

/** Changes an asset and writes each changed field to the history. An empty tag is stored as null, because the column is unique. */
export function changeAsset(cmd: Pick<ProjectCommand, 'db' | 'actorName' | 'now' | 'user'>, asset: Row, patch: Row, action: string, reason = '') {
  const next = { ...patch };
  if ('assetTag' in next) next.assetTag = text(next.assetTag) || null;
  const id = text(asset.id);
  const changed = Object.keys(next).filter(key => text(asset[key]) !== text(next[key]));
  for (const field of changed) logAsset(cmd, { entity: 'asset', id, ref: asset.assetTag, action, field, from: asset[field], to: next[field], reason });
  // The imported register says "Good" everywhere; only a condition somebody gave or changed counts as looked at.
  if (text(next.condition) && (action !== 'Edited' || changed.includes('condition'))) next.conditionAt = cmd.now;
  const after = { ...asset, ...next };
  saveRow(cmd.db, 'assets', id, { ...next, healthScore: healthNow(cmd.db, after, cmd.now), healthUpdatedAt: cmd.now, updatedAt: cmd.now });
  Object.assign(asset, after);
  putRow(cmd.db, 'asset_history', { id: `HST-${randomUUID()}`, assetId: id, assetName: text(asset.name), action, user: cmd.actorName, date: cmd.now, details: (reason || changed.join(', ')).slice(0, 500) });
}

/* ── Figures worked out from the jobs ──────────────────────────────────── */

const QUARTER = 90 * 86_400_000;
export interface JobSums { repairs: number; down: number }
export function jobSums(jobs: Row[], now: string): Map<string, JobSums> {
  const at = Date.parse(now);
  const sums = new Map<string, JobSums>();
  for (const job of jobs) {
    const key = text(job.assetId);
    const sum = sums.get(key) || { repairs: 0, down: 0 };
    if (jobDone(job)) sum.repairs += jobCost(job);
    if (jobStage(job) !== 'Rejected') sum.down += downtimeOf(job, at, at - QUARTER);
    sums.set(key, sum);
  }
  return sums;
}
/** Repairs typed on the asset itself (older rows) and the jobs done since; the larger is used so nothing counts twice. */
const repairsOf = (asset: Row, sum?: JobSums) => Math.max(num(asset.repairsCost), sum?.repairs || 0);
function healthNow(db: SqlJsDatabase, asset: Row, now: string): number | null {
  const sum = jobSums(jobRows(db).filter(job => job.assetId === asset.id), now).get(text(asset.id));
  return healthScore(healthParts(asset, dubaiToday(), repairsOf(asset, sum), sum?.down));
}
export const jobRows = (db: SqlJsDatabase) => tableRows(db, 'work_orders').filter(job => text(job.assetId));

/* ── Approvals: asset_transactions and their steps ─────────────────────── */

export const APPROVAL_TYPES = ['Disposal', 'Repair', 'Request', 'Transfer'];
/** The approvals these pages own, oldest first. Rows of the older engine have other types and stay with it. */
export const approvalRows = (db: SqlJsDatabase): Row[] => queryAll(db, 'asset_transactions').filter(row => APPROVAL_TYPES.includes(text(row.type)))
  .map((row): Row => { const { payload, ...rest } = row; return { ...parseData(payload), ...rest }; })
  .sort((a, b) => text(a.createdAt).localeCompare(text(b.createdAt)) || text(a.ref).localeCompare(text(b.ref), 'en', { numeric: true }));
export const waitingApproval = (db: SqlJsDatabase, recordId: string) => approvalRows(db).find(row => row.recordId === recordId && row.status === 'Waiting');

export function saveApproval(cmd: Pick<ProjectCommand, 'db' | 'now'>, id: string, patch: Row) {
  const COLUMNS = ['ref', 'type', 'status', 'stage', 'currentApprover', 'assetId', 'assetNo', 'assetName', 'transactionValue', 'createdBy', 'createdAt'];
  const before = queryById(cmd.db, 'asset_transactions', id);
  const own = Object.fromEntries(Object.entries(patch).filter(([key]) => COLUMNS.includes(key)));
  const extra = Object.fromEntries(Object.entries(patch).filter(([key]) => !COLUMNS.includes(key)));
  putRow(cmd.db, 'asset_transactions', { ...before, ...own, id, payload: JSON.stringify({ ...parseData(before?.payload), ...extra }), updatedAt: cmd.now });
}
export function logStep(cmd: AssetCommand, row: Row, action: string, from: string, to: string, comment: string) {
  putRow(cmd.db, 'asset_transaction_steps', { id: `AXS-${randomUUID()}`, transactionId: row.id, stage: from, stageName: from, action, actor: cmd.actorName, actorRole: cmd.user.role || '', comment, fromStatus: from, toStatus: to, date: cmd.now, delegatedBy: cmd.covering[0] || null });
}

/** Opens an approval: the requester's line manager first, or straight to the Assets manager when there is none or the request starts there. */
export function askApproval(cmd: AssetCommand, input: { type: string; recordId: string; ref: string; title: string; asset?: Row; value?: number; by?: string; person?: string; direct?: boolean; safety?: boolean; extra?: Row }): Row {
  const by = input.by || cmd.username;
  const boss = input.direct ? undefined : lineManager(cmd.db, cmd.accounts, input.person || by);
  // A line manager who asks for their own team cannot also approve it.
  const straight = !boss || isAssetsManager(boss) || [by, cmd.username].some(who => sameAs(who, boss.username) || sameAs(who, boss.name));
  const id = `ATX-${randomUUID()}`;
  const row: Row = {
    id, ref: `${input.ref}/${assetApprovalCount(cmd.db, input.recordId) + 1}`, type: input.type, status: 'Waiting', stage: straight ? MANAGER : SUPERVISOR, currentApprover: straight ? '' : boss.username,
    assetId: input.asset?.id || null, assetNo: input.asset?.assetTag || null, assetName: input.asset?.name || null, transactionValue: input.value || 0, createdBy: by, createdAt: cmd.now,
    recordId: input.recordId, recordRef: input.ref, title: input.title, safety: input.safety === true, askedBy: cmd.username, ...input.extra,
  };
  saveApproval(cmd, id, row);
  logStep(cmd, row, 'Submitted', '', String(row.stage), '');
  alertStage(cmd, row);
  return row;
}
const assetApprovalCount = (db: SqlJsDatabase, recordId: string) => approvalRows(db).filter(row => row.recordId === recordId).length;
export function alertStage(cmd: AssetCommand, row: Row) {
  const people = row.stage === SUPERVISOR ? [text(row.currentApprover)] : managersOf(cmd.accounts, [row.createdBy]).map(user => user.username);
  alertUsers(cmd, people, `${text(row.type)} waits for you`, `${text(row.recordRef)} · ${text(row.title)}`);
}

/* ── Alerts ────────────────────────────────────────────────────────────── */

export interface Alert { users: string[]; title: string; message: string; dedupeKey?: string }
export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users.filter(Boolean))) {
    try {
      await addNotification({ user, type: 'assets', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[assets alert]', cause); }
  }
}
export function alertUsers(cmd: AssetCommand, people: unknown[], title: string, message: string, dedupeKey?: string) {
  const users = cmd.accounts.filter(user => user.username !== cmd.username && people.some(who => sameAs(who, user.username) || sameAs(who, user.name))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message, ...(dedupeKey ? { dedupeKey } : {}) });
}
export const alertTeam = (cmd: AssetCommand, title: string, message: string, dedupeKey?: string) => {
  const team = staffOf(cmd.db, cmd.accounts);
  alertUsers(cmd, (team.length ? team : managersOf(cmd.accounts)).map(user => user.username), title, message, dedupeKey);
};

/** The team and the Assets manager, also when the manager sits outside the Assets department. */
export const teamAndManagers = (cmd: AssetCommand) => [...new Set([...staffOf(cmd.db, cmd.accounts), ...managersOf(cmd.accounts)].map(user => user.username))];

/* ── Reading ───────────────────────────────────────────────────────────── */

export const DENIED = 'Assets workspace access is required.';
/** The one asset a scanned code or a typed tag means: the tag first, then the government number, then the serial number. */
export function findAsset(db: SqlJsDatabase, code: unknown): Row | undefined {
  const wanted = normalizeAccess(decodeTag(text(code)));
  if (!wanted) return undefined;
  const rows = queryAll(db, 'assets').filter(row => [row.assetTag, row.id, row.facRef, row.serialNo].some(value => normalizeAccess(value) === wanted));
  const found = rows.find(row => normalizeAccess(row.assetTag) === wanted) || rows.find(row => normalizeAccess(row.id) === wanted) || rows[0];
  return found && unpack(found);
}
const slim = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && value !== undefined && value !== ''));
const ASSET_FIELDS = ['id', 'facRef', 'name', 'cat', 'subcat', 'group', 'location', 'status', 'condition', 'criticality', 'purchaseDate', 'purchaseCost', 'supplier', 'custodian', 'assignedTo', 'assignedEmp', 'notes', 'assetTag', 'serialNo', 'manufacturer', 'model',
  'warrantyEnd', 'expectedLife', 'parentAssetId', 'useLimit', 'usageCount', 'meterType', 'meterValue', 'retireBy', 'madeOn', 'material', 'serviceEvery', 'lastInspected', 'lastScannedAt', 'isLifeSafety', 'quarantineStatus', 'quarantineReason', 'quarantinedAt', 'outTo', 'draft', 'tagPrintedAt', 'conditionAt', 'replaceYear', 'replacePrice',
  // The columns of the government asset report, and the gear fields of Assets & Gear (31 Dec 2026).
  'invoiceNo', 'qty', 'unit', 'ageYears', 'usefulLife', 'netBookValue', 'value', 'assetAccount', 'depreciationRate', 'account', 'depreciationExpense', 'accumulatedDepreciation', 'createdAt', 'dept', 'qrData', 'batchId', 'size', 'activity', 'fixedAssetId'];

/** The assets with the figures the pages show: health, repairs, days out. */
export function assetRows(db: SqlJsDatabase, jobs: Row[], now: string): Row[] {
  const today = dubaiToday();
  const sums = jobSums(jobs, now);
  return tableRows(db, 'assets').map((asset): Row => {
    const sum = sums.get(text(asset.id));
    const repairs = repairsOf(asset, sum);
    return slim({ ...Object.fromEntries(ASSET_FIELDS.map(key => [key, asset[key]])), repairsTotal: repairs || null, downHours: sum?.down || null, health: healthScore(healthParts(asset, today, repairs, sum?.down)) });
  });
}

export const PHOTO = /\.(jpe?g|png|webp)$/i;
/** Warranties, contracts, registrations and insurance as one list. */
export const coverRows = (db: SqlJsDatabase): Row[] => [...tableRows(db, 'warranties').map((row): Row => ({ ...row, table: 'warranties' })), ...tableRows(db, 'service_contracts').map((row): Row => ({ ...row, provider: row.vendorName, table: 'service_contracts' }))];
export const custodyAnswers = (db: SqlJsDatabase) => new Map(assetRecords(db, 'custody').map(row => [text(row.id), row]));
/** The holders of the register, who they are, what they answered, and who is leaving. */
function holderFacts(db: SqlJsDatabase) {
  const people = knownNames(db);
  const accounts = queryAll(db, 'erp_users');
  const names = [...new Set(tableRows(db, 'assets').map(holderOf).filter(Boolean))];
  return {
    custody: assetRecords(db, 'custody'), leavers: leaversOf(db), links: holderLinks(db),
    holders: names.map((name): Row => {
      const person = holderPerson(people, name);
      const email = person && queryAll(db, 'employees').find(row => row.id === person.id)?.email;
      return { name, empId: person?.id || '', person: person?.name || '', login: !!text(email) && accounts.some(row => sameAs(row.email, email)) };
    }),
  };
}

/** What anybody in the centre sees after scanning a code. */
const card = (asset: Row): Row => ({ id: asset.id, name: asset.name, tag: text(asset.assetTag) || asset.id, category: groupOf(asset), site: siteOf(asset), status: assetStage(asset), safety: isSafety(asset) });

/**
 * Everything the Assets pages show. `?file=` returns one stored file, `?asset=`
 * the card behind a scanned code. Someone outside the department gets the
 * approvals that wait for them and nothing else.
 */
export async function assetRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me = { ...user, username };
    const staff = isAssetsStaff(db, me);
    const reader = staff || canAccessAssets(user);
    const today = dubaiToday();
    const now = new Date().toISOString();
    const qrFor = req.nextUrl.searchParams.get('qr');
    if (qrFor !== null) {
      if (!reader) return NextResponse.json({ error: DENIED }, { status: 403 });
      const code = qrOf(db, qrFor);
      if (!code) return NextResponse.json({ error: 'This asset has no QR code yet.' }, { status: 404 });
      return new NextResponse(text(code.svg), { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=300' } });
    }
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'asset_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!reader && !approvalRows(db).some(row => row.recordId === file.recordId && [row.currentApprover, row.createdBy].some(who => sameAs(who, username)))) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }
    if (req.nextUrl.searchParams.has('mine')) {
      const person = employeeOf(db, me);
      const answers = custodyAnswers(db);
      return { staff, today, name: person?.name || '', assets: (person ? assetsHeldBy(db, text(person.id)).map(unpack) : []).map(asset => ({ ...card(asset), location: placeText(placeOf(asset.location)), custody: custodyOf(asset, answers.get(custodyId(asset.id))) })) };
    }
    const code = req.nextUrl.searchParams.get('asset');
    if (code !== null) {
      const asset = findAsset(db, code);
      if (!asset) return NextResponse.json({ error: 'No asset has this tag.' }, { status: 404 });
      const count = queryAll(db, 'asset_stock_counts').find(row => row.status === 'Open');
      const person = employeeOf(db, me);
      const own = !!person && holds(asset, knownNames(db).find(row => row.id === person.id)!);
      const custody = custodyOf(asset, custodyAnswers(db).get(custodyId(asset.id)));
      const photo = () => (db.exec("SELECT name FROM asset_files WHERE recordId = ?", [text(asset.id)])[0]?.values || []).some(([name]) => PHOTO.test(String(name)));
      return { staff, today, own, ...(own || staff ? { custody } : {}), asset: staff ? { ...card(asset), ...completeness(asset, photo(), coverRows(db)), serialNo: asset.serialNo, madeOn: asset.madeOn, useLimit: asset.useLimit, holder: holderOf(asset), location: asset.location, condition: asset.condition, nextCheck: checkDue(asset), why: isQuarantined(asset) ? asset.quarantineReason : quarantineReason(asset, today) } : card(asset),
        ...(staff ? {
          requests: queryAll(db, 'asset_requests').filter(row => ['Ready to collect', 'Issued'].includes(text(row.status)) && (row.assetId === asset.id || list(row.items).some(item => item.assetId === asset.id))).map(row => ({ id: row.id, ref: unpack(row).ref || row.facRef || row.id, status: row.status, empName: row.empName, tripName: unpack(row).tripName, returnDate: row.returnDate })),
          people: queryAll(db, 'employees').filter(row => text(row.name) && !/inactive/i.test(text(row.status))).map(row => text(row.name)).sort((a, b) => a.localeCompare(b)),
          places: [...new Set(queryAll(db, 'assets').map(row => placeText(placeOf(row.location))).filter(Boolean))].sort(),
          count: count ? { id: count.id, ref: unpack(count).ref || count.id, sites: count.sites } : null,
        } : {}) };
    }

    const accounts = await accountList();
    const names = Object.fromEntries(accounts.map(person => [person.username, person.name]));
    const approvals = approvalRows(db);
    const steps = queryAll(db, 'asset_transaction_steps');
    const withSteps = (rows: Row[]) => rows.map((row): Row => ({ ...row, steps: steps.filter(step => step.transactionId === row.id).map(step => ({ action: step.action, actor: step.actor, comment: step.comment, date: step.date, to: step.toStatus })) }));
    if (!reader) {
      const covered = await covers(me, approvals);
      const mine = approvals.filter(row => sameAs(row.currentApprover, username) || covered.includes(text(row.currentApprover)) || sameAs(row.createdBy, username) || steps.some(step => step.transactionId === row.id && sameAs(step.actor, user.name)));
      return { today, now, staff, manager: false, names, covered, approvals: withSteps(mine) };
    }
    const jobs = jobRows(db);
    const files = sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM asset_files ORDER BY uploadedAt DESC');
    return {
      today, now, staff, manager: isAssetsManager(me), covered: await covers(me, approvals), names, settings: assetSettings(db), approvals: withSteps(approvals), files,
      assets: assetRows(db, jobs, now), jobs: jobs.map(slim), requests: tableRows(db, 'asset_requests').map(slim), kits: tableRows(db, 'asset_kits').map((kit): Row => ({ ...slim(kit), items: queryAll(db, 'asset_kit_items').filter(item => item.kitId === kit.id).map(item => item.assetId) })),
      plans: tableRows(db, 'maintenance_plans').map(slim), planAssets: queryAll(db, 'maintenance_plan_assets').map(slim), inspections: tableRows(db, 'asset_inspections').map(slim), checklists: assetRecords(db, 'checklist'), drafts: assetRecords(db, 'asset-draft'),
      covers: coverRows(db).map(slim), ...holderFacts(db),
      claims: tableRows(db, 'warranty_claims').map(slim), counts: tableRows(db, 'asset_stock_counts').map(slim), lines: tableRows(db, 'asset_stock_count_lines').map(slim), disposals: tableRows(db, 'asset_disposals').map(slim),
      schedules: tableRows(db, 'asset_report_schedules').map(slim), people: queryAll(db, 'employees').filter(row => text(row.name) && !/inactive/i.test(text(row.status))).map(row => ({ id: row.id, name: row.name, dept: row.dept })),
      comments: queryAll(db, 'asset_comments').map(slim),
      batches: tableRows(db, 'asset_batches').map(slim),
      qrCodes: sqlRows(db, 'SELECT assetId, payload, createdAt FROM asset_qr_codes ORDER BY createdAt').map(slim),
      fixedAssets: sqlRows(db, 'SELECT id, assetNo, name, category, purchaseDate, purchaseCost, usefulLife, depreciationRate, accumulatedDepreciation, netBookValue, location, status FROM fixed_assets').map(slim),
      vehicleLog: assetRecords(db, 'vehicle-log'), drivers: assetRecords(db, 'driver').map((row): Row => { const course = dutyState(db, row.empId, 'Driving', dubaiToday()); return { ...row, course: course.course, courseUntil: course.until, courseState: course.state }; }), parts: assetRecords(db, 'part'), partMoves: assetRecords(db, 'part-move').slice(-1000), damages: assetRecords(db, 'damage'),
      // The import wrote thousands of lines, so only the newest are sent. The vehicle log has its own list.
      history: sqlRows(db, `SELECT entityId AS recordId, action, field, oldValue, newValue, actor, reason, createdAt AS date FROM asset_audit_log WHERE entity <> 'vehicle_log' AND action <> 'Vehicle log' ORDER BY createdAt DESC LIMIT 3000`).map(slim),
    };
  });
}
/** The absent approvers this account decides for today. */
async function covers(me: AccessActor & { username: string; name?: string }, approvals: Row[]): Promise<string[]> {
  const waiting = [...new Set(approvals.filter(row => row.status === 'Waiting').map(row => text(row.currentApprover)).filter(Boolean))];
  const picked = await Promise.all(waiting.map(name => pickApprover(me, profile => sameAs(profile.username, name), [], 'reading')));
  return picked.flatMap(pick => pick?.onBehalfOf ? [pick.onBehalfOf] : []);
}

/** The Assets screens an account opens besides its own department: all of them for the team, the approvals for a line manager. */
export async function assetDoors(db: SqlJsDatabase, user: AccessActor & { username: string; name?: string }): Promise<string[]> {
  if (isAssetsStaff(db, user)) return ['assets'];
  const approvals = approvalRows(db);
  const named = approvals.some(row => sameAs(row.currentApprover, user.username));
  const decided = () => !!user.name && queryAll(db, 'asset_transaction_steps').some(step => sameAs(step.actor, user.name) && step.stage === 'Supervisor' && approvals.some(row => row.id === step.transactionId));
  return named || decided() || (await covers(user, approvals)).length ? ['assets-approvals'] : [];
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface AssetCommand extends ProjectCommand {
  today: string;
  /** Runs the register. */
  staff: boolean;
  /** Decides at the last stage, in person or out of office for someone. */
  manager: boolean;
  /** Whom this account covers for: usernames and names. */
  covering: string[];
  accounts: Account[];
  alerts: Alert[];
}
const DECISIONS = ['approve', 'return', 'reject'];
/** What someone outside the department may do: say something is broken, say whether they have the assets in their name, and decide what waits for them. */
const OPEN: Record<string, string[]> = { 'work-orders': ['report'], approvals: DECISIONS, custody: ['confirm', 'deny'] };

/** One change to an Assets register: one transaction and one audit line; the handler writes the field history. */
export async function assetCommand(req: NextRequest, area: string, run: (cmd: AssetCommand) => CommandResult) {
  const extra = { manager: false, covering: [] as string[], accounts: [] as Account[], alerts: [] as Alert[] };
  let by = '';
  const response = await projectCommand(req, 'assets-' + area, base => {
    const cmd: AssetCommand = { ...base, ...extra, today: dubaiToday(), staff: isAssetsStaff(base.db, { ...base.user, username: base.username }) };
    if (!cmd.staff && !OPEN[area]?.includes(cmd.action)) refuse(canAccessAssets(base.user) ? 'You can read the Assets registers. The Assets team changes them.' : DENIED, 403);
    const result = run(cmd);
    return { ...result, stamps: [...new Set([...result.stamps, 'assets', 'asset_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    extra.accounts.push(...await accountList());
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    extra.manager = isAssetsManager(me);
    if (!DECISIONS.includes(cmd.action)) return;
    const wanted = text(queryById(cmd.db, 'asset_transactions', text(cmd.body.id))?.currentApprover);
    for (const holds of [(profile: AccessActor) => isAssetsManager(profile), (profile: AccessActor) => sameAs(profile.username, wanted)]) {
      const pick = await pickApprover(me, holds, [], { module: 'Assets', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      extra.covering.push(pick.onBehalfOf, text(pick.profile.name));
      if (isAssetsManager(pick.profile)) extra.manager = true;
    }
  });
  if (response.ok && extra.alerts.length) await sendAlerts(extra.alerts, by);
  return response;
}
