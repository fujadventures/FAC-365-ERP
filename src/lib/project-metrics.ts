import type { Project, ProjectKpi } from '@/types';

/* ─────────────── budget + schedule variance (F3/F5) ─────────────── */

export interface BudgetVariance {
  budget: number;
  actual: number;
  variance: number;
  variancePct: number;
  overBudget: boolean;
}

/** The locked baseline budget (falls back to the original estimate). */
export function budgetOfProject(p: Partial<Project>): number {
  return Number(p.approvedBudget ?? p.budgetBaseline ?? p.estimatedBudget ?? p.budget ?? 0) || 0;
}

export function actualCostOf(
  p: Partial<Project>,
  costLines?: { amount?: number; actualAmount?: number }[],
): number {
  if (typeof p.actualFinalCost === 'number' && p.actualFinalCost > 0) return p.actualFinalCost;
  if (typeof p.actualBudget === 'number' && p.actualBudget > 0) return p.actualBudget;
  if (Array.isArray(costLines) && costLines.length) {
    return costLines.reduce((s, c) => s + (Number(c.actualAmount) || Number(c.amount) || 0), 0);
  }
  return Number(p.spent) || 0;
}

export function computeBudgetVariance(
  p: Partial<Project>,
  costLines?: { amount?: number; actualAmount?: number }[],
): BudgetVariance {
  const budget = budgetOfProject(p);
  const actual = actualCostOf(p, costLines);
  const variance = budget - actual;
  const variancePct = budget > 0 ? (variance / budget) * 100 : 0;
  return { budget, actual, variance, variancePct, overBudget: variance < 0 };
}

export interface ScheduleVariance {
  plannedPct: number;
  actualPct: number;
  variancePct: number;
  spi: number;
}

function daysBetween(a: string, b: string): number {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
  return Math.round((d2 - d1) / 86400000);
}

/** Schedule performance: earned (actual) vs planned percentage. */
export function computeScheduleVariance(
  p: Partial<Project>,
  today = new Date().toISOString().slice(0, 10),
): ScheduleVariance {
  const start = p.baselineStartDate || p.startDate || '';
  const end = p.baselineEndDate || p.endDate || '';
  const total = daysBetween(start, end);
  const elapsed = daysBetween(start, today);
  const plannedPct = total > 0 ? Math.min(100, Math.max(0, (elapsed / total) * 100)) : 0;
  const actualPct = Number(p.progress) || Number(p.completion) || 0;
  const variancePct = actualPct - plannedPct;
  const spi = plannedPct > 0 ? actualPct / plannedPct : 0;
  return {
    plannedPct: Math.round(plannedPct),
    actualPct: Math.round(actualPct),
    variancePct: Math.round(variancePct),
    spi: Math.round(spi * 100) / 100,
  };
}

/* ─────────────── KPI parsing + achievement (F5/F7) ─────────────── */

interface RawKpi {
  id?: string;
  name?: string;
  target?: number;
  unit?: string;
  actual?: number;
}

function parseArray(raw?: string): RawKpi[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as RawKpi[]) : [];
  } catch {
    return [];
  }
}

/**
 * Merge the KPI targets with their latest actuals.
 * `kpiTargets` = [{ id, name, target, unit }], `kpiActuals` = [{ id, actual }].
 * After completion, `benefitsAchieved` carries the realization figures.
 */
export function parseProjectKpis(project: Partial<Project>): ProjectKpi[] {
  const targets = parseArray(project.kpiTargets);
  const actuals = parseArray(project.kpiActuals);
  const benefits = parseArray(project.benefitsAchieved);
  const benefitMap = new Map(benefits.map((b) => [String(b.id ?? ''), b]));
  return targets.map((t, i) => {
    const id = t.id || `KPI-${i + 1}`;
    const fromBenefit = benefitMap.get(id);
    const actual = fromBenefit?.actual
      ?? actuals.find((a) => a.id === id)?.actual
      ?? 0;
    return {
      id,
      name: t.name || `KPI ${i + 1}`,
      target: Number(t.target) || 0,
      unit: t.unit || '',
      actual: Number(actual) || 0,
    };
  });
}

/** Average achievement across all KPIs (capped at 100% each). */
export function kpiAchievement(kpis: ProjectKpi[]): number {
  if (!kpis.length) return 0;
  const sum = kpis.reduce((s, k) => {
    const pct = k.target > 0
      ? Math.min(100, (k.actual / k.target) * 100)
      : (k.actual > 0 ? 100 : 0);
    return s + pct;
  }, 0);
  return Math.round(sum / kpis.length);
}

/* ─────────────── progress from tasks (F5 + closure gate) ─────────────── */

export function hasOpenTasks(tasks: Partial<{ status?: string }>[]): boolean {
  return tasks.some((t) => {
    const s = String(t.status || '').toLowerCase();
    return s !== 'done' && s !== 'completed';
  });
}

/** Weighted earned-value progress from the task list (0–100). */
export function progressFromTasks(tasks: Partial<{ status?: string; progress?: number; estimatedHrs?: number }>[]): number {
  if (!tasks.length) return 0;
  let total = 0;
  let earned = 0;
  for (const t of tasks) {
    const weight = Number(t.estimatedHrs) || 1;
    const s = String(t.status || '').toLowerCase();
    const pct = s === 'done' || s === 'completed' ? 100 : Number(t.progress) || 0;
    total += weight;
    earned += (pct / 100) * weight;
  }
  return total ? Math.round((earned / total) * 100) : 0;
}

export interface ProjectPerformance {
  progress: number;
  budget: BudgetVariance;
  schedule: ScheduleVariance;
  kpis: ProjectKpi[];
  kpiPct: number;
  openTasks: number;
  isDelayed: boolean;
  isOverBudget: boolean;
}

/** One-call roll-up of every performance indicator the UI shows. */
export function computePerformance(
  project: Partial<Project>,
  tasks: Partial<{ status?: string; progress?: number; estimatedHrs?: number }>[] = [],
  costLines?: { amount?: number; actualAmount?: number }[],
): ProjectPerformance {
  const progress = tasks.length ? progressFromTasks(tasks) : Number(project.progress) || 0;
  const budget = computeBudgetVariance(project, costLines);
  const schedule = computeScheduleVariance(project);
  const kpis = parseProjectKpis(project);
  const openTasks = tasks.filter((t) => {
    const s = String(t.status || '').toLowerCase();
    return s !== 'done' && s !== 'completed';
  }).length;
  return {
    progress,
    budget,
    schedule,
    kpis,
    kpiPct: kpiAchievement(kpis),
    openTasks,
    isDelayed: schedule.variancePct < -5,
    isOverBudget: budget.overBudget,
  };
}
