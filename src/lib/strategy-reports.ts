import { OPS_FRAMEWORK_SEED } from '@/data/ops_framework';
import { DEPT_KPI_FRAMEWORK, SEED_KPI_EVIDENCE } from '@/data/strategy-legacy';
import { makePack, openGaps, type PackSource } from '@/lib/strategy-pack';
import {
  actionLate, benefitsOf, childrenOf, day, dubaiDate, frequencyOf, gapsOf, goalLinked, goalLive, goalStage, hasTarget, initiativeStage, KPI_STATES, lastBenefit, measure, num, PILLARS, STRATEGY, targetText, text, unitText, type Rec,
} from '@/lib/strategy-rules';

/* The tables behind the Reports list. The page downloads them; the schedule reminds the owner. */

export interface ReportTable { headers: string[]; rows: (string | number)[][] }
const rowsOf = (data: Rec, key: string) => (Array.isArray(data[key]) ? data[key] : []) as Rec[];
const OLD_TABLES: Record<string, string> = { improvements: 'Improvements', innovations: 'Ideas', op_plans: 'Operating plans' };

/** The share of people with a login who have a live goal that reaches the strategy. */
export function peopleLinked(goals: Rec[], officers: Rec[]): { linked: string[]; missing: string[] } {
  const have = new Set(goals.filter(goal => goal.level === 'Individual' && goalLive(goal) && goalLinked(goal, goals)).map(goal => text(goal.owner)));
  const names = [...new Set(officers.map(person => text(person.name)))].filter(Boolean);
  return { linked: names.filter(name => have.has(name)), missing: names.filter(name => !have.has(name)) };
}

export function strategyReport(name: string, data: Rec): ReportTable {
  const today = text(data.today);
  const source = data as unknown as PackSource;
  const [goals, kpis, initiatives, actions, criteria, targets, changes, officers, decisions] = ['goals', 'kpis', 'initiatives', 'actions', 'criteria', 'targets', 'changes', 'officers', 'decisions'].map(key => rowsOf(data, key));
  const person = (who: unknown) => text((data.names as Rec | undefined)?.[text(who)]) || text(who);
  const goalName = (id: unknown) => { const goal = goals.find(item => item.id === id); return goal ? `${text(goal.id)} ${text(goal.title)}` : ''; };
  const { faces, progress } = measure(source, today);
  if (name === 'Balanced scorecard') {
    const used = kpis.filter(kpi => kpi.status !== 'retired' && (hasTarget(kpi) || kpi.goalId));
    const line = (goal: Rec, kpi?: Rec): (string | number)[] => {
      const face = kpi && faces.get(text(kpi.id));
      const share = progress.get(text(goal.id));
      return [text(goal.pillar), goalName(goal.id), share === null || share === undefined ? '—' : `${share}%`, kpi ? text(kpi.name) : 'No KPI yet', kpi ? text(kpi.owner) : text(goal.owner), kpi ? frequencyOf(kpi) : '', kpi ? targetText(kpi) : '', kpi ? unitText(face?.actual, kpi.unit) : '', kpi ? unitText(face?.forecast, kpi.unit) : '', kpi ? face?.status || KPI_STATES[3] : goalStage(goal, share ?? null, today)];
    };
    const live = goals.filter(goalLive).sort((a, b) => PILLARS.indexOf(text(a.pillar)) - PILLARS.indexOf(text(b.pillar)) || text(a.id).localeCompare(text(b.id)));
    return { headers: ['Pillar', 'Goal', 'Goal progress', 'KPI', 'Owner', 'Frequency', 'Target', 'Actual', 'Year-end forecast', 'Status'], rows: [
      ...live.flatMap(goal => { const own = used.filter(kpi => kpi.goalId === goal.id); return own.length ? own.map(kpi => line(goal, kpi)) : goal.level === 'Individual' ? [] : [line(goal)]; }),
      ...used.filter(kpi => !live.some(goal => goal.id === kpi.goalId)).map(kpi => { const face = faces.get(text(kpi.id)); return ['Not linked to a goal', '', '', text(kpi.name), text(kpi.owner), frequencyOf(kpi), targetText(kpi), unitText(face?.actual, kpi.unit), unitText(face?.forecast, kpi.unit), face?.status || KPI_STATES[3]]; }),
    ] };
  }
  if (name === 'Board pack') {
    const pack = makePack(source, today, text(data.now), 'Report');
    return { headers: ['Part', 'Item', 'Owner', 'Details', 'Status'], rows: [
      ['Summary', 'Progress to 2030', '', pack.progress === null ? 'Not measured yet' : `${pack.progress}%`, ''], ['Summary', 'KPIs', '', `${pack.kpis.on} on target, ${pack.kpis.near} slightly off, ${pack.kpis.off} off target, ${pack.kpis.none} without a reading`, ''],
      ['Summary', 'Excellence self score', '', pack.excellence === null ? 'Not scored yet' : `${pack.excellence}%`, ''],
      ...pack.goals.map(goal => ['Strategic goals', `${goal.id} ${goal.title}`, '', goal.progress === null ? '—' : `${goal.progress}%`, goal.status]), ...pack.offTarget.map(kpi => ['KPIs off target', kpi.name, kpi.owner, `${kpi.actual} of ${kpi.target}. ${kpi.action}`, 'Off target']),
      ...pack.initiatives.map(item => ['Initiatives', `${item.id} ${item.name}`, item.lead, `${item.done}% done, AED ${item.spent.toLocaleString('en-US')} of ${item.budget.toLocaleString('en-US')}${item.benefit ? `. ${item.benefit}` : ''}`, item.status]),
      ...pack.risks.map(item => ['Risks', `${item.id} ${item.name}`, item.owner, `${item.score} · ${item.level}`, item.status]), ...pack.late.map(item => ['Late actions', `${item.id} ${item.title}`, item.owner, `Due ${item.due}`, 'Late']), ...pack.decisions.map(item => ['Last decisions', item.text, '', item.meeting, '']),
    ] };
  }
  if (name === 'Initiatives and benefits') return { headers: ['Initiative', 'Code', 'Goal', 'Lead', 'Budget AED', 'Spent AED', 'Done %', 'Project', 'Expected benefit', 'Benefit owner', 'Benefit so far', 'On track', 'Measured AED', 'Status'], rows: initiatives.map(item => {
    const last = lastBenefit(item);
    return [text(item.name), text(item.id), goalName(item.goalId), text(item.lead), num(item.budget), num(item.spentNow), num(item.done), text(item.projectNumber), text(item.benefit), text(item.benefitOwner), text(last?.note) || '—', text(last?.state) || '—', benefitsOf(item).reduce((sum, entry) => sum + num(entry.amount), 0), initiativeStage(item, today)];
  }) };
  if (name === 'Alignment report') {
    const { linked, missing } = peopleLinked(goals, officers);
    return { headers: ['Goal', 'Code', 'Level', 'Pillar', 'Owner', 'Serves', 'Goals under it', 'KPIs', 'Initiatives', 'Linked to the vision', 'Status'], rows: [
      ...goals.filter(goal => goal.status !== 'Closed').map(goal => [text(goal.title), text(goal.id), text(goal.level), text(goal.pillar), text(goal.owner), goal.level === 'Strategic' ? 'Vision' : goalName(goal.parentId) || 'No link', childrenOf(goal.id, goals).length, kpis.filter(kpi => kpi.goalId === goal.id).length, initiatives.filter(item => item.goalId === goal.id).length, goalLinked(goal, goals) ? 'Yes' : 'No', goalStage(goal, progress.get(text(goal.id)) ?? null, today)]),
      [`People with a linked goal: ${linked.length} of ${linked.length + missing.length}`, '', '', '', '', '', '', '', '', '', ''], ...missing.map(who => [`No linked goal: ${who}`, '', 'Individual', '', who, '', '', '', '', 'No', ''])] };
  }
  if (name === 'Excellence readiness') {
    const evidence = rowsOf(data, 'evidence');
    return { headers: ['Criterion', 'Pillar', 'Lead', 'Self score', 'Last year', 'Evidence files', 'Gap', 'Improvement action', 'Status'], rows: criteria.flatMap(item => {
      const line = (gap: string, action: string) => [text(item.name), text(item.pillar), text(item.lead), item.score === undefined || item.score === null ? '—' : `${num(item.score)}%`, item.lastScore === null ? '—' : `${num(item.lastScore)}%`, evidence.filter(entry => entry.criterion === item.key).length, gap, action, text(item.status)];
      const open = openGaps([item], actions);
      return gapsOf(item).length ? gapsOf(item).map(gap => { const found = actions.find(action => action.fromType === 'gap' && action.fromId === gap.id); return line(text(gap.text), found ? `${text(found.id)} ${text(found.title)} · ${actionLate(found, today) ? 'late' : text(found.status)}` : open.length ? 'No action yet' : ''); }) : [line('', '')];
    }) };
  }
  if (name === 'Strategy audit trail') {
    const kpiName = (id: unknown) => text(kpis.find(kpi => kpi.id === id)?.name);
    const answer = (item: Rec) => { const own = decisions.filter(entry => day(entry.date) && text(entry.date) >= text(item.createdAt) && (entry.refId === item.kpiId || entry.refId === item.refId) && entry.title && (item.kpiId ? entry.type === 'KPI target' : text(entry.type).endsWith('change'))); return own[0]; };
    const line = (item: Rec, what: string, change: string) => [dubaiDate(item.createdAt), what, change, text(item.reason), person(item.createdBy), item.status === 'Waiting approval' ? `Waits for ${text(item.waitingFor) || STRATEGY}` : text(item.status), text(item.decidedBy) || text(answer(item)?.actor), item.decidedAt ? dubaiDate(item.decidedAt) : ''];
    return { headers: ['Date', 'KPI or plan', 'Change', 'Reason', 'Asked by', 'Decision', 'Decided by', 'Decided on'], rows: [
      ...targets.map(item => { const kpi = kpis.find(entry => entry.id === item.kpiId) || {}; return line(item, kpiName(item.kpiId) || text(item.kpi), `Target ${item.from === null ? 'not set' : unitText(num(item.from), kpi.unit)} to ${unitText(num(item.to), kpi.unit)}`); }),
      ...changes.map(item => line(item, goalName(item.refId) || `${text(item.refId)} ${text(initiatives.find(entry => entry.id === item.refId)?.name)}`, text(item.words))),
    ].sort((a, b) => text(b[0]).localeCompare(text(a[0]))) };
  }
  if (name === 'Department KPI framework') {
    const key = (...parts: unknown[]) => parts.map(part => text(part).trim()).join('|');
    const reached = new Map(OPS_FRAMEWORK_SEED.map(row => [key(row.unit, row.sub, row.kpi), row]));
    const rows = DEPT_KPI_FRAMEWORK.depts.flatMap(dept => dept.divisions.flatMap(part => ([['Operations', part.operations], ['Goals', part.goals], ['Strategic', part.strategic]] as const).flatMap(([kind, lines]) => (lines || []).map(line => {
      const id = key(line.orgUnit || part.name, line.subProcess, line.indicator);
      const found = reached.get(id);
      reached.delete(id);
      return [dept.name, part.name, kind, line.strategicGoal, line.mainProcess || line.goal || '', line.subProcess || '', line.indicator, line.frequency, line.target, found ? `${Math.round(found.achieved * 100)}%` : ''];
    }))));
    return { headers: ['Department', 'Unit', 'Kind', 'Strategic goal', 'Process or goal', 'Sub-process', 'KPI', 'Frequency', 'Target', 'Reached then'], rows: [...rows, ...[...reached.values()].map(row => ['', row.unit, 'Operations', row.goal, row.process, row.sub, row.kpi, row.freq, row.target, `${Math.round(row.achieved * 100)}%`])] };
  }
  if (name === 'KPI evidence links') return { headers: ['Month', 'KPI', 'Owner', 'Reached', 'Evidence', 'Note'], rows: Object.entries(SEED_KPI_EVIDENCE).flatMap(([month, lines]) => lines.map(line => [month, line.name, line.owner, `${Math.round(line.achievement * 100)}%`, line.evidence, line.note || ''])) };
  const tables = (data.oldRows || {}) as Record<string, Rec[]>;
  return { headers: ['Register', 'Record', 'Details', 'Brought in'], rows: [
    ...rowsOf(data, 'old').map(item => [text(item.register), text(item.title), text(item.details), dubaiDate(item.createdAt)]),
    ...Object.entries(tables).flatMap(([table, list]) => list.map(item => [OLD_TABLES[table] || table, text(item.title || item.activity || item.name || item.id), Object.entries(item).filter(([key, value]) => !['id', 'title', 'activity', 'name', 'data'].includes(key) && text(value)).map(([key, value]) => `${key}: ${text(value)}`).join('; '), ''])),
  ] };
}
