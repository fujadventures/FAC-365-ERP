import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { isSystemAdministrator } from '@/lib/access-policy';
import { coordinatesEvent } from '@/lib/event-finance';
import {
  bookingFrom, bookingOpen, bookingTo, capacityOf, clashOf, deliverablesOf, dependsInCircle, EVENT_KINDS, eventStage, FINANCE_REVIEW, FORMATS, FUNCTIONS,
  guestStage, incidentOpen, isRunning, lastDay, LEVELS, liveBlockers, noRoom, num, partyOf, PAYMENTS, permitStage, purchaseChain, quotesOf, REPORTS, requestStage,
  riskLevel, riskScore, riskStage, SCHEDULES, SERVICES, shiftDays, SPLIT, SPONSOR_TIERS, surveyStage, TASK_AREAS, taskStage, TICKETS, unpaid, VENUE_OWNERS, venueOwner, type Quote,
} from '@/lib/events-rules';
import { alertPerson, eventFinances, eventRecords, liveEvents, nextEventNumber, saveEventFiles, saveEventRecord, SETTINGS_KEY, type EventCommand } from '@/lib/events-server';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields, unpack, type FieldRule } from '@/lib/marketing-server';
import { safetyBlock } from '@/lib/training-links';
import { clean, dateField, isActor, putRow, refuse, type CommandResult, type Row } from '@/lib/project-records';

/*
 * Every change an Events page can make, one handler per register. A handler
 * refuses with `refuse(...)`; whatever it wrote is then rolled back. Signing an
 * event, releasing its budget, LPOs and cash advances are not here: the pages
 * call /api/events and /api/finance/event-finance for those.
 */

type Handler = (cmd: EventCommand) => CommandResult;
const done = (target: string, details: string, stamps: string[], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
const dateWords = (date: string) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const RECORDS = ['event_records'];
const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
const idOf = (cmd: EventCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
const reasonOf = (cmd: EventCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
const isManager = (cmd: EventCommand) => cmd.seats.includes('Marketing Manager');
const unknown = () => refuse('Unknown action.');
const yes = (value: unknown) => value === true || /^(yes|true|1)$/i.test(String(value ?? ''));
const timeField = (value: unknown, label: string, required = false) => {
  const text = clean(value, 5);
  if (!text) return required ? refuse(`Enter the ${label}.`) : '';
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : refuse(`Enter the ${label} as HH:MM, for example 07:30.`);
};
const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e6 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !n) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};

const row = (cmd: EventCommand, table: string, key: string, name: string): Row => {
  const found = queryById(cmd.db, table, key);
  return found && !Number(found.softDeleted || 0) ? unpack(found) : refuse(`${name} not found.`, 404);
};
const record = (cmd: EventCommand, kind: string, key: string, name: string): Row => eventRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
const eventOf = (cmd: EventCommand, value: unknown = cmd.body.eventId) => row(cmd, 'events', clean(value, 140) || refuse('Choose the event.'), 'Event');
const ofEvent = (cmd: EventCommand, table: string, eventId: unknown) => tableRows(cmd.db, table).filter(item => item.eventId === eventId);
const recordsOf = (cmd: EventCommand, kind: string, eventId: unknown) => eventRecords(cmd.db, kind).filter(item => item.eventId === eventId);
const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
const eventFace = (event: Row) => ({ eventId: event.id, eventTitle: event.title });
const removeRecord = (cmd: EventCommand, table: string, key: string) => {
  cmd.db.run(`DELETE FROM "${table}" WHERE id = ?`, [key]);
  cmd.db.run('DELETE FROM event_files WHERE recordId = ?', [key]);
};

const actor = (cmd: EventCommand) => ({ ...cmd.user, username: cmd.username });
/** The event's lead or creator, or the Marketing Manager. */
const runs = (cmd: EventCommand, event: Row) => isManager(cmd) || coordinatesEvent(actor(cmd), event) || isActor(cmd, event.createdBy);
const mustRun = (cmd: EventCommand, event: Row) => { if (!runs(cmd, event)) refuse('Only the event lead or the Marketing Manager can change this.', 403); };
/** The person who made the record, its event's lead, or the Marketing Manager. */
function mayChange(cmd: EventCommand, item: Row, ...people: unknown[]) {
  if ([item.createdBy, ...people].some(who => isActor(cmd, who))) return;
  const event = item.eventId ? queryById(cmd.db, 'events', String(item.eventId)) : null;
  if (event ? !runs(cmd, event) : !isManager(cmd)) refuse('Only its owner, the event lead or the Marketing Manager can change this.', 403);
}
const openEvent = (cmd: EventCommand, value: unknown = cmd.body.eventId) => {
  const event = eventOf(cmd, value);
  return ['Completed', 'Cancelled'].includes(eventStage(event)) ? refuse('This event is closed.', 409) : event;
};

/* ── Events ────────────────────────────────────────────────────────────── */

const EVENT_FIELDS: Record<string, FieldRule> = {
  title: { label: 'event name', limit: 200 }, type: { label: 'type', options: EVENT_KINDS }, venue: { label: 'venue', limit: 200 }, eventManager: { label: 'lead', limit: 200 },
  purpose: { label: 'purpose', limit: 4000 },
};
function eventInput(cmd: EventCommand, draft: boolean, before?: Row): Row {
  const { body } = cmd;
  // An older event keeps the type it was saved with.
  const type = clean(body.type, 80);
  const rules: Record<string, FieldRule> = before && type && type === before.type ? { ...EVENT_FIELDS, type: { label: 'type' } } : EVENT_FIELDS;
  const { purpose, ...text } = textFields(body, rules, draft);
  if (!text.title) refuse('Enter the event name.');
  const startDate = dateField(body.startDate, 'start date', !draft);
  const endDate = dateField(body.endDate, 'end date', !draft);
  if (startDate && endDate && endDate < startDate) refuse('The end date is before the start date.');
  const capacity = countField(body.capacity, 'capacity', { optional: draft });
  return {
    ...text, objectives: purpose, description: purpose, startDate, endDate, maxCapacity: capacity, expectedCapacity: capacity, budget: amountField(body.budget, 'budget', { optional: draft }),
    ticketPrice: amountField(body.ticketPrice, 'ticket price', { optional: true }), sponsorshipIncome: amountField(body.sponsors, 'expected sponsors', { optional: true }),
    multiDay: startDate && endDate > startDate ? 1 : 0,
  };
}
const daysApart = (from: unknown, to: unknown) => from && to ? Math.round((Date.parse(String(to).slice(0, 10)) - Date.parse(String(from).slice(0, 10))) / 86400000) : 0;

/** Copies the plan of an earlier event: tasks, permits, risks, programme and tickets, with every date moved. */
function copyPlan(cmd: EventCommand, from: Row, to: string, input: Row): string {
  const { db } = cmd;
  const shift = daysApart(from.startDate, input.startDate);
  const move = (date: unknown) => date ? shiftDays(date, shift) : '';
  const face = { eventId: to, eventTitle: input.title };
  const stamp = { createdBy: cmd.username, createdDate: cmd.now };
  const tasks = ofEvent(cmd, 'event_tasks', from.id);
  const ids = new Map(tasks.map(task => [String(task.id), newId('ETSK')]));
  for (const task of tasks) saveRow(db, 'event_tasks', ids.get(String(task.id))!, {
    ...face, title: task.title, area: task.area || task.team, team: task.team, assignee: task.assignee, dueDate: move(task.dueDate), dayTime: task.dayTime, description: task.description,
    dependencies: ids.get(String(task.dependencies)) || '', status: 'Not Started', progress: 0, ...stamp,
  });
  const permits = ofEvent(cmd, 'event_permits', from.id);
  for (const permit of permits) saveRow(db, 'event_permits', newId('EPMT'), {
    ...face, permitType: permit.permitType, issuingAuthority: permit.issuingAuthority, neededBy: move(permit.neededBy), responsibleEmployee: permit.responsibleEmployee, submissionStatus: 'Not started', approvalStatus: '', ...stamp,
  });
  const risks = ofEvent(cmd, 'event_risks', from.id);
  for (const risk of risks) saveRow(db, 'event_risks', newId('ERSK'), {
    ...face, category: risk.category, description: risk.description, likelihood: risk.likelihood, impact: risk.impact, riskScore: risk.riskScore, severity: risk.severity,
    preventiveControls: risk.preventiveControls, owner: risk.owner, targetDate: move(risk.targetDate), status: 'Open', ...stamp,
  });
  for (const item of ofEvent(cmd, 'event_run_sheets', from.id)) saveRow(db, 'event_run_sheets', newId('ERUN'), {
    eventId: to, date: move(item.date), startTime: item.startTime, endTime: item.endTime, activity: item.activity, location: item.location, responsible: item.responsible, status: 'Planned', ...stamp,
  });
  for (const item of recordsOf(cmd, 'function', from.id)) saveEventRecord(db, 'function', newId('EFUN'), { eventId: to, section: item.section, details: item.details, owner: item.owner, time: item.time, createdBy: cmd.username }, cmd.now);
  for (const item of recordsOf(cmd, 'ticket-type', from.id)) saveEventRecord(db, 'ticket-type', newId('ETYP'), { eventId: to, name: item.name, price: item.price, limit: item.limit, createdBy: cmd.username }, cmd.now);
  return `${tasks.length} tasks, ${permits.length} permits and ${risks.length} risks copied from ${from.title}`;
}

/** Gives free places to the waiting guests, first come first served. Answers who moved up. */
function promote(cmd: EventCommand, event: Row): Row[] {
  const types = recordsOf(cmd, 'ticket-type', event.id);
  const slots = recordsOf(cmd, 'slot', event.id);
  const rows = ofEvent(cmd, 'event_attendees', event.id);
  const order = (guest: Row) => `${guest.createdDate} ${guest.registrationNo}`;
  const moved: Row[] = [];
  for (const guest of rows.filter(item => guestStage(item) === 'Waitlist').sort((a, b) => order(a).localeCompare(order(b)))) {
    if (noRoom(guest, rows, capacityOf(event, cmd.settings), types, slots)) continue;
    guest.registrationStatus = 'Registered';
    saveRow(cmd.db, 'event_attendees', String(guest.id), { registrationStatus: 'Registered', promotedAt: cmd.now, updatedDate: cmd.now });
    moved.push(guest);
  }
  return moved;
}
const movedText = (moved: Row[]) => moved.length ? ` · ${moved.map(guest => guest.fullName).join(', ')} moved up from the waitlist` : '';

const EVENT_STAMPS = ['events', 'event_tasks', 'event_permits', 'event_risks', 'event_records', 'event_run_sheets'];
const COPIED = ['type', 'venue', 'eventManager', 'objectives', 'description', 'maxCapacity', 'expectedCapacity', 'budget', 'ticketPrice', 'sponsorshipIncome', 'multiDay'];

/** The day plan of an event: milestones, weather check, function sheet and programme. */
function eventPlan(cmd: EventCommand, event: Row): CommandResult {
  const { action, body, db } = cmd;
  const key = String(event.id);
  mustRun(cmd, event);
  if (action === 'milestone') {
    const item = row(cmd, 'event_milestones', clean(body.milestoneId, 140), 'Milestone');
    if (item.eventId !== key) refuse('Milestone not found.', 404);
    const finished = !/complete|done/i.test(String(item.status));
    saveRow(db, 'event_milestones', String(item.id), { status: finished ? 'Completed' : 'Pending', completedAt: finished ? cmd.now : '', completedBy: finished ? cmd.username : '' });
    return done(key, `${item.title}: ${finished ? 'done' : 'open again'}`, ['event_milestones']);
  }
  if (['Completed', 'Cancelled'].includes(eventStage(event))) refuse('This event is closed.', 409);
  if (action === 'weather') {
    const text = textFields(body, { forecast: { label: 'forecast', limit: 500 }, source: { label: 'source', limit: 200 }, decision: { label: 'decision', options: ['Go', 'No-go'] }, note: { label: 'note', optional: true, limit: 500 } });
    saveEventRecord(db, 'weather', newId('EWTH'), { eventId: key, ...text, by: cmd.actorName, at: cmd.now }, cmd.now);
    return done(key, `${text.decision}: ${text.forecast}`, RECORDS);
  }
  if (action === 'function') {
    const text = textFields(body, { section: { label: 'section', options: FUNCTIONS }, details: { label: 'details', limit: 2000 }, owner: { label: 'person', optional: true } });
    const existing = recordsOf(cmd, 'function', key).find(item => item.section === text.section);
    saveEventRecord(db, 'function', existing ? String(existing.id) : newId('EFUN'), { eventId: key, ...text, time: timeField(body.time, 'time'), createdBy: cmd.username }, cmd.now);
    return done(key, `Function sheet: ${text.section}`, RECORDS);
  }
  if (body.removeId) {
    const item = row(cmd, 'event_run_sheets', clean(body.removeId, 140), 'Programme item');
    if (item.eventId !== key) refuse('Programme item not found.', 404);
    removeRecord(cmd, 'event_run_sheets', String(item.id));
    return done(key, `Programme item removed: ${item.activity}`, ['event_run_sheets']);
  }
  const text = textFields(body, { activity: { label: 'activity' }, location: { label: 'place', optional: true }, responsible: { label: 'person', optional: true } });
  const date = dateField(body.date, 'day', true);
  if ((event.startDate && date < String(event.startDate).slice(0, 10)) || (lastDay(event) && date > lastDay(event))) refuse('The day is outside the event dates.');
  const startTime = timeField(body.startTime, 'start time', true);
  const endTime = timeField(body.endTime, 'end time');
  if (endTime && endTime < startTime) refuse('The end time is before the start time.');
  saveRow(db, 'event_run_sheets', newId('ERUN'), { eventId: key, ...text, date, startTime, endTime, status: 'Planned', createdBy: cmd.username, createdDate: cmd.now });
  return done(key, `Programme: ${startTime} ${text.activity}`, ['event_run_sheets']);
}

const events: Handler = cmd => {
  const { action, body, db } = cmd;
  if (['create', 'draft', 'duplicate'].includes(action)) {
    const from = clean(body.templateId, 140) ? eventOf(cmd, body.templateId) : null;
    let input: Row;
    if (action === 'duplicate') {
      if (!from) return refuse('Choose the event to copy.');
      const { title } = textFields(body, { title: { label: 'new event name', limit: 200 } });
      const startDate = dateField(body.startDate, 'new start date', true);
      input = { ...Object.fromEntries(COPIED.map(key => [key, from[key] ?? ''])), title, startDate, endDate: shiftDays(startDate, Math.max(0, daysApart(from.startDate, lastDay(from)))) };
    } else input = eventInput(cmd, action === 'draft');
    const key = newId('EV');
    saveRow(db, 'events', key, {
      ...input, status: 'Draft', approvalStatus: 'Not Submitted', approvalStage: '', operationalStatus: '', dept: 'Events', owner: cmd.actorName,
      createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now, softDeleted: 0, copiedFrom: from?.id || '',
    });
    const copied = from ? copyPlan(cmd, from, key, input) : '';
    return done(key, [input.title, copied].filter(Boolean).join(' · '), EVENT_STAMPS);
  }
  const key = idOf(cmd);
  const event = eventOf(cmd, key);
  if (['milestone', 'weather', 'function', 'programme'].includes(action)) return eventPlan(cmd, event);
  const stage = eventStage(event);
  const save = (patch: Row) => saveRow(db, 'events', key, { ...patch, updatedDate: cmd.now, updatedBy: cmd.username });
  mustRun(cmd, event);
  if (action === 'update') {
    if (stage === 'In approval') refuse('This event is in approval. Take it back first to change it.', 409);
    if (['Completed', 'Cancelled'].includes(stage)) refuse('A closed event cannot be changed.', 409);
    const input = eventInput(cmd, stage === 'Proposal', event);
    if (stage !== 'Proposal' && num(input.budget) !== num(event.budget)) refuse('The approved budget changes only through Request budget.', 409);
    save(input);
    const shift = daysApart(event.startDate, input.startDate);
    if (shift) for (const item of ofEvent(cmd, 'event_milestones', key)) {
      if (item.dueDate && !/complete|done/i.test(String(item.status))) saveRow(db, 'event_milestones', String(item.id), { dueDate: shiftDays(item.dueDate, shift) });
    }
    return done(key, `Changed${shift ? `, dates moved by ${shift} days` : ''}${movedText(promote(cmd, { ...event, ...input }))}`, [...EVENT_STAMPS, 'event_milestones', 'event_attendees']);
  }
  if (action === 'go-live') {
    if (stage !== 'Approved') refuse('Only an approved event can go live.', 409);
    if (recordsOf(cmd, 'weather', key).pop()?.decision === 'No-go') refuse('The last weather check says No-go.', 409);
    const blockers = liveBlockers(key, tableRows(db, 'event_permits'), tableRows(db, 'event_risks'));
    if (blockers.length) refuse(`This event cannot go live yet. ${blockers.join('. ')}.`, 409);
    save({ status: 'In Progress', liveAt: cmd.now });
    return done(key, 'Live', ['events']);
  }
  if (action === 'complete') {
    if (!coordinatesEvent(actor(cmd), event) && !isSystemAdministrator(cmd.user)) refuse('Only the event lead can say that the event is finished.', 403);
    if (!isRunning(event)) refuse('Only an approved or live event can be completed.', 409);
    if (String(event.startDate).slice(0, 10) > cmd.today) refuse('This event has not started yet.', 409);
    save({ status: 'Completed', operationalStatus: 'Completed', completedAt: cmd.now });
    return done(key, `Completed. The post-event report is due ${shiftDays(lastDay(event), 7)}`, ['events']);
  }
  if (action === 'cancel') {
    if (['Completed', 'Cancelled'].includes(stage)) refuse('This event is already closed.', 409);
    const reason = reasonOf(cmd);
    save({ status: 'Cancelled', cancelReason: reason, ...(stage === 'In approval' ? { approvalStatus: 'Not Submitted', approvalStage: '' } : {}) });
    const booked = ofEvent(cmd, 'venue_bookings', key).filter(item => bookingOpen(item) && bookingTo(item) >= cmd.today);
    for (const item of booked) saveRow(db, 'venue_bookings', String(item.id), { status: 'Cancelled', updatedDate: cmd.now });
    return done(key, `Cancelled: ${reason}${booked.length ? ` · ${booked.length} venue booking(s) released` : ''}`, ['events', 'venue_bookings']);
  }
  if (action === 'delete') {
    if (stage !== 'Proposal') refuse('Only a proposal can be deleted. Cancel the event instead.', 409);
    save({ softDeleted: 1 });
    return done(key, `Deleted: ${event.title}`, ['events']);
  }
  return unknown();
};

/* ── Tasks ─────────────────────────────────────────────────────────────── */

const TASK_FIELDS: Record<string, FieldRule> = {
  title: { label: 'task' }, area: { label: 'area', options: TASK_AREAS }, assignee: { label: 'owner' }, description: { label: 'notes', limit: 2000, optional: true },
};
const tasks: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['event_tasks'];
  const input = (event: Row, draft: boolean, key = ''): Row => {
    const text = textFields(body, TASK_FIELDS, draft);
    if (!text.title) refuse('Enter the task.');
    const dependencies = clean(body.dependsOn, 140);
    const others = ofEvent(cmd, 'event_tasks', event.id);
    if (dependencies && !others.some(task => task.id === dependencies)) refuse('Choose a task of the same event.');
    if (dependencies && key && dependsInCircle(others, key, dependencies)) refuse('These two tasks would wait for each other.');
    const dueDate = dateField(body.dueDate, 'due date', !draft);
    // Somebody whose first aid certificate has ended cannot do the safety work of an event.
    const block = text.area === 'Safety' && text.assignee ? safetyBlock(db, text.assignee, dueDate || cmd.today) : '';
    if (block) refuse(block, 409);
    return { ...text, team: text.area, dueDate, dayTime: timeField(body.dayTime, 'time on the day'), dependencies };
  };
  if (action === 'create' || action === 'draft') {
    const event = openEvent(cmd);
    const key = newId('ETSK');
    const values = input(event, action === 'draft');
    saveRow(db, 'event_tasks', key, { ...values, ...eventFace(event), status: 'Not Started', progress: 0, createdBy: cmd.username, createdDate: cmd.now });
    if (values.assignee) alertPerson(cmd, { person: values.assignee }, 'New event task', `${event.title}: ${values.title}`, String(event.id));
    return done(key, String(values.title), stamps);
  }
  const key = idOf(cmd);
  const task = row(cmd, 'event_tasks', key, 'Task');
  mayChange(cmd, task, task.assignee);
  const all = ofEvent(cmd, 'event_tasks', task.eventId);
  if (action === 'update') {
    saveRow(db, 'event_tasks', key, input(openEvent(cmd, task.eventId), false, key));
    return done(key, `Changed: ${body.title}`, stamps);
  }
  if (action === 'delete') {
    if (all.some(other => other.dependencies === key)) refuse('Another task waits for this one. Change that task first.', 409);
    removeRecord(cmd, 'event_tasks', key);
    return done(key, `Deleted: ${task.title}`, stamps);
  }
  if (action === 'start' || action === 'done') {
    const before = all.find(other => other.id === task.dependencies);
    if (before && taskStage(before) !== 'Done') refuse(`"${before.title}" must be done first.`, 409);
    saveRow(db, 'event_tasks', key, action === 'done'
      ? { status: 'Completed', progress: 100, doneAt: cmd.now, doneBy: cmd.username, blockedReason: '' }
      : { status: 'In Progress', progress: Math.max(10, num(task.progress)), blockedReason: '' });
    return done(key, `${task.title}: ${action === 'done' ? 'done' : 'started'}`, stamps);
  }
  if (action === 'block') {
    const reason = reasonOf(cmd);
    saveRow(db, 'event_tasks', key, { status: 'Blocked', blockedReason: reason });
    return done(key, `${task.title} blocked: ${reason}`, stamps);
  }
  if (action === 'reopen') {
    saveRow(db, 'event_tasks', key, { status: 'Not Started', progress: 0, blockedReason: '', doneAt: '' });
    return done(key, `${task.title}: open again`, stamps);
  }
  return unknown();
};

/* ── Proposals, from any department ────────────────────────────────────── */

const requests: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['event_requests'];
  const input = (source: Row, draft: boolean): Row => {
    const text = textFields(source, { title: { label: 'title' }, dept: { label: 'department' }, purpose: { label: 'purpose', limit: 4000 } }, draft);
    if (!text.title) refuse('Enter the title.');
    const date = dateField(source.date, 'proposed date', !draft);
    if (date && date < cmd.today) refuse('The proposed date has passed.');
    return {
      title: text.title, dept: cmd.staff ? text.dept : String(cmd.user.dept || text.dept), description: text.purpose, preferredDate: date,
      expectedAttendees: countField(source.people, 'number of people', { optional: draft }), estimatedBudget: amountField(source.cost, 'estimated cost', { optional: draft }),
    };
  };
  const send = (key: string, title: unknown) => {
    saveRow(db, 'event_requests', key, { status: 'Submitted', submittedAt: cmd.now, updatedDate: cmd.now, decision: '', comments: '' });
    alertPerson(cmd, { seat: 'Marketing Manager' }, 'New event proposal', `${title} from ${cmd.actorName}`, key);
  };
  if (action === 'create' || action === 'draft') {
    const values = input(body, action === 'draft');
    const key = newId('EREQ');
    saveRow(db, 'event_requests', key, { ...values, requestedBy: cmd.actorName, status: 'Draft', createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now });
    saveEventFiles(cmd, body.files, key);
    if (action === 'create') send(key, values.title);
    return done(key, String(values.title), stamps);
  }
  const key = idOf(cmd);
  const request = row(cmd, 'event_requests', key, 'Proposal');
  const mine = isActor(cmd, request.createdBy) || isActor(cmd, request.requestedBy);
  if (!mine && !cmd.staff) refuse('Proposal not found.', 404);
  const stage = requestStage(request);
  if (action === 'review') {
    if (!cmd.staff) refuse('The event team reviews proposals.', 403);
    if (stage !== 'Submitted') refuse('Only a submitted proposal can be put under review.', 409);
    saveRow(db, 'event_requests', key, { status: 'Under Review', reviewStartedAt: cmd.now, updatedDate: cmd.now });
    return done(key, 'Under review', stamps);
  }
  if (action === 'convert') {
    if (!cmd.staff) refuse('The event team creates the event.', 403);
    if (request.status !== 'Approved' || request.convertedEventId) refuse('Only an approved proposal without an event can become one.', 409);
    const eventId = newId('EV');
    saveRow(db, 'events', eventId, {
      title: request.title, dept: request.dept, owner: request.requestedBy, objectives: request.description, description: request.description, startDate: request.preferredDate, endDate: request.preferredDate,
      maxCapacity: num(request.expectedAttendees), expectedCapacity: num(request.expectedAttendees), budget: num(request.estimatedBudget), eventManager: cmd.actorName, requestId: key,
      status: 'Draft', approvalStatus: 'Not Submitted', approvalStage: '', operationalStatus: '', createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now, softDeleted: 0,
    });
    saveRow(db, 'event_requests', key, { status: 'Converted', convertedEventId: eventId, updatedDate: cmd.now });
    alertPerson(cmd, { person: request.createdBy }, 'Your proposal is now an event', String(request.title), eventId);
    return done(key, `Event created: ${request.title}`, ['events', ...stamps], { eventId });
  }
  if (!mine && !isManager(cmd)) refuse('Only the person who made this proposal can change it.', 403);
  if (!['Draft', 'Returned'].includes(stage)) refuse('This proposal is already with the approver.', 409);
  if (action === 'update') {
    saveRow(db, 'event_requests', key, { ...input(body, stage === 'Draft'), updatedDate: cmd.now });
    saveEventFiles(cmd, body.files, key);
    return done(key, 'Changed', stamps);
  }
  if (action === 'submit') {
    input({ title: request.title, dept: request.dept, purpose: request.description, date: request.preferredDate, people: num(request.expectedAttendees) || '', cost: request.estimatedBudget }, false);
    send(key, request.title);
    return done(key, `Submitted: ${request.title}`, stamps);
  }
  if (action === 'delete') {
    if (stage !== 'Draft') refuse('Only a draft can be deleted.', 409);
    removeRecord(cmd, 'event_requests', key);
    return done(key, `Deleted: ${request.title}`, stamps);
  }
  return unknown();
};

/* ── Registrations and check-in ────────────────────────────────────────── */

const GUESTS = ['event_attendees'];
const registrations: Handler = cmd => {
  const { action, body, db } = cmd;
  const full = (guest: Row, event: Row) => noRoom(guest, ofEvent(cmd, 'event_attendees', event.id), capacityOf(event, cmd.settings), recordsOf(cmd, 'ticket-type', event.id), recordsOf(cmd, 'slot', event.id));
  if (action === 'type') {
    const event = openEvent(cmd);
    mustRun(cmd, event);
    const { name } = textFields(body, { name: { label: 'ticket', options: TICKETS } });
    const existing = recordsOf(cmd, 'ticket-type', event.id).find(item => item.name === name);
    saveEventRecord(db, 'ticket-type', existing ? String(existing.id) : newId('ETYP'), {
      eventId: event.id, name, price: amountField(body.price, 'price'), limit: countField(body.limit, 'number of tickets', { optional: true }), createdBy: cmd.username,
    }, cmd.now);
    return done(String(event.id), `${name} ticket: ${aed(body.price)}${movedText(promote(cmd, event))}`, [...RECORDS, ...GUESTS]);
  }
  if (action === 'slot') {
    const event = openEvent(cmd);
    mustRun(cmd, event);
    const start = timeField(body.start, 'start time', true);
    const end = timeField(body.end, 'end time', true);
    if (end <= start) refuse('The end time is before the start time.');
    const date = dateField(body.date, 'day', true);
    if (date < String(event.startDate).slice(0, 10) || date > lastDay(event)) refuse('The day is outside the event dates.');
    if (recordsOf(cmd, 'slot', event.id).some(item => item.date === date && item.start === start)) refuse('There is already a slot at this time.', 409);
    const name = `${date} ${start} to ${end}`;
    saveEventRecord(db, 'slot', newId('ESLT'), { eventId: event.id, name, date, start, end, capacity: countField(body.capacity, 'number of places'), createdBy: cmd.username }, cmd.now);
    return done(String(event.id), `Time slot ${name}`, RECORDS);
  }
  const input = (event: Row, before?: Row): Row => {
    const text = textFields(body, {
      name: { label: 'name' }, phone: { label: 'phone', limit: 40 }, email: { label: 'email', optional: true, limit: 200 }, ticket: { label: 'ticket', options: TICKETS },
      medical: { label: 'medical notes', optional: true, limit: 2000 }, waiver: { label: 'waiver answer', options: ['Yes', 'No'] },
    });
    if (!/^[+\d][\d\s-]{6,}$/.test(text.phone)) refuse('Enter a valid phone number.');
    if (text.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(text.email)) refuse('Enter a valid email address.');
    const slotId = clean(body.slotId, 140);
    if (slotId && !recordsOf(cmd, 'slot', event.id).some(item => item.id === slotId)) refuse('Choose a time slot of this event.');
    const type = recordsOf(cmd, 'ticket-type', event.id).find(item => item.name === text.ticket);
    // The price of the day it was sold stays with the ticket.
    const price = before && before.ticket === text.ticket ? num(before.price) : num(type?.price ?? event.ticketPrice);
    return {
      fullName: text.name, contactNumber: text.phone, email: text.email, category: text.ticket, ticket: text.ticket, medical: text.medical, waiver: yes(text.waiver),
      people: countField(body.people, 'number of people', { max: 200 }), slotId, price,
    };
  };
  if (action === 'create') {
    const event = openEvent(cmd);
    if (!isRunning(event)) refuse('Registration opens when the event is approved.', 409);
    if (lastDay(event) < cmd.today) refuse('This event is over.', 409);
    const values = input(event);
    const face = (guest: Row) => `${String(guest.contactNumber).replace(/\D/g, '')} ${String(guest.fullName).toLowerCase()}`;
    if (ofEvent(cmd, 'event_attendees', event.id).some(guest => guestStage(guest) !== 'Cancelled' && face(guest) === face(values))) refuse(`${values.fullName} is already registered for this event.`, 409);
    const waits = full(values, event);
    if (waits && !cmd.settings.waitlistOn) refuse(`${waits}, and the waitlist is off.`, 409);
    const key = newId('EREG');
    saveRow(db, 'event_attendees', key, { ...values, eventId: event.id, registrationStatus: waits ? 'Waitlisted' : 'Registered', paidAmount: 0, createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now });
    return done(key, `${values.fullName}, ${values.people} for ${event.title}${waits ? ` · ${waits}, on the waitlist` : ''}`, GUESTS, { ticketNo: queryById(db, 'event_attendees', key)?.registrationNo, waitlist: waits });
  }
  if (action === 'remind') {
    const event = eventOf(cmd);
    const count = countField(body.count, 'number of guests');
    saveRow(db, 'events', String(event.id), { remindedAt: cmd.now });
    return done(String(event.id), `Reminder prepared for ${count} guests`, ['events']);
  }
  let key = clean(body.id, 140);
  if (action === 'checkin' && !key) {
    const code = clean(body.ticketNo, 80).toUpperCase() || refuse('Enter or scan the ticket number.');
    key = String(tableRows(db, 'event_attendees').find(guest => String(guest.registrationNo).toUpperCase() === code)?.id || refuse(`No ticket ${code}.`, 404));
  }
  const guest = row(cmd, 'event_attendees', key || refuse('Select a record.'), 'Registration');
  const event = eventOf(cmd, guest.eventId);
  const stage = guestStage(guest, event, cmd.today);
  if (action === 'checkin') {
    if (clean(body.eventId, 140) && body.eventId !== guest.eventId) refuse(`This ticket is for ${event.title}.`, 409);
    if (stage === 'Checked in') refuse(`${guest.fullName} is already checked in.`, 409);
    if (stage !== 'Registered') refuse(stage === 'Waitlist' ? `${guest.fullName} is on the waitlist and has no place yet.` : `This ticket is ${stage.toLowerCase()}.`, 409);
    if (cmd.today < String(event.startDate).slice(0, 10)) refuse(`${event.title} starts on ${String(event.startDate).slice(0, 10)}. Check-in opens that day.`, 409);
    if (!yes(guest.waiver)) refuse(`${guest.fullName} has not signed the waiver.`, 409);
    if (unpaid(guest)) refuse(`${guest.fullName} still has to pay ${aed(unpaid(guest))}.`, 409);
    saveRow(db, 'event_attendees', key, { attendanceStatus: 'Checked In', checkInTime: cmd.now, updatedDate: cmd.now });
    putRow(db, 'event_checkins', { id: newId('ECHK'), eventId: event.id, attendeeId: key, timestamp: cmd.now, method: body.ticketNo ? 'Ticket number' : 'List', checkedBy: cmd.actorName, duplicate: 0 });
    return done(key, `${guest.fullName} checked in, ${partyOf(guest)} people`, [...GUESTS, 'event_checkins'], { name: guest.fullName, people: partyOf(guest) });
  }
  if (action === 'pay') {
    if (['Cancelled', 'No-show'].includes(stage)) refuse('This registration is closed.', 409);
    const { method } = textFields(body, { method: { label: 'payment method', options: PAYMENTS } });
    const owed = unpaid(guest);
    if (!owed) refuse('Nothing is left to pay.', 409);
    if (method === 'Free ticket') {
      mustRun(cmd, event);
      saveRow(db, 'event_attendees', key, { price: 0, freeBy: cmd.username, updatedDate: cmd.now });
      return done(key, `${guest.fullName}: free ticket`, GUESTS);
    }
    const paid = amountField(body.amount, 'amount');
    if (!paid || paid > owed) refuse(`Enter an amount up to ${aed(owed)}.`);
    saveRow(db, 'event_attendees', key, { paidAmount: num(guest.paidAmount) + paid, paidMethod: method, receiptNo: clean(body.receiptNo, 80), paidAt: cmd.now, updatedDate: cmd.now });
    return done(key, `${guest.fullName} paid ${aed(paid)} by ${method.toLowerCase()}`, GUESTS);
  }
  if (action === 'waiver') {
    saveRow(db, 'event_attendees', key, { waiver: true, waiverAt: cmd.now, updatedDate: cmd.now });
    return done(key, `${guest.fullName} signed the waiver`, GUESTS);
  }
  if (action !== 'update' && action !== 'cancel') return unknown();
  if (!['Registered', 'Waitlist'].includes(stage)) refuse('This registration is closed.', 409);
  if (action === 'update') {
    const values = input(event, guest);
    const waits = stage === 'Registered' ? full({ ...guest, ...values }, event) : '';
    if (waits) refuse(`${waits}, so this change does not fit.`, 409);
    saveRow(db, 'event_attendees', key, { ...values, updatedDate: cmd.now });
    return done(key, `${values.fullName} changed${movedText(promote(cmd, event))}`, GUESTS);
  }
  const reason = reasonOf(cmd);
  saveRow(db, 'event_attendees', key, { registrationStatus: 'Cancelled', cancelReason: reason, updatedDate: cmd.now });
  const moved = promote(cmd, event);
  return done(key, `${guest.fullName} cancelled: ${reason}${movedText(moved)}`, GUESTS, { moved: moved.map(item => item.fullName) });
};

/* ── Venues ────────────────────────────────────────────────────────────── */

const venues: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['venues', 'venue_bookings'];
  const input = (): Row => {
    const text = textFields(body, {
      name: { label: 'venue name' }, owner: { label: 'owner', options: VENUE_OWNERS }, facilities: { label: 'facilities', optional: true, limit: 1000 },
      contact: { label: 'contact', optional: true, limit: 200 }, address: { label: 'place', optional: true, limit: 300 },
    });
    return {
      name: text.name, owner: text.owner, internalExternal: text.owner === 'FAC' ? 'Internal' : 'External', facilities: text.facilities, contactPerson: text.contact, address: text.address,
      maxCapacity: countField(body.capacity, 'capacity'), rentalCost: amountField(body.cost, 'cost per day', { optional: true }),
    };
  };
  if (action === 'create') {
    const values = input();
    if (tableRows(db, 'venues').some(venue => String(venue.name).toLowerCase() === String(values.name).toLowerCase())) refuse('This venue is already in the list.', 409);
    const key = newId('VEN');
    saveRow(db, 'venues', key, { ...values, status: 'Active', createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now });
    return done(key, String(values.name), stamps);
  }
  if (action === 'book') {
    const venue = row(cmd, 'venues', clean(body.venueId, 140) || refuse('Choose the venue.'), 'Venue');
    const event = openEvent(cmd);
    if (!['', 'active', 'available'].includes(String(venue.status || '').toLowerCase())) refuse(`${venue.name} is closed.`, 409);
    const from = dateField(body.from, 'first day', true);
    const to = dateField(body.to, 'last day', true);
    const setup = dateField(body.setup, 'set-up date');
    if (to < from) refuse('The last day is before the first day.');
    if (setup && setup > from) refuse('Set-up starts after the event.');
    if (from < cmd.today) refuse('The first day has passed.');
    const clash = clashOf(tableRows(db, 'venue_bookings'), String(venue.id), setup || from, to);
    if (clash) {
      // Kept as a record, so the page can show how many double bookings were stopped.
      const message = `${venue.name} is already booked for ${clash.eventTitle || 'another event'} from ${dateWords(bookingFrom(clash))} to ${dateWords(bookingTo(clash))}. Nothing was booked.`;
      saveEventRecord(db, 'clash', newId('ECLS'), { venueId: venue.id, eventId: event.id, from: setup || from, to, by: cmd.actorName, at: cmd.now, message }, cmd.now);
      return done(String(venue.id), `Double booking stopped: ${message}`, RECORDS, { refused: message });
    }
    const direct = venueOwner(venue) === 'FAC';
    const key = newId('EVB');
    saveRow(db, 'venue_bookings', key, {
      venueId: venue.id, venueName: venue.name, ...eventFace(event), startDate: from, endDate: to, setupStart: setup, status: direct ? 'Confirmed' : 'Requested', approvedBy: '',
      notes: clean(body.notes, 1000), createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now,
    });
    const small = num(venue.maxCapacity) > 0 && num(venue.maxCapacity) < capacityOf(event, cmd.settings);
    return done(String(venue.id), `${venue.name} ${direct ? 'booked' : 'requested'} for ${event.title}, ${from} to ${to}`, stamps, { bookingId: key, direct, small });
  }
  if (action === 'confirm' || action === 'release') {
    const booking = row(cmd, 'venue_bookings', clean(body.bookingId, 140) || refuse('Choose the booking.'), 'Booking');
    if (!bookingOpen(booking)) refuse('This booking is already cancelled.', 409);
    if (action === 'confirm') {
      if (/approved|confirmed/i.test(String(booking.status))) refuse('This booking is already confirmed.', 409);
      const { by } = textFields(body, { by: { label: 'name of the person who confirmed' } });
      saveRow(db, 'venue_bookings', String(booking.id), { status: 'Confirmed', ownerConfirmedBy: by, approvedBy: by, reference: clean(body.reference, 120), updatedDate: cmd.now });
      saveEventFiles(cmd, body.files, String(booking.venueId));
      return done(String(booking.venueId), `${by} confirmed the booking for ${booking.eventTitle}`, stamps);
    }
    mayChange(cmd, booking);
    const reason = reasonOf(cmd);
    saveRow(db, 'venue_bookings', String(booking.id), { status: 'Cancelled', cancelReason: reason, updatedDate: cmd.now });
    return done(String(booking.venueId), `Booking for ${booking.eventTitle} cancelled: ${reason}`, stamps);
  }
  const key = idOf(cmd);
  const venue = row(cmd, 'venues', key, 'Venue');
  mayChange(cmd, venue);
  const booked = tableRows(db, 'venue_bookings').filter(item => item.venueId === key);
  if (action === 'update') {
    saveRow(db, 'venues', key, { ...input(), updatedDate: cmd.now });
    return done(key, 'Venue changed', stamps);
  }
  if (action === 'close') {
    const open = booked.filter(item => bookingOpen(item) && bookingTo(item) >= cmd.today).length;
    if (open) refuse(`${open} booking(s) are still open for this venue.`, 409);
    const reason = reasonOf(cmd);
    saveRow(db, 'venues', key, { status: 'Inactive', closedReason: reason, updatedDate: cmd.now });
    return done(key, `Closed: ${reason}`, stamps);
  }
  if (action === 'open') {
    saveRow(db, 'venues', key, { status: 'Active', closedReason: '', updatedDate: cmd.now });
    return done(key, 'Open again', stamps);
  }
  if (action === 'delete') {
    if (booked.length) refuse('This venue has bookings. Close it instead.', 409);
    removeRecord(cmd, 'venues', key);
    return done(key, `Deleted: ${venue.name}`, stamps);
  }
  return unknown();
};

/* ── Approvals of purchases and budget requests ────────────────────────── */

/** One step of a chain kept on the record itself (`chain`, `waitingFor`). Answers the text for the history. */
function decide(cmd: EventCommand, kind: string, item: Row, type: string, title: string): string {
  const seat = String(item.waitingFor || 'Marketing Manager');
  if (item.status !== 'Waiting approval') refuse('This is no longer waiting for a decision.', 409);
  if (!cmd.seats.includes(seat)) refuse(`This waits for the ${seat}.`, 403);
  refuseOwnDecision(cmd, [item.createdBy]);
  const signed = (Array.isArray(item.signed) ? item.signed : []) as string[];
  if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
  const decision = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? '' : reasonOf(cmd);
  const chain = (Array.isArray(item.chain) ? item.chain : [seat]) as string[];
  const next = decision === 'Approved' ? chain[chain.indexOf(seat) + 1] : '';
  saveEventRecord(cmd.db, 'decision', newId('EDEC'), { refId: item.id, eventId: item.eventId, type, title, amount: num(item.amount), requester: item.createdBy, stage: seat, decision, actor: cmd.actorName, reason, date: cmd.now }, cmd.now);
  saveEventRecord(cmd.db, kind, String(item.id), next
    ? { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }
    : { status: decision, waitingFor: '', decidedAt: cmd.now, decisionReason: reason, signed: [...signed, cmd.username] }, cmd.now);
  if (next) alertPerson(cmd, { seat: next }, `${type} waiting for you`, `${title} · ${aed(item.amount)}`, String(item.eventId));
  else alertPerson(cmd, { person: item.createdBy }, `${type} ${decision.toLowerCase()}`, [title, reason].filter(Boolean).join(': '), String(item.eventId));
  return `${seat}: ${decision}${reason ? `, ${reason}` : ''}`;
}
const DECIDE = ['approve', 'return', 'reject'];

const purchases: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'rate') {
    const text = textFields(body, { vendor: { label: 'vendor' }, note: { label: 'note', optional: true, limit: 1000 } });
    const event = clean(body.eventId, 140) ? eventOf(cmd) : null;
    const mark = (name: string) => countField(body[name], 'mark from 1 to 5', { max: 5 });
    const key = newId('ERAT');
    saveEventRecord(db, 'rating', key, { ...text, onTime: mark('onTime'), quality: mark('quality'), value: mark('value'), eventId: event?.id || '', by: cmd.actorName, at: cmd.now }, cmd.now);
    const same = (name: unknown) => String(name).toLowerCase() === text.vendor.toLowerCase();
    const mine = eventRecords(db, 'rating').filter(item => same(item.vendor));
    const average = mine.reduce((sum, item) => sum + (num(item.onTime) + num(item.quality) + num(item.value)) / 3, 0) / mine.length;
    const vendor = tableRows(db, 'event_vendors').find(item => same(item.name));
    saveRow(db, 'event_vendors', vendor ? String(vendor.id) : newId('EVND'), {
      performanceRating: Math.round(average * 10) / 10, updatedDate: cmd.now, ...(vendor ? {} : { name: text.vendor, status: 'Active', createdBy: cmd.username, createdDate: cmd.now }),
    });
    return done(key, `${text.vendor}: ${average.toFixed(1)} of 5`, [...RECORDS, 'event_vendors']);
  }
  if (action === 'booth') {
    const event = openEvent(cmd);
    const text = textFields(body, { number: { label: 'booth number', limit: 40 }, vendor: { label: 'exhibitor' }, size: { label: 'size', optional: true, limit: 60 } });
    if (recordsOf(cmd, 'booth', event.id).some(item => String(item.number).toLowerCase() === text.number.toLowerCase())) refuse(`Booth ${text.number} is already taken.`, 409);
    saveEventRecord(db, 'booth', newId('EBTH'), { eventId: event.id, ...text, fee: amountField(body.fee, 'fee', { optional: true }), createdBy: cmd.username }, cmd.now);
    return done(String(event.id), `Booth ${text.number}: ${text.vendor}`, RECORDS);
  }
  if (action === 'booth-remove') {
    const item = record(cmd, 'booth', idOf(cmd), 'Booth');
    mayChange(cmd, item);
    removeRecord(cmd, 'event_records', String(item.id));
    return done(String(item.eventId), `Booth ${item.number} is free again`, RECORDS);
  }
  const input = (draft: boolean): Row => {
    const event = openEvent(cmd);
    const text = textFields(body, { item: { label: 'item' }, service: { label: 'service', options: SERVICES }, chosen: { label: 'chosen vendor' }, why: { label: 'reason', optional: true, limit: 1000 } }, draft);
    if (!text.item) refuse('Enter the item.');
    const quotes: Quote[] = [1, 2, 3].flatMap(n => {
      const vendor = clean(body[`vendor${n}`], 120);
      const amount = amountField(body[`amount${n}`], `amount of quote ${n}`, { optional: true });
      if (!vendor && !amount) return [];
      return vendor && amount ? [{ vendor, amount }] : refuse(`Enter both the vendor and the amount of quote ${n}.`);
    });
    if (new Set(quotes.map(q => q.vendor.toLowerCase())).size !== quotes.length) refuse('The quotes must come from different vendors.');
    const pick = quotes.find(q => q.vendor === text.chosen);
    if (!pick && (!draft || text.chosen)) refuse('The chosen vendor must be one of the quotes.');
    return { ...text, eventId: event.id, quotes, amount: pick?.amount || 0 };
  };
  const submit = (key: string) => {
    const item = record(cmd, 'purchase', key, 'Purchase');
    const quotes = quotesOf(item);
    const event = openEvent(cmd, item.eventId);
    const amount = num(item.amount);
    if (!quotes.length || !item.chosen || !amount) refuse('Add the quotes and choose the vendor first.');
    if (quotes.length < 3 && !item.why) refuse(`The rule is 3 quotes and this has ${quotes.length}. Write the reason in "Why this vendor".`);
    if (amount > Math.min(...quotes.map(q => q.amount)) && !item.why) refuse('This is not the cheapest quote. Write the reason in "Why this vendor".');
    if (!db.exec('SELECT 1 FROM event_files WHERE recordId = ? LIMIT 1', [key]).length) refuse('Attach the quotes.');
    const money = eventFinances(db).money.find(m => m.eventId === event.id);
    if (!money?.released) return refuse('The budget of this event is not released yet, so nothing can be bought.', 409);
    const free = Math.max(0, money.lpoFree - money.open);
    if (amount > free) refuse(`${event.title} has ${aed(free)} left for LPOs, and this needs ${aed(amount)}. Request more budget first.`, 409);
    const chain = purchaseChain(amount, cmd.settings);
    saveEventRecord(db, 'purchase', key, { status: 'Waiting approval', chain, signed: [], waitingFor: chain[0], waitingSince: cmd.now, decisionReason: '' }, cmd.now);
    alertPerson(cmd, { seat: chain[0] }, 'Purchase waiting for you', `${event.title}: ${item.item} · ${aed(amount)}`, String(event.id));
  };
  if (action === 'create' || action === 'draft') {
    const values = input(action === 'draft');
    const key = nextEventNumber(db, 'purchase', 'EPQ-');
    saveEventRecord(db, 'purchase', key, { ...values, ref: key, status: 'Draft', createdBy: cmd.username }, cmd.now);
    saveEventFiles(cmd, body.files, key);
    if (action === 'create') submit(key);
    return done(key, `${values.item} · ${aed(values.amount)}`, RECORDS);
  }
  const key = idOf(cmd);
  const item = record(cmd, 'purchase', key, 'Purchase');
  if (DECIDE.includes(action)) return done(key, decide(cmd, 'purchase', item, 'Purchase', String(item.item)), RECORDS);
  mayChange(cmd, item);
  if (!['Draft', 'Returned'].includes(String(item.status))) refuse('This purchase is already in approval.', 409);
  if (action === 'update') {
    saveEventRecord(db, 'purchase', key, input(true), cmd.now);
    saveEventFiles(cmd, body.files, key);
    return done(key, 'Changed', RECORDS);
  }
  if (action === 'submit') { submit(key); return done(key, `Sent for approval: ${item.item}`, RECORDS); }
  if (action === 'delete') {
    if (item.status !== 'Draft') refuse('Only a draft can be deleted.', 409);
    removeRecord(cmd, 'event_records', key);
    return done(key, `Deleted: ${item.item}`, RECORDS);
  }
  return unknown();
};

/* ── Budget requests and sponsors ──────────────────────────────────────── */

const budget: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [...RECORDS, 'event_sponsors', 'event_sponsorships'];
  if (action === 'request') {
    const event = openEvent(cmd);
    mustRun(cmd, event);
    if (!isRunning(event)) refuse('The first budget is approved with the event. Submit the event instead.', 409);
    const text = textFields(body, { split: { label: 'use', options: SPLIT }, reason: { label: 'reason', limit: 1000 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    if (recordsOf(cmd, 'budget-request', event.id).some(item => item.status === 'Waiting approval')) refuse('A budget request for this event is already waiting.', 409);
    const key = nextEventNumber(db, 'budget-request', 'EBR-');
    saveEventRecord(db, 'budget-request', key, { eventId: event.id, ...text, amount, ref: key, status: 'Waiting approval', chain: ['Marketing Manager'], waitingFor: 'Marketing Manager', waitingSince: cmd.now, createdBy: cmd.username }, cmd.now);
    alertPerson(cmd, { seat: 'Marketing Manager' }, 'Budget request waiting for you', `${event.title} · ${aed(amount)}`, String(event.id));
    return done(key, `${aed(amount)} more for ${event.title}`, stamps);
  }
  if (DECIDE.includes(action)) {
    const item = record(cmd, 'budget-request', idOf(cmd), 'Budget request');
    const event = eventOf(cmd, item.eventId);
    const details = decide(cmd, 'budget-request', item, 'Budget', `${event.title}: more budget`);
    if (action === 'approve') alertPerson(cmd, { seat: 'Finance Manager' }, 'Event budget to prepare', `${event.title} · ${aed(item.amount)} more, approved by Marketing`, String(event.id));
    return done(String(item.id), details, stamps);
  }
  if (action === 'sponsor') {
    const event = openEvent(cmd);
    const text = textFields(body, {
      name: { label: 'sponsor' }, tier: { label: 'level', options: SPONSOR_TIERS }, contact: { label: 'contact', optional: true }, email: { label: 'email', optional: true, limit: 200 },
      deliverables: { label: 'promises', optional: true, limit: 3000 },
    });
    const cash = amountField(body.cash, 'cash', { optional: true });
    const inKind = amountField(body.inKind, 'value in goods or services', { optional: true });
    if (!cash && !inKind) refuse('Enter the cash or the value in goods and services.');
    const due = dateField(body.due, 'date for the promises');
    const deliverables = text.deliverables.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 30).map(line => ({ text: line.slice(0, 200), due, done: false }));
    const known = tableRows(db, 'event_sponsors').find(item => String(item.name).toLowerCase() === text.name.toLowerCase());
    if (known && ofEvent(cmd, 'event_sponsorships', event.id).some(item => item.sponsorId === known.id)) refuse(`${text.name} already sponsors this event.`, 409);
    const sponsorId = known ? String(known.id) : newId('ESPN');
    saveRow(db, 'event_sponsors', sponsorId, {
      name: text.name, tier: text.tier, ...(text.contact ? { contactPerson: text.contact } : {}), ...(text.email ? { email: text.email } : {}),
      proposedContribution: num(known?.proposedContribution) + cash + inKind, outstandingContributions: num(known?.outstandingContributions) + cash, inKindContribution: num(known?.inKindContribution) + inKind,
      status: 'Active', updatedDate: cmd.now, ...(known ? {} : { createdBy: cmd.username, createdDate: cmd.now }),
    });
    // `cashContribution` counts money received, as the dashboards read it.
    saveRow(db, 'event_sponsorships', newId('ESPO'), {
      ...eventFace(event), sponsorId, sponsorName: text.name, tier: text.tier, proposedContribution: cash, cashContribution: 0, inKindContribution: inKind, status: 'Active', deliverables,
      createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now,
    });
    saveEventFiles(cmd, body.files, String(event.id));
    return done(String(event.id), `${text.name} (${text.tier}): ${aed(cash)} cash${inKind ? `, ${aed(inKind)} in goods or services` : ''}`, stamps);
  }
  if (!['received', 'deliverable', 'sponsor-remove'].includes(action)) return unknown();
  const deal = row(cmd, 'event_sponsorships', clean(body.sponsorshipId, 140) || refuse('Choose the sponsor.'), 'Sponsor');
  const sponsor = queryById(db, 'event_sponsors', String(deal.sponsorId));
  const left = num(deal.proposedContribution) - num(deal.cashContribution);
  const total = (patch: Row) => { if (sponsor) saveRow(db, 'event_sponsors', String(sponsor.id), { ...patch, updatedDate: cmd.now }); };
  if (action === 'received') {
    if (left <= 0) refuse('All the promised cash has been received.', 409);
    const amount = amountField(body.amount, 'amount');
    if (!amount || amount > left) refuse(`Enter an amount up to ${aed(left)}.`);
    saveRow(db, 'event_sponsorships', String(deal.id), { cashContribution: num(deal.cashContribution) + amount, receiptNo: clean(body.receiptNo, 80), receivedAt: cmd.now, updatedDate: cmd.now });
    total({ cashContribution: num(sponsor?.cashContribution) + amount, outstandingContributions: Math.max(0, num(sponsor?.outstandingContributions) - amount) });
    return done(String(deal.eventId), `${deal.sponsorName} paid ${aed(amount)}`, stamps);
  }
  mayChange(cmd, deal);
  if (action === 'sponsor-remove') {
    if (num(deal.cashContribution)) refuse('Money was already received from this sponsor.', 409);
    removeRecord(cmd, 'event_sponsorships', String(deal.id));
    total({
      proposedContribution: Math.max(0, num(sponsor?.proposedContribution) - left - num(deal.inKindContribution)), outstandingContributions: Math.max(0, num(sponsor?.outstandingContributions) - left),
      inKindContribution: Math.max(0, num(sponsor?.inKindContribution) - num(deal.inKindContribution)),
    });
    return done(String(deal.eventId), `Sponsor removed: ${deal.sponsorName}`, stamps);
  }
  const index = Number(body.index);
  const list = deliverablesOf(deal);
  if (!Number.isInteger(index) || !list[index]) refuse('Choose the promise.');
  saveRow(db, 'event_sponsorships', String(deal.id), { deliverables: list.map((item, i) => i === index ? { ...item, done: !item.done } : item), updatedDate: cmd.now });
  return done(String(deal.eventId), `${deal.sponsorName}: ${list[index].text} ${list[index].done ? 'open again' : 'done'}`, stamps);
};

/* ── Permits, risks and incidents ──────────────────────────────────────── */

const safety: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['event_permits', 'event_risks', 'event_incidents', ...RECORDS];
  const input = (permit: boolean): Row => {
    const { name, owner, control } = textFields(body, { name: { label: 'name', limit: 500 }, owner: { label: 'authority or owner' }, control: { label: 'control', optional: true, limit: 2000 } });
    const due = dateField(body.due, 'due date', true);
    if (permit) return { permitType: name, issuingAuthority: owner, conditions: control, neededBy: due };
    const { likelihood, impact } = textFields(body, { likelihood: { label: 'likelihood', options: LEVELS }, impact: { label: 'impact', options: LEVELS } });
    const score = riskScore({ likelihood, impact });
    return { description: name, owner, preventiveControls: control, targetDate: due, likelihood, impact, riskScore: score, severity: riskLevel(score), category: 'Safety' };
  };
  const stamp = { createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now };
  if (action === 'create') {
    const event = openEvent(cmd);
    const { type } = textFields(body, { type: { label: 'type', options: ['Permit', 'Risk'] } });
    const permit = type === 'Permit';
    const key = newId(permit ? 'EPMT' : 'ERSK');
    saveRow(db, permit ? 'event_permits' : 'event_risks', key, { ...input(permit), ...eventFace(event), ...(permit ? { submissionStatus: 'Not started', approvalStatus: '' } : { status: 'Open' }), ...stamp });
    saveEventFiles(cmd, body.files, key);
    return done(key, `${type}: ${body.name}`, stamps);
  }
  if (action === 'incident') {
    const event = eventOf(cmd);
    const text = textFields(body, { type: { label: 'kind of incident' }, severity: { label: 'severity', options: LEVELS }, description: { label: 'what happened', limit: 3000 }, person: { label: 'person who follows it up', optional: true } });
    const date = dateField(body.date, 'date', true);
    if (date > cmd.today) refuse('The date is in the future.');
    const key = newId('EINC');
    saveRow(db, 'event_incidents', key, { ...eventFace(event), type: text.type, severity: text.severity, description: text.description, responsiblePerson: text.person, reportedBy: cmd.actorName, reportedDate: date, status: 'Open', ...stamp });
    saveEventFiles(cmd, body.files, key);
    alertPerson(cmd, { seat: 'Marketing Manager' }, `Incident: ${text.type}`, `${event.title} · ${text.severity}`, String(event.id));
    return done(key, `${text.type} (${text.severity})`, stamps);
  }
  if (action === 'briefing') {
    const event = openEvent(cmd);
    const { topics } = textFields(body, { topics: { label: 'topics', limit: 1000 } });
    const people = countField(body.people, 'number of people');
    saveEventRecord(db, 'briefing', newId('EBRF'), { eventId: event.id, topics, date: dateField(body.date, 'date', true), people, by: cmd.actorName }, cmd.now);
    return done(String(event.id), `Safety briefing for ${people} people`, stamps);
  }
  const key = idOf(cmd);
  const table = ['event_permits', 'event_risks', 'event_incidents'].find(name => queryById(db, name, key)) || refuse('Record not found.', 404);
  const item = row(cmd, table, key, 'Record');
  mayChange(cmd, item, item.owner, item.responsibleEmployee, item.responsiblePerson);
  const save = (patch: Row) => saveRow(db, table, key, { ...patch, updatedDate: cmd.now });
  if (table === 'event_incidents') {
    if (action !== 'close') return unknown();
    if (!incidentOpen(item)) refuse('This incident is already closed.', 409);
    const { actions } = textFields(body, { actions: { label: 'action taken', limit: 3000 } });
    save({ status: 'Closed', correctiveActions: actions, closedAt: cmd.now });
    return done(key, `Closed: ${actions}`, stamps);
  }
  const permit = table === 'event_permits';
  if (action === 'update') {
    if (permit && permitStage(item) === 'Approved') refuse('An approved permit cannot be changed.', 409);
    const values = input(permit);
    save({ ...values, ...(!permit && num(values.riskScore) >= 6 && !values.preventiveControls ? { status: 'Open' } : {}) });
    saveEventFiles(cmd, body.files, key);
    return done(key, 'Changed', stamps);
  }
  if (action === 'delete') {
    if (permit && permitStage(item) !== 'Not started') refuse('Only a permit that is not applied for can be deleted.', 409);
    if (!permit && riskStage(item) !== 'Open risk') refuse('A controlled risk stays in the register.', 409);
    removeRecord(cmd, table, key);
    return done(key, `Deleted: ${item.permitType || item.description}`, stamps);
  }
  if (!permit) {
    if (action === 'reopen') { save({ status: 'Open' }); return done(key, 'Open risk again', stamps); }
    if (action !== 'control') return unknown();
    const { control } = textFields(body, { control: { label: 'control', limit: 2000 } });
    save({ preventiveControls: control, status: 'Mitigated', controlledAt: cmd.now, controlledBy: cmd.username });
    return done(key, `Controlled: ${control}`, stamps);
  }
  const stage = permitStage(item);
  if (action === 'apply') {
    if (!['Not started', 'Rejected'].includes(stage)) refuse('This permit is already applied for.', 409);
    save({ submissionStatus: 'Applied', approvalStatus: 'Applied', applicationDate: dateField(body.date, 'application date', true), applicationRef: clean(body.reference, 120) });
    saveEventFiles(cmd, body.files, key);
    return done(key, `Applied to ${item.issuingAuthority}`, stamps);
  }
  if (!['waiting', 'granted', 'refused'].includes(action)) return unknown();
  if (stage !== 'Applied' && (action === 'waiting' || stage !== 'Waiting authority')) refuse('Apply for the permit first.', 409);
  if (action === 'waiting') {
    save({ submissionStatus: 'Waiting authority' });
    return done(key, `Waiting for ${item.issuingAuthority}`, stamps);
  }
  if (action === 'refused') {
    const reason = reasonOf(cmd);
    save({ approvalStatus: 'Rejected', decisionReason: reason });
    return done(key, `Rejected by ${item.issuingAuthority}: ${reason}`, stamps);
  }
  if (!saveEventFiles(cmd, body.files, key)) refuse('Attach the approved permit.');
  save({ approvalStatus: 'Approved', permitReference: clean(body.reference, 120), expiryDate: dateField(body.expiry, 'expiry date'), approvedAt: cmd.now });
  return done(key, `Approved by ${item.issuingAuthority}`, stamps);
};

/* ── Reports and surveys ───────────────────────────────────────────────── */

/** A standing report, an event's own report, or a survey. */
const isReport = (cmd: EventCommand, key: string) => REPORTS.includes(key) || (key.startsWith('EVA-') && !!queryById(cmd.db, 'events', key.slice(4))) || eventRecords(cmd.db, 'survey').some(item => item.id === key);

const reports: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['event_evaluations', 'event_feedback', ...RECORDS];
  if (action === 'survey') {
    const event = eventOf(cmd);
    if (!['Approved', 'Live', 'Completed'].includes(eventStage(event))) refuse('A survey needs an approved event.', 409);
    const text = textFields(body, { name: { label: 'survey name' }, owner: { label: 'owner' }, format: { label: 'format', options: FORMATS }, link: { label: 'link', optional: true, limit: 500 } });
    if (text.link && !/^https?:\/\/\S+$/i.test(text.link)) refuse('The link must start with https://');
    const opensOn = dateField(body.opensOn, 'first day', true);
    const closesOn = dateField(body.closesOn, 'last day', true);
    if (closesOn < opensOn) refuse('The last day is before the first day.');
    const key = nextEventNumber(db, 'survey', 'ESV-');
    saveEventRecord(db, 'survey', key, { eventId: event.id, ...text, opensOn, closesOn, createdBy: cmd.username }, cmd.now);
    return done(key, text.name, stamps);
  }
  if (action === 'post-event') {
    const event = eventOf(cmd);
    mustRun(cmd, event);
    if (eventStage(event) !== 'Completed') refuse('The report is written after the event is completed.', 409);
    const text = textFields(body, { worked: { label: 'what worked', limit: 3000 }, lessons: { label: 'lessons', limit: 3000 }, next: { label: 'changes for next time', limit: 3000 } });
    const key = `EVA-${event.id}`;
    const stored = queryById(db, 'event_evaluations', key);
    saveRow(db, 'event_evaluations', key, {
      ...eventFace(event), objectivesAchieved: text.worked, lessonsLearned: text.lessons, recommendations: text.next, submittedAt: (stored && unpack(stored).submittedAt) || cmd.now,
      updatedDate: cmd.now, ...(stored ? {} : { status: 'Submitted', createdBy: cmd.username, createdDate: cmd.now }),
    });
    return done(key, `Post-event report: ${event.title}`, stamps);
  }
  const key = idOf(cmd);
  if (action === 'run' || action === 'schedule') {
    if (!isReport(cmd, key)) refuse('Report not found.', 404);
    if (action === 'run') {
      saveEventRecord(db, 'report', key, { lastRun: cmd.now, lastRunBy: cmd.actorName }, cmd.now);
      return done(key, 'Report run', stamps);
    }
    const { schedule } = textFields(body, { schedule: { label: 'schedule', options: SCHEDULES } });
    saveEventRecord(db, 'report', key, { schedule, sendTo: clean(body.sendTo, 500), scheduledBy: cmd.username }, cmd.now);
    return done(key, `Schedule: ${schedule}`, stamps);
  }
  const survey = record(cmd, 'survey', key, 'Survey');
  if (action === 'reply') {
    if (surveyStage(survey, cmd.today) !== 'Collecting') refuse('This survey is not open.', 409);
    const text = textFields(body, {
      name: { label: 'name', optional: true }, again: { label: 'answer about coming again', options: ['Yes', 'No'] }, asked: { label: 'what they asked for', optional: true, limit: 300 },
      comment: { label: 'comment', optional: true, limit: 2000 },
    });
    saveRow(db, 'event_feedback', newId('EFBK'), {
      ...eventFace(eventOf(cmd, survey.eventId)), surveyId: key, type: survey.format, respondentName: text.name, rating: countField(body.rating, 'mark from 1 to 5', { max: 5 }), comments: text.comment,
      again: yes(text.again), askedFor: text.asked, createdBy: cmd.username, createdDate: cmd.now,
    });
    return done(key, 'Reply added', stamps);
  }
  mayChange(cmd, survey, survey.owner);
  if (action === 'close') {
    saveEventRecord(db, 'survey', key, { closedAt: cmd.now }, cmd.now);
    return done(key, 'Survey closed', stamps);
  }
  if (action === 'delete') {
    if (tableRows(db, 'event_feedback').some(item => item.surveyId === key)) refuse('This survey already has replies.', 409);
    removeRecord(cmd, 'event_records', key);
    return done(key, `Deleted: ${survey.name}`, stamps);
  }
  return unknown();
};

/* ── Settings and notes ────────────────────────────────────────────────── */

const settings: Handler = cmd => {
  if (!isManager(cmd)) refuse('Only the Marketing Manager can change these settings.', 403);
  const { body, db } = cmd;
  if (cmd.action !== 'save') return unknown();
  const { financeReview } = textFields(body, { financeReview: { label: 'Finance review', options: FINANCE_REVIEW } });
  const next = { financeReview, gmAbove: amountField(body.gmAbove, 'Main Manager amount'), defaultCapacity: countField(body.defaultCapacity, 'default capacity'), waitlistOn: yes(body.waitlistOn) };
  const existing = db.exec('SELECT id FROM event_settings WHERE key = ?', [SETTINGS_KEY])[0]?.values[0]?.[0];
  putRow(db, 'event_settings', { id: existing || SETTINGS_KEY, key: SETTINGS_KEY, value: JSON.stringify(next), updatedBy: cmd.username, updatedDate: cmd.now });
  // A higher default capacity can free places.
  const moved = liveEvents(db).filter(event => isRunning(event) && lastDay(event) >= cmd.today).flatMap(event => promote({ ...cmd, settings: next }, event));
  const before: Row = { ...cmd.settings };
  const changed = Object.entries(next).filter(([key, value]) => before[key] !== value).map(([key, value]) => `${key}: ${value}`).join(', ');
  return done('settings', (changed || 'No change') + movedText(moved), ['event_settings', ...GUESTS]);
};

const NOTE_TABLES = ['events', 'event_tasks', 'event_requests', 'event_attendees', 'venues', 'event_permits', 'event_risks', 'event_incidents', 'event_purchase_requests'];
const NOTE_KINDS = ['purchase', 'budget-request'];
const notes: Handler = cmd => {
  const recordId = clean(cmd.body.recordId, 140) || refuse('Select a record.');
  const request = queryById(cmd.db, 'event_requests', recordId);
  if (!cmd.staff && !(request && [request.createdBy, request.requestedBy].some(who => isActor(cmd, who)))) refuse('Record not found.', 404);
  if (!isReport(cmd, recordId) && !NOTE_TABLES.some(table => queryById(cmd.db, table, recordId)) && !NOTE_KINDS.some(kind => eventRecords(cmd.db, kind).some(item => item.id === recordId))) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const text = clean(cmd.body.text, 2000) || refuse('Write a comment.');
    saveEventRecord(cmd.db, 'comment', newId('ECOM'), { recordId, text, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added', RECORDS);
  }
  if (cmd.action === 'attach') {
    const count = saveEventFiles(cmd, cmd.body.files, recordId) || refuse('Choose a file.');
    return done(recordId, `${count} file(s) added`, RECORDS);
  }
  return unknown();
};

export const EVENT_HANDLERS: Record<string, Handler> = { events, tasks, requests, registrations, venues, purchases, budget, safety, reports, settings, notes };
