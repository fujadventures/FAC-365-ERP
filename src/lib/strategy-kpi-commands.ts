import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { normalizeAccess } from '@/lib/access-policy';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, refuse, type Row } from '@/lib/project-records';
import { autoPoints } from '@/lib/strategy-auto';
import { DECIDE, done, idOf, mustOwn, mustStaff, newId, personField, reasonOf, record, removeRow, row, signStep, startChain, unknown, yes, type Handler } from '@/lib/strategy-base';
import { kpiCode } from '@/lib/strategy-kpi-rules';
import {
  actionsOf, AUTO_SOURCES, AUTOMATIC, day, FREQUENCIES, frequencyOf, goalLive, hasTarget, KINDS, kpiFace, KPI_STATES, MEASURES, num, periodLabel, periodOf, pillarIdOf, pointsOf, PROGRESS, READING, shiftPeriod, SOURCES,
  STRATEGY, targetText, text, unitText, UNITS, UPDATE_OPEN, updateId, updateRows, WAITING, type KpiFace, type Update,
} from '@/lib/strategy-rules';
import { alertPeople, alertSeat, initiativeRows, saveStFiles, saveStRecord, stRecords, type StrategyCommand } from '@/lib/strategy-server';

/* KPIs, their targets, and the figures that arrive each period. */

const KPIS = 'strategy_kpis';
const READINGS = 'strategy_kpi_readings';

/** Writes the worked-out figure back to the KPI, where the dashboards and job cards read it. */
export function refreshKpi(db: SqlJsDatabase, kpi: Row, today: string, now: string): { face: KpiFace; changed: boolean } {
  const face = kpiFace(kpi, pointsOf(kpi, tableRows(db, READINGS), kpi.autoSource ? autoPoints(db, [kpi], today) : {}), today);
  if (face.actual === null) return { face, changed: false };
  const last = face.points[face.points.length - 1];
  const before = face.points[face.points.length - 2];
  const next = { currentValue: face.actual, achievementPct: face.reached ?? 0, trend: !before ? 'stable' : last.value > before.value ? 'up' : last.value < before.value ? 'down' : 'stable', lastReading: face.lastPeriod };
  const changed = Object.entries(next).some(([key, value]) => text(kpi[key]) !== text(value));
  if (changed) saveRow(db, KPIS, text(kpi.id), { ...next, updatedAt: now, targetSince: kpi.targetSince || day(kpi.updatedAt) || today });
  return { face, changed };
}
const goalOf = (cmd: StrategyCommand, value: unknown) => {
  const goal = row(cmd, 'strategy_goals', clean(value, 140) || refuse('Choose the goal.'), 'Goal');
  return goalLive(goal) && goal.status !== 'Achieved' ? goal : refuse(`${text(goal.id)} is not active. Choose a goal that is in force.`, 409);
};

export const scorecard: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [KPIS];
  const targetValue = (isLower: boolean) => {
    const value = amountField(body.target, 'target', { max: 1e12 });
    return value > 0 || isLower ? value : refuse('Zero is only a target when lower is better.');
  };
  const input = (prior?: Row) => {
    const words = textFields(body, {
      kind: { label: 'kind', options: KINDS }, unit: { label: 'unit', options: UNITS }, source: { label: 'source', options: SOURCES }, formula: { label: 'formula', limit: 500, optional: true }, frequency: { label: 'frequency', options: FREQUENCIES },
    });
    const auto = words.source === AUTOMATIC ? AUTO_SOURCES.find(item => item.label === clean(body.autoSource, 80)) || refuse('Choose which ERP figure fills this KPI.') : null;
    const measure = auto ? auto.measure : Object.keys(MEASURES).find(key => MEASURES[key] === body.measure) || refuse('Choose how the readings of a year count.');
    if (!auto && !words.formula) refuse('Enter the formula, so everybody measures it the same way.');
    const goal = goalOf(cmd, body.goalId);
    const owner = personField(cmd, body.owner, 'owner');
    const dept = cmd.accounts.find(user => user.name === owner)?.dept || '';
    return {
      kind: words.kind, unit: auto ? auto.unit : words.unit, source: auto ? 'auto' : 'manual', autoSource: auto?.id || '', formula: words.formula || auto?.formula || '', frequency: words.frequency, measure, direction: yes(body.higher) ? 'higher' : 'lower',
      goalId: goal.id, pillar: pillarIdOf(goal.pillar), owner, ownerDept: prior?.jdRef ? prior.ownerDept : dept, unitName: prior?.jdRef ? prior.unitName : dept,
    };
  };
  const askTarget = (kpi: Row, to: number, reason: string) => {
    if (stRecords(db, 'target').some(item => item.kpiId === kpi.id && item.status === WAITING)) refuse('A target for this KPI is already waiting for approval.', 409);
    const id = newId('STGT');
    const base = { kpiId: kpi.id, kpi: kpi.name, from: hasTarget(kpi) ? num(kpi.targetValue) : null, to, unit: kpi.unit, reason, createdBy: cmd.username };
    saveStRecord(db, 'target', id, base, cmd.now);
    return startChain(cmd, [STRATEGY], { what: 'KPI target', title: `${text(kpi.name)}: ${unitText(to, kpi.unit)}` }, patch => saveStRecord(db, 'target', id, patch, cmd.now));
  };
  if (action === 'create') {
    mustStaff(cmd);
    const name = clean(body.name, 300) || refuse('Enter the KPI name.');
    const next = input();
    const target = targetValue(next.direction === 'lower');
    const code = kpiCode(name);
    if (queryAll(db, KPIS).some(item => item.code === code || normalizeAccess(item.name) === normalizeAccess(name))) refuse('A KPI with this name already exists.', 409);
    const id = newId('SKP');
    const kpi = { ...next, id, code, name, targetValue: 0, currentValue: 0, achievementPct: 0, trend: 'stable', monthlyValues: '[]', months: '[]', year: Number(cmd.today.slice(0, 4)), jdRef: '', description: '', status: 'active', lastReading: '', updatedAt: cmd.now, createdBy: cmd.username };
    saveRow(db, KPIS, id, kpi);
    const message = askTarget(kpi, target, 'First target');
    return done(id, `${name} · target ${unitText(target, next.unit)} asked`, stamps, { message: `KPI saved. ${message}` });
  }
  if (DECIDE.includes(action)) {
    const ask = record(cmd, 'target', idOf(cmd), 'Target');
    const kpi = row(cmd, KPIS, text(ask.kpiId), 'KPI');
    const title = `${text(kpi.name)}: ${ask.from === null ? 'first target' : unitText(num(ask.from), kpi.unit)} to ${unitText(num(ask.to), kpi.unit)}`;
    const { words } = signStep(cmd, { ...ask, key: kpi.id }, { what: 'KPI target', title, owner: kpi.owner }, patch => saveStRecord(db, 'target', text(ask.id), patch, cmd.now), decision => {
      saveStRecord(db, 'target', text(ask.id), { status: decision, decidedBy: cmd.actorName }, cmd.now);
      if (decision !== 'Approved') return;
      saveRow(db, KPIS, text(kpi.id), { targetValue: num(ask.to), targetSet: true, targetSince: day(kpi.targetSince) || (hasTarget(kpi) ? day(kpi.updatedAt) : '') || cmd.today, updatedAt: cmd.now });
      refreshKpi(db, row(cmd, KPIS, text(kpi.id), 'KPI'), cmd.today, cmd.now);
    });
    return done(text(kpi.id), `Target ${title} · ${words}`, stamps);
  }
  mustStaff(cmd);
  const kpi = row(cmd, KPIS, idOf(cmd), 'KPI');
  const key = text(kpi.id);
  const typed = tableRows(db, READINGS).some(item => item.kpiId === key);
  if (action === 'update') {
    const name = clean(body.name, 300) || refuse('Enter the KPI name.');
    if (kpi.jdRef && name !== text(kpi.name)) refuse('This KPI comes from the approved job cards. Its name stays as it is there.', 409);
    const code = kpiCode(name);
    if (name !== text(kpi.name) && queryAll(db, KPIS).some(item => item.id !== key && item.code === code)) refuse('A KPI with this name already exists.', 409);
    const next = input(kpi);
    if (typed && (next.frequency !== frequencyOf(kpi) || next.unit !== text(kpi.unit) || next.autoSource !== text(kpi.autoSource) || next.measure !== (text(kpi.measure) || 'latest'))) refuse('This KPI already has readings, so its unit, frequency, source and count stay. Add a new KPI instead.', 409);
    if (hasTarget(kpi) && num(kpi.targetValue) === 0 && next.direction === 'higher') refuse('Its target is zero. Change the target first.', 409);
    saveRow(db, KPIS, key, { ...next, ...(kpi.jdRef ? {} : { name, code }), updatedAt: cmd.now });
    refreshKpi(db, row(cmd, KPIS, key, 'KPI'), cmd.today, cmd.now);
    return done(key, `${text(kpi.name)} changed`, stamps);
  }
  if (action === 'target') {
    if (!UNITS.includes(text(kpi.unit)) || !text(kpi.owner)) refuse('Edit the KPI first: it needs a unit and an owner.', 409);
    const to = targetValue(kpi.direction === 'lower');
    if (hasTarget(kpi) && to === num(kpi.targetValue)) refuse('This is already the target.', 409);
    const reason = reasonOf(cmd);
    const message = askTarget(kpi, to, reason);
    return done(key, `Target ${targetText(kpi)} to ${unitText(to, kpi.unit)} asked: ${reason}`, stamps, { message: `${message}. The old target stays until it is approved.` });
  }
  if (action === 'link') {
    const goal = goalOf(cmd, body.goalId);
    saveRow(db, KPIS, key, { goalId: goal.id, updatedAt: cmd.now });
    return done(key, `Linked to ${text(goal.id)} ${text(goal.title)}`, [...stamps, 'strategy_goals']);
  }
  if (action === 'retire' || action === 'restore') {
    const reason = action === 'retire' ? reasonOf(cmd) : '';
    saveRow(db, KPIS, key, { status: action === 'retire' ? 'retired' : 'active', retiredReason: reason, updatedAt: cmd.now });
    return done(key, action === 'retire' ? `Stopped: ${reason}` : 'Used again', stamps);
  }
  if (action === 'delete') {
    if (kpi.jdRef) refuse('This KPI comes from the approved job cards and stays. Stop it instead.', 409);
    if (typed || hasTarget(kpi)) refuse('A KPI with a target or readings stays on record. Stop it instead.', 409);
    for (const ask of stRecords(db, 'target')) if (ask.kpiId === key) db.run('DELETE FROM strategy_records WHERE id = ?', [text(ask.id)]);
    removeRow(cmd, KPIS, key);
    return done(key, `${text(kpi.name)} deleted`, stamps);
  }
  return unknown();
};

/* ── The figures of each period ────────────────────────────────────────── */

const updatesNow = (cmd: Pick<StrategyCommand, 'db' | 'today'>): Update[] => {
  const kpis = tableRows(cmd.db, KPIS);
  return updateRows({ kpis, readings: tableRows(cmd.db, READINGS), initiatives: initiativeRows(cmd.db), updates: stRecords(cmd.db, 'update'), reminders: stRecords(cmd.db, 'reminder'), auto: {} }, cmd.today);
};
const face = (item: Update) => `${item.name}, ${periodLabel(item.period, item.frequency)}`;

export const updates: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'submit') {
    const sourceId = clean(body.sourceId, 140) || refuse('Choose the KPI or initiative.');
    const kpi = queryAll(db, KPIS).some(item => item.id === sourceId) ? row(cmd, KPIS, sourceId, 'KPI') : null;
    const initiative = kpi ? null : row(cmd, 'strategy_initiatives', sourceId, 'KPI or initiative');
    const frequency = kpi ? frequencyOf(kpi) : 'Monthly';
    const owner = kpi ? kpi.owner : initiative!.lead;
    mustOwn(cmd, owner);
    if (kpi?.autoSource) refuse('This KPI fills itself from ERP data. Nothing has to be typed.', 409);
    if (kpi && !hasTarget(kpi)) refuse('This KPI has no approved target yet.', 409);
    if (kpi?.status === 'retired') refuse('This KPI is no longer used.', 409);
    if (initiative && initiative.status !== 'In progress') refuse('Only an initiative in progress gets updates.', 409);
    const now = periodOf(cmd.today, frequency);
    const period = Array.from({ length: 24 }, (_, i) => shiftPeriod(now, -i, frequency)).find(item => item === body.period || periodLabel(item, frequency) === clean(body.period, 20)) || refuse(`Choose a ${frequency === 'Monthly' ? 'month' : frequency === 'Quarterly' ? 'quarter' : 'year'} up to now.`);
    const value = amountField(body.value, 'actual value', { max: 1e12 });
    if ((initiative || kpi?.unit === '%') && value > (initiative ? 100 : 1000)) refuse('Enter a percentage.');
    if (kpi?.unit === 'Score' && value > 5) refuse('A score is up to 5.');
    const note = clean(body.note, 3000) || refuse('Write what happened and why.');
    const id = updateId(sourceId, period);
    const sent = kpi ? tableRows(db, READINGS).filter(item => item.kpiId === sourceId && periodOf(item.period, frequency) === period).sort((a, b) => text(a.enteredAt).localeCompare(text(b.enteredAt))).pop() : stRecords(db, 'update').find(item => item.id === id);
    if (sent?.status === 'approved') refuse('This period is already approved.', 409);
    if (sent?.status === 'submitted') refuse('This period is already sent and waits for the Strategy review.', 409);
    const files = saveStFiles(cmd, body.files, id);
    if (!files && !db.exec('SELECT 1 FROM strategy_files WHERE recordId = ? LIMIT 1', [id]).length) refuse('Attach the evidence. A typed figure needs a file that proves it.');
    const patch = { period, value, note, nextSteps: clean(body.next, 2000), enteredBy: cmd.username, enteredAt: cmd.now, firstAt: text(sent?.firstAt) || text(sent?.enteredAt) || cmd.now, status: 'submitted', reviewedBy: '', reviewedAt: '', reviewNote: '' };
    if (kpi) saveRow(db, READINGS, text(sent?.id) || id, { ...patch, kpiId: sourceId, evidence: '[]' });
    else saveStRecord(db, 'update', id, { ...patch, initiativeId: sourceId }, cmd.now);
    const name = text((kpi || initiative)!.name);
    alertSeat(cmd, STRATEGY, `${kpi ? READING : PROGRESS} waiting for you`, `${name}, ${periodLabel(period, frequency)}: ${unitText(value, kpi ? kpi.unit : '%')}`);
    return done(id, `${name}, ${periodLabel(period, frequency)}: ${unitText(value, kpi ? kpi.unit : '%')}`, [READINGS], { message: 'Sent for the Strategy review' });
  }
  const all = updatesNow(cmd);
  if (action === 'remind-all') {
    mustStaff(cmd);
    const open = all.filter(item => UPDATE_OPEN.includes(item.status) && item.owner && !stRecords(db, 'reminder').some(old => old.updateId === item.id && day(old.createdAt) === cmd.now.slice(0, 10)));
    if (!open.length) refuse('Nobody is left to remind today.', 409);
    const people = [...new Set(open.map(item => item.owner))].filter(name => cmd.accounts.some(user => isPersonName(user, name)));
    if (!people.length) refuse('The owners of these figures have no ERP account. Choose a person as owner on the KPI first.', 409);
    const mine = open.filter(item => people.includes(item.owner));
    for (const item of mine) saveStRecord(db, 'reminder', newId('SREM'), { updateId: item.id, sourceId: item.sourceId, stage: 'manual', by: cmd.actorName }, cmd.now);
    for (const name of people) alertPeople(cmd, [name], 'Figures to send', mine.filter(item => item.owner === name).map(face).join('; ').slice(0, 480));
    return done('reminders', `${mine.length} figure(s), ${people.length} person(s)`, [], { message: `${people.length} ${people.length === 1 ? 'person' : 'people'} reminded about ${mine.length} ${mine.length === 1 ? 'figure' : 'figures'}` });
  }
  const item = all.find(entry => entry.id === idOf(cmd)) || refuse('Update not found.', 404);
  if (action === 'remind') {
    mustStaff(cmd);
    if (!UPDATE_OPEN.includes(item.status)) refuse('This is already sent.', 409);
    if (!cmd.accounts.some(user => isPersonName(user, item.owner))) refuse(`${item.owner || 'The owner'} has no ERP account. Choose a person as owner first.`, 409);
    saveStRecord(db, 'reminder', newId('SREM'), { updateId: item.id, sourceId: item.sourceId, stage: 'manual', by: cmd.actorName }, cmd.now);
    alertPeople(cmd, [item.owner], 'Figure to send', `${face(item)}, due ${item.due}`);
    return done(item.id, `${item.owner} reminded`, [], { message: `${item.owner} was reminded` });
  }
  if (action !== 'approve' && action !== 'return') return unknown();
  if (item.status !== 'Submitted') refuse('This is not waiting for a decision.', 409);
  if (!cmd.seats.includes(STRATEGY)) refuse('This waits for the Strategy review.', 403);
  refuseOwnDecision(cmd, [item.by]);
  const reason = action === 'return' ? reasonOf(cmd) : clean(body.reason, 1000);
  const decision = { status: action === 'approve' ? 'approved' : 'returned', reviewedBy: cmd.username, reviewedAt: cmd.now, reviewNote: reason };
  saveStRecord(db, 'decision', newId('SDEC'), { refId: item.id, type: item.kind, title: face(item), requester: item.by, stage: STRATEGY, decision: action === 'approve' ? 'Approved' : 'Returned', actor: cmd.actorName, reason, since: item.at, date: cmd.now }, cmd.now);
  let message = '';
  if (item.kind === READING) {
    saveRow(db, READINGS, item.readingId, decision);
    const kpi = row(cmd, KPIS, item.sourceId, 'KPI');
    const state = action === 'approve' ? refreshKpi(db, kpi, cmd.today, cmd.now).face.status : '';
    if (state === KPI_STATES[2] && !actionsOf(stRecords(db, 'action'), 'kpi', kpi.id).some(entry => entry.status !== 'Closed')) {
      message = 'Approved. This KPI is off target and needs a corrective action.';
      alertPeople(cmd, [kpi.owner], 'Corrective action needed', `${text(kpi.name)} is off target. Agree an action with the Strategy office.`);
    }
  } else {
    saveStRecord(db, 'update', item.id, decision, cmd.now);
    if (action === 'approve' && !all.some(other => other.sourceId === item.sourceId && other.status === 'Approved' && other.period > item.period)) {
      const complete = num(item.value) >= 100;
      saveRow(db, 'strategy_initiatives', item.sourceId, { progress: num(item.value), reportedAt: cmd.now, ...(complete ? { status: 'Completed', completedOn: cmd.today } : {}) });
      if (complete) { const initiative = row(cmd, 'strategy_initiatives', item.sourceId, 'Initiative'); message = 'Approved. The work is complete; its benefit is still measured.'; alertPeople(cmd, [initiative.benefitOwner], 'Record the benefit', `${text(initiative.name)} is complete. Record what it brought.`); }
    }
  }
  alertPeople(cmd, [item.by, item.owner], action === 'approve' ? `${item.kind} approved` : `${item.kind} returned`, [face(item), reason].filter(Boolean).join(': '));
  return done(item.id, `${face(item)} · ${action === 'approve' ? 'Approved' : 'Returned'}${reason ? `: ${reason}` : ''}`, [READINGS, KPIS, 'strategy_initiatives'], message ? { message } : {});
};
const isPersonName = (user: { username: string; name: string }, who: unknown) => [user.username, user.name].some(name => normalizeAccess(name) === normalizeAccess(who) && !!text(who));
