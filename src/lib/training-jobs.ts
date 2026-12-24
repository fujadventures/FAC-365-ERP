import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { accountList, lineManager, SYSTEM, type Account } from '@/lib/asset-server';
import { approvedLeave } from '@/lib/leave-days';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import type { Row } from '@/lib/project-records';
import { autoEnrol, closeSessions, promote, settle } from '@/lib/training-flow';
import { reportDue, trainingReport } from '@/lib/training-reports';
import { bestCert, certStage, day, HEAD, impactDue, invoiceStage, isOnline, LINE, SAFETY_DUTIES, sessionEnd, shiftDays, text, trainersOf } from '@/lib/training-rules';
import { alertPeople, alertSeat, alertTeam, departmentSnapshot, live, saveTrainingRecord, sendTrainingAlerts, trainingRecords, trainingSettings, type TrainingCommand } from '@/lib/training-server';

/*
 * What Training does by itself: closes finished classes, enrols by role and
 * before a certificate ends, fills free seats, and reminds people. Each step
 * looks at what is already done, so running it twice changes nothing.
 */

export const trainingSystem = (db: SqlJsDatabase, accounts: Account[], today = dubaiToday(), now = new Date().toISOString()): TrainingCommand => ({
  db, accounts, now, today, user: { role: 'system' }, username: SYSTEM, actorName: 'System', action: 'daily', body: {}, staff: true, seats: [], covering: [], alerts: [], assetAlerts: [], empId: '', settings: trainingSettings(db),
});

/** The part that changes the database; no await inside, so it can run in one transaction. */
export function dailyTraining(cmd: TrainingCommand): { changed: number; reports: Row[] } {
  const { db, today, settings } = cmd;
  let changed = closeSessions(cmd) + autoEnrol(cmd);
  for (const session of tableRows(db, 'training_batches').filter(item => item.status === 'Open' && day(item.startDate) >= today)) changed += promote(cmd, session.id);
  const sessions = tableRows(db, 'training_batches');
  const courses = live(db, 'training_courses');
  for (const item of tableRows(db, 'training_enrollments').filter(row => row.status === 'Enrolled' && (isOnline(courses.find(course => course.id === row.courseId)) || sessions.some(session => session.id === row.batchId && session.status === 'Completed')))) if (settle(cmd, item) !== 'Enrolled') changed++;

  // Reminders. The dedupe key says once per person, record and stage.
  const enrolments = tableRows(db, 'training_enrollments');
  const certs = tableRows(db, 'training_certificates');
  for (const cert of certs.filter(row => bestCert(certs, row.studentId, row.courseId)?.id === row.id && ['Expiring soon', 'Expired'].includes(certStage(row, today, settings.remindDays)))) {
    const left = (Date.parse(day(cert.expiryDate)) - Date.parse(today)) / 86400000;
    const stage = left < 0 ? 'over' : left <= 7 ? '7' : left <= 30 ? '30' : 'first';
    const booked = enrolments.find(row => row.studentId === cert.studentId && row.courseId === cert.courseId && ['Requested', 'Manager approved', 'Enrolled', 'Waitlisted'].includes(text(row.status)));
    const words = `${text(cert.studentName)} · ${text(cert.courseName)} · ${left < 0 ? 'ended' : 'ends'} ${day(cert.expiryDate)}${booked ? ` · ${text(booked.batchName) || 'waiting list'}` : ''}`;
    const key = `trn-cert:${cert.id}:${stage}`;
    if (cert.kind !== 'Outside') alertPeople(cmd, [cert.studentId], left < 0 ? 'Your certificate has ended' : 'Your certificate ends soon', words, key);
    if (left < 0 && SAFETY_DUTIES.includes(text(cert.duty)) && cert.kind !== 'Outside') {
      const boss = lineManager(db, cmd.accounts, cert.studentId);
      if (boss) alertPeople(cmd, [boss.username], 'Off safety duty until renewed', words, key + ':boss');
    }
    if (left < 0 || cert.kind === 'Outside') alertTeam(cmd, left < 0 ? 'Certificate has ended' : 'Outside certificate ends soon', words, key + ':team');
  }
  for (const trainer of live(db, 'training_trainers').filter(row => row.status !== 'Inactive' && day(row.qualificationExpiry) <= shiftDays(today, settings.remindDays))) {
    const key = `trn-trainer:${trainer.id}:${day(trainer.qualificationExpiry)}:${day(trainer.qualificationExpiry) < today ? 'over' : 'soon'}`;
    alertPeople(cmd, [trainer.empId], 'Your qualification ends', `${text(trainer.qualifications)} · ${day(trainer.qualificationExpiry)}`, key);
    alertTeam(cmd, 'Trainer qualification ends', `${text(trainer.name)} · ${day(trainer.qualificationExpiry)}`, key + ':team');
  }
  const impact = trainingRecords(db, 'impact');
  for (const item of enrolments.filter(row => impactDue(row, impact, today))) {
    const boss = lineManager(db, cmd.accounts, item.studentId);
    if (boss) alertPeople(cmd, [boss.username], 'Does the course help at work?', `${text(item.studentName)} · ${text(item.courseName)} · passed ${day(item.passedAt)}`, `trn-impact:${item.id}`);
  }
  const answered = new Set(trainingRecords(db, 'feedback').map(row => row.enrollmentId));
  for (const session of sessions.filter(row => row.status === 'Completed' && day(row.completedAt) >= shiftDays(today, -7)))
    for (const item of enrolments.filter(row => row.batchId === session.id && row.kind === 'Staff' && ['Enrolled', 'Passed'].includes(text(row.status)) && !answered.has(row.id))) alertPeople(cmd, [item.studentId], 'How was the course?', `${text(item.courseName)} · one minute in My training`, `trn-feedback:${item.id}`);
  // What the trainer still has to write, and leave that was approved after the class was planned.
  const allTrainers = live(db, 'training_trainers');
  const teachersOf = (session: Row) => trainersOf(session).map(id => allTrainers.find(row => row.id === id)?.empId);
  const attendance = tableRows(db, 'training_attendance');
  const yesterday = shiftDays(today, -1);
  const reported = new Set(trainingRecords(db, 'daily').map(row => row.id));
  for (const session of sessions.filter(row => row.status !== 'Cancelled' && attendance.some(mark => mark.sessionId === row.id && day(mark.date) === yesterday) && !reported.has(`daily:${row.id}:${yesterday}`)))
    alertPeople(cmd, teachersOf(session), 'Daily report missing', `${text(session.code)} · ${yesterday} · write what was taught`, `trn-daily:${session.id}:${yesterday}`);
  for (const session of sessions.filter(row => row.status === 'Completed' && day(row.completedAt) >= shiftDays(today, -7) && enrolments.some(item => item.batchId === row.id && item.kind === 'Outside' && ['Enrolled', 'Passed', 'Failed'].includes(text(item.status)) && !answered.has(item.id) && attendance.some(mark => mark.sessionId === row.id && mark.studentId === item.studentId && mark.status !== 'Absent'))))
    alertPeople(cmd, teachersOf(session), 'What did the students say?', `${text(session.code)} · write their feedback in My training`, `trn-say:${session.id}`);
  for (const session of sessions.filter(row => ['Planned', 'Open'].includes(text(row.status)) && sessionEnd(row) >= today)) for (const trainer of allTrainers.filter(row => text(row.empId) && trainersOf(session).includes(text(row.id)))) {
    const away = approvedLeave(db, { id: trainer.empId, name: trainer.name }, day(session.startDate) < today ? today : day(session.startDate), sessionEnd(session))[0];
    if (away) alertTeam(cmd, 'Trainer is on leave', `${text(session.code)} · ${text(trainer.name)} · ${away.from} to ${away.to} · choose another trainer`, `trn-leave:${session.id}:${trainer.id}:${away.from}`);
  }
  for (const session of sessions.filter(row => row.status === 'Open' && day(row.startDate) === shiftDays(today, 1)))
    for (const item of enrolments.filter(row => row.batchId === session.id && row.status === 'Enrolled' && row.kind === 'Staff')) alertPeople(cmd, [item.studentId], 'Your class is tomorrow', `${text(session.code)} · ${text(session.courseName)} · ${text(session.venue)}`, `trn-tomorrow:${item.id}:${day(session.startDate)}`);
  for (const session of sessions.filter(row => row.status === 'Open' && row.weatherCheck && day(row.startDate) <= today && sessionEnd(row) >= today && !trainingRecords(db, 'weather').some(check => check.sessionId === row.id && check.day === today))) {
    const trainer = live(db, 'training_trainers').find(row => row.id === session.trainerId);
    alertPeople(cmd, [trainer?.empId], 'Weather check needed today', `${text(session.code)} · ${text(session.venue)}`, `trn-weather:${session.id}:${today}`);
  }
  for (const item of enrolments.filter(row => ['Requested', 'Manager approved'].includes(text(row.status)) && [LINE, HEAD].includes(text(row.waitingFor)) && day(row.waitingSince) && day(row.waitingSince) <= shiftDays(today, -3))) {
    const words = `${text(item.studentName)} · ${text(item.courseName)} · since ${day(item.waitingSince)}`;
    if (item.waitingFor === LINE) alertPeople(cmd, [item.managerUser], 'Training request still waits', words, `trn-late:${item.id}:${LINE}`);
    else alertSeat(cmd, HEAD, 'Enrolment still waits', words, `trn-late:${item.id}:${HEAD}`);
  }
  for (const invoice of tableRows(db, 'training_invoices').filter(row => invoiceStage(row, today) === 'Overdue')) alertTeam(cmd, 'Fee is overdue', `${text(invoice.invoiceNo)} · ${text(invoice.studentName)} · due ${day(invoice.dueDate)}`, `trn-overdue:${invoice.id}:${day(invoice.dueDate)}`);

  const reports = trainingRecords(db, 'report').filter(item => reportDue(item, sessions, today));
  for (const item of reports) saveTrainingRecord(db, 'report', text(item.id), { lastRun: cmd.now, lastRunBy: 'Schedule' }, cmd.now);
  return { changed: changed + reports.length, reports };
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cell = (value: string | number) => `"${String(value).replace(/^[=+@-](?!\d)/, "'$&").replace(/"/g, '""')}"`;
async function deliver(cmd: TrainingCommand, reports: Row[]) {
  if (!reports.length) return;
  const data = departmentSnapshot(cmd.db, cmd.accounts, true);
  for (const item of reports) {
    const owner = cmd.accounts.find(user => user.name === item.owner);
    if (!owner) continue;
    const title = text(item.name) || text(item.id);
    const table = trainingReport(text(item.report) || text(item.id), data);
    let sent = false;
    if (owner.email && isEmailConfigured()) {
      const csv = '\ufeff' + [table.headers, ...table.rows].map(line => line.map(cell).join(',')).join('\r\n');
      sent = (await sendEmail({ to: [owner.email], subject: `${title} · ${cmd.today}`, html: `<p>${esc(title)} for ${cmd.today}: ${table.rows.length} line(s). The full list is attached and opens in Excel.</p>`, attachments: [{ filename: `${title.replace(/[^\w -]+/g, '')}.csv`, content: `data:text/csv;base64,${Buffer.from(csv, 'utf8').toString('base64')}` }] })).success;
    }
    await sendTrainingAlerts([{ users: [owner.username], title: 'Report ready', message: `${title}${sent ? ' was sent to your email.' : ' is ready in Training, Reports.'}`, dedupeKey: `trn-report:${item.id}:${cmd.today}` }], SYSTEM);
  }
}

export async function runTrainingJobs() {
  const accounts = await accountList();
  const db = await getDb();
  const cmd = trainingSystem(db, accounts);
  let result: ReturnType<typeof dailyTraining>;
  db.run('BEGIN');
  try { result = dailyTraining(cmd); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
  if (result.changed) { saveDb(); bumpDataStamp('training_courses', 'training_batches', 'training_enrollments', 'training_certificates'); }
  await sendTrainingAlerts(cmd.alerts, SYSTEM);
  await deliver(cmd, result.reports);
  return { changed: result.changed, reports: result.reports.length };
}
let started = false;
/** Inside the ERP server: shortly after it starts, then every quarter of an hour. */
export function startTrainingJobs(every = 15 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runTrainingJobs().catch(cause => console.error('[training] daily check failed:', cause));
  setTimeout(tick, 120 * 1000);
  setInterval(tick, every).unref?.();
}
