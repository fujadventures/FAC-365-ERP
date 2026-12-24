import { randomUUID } from 'node:crypto';
import { inDepartment, isSystemAdministrator } from '@/lib/access-policy';
import { draftLetter } from '@/lib/admin-letter-draft';
import { queryById } from '@/lib/db';
import { purchaseCodec } from '@/lib/finance-datasets';
import { amountField, saveRecord as saveMarketing, saveRow, tableRows, textFields, type FieldRule } from '@/lib/marketing-server';
import { clean, dateField, isActor, putRow, refuse, type Row } from '@/lib/project-records';
import { aed, DECIDE, decide, done, idOf, isHead, mayChange, mustHead, mustStaff, newId, reasonOf, record, removeRow, row, unknown, wholeField, type Handler } from '@/lib/services-base';
import {
  AUTHORITIES, BUDGET_CHAIN, CHANNELS, day, feedbackStage, FINANCE, HEAD, KINDS, LINES, listOf, METER_CHANNELS, num, REPLY_DAYS, requestStage, SERVICES, text, UNPLANNED, WAITING,
} from '@/lib/services-rules';
import {
  addWorkDays, alertPeople, alertSeat, DEPARTMENT, feedbackRows, financeBudget, hasOwnHead, invoiceRows, linesNow, nextFeedbackNumber, nextSvcNumber, purchaseRows, requestRows, saveSvcFiles, saveSvcRecord, svcRecords, type ServicesCommand,
} from '@/lib/services-server';
import type { PurchaseRequest } from '@/types';

/* The desk: government requests, feedback, service standards, the budget, notes and old browser data. */

const GOV = 'service_gov_requests';
const FEEDBACK = 'service_complaints';
const personOf = (cmd: ServicesCommand, name: string) => cmd.accounts.some(user => user.name === name) ? name : refuse('Choose a person with an ERP account.');

/* ── Government requests ───────────────────────────────────────────────── */

export const government: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const stamps = [GOV];
  const input = () => {
    const next = textFields(body, { entity: { label: 'authority', options: AUTHORITIES }, subject: { label: 'subject' }, incomingNo: { label: 'incoming letter number', limit: 80 }, assignedTo: { label: 'owner' }, description: { label: 'details', optional: true, limit: 4000 }, dataFrom: { label: 'departments that give data', optional: true } });
    const due = dateField(body.due, 'due date', true);
    const submittedDate = dateField(body.received, 'day it was received') || cmd.today;
    if (submittedDate > cmd.today) refuse('The day it was received is in the future.');
    if (due < submittedDate) refuse('The due date is before the day it was received.');
    return { ...next, assignedTo: personOf(cmd, next.assignedTo), due, submittedDate };
  };
  if (action === 'create') {
    const next = input();
    const key = nextSvcNumber(db, tableRows(db, GOV).map(item => item.id), 'GOV-', 3);
    saveRow(db, GOV, key, { ...next, requestType: 'Letter', status: 'Received', createdBy: cmd.username, createdAt: cmd.now });
    saveSvcFiles(cmd, body.files, key);
    alertPeople(cmd, [next.assignedTo], 'Government request for you', `${key}: ${next.subject}, ${next.entity}, due ${next.due}`);
    return done(key, `${next.entity}: ${next.subject}`, stamps, { message: `${key} is logged` });
  }
  const key = idOf(cmd);
  const request = requestRows(db).find(item => item.id === key) || refuse('Request not found.', 404);
  const letter = request.letter as Row | null;
  const title = `${key} ${request.subject || request.requestType}`;
  const save = (patch: Row) => saveRow(db, GOV, key, { ...patch, updatedAt: cmd.now });
  if (requestStage(request, letter || undefined, cmd.today) === 'Answered') refuse('This request is already answered.', 409);
  if (action === 'update') {
    const next = input();
    save(next);
    saveSvcFiles(cmd, body.files, key);
    if (next.assignedTo !== request.assignedTo) alertPeople(cmd, [next.assignedTo], 'Government request for you', `${title}, due ${next.due}`);
    return done(key, `${title} · changed`, stamps, { message: 'Request saved' });
  }
  if (action === 'assign') {
    const { assignedTo } = textFields(body, { assignedTo: { label: 'owner' } });
    save({ assignedTo: personOf(cmd, assignedTo), status: 'In progress' });
    alertPeople(cmd, [assignedTo], 'Government request for you', `${title}, due ${day(request.due) || 'no date'}`);
    return done(key, `${title} · owner ${assignedTo}`, stamps, { message: `${assignedTo} is the owner` });
  }
  if (action === 'letter') {
    if (letter && !['Rejected', 'Archived'].includes(text(letter.status))) refuse(`${letter.letterNo || 'The reply letter'} is already in Administration.`, 409);
    const next = textFields(body, { recipient: { label: 'name of the person the letter goes to' }, message: { label: 'reply', limit: 4000 } });
    const subject = `Reply to ${request.incomingNo || key}: ${request.subject || request.requestType}`;
    const made = draftLetter(db, { username: cmd.username, name: cmd.actorName }, { date: cmd.today, department: DEPARTMENT, subject, recipient: `${request.entity}, ${next.recipient}`, paragraphs: next.message.split(/\n{2,}/), referenceNo: key });
    save({ letterId: made.id, status: 'In progress' });
    alertPeople(cmd, cmd.accounts.filter(user => inDepartment(user, 'Administration')).map(user => user.username), 'Letter to finish', `${made.letterNo}: ${subject}`);
    return done(key, `${title} · reply letter ${made.letterNo}`, [...stamps, 'admin_letters'], { message: `Letter ${made.letterNo} is a draft in Administration, Outgoing.` });
  }
  if (action === 'answered') {
    const next = textFields(body, { how: { label: 'way it was answered', options: ['Letter outside the ERP', 'Email', 'Phone', 'Meeting'] }, response: { label: 'answer', limit: 4000 } });
    const completedDate = dateField(body.date, 'day', true);
    if (completedDate > cmd.today || completedDate < day(request.submittedDate)) refuse('Choose a day between the day it was received and today.');
    save({ ...next, completedDate, status: 'Answered', answeredBy: cmd.actorName });
    return done(key, `${title} · answered: ${next.how}`, stamps, { message: 'Answered' });
  }
  if (action === 'delete') {
    mayChange(cmd, request);
    if (request.letterId) refuse('This request has a reply letter, so it stays.', 409);
    removeRow(cmd, GOV, key);
    return done(key, `Deleted: ${title}`, stamps);
  }
  return unknown();
};

/* ── Complaints and feedback ───────────────────────────────────────────── */

const LINKS: Record<string, [string, string]> = { Operator: ['service_tourism_companies', 'name'], Guide: ['service_guides', 'name'] };
const METER: Record<string, FieldRule> = { channel: { label: 'channel', options: METER_CHANNELS }, service: { label: 'service', options: SERVICES.map(item => item.name), optional: true } };
export const complaints: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const stamps = [FEEDBACK];
  if (action === 'meter') {
    const next = textFields(body, METER);
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today) refuse('The day is in the future.');
    const [happy, neutral, unhappy] = ['happy', 'neutral', 'unhappy'].map(name => wholeField(body[name], `number of ${name} faces`));
    if (!(happy + neutral + unhappy)) refuse('Enter how many people pressed a face.');
    const key = newId('SHM');
    saveSvcRecord(db, 'meter', key, { ...next, date, happy, neutral, unhappy, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    return done('meter', `${next.channel}, ${date}: ${happy} happy, ${neutral} neutral, ${unhappy} unhappy`, [], { message: 'Happiness meter saved' });
  }
  if (action === 'meter-delete') {
    const item = record(cmd, 'meter', idOf(cmd), 'Reading');
    mayChange(cmd, item);
    db.run('DELETE FROM services_records WHERE id = ?', [text(item.id)]);
    return done('meter', `Deleted: ${item.channel}, ${item.date}`);
  }
  const input = () => {
    const next = textFields(body, { kind: { label: 'kind', options: KINDS }, name: { label: 'name' }, mobile: { label: 'mobile number', optional: true, limit: 40 }, location: { label: 'site', optional: true }, channel: { label: 'channel', options: CHANNELS }, description: { label: 'details', limit: 4000 } });
    return next;
  };
  if (action === 'create') {
    const next = input();
    const key = nextFeedbackNumber(db);
    saveRow(db, FEEDBACK, key, { ...next, category: next.kind, status: 'New', submittedDate: cmd.now, due: next.kind === 'Complaint' ? addWorkDays(cmd.today, REPLY_DAYS, cmd.policy) : '', createdBy: cmd.username, createdAt: cmd.now });
    saveSvcFiles(cmd, body.files, key);
    if (next.kind === 'Complaint') alertSeat(cmd, HEAD, 'New complaint', `${key}: ${next.name}, ${next.location || 'no site'}`);
    return done(key, `${next.kind} · ${next.name}`, stamps, { message: `${key} is logged` });
  }
  const key = idOf(cmd);
  const item = feedbackRows(db).find(entry => entry.id === key) || refuse('Feedback not found.', 404);
  const outside = !!item.fromMarketing;
  const title = `${item.ref} ${item.name}`;
  /** One record only: what Marketing handed over is changed in the Marketing inbox itself. */
  const save = (patch: Row, there: Row = {}) => outside ? saveMarketing(db, 'message', key, there, cmd.now) : saveRow(db, FEEDBACK, key, { ...patch, updatedAt: cmd.now });
  const marks = outside ? ['marketing_records'] : stamps;
  const stage = feedbackStage(item, cmd.today);
  if (stage === 'Closed') refuse('This is already closed.', 409);
  if (action === 'update') {
    if (outside) refuse('This came from the Marketing inbox. Change the text there.', 409);
    if (item.repliedAt) refuse('This is already replied.', 409);
    const next = input();
    save({ ...next, category: next.kind, due: next.kind === 'Complaint' ? addWorkDays(day(item.submittedDate), REPLY_DAYS, cmd.policy) : '' });
    saveSvcFiles(cmd, body.files, key);
    return done(key, `${title} · changed`, marks, { message: 'Feedback saved' });
  }
  if (action === 'investigate') {
    const next = textFields(body, { owner: { label: 'person who looks into it' }, note: { label: 'first step', limit: 2000 } });
    personOf(cmd, next.owner);
    save({ status: 'Investigating', assignedDept: next.owner, investigation: next.note }, { serviceStatus: 'Investigating', serviceOwner: next.owner, serviceNote: next.note });
    alertPeople(cmd, [next.owner], 'Feedback to look into', `${title}: ${next.note}`);
    return done(key, `${title} · ${next.owner} looks into it`, marks, { message: `${next.owner} looks into it` });
  }
  if (action === 'reply') {
    const reply = clean(body.reply, 3000) || refuse('Write the reply.');
    save({ response: reply, repliedAt: item.repliedAt || cmd.now, repliedBy: cmd.actorName, status: 'Replied' }, { reply, repliedAt: item.repliedAt || cmd.now, repliedBy: cmd.actorName, status: 'Replied' });
    return done(key, `${title} · replied`, marks, { message: 'Reply saved' });
  }
  if (action === 'link') {
    const { kind } = textFields(body, { kind: { label: 'operator or guide', options: Object.keys(LINKS) } });
    const id = clean(body.linkId, 140);
    const [table, name] = LINKS[kind];
    const found = queryById(db, table, id) || refuse(`Choose the ${kind.toLowerCase()}.`);
    save({ linkedKind: kind, linkedId: id }, { serviceLinkKind: kind, serviceLinkId: id });
    return done(key, `${title} · linked to ${found[name]}`, marks, { message: `Linked to ${found[name]}` });
  }
  if (action === 'pass') {
    if (item.kind !== 'Compliment') refuse('Only a compliment is passed to staff.', 409);
    const { person } = textFields(body, { person: { label: 'person' } });
    personOf(cmd, person);
    const patch = { passedTo: person, passedAt: cmd.now, status: 'Closed' };
    save({ ...patch, closedDate: cmd.today }, { ...patch, closedAt: cmd.now });
    alertPeople(cmd, [person], 'A guest thanked you', text(item.description).slice(0, 300));
    return done(key, `${title} · passed to ${person}`, marks, { message: `${person} has it` });
  }
  if (action === 'close') {
    if (item.kind === 'Complaint' && !item.repliedAt) refuse('Reply first. A complaint is closed after its reply.', 409);
    const outcome = item.kind === 'Suggestion' ? textFields(body, { outcome: { label: 'outcome', options: ['Done', 'Not taken'] } }).outcome : '';
    const note = clean(body.note, 2000);
    save({ status: 'Closed', closedDate: cmd.today, outcome, closeNote: note }, { status: 'Closed', closedAt: cmd.now, serviceOutcome: outcome, serviceCloseNote: note });
    return done(key, `${title} · closed${outcome ? `: ${outcome}` : ''}`, marks, { message: outside ? 'Closed here and in the Marketing inbox' : 'Closed' });
  }
  if (action === 'delete') {
    if (outside) refuse('This came from the Marketing inbox and stays there.', 409);
    if (stage !== 'New') refuse('Only feedback nobody worked on can be deleted.', 409);
    mayChange(cmd, item);
    removeRow(cmd, FEEDBACK, key);
    return done(key, `Deleted: ${title}`, marks);
  }
  return unknown();
};

/* ── Service standards ─────────────────────────────────────────────────── */

export const performance: Handler = cmd => {
  const { action, body, db } = cmd;
  const service = SERVICES.find(item => item.id === clean(body.id, 40));
  if (action === 'standard') {
    mustHead(cmd, 'change a standard');
    if (!service) return refuse('Service not found.', 404);
    const target = wholeField(body.target, 'number of working days', { min: 1, max: 60 });
    const fix = clean(body.fix, 1000);
    const fixOwner = clean(body.fixOwner, 200);
    if (fix && !fixOwner) refuse('Choose who makes the fix.');
    if (fixOwner) personOf(cmd, fixOwner);
    const fixDue = dateField(body.fixDue, 'day of the fix', !!fix);
    saveSvcRecord(db, 'standard', 'std:' + service.id, { target, fix, fixOwner, fixDue, by: cmd.actorName, at: cmd.now }, cmd.now);
    if (fix) alertPeople(cmd, [fixOwner], 'Service fix for you', `${service.name}: ${fix}, by ${fixDue}`);
    return done(service.id, `${service.name}: ${target} working days${fix ? `, fix: ${fix}` : ''}`, [], { message: 'Standard saved' });
  }
  mustStaff(cmd);
  if (action === 'mystery') {
    if (!service) return refuse('Choose the service.');
    const score = amountField(body.score, 'score', { max: 5 });
    if (score < 1) refuse('Give a score from 1 to 5.');
    const date = dateField(body.date, 'day of the visit', true);
    if (date > cmd.today) refuse('The day is in the future.');
    const note = clean(body.note, 2000) || refuse('Write what the visitor saw.');
    const key = newId('SMS');
    saveSvcRecord(db, 'mystery', key, { service: service.name, score, date, note, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    return done(service.id, `${service.name}: mystery shopper ${score} / 5`, [], { message: 'Visit saved' });
  }
  if (action === 'mystery-delete') {
    const item = record(cmd, 'mystery', idOf(cmd), 'Visit');
    mayChange(cmd, item);
    db.run('DELETE FROM services_records WHERE id = ?', [text(item.id)]);
    return done(SERVICES.find(entry => entry.name === item.service)?.id || 'mystery', `Deleted visit of ${item.date}`);
  }
  return unknown();
};

/* ── Budget ────────────────────────────────────────────────────────────── */

export const budget: Handler = cmd => {
  const { action, body, db } = cmd;
  const year = cmd.today.slice(0, 4);
  const now = () => linesNow(db, cmd.today);
  const planned = () => now().reduce((sum, line) => sum + line.approved, 0);
  const enough = (from: string, amount: number) => {
    const free = from === UNPLANNED ? financeBudget(db, year) - planned() : now().find(line => line.line === from)?.free || 0;
    if (free < amount) refuse(from === UNPLANNED ? `Finance has given Services ${aed(financeBudget(db, year))} for ${year} and ${aed(planned())} is already on the lines.` : `${from} has ${aed(Math.max(0, free))} free, so ${aed(amount)} cannot be used.`, 409);
  };
  const input = () => {
    const next = textFields(body, { from: { label: 'line the money comes from', options: [UNPLANNED, ...LINES] }, to: { label: 'line the money goes to', options: LINES }, reason: { label: 'reason', limit: 2000 } });
    if (next.from === next.to) refuse('Choose two different lines.');
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const needBy = dateField(body.needBy, 'needed by date');
    enough(next.from, amount);
    return { ...next, amount, needBy };
  };
  if (action === 'request' || action === 'resend') {
    mustStaff(cmd);
    const old = action === 'resend' ? record(cmd, 'budget-change', idOf(cmd), 'Request') : null;
    if (old && (!isActor(cmd, old.createdBy) || old.status !== 'Returned')) refuse('Only the person who asked can send a returned request again.', 403);
    const next = input();
    const chain = BUDGET_CHAIN.filter(seat => seat !== HEAD || (hasOwnHead(cmd.accounts) && !isHead(cmd)));
    const key = old ? text(old.id) : nextSvcNumber(db, svcRecords(db, 'budget-change').map(item => item.id), 'SBT-', 3);
    saveSvcRecord(db, 'budget-change', key, { ...next, year, status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], decisionReason: '', createdBy: cmd.username }, cmd.now);
    saveSvcFiles(cmd, body.files, key);
    alertSeat(cmd, chain[0], 'Budget transfer waiting for you', `Services, ${next.from} to ${next.to}: ${aed(next.amount)}`);
    return done(key, `${next.from} to ${next.to}: ${aed(next.amount)}`, [], { message: `Sent to ${chain[0] === FINANCE ? 'Finance' : `the ${chain[0]}`}` });
  }
  if (action === 'cost' || action === 'purchase') {
    mustHead(cmd, action === 'cost' ? 'record a cost' : 'ask for a purchase');
    const { line, description } = textFields(body, { line: { label: 'budget line', options: LINES }, description: { label: action === 'cost' ? 'what was paid' : 'what is needed', limit: 300 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    if (action === 'cost') {
      const { receiptNo } = textFields(body, { receiptNo: { label: 'receipt number', limit: 80 } });
      const date = dateField(body.date, 'day', true);
      if (date > cmd.today || !date.startsWith(year)) refuse('Choose a day of this year that is not in the future.');
      enough(line, amount);
      const key = newId('SCS');
      saveSvcRecord(db, 'cost', key, { line, description, receiptNo, amount, date, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
      saveSvcFiles(cmd, body.files, key);
      return done(line, `${line}: ${description}, ${aed(amount)}`, [], { message: 'Cost recorded' });
    }
    const reason = reasonOf(cmd);
    enough(line, amount);
    const key = nextSvcNumber(db, svcRecords(db, 'purchase').map(item => item.id), 'SPU-', 3);
    const purchase: PurchaseRequest = {
      id: 'PR-' + randomUUID(), itemName: description, description: reason, quantity: 1, estimatedCost: amount, totalCost: amount, department: DEPARTMENT, priority: 'Medium', status: 'Pending Manager Approval',
      requestedBy: cmd.actorName, requestedDate: cmd.today, approvedBy: '', approvedDate: '', attachments: [], notes: `Services ${key}, ${line}`,
    };
    putRow(db, 'purchase_requests', purchaseCodec.toRow(purchase) as Row);
    saveSvcRecord(db, 'purchase', key, { line, description, reason, amount, date: cmd.today, purchaseId: purchase.id, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    saveSvcFiles(cmd, body.files, key);
    alertSeat(cmd, FINANCE, 'Purchase request', `Services, ${description}: ${aed(amount)}`);
    return done(line, `${line}: purchase ${key}, ${description}, ${aed(amount)}`, ['purchase_requests'], { message: `${key} is in Finance, Purchase requests. The money is kept on the line.` });
  }
  const change = record(cmd, 'budget-change', idOf(cmd), 'Request');
  const key = text(change.id);
  const title = `${change.from} to ${change.to}`;
  if (action === 'withdraw') {
    if (!isActor(cmd, change.createdBy)) refuse('Only the person who asked can take this back.', 403);
    if (![WAITING, 'Returned'].includes(text(change.status))) refuse('This request is already decided.', 409);
    saveSvcRecord(db, 'budget-change', key, { status: 'Withdrawn', waitingFor: '' }, cmd.now);
    return done(key, `${title} · taken back`);
  }
  if (!DECIDE.includes(action)) return unknown();
  if (change.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const seat = text(change.waitingFor);
  const signed = listOf(change.signed);
  if (action === 'approve') {
    if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
    if (text(change.year) !== year) refuse(`This was asked for ${change.year}. Return it instead.`, 409);
    enough(text(change.from), num(change.amount));
  }
  const chain = listOf(change.chain);
  const next = action === 'approve' ? chain[chain.indexOf(seat) + 1] : '';
  const { decision, reason, text: words1 } = decide(cmd, seat, 'Budget transfer', title, [change.createdBy], !!next);
  if (next) {
    saveSvcRecord(db, 'budget-change', key, { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }, cmd.now);
    alertSeat(cmd, next, 'Budget transfer waiting for you', `Services, ${title}: ${aed(change.amount)}`);
    return done(key, `${title} · ${seat}: ${words1}`, [], { message: `Approved. ${next === FINANCE ? 'Finance' : `The ${next}`} is next.` });
  }
  saveSvcRecord(db, 'budget-change', key, { status: decision === 'Approved' ? 'Applied' : decision, waitingFor: '', decidedAt: cmd.now, decisionReason: reason, signed: [...signed, cmd.username] }, cmd.now);
  if (decision === 'Approved') {
    const move = (line: string, amount: number) => {
      const id = `SLN-${year}-${line}`;
      saveSvcRecord(db, 'line', id, { line, year, approved: num(svcRecords(db, 'line').find(item => item.id === id)?.approved) + amount }, cmd.now);
    };
    if (change.from !== UNPLANNED) move(text(change.from), -num(change.amount));
    move(text(change.to), num(change.amount));
  }
  return done(key, `${title} · ${seat}: ${words1}`);
};

/* ── Notes and old browser data ────────────────────────────────────────── */

const NOTE_TABLES = ['permits', 'service_guides', 'service_tourism_companies', GOV, FEEDBACK];
export const notes: Handler = cmd => {
  const { db, body } = cmd;
  const recordId = clean(body.recordId, 140) || refuse('Select a record.');
  const signs = [...svcRecords(db, 'budget-change'), ...purchaseRows(db), ...invoiceRows(db)].some(item => item.id === recordId);
  const inside = cmd.staff && (LINES.includes(recordId) || SERVICES.some(item => item.id === recordId) || NOTE_TABLES.some(table => queryById(db, table, recordId)) || svcRecords(db, 'inspection').some(item => item.id === recordId) || feedbackRows(db).some(item => item.id === recordId));
  if (!signs && !inside) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const words1 = clean(body.text, 2000) || refuse('Write a comment.');
    saveSvcRecord(db, 'comment', newId('SCOM'), { recordId, text: words1, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added');
  }
  if (cmd.action === 'attach') {
    const count = saveSvcFiles(cmd, body.files, recordId) || refuse('Choose a file.');
    return done(recordId, `${count} file${count === 1 ? '' : 's'} added`);
  }
  return unknown();
};

/** The registers one browser kept before the database did. Nothing old arrives as issued or licensed: those need a check, a decision and a payment today. */
export const importOld: Handler = cmd => {
  mustStaff(cmd);
  if (cmd.action !== 'import') return unknown();
  const { db } = cmd;
  const from = (key: string) => (Array.isArray(cmd.body[key]) ? cmd.body[key] as Row[] : []).filter(item => item && typeof item === 'object' && clean(item.id, 140)).slice(0, 500);
  const pick = (item: Row, keys: string[]) => Object.fromEntries(keys.map(key => [key, item[key]]).filter(([, value]) => ['string', 'number'].includes(typeof value)).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 4000) : value]));
  let count = 0;
  const put = (table: string, item: Row, patch: Row) => {
    const id = clean(item.id, 140);
    if (queryById(db, table, id)) return;
    saveRow(db, table, id, { ...patch, imported: true, createdBy: cmd.username, createdAt: cmd.now });
    count++;
  };
  const was = (item: Row, ...more: unknown[]) => [text(item.notes), `From the old register: ${[text(item.status), ...more.map(text)].filter(Boolean).join(', ')}`].filter(Boolean).join('\n');
  for (const item of from('permits')) put('permits', item, { ...pick(item, ['category', 'company', 'tradeLicense', 'contact', 'email', 'mobile', 'activities', 'expiryDate', 'submittedDate']), type: text(item.type) || 'new', status: item.status === 'Rejected' ? 'Rejected' : 'Applied', notes: was(item, item.permitNo) });
  for (const item of from('events')) put('permits', item, { type: 'Event on site', subject: text(item.eventName), company: text(item.organizer), sites: [text(item.location)].filter(Boolean), startDate: day(item.eventDate), expiryDate: day(item.eventDate), mobile: text(item.emergencyContact), submittedDate: day(item.submittedDate), status: item.status === 'Rejected' ? 'Rejected' : 'Applied', notes: was(item, num(item.participants) ? `${num(item.participants)} participants` : '') });
  for (const item of from('operators')) put('service_tourism_companies', item, { ...pick(item, ['name', 'licenseNo', 'contact', 'email', 'registeredDate']), status: 'Under review' });
  for (const item of from('guides')) put('service_guides', item, { ...pick(item, ['name', 'nationality', 'mobile', 'specialization', 'experience', 'registeredDate']), company: '', status: 'Applied', notes: was(item) });
  for (const item of from('government')) put(GOV, item, { ...pick(item, ['entity', 'contactPerson', 'email', 'requestType', 'description', 'submittedDate', 'completedDate', 'assignedTo', 'response']), subject: text(item.requestType), status: item.status === 'Completed' ? 'Answered' : 'Received' });
  for (const item of from('complaints')) put(FEEDBACK, item, { ...pick(item, ['name', 'mobile', 'email', 'category', 'description', 'location', 'assignedDept', 'investigation', 'response', 'submittedDate', 'closedDate']), status: item.status === 'Closed' ? 'Closed' : 'New' });
  return done('import', `${count} old record(s) brought in`, NOTE_TABLES, { count, message: count ? `${count} old records from this browser are now in the ERP.` : 'Nothing new to bring in' });
};
