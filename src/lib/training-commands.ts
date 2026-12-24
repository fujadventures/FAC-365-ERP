import { queryAll, queryById } from '@/lib/db';
import { ASSET_HANDLERS } from '@/lib/asset-commands';
import { lineManager, type AssetCommand } from '@/lib/asset-server';
import { normalizeAccess } from '@/lib/access-policy';
import { approvedLeave } from '@/lib/leave-days';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields, unpack } from '@/lib/marketing-server';
import { clean, dateField, isActor, putRow, refuse, type Row } from '@/lib/project-records';
import {
  addMonths, AUDIENCES, CANCEL_REASONS, certStage, COURSE_TYPES, day, DUTIES, FITNESS, gap, HEAD, IMPACT, impactDue, INJURY_LEVELS, isOnline, passMarkOf, stepScore, stepsOf, LINE, list, MAIN, MARKS, NAMED_GROUPS, num, OPEN_ENROLMENT, REPORTS, RESULT_TYPES, SCHEDULES, SEATED, seatsTaken, sessionEnd, sessionStage, shiftDays, signedHours, text, TRAINER_KINDS, trainerClash, trainersOf, VAT, WHY, initials, PAYMENT, shortDays, unmarkedDays } from '@/lib/training-rules';
import {
  activeStaff, alertPeople, alertSeat, alertTeam, live, namedGroups, saveTrainingFiles, saveTrainingRecord, SETTINGS_KEY, trainingRecords, type TrainingCommand, offDaysOf } from '@/lib/training-server';
import {
  aed, afterPayment, autoEnrol, billGroup, endEnrolment, clashFor, countField, courseOf, countSeats, done, enrolmentOf, idOf, invoicesOf, makeInvoice, mustHead, newId, nextNo, openEnrolment, personOf, place, promote, reasonOf, record, row, secret, sessionOf, settle, settleSession, finishSession, signStep, stamped, startChain, toTraining, unknown, yes, type Handler,
} from '@/lib/training-flow';
import { addStudent, groups, saveConsent, studentInput, studentList, twinOf } from '@/lib/training-groups';
import { budget } from '@/lib/training-money';

/*
 * Every change a Training page can make, one handler per register. A handler
 * refuses with `refuse(...)`; whatever it wrote is then rolled back.
 */

const COURSES = ['training_courses', 'training_materials'];
const SEATS = ['training_batches', 'training_enrollments'];
const RESULTS = ['training_assessment_results', 'training_enrollments', 'training_attendance'];

/* ── Courses ───────────────────────────────────────────────────────────── */

function courseInput(cmd: TrainingCommand, id = ''): Row {
  const { body, db } = cmd;
  const words = textFields(body, { name: { label: 'course name', limit: 160 }, type: { label: 'type', options: COURSE_TYPES }, outline: { label: 'outline', limit: 4000 }, audience: { label: 'group that must take it', options: AUDIENCES, optional: true }, duty: { label: 'duty', options: DUTIES, optional: true } });
  const need = clean(body.needs, 140);
  if (need && !FITNESS.includes(need)) {
    if (need === id) refuse('A course cannot need itself first.');
    let at: Row | undefined = courseOf(cmd, need);
    for (let i = 0; at && i < 30; i++) { if (at.prerequisites === id && id) refuse('These two courses would each need the other first.'); at = live(db, 'training_courses').find(item => item.id === at!.prerequisites); }
  }
  if (live(db, 'training_courses').some(item => item.id !== id && item.status !== 'Archived' && normalizeAccess(item.name) === normalizeAccess(words.name))) refuse('A course with this name already exists.', 409);
  const checklist = [...new Set((Array.isArray(body.checklist) ? body.checklist : clean(body.checklist, 6000).split('\n')).map(value => clean(value, 160)).filter(Boolean))];
  if (checklist.length > 40) refuse('Up to 40 steps on a checklist.');
  const passMark = countField(body.passMark, 'pass mark', { optional: true, max: 100 });
  return {
    name: words.name, checklist, category: words.type, syllabus: words.outline, audience: words.audience || AUDIENCES[0], duty: words.duty, prerequisites: need, passMark,
    hours: amountField(body.hours, 'length in hours', { max: 2000 }) || refuse('Enter the length in hours.'), capacity: words.type === 'Online' ? countField(body.capacity, 'capacity', { optional: true, max: 1000 }) : countField(body.capacity, 'capacity per class', { max: 1000 }),
    price: amountField(body.fee, 'fee', { optional: true }), validMonths: countField(body.validMonths, 'number of months', { optional: true, max: 240 }), practicalSignoff: yes(body.practicalSignoff) ? 1 : 0,
    practicalHours: amountField(body.logbookHours, 'logbook hours', { optional: true, max: 2000 }), ratio: countField(body.ratio, 'trainees per trainer', { optional: true, max: 100 }),
  };
}
function addMaterial(cmd: TrainingCommand, course: Row, files: unknown): string {
  const words = textFields(cmd.body, { title: { label: 'title', limit: 200, optional: true }, link: { label: 'link', limit: 500, optional: true } });
  const title = words.title || 'Course material';
  if (words.link && !/^https?:\/\//i.test(words.link)) refuse('The link must start with https://');
  const reviewBy = dateField(cmd.body.reviewBy, 'review date');
  const id = newId('MAT');
  const version = 1 + Math.max(0, ...live(cmd.db, 'training_materials').filter(item => item.courseId === course.id && normalizeAccess(item.title) === normalizeAccess(title)).map(item => num(item.version)));
  saveRow(cmd.db, 'training_materials', id, { courseId: course.id, courseName: course.name, title, type: words.link ? 'Link' : 'File', url: words.link, version, reviewBy, uploadedBy: cmd.actorName, uploadedAt: cmd.now });
  if (!saveTrainingFiles(cmd, files, id) && !words.link) refuse('Choose a file or enter a link.');
  return `${title} v${version}`;
}

const courses: Handler = cmd => {
  const { action, body, db } = cmd;
  const ask = (id: string, name: unknown) => alertSeat(cmd, HEAD, 'Course waits for approval', `${text(name)}`, `trn-course:${id}:${cmd.now}`);
  if (action === 'create') {
    const input = courseInput(cmd);
    const id = newId('CRS');
    const code = nextNo(cmd, [...live(db, 'training_courses').map(item => item.code), 'CRS-100'], 'CRS-');
    const send = !yes(body.draft);
    saveRow(db, 'training_courses', id, { ...input, code, version: 1, status: send ? 'In approval' : 'Draft', askedBy: cmd.username, askedAt: cmd.now, ...stamped(cmd) });
    if (clean(body.files, 100).length > 2) addMaterial(cmd, { id, name: input.name }, body.files);
    if (send) ask(id, input.name);
    return done(id, `${code} · ${input.name}`, COURSES, { code, message: send ? 'Sent for approval' : 'Draft saved' });
  }
  if (action === 'material') { const course = courseOf(cmd); return done(text(course.id), `${course.name}: ${addMaterial(cmd, course, body.files)}`, COURSES); }
  const course = courseOf(cmd, idOf(cmd));
  const id = text(course.id);
  const save = (patch: Row) => saveRow(db, 'training_courses', id, { ...patch, updatedDate: cmd.now });
  if (action === 'edit') {
    if (course.status !== 'Draft') refuse('Use New version to change a published course.', 409);
    const input = courseInput(cmd, id);
    save(input);
    return done(id, `${input.name} · changed`, COURSES);
  }
  if (action === 'submit') {
    if (course.status !== 'Draft') refuse('Only a draft can be sent for approval.', 409);
    save({ status: 'In approval', askedBy: cmd.username, askedAt: cmd.now, returned: '' });
    ask(id, course.name);
    return done(id, `${course.name} · sent for approval`, COURSES);
  }
  if (action === 'version') {
    // The published version stays in use until the new one is approved.
    if (course.status !== 'Published') refuse('Only a published course gets a new version.', 409);
    if (course.pending) refuse('A new version already waits for approval.', 409);
    save({ pending: courseInput(cmd, id), askedBy: cmd.username, askedAt: cmd.now, returned: '' });
    ask(id, course.name);
    return done(id, `${course.name} · version ${num(course.version) + 1} sent for approval`, COURSES);
  }
  if (action === 'approve' || action === 'return') {
    if (course.status !== 'In approval' && !course.pending) refuse('This course does not wait for approval.', 409);
    if (!cmd.seats.includes(HEAD)) refuse(`This waits for the ${HEAD}.`, 403);
    refuseOwnDecision(cmd, [course.askedBy]);
    const reason = action === 'return' ? reasonOf(cmd) : '';
    if (action === 'approve') save({ ...(course.pending as Row | undefined), pending: null, status: 'Published', version: num(course.version) + (course.pending ? 1 : 0) || 1, publishedAt: cmd.now, publishedBy: cmd.actorName, returned: '' });
    else save({ pending: null, returned: reason, ...(course.pending ? {} : { status: 'Draft' }) });
    alertPeople(cmd, [course.askedBy], action === 'approve' ? 'Course published' : 'Course sent back', `${course.name}${reason ? `: ${reason}` : ''}`);
    const enrolled = action === 'approve' ? autoEnrol(cmd) : 0;
    return done(id, `${course.name} · ${action === 'approve' ? `published${enrolled ? `, ${enrolled} enrolled by role` : ''}` : `sent back: ${reason}`}`, [...COURSES, ...SEATS]);
  }
  if (action === 'archive') {
    if (course.status === 'Archived') refuse('This course is already archived.', 409);
    const running = tableRows(db, 'training_batches').find(session => session.courseId === id && ['Planned', 'Open'].includes(text(session.status)) && sessionEnd(session) >= cmd.today);
    if (running) refuse(`${text(running.code)} still has to run. Finish or cancel it first.`, 409);
    save({ status: 'Archived', pending: null, archivedAt: cmd.now });
    for (const item of tableRows(db, 'training_enrollments').filter(item => item.courseId === id && ['Requested', 'Manager approved', 'Waitlisted'].includes(text(item.status)))) { endEnrolment(cmd, item, 'The course was archived'); if (text(item.bookingId)) billGroup(cmd, item.bookingId); }
    return done(id, `${course.name} · archived`, [...COURSES, ...SEATS]);
  }
  if (action === 'restore') {
    if (course.status !== 'Archived') refuse('This course is not archived.', 409);
    save({ status: 'Draft' });
    return done(id, `${course.name} · back to draft`, COURSES);
  }
  return unknown();
};

/* ── Classes ───────────────────────────────────────────────────────────── */

const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const myTrainer = (cmd: TrainingCommand) => live(cmd.db, 'training_trainers').find(item => cmd.empId && item.empId === cmd.empId && item.status !== 'Inactive');
const teaches = (cmd: TrainingCommand, session: Row) => { const me = myTrainer(cmd); return !!me && trainersOf(session).includes(text(me.id)); };
const mustTeach = (cmd: TrainingCommand, session: Row) => { if (!cmd.staff && !teaches(cmd, session)) refuse('Only the trainer of this class or the Training team can do this.', 403); };

/** Refuses a class its trainers cannot take: another class, an old qualification, or too many people. */
function checkTrainers(cmd: TrainingCommand, session: Row, course: Row): Row[] {
  const ids = trainersOf(session);
  if (new Set(ids).size !== ids.length) refuse('The same trainer is chosen twice.');
  const all = tableRows(cmd.db, 'training_batches');
  const people = ids.map(id => row(cmd, 'training_trainers', id, 'Trainer'));
  for (const trainer of people) {
    const name = text(trainer.name);
    if (trainer.status === 'Inactive') refuse(`${name} is marked inactive.`, 409);
    if (list<string>(trainer.teaches).length && !list<string>(trainer.teaches).includes(text(course.id))) refuse(`${name} does not teach ${text(course.name)}.`, 409);
    if (day(trainer.qualificationExpiry) < sessionEnd(session)) refuse(`The qualification of ${name} ends on ${day(trainer.qualificationExpiry)}, before the class is over.`, 409);
    const clash = trainerClash(session, all, text(trainer.id), cmd.today);
    const away = text(trainer.empId) && approvedLeave(cmd.db, { id: trainer.empId, name }, day(session.startDate) < cmd.today ? cmd.today : day(session.startDate), sessionEnd(session))[0];
    if (away) refuse(`${name} is on leave from ${away.from} to ${away.to}. Choose another trainer or other days.`, 409);
    if (clash) refuse(`${name} already teaches ${text(clash.code)} (${text(clash.courseName)}) on those days.`, 409);
  }
  const ratio = num(course.ratio) || cmd.settings.traineesPerTrainer;
  if (ratio && num(session.capacity) > ratio * people.length) refuse(`${num(session.capacity)} seats need ${Math.ceil(num(session.capacity) / ratio)} trainers: one for every ${ratio} trainees.`, 409);
  return people;
}
function sessionInput(cmd: TrainingCommand, course: Row, before?: Row): Row {
  const { body } = cmd;
  const startDate = dateField(body.start, 'start date', true);
  const endDate = dateField(body.end, 'end date', true);
  if (startDate < cmd.today && startDate !== day(before?.startDate)) refuse('The start date has passed.');
  if (endDate < startDate) refuse('The end date is before the start date.');
  if (gap(startDate, endDate) > 120) refuse('A class can run for up to 120 days.');
  return {
    startDate, endDate, trainerId: clean(body.trainerId, 140) || refuse('Choose the trainer.'), helperIds: list<string>(body.helperIds), venue: clean(body.place, 160) || refuse('Enter the place.'), capacity: countField(body.seats, 'number of seats', { max: 1000 }),
    outside: yes(body.outside), weatherCheck: yes(body.weather), notes: clean(body.notes, 1000), courseId: course.id, courseName: course.name,
  };
}
const assetCmd = (cmd: TrainingCommand, action: string, body: Row): AssetCommand => ({ db: cmd.db, user: cmd.user, username: cmd.username, actorName: cmd.actorName, now: cmd.now, today: cmd.today, action, body, staff: true, manager: false, covering: [], accounts: cmd.accounts, alerts: cmd.assetAlerts });
/** Asks Assets for the gear of a class; Assets approves, hands out and takes back as for any other trip. */
function askGear(cmd: TrainingCommand, session: Row, kitId: string, note: string) {
  const trainer = queryById(cmd.db, 'training_trainers', text(session.trainerId));
  const holder = [text(trainer?.name), cmd.actorName].find(name => activeStaff(cmd.db).some(person => person.name === name)) || refuse('Equipment is lent to an employee. Neither the trainer nor you are in the employee list.', 409);
  const before = text(session.gearRequest) ? queryById(cmd.db, 'asset_requests', text(session.gearRequest)) : null;
  const open = before && ['Submitted', 'Pending', 'Sent back'].includes(text(before.status));
  const result = ASSET_HANDLERS.requests(assetCmd(cmd, 'save', { ...(open ? { id: before.id } : {}), tripName: `Training ${text(session.code)} · ${text(session.courseName)}`, requiredDate: session.startDate, returnDate: sessionEnd(session), kitId, empName: holder, people: num(session.capacity), purpose: note || text(session.courseName) }));
  saveRow(cmd.db, 'training_batches', text(session.id), { gearRequest: result.target, gearKit: kitId, updatedDate: cmd.now });
  return result;
}
function dropGear(cmd: TrainingCommand, session: Row, reason: string) {
  const request = text(session.gearRequest) ? queryById(cmd.db, 'asset_requests', text(session.gearRequest)) : null;
  if (!request || ['Cancelled', 'Returned', 'Rejected'].includes(text(request.status))) return;
  if (['Issued', 'Part returned'].includes(text(request.status))) { alertTeam(cmd, 'Equipment is still out', `${text(session.code)} was cancelled. Return its equipment to Assets.`); return; }
  ASSET_HANDLERS.requests(assetCmd(cmd, 'cancel', { id: request.id, reason }));
}
/** Everybody in a class or waiting for it. */
const inClass = (cmd: TrainingCommand, sessionId: unknown) => tableRows(cmd.db, 'training_enrollments').filter(item => item.batchId === sessionId && ['Enrolled', 'Waitlisted'].includes(text(item.status)));
const weatherToday = (cmd: TrainingCommand, session: Row) => trainingRecords(cmd.db, 'weather').filter(item => item.sessionId === session.id && item.day === cmd.today).pop();
/** An outdoor class cannot start its day before somebody said Go. */
function mustBeSafe(cmd: TrainingCommand, session: Row) {
  if (!yes(session.weatherCheck)) return;
  const check = weatherToday(cmd, session);
  if (!check) refuse('Record the weather check for today first.', 409);
  if (check.result === 'No-go') refuse('The weather check says No-go today.', 409);
}
function mark(cmd: TrainingCommand, session: Row, item: Row, date: string, status: string) {
  const id = `ATT:${session.id}:${item.studentId}:${date}`;
  const before = queryById(cmd.db, 'training_attendance', id);
  saveRow(cmd.db, 'training_attendance', id, { sessionId: session.id, sessionType: 'Class', studentId: item.studentId, studentName: item.studentName, date, status, checkIn: before?.checkIn || (status === 'Absent' ? '' : cmd.now), verifiedBy: cmd.actorName, createdBy: cmd.username, createdDate: before?.createdDate || cmd.now });
}

const sessions: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'create' || action === 'copy') {
    const source = action === 'copy' ? sessionOf(cmd) : undefined;
    const course = courseOf(cmd, source?.courseId ?? body.courseId);
    if (course.status !== 'Published') refuse('Publish the course before a class is planned.', 409);
    if (isOnline(course)) refuse('An online course has no classes. People start it when they are enrolled.');
    if (source) {
      const start = dateField(body.start, 'start date', true);
      Object.assign(body, { start, end: shiftDays(start, gap(day(source.startDate), sessionEnd(source))), trainerId: source.trainerId, helperIds: source.helperIds, place: source.venue, seats: source.capacity, outside: source.outside, weather: source.weatherCheck, notes: source.notes });
    }
    const input = sessionInput(cmd, course);
    const id = newId('CLS');
    const people = checkTrainers(cmd, { id, ...input }, course);
    const code = nextNo(cmd, tableRows(db, 'training_batches').map(item => item.code), `${initials(course.name)}-${text(input.startDate).slice(2, 4)}-`, 2);
    const session = { ...input, id, code, name: code, trainerName: people[0].name, helperNames: people.slice(1).map(item => item.name), status: yes(body.openNow) ? 'Open' : 'Planned', enrolledCount: 0, ...stamped(cmd) };
    saveRow(db, 'training_batches', id, session);
    if (clean(body.kitId, 140)) askGear(cmd, session, clean(body.kitId, 140), '');
    alertPeople(cmd, people.map(item => item.empId), 'New class for you', `${code} · ${text(course.name)} · ${input.startDate} · ${input.venue}`);
    const moved = session.status === 'Open' ? promote(cmd, id) : 0;
    return done(id, `${code} · ${course.name} · ${input.startDate}`, SEATS, { code, message: `${code} planned${moved ? `, ${moved} from the waiting list are in` : ''}` });
  }
  if (action === 'check-in') {
    const code = clean(body.code, 80) || refuse('Enter the check-in code.');
    const session = tableRows(db, 'training_batches').find(item => item.checkCode === code) || refuse('This check-in code is not valid.', 404);
    if (session.status !== 'Open') refuse('This class is over.', 409);
    if (session.status !== 'Open') refuse('This class is over.', 409);
    if (session.checkDay !== cmd.today) refuse('This check-in code is for another day. Ask your trainer for the code of today.', 409);
    const item = tableRows(db, 'training_enrollments').find(item => cmd.empId && item.studentId === cmd.empId && item.batchId === session.id && item.status === 'Enrolled') || refuse(`You are not enrolled in ${text(session.code)}. Speak to your trainer.`, 403);
    mustBeSafe(cmd, session);
    mark(cmd, session, item, cmd.today, 'Present');
    settle(cmd, item);
    return done(text(session.id), `${session.code} · ${item.studentName} checked in`, RESULTS, { message: `Checked in to ${text(session.courseName)}` });
  }
  const session = sessionOf(cmd, idOf(cmd));
  const id = text(session.id);
  const code = text(session.code);
  const status = text(session.status);
  const save = (patch: Row) => saveRow(db, 'training_batches', id, { ...patch, updatedDate: cmd.now });
  if (action === 'check-in-mode') {
    mustTeach(cmd, session);
    if (sessionStage(session, 0, cmd.today) !== 'Running' || sessionEnd(session) < cmd.today) refuse('Check-in is open only on the days of the class.', 409);
    mustBeSafe(cmd, session);
    const checkCode = session.checkDay === cmd.today && session.checkCode ? text(session.checkCode) : secret();
    save({ checkCode, checkDay: cmd.today });
    return done(id, `${code} · check-in opened for ${cmd.today}`, ['training_batches'], { code: checkCode, day: cmd.today });
  }
  if (action === 'attendance') {
    mustTeach(cmd, session);
    if (status === 'Cancelled') refuse('This class was cancelled.', 409);
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today) refuse('The day is in the future.');
    if (date < day(session.startDate) || date > sessionEnd(session)) refuse('The class does not run on that day.');
    if (date === cmd.today) mustBeSafe(cmd, session);
    if (body.noClass === true) {
      const days = [...new Set([date, ...list(body.days).map(value => day(value))])];
      const held = tableRows(db, 'training_attendance').filter(row => row.sessionId === id).map(row => day(row.date));
      for (const at of days) {
        if (!at || at > cmd.today || at < day(session.startDate) || at > sessionEnd(session)) refuse('The class does not run on that day.');
        if (held.includes(at)) refuse(`Attendance is already marked for ${shortDays([at])}.`, 409);
        saveTrainingRecord(db, 'no-class', `no-class:${id}:${at}`, { sessionId: id, day: at, off: true, by: cmd.actorName, at: cmd.now }, cmd.now);
      }
      settleSession(cmd, id);
      return done(id, `${code} · no class on ${shortDays(days)}`, ['training_records', ...RESULTS], { message: `No class on ${shortDays(days)}` });
    }
    const marks = list<Row>(body.marks);
    if (!marks.length) refuse('Mark at least one person.');
    const seated = tableRows(db, 'training_enrollments').filter(item => item.batchId === id && SEATED.includes(text(item.status)));
    for (const one of marks) {
      const item = seated.find(item => item.id === one.id) || refuse('This person is not in the class.', 409);
      if (tableRows(db, 'training_certificates').some(cert => cert.enrollmentId === item.id && cert.status !== 'Revoked')) refuse(`${text(item.studentName)} already has the certificate of this class.`, 409);
      mark(cmd, session, item, date, MARKS.includes(text(one.status)) ? text(one.status) : refuse('Choose Present, Late or Absent.'));
    }
    if (trainingRecords(db, 'no-class').some(row => row.sessionId === id && row.day === date && row.off)) saveTrainingRecord(db, 'no-class', `no-class:${id}:${date}`, { off: false }, cmd.now);
    settleSession(cmd, id);
    const here = marks.filter(one => one.status !== 'Absent').length;
    return done(id, `${code} · ${date} · ${here} of ${marks.length} came`, RESULTS, { message: `${here} of ${marks.length} came` });
  }
  if (action === 'finish') {
    mustTeach(cmd, session);
    if (status !== 'Open') refuse('This class is not running.', 409);
    if (sessionEnd(session) !== cmd.today) refuse('A class can be finished on its last day.', 409);
    const people = inClass(cmd, id);
    const off = offDaysOf(db, id);
    if (!people.length) refuse('Nobody is in this class.', 409);
    const marked = tableRows(db, 'training_attendance').filter(row => row.sessionId === id && day(row.date) === cmd.today).map(row => row.studentId);
    const left = people.filter(item => !marked.includes(item.studentId));
    if (left.length && !off.includes(cmd.today)) refuse(`Mark the attendance of today first: ${left.map(item => text(item.studentName)).join(', ')}.`, 409);
    const open = unmarkedDays({ ...session, offDays: off }, tableRows(db, 'training_attendance'), cmd.today);
    if (open.length) refuse(`Mark the attendance of ${shortDays(open)} first, or say there was no class.`, 409);
    finishSession(cmd, session);
    return done(id, `${code} · finished on its last day`, ['training_batches', ...RESULTS], { message: 'Class finished. The results are ready.' });
  }
  if (action === 'weather') {
    mustTeach(cmd, session);
    if (!['Planned', 'Open'].includes(status)) refuse('This class is over.', 409);
    const words = textFields(body, { result: { label: 'decision', options: ['Go', 'No-go'] }, note: { label: 'what you saw', limit: 500 } });
    const at = dateField(body.day, 'day') || cmd.today;
    if (at < cmd.today || at > sessionEnd(session)) refuse('Choose today or a later day of the class.');
    saveTrainingRecord(db, 'weather', newId('WTH'), { sessionId: id, day: at, result: words.result, note: words.note, by: cmd.actorName, at: cmd.now }, cmd.now);
    if (words.result === 'No-go') alertPeople(cmd, [...inClass(cmd, id).map(item => item.kind === 'Staff' ? item.studentId : ''), ...trainersOf(session).map(key => queryById(db, 'training_trainers', key)).map(item => item && tableRows(db, 'training_trainers').find(one => one.id === item.id)?.empId)], 'Class stopped by the weather', `${code} on ${at}: ${words.note}`);
    return done(id, `${code} · weather ${at}: ${words.result}, ${words.note}`, SEATS);
  }
  if (action === 'daily') {
    mustTeach(cmd, session);
    if (status === 'Cancelled') refuse('This class was cancelled.', 409);
    const at = dateField(body.day, 'day', true);
    if (at > cmd.today) refuse('The day is in the future.');
    if (at < day(session.startDate) || at > sessionEnd(session)) refuse('The class does not run on that day.');
    if (offDaysOf(db, id).includes(at)) refuse(`There was no class on ${shortDays([at])}.`, 409);
    const words = textFields(body, { topics: { label: 'what was taught', limit: 3000 }, from: { label: 'start time', limit: 5 }, to: { label: 'end time', limit: 5 }, place: { label: 'place', limit: 160 }, problems: { label: 'problems', limit: 2000, optional: true } });
    if (![words.from, words.to].every(isTime)) refuse('Enter the time like 09:30.');
    if (words.to <= words.from) refuse('The end time must be after the start time.');
    const key = `daily:${id}:${at}`;
    const before = trainingRecords(db, 'daily').find(item => item.id === key);
    saveTrainingRecord(db, 'daily', key, { ...words, sessionId: id, day: at, courseId: session.courseId, by: before?.by || cmd.actorName, ...(before ? { changedBy: cmd.actorName, changedAt: cmd.now } : {}) }, cmd.now);
    saveTrainingFiles(cmd, body.photos, key);
    if (words.problems && words.problems !== before?.problems) alertTeam(cmd, 'Problem in a class', `${code} · ${at}: ${words.problems.slice(0, 160)}`);
    return done(id, `${code} · daily report of ${at}${before ? ' changed' : ''}`, ['training_records'], { message: before ? 'Daily report changed' : 'Daily report saved' });
  }
  if (action === 'injury') {
    mustTeach(cmd, session);
    if (status === 'Cancelled') refuse('This class was cancelled.', 409);
    const at = dateField(body.day, 'day', true);
    if (at > cmd.today) refuse('The day is in the future.');
    if (at < day(session.startDate) || at > sessionEnd(session)) refuse('The class does not run on that day.');
    const words = textFields(body, { time: { label: 'time', limit: 5 }, level: { label: 'how serious', options: INJURY_LEVELS }, what: { label: 'what happened', limit: 2000 }, injury: { label: 'injury', limit: 300 }, aid: { label: 'what was done', limit: 1000 }, told: { label: 'family or guardian told', options: ['Yes', 'Not yet'] } });
    if (!isTime(words.time)) refuse('Enter the time like 09:30.');
    const person = clean(body.enrolmentId, 140) ? tableRows(db, 'training_enrollments').find(item => item.id === body.enrolmentId && item.batchId === id) || refuse('This person is not in the class.') : null;
    const who = person ? text(person.studentName) : clean(body.who, 160) || refuse('Choose who was hurt, or write the name.');
    const key = newId('INJ');
    const ref = nextNo(cmd, trainingRecords(db, 'injury').map(item => item.ref), `INJ-${cmd.today.slice(2, 4)}-`);
    saveTrainingRecord(db, 'injury', key, { ...words, ref, sessionId: id, courseId: session.courseId, day: at, enrolmentId: person?.id || '', who, status: 'Open', by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    saveTrainingFiles(cmd, body.files, key);
    // Alerts and history carry no name and no injury: those stay in the record.
    const serious = words.level !== INJURY_LEVELS[0];
    alertTeam(cmd, serious ? 'Serious injury in a class' : 'Injury in a class', `${ref} · ${code} · ${at} ${words.time}`);
    if (serious) alertSeat(cmd, HEAD, 'Serious injury in a class', `${ref} · ${code} · ${at} ${words.time}`, `trn-injury:${key}`);
    return done(key, `${ref} · ${code} · recorded`, ['training_records'], { ref, message: `${ref} recorded` });
  }
  if (action === 'injury-close') {
    const item = trainingRecords(db, 'injury').find(one => one.id === body.injuryId && one.sessionId === id) || refuse('Injury record not found.', 404);
    if (item.status !== 'Open') refuse('This record is already closed.', 409);
    const words = textFields(body, { outcome: { label: 'how it ended', limit: 1000 }, prevention: { label: 'what changes so it does not happen again', limit: 1000 }, told: { label: 'family or guardian told', options: ['Yes', 'Not yet'] } });
    if (words.told !== 'Yes') refuse('Tell the family or guardian before you close it.', 409);
    saveTrainingRecord(db, 'injury', text(item.id), { ...words, status: 'Closed', closedAt: cmd.now, closedBy: cmd.actorName }, cmd.now);
    saveTrainingFiles(cmd, body.files, text(item.id));
    return done(text(item.id), `${text(item.ref)} · ${code} · closed`, ['training_records'], { message: `${text(item.ref)} closed` });
  }
  if (action === 'open') {
    if (status !== 'Planned') refuse('Only a planned class can be opened.', 409);
    if (day(session.startDate) < cmd.today) refuse('The start date has passed.', 409);
    checkTrainers(cmd, session, courseOf(cmd, session.courseId));
    save({ status: 'Open' });
    const moved = promote(cmd, id);
    return done(id, `${code} · open for booking${moved ? `, ${moved} from the waiting list` : ''}`, SEATS, { message: moved ? `Open. ${moved} from the waiting list are in.` : 'Open for booking' });
  }
  if (action === 'edit') {
    if (!['Planned', 'Open'].includes(status) || sessionEnd(session) < cmd.today) refuse('This class can no longer be changed.', 409);
    const course = courseOf(cmd, session.courseId);
    const input = sessionInput(cmd, course, session);
    const next: Row = { ...session, ...input, id };
    const people = checkTrainers(cmd, next, course);
    const taken = seatsTaken(tableRows(db, 'training_enrollments'), id);
    if (num(input.capacity) < taken) refuse(`${taken} people already have a seat.`, 409);
    const moved = day(session.startDate) !== input.startDate || sessionEnd(session) !== input.endDate;
    if (moved && heldAlready(cmd, id)) refuse('Attendance is already marked, so the days cannot move.', 409);
    if (moved) for (const item of inClass(cmd, id).filter(item => item.status === 'Enrolled')) { const clash = clashFor(cmd, item, next); if (clash) refuse(`${text(item.studentName)} is in ${text(clash.code)} on the new days.`, 409); }
    if (!yes(input.outside) && inClass(cmd, id).some(item => item.kind === 'Outside')) refuse('Outside trainees already have a seat.', 409);
    save({ ...input, trainerName: people[0].name, helperNames: people.slice(1).map(item => item.name) });
    if (moved || session.venue !== input.venue) alertPeople(cmd, [...inClass(cmd, id).map(item => item.kind === 'Staff' ? item.studentId : ''), ...people.map(item => item.empId)], 'Class changed', `${code} · ${input.startDate} to ${input.endDate} · ${input.venue}`);
    if (moved && text(session.gearRequest)) {
      const request = queryById(db, 'asset_requests', text(session.gearRequest));
      if (request && ['Submitted', 'Pending', 'Sent back'].includes(text(request.status))) askGear(cmd, next, text(session.gearKit), '');
      else if (request && !['Cancelled', 'Returned', 'Rejected'].includes(text(request.status))) { dropGear(cmd, session, 'The class moved to other days'); askGear(cmd, { ...next, gearRequest: '' }, text(session.gearKit), ''); }
    }
    promote(cmd, id);
    return done(id, `${code} · changed`, SEATS);
  }
  if (action === 'gear') {
    if (!['Planned', 'Open'].includes(status)) refuse('This class is over.', 409);
    const current = text(session.gearRequest) ? queryById(db, 'asset_requests', text(session.gearRequest)) : null;
    if (current && !['Cancelled', 'Rejected', 'Submitted', 'Pending', 'Sent back'].includes(text(current.status))) refuse('The equipment of this class is already approved. Change it in Assets.', 409);
    const result = askGear(cmd, session, clean(body.kitId, 140) || refuse('Choose the kit.'), clean(body.note, 500));
    return done(id, `${code} · equipment asked: ${result.details}`, ['training_batches', 'asset_requests'], { message: 'Sent to Assets' });
  }
  if (action === 'cancel') {
    if (!['Planned', 'Open'].includes(status)) refuse('This class is already over.', 409);
    const { why } = textFields(body, { why: { label: 'reason', options: CANCEL_REASONS } });
    if (heldAlready(cmd, id)) refuse('Attendance is already marked. Change the last day instead.', 409);
    const note = clean(body.note, 500);
    if (why === 'Other' && !note) refuse('Write what happened.');
    save({ status: 'Cancelled', cancelReason: why, cancelNote: note, cancelledAt: cmd.now });
    dropGear(cmd, session, `Class ${code} was cancelled: ${why}`);
    const people = inClass(cmd, id);
    alertPeople(cmd, [...people.map(item => item.kind === 'Staff' ? item.studentId : ''), ...trainersOf(session).map(key => live(db, 'training_trainers').find(item => item.id === key)?.empId)], 'Class cancelled', `${code} · ${text(session.courseName)} · ${why}`);
    // A school's students wait together until Training moves the group.
    const together = [...new Set(people.map(item => text(item.bookingId)).filter(Boolean))];
    for (const item of people.filter(item => text(item.bookingId))) saveRow(db, 'training_enrollments', text(item.id), { status: 'Waitlisted', batchId: '', batchName: '', waitSince: cmd.now, updatedDate: cmd.now });
    for (const key of together) saveTrainingRecord(db, 'booking', key, { sessionId: '' }, cmd.now);
    if (together.length) alertTeam(cmd, 'A group needs a new class', `${code} was cancelled · ${trainingRecords(db, 'booking').filter(item => together.includes(text(item.id))).map(item => text(item.school)).join(', ')}`);
    for (const item of people.filter(item => !text(item.bookingId))) place(cmd, { ...item, batchId: '' });
    return done(id, `${code} · cancelled: ${why}${note ? `, ${note}` : ''}`, [...SEATS, 'asset_requests'], { message: people.length ? `Cancelled. ${people.length} people moved to the next class or the waiting list.${together.length ? ' Move the group in Enrolments, Groups and schools.' : ''}` : 'Cancelled' });
  }
  return unknown();
};
const heldAlready = (cmd: TrainingCommand, sessionId: string) => tableRows(cmd.db, 'training_attendance').some(item => item.sessionId === sessionId);

/* ── Enrolments ────────────────────────────────────────────────────────── */

const optionalSession = (cmd: TrainingCommand) => clean(cmd.body.sessionId, 140) ? sessionOf(cmd, cmd.body.sessionId) : undefined;

/** A student written by hand; the same person is not written twice. */
function outsideInput(cmd: TrainingCommand, id = ''): Row {
  const input = studentInput(cmd, cmd.body);
  const twin = twinOf(cmd, input, id);
  if (twin) refuse(`${text(twin.name)} is already registered${input.idNumber && text(twin.idNumber) === input.idNumber ? ' with this Emirates ID' : ''}.`, 409);
  return input;
}

const enrolments: Handler = cmd => {
  const { action, body, db } = cmd;
  const words = (status: string) => status === 'Enrolled' ? 'Enrolled' : status === 'Waitlisted' ? 'On the waiting list' : 'Sent for approval';
  if (action === 'request') {
    if (!cmd.empId) refuse('Your login is not linked to an employee. Ask HR to check your email.', 409);
    const person = personOf(cmd, cmd.empId);
    const max = cmd.settings.maxPerYear;
    const own = tableRows(db, 'training_enrollments').filter(item => item.studentId === person.id && item.why === WHY.self && text(item.enrollDate).startsWith(cmd.today.slice(0, 4)) && !['Rejected', 'Cancelled'].includes(text(item.status))).length;
    if (max && own >= max) refuse(`You already asked for ${own} course(s) this year. The limit is ${max}.`, 409);
    const reason = clean(body.reason, 1000) || refuse('Write why you want this course.');
    const item = openEnrolment(cmd, { person, course: courseOf(cmd), session: optionalSession(cmd), why: WHY.self, reason });
    const status = startChain(cmd, item);
    return done(text(item.id), `${person.name} · ${item.courseName} · asked`, SEATS, { message: words(status) });
  }
  if (action === 'nominate') {
    const person = personOf(cmd, body.studentId);
    if (person.kind !== 'Staff') refuse('Use Enrol outside trainee for people outside the centre.');
    const boss = lineManager(db, cmd.accounts, person.id);
    if (!cmd.staff && !(boss && isActor(cmd, boss.username))) refuse('Only their manager or the Training team can nominate this person.', 403);
    const reason = reasonOf(cmd);
    const item = openEnrolment(cmd, { person, course: courseOf(cmd), session: optionalSession(cmd), why: boss && isActor(cmd, boss.username) ? WHY.nominated : WHY.training, reason });
    const status = startChain(cmd, item);
    return done(text(item.id), `${person.name} · ${item.courseName} · nominated`, SEATS, { message: words(status) });
  }
  if (action === 'outside') {
    let id = clean(body.studentId, 140);
    if (!id) {
      id = addStudent(cmd, outsideInput(cmd));
    }
    const person = personOf(cmd, id);
    if (person.kind !== 'Outside') refuse('Use Nominate employee for staff.');
    const course = courseOf(cmd);
    const item = openEnrolment(cmd, { person, course, session: optionalSession(cmd), why: WHY.outside, reason: clean(body.reason, 1000) });
    if (clean(body.consent, 100).length > 2) saveConsent(cmd, [item], body.consent, text(item.id));
    if (!num(course.price)) { const status = place(cmd, item); return done(text(item.id), `${person.name} · ${course.name} · no fee`, ['training_students', ...SEATS], { message: words(status) }); }
    const invoice = makeInvoice(cmd, { person, course, enrolmentId: text(item.id), amount: num(course.price), discount: amountField(body.discount, 'discount', { optional: true, max: 100 }), vat: VAT.includes(text(body.vat)) ? num(body.vat) : refuse('Choose the VAT.'), due: dateField(body.due, 'due date', true) });
    saveRow(db, 'training_enrollments', text(item.id), { status: 'Manager approved', waitingFor: PAYMENT, waitingSince: cmd.now });
    // A discount of 100% leaves nothing to pay.
    const status = afterPayment(cmd, item.id);
    return done(text(item.id), `${person.name} · ${course.name} · ${invoice.invoiceNo}`, ['training_students', 'training_invoices', ...SEATS], { invoiceId: invoice.id, message: status === 'Manager approved' ? `Invoice ${text(invoice.invoiceNo)} made: ${aed(invoice.amount)}` : words(status) });
  }
  const item = enrolmentOf(cmd, idOf(cmd));
  const id = text(item.id);
  const title = `${item.studentName} · ${item.courseName}`;
  if (action === 'consent') {
    if (item.kind !== 'Outside' || !['Enrolled', 'Waitlisted', 'Manager approved'].includes(text(item.status))) refuse('Only a student who is booked needs a consent form.', 409);
    saveConsent(cmd, [item], body.files, id);
    return done(id, `${title} · consent form added`, SEATS, { message: 'Consent form saved' });
  }
  if (['approve', 'reject'].includes(action)) {
    if (![LINE, HEAD].includes(text(item.waitingFor))) refuse('This enrolment does not wait for a decision.', 409);
    const line = item.waitingFor === LINE;
    const named = isActor(cmd, item.managerUser) || cmd.covering.some(who => normalizeAccess(who) === normalizeAccess(item.managerUser));
    if (line ? !named && !cmd.seats.includes(MAIN) : !cmd.seats.includes(HEAD)) refuse(`This waits for ${line ? text(item.managerName) || 'the manager' : `the ${HEAD}`}.`, 403);
    refuseOwnDecision(cmd, [item.studentName, ...(item.why === WHY.self ? [item.createdBy] : line ? [] : [item.createdBy])]);
    if (action === 'reject') {
      const reason = reasonOf(cmd);
      signStep(cmd, item, line ? LINE : HEAD, 'Rejected', reason);
      endEnrolment(cmd, item, reason, 'Rejected');
      alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : '', item.createdBy], 'Training request rejected', `${text(item.courseName)}: ${reason}`);
      return done(id, `${title} · rejected: ${reason}`, SEATS);
    }
    if (clean(body.sessionId, 140)) {
      const session = sessionOf(cmd, body.sessionId);
      if (session.courseId !== item.courseId) refuse('This class belongs to another course.');
      item.batchId = session.id;
      saveRow(db, 'training_enrollments', id, { batchId: session.id, batchName: session.code });
    }
    signStep(cmd, item, line ? LINE : HEAD, 'Approved', clean(body.reason, 500));
    const status = line ? toTraining(cmd, item, true) : place(cmd, item);
    return done(id, `${title} · ${line ? 'manager' : HEAD} approved · ${status}`, SEATS, { message: status === 'Manager approved' ? `Approved. The ${HEAD} is next.` : words(status) });
  }
  if (action === 'cancel') {
    if (!OPEN_ENROLMENT.includes(text(item.status))) refuse('This enrolment is already closed.', 409);
    if (!cmd.staff && item.studentId !== cmd.empId && !isActor(cmd, item.createdBy)) refuse('Only the trainee or the Training team can cancel this.', 403);
    const session = text(item.batchId) ? queryById(db, 'training_batches', text(item.batchId)) : null;
    if (session && item.status === 'Enrolled' && day(session.startDate) <= cmd.today) refuse('The class has started. Mark the person absent instead.', 409);
    const reason = reasonOf(cmd);
    const covering = text(item.invoiceId) ? queryById(db, 'training_invoices', text(item.invoiceId)) : null;
    const paid = invoicesOf(cmd, id).reduce((sum, invoice) => sum + num(invoice.paid) - num(unpack(invoice).refunded), 0);
    endEnrolment(cmd, item, reason);
    if (text(item.bookingId)) billGroup(cmd, item.bookingId);
    alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : ''], 'Enrolment cancelled', `${text(item.courseName)}: ${reason}`);
    if (!cmd.staff) alertTeam(cmd, 'Enrolment cancelled', `${title}: ${reason}`);
    return done(id, `${title} · cancelled: ${reason}${paid ? ` · ${aed(paid)} was paid` : ''}`, [...SEATS, 'training_invoices'], { message: paid ? `Cancelled. ${aed(paid)} was already paid: use Return money on Fees & Budget.` : covering && num(covering.paid) ? 'Cancelled. The school has paid for this student: use Return money on Fees & Budget.' : 'Cancelled' });
  }
  if (action === 'waitlist' || action === 'move') {
    if (!['Enrolled', 'Waitlisted'].includes(text(item.status))) refuse('Only an approved enrolment can be moved.', 409);
    if (text(item.bookingId)) refuse('A group stays together. Move the whole group in Groups and schools, or cancel this student.', 409);
    const from = item.batchId;
    if (from && tableRows(db, 'training_attendance').some(row => row.sessionId === from && row.studentId === item.studentId)) refuse('This person already attended the class.', 409);
    if (action === 'waitlist') {
      saveRow(db, 'training_enrollments', id, { status: 'Waitlisted', batchId: '', batchName: '', waitSince: cmd.now, updatedDate: cmd.now });
      if (from) { promote(cmd, from, [id]); countSeats(cmd, from); }
      alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : ''], 'Waiting list', `${text(item.courseName)}: you are on the waiting list for the next class`);
      return done(id, `${title} · waits for the next class`, SEATS, { message: 'Waits for the next class' });
    }
    const session = sessionOf(cmd, body.sessionId);
    if (session.courseId !== item.courseId) refuse('This class belongs to another course.');
    if (session.id === from) refuse('This person is already in that class.');
    if (!['Planned', 'Open'].includes(text(session.status)) || day(session.startDate) < cmd.today) refuse('This class no longer takes bookings.', 409);
    if (item.kind === 'Outside' && !yes(session.outside)) refuse('This class is for staff only.', 409);
    const clash = clashFor(cmd, item, session);
    if (clash) refuse(`${text(item.studentName)} is in ${text(clash.code)} on those days.`, 409);
    saveRow(db, 'training_enrollments', id, { status: 'Waitlisted', batchId: session.id });
    const status = place(cmd, { ...item, status: 'Waitlisted', batchId: session.id });
    if (from) promote(cmd, from);
    return done(id, `${title} · moved to ${session.code} · ${status}`, SEATS, { message: words(status) });
  }
  if (action === 'finish') {
    // An online course has no class list, so the team says when somebody finished it.
    if (item.status !== 'Enrolled' || !isOnline(courseOf(cmd, item.courseId))) refuse('Only an online course is finished by hand.', 409);
    saveRow(db, 'training_enrollments', id, { finishedAt: cmd.today });
    const status = settle(cmd, { ...item, finishedAt: cmd.today });
    return status === 'Passed' ? done(id, `${title} · finished`, SEATS, { message: 'Passed' }) : refuse('A test result or a payment is still missing.', 409);
  }
  return unknown();
};

/* ── Trainees and trainers ─────────────────────────────────────────────── */

const trainees: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['training_students'];
  if (action === 'create') {
    const input = outsideInput(cmd);
    return done(addStudent(cmd, input), `${input.name} registered`, stamps);
  }
  if (action === 'import') {
    const { ids, added } = studentList(cmd, body.rows, clean(body.school, 160));
    return done(ids[0], `${added} students added from a list${ids.length - added ? `, ${ids.length - added} known already` : ''}`, stamps, { count: added, message: `${added} added${ids.length - added ? `, ${ids.length - added} known already` : ''}` });
  }
  if (action === 'fitness') {
    const person = personOf(cmd, body.studentId);
    const { type } = textFields(body, { type: { label: 'type', options: FITNESS } });
    const date = dateField(body.date, 'date', true);
    if (date > cmd.today) refuse('The date is in the future.');
    const validUntil = dateField(body.validUntil, 'last valid day');
    if (validUntil && validUntil < date) refuse('The last valid day is before the test.');
    const id = newId('FIT');
    const result = yes(body.passed) ? 'Passed' : 'Not passed';
    saveTrainingRecord(db, 'fitness', id, { studentId: person.id, studentName: person.name, type, date, validUntil, result, note: clean(body.note, 500), by: cmd.actorName }, cmd.now);
    saveTrainingFiles(cmd, body.files, id);
    const enrolled = result === 'Passed' && person.kind === 'Staff' ? autoEnrol(cmd) : 0;
    return done(id, `${person.name} · ${type}: ${result}`, [...SEATS], { message: enrolled ? 'Saved. A course that waited for this is enrolled.' : 'Saved' });
  }
  const person = row(cmd, 'training_students', idOf(cmd), 'Trainee');
  const id = text(person.id);
  if (action === 'edit') { const input = outsideInput(cmd, id); saveRow(db, 'training_students', id, { ...input, updatedDate: cmd.now }); return done(id, `${input.name} · changed`, stamps); }
  if (action === 'inactive' || action === 'active') {
    if (action === 'inactive' && tableRows(db, 'training_enrollments').some(item => item.studentId === id && OPEN_ENROLMENT.includes(text(item.status)))) refuse('This person still has an open enrolment.', 409);
    saveRow(db, 'training_students', id, { status: action === 'active' ? 'Active' : 'Inactive', updatedDate: cmd.now });
    return done(id, `${person.name} · ${action}`, stamps);
  }
  return unknown();
};

const trainers: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['training_trainers'];
  const input = (before?: Row): Row => {
    const words = textFields(body, { kind: { label: 'kind', options: TRAINER_KINDS }, qualification: { label: 'own qualification', limit: 200 }, email: { label: 'email', optional: true }, contact: { label: 'phone', optional: true } });
    const employee = words.kind === 'Staff' ? activeStaff(db).find(item => item.id === clean(body.empId, 140)) || refuse('Choose the employee.') : undefined;
    if (employee && live(db, 'training_trainers').some(item => item.id !== before?.id && item.empId === employee.id)) refuse(`${text(employee.name)} is already a trainer.`, 409);
    const subjects = list<string>(body.teaches);
    if (!subjects.length) refuse('Choose what this person teaches.');
    subjects.forEach(id => courseOf(cmd, id));
    const until = dateField(body.expiry, 'qualification expiry', true);
    if (until < cmd.today) refuse('This qualification has already ended.');
    return { empId: employee?.id || '', kind: words.kind, name: employee ? text(employee.name) : clean(body.name, 160) || refuse('Enter the name.'), email: employee?.email || words.email, contact: employee?.phone || words.contact, teaches: subjects, qualifications: words.qualification, qualificationExpiry: until, dayRate: amountField(body.dayRate, 'day rate', { optional: true }), practicalAuthorized: yes(body.signs) ? 1 : 0 };
  };
  if (action === 'create') {
    const values = input();
    const id = newId('TNR');
    saveRow(db, 'training_trainers', id, { ...values, status: 'Active', rating: 0, ...stamped(cmd) });
    if (!saveTrainingFiles(cmd, body.files, id)) refuse('Attach the qualification.');
    return done(id, `${values.name} · trainer added`, stamps);
  }
  const trainer = row(cmd, 'training_trainers', idOf(cmd), 'Trainer');
  const id = text(trainer.id);
  if (action === 'edit') { const values = input(trainer); saveRow(db, 'training_trainers', id, { ...values, updatedDate: cmd.now }); saveTrainingFiles(cmd, body.files, id); return done(id, `${values.name} · changed`, stamps); }
  if (action === 'renew') {
    const until = dateField(body.expiry, 'new expiry date', true);
    if (until <= cmd.today) refuse('The new expiry date must be in the future.');
    if (!saveTrainingFiles(cmd, body.files, id)) refuse('Attach the new qualification.');
    saveRow(db, 'training_trainers', id, { qualificationExpiry: until, updatedDate: cmd.now });
    return done(id, `${trainer.name} · qualification until ${until}`, stamps);
  }
  if (action === 'inactive' || action === 'active') {
    const next = tableRows(db, 'training_batches').find(session => ['Planned', 'Open'].includes(text(session.status)) && sessionEnd(session) >= cmd.today && trainersOf(session).includes(id));
    if (action === 'inactive' && next) refuse(`${trainer.name} still teaches ${text(next.code)}. Give it to another trainer first.`, 409);
    saveRow(db, 'training_trainers', id, { status: action === 'active' ? 'Active' : 'Inactive', updatedDate: cmd.now });
    return done(id, `${trainer.name} · ${action}`, stamps);
  }
  return unknown();
};

/* ── Tests, practicals and the logbook ─────────────────────────────────── */

/** The trainer who signs: the account's own trainer card, or the outside trainer whose signed paper the Training Manager attaches. */
function signer(cmd: TrainingCommand, studentId: unknown): Row {
  const own = myTrainer(cmd);
  const outside = clean(cmd.body.trainerId, 140) ? row(cmd, 'training_trainers', clean(cmd.body.trainerId, 140), 'Trainer') : undefined;
  if (!own && !outside) refuse('Only a trainer who can sign off practical work may do this.', 403);
  const trainer = outside && (!own || outside.id !== own.id) ? outside : own!;
  if (trainer !== own) {
    if (trainer.kind !== 'Outside') refuse(`${text(trainer.name)} signs with their own login.`, 403);
    mustHead(cmd, 'record the signature of an outside trainer');
    if (clean(cmd.body.files, 100).length < 3) refuse('Attach the paper the trainer signed.');
  }
  if (!num(trainer.practicalAuthorized)) refuse(`${text(trainer.name)} may not sign off practical work.`, 403);
  if (day(trainer.qualificationExpiry) < cmd.today) refuse(`The qualification of ${text(trainer.name)} has ended.`, 409);
  if (trainer.empId && trainer.empId === studentId) refuse('Nobody signs their own practical work.', 403);
  return trainer;
}
const enrolmentFor = (cmd: TrainingCommand, studentId: unknown, courseId: unknown) => tableRows(cmd.db, 'training_enrollments').filter(item => item.studentId === studentId && item.courseId === courseId && SEATED.includes(text(item.status)) && !tableRows(cmd.db, 'training_certificates').some(cert => cert.enrollmentId === item.id))
  .sort((a, b) => Number(b.status === 'Enrolled') - Number(a.status === 'Enrolled') || text(b.createdDate).localeCompare(text(a.createdDate)))[0] || refuse('This person is not enrolled in the course.', 409);

const assessments: Handler = cmd => {
  const { action, body, db } = cmd;
  const person = () => personOf(cmd, body.studentId);
  if (action === 'log-hours') {
    const who = cmd.staff && clean(body.studentId, 140) ? person() : personOf(cmd, cmd.empId || refuse('Your login is not linked to an employee.', 409));
    const course = courseOf(cmd);
    const item = enrolmentFor(cmd, who.id, course.id);
    if (!num(course.practicalHours)) refuse(`${text(course.name)} has no logbook hours.`, 409);
    const hours = amountField(body.hours, 'hours', { max: 24 }) || refuse('Enter the hours.');
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today) refuse('The day is in the future.');
    const total = tableRows(db, 'training_assessment_results').filter(row => row.type === 'Logbook' && row.studentId === who.id && row.date === date && row.status !== 'Returned').reduce((sum, row) => sum + num(row.hours), 0);
    if (total + hours > 24) refuse('More than 24 hours on one day.');
    const words = textFields(body, { place: { label: 'place', limit: 160 }, notes: { label: 'what was done', limit: 1000 } });
    const id = newId('RES');
    saveRow(db, 'training_assessment_results', id, { enrollmentId: item.id, studentId: who.id, studentName: who.name, courseId: course.id, courseName: course.name, batchId: item.batchId, type: 'Logbook', hours, marks: 0, date, place: words.place, notes: words.notes, attempt: 1, status: 'Waiting sign-off', since: cmd.now, ...stamped(cmd) });
    saveTrainingFiles(cmd, body.files, id);
    const session = text(item.batchId) ? tableRows(db, 'training_batches').find(row => row.id === item.batchId) : undefined;
    alertPeople(cmd, session ? trainersOf(session).map(key => live(db, 'training_trainers').find(row => row.id === key)?.empId) : [], 'Logbook hours to sign', `${who.name} · ${text(course.name)} · ${hours} h`);
    return done(id, `${who.name} · ${course.name} · ${hours} h logged`, RESULTS, { message: 'Sent for signature' });
  }
  if (action === 'record') {
    const who = person();
    const course = courseOf(cmd);
    const item = enrolmentFor(cmd, who.id, course.id);
    const session = text(item.batchId) ? tableRows(db, 'training_batches').find(row => row.id === item.batchId) : undefined;
    if (!cmd.staff && !(session && teaches(cmd, session))) refuse('Only the trainer of this class or the Training team can record a result.', 403);
    const { type } = textFields(body, { type: { label: 'type', options: RESULT_TYPES.slice(0, 2) } });
    // With a checklist the trainer marks every step and the score is worked out here.
    const wanted = type === 'Practical' ? stepsOf(course) : [];
    const steps = wanted.map((name): Row => { const one = list<Row>(body.steps).find(step => text(step.text) === name); return one && typeof one.pass === 'boolean' ? { text: name, pass: one.pass } : refuse(`Mark Pass or Fail for "${name}".`); });
    const score = steps.length ? stepScore(steps) : amountField(body.score, 'score', { max: 100 });
    const passMark = passMarkOf(course, type);
    const date = dateField(body.date, 'day') || cmd.today;
    if (date > cmd.today) refuse('The day is in the future.');
    const before = tableRows(db, 'training_assessment_results').filter(row => row.enrollmentId === item.id && row.type === type);
    if (before.some(row => row.status === 'Passed' || row.status === 'Waiting sign-off')) refuse(`${who.name} already has a ${type.toLowerCase()} result for this course.`, 409);
    if (before.some(row => row.status === 'Failed')) refuse(`${who.name} failed twice and must take the course again.`, 409);
    const booked = before.find(row => row.status === 'Scheduled');
    const attempt = 1 + before.filter(row => row.status === 'Resit').length;
    const passed = score >= passMark;
    const status = !passed ? attempt > 1 ? 'Failed' : 'Resit' : type === 'Practical' && num(course.practicalSignoff) ? 'Waiting sign-off' : 'Passed';
    const id = text(booked?.id) || newId('RES');
    const trainer = myTrainer(cmd) || (session && live(db, 'training_trainers').find(row => row.id === session.trainerId));
    saveRow(db, 'training_assessment_results', id, { enrollmentId: item.id, studentId: who.id, studentName: who.name, courseId: course.id, courseName: course.name, batchId: item.batchId, type, marks: score, passMark, ...(steps.length ? { steps } : {}), date, attempt, notes: clean(body.notes, 1000), trainerId: trainer?.id || '', assessor: trainer?.name || cmd.actorName, status, since: cmd.now, ...stamped(cmd) });
    saveTrainingFiles(cmd, body.files, id);
    saveTrainingFiles(cmd, body.photos, id);
    settle(cmd, item);
    alertPeople(cmd, [who.kind === 'Staff' ? who.id : ''], 'Test result', `${text(course.name)} · ${type}: ${score}% · ${status}`);
    return done(id, `${who.name} · ${course.name} · ${type} ${score}% · ${status}`, RESULTS, { message: status });
  }
  const result = row(cmd, 'training_assessment_results', idOf(cmd), 'Result');
  const id = text(result.id);
  const title = `${result.studentName} · ${result.courseName} · ${result.type}`;
  if (action === 'sign' || action === 'send-back') {
    if (result.status !== 'Waiting sign-off') refuse('This does not wait for a signature.', 409);
    const trainer = signer(cmd, result.studentId);
    if (action === 'send-back') {
      const reason = reasonOf(cmd);
      saveRow(db, 'training_assessment_results', id, { status: result.type === 'Logbook' ? 'Returned' : 'Resit', returned: reason, assessor: trainer.name, trainerId: trainer.id, updatedDate: cmd.now });
      alertPeople(cmd, [result.studentId], 'Practical work sent back', `${text(result.courseName)}: ${reason}`);
      return done(id, `${title} · sent back by ${trainer.name}: ${reason}`, RESULTS);
    }
    saveRow(db, 'training_assessment_results', id, { status: 'Passed', assessor: trainer.name, trainerId: trainer.id, signedAt: cmd.now, signedBy: trainer.name, updatedDate: cmd.now });
    saveTrainingFiles(cmd, body.files, id);
    const item = enrolmentOf(cmd, result.enrollmentId);
    const status = settle(cmd, item);
    alertPeople(cmd, [result.studentId], 'Practical work signed', `${text(result.courseName)}${result.type === 'Logbook' ? `: ${signedHours(tableRows(db, 'training_assessment_results'), item.id)} h signed` : ''}`);
    return done(id, `${title} · signed by ${trainer.name}${status === 'Passed' ? ' · course passed' : ''}`, RESULTS, { message: status === 'Passed' ? 'Signed. The course is passed.' : 'Signed' });
  }
  if (action === 'resit') {
    if (result.status !== 'Resit') refuse('Only a missed pass mark gets a resit.', 409);
    const date = dateField(body.date, 'day of the resit', true);
    if (date < cmd.today) refuse('The day has passed.');
    if (tableRows(db, 'training_assessment_results').some(row => row.enrollmentId === result.enrollmentId && row.type === result.type && num(row.attempt) > num(result.attempt))) refuse('A resit is already booked.', 409);
    const next = newId('RES');
    const { id: _id, marks: _marks, notes: _notes, returned: _returned, steps: _steps, ...rest } = result;
    saveRow(db, 'training_assessment_results', next, { ...rest, marks: 0, date, attempt: num(result.attempt) + 1, status: 'Scheduled', ...stamped(cmd) });
    alertPeople(cmd, [result.studentId], 'Resit booked', `${text(result.courseName)} · ${text(result.type)} on ${date}`);
    return done(next, `${title} · resit on ${date}`, RESULTS);
  }
  return unknown();
};

/* ── Certificates ──────────────────────────────────────────────────────── */

const CERTS = ['training_certificates', 'training_enrollments'];
function saveCert(cmd: TrainingCommand, input: Row): string {
  const certs = tableRows(cmd.db, 'training_certificates');
  for (const old of certs.filter(cert => cert.studentId === input.studentId && cert.courseId === input.courseId && !['Revoked', 'Renewed'].includes(text(cert.status)) && (day(cert.expiryDate) || '9999') <= (day(input.expiryDate) || '9999'))) saveRow(cmd.db, 'training_certificates', text(old.id), { status: 'Renewed', renewedAt: cmd.today });
  const id = newId('CERT');
  saveRow(cmd.db, 'training_certificates', id, { ...input, code: secret(), status: 'Valid', ...stamped(cmd) });
  return id;
}
const certificates: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'issue') {
    mustHead(cmd, 'issue a certificate');
    const ids = list<string>(body.ids);
    if (!ids.length) refuse('Choose who gets a certificate.');
    const made = ids.map(key => {
      const item = enrolmentOf(cmd, key);
      if (item.status !== 'Passed') refuse(`${text(item.studentName)} has not passed ${text(item.courseName)}.`, 409);
      if (tableRows(db, 'training_certificates').some(cert => cert.enrollmentId === item.id)) refuse(`${text(item.studentName)} already has this certificate.`, 409);
      if (item.studentId === cmd.empId) refuse('Another manager must sign your own certificate.', 403);
      const course = courseOf(cmd, item.courseId);
      const issued = dateField(body.issued, 'issue date') || cmd.today;
      if (issued > cmd.today) refuse('The issue date is in the future.');
      if (issued < day(item.passedAt)) refuse(`${text(item.studentName)} passed on ${day(item.passedAt)}.`);
      const number = nextNo(cmd, tableRows(db, 'training_certificates').map(cert => cert.number), `FAC-C-${issued.slice(2, 4)}-`, 4);
      const session = text(item.batchId) ? queryById(db, 'training_batches', text(item.batchId)) : null;
      saveCert(cmd, { number, studentId: item.studentId, studentName: item.studentName, kind: item.kind, group: item.group, courseId: course.id, courseName: course.name, duty: course.duty || '', enrollmentId: item.id, batchId: item.batchId, trainerName: session?.trainerName || '', type: 'FAC', issueDate: issued, expiryDate: num(course.validMonths) ? addMonths(issued, num(course.validMonths)) : '', signedBy: cmd.actorName });
      alertPeople(cmd, [item.kind === 'Staff' ? item.studentId : ''], 'Your certificate is ready', `${text(course.name)} · ${number}`);
      return number;
    });
    return done(ids[0], `${made.join(', ')} issued`, CERTS, { message: made.length === 1 ? `${made[0]} issued` : `${made.length} certificates issued` });
  }
  if (action === 'upload') {
    const person = personOf(cmd, body.studentId);
    const course = courseOf(cmd);
    const words = textFields(body, { number: { label: 'certificate number', limit: 80 }, issuer: { label: 'name of the issuer', limit: 160 } });
    const issued = dateField(body.issued, 'issue date', true);
    if (issued > cmd.today) refuse('The issue date is in the future.');
    const until = dateField(body.expires, 'expiry date');
    if (until && until <= issued) refuse('The expiry date is before the issue date.');
    if (tableRows(db, 'training_certificates').some(cert => normalizeAccess(cert.number) === normalizeAccess(words.number) && cert.studentId === person.id)) refuse('This certificate is already here.', 409);
    const id = saveCert(cmd, { number: words.number, studentId: person.id, studentName: person.name, kind: person.kind, group: person.group, courseId: course.id, courseName: course.name, duty: course.duty || '', type: 'Outside', issueDate: issued, expiryDate: until, signedBy: words.issuer });
    if (!saveTrainingFiles(cmd, body.files, id)) refuse('Attach the certificate.');
    return done(id, `${person.name} · ${course.name} · ${words.number} uploaded`, CERTS);
  }
  if (action === 'remind') {
    const wanted = list<string>(body.ids);
    const soon = tableRows(db, 'training_certificates').filter(cert => (!wanted.length || wanted.includes(text(cert.id))) && ['Expiring soon', 'Expired'].includes(certStage(cert, cmd.today, cmd.settings.remindDays)));
    if (!soon.length) refuse('No certificate is about to expire.', 409);
    for (const cert of soon) { alertPeople(cmd, [cert.kind === 'Outside' ? '' : cert.studentId], 'Certificate ends soon', `${text(cert.courseName)} · ${day(cert.expiryDate)}`); saveRow(db, 'training_certificates', text(cert.id), { remindedAt: cmd.now }); }
    const told = new Set(cmd.alerts.flatMap(alert => alert.users)).size;
    return done(text(soon[0].id), `${soon.length} renewal reminder(s), ${told} told in the ERP`, CERTS, { message: `${told} of ${new Set(soon.map(cert => cert.studentId)).size} people told in the ERP` });
  }
  const cert = row(cmd, 'training_certificates', idOf(cmd), 'Certificate');
  if (action === 'sent') { saveRow(db, 'training_certificates', text(cert.id), { sentAt: cmd.now, sentBy: cmd.actorName }); return done(text(cert.id), `${cert.number} · email opened`, CERTS); }
  if (action === 'revoke') {
    mustHead(cmd, 'revoke a certificate');
    if (cert.status === 'Revoked') refuse('This certificate is already revoked.', 409);
    const reason = reasonOf(cmd);
    saveRow(db, 'training_certificates', text(cert.id), { status: 'Revoked', revokedReason: reason, revokedBy: cmd.actorName, revokedDate: cmd.today });
    alertPeople(cmd, [cert.studentId], 'Certificate revoked', `${text(cert.courseName)} · ${text(cert.number)}: ${reason}`);
    return done(text(cert.id), `${cert.number} · revoked: ${reason}`, CERTS);
  }
  return unknown();
};

/* ── Role rules ────────────────────────────────────────────────────────── */

const rules: Handler = cmd => {
  const { action, body, db } = cmd;
  const after = () => { const n = autoEnrol(cmd); return n ? `Saved. ${n} enrolled by role.` : 'Saved'; };
  if (action === 'group') {
    const { name } = textFields(body, { name: { label: 'group', options: NAMED_GROUPS } });
    const members = list<string>(body.members);
    members.forEach(id => activeStaff(db).some(person => person.id === id) || refuse('Choose people from the list.'));
    saveTrainingRecord(db, 'groups', 'groups', { ...namedGroups(db), [name]: [...new Set(members)] }, cmd.now);
    return done('groups', `${name}: ${members.length} people`, SEATS, { message: after() });
  }
  if (action === 'remove') { const rule = record(cmd, 'rule', idOf(cmd), 'Rule'); saveTrainingRecord(db, 'rule', text(rule.id), { status: 'Removed', removedBy: cmd.actorName }, cmd.now); return done(text(rule.id), `${rule.role} · ${rule.courseName} no longer needed`, SEATS); }
  if (action === 'save') {
    const course = courseOf(cmd);
    if (course.status !== 'Published') refuse('Publish the course first.', 409);
    const role = clean(body.role, 160) || refuse('Choose the role.');
    const known = [...AUDIENCES.slice(1), ...activeStaff(db).map(person => text(person.role))];
    if (!known.some(name => normalizeAccess(name) === normalizeAccess(role))) refuse('Choose a role from the list.');
    const all = trainingRecords(db, 'rule').filter(rule => rule.status !== 'Removed');
    const id = clean(body.id, 140);
    if (id) record(cmd, 'rule', id, 'Rule');
    if (all.some(rule => rule.id !== id && normalizeAccess(rule.role) === normalizeAccess(role) && rule.courseId === course.id)) refuse(`${role} already needs ${text(course.name)}.`, 409);
    const key = id || newId('RUL');
    saveTrainingRecord(db, 'rule', key, { role, courseId: course.id, courseName: course.name, beforeShift: yes(body.beforeShift), renewMonths: countField(body.renewMonths, 'number of months', { optional: true, max: 240 }), status: 'Active', by: cmd.actorName }, cmd.now);
    return done(key, `${role} needs ${course.name}`, SEATS, { message: after() });
  }
  if (action === 'book') {
    // Puts everybody with a gap on the way: the ones who can start, start.
    const n = autoEnrol(cmd);
    return done(clean(body.role, 160) || 'all', `${n} enrolled by role`, SEATS, { message: n ? `${n} people enrolled or on the waiting list` : 'Everybody with a gap is already booked, or must finish another course first' });
  }
  return unknown();
};

/* ── Evaluation, reports, settings, notes ──────────────────────────────── */

/** Stops an answer before the person has been in the class. */
export function mustHaveAttended(cmd: Pick<TrainingCommand, 'db' | 'today'>, item: Row) {
  const session = text(item.batchId) ? queryById(cmd.db, 'training_batches', text(item.batchId)) : null;
  if (session && sessionEnd(session) > cmd.today) refuse('Feedback opens on the last day of the class.', 409);
  if (!['Enrolled', 'Passed', 'Failed'].includes(text(item.status))) refuse('Feedback opens after the class.', 409);
  return session;
}
export function saveFeedback(cmd: Pick<TrainingCommand, 'db' | 'now' | 'today'>, item: Row, body: Row, writer = '') {
  const session = mustHaveAttended(cmd, item);
  const id = `feedback:${item.id}`;
  if (trainingRecords(cmd.db, 'feedback').some(row => row.id === id)) refuse(writer ? `The feedback of ${text(item.studentName)} is already written.` : 'You already answered. Thank you.', 409);
  const rating = countField(body.rating, 'rating from 1 to 5', { max: 5 });
  saveTrainingRecord(cmd.db, 'feedback', id, { enrollmentId: item.id, sessionId: item.batchId, courseId: item.courseId, trainerId: session?.trainerId || '', rating, text: clean(body.text, 1000), date: cmd.today, ...(writer ? { by: writer } : {}) }, cmd.now);
  return rating;
}
const evaluation: Handler = cmd => {
  if (cmd.action === 'class-feedback') {
    // Students from outside have no login: the trainer or the Training team writes down what they said.
    const session = sessionOf(cmd, cmd.body.sessionId);
    mustTeach(cmd, session);
    const answers = list<Row>(cmd.body.answers);
    if (!answers.length) refuse('Give at least one student a rating.');
    for (const answer of answers) {
      const one = enrolmentOf(cmd, answer.id);
      if (one.batchId !== session.id) refuse('This person is not in the class.');
      if (one.kind !== 'Outside') refuse(`${text(one.studentName)} answers in My training.`, 409);
      if (!tableRows(cmd.db, 'training_attendance').some(row => row.sessionId === session.id && row.studentId === one.studentId && row.status !== 'Absent')) refuse(`${text(one.studentName)} did not come to the class.`, 409);
      saveFeedback(cmd, one, answer, cmd.actorName);
    }
    return done(text(session.id), `${text(session.code)} · feedback of ${answers.length} student${answers.length === 1 ? '' : 's'} written`, ['training_records'], { message: `Feedback of ${answers.length} student${answers.length === 1 ? '' : 's'} saved` });
  }
  const item = enrolmentOf(cmd, idOf(cmd));
  if (cmd.action === 'feedback') {
    if (item.studentId !== cmd.empId) refuse('Only the trainee can answer.', 403);
    // The rating stays anonymous in the history: the answer itself has no name.
    saveFeedback(cmd, item, cmd.body);
    return done(text(item.id), `${item.courseName} · feedback received`, ['training_records'], { message: 'Thank you' });
  }
  if (cmd.action === 'impact') {
    const boss = lineManager(cmd.db, cmd.accounts, item.studentId);
    if (!(boss && isActor(cmd, boss.username)) && !(cmd.staff && cmd.seats.includes(HEAD))) refuse('Only their manager can answer this.', 403);
    if (!impactDue(item, trainingRecords(cmd.db, 'impact'), cmd.today)) refuse('This check is not due, or it is already answered.', 409);
    const { answer } = textFields(cmd.body, { answer: { label: 'answer', options: IMPACT } });
    saveTrainingRecord(cmd.db, 'impact', `impact:${item.id}`, { enrollmentId: item.id, studentId: item.studentId, studentName: item.studentName, courseId: item.courseId, answer, note: clean(cmd.body.note, 1000), by: cmd.actorName, date: cmd.today }, cmd.now);
    return done(text(item.id), `${item.studentName} uses ${item.courseName} at work: ${answer}`, ['training_records']);
  }
  return unknown();
};

const reports: Handler = cmd => {
  const id = cmd.action === 'create' ? '' : idOf(cmd);
  const known = REPORTS.some(item => item.id === id) || trainingRecords(cmd.db, 'report').some(item => item.id === id);
  const input = () => {
    const words = textFields(cmd.body, { owner: { label: 'owner' }, schedule: { label: 'schedule', options: SCHEDULES }, format: { label: 'format', options: ['PDF', 'Excel'], optional: true } });
    if (!cmd.accounts.some(user => user.name === words.owner)) refuse('The owner needs an ERP login to receive the report.');
    return words;
  };
  if (cmd.action === 'create') {
    const { report } = textFields(cmd.body, { report: { label: 'report', options: REPORTS.map(item => item.id) } });
    const name = clean(cmd.body.name, 160) || report;
    const key = newId('RPT');
    saveTrainingRecord(cmd.db, 'report', key, { name, report, ...input(), since: cmd.today, createdBy: cmd.username }, cmd.now);
    return done(key, `Report ${name}`, ['training_records']);
  }
  if (!known) refuse('Report not found.', 404);
  if (cmd.action === 'run') { saveTrainingRecord(cmd.db, 'report', id, { lastRun: cmd.now, lastRunBy: cmd.actorName }, cmd.now); return done(id, 'Report run', ['training_records']); }
  if (cmd.action === 'schedule') { const words = input(); saveTrainingRecord(cmd.db, 'report', id, { ...words, since: cmd.today }, cmd.now); return done(id, `Schedule: ${words.schedule}, ${words.owner}`, ['training_records']); }
  if (cmd.action === 'remove') {
    if (REPORTS.some(item => item.id === id)) refuse('The standard reports stay.', 409);
    cmd.db.run("DELETE FROM training_records WHERE id = ? AND kind = 'report'", [id]);
    return done(id, 'Report removed', ['training_records']);
  }
  return unknown();
};

const settings: Handler = cmd => {
  mustHead(cmd, 'change these settings');
  if (cmd.action !== 'save') return unknown();
  const { body, db } = cmd;
  const address = clean(body.address, 200).replace(/\/+$/, '');
  if (address && !/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(address)) refuse('Enter the address as https://...');
  const next: Row = {
    remindDays: countField(body.remindDays, 'number of days', { max: 365 }), notifyManager: yes(body.notifyManager), managerApproval: yes(body.managerApproval), maxPerYear: countField(body.maxPerYear, 'number of courses', { optional: true, max: 100 }),
    minAttendance: countField(body.minAttendance, 'attendance', { max: 100 }), traineesPerTrainer: countField(body.traineesPerTrainer, 'number of trainees', { optional: true, max: 100 }), address,
  };
  const existing = db.exec('SELECT id FROM training_settings WHERE key = ?', [SETTINGS_KEY])[0]?.values[0]?.[0];
  putRow(db, 'training_settings', { id: existing || SETTINGS_KEY, key: SETTINGS_KEY, value: JSON.stringify(next), updatedBy: cmd.username, updatedDate: cmd.now });
  const before = cmd.settings as unknown as Row;
  return done('settings', Object.entries(next).filter(([key, value]) => before[key] !== value).map(([key, value]) => `${key}: ${value}`).join(', ') || 'No change', ['training_settings']);
};

const TABLES = ['training_courses', 'training_batches', 'training_enrollments', 'training_students', 'training_trainers', 'training_assessment_results', 'training_certificates', 'training_invoices', 'training_expenses'];
const MONEY = ['training_invoices', 'training_expenses'];
const notes: Handler = cmd => {
  const recordId = clean(cmd.body.recordId, 160) || refuse('Select a record.');
  const known = (cmd.staff ? TABLES : MONEY).some(table => queryById(cmd.db, table, recordId)) || (cmd.staff && ['booking', 'injury', 'daily'].some(kind => trainingRecords(cmd.db, kind).some(item => item.id === recordId))) || ['transfer', 'refund'].some(kind => trainingRecords(cmd.db, kind).some(item => item.id === recordId))
    || (cmd.staff && (recordId.startsWith('role:') || activeStaff(cmd.db).some(person => person.id === recordId) || REPORTS.some(item => item.id === recordId) || trainingRecords(cmd.db, 'report').some(item => item.id === recordId)));
  if (!known) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const words = clean(cmd.body.text, 2000) || refuse('Write a comment.');
    saveTrainingRecord(cmd.db, 'comment', newId('COM'), { recordId, text: words, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added', ['training_records']);
  }
  if (cmd.action === 'attach') return done(recordId, `${saveTrainingFiles(cmd, cmd.body.files, recordId) || refuse('Choose a file.')} file(s) added`, ['training_records']);
  return unknown();
};

export const TRAINING_HANDLERS: Record<string, Handler> = { courses, sessions, enrolments, groups, trainees, trainers, assessments, certificates, rules, budget, evaluation, reports, settings, notes };
