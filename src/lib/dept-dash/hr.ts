import { waitsForGm } from '@/lib/leave-policy';
import { DEPT_NAMES } from './names';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, num, live, day, is, isDate, daysBetween, countBy, sumBy, bars, upcoming, ageDays, sortDecisions, REVIEW, APPROVE,
} from './core';
import { enrich, periodFor, within } from './period';

const LEAVE_AR: Record<string, string> = { 'Annual Leave': 'إجازة سنوية', 'Sick Leave': 'إجازة مرضية', 'Emergency Leave': 'إجازة طارئة', 'Maternity Leave': 'إجازة أمومة', 'Unpaid Leave': 'إجازة بدون راتب' };
const ST_AR: Record<string, string> = { Pending: 'بانتظار المدير', 'Manager Approved': 'بانتظار الموارد البشرية', 'HR Reviewed': 'روجعت', Approved: 'معتمدة', Rejected: 'مرفوضة' };

export function buildHr(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const emps = read('employees', ['id', 'name', 'dept', 'status', 'employeeId', 'probationEnd', 'joinDate']).filter(e => !is(e.status, /inactive|terminated|resigned|left|deleted/i));
  const att = read('attendance', ['id', 'empId', 'date', 'status']);
  const attToday = att.filter(a => day(a.date) === today);
  // Two check-ins of one person are one person.
  const present = new Set(attToday.filter(a => is(a.status, /present|late|remote|wfh/i)).map(a => str(a.empId || a.id))).size;
  const leave = read('leave_requests', ['id', 'empName', 'dept', 'type', 'status', 'days', 'startDate', 'endDate', 'from', 'to', 'appliedDate', 'submittedDate']);
  const start = (l: Record<string, unknown>) => day(l.startDate || l.from);
  const end = (l: Record<string, unknown>) => day(l.endDate || l.to) || start(l);
  const approved = leave.filter(l => is(l.status, /^(approved|hr reviewed)$/i) && !waitsForGm(l));
  const onLeave = approved.filter(l => isDate(start(l)) && start(l) <= today && end(l) >= today);
  const leaveWaiting = leave.filter(l => is(l.status, /^(pending|manager approved)$/i) || waitsForGm(l));
  const svc = read('hr_service_requests', ['id', 'empName', 'dept', 'type', 'status', 'submittedDate']);
  const svcWaiting = svc.filter(s => is(s.status, /^(pending|submitted|in progress)$/i));
  const jobs = read('job_postings', ['id', 'title', 'dept', 'department', 'status', 'openings', 'closingDate', 'postedDate']).filter(j => is(j.status, /^(open|active|published)$/i));
  const vacancies = jobs.reduce((s, j) => s + (num(j.openings) || 1), 0);
  const docs = read('employee_documents', ['id', 'employeeName', 'empId', 'name', 'category', 'expiryDate', 'status', 'deletedAt'])
    .filter(live).filter(d => !is(d.status, /deleted|replaced|archived/i) && isDate(day(d.expiryDate)));
  const expired = docs.filter(d => day(d.expiryDate) < today);
  const coming = docs.filter(d => day(d.expiryDate) >= today);
  const expiring = coming.filter(d => daysBetween(today, day(d.expiryDate)) <= 60);
  const expiringNow = coming.filter(d => daysBetween(today, day(d.expiryDate)) <= 7);
  const reviews = read('performance_reviews', ['id', 'empName', 'rating', 'status', 'year', 'month', 'reviewDate']);
  const reviewsFy = reviews.filter(r => num(r.year) === ctx.fiscalYear || day(r.reviewDate).startsWith(String(ctx.fiscalYear)));

  const papers = read('hr_doc_requests', ['id', 'reqNo', 'empName', 'dept', 'type', 'status', 'submittedDate', 'requiredDate']).filter(p => str(p.status) && !is(p.status, /draft|completed?|closed|reject|cancel|issued|delivered|^approved$/i))
    .sort((a, b) => day(a.submittedDate).localeCompare(day(b.submittedDate)));
  const joiners = emps.filter(e => isDate(day(e.joinDate)) && daysBetween(day(e.joinDate), today) < 90).sort((a, b) => day(b.joinDate).localeCompare(day(a.joinDate)));

  const decisions: DeptDecision[] = [
    ...leaveWaiting.map(l => ({ key: 'lv' + l.id, title: L(`${str(l.type) || 'Leave'} · ${num(l.days) || '—'} days`, `${LEAVE_AR[str(l.type)] || str(l.type) || 'إجازة'} · ${num(l.days) || '—'} يوم`), meta: [str(l.empName), str(l.dept), waitsForGm(l) ? 'General Manager' : is(l.status, /manager approved/i) ? 'HR review' : 'Manager'].filter(Boolean).join(' · '), date: day(l.appliedDate || l.submittedDate), late: isDate(start(l)) && start(l) < today, go: '/hr/leave', action: APPROVE, tone: 'amb' as const })),
    ...svcWaiting.map(s => ({ key: 'sv' + s.id, title: L(`HR service · ${str(s.type)}`, `خدمة موارد بشرية · ${str(s.type)}`), meta: [str(s.empName), str(s.dept), `${ageDays(str(s.submittedDate), today)} d`].filter(Boolean).join(' · '), date: day(s.submittedDate), late: ageDays(str(s.submittedDate), today) > 5, go: '/hr/requests', action: REVIEW, tone: 'gry' as const })),
  ];

  const months = periodFor(ctx).spans;
  const attCols = months.map(m => ({ label: m.label, a: att.filter(a => within(day(a.date), m) && is(a.status, /present|remote|wfh/i)).length, b: att.filter(a => within(day(a.date), m) && is(a.status, /late/i)).length }));
  const leaveDays = sumBy(approved, l => str(l.type), l => num(l.days));

  const alertEn: string[] = [], alertAr: string[] = [];
  if (expired.length) { alertEn.push(`${expired.length} ${expired.length === 1 ? 'document has' : 'documents have'} expired`); alertAr.push(`${expired.length} وثيقة منتهية`); }
  if (expiringNow.length) { alertEn.push(`${expiringNow.length} ${expiringNow.length === 1 ? 'document expires' : 'documents expire'} within 7 days`); alertAr.push(`${expiringNow.length} وثيقة تنتهي خلال 7 أيام`); }
  const oldLeave = leaveWaiting.filter(l => ageDays(str(l.appliedDate || l.submittedDate), today) > 3);
  if (oldLeave.length) { alertEn.push(`${oldLeave.length} leave ${oldLeave.length === 1 ? 'request' : 'requests'} waiting over 3 days`); alertAr.push(`${oldLeave.length} طلب إجازة ينتظر أكثر من 3 أيام`); }

  return {
    dept: 'hr', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.hr.title,
    subtitle: L('People, attendance, leave and recruitment', 'الموظفون والحضور والإجازات والتوظيف'),
    kpis: enrich(ctx, [
      { key: 'emp', label: L('Employees', 'الموظفون'), value: emps.length, meta: L(`${countBy(emps, e => str(e.dept)).length} departments`, `${countBy(emps, e => str(e.dept)).length} وحدات`), color: '#005172' },
      { key: 'present', label: L('Present today', 'الحاضرون اليوم'), value: attToday.length ? present : null, meta: attToday.length ? L(`of ${emps.length} employees`, `من ${emps.length} موظفًا`) : L('No attendance recorded today', 'لا حضور مسجل اليوم'), color: '#2F6B3A' },
      { key: 'leave', label: L('On leave today', 'في إجازة اليوم'), value: onLeave.length, meta: L('Approved leave covering today', 'إجازات معتمدة تشمل اليوم'), color: '#4B471A' },
      { key: 'vac', label: L('Open vacancies', 'شواغر مفتوحة'), value: vacancies, meta: L(`${jobs.length} job postings open`, `${jobs.length} إعلانات وظيفية مفتوحة`), color: '#A85622' },
      { key: 'wait', label: L('Requests waiting', 'طلبات بالانتظار'), value: leaveWaiting.length + svcWaiting.length, meta: L('Leave and HR services', 'إجازات وخدمات الموارد البشرية'), color: '#9A6B0F' },
      { key: 'docs', label: L('Documents expiring', 'وثائق قاربت الانتهاء'), value: expiring.length, meta: expired.length ? L(`${expired.length} already expired · others within 60 days`, `${expired.length} منتهية · والباقي خلال 60 يومًا`) : L('Within the next 60 days', 'خلال 60 يومًا القادمة'), color: '#8E2A22', tone: expired.length || expiringNow.length ? 'red' : undefined },
      { key: 'reviews', label: L('Performance reviews', 'تقييمات الأداء'), value: reviewsFy.length, meta: L(`Recorded in ${ctx.fiscalYear}`, `مسجلة في ${ctx.fiscalYear}`), color: '#5A5750' },
    ], {
      emp: { go: '/hr/employees' },
      present: { go: '/hr/attendance', dayOnly: true, of: { part: attToday.length ? present : 0, whole: attToday.length ? emps.length : 0 } },
      leave: { go: '/hr/leave', dayOnly: true },
      vac: { go: '/hr/recruitment' },
      wait: { go: '/hr/approvals' },
      docs: { go: '/hr/documents', better: 'down' },
      reviews: { go: '/hr/performance', yearly: true },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'cols', key: 'attendance', title: L('Attendance by month', 'الحضور حسب الشهر'), sub: L('Recorded check-ins, last 6 months', 'تسجيلات الحضور، آخر 6 أشهر'), empty: L('No attendance recorded in the last 6 months.', 'لا حضور مسجل في آخر 6 أشهر.'), legend: [L('On time', 'في الموعد'), L('Late', 'متأخر')], cols: attCols, go: '/hr/attendance' },
      { kind: 'bars', key: 'headcount', title: L('Headcount by department', 'الموظفون حسب الوحدة'), sub: L('Active employees', 'الموظفون النشطون'), empty: L('No employees recorded.', 'لا موظفين مسجلين.'), go: '/hr/employees', rows: bars(countBy(emps, e => str(e.dept))) },
      { kind: 'bars', key: 'leave-type', title: L('Leave taken by type', 'الإجازات حسب النوع'), sub: L('Approved days', 'الأيام المعتمدة'), empty: L('No approved leave yet.', 'لا إجازات معتمدة بعد.'), rows: bars(leaveDays, n => String(n), k => LEAVE_AR[k] || k) },
      { kind: 'list', key: 'leave-req', title: L('Leave requests', 'طلبات الإجازة'), sub: L('Latest first', 'الأحدث أولًا'), empty: L('No leave requests.', 'لا طلبات إجازة.'), go: '/hr/leave',
        items: leave.slice().sort((a, b) => day(b.appliedDate || b.submittedDate).localeCompare(day(a.appliedDate || a.submittedDate))).slice(0, 5).map(l => ({ key: str(l.id), title: `${str(l.empName)} · ${str(l.type)}`, meta: [str(l.dept), `${num(l.days)} d`].filter(Boolean).join(' · '), pill: L(str(l.status), ST_AR[str(l.status)] || str(l.status)), tone: waitsForGm(l) ? 'amb' as const : is(l.status, /approved|reviewed/i) ? 'grn' as const : is(l.status, /reject/i) ? 'red' as const : 'amb' as const })) },
      { kind: 'list', key: 'jobs', title: L('Open vacancies', 'الشواغر المفتوحة'), sub: L('Job postings accepting applications', 'إعلانات تستقبل الطلبات'), empty: L('No open job postings.', 'لا إعلانات وظيفية مفتوحة.'), go: '/hr/recruitment',
        items: jobs.slice(0, 5).map(j => ({ key: str(j.id), title: str(j.title), meta: [str(j.dept || j.department), day(j.closingDate) ? `closes ${day(j.closingDate)}` : ''].filter(Boolean).join(' · '), pill: L(`${num(j.openings) || 1} open`, `${num(j.openings) || 1} شاغر`), tone: 'blu' as const })) },
      { kind: 'list', key: 'joiners', title: L('New joiners', 'الموظفون الجدد'), sub: L('Joined in the last 90 days, or starting soon', 'انضموا خلال 90 يومًا أو سيبدؤون قريبًا'), empty: L('Nobody joined in the last 90 days.', 'لم ينضم أحد خلال 90 يومًا.'), go: '/hr/onboarding',
        items: joiners.slice(0, 5).map(e => ({ key: str(e.id), title: str(e.name), meta: str(e.dept), pill: L(day(e.joinDate), day(e.joinDate)), tone: day(e.joinDate) > today ? 'amb' as const : 'blu' as const })) },
      { kind: 'list', key: 'papers', title: L('Letters and certificates asked', 'طلبات الخطابات والشهادات'), sub: L('Not finished yet, oldest first', 'لم تكتمل بعد، الأقدم أولًا'), empty: L('No open document requests.', 'لا طلبات وثائق مفتوحة.'), go: '/hr/requests',
        items: papers.slice(0, 5).map(p => { const late = isDate(day(p.requiredDate)) && day(p.requiredDate) < today; return { key: str(p.id), title: `${str(p.empName)} · ${str(p.type)}`, meta: [str(p.reqNo), day(p.submittedDate)].filter(Boolean).join(' · '), pill: late ? L('Late', 'متأخر') : L(str(p.status), ST_AR[str(p.status)] || str(p.status)), tone: late ? 'red' as const : 'amb' as const }; }) },
    ],
    deadlines: upcoming([
      ...papers.map(p => ({ date: day(p.requiredDate), title: `${str(p.empName)} · ${str(p.type)}`, source: L('Document request due', 'موعد طلب وثيقة'), go: openAt('/hr/requests', p.id), due: true })),
      ...docs.map(d => ({ date: day(d.expiryDate), title: `${str(d.employeeName || d.empId)} · ${str(d.name || d.category)}`, source: L('Document expires', 'انتهاء وثيقة'), go: openAt('/hr/documents', d.id), due: true })),
      ...jobs.map(j => ({ date: day(j.closingDate), title: str(j.title), source: L('Job posting closes', 'إغلاق إعلان وظيفي'), go: openAt('/hr/recruitment', j.id) })),
      ...emps.map(e => ({ date: day(e.probationEnd), title: str(e.name), source: L('Probation ends', 'انتهاء فترة التجربة'), go: openAt('/hr/employees', e.id) })),
      ...approved.map(l => ({ date: start(l), title: `${str(l.empName)} · ${str(l.type)}`, source: L('Leave starts', 'بدء إجازة'), go: openAt('/hr/leave', l.id) })),
    ], today),
    note: null,
  };
}
