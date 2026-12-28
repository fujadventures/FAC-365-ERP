/*
 * The Training rules, shared by the server and the pages: what each word means,
 * who still needs what, and when somebody has passed. Nothing here reads the
 * database, so a page and its API can never disagree.
 */

export type Rec = Record<string, unknown>;
export const text = (value: unknown) => String(value ?? '').trim();
export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
export const day = (value: unknown) => text(value).slice(0, 10);
export const list = <T = Rec>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  try { const parsed = JSON.parse(text(value) || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
};
const DAY = 86400000;
export const shiftDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** The same day some months later; the last day of the month when that day does not exist. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const same = (a: unknown, b: unknown) => !!text(a) && text(a).toLowerCase() === text(b).toLowerCase();

/* ── Seats and settings ────────────────────────────────────────────────── */

export const HEAD = 'Training Manager';
export const LINE = 'Manager';
export const FINANCE = 'Finance Manager';
export const MAIN = 'Main Manager';
export const PAYMENT = 'Payment';
export const WAITING = 'Waiting approval';
export const BUDGET_CHAIN = [HEAD, FINANCE, MAIN];

export interface TrainingSettings { remindDays: number; notifyManager: boolean; managerApproval: boolean; maxPerYear: number; minAttendance: number }
export const SETTINGS: TrainingSettings = { remindDays: 60, notifyManager: true, managerApproval: true, maxPerYear: 0, minAttendance: 90 };

/* ── Courses ───────────────────────────────────────────────────────────── */

export const COURSE_TYPES = ['Certification', 'Mandatory', 'Practical', 'Internal', 'Online'];
export const AUDIENCES = ['Nobody', 'All staff', 'Field staff', 'Rangers', 'Water sports staff'];
/** Groups whose members the Training team lists by name; nothing in HR says who they are. */
export const NAMED_GROUPS = ['Field staff', 'Water sports staff'];
export const SWIM = 'Swim test 400 m';
export const MEDICAL = 'Medical fitness form';
export const FITNESS = [SWIM, MEDICAL];
/** What a course counts as for the rest of the ERP. */
export const DUTIES = ['First aid', 'Lifeguard', 'Rope access', 'Driving'];
/** An expired certificate for one of these takes the person off the task. */
export const SAFETY_DUTIES = DUTIES.slice(0, 3);
export const COURSE_STATUSES = ['Draft', 'In approval', 'Published', 'Needs update', 'Archived'];

/** Titles whose newest version is past its review date. */
export function staleMaterials(courseId: unknown, materials: Rec[], today: string): Rec[] {
  const newest = new Map<string, Rec>();
  for (const item of materials) {
    if (item.courseId !== courseId) continue;
    const key = text(item.title).toLowerCase();
    const known = newest.get(key);
    if (!known || num(item.version) >= num(known.version)) newest.set(key, item);
  }
  return [...newest.values()].filter(item => day(item.reviewBy) && day(item.reviewBy) < today);
}
export const courseStage = (course: Rec, materials: Rec[], today: string) => course.pending ? 'In approval' :
  course.status === 'Published' && staleMaterials(course.id, materials, today).length ? 'Needs update' : text(course.status) || 'Draft';
export const isOnline = (course: Rec | undefined) => course?.category === 'Online';
export const lengthText = (hours: unknown) => {
  const h = num(hours);
  if (!h) return '—';
  if (h < 8) return h === 4 ? '½ day' : `${h} hour${h === 1 ? '' : 's'}`;
  const days = Math.round(h / 8 * 10) / 10;
  return `${days} day${days === 1 ? '' : 's'}`;
};
export const validText = (months: unknown) => {
  const m = num(months);
  return !m ? '—' : m % 12 ? `${m} months` : `${m / 12} year${m === 12 ? '' : 's'}`;
};
/** FA for First aid & CPR, WFR for Wilderness first responder. */
export const initials = (name: unknown) => {
  const words = text(name).replace(/&.*/, '').split(/[^A-Za-z]+/).filter(word => word && !/^(and|of|the|level|for|in)$/i.test(word));
  const letters = words.length > 1 ? words.slice(0, 3).map(word => word[0]).join('') : (words[0] || 'TR').slice(0, 2);
  return letters.toUpperCase();
};

/* ── Sessions and seats ────────────────────────────────────────────────── */

export const PLACES = ['Training room', 'Wadi Wurayah', 'Al Aqah beach', 'Al Hayl climbing wall', 'Snoopy Island'];
export const SESSION_STATUSES = ['Planned', 'Open', 'Full', 'Running', 'Completed', 'Cancelled'];
export const CANCEL_REASONS = ['Weather', 'Trainer not available', 'Too few trainees', 'Place not available', 'Other'];
/** Words that keep a seat in a class. */
export const SEATED = ['Enrolled', 'Passed', 'Failed'];
/** Words that are still going somewhere. */
export const OPEN_ENROLMENT = ['Requested', 'Manager approved', 'Enrolled', 'Waitlisted'];
export const ENROLMENT_STATUSES = ['Requested', 'Manager approved', 'Enrolled', 'Waitlisted', 'Rejected', 'Cancelled', 'Passed', 'Failed'];
export const WHY = { expiring: 'Certificate expiring', nominated: 'Manager nominated', training: 'Training nominated', self: 'Self request', mandatory: 'Mandatory · by role', outside: 'Outside trainee' };

export const seatsTaken = (enrolments: Rec[], sessionId: unknown) => enrolments.filter(item => item.batchId === sessionId && SEATED.includes(text(item.status))).length;
export const waitlistOf = (enrolments: Rec[], sessionId: unknown) => enrolments.filter(item => item.batchId === sessionId && item.status === 'Waitlisted')
  .sort((a, b) => text(a.waitSince || a.createdDate).localeCompare(text(b.waitSince || b.createdDate)));
export const sessionEnd = (session: Rec) => day(session.endDate) || day(session.startDate);
export function sessionStage(session: Rec, taken: number, today: string): string {
  const status = text(session.status) || 'Planned';
  if (['Cancelled', 'Completed', 'Planned'].includes(status)) return status;
  if (sessionEnd(session) < today) return 'Completed';
  if (day(session.startDate) <= today) return 'Running';
  return num(session.capacity) && taken >= num(session.capacity) ? 'Full' : 'Open';
}
export const sessionLive = (session: Rec, today: string) => !['Cancelled', 'Completed'].includes(text(session.status)) && sessionEnd(session) >= today;
export const overlaps = (a: Rec, b: Rec) => day(a.startDate) <= sessionEnd(b) && day(b.startDate) <= sessionEnd(a);
/** Everyone who teaches a session: the trainer and the extra trainers. */
export const trainersOf = (session: Rec) => [text(session.trainerId), ...list<string>(session.helperIds)].filter(Boolean);
export const trainerClash = (session: Rec, sessions: Rec[], trainerId: string, today = '') => sessions.find(other =>
  other.id !== session.id && !['Cancelled', 'Completed'].includes(text(other.status)) && (!today || sessionEnd(other) >= today) && trainersOf(other).includes(trainerId) && overlaps(session, other));

/* ── Attendance ────────────────────────────────────────────────────────── */

export const MARKS = ['Present', 'Late', 'Absent'];
/** The days somebody was marked: a day nobody recorded is not held against anyone. */
export const heldDays = (attendance: Rec[], sessionId: unknown) => [...new Set(attendance.filter(row => row.sessionId === sessionId).map(row => day(row.date)))].sort();
/** The days of a class up to `until` that nobody marked. Days without a class (a No-go, a weekend) do not count. */
export function unmarkedDays(session: Rec, attendance: Rec[], until: string): string[] {
  const done = [...heldDays(attendance, session.id), ...list(session.offDays)];
  const last = sessionEnd(session) < until ? sessionEnd(session) : until;
  const days: string[] = [];
  for (let at = day(session.startDate); at && at <= last && days.length < 370; at = shiftDays(at, 1)) if (!done.includes(at)) days.push(at);
  return days;
}
export const shortDays = (days: string[]) => days.slice(0, 5).map(at => `${Number(at.slice(8))} ${new Date(at + 'T00:00:00Z').toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}`).join(', ') + (days.length > 5 ? ` and ${days.length - 5} more` : '');
export function attendancePct(attendance: Rec[], sessionId: unknown, studentId: unknown): number | null {
  const held = heldDays(attendance, sessionId);
  if (!held.length) return null;
  const there = new Set(attendance.filter(row => row.sessionId === sessionId && row.studentId === studentId && ['Present', 'Late'].includes(text(row.status))).map(row => day(row.date)));
  return Math.round(there.size / held.length * 100);
}
export function sessionAttendance(attendance: Rec[], enrolments: Rec[], sessionId: unknown): number | null {
  const all = enrolments.filter(item => item.batchId === sessionId && SEATED.includes(text(item.status))).map(item => attendancePct(attendance, sessionId, item.studentId)).filter((n): n is number => n !== null);
  return all.length ? Math.round(all.reduce((sum, n) => sum + n, 0) / all.length) : null;
}
/** What one trainee spent learning on one enrolment: the course hours for the days they came, and the signed logbook hours. A class that still runs counts only the days that were marked. */
export function hoursOf(enrolment: Rec, source: { courses: Rec[]; sessions: Rec[]; attendance: Rec[]; results: Rec[] }): number {
  const course = source.courses.find(item => item.id === enrolment.courseId);
  const pct = isOnline(course) ? (enrolment.status === 'Passed' ? 100 : 0) : attendancePct(source.attendance, enrolment.batchId, enrolment.studentId) || 0;
  const session = ['Passed', 'Failed'].includes(text(enrolment.status)) ? undefined : source.sessions.find(item => item.id === enrolment.batchId);
  const held = session ? heldDays(source.attendance, session.id).length : 0;
  const share = session && held ? held / (held + unmarkedDays(session, source.attendance, sessionEnd(session)).length) : 1;
  return Math.round((num(course?.hours) * pct / 100 * share + signedHours(source.results, enrolment.id)) * 10) / 10;
}
/** The day an enrolment counts in: when it was finished, else when the class started. */
export const learnedOn = (enrolment: Rec, sessions: Rec[]) => day(enrolment.passedAt) || day(sessions.find(session => session.id === enrolment.batchId)?.startDate);

/** The newest weather word for a session, or '' when nobody checked. */
export const weatherOf = (checks: Rec[], sessionId: unknown) => checks.filter(row => row.sessionId === sessionId).sort((a, b) => text(b.at).localeCompare(text(a.at)))[0];

/* ── Students and groups ───────────────────────────────────────────────── */

export const ADULT = 18;
export function ageOn(birthDate: unknown, today: string): number | null {
  const born = day(birthDate);
  if (!born) return null;
  return Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);
}
export const isChild = (person: Rec | undefined, today: string) => { const age = ageOn(person?.birthDate, today); return age !== null && age < ADULT; };
/** What a child still lacks for one course. The consent form belongs to the course, not to the child. */
export const childMissing = (person: Rec | undefined, enrolment: Rec | undefined, today: string) => !isChild(person, today) ? [] : [...(text(person?.guardian) && text(person?.guardianPhone) ? [] : ['guardian']), ...(!enrolment || text(enrolment.consentAt) ? [] : ['consent form'])];
/** The columns of the student list in Excel, in this order. */
export const STUDENT_COLUMNS: [string, string][] = [['name', 'Name'], ['birthDate', 'Date of birth'], ['idNumber', 'Emirates ID'], ['guardian', 'Guardian'], ['guardianPhone', 'Guardian phone'], ['nationality', 'Nationality'], ['mobile', 'Mobile'], ['email', 'Email']];
export const MAX_STUDENTS = 100;

/* ── What happened in class ────────────────────────────────────────────── */

export const INJURY_LEVELS = ['First aid on site', 'Sent to a clinic or hospital', 'Serious, ambulance called'];

/* ── Results and passing ───────────────────────────────────────────────── */

export const RESULT_TYPES = ['Written', 'Practical', 'Logbook'];
export const RESULT_STATUSES = ['Scheduled', 'Waiting sign-off', 'Passed', 'Resit', 'Failed', 'Returned'];
export const signedHours = (results: Rec[], enrolmentId: unknown) => results.filter(row => row.enrollmentId === enrolmentId && row.type === 'Logbook' && row.status === 'Passed').reduce((sum, row) => sum + num(row.hours), 0);
const latest = (results: Rec[], enrolmentId: unknown, type: string) => results.filter(row => row.enrollmentId === enrolmentId && row.type === type && row.status !== 'Scheduled')
  .sort((a, b) => num(b.attempt) - num(a.attempt) || text(b.createdDate).localeCompare(text(a.createdDate)))[0];

/** The tests a course has: a practical course has no written one. */
export const testsOf = (course: Rec): string[] => [
  ...(num(course.passMark) > 0 && course.category !== 'Practical' ? ['Written'] : []),
  ...(course.category === 'Practical' || num(course.practicalSignoff) > 0 || stepsOf(course).length ? ['Practical'] : []),
];
/** The practical steps of a course that the trainer marks one by one. */
export const stepsOf = (course: Rec | undefined): string[] => list<string>(course?.checklist).map(text).filter(Boolean);
/** A checklist without a pass mark is passed only when every step is. */
export const passMarkOf = (course: Rec, type: string) => num(course.passMark) || (type === 'Practical' && stepsOf(course).length ? 100 : 0);
export const stepScore = (steps: Rec[]) => steps.length ? Math.floor(steps.filter(step => step.pass === true).length / steps.length * 100) : 0;

export interface Outcome { status: 'Enrolled' | 'Passed' | 'Failed'; missing: string[]; why: string }
/** Where one trainee stands on one course: what is missing, or why it was failed. */
export function outcomeOf(source: { course: Rec; enrolment: Rec; session?: Rec; attendance: Rec[]; results: Rec[]; owing: number; minAttendance: number; today: string }): Outcome {
  const { course, enrolment, session, attendance, results, today } = source;
  const missing: string[] = [];
  const online = isOnline(course);
  const ended = online || (!!session && (session.status === 'Completed' || sessionEnd(session) < today));
  let why = '';
  if (!online) {
    const pct = session ? attendancePct(attendance, session.id, enrolment.studentId) : null;
    if (!session) missing.push('A class');
    else if (!ended) missing.push('The class has not finished');
    // A day nobody marked says nothing about the person, so it neither passes nor fails them.
    const open = session && ended ? unmarkedDays(session, attendance, today) : [];
    if (session && ended && pct === null) missing.push('Attendance not marked');
    else if (open.length) missing.push(`Attendance not marked for ${shortDays(open)}`);
    if (pct !== null && pct < source.minAttendance) {
      if (ended && !open.length) why = `Attendance ${pct}%, ${source.minAttendance}% is needed`;
      else missing.push(`Attendance ${pct}% of ${source.minAttendance}%`);
    }
  }
  for (const type of testsOf(course)) {
    const last = latest(results, enrolment.id, type);
    if (last?.status === 'Failed') why = why || `${type} failed`;
    else if (last?.status !== 'Passed') missing.push(last?.status === 'Waiting sign-off' ? `${type} sign-off` : last?.status === 'Resit' ? `${type} resit` : `${type} test`);
  }
  const hours = num(course.practicalHours);
  if (hours && signedHours(results, enrolment.id) < hours) missing.push(`Logbook ${signedHours(results, enrolment.id)} of ${hours} hours signed`);
  if (source.owing > 0) missing.push('Fee not fully paid');
  return why ? { status: 'Failed', missing, why } : { status: missing.length ? 'Enrolled' : 'Passed', missing, why: '' };
}

/* ── Certificates ──────────────────────────────────────────────────────── */

export const CERT_STATUSES = ['Valid', 'Expiring soon', 'Expired', 'Renewed', 'Revoked'];
export function certStage(cert: Rec, today: string, soon = SETTINGS.remindDays): string {
  if (['Revoked', 'Renewed'].includes(text(cert.status))) return text(cert.status);
  const until = day(cert.expiryDate);
  if (!until) return 'Valid';
  return until < today ? 'Expired' : until <= shiftDays(today, soon) ? 'Expiring soon' : 'Valid';
}
export const certGood = (cert: Rec, today: string) => ['Valid', 'Expiring soon'].includes(certStage(cert, today));
/** The certificate that counts for a person and a course: the one that lasts longest. */
export const bestCert = (certs: Rec[], studentId: unknown, courseId: unknown) => certs.filter(cert => cert.studentId === studentId && cert.courseId === courseId && cert.status !== 'Revoked')
  .sort((a, b) => (day(b.expiryDate) || '9999').localeCompare(day(a.expiryDate) || '9999'))[0];

/* ── Trainers ──────────────────────────────────────────────────────────── */

export const TRAINER_KINDS = ['Staff', 'Outside'];
export const TRAINER_STATUSES = ['Available', 'Booked', 'Qualification expiring', 'Inactive'];
export function trainerStage(trainer: Rec, sessions: Rec[], today: string, soon = SETTINGS.remindDays): string {
  if (trainer.status === 'Inactive') return 'Inactive';
  if (day(trainer.qualificationExpiry) && day(trainer.qualificationExpiry) <= shiftDays(today, soon)) return 'Qualification expiring';
  return sessions.some(session => sessionLive(session, today) && trainersOf(session).includes(text(trainer.id))) ? 'Booked' : 'Available';
}

/* ── Roles, rules and gaps ─────────────────────────────────────────────── */

export interface RoleRule { id: string; role: string; courseId: string; beforeShift: boolean; renewMonths: number; own: boolean }
/** The written rules, and "Who must take it" of every published course that no written rule covers. */
export function roleRules(rules: Rec[], courses: Rec[]): RoleRule[] {
  const live = new Set(courses.filter(course => course.status !== 'Archived' && !num(course.softDeleted)).map(course => text(course.id)));
  const written = rules.filter(rule => rule.status !== 'Removed' && live.has(text(rule.courseId))).map((rule): RoleRule =>
    ({ id: text(rule.id), role: text(rule.role), courseId: text(rule.courseId), beforeShift: rule.beforeShift === true, renewMonths: num(rule.renewMonths), own: true }));
  const fromCourses = courses.filter(course => course.status === 'Published' && text(course.audience) && course.audience !== 'Nobody' && !written.some(rule => rule.role === course.audience && rule.courseId === course.id))
    .map((course): RoleRule => ({ id: `course:${text(course.id)}`, role: text(course.audience), courseId: text(course.id), beforeShift: false, renewMonths: 0, own: false }));
  return [...written, ...fromCourses];
}
export const inRole = (person: Rec, role: string, groups: Rec) => role === 'All staff' ? true : role === 'Rangers' ? same(person.dept, 'Rangers')
  : NAMED_GROUPS.includes(role) ? list<string>(groups[role]).includes(text(person.id)) : same(person.role, role);

/** Whether a person has what a rule asks for today. */
export function covered(rule: Pick<RoleRule, 'courseId' | 'renewMonths'>, personId: unknown, source: { certificates: Rec[]; enrollments: Rec[] }, today: string): boolean {
  const cert = bestCert(source.certificates, personId, rule.courseId);
  const fresh = (date: unknown) => !rule.renewMonths || (day(date) && addMonths(day(date), rule.renewMonths) >= today);
  if (cert) return certGood(cert, today) && !!fresh(cert.issueDate);
  return source.enrollments.some(item => item.studentId === personId && item.courseId === rule.courseId && item.status === 'Passed' && !num(item.certMonths) && !!fresh(item.passedAt));
}

/** What still has to be done before somebody may join a course; '' when nothing. */
export function needsFirst(course: Rec, personId: unknown, source: { courses: Rec[]; certificates: Rec[]; enrollments: Rec[]; fitness: Rec[] }, today: string): string {
  const need = text(course.prerequisites);
  if (!need || need === 'None') return '';
  if (FITNESS.includes(need)) return source.fitness.some(row => row.studentId === personId && row.type === need && row.result !== 'Not passed' && (!day(row.validUntil) || day(row.validUntil) >= today)) ? '' : need;
  const first = source.courses.find(item => item.id === need);
  if (!first) return '';
  const cert = bestCert(source.certificates, personId, need);
  const done = cert ? certGood(cert, today) : source.enrollments.some(item => item.studentId === personId && item.courseId === need && item.status === 'Passed');
  return done ? '' : text(first.name);
}

export interface RoleRow { id: string; role: string; rules: RoleRule[]; people: Rec[]; ready: Rec[]; gaps: { person: Rec; courseIds: string[]; critical: boolean }[]; status: string }
/** One line per role: everything it needs, who is in it and who misses what. */
export function roleRows(rules: RoleRule[], staff: Rec[], groups: Rec, source: { certificates: Rec[]; enrollments: Rec[] }, today: string): RoleRow[] {
  return [...new Set(rules.map(rule => rule.role))].map(role => {
    const own = rules.filter(rule => rule.role === role);
    const people = staff.filter(person => inRole(person, role, groups));
    const gaps = people.flatMap(person => {
      const open = own.filter(rule => !covered(rule, person.id, source, today));
      return open.length ? [{ person, courseIds: open.map(rule => rule.courseId), critical: open.some(rule => rule.beforeShift) }] : [];
    });
    return { id: `role:${role}`, role, rules: own, people, ready: people.filter(person => !gaps.some(gap => gap.person.id === person.id)), gaps, status: !gaps.length ? 'Covered' : gaps.some(gap => gap.critical) ? 'Critical gap' : 'Gap' };
  });
}
/** In each department: how many people need a course, and how many of them have every one they need. */
export function departmentCover(rules: RoleRule[], staff: Rec[], groups: Rec, source: { certificates: Rec[]; enrollments: Rec[] }, today: string): { dept: string; done: number; all: number }[] {
  const found = new Map<string, { dept: string; done: number; all: number }>();
  for (const person of staff) {
    const own = rules.filter(rule => inRole(person, rule.role, groups));
    if (!own.length) continue;
    const dept = text(person.dept) || 'No department', row = found.get(dept) || { dept, done: 0, all: 0 };
    row.all += 1;
    if (own.every(rule => covered(rule, person.id, source, today))) row.done += 1;
    found.set(dept, row);
  }
  return [...found.values()].sort((a, b) => b.done / b.all - a.done / a.all || a.dept.localeCompare(b.dept));
}
/** The courses a person must have by role and does not have today. */
export const missingFor = (person: Rec, rules: RoleRule[], groups: Rec, source: { certificates: Rec[]; enrollments: Rec[] }, today: string) =>
  rules.filter((rule, i) => inRole(person, rule.role, groups) && !covered(rule, person.id, source, today) && rules.findIndex(other => other.courseId === rule.courseId && inRole(person, other.role, groups) && !covered(other, person.id, source, today)) === i);

/* ── Evaluation ────────────────────────────────────────────────────────── */

export const IMPACT_DAYS = 90;
export const IMPACT = ['Yes', 'Partly', 'No'];
/** A manager is asked once, 90 days after the course was passed. */
export const impactDue = (enrolment: Rec, impact: Rec[], today: string) => enrolment.status === 'Passed' && enrolment.kind === 'Staff' && !!day(enrolment.passedAt)
  && shiftDays(day(enrolment.passedAt), IMPACT_DAYS) <= today && !impact.some(row => row.id === `impact:${text(enrolment.id)}`);

/* ── Money ─────────────────────────────────────────────────────────────── */

export const LINES = ['External trainers', 'Certification fees', 'Materials and equipment', 'Venues and transport'];
export const VAT = ['5', '0'];
export const PAY_METHODS = ['Bank transfer', 'Card', 'Cash', 'Cheque'];
export const NEW_MONEY = 'New money from Finance';
export const round2 = (n: number) => Math.round(n * 100) / 100;
export function invoiceTotal(amount: number, discount: number, vat: number) {
  const net = round2(amount * (1 - discount / 100));
  return { net, tax: round2(net * vat / 100), total: round2(net * (1 + vat / 100)) };
}
/** `closed`: the person left and the money went back, so the rest is no longer asked for. */
export const owingOf = (invoice: Rec) => invoice.status === 'Cancelled' || invoice.closed ? 0 : Math.max(0, round2(num(invoice.amount) - num(invoice.paid)));
export function invoiceStage(invoice: Rec, today: string): string {
  if (invoice.status === 'Cancelled') return 'Cancelled';
  if (num(invoice.refunded) > 0 && num(invoice.refunded) >= num(invoice.paid)) return 'Refunded';
  if (invoice.closed) return 'Closed';
  if (!owingOf(invoice)) return 'Paid';
  if (day(invoice.dueDate) && day(invoice.dueDate) < today) return 'Overdue';
  return num(invoice.paid) ? 'Part paid' : 'Unpaid';
}
/** The invoices that must be paid before this enrolment is: its own, and the one its school got for the whole group. */
export const invoicesFor = (enrolment: Rec, invoices: Rec[]) => invoices.filter(invoice => invoice.status !== 'Cancelled' && (invoice.enrollmentId === enrolment.id || (!!text(enrolment.invoiceId) && invoice.id === enrolment.invoiceId)));
/** Money that can still go back: paid, less what went back and what is on its way. */
export const refundable = (invoice: Rec, refunds: Rec[]) => Math.max(0, round2(num(invoice.paid) - num(invoice.refunded) - refunds.filter(item => item.invoiceId === invoice.id && item.status === WAITING).reduce((sum, item) => sum + num(item.amount), 0)));
/** `paidAmount` is what Finance paid on the purchase. */
export const costStage = (cost: Rec) => ['Pending', 'Returned', 'Rejected', 'Cancelled'].includes(text(cost.status)) ? text(cost.status) : num(cost.paidAmount) ? 'Paid' : 'Approved';
export const costKind = (line: unknown) => line === LINES[0] ? 'Trainer cost' : line === LINES[2] ? 'Equipment' : 'Other cost';

export interface LineMoney { line: string; approved: number; committed: number; spent: number; free: number; used: number }
export function budgetLines(budgets: Rec[], costs: Rec[], year: string): LineMoney[] {
  return LINES.map(line => {
    const approved = budgets.filter(row => text(row.fiscalYear) === year && row.line === line).reduce((sum, row) => sum + num(row.planned), 0);
    const own = costs.filter(cost => cost.category === line && day(cost.date).startsWith(year));
    const spent = own.filter(cost => costStage(cost) === 'Paid').reduce((sum, cost) => sum + num(cost.paidAmount), 0);
    const committed = own.filter(cost => costStage(cost) === 'Approved').reduce((sum, cost) => sum + num(cost.amount), 0);
    return { line, approved, committed, spent, free: approved - committed - spent, used: approved ? (committed + spent) / approved : 0 };
  });
}

/* ── Reports ───────────────────────────────────────────────────────────── */

export const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'Quarterly', 'After each session'];
export const REPORTS: { id: string; group: string; format: 'Excel' | 'PDF'; about: string }[] = [
  { id: 'Training hours', group: 'Hours', format: 'Excel', about: 'Hours per person, department and course' },
  { id: 'Students by school and month', group: 'Hours', format: 'Excel', about: 'Students from outside and their hours, by month, school and course' },
  { id: 'Daily training reports', group: 'Hours', format: 'PDF', about: 'What was taught on each class day, by whom, and the problems' },
  { id: 'Injury records', group: 'Compliance', format: 'PDF', about: 'Every injury in a class, what was done and whether it is closed' },
  { id: 'Certificate expiry', group: 'Compliance', format: 'PDF', about: 'Everything expiring in the next 90 days' },
  { id: 'Compliance by role', group: 'Compliance', format: 'PDF', about: 'Mandatory training done per role' },
  { id: 'Course feedback', group: 'Evaluation', format: 'Excel', about: 'Trainee ratings and comments' },
  { id: 'Training impact', group: 'Evaluation', format: 'PDF', about: 'Manager check after 90 days, per course' },
  { id: 'Fees and spend per trainee', group: 'Money', format: 'Excel', about: 'Income, cost and net cost' },
  { id: 'Training audit trail', group: 'Compliance', format: 'Excel', about: 'Who changed what and when' },
];
