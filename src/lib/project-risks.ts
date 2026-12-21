/*
 * Project risks and issues (Projects V2, Phase 1). A risk may happen; an issue
 * already did. Score = likelihood × impact with Low 1, Medium 3, High 5 and
 * Happened 5, so the highest score is 25 and 15 or more counts as high.
 */

export const LEVELS = ['Low', 'Medium', 'High', 'Happened'] as const;
export type Level = typeof LEVELS[number];
const LEVEL_VALUE: Record<string, number> = { Low: 1, Medium: 3, High: 5, Happened: 5 };

export const RISK_STATUSES = ['Open', 'Watching', 'Escalated', 'Closed'] as const;
export const RISK_TYPES = ['Risk', 'Issue'] as const;
export const ISSUE_KINDS = ['Safety', 'Environmental', 'Permit or regulatory', 'Stakeholder', 'Design', 'Site condition', 'Other'] as const;

export interface Decision { who: string; when: string; text: string }
export interface ResponseAction { id: string; text: string; owner: string; due: string; status: 'Open' | 'In progress' | 'Done' }

export interface ProjectRiskRow {
  id: string; ref?: string; projectId: string; type: string; title: string;
  likelihood?: string; impact?: string; score?: number; owner?: string; plan?: string; reviewDate?: string;
  status: string; escalated?: number; costImpact?: number | null; delayDays?: number | null; resolutionDate?: string;
  linkedTaskIds?: string; decisions?: string; residualLikelihood?: string; residualImpact?: string; responses?: string;
  sourceRiskId?: string; sourceRule?: string; raisedBy?: string; createdAt?: string; version?: number;
}

export function riskScore(likelihood?: string, impact?: string): number {
  return (LEVEL_VALUE[String(likelihood)] ?? 0) * (LEVEL_VALUE[String(impact)] ?? 0);
}
export const isHighScore = (score: number) => score >= 15;

/** Score after the plan, or null when the residual levels are not set. */
export function residualScore(r: Pick<ProjectRiskRow, 'residualLikelihood' | 'residualImpact'>): number | null {
  if (!r.residualLikelihood || !r.residualImpact) return null;
  return riskScore(r.residualLikelihood, r.residualImpact);
}

export function parseList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  try { const v = JSON.parse(String(value || '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** The review date has passed (Asia/Dubai date `today`) and the item is still open. */
export function reviewOverdue(r: Pick<ProjectRiskRow, 'reviewDate' | 'status'>, today: string): boolean {
  return !!r.reviewDate && r.status !== 'Closed' && String(r.reviewDate).slice(0, 10) < today;
}

export type RiskAction = 'update-plan' | 'escalate' | 'log-decision' | 'close' | 'occurred' | 'reopen' | 'set-residual';

export function riskTransition(r: Pick<ProjectRiskRow, 'status' | 'type'>, action: RiskAction, fields: Record<string, unknown> = {}):
  { ok: true; next: string } | { ok: false; error: string } {
  const status = String(r.status || 'Open');
  const text = (k: string) => String(fields[k] ?? '').trim();
  if (status === 'Closed' && action !== 'reopen') return { ok: false, error: 'This item is closed. Reopen it first.' };
  switch (action) {
    case 'update-plan':
      if (!text('plan')) return { ok: false, error: 'Write the plan.' };
      if (!text('reviewDate')) return { ok: false, error: 'Pick a review date.' };
      return { ok: true, next: status === 'Escalated' ? 'Escalated' : 'Watching' };
    case 'escalate':
      if (!text('reason')) return { ok: false, error: 'Say why it is escalated.' };
      return { ok: true, next: 'Escalated' };
    case 'log-decision':
      if (!text('text')) return { ok: false, error: 'Write the decision.' };
      return { ok: true, next: status };
    case 'set-residual':
      if (!LEVELS.includes(text('residualLikelihood') as Level) || !LEVELS.includes(text('residualImpact') as Level)) return { ok: false, error: 'Pick both levels.' };
      return { ok: true, next: status };
    case 'close':
      if (!text('reason')) return { ok: false, error: 'Say why it is closed.' };
      return { ok: true, next: 'Closed' };
    case 'occurred':
      if (r.type !== 'Risk') return { ok: false, error: 'Only a risk can happen; this is already an issue.' };
      return { ok: true, next: 'Closed' };
    case 'reopen':
      if (status !== 'Closed') return { ok: false, error: 'Only a closed item can be reopened.' };
      return { ok: true, next: 'Open' };
    default:
      return { ok: false, error: 'Unknown action.' };
  }
}

/** The issue a risk turns into when it happens: linked back, with the real cost and delay. */
export function occurToIssue(risk: ProjectRiskRow, actual: { cost?: number; days?: number }, ids: { id: string; ref: string; who: string; now: string }): ProjectRiskRow {
  return {
    id: ids.id, ref: ids.ref, projectId: risk.projectId, type: 'Issue', title: risk.title,
    likelihood: 'Happened', impact: risk.impact || 'Medium', score: riskScore('Happened', risk.impact || 'Medium'),
    owner: risk.owner, plan: risk.plan, reviewDate: risk.reviewDate, status: 'Open', escalated: 0,
    costImpact: Number.isFinite(Number(actual.cost)) ? Number(actual.cost) : null,
    delayDays: Number.isFinite(Number(actual.days)) ? Math.round(Number(actual.days)) : null,
    linkedTaskIds: risk.linkedTaskIds, decisions: JSON.stringify([{ who: ids.who, when: ids.now, text: `Raised from risk ${risk.ref || risk.id}` }]),
    sourceRiskId: risk.id, raisedBy: ids.who, createdAt: ids.now, version: 1,
  };
}

export interface HealthRules { cpiMin: number; spiMin: number; daysLate: number }
export const DEFAULT_HEALTH_RULES: HealthRules = { cpiMin: 0.9, spiMin: 0.9, daysLate: 30 };

export interface HealthBreach { projectId: string; rule: string; title: string }

/**
 * Health rules that a project breaks (CPI or SPI under the limit, or finish date
 * passed by the set number of days). `open` lists `projectId|rule` keys that
 * already have an open auto issue, so each breach is raised once.
 */
export function healthBreaches(
  projects: { id: string; endDate?: string; status?: string; cpi?: number | null; spi?: number | null }[],
  rules: HealthRules, today: string, open: Set<string>,
): HealthBreach[] {
  const out: HealthBreach[] = [];
  const add = (projectId: string, rule: string, title: string) => { if (!open.has(`${projectId}|${rule}`)) out.push({ projectId, rule, title }); };
  for (const p of projects) {
    if (['Completed', 'Closed', 'Cancelled', 'Rejected'].includes(String(p.status))) continue;
    if (p.cpi != null && Number.isFinite(p.cpi) && p.cpi < rules.cpiMin) add(p.id, `cpi<${rules.cpiMin}`, `Cost health below ${rules.cpiMin.toFixed(2)}`);
    if (p.spi != null && Number.isFinite(p.spi) && p.spi < rules.spiMin) add(p.id, `spi<${rules.spiMin}`, `Time health below ${rules.spiMin.toFixed(2)}`);
    if (p.endDate) {
      const late = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(p.endDate).slice(0, 10)}T00:00:00Z`)) / 86400000);
      if (late >= rules.daysLate) add(p.id, `late>=${rules.daysLate}`, `${late} days past the finish date`);
    }
  }
  return out;
}

export function nextRiskRef(existing: string[], type: string): string {
  const prefix = type === 'Issue' ? 'ISS-' : 'RSK-';
  const max = existing.filter(r => r?.startsWith(prefix)).map(r => Number(r.slice(prefix.length)) || 0).reduce((a, b) => Math.max(a, b), 0);
  return prefix + String(max + 1).padStart(4, '0');
}
