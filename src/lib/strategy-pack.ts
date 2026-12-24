import { actionLate, day, decisionsOf, gapsOf, initiativeStage, KPI_STATES, lastBenefit, measure, num, offTarget, riskLevel, riskScore, RUNNING, targetText, text, unitText, goalLive, goalStage, type Point, type Rec } from '@/lib/strategy-rules';

/*
 * What a review meeting reads: the scorecard, initiatives, risks and decisions
 * as they stand on one day. A pack is a frozen copy, so the minutes always
 * belong to the figures people saw.
 */

export interface PackSource { goals: Rec[]; kpis: Rec[]; readings: Rec[]; initiatives: Rec[]; auto: Record<string, Point[]>; risks: Rec[]; actions: Rec[]; criteria: Rec[]; reviews: Rec[] }
export interface Pack {
  madeAt: string; madeBy: string; day: string; progress: number | null;
  goals: { id: string; title: string; progress: number | null; status: string }[];
  kpis: { total: number; on: number; near: number; off: number; none: number };
  offTarget: { name: string; owner: string; actual: string; target: string; action: string }[];
  initiatives: { id: string; name: string; lead: string; done: number; budget: number; spent: number; status: string; benefit: string }[];
  risks: { id: string; name: string; score: number; level: string; owner: string; status: string }[];
  late: { id: string; title: string; owner: string; due: string }[];
  excellence: number | null;
  decisions: { meeting: string; text: string }[];
}
export function strategicProgress(goals: Rec[], progress: Map<string, number | null>): number | null {
  const parts = goals.filter(goal => goal.level === 'Strategic' && goalLive(goal)).map(goal => progress.get(text(goal.id)) ?? null).filter((part): part is number => part !== null);
  return parts.length ? Math.round(parts.reduce((sum, part) => sum + part, 0) / parts.length) : null;
}
export function selfScore(criteria: Rec[]): number | null {
  const scores = criteria.filter(item => item.score !== undefined && item.score !== null && item.score !== '').map(item => num(item.score));
  return scores.length ? Math.round(scores.reduce((sum, part) => sum + part, 0) / scores.length) : null;
}
export function makePack(from: PackSource, today: string, now: string, by: string): Pack {
  const { faces, progress } = measure(from, today);
  const states = [...faces.values()].map(face => face.status);
  const count = (state: string) => states.filter(item => item === state).length;
  const { off } = offTarget(from.kpis, faces, from.actions);
  return {
    madeAt: now, madeBy: by, day: today, progress: strategicProgress(from.goals, progress),
    goals: from.goals.filter(goal => goal.level === 'Strategic' && goalLive(goal)).map(goal => ({ id: text(goal.id), title: text(goal.title), progress: progress.get(text(goal.id)) ?? null, status: goalStage(goal, progress.get(text(goal.id)) ?? null, today) })),
    kpis: { total: states.length, on: count(KPI_STATES[0]), near: count(KPI_STATES[1]), off: count(KPI_STATES[2]), none: count(KPI_STATES[3]) },
    offTarget: off.map(kpi => {
      const action = from.actions.find(item => item.fromType === 'kpi' && item.fromId === kpi.id && item.status !== 'Closed');
      return { name: text(kpi.name), owner: text(kpi.owner), actual: unitText(faces.get(text(kpi.id))?.actual, kpi.unit), target: targetText(kpi), action: action ? `${text(action.id)} ${text(action.title)}` : 'No action yet' };
    }),
    initiatives: from.initiatives.filter(item => RUNNING.includes(text(item.status))).map(item => ({ id: text(item.id), name: text(item.name), lead: text(item.lead), done: num(item.done), budget: num(item.budget), spent: num(item.spentNow), status: initiativeStage(item, today), benefit: text(lastBenefit(item)?.note) })),
    risks: from.risks.filter(item => item.status !== 'Closed').sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 10).map(item => ({ id: text(item.id), name: text(item.name), score: riskScore(item), level: riskLevel(riskScore(item)), owner: text(item.owner), status: text(item.status) })),
    late: from.actions.filter(item => actionLate(item, today)).map(item => ({ id: text(item.id), title: text(item.title), owner: text(item.owner), due: day(item.due) })),
    excellence: selfScore(from.criteria),
    decisions: from.reviews.filter(item => day(item.date) <= today).sort((a, b) => day(b.date).localeCompare(day(a.date))).slice(0, 2).flatMap(item => decisionsOf(item).map(entry => ({ meeting: text(item.title), text: text(entry.text) }))),
  };
}
export const openGaps = (criteria: Rec[], actions: Rec[]) => criteria.flatMap(item => gapsOf(item).map(gap => ({ gap, criterion: item, action: actions.find(action => action.fromType === 'gap' && action.fromId === gap.id) }))).filter(item => item.action?.status !== 'Closed');
