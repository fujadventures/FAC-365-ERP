/* FAC360 — Rule-based business insights.
   Produces insights ONLY from real, supplied figures. It never invents
   financial figures, events or performance. Every insight is labelled as a
   FACT (derived directly from a supplied metric) or a SUGGESTION (a
   recommended next action), and carries its source + reporting period.
   No auto-approval / record mutation happens here — it is presentation only. */

export type InsightKind = 'fact' | 'suggestion';
export type InsightSeverity = 'info' | 'warning' | 'critical';

export interface Insight {
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  title: string;
  detail: string;
  /** Human-readable metric value the insight is derived from, if any. */
  metric?: string;
  /** Where the figure came from (e.g. "Department KPI records"). */
  source: string;
  /** Reporting period / as-of date. */
  asOf: string;
}

export interface DepartmentInsightInput {
  department: string;
  asOf: string;
  /** Real KPI figures already computed by the module (value null = unavailable). */
  kpis?: { label: string; value: number | null; danger?: boolean }[];
  overdue?: number;
  pendingApprovals?: number;
  openItems?: number;
  completedItems?: number;
  /** Optional supplier of a reliable prior-period total for trend facts. */
  previousTotal?: number | null;
  currentTotal?: number | null;
}

const SRC = 'Department KPI records';

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Build a deterministic, factual insight set. Pure and side-effect free. */
export function buildDepartmentInsights(input: DepartmentInsightInput): Insight[] {
  const { department, asOf } = input;
  const out: Insight[] = [];
  const push = (i: Omit<Insight, 'source' | 'asOf'>) => out.push({ ...i, source: SRC, asOf });
  let n = 0;
  const id = () => `${department}-insight-${n++}`;

  if (finite(input.overdue) && input.overdue > 0) {
    push({
      id: id(),
      kind: 'fact',
      severity: input.overdue >= 5 ? 'critical' : 'warning',
      title: `${input.overdue} overdue item${input.overdue === 1 ? '' : 's'}`,
      detail: `${department} has ${input.overdue} record${input.overdue === 1 ? '' : 's'} past their deadline as of ${asOf}.`,
      metric: String(input.overdue),
    });
  }

  if (finite(input.pendingApprovals) && input.pendingApprovals > 0) {
    push({
      id: id(),
      kind: 'fact',
      severity: 'warning',
      title: `${input.pendingApprovals} awaiting approval`,
      detail: `${input.pendingApprovals} ${department} record${input.pendingApprovals === 1 ? '' : 's'} are waiting on an approval decision.`,
      metric: String(input.pendingApprovals),
    });
  }

  // Trend fact only when a reliable prior and current total are both supplied.
  if (finite(input.currentTotal) && finite(input.previousTotal) && input.previousTotal > 0) {
    const delta = input.currentTotal - input.previousTotal;
    const pct = Math.round((delta / input.previousTotal) * 100);
    if (pct !== 0) {
      push({
        id: id(),
        kind: 'fact',
        severity: 'info',
        title: `${pct > 0 ? '+' : ''}${pct}% vs previous period`,
        detail: `Total moved from ${input.previousTotal} to ${input.currentTotal} (${delta > 0 ? '+' : ''}${delta}) versus the previous comparable period.`,
        metric: `${pct > 0 ? '+' : ''}${pct}%`,
      });
    }
  }

  // Surface the highest-danger KPI with a real value as an informational fact.
  const worst = (input.kpis ?? [])
    .filter(k => finite(k.value) && k.value > 0 && k.danger)
    .sort((a, b) => (b.value as number) - (a.value as number))[0];
  if (worst && finite(worst.value)) {
    push({
      id: id(),
      kind: 'fact',
      severity: 'warning',
      title: worst.label,
      detail: `${worst.label} is currently ${worst.value} for ${department}.`,
      metric: String(worst.value),
    });
  }

  if (finite(input.openItems) && finite(input.completedItems) && input.openItems + input.completedItems > 0) {
    const rate = Math.round((input.completedItems / (input.openItems + input.completedItems)) * 100);
    push({
      id: id(),
      kind: 'fact',
      severity: 'info',
      title: `${rate}% completion`,
      detail: `${input.completedItems} of ${input.openItems + input.completedItems} records are complete for the current period.`,
      metric: `${rate}%`,
    });
  }

  if (out.length === 0) {
    push({
      id: id(),
      kind: 'fact',
      severity: 'info',
      title: 'No exceptions recorded',
      detail: `No overdue or pending-approval items were found for ${department} as of ${asOf}.`,
    });
  }

  // Suggestions are always clearly labelled and never executed automatically.
  const actionable = (input.overdue ?? 0) > 0 || (input.pendingApprovals ?? 0) > 0;
  if (actionable) {
    push({
      id: id(),
      kind: 'suggestion',
      severity: 'info',
      title: 'Suggested next step',
      detail:
        (input.overdue ?? 0) > 0
          ? 'Review the overdue items and clear or reassign the ones blocking progress.'
          : 'Review the pending approvals so the workflow can continue.',
    });
  }

  return out;
}
