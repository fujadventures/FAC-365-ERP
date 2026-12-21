/*
 * Project requests (Projects V2, Phase 1). A request is a new project idea with
 * a business case. It is scored on four questions of 25 points each (strategic
 * fit, value, risk, urgency), ranked, and the best go for approval. Sending a
 * request for approval creates a governed project through the normal approval
 * chain; the two records stay linked both ways.
 */

export const REQUEST_STATUSES = ['Draft', 'Scoring', 'In approval', 'Approved', 'Parked', 'Rejected'] as const;
export type RequestStatus = typeof REQUEST_STATUSES[number];

export const SCORE_KEYS = ['fit', 'value', 'risk', 'urgency'] as const;
export type ScoreKey = typeof SCORE_KEYS[number];
export const SCORE_LABELS: Record<ScoreKey, string> = {
  fit: 'Strategic fit', value: 'Value', risk: 'Risk', urgency: 'Urgency',
};

export interface ProjectRequest {
  id: string; ref?: string; title: string; dept?: string; requestedBy?: string;
  problem?: string; benefit?: string; estimate?: number; months?: number; team?: string; businessCase?: string;
  fit?: number | null; value?: number | null; risk?: number | null; urgency?: number | null;
  status: string; projectId?: string; relatedIds?: string; lockedBudget?: number | null;
  parkedReason?: string; rejectedReason?: string; submittedAt?: string; createdBy?: string; createdAt?: string; version?: number;
}

const clamp = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(0, Math.min(25, Math.round(v))) : 0;
};

/** Total of the four scores, each kept between 0 and 25. */
export function requestScore(r: Partial<ProjectRequest>): number {
  return SCORE_KEYS.reduce((sum, k) => sum + clamp(r[k]), 0);
}

/** True when all four questions have an answer. */
export function isFullyScored(r: Partial<ProjectRequest>): boolean {
  return SCORE_KEYS.every(k => r[k] !== null && r[k] !== undefined && String(r[k]) !== '' && Number.isFinite(Number(r[k])));
}

const RANKED: string[] = ['Scoring', 'In approval'];

/** Open requests (Scoring, In approval) by score, highest first; ties go to the earlier one. Others get rank 0. */
export function rankRequests<R extends Partial<ProjectRequest> & { id: string }>(list: R[]): (R & { rank: number; score: number })[] {
  const open = list.filter(r => RANKED.includes(String(r.status)))
    .sort((a, b) => requestScore(b) - requestScore(a) || String(a.submittedAt || a.createdAt || '').localeCompare(String(b.submittedAt || b.createdAt || '')));
  const rank = new Map(open.map((r, i) => [r.id, i + 1]));
  return list.map(r => ({ ...r, rank: rank.get(r.id) ?? 0, score: requestScore(r) }));
}

export interface WaterlineRow { id: string; cumulative: number; aboveLine: boolean }

/**
 * The cut line: walk the ranked open requests adding up what each asks for;
 * a request is above the line while the running total fits the money left.
 * With no known fund (`null`) nothing is above the line.
 */
export function waterline<R extends { id: string; rank: number; estimate?: number }>(ranked: R[], available: number | null): WaterlineRow[] {
  let total = 0;
  return ranked.filter(r => r.rank > 0).sort((a, b) => a.rank - b.rank).map(r => {
    total += Math.max(0, Number(r.estimate) || 0);
    return { id: r.id, cumulative: total, aboveLine: available !== null && Number.isFinite(available) && total <= available };
  });
}

/** What-if: the same cut line with some requests left out. Saves nothing. */
export function whatIf<R extends { id: string; rank: number; estimate?: number }>(ranked: R[], excluded: string[], available: number | null): WaterlineRow[] {
  return waterline(ranked.filter(r => !excluded.includes(r.id)), available);
}

export type RequestAction = 'score' | 'send' | 'park' | 'resume' | 'reject';

/** Which status an action leads to, or why it is not allowed. */
export function requestTransition(r: Partial<ProjectRequest>, action: RequestAction, fields: { reason?: string } = {}):
  { ok: true; next: RequestStatus } | { ok: false; error: string } {
  const status = String(r.status || 'Draft');
  const reason = String(fields.reason || '').trim();
  switch (action) {
    case 'score':
      if (status === 'Draft' || status === 'Scoring') return { ok: true, next: 'Scoring' };
      return { ok: false, error: `A request that is ${status.toLowerCase()} cannot be scored.` };
    case 'send':
      if (status !== 'Scoring') return { ok: false, error: 'Score the request before sending it for approval.' };
      if (!isFullyScored(r)) return { ok: false, error: 'Answer all four scoring questions first.' };
      if (!(Number(r.estimate) > 0)) return { ok: false, error: 'Add the estimated cost first.' };
      return { ok: true, next: 'In approval' };
    case 'park':
      if (status !== 'Draft' && status !== 'Scoring') return { ok: false, error: 'Only a draft or a request being scored can be parked.' };
      if (!reason) return { ok: false, error: 'Say why the request is parked.' };
      return { ok: true, next: 'Parked' };
    case 'resume':
      if (status !== 'Parked') return { ok: false, error: 'Only a parked request can be taken up again.' };
      return { ok: true, next: 'Scoring' };
    case 'reject':
      if (!['Draft', 'Scoring', 'Parked'].includes(status)) return { ok: false, error: 'This request can no longer be rejected here.' };
      if (!reason) return { ok: false, error: 'Say why the request is rejected.' };
      return { ok: true, next: 'Rejected' };
    default:
      return { ok: false, error: 'Unknown action.' };
  }
}

/** Requests in approval or approved are locked: their content and scores cannot change. */
export function requestLocked(r: Partial<ProjectRequest>): boolean {
  return ['In approval', 'Approved', 'Rejected'].includes(String(r.status));
}

/**
 * The request's status as the linked project shows it: approved once the
 * project has left the approval stages, rejected when the project was.
 */
export function requestStatusFromProject(r: Partial<ProjectRequest>, project: { workflowStage?: string; status?: string } | undefined): string {
  if (String(r.status) !== 'In approval' || !project) return String(r.status || 'Draft');
  const stage = String(project.workflowStage || '');
  if (stage === 'rejected' || stage === 'cancelled') return 'Rejected';
  if (['approved', 'planned', 'in-progress', 'closure', 'completed'].includes(stage)) return 'Approved';
  return 'In approval';
}

/** Next free reference: REQ-2026-001 … */
export function nextRequestRef(existing: string[], year: number): string {
  const prefix = `REQ-${year}-`;
  const max = existing.filter(r => r?.startsWith(prefix)).map(r => Number(r.slice(prefix.length)) || 0).reduce((a, b) => Math.max(a, b), 0);
  return prefix + String(max + 1).padStart(3, '0');
}
