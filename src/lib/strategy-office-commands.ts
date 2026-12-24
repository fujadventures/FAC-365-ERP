import { normalizeAccess } from '@/lib/access-policy';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, isActor, refuse, type Row } from '@/lib/project-records';
import { DECIDE, done, futureDay, idOf, mustOwn, mustStaff, newId, personField, reasonOf, record, removeRecord, removeRow, row, signStep, startChain, unknown, yes, type Case, type Handler } from '@/lib/strategy-base';
import { makePack } from '@/lib/strategy-pack';
import { actionInput, addAction } from '@/lib/strategy-plan-commands';
import {
  ALL_REPORTS, CRITERIA, criterionRows, day, decisionsOf, gapsOf, GM, linesOf, num, OPEN, OWNER, PROCESS_KINDS, REVIEW_KINDS, SCHEDULES, STRATEGY, text, TIME_UNITS, WAITING,
} from '@/lib/strategy-rules';
import { alertPeople, alertSeat, mayRead, saveStFiles, saveStRecord, stRecords, strategyRows } from '@/lib/strategy-server';

/* Excellence, processes, review meetings, reports, notes and the old browser records. */

/* ── Excellence ────────────────────────────────────────────────────────── */

export const excellence: Handler = cmd => {
  const { action, body, db } = cmd;
  const year = cmd.today.slice(0, 4);
  if (action === 'plan' || action === 'unplan') {
    mustStaff(cmd);
    if (action === 'unplan') {
      const plan = record(cmd, 'assessment', idOf(cmd), 'Assessment');
      if (day(plan.date) < cmd.today) refuse('A past assessment stays on record.', 409);
      removeRecord(cmd, text(plan.id));
      return done(text(plan.id), `${text(plan.title)} removed`);
    }
    const next = { ...textFields(body, { title: { label: 'title', limit: 200 }, assessor: { label: 'assessor', limit: 200, optional: true } }), date: futureDay(cmd, body.date, 'assessment date') };
    const id = newId('SASM');
    saveStRecord(db, 'assessment', id, { ...next, createdBy: cmd.username }, cmd.now);
    alertPeople(cmd, criterionRows(stRecords(db, 'criterion'), year).map(item => item.lead), 'Assessment planned', `${next.title}, ${next.date}`);
    return done(id, `${next.title} on ${next.date}`);
  }
  const key = action === 'evidence' ? CRITERIA.find(item => item.name === body.criterion || `${item.id}:${year}` === body.criterion)?.id + `:${year}` : action === 'remove-evidence' ? text(record(cmd, 'evidence', idOf(cmd), 'Evidence').criterion) : idOf(cmd);
  const item = criterionRows(stRecords(db, 'criterion'), year).find(entry => entry.key === key) || refuse('Choose the criterion.', 404);
  const save = (patch: Row) => saveStRecord(db, 'criterion', key, { ...patch, year, criterion: key.split(':')[0], lead: 'lead' in patch ? patch.lead : item.lead, updatedAt: cmd.now }, cmd.now);
  const about: Case = { what: 'Excellence score', title: `${text(item.name)}, ${year}`, owner: item.lead };
  if (action === 'approve' || action === 'return') {
    const { words, message } = signStep(cmd, item, about, save, decision => save({ status: decision === 'Approved' ? 'Done' : 'In progress', ...(decision === 'Approved' ? { doneAt: cmd.now } : {}) }));
    return done(key, `${text(item.name)} · ${words}`, [], message ? { message } : {});
  }
  if (action === 'lead') {
    mustStaff(cmd);
    const lead = personField(cmd, body.lead, 'lead');
    save({ lead, note: clean(body.note, 1000) });
    alertPeople(cmd, [lead], 'Excellence criterion for you', `${text(item.name)}, ${year}`);
    return done(key, `${text(item.name)} · lead ${lead}`);
  }
  mustOwn(cmd, item.lead);
  if (action === 'action') {
    const gap = gapsOf(item).find(entry => entry.id === body.gapId || entry.text === body.gapId) || refuse('Choose the gap.');
    if (stRecords(db, 'action').some(entry => entry.fromType === 'gap' && entry.fromId === gap.id && entry.status !== 'Closed')) refuse('This gap already has an open action.', 409);
    const next = actionInput(cmd);
    const id = addAction(cmd, { ...next, fromType: 'gap', fromId: gap.id, fromText: `${text(item.name)}: ${text(gap.text)}` });
    return done(key, `${text(item.name)} · ${id} ${next.title}`, [], { message: `${id} added. ${next.owner} was told.` });
  }
  if (item.status === WAITING) refuse('This criterion is waiting for the Strategy review. Decide it first.', 409);
  if (item.status === 'Done') refuse('This year is finished for this criterion.', 409);
  if (action === 'evidence') {
    const next = textFields(body, { title: { label: 'title', limit: 200 }, shows: { label: 'explanation of what it shows', limit: 1000 } });
    const id = newId('SEVD');
    if (!saveStFiles(cmd, body.files, id)) refuse('Choose the file.');
    saveStRecord(db, 'evidence', id, { ...next, criterion: key, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    save({ status: 'In progress' });
    return done(key, `${text(item.name)} · evidence: ${next.title}`);
  }
  if (action === 'remove-evidence') {
    const proof = record(cmd, 'evidence', idOf(cmd), 'Evidence');
    if (!cmd.staff && !isActor(cmd, proof.createdBy)) refuse('Only the person who added this evidence or the Strategy office can remove it.', 403);
    removeRecord(cmd, text(proof.id));
    return done(key, `${text(item.name)} · evidence removed: ${text(proof.title)}`);
  }
  if (action === 'score') {
    const score = amountField(body.score, 'self score', { max: 100 });
    const kept = gapsOf(item);
    const gaps = linesOf(body.gaps).slice(0, 30).map(line => kept.find(entry => entry.text === line) || { id: newId('GAP'), text: line.slice(0, 300) });
    const lost = kept.filter(entry => !gaps.includes(entry) && stRecords(db, 'action').some(work => work.fromType === 'gap' && work.fromId === entry.id && work.status !== 'Closed'));
    if (lost.length) refuse(`"${text(lost[0].text)}" still has an open action. Close the action before you take the gap off the list.`, 409);
    save({ score, gaps, scoredBy: cmd.actorName, scoredAt: cmd.now, status: 'In progress' });
    return done(key, `${text(item.name)} · self score ${score}%, ${gaps.length} gap(s)`);
  }
  if (action === 'send') {
    if (item.score === undefined || item.score === null) refuse('Give the self score first.', 409);
    if (!stRecords(db, 'evidence').some(entry => entry.criterion === key)) refuse('Add evidence first. A score needs something that proves it.', 409);
    return done(key, `${text(item.name)} sent`, [], { message: startChain(cmd, [STRATEGY], about, save) });
  }
  return unknown();
};

/* ── Processes and services ────────────────────────────────────────────── */

const PROCESSES = 'biz_processes';
export const processes: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [PROCESSES];
  const input = () => {
    const words = textFields(body, { name: { label: 'name', limit: 200 }, kind: { label: 'kind', options: PROCESS_KINDS }, department: { label: 'department', limit: 120 }, unit: { label: 'time unit', options: TIME_UNITS, optional: true } });
    const steps = linesOf(body.steps).slice(0, 60).map(line => line.slice(0, 300));
    if (!steps.length) refuse('Write the steps, one on each line.');
    const targetTime = amountField(body.targetTime, 'target time', { optional: true, max: 100000 });
    if (targetTime && !words.unit) refuse('Choose the unit of the target time.');
    return { name: words.name, kind: words.kind, dept: words.department, owner: personField(cmd, body.owner, 'owner'), steps, targetTime, timeUnit: targetTime ? words.unit : '', sla: targetTime, updated: cmd.today };
  };
  const about = (item: Row): Case => ({ what: 'Process', title: text(item.name), owner: item.owner });
  const send = (item: Row) => startChain(cmd, [OWNER, STRATEGY], about(item), patch => saveRow(db, PROCESSES, text(item.id), patch));
  if (action === 'create') {
    mustStaff(cmd);
    const next = input();
    if (tableRows(db, PROCESSES).some(item => normalizeAccess(item.name) === normalizeAccess(next.name))) refuse('A process with this name already exists.', 409);
    const id = newId('PRC');
    const item: Row = { ...next, id, desc: '', status: 'Draft', reviews: [], createdAt: cmd.now, createdBy: cmd.username };
    saveRow(db, PROCESSES, id, item);
    saveStFiles(cmd, body.files, id);
    return done(id, `${next.name}, ${next.steps.length} steps`, stamps, { message: yes(body.draft) ? 'Draft saved' : send(item) });
  }
  const item = row(cmd, PROCESSES, idOf(cmd), 'Process');
  const key = text(item.id);
  const name = text(item.name);
  const status = text(item.status);
  const save = (patch: Row) => saveRow(db, PROCESSES, key, { ...patch, updated: cmd.today });
  if (DECIDE.includes(action)) {
    const { words, message } = signStep(cmd, item, about(item), save, decision => save(decision === 'Approved' ? { status: 'Documented', lastReview: cmd.today } : { status: decision }));
    return done(key, `${name} · ${words}`, stamps, message ? { message } : {});
  }
  if (action === 'time') {
    mustOwn(cmd, item.owner);
    if (!num(item.targetTime)) refuse('This process has no target time yet.', 409);
    const nowTime = amountField(body.nowTime, 'time it takes now', { max: 100000 });
    if (!nowTime) refuse('Enter the time it takes now.');
    save({ nowTime, cycleTime: nowTime, slaCompliance: Math.min(100, Math.round(num(item.targetTime) / nowTime * 100)), timedOn: cmd.today });
    return done(key, `${name} · now ${nowTime} ${text(item.timeUnit)}, target ${num(item.targetTime)}`, stamps);
  }
  if (action === 'review') {
    mustOwn(cmd, item.owner);
    if (status !== 'Documented') refuse('Only a documented process has a yearly review.', 409);
    const note = clean(body.note, 1000) || refuse('Write what you checked.');
    const improved = yes(body.improved);
    save({ lastReview: cmd.today, ...(improved ? { improvedOn: cmd.today } : {}), reviews: [...(Array.isArray(item.reviews) ? item.reviews as Row[] : []), { date: cmd.now, by: cmd.actorName, note, improved }] });
    return done(key, `${name} · reviewed${improved ? ', improved' : ''}: ${note}`, stamps);
  }
  if (action === 'map') {
    mustOwn(cmd, item.owner);
    if (!saveStFiles(cmd, body.files, key)) refuse('Choose the map file.');
    return done(key, `${name} · map file added`, stamps);
  }
  mustStaff(cmd);
  if (action === 'update') {
    if (status === WAITING) refuse('This process is being checked. Decide it first.', 409);
    const next = input();
    saveStFiles(cmd, body.files, key);
    save(next);
    // New steps need the same check as the first ones; a new owner or name does not.
    const changed = JSON.stringify(next.steps) !== JSON.stringify(item.steps) || next.targetTime !== num(item.targetTime) || next.timeUnit !== text(item.timeUnit);
    if (status === 'Documented' ? !changed : yes(body.draft)) return done(key, `${name} changed`, stamps);
    return done(key, `${name} changed`, stamps, { message: send({ ...item, ...next }) });
  }
  if (action === 'send') {
    if (!OPEN.includes(status)) refuse('This process was already sent.', 409);
    return done(key, `${name} sent`, stamps, { message: send(item) });
  }
  if (action === 'kpi') {
    const kpi = row(cmd, 'strategy_kpis', clean(body.kpiId, 140) || refuse('Choose the KPI.'), 'KPI');
    save({ kpiId: kpi.id });
    return done(key, `${name} · KPI ${text(kpi.name)}`, stamps);
  }
  if (action === 'delete') {
    if (!OPEN.includes(status) || (Array.isArray(item.reviews) && item.reviews.length) || item.lastReview) refuse('A documented process stays on record.', 409);
    removeRow(cmd, PROCESSES, key);
    return done(key, `${name} deleted`, stamps);
  }
  return unknown();
};

/* ── Review meetings ───────────────────────────────────────────────────── */

export const reviews: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'create') {
    mustStaff(cmd);
    const next = { ...textFields(body, { title: { label: 'title', limit: 200 }, kind: { label: 'kind', options: REVIEW_KINDS }, agenda: { label: 'agenda', limit: 4000, optional: true } }), date: futureDay(cmd, body.date, 'date'), chair: personField(cmd, body.chair, 'chair') };
    const id = newId('SREV');
    saveStRecord(db, 'review', id, { ...next, status: 'Planned', decisions: [], createdBy: cmd.username }, cmd.now);
    saveStFiles(cmd, body.files, id);
    alertPeople(cmd, [next.chair], 'Strategy review planned', `${next.title}, ${next.date}`);
    return done(id, `${next.title} on ${next.date}`);
  }
  const item = record(cmd, 'review', idOf(cmd), 'Review');
  const key = text(item.id);
  const name = text(item.title);
  const status = text(item.status);
  const save = (patch: Row) => saveStRecord(db, 'review', key, { ...patch, updatedAt: cmd.now }, cmd.now);
  if (action === 'approve' || action === 'return') {
    if (!item.minutesWaiting) refuse('No minutes are waiting for approval.', 409);
    if (!cmd.seats.includes(GM) && !isActor(cmd, item.chair)) refuse('The chair or the General Manager approves the minutes.', 403);
    refuseOwnDecision(cmd, [item.minutesBy]);
    const reason = action === 'return' ? reasonOf(cmd) : clean(body.reason, 1000);
    const decision = action === 'approve' ? 'Approved' : 'Returned';
    saveStRecord(db, 'decision', newId('SDEC'), { refId: key, type: 'Minutes', title: name, requester: item.minutesBy, stage: 'Minutes', decision, actor: cmd.actorName, reason, since: item.minutesAt, date: cmd.now }, cmd.now);
    save({ minutesWaiting: false, returnReason: reason, ...(action === 'approve' ? { status: 'Minutes approved', approvedBy: cmd.actorName, approvedAt: cmd.now } : {}) });
    alertPeople(cmd, [item.minutesBy], `Minutes ${decision.toLowerCase()}`, [name, reason].filter(Boolean).join(': '));
    return done(key, `${name} · minutes ${decision.toLowerCase()}${reason ? `: ${reason}` : ''}`);
  }
  mustStaff(cmd);
  if (action === 'update') {
    if (!['Planned', 'Pack ready'].includes(status)) refuse('This meeting was already held.', 409);
    const next = { ...textFields(body, { title: { label: 'title', limit: 200 }, kind: { label: 'kind', options: REVIEW_KINDS }, agenda: { label: 'agenda', limit: 4000, optional: true } }), date: dateField(body.date, 'date', true), chair: personField(cmd, body.chair, 'chair') };
    if (next.date !== day(item.date) && next.date < cmd.today) refuse('The date has passed.');
    save(next);
    if (next.date !== day(item.date)) alertPeople(cmd, [next.chair], 'Strategy review moved', `${next.title}: ${day(item.date)} to ${next.date}`);
    return done(key, `${next.title} changed${next.date !== day(item.date) ? `, now ${next.date}` : ''}`);
  }
  if (action === 'pack') {
    if (status === 'Held' || status === 'Minutes approved') refuse('This meeting was already held. Its pack stays as people saw it.', 409);
    save({ pack: makePack(strategyRows(db, cmd.today), cmd.today, cmd.now, cmd.actorName), status: 'Pack ready' });
    alertPeople(cmd, [item.chair], 'Review pack is ready', name);
    return done(key, `${name} · pack made from live data`, [], { message: 'Pack made from live data' });
  }
  if (action === 'decision') {
    if (status === 'Minutes approved') refuse('The minutes are approved and no longer change.', 409);
    if (item.minutesWaiting) refuse('The minutes are waiting for approval.', 409);
    if (day(item.date) > cmd.today) refuse('This meeting has not taken place yet.', 409);
    const words = clean(body.text, 1000) || refuse('Write the decision.');
    const id = newId('DCN');
    const actionId = yes(body.withAction) ? addAction(cmd, { ...actionInput(cmd), fromType: 'decision', fromId: id, fromText: `${name}: ${words}`.slice(0, 300) }) : '';
    // Without a pack made before, the figures of the meeting day are kept.
    save({ status: 'Held', heldOn: day(item.heldOn) || cmd.today, decisions: [...decisionsOf(item), { id, text: words, actionId, by: cmd.actorName, date: cmd.now }], ...(item.pack ? {} : { pack: makePack(strategyRows(db, cmd.today), cmd.today, cmd.now, cmd.actorName) }) });
    return done(key, `${name} · decision: ${words}${actionId ? ` (${actionId})` : ''}`, [], { message: actionId ? `Decision saved with action ${actionId}` : 'Decision saved' });
  }
  if (action === 'minutes') {
    if (status !== 'Held') refuse(status === 'Minutes approved' ? 'The minutes are already approved.' : 'Record what was decided first.', 409);
    if (item.minutesWaiting) refuse('The minutes are already waiting for approval.', 409);
    const minutes = clean(body.minutes, 8000) || refuse('Write the minutes.');
    saveStFiles(cmd, body.files, key);
    save({ minutes, minutesBy: cmd.username, minutesAt: cmd.now, minutesWaiting: true, returnReason: '' });
    if (cmd.accounts.some(user => user.name === item.chair && user.username !== cmd.username)) alertPeople(cmd, [item.chair], 'Minutes waiting for you', name);
    else alertSeat(cmd, GM, 'Minutes waiting for you', name);
    return done(key, `${name} · minutes sent`, [], { message: 'Sent to the chair for approval' });
  }
  if (action === 'delete') {
    if (!['Planned', 'Pack ready'].includes(status)) refuse('A meeting that took place stays on record.', 409);
    removeRecord(cmd, key);
    return done(key, `${name} removed`);
  }
  return unknown();
};

/* ── Reports ───────────────────────────────────────────────────────────── */

export const reports: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const input = () => ({ ...textFields(body, { schedule: { label: 'schedule', options: SCHEDULES } }), owner: personField(cmd, body.owner, 'owner') });
  if (action === 'create') {
    const next = { ...textFields(body, { name: { label: 'name', limit: 120 }, report: { label: 'report', options: ALL_REPORTS.map(item => item.name) } }), ...input() };
    if ([...ALL_REPORTS.map(item => item.name), ...stRecords(db, 'report').map(item => text(item.name))].some(name => normalizeAccess(name) === normalizeAccess(next.name))) refuse('A report with this name already exists.', 409);
    const key = newId('SRPT');
    saveStRecord(db, 'report', key, { ...next, since: cmd.today, createdBy: cmd.username }, cmd.now);
    return done(key, `Report ${next.name}`);
  }
  const key = idOf(cmd);
  const known = ALL_REPORTS.some(item => item.name === key);
  if (!known) record(cmd, 'report', key, 'Report');
  if (action === 'run') { saveStRecord(db, 'report', key, { lastRun: cmd.now, lastRunBy: cmd.actorName }, cmd.now); return done(key, 'Report run'); }
  if (action === 'schedule') { const next = input(); saveStRecord(db, 'report', key, { ...next, since: cmd.today }, cmd.now); return done(key, `Schedule: ${next.schedule}, ${next.owner}`, [], { message: next.schedule === 'On demand' ? 'Schedule removed' : `${next.owner} gets a reminder: ${next.schedule.toLowerCase()}` }); }
  if (action === 'delete') {
    if (known) refuse('The standard reports stay.', 409);
    removeRecord(cmd, key);
    return done(key, 'Report removed');
  }
  return unknown();
};

/* ── Notes ─────────────────────────────────────────────────────────────── */

export const notes: Handler = cmd => {
  const { db, body } = cmd;
  const recordId = clean(body.recordId, 180) || refuse('Select a record.');
  if (!mayRead(cmd, recordId) && !(cmd.staff && (ALL_REPORTS.some(item => item.name === recordId) || stRecords(db, 'report').some(item => item.id === recordId)))) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const words = clean(body.text, 2000) || refuse('Write a comment.');
    saveStRecord(db, 'comment', newId('SCOM'), { recordId, text: words, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added');
  }
  if (cmd.action === 'attach') {
    const count = saveStFiles(cmd, body.files, recordId) || refuse('Choose a file.');
    return done(recordId, `${count === 1 ? '1 file' : `${count} files`} added`);
  }
  return unknown();
};

/* ── Records of the old browser-only screens ───────────────────────────── */

const PERSONAL = ['My planner'];
/** What one browser kept before the database did. A line that is already here is skipped, so a second run adds nothing. */
export const importOld: Handler = cmd => {
  mustStaff(cmd);
  if (cmd.action !== 'import') return unknown();
  const rows = (Array.isArray(cmd.body.rows) ? cmd.body.rows as Row[] : []).slice(0, 1000);
  const have = new Set(stRecords(cmd.db, 'old').map(item => text(item.mark)));
  let count = 0;
  for (const item of rows) {
    const register = clean(item?.register, 80);
    const title = clean(item?.title, 300);
    if (!register || !title) continue;
    const personal = PERSONAL.includes(register);
    const details = clean(item.details, 8000);
    const mark = [register, title, details.slice(0, 200), personal ? cmd.username : ''].join('|');
    if (have.has(mark)) continue;
    have.add(mark);
    const id = newId('OLD');
    saveStRecord(cmd.db, 'old', id, { register, title, details, mark, by: cmd.username, personal }, cmd.now);
    if (item.files) { try { saveStFiles(cmd, item.files, id); } catch { saveStRecord(cmd.db, 'old', id, { details: `${details}\nIts file could not be read.`.trim() }, cmd.now); } }
    count++;
  }
  return done('import', `${count} old record(s) brought in`, [], { count, message: count ? `${count} old records from this browser are now in the ERP.` : 'Nothing new to bring in' });
};
