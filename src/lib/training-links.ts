import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { normalizeAccess } from '@/lib/access-policy';
import { certGood, covered, day, inRole, num, roleRules, text, type Rec } from '@/lib/training-rules';

/*
 * What the other departments ask Training: which courses an employee finished
 * and whether they may do a safety task today. It reads and never writes, and a
 * database without Training's tables simply has no answer.
 */

const open = (row: Rec): Rec => { let extra: Rec = {}; try { extra = JSON.parse(text(row.data) || '{}'); } catch { /* an unreadable extra is ignored */ } const out: Rec = { ...extra }; for (const [key, value] of Object.entries(row)) if (key !== 'data' && value !== null && value !== '') out[key] = value; return out; };
const read = (db: SqlJsDatabase, table: string) => queryAll(db, table).map(open).filter(row => !num(row.softDeleted));
const records = (db: SqlJsDatabase, kind: string) => read(db, 'training_records').filter(row => row.kind === kind);
/** An employee by id or full name, or by the login that shares their email address. */
const employee = (db: SqlJsDatabase, who: unknown) => {
  const wanted = normalizeAccess(who);
  if (!wanted) return undefined;
  const staff = queryAll(db, 'employees');
  const named = staff.find(row => row.id === who || normalizeAccess(row.name) === wanted);
  if (named) return named;
  const email = normalizeAccess(queryAll(db, 'erp_users').find(row => [row.username, row.name].some(name => normalizeAccess(name) === wanted))?.email);
  return email ? staff.find(row => normalizeAccess(row.email) === email) : undefined;
};

/** The finished courses and uploaded certificates of one employee, in the shape of the HR profile. */
export function trainingCourses(db: SqlJsDatabase, empId: unknown): Rec[] {
  const certs = read(db, 'training_certificates').filter(row => row.studentId === empId && row.status !== 'Revoked');
  const courses = read(db, 'training_courses');
  const passed = read(db, 'training_enrollments').filter(row => row.studentId === empId && row.status === 'Passed').map((row): Rec => {
    const cert = certs.find(item => item.enrollmentId === row.id);
    return { id: `training:${text(row.id)}`, name: row.courseName, provider: 'FAC Training', completedOn: day(row.passedAt), expiresOn: day(cert?.expiryDate), hours: num(courses.find(item => item.id === row.courseId)?.hours) || '', certificateNo: text(cert?.number), source: 'Training' };
  });
  const outside = certs.filter(cert => cert.type === 'Outside').map((cert): Rec => ({ id: `training:${text(cert.id)}`, name: cert.courseName, provider: cert.signedBy, completedOn: day(cert.issueDate), expiresOn: day(cert.expiryDate), hours: '', certificateNo: cert.number, source: 'Training' }));
  return [...passed, ...outside].sort((a, b) => text(b.completedOn).localeCompare(text(a.completedOn)));
}

export interface DutyState { state: 'none' | 'valid' | 'expired'; until: string; course: string }
/** The person's certificate for a duty: the one that lasts longest decides. `on` is the day of the task. */
export function dutyState(db: SqlJsDatabase, who: unknown, duty: string, on: string): DutyState {
  const person = employee(db, who);
  const certs = person ? read(db, 'training_certificates').filter(row => row.studentId === person.id && row.duty === duty && row.status !== 'Revoked') : [];
  const best = certs.sort((a, b) => (day(b.expiryDate) || '9999').localeCompare(day(a.expiryDate) || '9999'))[0];
  return best ? { state: certGood({ ...best, status: 'Valid' }, on) ? 'valid' : 'expired', until: day(best.expiryDate), course: text(best.courseName) } : { state: 'none', until: '', course: '' };
}

/** The courses a role rule wants before the first shift and this person does not have on that day. */
export function missingBeforeShift(db: SqlJsDatabase, who: unknown, on: string): string[] {
  const person = employee(db, who);
  if (!person) return [];
  const courses = read(db, 'training_courses');
  const source = { certificates: read(db, 'training_certificates'), enrollments: read(db, 'training_enrollments') };
  const groups = records(db, 'groups')[0] || {};
  return [...new Set(roleRules(records(db, 'rule'), courses).filter(rule => rule.beforeShift && inRole(person, rule.role, groups) && !covered(rule, person.id, source, on)).map(rule => text(courses.find(course => course.id === rule.courseId)?.name)))];
}

/** Why somebody may not take a safety task on a day, or ''. */
export function safetyBlock(db: SqlJsDatabase, who: unknown, on: string): string {
  const aid = dutyState(db, who, 'First aid', on);
  if (aid.state === 'expired') return `The ${aid.course} certificate of ${text(employee(db, who)?.name)} ends on ${aid.until}. Renew it in Training first.`;
  const missing = missingBeforeShift(db, who, on);
  return missing.length ? `${text(employee(db, who)?.name)} must finish ${missing.join(', ')} before the first shift.` : '';
}
