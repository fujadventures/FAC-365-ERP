import { getDb, saveDb } from '@/lib/db';
import { getUserByUsername, getUsers } from '@/lib/user-store';
import { USERS } from '@/data/users';
import { hasOrganizationAccess, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { addNotification } from '@/lib/notification-store';
import { markOnBehalfOf } from '@/lib/change-log';
import { COVER_ALL, COVER_LEAVE, COVER_MONEY, COVERS, covered, coversEverything, type CoverItem, type CoverScope } from '@/lib/org-rules';

/**
 * Shared approval engine (Dec 2026, batch B4).
 *
 * One place for the rules that used to be re-implemented, or missing, in each
 * module:
 *  - delegation / out of office: stored, dated, audited, ends by itself;
 *  - reminder and escalation rules, run by a server job (see instrumentation);
 *  - amount limits, stored as configuration.
 *
 * Nothing here invents FAC policy. Every rule starts switched off; an
 * administrator fills in the values in Administration → Reminder rules.
 */

type Db = Awaited<ReturnType<typeof getDb>>;
type Row = Record<string, unknown>;

export interface ApprovalSettings {
  /** Days an item may wait before the first reminder. null = off. */
  reminderDays: number | null;
  /** Days before a second reminder. null = off. */
  secondReminderDays: number | null;
  /** Days before escalation. null = off. */
  escalationDays: number | null;
  /** 'manager' = the approver's line manager; 'director' = organisation level; or a username. */
  escalateTo: string;
  /** High-priority items use half the waiting time. */
  highPriorityHalf: boolean;
  /** Count working days only (Monday to Friday, the UAE government week). */
  workingDays: boolean;
  /** Amount limits: above `amount` (AED), the item also needs `approverRole` (e.g. 'Director'). Empty = none. */
  amountLimits: { module: string; amount: number; approverRole: string }[];
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_SETTINGS: ApprovalSettings = {
  reminderDays: null,
  secondReminderDays: null,
  escalationDays: null,
  escalateTo: 'manager',
  highPriorityHalf: false,
  workingDays: true,
  amountLimits: [],
};

/**
 * Reminder rules approved by Ramy Osama (Head of Marketing & Events Office) on
 * 16 Dec 2026: first reminder after 2 working days, second after 4, escalation
 * to the line manager after 5; high-priority and urgent items at half the time.
 * Written once into an installation that has never saved rules; an
 * administrator's later change always wins. Amount limits stay empty until FAC
 * supplies them from its delegation-of-authority policy and procurement manual.
 */
export const APPROVED_REMINDER_RULES: ApprovalSettings = {
  reminderDays: 2,
  secondReminderDays: 4,
  escalationDays: 5,
  escalateTo: 'manager',
  highPriorityHalf: true,
  workingDays: true,
  amountLimits: [],
};
const APPROVED_BY = 'Ramy Osama (approved 16 Dec 2026)';

export interface Delegation {
  id: string;
  delegator: string;
  delegate: string;
  startDate: string;  // YYYY-MM-DD, inclusive
  endDate: string;    // YYYY-MM-DD, inclusive (the "back on" day is excluded by the caller)
  scope: string;      // 'approvals'
  reason: string;
  createdBy: string;
  createdAt: string;
  revokedAt?: string | null;
  revokedBy?: string | null;
  /** What the delegate may decide, and up to which amount (null = no limit). */
  covers: string;
  limit: number | null;
  kind: string;
  /** Shown to people whose request waits while the person is away. */
  message: string;
  leaveId: string;
  /** The delegation starts to work once the delegate says yes. */
  acceptedAt: string | null;
}

function ensure(db: Db) {
  db.run(`CREATE TABLE IF NOT EXISTS approval_settings (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT, updated_at TEXT)`);
  db.run(`CREATE TABLE IF NOT EXISTS approval_delegations (
    id TEXT PRIMARY KEY, delegator TEXT NOT NULL, delegate TEXT NOT NULL,
    start_date TEXT NOT NULL, end_date TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'approvals',
    reason TEXT, created_by TEXT, created_at TEXT, revoked_at TEXT, revoked_by TEXT)`);
  const columns = new Set(all(db, 'PRAGMA table_info(approval_delegations)').map(column => String(column.name)));
  if (!columns.has('accepted_at')) {
    for (const column of ['covers TEXT', 'amount_limit REAL', 'kind TEXT', 'message TEXT', 'leave_id TEXT', 'accepted_at TEXT']) db.run(`ALTER TABLE approval_delegations ADD COLUMN ${column}`);
    // Periods made before acceptance existed were agreed already.
    db.run('UPDATE approval_delegations SET accepted_at = created_at');
  }
  // One item given to somebody else to decide, with the authority of the person it waited for.
  db.run(`CREATE TABLE IF NOT EXISTS approval_item_grants (id TEXT PRIMARY KEY, item_key TEXT NOT NULL, from_user TEXT NOT NULL, to_user TEXT NOT NULL, reason TEXT, created_at TEXT, ended_at TEXT)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_approval_delegations_delegate ON approval_delegations(delegate)`);
  db.run(`CREATE TABLE IF NOT EXISTS approval_sla_runs (id TEXT PRIMARY KEY, ran_at TEXT, checked INTEGER, reminders INTEGER, escalations INTEGER, note TEXT)`);
}

function all(db: Db, sql: string, params: unknown[] = []): Row[] {
  const stmt = db.prepare(sql);
  stmt.bind(params as never[]);
  const out: Row[] = [];
  while (stmt.step()) out.push(stmt.getAsObject() as Row);
  stmt.free();
  return out;
}

/** The day in Dubai: the period a screen shows is the period that counts. */
const today = (d = new Date()) => new Date(d.getTime() + 4 * 3600000).toISOString().slice(0, 10);

/* ── Settings ─────────────────────────────────────────────────────────── */

const posOrNull = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 365 ? n : null;
};

export function cleanSettings(input: Partial<ApprovalSettings>): ApprovalSettings {
  const limits = Array.isArray(input.amountLimits) ? input.amountLimits : [];
  return {
    reminderDays: posOrNull(input.reminderDays),
    secondReminderDays: posOrNull(input.secondReminderDays),
    escalationDays: posOrNull(input.escalationDays),
    escalateTo: typeof input.escalateTo === 'string' && input.escalateTo.trim() ? input.escalateTo.trim().slice(0, 80) : 'manager',
    highPriorityHalf: Boolean(input.highPriorityHalf),
    workingDays: input.workingDays === undefined ? true : Boolean(input.workingDays),
    amountLimits: limits
      .map(l => ({ module: String(l?.module || '').slice(0, 60), amount: Number(l?.amount), approverRole: String(l?.approverRole || '').slice(0, 60) }))
      .filter(l => l.module && Number.isFinite(l.amount) && l.amount > 0 && l.approverRole)
      .slice(0, 50),
  };
}

export async function getSettings(): Promise<ApprovalSettings> {
  const db = await getDb();
  ensure(db);
  let row = all(db, `SELECT data, updated_by, updated_at FROM approval_settings WHERE id = 'global'`)[0];
  if (!row && !all(db, `SELECT id FROM approval_settings WHERE id = 'seed-2026-12-16'`).length) {
    const now = new Date().toISOString();
    db.run(`INSERT OR IGNORE INTO approval_settings (id, data, updated_by, updated_at) VALUES ('global', ?, ?, ?)`, [JSON.stringify(APPROVED_REMINDER_RULES), APPROVED_BY, now]);
    db.run(`INSERT OR IGNORE INTO approval_settings (id, data, updated_by, updated_at) VALUES ('seed-2026-12-16', '{}', ?, ?)`, [APPROVED_BY, now]);
    saveDb();
    row = all(db, `SELECT data, updated_by, updated_at FROM approval_settings WHERE id = 'global'`)[0];
  }
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...cleanSettings(JSON.parse(String(row.data))), updatedBy: String(row.updated_by || ''), updatedAt: String(row.updated_at || '') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(input: Partial<ApprovalSettings>, by: string): Promise<ApprovalSettings> {
  const db = await getDb();
  ensure(db);
  const clean = cleanSettings(input);
  const now = new Date().toISOString();
  db.run(`INSERT OR REPLACE INTO approval_settings (id, data, updated_by, updated_at) VALUES ('global', ?, ?, ?)`, [JSON.stringify(clean), by, now]);
  saveDb();
  return { ...clean, updatedBy: by, updatedAt: now };
}

/* ── Delegation ───────────────────────────────────────────────────────── */

const toDelegation = (r: Row): Delegation => ({
  id: String(r.id), delegator: String(r.delegator), delegate: String(r.delegate),
  startDate: String(r.start_date), endDate: String(r.end_date), scope: String(r.scope || 'approvals'),
  reason: String(r.reason || ''), createdBy: String(r.created_by || ''), createdAt: String(r.created_at || ''),
  revokedAt: r.revoked_at ? String(r.revoked_at) : null, revokedBy: r.revoked_by ? String(r.revoked_by) : null,
  covers: COVERS.includes(String(r.covers)) ? String(r.covers) : COVER_ALL, limit: r.amount_limit === null || r.amount_limit === undefined ? null : Number(r.amount_limit),
  kind: String(r.kind || ''), message: String(r.message || ''), leaveId: String(r.leave_id || ''), acceptedAt: r.accepted_at ? String(r.accepted_at) : null,
});

export const isActiveOn = (d: Delegation, day = today()) => !d.revokedAt && !!d.acceptedAt && d.startDate <= day && day <= d.endDate;

export async function listDelegations(filter: { username?: string; all?: boolean } = {}): Promise<Delegation[]> {
  const db = await getDb();
  ensure(db);
  const rows = filter.all
    ? all(db, `SELECT * FROM approval_delegations ORDER BY start_date DESC`)
    : all(db, `SELECT * FROM approval_delegations WHERE delegator = ? OR delegate = ? ORDER BY start_date DESC`, [filter.username, filter.username]);
  return rows.map(toDelegation);
}

export class DelegationError extends Error {}

export async function createDelegation(input: { delegator: string; delegate: string; startDate: string; endDate: string; reason?: string; covers?: string; limit?: number | null; kind?: string; message?: string; leaveId?: string; /** An earlier period this one takes the place of. */ replaces?: string }, by: string): Promise<Delegation> {
  const dateOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const delegator = String(input.delegator || '').trim();
  const delegate = String(input.delegate || '').trim();
  if (!delegator || !delegate) throw new DelegationError('Choose who is away and who covers.');
  if (normalizeAccess(delegator) === normalizeAccess(delegate)) throw new DelegationError('A person cannot delegate to themselves.');
  if (!dateOk(input.startDate) || !dateOk(input.endDate)) throw new DelegationError('Enter the start and end dates.');
  if (input.endDate < input.startDate) throw new DelegationError('The end date is before the start date.');
  if (!(await findProfile(delegate))) throw new DelegationError('The delegate is not a known ERP user.');
  const covers = COVERS.includes(String(input.covers)) ? String(input.covers) : COVER_ALL;
  const asked = input.limit === null || input.limit === undefined || String(input.limit) === '' ? null : Number(input.limit);
  if (asked !== null && (!Number.isFinite(asked) || asked <= 0)) throw new DelegationError('Enter a valid limit.');
  if (covers === COVER_MONEY && asked === null) throw new DelegationError('Enter the limit for money items.');
  const limit = covers === COVER_ALL || covers === COVER_MONEY ? asked : null;
  const db = await getDb();
  ensure(db);
  // No chains: the delegate must not be away themselves in the same period.
  const overlap = all(db, `SELECT * FROM approval_delegations WHERE delegator = ? AND revoked_at IS NULL AND NOT (end_date < ? OR start_date > ?)`, [delegate, input.startDate, input.endDate]);
  if (overlap.length) throw new DelegationError('The delegate is away in the same period. Choose someone else.');
  const own = all(db, `SELECT * FROM approval_delegations WHERE delegator = ? AND revoked_at IS NULL AND NOT (end_date < ? OR start_date > ?) AND id <> ?`, [delegator, input.startDate, input.endDate, String(input.replaces || '')]);
  if (own.length) throw new DelegationError('There is already an out-of-office period for these dates. End it first.');
  const record: Delegation = {
    id: `DLG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    delegator, delegate, startDate: input.startDate, endDate: input.endDate, scope: 'approvals',
    reason: String(input.reason || '').slice(0, 300), createdBy: by, createdAt: new Date().toISOString(),
    covers, limit, kind: String(input.kind || '').slice(0, 60), message: String(input.message || '').slice(0, 300), leaveId: String(input.leaveId || '').slice(0, 80), acceptedAt: null,
  };
  if (input.replaces) db.run('UPDATE approval_delegations SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL', [record.createdAt, by, input.replaces]);
  db.run(`INSERT INTO approval_delegations (id, delegator, delegate, start_date, end_date, scope, reason, created_by, created_at, covers, amount_limit, kind, message, leave_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [record.id, delegator, delegate, record.startDate, record.endDate, record.scope, record.reason, by, record.createdAt, covers, limit, record.kind, record.message, record.leaveId]);
  logAudit(db, by, 'Delegation created', `${delegator} → ${delegate}, ${record.startDate} to ${record.endDate}`);
  saveDb();
  await addNotification({
    id: `NOTIF-${record.id}`, user: delegate, read: false, date: record.createdAt, type: 'delegation',
    link: '/delegations', message: `Please accept: you are asked to cover approvals for ${String((await findProfile(delegator) as { name?: string } | null)?.name || delegator)} from ${record.startDate} to ${record.endDate}.`,
  }, by);
  return record;
}

/** The delegate agrees. Only that person can, so nobody is made responsible without knowing. */
export async function acceptDelegation(id: string, by: string): Promise<Delegation> {
  const db = await getDb();
  ensure(db);
  const row = all(db, 'SELECT * FROM approval_delegations WHERE id = ?', [id])[0];
  if (!row) throw new DelegationError('This delegation was not found.');
  const d = toDelegation(row);
  if (normalizeAccess(d.delegate) !== normalizeAccess(by)) throw new DelegationError('Only the delegate can accept.');
  if (d.revokedAt || d.endDate < today()) throw new DelegationError('This delegation has ended.');
  if (d.acceptedAt) return d;
  const now = new Date().toISOString();
  db.run('UPDATE approval_delegations SET accepted_at = ? WHERE id = ?', [now, id]);
  logAudit(db, by, 'Delegation accepted', `${d.delegator} → ${d.delegate}`);
  saveDb();
  await addNotification({ id: `NOTIF-ACC-${d.id}`, user: d.delegator, read: false, date: now, type: 'delegation', link: '/delegations', message: `${String((await findProfile(d.delegate) as { name?: string } | null)?.name || d.delegate)} accepted to cover your approvals from ${d.startDate} to ${d.endDate}.` }, by);
  return { ...d, acceptedAt: now };
}

export async function revokeDelegation(id: string, by: string, isAdmin: boolean): Promise<boolean> {
  const db = await getDb();
  ensure(db);
  const row = all(db, `SELECT * FROM approval_delegations WHERE id = ?`, [id])[0];
  if (!row) return false;
  const d = toDelegation(row);
  if (!isAdmin && normalizeAccess(d.delegator) !== normalizeAccess(by) && normalizeAccess(d.createdBy) !== normalizeAccess(by) && normalizeAccess(d.delegate) !== normalizeAccess(by)) {
    throw new DelegationError('Only the person who is away, the delegate or an administrator can end this delegation.');
  }
  db.run(`UPDATE approval_delegations SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL`, [new Date().toISOString(), by, id]);
  logAudit(db, by, 'Delegation ended', `${d.delegator} → ${d.delegate}`);
  saveDb();
  return true;
}

export interface ActiveGrant extends CoverScope { delegator: string }
/** The people `username` covers for today and what is covered. */
export async function activeGrants(username: string, day = today()): Promise<ActiveGrant[]> {
  // Called on many hot paths; never let a delegation lookup break the caller.
  try {
    const db = await getDb();
    ensure(db);
    return all(db, `SELECT * FROM approval_delegations WHERE delegate = ? AND revoked_at IS NULL AND accepted_at IS NOT NULL AND start_date <= ? AND end_date >= ?`, [username, day, day])
      .map(toDelegation).map(d => ({ delegator: d.delegator, covers: d.covers, limit: d.limit }));
  } catch {
    return [];
  }
}
/** People whose approvals `username` currently covers. Someone covering leave only gets no other department's data. */
export async function activeDelegatorsFor(username: string, day = today()): Promise<string[]> {
  return (await activeGrants(username, day)).filter(grant => grant.covers !== COVER_LEAVE).map(grant => grant.delegator);
}

/* ── One item given to somebody else ──────────────────────────────────── */

export const itemKey = (module: string, kind: string, id: unknown) => `${module}|${kind}|${String(id)}`;
export interface ItemGrant { id: string; key: string; from: string; to: string; reason: string; createdAt: string }
export async function itemGrants(): Promise<ItemGrant[]> {
  try {
    const db = await getDb();
    ensure(db);
    return all(db, 'SELECT * FROM approval_item_grants WHERE ended_at IS NULL ORDER BY created_at').map(r => ({ id: String(r.id), key: String(r.item_key), from: String(r.from_user), to: String(r.to_user), reason: String(r.reason || ''), createdAt: String(r.created_at) }));
  } catch { return []; }
}
export const itemGrantsFor = async (username: string) => (await itemGrants()).filter(grant => normalizeAccess(grant.to) === normalizeAccess(username));
/** Writes the grant. The caller has checked that the item waits for `from` and that `to` may have it. */
export async function giveItem(grant: { key: string; from: string; to: string; reason: string; title: string }, by: string): Promise<void> {
  const db = await getDb();
  ensure(db);
  const now = new Date().toISOString();
  db.run('UPDATE approval_item_grants SET ended_at = ? WHERE item_key = ? AND from_user = ? AND ended_at IS NULL', [now, grant.key, grant.from]);
  db.run('INSERT INTO approval_item_grants (id, item_key, from_user, to_user, reason, created_at) VALUES (?,?,?,?,?,?)', [`GRT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, grant.key, grant.from, grant.to, grant.reason, now]);
  logAudit(db, by, 'Approval reassigned', `${grant.key}: ${grant.from} → ${grant.to}${grant.reason ? `, ${grant.reason}` : ''}`);
  saveDb();
  await addNotification({ user: grant.to, read: false, date: now, type: 'delegation', link: '/approvals-inbox', message: `An approval was given to you: "${grant.title}".` }, by);
}

/** Who covers for `username` today, if anyone. */
export async function activeDelegateOf(username: string, day = today()): Promise<string | null> {
  try {
    const db = await getDb();
    ensure(db);
    const r = all(db, `SELECT delegate FROM approval_delegations WHERE delegator = ? AND revoked_at IS NULL AND accepted_at IS NOT NULL AND start_date <= ? AND end_date >= ? LIMIT 1`, [username, day, day])[0];
    return r ? String(r.delegate) : null;
  } catch {
    return null;
  }
}

export async function findProfile(username: string): Promise<(AccessActor & { username: string; managerUsername?: string; status?: string }) | null> {
  const fromDb = await getUserByUsername(username).catch(() => null);
  if (fromDb) return fromDb;
  const seed = USERS.find(u => normalizeAccess(u.username) === normalizeAccess(username));
  return seed ? { ...seed } : null;
}

/** The actor plus everyone they cover for today (for permission checks). With `item`, only the people whose delegation covers it. */
export async function actingProfiles(actor: AccessActor & { username: string }, item?: CoverItem): Promise<{ actor: AccessActor & { username: string }; onBehalfOf: string | null }[]> {
  const out: { actor: AccessActor & { username: string }; onBehalfOf: string | null }[] = [{ actor, onBehalfOf: null }];
  for (const grant of await activeGrants(actor.username)) {
    if (item ? !covered(grant, item) : grant.covers === COVER_LEAVE) continue;
    const p = await findProfile(grant.delegator);
    if (p) out.push({ actor: { ...p, username: p.username }, onBehalfOf: p.username });
  }
  return out;
}

function logAudit(db: Db, user: string, action: string, details: string) {
  try {
    db.run(`INSERT INTO audit_logs (id, action, user, date, details, module) VALUES (?,?,?,?,?,?)`,
      [`apr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, action, user, new Date().toISOString(), details, 'Approvals']);
  } catch { /* audit table may not exist in a fresh test database */ }
}

/* ── Reminder and escalation job ──────────────────────────────────────── */

export interface WaitingItem {
  key: string;           // stable id, e.g. 'request:REQ-1:dept:asma'
  /** One escalation per decision, even when several people can take it. */
  escalationKey?: string;
  title: string;
  holder: string;        // username the item waits on
  since: string;         // ISO date the wait started
  priority?: string;
  link?: string;
  requestId?: string;
}

const daysBetween = (fromIso: string, now: Date) => {
  const t = Date.parse(fromIso);
  return Number.isFinite(t) ? (now.getTime() - t) / 86400000 : 0;
};

/** Whole working days (Monday to Friday) completed since `fromIso`. */
export function workingDaysBetween(fromIso: string, now: Date): number {
  const start = Date.parse(fromIso);
  if (!Number.isFinite(start) || start >= now.getTime()) return 0;
  let count = 0;
  const d = new Date(start);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 1);
  const end = new Date(now.getTime());
  end.setUTCHours(0, 0, 0, 0);
  while (d <= end && count < 400) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) count++;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return count;
}

export async function escalationTarget(holder: string, rule: string): Promise<string | null> {
  if (rule && rule !== 'manager' && rule !== 'director') return rule;
  const profile = await findProfile(holder);
  if (rule === 'manager' && profile?.managerUsername && normalizeAccess(profile.managerUsername) !== normalizeAccess(holder)) return profile.managerUsername;
  // Director / organisation level: the first active organisation-level manager who is not the holder.
  const people = [...(await getUsers().catch(() => [])), ...USERS];
  const top = people.find(p => hasOrganizationAccess(p) && String(p.role) === 'Manager' && normalizeAccess(p.username) !== normalizeAccess(holder));
  return top ? top.username : null;
}

/**
 * One pass of the reminder job. Idempotent: each reminder or escalation for an
 * item is sent once (dedupe key), however often the job runs.
 */
export async function runSlaSweep(items: WaitingItem[], now = new Date()): Promise<{ checked: number; reminders: number; escalations: number; off: boolean }> {
  const s = await getSettings();
  const off = s.reminderDays === null && s.secondReminderDays === null && s.escalationDays === null;
  let reminders = 0, escalations = 0;
  if (!off) {
    for (const item of items) {
      if (!item.holder || !item.since) continue;
      const factor = s.highPriorityHalf && /high|urgent/i.test(String(item.priority || '')) ? 0.5 : 1;
      const waited = s.workingDays ? workingDaysBetween(item.since, now) : daysBetween(item.since, now);
      const unit = s.workingDays ? 'working days' : 'days';
      const recipients = new Set<string>([item.holder]);
      const cover = await activeDelegateOf(item.holder);
      if (cover) recipients.add(cover);
      const base = { read: false, date: now.toISOString(), type: 'reminder', ...(item.requestId ? { requestId: item.requestId } : {}), ...(item.link ? { link: item.link } : {}) };
      if (s.reminderDays !== null && waited >= s.reminderDays * factor) {
        for (const user of recipients) {
          const r = await addNotification({ ...base, user, dedupeKey: `sla:r1:${item.key}:${user}`, message: `Reminder: "${item.title}" has been waiting for your decision for ${Math.floor(waited)} ${unit}.` }, 'system');
          if (!r.duplicate) reminders++;
        }
      }
      if (s.secondReminderDays !== null && waited >= s.secondReminderDays * factor) {
        for (const user of recipients) {
          const r = await addNotification({ ...base, user, dedupeKey: `sla:r2:${item.key}:${user}`, message: `Second reminder: "${item.title}" is still waiting for your decision (${Math.floor(waited)} ${unit}).` }, 'system');
          if (!r.duplicate) reminders++;
        }
      }
      if (s.escalationDays !== null && waited >= s.escalationDays * factor) {
        const target = await escalationTarget(item.holder, s.escalateTo);
        if (target) {
          const r = await addNotification({ ...base, user: target, type: 'escalation', dedupeKey: `sla:esc:${item.escalationKey || item.key}`, message: `Escalated: "${item.title}" has waited ${Math.floor(waited)} ${unit} for a decision.` }, 'system');
          if (!r.duplicate) escalations++;
        }
      }
    }
  }
  const db = await getDb();
  ensure(db);
  db.run(`INSERT INTO approval_sla_runs (id, ran_at, checked, reminders, escalations, note) VALUES (?,?,?,?,?,?)`,
    [`SLA-${now.getTime()}-${Math.random().toString(36).slice(2, 5)}`, now.toISOString(), items.length, reminders, escalations, off ? 'rules off' : '']);
  db.run(`DELETE FROM approval_sla_runs WHERE id NOT IN (SELECT id FROM approval_sla_runs ORDER BY ran_at DESC LIMIT 200)`);
  saveDb();
  return { checked: items.length, reminders, escalations, off };
}

export async function lastSlaRun(): Promise<Row | null> {
  const db = await getDb();
  ensure(db);
  return all(db, `SELECT * FROM approval_sla_runs ORDER BY ran_at DESC LIMIT 1`)[0] || null;
}

/** Does the actor hold the approver role named in an amount limit? */
export function meetsApproverRole(actor: AccessActor | null | undefined, approverRole: string): boolean {
  if (!actor) return false;
  const want = normalizeAccess(approverRole);
  if (['director', 'general manager', 'dg', 'organisation', 'organization'].includes(want)) return hasOrganizationAccess(actor);
  if (want.endsWith(' manager')) {
    const dept = want.replace(/ manager$/, '');
    return normalizeAccess(actor.role) === 'manager' && normalizeAccess(actor.dept).startsWith(dept.slice(0, 4));
  }
  return normalizeAccess(actor.role) === want || hasOrganizationAccess(actor);
}

/** The record a decision is about. With no amount or type given, the engine looks the record up where it waits. */
export interface DecisionItem { module: string; id: unknown; kind?: string; money?: boolean; amount?: number | null; leave?: boolean }

async function waitingFor(username: string, item: DecisionItem) {
  // Loaded only when needed: the departments' own servers import this file.
  const { buildInbox, coverItem } = await import('@/lib/approval-inbox');
  const p = await findProfile(username);
  if (!p) return [];
  const list = await buildInbox({ username: p.username, name: String((p as { name?: string }).name || ''), role: String(p.role || ''), dept: String(p.dept || '') });
  return list.filter(entry => entry.module === item.module && entry.id === String(item.id ?? '') && (!item.kind || entry.kind === item.kind) && !entry.preparedByMe).map(entry => ({ key: entry.key || '', ...coverItem(entry) }));
}

/**
 * Out of office for any approval check (B4b). Returns the profile whose
 * authority allows the action: the actor's own first, then (if the actor is
 * covering) the absent approver's. Never lets the delegate decide the absent
 * person's own record. When the authority is borrowed, the change history
 * records "on behalf of" for every field written in this request.
 *
 * A delegation may be limited (type, amount). It is then used only for an item
 * it covers: pass the record, or 'reading' when nothing is decided. A limited
 * delegation with no item, or with one that cannot be found, is refused.
 */
export async function pickApprover<P extends AccessActor & { username: string; name?: string }>(
  actor: P,
  allowed: (profile: P) => boolean,
  recordOwners: unknown[] = [],
  item?: DecisionItem | 'reading',
): Promise<{ profile: P; onBehalfOf: string | null } | null> {
  if (allowed(actor)) return { profile: actor, onBehalfOf: null };
  const owners = recordOwners.map(normalizeAccess).filter(Boolean);
  const borrow = async (name: string): Promise<P | null> => {
    const p = await findProfile(name);
    if (!p) return null;
    if (owners.includes(normalizeAccess(p.username)) || owners.includes(normalizeAccess((p as { name?: string }).name))) return null;
    const profile = { ...actor, ...p, username: p.username } as P;
    return allowed(profile) ? profile : null;
  };
  const use = (profile: P) => { markOnBehalfOf(profile.username); return { profile, onBehalfOf: profile.username }; };
  for (const grant of await activeGrants(actor.username)) {
    const profile = await borrow(grant.delegator);
    if (!profile) continue;
    if (coversEverything(grant) || item === 'reading') return use(profile);
    if (!item) continue;
    const known: CoverItem[] = item.money !== undefined ? [{ money: item.money, amount: item.amount ?? null, leave: item.leave }] : await waitingFor(profile.username, item);
    if (known.length && known.every(entry => covered(grant, entry))) return use(profile);
  }
  // A single item given by the person it waited for. It must still wait for that person.
  if (item && item !== 'reading') {
    for (const grant of await itemGrantsFor(actor.username)) {
      if (!grant.key.startsWith(item.module + '|') || !grant.key.endsWith('|' + String(item.id ?? ''))) continue;
      const profile = await borrow(grant.from);
      if (profile && (await waitingFor(profile.username, item)).some(entry => entry.key === grant.key)) return use(profile);
    }
  }
  return null;
}
