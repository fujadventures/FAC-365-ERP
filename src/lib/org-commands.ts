import { randomUUID } from 'node:crypto';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { budgetPlanTotal, isBudgetPlanRow, type BudgetPlanItem } from '@/lib/budget-plan';
import { queryAll, queryById } from '@/lib/db';
import { amountField, parseData, refuseOwnDecision } from '@/lib/marketing-server';
import { forgetWaiting } from '@/lib/org-ledger';
import {
  budgetLineRows, departmentIdOf, headsOf, isManagerRole, isPerson, nextOrgNumber, orgRecords, orgSettings, orgSteps, requestRows, same, saveOrgFiles, saveOrgRecord, saveOrgRequest, stepHolders, type OrgWaiting,
} from '@/lib/org-records';
import {
  APPROVALS, chainOf, day, DEPT_HEAD, departmentName, fieldsOf, FINANCE_STEP, GM_STEP, levelText, num, ORG_DEPARTMENTS, ORG_SETTINGS, REPORT_TYPES, requestDue, requestStage, SCHEDULES, serviceOpen, STRATEGY_STEP, text, transferChain, WHO,
} from '@/lib/org-rules';
import { DECISIONS, seesNumbers, transfersFor, type OrgCommand } from '@/lib/org-server';
import { clean, dateField, refuse, type CommandResult, type Row } from '@/lib/project-records';
import { missingAnswers, PRIORITIES, questionsOf, sameRequest, URGENT } from '@/lib/request-form';
import { linkChoices } from '@/lib/request-server';
import { addWorkDays, dubaiDay, workDays } from '@/lib/services-server';

/* Every change the Organization pages can make. */

export type Handler = (cmd: OrgCommand) => CommandResult;
const done = (target: string, details: string, stamps: string[] = [], body: Row = {}): CommandResult => { forgetWaiting(); return { target, details, stamps, body: { id: target, ...body } }; };
const idOf = (cmd: OrgCommand) => clean(cmd.body.id, 200) || refuse('Select a record.');
const reasonOf = (cmd: OrgCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
const unknown = () => refuse('Unknown action.');
const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const oneOf = (value: unknown, list: string[], label: string) => list.includes(text(value)) ? text(value) : refuse(`Choose the ${label}.`);
const mine = (cmd: OrgCommand, who: unknown) => isPerson(cmd.me, who);
const heads = (cmd: OrgCommand, dept: unknown) => cmd.org || (isManagerRole(cmd.me) && departmentName(cmd.me.dept) === departmentName(dept));
const inTeam = (cmd: OrgCommand, dept: unknown) => cmd.org || (!!text(cmd.me.dept) && departmentName(cmd.me.dept) === departmentName(dept));
const account = (cmd: OrgCommand, who: unknown) => cmd.accounts.find(user => isPerson(user, who));

export function alertPeople(cmd: OrgCommand, people: unknown[], title: string, message: string, link: string) {
  const users = cmd.accounts.filter(user => user.username !== cmd.username && people.some(who => isPerson(user, who))).map(user => user.username);
  if (users.length) cmd.alerts.push({ users, title, message, link });
}
/** Tells the people the record waits for now. */
function alertStep(cmd: OrgCommand, area: OrgWaiting['area'], id: string, title: string, link: string) {
  const step = orgSteps(cmd.db, cmd.accounts).find(item => item.area === area && item.id === id);
  if (step) alertPeople(cmd, step.holders.map(user => user.username), title, step.title, link);
}
/** Checks the decision and gives its words. */
function decision(cmd: OrgCommand, record: Row, requester: unknown): { result: 'Approved' | 'Returned' | 'Rejected'; reason: string; line: Row } {
  if (!record.waitingFor) refuse('This is not waiting for a decision.', 409);
  refuseOwnDecision(cmd, [requester]);
  if (!cmd.mayDecide) refuse(`This waits for ${record.waitingFor === DEPT_HEAD ? 'the department head' : text(record.waitingFor)}.`, 403);
  const result = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = result === 'Approved' ? clean(cmd.body.reason, 1000) : reasonOf(cmd);
  return { result, reason, line: { step: record.waitingFor, by: cmd.username, name: cmd.actorName, at: cmd.now, result, reason, ...(cmd.covering[0] ? { for: cmd.covering[0] } : {}) } };
}
const stepsOf = (record: Row): Row[] => Array.isArray(record.steps) ? record.steps as Row[] : [];
/** The next step of the chain that somebody else must take; a person who already said yes is not asked twice. */
function nextStep(cmd: OrgCommand, chain: string[], after: number, about: { requester: unknown; dept: unknown }, said: unknown[]): string {
  for (const step of chain.slice(after)) if (!stepHolders(cmd.accounts, step, about).some(user => said.some(who => same(who, user.username)))) return step;
  return '';
}

/* ── Requests ──────────────────────────────────────────────────────────── */

const REQUESTS = '/requests';
const LOG_STAMPS = ['requests'];
const requestOf = (cmd: OrgCommand): Row => {
  const found = requestRows(cmd.db).find(row => row.id === idOf(cmd)) || refuse('Request not found.', 404);
  return found.serviceId ? found : refuse('This older request is handled on its own screen.', 409);
};
const say = (cmd: OrgCommand, r: Row, action: string, details = ''): Row[] => [...(Array.isArray(r.history) ? r.history as Row[] : []), { action, user: cmd.username, userName: cmd.actorName, date: cmd.now, details }];

/** The first day the clock counts to: the service level, or the day the requester needs it. */
function dueOf(cmd: OrgCommand, service: Row, needed: string) {
  return service.level === null || service.level === undefined || service.level === '' ? needed : addWorkDays(cmd.today, num(service.level), cmd.policy);
}
function sendRequest(cmd: OrgCommand, id: string, r: Row, service: Row) {
  const chain = chainOf(service.approval);
  const about = { requester: r.submittedBy, dept: service.dept };
  const step = nextStep(cmd, chain, 0, about, []);
  const helper = !step && text(service.doneBy) ? account(cmd, service.doneBy) : undefined;
  saveOrgRequest(cmd.db, id, {
    ...r, chain, steps: stepsOf(r), waitingFor: step, waitingSince: step ? cmd.now : '', sentAt: cmd.now, date: cmd.today, submittedDate: cmd.today, dueDate: dueOf(cmd, service, text(r.needed)), assignedTo: helper?.username || '',
    status: step ? 'Submitted' : helper ? 'Assigned' : 'Approved', history: say(cmd, r, 'Sent', text(service.name)),
  });
  if (step) alertStep(cmd, 'requests', id, r.priority === URGENT ? 'Urgent request to approve' : 'Request to approve', REQUESTS); else startWork(cmd, id);
}
/** Approved: the person who always does it, or the department, starts. */
function startWork(cmd: OrgCommand, id: string) {
  const r = requestRows(cmd.db).find(row => row.id === id)!;
  const team = cmd.accounts.filter(user => departmentName(user.dept) === departmentName(r.targetDept)).map(user => user.username);
  alertPeople(cmd, r.assignedTo ? [r.assignedTo] : team.length ? team : headsOf(cmd.accounts, r.targetDept).map(user => user.username), r.assignedTo ? 'Request for you' : 'New request for your department', `${id} ${text(r.title)}, due ${requestDue(r) || 'not set'}`, REQUESTS);
}
const namesIn = (value: unknown): string[] => Array.isArray(value) ? value.map(text).filter(Boolean) : [];
/** Priority, the people to keep informed and the linked record. What a caller does not send stays as it was. */
function requestExtras(cmd: OrgCommand, old: Row | null, draft: boolean): Row {
  const { priority: chosen, watchers: named, link: wanted } = cmd.body;
  const priority = chosen === undefined || chosen === '' ? text(old?.priority) || 'Medium' : PRIORITIES.includes(text(chosen)) ? text(chosen) : refuse('Choose a priority from the list.');
  const urgentReason = priority === URGENT ? clean(cmd.body.urgentReason ?? old?.urgentReason, 300) : '';
  if (priority === URGENT && !urgentReason && !draft) refuse('Say why it is urgent.');
  const watchers = named === undefined ? namesIn(old?.watchers) : [...new Set(namesIn(named).slice(0, 10).map(who => account(cmd, who)?.username || refuse('Choose the people to keep informed from the list.')))].filter(who => who !== cmd.username);
  const before = old?.link as Row | null | undefined;
  const id = wanted === undefined ? text(before?.id) : clean(wanted, 200);
  const link = !id ? null : before && before.id === id ? before : linkChoices(cmd.db, cmd.me).find(choice => choice.id === id) || refuse('Choose the link from the list.');
  return { priority, urgentReason, watchers, link };
}
const requests: Handler = cmd => {
  if (cmd.action === 'save' || cmd.action === 'send') {
    const id = clean(cmd.body.id, 140);
    const old = id ? requestOf(cmd) : null;
    if (old && !mine(cmd, old.submittedBy)) refuse('Only the person who asked can change this request.', 403);
    if (old && !['Draft', 'Returned for Correction'].includes(text(old.status)) && !(requestStage(old) === 'Waiting approval' && !stepsOf(old).some(step => step.result === 'Approved' && text(step.at) >= text(old.sentAt)))) refuse('Work on this request has started. Write a comment instead.', 409);
    const service = orgRecords(cmd.db, 'service').find(s => s.id === clean(cmd.body.service, 140) || (old && s.id === old.serviceId && !cmd.body.service)) || refuse('Choose a service.');
    if (service.link) refuse('This service has its own form. Open it from the catalogue.', 409);
    if (!serviceOpen(service)) refuse('This service is not open for requests.', 409);
    if (service.who === WHO[1] && !isManagerRole(cmd.me) && !cmd.org) refuse('Only managers can ask for this service.', 403);
    const draft = cmd.action === 'save';
    const title = clean(cmd.body.title, 160) || (draft ? text(service.name) : refuse('Enter the title.'));
    const needed = dateField(cmd.body.needed, 'date you need it', !draft);
    if (!draft && needed < cmd.today) refuse('The date you need it is in the past.');
    const details = clean(cmd.body.details, 3000) || (draft ? '' : refuse('Enter the details.'));
    const given = cmd.body.answers && typeof cmd.body.answers === 'object' && !Array.isArray(cmd.body.answers) ? cmd.body.answers as Row : {};
    const answers = Object.fromEntries(questionsOf(service).map(({ name }) => [name, clean(given[name], 500)]));
    if (!draft && missingAnswers(service, answers).length) refuse('Answer the questions marked with a star.');
    const extras = requestExtras(cmd, old, draft);
    if (!draft && !old?.sentAt && !cmd.body.same && sameRequest(requestRows(cmd.db).filter(row => mine(cmd, row.submittedBy)), { id: old ? text(old.id) : '', serviceId: service.id, title })) refuse('You sent a request like this and it is still open. Tick "This is a different request" in the form to send it too.', 409);
    const key = old ? text(old.id) : nextOrgNumber(cmd.db, requestRows(cmd.db).map(row => row.id), 'RQ-');
    const r: Row = {
      ...(old || { submittedBy: cmd.username, submittedName: cmd.actorName, submittedDept: cmd.me.dept || '', submittedId: cmd.username, createdAt: cmd.now, date: cmd.today, comments: [], waits: [] }),
      serviceId: service.id, serviceName: service.name, category: service.name, requestType: service.name, targetDept: departmentIdOf(service.dept), title, description: details, needed, answers, ...extras,
    };
    const files = saveOrgFiles(cmd, cmd.body.files, key);
    if (draft) {
      if (old && old.status !== 'Draft') refuse('This request was sent already. Send it again after your changes.', 409);
      saveOrgRequest(cmd.db, key, { ...r, status: 'Draft', history: say(cmd, r, old ? 'Draft changed' : 'Draft saved') });
      return done(key, `Draft saved: ${title}`, LOG_STAMPS);
    }
    sendRequest(cmd, key, r, service);
    const told = old?.sentAt ? namesIn(old.watchers) : [];
    alertPeople(cmd, namesIn(r.watchers).filter(who => !told.includes(who)), 'You are kept informed of a request', `${key} ${title}`, REQUESTS);
    return done(key, `${old?.sentAt ? 'Sent again' : 'Sent'}: ${title} (${text(service.name)})${files ? `, ${files} file${files === 1 ? '' : 's'}` : ''}`, LOG_STAMPS);
  }
  const r = requestOf(cmd);
  const id = text(r.id);
  const name = `${id} ${text(r.title)}`;
  const asker = [r.submittedBy];
  const worker = () => { if (!heads(cmd, r.targetDept) && !mine(cmd, r.assignedTo)) refuse('Only the person doing this or the department head can do that.', 403); };
  const running = () => { if (requestStage(r) !== 'In progress') refuse('This request is not in progress.', 409); };
  if (DECISIONS.includes(cmd.action)) {
    const made = decision(cmd, r, r.submittedBy);
    const steps = [...stepsOf(r), made.line];
    const since = steps.filter(step => text(step.at) >= text(r.sentAt) && step.result === 'Approved');
    const chain = Array.isArray(r.chain) ? r.chain.map(text) : [];
    const next = made.result === 'Approved' ? nextStep(cmd, chain, chain.indexOf(text(r.waitingFor)) + 1, { requester: r.submittedBy, dept: r.targetDept }, since.map(step => step.by)) : '';
    const service = orgRecords(cmd.db, 'service').find(s => s.id === r.serviceId);
    const helper = made.result === 'Approved' && !next && text(service?.doneBy) ? account(cmd, service!.doneBy) : undefined;
    saveOrgRequest(cmd.db, id, {
      steps, waitingFor: next, waitingSince: next ? cmd.now : '', ...(helper ? { assignedTo: helper.username } : {}), history: say(cmd, r, made.result, made.reason),
      status: made.result === 'Rejected' ? 'Rejected' : made.result === 'Returned' ? 'Returned for Correction' : next ? 'Submitted' : helper ? 'Assigned' : 'Approved', ...(made.result === 'Rejected' ? { closedAt: cmd.now } : {}),
    });
    if (next) alertStep(cmd, 'requests', id, 'Request to approve', REQUESTS); else if (made.result === 'Approved') startWork(cmd, id);
    alertPeople(cmd, asker, `Request ${made.result.toLowerCase()}`, [name, made.reason].filter(Boolean).join(': '), REQUESTS);
    return done(id, `${made.result} (${text(r.waitingFor)})${made.reason ? `: ${made.reason}` : ''}`, LOG_STAMPS);
  }
  if (cmd.action === 'assign') {
    running();
    const who = account(cmd, cmd.body.person) || refuse('Choose who does this.');
    if (departmentName(who.dept) !== departmentName(r.targetDept) && !hasOrganizationAccess(who)) refuse(`${who.name} is not in ${departmentName(r.targetDept)}.`);
    if (!heads(cmd, r.targetDept) && !(inTeam(cmd, r.targetDept) && who.username === cmd.username)) refuse('Only the department head can give this to somebody else.', 403);
    saveOrgRequest(cmd.db, id, { assignedTo: who.username, status: 'Assigned', history: say(cmd, r, 'Assigned', who.name) });
    alertPeople(cmd, [who.username], 'Request for you', `${name}, due ${requestDue(r) || 'not set'}`, REQUESTS);
    alertPeople(cmd, asker, 'Your request has started', `${name}: ${who.name}`, REQUESTS);
    return done(id, `Assigned to ${who.name}`, LOG_STAMPS);
  }
  if (cmd.action === 'ask') {
    running(); worker();
    const question = reasonOf(cmd);
    saveOrgRequest(cmd.db, id, { status: 'On Hold', waits: [...(Array.isArray(r.waits) ? r.waits as Row[] : []), { from: cmd.now, by: cmd.username, question }], history: say(cmd, r, 'Question to the requester', question) });
    alertPeople(cmd, asker, 'Your answer is needed', `${name}: ${question}`, REQUESTS);
    return done(id, `Waiting for the requester: ${question}`, LOG_STAMPS);
  }
  if (cmd.action === 'answer') {
    if (requestStage(r) !== 'Waiting for requester' || r.status !== 'On Hold') refuse('This request is not waiting for an answer.', 409);
    if (!mine(cmd, r.submittedBy) && !heads(cmd, r.targetDept)) refuse('Only the person who asked can answer.', 403);
    const answer = reasonOf(cmd);
    const waits = Array.isArray(r.waits) ? [...r.waits as Row[]] : [];
    const last = waits.pop() || {};
    // The clock stood still: the days waited are added to the due date.
    const waited = workDays(dubaiDay(last.from), cmd.today, cmd.policy);
    const due = requestDue(r) ? addWorkDays(requestDue(r), waited, cmd.policy) : '';
    saveOrgRequest(cmd.db, id, { status: r.assignedTo ? 'In Progress' : 'Approved', waits: [...waits, { ...last, to: cmd.now, answer, days: waited }], dueDate: due, history: say(cmd, r, 'Answered', answer) });
    saveOrgFiles(cmd, cmd.body.files, id);
    alertPeople(cmd, [r.assignedTo || last.by], 'The requester answered', `${name}: ${answer}`, REQUESTS);
    return done(id, `Answered: ${answer}${waited ? `. Due date moved by ${waited} working day${waited === 1 ? '' : 's'}` : ''}`, LOG_STAMPS);
  }
  if (cmd.action === 'done') {
    running(); worker();
    if (!r.assignedTo) refuse('Assign the request first.', 409);
    const note = clean(cmd.body.reason, 1000);
    saveOrgFiles(cmd, cmd.body.files, id);
    saveOrgRequest(cmd.db, id, { status: 'Completed', doneAt: cmd.now, doneBy: cmd.username, resolution: note, history: say(cmd, r, 'Done', note) });
    alertPeople(cmd, asker, 'Your request is done. Please rate it', [name, note].filter(Boolean).join(': '), REQUESTS);
    alertPeople(cmd, namesIn(r.watchers), 'A request you follow is done', [name, note].filter(Boolean).join(': '), REQUESTS);
    return done(id, `Done${note ? `: ${note}` : ''}`, LOG_STAMPS);
  }
  if (cmd.action === 'rate') {
    if (requestStage(r) !== 'Done') refuse('Rate a request after it is done.', 409);
    if (!mine(cmd, r.submittedBy)) refuse('Only the person who asked can rate it.', 403);
    const rating = num(cmd.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) refuse('Choose a rating from 1 to 5.');
    const note = clean(cmd.body.note, 1000);
    saveOrgRequest(cmd.db, id, { rating, ratingNote: note, ratedAt: cmd.now, history: say(cmd, r, 'Rated', `${rating} of 5`) });
    alertPeople(cmd, [r.assignedTo], 'Your work was rated', `${name}: ${rating} of 5${note ? `, ${note}` : ''}`, REQUESTS);
    return done(id, `Rated ${rating} of 5${note ? `: ${note}` : ''}`, LOG_STAMPS);
  }
  if (cmd.action === 'withdraw') {
    if (!mine(cmd, r.submittedBy)) refuse('Only the person who asked can withdraw it.', 403);
    if (['Done', 'Rejected', 'Withdrawn'].includes(requestStage(r))) refuse('This request is closed.', 409);
    const reason = reasonOf(cmd);
    alertPeople(cmd, [r.assignedTo], 'Request withdrawn', `${name}: ${reason}`, REQUESTS);
    saveOrgRequest(cmd.db, id, { status: 'Withdrawn', waitingFor: '', closedAt: cmd.now, history: say(cmd, r, 'Withdrawn', reason) });
    return done(id, `Withdrawn: ${reason}`, LOG_STAMPS);
  }
  if (cmd.action === 'delete') {
    if (r.status !== 'Draft') refuse('Only a draft can be deleted. Withdraw the request instead.', 409);
    if (!mine(cmd, r.submittedBy)) refuse('Only the person who wrote this draft can delete it.', 403);
    cmd.db.run('DELETE FROM requests WHERE id = ?', [id]);
    cmd.db.run('DELETE FROM org_files WHERE recordId = ?', [id]);
    return done(id, `Draft deleted: ${text(r.title)}`, LOG_STAMPS);
  }
  return unknown();
};

/* ── The service catalogue ─────────────────────────────────────────────── */

const CATALOGUE = '/services-catalogue';
const levelOf = (value: unknown, draft = false): number | null => {
  if (text(value) === '') return draft ? null : refuse('Enter the service level.');
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 120 ? n : refuse('Enter the service level in whole working days (0 is the same day).');
};
/** Sends a service to its next check; the department head's own service goes straight to Strategy. */
function checkService(cmd: OrgCommand, id: string, chain: string[]) {
  const s = orgRecords(cmd.db, 'service').find(row => row.id === id)!;
  const about = { requester: s.askedBy || s.createdBy, dept: s.dept };
  const own = stepHolders(cmd.accounts, DEPT_HEAD, { requester: '', dept: s.dept }).some(user => user.username === cmd.username);
  const step = nextStep(cmd, chain.filter(item => !(item === DEPT_HEAD && own)), 0, about, []);
  saveOrgRecord(cmd.db, 'service', id, { chain, waitingFor: step, waitingSince: cmd.now, sentAt: cmd.now, status: s.live ? s.status : 'Under review' }, cmd.now);
  alertStep(cmd, 'services', id, s.live ? 'New service level to approve' : 'Service to approve', CATALOGUE);
}
const services: Handler = cmd => {
  const list = orgRecords(cmd.db, 'service');
  if (cmd.action === 'save' || cmd.action === 'send') {
    const id = clean(cmd.body.id, 140);
    const old = id ? list.find(s => s.id === id) || refuse('Service not found.', 404) : null;
    const draft = cmd.action === 'save';
    const dept = oneOf(cmd.body.dept, [...ORG_DEPARTMENTS.map(item => item.name), 'Management'], 'department');
    if (!inTeam(cmd, dept)) refuse(`Only ${dept} can add its services.`, 403);
    if (old && !heads(cmd, old.dept) && !mine(cmd, old.createdBy)) refuse('Only the department head can change this service.', 403);
    if (old?.waitingFor) refuse('This service is being checked. Wait for the decision.', 409);
    if (old?.live && !heads(cmd, old.dept)) refuse('Only the department head can change a live service.', 403);
    const name = clean(cmd.body.name, 120) || refuse('Enter the name.');
    if (list.some(s => s.id !== id && s.status !== 'Retired' && s.dept === dept && same(s.name, name))) refuse(`${dept} already has this service.`, 409);
    const values: Row = {
      name, dept, who: draft && !cmd.body.who ? WHO[0] : oneOf(cmd.body.who, WHO, 'people who can ask'), approval: draft && !cmd.body.approval ? APPROVALS[0] : oneOf(cmd.body.approval, APPROVALS, 'approval'),
      fields: fieldsOf({ fields: cmd.body.fields }).join(', ') || (draft ? '' : refuse('Enter the form fields.')), fieldsSet: true, ...(cmd.body.doneBy !== undefined ? { doneBy: account(cmd, cmd.body.doneBy)?.username || '' } : {}),
    };
    if (old?.live) {
      if (dept !== old.dept) refuse('A live service stays in its department. Retire it and add a new one.', 409);
      saveOrgRecord(cmd.db, 'service', id, { ...values, ...(old.link ? { approval: old.approval, fields: old.fields, fieldsSet: false } : {}), updatedAt: cmd.now, updatedBy: cmd.username }, cmd.now);
      const level = text(cmd.body.level) === '' ? null : levelOf(cmd.body.level);
      if (level === null || level === old.level) return done(id, `Changed: ${name}`);
      saveOrgRecord(cmd.db, 'service', id, { newLevel: level, askedBy: cmd.username }, cmd.now);
      checkService(cmd, id, [STRATEGY_STEP]);
      return done(id, `Changed: ${name}. New service level ${levelText({ level })} sent to Strategy`);
    }
    const key = id || nextOrgNumber(cmd.db, list.map(s => s.id), 'SVC-');
    saveOrgRecord(cmd.db, 'service', key, { ...(old ? {} : { createdBy: cmd.username, live: false }), ...values, level: levelOf(cmd.body.level, draft), status: 'Draft' }, cmd.now);
    if (draft) return done(key, `Draft saved: ${name}`);
    checkService(cmd, key, [DEPT_HEAD, STRATEGY_STEP]);
    return done(key, `Sent for approval: ${name}`);
  }
  const s = list.find(item => item.id === idOf(cmd)) || refuse('Service not found.', 404);
  const id = text(s.id);
  const owner = s.askedBy || s.createdBy;
  if (DECISIONS.includes(cmd.action)) {
    const made = decision(cmd, s, owner);
    const steps = [...stepsOf(s), made.line];
    const chain = Array.isArray(s.chain) ? s.chain.map(text) : [];
    const said = steps.filter(step => text(step.at) >= text(s.sentAt) && step.result === 'Approved').map(step => step.by);
    const next = made.result === 'Approved' ? nextStep(cmd, chain, chain.indexOf(text(s.waitingFor)) + 1, { requester: owner, dept: s.dept }, said) : '';
    const over = { newLevel: undefined, askedBy: undefined };
    saveOrgRecord(cmd.db, 'service', id, {
      steps, waitingFor: next, waitingSince: next ? cmd.now : '', ...(next ? {} : s.live ? { ...over, ...(made.result === 'Approved' ? { level: s.newLevel } : {}) } : made.result === 'Approved' ? { live: true, status: 'Live', liveAt: cmd.now } : { status: 'Draft', note: made.reason }),
    }, cmd.now);
    if (next) alertStep(cmd, 'services', id, 'Service to approve', CATALOGUE);
    alertPeople(cmd, [owner], `Service ${made.result.toLowerCase()}`, [text(s.name), made.reason].filter(Boolean).join(': '), CATALOGUE);
    return done(id, `${made.result} (${text(s.waitingFor)})${made.reason ? `: ${made.reason}` : ''}`);
  }
  if (cmd.action === 'level') {
    if (!heads(cmd, s.dept)) refuse('Only the department head can change the service level.', 403);
    if (!s.live || s.status === 'Retired') refuse('Only a live service has a service level to change.', 409);
    if (s.link) refuse('This service is measured on its own page.', 409);
    if (s.waitingFor) refuse('A change of this service is being checked already.', 409);
    const level = levelOf(cmd.body.level);
    if (level === s.level) refuse('This is the service level already.');
    saveOrgRecord(cmd.db, 'service', id, { newLevel: level, askedBy: cmd.username }, cmd.now);
    checkService(cmd, id, [STRATEGY_STEP]);
    return done(id, `New service level asked: ${levelText({ level })}${cmd.body.reason ? `, ${clean(cmd.body.reason, 500)}` : ''}`);
  }
  if (cmd.action === 'retire' || cmd.action === 'restore') {
    if (!heads(cmd, s.dept)) refuse('Only the department head can do that.', 403);
    if (s.waitingFor) refuse('A change of this service is being checked. Wait for the decision.', 409);
    const retire = cmd.action === 'retire';
    if (!s.live || (s.status === 'Retired') === retire) refuse(retire ? 'Only a live service can be retired.' : 'This service is open already.', 409);
    const reason = retire ? reasonOf(cmd) : '';
    saveOrgRecord(cmd.db, 'service', id, { status: retire ? 'Retired' : 'Live', note: reason }, cmd.now);
    return done(id, retire ? `Retired: ${reason}` : 'Opened again');
  }
  if (cmd.action === 'delete') {
    if (s.live || s.waitingFor) refuse('Only a draft can be deleted. Retire a live service.', 409);
    if (!heads(cmd, s.dept) && !mine(cmd, s.createdBy)) refuse('Only the person who wrote this draft can delete it.', 403);
    cmd.db.run('DELETE FROM org_records WHERE id = ?', [id]);
    cmd.db.run('DELETE FROM org_files WHERE recordId = ?', [id]);
    return done(id, `Draft deleted: ${text(s.name)}`);
  }
  return unknown();
};

/* ── Budget transfers ──────────────────────────────────────────────────── */

const BUDGET = '/budget-management';
const MONEY_STAMPS = ['finance_budgets', 'finance_budget_history'];
/** Moves the money: both budget lines, the plan behind each and Finance's own history change together. */
export function applyTransfer(cmd: OrgCommand, t: Row) {
  const amount = num(t.amount);
  for (const [lineId, delta, other] of [[t.fromLine, -amount, `${t.toDept}, ${t.toName}`], [t.toLine, amount, `${t.fromDept}, ${t.fromName}`]] as const) {
    const row = queryById(cmd.db, 'finance_budgets', text(lineId));
    if (!row || Number(row.isDeleted || 0) || row.status !== 'Active') refuse('One of the budget lines is not active any more.', 409);
    const saved = parseData(row!.data);
    let allocated = Math.round((num(row!.allocated) + delta) * 100) / 100;
    if (isBudgetPlanRow(row!)) {
      // A plan is added up from its items on every save, so the transfer is an item of the plan.
      const item: BudgetPlanItem = { id: text(t.id), code: 'TRANSFER', category: 'Budget transfer', name: `Budget transfer ${text(t.id)}`, description: `${delta < 0 ? 'To' : 'From'} ${other}: ${text(t.reason)}`, quantity: 1, unit: 'transfer', unitPrice: delta, totalAmount: delta, priority: 'Medium' };
      saved.items = [...(saved.items as BudgetPlanItem[]), item];
      allocated = Math.round(budgetPlanTotal(saved as { items: BudgetPlanItem[] }) * 100) / 100;
    }
    const remaining = Math.round((allocated - num(row!.spent) - num(saved.pendingAmount)) * 100) / 100;
    const data = { ...saved, totalAllocated: allocated, remainingAmount: remaining, purchasePostingVersion: num(saved.purchasePostingVersion) + 1 };
    cmd.db.run('UPDATE finance_budgets SET allocated = ?, remaining = ?, data = ? WHERE id = ?', [allocated, remaining, JSON.stringify(data), text(lineId)]);
    const entry: Row = { id: `BH-${randomUUID()}`, budgetId: lineId, date: cmd.now, requestId: t.id, amount: delta, department: row!.dept, action: 'Adjustment', description: `Transfer ${text(t.id)} ${delta < 0 ? 'to' : 'from'} ${other}: ${text(t.reason)}`, approvedBy: cmd.actorName };
    cmd.db.run('INSERT INTO finance_budget_history (id, budgetId, date, requestId, amount, department, action, description, approvedBy, data) VALUES (?,?,?,?,?,?,?,?,?,?)', [...['id', 'budgetId', 'date', 'requestId', 'amount', 'department', 'action', 'description', 'approvedBy'].map(key => entry[key] as string | number), JSON.stringify(entry)]);
  }
}
const transfers: Handler = cmd => {
  const list = orgRecords(cmd.db, 'transfer');
  const lines = budgetLineRows(cmd.db).filter(line => line.status === 'Active' && line.year === cmd.today.slice(0, 4));
  const check = (from: string, amount: number, except = '') => {
    const line = lines.find(item => item.id === from) || refuse('The budget line to take from is not active.', 409);
    const promised = list.filter(t => t.waitingFor && t.fromLine === from && t.id !== except).reduce((sum, t) => sum + num(t.amount), 0);
    const free = Math.round((line.budget - line.committed - line.spent - promised) * 100) / 100;
    if (amount > free) refuse(`Only ${aed(Math.max(0, free))} is free in ${line.department}, ${line.line}${promised ? ` (${aed(promised)} waits in other transfers)` : ''}.`, 409);
  };
  if (cmd.action === 'save' || cmd.action === 'send') {
    if (!isManagerRole(cmd.me) && !cmd.org) refuse('Only a manager can ask for a budget transfer.', 403);
    const id = clean(cmd.body.id, 140);
    const old = id ? list.find(t => t.id === id) || refuse('Transfer not found.', 404) : null;
    if (old && (!mine(cmd, old.createdBy) || old.waitingFor || !['Draft', 'Returned'].includes(text(old.status)))) refuse('Only your own draft or returned transfer can be changed.', 409);
    const draft = cmd.action === 'save';
    const line = (key: unknown, label: string) => lines.find(item => item.id === text(key)) || (draft && !text(key) ? undefined : refuse(`Choose the ${label}.`));
    const from = line(cmd.body.fromLine, 'line to take from');
    const to = line(cmd.body.toLine, 'line to give to');
    if (from && to && from.id === to.id) refuse('Choose two different lines.');
    const amount = amountField(cmd.body.amount, 'amount', { optional: draft });
    if (!draft && amount <= 0) refuse('Enter a valid amount.');
    const reason = clean(cmd.body.reason, 1000) || (draft ? '' : refuse('Enter the reason.'));
    const wide = cmd.org || inDepartment(cmd.me, 'Finance', 'Accounting');
    if (!wide && from && to && ![from.department, to.department].includes(departmentName(cmd.me.dept))) refuse('Ask for a transfer to or from your own department.', 403);
    if (!draft) check(from!.id, amount, id);
    const key = id || nextOrgNumber(cmd.db, list.map(t => t.id), 'TR-');
    const chain = from && to ? transferChain(from.department === to.department, amount, cmd.settings) : [];
    const about = { requester: cmd.username, dept: 'Finance' };
    const step = draft ? '' : nextStep(cmd, chain, 0, about, []);
    saveOrgRecord(cmd.db, 'transfer', key, {
      ...(old ? {} : { createdBy: cmd.username, createdName: cmd.actorName }), fromDept: from?.department || clean(cmd.body.fromDept, 80), fromLine: from?.id || '', fromName: from?.line || '', toDept: to?.department || clean(cmd.body.toDept, 80), toLine: to?.id || '', toName: to?.line || '',
      amount, reason, chain, steps: [], financeBy: '', waitingFor: step, waitingSince: step ? cmd.now : '', sentAt: draft ? '' : cmd.now, status: draft ? 'Draft' : 'Waiting',
    }, cmd.now);
    if (!draft) alertStep(cmd, 'transfers', key, 'Budget transfer to approve', BUDGET);
    return done(key, `${draft ? 'Draft saved' : 'Sent to Finance'}: ${aed(amount)}${from && to ? ` from ${from.department} to ${to.department}` : ''}`);
  }
  const t = list.find(item => item.id === idOf(cmd)) || refuse('Transfer not found.', 404);
  const id = text(t.id);
  const title = `${id} ${aed(t.amount)} from ${text(t.fromDept)} to ${text(t.toDept)}`;
  if (DECISIONS.includes(cmd.action)) {
    const made = decision(cmd, t, t.createdBy);
    if (t.waitingFor === GM_STEP && isPerson(cmd.me, t.financeBy) && !cmd.covering.length) refuse('Finance signed this with your account. Somebody else must give the last yes.', 403);
    const chain = Array.isArray(t.chain) ? t.chain.map(text) : [FINANCE_STEP, GM_STEP];
    // Two signatures mean two people, so the last step is never skipped.
    const next = made.result === 'Approved' ? chain[chain.indexOf(text(t.waitingFor)) + 1] || '' : '';
    if (made.result === 'Approved') check(text(t.fromLine), num(t.amount), id);
    if (made.result === 'Approved' && !next) applyTransfer(cmd, t);
    saveOrgRecord(cmd.db, 'transfer', id, {
      steps: [...stepsOf(t), made.line], waitingFor: next, waitingSince: next ? cmd.now : '', ...(t.waitingFor === FINANCE_STEP && made.result === 'Approved' ? { financeBy: cmd.username } : {}),
      status: next ? 'Waiting' : made.result === 'Approved' ? 'Applied' : made.result, ...(made.result === 'Approved' && !next ? { appliedAt: cmd.now } : {}), note: made.reason,
    }, cmd.now);
    if (next) alertStep(cmd, 'transfers', id, 'Budget transfer to approve', BUDGET);
    alertPeople(cmd, [t.createdBy], next ? 'Finance approved your transfer' : made.result === 'Approved' ? 'Budget transfer applied' : `Budget transfer ${made.result.toLowerCase()}`, [title, made.reason].filter(Boolean).join(': '), BUDGET);
    return done(id, `${made.result} (${text(t.waitingFor)})${!next && made.result === 'Approved' ? `, applied: ${title}` : ''}${made.reason ? `: ${made.reason}` : ''}`, !next && made.result === 'Approved' ? MONEY_STAMPS : []);
  }
  if (!mine(cmd, t.createdBy)) refuse('Only the person who asked can do that.', 403);
  if (cmd.action === 'withdraw') {
    if (!t.waitingFor) refuse('Only a transfer that waits can be withdrawn.', 409);
    saveOrgRecord(cmd.db, 'transfer', id, { status: 'Withdrawn', waitingFor: '', note: reasonOf(cmd) }, cmd.now);
    return done(id, `Withdrawn: ${reasonOf(cmd)}`);
  }
  if (cmd.action === 'delete') {
    if (t.status !== 'Draft') refuse('Only a draft can be deleted.', 409);
    cmd.db.run('DELETE FROM org_records WHERE id = ?', [id]);
    return done(id, `Draft deleted: ${title}`);
  }
  return unknown();
};

/* ── Rules, reports and notes ──────────────────────────────────────────── */

const settings: Handler = cmd => {
  if (!cmd.org) refuse('Only the General Manager can change these rules.', 403);
  const before = orgSettings(cmd.db) as unknown as Row;
  const next: Row = { ...before };
  for (const key of Object.keys(ORG_SETTINGS)) if (cmd.body[key] !== undefined) {
    const n = amountField(cmd.body[key], 'value');
    next[key] = n > 0 ? n : refuse('Every rule needs a value above zero.');
  }
  if (num(next.warnAt) >= num(next.stopAt)) refuse('The warning must come before the stop.');
  if (num(next.stopAt) > 200 || num(next.watchAt) > 100) refuse('Enter a valid percentage.');
  const changed = Object.keys(ORG_SETTINGS).filter(key => next[key] !== before[key]);
  if (!changed.length) refuse('Nothing was changed.');
  saveOrgRecord(cmd.db, 'settings', 'ORG-SETTINGS', { ...next, updatedBy: cmd.username, updatedAt: cmd.now }, cmd.now);
  return done('ORG-SETTINGS', `Rules changed: ${changed.map(key => `${key} ${before[key]} → ${next[key]}`).join(', ')}`);
};
const reports: Handler = cmd => {
  if (!seesNumbers(cmd.me)) refuse('Reports are for managers.', 403);
  const saved = orgRecords(cmd.db, 'report');
  if (cmd.action === 'save') {
    const id = clean(cmd.body.id, 140);
    const standard = id.startsWith('std:') ? REPORT_TYPES.find(type => `std:${type.id}` === id) || refuse('Report not found.', 404) : null;
    const old = id && !standard ? saved.find(row => row.id === id) || refuse('Report not found.', 404) : null;
    if ((standard && !cmd.org) || (old && !cmd.org && !mine(cmd, old.createdBy))) refuse('Only the General Manager or the person who added this report can change it.', 403);
    const type = standard || REPORT_TYPES.find(item => item.id === text(cmd.body.type || old?.type)) || refuse('Choose the report.');
    const owner = text(cmd.body.owner) ? account(cmd, cmd.body.owner) || refuse('Choose the owner.') : undefined;
    if (owner && !seesNumbers({ ...owner })) refuse(`${owner.name} cannot open reports. Choose a manager.`);
    const schedule = oneOf(cmd.body.schedule || SCHEDULES[0], SCHEDULES, 'schedule');
    if (schedule !== SCHEDULES[0] && !owner) refuse('A scheduled report needs an owner who receives it.');
    const key = id || nextOrgNumber(cmd.db, saved.map(row => row.id), 'RPT-');
    const name = clean(cmd.body.name, 120) || text(old?.name) || type.name;
    saveOrgRecord(cmd.db, 'report', key, { type: type.id, name, owner: owner?.username || '', schedule, since: cmd.today, ...(old || standard ? {} : { createdBy: cmd.username }) }, cmd.now);
    alertPeople(cmd, [owner?.username], 'A report is yours', `${name}, ${schedule.toLowerCase()}`, '/reports');
    return done(key, `${old || standard ? 'Changed' : 'Added'}: ${name}, ${schedule.toLowerCase()}${owner ? `, ${owner.name}` : ''}`);
  }
  if (cmd.action === 'ran') {
    const id = idOf(cmd);
    if (!saved.some(row => row.id === id) && !REPORT_TYPES.some(type => `std:${type.id}` === id)) refuse('Report not found.', 404);
    saveOrgRecord(cmd.db, 'report-run', `RUN:${id}`, { at: cmd.now, by: cmd.actorName, ...(cmd.org ? { table: undefined } : {}) }, cmd.now);
    return done(id, 'Report run');
  }
  if (cmd.action === 'delete') {
    const old = saved.find(row => row.id === idOf(cmd) && !text(row.id).startsWith('std:')) || refuse('Only a report somebody added can be deleted.', 409);
    if (!cmd.org && !mine(cmd, old.createdBy)) refuse('Only the person who added this report can delete it.', 403);
    cmd.db.run('DELETE FROM org_records WHERE id IN (?, ?)', [text(old.id), `RUN:${text(old.id)}`]);
    return done(text(old.id), `Deleted: ${text(old.name)}`);
  }
  return unknown();
};
/** Whether this account may write on a record. */
function mayNote(cmd: OrgCommand, area: string, id: string): string | false {
  if (area === 'approvals') return cmd.mayDecide && id;
  if (area === 'requests') {
    const r = requestRows(cmd.db).find(row => row.id === id);
    const step = orgSteps(cmd.db, cmd.accounts).find(item => item.id === id);
    return !!r && (cmd.org || mine(cmd, r.submittedBy) || mine(cmd, r.assignedTo) || (r.status !== 'Draft' && namesIn(r.watchers).some(who => mine(cmd, who))) || inTeam(cmd, r.targetDept) || !!step?.holders.some(user => same(user.username, cmd.username))) && text(r.title);
  }
  if (area === 'services') { const s = orgRecords(cmd.db, 'service').find(row => row.id === id); return !!s && (inTeam(cmd, s.dept) || mine(cmd, s.createdBy)) && text(s.name); }
  if (area === 'budget') return seesNumbers(cmd.me) && (cmd.org || inDepartment(cmd.me, 'Finance', 'Accounting') || departmentName(cmd.me.dept) === id) && id;
  if (area === 'transfers') { const t = transfersFor(cmd.db, cmd.me, new Set(orgSteps(cmd.db, cmd.accounts).filter(item => item.holders.some(user => same(user.username, cmd.username))).map(item => item.id))).find(row => row.id === id); return !!t && id; }
  if (area === 'departments') return seesNumbers(cmd.me) && (cmd.org || departmentName(cmd.me.dept) === id) && id;
  if (area === 'reports') return seesNumbers(cmd.me) && (id.startsWith('std:') || orgRecords(cmd.db, 'report').some(row => row.id === id)) && id;
  if (area === 'delegations') return queryAll(cmd.db, 'approval_delegations').some(row => row.id === id && (cmd.org || same(row.delegator, cmd.username) || same(row.delegate, cmd.username) || (isManagerRole(cmd.me) && inDepartment(cmd.me, 'HR', 'Human Resources')))) && id;
  return false;
}
const notes: Handler = cmd => {
  const id = idOf(cmd);
  const title = mayNote(cmd, text(cmd.body.area), id) || refuse('You cannot write on this record.', 403);
  if (cmd.action === 'comment') {
    const words = clean(cmd.body.text, 2000) || refuse('Write a comment.');
    saveOrgRecord(cmd.db, 'comment', `COM-${randomUUID()}`, { recordId: id, text: words, by: cmd.username, name: cmd.actorName, date: cmd.now }, cmd.now);
    if (cmd.body.area === 'requests') {
      const r = requestRows(cmd.db).find(row => row.id === id)!;
      alertPeople(cmd, [r.submittedBy, r.assignedTo], 'New comment on a request', `${id} ${title}: ${words}`, REQUESTS);
    }
    return done(id, `Comment: ${words}`);
  }
  if (cmd.action === 'attach') {
    const count = saveOrgFiles(cmd, cmd.body.files, id);
    return done(id, count ? `${count} file${count === 1 ? '' : 's'} added` : refuse('Choose a file.'));
  }
  return unknown();
};

export const ORG_HANDLERS: Record<string, Handler> = { requests, services, transfers, settings, reports, notes };
