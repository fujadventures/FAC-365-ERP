import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  str, day, is, isDate, countBy, bars, monthly, upcoming, ageDays, sortDecisions, REVIEW,
} from './core';

const LST_AR: Record<string, string> = { Approved: 'معتمد', Draft: 'مسودة', Pending: 'بانتظار الاعتماد', Signed: 'موقّع', Sent: 'مُرسل', Rejected: 'مرفوض' };

export function buildAdministration(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const ym = today.slice(0, 7);
  const users = read('erp_users', ['id', 'username', 'name', 'role', 'dept', 'status', 'lastLogin']);
  const active = users.filter(u => is(u.status, /^active$/i));
  const inactive = users.length - active.length;
  const roles = read('erp_roles', ['id', 'name']);
  const letters = read('admin_letters', ['id', 'refNo', 'letterNo', 'subject', 'recipient', 'category', 'status', 'date', 'createdBy']);
  const lettersMonth = letters.filter(l => day(l.date).startsWith(ym));
  const toSign = letters.filter(l => is(l.status, /pending|awaiting|submitted|review|to sign/i));
  const drafts = letters.filter(l => is(l.status, /^draft$/i));
  const meetings = read('admin_meetings', ['id', 'title', 'date', 'time', 'location', 'organizer', 'status']);
  const meetMonth = meetings.filter(m => day(m.date).startsWith(ym) && !is(m.status, /cancel/i));
  const nextMeet = meetings.filter(m => !is(m.status, /cancel|completed/i) && day(m.date) >= today).sort((a, b) => day(a.date).localeCompare(day(b.date)));
  const actions = read('admin_action_items', ['id', 'meetingId', 'description', 'assignee', 'dueDate', 'status', 'priority']);
  const openActions = actions.filter(a => !is(a.status, /^(done|completed?|closed|cancel+ed)$/i));
  const lateActions = openActions.filter(a => isDate(day(a.dueDate)) && day(a.dueDate) < today);
  const logs = read('admin_audit_logs', ['id', 'action', 'actor', 'module', 'target', 'date']).sort((a, b) => str(b.date).localeCompare(str(a.date)));

  const decisions: DeptDecision[] = [
    ...toSign.map(l => ({ key: 'lt' + l.id, title: L(`Letter to sign · ${str(l.subject).slice(0, 50)}`, `خطاب للتوقيع · ${str(l.subject).slice(0, 50)}`), meta: [str(l.refNo || l.letterNo), str(l.recipient), `${ageDays(str(l.date), today)} d`].filter(Boolean).join(' · '), date: day(l.date), late: ageDays(str(l.date), today) > 3, go: '/administration/approvals', action: REVIEW, tone: 'amb' as const })),
    ...lateActions.map(a => ({ key: 'ai' + a.id, title: L(`Meeting action overdue`, `إجراء اجتماع متأخر`), meta: [str(a.description).slice(0, 60), str(a.assignee)].filter(Boolean).join(' · '), date: day(a.dueDate), late: true, go: '/administration/meetings', action: REVIEW, tone: 'red' as const })),
  ];

  const alertEn: string[] = [], alertAr: string[] = [];
  if (lateActions.length) { alertEn.push(`${lateActions.length} meeting ${lateActions.length === 1 ? 'action is' : 'actions are'} overdue`); alertAr.push(`${lateActions.length} إجراء اجتماع متأخر`); }
  if (inactive) { alertEn.push(`${inactive} ${inactive === 1 ? 'account is' : 'accounts are'} not active`); alertAr.push(`${inactive} حساب غير نشط`); }

  return {
    dept: 'administration', today, fiscalYear: ctx.fiscalYear,
    title: L('Administration', 'الشؤون الإدارية'),
    subtitle: L('Official letters, meetings, users and system activity', 'الخطابات الرسمية والاجتماعات والمستخدمون ونشاط النظام'),
    kpis: [
      { key: 'users', label: L('Active users', 'المستخدمون النشطون'), value: active.length, meta: L(`${users.length} accounts in total`, `${users.length} حسابًا إجمالًا`), color: '#005172' },
      { key: 'roles', label: L('Roles', 'الأدوار'), value: roles.length, meta: L('Permission sets in use', 'مجموعات الصلاحيات'), color: '#4B471A' },
      { key: 'letters', label: L('Letters this month', 'خطابات هذا الشهر'), value: lettersMonth.length, meta: L(`${letters.length} letters on record`, `${letters.length} خطابًا مسجلًا`), color: '#A85622' },
      { key: 'sign', label: L('Letters to sign', 'خطابات للتوقيع'), value: toSign.length, meta: L(`${drafts.length} still in draft`, `${drafts.length} مسودة`), color: '#9A6B0F' },
      { key: 'meet', label: L('Meetings this month', 'اجتماعات هذا الشهر'), value: meetMonth.length, meta: nextMeet[0] ? L(`Next: ${day(nextMeet[0].date)}`, `التالي: ${day(nextMeet[0].date)}`) : L('None scheduled ahead', 'لا اجتماعات قادمة'), color: '#2F6B3A' },
      { key: 'actions', label: L('Open action items', 'إجراءات مفتوحة'), value: openActions.length, meta: L(`${lateActions.length} overdue`, `${lateActions.length} متأخرة`), color: '#8E2A22', tone: lateActions.length ? 'red' : undefined },
      { key: 'inactive', label: L('Inactive accounts', 'حسابات غير نشطة'), value: inactive, meta: L('Locked, suspended or disabled', 'مقفلة أو موقوفة أو معطلة'), color: '#5A5750' },
    ],
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'cols', key: 'letters-month', title: L('Letters handled', 'الخطابات المنجزة'), sub: L('Letters dated in each month, last 6 months', 'الخطابات حسب الشهر، آخر 6 أشهر'), empty: L('No letters in the last 6 months.', 'لا خطابات في آخر 6 أشهر.'), legend: [L('Letters', 'خطابات')], go: '/administration/outgoing-letters',
        cols: monthly(letters, today, 6, r => day(r.date)) },
      { kind: 'bars', key: 'letter-status', title: L('Letters by status', 'الخطابات حسب الحالة'), sub: L('All letters on record', 'كل الخطابات المسجلة'), empty: L('No letters recorded.', 'لا خطابات مسجلة.'), rows: bars(countBy(letters, l => str(l.status)), String, k => LST_AR[k] || k) },
      { kind: 'list', key: 'meetings', title: L('Upcoming meetings', 'الاجتماعات القادمة'), sub: L('Scheduled from today', 'المجدولة من اليوم'), empty: L('No meetings scheduled from today.', 'لا اجتماعات مجدولة من اليوم.'), go: '/administration/meetings',
        items: nextMeet.slice(0, 5).map(m => ({ key: str(m.id), title: str(m.title), meta: [day(m.date), str(m.time), str(m.location)].filter(Boolean).join(' · '), pill: L(str(m.status), str(m.status)), tone: 'blu' as const })) },
      { kind: 'bars', key: 'users-dept', title: L('Users by department', 'المستخدمون حسب الوحدة'), sub: L('Active accounts', 'الحسابات النشطة'), empty: L('No user accounts.', 'لا حسابات.'), rows: bars(countBy(active, u => str(u.dept))) },
      { kind: 'table', key: 'audit', title: L('Recent system activity', 'آخر نشاط النظام'), sub: L('Latest entries in the administration audit log', 'أحدث القيود في سجل التدقيق'), empty: L('No activity recorded.', 'لا نشاط مسجل.'),
        head: [L('Date', 'التاريخ'), L('Action', 'الإجراء'), L('Module', 'الوحدة'), L('By', 'بواسطة')],
        rows: logs.slice(0, 6).map(r => [day(r.date), str(r.action), str(r.module) || '—', str(r.actor) || '—']) },
    ],
    deadlines: upcoming([
      ...nextMeet.map(m => ({ date: day(m.date), title: str(m.title), source: L('Meeting', 'اجتماع') })),
      ...openActions.map(a => ({ date: day(a.dueDate), title: str(a.description).slice(0, 70), source: L('Meeting action due', 'استحقاق إجراء اجتماع') })),
    ], today),
    note: null,
  };
}
