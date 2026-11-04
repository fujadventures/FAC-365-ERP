import type { Project, ProjectTask, ProjectCostLine } from '@/types';
import { budgetOfProject, actualCostOf, progressFromTasks } from '@/lib/project-metrics';

/* ───────────────────────── Earned Value Management ─────────────────────────
 * Classic money-based EVM on top of the project record:
 *   BAC = locked baseline budget
 *   PV  = planned value (linear time-phased: elapsed share of calendar × BAC)
 *   EV  = earned value  (task-weighted progress × BAC)
 *   AC  = actual cost   (governance chain, else approved cost lines, else spent)
 * Indicators: CV/SV (value), CPI/SPI (efficiency), EAC/VAC (forecast),
 * TCPI (required efficiency to finish on budget).
 * ==========================================================================*/

export interface EvmMetrics {
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cv: number;
  sv: number;
  cpi: number;
  spi: number;
  eac: number;
  vac: number;
  tcpi: number;
  health: 'on-track' | 'watch' | 'at-risk';
  progress: number;
  elapsedDays: number;
  totalDays: number;
}

function daysBetween(a: string, b: string): number {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
  return Math.round((d2 - d1) / 86400000);
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** Money-based CPI/SPI differ from the pct-based spi in project-metrics. */
export function computeEvm(
  project: Partial<Project>,
  tasks: Partial<ProjectTask>[] = [],
  costLines: Partial<ProjectCostLine>[] = [],
  today = new Date().toISOString().slice(0, 10),
): EvmMetrics {
  const bac = budgetOfProject(project);

  // PV: linear time-phased value from the (baseline → actual) calendar window.
  const start = project.baselineStartDate || project.startDate || '';
  const end = project.baselineEndDate || project.endDate || '';
  const totalDays = daysBetween(start, end);
  const elapsedDays = Math.max(0, daysBetween(start, today));
  const plannedPct = totalDays > 0 ? Math.min(1, elapsedDays / totalDays) : 0;
  const pv = r2(bac * plannedPct);

  // EV from task-weighted progress; fallback to the project's own progress %.
  const progress = tasks.length
    ? progressFromTasks(tasks)
    : Number(project.progress) || Number(project.completion) || 0;
  const ev = r2(bac * (progress / 100));

  // AC via the governance chain; only counted cost lines when neither
  // actualFinalCost nor actualBudget is present and cost lines exist.
  let ac = actualCostOf(project, undefined);
  if (ac === 0 && costLines.length) {
    ac = costLines
      .filter((c) => String(c.approvalStatus || 'Approved') !== 'Rejected')
      .reduce((s, c) => s + (Number(c.total) || 0), 0);
  }
  ac = r2(ac);

  const cv = r2(ev - ac);
  const sv = r2(ev - pv);
  const cpi = ac > 0 ? r2(ev / ac) : 1;
  const spi = pv > 0 ? r2(ev / pv) : 1;
  const eac = r2(cpi > 0 && ac > 0 ? bac / cpi : bac - cv);
  const vac = r2(bac - eac);
  const tcpi = bac - ev > 0 ? r2((bac - ev) / Math.max(1e-9, bac - ac)) : 1;

  return {
    bac: r2(bac),
    pv, ev, ac, cv, sv, cpi, spi, eac, vac, tcpi,
    health: evmHealth(cpi, spi),
    progress,
    elapsedDays,
    totalDays,
  };
}

/** Health band: ±5% of plan is on-track; −15% is the at-risk floor. */
export function evmHealth(cpi: number, spi: number): EvmMetrics['health'] {
  const worst = Math.min(cpi, spi);
  if (worst >= 0.95) return 'on-track';
  if (worst >= 0.85) return 'watch';
  return 'at-risk';
}

/** Portfolio roll-up across many projects (money is additive; efficiency = EV/AC). */
export function portfolioEvm(metrics: EvmMetrics[]): EvmMetrics {
  const sum = metrics.reduce(
    (acc, m) => ({
      bac: acc.bac + m.bac,
      pv: acc.pv + m.pv,
      ev: acc.ev + m.ev,
      ac: acc.ac + m.ac,
      totalDays: acc.totalDays + m.totalDays,
    }),
    { bac: 0, pv: 0, ev: 0, ac: 0, totalDays: 0 },
  );
  const cv = r2(sum.ev - sum.ac);
  const sv = r2(sum.ev - sum.pv);
  const cpi = sum.ac > 0 ? r2(sum.ev / sum.ac) : 1;
  const spi = sum.pv > 0 ? r2(sum.ev / sum.pv) : 1;
  const eac = r2(cpi > 0 ? sum.bac / cpi : sum.bac);
  return {
    ...sum,
    cv, sv, cpi, spi,
    eac,
    vac: r2(sum.bac - eac),
    tcpi: 1,
    health: evmHealth(cpi, spi),
    progress: 0,
    elapsedDays: 0,
  };
}
