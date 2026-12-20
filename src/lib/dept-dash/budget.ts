/**
 * Budget snapshot: one department's (or the whole Centre's) approved budget for
 * the fiscal year, what is spent, what is committed on open purchase orders and
 * what is left. Read from Finance's own records; nothing is estimated. With no
 * approved budget line the snapshot says so instead of showing zeros.
 */
import { canonicalBudgetDept } from '@/lib/budget-plan';
import { L, type Reader, type DeptCtx, str, num, live, is } from './core';

export interface DeptBudget {
  /** Whose budget this is, e.g. "Human Resources · fiscal year 2026". */
  scope: L;
  approved: number;
  spent: number;
  committed: number;
  /** approved − spent − committed; negative when over-committed. */
  available: number;
  /** ok < 85% used (spent + committed), watch 85–100%, over > 100%, none = no approved line. */
  status: 'ok' | 'watch' | 'over' | 'none';
  lines: number;
  /** Approved budget lines, most used first (at most four). */
  topLines: { label: string; allocated: number; usedPct: number }[];
  /** Where "Open in Finance" goes. */
  go: string;
}

const APPROVED = /^(active|approved)$/i;
const OPEN_LPO_EXCLUDED = /cancel|reject|void|closed|completed/i;

/**
 * @param depts canonical budget departments (see canonicalBudgetDept), or 'all' for the whole Centre.
 */
export function buildBudgetSnapshot(read: Reader, ctx: DeptCtx, depts: string[] | 'all', name: L, go: string): DeptBudget {
  const { fiscalYear } = ctx;
  const mine = (dept: unknown) => depts === 'all' || depts.includes(canonicalBudgetDept(dept));
  const lines = read('finance_budgets', ['id', 'fiscalYear', 'dept', 'category', 'allocated', 'spent', 'status', 'isDeleted', 'data'])
    .filter(live)
    .filter(b => num(b.fiscalYear) === fiscalYear && is(b.status, APPROVED) && mine(b.dept));
  const approved = lines.reduce((s, b) => s + num(b.allocated), 0);
  const spent = lines.reduce((s, b) => s + num(b.spent), 0);
  const committed = read('lpos', ['id', 'amount', 'dept', 'status', 'paymentStatus', 'isDeleted'])
    .filter(live)
    .filter(p => mine(p.dept) && !is(p.status, OPEN_LPO_EXCLUDED) && !is(p.paymentStatus, /^paid$/i))
    .reduce((s, p) => s + num(p.amount), 0);
  const available = approved - spent - committed;
  const used = approved > 0 ? (spent + committed) / approved : 0;
  const status: DeptBudget['status'] = approved <= 0 ? 'none' : used > 1 ? 'over' : used >= 0.85 ? 'watch' : 'ok';

  const lineLabel = (b: Record<string, unknown>) => {
    try { const d = JSON.parse(str(b.data)); if (d && typeof d.title === 'string' && d.title.trim()) return d.title.trim(); } catch { /* not a plan row */ }
    return str(b.category) || str(b.dept) || str(b.id);
  };
  const ranked = lines.filter(b => num(b.allocated) > 0)
    .map(b => ({ label: lineLabel(b), allocated: num(b.allocated), usedPct: (num(b.spent) / num(b.allocated)) * 100 }))
    .sort((a, b) => b.usedPct - a.usedPct || b.allocated - a.allocated);
  const topLines = ranked.slice(0, 4);

  return {
    scope: L(`${name.en} · fiscal year ${fiscalYear}`, `${name.ar} · السنة المالية ${fiscalYear}`),
    approved, spent, committed, available, status, lines: lines.length, topLines, go,
  };
}
