import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { isSystemAdministrator } from '@/lib/access-policy';
import { escalationTarget, getSettings, isActiveOn, listDelegations, workingDaysBetween, type ApprovalSettings, type Delegation } from '@/lib/approval-engine';
import { buildInbox, coverItem, type InboxItem } from '@/lib/approval-inbox';
import type { Account } from '@/lib/exploration-server';
import { isPerson, orgRecords, same, saveOrgRecord } from '@/lib/org-records';
import { covered, departmentName, num, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';

/*
 * What waits for a decision in the whole centre, and how long each decision took.
 * Every module keeps its own records; this only watches them come and go.
 */

export interface Waiting extends InboxItem { key: string; dept: string; holders: string[] }
let memo: { at: number; list: Promise<Waiting[]> } | null = null;
/** Every open approval with the people who may decide it. Read at most twice a minute. */
export function allWaiting(accounts: Account[], fresh = false): Promise<Waiting[]> {
  if (!fresh && memo && Date.now() - memo.at < 30000) return memo.list;
  const list = (async () => {
    const found = new Map<string, Waiting>();
    for (const user of accounts.filter(person => !isSystemAdministrator(person))) {
      for (const item of await buildInbox({ username: user.username, name: user.name, role: String(user.role || ''), dept: String(user.dept || '') })) {
        const key = text(item.key);
        const known: Waiting = found.get(key) || { ...item, key, dept: departmentName(item.dept || item.module), holders: [], preparedByMe: false };
        if (!item.preparedByMe && !isPerson(user, item.submittedBy)) known.holders.push(user.username);
        found.set(key, known);
      }
    }
    return [...found.values()];
  })();
  memo = { at: Date.now(), list };
  list.catch(() => { memo = null; });
  return list;
}
export const forgetWaiting = () => { memo = null; };

/* ── Moving up ─────────────────────────────────────────────────────────── */

export interface Raised { why: 'late' | 'limit'; to: string }
export interface WaitingFace extends Waiting { days: number; raised: Raised | null }
/** How long each item waits, and whether it moved up: nobody decided in time, or it is above what the delegate may decide. */
export async function faces(list: Waiting[], rules?: ApprovalSettings, delegations?: Delegation[], now = new Date()): Promise<WaitingFace[]> {
  const settings = rules || await getSettings();
  const active = (delegations || await listDelegations({ all: true })).filter(d => isActiveOn(d));
  const targets = new Map<string, Promise<string | null>>();
  const target = (holder: string) => { const known = targets.get(holder) || escalationTarget(holder, settings.escalateTo); targets.set(holder, known); return known; };
  return Promise.all(list.map(async (item): Promise<WaitingFace> => {
    const days = workingDaysBetween(item.submittedAt, now);
    const away = item.holders.map(holder => active.find(d => same(d.delegator, holder)));
    const above = item.holders.length > 0 && away.every(d => d && !covered(d, coverItem(item)));
    const late = settings.escalationDays !== null && days >= settings.escalationDays;
    if (!item.holders.length || (!late && !above)) return { ...item, days, raised: null };
    const to = await target(item.holders[0]);
    return { ...item, days, raised: to && !item.holders.some(holder => same(holder, to)) && !same(item.submittedBy, to) ? { why: above ? 'limit' : 'late', to } : null };
  }));
}

/* ── The ledger ────────────────────────────────────────────────────────── */

const RESULT: [RegExp, string][] = [[/reject|declin/i, 'Rejected'], [/return|sent? back/i, 'Returned'], [/withdr|cancel|delet/i, 'Withdrawn'], [/approv|releas|verif|accept|sign|order/i, 'Approved']];
export const NO_RESULT = 'Result not recorded';
/** What the audit trail says about an item that no longer waits. */
export function outcome(item: Row, audit: Row[], accounts: Account[]): { result: string; decidedBy: string; decidedAt: string } {
  for (const line of audit) {
    if (text(line.target) !== text(item.refId) || text(line.date) < text(item.firstSeen)) continue;
    const result = RESULT.find(([pattern]) => pattern.test(text(line.action)))?.[1] || RESULT.find(([pattern]) => pattern.test(text(line.details)))?.[1];
    if (result) return { result, decidedBy: accounts.find(user => isPerson(user, line.actor))?.username || text(line.actor), decidedAt: text(line.date) };
  }
  return { result: NO_RESULT, decidedBy: '', decidedAt: '' };
}
/** The ledger after this look: new items open a line, items that are gone or moved a step close theirs. Only the changed lines come back. */
export function reconcile(saved: Row[], live: WaitingFace[], audit: Row[], accounts: Account[], delegations: Delegation[], now: string): Row[] {
  const changed: Row[] = [];
  const open = new Map(saved.filter(row => !row.endedAt).map(row => [text(row.key), row]));
  const here = new Map(live.map(item => [item.key, item]));
  for (const [key, row] of open) {
    const item = here.get(key);
    if (item && item.status === row.status) {
      const raised = item.raised?.why || '';
      if (raised && !row.raised) changed.push({ ...row, raised, raisedAt: now, raisedTo: item.raised!.to });
      continue;
    }
    const end = outcome(row, audit, accounts);
    const result = item && end.result === NO_RESULT ? 'Approved' : end.result;
    const endedAt = end.decidedAt || now;
    const holders = Array.isArray(row.holders) ? row.holders.map(text) : [];
    const byDelegate = !!end.decidedBy && !holders.some(holder => same(holder, end.decidedBy)) && delegations.some(d => same(d.delegate, end.decidedBy) && holders.some(holder => same(holder, d.delegator)) && isActiveOn(d, new Date(Date.parse(endedAt) + 4 * 3600000).toISOString().slice(0, 10)));
    changed.push({ ...row, endedAt, result, decidedBy: end.decidedBy, days: workingDaysBetween(text(row.since), new Date(endedAt)), byDelegate });
  }
  for (const item of live) {
    const row = open.get(item.key);
    if (row && row.status === item.status) continue;
    // Seen before: this step starts now, not on the day the record was written.
    const again = saved.some(line => line.key === item.key);
    changed.push({
      id: `WAIT:${item.key}@${now}`, key: item.key, module: item.module, kind: item.kind, refId: item.id, ...(item.code ? { code: item.code } : {}), title: item.title, dept: item.dept, by: item.submittedBy, amount: item.amount, money: !!item.money, href: item.href,
      status: item.status, holders: item.holders, since: again ? now : item.submittedAt || now, firstSeen: now, ...(item.raised ? { raised: item.raised.why, raisedAt: now, raisedTo: item.raised.to } : {}),
    });
  }
  return changed;
}
export const auditRows = (db: SqlJsDatabase): Row[] => {
  try { return (db.exec('SELECT action, actor, target, details, date FROM admin_audit_logs ORDER BY date DESC LIMIT 4000')[0]?.values || []).map(([action, actor, target, details, date]) => ({ action, actor, target, details, date })); } catch { return []; }
};
export interface Ledger { live: WaitingFace[]; rows: Row[]; changed: Row[] }
/** The ledger as it stands this minute. The job saves `changed`; a page only shows it. */
export async function ledgerNow(db: SqlJsDatabase, accounts: Account[], fresh = false): Promise<Ledger> {
  const delegations = await listDelegations({ all: true });
  const live = await faces(await allWaiting(accounts, fresh), undefined, delegations);
  const saved = orgRecords(db, 'waiting');
  const changed = reconcile(saved, live, auditRows(db), accounts, delegations, new Date().toISOString());
  const byId = new Map(saved.map(row => [text(row.id), row]));
  for (const row of changed) byId.set(text(row.id), row);
  return { live, rows: [...byId.values()], changed };
}
export function saveLedger(db: SqlJsDatabase, changed: Row[], now: string) {
  for (const row of changed) saveOrgRecord(db, 'waiting', text(row.id), row, now);
}
/** Average working days of the decisions taken since a day; null without any. */
export function decisionDays(rows: Row[], from: string, dept?: string): { average: number | null; count: number } {
  const list = rows.filter(row => row.endedAt && text(row.endedAt) >= from && ['Approved', 'Rejected', 'Returned'].includes(text(row.result)) && (!dept || row.dept === dept));
  return { average: list.length ? list.reduce((sum, row) => sum + num(row.days), 0) / list.length : null, count: list.length };
}
export const openRiskCount = (db: SqlJsDatabase, dept: string) => {
  const projects = new Map(queryAll(db, 'projects').filter(row => !Number(row.isDeleted || 0)).map(row => [row.id, departmentName(row.dept)]));
  return queryAll(db, 'project_risks').filter(row => !Number(row.isDeleted || 0) && !['Closed', 'Resolved'].includes(text(row.status)) && projects.get(row.projectId) === dept).length
    + queryAll(db, 'risks').filter(row => !['Closed', 'Resolved'].includes(text(row.status)) && departmentName(text(row.dept) || (() => { try { return JSON.parse(String(row.data || '{}')).dept; } catch { return ''; } })()) === dept).length;
};
