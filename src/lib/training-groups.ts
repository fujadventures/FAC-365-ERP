import { normalizeAccess } from '@/lib/access-policy';
import { amountField, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, ProjectRecordError, refuse, type Row } from '@/lib/project-records';
import { ADULT, ageOn, day, list, MAX_STUDENTS, num, SEATED, seatsTaken, text, trainersOf, VAT, WHY } from '@/lib/training-rules';
import { alertPeople, live, saveTrainingFiles, saveTrainingRecord, trainingRecords, type TrainingCommand } from '@/lib/training-server';
import { aed, billGroup, clashFor, countSeats, courseOf, done, enrolmentOf, groupMembers, idOf, newId, nextNo, openEnrolment, personOf, promote, reasonOf, record, sessionOf, stamped, unknown, type Handler } from '@/lib/training-flow';

/*
 * The students from outside: one person, a list from Excel, and a school or
 * company that sends many at once. Students have no login; staff write all of it.
 */

const digitsOf = (value: unknown) => text(value).replace(/\D/g, '');

/**
 * Checks one student. A child needs a guardian instead of an ID, an email and
 * a phone. In a list from a school the teacher is the contact, so what is
 * missing is shown on the pages and does not stop the list.
 */
export function studentInput(cmd: TrainingCommand, source: Row, listed = false): Row {
  const words = textFields(source, {
    name: { label: 'full name', limit: 160 }, idNumber: { label: 'Emirates ID', limit: 40, optional: true }, mobile: { label: 'mobile number', limit: 40, optional: true }, email: { label: 'email', limit: 160, optional: true }, company: { label: 'school or company', optional: true, limit: 160 },
    nationality: { label: 'nationality', limit: 80, optional: listed }, emergencyContact: { label: 'emergency contact', limit: 200, optional: true }, guardian: { label: 'guardian', limit: 160, optional: true }, guardianPhone: { label: 'phone of the guardian', limit: 40, optional: true },
  });
  const digits = digitsOf(words.idNumber);
  const birthDate = dateField(source.birthDate, 'date of birth (like 2014-03-25)');
  if (birthDate > cmd.today) refuse('The date of birth is in the future.');
  const age = ageOn(birthDate, cmd.today);
  if (age !== null && age > 110) refuse('Check the date of birth.');
  if (words.idNumber && !/^784\d{12}$/.test(digits)) refuse('Enter the 15 digits of the Emirates ID, starting with 784.');
  // The ID carries the year of birth, so an adult with an ID needs no date.
  if (!birthDate && digits && Number(cmd.today.slice(0, 4)) - Number(digits.slice(3, 7)) <= ADULT) refuse('Enter the date of birth: by the Emirates ID this may be a child.');
  if (!birthDate && !digits) refuse(listed ? 'Enter the date of birth or the Emirates ID.' : 'Enter the Emirates ID.');
  const child = age !== null && age < ADULT;
  if (words.email && !/^\S+@\S+\.\S+$/.test(words.email)) refuse('Enter a valid email.');
  if (words.mobile && digitsOf(words.mobile).length < 8) refuse('Enter a valid mobile number.');
  if (words.guardianPhone && digitsOf(words.guardianPhone).length < 8) refuse('Enter a valid phone of the guardian.');
  if (!listed) {
    if (child) { if (!words.guardian) refuse('Enter the guardian of the child.'); if (!words.guardianPhone) refuse('Enter the phone of the guardian.'); }
    else for (const [value, label] of [[digits, 'Emirates ID'], [words.mobile, 'mobile number'], [words.email, 'email'], [words.emergencyContact, 'emergency contact']]) if (!value) refuse(`Enter the ${label}.`);
  }
  return {
    ...words, birthDate, idNumber: digits.replace(/^(\d{3})(\d{4})(\d{7})(\d)$/, '$1-$2-$3-$4'),
    emergencyContact: words.emergencyContact || [words.guardian, words.guardianPhone].filter(Boolean).join(' '),
  };
}
/** The same student written before: by Emirates ID, else by name and date of birth. */
export function twinOf(cmd: Pick<TrainingCommand, 'db'>, input: Row, id = ''): Row | undefined {
  const others = live(cmd.db, 'training_students').filter(item => item.id !== id);
  const digits = digitsOf(input.idNumber);
  return (digits && others.find(item => digitsOf(item.idNumber) === digits)) || (day(input.birthDate) ? others.find(item => day(item.birthDate) === input.birthDate && normalizeAccess(item.name) === normalizeAccess(input.name) && (!digits || !digitsOf(item.idNumber))) : undefined) || undefined;
}
export function addStudent(cmd: TrainingCommand, input: Row): string {
  const id = newId('TRN');
  saveRow(cmd.db, 'training_students', id, { ...input, status: 'Active', registrationDate: cmd.today, ...stamped(cmd) });
  return id;
}

/** A whole list, all or none. A student who is known already is used again and only the empty fields are filled in. */
export function studentList(cmd: TrainingCommand, value: unknown, school = ''): { ids: string[]; added: number } {
  const rows = list<Row>(value);
  if (!rows.length) refuse('The list has no students. Use the columns of the empty file.');
  if (rows.length > MAX_STUDENTS) refuse(`Up to ${MAX_STUDENTS} students at a time.`);
  let added = 0;
  const ids: string[] = [];
  rows.forEach((source, i) => {
    const at = `Row ${num(source.row) || i + 2}${clean(source.name, 80) ? ` (${clean(source.name, 80)})` : ''}`;
    try {
      const input: Row = { ...studentInput(cmd, source, true), company: school || clean(source.company, 160) };
      const known = twinOf(cmd, input);
      if (known && normalizeAccess(known.name) !== normalizeAccess(input.name)) refuse(`this Emirates ID belongs to ${text(known.name)}.`, 409);
      const id = known ? text(known.id) : addStudent(cmd, input);
      if (known) saveRow(cmd.db, 'training_students', id, { ...Object.fromEntries(Object.entries(input).filter(([key, next]) => next && !text(known[key]))), ...(known.status === 'Inactive' ? { status: 'Active' } : {}), updatedDate: cmd.now });
      else added++;
      if (ids.includes(id)) refuse('is in the list twice.');
      ids.push(id);
    } catch (cause) {
      if (cause instanceof ProjectRecordError) refuse(`${at}: ${cause.message}`, cause.status);
      throw cause;
    }
  });
  return { ids, added };
}

const STAMPS = ['training_records', 'training_students', 'training_batches', 'training_enrollments', 'training_invoices'];
const students = (n: number) => `${n} student${n === 1 ? '' : 's'}`;
const tellTrainers = (cmd: TrainingCommand, session: Row, title: string, words: string) => alertPeople(cmd, trainersOf(session).map(id => live(cmd.db, 'training_trainers').find(item => item.id === id)?.empId), title, words);

/** The whole group must fit: it is never split over two classes. */
function mustFit(cmd: TrainingCommand, session: Row, people: number) {
  if (!['Planned', 'Open'].includes(text(session.status)) || day(session.startDate) < cmd.today) refuse('This class no longer takes bookings.', 409);
  if (!session.outside) refuse('This class is for staff only.', 409);
  const free = Math.max(0, num(session.capacity) - seatsTaken(tableRows(cmd.db, 'training_enrollments'), session.id));
  if (free < people) refuse(`${text(session.code)} has ${free} free seat${free === 1 ? '' : 's'} and the group has ${people} students. Choose a bigger class or add seats.`, 409);
}
/** Gives every student of the list a seat in the class of the group. */
function seatGroup(cmd: TrainingCommand, booking: Row, ids: string[]) {
  const course = courseOf(cmd, booking.courseId);
  const session = sessionOf(cmd, booking.sessionId);
  mustFit(cmd, session, ids.length);
  for (const id of ids) {
    const item = openEnrolment(cmd, { person: { ...personOf(cmd, id), group: text(booking.school) }, course, session, why: WHY.outside, bookingId: text(booking.id) });
    saveRow(cmd.db, 'training_enrollments', text(item.id), { status: 'Enrolled' });
  }
  countSeats(cmd, session.id);
  return session;
}
/** The signed forms of one child or of a whole group: one scan, kept once. */
export function saveConsent(cmd: TrainingCommand, items: Row[], files: unknown, recordId: string): number {
  if (!saveTrainingFiles(cmd, files, recordId)) refuse('Attach the signed consent form.');
  for (const item of items) saveRow(cmd.db, 'training_enrollments', text(item.id), { consentAt: cmd.now, consentBy: cmd.actorName, consentFile: recordId, updatedDate: cmd.now });
  return items.length;
}

export const groups: Handler = cmd => {
  const { action, body, db } = cmd;
  const contact = () => {
    const words = textFields(body, { school: { label: 'school or company', limit: 160 }, contact: { label: 'teacher or contact', limit: 160 }, phone: { label: 'phone', limit: 40 }, email: { label: 'email', limit: 160 } });
    if (!/^\S+@\S+\.\S+$/.test(words.email)) refuse('Enter a valid email.');
    if (digitsOf(words.phone).length < 8) refuse('Enter a valid phone number.');
    return words;
  };
  if (action === 'book') {
    const words = contact();
    const course = courseOf(cmd);
    const session = sessionOf(cmd, body.sessionId || refuse('Choose the class. A group sits together in one class.'));
    const fee = num(course.price);
    const { ids, added } = studentList(cmd, body.rows, words.school);
    const id = newId('BKG');
    const ref = nextNo(cmd, trainingRecords(db, 'booking').map(item => item.ref), `TGB-${cmd.today.slice(2, 4)}-`);
    const booking: Row = {
      ...words, ref, courseId: course.id, courseName: course.name, sessionId: session.id, status: 'Booked', fee, note: clean(body.note, 1000), createdBy: cmd.username, by: cmd.actorName, date: cmd.today,
      ...(fee ? { discount: amountField(body.discount, 'discount', { optional: true, max: 100 }), vat: VAT.includes(text(body.vat)) ? num(body.vat) : refuse('Choose the VAT.'), due: dateField(body.due, 'due date', true) } : {}),
    };
    if (fee && text(booking.due) < cmd.today) refuse('The due date has passed.');
    saveTrainingRecord(db, 'booking', id, booking, cmd.now);
    seatGroup(cmd, { ...booking, id }, ids);
    if (clean(body.files, 100).length > 2) saveConsent(cmd, groupMembers(cmd, id), body.files, id);
    const invoice = billGroup(cmd, id);
    tellTrainers(cmd, session, 'Group booked in your class', `${text(session.code)} · ${words.school} · ${students(ids.length)}`);
    return done(id, `${ref} · ${words.school} · ${students(ids.length)} in ${text(session.code)}`, STAMPS, { ref, count: ids.length, message: `${students(ids.length)} booked${ids.length - added ? `, ${ids.length - added} known already` : ''}${invoice ? `. Invoice ${text(invoice.invoiceNo)}: ${aed(invoice.amount)}` : ''}` });
  }
  const booking = record(cmd, 'booking', idOf(cmd), 'Group');
  const id = text(booking.id);
  const title = `${text(booking.ref)} · ${text(booking.school)}`;
  if (booking.status === 'Cancelled') refuse('This group was cancelled.', 409);
  const members = groupMembers(cmd, id);
  if (action === 'edit') {
    const words = contact();
    saveTrainingRecord(db, 'booking', id, { ...words, note: clean(body.note, 1000) }, cmd.now);
    for (const item of tableRows(db, 'training_invoices').filter(row => row.bookingId === id && row.status !== 'Cancelled')) saveRow(db, 'training_invoices', text(item.id), { studentName: words.school, email: words.email });
    for (const item of members) saveRow(db, 'training_enrollments', text(item.id), { group: words.school });
    return done(id, `${title} · contact changed`, STAMPS);
  }
  if (action === 'add') {
    if (!text(booking.sessionId)) refuse('Move the group to a class first.', 409);
    const { ids } = studentList(cmd, body.rows, text(booking.school));
    const session = seatGroup(cmd, booking, ids);
    const invoice = billGroup(cmd, id);
    tellTrainers(cmd, session, 'More students in your class', `${text(session.code)} · ${text(booking.school)} · ${ids.length} more`);
    return done(id, `${title} · ${students(ids.length)} added`, STAMPS, { count: ids.length, message: `${ids.length} added${invoice ? `. Invoice ${text(invoice.invoiceNo)}: ${aed(invoice.amount)}` : ''}` });
  }
  if (action === 'move') {
    const session = sessionOf(cmd, body.sessionId);
    if (session.courseId !== booking.courseId) refuse('This class belongs to another course.');
    if (session.id === booking.sessionId) refuse('The group is already in that class.');
    const going = members.filter(item => ['Enrolled', 'Waitlisted'].includes(text(item.status)));
    if (!going.length || going.length !== members.length) refuse('This group has finished its class.', 409);
    if (tableRows(db, 'training_attendance').some(item => item.sessionId === booking.sessionId && going.some(member => member.studentId === item.studentId))) refuse('Attendance is already marked for this group.', 409);
    mustFit(cmd, session, going.length);
    for (const item of going) { const clash = clashFor(cmd, item, session); if (clash && clash.id !== booking.sessionId) refuse(`${text(item.studentName)} is in ${text(clash.code)} on those days.`, 409); }
    for (const item of going) saveRow(db, 'training_enrollments', text(item.id), { status: 'Enrolled', batchId: session.id, batchName: session.code, waitSince: '', updatedDate: cmd.now });
    saveTrainingRecord(db, 'booking', id, { sessionId: session.id }, cmd.now);
    countSeats(cmd, session.id);
    promote(cmd, booking.sessionId);
    tellTrainers(cmd, session, 'Group booked in your class', `${text(session.code)} · ${text(booking.school)} · ${students(going.length)}`);
    return done(id, `${title} · moved to ${text(session.code)}`, STAMPS, { message: `${students(going.length)} moved to ${text(session.code)}` });
  }
  if (action === 'consent') {
    const chosen = list<string>(body.ids).length ? list<string>(body.ids).map(key => members.find(item => item.id === key) || refuse('This student is not in the group.')) : members;
    const n = saveConsent(cmd, chosen, body.files, id);
    return done(id, `${title} · consent form for ${students(n)}`, STAMPS, { message: `Consent form saved for ${students(n)}` });
  }
  if (action === 'cancel') {
    const session = tableRows(db, 'training_batches').find(item => item.id === booking.sessionId);
    if (members.some(item => SEATED.slice(1).includes(text(item.status))) || (session && members.some(item => item.status === 'Enrolled') && day(session.startDate) <= cmd.today)) refuse('The class has started. Mark the students absent instead.', 409);
    const reason = reasonOf(cmd);
    for (const item of members) saveRow(db, 'training_enrollments', text(enrolmentOf(cmd, item.id).id), { status: 'Cancelled', waitingFor: '', outcome: reason, updatedDate: cmd.now });
    saveTrainingRecord(db, 'booking', id, { status: 'Cancelled', cancelReason: reason, cancelledAt: cmd.now }, cmd.now);
    billGroup(cmd, id);
    if (session) { promote(cmd, session.id); tellTrainers(cmd, session, 'Group cancelled', `${text(session.code)} · ${text(booking.school)}`); }
    const paid = tableRows(db, 'training_invoices').filter(item => item.bookingId === id).reduce((sum, item) => sum + num(item.paid) - num(item.refunded), 0);
    return done(id, `${title} · cancelled: ${reason}`, STAMPS, { message: paid > 0 ? `Cancelled. ${aed(paid)} was paid: use Return money on Fees & Budget.` : 'Cancelled' });
  }
  return unknown();
};
