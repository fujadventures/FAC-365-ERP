import { randomBytes, randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { lineManager } from '@/lib/asset-server';
import { amountField, saveRow, tableRows, unpack } from '@/lib/marketing-server';
import { clean, isActor, refuse, type CommandResult, type Row } from '@/lib/project-records';
import {
  bestCert, certStage, day, HEAD, invoicesFor, invoiceTotal, isOnline, LINE, missingFor, needsFirst, num, OPEN_ENROLMENT, outcomeOf, overlaps, owingOf, PAYMENT, roleRules, round2, SEATED, seatsTaken, sessionEnd, shiftDays, text, waitlistOf, WHY, shortDays, trainersOf, unmarkedDays } from '@/lib/training-rules';
import { activeStaff, alertPeople, alertSeat, live, logTraining, namedGroups, offDaysOf, saveTrainingRecord, trainingRecords, type TrainingCommand } from '@/lib/training-server';

/*
 * How a person moves through a course: asking, the approvals, the seat, the
 * waiting list, passing or failing, and the courses the rules hand out by
 * themselves. Every page action and the daily job use these same steps.
 */

export type Handler = (cmd: TrainingCommand) => CommandResult;
export const done = (target: string, details: string, stamps: string[], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
export const unknown = () => refuse('Unknown action.');
export const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
export const secret = () => randomBytes(12).toString('hex');
export const idOf = (cmd: TrainingCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
export const reasonOf = (cmd: TrainingCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
export const yes = (value: unknown) => value === true || /^(yes|true|1)$/i.test(String(value ?? ''));
export const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
export const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e5 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !n) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};
export const mustHead = (cmd: TrainingCommand, what: string) => { if (!cmd.seats.includes(HEAD)) refuse(`Only the ${HEAD} can ${what}.`, 403); };
export const row = (cmd: TrainingCommand, table: string, key: string, name: string): Row => {
  const found = key && queryById(cmd.db, table, key);
  return found && !Number(found.softDeleted || 0) ? unpack(found) : refuse(`${name} not found.`, 404);
};
export const record = (cmd: TrainingCommand, kind: string, key: string, name: string): Row => trainingRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
export const courseOf = (cmd: TrainingCommand, value: unknown = cmd.body.courseId) => row(cmd, 'training_courses', clean(value, 140) || refuse('Choose the course.'), 'Course');
export const sessionOf = (cmd: TrainingCommand, value: unknown = cmd.body.id) => row(cmd, 'training_batches', clean(value, 140) || refuse('Choose the class.'), 'Class');
export const enrolmentOf = (cmd: TrainingCommand, value: unknown = cmd.body.id) => row(cmd, 'training_enrollments', clean(value, 140) || refuse('Choose the enrolment.'), 'Enrolment');
export const stamped = (cmd: TrainingCommand) => ({ createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now });

/** The next number of a series, for example TINV-26-088. The history is read too, so a removed number never comes back. */
export function nextNo(cmd: Pick<TrainingCommand, 'db'>, refs: unknown[], prefix: string, width = 3): string {
  const old = cmd.db.exec('SELECT DISTINCT details FROM training_audit_log WHERE details LIKE ?', [`%${prefix}%`])[0]?.values.flat().map(value => String(value).match(new RegExp(`${prefix}(\\d+)`))?.[0]) || [];
  const top = [...refs, ...old].reduce<number>((max, ref) => { const n = text(ref).startsWith(prefix) ? Number(text(ref).slice(prefix.length)) : NaN; return Number.isInteger(n) ? Math.max(max, n) : max; }, 0);
  return prefix + String(top + 1).padStart(width, '0');
}

/* ── People ────────────────────────────────────────────────────────────── */

export interface Person { id: string; name: string; kind: 'Staff' | 'Outside'; group: string; active: boolean }
export function personOf(cmd: Pick<TrainingCommand, 'db'>, value: unknown): Person {
  const id = clean(value, 140) || refuse('Choose the trainee.');
  const employee = activeStaff(cmd.db).find(item => item.id === id);
  if (employee) return { id, name: text(employee.name), kind: 'Staff', group: text(employee.dept), active: true };
  const outside = live(cmd.db, 'training_students').find(item => item.id === id) || refuse('Trainee not found.', 404);
  return { id, name: text(outside.name), kind: 'Outside', group: text(outside.company) || 'Private', active: outside.status !== 'Inactive' };
}
/** The certificates, results and forms the "needs first" rule looks at. */
export const learned = (cmd: Pick<TrainingCommand, 'db'>) => ({ courses: live(cmd.db, 'training_courses'), certificates: tableRows(cmd.db, 'training_certificates'), enrollments: tableRows(cmd.db, 'training_enrollments'), fitness: trainingRecords(cmd.db, 'fitness') });

/* ── Seats ─────────────────────────────────────────────────────────────── */

const joinable = (session: Row, today: string) => ['Planned', 'Open'].includes(text(session.status)) && day(session.startDate) >= today;
const others = (cmd: Pick<TrainingCommand, 'db'>, item: Row) => {
  const all = tableRows(cmd.db, 'training_enrollments');
  const sessions = tableRows(cmd.db, 'training_batches');
  return all.filter(other => other.id !== item.id && other.studentId === item.studentId && other.status === 'Enrolled').flatMap(other => sessions.filter(session => session.id === other.batchId && session.status !== 'Cancelled'));
};
export const clashFor = (cmd: Pick<TrainingCommand, 'db'>, item: Row, session: Row) => others(cmd, item).find(other => overlaps(other, session));

/** Keeps the seat count the dashboards read. */
export function countSeats(cmd: Pick<TrainingCommand, 'db'>, sessionId: unknown) {
  if (text(sessionId) && queryById(cmd.db, 'training_batches', text(sessionId))) saveRow(cmd.db, 'training_batches', text(sessionId), { enrolledCount: seatsTaken(tableRows(cmd.db, 'training_enrollments'), sessionId) });
}
function seat(cmd: TrainingCommand, item: Row, status: 'Enrolled' | 'Waitlisted', session?: Row): string {
  const code = text(session?.code);
  saveRow(cmd.db, 'training_enrollments', text(item.id), { status, waitingFor: '', batchId: session?.id || '', batchName: code, waitSince: status === 'Waitlisted' ? cmd.now : '', updatedDate: cmd.now });
  Object.assign(item, { status, batchId: session?.id || '', batchName: code });
  if (session) countSeats(cmd, session.id);
  const words = status === 'Enrolled' ? session ? `${code}, starts ${day(session.startDate)}` : 'you can start now' : session ? `${code} is full, you are on the waiting list` : 'you are on the waiting list for the next class';
  alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : ''], status === 'Enrolled' ? 'You are enrolled' : 'Waiting list', `${text(item.courseName)}: ${words}`);
  return status;
}

/** Gives an approved (or paid, or automatic) enrolment its seat: the chosen class, else the first open one, else the waiting list. */
export function place(cmd: TrainingCommand, item: Row): string {
  const course = courseOf(cmd, item.courseId);
  if (isOnline(course)) return seat(cmd, item, 'Enrolled');
  const all = tableRows(cmd.db, 'training_enrollments');
  const own = tableRows(cmd.db, 'training_batches').filter(session => session.courseId === course.id && joinable(session, cmd.today) && (item.kind === 'Staff' || yes(session.outside)) && !clashFor(cmd, item, session))
    .sort((a, b) => text(a.startDate).localeCompare(text(b.startDate)));
  const free = (session: Row) => seatsTaken(all, session.id) < num(session.capacity) && !waitlistOf(all, session.id).some(other => other.id !== item.id);
  const chosen = own.find(session => session.id === item.batchId);
  if (chosen) return seat(cmd, item, free(chosen) ? 'Enrolled' : 'Waitlisted', chosen);
  const open = own.filter(session => session.status === 'Open');
  const next = open.find(free);
  return next ? seat(cmd, item, 'Enrolled', next) : seat(cmd, item, 'Waitlisted', open[0]);
}

/**
 * Fills free seats: the class's own waiting list first, then the people who wait for any class of the course.
 * The students of a school are never moved one by one: Training moves the group.
 */
export function promote(cmd: TrainingCommand, sessionId: unknown, except: unknown[] = []): number {
  const session = text(sessionId) ? queryById(cmd.db, 'training_batches', text(sessionId)) : null;
  if (!session || !joinable(unpack(session), cmd.today)) { countSeats(cmd, sessionId); return 0; }
  const held = unpack(session);
  let moved = 0;
  const all = tableRows(cmd.db, 'training_enrollments');
  const anywhere = held.status === 'Open' ? all.filter(item => item.courseId === held.courseId && item.status === 'Waitlisted' && !text(item.batchId)).sort((a, b) => text(a.waitSince).localeCompare(text(b.waitSince))) : [];
  for (const item of [...waitlistOf(all, held.id), ...anywhere].filter(row => !text(row.bookingId))) {
    if (seatsTaken(tableRows(cmd.db, 'training_enrollments'), held.id) >= num(held.capacity)) break;
    if (except.includes(item.id) || clashFor(cmd, item, held) || (item.kind === 'Outside' && !yes(held.outside))) continue;
    seat(cmd, item, 'Enrolled', held);
    logTraining(cmd, 'enrolments', item.id, 'seat', `${text(item.studentName)} moved up from the waiting list to ${text(held.code)}`);
    moved++;
  }
  countSeats(cmd, held.id);
  return moved;
}

/* ── Asking and approving ──────────────────────────────────────────────── */

const step = (item: Row, seatName: string, who: string, at: string, decision: string, reason = '') => [...(Array.isArray(item.steps) ? item.steps : []), { seat: seatName, who, at, decision, reason }];

/** The Training Manager's step, unless the person acting now already holds that seat for somebody else's request. */
export function toTraining(cmd: TrainingCommand, item: Row, managerSigned: boolean): string {
  const own = cmd.empId === item.studentId || isActor(cmd, item.studentName);
  if (cmd.seats.includes(HEAD) && !own) {
    const steps = step(item, HEAD, cmd.actorName, cmd.now, 'Approved');
    saveRow(cmd.db, 'training_enrollments', text(item.id), { steps });
    return place(cmd, Object.assign(item, { steps }));
  }
  const patch = { status: managerSigned ? 'Manager approved' : 'Requested', waitingFor: HEAD, waitingSince: cmd.now, updatedDate: cmd.now };
  saveRow(cmd.db, 'training_enrollments', text(item.id), patch);
  Object.assign(item, patch);
  alertSeat(cmd, HEAD, 'Enrolment waits for you', `${text(item.studentName)} · ${text(item.courseName)}`);
  return patch.status;
}
export function signStep(cmd: TrainingCommand, item: Row, seatName: string, decision: string, reason = '') {
  item.steps = step(item, seatName, cmd.actorName, cmd.now, decision, reason);
  saveRow(cmd.db, 'training_enrollments', text(item.id), { steps: item.steps });
}

export interface Ask { person: Person; course: Row; session?: Row; why: string; reason?: string; auto?: boolean; bookingId?: string }
/** Writes a new enrolment and refuses a double one. The caller starts the chain. */
export function openEnrolment(cmd: TrainingCommand, ask: Ask): Row {
  const { person, course, session } = ask;
  if (!person.active) refuse(`${person.name} is marked inactive.`, 409);
  if (course.status !== 'Published') refuse(`${text(course.name)} is not published.`, 409);
  if (tableRows(cmd.db, 'training_enrollments').some(item => item.studentId === person.id && item.courseId === course.id && OPEN_ENROLMENT.includes(text(item.status)))) refuse(`${person.name} already has an open enrolment for ${text(course.name)}.`, 409);
  const missing = needsFirst(course, person.id, learned(cmd), cmd.today);
  if (missing) refuse(`${person.name} must finish "${missing}" before ${text(course.name)}.`, 409);
  if (session) {
    if (session.courseId !== course.id) refuse('This class belongs to another course.');
    if (!joinable(session, cmd.today)) refuse('This class no longer takes bookings.', 409);
    if (person.kind === 'Outside' && !yes(session.outside)) refuse('This class is for staff only.', 409);
    const clash = clashFor(cmd, { studentId: person.id }, session);
    if (clash) refuse(`${person.name} is already in ${text(clash.code)} on those days.`, 409);
  }
  const item: Row = {
    id: newId('ENR'), studentId: person.id, studentName: person.name, kind: person.kind, group: person.group, courseId: course.id, courseName: course.name, batchId: session?.id || '', batchName: text(session?.code), enrollDate: cmd.today,
    status: 'Requested', why: ask.why, reason: ask.reason || '', certMonths: num(course.validMonths), steps: [], waitingFor: '', ...(ask.auto ? { auto: true } : {}), ...(ask.bookingId ? { bookingId: ask.bookingId } : {}), ...stamped(cmd),
  };
  saveRow(cmd.db, 'training_enrollments', text(item.id), item);
  return item;
}
/** Sends an enrolment to the line manager, or past them when there is none, the setting is off, or they asked themselves. */
export function startChain(cmd: TrainingCommand, item: Row): string {
  const boss = cmd.settings.managerApproval ? lineManager(cmd.db, cmd.accounts, item.studentId) : undefined;
  if (!boss) return toTraining(cmd, item, false);
  if (isActor(cmd, boss.username)) { signStep(cmd, item, LINE, 'Approved'); return toTraining(cmd, item, true); }
  const patch = { waitingFor: LINE, managerUser: boss.username, managerName: boss.name, waitingSince: cmd.now };
  saveRow(cmd.db, 'training_enrollments', text(item.id), patch);
  Object.assign(item, patch);
  alertPeople(cmd, [boss.username], 'Training request waits for you', `${text(item.studentName)} · ${text(item.courseName)}`);
  return 'Requested';
}

/* ── Money of one enrolment ────────────────────────────────────────────── */

/** Only the enrolment's own invoices; a school's invoice stays when one student leaves. */
export const invoicesOf = (cmd: Pick<TrainingCommand, 'db'>, enrolmentId: unknown) => tableRows(cmd.db, 'training_invoices').filter(item => item.enrollmentId === enrolmentId && item.status !== 'Cancelled');
/** What still has to be paid before this enrolment is paid. */
export const owedOn = (cmd: Pick<TrainingCommand, 'db'>, item: Row) => invoicesFor(item, tableRows(cmd.db, 'training_invoices')).reduce((sum, invoice) => sum + owingOf(invoice), 0);
export function makeInvoice(cmd: TrainingCommand, input: { person: Pick<Person, 'id' | 'name'>; course: Row; enrolmentId?: string; booking?: Row; people?: number; amount: number; discount: number; vat: number; due: string }): Row {
  if (!input.amount) refuse('Enter the amount.');
  if (input.due < cmd.today) refuse('The due date has passed.');
  const sums = invoiceTotal(input.amount, input.discount, input.vat);
  const id = newId('INV');
  const invoiceNo = nextNo(cmd, tableRows(cmd.db, 'training_invoices').map(item => item.invoiceNo), `TINV-${cmd.today.slice(2, 4)}-`);
  const item: Row = {
    id, invoiceNo, studentId: input.person.id, studentName: input.person.name, courseId: input.course.id, courseName: input.course.name, enrollmentId: input.enrolmentId || '', amount: sums.total, net: sums.net, tax: sums.tax, vat: input.vat, fee: input.amount, discount: input.discount, ...(input.booking ? { bookingId: input.booking.id, people: input.people, email: input.booking.email } : {}),
    paid: 0, outstanding: sums.total, status: 'Unpaid', issueDate: cmd.today, dueDate: input.due, ...stamped(cmd),
  };
  saveRow(cmd.db, 'training_invoices', id, item);
  logTraining(cmd, 'budget', id, 'invoice', `${invoiceNo} · ${input.person.name} · ${aed(sums.total)}`);
  return item;
}
/** After a payment: an outside trainee whose invoices are all paid gets the seat. */
export function afterPayment(cmd: TrainingCommand, enrolmentId: unknown): string {
  const found = text(enrolmentId) && queryById(cmd.db, 'training_enrollments', text(enrolmentId));
  if (!found) return '';
  const item = unpack(found);
  if (owedOn(cmd, item) > 0) return text(item.status);
  if (item.waitingFor === PAYMENT) { signStep(cmd, item, PAYMENT, 'Paid'); return place(cmd, item); }
  return settle(cmd, item);
}

/** Ends an enrolment. Its unpaid invoice goes; on a part-paid one nothing more is asked for. */
export function endEnrolment(cmd: TrainingCommand, item: Row, reason: string, status = 'Cancelled') {
  const session = item.batchId;
  saveRow(cmd.db, 'training_enrollments', text(item.id), { status, waitingFor: '', outcome: reason, updatedDate: cmd.now });
  for (const invoice of invoicesOf(cmd, item.id)) saveRow(cmd.db, 'training_invoices', text(invoice.id), { ...(num(invoice.paid) ? { closed: owingOf(invoice) > 0 || !!invoice.closed } : { status: 'Cancelled' }), outstanding: 0, updatedDate: cmd.now });
  if (session) promote(cmd, session);
}

/* ── A school or a company with many students ──────────────────────────── */

export const groupMembers = (cmd: Pick<TrainingCommand, 'db'>, bookingId: unknown) => tableRows(cmd.db, 'training_enrollments').filter(item => !!text(bookingId) && item.bookingId === bookingId && !['Cancelled', 'Rejected'].includes(text(item.status)));
/**
 * Brings the school's invoice in line with the students it has now. An invoice
 * that got money stays as it is: added students go on a new one, and for
 * students who left the money goes back as a refund.
 */
export function billGroup(cmd: TrainingCommand, bookingId: unknown): Row | undefined {
  const booking = trainingRecords(cmd.db, 'booking').find(item => item.id === bookingId);
  if (!booking) return undefined;
  const members = groupMembers(cmd, booking.id);
  if (!members.length && booking.status !== 'Cancelled') saveTrainingRecord(cmd.db, 'booking', text(booking.id), { status: 'Cancelled', cancelledAt: cmd.now }, cmd.now);
  if (!num(booking.fee)) return undefined;
  const invoices = tableRows(cmd.db, 'training_invoices').filter(item => item.bookingId === booking.id && item.status !== 'Cancelled');
  const paid = invoices.filter(item => num(item.paid) > 0);
  if (!members.length) for (const item of paid.filter(item => owingOf(item))) saveRow(cmd.db, 'training_invoices', text(item.id), { closed: true, outstanding: 0, updatedDate: cmd.now });
  // A part-paid invoice asks only for the students who are still there, and never for less than was paid.
  for (const item of paid.filter(item => members.length && owingOf(item) > 0)) {
    const people = members.filter(member => member.invoiceId === item.id).length;
    if (people >= num(item.people)) continue;
    const sums = invoiceTotal(num(booking.fee) * people, num(booking.discount), num(booking.vat));
    const amount = Math.max(sums.total, num(item.paid));
    saveRow(cmd.db, 'training_invoices', text(item.id), { people, amount, ...(amount === sums.total ? { net: sums.net, tax: sums.tax, fee: num(booking.fee) * people } : {}), outstanding: round2(amount - num(item.paid)), status: amount > num(item.paid) ? 'Part paid' : 'Paid', updatedDate: cmd.now });
    logTraining(cmd, 'budget', item.id, 'invoice', `${text(item.invoiceNo)} · now for ${people} students · ${aed(amount)}`);
  }
  const open = invoices.filter(item => !num(item.paid));
  const uncovered = members.filter(item => !paid.some(invoice => invoice.id === item.invoiceId));
  if (open.length === 1 && num(open[0].people) === uncovered.length) { for (const item of uncovered) saveRow(cmd.db, 'training_enrollments', text(item.id), { invoiceId: open[0].id }); return open[0]; }
  for (const item of open) saveRow(cmd.db, 'training_invoices', text(item.id), { status: 'Cancelled', outstanding: 0, cancelReason: uncovered.length ? 'The number of students changed' : 'The students left', updatedDate: cmd.now });
  if (!uncovered.length) return undefined;
  const invoice = makeInvoice(cmd, {
    person: { id: '', name: text(booking.school) }, course: courseOf(cmd, booking.courseId), booking, people: uncovered.length, amount: num(booking.fee) * uncovered.length, discount: num(booking.discount), vat: num(booking.vat), due: text(booking.due) < cmd.today ? cmd.today : text(booking.due),
  });
  for (const item of uncovered) saveRow(cmd.db, 'training_enrollments', text(item.id), { invoiceId: invoice.id });
  return invoice;
}
/** After money came in on an invoice: everybody it covers is looked at again. */
export function afterInvoice(cmd: TrainingCommand, invoice: Row): string {
  if (text(invoice.enrollmentId)) return afterPayment(cmd, invoice.enrollmentId);
  for (const item of tableRows(cmd.db, 'training_enrollments').filter(row => row.invoiceId === invoice.id)) settle(cmd, item);
  return '';
}

/* ── Passing and failing ───────────────────────────────────────────────── */

/** Works out where an enrolment stands after attendance, a result or a payment, until its certificate is issued. */
export function settle(cmd: TrainingCommand, item: Row): string {
  if (!SEATED.includes(text(item.status))) return text(item.status);
  if (tableRows(cmd.db, 'training_certificates').some(cert => cert.enrollmentId === item.id)) return text(item.status);
  const course = queryById(cmd.db, 'training_courses', text(item.courseId));
  if (!course) return text(item.status);
  const session = text(item.batchId) ? queryById(cmd.db, 'training_batches', text(item.batchId)) : null;
  if (session?.status === 'Cancelled') return text(item.status);
  const result = outcomeOf({
    course: unpack(course), enrolment: item, session: session ? { ...unpack(session), offDays: offDaysOf(cmd.db, session.id) } : undefined, attendance: tableRows(cmd.db, 'training_attendance'), results: tableRows(cmd.db, 'training_assessment_results'),
    owing: owedOn(cmd, item), minAttendance: cmd.settings.minAttendance, today: cmd.today,
  });
  if (result.status === item.status && text(item.outcome) === result.why) return result.status;
  // An online course with nothing to test is finished by a person, never by the clock.
  if (result.status === 'Passed' && isOnline(unpack(course)) && !item.finishedAt && !tableRows(cmd.db, 'training_assessment_results').some(row => row.enrollmentId === item.id)) return text(item.status);
  const patch = { status: result.status, outcome: result.why, passedAt: result.status === 'Passed' ? cmd.today : '', certMonths: num(course.validMonths ?? unpack(course).validMonths), updatedDate: cmd.now };
  saveRow(cmd.db, 'training_enrollments', text(item.id), patch);
  Object.assign(item, patch);
  if (result.status === 'Enrolled') return 'Enrolled';
  logTraining(cmd, 'enrolments', item.id, result.status.toLowerCase(), `${text(item.studentName)} · ${text(item.courseName)}${result.why ? ` · ${result.why}` : ''}`);
  alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : ''], result.status === 'Passed' ? 'Course passed' : 'Course not passed', `${text(item.courseName)}${result.why ? `: ${result.why}` : ''}`);
  if (result.status === 'Passed' && patch.certMonths) alertSeat(cmd, HEAD, 'Certificate to issue', `${text(item.studentName)} passed ${text(item.courseName)}`);
  return result.status;
}
export const settleSession = (cmd: TrainingCommand, sessionId: unknown) => { for (const item of tableRows(cmd.db, 'training_enrollments').filter(row => row.batchId === sessionId)) settle(cmd, item); };

/* ── What the rules hand out by themselves ─────────────────────────────── */

/** Passed, and the certificate still has to be issued. */
export const awaitsCertificate = (item: Row, certs: Row[]) => item.status === 'Passed' && num(item.certMonths) > 0 && !certs.some(cert => cert.enrollmentId === item.id);

/**
 * Enrols staff in the courses their role needs and in the renewal of every
 * certificate that ends soon. An automatic enrolment somebody cancelled stays
 * cancelled for as long as the renewal window.
 */
export function autoEnrol(cmd: TrainingCommand): number {
  const { db, today, settings } = cmd;
  const staff = activeStaff(db);
  const rules = roleRules(trainingRecords(db, 'rule'), live(db, 'training_courses'));
  const groups = namedGroups(db);
  let made = 0;
  for (const person of staff) {
    const known = learned(cmd);
    const certs = known.certificates.filter(cert => cert.studentId === person.id);
    const wanted = [
      ...missingFor(person, rules, groups, known, today).map(rule => ({ courseId: rule.courseId, why: bestCert(certs, person.id, rule.courseId) ? WHY.expiring : WHY.mandatory })),
      ...certs.filter(cert => bestCert(certs, person.id, cert.courseId)?.id === cert.id && ['Expiring soon', 'Expired'].includes(certStage(cert, today, settings.remindDays))).map(cert => ({ courseId: text(cert.courseId), why: WHY.expiring })),
    ];
    for (const want of wanted.filter((item, i) => wanted.findIndex(other => other.courseId === item.courseId) === i)) {
      const course = known.courses.find(item => item.id === want.courseId && item.status === 'Published');
      if (!course || needsFirst(course, person.id, known, today)) continue;
      const before = tableRows(db, 'training_enrollments').filter(item => item.studentId === person.id && item.courseId === course.id);
      if (before.some(item => OPEN_ENROLMENT.includes(text(item.status)) || awaitsCertificate(item, certs))) continue;
      if (before.some(item => ['Cancelled', 'Rejected'].includes(text(item.status)) && shiftDays(day(item.updatedDate) || today, settings.remindDays) > today)) continue;
      const item = openEnrolment(cmd, { person: { id: text(person.id), name: text(person.name), kind: 'Staff', group: text(person.dept), active: true }, course, why: want.why, auto: true });
      const status = place(cmd, item);
      logTraining(cmd, 'enrolments', item.id, 'auto', `${text(person.name)} · ${text(course.name)} · ${want.why} · ${status}`);
      if (settings.notifyManager) { const boss = lineManager(db, cmd.accounts, person.id); if (boss) alertPeople(cmd, [boss.username], 'Team member enrolled', `${text(person.name)} · ${text(course.name)} · ${want.why}`); }
      made++;
    }
  }
  return made;
}

/** Closes a class and gives everybody in it a result. */
export function finishSession(cmd: TrainingCommand, session: Row) {
  const empty = !seatsTaken(tableRows(cmd.db, 'training_enrollments'), session.id);
  saveRow(cmd.db, 'training_batches', text(session.id), session.status === 'Planned' && empty ? { status: 'Cancelled', cancelReason: 'Never opened', updatedDate: cmd.now } : { status: 'Completed', completedAt: cmd.today, updatedDate: cmd.now });
  // Whoever still waited for this class waits for the next one.
  for (const item of waitlistOf(tableRows(cmd.db, 'training_enrollments'), session.id)) place(cmd, item);
  settleSession(cmd, session.id);
  const open = empty ? [] : unmarkedDays({ ...session, offDays: offDaysOf(cmd.db, session.id) }, tableRows(cmd.db, 'training_attendance'), cmd.today);
  if (open.length) alertPeople(cmd, trainersOf(session).map(id => tableRows(cmd.db, 'training_trainers').find(item => item.id === id)?.empId), 'Attendance missing', `${text(session.code)} · ${shortDays(open)} · nobody gets a result before every day is marked`);
  logTraining(cmd, 'sessions', session.id, 'completed', `${text(session.code)} · ${text(session.courseName)}`);
}
/** Classes whose last day has passed are closed and everybody in them gets a result. */
export function closeSessions(cmd: TrainingCommand): number {
  const over = tableRows(cmd.db, 'training_batches').filter(session => ['Open', 'Planned'].includes(text(session.status)) && sessionEnd(session) && sessionEnd(session) < cmd.today);
  over.forEach(session => finishSession(cmd, session));
  return over.length;
}

