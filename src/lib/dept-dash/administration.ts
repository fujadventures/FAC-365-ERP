import { DEPT_NAMES } from './names';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, num, day, is, isDate, countBy, bars, upcoming, ageDays, sortDecisions, REVIEW, unpack,
} from './core';
import { enrich, monthly } from './period';
import { mayReadLetter } from '@/lib/letter-rules';
import type { AdvancedLetter } from '@/types';

const LST_AR: Record<string, string> = { Approved: 'معتمد', Draft: 'مسودة', Pending: 'بانتظار الاعتماد', Signed: 'موقّع', Sent: 'مُرسل', Rejected: 'مرفوض', Received: 'مُستلَم' };

/** Log codes as words: "it-plan" reads "IT plan". */
const plainWords = (code: unknown) => { const words = str(code).replace(/[-_]+/g, ' ').trim().replace(/\b(it|hr|swot|sla|kpi|ai|crm|lpo|vat)\b/gi, w => w.toUpperCase()); return words.charAt(0).toUpperCase() + words.slice(1); };

export function buildAdministration(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const ym = today.slice(0, 7);
  const users = read('erp_users', ['id', 'username', 'name', 'role', 'dept', 'status', 'lastLogin']);
  const active = users.filter(u => is(u.status, /^active$/i));
  const inactive = users.length - active.length;
  const roles = read('erp_roles', ['id', 'name']);
  const letters = read('admin_letters', ['id', 'refNo', 'letterNo', 'subject', 'recipient', 'category', 'status', 'date', 'createdBy']);
  const lettersMonth = letters.filter(l => day(l.date).startsWith(ym));
  const whole = new Map(unpack(read('admin_letters', ['id', 'createdBy', 'data'])).map(l => [str(l.id), l as Partial<AdvancedLetter>]));
  const toSign = letters.filter(l => is(l.status, /pending|awaiting|submitted|review|to sign/i) && whole.get(str(l.id))?.direction !== 'Incoming' && !whole.get(str(l.id))?.archivedAt);
  const subjectOf = (l: { id?: unknown; subject?: unknown }, secret: string) => (mayReadLetter(whole.get(str(l.id)) ?? {}, ctx.user) ? str(l.subject).slice(0, 50) : secret);
  const drafts = letters.filter(l => is(l.status, /^draft$/i));
  const meetings = read('admin_meetings', ['id', 'title', 'date', 'time', 'location', 'organizer', 'status']);
  const meetMonth = meetings.filter(m => day(m.date).startsWith(ym) && !is(m.status, /cancel/i));
  const nextMeet = meetings.filter(m => !is(m.status, /cancel|completed/i) && day(m.date) >= today).sort((a, b) => day(a.date).localeCompare(day(b.date)));
  const actions = read('admin_action_items', ['id', 'meetingId', 'description', 'assignee', 'dueDate', 'status', 'priority']);
  const openActions = actions.filter(a => !is(a.status, /^(done|completed?|closed|cancel+ed)$/i));
  const lateActions = openActions.filter(a => isDate(day(a.dueDate)) && day(a.dueDate) < today);
  const logs = read('admin_audit_logs', ['id', 'action', 'actor', 'module', 'target', 'date']).sort((a, b) => str(b.date).localeCompare(str(a.date)));

  const incoming = unpack(read('admin_letters', ['id', 'letterNo', 'subject', 'status', 'date', 'data'])).filter(l => l.direction === 'Incoming' && !l.archivedAt && !is(l.status, /^(archived|rejected|sent|completed)$/i))
    .sort((a, b) => (day(a.dueDate) || '9999').localeCompare(day(b.dueDate) || '9999'));
  const lateIn = incoming.filter(l => isDate(day(l.dueDate)) && day(l.dueDate) < today);
  const review = unpack(read('admin_record_classes', ['id', 'name', 'itemsDue', 'owner', 'status', 'data'])).filter(c => num(c.itemsDue) > 0).sort((a, b) => num(b.itemsDue) - num(a.itemsDue));

  const decisions: DeptDecision[] = [
    ...toSign.map(l => ({ key: 'lt' + l.id, title: L(`Letter to sign · ${subjectOf(l, 'Confidential')}`, `خطاب للتوقيع · ${subjectOf(l, 'سري')}`), meta: [str(l.refNo || l.letterNo), str(l.recipient), `${ageDays(str(l.date), today)} d`].filter(Boolean).join(' · '), date: day(l.date), late: ageDays(str(l.date), today) > 3, go: '/administration/approvals', action: REVIEW, tone: 'amb' as const })),
    ...lateActions.map(a => ({ key: 'ai' + a.id, title: L(`Meeting action overdue`, `إجراء اجتماع متأخر`), meta: [str(a.description).slice(0, 60), str(a.assignee)].filter(Boolean).join(' · '), date: day(a.dueDate), late: true, go: openAt('/administration/meetings', a.meetingId), action: REVIEW, tone: 'red' as const })),
  ];

  const alertEn: string[] = [], alertAr: string[] = [];
  if (lateActions.length) { alertEn.push(`${lateActions.length} meeting ${lateActions.length === 1 ? 'action is' : 'actions are'} overdue`); alertAr.push(`${lateActions.length} إجراء اجتماع متأخر`); }
  if (lateIn.length) { alertEn.push(`${lateIn.length} incoming ${lateIn.length === 1 ? 'letter is' : 'letters are'} past the reply date`); alertAr.push(`${lateIn.length} خطاب وارد تأخر الرد عليه`); }
  if (inactive) { alertEn.push(`${inactive} ${inactive === 1 ? 'account is' : 'accounts are'} not active`); alertAr.push(`${inactive} حساب غير نشط`); }

  return {
    dept: 'administration', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.administration.title,
    subtitle: L('Official letters, meetings, users and system activity', 'الخطابات الرسمية والاجتماعات والمستخدمون ونشاط النظام'),
    kpis: enrich(ctx, [
      { key: 'users', label: L('Active users', 'المستخدمون النشطون'), value: active.length, meta: L(`${users.length} accounts in total`, `${users.length} حسابًا إجمالًا`), color: '#005172' },
      { key: 'roles', label: L('Roles', 'الأدوار'), value: roles.length, meta: L('Permission sets in use', 'مجموعات الصلاحيات'), color: '#4B471A' },
      { key: 'letters', label: L('Letters this month', 'خطابات هذا الشهر'), value: lettersMonth.length, meta: L(`${letters.length} letters on record`, `${letters.length} خطابًا مسجلًا`), color: '#A85622' },
      { key: 'sign', label: L('Letters to sign', 'خطابات للتوقيع'), value: toSign.length, meta: L(`${drafts.length} still in draft`, `${drafts.length} مسودة`), color: '#9A6B0F' },
      { key: 'meet', label: L('Meetings this month', 'اجتماعات هذا الشهر'), value: meetMonth.length, meta: nextMeet[0] ? L(`Next: ${day(nextMeet[0].date)}`, `التالي: ${day(nextMeet[0].date)}`) : L('None scheduled ahead', 'لا اجتماعات قادمة'), color: '#2F6B3A' },
      { key: 'actions', label: L('Open action items', 'إجراءات مفتوحة'), value: openActions.length, meta: L(`${lateActions.length} overdue`, `${lateActions.length} متأخرة`), color: '#8E2A22', tone: lateActions.length ? 'red' : undefined },
      { key: 'inactive', label: L('Inactive accounts', 'حسابات غير نشطة'), value: inactive, meta: L('Locked, suspended or disabled', 'مقفلة أو موقوفة أو معطلة'), color: '#5A5750' },
    ], {
      users: { go: '/administration/access', of: { part: active.length, whole: users.length } },
      roles: { go: '/administration/access' },
      letters: { go: '/administration/outgoing', label: L('Letters', 'الخطابات'), flow: { rows: letters, date: l => day(l.date) } },
      sign: { go: '/administration/outgoing' },
      meet: { go: '/administration/meetings', label: L('Meetings', 'الاجتماعات'), flow: { rows: meetings.filter(m => !is(m.status, /cancel/i)), date: m => day(m.date) } },
      actions: { go: '/administration/meetings' },
      inactive: { go: '/administration/access' },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'cols', key: 'letters-month', title: L('Letters handled', 'الخطابات المنجزة'), sub: L('Letters dated in each month, last 6 months', 'الخطابات حسب الشهر، آخر 6 أشهر'), empty: L('No letters in the last 6 months.', 'لا خطابات في آخر 6 أشهر.'), legend: [L('Letters', 'خطابات')], go: '/administration/outgoing-letters',
        cols: monthly(letters, ctx, r => day(r.date)) },
      { kind: 'bars', key: 'letter-status', title: L('Letters by status', 'الخطابات حسب الحالة'), sub: L('All letters on record', 'كل الخطابات المسجلة'), empty: L('No letters recorded.', 'لا خطابات مسجلة.'), rows: bars(countBy(letters, l => str(l.status)), String, k => LST_AR[k] || k) },
      { kind: 'list', key: 'meetings', title: L('Upcoming meetings', 'الاجتماعات القادمة'), sub: L('Scheduled from today', 'المجدولة من اليوم'), empty: L('No meetings scheduled from today.', 'لا اجتماعات مجدولة من اليوم.'), go: '/administration/meetings',
        items: nextMeet.slice(0, 5).map(m => ({ key: str(m.id), title: str(m.title), meta: [day(m.date), str(m.time), str(m.location)].filter(Boolean).join(' · '), pill: L(str(m.status), str(m.status)), tone: 'blu' as const })) },
      { kind: 'bars', key: 'users-dept', title: L('Users by department', 'المستخدمون حسب الوحدة'), sub: L('Active accounts', 'الحسابات النشطة'), empty: L('No user accounts.', 'لا حسابات.'), rows: bars(countBy(active, u => str(u.dept))) },
      { kind: 'list', key: 'incoming', title: L('Incoming letters open', 'خطابات واردة مفتوحة'), sub: L('Not closed yet, reply date first', 'لم تُغلق بعد، الأقرب موعدًا للرد أولًا'), empty: L('No incoming letter is open.', 'لا خطاب وارد مفتوح.'), go: '/administration/incoming',
        items: incoming.slice(0, 5).map(l => ({ key: str(l.id), title: mayReadLetter(l as Partial<AdvancedLetter>, ctx.user) ? str(l.subject) : 'Confidential letter', meta: [str(l.letterNo), mayReadLetter(l as Partial<AdvancedLetter>, ctx.user) ? str(l.senderName) : ''].filter(Boolean).join(' · '), pill: L(day(l.dueDate) || 'No date', day(l.dueDate) || 'بلا موعد'), tone: lateIn.includes(l) ? 'red' as const : 'amb' as const })) },
      { kind: 'bars', key: 'records', title: L('Records due for review', 'سجلات مستحقة للمراجعة'), sub: L('Items past their keeping time, by class', 'عناصر تجاوزت مدة الحفظ حسب الفئة'), empty: L('No record is due for review.', 'لا سجلات مستحقة للمراجعة.'), go: '/administration/records', rows: bars(review.map(c => [str(c.name), num(c.itemsDue)] as [string, number])) },
      { kind: 'table', key: 'audit', title: L('Recent system activity', 'آخر نشاط النظام'), sub: L('Latest entries in the administration audit log', 'أحدث القيود في سجل التدقيق'), empty: L('No activity recorded.', 'لا نشاط مسجل.'),
        head: [L('Date', 'التاريخ'), L('Action', 'الإجراء'), L('Module', 'الوحدة'), L('By', 'بواسطة')],
        rows: logs.slice(0, 6).map(r => [day(r.date), plainWords(r.action), plainWords(r.module) || '—', str(r.actor) || '—']) },
    ],
    deadlines: upcoming([
      ...nextMeet.map(m => ({ date: day(m.date), title: str(m.title), source: L('Meeting', 'اجتماع'), go: openAt('/administration/meetings', m.id) })),
      ...openActions.map(a => ({ date: day(a.dueDate), title: str(a.description).slice(0, 70), source: L('Meeting action due', 'استحقاق إجراء اجتماع'), go: openAt('/administration/meetings', a.meetingId), due: true })),
    ], today),
    note: null,
  };
}
