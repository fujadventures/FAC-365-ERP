'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import {
  attendancePct, certStage, day, heldDays, hoursOf, IMPACT, isOnline, learnedOn, list, num, OPEN_ENROLMENT, SEATED, sessionEnd, sessionStage, signedHours, stepsOf, testsOf, weatherOf, type Rec,
} from '@/lib/training-rules';
import { datesText, PanelButtons, useAsk } from '../events/useEvents';
import { labelsOf, REASON, text } from '../marketing/useMarketing';
import { dayText, Facts, Panel, plural, post, sum, todayIso, type Saved, type Values } from '../projects/shared';
import { certificateFile } from './CertificatesV2';
import { DailyWindow, FeedbackWindow, injuryAsk, scoreBody, scoreField } from './classParts';
import { AttendanceWindow, CheckInWindow, WEATHER_FIELDS, yesNo } from './parts';
import { fileLine } from './useTraining';

/*
 * My training: what every employee sees of their own courses and certificates.
 * Managers also answer the requests of their people here, and trainers run the
 * classes they teach, without needing the Training department's pages.
 */

const LISTS = ['courses', 'sessions', 'enrollments', 'results', 'certificates', 'attendance', 'fitness', 'materials', 'feedback', 'team', 'waiting', 'teamEnrollments', 'impactDue', 'teaching', 'pupils', 'pupilResults', 'weather', 'files', 'daily', 'injuries'] as const;
type Mine = Record<Exclude<typeof LISTS[number], 'teaching'>, Rec[]> & { teaching: string[]; today: string; settings: Rec; me: Rec | null; trainer: Rec | null };
const EMPTY = { today: todayIso(), settings: {}, me: null, trainer: null, ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Mine;
const TONE: Record<string, Tone> = { Requested: 'at', 'Manager approved': 'in', Enrolled: 'ok', Waitlisted: 'at', Rejected: 'cr', Cancelled: 'nu', Passed: 'ok', Failed: 'cr' };
const ANY = 'First free class';

export default function MyTraining() {
  const { ask, say, node } = useAsk();
  const [data, setData] = useState<Mine>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<{ kind: 'attendance' | 'check-in' | 'daily' | 'feedback'; id: string } | null>(null);
  const reload = useCallback(async () => {
    try { setData({ ...EMPTY, ...await apiJson<Partial<Mine>>('/api/training/pages?view=mine') }); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load this page.'); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const save = useCallback(async (area: string, body: Rec, message?: string): Promise<Saved> => {
    const result = await post('/api/training/' + area, body, message);
    if (result.error) return result;
    await reload();
    return { ...result, message: message || text(result.data?.message) || undefined };
  }, [reload]);

  const { today } = data;
  const inClass = useCallback((id: unknown) => data.pupils.filter(p => p.batchId === id && SEATED.includes(text(p.status))), [data.pupils]);
  const shown = open ? data.sessions.find(s => s.id === open.id) : undefined;

  const config = useMemo<PageConfig<Rec>>(() => {
    const year = today.slice(0, 4);
    const course = (id: unknown) => data.courses.find(c => c.id === id);
    const session = (id: unknown) => data.sessions.find(s => s.id === id);
    const courses = labelsOf(data.courses.map(c => ({ ...c, ref: c.code })), c => text(c.name));
    const sessions = labelsOf(data.sessions.map(s => ({ ...s, ref: s.id })), s => `${text(s.code)} · ${dayText(s.startDate, false)}`);
    const team = labelsOf(data.team.map(p => ({ ...p, ref: p.id })), p => text(p.name));
    const remind = num(data.settings.remindDays);
    const stage = (c: Rec) => certStage(c, today, remind);
    const certs = data.certificates.filter(c => !['Renewed', 'Revoked'].includes(text(c.status))).sort((a, b) => (day(a.expiryDate) || '9').localeCompare(day(b.expiryDate) || '9'));
    const running = data.enrollments.filter(e => OPEN_ENROLMENT.includes(text(e.status)));
    const certOf = (e: Rec) => data.certificates.find(c => c.enrollmentId === e.id);
    const over = (e: Rec) => { const s = session(e.batchId); return !!s && s.status !== 'Cancelled' && sessionEnd(s) <= today; };
    const toRate = data.enrollments.filter(e => ['Enrolled', 'Passed', 'Failed'].includes(text(e.status)) && over(e) && !data.feedback.some(f => f.enrollmentId === e.id));
    const openFor = (courseId: unknown) => data.sessions.filter(s => s.courseId === courseId && s.status === 'Open' && day(s.startDate) >= today);
    const published = data.courses.filter(c => c.status === 'Published');
    const need = (c: Rec | undefined) => { const first = text(c?.prerequisites); return !first || first === 'None' ? '—' : text(course(first)?.name) || first; };
    const pickCourse = (options: string[]): FormField[] => [
      { name: 'course', label: 'Course', kind: 'select', options, required: true }, { name: 'session', label: 'Session', kind: 'select', optionsOf: v => [ANY, ...openFor(courses.id(v.course)).map(s => sessions.label(s.id))] }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
    ];
    const mayAsk = published.filter(c => !running.some(e => e.courseId === c.id)).map(c => courses.label(c.id));
    const choice = (v: Values) => ({ courseId: courses.id(v.course), sessionId: v.session === ANY ? '' : sessions.id(v.session), reason: v.reason });
    const courseHint = (v: Values) => { const c = course(courses.id(v.course)); return <p className="fnote">{c ? `${text(c.syllabus) || text(c.category)} · needs first: ${need(c)} · ${isOnline(c) ? 'online' : openFor(c.id).length ? `${openFor(c.id).length} open ${openFor(c.id).length === 1 ? 'class' : 'classes'}` : 'no open class now, so you go on the waiting list'}` : 'Your manager and Training see the request.'}</p>; };
    const rate = (e: Rec) => ask({ title: `How was ${text(e.courseName)}?`, submit: 'Send', note: 'Training sees the marks and the words, not your name.', fields: [{ name: 'rating', label: 'Your mark (5 is best)', kind: 'select', options: ['5', '4', '3', '2', '1'], required: true }, { name: 'text', label: 'What should we keep or change?', kind: 'textarea' }], onSave: v => save('evaluation', { ...v, action: 'feedback', id: e.id }, 'Thank you') });
    const decide = (e: Rec, action: string, title: string) => () => ask({ title: `${title}: ${text(e.studentName)}, ${text(e.courseName)}`, submit: title, note: text(e.reason) || undefined, fields: action === 'reject' ? REASON : [{ name: 'reason', label: 'Note', kind: 'textarea' }], onSave: v => save('enrolments', { ...v, action, id: e.id }) });
    const check = (e: Rec) => ask({ title: `${text(e.studentName)} · ${text(e.courseName)}`, submit: 'Send answer', note: `Passed on ${dayText(e.passedAt)}. Does ${text(e.studentName)} use it at work?`, fields: [{ name: 'answer', label: 'Uses it at work', kind: 'select', options: IMPACT, required: true }, { name: 'note', label: 'What you see', kind: 'textarea' }], onSave: v => save('evaluation', { ...v, action: 'impact', id: e.id }, 'Thank you') });

    // What a trainer does in class.
    const mine = data.sessions.filter(s => data.teaching.includes(text(s.id)));
    const recent = mine.filter(s => sessionEnd(s) >= today || data.pupils.some(p => p.batchId === s.id && p.status === 'Enrolled')).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate)));
    const started = recent.filter(s => day(s.startDate) <= today);
    const signs = !!num(data.trainer?.practicalAuthorized);
    const toSign = signs ? data.pupilResults.filter(r => r.status === 'Waiting sign-off' && r.studentId !== data.me?.id) : [];
    const pick = (title: string, from: Rec[], none: string, then: (s: Rec) => void) => () => { if (!from.length) { say(none); return; } if (from.length === 1) { then(from[0]); return; } ask({ title, submit: 'Open', fields: [{ name: 'session', label: 'Class', kind: 'select', options: from.map(s => sessions.label(s.id)), required: true }], onSave: async v => { const s = from.find(x => sessions.label(x.id) === v.session); if (s) setTimeout(() => then(s)); return { message: 'Opened' }; } }); };
    const signLabel = (r: Rec) => `${text(r.studentName)} · ${text(r.courseName)} · ${r.type === 'Logbook' ? `${num(r.hours)} h on ${dayText(r.date, false)}` : `${text(r.type)} ${num(r.marks)}%`}`;
    const tested = data.pupils.filter(p => SEATED.includes(text(p.status)) && testsOf(course(p.courseId) || {}).length);
    const pupilLabel = (p: Rec) => `${text(p.studentName)} · ${text(course(p.courseId)?.name)}`;
    const stepsFor = (v: Values) => v.type === 'Practical' ? stepsOf(course(tested.find(p => pupilLabel(p) === v.who)?.courseId)) : [];
    const came = (p: Rec) => data.attendance.some(a => a.sessionId === p.batchId && a.studentId === p.studentId && a.status !== 'Absent');
    const toAsk = mine.filter(s => s.status !== 'Cancelled' && sessionEnd(s) <= today && inClass(s.id).some(p => p.kind === 'Outside' && !p.answered && came(p)));
    const teach = [
      { label: 'Mark attendance', run: pick('Mark attendance', started, 'None of your classes has started yet.', s => setOpen({ kind: 'attendance', id: text(s.id) })) },
      { label: 'Check-in mode (scan QR)', run: pick('Check-in mode', started.filter(s => sessionEnd(s) >= today), 'You have no class today.', s => setOpen({ kind: 'check-in', id: text(s.id) })) },
      ...(started.length ? [{ label: 'Daily report', run: pick('Daily report', started, '', s => setOpen({ kind: 'daily', id: text(s.id) })) }, { label: 'Record injury', run: pick('Record injury', started, '', s => ask(injuryAsk(s, inClass(s.id), today, save))) }] : []),
      ...(toAsk.length ? [{ label: 'Student feedback', run: pick('Student feedback', toAsk, '', s => setOpen({ kind: 'feedback', id: text(s.id) })) }] : []),
      ...(started.some(s => s.status === 'Open' && sessionEnd(s) === today) ? [{ label: 'Finish class', run: pick('Finish class', started.filter(s => s.status === 'Open' && sessionEnd(s) === today), '', s => ask({ title: `Finish class · ${text(s.code)}`, submit: 'Finish class', note: 'Every day of the class must be marked. Each person then gets a result.', fields: [], onSave: () => save('sessions', { action: 'finish', id: s.id }) })) }] : []),
      ...(recent.some(s => yesNo(s.weatherCheck) === 'Yes' && sessionEnd(s) >= today) ? [{ label: 'Weather check', run: pick('Weather check', recent.filter(s => yesNo(s.weatherCheck) === 'Yes' && sessionEnd(s) >= today), '', s => ask({ title: `Weather check · ${text(s.code)}`, submit: 'Save decision', note: 'With No-go everyone in the class is told and check-in stays closed that day.', fields: WEATHER_FIELDS(today, s), initial: { day: day(s.startDate) > today ? day(s.startDate) : today }, onSave: v => save('sessions', { ...v, action: 'weather', id: s.id }, 'Weather decision saved') })) }] : []),
      ...(tested.length ? [{ label: 'Record result', run: () => ask({ title: 'Record result', submit: 'Save result', fields: [{ name: 'who', label: 'Trainee', kind: 'select', options: tested.map(pupilLabel), required: true }, { name: 'type', label: 'Type', kind: 'select', optionsOf: v => testsOf(course(tested.find(p => pupilLabel(p) === v.who)?.courseId) || {}), required: true }, scoreField(stepsFor), { name: 'date', label: 'Day of the test', kind: 'date' }, { name: 'files', label: 'Checklist', kind: 'file' }, { name: 'notes', label: 'Notes', kind: 'textarea' }], onSave: v => { const p = tested.find(x => pupilLabel(x) === v.who); return save('assessments', { ...scoreBody(v), action: 'record', studentId: p?.studentId, courseId: p?.courseId }); } }) }] : []),
      ...(toSign.length ? [
        { label: `Sign off (${toSign.length})`, run: () => ask({ title: 'Sign off', submit: 'Sign', fields: [{ name: 'entry', label: 'Hours or practical test', kind: 'select', options: toSign.map(signLabel), required: true }], onSave: v => save('assessments', { action: 'sign', id: toSign.find(r => signLabel(r) === v.entry)?.id }) }) },
        { label: 'Send back', run: () => ask({ title: 'Send back', submit: 'Return', fields: [{ name: 'entry', label: 'Hours or practical test', kind: 'select', options: toSign.map(signLabel), required: true }, ...REASON], onSave: v => save('assessments', { action: 'send-back', id: toSign.find(r => signLabel(r) === v.entry)?.id, reason: v.reason }, 'Returned') }) },
      ] : []),
    ];
    const answers = [
      ...data.waiting.slice(0, 5).flatMap(e => [{ label: `Approve ${text(e.studentName)}`, run: decide(e, 'approve', 'Approve') }, { label: `Reject ${text(e.studentName)}`, run: decide(e, 'reject', 'Reject') }]),
      ...toRate.slice(0, 3).map(e => ({ label: `Rate ${text(e.courseName)}`, run: () => rate(e) })), ...data.impactDue.slice(0, 5).map(e => ({ label: `Answer for ${text(e.studentName)}`, run: () => check(e) })),
    ];
    const answerFacts: [string, string][] = [
      ...(toSign.length ? [[plural(toSign.length, 'result'), 'Waits for your signature: press Sign off in Classes I teach'] as [string, string]] : []),
      ...data.waiting.map((e): [string, string] => [text(e.studentName), `asks for ${text(e.courseName)}${text(e.batchName) ? ` · ${text(e.batchName)}` : ''}`]), ...toRate.map((e): [string, string] => [text(e.courseName), 'Tell us how it was']),
      ...data.impactDue.map((e): [string, string] => [text(e.studentName), `Does ${text(e.courseName)} help at work?`]),
    ];
    const waitingCount = answerFacts.length + Math.max(0, toSign.length - 1);
    const teaching = recent.length > 0 || toSign.length > 0 || toAsk.length > 0;
    const doc = (e: Rec) => { const ids = [e.id, certOf(e)?.id, ...data.materials.filter(m => m.courseId === e.courseId).map(m => m.id), ...data.results.filter(r => r.enrollmentId === e.id).map(r => r.id)]; return data.files.filter(f => ids.includes(f.recordId)).map(fileLine); };
    return {
      title: 'My training', purpose: 'My courses, my certificates and what waits for my answer', crumb: 'My training', home: { label: 'Home', href: '/' }, icon: 'award', titleFirst: true, onRefresh: reload,
      notes: [
        ...(!loading && !error && !data.me ? [{ text: 'Your login is not linked to an employee record yet. Ask HR to link it, then your courses show here.', tone: 'at' as const }] : []),
        ...certs.filter(c => stage(c) === 'Expired').map(c => ({ text: `Your ${text(c.courseName)} certificate ended on ${dayText(c.expiryDate)}.${text(c.duty) ? ` You cannot be put on ${text(c.duty)} duty until it is renewed.` : ''}`, tone: 'cr' as const })),
      ],
      idOf: e => text(e.id), detailRef: e => text(course(e.courseId)?.code), detailTitle: e => text(e.courseName), statusOf: e => text(e.status), statusTone: TONE, dateOf: e => text(e.enrollDate), searchText: e => `${text(e.courseName)} ${text(e.batchName)} ${text(e.why)}`,
      listTitle: 'My courses', emptyText: 'No course yet. Press Request a course.',
      columns: [
        { key: 'courseName', label: 'Course' }, { key: 'batchName', label: 'Class', value: e => text(e.batchName) || (isOnline(course(e.courseId)) ? 'Online' : 'Not chosen yet') }, { key: 'when', label: 'When', value: e => { const s = session(e.batchId); return s ? datesText(day(s.startDate), sessionEnd(s)) : '—'; } }, { key: 'where', label: 'Place', value: e => text(session(e.batchId)?.venue) || '—' },
        { key: 'why', label: 'Why' }, { key: 'valid', label: 'Certificate until', value: e => { const c = certOf(e); return c ? day(c.expiryDate) ? dayText(c.expiryDate) : 'No expiry' : '—'; } }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const next = running.map(e => session(e.batchId)).filter((s): s is Rec => !!s && day(s.startDate) >= today).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate)))[0];
        const ending = certs.filter(c => ['Expiring soon', 'Expired'].includes(stage(c)));
        const hours = Math.round(sum(data.enrollments.filter(e => learnedOn(e, data.sessions).startsWith(year)), e => hoursOf(e, data)) * 10) / 10;
        const done = data.enrollments.filter(e => e.status === 'Passed').length;
        return [
          { label: 'My next class', value: next ? dayText(next.startDate, false) : '—', note: next ? text(next.courseName) : 'No class is booked', tone: next ? 'in' : 'nu', icon: 'cal' },
          { label: 'Open courses', value: String(running.length), note: `${running.filter(e => e.status !== 'Enrolled').length} waiting for a seat or a yes`, tone: running.length ? 'in' : 'nu', icon: 'book', tab: 'Open' },
          { label: 'Courses passed', value: String(done), note: done ? 'In all years' : 'None yet', tone: done ? 'ok' : 'nu', icon: 'check', tab: 'Passed' },
          { label: 'Valid certificates', value: String(certs.filter(c => ['Valid', 'Expiring soon'].includes(stage(c))).length), note: ending.length ? `${text(ending[0].courseName)} ${stage(ending[0]) === 'Expired' ? 'has ended' : 'ends soon'}` : 'Nothing ends soon', tone: ending.some(c => stage(c) === 'Expired') ? 'cr' : ending.length ? 'at' : 'ok', icon: 'award' },
          { label: `My training hours · ${year}`, value: String(hours), note: 'Class and signed logbook hours', tone: hours ? 'ok' : 'nu', icon: 'clock' },
          { label: 'Waiting for my answer', value: String(waitingCount), note: waitingCount ? 'See the panel below' : 'Nothing waits', tone: waitingCount ? 'at' : 'ok', icon: 'bell' },
        ];
      },
      tabs: [{ label: 'Open', match: e => OPEN_ENROLMENT.includes(text(e.status)) }, { label: 'Passed', match: e => e.status === 'Passed' }, { label: 'Closed', match: e => ['Failed', 'Rejected', 'Cancelled'].includes(text(e.status)) }],
      filters: [{ key: 'why', label: 'Why', value: e => text(e.why) }],
      panelColumns: 2,
      panels: () => <>
        <Panel title="My certificates" sub="Earliest end first" icon="award" empty={!certs.length && 'No certificate yet.'}><><Facts items={certs.slice(0, 6).map(c => [text(c.courseName), `${day(c.expiryDate) ? `${stage(c) === 'Expired' ? 'ended' : 'until'} ${dayText(c.expiryDate)}` : 'no expiry'} · ${stage(c)}`])} /><PanelButtons items={certs.slice(0, 4).map(c => ({ label: `Download ${text(c.courseName)}`, icon: 'download' as const, run: () => { void certificateFile(c, data.settings.address, data.files).then(r => say(r.error || r.message || '')); } }))} /></></Panel>
        <Panel title="Waiting for my answer" sub="My team and my own courses" icon="bell" empty={!answerFacts.length && 'Nothing waits for you.'}><><Facts items={answerFacts.slice(0, 8)} /><PanelButtons items={answers} /></></Panel>
        {teaching ? <div style={{ gridColumn: '1 / -1', display: 'grid' }}><Panel title="Classes I teach" sub="Attendance, daily report and signatures" icon="users"><><Facts items={recent.slice(0, 6).map(s => { const last = weatherOf(data.weather, s.id); return [`${text(s.code)} · ${text(s.courseName)}`, `${datesText(day(s.startDate), sessionEnd(s))} · ${plural(inClass(s.id).length, 'trainee')}${last ? ` · weather ${text(last.result)}` : ''}${data.injuries.some(row => row.sessionId === s.id && row.status === 'Open') ? ' · open injury record' : ''}`]; })} /><PanelButtons items={teach} /></></Panel></div> : null}
      </>,
      ...(data.me ? {
        extraButtons: data.team.length ? [{ label: 'Nominate from my team', icon: 'users' as const, form: { title: 'Nominate from my team', submit: 'Send nomination', sections: [{ legend: 'Nomination', fields: [{ name: 'who', label: 'Employee', kind: 'select' as const, options: team.all, required: true }, ...pickCourse(published.map(c => courses.label(c.id)))] }], hint: courseHint, onSubmit: (v: Values) => save('enrolments', { ...choice(v), action: 'nominate', studentId: team.id(v.who) }) } }] : [],
        createLabel: 'Request a course', onCreate: () => undefined,
        form: { title: 'Request a course', submit: 'Send request', sections: [{ legend: 'Course', fields: pickCourse(mayAsk) }], hint: courseHint, flowNote: 'Requested → Manager → Training → Enrolled', onValue: (name: string) => (name === 'course' ? { session: '' } : {}) as Values, onSubmit: (v: Values) => save('enrolments', { ...choice(v), action: 'request' }) },
      } : {}),
      flow: ['Requested', 'Manager', 'Training', 'Enrolled', 'Passed'], flowStage: e => e.status === 'Passed' ? 'Passed' : ['Enrolled', 'Waitlisted', 'Failed'].includes(text(e.status)) ? 'Enrolled' : e.status === 'Manager approved' ? 'Training' : e.status === 'Requested' ? 'Manager' : '',
      actions: [
        { label: 'Rate this course', tone: 'primary', show: e => toRate.some(x => x.id === e.id), run: rate },
        { label: 'Log practical hours', tone: 'primary', show: e => SEATED.includes(text(e.status)) && num(course(e.courseId)?.practicalHours) > 0 && !certOf(e), ask: { title: 'Log practical hours', submit: 'Send for signature', note: 'The hours count after your trainer signs them.', initial: () => ({ date: today }), fields: [{ name: 'hours', label: 'Hours', kind: 'number', required: true }, { name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'place', label: 'Place', required: true }, { name: 'notes', label: 'What you did', kind: 'textarea', required: true }, { name: 'files', label: 'Photos', kind: 'file' }] }, run: (e, v) => save('assessments', { ...v, action: 'log-hours', courseId: e.courseId }, 'Sent to your trainer') },
        { label: 'Download certificate', tone: 'primary', show: e => !!certOf(e) && certOf(e)?.status !== 'Revoked', run: e => certificateFile(certOf(e) || {}, data.settings.address, data.files) },
        { label: 'Cancel', tone: 'danger', show: e => OPEN_ENROLMENT.includes(text(e.status)) && !(e.status === 'Enrolled' && over(e)), ask: { title: 'Cancel my place', submit: 'Cancel my place', note: 'Your seat goes to the next person who waits.', fields: REASON }, run: (e, v) => save('enrolments', { ...v, action: 'cancel', id: e.id }) },
      ],
      documents: doc,
      more: e => {
        const c = course(e.courseId);
        const s = session(e.batchId);
        const came = s && heldDays(data.attendance, s.id).length ? attendancePct(data.attendance, s.id, e.studentId) : null;
        const links = data.materials.filter(m => m.courseId === e.courseId && text(m.url));
        return [
          ['About', text(c?.syllabus) || '—'], ['Needs first', need(c)], ...(s ? [['Trainer', text(s.trainerName) || '—'], ['State of the class', sessionStage(s, num(s.taken), today)]] as [string, string][] : []), ...(came !== null ? [['My attendance', `${came}%`] as [string, string]] : []),
          ...(num(c?.practicalHours) ? [['Signed logbook hours', `${signedHours(data.results, e.id)} of ${num(c?.practicalHours)}`] as [string, string]] : []), ...data.results.filter(r => r.enrollmentId === e.id && r.type !== 'Logbook').map((r): [string, string] => [`${text(r.type)} test`, r.status === 'Scheduled' ? `Resit on ${dayText(r.date)}` : `${num(r.marks)}% · ${text(r.status)}`]),
          ...links.map((m): [string, string] => [text(m.title), text(m.url)]), ...(text(e.outcome) ? [['Result', text(e.outcome)] as [string, string]] : []), ...list<Rec>(e.steps).map((step): [string, string] => [text(step.seat), `${text(step.decision)} by ${text(step.who)}${text(step.reason) ? `: ${text(step.reason)}` : ''}`]),
        ];
      },
      reportSection: 'Training',
    };
  }, [data, today, loading, error, reload, save, ask, say, inClass]);

  return (
    <ProtoV2 label="My training">
      <PageV2 config={config} rows={data.enrollments} loading={loading} error={error || undefined} />
      {node}
      {shown && open?.kind === 'attendance' ? <AttendanceWindow session={shown} people={inClass(shown.id)} attendance={data.attendance} today={today} onSave={body => save('sessions', body)} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'check-in' ? <CheckInWindow session={shown} people={inClass(shown.id)} attendance={data.attendance} today={today} address={data.settings.address} start={() => save('sessions', { action: 'check-in-mode', id: shown.id })} reload={reload} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'daily' ? <DailyWindow key={text(shown.id)} session={shown} daily={data.daily} attendance={data.attendance} files={data.files} today={today} onSave={body => save('sessions', body)} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'feedback' ? <FeedbackWindow session={shown} people={inClass(shown.id)} attendance={data.attendance} onSave={body => save('evaluation', body)} onClose={() => setOpen(null)} /> : null}
    </ProtoV2>
  );
}
