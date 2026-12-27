/**
 * Home dashboard figures — pure, no fetching.
 *
 * Everything is derived from the rows the caller passes in. Nothing is
 * estimated: a table that is missing gives zero / an empty list, and the UI
 * says so instead of inventing a figure.
 */

import { departmentName } from '@/lib/org-rules';

export type HomeRow = Record<string, unknown>;

export interface HomeInput {
  budgets?: HomeRow[] | null;
  /** Paid orders of the year that no budget line knows about, by department. */
  paidOutside?: { dept: string; amount: number }[];
  lpos?: HomeRow[] | null;
  /** event_milestones joined with their event: eventTitle, dept. */
  milestones?: HomeRow[] | null;
  calendar?: HomeRow[] | null;
  leave?: HomeRow[] | null;
  assetRequests?: HomeRow[] | null;
  serviceRequests?: HomeRow[] | null;
  projects?: HomeRow[] | null;
  letters?: HomeRow[] | null;
}

export interface HomeApproval {
  id: string;
  kind: 'leave-manager' | 'leave-hr' | 'asset' | 'service';
  module: 'hr' | 'assets';
  title: string;
  by: string;
  dept: string;
  date: string;
}

export interface HomeDeadline { date: string; days: number; title: string; source: string; dept: string }

export interface HomeData {
  today: string;
  fiscalYear: number;
  budget: { total: number; spent: number; lines: number; byDept: { dept: string; allocated: number; spent: number }[] };
  pos: { count: number; amount: number; depts: string[]; monthly: number[] };
  deadlines: HomeDeadline[];
  calendar: { date: string; count: number; kind: 'deadline' | 'finance' }[];
  approvals: HomeApproval[];
  projects: { active: number; draft: number };
  letters: { total: number; approved: number };
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const live = (r: HomeRow) => !num(r.isDeleted) && !num(r.softDeleted);
const day = (v: unknown) => str(v).slice(0, 10);
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 864e5);
const CLOSED = /^(done|completed?|closed|cancel+ed|approved)$/i;

export function buildHome(input: HomeInput, opts: { today: string; fiscalYear: number; dept: string | null }): HomeData {
  const { today, fiscalYear, dept } = opts;
  const inScope = (r: HomeRow) => !dept || str(r.dept || r.department) === dept;
  const rows = (x?: HomeRow[] | null) => (x || []).filter(live).filter(inScope);

  // Budget: approved lines of this fiscal year, and what was paid outside them (the sum the dashboards use).
  const budgets = rows(input.budgets).filter(b => num(b.fiscalYear) === fiscalYear && /^(active|approved)$/i.test(str(b.status)));
  const byDeptMap = new Map<string, { dept: string; allocated: number; spent: number }>();
  for (const b of budgets) {
    const k = str(b.dept || b.department) || '—';
    const x = byDeptMap.get(k) || { dept: k, allocated: 0, spent: 0 };
    x.allocated += num(b.allocated ?? b.totalAllocated);
    x.spent += num(b.spent ?? b.usedAmount);
    byDeptMap.set(k, x);
  }
  for (const paid of input.paidOutside || []) {
    if (!paid.amount || (dept && departmentName(dept) !== departmentName(paid.dept))) continue;
    const k = [...byDeptMap.keys()].find(name => departmentName(name) === departmentName(paid.dept)) || paid.dept;
    const x = byDeptMap.get(k) || { dept: k, allocated: 0, spent: 0 };
    x.spent += paid.amount;
    byDeptMap.set(k, x);
  }
  const byDept = [...byDeptMap.values()].sort((a, b) => b.allocated - a.allocated);

  // Purchase orders issued (not cancelled / rejected) this fiscal year.
  const pos = rows(input.lpos).filter(p => !/cancel|reject|void/i.test(str(p.status)) && day(p.date).startsWith(String(fiscalYear)));
  const monthly = Array.from({ length: 12 }, () => 0);
  for (const p of pos) { const m = Number(day(p.date).slice(5, 7)) - 1; if (m >= 0 && m < 12) monthly[m] += num(p.amount); }

  // Deadlines: open milestones due from today to 14 days ahead.
  const deadlines = rows(input.milestones)
    .filter(m => !CLOSED.test(str(m.status)))
    .map(m => ({ date: day(m.dueDate), title: str(m.title), source: str(m.eventTitle), dept: str(m.dept) }))
    .filter(m => m.date && daysBetween(today, m.date) >= 0 && daysBetween(today, m.date) <= 14)
    .map(m => ({ ...m, days: daysBetween(today, m.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source));

  const cal = new Map<string, { date: string; count: number; kind: 'deadline' | 'finance' }>();
  for (const d of deadlines) { const x = cal.get(d.date) || { date: d.date, count: 0, kind: 'deadline' as const }; x.count++; cal.set(d.date, x); }
  for (const c of (input.calendar || []).filter(live)) {
    const d = day(c.date); if (!d || cal.has(d)) continue;
    cal.set(d, { date: d, count: 1, kind: 'finance' });
  }

  // Approvals still waiting on someone.
  const approvals: HomeApproval[] = [];
  for (const l of rows(input.leave)) {
    const st = str(l.status);
    const kind = /^pending$/i.test(st) ? 'leave-manager' : /^manager approved$/i.test(st) ? 'leave-hr' : null;
    if (kind) approvals.push({ id: str(l.id), kind, module: 'hr', title: str(l.type), by: str(l.empName), dept: str(l.dept), date: day(l.appliedDate || l.submittedDate) });
  }
  for (const a of rows(input.assetRequests)) if (/^(submitted|pending)$/i.test(str(a.status)))
    approvals.push({ id: str(a.id), kind: 'asset', module: 'assets', title: str(a.assetType || a.assetCat), by: str(a.empName), dept: str(a.dept), date: day(a.submittedDate) });
  for (const s of rows(input.serviceRequests)) if (/^pending$/i.test(str(s.status)))
    approvals.push({ id: str(s.id), kind: 'service', module: 'hr', title: str(s.type), by: str(s.empName), dept: str(s.dept), date: day(s.submittedDate) });

  const projects = rows(input.projects);
  const letters = rows(input.letters);
  return {
    today, fiscalYear,
    budget: { total: byDept.reduce((a, b) => a + b.allocated, 0), spent: byDept.reduce((a, b) => a + b.spent, 0), lines: budgets.length, byDept },
    pos: { count: pos.length, amount: pos.reduce((a, p) => a + num(p.amount), 0), depts: [...new Set(pos.map(p => str(p.dept)).filter(Boolean))], monthly },
    deadlines,
    calendar: [...cal.values()].sort((a, b) => a.date.localeCompare(b.date)),
    approvals,
    projects: { active: projects.filter(p => /active|in progress|ongoing/i.test(str(p.status))).length, draft: projects.filter(p => /draft/i.test(str(p.status))).length },
    letters: { total: letters.length, approved: letters.filter(l => /approved/i.test(str(l.status))).length },
  };
}
