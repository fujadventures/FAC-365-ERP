import { queryById } from '@/lib/db';
import { amountField, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, refuse, type Row } from '@/lib/project-records';
import { addProject } from '@/lib/project-create';
import { aed, countField, DECIDE, done, futureDay, idOf, mustOwn, mustStaff, newId, personField, reasonOf, record, removeRecord, removeRow, row, signStep, startChain, unknown, yes, type Case, type Handler } from '@/lib/strategy-base';
import {
  actionsOf, BENEFIT_STATES, benefitsOf, canServe, childrenOf, day, FINANCE, GM, GOAL_PREFIX, goalLive, LEVELS, measure, num, OPEN, PILLARS, riskLevel, RUNNING, STRATEGY, text, WAITING, type Rec,
} from '@/lib/strategy-rules';
import { mapGoals, mayHelp } from '@/lib/strategy-map';
import { alertPeople, alertSeat, initiativeRows, nextStNumber, saveStFiles, saveStRecord, stRecords, strategyRows, type StrategyCommand } from '@/lib/strategy-server';

/* Goals, initiatives, risks and corrective actions. */

const GOALS = 'strategy_goals';
const INITIATIVES = 'strategy_initiatives';
const RISKS = 'risks';
const deptOf = (cmd: StrategyCommand, name: unknown) => cmd.accounts.find(user => user.name === name)?.dept || '';
const datesOf = (cmd: StrategyCommand) => {
  const startDate = dateField(cmd.body.startDate, 'start date', true);
  const endDate = dateField(cmd.body.endDate, 'end date', true);
  return endDate <= startDate ? refuse('The end date must be after the start date.') : { startDate, endDate };
};

/* ── A change to something already approved ────────────────────────────── */

const changeOf = (cmd: StrategyCommand, id: unknown) => stRecords(cmd.db, 'change').find(item => item.refId === id && item.status === WAITING);
/** Keeps the approved plan in force and sends only the difference for approval. */
function askChange(cmd: StrategyCommand, item: Row, patch: Row, words: string, seats: string[], about: Case): string {
  if (changeOf(cmd, item.id)) refuse('A change to this is already waiting for approval.', 409);
  const id = newId('SCHG');
  saveStRecord(cmd.db, 'change', id, { refId: item.id, patch, words, createdBy: cmd.username }, cmd.now);
  return startChain(cmd, seats, about, next => saveStRecord(cmd.db, 'change', id, next, cmd.now)) + '. The approved plan stays until then.';
}
function decideChange(cmd: StrategyCommand, table: string, change: Row, about: Case): { words: string; message?: string } {
  const save = (patch: Row) => saveStRecord(cmd.db, 'change', text(change.id), patch, cmd.now);
  return signStep(cmd, { ...change, key: change.refId }, about, save, decision => {
    save({ status: decision });
    if (decision === 'Approved') saveRow(cmd.db, table, text(change.refId), { ...(change.patch as Row), updatedAt: cmd.now });
  });
}
const SHOWN: Record<string, string> = { level: 'Level', pillar: 'Pillar', parentId: 'Serves', goalId: 'Goal', startDate: 'Start', endDate: 'End', budget: 'Budget' };
const differences = (item: Row, next: Row, keys: string[]) => keys.filter(key => text(item[key]) !== text(next[key]));
const changeWords = (item: Row, next: Row, keys: string[]) => keys.map(key => `${SHOWN[key]} ${text(item[key]) || '—'} to ${text(next[key]) || '—'}`).join(', ');

/* ── Goals ─────────────────────────────────────────────────────────────── */

const VISION = 'vision';
export const goals: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [GOALS];
  const all = tableRows(db, GOALS);
  const parentField = (level: string, self = '', needed = false): string => {
    if (level === 'Strategic') return '';
    const id = clean(body.parentId, 140);
    if (!id) return needed ? refuse('Choose the goal it serves. Every goal needs a link to the strategy.') : '';
    const parent = all.find(goal => goal.id === id) || refuse('Choose the goal it serves from the list.');
    return id !== self && canServe(level, parent) ? id : refuse(`A ${level.toLowerCase()} goal serves ${level === 'Department' ? 'a strategic goal' : 'a department or strategic goal'} that is in force.`);
  };
  const input = (sending: boolean, self?: Row) => {
    const words = textFields(body, { title: { label: 'title', limit: 300 }, level: { label: 'level', options: LEVELS }, pillar: { label: 'pillar', options: PILLARS }, measures: { label: 'KPIs that show the goal is reached', limit: 2000, optional: !sending } });
    const owner = personField(cmd, body.owner, 'owner');
    return { ...words, parentId: parentField(words.level, text(self?.id), sending), owner, ownerDept: deptOf(cmd, owner), description: clean(body.description, 4000), ...datesOf(cmd), updatedAt: cmd.now };
  };
  const about = (goal: Row): Case => ({ what: 'Goal', title: `${text(goal.id)} ${text(goal.title)}`, owner: goal.owner });
  const send = (goal: Row) => startChain(cmd, [STRATEGY, GM], about(goal), patch => saveRow(db, GOALS, text(goal.id), patch));

  if (action === 'vision') {
    mustStaff(cmd);
    const words = textFields(body, { vision: { label: 'vision', limit: 600 }, mission: { label: 'mission', limit: 1000, optional: true }, values: { label: 'values', limit: 1000, optional: true } });
    saveStRecord(db, 'vision', VISION, { ...words, updatedBy: cmd.actorName, updatedAt: cmd.now }, cmd.now);
    return done(VISION, `Vision: ${words.vision}`);
  }
  if (action === 'create') {
    mustStaff(cmd);
    const sending = !yes(body.draft);
    const next = input(sending);
    const id = nextStNumber(db, all.map(goal => goal.id), GOAL_PREFIX[next.level]);
    const goal: Row = { ...next, id, status: 'Draft', progress: 0, priority: 'Medium', createdAt: cmd.now, createdBy: cmd.username };
    saveRow(db, GOALS, id, goal);
    saveStFiles(cmd, body.files, id);
    return done(id, `${id} ${next.title}`, stamps, { message: sending ? send(goal) : 'Draft saved' });
  }
  const goal = row(cmd, GOALS, idOf(cmd), 'Goal');
  const key = text(goal.id);
  const name = `${key} ${text(goal.title)}`;
  if (DECIDE.includes(action)) {
    const change = goal.status === WAITING ? undefined : changeOf(cmd, key);
    if (change) { const { words, message } = decideChange(cmd, GOALS, change, { ...about(goal), what: 'Goal change' }); return done(key, `${name} · ${text(change.words)} · ${words}`, stamps, message ? { message } : {}); }
    const save = (patch: Row) => saveRow(db, GOALS, key, { ...patch, updatedAt: cmd.now });
    const { words, message } = signStep(cmd, goal, about(goal), save, decision => save({ status: decision === 'Approved' ? 'Active' : decision }));
    return done(key, `${name} · ${words}`, stamps, message ? { message } : {});
  }
  mustStaff(cmd);
  // An arrow explains the strategy map. It changes no figure and no link, so it needs no approval.
  if (action === 'arrows') {
    if (!Array.isArray(body.helps)) refuse('Choose the goals from the list.');
    if (!goalLive(goal) || goal.level !== 'Strategic') refuse('Only a strategic goal in force is on the map.', 409);
    const helps = [...new Set((body.helps as unknown[]).map(text))].map(id => {
      const to = mapGoals(all).find(item => item.id === id) || refuse('An arrow goes to a strategic goal in force.');
      return mayHelp(goal, to) ? id : refuse('An arrow goes to a goal in a row above.');
    });
    saveRow(db, GOALS, key, { helps, updatedAt: cmd.now });
    return done(key, `${name} · helps ${helps.join(', ') || 'no goal'}`, stamps);
  }
  if (action === 'update' || action === 'link') {
    if (goal.status === WAITING) refuse('This goal is waiting for approval. Decide it first.', 409);
    if (!OPEN.includes(text(goal.status)) && goal.status !== 'Active') refuse(`${key} is ${text(goal.status).toLowerCase()} and no longer changes.`, 409);
    const next = action === 'link' ? { parentId: parentField(text(goal.level), key, true), updatedAt: cmd.now } as Row : input(!yes(body.draft) || goal.status === 'Active', goal) as Row;
    if (action === 'link' && goal.level === 'Strategic') refuse('A strategic goal serves the vision directly.', 409);
    if (goal.status !== 'Active') {
      const level = text(next.level || goal.level);
      if (level !== goal.level) refuse(`${key} keeps its level, because its code shows it. Delete this draft and add a new goal.`, 409);
      saveRow(db, GOALS, key, next);
      saveStFiles(cmd, body.files, key);
      return done(key, `${name} changed`, stamps, action === 'update' && !yes(body.draft) ? { message: send({ ...goal, ...next }) } : {});
    }
    const wanted: Row = action === 'link' ? { ...goal, ...next } : next;
    if (wanted.level !== goal.level) refuse(`${key} keeps its level, because its code shows it.`, 409);
    const moved = differences(goal, wanted, ['pillar', 'parentId', 'startDate', 'endDate']);
    if (action === 'update') saveRow(db, GOALS, key, { title: next.title, owner: next.owner, ownerDept: next.ownerDept, measures: next.measures, description: next.description, updatedAt: cmd.now });
    saveStFiles(cmd, body.files, key);
    if (!moved.length) return done(key, `${name} changed`, stamps);
    const words = changeWords(goal, wanted, moved);
    return done(key, `${name} · change asked: ${words}`, stamps, { message: askChange(cmd, goal, Object.fromEntries(moved.map(field => [field, wanted[field]])), words, [STRATEGY, GM], { ...about(goal), what: 'Goal change', title: `${name}: ${words}` }) });
  }
  if (action === 'send') {
    if (!OPEN.includes(text(goal.status))) refuse('This goal was already sent.', 409);
    if (goal.level !== 'Strategic' && !all.some(parent => parent.id === goal.parentId && canServe(goal.level, parent))) refuse('Choose the goal it serves first. Every goal needs a link to the strategy.', 409);
    if (!text(goal.measures)) refuse('Write how we will know this goal is reached first.', 409);
    return done(key, `${name} sent`, stamps, { message: send(goal) });
  }
  if (action === 'achieve' || action === 'close') {
    if (goal.status !== 'Active') refuse('Only an active goal can be finished.', 409);
    const reason = reasonOf(cmd);
    if (action === 'achieve') {
      const reached = measure(strategyRows(db, cmd.today), cmd.today).progress.get(key);
      if (reached === null || reached === undefined) refuse('Nothing measures this goal yet, so it cannot be marked as achieved. Link a KPI or an initiative.', 409);
      if (reached! < 100) refuse(`Its KPIs and initiatives are at ${reached}%. A goal is achieved at 100%.`, 409);
    } else if (childrenOf(key, all).some(goalLive)) refuse('Other goals serve this one. Link them to another goal or close them first.', 409);
    const status = action === 'achieve' ? 'Achieved' : 'Closed';
    saveRow(db, GOALS, key, { status, finishedAt: cmd.now, finishReason: reason, ...(action === 'achieve' ? { progress: 100 } : {}), updatedAt: cmd.now });
    alertPeople(cmd, [goal.owner], `Goal ${status.toLowerCase()}`, `${name}: ${reason}`);
    return done(key, `${name} · ${status}: ${reason}`, stamps);
  }
  if (action === 'delete') {
    if (!OPEN.includes(text(goal.status))) refuse('An approved goal stays on record. Close it instead.', 409);
    if (childrenOf(key, all).length || tableRows(db, INITIATIVES).some(item => item.goalId === key) || tableRows(db, 'strategy_kpis').some(item => item.goalId === key)) refuse('Something is linked to this goal. Move it first.', 409);
    removeRow(cmd, GOALS, key);
    return done(key, `${name} deleted`, stamps);
  }
  return unknown();
};

/* ── Initiatives ───────────────────────────────────────────────────────── */

export const initiatives: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [INITIATIVES];
  const input = () => {
    const words = textFields(body, { name: { label: 'name', limit: 300 }, benefit: { label: 'expected benefit', limit: 1000 }, description: { label: 'description', limit: 4000, optional: true } });
    const goal = row(cmd, GOALS, clean(body.goalId, 140) || refuse('Choose the goal it serves.'), 'Goal');
    if (goal.status !== 'Active') refuse(`${text(goal.id)} is not active. Choose a goal that is in force.`, 409);
    const lead = personField(cmd, body.lead, 'lead');
    return { ...words, goalId: text(goal.id), lead, department: deptOf(cmd, lead), benefitOwner: personField(cmd, body.benefitOwner, 'benefit owner'), budget: amountField(body.budget, 'budget', { optional: true, max: 1e10 }), ...datesOf(cmd) };
  };
  const about = (item: Row): Case => ({ what: 'Initiative', title: `${text(item.id)} ${text(item.name)}`, amount: num(item.budget), owner: item.lead });
  const seats = (budget: unknown) => [STRATEGY, ...(num(budget) > 0 ? [FINANCE] : []), GM];
  const send = (item: Row) => startChain(cmd, seats(item.budget), about(item), patch => saveRow(db, INITIATIVES, text(item.id), patch));
  if (action === 'create') {
    mustStaff(cmd);
    const next = input();
    const id = nextStNumber(db, tableRows(db, INITIATIVES).map(item => item.id), 'INI-');
    const item: Row = { ...next, id, status: 'Draft', progress: 0, spent: 0, priority: 'Medium', benefits: [], createdAt: cmd.now, createdBy: cmd.username };
    saveRow(db, INITIATIVES, id, item);
    saveStFiles(cmd, body.files, id);
    return done(id, `${id} ${next.name}`, stamps, { message: yes(body.draft) ? 'Draft saved' : send(item) });
  }
  const id = idOf(cmd);
  row(cmd, INITIATIVES, id, 'Initiative');
  const item = initiativeRows(db).find(entry => entry.id === id)!;
  const name = `${id} ${text(item.name)}`;
  const status = text(item.status);
  const save = (patch: Row) => saveRow(db, INITIATIVES, id, { ...patch, updatedAt: cmd.now });
  if (DECIDE.includes(action)) {
    const change = status === WAITING ? undefined : changeOf(cmd, id);
    if (change) { const { words, message } = decideChange(cmd, INITIATIVES, change, { ...about(item), what: 'Initiative change', title: `${name}: ${text(change.words)}`, amount: num((change.patch as Row).budget) }); return done(id, `${name} · ${text(change.words)} · ${words}`, stamps, message ? { message } : {}); }
    const { words, message } = signStep(cmd, item, about(item), save, decision => save({ status: decision }));
    return done(id, `${name} · ${words}`, stamps, message ? { message } : {});
  }
  if (action === 'benefit') {
    mustOwn(cmd, item.benefitOwner, item.lead);
    if (![...RUNNING, 'Completed'].includes(status)) refuse('Only an approved initiative has a benefit to record.', 409);
    const words = textFields(body, { note: { label: 'benefit so far', limit: 1000 }, state: { label: 'answer', options: BENEFIT_STATES } });
    const benefit = { id: newId('BEN'), date: cmd.today, ...words, amount: amountField(body.amount, 'value in AED', { optional: true, max: 1e10 }), by: cmd.actorName };
    saveStFiles(cmd, body.files, id);
    save({ benefits: [...benefitsOf(item), benefit] });
    if (words.state === BENEFIT_STATES[1]) alertSeat(cmd, STRATEGY, 'Benefit is behind', `${name}: ${words.note}`);
    return done(id, `${name} · benefit ${words.state.toLowerCase()}: ${words.note}${benefit.amount ? `, ${aed(benefit.amount)}` : ''}`, stamps);
  }
  if (action === 'start' || action === 'complete') {
    mustOwn(cmd, item.lead);
    if (action === 'start' ? status !== 'Approved' : status !== 'In progress') refuse(action === 'start' ? 'Only an approved initiative can start.' : 'Only an initiative in progress can be completed.', 409);
    if (action === 'complete' && num(item.done) < 100) refuse(`The work is at ${num(item.done)}%. Send an update of 100% first.`, 409);
    save(action === 'start' ? { status: 'In progress', startedOn: cmd.today } : { status: 'Completed', completedOn: cmd.today });
    if (action === 'complete') alertPeople(cmd, [item.benefitOwner], 'Record the benefit', `${name} is complete. Record what it brought.`);
    return done(id, `${name} · ${action === 'start' ? 'started' : 'completed'}`, stamps, action === 'complete' ? { message: 'Completed. Its benefit is still measured.' } : {});
  }
  mustStaff(cmd);
  if (action === 'update') {
    if (status === WAITING) refuse('This initiative is waiting for approval. Decide it first.', 409);
    if (!OPEN.includes(status) && !RUNNING.includes(status)) refuse(`${id} is ${status.toLowerCase()} and no longer changes.`, 409);
    const next = input() as Row;
    saveStFiles(cmd, body.files, id);
    if (OPEN.includes(status)) { save(next); return done(id, `${name} changed`, stamps, yes(body.draft) ? {} : { message: send({ ...item, ...next }) }); }
    const moved = differences(item, next, ['goalId', 'startDate', 'endDate', 'budget']);
    save({ name: next.name, lead: next.lead, department: next.department, benefitOwner: next.benefitOwner, benefit: next.benefit, description: next.description });
    if (!moved.length) return done(id, `${name} changed`, stamps);
    const words = changeWords(item, next, moved);
    return done(id, `${name} · change asked: ${words}`, stamps, { message: askChange(cmd, item, Object.fromEntries(moved.map(key => [key, next[key]])), words, seats(moved.includes('budget') ? Math.max(num(next.budget), num(item.budget)) : 0), { ...about(item), what: 'Initiative change', title: `${name}: ${words}`, amount: moved.includes('budget') ? num(next.budget) : 0 }) });
  }
  if (action === 'send') {
    if (!OPEN.includes(status)) refuse('This initiative was already sent.', 409);
    return done(id, `${name} sent`, stamps, { message: send(item) });
  }
  if (action === 'project' || action === 'link-project') {
    if (!RUNNING.includes(status)) refuse('A project is made after the initiative is approved.', 409);
    if (item.projectId && queryById(db, 'projects', text(item.projectId))) refuse(`This initiative already has project ${text(item.projectNumber)}.`, 409);
    let project: { id: string; number: string };
    if (action === 'project') {
      const dept = clean(body.department, 120) || refuse('Choose the department that runs the project.');
      const budget = num(item.budget);
      const goal = row(cmd, GOALS, text(item.goalId), 'Goal');
      const link = `${text(goal.id)} ${text(goal.title)}`;
      project = addProject(cmd, {
        name: item.name, dept, pm: personField(cmd, body.manager || item.lead, 'project manager'), sponsor: item.benefitOwner, description: text(item.description) || text(item.benefit), objectives: text(item.benefit), startDate: item.startDate, endDate: item.endDate, baselineStartDate: item.startDate, baselineEndDate: item.endDate,
        budget, estimatedBudget: budget, strategicRef: link, strategicAlignment: link, costType: 'Operating', ...(budget > 0 ? { budgetBreakdown: JSON.stringify([{ id: 'BB-1', category: 'Project', amount: budget }]) } : {}),
      });
    } else {
      const found = queryById(db, 'projects', clean(body.projectId, 140)) || refuse('Choose the project.', 404);
      project = { id: text(found.id), number: text(found.projectNumber) || text(found.id) };
      const other = tableRows(db, INITIATIVES).find(entry => entry.projectId === project.id);
      if (other) refuse(`This project already belongs to ${text(other.id)}.`, 409);
    }
    save({ projectId: project.id, status: 'In progress', startedOn: day(item.startedOn) || cmd.today });
    alertPeople(cmd, [item.lead], 'Project linked', `${name}: project ${project.number}`);
    return done(id, `${name} · project ${project.number}`, [...stamps, 'projects', 'project_activity'], { message: `Project ${project.number} is linked. ${action === 'project' ? 'It is a draft in Projects and follows the project steps there.' : ''}`.trim() });
  }
  if (action === 'stop') {
    if (!RUNNING.includes(status)) refuse('Only an approved initiative can be stopped.', 409);
    const reason = reasonOf(cmd);
    save({ status: 'Stopped', stoppedAt: cmd.now, stopReason: reason });
    alertPeople(cmd, [item.lead, item.benefitOwner], 'Initiative stopped', `${name}: ${reason}`);
    return done(id, `${name} · stopped: ${reason}`, stamps, item.projectNumber ? { message: `Stopped. Project ${text(item.projectNumber)} stays open in Projects; close it there.` } : {});
  }
  if (action === 'delete') {
    if (!OPEN.includes(status)) refuse('An approved initiative stays on record. Stop it instead.', 409);
    removeRow(cmd, INITIATIVES, id);
    return done(id, `${name} deleted`, stamps);
  }
  return unknown();
};

/* ── Risks and corrective actions ──────────────────────────────────────── */

export interface NewAction { title: string; owner: string; due: string; goalId?: unknown; fromType: string; fromId: unknown; fromText: string }
/** One register of actions: they come from a KPI, a risk, a review decision or an excellence gap. */
export function addAction(cmd: StrategyCommand, next: NewAction): string {
  const id = nextStNumber(cmd.db, stRecords(cmd.db, 'action').map(item => item.id), 'ACT-');
  saveStRecord(cmd.db, 'action', id, { ...next, goalId: text(next.goalId), status: 'Open', createdBy: cmd.username }, cmd.now);
  alertPeople(cmd, [next.owner], 'Action for you', `${id} ${next.title}, by ${next.due}`);
  return id;
}
export const actionInput = (cmd: StrategyCommand, keys = { title: 'actionTitle', owner: 'actionOwner', due: 'actionDue' }) => ({
  title: clean(cmd.body[keys.title], 300) || refuse('Write the action.'), owner: personField(cmd, cmd.body[keys.owner], 'action owner'), due: futureDay(cmd, cmd.body[keys.due], 'due date'),
});
/** The KPI, risk, decision or gap an action answers. */
function actionSource(cmd: StrategyCommand, type: string, id: string): { goalId: string; words: string; owner: unknown } {
  if (type === 'kpi') { const kpi = row(cmd, 'strategy_kpis', id, 'KPI'); return { goalId: text(kpi.goalId), words: text(kpi.name), owner: kpi.owner }; }
  if (type === 'risk') { const risk = row(cmd, RISKS, id, 'Risk'); return { goalId: text(risk.goalId), words: `${text(risk.id)} ${text(risk.name)}`, owner: risk.owner }; }
  return refuse('Choose the KPI or risk this action is for.');
}
export const risks: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [RISKS];
  const score = () => ({ probability: countField(body.likelihood, 'likelihood from 1 to 5', { max: 5 }), impact: countField(body.impact, 'impact from 1 to 5', { max: 5 }) });
  const levelText = (s: { probability: number; impact: number }) => ({ level: riskLevel(s.probability * s.impact), severity: riskLevel(s.probability * s.impact) });
  const input = () => {
    const goal = row(cmd, GOALS, clean(body.goalId, 140) || refuse('Choose the goal it threatens.'), 'Goal');
    const s = score();
    const owner = personField(cmd, body.owner, 'owner');
    return { ...textFields(body, { name: { label: 'title', limit: 300 }, mitigation: { label: 'treatment', limit: 2000 } }), goalId: text(goal.id), ...s, ...levelText(s), owner, ownerDept: deptOf(cmd, owner) };
  };
  if (action === 'create') {
    mustStaff(cmd);
    const id = nextStNumber(db, tableRows(db, RISKS).map(item => item.id), 'RSK-');
    const next = { ...input(), reviewDate: futureDay(cmd, body.reviewDate, 'review date') };
    saveRow(db, RISKS, id, { ...next, id, category: 'Strategic', status: 'Open', reviews: [], createdAt: cmd.now, createdBy: cmd.username });
    saveStFiles(cmd, body.files, id);
    alertPeople(cmd, [next.owner], 'Risk for you', `${id} ${next.name}`);
    return done(id, `${id} ${next.name} · ${next.probability * next.impact} ${next.level}`, stamps);
  }
  if (action === 'add-action') {
    const type = clean(body.fromType, 20);
    const id = clean(body.fromId, 140);
    const from = actionSource(cmd, type, id);
    mustOwn(cmd, from.owner);
    const next = actionInput(cmd);
    const key = addAction(cmd, { ...next, goalId: from.goalId, fromType: type, fromId: id, fromText: from.words });
    if (type === 'risk' && row(cmd, RISKS, id, 'Risk').status === 'Open') saveRow(db, RISKS, id, { status: 'Treating', updatedAt: cmd.now });
    return done(key, `${key} ${next.title} · for ${from.words}, ${next.owner}, by ${next.due}`, stamps, { message: `${key} added. ${next.owner} was told.` });
  }
  const key = idOf(cmd);
  if (key.startsWith('ACT-')) {
    const item = record(cmd, 'action', key, 'Action');
    const name = `${key} ${text(item.title)}`;
    const save = (patch: Row) => saveStRecord(db, 'action', key, { ...patch, updatedAt: cmd.now }, cmd.now);
    if (action === 'start' || action === 'close') {
      mustOwn(cmd, item.owner);
      if (item.status === 'Closed') refuse('This action is already closed.', 409);
      if (action === 'start') { if (item.status !== 'Open') refuse('This action has already started.', 409); save({ status: 'Treating', startedAt: cmd.now }); return done(key, `${name} · started`); }
      const result = clean(body.reason, 1000) || refuse('Write what was done.');
      saveStFiles(cmd, body.files, key);
      save({ status: 'Closed', closedAt: cmd.now, closedOn: cmd.today, closedBy: cmd.actorName, result });
      alertSeat(cmd, STRATEGY, 'Action closed', `${name}: ${result}`);
      return done(key, `${name} · done: ${result}`);
    }
    mustStaff(cmd);
    if (action === 'update') {
      if (item.status === 'Closed') refuse('A closed action no longer changes. Open it again first.', 409);
      const next = { title: clean(body.actionTitle, 300) || refuse('Write the action.'), owner: personField(cmd, body.actionOwner, 'action owner'), due: dateField(body.actionDue, 'due date', true) };
      if (next.due !== item.due && next.due < cmd.today) refuse('The due date has passed.');
      const reason = next.due !== item.due ? reasonOf(cmd) : '';
      save({ ...next, ...(reason ? { moved: [...(Array.isArray(item.moved) ? item.moved as Rec[] : []), { from: item.due, to: next.due, reason, by: cmd.actorName, date: cmd.now }] } : {}) });
      if (next.owner !== item.owner) alertPeople(cmd, [next.owner], 'Action for you', `${name}, by ${next.due}`);
      return done(key, `${name} changed${reason ? `, due ${text(item.due)} to ${next.due}: ${reason}` : ''}`);
    }
    if (action === 'reopen') {
      if (item.status !== 'Closed') refuse('This action is still open.', 409);
      const reason = reasonOf(cmd);
      save({ status: 'Treating', closedAt: '', closedOn: '', reopenReason: reason });
      alertPeople(cmd, [item.owner], 'Action opened again', `${name}: ${reason}`);
      return done(key, `${name} · opened again: ${reason}`);
    }
    if (action === 'delete') {
      if (item.status !== 'Open') refuse('Work on this action has started, so it stays on record. Close it instead.', 409);
      removeRecord(cmd, key);
      return done(key, `${name} deleted`);
    }
    return unknown();
  }
  const risk = row(cmd, RISKS, key, 'Risk');
  const name = `${key} ${text(risk.name)}`;
  const save = (patch: Row) => saveRow(db, RISKS, key, { ...patch, updatedAt: cmd.now });
  const open = actionsOf(stRecords(db, 'action'), 'risk', key).filter(item => item.status !== 'Closed').length;
  if (action === 'review') {
    mustOwn(cmd, risk.owner);
    if (risk.status === 'Closed') refuse('This risk is closed.', 409);
    const s = score();
    const note = clean(body.note, 1000) || refuse('Write what you found.');
    const reviewDate = futureDay(cmd, body.reviewDate, 'next review date');
    save({ ...s, ...levelText(s), reviewDate, reviewedOn: cmd.today, reviews: [...(Array.isArray(risk.reviews) ? risk.reviews as Rec[] : []), { date: cmd.now, by: cmd.actorName, note, from: num(risk.probability) * num(risk.impact), to: s.probability * s.impact }] });
    return done(key, `${name} · reviewed, ${num(risk.probability) * num(risk.impact)} to ${s.probability * s.impact}: ${note}`, stamps);
  }
  if (action === 'escalate') {
    mustOwn(cmd, risk.owner);
    if (risk.status === 'Escalated' || risk.status === 'Closed') refuse(`This risk is already ${text(risk.status).toLowerCase()}.`, 409);
    const reason = reasonOf(cmd);
    save({ status: 'Escalated', escalatedAt: cmd.now, escalateReason: reason });
    alertSeat(cmd, GM, 'Risk needs your decision', `${name}: ${reason}`);
    return done(key, `${name} · escalated to the General Manager: ${reason}`, stamps, { message: 'The General Manager was told' });
  }
  if (action === 'answer') {
    if (risk.status !== 'Escalated') refuse('This risk is not escalated.', 409);
    if (!cmd.seats.includes(GM)) refuse('This waits for the General Manager.', 403);
    const reason = clean(body.reason, 1000) || refuse('Write your decision.');
    save({ status: 'Treating', gmDecision: reason, gmDecidedBy: cmd.actorName, gmDecidedAt: cmd.now });
    alertPeople(cmd, [risk.owner, risk.createdBy], 'The General Manager decided', `${name}: ${reason}`);
    return done(key, `${name} · decision: ${reason}`, stamps);
  }
  mustStaff(cmd);
  if (action === 'update') {
    if (risk.status === 'Closed') refuse('A closed risk no longer changes.', 409);
    const next = { ...input(), reviewDate: dateField(body.reviewDate, 'review date', true) };
    save(next);
    saveStFiles(cmd, body.files, key);
    return done(key, `${name} changed`, stamps);
  }
  if (action === 'close') {
    if (risk.status === 'Closed') refuse('This risk is already closed.', 409);
    if (open) refuse(`${open} action${open === 1 ? ' is' : 's are'} still open. Close ${open === 1 ? 'it' : 'them'} first.`, 409);
    const reason = reasonOf(cmd);
    save({ status: 'Closed', closedAt: cmd.now, closeReason: reason });
    return done(key, `${name} · closed: ${reason}`, stamps);
  }
  if (action === 'delete') {
    if (risk.status !== 'Open' || actionsOf(stRecords(db, 'action'), 'risk', key).length || (Array.isArray(risk.reviews) && risk.reviews.length)) refuse('This risk was already worked on and stays on record. Close it instead.', 409);
    removeRow(cmd, RISKS, key);
    return done(key, `${name} deleted`, stamps);
  }
  return unknown();
};
