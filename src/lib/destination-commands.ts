import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import {
  ALERT_RULES, ALERT_TO, ANSWERS, APPEAL_DAYS, APPEAL_RESULTS, answered, booked, BUDGET_CHAIN, canAppeal, checkpointsOf, CHECKLISTS, checkItems, findingsOf, HEAD, hoursOf, INCIDENT_TYPES, incidentOpen, inspectionOpen, IN_HOUSE, isTime,
  itemStage, KINDS, limitsOf, lineFor, lineOf, LINES, MAIN, num, OBSERVATIONS, OFFENCES, overtimeOf, RATING_TOPICS, REPORTS, ROUTES, SCHEDULES, SEVERITIES, scoreOf, shiftActive, shiftSpan, SITE_TYPES, siteStage, slotsOf, SUPERVISOR,
  urgentWork, WAITING, WARNING_ACTIONS, WARNING_TYPES, warningOpen, warningNow, WORK_TYPES, workOpen, workRunning, type CheckItem,
} from '@/lib/destination-rules';
import { alertPeople, alertSeat, DEPARTMENT, destRecords, financeBudget, hasDestFiles, headSeat, linesNow, liveSites, nearestShift, nextDestNumber, orderRows, rangerRows, saveDestFiles, saveDestRecord, seatHolders, SETTINGS_KEY, workRows, type DestinationCommand } from '@/lib/destination-server';
import { fineInvoice, writeFine } from '@/lib/destination-fines';
import { purchaseCodec } from '@/lib/finance-datasets';
import { approvedLeave } from '@/lib/leave-days';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields, unpack, type FieldRule } from '@/lib/marketing-server';
import { safetyBlock } from '@/lib/training-links';
import { clean, dateField, isActor, putRow, refuse, type CommandResult, type Row } from '@/lib/project-records';
import type { PurchaseRequest } from '@/types';

/*
 * Every change a Destinations page can make, one handler per register. A
 * handler refuses with `refuse(...)`; whatever it wrote is then rolled back.
 */

type Handler = (cmd: DestinationCommand) => CommandResult;
const done = (target: string, details: string, stamps: string[], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
const RECORDS = ['destination_records'];
const DECIDE = ['approve', 'return', 'reject'];
const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
const idOf = (cmd: DestinationCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
const reasonOf = (cmd: DestinationCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
const unknown = () => refuse('Unknown action.');
const yes = (value: unknown) => value === true || /^(yes|true|1)$/i.test(String(value ?? ''));
const isHead = (cmd: DestinationCommand) => cmd.seats.includes(HEAD);
const isSupervisor = (cmd: DestinationCommand) => cmd.seats.includes(SUPERVISOR);
const mustHead = (cmd: DestinationCommand, what: string) => { if (!isHead(cmd)) refuse(`Only the ${HEAD} can ${what}.`, 403); };
const mustSupervise = (cmd: DestinationCommand, what: string) => { if (!isSupervisor(cmd)) refuse(`Only a supervisor can ${what}.`, 403); };
const mayChange = (cmd: DestinationCommand, item: Row, ...people: unknown[]) => {
  if (!isSupervisor(cmd) && ![item.createdBy, ...people].some(who => isActor(cmd, who))) refuse('Only its owner or a supervisor can change this.', 403);
};

const timeField = (value: unknown, label: string, required = false) => {
  const text = clean(value, 5);
  if (!text) return required ? refuse(`Enter the ${label}.`) : '';
  return isTime(text) ? text : refuse(`Enter the ${label} as HH:MM, for example 07:30.`);
};
const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e6 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !n) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};
const placeField = (value: unknown, label: string, max: number) => {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : refuse(`Enter a valid ${label}.`);
};
/** A moment in Dubai from a day and a time; not later than now. */
const momentField = (cmd: DestinationCommand, date: unknown, time: unknown, label: string) => {
  if (!clean(date, 10) && !clean(time, 5)) return cmd.now;
  const at = Date.parse(`${dateField(date, `${label} date`, true)}T${timeField(time, `${label} time`, true)}:00+04:00`);
  return at > Date.parse(cmd.now) + 60000 ? refuse(`The ${label} time is in the future.`) : new Date(at).toISOString();
};

const row = (cmd: DestinationCommand, table: string, key: string, name: string): Row => {
  const found = queryById(cmd.db, table, key);
  return found && !Number(found.softDeleted || 0) ? unpack(found) : refuse(`${name} not found.`, 404);
};
const record = (cmd: DestinationCommand, kind: string, key: string, name: string): Row => destRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
const siteOf = (cmd: DestinationCommand, value: unknown = cmd.body.destId) => row(cmd, 'destinations', clean(value, 140) || refuse('Choose the site.'), 'Site');
const face = (site: Row) => ({ destId: site.id, destName: site.name });
const stamped = (cmd: DestinationCommand) => ({ createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now });
const refOf = (cmd: DestinationCommand, table: string, key: string, column: string) => String(queryById(cmd.db, table, key)?.[column] || key);
const removeRow = (cmd: DestinationCommand, table: string, key: string) => {
  cmd.db.run(`DELETE FROM "${table}" WHERE id = ?`, [key]);
  cmd.db.run('DELETE FROM destination_files WHERE recordId = ?', [key]);
};

/** Checks that this account may decide, keeps the decision, and tells the person who asked. Answers the text for the history. */
function decide(cmd: DestinationCommand, seat: string, item: Row, type: string, title: string, owners: unknown[], { quiet = false, amount = num(item.amount) } = {}): { decision: string; reason: string; text: string } {
  if (!cmd.seats.includes(seat)) refuse(`This waits for the ${seat}.`, 403);
  refuseOwnDecision(cmd, owners);
  const decision = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 1000) : reasonOf(cmd);
  saveDestRecord(cmd.db, 'decision', newId('DDEC'), { refId: item.id, destId: item.destId || '', destName: item.destName || '', type, title, amount, requester: owners.find(Boolean) || '', stage: seat, decision, actor: cmd.actorName, reason, since: item.updatedDate || item.createdAt || item.createdDate || '', date: cmd.now }, cmd.now);
  if (!quiet) alertPeople(cmd, owners, `${type} ${decision.toLowerCase()}`, [title, reason].filter(Boolean).join(': '));
  return { decision, reason, text: `${decision}${reason ? `: ${reason}` : ''}` };
}

/* ── Warnings: the only thing that limits, closes or opens a site ──────── */

function addWarning(cmd: DestinationCommand, site: Row, input: { type: string; action: string; message: string; from: string; until?: string; ref?: string }) {
  const key = newId('DWRN');
  saveRow(cmd.db, 'warnings', key, {
    ...face(site), type: input.type, accessRestriction: input.action, riskDescription: input.message, dateIdentified: input.from, reviewDate: input.until || '', linkedRequestId: input.ref || '',
    severity: input.action === 'Close site' ? 'High' : input.action === 'Limited access' ? 'Medium' : 'Low', status: 'Active', reportedBy: cmd.actorName, ...stamped(cmd),
  });
  if (input.action === 'Close site' && input.from <= cmd.today) alertSeat(cmd, HEAD, `${site.name} is closed`, `${input.type}: ${input.message}`);
  return key;
}
const endWarning = (cmd: DestinationCommand, warning: Row, why = '') =>
  saveRow(cmd.db, 'warnings', String(warning.id), { status: 'Closed', endedAt: cmd.today, endedBy: cmd.actorName, resolutionEvidence: why, updatedDate: cmd.now });

const warnings: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['warnings'];
  if (action === 'create') {
    const site = siteOf(cmd);
    const text = textFields(body, { type: { label: 'type', options: WARNING_TYPES }, action2: { label: 'action', options: WARNING_ACTIONS }, message: { label: 'message to visitors', limit: 500 } });
    const from = dateField(body.from, 'first day', true);
    const until = dateField(body.until, 'last day');
    if (until && until < from) refuse('The last day is before the first day.');
    if (until && until < cmd.today) refuse('The last day has already passed.');
    const key = addWarning(cmd, site, { type: text.type, action: text.action2, message: text.message, from, until });
    let told = 0;
    if (yes(body.tell)) {
      const there = tableRows(db, 'destination_assignments').filter(item => item.destId === site.id && shiftActive(item)).map(item => item.rangerName);
      told = new Set(there).size;
      alertPeople(cmd, there, `${text.action2}: ${site.name}`, text.message);
    }
    return done(key, `${site.name}: ${text.action2}, ${text.type}${told ? ` · ${told} ranger(s) on site told` : ''}`, stamps, { message: yes(body.tell) ? (told ? `Published. ${told} ranger(s) on site told in the ERP.` : 'Published. No ranger is checked in there now.') : 'Published' });
  }
  const warning = row(cmd, 'warnings', idOf(cmd), 'Warning');
  if (!warningOpen(warning)) refuse('This warning has already ended.', 409);
  if (action === 'end') {
    // Ending a closure opens the site, so that goes through Reopen.
    if (warning.accessRestriction === 'Close site' && warningNow(warning, cmd.today)) refuse('Use Reopen on the site to end a closure.', 409);
    endWarning(cmd, warning, clean(body.reason, 500));
    return done(String(warning.id), `${warning.destName}: ${warning.type} ended`, stamps);
  }
  return unknown();
};

/* ── Sites and visitors ────────────────────────────────────────────────── */

function siteInput(cmd: DestinationCommand): Row {
  const { body } = cmd;
  const text = textFields(body, { name: { label: 'site name', limit: 160 }, type: { label: 'type', options: SITE_TYPES }, region: { label: 'area', optional: true }, address: { label: 'address', optional: true, limit: 300 }, gatePoints: { label: 'gate checkpoints', optional: true }, trailPoints: { label: 'trail checkpoints', optional: true } });
  const latitude = placeField(body.latitude, 'latitude', 90);
  const longitude = placeField(body.longitude, 'longitude', 180);
  if ((latitude === null) !== (longitude === null)) refuse('Enter both latitude and longitude.');
  const openTime = timeField(body.openTime, 'opening time');
  const closeTime = timeField(body.closeTime, 'closing time');
  const hours = hoursOf({ openTime, closeTime }, cmd.settings);
  if (hours.close <= hours.open) refuse('The closing time must be after the opening time.');
  const limits = limitsOf(clean(body.limits, 1000));
  if (!limits) return refuse('Write each limit as a name and a number, one per line. For example: Car park: 80');
  const slotPlaces = countField(body.slotPlaces, 'places per entry time', { optional: true });
  const slotMinutes = countField(body.slotMinutes, 'minutes per entry time', { optional: true, min: 15, max: 720 });
  const list = (value: string) => value.split(/[\n,]/).map(item => item.trim()).filter(Boolean).slice(0, 40);
  return {
    name: text.name, type: text.type, region: text.region, address: text.address, latitude, longitude, visitorCapacity: countField(body.capacity, 'safe capacity', { optional: true }), limits, openTime, closeTime,
    operatingHours: `${hours.open} – ${hours.close}`, slotPlaces, slotMinutes: slotMinutes || 60, gatePoints: list(clean(body.gatePoints, 2000)), trailPoints: list(clean(body.trailPoints, 2000)),
  };
}
const LINKED = ['warnings', 'destination_assignments', 'inspections', 'incidents', 'fines', 'destination_work_orders', 'destination_facilities', 'destination_budgets', 'destination_costs'];
const LINKED_KINDS = ['count', 'entry', 'rating', 'water', 'observation', 'order'];

function reopenNow(cmd: DestinationCommand, site: Row, why: string) {
  const blocking = workRows(cmd.db).filter(work => work.destId === site.id && work.closesSite === true && workRunning(work));
  if (blocking.length) refuse(`Work that closes the site is not finished: ${blocking.map(work => work.scopeOfWork).join(', ')}.`, 409);
  const active = tableRows(cmd.db, 'warnings').filter(item => item.destId === site.id && item.accessRestriction !== 'Warning only' && warningNow(item, cmd.today));
  for (const warning of active) endWarning(cmd, warning, why);
}

const sites: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['destinations', 'warnings', ...RECORDS];
  if (DECIDE.includes(action)) {
    const ask = record(cmd, 'reopen', idOf(cmd), 'Request');
    if (ask.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
    const site = siteOf(cmd, ask.destId);
    const { decision, reason, text } = decide(cmd, HEAD, ask, 'Reopen site', String(site.name), [ask.createdBy]);
    if (decision === 'Approved') reopenNow(cmd, site, String(ask.reason));
    saveDestRecord(db, 'reopen', String(ask.id), { status: decision, decidedAt: cmd.now, decisionReason: reason }, cmd.now);
    return done(String(ask.id), `${site.name}: ${text}`, stamps);
  }
  if (action === 'create') {
    mustSupervise(cmd, 'add a site');
    const input = siteInput(cmd);
    if (liveSites(db).some(site => normalizeAccess(site.name) === normalizeAccess(input.name))) refuse('A site with this name already exists.', 409);
    const key = newId('DST');
    saveRow(db, 'destinations', key, { ...input, status: 'Open', condition: '', softDeleted: 0, ...stamped(cmd) });
    return done(key, `Site added: ${input.name}`, stamps);
  }
  if (action === 'entry-cancel') {
    const entry = record(cmd, 'entry', idOf(cmd), 'Booking');
    if (entry.status === 'Cancelled') refuse('This booking is already cancelled.', 409);
    saveDestRecord(db, 'entry', String(entry.id), { status: 'Cancelled', cancelledAt: cmd.now, cancelledBy: cmd.actorName }, cmd.now);
    return done(String(entry.destId), `Booking cancelled: ${entry.name}, ${entry.date} ${entry.slot}`, stamps);
  }
  const site = siteOf(cmd, body.id || body.destId);
  const key = String(site.id);
  if (action === 'update') {
    mustSupervise(cmd, 'change a site');
    const input = siteInput(cmd);
    if (liveSites(db).some(item => item.id !== key && normalizeAccess(item.name) === normalizeAccess(input.name))) refuse('A site with this name already exists.', 409);
    saveRow(db, 'destinations', key, { ...input, updatedBy: cmd.username, updatedDate: cmd.now });
    // The records of a site carry its name for the dashboards and reports.
    if (input.name !== site.name) for (const table of LINKED) db.run(`UPDATE "${table}" SET destName = ? WHERE destId = ?`, [String(input.name), key]);
    return done(key, `Site changed: ${input.name}`, [...stamps, ...LINKED]);
  }
  if (action === 'delete') {
    mustHead(cmd, 'delete a site');
    const used = LINKED.some(table => db.exec(`SELECT 1 FROM "${table}" WHERE destId = ? LIMIT 1`, [key]).length) || LINKED_KINDS.some(kind => destRecords(db, kind).some(item => item.destId === key));
    if (used) refuse('This site already has records, so it cannot be deleted.', 409);
    saveRow(db, 'destinations', key, { softDeleted: 1, updatedBy: cmd.username, updatedDate: cmd.now });
    return done(key, `Site deleted: ${site.name}`, stamps);
  }
  const stage = siteStage(key, tableRows(db, 'warnings'), cmd.today);
  if (action === 'limit' || action === 'close') {
    const text = textFields(body, { type: { label: 'type', options: WARNING_TYPES }, message: { label: 'message to visitors', limit: 500 } });
    const next = action === 'close' ? 'Close site' : 'Limited access';
    if (stage === (action === 'close' ? 'Closed' : 'Limited access')) refuse(`This site is already ${stage.toLowerCase()}.`, 409);
    if (stage === 'Closed') refuse('This site is closed. Reopen it first.', 409);
    addWarning(cmd, site, { type: text.type, action: next, message: text.message, from: cmd.today });
    return done(key, `${site.name}: ${next}, ${text.type}`, stamps);
  }
  if (action === 'reopen') {
    if (stage === 'Open') refuse('This site is already open.', 409);
    const reason = clean(body.reason, 1000) || refuse('Say why it is safe to open.');
    if (isHead(cmd)) {
      reopenNow(cmd, site, reason);
      return done(key, `${site.name} reopened: ${reason}`, stamps, { message: 'Site reopened' });
    }
    if (destRecords(db, 'reopen').some(item => item.destId === key && item.status === WAITING)) refuse('A request to reopen this site is already waiting.', 409);
    const id = nextDestNumber(db, destRecords(db, 'reopen').map(item => item.id), 'DRO-');
    saveDestRecord(db, 'reopen', id, { ...face(site), reason, status: WAITING, createdBy: cmd.username }, cmd.now);
    alertSeat(cmd, HEAD, 'Reopen site waiting for you', `${site.name}: ${reason}`);
    return done(id, `${site.name}: asked to reopen`, stamps, { message: `Sent to the ${HEAD}` });
  }
  if (action === 'count') {
    const [came, left] = [countField(body.in, 'number who came in', { optional: true, max: 100000 }), countField(body.out, 'number who left', { optional: true, max: 100000 })];
    if (!came && !left) refuse('Enter how many came in or left.');
    const date = dateField(body.date, 'day') || cmd.today;
    if (date > cmd.today) refuse('The day is in the future.');
    const day = destRecords(db, 'count').filter(item => item.destId === key && item.date === date);
    const inside = day.reduce((sum, item) => sum + num(item.in) - num(item.out), 0) + came - left;
    if (inside < 0) refuse('More people left than came in. Check the numbers.', 409);
    saveDestRecord(db, 'count', newId('DCNT'), { ...face(site), date, in: came, out: left, by: cmd.actorName, at: cmd.now }, cmd.now);
    return done(key, `${site.name}: ${came} in, ${left} out on ${date}`, stamps, { message: `Saved. ${inside} on site${date === cmd.today ? ' now' : ' at the end'}.` });
  }
  if (action === 'entry') {
    const text = textFields(body, { slot: { label: 'entry time' }, name: { label: 'visitor name' }, phone: { label: 'phone', optional: true, limit: 40 } });
    const date = dateField(body.date, 'day', true);
    if (date < cmd.today) refuse('The day has passed.');
    if (!slotsOf(site, cmd.settings).includes(text.slot)) refuse(num(site.slotPlaces) ? 'Choose one of the entry times of this site.' : 'This site has no timed entry. Add places per entry time to the site first.');
    if (stage === 'Closed' && date === cmd.today) refuse('This site is closed today.', 409);
    const people = countField(body.people, 'number of people', { max: 500 });
    const free = num(site.slotPlaces) - booked(destRecords(db, 'entry'), key, date, text.slot);
    if (people > free) refuse(free > 0 ? `Only ${free} places are left at ${text.slot}.` : `${text.slot} is full.`, 409);
    saveDestRecord(db, 'entry', newId('DENT'), { ...face(site), ...text, date, people, status: 'Booked', by: cmd.actorName }, cmd.now);
    return done(key, `${site.name}: ${people} booked for ${date} ${text.slot}`, stamps);
  }
  if (action === 'rating') {
    const text = textFields(body, { topic: { label: 'topic', options: RATING_TOPICS }, comment: { label: 'comment', optional: true, limit: 1000 } });
    const date = dateField(body.date, 'day') || cmd.today;
    if (date > cmd.today) refuse('The day is in the future.');
    saveDestRecord(db, 'rating', newId('DRAT'), { ...face(site), ...text, rating: countField(body.rating, 'mark from 1 to 5', { max: 5 }), date, by: cmd.actorName }, cmd.now);
    return done(key, `${site.name}: visitor opinion added`, stamps);
  }
  if (action === 'water') {
    const date = dateField(body.date, 'day') || cmd.today;
    if (date > cmd.today) refuse('The day is in the future.');
    const litres = amountField(body.litres, 'litres') || refuse('Enter the litres.');
    saveDestRecord(db, 'water', newId('DWAT'), { ...face(site), litres, date, by: cmd.actorName }, cmd.now);
    return done(key, `${site.name}: ${litres} litres of water`, stamps);
  }
  return unknown();
};

/* ── Rangers and patrols ───────────────────────────────────────────────── */

const SHIFTS = ['destination_assignments', 'destination_rangers', ...RECORDS];
const mine = (cmd: DestinationCommand, shift: Row) => { if (!isSupervisor(cmd) && !isActor(cmd, shift.rangerName)) refuse('Only the ranger or a supervisor can do this.', 403); };

/** Keeps the ranger's card in step with the HR record, so the dashboards find the person. */
function rangerCard(cmd: DestinationCommand, person: Row, patch: Row = {}) {
  const card = tableRows(cmd.db, 'destination_rangers').find(item => item.empId === person.id);
  saveRow(cmd.db, 'destination_rangers', card ? String(card.id) : newId('DRNG'), {
    empId: person.id, name: person.name, status: 'Active', ...patch, updatedDate: cmd.now, ...(card ? {} : { availability: person.onLeave ? 'On leave' : 'Off duty', createdBy: cmd.username, createdDate: cmd.now }),
  });
}

const rangers: Handler = cmd => {
  const { action, body, db } = cmd;
  const people = rangerRows(db, cmd.today);
  if (action === 'shift') {
    mustSupervise(cmd, 'plan shifts');
    const person = people.find(item => item.id === clean(body.rangerId, 140)) || refuse('Choose the ranger.');
    const site = siteOf(cmd);
    const text = textFields(body, { route: { label: 'patrol route', options: ROUTES, optional: true }, radio: { label: 'radio', optional: true, limit: 40 } });
    const plan = { scheduledDate: dateField(body.date, 'day', true), startTime: timeField(body.from, 'start time', true), endTime: timeField(body.to, 'end time', true) };
    if (plan.startTime === plan.endTime) refuse('The shift needs a start and an end.');
    const span = shiftSpan(plan);
    if (span.to < Date.parse(cmd.now)) refuse('This shift has already ended.');
    const others = tableRows(db, 'destination_assignments').filter(item => item.rangerId === person.id && ['Planned', 'Checked in', 'On patrol'].includes(String(item.status)));
    const clash = others.find(item => { const other = shiftSpan(item); return other.from < span.to && span.from < other.to; });
    if (clash) refuse(`${person.name} already has a shift at ${clash.destName}, ${clash.startTime} to ${clash.endTime}.`, 409);
    const away = approvedLeave(db, person, plan.scheduledDate, plan.scheduledDate)[0];
    if (away) refuse(`${person.name} is on leave from ${away.from} to ${away.to}.`, 409);
    const block = safetyBlock(db, person.id, plan.scheduledDate);
    if (block) refuse(block, 409);
    const key = newId('DSH');
    saveRow(db, 'destination_assignments', key, { ...face(site), rangerId: person.id, rangerName: person.name, type: 'Patrol', ...plan, route: text.route || ROUTES[0], radio: text.radio || person.radio || '', status: 'Planned', ...stamped(cmd) });
    rangerCard(cmd, person);
    alertPeople(cmd, [person.name], 'New shift', `${site.name}, ${plan.scheduledDate}, ${plan.startTime} to ${plan.endTime}`);
    const expired = String(person.certificationExpiry || '');
    return done(key, `${person.name}: ${site.name}, ${plan.scheduledDate} ${plan.startTime}–${plan.endTime}`, SHIFTS, expired && expired < plan.scheduledDate ? { message: `Shift saved. The first aid certificate of ${person.name} has expired.` } : {});
  }
  if (action === 'card') {
    mustSupervise(cmd, 'change a ranger card');
    const person = people.find(item => item.id === idOf(cmd)) || refuse('Ranger not found.', 404);
    rangerCard(cmd, person, { ...(person.certificateFrom ? {} : { certificationExpiry: dateField(body.certificationExpiry, 'first aid expiry date') }), radio: clean(body.radio, 40), phone: clean(body.phone, 40) });
    return done(String(person.id), `Ranger card: ${person.name}`, SHIFTS);
  }
  if (action === 'message') {
    mustSupervise(cmd, 'write to all rangers');
    const text = clean(body.text, 500) || refuse('Write the message.');
    const before = cmd.alerts.length;
    alertPeople(cmd, people.map(item => item.name), 'Message to rangers', text);
    const count = cmd.alerts[before]?.users.length || 0;
    if (!count) refuse('No ranger has an ERP account to receive this.', 409);
    return done('rangers', `Message to ${count} ranger(s): ${text}`, RECORDS, { message: `Sent to ${count} ranger(s) in the ERP` });
  }
  if (action === 'observation') {
    const site = siteOf(cmd);
    const text = textFields(body, { type: { label: 'type', options: OBSERVATIONS }, note: { label: 'what you saw', limit: 1000 }, place: { label: 'place', optional: true } });
    const key = newId('DOBS');
    saveDestRecord(db, 'observation', key, { ...face(site), ...text, by: cmd.actorName, at: cmd.now }, cmd.now);
    saveDestFiles(cmd, body.files, key);
    if (text.type === 'Hazard') alertSeat(cmd, SUPERVISOR, `Hazard at ${site.name}`, text.note);
    return done(key, `${site.name}: ${text.type}, ${text.note}`, SHIFTS);
  }
  const shift = row(cmd, 'destination_assignments', idOf(cmd), 'Shift');
  const key = String(shift.id);
  const save = (patch: Row) => saveRow(db, 'destination_assignments', key, { ...patch, updatedDate: cmd.now });
  if (action === 'cancel') {
    mustSupervise(cmd, 'cancel a shift');
    if (shift.status !== 'Planned') refuse('Only a planned shift can be cancelled.', 409);
    save({ status: 'Cancelled' });
    alertPeople(cmd, [shift.rangerName], 'Shift cancelled', `${shift.destName}, ${shift.scheduledDate}, ${shift.startTime}`);
    return done(key, `${shift.rangerName}: shift cancelled`, SHIFTS);
  }
  if (action === 'send') {
    mustSupervise(cmd, 'send a ranger');
    const near = nearestShift(tableRows(db, 'destination_assignments'), liveSites(db), shift.destId, shift.rangerId) || refuse('No other ranger is on duty now.', 409);
    alertPeople(cmd, [near.rangerName], 'Please go and check', `${shift.rangerName} at ${shift.destName} has given no sign.`);
    return done(key, `${near.rangerName} sent to check on ${shift.rangerName}`, SHIFTS, { message: `${near.rangerName} was told in the ERP. Call too, because the ERP cannot ring a phone.` });
  }
  mine(cmd, shift);
  if (action === 'checkin') {
    if (shift.status !== 'Planned') refuse('This shift has already started.', 409);
    const { from, to } = shiftSpan(shift);
    const at = Date.parse(cmd.now);
    if (at < from - 3600000) refuse('Check in opens one hour before the shift.', 409);
    if (at > to) refuse('This shift has already ended.', 409);
    if (tableRows(db, 'destination_assignments').some(item => item.rangerId === shift.rangerId && shiftActive(item))) refuse('Check out of the other shift first.', 409);
    save({ status: 'Checked in', checkedInAt: cmd.now, lastSeen: cmd.now });
    return done(key, `${shift.rangerName} checked in at ${shift.destName}`, SHIFTS);
  }
  if (action === 'safe' && shift.status === 'Planned') {
    mustSupervise(cmd, 'mark a ranger safe');
    save({ status: 'Checked in', checkedInAt: cmd.now, lastSeen: cmd.now });
    return done(key, `${shift.rangerName} is safe and checked in`, SHIFTS);
  }
  if (!shiftActive(shift)) refuse('This ranger is not checked in.', 409);
  if (action === 'ok' || action === 'safe') {
    save({ lastSeen: cmd.now });
    return done(key, action === 'ok' ? `${shift.rangerName}: I am OK` : `${shift.rangerName} marked safe`, SHIFTS);
  }
  if (action === 'scan') {
    const wanted = checkpointsOf(liveSites(db).find(site => site.id === shift.destId), shift.route);
    const point = clean(body.point, 120) || refuse('Scan or choose the checkpoint.');
    const found = wanted.find(item => normalizeAccess(item) === normalizeAccess(point)) || refuse(`"${point}" is not a checkpoint of this route.`);
    if (destRecords(db, 'scan').some(item => item.shiftId === key && item.point === found)) refuse(`${found} is already scanned on this shift.`, 409);
    saveDestRecord(db, 'scan', newId('DSCN'), { shiftId: key, ...face({ id: shift.destId, name: shift.destName }), rangerName: shift.rangerName, point: found, at: cmd.now, by: cmd.actorName }, cmd.now);
    save({ status: 'On patrol', lastSeen: cmd.now });
    return done(key, `${shift.rangerName}: ${found}`, SHIFTS);
  }
  if (action === 'checkout') {
    const hours = overtimeOf(shift, cmd.now);
    save({ status: 'Checked out', checkedOutAt: cmd.now, completionTime: cmd.now, labourHours: Math.round((Date.parse(cmd.now) - Date.parse(String(shift.checkedInAt))) / 360000) / 10 });
    if (hours) {
      const id = nextDestNumber(db, destRecords(db, 'overtime').map(item => item.id), 'DOT-');
      saveDestRecord(db, 'overtime', id, { shiftId: key, ...face({ id: shift.destId, name: shift.destName }), rangerName: shift.rangerName, date: shift.scheduledDate, hours, status: WAITING, createdBy: shift.rangerName }, cmd.now);
      alertSeat(cmd, HEAD, 'Overtime waiting for you', `${shift.rangerName}, ${hours} hours at ${shift.destName}`);
    }
    return done(key, `${shift.rangerName} checked out${hours ? ` · ${hours} overtime hours sent for approval` : ''}`, SHIFTS);
  }
  return unknown();
};

const overtime: Handler = cmd => {
  if (!DECIDE.includes(cmd.action)) return unknown();
  const item = record(cmd, 'overtime', idOf(cmd), 'Overtime');
  if (item.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const amount = cmd.action === 'approve' ? amountField(cmd.body.amount, 'cost', { optional: true }) : 0;
  const { decision, reason, text } = decide(cmd, HEAD, item, 'Overtime', `${item.rangerName}, ${item.hours} hours`, [item.rangerName], { amount });
  if (amount) {
    const line = lineOf(linesNow(cmd.db, cmd.today), LINES[1], item.destId);
    if (!line || line.free < amount) refuse(`The ${LINES[1]} line has ${aed(Math.max(0, line?.free || 0))} left. Ask for a budget change first, or approve the hours without a cost.`, 409);
    saveRow(cmd.db, 'destination_costs', newId('DCST'), { destId: item.destId, destName: item.destName, category: LINES[1], description: `Overtime ${item.id}: ${item.rangerName}, ${item.hours} hours`, amount, date: cmd.today, approvedBy: cmd.actorName, approvedDate: cmd.today, ...stamped(cmd) });
  }
  saveDestRecord(cmd.db, 'overtime', String(item.id), { status: decision, amount, decidedAt: cmd.now, decisionReason: reason }, cmd.now);
  return done(String(item.id), `${item.rangerName}: ${text}`, [...RECORDS, 'destination_costs']);
};

/* ── Works and contractors ─────────────────────────────────────────────── */

const WORK_FIELDS: Record<string, FieldRule> = { job: { label: 'job', limit: 200 }, type: { label: 'type', options: WORK_TYPES }, contractor: { label: 'contractor', optional: true }, details: { label: 'details', limit: 3000 } };
const contractorNames = (cmd: DestinationCommand) => [IN_HOUSE, ...destRecords(cmd.db, 'contractor').map(item => String(item.name))];
const checkContractor = (cmd: DestinationCommand, name: string) => !name || contractorNames(cmd).includes(name) ? name : refuse('Choose a contractor from the list. Add new ones with Contractors.');

/** A new work request. `quiet` leaves the alert to the caller (an inspection sends one for all its findings). */
function addWork(cmd: DestinationCommand, site: Row, input: Row, quiet = false) {
  const key = newId('DWO');
  saveRow(cmd.db, 'destination_work_orders', key, {
    ...face(site), line: lineFor(site), priority: input.closesSite ? 'High' : 'Medium', estimatedCost: 0, approvedCost: 0, actualCost: 0, softDeleted: 0, ...input, status: 'Requested', ...stamped(cmd),
  });
  if (!quiet) alertSeat(cmd, HEAD, 'Work waiting for you', `${site.name}: ${input.scopeOfWork}`);
  return key;
}
function workInput(cmd: DestinationCommand): Row {
  const text = textFields(cmd.body, WORK_FIELDS);
  return {
    scopeOfWork: text.job, maintenanceType: text.type, assignedTo: checkContractor(cmd, text.contractor), technicalNotes: text.details, scheduledEnd: dateField(cmd.body.due, 'due date', true),
    estimatedCost: amountField(cmd.body.cost, 'estimated cost', { optional: true }), closesSite: yes(cmd.body.closesSite),
  };
}
/** Closes the inspection behind a work once its last action is checked. */
function closeActions(cmd: DestinationCommand, inspectionId: unknown) {
  if (!inspectionId) return;
  const inspection = queryById(cmd.db, 'inspections', String(inspectionId));
  if (!inspection || !['Actions needed', 'Failed'].includes(String(inspection.status))) return;
  const left = workRows(cmd.db).some(item => item.inspectionId === inspectionId && !['Checked', 'Rejected', 'Cancelled'].includes(String(item.status)));
  if (!left) saveRow(cmd.db, 'inspections', String(inspectionId), { status: 'Actions closed', actionsClosedAt: cmd.now, updatedDate: cmd.now });
}
const WORKS = ['destination_work_orders', 'warnings', 'inspections', 'destination_facilities', ...RECORDS];

const maintenance: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'contractor') {
    mustSupervise(cmd, 'add a contractor');
    const text = textFields(body, { name: { label: 'contractor' }, service: { label: 'service', limit: 200 }, phone: { label: 'phone', optional: true, limit: 40 }, email: { label: 'email', optional: true, limit: 200 } });
    const existing = destRecords(db, 'contractor').find(item => normalizeAccess(item.name) === normalizeAccess(text.name));
    const id = existing ? String(existing.id) : newId('DCON');
    saveDestRecord(db, 'contractor', id, { ...text, name: existing?.name || text.name, endsOn: dateField(body.endsOn, 'contract end date'), createdBy: existing?.createdBy || cmd.username }, cmd.now);
    return done(id, `Contractor: ${text.name}`, RECORDS);
  }
  if (action === 'contractor-remove') {
    mustSupervise(cmd, 'remove a contractor');
    const item = record(cmd, 'contractor', idOf(cmd), 'Contractor');
    if (workRows(db).some(work => work.assignedTo === item.name && workOpen(work))) refuse('This contractor still has open jobs.', 409);
    removeRow(cmd, 'destination_records', String(item.id));
    return done(String(item.id), `Contractor removed: ${item.name}`, RECORDS);
  }
  if (action === 'create') {
    const site = siteOf(cmd);
    const input = workInput(cmd);
    if (String(input.scheduledEnd) < cmd.today) refuse('The due date has passed.');
    const itemId = clean(body.itemId, 140);
    const key = addWork(cmd, site, itemId ? { ...input, facilityId: String(row(cmd, 'destination_facilities', itemId, 'Item').id) } : input);
    saveDestFiles(cmd, body.files, key);
    return done(key, `${site.name}: ${input.scopeOfWork}`, WORKS);
  }
  const key = idOf(cmd);
  const work = workRows(db).find(item => item.id === key) || refuse('Job not found.', 404);
  const status = String(work.status);
  const title = `${work.destName}: ${work.scopeOfWork}`;
  const save = (patch: Row) => saveRow(db, 'destination_work_orders', key, { ...patch, updatedDate: cmd.now, updatedBy: cmd.username });
  if (action === 'update') {
    mayChange(cmd, work);
    if (!['Requested', 'Returned'].includes(status)) refuse('Only a job that is not approved yet can be changed.', 409);
    const input = workInput(cmd);
    save({ ...input, status: 'Requested', decisionReason: '' });
    saveDestFiles(cmd, body.files, key);
    if (status === 'Returned') alertSeat(cmd, HEAD, 'Work waiting for you', title);
    return done(key, `${input.scopeOfWork}${status === 'Returned' ? ' · sent again' : ''}`, WORKS);
  }
  if (action === 'delete') {
    mayChange(cmd, work);
    if (!['Requested', 'Returned', 'Rejected'].includes(status)) refuse('An approved job cannot be deleted.', 409);
    save({ softDeleted: 1, status: 'Cancelled' });
    closeActions(cmd, work.inspectionId);
    return done(key, `Deleted: ${title}`, WORKS);
  }
  if (DECIDE.includes(action)) {
    if (status !== 'Requested') refuse('This job is no longer waiting for approval.', 409);
    const cost = action === 'approve' && String(body.cost ?? '').trim() ? amountField(body.cost, 'cost') : num(work.estimatedCost);
    const { decision, reason, text } = decide(cmd, HEAD, work, 'Work', title, [work.createdBy], { amount: cost });
    if (decision === 'Approved') {
      const line = lineOf(linesNow(db, cmd.today), String(work.line), work.destId);
      if (cost && !urgentWork(work) && (!line || line.free < cost)) refuse(`The ${work.line} line has ${aed(Math.max(0, line?.free || 0))} left and this job costs ${aed(cost)}. Ask for a budget change first.`, 409);
      save({ status: 'Approved', approvedCost: cost, approvedAt: cmd.now, supervisorApproval: cmd.actorName, decisionReason: '' });
      if (work.closesSite === true && siteStage(work.destId, tableRows(db, 'warnings'), cmd.today) !== 'Closed') addWarning(cmd, siteOf(cmd, work.destId), { type: 'Repair', action: 'Close site', message: `Closed for work: ${work.scopeOfWork}`, from: cmd.today, ref: key });
    } else {
      save({ status: decision, decisionReason: reason });
      closeActions(cmd, work.inspectionId);
    }
    return done(key, `${title} · ${text}${cost && decision === 'Approved' ? ` · ${aed(cost)}` : ''}`, WORKS);
  }
  if (action === 'assign') {
    mustSupervise(cmd, 'assign a contractor');
    if (!workOpen(work)) refuse('This job is not open.', 409);
    if (work.purchaseId) refuse('This job is already with Finance for its LPO.', 409);
    const name = checkContractor(cmd, clean(body.contractor, 300) || refuse('Choose the contractor.'));
    save({ assignedTo: name });
    return done(key, `${title} · ${name}`, WORKS);
  }
  if (action === 'lpo') {
    mustSupervise(cmd, 'send a job to Finance');
    if (!workRunning(work)) refuse('Only an approved job can go to Finance.', 409);
    if (work.purchaseId) refuse('This job was already sent to Finance.', 409);
    if (!work.assignedTo || work.assignedTo === IN_HOUSE) refuse('Assign a contractor first. In-house work needs no LPO.', 409);
    if (!num(work.approvedCost)) refuse('This job has no approved cost.', 409);
    save({ purchaseId: sendToFinance(cmd, { name: `${work.assignedTo}: ${work.scopeOfWork}`, description: String(work.technicalNotes || work.scopeOfWork), amount: num(work.approvedCost), note: `Destinations job ${work.workOrderNo || key}, approved by ${work.supervisorApproval}` }) });
    return done(key, `${title} · sent to Finance for the LPO`, [...WORKS, 'purchase_requests']);
  }
  mayChange(cmd, work, work.assignedTo);
  if (action === 'start' || action === 'wait') {
    const next = action === 'wait' ? 'Waiting materials' : 'In progress';
    if (!workRunning(work) || status === next || (action === 'wait' && status !== 'In progress')) refuse(`This job cannot move to ${next} now.`, 409);
    save({ status: next, ...(work.actualStart ? {} : { actualStart: cmd.today }) });
    return done(key, `${title} · ${next}`, WORKS);
  }
  if (action === 'complete') {
    if (!workRunning(work)) refuse('Only an approved job can be completed.', 409);
    const cost = String(body.cost ?? '').trim() ? amountField(body.cost, 'final cost') : num(work.approvedCost);
    if (cost > num(work.approvedCost) && !isHead(cmd)) refuse(`The approved cost is ${aed(work.approvedCost)}. A higher cost needs the ${HEAD}.`, 403);
    const actualEnd = dateField(body.date, 'day') || cmd.today;
    if (actualEnd > cmd.today) refuse('The day is in the future.');
    save({ status: 'Completed', actualCost: cost, actualEnd, completionReport: clean(body.note, 2000) });
    saveDestFiles(cmd, body.files, key);
    alertSeat(cmd, SUPERVISOR, 'Work to check', title);
    return done(key, `${title} · completed · ${aed(cost)}`, WORKS);
  }
  if (action === 'check') {
    mustSupervise(cmd, 'check finished work');
    if (status !== 'Completed') refuse('This job is not completed.', 409);
    save({ status: 'Checked', checkedAt: cmd.now, checkedBy: cmd.actorName });
    if (work.facilityId && queryById(db, 'destination_facilities', String(work.facilityId))) saveRow(db, 'destination_facilities', String(work.facilityId), { status: 'Working', condition: 'Good', problem: '', updatedDate: cmd.now });
    closeActions(cmd, work.inspectionId);
    return done(key, `${title} · checked`, WORKS);
  }
  return unknown();
};

/** A purchase request in Finance: Finance orders it, pays it, and the paid invoice comes back to the budget line. */
function sendToFinance(cmd: DestinationCommand, input: { name: string; description: string; amount: number; note: string; quantity?: number }): string {
  const id = 'PR-' + randomUUID();
  const purchase: PurchaseRequest = {
    id, itemName: input.name.slice(0, 300), description: input.description, quantity: input.quantity || 1, estimatedCost: Math.round(input.amount / (input.quantity || 1) * 100) / 100, totalCost: input.amount,
    department: DEPARTMENT, priority: 'Medium', status: 'Pending Manager Approval', requestedBy: cmd.actorName, requestedDate: cmd.today, approvedBy: '', approvedDate: '', attachments: [], notes: input.note,
  };
  putRow(cmd.db, 'purchase_requests', purchaseCodec.toRow(purchase) as Row);
  return id;
}

/* ── Inspections ───────────────────────────────────────────────────────── */

const checklistOf = (cmd: DestinationCommand, name: string) => (destRecords(cmd.db, 'checklist').find(item => item.id === `DCHK-${name}`)?.items as string[] | undefined) || CHECKLISTS[name];

const inspections: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['inspections', ...WORKS];
  if (action === 'checklist') {
    mustSupervise(cmd, 'change a checklist');
    const { name } = textFields(body, { name: { label: 'checklist', options: Object.keys(CHECKLISTS) } });
    const items = [...new Set(clean(body.items, 6000).split('\n').map(item => item.trim().slice(0, 200)).filter(Boolean))].slice(0, 40);
    if (items.length < 2) refuse('Write at least two checks, one per line.');
    saveDestRecord(db, 'checklist', `DCHK-${name}`, { name, items, changedBy: cmd.actorName, changedAt: cmd.now }, cmd.now);
    return done(`DCHK-${name}`, `Checklist ${name}: ${items.length} checks`, RECORDS);
  }
  if (action === 'create') {
    const site = siteOf(cmd);
    const text = textFields(body, { checklist: { label: 'checklist', options: Object.keys(CHECKLISTS) }, inspector: { label: 'inspector' }, findings: { label: 'findings', optional: true, limit: 2000 } });
    const date = dateField(body.date, 'day', true);
    if (date < cmd.today) refuse('The day has passed.');
    const key = newId('DINS');
    const now = date === cmd.today && isActor(cmd, text.inspector);
    saveRow(db, 'inspections', key, {
      ...face(site), inspectionType: text.checklist, inspector: text.inspector, inspectionDate: date, nextInspectionDate: date, items: checklistOf(cmd, text.checklist).map(item => ({ text: item })), observations: text.findings,
      result: '', severity: '', status: now ? 'In progress' : 'Scheduled', ...stamped(cmd),
    });
    saveDestFiles(cmd, body.files, key);
    alertPeople(cmd, [text.inspector], 'Inspection for you', `${site.name}, ${text.checklist}, ${date}`);
    return done(key, `${site.name}: ${text.checklist}, ${date}`, stamps, { message: now ? 'Checklist started' : 'Inspection scheduled' });
  }
  const key = idOf(cmd);
  const inspection = row(cmd, 'inspections', key, 'Inspection');
  const save = (patch: Row) => saveRow(db, 'inspections', key, { ...patch, updatedDate: cmd.now });
  const title = `${inspection.destName}: ${inspection.inspectionType}`;
  mayChange(cmd, inspection, inspection.inspector);
  if (!inspectionOpen(inspection)) refuse('This inspection is already finished.', 409);
  if (action === 'delete') {
    removeRow(cmd, 'inspections', key);
    return done(key, `Deleted: ${title}`, stamps);
  }
  if (action === 'move') {
    const date = dateField(body.date, 'day', true);
    if (date < cmd.today) refuse('The day has passed.');
    const inspector = clean(body.inspector, 200) || String(inspection.inspector);
    save({ inspectionDate: date, nextInspectionDate: date, inspector });
    return done(key, `${title} · ${date}, ${inspector}`, stamps);
  }
  if (action === 'answer') {
    const answers = Array.isArray(body.answers) ? body.answers as Row[] : refuse('Answer the checks.');
    const items = checkItems(inspection).map((item, index): CheckItem => {
      const answer = clean(answers[index]?.answer, 40);
      if (answer && !ANSWERS.includes(answer)) refuse('Choose a valid answer.');
      return { text: item.text, answer, note: clean(answers[index]?.note, 300) };
    });
    save({ items, status: 'In progress', observations: clean(body.findings, 2000) || inspection.observations || '' });
    saveDestFiles(cmd, body.files, key);
    return done(key, `${title} · ${items.filter(item => item.answer).length} of ${items.length} answered`, stamps);
  }
  if (!['pass', 'actions', 'fail'].includes(action)) return unknown();
  if (!answered(inspection)) refuse('Answer every check first.', 409);
  saveDestFiles(cmd, body.files, key);
  if (!hasDestFiles(db, key)) refuse('Add at least one photo first.', 409);
  const found = findingsOf(inspection);
  const site = siteOf(cmd, inspection.destId);
  const score = scoreOf(checkItems(inspection));
  if (action === 'pass' && found.length) refuse('Some checks need work. Use Raise actions or Fail and close site.', 409);
  if (action === 'actions' && !found.length) refuse('No check needs work. Use Pass.', 409);
  if (action === 'fail' && !found.some(item => item.answer === 'Failed')) refuse('No check failed. Use Pass or Raise actions.', 409);
  if (action !== 'pass') {
    const due = dateField(body.due, 'due date') || new Date(Date.parse(cmd.today) + 7 * 86400000).toISOString().slice(0, 10);
    if (due < cmd.today) refuse('The due date has passed.');
    for (const item of found) addWork(cmd, site, { scopeOfWork: `Fix: ${item.text}`, maintenanceType: 'Repair', assignedTo: '', technicalNotes: [`From inspection ${inspection.inspectionNo || key}`, item.answer, item.note || inspection.observations].filter(Boolean).join(' · '), scheduledEnd: due, closesSite: action === 'fail' && item.answer === 'Failed', inspectionId: key }, true);
    alertSeat(cmd, HEAD, 'Work waiting for you', `${site.name}: ${found.length} job(s) from an inspection`);
  }
  const status = action === 'pass' ? 'Passed' : action === 'actions' ? 'Actions needed' : 'Failed';
  save({ status, result: action === 'pass' ? 'Pass' : action === 'fail' ? 'Fail' : 'Actions needed', severity: action === 'fail' ? 'High' : '', score, finishedAt: cmd.now, nextInspectionDate: '', signoff: cmd.actorName });
  saveRow(db, 'destinations', String(site.id), { lastInspection: cmd.today, lastScore: score, condition: score >= 90 ? 'Good' : score >= 70 ? 'Fair' : 'Poor' });
  if (action === 'fail' && siteStage(site.id, tableRows(db, 'warnings'), cmd.today) !== 'Closed') addWarning(cmd, site, { type: 'Repair', action: 'Close site', message: `Closed after a failed safety inspection: ${found.filter(item => item.answer === 'Failed').map(item => item.text).join(', ')}`.slice(0, 500), from: cmd.today, ref: key });
  return done(key, `${title} · ${status}, ${score}%${action === 'pass' ? '' : ` · ${found.length} job(s) opened`}`, ['destinations', ...stamps]);
};

/* ── Incidents ─────────────────────────────────────────────────────────── */

const ruleTarget = (cmd: DestinationCommand, rule: string) => String(destRecords(cmd.db, 'alert-rules')[0]?.[rule] || (rule === 'Any incident' ? ALERT_TO[0] : ALERT_TO[1]));

const incidents: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['incidents'];
  if (action === 'rules') {
    mustHead(cmd, 'change the alert rules');
    const next = Object.fromEntries(ALERT_RULES.map(rule => [rule, textFields(body, { [rule]: { label: `people for ${rule}`, options: ALERT_TO } })[rule]]));
    saveDestRecord(db, 'alert-rules', 'alert-rules', next, cmd.now);
    return done('alert-rules', ALERT_RULES.map(rule => `${rule}: ${next[rule]}`).join(', '), RECORDS);
  }
  const fields: Record<string, FieldRule> = { type: { label: 'type', options: INCIDENT_TYPES }, severity: { label: 'severity', options: SEVERITIES }, description: { label: 'what happened', limit: 4000 }, people: { label: 'people involved', optional: true, limit: 1000 }, location: { label: 'place', optional: true } };
  if (action === 'create') {
    const site = siteOf(cmd);
    const text = textFields(body, fields);
    const key = newId('DINC');
    saveRow(db, 'incidents', key, { ...face(site), ...text, dateTime: momentField(cmd, body.date, body.time, 'incident'), reportedBy: cmd.actorName, status: 'Reported', ...stamped(cmd) });
    saveDestFiles(cmd, body.files, key);
    const rules = ALERT_RULES.filter(rule => rule === 'Any incident' || (rule === 'High severity' ? text.severity === 'High' : rule === text.type));
    const targets = rules.map(rule => ruleTarget(cmd, rule));
    const users = new Set(seatHolders(cmd.accounts, SUPERVISOR, [cmd.username]).map(user => user.username));
    if (targets.includes(ALERT_TO[1]) || targets.includes(ALERT_TO[2])) for (const user of seatHolders(cmd.accounts, MAIN, [cmd.username])) users.add(user.username);
    if (targets.includes(ALERT_TO[2])) for (const user of cmd.accounts) if (['destination', 'destination admin', 'rangers'].includes(normalizeAccess(user.dept)) && user.username !== cmd.username) users.add(user.username);
    cmd.alerts.push({ users: [...users], title: `${text.severity} incident at ${site.name}`, message: `${text.type}: ${text.description}`.slice(0, 400) });
    return done(key, `${site.name}: ${text.type}, ${text.severity}`, stamps, { message: users.size ? `Reported. ${users.size} person(s) told in the ERP.` : 'Reported' });
  }
  const key = idOf(cmd);
  const incident = row(cmd, 'incidents', key, 'Incident');
  const save = (patch: Row) => saveRow(db, 'incidents', key, { ...patch, updatedDate: cmd.now });
  const title = `${incident.destName}: ${incident.type}`;
  if (!incidentOpen(incident)) refuse('This incident is closed.', 409);
  if (action === 'update') {
    mayChange(cmd, incident);
    save(textFields(body, fields));
    saveDestFiles(cmd, body.files, key);
    return done(key, `${title} changed`, stamps);
  }
  if (action === 'respond') {
    const who = clean(body.ranger, 200) || refuse('Choose who goes.');
    save({ status: 'Responding', responder: who, respondedAt: incident.respondedAt || cmd.now });
    alertPeople(cmd, [who], `Go to ${incident.destName}`, `${incident.type}, ${incident.severity}: ${incident.description}`.slice(0, 400));
    return done(key, `${title} · ${who} sent`, stamps, { message: `${who} was told in the ERP. Call too, because the ERP cannot ring a phone.` });
  }
  if (action === 'ambulance') {
    save({ ambulanceAt: cmd.now, ambulanceBy: cmd.actorName, ...(incident.status === 'Reported' ? { status: 'Responding' } : {}) });
    return done(key, `${title} · ambulance called`, stamps);
  }
  if (action === 'investigate') {
    if (incident.status === 'Investigating') refuse('This incident is already being investigated.', 409);
    save({ status: 'Investigating', ...(incident.respondedAt ? {} : { respondedAt: cmd.now }) });
    return done(key, `${title} · investigating`, stamps);
  }
  if (action === 'close') {
    mustSupervise(cmd, 'close an incident');
    const text = textFields(body, { cause: { label: 'cause', limit: 2000 }, prevention: { label: 'what stops it happening again', limit: 2000 } });
    save({ status: 'Closed', investigationFindings: text.cause, preventiveActions: text.prevention, closedAt: cmd.now, closedBy: cmd.actorName, closureApproval: cmd.actorName });
    return done(key, `${title} · closed`, stamps);
  }
  return unknown();
};

/* ── Fines ─────────────────────────────────────────────────────────────── */

const fines: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['fines', ...RECORDS];
  const input = () => {
    const text = textFields(body, { offence: { label: 'offence', options: OFFENCES }, offender: { label: 'offender name' }, idNo: { label: 'Emirates ID or vehicle plate', limit: 60 }, phone: { label: 'phone', optional: true, limit: 40 }, note: { label: 'note', optional: true, limit: 2000 } });
    return { text, amount: amountField(body.amount, 'amount', { max: 1e6 }) || refuse('Enter the amount.') };
  };
  if (action === 'create') {
    const site = siteOf(cmd);
    const { text, amount } = input();
    const incident = clean(body.incidentId, 140) ? row(cmd, 'incidents', clean(body.incidentId, 140), 'Incident') : null;
    const { id: key, confirmers } = writeFine(cmd, { site: { destId: String(site.id), destName: String(site.name) }, ...text, amount, files: body.files, more: { incidentId: incident?.id || '' } });
    if (confirmers.length) alertSeat(cmd, SUPERVISOR, 'Fine waiting for you', `${site.name}: ${text.offence}, ${aed(amount)}`);
    return done(key, `${site.name}: ${text.offence}, ${aed(amount)}`, stamps);
  }
  const key = idOf(cmd);
  const fine = row(cmd, 'fines', key, 'Fine');
  const status = String(fine.status);
  const title = `${refOf(cmd, 'fines', key, 'fineNo')} ${fine.violationCategory}`;
  const save = (patch: Row) => saveRow(db, 'fines', key, { ...patch, updatedDate: cmd.now });
  /** An invoice for the old amount must go first, or the offender would owe two different sums. */
  const mustBeFree = () => { const invoice = fineInvoice(db, fine); if (invoice) refuse(`Finance must first ${invoice.status === 'Paid' ? 'refund' : 'cancel'} invoice ${invoice.invoiceNo} for this fine.`, 409); };
  if (action === 'update') {
    mayChange(cmd, fine, fine.issuingOfficer);
    if (status !== 'Issued') refuse('Only a fine that is not confirmed yet can be changed.', 409);
    const { text, amount } = input();
    save({ violationCategory: text.offence, offender: text.offender, resolutionDetails: text.note, amount, returnReason: '' });
    // A masked number that comes back unchanged is not a new number.
    const stored = destRecords(db, 'offender').find(item => item.id === key);
    saveDestRecord(db, 'offender', key, { idNo: text.idNo.startsWith('•') ? stored?.idNo : text.idNo, phone: text.phone || stored?.phone || '' }, cmd.now);
    saveDestFiles(cmd, body.files, key);
    if (fine.returnReason) alertSeat(cmd, SUPERVISOR, 'Fine waiting for you', title);
    return done(key, `${title} changed`, stamps);
  }
  if (DECIDE.includes(action) && status === 'Appealed') {
    if (action === 'return') refuse('An appeal is accepted or rejected.', 409);
    const result = action === 'reject' ? APPEAL_RESULTS[0] : textFields(body, { result: { label: 'result', options: APPEAL_RESULTS.slice(1) } }).result;
    const amount = result === APPEAL_RESULTS[2] ? amountField(body.amount, 'new amount') : num(fine.amount);
    if (result === APPEAL_RESULTS[2] && (!amount || amount >= num(fine.amount))) refuse(`The new amount must be lower than ${aed(fine.amount)}.`);
    if (result !== APPEAL_RESULTS[0]) mustBeFree();
    const { reason } = decide(cmd, HEAD, fine, 'Appeal', `${title}, ${fine.offender}`, [fine.issuingOfficer, fine.confirmedBy]);
    save({ status: result === APPEAL_RESULTS[1] ? 'Cancelled' : 'Confirmed', appealStatus: result, amount, originalAmount: fine.originalAmount || fine.amount, appealDecidedAt: cmd.now, appealDecisionReason: reason, ...(result === APPEAL_RESULTS[1] ? { cancelReason: 'Appeal accepted' } : {}) });
    return done(key, `${title} · appeal: ${result}${reason ? `, ${reason}` : ''}`, stamps);
  }
  if (DECIDE.includes(action)) {
    if (status !== 'Issued') refuse('This fine is not waiting for confirmation.', 409);
    if (fine.returnReason) refuse('This fine was sent back and is being corrected.', 409);
    if (action === 'approve' && !hasDestFiles(db, key)) refuse('This fine has no photo.', 409);
    const { decision, reason, text } = decide(cmd, SUPERVISOR, fine, 'Fine', `${title}, ${fine.offender}`, [fine.issuingOfficer]);
    save(decision === 'Approved' ? { status: 'Confirmed', confirmedAt: cmd.today, confirmedBy: cmd.actorName } : decision === 'Returned' ? { returnReason: reason } : { status: 'Cancelled', cancelReason: reason });
    return done(key, `${title} · ${text}`, stamps);
  }
  if (action === 'cancel') {
    mustSupervise(cmd, 'cancel a fine');
    if (status !== 'Confirmed') refuse('Only an unpaid, confirmed fine can be cancelled here.', 409);
    refuseOwnDecision(cmd, [fine.issuingOfficer]);
    mustBeFree();
    const reason = reasonOf(cmd);
    save({ status: 'Cancelled', cancelReason: reason });
    return done(key, `${title} · cancelled: ${reason}`, stamps);
  }
  if (action === 'pay') {
    mustSupervise(cmd, 'record a payment');
    if (status !== 'Confirmed') refuse(status === 'Paid' ? 'This fine is already paid.' : 'Only a confirmed fine can be paid.', 409);
    if (fineInvoice(db, fine)) refuse('Finance collects this fine with an invoice. It becomes Paid when Finance records the receipt.', 409);
    const text = textFields(body, { receiptNo: { label: 'receipt number', limit: 80 } });
    const paymentDate = dateField(body.date, 'payment date') || cmd.today;
    if (paymentDate > cmd.today) refuse('The payment date is in the future.');
    save({ status: 'Paid', paymentStatus: 'Paid', paidAmount: num(fine.amount), paymentDate, receiptNo: text.receiptNo });
    return done(key, `${title} · ${aed(fine.amount)} paid, receipt ${text.receiptNo}`, stamps);
  }
  if (action === 'appeal') {
    if (!canAppeal(fine, cmd.today)) refuse(status === 'Confirmed' && !fine.appealedAt ? `An appeal is possible for ${APPEAL_DAYS} days after confirmation.` : 'This fine cannot be appealed.', 409);
    const reason = reasonOf(cmd);
    save({ status: 'Appealed', appealStatus: 'Open', appealedAt: cmd.now, appealReason: reason });
    alertSeat(cmd, HEAD, 'Appeal waiting for you', `${title}: ${reason}`);
    return done(key, `${title} · appealed: ${reason}`, stamps);
  }
  return unknown();
};

/* ── Facilities, stock and orders ──────────────────────────────────────── */

const facilities: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['destination_facilities', ...RECORDS, 'purchase_requests'];
  const input = (): Row => {
    const text = textFields(body, { name: { label: 'item', limit: 200 }, kind: { label: 'kind', options: KINDS }, notes: { label: 'notes', optional: true, limit: 2000 } });
    return { name: text.name, type: text.kind, description: text.notes, quantity: countField(body.quantity, 'quantity', { optional: text.kind === 'Stock', min: 0 }), reorder: text.kind === 'Stock' ? countField(body.reorder, 'reorder level', { optional: true, min: 0 }) : 0, nextService: dateField(body.nextCheck, 'next check') };
  };
  if (action === 'create') {
    const site = siteOf(cmd);
    const item = input();
    if (tableRows(db, 'destination_facilities').some(other => other.destId === site.id && normalizeAccess(other.name) === normalizeAccess(item.name))) refuse('This item is already on the list of this site.', 409);
    const key = newId('DFAC');
    saveRow(db, 'destination_facilities', key, { ...face(site), ...item, status: item.type === 'Stock' ? 'In stock' : 'Working', condition: 'Good', ...stamped(cmd) });
    return done(key, `${site.name}: ${item.name}`, stamps);
  }
  if (action === 'order') {
    const item = row(cmd, 'destination_facilities', clean(body.itemId, 140) || refuse('Choose the item.'), 'Item');
    if (item.type !== 'Stock') refuse('Only stock is ordered. For a facility, ask for work.', 409);
    const quantity = countField(body.quantity, 'quantity');
    const cost = amountField(body.cost, 'total cost', { optional: true });
    const supplier = clean(body.supplier, 200);
    if (cost && !supplier) refuse('Enter the supplier.');
    const key = nextDestNumber(db, destRecords(db, 'order').map(order => order.id), 'DPO-');
    saveDestRecord(db, 'order', key, { itemId: item.id, item: item.name, destId: item.destId, destName: item.destName, quantity, cost, supplier, needBy: dateField(body.needBy, 'needed by date'), note: clean(body.note, 1000), status: WAITING, createdBy: cmd.username }, cmd.now);
    alertSeat(cmd, HEAD, 'Order waiting for you', `${item.destName}: ${quantity} ${item.name}${cost ? `, ${aed(cost)}` : ''}`);
    return done(key, `${item.destName}: ${quantity} ${item.name}${cost ? `, ${aed(cost)}` : ''}`, stamps, { message: 'Sent for approval' });
  }
  const key = idOf(cmd);
  if ([...DECIDE, 'receive', 'order-cancel'].includes(action)) {
    const order = orderRows(db).find(item => item.id === key) || refuse('Order not found.', 404);
    const title = `${order.destName}: ${order.quantity} ${order.item}`;
    if (action === 'receive') {
      if (order.status !== 'Ordered') refuse('This order is not on its way.', 409);
      const quantity = countField(body.quantity, 'quantity received');
      const item = row(cmd, 'destination_facilities', String(order.itemId), 'Item');
      const next: Row = { ...item, quantity: num(item.quantity) + quantity };
      saveRow(db, 'destination_facilities', String(item.id), { quantity: next.quantity, status: itemStage(next), updatedDate: cmd.now });
      saveDestRecord(db, 'order', key, { status: 'Received', received: quantity, receivedAt: cmd.now, receivedBy: cmd.actorName }, cmd.now);
      return done(key, `${title} · ${quantity} received`, stamps);
    }
    if (action === 'order-cancel') {
      mayChange(cmd, order);
      if (order.status !== WAITING) refuse('Only an order that is not approved yet can be cancelled.', 409);
      saveDestRecord(db, 'order', key, { status: 'Cancelled' }, cmd.now);
      return done(key, `${title} · cancelled`, stamps);
    }
    if (order.status !== WAITING) refuse('This order is no longer waiting for approval.', 409);
    const cost = num(order.cost);
    const { decision, reason, text } = decide(cmd, HEAD, order, 'Order', title, [order.createdBy], { amount: cost });
    if (decision === 'Approved' && cost) {
      const line = lineOf(linesNow(db, cmd.today), LINES[3], order.destId);
      if (!line || line.free < cost) refuse(`The ${LINES[3]} line has ${aed(Math.max(0, line?.free || 0))} left and this order costs ${aed(cost)}. Ask for a budget change first.`, 409);
    }
    const purchaseId = decision === 'Approved' && cost ? sendToFinance(cmd, { name: `${order.supplier}: ${order.item}`, description: `${order.quantity} ${order.item} for ${order.destName}`, amount: cost, quantity: num(order.quantity), note: `Destinations order ${key}, approved by ${cmd.actorName}` }) : '';
    saveDestRecord(db, 'order', key, { status: decision === 'Approved' ? 'Ordered' : decision, purchaseId, decisionReason: reason, decidedAt: cmd.now }, cmd.now);
    return done(key, `${title} · ${text}${purchaseId ? ' · sent to Finance' : ''}`, stamps);
  }
  const item = row(cmd, 'destination_facilities', key, 'Item');
  const title = `${item.destName}: ${item.name}`;
  const save = (patch: Row) => saveRow(db, 'destination_facilities', key, { ...patch, updatedDate: cmd.now });
  if (action === 'update') {
    mayChange(cmd, item);
    const next = input();
    save({ ...next, ...(next.type === 'Stock' ? { status: itemStage(next) } : item.type === 'Stock' ? { status: 'Working' } : {}) });
    return done(key, `${title} changed`, stamps);
  }
  if (action === 'delete') {
    mustSupervise(cmd, 'delete an item');
    if (destRecords(db, 'order').some(order => order.itemId === key && [WAITING, 'Ordered'].includes(String(order.status))) || workRows(db).some(work => work.facilityId === key && workOpen(work))) refuse('This item has an open order or job.', 409);
    removeRow(cmd, 'destination_facilities', key);
    return done(key, `Deleted: ${title}`, stamps);
  }
  if (action === 'stock') {
    if (item.type !== 'Stock') refuse('Only stock is counted.', 409);
    const quantity = countField(body.quantity, 'quantity', { optional: true, min: 0 });
    save({ quantity, status: itemStage({ ...item, quantity }) });
    return done(key, `${title} · ${num(item.quantity)} to ${quantity}`, stamps);
  }
  if (item.type === 'Stock') refuse('This is a stock item. Order more instead.', 409);
  if (action === 'problem') {
    const text = textFields(body, { state: { label: 'state', options: ['Needs repair', 'Out of order'] }, problem: { label: 'problem', limit: 1000 } });
    save({ status: text.state, condition: text.state === 'Out of order' ? 'Poor' : 'Fair', problem: text.problem });
    saveDestFiles(cmd, body.files, key);
    const open = workRows(db).some(work => work.facilityId === key && workOpen(work));
    if (yes(body.askWork) && !open) addWork(cmd, siteOf(cmd, item.destId), { scopeOfWork: `Repair ${item.name}`, maintenanceType: 'Repair', assignedTo: '', technicalNotes: text.problem, scheduledEnd: new Date(Date.parse(cmd.today) + 7 * 86400000).toISOString().slice(0, 10), closesSite: false, facilityId: key });
    return done(key, `${title} · ${text.state}: ${text.problem}`, [...stamps, 'destination_work_orders']);
  }
  if (action === 'repaired') {
    if (itemStage(item) === 'Working') refuse('This item is already working.', 409);
    save({ status: 'Working', condition: 'Good', problem: '', nextService: dateField(body.nextCheck, 'next check') || item.nextService || '' });
    return done(key, `${title} · repaired`, stamps);
  }
  return unknown();
};

/* ── Budget ────────────────────────────────────────────────────────────── */

const budget: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['destination_budgets', 'destination_costs', ...RECORDS];
  const year = cmd.today.slice(0, 4);
  const input = () => {
    const site = clean(body.destId, 140) ? siteOf(cmd) : null;
    const text = textFields(body, { line: { label: 'budget line', options: LINES }, reason: { label: 'reason', limit: 2000 } });
    return { ...text, destId: site?.id || '', destName: site?.name || '', amount: amountField(body.amount, 'amount') || refuse('Enter the amount.') };
  };
  /** The department's own manager signs first when there is one, and nobody is asked to sign a change they raised. */
  const chainFor = () => {
    const ownHead = cmd.accounts.some(user => headSeat(user) && !hasOrganizationAccess(user));
    return BUDGET_CHAIN.filter(seat => seat !== HEAD || (ownHead && !headSeat(cmd.user)));
  };
  if (action === 'request') {
    const item = input();
    const chain = chainFor();
    const key = nextDestNumber(db, destRecords(db, 'budget-change').map(change => change.id), 'DBC-');
    saveDestRecord(db, 'budget-change', key, { ...item, year, status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], createdBy: cmd.username }, cmd.now);
    saveDestFiles(cmd, body.files, key);
    alertSeat(cmd, chain[0], 'Budget change waiting for you', `Destinations, ${item.line}: ${aed(item.amount)}`);
    return done(key, `${item.line}: ${aed(item.amount)}`, stamps, { message: `Sent to the ${chain[0]}` });
  }
  if (action === 'cost') {
    mustSupervise(cmd, 'record a cost');
    const site = clean(body.destId, 140) ? siteOf(cmd) : null;
    const text = textFields(body, { line: { label: 'budget line', options: LINES }, description: { label: 'what was bought', limit: 500 }, receiptNo: { label: 'receipt number', limit: 80 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today) refuse('The day is in the future.');
    const line = lineOf(linesNow(db, cmd.today), text.line, site?.id || '');
    if (!line || line.free < amount) refuse(`The ${text.line} line has ${aed(Math.max(0, line?.free || 0))} left. Ask for a budget change first.`, 409);
    const key = newId('DCST');
    saveRow(db, 'destination_costs', key, { destId: site?.id || '', destName: site?.name || '', category: text.line, description: text.description, invoiceRef: text.receiptNo, amount, date, ...stamped(cmd) });
    saveDestFiles(cmd, body.files, key);
    return done(key, `${text.line}: ${text.description}, ${aed(amount)}`, stamps);
  }
  const key = idOf(cmd);
  const change = record(cmd, 'budget-change', key, 'Request');
  const title = `${change.line}${change.destName ? `, ${change.destName}` : ''}`;
  if (action === 'resend' || action === 'withdraw') {
    if (!isActor(cmd, change.createdBy)) refuse('Only the person who asked can change this.', 403);
    if (action === 'withdraw') {
      if (![WAITING, 'Returned'].includes(String(change.status))) refuse('This request is already decided.', 409);
      saveDestRecord(db, 'budget-change', key, { status: 'Withdrawn', waitingFor: '' }, cmd.now);
      return done(key, `${title} · taken back`, stamps);
    }
    if (change.status !== 'Returned') refuse('Only a returned request can be sent again.', 409);
    const item = input();
    const chain = chainFor();
    saveDestRecord(db, 'budget-change', key, { ...item, status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], decisionReason: '' }, cmd.now);
    alertSeat(cmd, chain[0], 'Budget change waiting for you', `Destinations, ${item.line}: ${aed(item.amount)}`);
    return done(key, `${item.line}: ${aed(item.amount)} · sent again`, stamps);
  }
  if (!DECIDE.includes(action)) return unknown();
  if (change.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const seat = String(change.waitingFor);
  const signed = (Array.isArray(change.signed) ? change.signed : []) as string[];
  if (cmd.seats.includes(seat) && signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
  const chain = (Array.isArray(change.chain) ? change.chain : BUDGET_CHAIN) as string[];
  const next = action === 'approve' ? chain[chain.indexOf(seat) + 1] : '';
  const { decision, reason, text } = decide(cmd, seat, change, 'Budget', title, [change.createdBy], { quiet: !!next });
  if (decision === 'Approved' && seat !== HEAD) {
    const planned = tableRows(db, 'destination_budgets').filter(item => String(item.year) === year).reduce((sum, item) => sum + num(item.planned), 0);
    const given = financeBudget(db, year);
    if (planned + num(change.amount) > given) refuse(`Finance has given Destinations ${aed(given)} for ${year} and ${aed(planned)} is already on the lines. Add to the department budget in Finance first.`, 409);
  }
  if (next) {
    saveDestRecord(db, 'budget-change', key, { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }, cmd.now);
    alertSeat(cmd, next, 'Budget change waiting for you', `Destinations, ${title}: ${aed(change.amount)}`);
    return done(key, `${title} · ${seat}: ${text}`, stamps);
  }
  saveDestRecord(db, 'budget-change', key, { status: decision === 'Approved' ? 'Applied' : decision, waitingFor: '', decidedAt: cmd.now, decisionReason: reason, signed: [...signed, cmd.username] }, cmd.now);
  if (decision === 'Approved') {
    const line = tableRows(db, 'destination_budgets').find(item => item.category === change.line && String(item.destId || '') === String(change.destId || '') && String(item.year) === year);
    const planned = num(line?.planned) + num(change.amount);
    saveRow(db, 'destination_budgets', line ? String(line.id) : newId('DBUD'), { destId: change.destId, destName: change.destName, category: change.line, planned, revised: planned, year, status: 'Approved', approvedBy: cmd.actorName, approvedDate: cmd.today, updatedDate: cmd.now, ...(line ? {} : { createdBy: change.createdBy, createdDate: cmd.now }) });
  }
  return done(key, `${title} · ${seat}: ${text}`, stamps);
};

/* ── Reports, settings and notes ───────────────────────────────────────── */

const reports: Handler = cmd => {
  const key = idOf(cmd);
  if (!REPORTS.includes(key)) refuse('Report not found.', 404);
  if (cmd.action === 'run') {
    saveDestRecord(cmd.db, 'report', key, { lastRun: cmd.now, lastRunBy: cmd.actorName }, cmd.now);
    return done(key, 'Report run', RECORDS);
  }
  if (cmd.action === 'schedule') {
    const { schedule } = textFields(cmd.body, { schedule: { label: 'schedule', options: SCHEDULES } });
    saveDestRecord(cmd.db, 'report', key, { schedule, sendTo: clean(cmd.body.sendTo, 500), scheduledBy: cmd.username }, cmd.now);
    return done(key, `Schedule: ${schedule}`, RECORDS);
  }
  return unknown();
};

const settings: Handler = cmd => {
  mustHead(cmd, 'change these settings');
  if (cmd.action !== 'save') return unknown();
  const { body, db } = cmd;
  const next = { openTime: timeField(body.openTime, 'opening time', true), closeTime: timeField(body.closeTime, 'closing time', true), heatAbove: countField(body.heatAbove, 'heat warning', { min: 25, max: 60 }), supervisorConfirms: yes(body.supervisorConfirms), paymentDays: countField(body.paymentDays, 'number of payment days', { max: 365 }) };
  if (next.closeTime <= next.openTime) refuse('The closing time must be after the opening time.');
  const existing = db.exec('SELECT id FROM destination_settings WHERE key = ?', [SETTINGS_KEY])[0]?.values[0]?.[0];
  putRow(db, 'destination_settings', { id: existing || SETTINGS_KEY, key: SETTINGS_KEY, value: JSON.stringify(next), updatedBy: cmd.username, updatedDate: cmd.now });
  const before: Row = { ...cmd.settings };
  return done('settings', Object.entries(next).filter(([key, value]) => before[key] !== value).map(([key, value]) => `${key}: ${value}`).join(', ') || 'No change', ['destination_settings']);
};

const NOTE_TABLES = ['destinations', 'destination_assignments', 'inspections', 'incidents', 'fines', 'destination_work_orders', 'destination_facilities', 'destination_budgets'];
const NOTE_KINDS = ['budget-change', 'reopen', 'overtime', 'order'];
const notes: Handler = cmd => {
  const recordId = clean(cmd.body.recordId, 140) || refuse('Select a record.');
  const kinds = cmd.staff ? NOTE_KINDS : ['budget-change'];
  const isLine = cmd.staff && LINES.includes(recordId.split('|')[0]);
  const isRanger = cmd.staff && rangerRows(cmd.db, cmd.today).some(person => person.id === recordId);
  if (!isLine && !isRanger && !(cmd.staff && REPORTS.includes(recordId)) && !(cmd.staff && NOTE_TABLES.some(table => queryById(cmd.db, table, recordId))) && !kinds.some(kind => destRecords(cmd.db, kind).some(item => item.id === recordId))) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const text = clean(cmd.body.text, 2000) || refuse('Write a comment.');
    saveDestRecord(cmd.db, 'comment', newId('DCOM'), { recordId, text, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added', RECORDS);
  }
  if (cmd.action === 'attach') {
    const count = saveDestFiles(cmd, cmd.body.files, recordId) || refuse('Choose a file.');
    return done(recordId, `${count} file(s) added`, RECORDS);
  }
  return unknown();
};

export const DESTINATION_HANDLERS: Record<string, Handler> = { sites, warnings, rangers, overtime, maintenance, inspections, incidents, fines, facilities, budget, reports, settings, notes };
