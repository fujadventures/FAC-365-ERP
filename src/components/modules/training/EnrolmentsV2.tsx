'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { childMissing, day, invoiceStage, invoicesFor, invoiceTotal, isChild, LINE, list, missingFor, num, OPEN_ENROLMENT, outcomeOf, owingOf, PAYMENT, sessionEnd, shiftDays, WHY, type Rec } from '@/lib/training-rules';
import { useAsk } from '../events/useEvents';
import { oldest, REASON, text } from '../marketing/useMarketing';
import { CardsView, dayText, goto, money, plural, sum, type Values } from '../projects/shared';
import { childLine, CONTACT_FIELDS, FeedbackWindow, GroupsWindow, studentsField } from './classParts';
import { classField, classId, enrolHint, GUEST_FIELDS, GUEST_NOTE, maybePayFields } from './parts';
import { HOME, useTraining } from './useTraining';

/* Training · Enrolments (14-Training--enrollments.html). */

const TONE: Record<string, Tone> = { Requested: 'at', 'Manager approved': 'in', Enrolled: 'ok', Waitlisted: 'at', Rejected: 'cr', Cancelled: 'nu', Passed: 'ok', Failed: 'cr' };
const FLOW = ['Requested', 'Manager', 'Training Manager', 'Enrolled', 'Attended', 'Passed'];
const NEW = 'New trainee';

export default function EnrolmentsV2() {
  const page = useTraining();
  const { data, today, save, courses, employees, guests } = page;
  const { ask, node } = useAsk();
  /** The open window: the list of groups, or the feedback of one class. */
  const [open, setOpen] = useState<{ groups: true } | { feedback: string } | null>(null);

  const config = useMemo<PageConfig<Rec>>(() => {
    const wait = (e: Rec) => page.waitsText(e);
    const invoices = (e: Rec) => invoicesFor(e, data.invoices);
    const owing = (e: Rec) => sum(invoices(e), owingOf);
    const session = (e: Rec) => page.session(e.batchId);
    const over = (e: Rec) => { const s = session(e); return !!s && s.status !== 'Cancelled' && sessionEnd(s) <= today; };
    const chain = (e: Rec) => {
      const steps = (Array.isArray(e.steps) ? e.steps : []) as Rec[];
      return [...steps.map(s => `${text(s.seat)}: ${text(s.decision).toLowerCase()} by ${text(s.who)}${s.reason ? ` (${text(s.reason)})` : ''}`), ...(text(e.waitingFor) && OPEN_ENROLMENT.includes(text(e.status)) ? [`waits for ${wait(e)}`] : [])].join(' · ') || (e.auto ? 'Automatic, no approval needed' : 'No approval needed');
    };
    const open = page.published.map(c => courses.label(c.id));
    const chosen = (v: Values) => courses.id(v.course);
    const course: FormField = { name: 'course', label: 'Course', kind: 'select', options: open, required: true };
    const nominate: FormField[] = [{ name: 'employee', label: 'Employee', kind: 'select', options: employees.all, required: true }, course, classField(page, chosen), { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }];
    const ends = shiftDays(today, 30);
    const blocked = data.staffList.flatMap(p => missingFor(p, page.rules, data.groups, data, today).map(rule => ({ p, need: page.missingFirst(rule.courseId, p.id) }))).filter(item => item.need);
    const moveTo = (e: Rec) => page.openClasses(e.courseId, e.kind === 'Outside').filter(s => s.id !== e.batchId);
    const booking = (e: Rec) => data.bookings.find(b => b.id === e.bookingId);
    const came = (e: Rec) => data.attendance.some(a => a.sessionId === e.batchId && a.studentId === e.studentId && a.status !== 'Absent');
    const groupClasses = (v: Values) => page.openClasses(chosen(v), true);
    const payRow = maybePayFields(today);
    return {
      title: 'Enrolments', purpose: 'Training · nominations, self requests, mandatory courses assigned by role, and outside trainees who pay', crumb: 'Enrolments', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      note: `Mandatory courses are assigned by role and certificates expiring within ${data.settings.remindDays} days are enrolled automatically. A trainee cannot be enrolled when the "needs first" course is missing.`,
      idOf: e => text(e.id), detailRef: e => text(e.courseName), detailTitle: e => text(e.studentName), statusOf: e => text(e.status), statusTone: TONE, dateOf: e => text(e.enrollDate), searchText: e => `${text(e.studentName)} ${text(e.courseName)} ${text(e.group)} ${text(e.batchName)}`,
      listTitle: 'Enrolments', emptyText: 'Nobody is enrolled yet. Start with Nominate employee.',
      columns: [
        { key: 'studentName', label: 'Trainee', kind: 'person' }, { key: 'courseName', label: 'Course' }, { key: 'why', label: 'Why' }, { key: 'group', label: 'Department / company', value: e => e.kind === 'Outside' ? `${text(e.group)} (outside)` : text(e.group) || '—' },
        { key: 'enrollDate', label: 'Requested', kind: 'date', value: e => `${e.auto ? 'Auto · ' : ''}${dayText(e.enrollDate)}` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const soon = data.enrollments.filter(e => e.status === 'Enrolled' && session(e) && day(session(e)?.startDate) >= today && day(session(e)?.startDate) <= ends);
        const boss = data.enrollments.filter(e => e.status === 'Requested' && e.waitingFor === LINE);
        const auto = data.enrollments.filter(e => e.auto && OPEN_ENROLMENT.includes(text(e.status)));
        const unpaid = data.invoices.filter(i => owingOf(i));
        const line = data.enrollments.filter(e => e.status === 'Waitlisted').length;
        const guestsIn = soon.filter(e => e.kind === 'Outside').length;
        return [
          { label: 'Enrolled · next 30 days', value: String(soon.length), note: guestsIn ? plural(guestsIn, 'outside trainee') : 'Staff only', tone: soon.length ? 'in' : 'nu', icon: 'users', tab: 'Enrolled' },
          { label: 'Waiting for manager', value: String(boss.length), note: boss.length ? `Oldest ${plural(oldest(boss, 'waitingSince', today), 'day')}` : 'Nothing waits', tone: boss.length ? 'at' : 'ok', icon: 'clock', tab: 'Requested' },
          { label: 'Waitlisted', value: String(line), note: 'Auto-move when a seat frees', tone: line ? 'at' : 'ok', icon: 'list', tab: 'Waitlisted' },
          { label: 'Auto-assigned', value: String(auto.length), note: 'Mandatory and expiring', tone: auto.length ? 'in' : 'nu', icon: 'refresh' },
          { label: 'Blocked by "needs first"', value: String(blocked.length), note: blocked.length ? `${blocked[0].need} missing` : 'Nobody is blocked', tone: blocked.length ? 'cr' : 'ok', icon: 'lock' },
          { label: 'Unpaid outside fees', value: money(sum(unpaid, owingOf)), note: plural(unpaid.length, 'invoice'), tone: unpaid.some(i => invoiceStage(i, today) === 'Overdue') ? 'cr' : unpaid.length ? 'at' : 'ok', icon: 'receipt' },
        ];
      },
      tabs: [{ label: 'Waiting for me', match: e => page.waitsForMe(e) }, ...['Requested', 'Enrolled', 'Waitlisted', 'Rejected'].map(label => ({ label, match: (e: Rec) => e.status === label }))],
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={e => ({ id: text(e.id), title: text(e.studentName), ref: text(e.courseName), status: text(e.status), tone: TONE[text(e.status)], lines: [['Why', text(e.why)], ['Department / company', text(e.group) || '—'], ['Class', text(e.batchName) || 'Not chosen yet'], ['Requested', dayText(e.enrollDate)]] })} /> }],
      filters: [{ key: 'course', label: 'Course', value: e => text(e.courseName) }, { key: 'group', label: 'Department', value: e => text(e.group) || '—' }, { key: 'why', label: 'Why', value: e => text(e.why), options: Object.values(WHY) }],
      flow: FLOW,
      flowStage: e => e.status === 'Passed' ? 'Passed' : e.status === 'Failed' ? 'Attended' : e.status === 'Enrolled' ? data.attendance.some(a => a.sessionId === e.batchId && a.studentId === e.studentId && a.status !== 'Absent') ? 'Attended' : 'Enrolled' : e.status === 'Waitlisted' ? 'Enrolled' : e.status === 'Manager approved' ? 'Training Manager' : e.status === 'Requested' ? e.waitingFor === LINE ? 'Manager' : 'Training Manager' : '',
      extraButtons: [
        { label: 'Enrol outside trainee', icon: 'user', form: {
          title: 'Enrol outside trainee', submit: 'Enrol and make invoice',
          sections: [
            { legend: 'Course', fields: [{ name: 'who', label: 'Trainee', kind: 'select', options: [NEW, ...guests.all], required: true }, course, classField(page, chosen, true), ...payRow] },
            { legend: `Only for a new trainee`, fields: GUEST_FIELDS.map(f => ({ ...f, required: false })) }, { legend: 'Paper and note', fields: [{ name: 'consent', label: 'Signed consent form (under 18)', kind: 'file', wide: true }, { name: 'reason', label: 'Reason', kind: 'textarea', wide: true }] },
          ],
          hint: v => <><p className="fnote">{num(page.course(chosen(v))?.price) ? `The fee is ${money(num(page.course(chosen(v))?.price))} before discount and VAT. The seat is kept when the invoice is paid.` : v.course ? 'This course has no fee.' : 'VAT and due date are needed when the course has a fee.'}{v.who === NEW ? ` ${GUEST_NOTE}` : ''}</p>{enrolHint(page, chosen(v), guests.id(v.who), v)}</>,
          onSubmit: v => save('enrolments', { ...v, action: 'outside', studentId: v.who === NEW ? '' : guests.id(v.who), courseId: chosen(v), sessionId: classId(page, v) }),
        } },
        { label: 'Book a group', icon: 'users', form: {
          title: 'Book a group', submit: 'Book group',
          sections: [
            { legend: 'School or company', fields: CONTACT_FIELDS },
            { legend: 'Course', fields: [{ ...course, options: page.published.filter(c => !page.online(c.id)).map(c => courses.label(c.id)) }, { name: 'session', label: 'Class', kind: 'select', optionsOf: v => groupClasses(v).map(s => page.sessions.label(s.id)), required: true }, ...payRow] },
            { legend: 'Students', fields: [studentsField(today), { name: 'files', label: 'Signed consent forms', kind: 'file', wide: true }, { name: 'note', label: 'Note', kind: 'textarea', wide: true }] },
          ],
          onValue: name => (name === 'course' ? { session: '' } : {}) as Values,
          hint: v => {
            const c = page.course(chosen(v));
            const s = page.session(page.sessions.id(v.session));
            const people = list(v.rows).length;
            const total = invoiceTotal(num(c?.price) * people, num(v.discount), num(v.vat)).total;
            return <p className="fnote">{!c ? 'All students sit together in one class, and the school gets one invoice.' : !groupClasses(v).length ? 'This course has no open class for outside trainees. Schedule one first.' : `${s ? `${Math.max(0, num(s.capacity) - page.taken(s.id))} free seats${people ? ` for ${people} students` : ''}. ` : ''}${!num(c.price) ? 'This course has no fee.' : people ? `The invoice will be ${money(total)}.` : `The fee is ${money(num(c.price))} for each student. VAT and due date are needed.`}`}</p>;
          },
          onSubmit: v => save('groups', { ...v, action: 'book', courseId: chosen(v), sessionId: page.sessions.id(v.session), rows: list(v.rows) }),
        } },
        { label: `Groups and schools${data.bookings.length ? ` (${data.bookings.length})` : ''}`, icon: 'list', run: () => setOpen({ groups: true }) },
        { label: 'Assignment rules', icon: 'shield', run: () => goto('/training/competencies') },
      ],
      createLabel: 'Nominate employee', onCreate: () => undefined,
      form: { title: 'Nominate employee', submit: 'Send nomination', sections: [{ legend: 'Nomination', fields: nominate }], hint: v => enrolHint(page, chosen(v), employees.id(v.employee), v), flowNote: FLOW.join(' → '), onValue: name => (name === 'course' ? { session: '' } : {}) as Values,
        onSubmit: v => save('enrolments', { action: 'nominate', studentId: employees.id(v.employee), courseId: chosen(v), sessionId: classId(page, v), reason: v.reason }) },
      actions: [
        { label: 'Approve', tone: 'primary', show: e => page.waitsForMe(e), ask: { title: 'Approve enrolment', submit: 'Approve', fields: e => [classField(page, () => e.courseId), { name: 'reason', label: 'Note', kind: 'textarea' }], initial: e => ({ session: page.sessions.label(e.batchId) }) }, run: (e, v = {}) => save('enrolments', { action: 'approve', id: e.id, sessionId: classId(page, v), reason: v.reason }) },
        { label: 'Reject', tone: 'danger', show: e => page.waitsForMe(e), ask: { title: 'Reject enrolment', submit: 'Reject', fields: REASON }, run: (e, v) => save('enrolments', { ...v, action: 'reject', id: e.id }, 'Rejected') },
        { label: 'Mark finished', tone: 'primary', show: e => e.status === 'Enrolled' && page.online(e.courseId), run: e => save('enrolments', { action: 'finish', id: e.id }) },
        { label: 'Move to another class', show: e => ['Enrolled', 'Waitlisted'].includes(text(e.status)) && !e.bookingId && !page.online(e.courseId) && moveTo(e).length > 0, ask: { title: 'Move to another class', submit: 'Move', fields: e => [{ name: 'session', label: 'Session', kind: 'select', options: moveTo(e).map(s => page.sessions.label(s.id)), required: true }] }, run: (e, v = {}) => save('enrolments', { action: 'move', id: e.id, sessionId: page.sessions.id(v.session) }) },
        { label: 'Move to waitlist', show: e => e.status === 'Enrolled' && !e.bookingId && !page.online(e.courseId) && !(session(e) && day(session(e)?.startDate) <= today), run: e => save('enrolments', { action: 'waitlist', id: e.id }) },
        { label: 'Write feedback', show: e => e.kind === 'Outside' && !e.answered && ['Enrolled', 'Passed', 'Failed'].includes(text(e.status)) && over(e) && came(e), run: e => setOpen({ feedback: text(e.batchId) }) },
        { label: 'Consent form', show: e => isChild(page.guest(e.studentId), today) && ['Enrolled', 'Waitlisted', 'Manager approved'].includes(text(e.status)), ask: { title: 'Consent form', submit: 'Save form', note: 'The form that the guardian signed.', fields: [{ name: 'files', label: 'Signed form', kind: 'file', required: true }] }, run: (e, v) => save('enrolments', { ...v, action: 'consent', id: e.id }) },
        { label: 'Cancel', tone: 'danger', show: e => OPEN_ENROLMENT.includes(text(e.status)), ask: { title: 'Cancel enrolment', submit: 'Cancel enrolment', note: 'The free seat goes to the first person on the waiting list.', fields: REASON }, run: (e, v) => save('enrolments', { ...v, action: 'cancel', id: e.id }) },
      ],
      bulkActions: [{ label: 'Approve', icon: 'check', applies: e => page.waitsForMe(e), run: async rows => { let done = 0; let last = ''; for (const e of rows) { const r = await save('enrolments', { action: 'approve', id: e.id }); if (r.error) last = r.error; else done++; } return last ? { error: `${done} approved. ${last}` } : { message: `${done} approved` }; } }],
      ...page.extras(),
      more: e => {
        const c = page.course(e.courseId);
        const s = session(e);
        const state = c && ['Enrolled', 'Passed', 'Failed'].includes(text(e.status)) ? outcomeOf({ course: c, enrolment: e, session: s, attendance: data.attendance, results: data.results, owing: owing(e), minAttendance: data.settings.minAttendance, today }) : null;
        return [
          ['Session', s ? page.sessions.label(s.id) : page.online(e.courseId) ? 'Online' : 'Not chosen yet'], ['Approval chain', chain(e)], ['Needs first', page.missingFirst(e.courseId, e.studentId) ? `${page.needText(c)} · missing` : page.needText(c)],
          ...(e.bookingId ? [['Group', `${text(booking(e)?.ref)} · ${text(booking(e)?.school)}`] as [string, string]] : []), ...(childLine(page.guest(e.studentId), e, today) ? [['Child', `${childLine(page.guest(e.studentId), e, today)}${childMissing(page.guest(e.studentId), e, today).includes('consent form') ? '' : ` · consent form ${dayText(e.consentAt)}`}`] as [string, string]] : []),
          ...(text(e.reason) ? [['Reason', text(e.reason)] as [string, string]] : []), ...(state && e.status === 'Enrolled' ? [['Still to do', state.missing.join(', ') || 'Nothing'] as [string, string]] : []), ...(text(e.outcome) ? [['Result', text(e.outcome)] as [string, string]] : []),
          ...invoices(e).map((i): [string, string] => [`Invoice ${text(i.invoiceNo)}`, `${money(num(i.amount))} · ${invoiceStage(i, today)}${e.waitingFor === PAYMENT ? ' · the seat waits for the payment' : ''}`]),
        ];
      },
    };
  }, [page, data, today, save, courses, employees, guests]);

  const rated = open && 'feedback' in open ? page.session(open.feedback) : undefined;
  return (
    <ProtoV2 label="Enrolments">
      <PageV2 config={config} rows={data.enrollments} loading={page.loading} error={page.error || undefined} />
      {open && 'groups' in open ? <GroupsWindow page={page} ask={ask} onClose={() => setOpen(null)} /> : null}
      {rated ? <FeedbackWindow session={rated} people={page.inClass(rated.id)} attendance={data.attendance} onSave={body => save('evaluation', body)} onClose={() => setOpen(null)} /> : null}
      {node}
    </ProtoV2>
  );
}
