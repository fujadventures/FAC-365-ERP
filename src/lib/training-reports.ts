import { addMonths, certStage, covered, day, gap, hoursOf, invoiceStage, learnedOn, list, num, owingOf, roleRows, roleRules, round2, sessionStage, shiftDays, text, type Rec } from '@/lib/training-rules';

/* The tables behind the Training reports. The page and the scheduled email use the same ones. */

export interface ReportTable { headers: string[]; rows: (string | number)[][] }
const rowsOf = (data: Rec, key: string) => list<Rec>(data[key]);

export function trainingReport(name: string, data: Rec): ReportTable {
  const today = text(data.today);
  const year = today.slice(0, 4);
  const [courses, sessions, enrolments, attendance, results, certificates] = ['courses', 'sessions', 'enrollments', 'attendance', 'results', 'certificates'].map(key => rowsOf(data, key));
  const courseName = (id: unknown) => text(courses.find(item => item.id === id)?.name);
  if (name === 'Training hours') {
    return { headers: ['Trainee', 'Department / company', 'Course', 'Class', 'Status', 'Hours'], rows: enrolments.filter(item => learnedOn(item, sessions).startsWith(year)).map(item => [text(item.studentName), text(item.group), text(item.courseName), text(item.batchName), text(item.status), hoursOf(item, { courses, sessions, attendance, results })]) };
  }
  if (name === 'Students by school and month') {
    const lines = new Map<string, { key: string[]; people: Set<string>; came: Set<string>; hours: number }>();
    for (const item of enrolments.filter(row => row.kind === 'Outside' && !['Cancelled', 'Rejected'].includes(text(row.status)) && learnedOn(row, sessions).startsWith(year) && learnedOn(row, sessions) <= today)) {
      const key = [learnedOn(item, sessions).slice(0, 7), text(item.group) || 'Private', text(item.courseName)];
      const line = lines.get(key.join('|')) || { key, people: new Set<string>(), came: new Set<string>(), hours: 0 };
      line.people.add(text(item.studentId));
      if (attendance.some(row => row.sessionId === item.batchId && row.studentId === item.studentId && row.status !== 'Absent')) line.came.add(text(item.studentId));
      line.hours += hoursOf(item, { courses, sessions, attendance, results });
      lines.set(key.join('|'), line);
    }
    return { headers: ['Month', 'School / company', 'Course', 'Students', 'Came', 'Student hours'], rows: [...lines.values()].sort((a, b) => b.key.join('|').localeCompare(a.key.join('|'))).map(line => [...line.key, line.people.size, line.came.size, Math.round(line.hours * 10) / 10]) };
  }
  if (name === 'Daily training reports') return { headers: ['Day', 'Class', 'Course', 'Time', 'Place', 'Taught', 'Came', 'Problems', 'Written by'], rows: rowsOf(data, 'daily').sort((a, b) => day(b.day).localeCompare(day(a.day))).map(item => [day(item.day), text(sessions.find(session => session.id === item.sessionId)?.code), courseName(item.courseId), `${text(item.from)} to ${text(item.to)}`, text(item.place), text(item.topics), attendance.filter(row => row.sessionId === item.sessionId && day(row.date) === day(item.day) && row.status !== 'Absent').length, text(item.problems) || '—', text(item.by)]) };
  if (name === 'Injury records') return { headers: ['Ref', 'Day', 'Class', 'Who', 'How serious', 'What happened', 'What was done', 'Family told', 'Status', 'How it ended'], rows: rowsOf(data, 'injuries').sort((a, b) => day(b.day).localeCompare(day(a.day))).map(item => [text(item.ref), `${day(item.day)} ${text(item.time)}`, text(sessions.find(session => session.id === item.sessionId)?.code), text(item.who), text(item.level), text(item.what), text(item.aid), text(item.told), text(item.status), text(item.outcome) || '—']) };
  if (name === 'Certificate expiry') {
    const last = shiftDays(today, 90);
    return { headers: ['Holder', 'Department / company', 'Certificate', 'Number', 'Expires', 'Days left', 'Status'], rows: certificates.filter(cert => ['Valid', 'Expiring soon', 'Expired'].includes(certStage(cert, today)) && day(cert.expiryDate) && day(cert.expiryDate) <= last).sort((a, b) => day(a.expiryDate).localeCompare(day(b.expiryDate)))
      .map(cert => [text(cert.studentName), text(cert.group), text(cert.courseName), text(cert.number), day(cert.expiryDate), gap(today, day(cert.expiryDate)), certStage(cert, today)]) };
  }
  if (name === 'Compliance by role') {
    const source = { certificates, enrollments: enrolments };
    const rows = roleRows(roleRules(rowsOf(data, 'rules'), courses), rowsOf(data, 'staffList'), (data.groups || {}) as Rec, source, today);
    return { headers: ['Role', 'Course', 'People', 'Have it', 'Missing'], rows: rows.flatMap(role => role.rules.map(rule => { const missing = role.people.filter(person => !covered(rule, person.id, source, today)); return [role.role, courseName(rule.courseId), role.people.length, role.people.length - missing.length, missing.map(person => text(person.name)).join(', ') || '—']; })) };
  }
  if (name === 'Course feedback') return { headers: ['Date', 'Course', 'Class', 'Rating', 'Comment'], rows: rowsOf(data, 'feedback').map(item => [day(item.date), courseName(item.courseId), text(sessions.find(session => session.id === item.sessionId)?.code), num(item.rating), text(item.text)]) };
  if (name === 'Training impact') return { headers: ['Date', 'Trainee', 'Course', 'Used at work', 'Note', 'Manager'], rows: rowsOf(data, 'impact').map(item => [day(item.date), text(item.studentName), courseName(item.courseId), text(item.answer), text(item.note), text(item.by)]) };
  if (name === 'Fees and spend per trainee') {
    const invoices = rowsOf(data, 'invoices').filter(item => item.status !== 'Cancelled').map(item => ['Outside fee', text(item.invoiceNo), text(item.studentName), text(item.courseName), num(item.amount), round2(num(item.paid) - num(item.refunded)), owingOf(item), invoiceStage(item, today)]);
    const costs = rowsOf(data, 'costs').filter(item => !['Rejected', 'Cancelled'].includes(text(item.status))).map(item => [text(item.category), text(item.ref), text(item.vendor), text(item.description), num(item.amount), num(item.paidAmount), Math.max(0, num(item.amount) - num(item.paidAmount)), text(item.finance) || text(item.status)]);
    return { headers: ['Kind', 'Ref', 'Trainee / supplier', 'For', 'Amount AED', 'Paid AED', 'Open AED', 'Status'], rows: [...invoices, ...costs] };
  }
  return { headers: ['Date', 'Who', 'Register', 'Action', 'Details'], rows: rowsOf(data, 'history').map(item => [text(item.date).slice(0, 16).replace('T', ' '), text(item.actor), text(item.entity), text(item.action), text(item.details)]) };
}
export const reportCount = (name: string, data: Rec) => trainingReport(name, data).rows.length;

/** Whether a scheduled report is due today. */
export function reportDue(item: Rec, sessions: Rec[], today: string): boolean {
  const from = day(item.lastRun) || day(item.since) || day(item.createdAt);
  if (!from || !text(item.owner)) return false;
  if (item.schedule === 'After each session') return sessions.some(session => sessionStage(session, 0, today) === 'Completed' && day(session.completedAt) > day(item.lastRun) && day(session.completedAt) >= day(item.since));
  const next = item.schedule === 'Weekly' ? shiftDays(from, 7) : item.schedule === 'Monthly' ? addMonths(from, 1) : item.schedule === 'Quarterly' ? addMonths(from, 3) : '';
  return !!next && next <= today;
}
