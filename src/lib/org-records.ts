import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { accountList, nextNumberIn, type Account } from '@/lib/exploration-server';
import { eventBudgetHold } from '@/lib/event-finance';
import { financeSeat, parseData, tableRows } from '@/lib/marketing-server';
import { checkedFiles, type ProjectCommand, type Row } from '@/lib/project-records';
import { REQ_CATEGORIES } from '@/data/users';
import {
  APPROVALS, budgetFigures, day, DEPT_HEAD, departmentName, departmentOf, FINANCE_STEP, GM_STEP, MANAGER, num, ORG_SETTINGS, requestOwner, shareOfYear, STRATEGY_STEP, text, WHO, type BudgetFigures, type OrgSettings,
} from '@/lib/org-rules';
import type { Actor, InboxItem } from '@/lib/approval-inbox';

/* What the Organization pages store, and who each step of a request, a budget transfer or a catalogue service waits for. */

export const same = (a: unknown, b: unknown) => !!text(a) && normalizeAccess(a) === normalizeAccess(b);
export const isPerson = (who: { username: string; name?: string | null }, id: unknown) => same(id, who.username) || same(id, who.name);

/* ── Records and files ─────────────────────────────────────────────────── */

export const orgRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM org_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));
export function saveOrgRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM org_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO org_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}
/** The next number of a series; a deleted record's number never comes back. */
export const nextOrgNumber = (db: SqlJsDatabase, refs: unknown[], prefix: string) => nextNumberIn(db, 'org_audit_log', refs, prefix, 4);
export function saveOrgFiles(cmd: ProjectCommand, files: unknown, recordId: string): number {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) cmd.db.run('INSERT INTO org_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return list.length;
}
export function orgSettings(db: SqlJsDatabase): OrgSettings {
  const saved = orgRecords(db, 'settings')[0] || {};
  return Object.fromEntries(Object.entries(ORG_SETTINGS).map(([key, value]) => [key, num(saved[key]) > 0 ? num(saved[key]) : value])) as unknown as OrgSettings;
}
export const requestRows = (db: SqlJsDatabase): Row[] => (db.exec('SELECT id, data FROM requests ORDER BY rowid')[0]?.values || []).map(([id, data]): Row => ({ ...parseData(data), id }));
export function saveOrgRequest(db: SqlJsDatabase, id: string, patch: Row) {
  const stored = db.exec('SELECT data FROM requests WHERE id = ?', [id])[0]?.values[0]?.[0];
  const data = JSON.stringify({ ...parseData(stored), ...patch, id });
  db.run('INSERT INTO requests (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', [id, data]);
}

/* ── Who a step waits for ──────────────────────────────────────────────── */

const people = (accounts: Account[]) => accounts.filter(user => !isSystemAdministrator(user));
export const isManagerRole = (user: { role?: string | null }) => normalizeAccess(user.role) === 'manager';
/** The managers of a department, without the organization's own managers. */
export const headsOf = (accounts: Account[], dept: unknown) => {
  const wanted = departmentName(dept);
  return people(accounts).filter(user => isManagerRole(user) && !hasOrganizationAccess(user) && departmentName(user.dept) === wanted);
};
export const topManagers = (accounts: Account[]) => people(accounts).filter(user => hasOrganizationAccess(user));

/**
 * The people who may take this step. Nobody decides what they asked for; when a
 * department has no manager the step goes to the organization's managers.
 */
export function stepHolders(accounts: Account[], step: unknown, about: { requester: unknown; dept: unknown }): Account[] {
  const others = (list: Account[]) => list.filter(user => !isPerson(user, about.requester));
  const requester = accounts.find(user => isPerson(user, about.requester));
  const first = (...lists: Account[][]) => lists.map(others).find(list => list.length) || others(accounts.filter(user => isSystemAdministrator(user)));
  if (step === MANAGER) {
    const named = (requester as { managerUsername?: string } | undefined)?.managerUsername;
    return first(named ? people(accounts).filter(user => same(user.username, named)) : [], headsOf(accounts, requester?.dept), topManagers(accounts));
  }
  if (step === DEPT_HEAD) return first(headsOf(accounts, about.dept), topManagers(accounts));
  if (step === STRATEGY_STEP) return first(headsOf(accounts, 'Strategy'), topManagers(accounts));
  if (step === FINANCE_STEP) return first(people(accounts).filter(financeSeat));
  if (step === GM_STEP) return first(topManagers(accounts));
  return [];
}

export interface OrgWaiting { area: 'requests' | 'transfers' | 'services'; kind: 'Request' | 'Budget transfer' | 'Service'; id: string; title: string; amount: number | null; step: string; requester: string; since: string; href: string; dept: string; holders: Account[] }
/** Everything on the Organization pages that waits for somebody's yes. */
export function orgSteps(db: SqlJsDatabase, accounts: Account[]): OrgWaiting[] {
  const list: Omit<OrgWaiting, 'holders'>[] = [
    ...requestRows(db).filter(r => r.serviceId && r.waitingFor).map(r => ({ area: 'requests' as const, kind: 'Request' as const, id: text(r.id), title: text(r.title), amount: null, step: text(r.waitingFor), requester: text(r.submittedBy), since: text(r.waitingSince), href: '/requests', dept: text(r.targetDept) })),
    ...orgRecords(db, 'transfer').filter(t => t.waitingFor).map(t => ({ area: 'transfers' as const, kind: 'Budget transfer' as const, id: text(t.id), title: `${text(t.fromDept)} to ${text(t.toDept)}: ${text(t.reason)}`, amount: num(t.amount), step: text(t.waitingFor), requester: text(t.createdBy), since: text(t.waitingSince), href: '/budget-management', dept: 'Finance' })),
    ...orgRecords(db, 'service').filter(s => s.waitingFor).map(s => ({ area: 'services' as const, kind: 'Service' as const, id: text(s.id), title: `${text(s.name)}${s.newLevel !== undefined && s.live ? ': new service level' : ''}`, amount: null, step: text(s.waitingFor), requester: text(s.askedBy || s.createdBy), since: text(s.waitingSince), href: '/services-catalogue', dept: text(s.dept) })),
  ];
  // The General Manager's yes comes from somebody other than the Finance signature.
  const signed = new Map(orgRecords(db, 'transfer').map(t => [text(t.id), text(t.financeBy)]));
  return list.map(item => ({ ...item, holders: stepHolders(accounts, item.step, item).filter(user => !(item.area === 'transfers' && item.step === GM_STEP && isPerson(user, signed.get(item.id)))) }));
}
export async function orgWaiting(db: SqlJsDatabase, actor: Actor): Promise<InboxItem[]> {
  let steps: OrgWaiting[];
  try { steps = orgSteps(db, await accountList()); } catch { return []; }
  return steps.filter(item => item.holders.some(user => same(user.username, actor.username))).map(item => ({
    module: 'Organization', kind: item.kind, id: item.id, title: item.title, amount: item.amount, status: `Waiting for ${item.step === MANAGER ? 'the manager' : item.step === DEPT_HEAD ? 'the department head' : item.step}`,
    submittedBy: item.requester, submittedAt: item.since, href: item.href, preparedByMe: false, dept: item.dept,
  }));
}

/* ── Budgets: Finance owns them, these only read ───────────────────────── */

export interface BudgetLineRow { id: string; department: string; line: string; year: string; budget: number; committed: number; spent: number; status: string }
/** Every budget line with one committed figure: purchases waiting for their invoice and money held for events. */
export function budgetLineRows(db: SqlJsDatabase): BudgetLineRow[] {
  const labels = new Map<string, number>();
  return queryAll(db, 'finance_budgets').filter(row => !Number(row.isDeleted || 0)).map(row => {
    const saved = parseData(row.data);
    const department = departmentName(row.dept);
    const month = num(saved.fiscalMonth);
    const base = [text(row.notes) || text(saved.title) || 'Department budget', month ? `month ${month}` : ''].filter(Boolean).join(', ').replace(/\s+/g, ' ').slice(0, 80);
    const key = `${department}|${row.fiscalYear}|${base}`;
    const n = (labels.get(key) || 0) + 1;
    labels.set(key, n);
    return {
      id: text(row.id), department, line: n > 1 ? `${base} (${n})` : base, year: text(row.fiscalYear), budget: num(row.allocated), spent: num(row.spent),
      committed: Math.round((num(saved.pendingAmount) + eventBudgetHold(db, text(row.id))) * 100) / 100, status: text(row.status) || 'Draft',
    };
  });
}
/** LPOs of a department that no budget line knows about. They are shown, and counted before a new LPO is made. */
export function lposOutside(db: SqlJsDatabase, year: string): Map<string, { open: number; paid: number }> {
  const posted = new Set(queryAll(db, 'finance_purchase_postings').map(row => text(row.requestId)));
  // Linked to an event or a project: that budget line holds the money already.
  const held = new Set([...queryAll(db, 'event_finance_lpos'), ...queryAll(db, 'project_finance_lpos')].map(row => normalizeAccess(row.lpoKey)));
  const out = new Map<string, { open: number; paid: number }>();
  for (const lpo of tableRows(db, 'lpos')) {
    if (['Rejected', 'Cancelled', 'Draft'].includes(text(lpo.status)) || !text(lpo.date).startsWith(year) || posted.has(text(lpo.requestId)) || held.has(normalizeAccess(lpo.lpoNo))) continue;
    const dept = departmentName(lpo.dept);
    const sum = out.get(dept) || { open: 0, paid: 0 };
    sum[text(lpo.paymentStatus) === 'Paid' ? 'paid' : 'open'] += num(lpo.amount);
    out.set(dept, sum);
  }
  return out;
}
export interface DepartmentBudget extends BudgetFigures { department: string; lines: BudgetLineRow[]; draft: number; outsideOpen: number; outsidePaid: number }
export function departmentBudgets(db: SqlJsDatabase, today: string, year = today.slice(0, 4)): DepartmentBudget[] {
  const settings = orgSettings(db);
  const outside = lposOutside(db, year);
  const rows = budgetLineRows(db).filter(line => line.year === year);
  return [...new Set([...rows.map(line => line.department), ...outside.keys()])].filter(Boolean).sort().map(department => {
    const own = rows.filter(line => line.department === department);
    const lines = own.filter(line => line.status === 'Active');
    const add = (of: (line: BudgetLineRow) => number) => Math.round(lines.reduce((sum, line) => sum + of(line), 0) * 100) / 100;
    return {
      department, lines, draft: own.filter(line => ['Draft', 'Submitted'].includes(line.status)).length, outsideOpen: outside.get(department)?.open || 0, outsidePaid: outside.get(department)?.paid || 0,
      ...budgetFigures({ budget: add(line => line.budget), committed: add(line => line.committed), spent: add(line => line.spent) }, year === today.slice(0, 4) ? shareOfYear(today) : 1, settings),
    };
  });
}
/** Why a new LPO of this department must wait for the General Manager, or ''. A department without a budget is Finance's own check. */
export function lpoStop(db: SqlJsDatabase, department: unknown, amount: number, today: string): string {
  const budget = departmentBudgets(db, today).find(row => row.department === departmentName(department));
  if (!budget || budget.budget <= 0) return '';
  const { stopAt } = orgSettings(db);
  const after = budget.committed + budget.spent + budget.outsideOpen + budget.outsidePaid + amount;
  return after > budget.budget * stopAt / 100 ? `${budget.department} would pass ${stopAt}% of its ${today.slice(0, 4)} budget. The General Manager must issue this LPO.` : '';
}
export const departmentIdOf = (name: unknown) => departmentOf(name)?.module || normalizeAccess(name);
export const dubaiDayOf = (value: unknown) => text(value).length > 10 && Number.isFinite(Date.parse(text(value))) ? new Date(Date.parse(text(value)) + 4 * 3600000).toISOString().slice(0, 10) : day(value);

/* ── The first catalogue: the services the old request form offered ────── */

const OLD_DESKS: Record<string, string> = { hr: 'Human Resources', it: 'IT', rangers: 'Destinations', destination: 'Destinations', support: 'Administration', designers: 'Marketing', photographers: 'Marketing', management: 'Management' };
/** Services that already have their own form. The catalogue opens it instead of a second one. */
const OWN_FORM: [RegExp, string][] = [
  [/^Leave Request$/, '/hr/leave'], [/^(LPO Request|Purchase Requisition|Supplier Invoice|Petty Cash Request|Payment Request|Advance Payment Request|Expense Reimbursement|Asset Purchase Request|Service Purchase Request)$/, '/requests?legacy=1'],
  [/^Budget Transfer$/, '/budget-management'], [/^Budget Approval$/, '/my-budget'], [/^(Course Enrollment|Training Request)$/, '/my-training'], [/^Letter Approval$/, '/administration/outgoing'],
];
export function seedCatalogue(db: SqlJsDatabase, now: string): boolean {
  if (orgRecords(db, 'seed').length) return false;
  const names = new Set<string>();
  let n = 0;
  for (const [desk, categories] of Object.entries(REQ_CATEGORIES)) for (const category of categories) {
    const dept = OLD_DESKS[desk] || departmentName(desk);
    const name = category === 'Other' ? 'Other request' : category;
    if (names.has(`${dept}|${name}`)) continue;
    names.add(`${dept}|${name}`);
    const link = OWN_FORM.find(([pattern]) => pattern.test(name))?.[1] || '';
    // The old form asked a manager and the department before any work began; nobody has relaxed that yet.
    saveOrgRecord(db, 'service', `SVC-${String(++n).padStart(4, '0')}`, { name, dept, who: WHO[0], approval: link ? APPROVALS[0] : APPROVALS[2], level: null, fields: link ? '' : 'Details', link, live: true, status: 'Live', createdBy: '', seeded: true }, now);
  }
  saveOrgRecord(db, 'seed', 'SEED-CATALOGUE', { at: now }, now);
  return true;
}
