'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, list, num, passMarkOf, SEATED, signedHours, stepScore, stepsOf, testsOf, type Rec } from '@/lib/training-rules';
import { useAsk } from '../events/useEvents';
import { agoDays, oldest, percent, REASON, text } from '../marketing/useMarketing';
import { average, Bars, CardsView, dayText, Panel, plural, sum, type Values } from '../projects/shared';
import { scoreBody, scoreField } from './classParts';
import { HOME, useTraining } from './useTraining';

/* Training · Assessments & Logbook (14-Training--assessments.html). */

const TONE: Record<string, Tone> = { Scheduled: 'in', 'Waiting sign-off': 'at', Passed: 'ok', Resit: 'at', Failed: 'cr', Returned: 'nu' };

export default function AssessmentsV2() {
  const page = useTraining();
  const { data, today, year, month, save, head, isMe } = page;
  const { ask, say, node } = useAsk();

  const config = useMemo<PageConfig<Rec>>(() => {
    const need = (r: Rec) => num(page.course(r.courseId)?.practicalHours);
    const score = (r: Rec) => r.type === 'Logbook' ? `${signedHours(data.results, r.enrollmentId)} of ${need(r)} h` : r.status === 'Scheduled' ? '—' : `${num(r.marks)}%`;
    const kind = (r: Rec) => r.type === 'Logbook' ? `Logbook · ${num(r.hours)} h` : `${text(r.type)}${num(r.attempt) > 1 ? ' · resit' : ''}`;
    const waits = (r: Rec) => r.status === 'Waiting sign-off';
    const self = data.trainers.find(t => t.kind === 'Staff' && t.status !== 'Inactive' && num(t.practicalAuthorized) && isMe(t.name));
    const outside = head ? data.trainers.filter(t => t.kind === 'Outside' && t.status !== 'Inactive' && num(t.practicalAuthorized)) : [];
    const signers = [...(self ? [self] : []), ...outside];
    const maySign = (r: Rec) => waits(r) && signers.length > 0 && !(self && !outside.length && self.empId === r.studentId);
    const signFields: FormField[] = [
      { name: 'trainer', label: 'Trainer who signs', kind: 'select', options: signers.map(t => page.trainers.label(t.id)), required: true },
      ...(outside.length ? [{ name: 'files', label: 'Signed paper (needed for an outside trainer)', kind: 'file' } as FormField] : []),
    ];
    const signStart: Values = signers.length === 1 ? { trainer: page.trainers.label(signers[0].id) } : {};
    const sign = (id: unknown, v: Values) => save('assessments', { action: 'sign', id, trainerId: page.trainers.id(v.trainer), files: v.files });
    // Only people who are in a course and still have something to be tested in.
    const seated = data.enrollments.filter(e => SEATED.includes(text(e.status)) && !data.certificates.some(c => c.enrollmentId === e.id));
    const names = (filter: (e: Rec) => boolean) => [...new Set(seated.filter(filter).map(e => page.everybody.label(e.studentId)).filter(Boolean))].sort();
    const coursesFor = (v: Values, filter: (e: Rec) => boolean) => [...new Set(seated.filter(e => filter(e) && e.studentId === page.everybody.id(v.who)).map(e => page.courses.label(e.courseId)))];
    const tested = (e: Rec) => testsOf(page.course(e.courseId) || {}).length > 0;
    const logged = (e: Rec) => num(page.course(e.courseId)?.practicalHours) > 0;
    const picks = (filter: (e: Rec) => boolean): FormField[] => [{ name: 'who', label: 'Trainee', kind: 'select', options: names(filter), required: true }, { name: 'course', label: 'Course', kind: 'select', optionsOf: v => coursesFor(v, filter), required: true }];
    const ids = (v: Values) => ({ studentId: page.everybody.id(v.who), courseId: page.courses.id(v.course) });
    const stepsFor = (courseId: unknown, type: unknown) => type === 'Practical' ? stepsOf(page.course(courseId)) : [];
    const waitingLog = data.results.filter(r => r.type === 'Logbook' && maySign(r));
    const label = (r: Rec) => `${text(r.studentName)} · ${text(r.courseName)} · ${num(r.hours)} h on ${dayText(r.date, false)}`;
    return {
      title: 'Assessments & Logbook', purpose: 'Training · written tests, practical checklists and logbook hours. Practical hours count only after the trainer signs them', crumb: 'Assessments & Logbook', home: HOME, icon: 'edit', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.courseName), detailTitle: r => text(r.studentName), statusOf: r => text(r.status), statusTone: TONE, dateOf: r => text(r.date), searchText: r => `${text(r.studentName)} ${text(r.courseName)} ${text(r.type)} ${text(r.assessor)}`,
      listTitle: 'Results', emptyText: 'No result yet. Start with Record result.',
      columns: [
        { key: 'studentName', label: 'Trainee', kind: 'person' }, { key: 'courseName', label: 'Course' }, { key: 'type', label: 'Type', value: kind }, { key: 'score', label: 'Score', value: score },
        { key: 'assessor', label: 'Assessor', kind: 'person', value: r => text(r.assessor) || page.trainerNames(page.session(r.batchId) || {})[0] || '—' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const own = data.results.filter(r => day(r.date).startsWith(year));
        const first = own.filter(r => r.type !== 'Logbook' && num(r.attempt) <= 1 && !['Scheduled'].includes(text(r.status)));
        const good = first.filter(r => ['Passed', 'Waiting sign-off'].includes(text(r.status))).length;
        const waiting = data.results.filter(waits);
        const resits = data.results.filter(r => r.status === 'Scheduled').length;
        const marks = own.filter(r => r.type !== 'Logbook' && r.status !== 'Scheduled').map(r => num(r.marks));
        const pass = [...new Set(page.published.map(c => num(c.passMark)).filter(Boolean))].sort((a, b) => a - b);
        const log = data.results.filter(r => r.type === 'Logbook' && r.status === 'Passed' && day(r.date).startsWith(month));
        const failed = own.filter(r => r.status === 'Failed').length;
        return [
          { label: `Pass rate · ${year}`, value: percent(good, first.length), note: first.length ? 'First try' : 'No test yet', tone: !first.length ? 'nu' : good / first.length >= 0.8 ? 'ok' : 'at', icon: 'check' },
          { label: 'Waiting sign-off', value: String(waiting.length), note: waiting.length ? `Oldest ${plural(oldest(waiting, 'since', today), 'day')}` : 'Nothing waits', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Waiting sign-off' },
          { label: 'Resits booked', value: String(resits), note: `${data.results.filter(r => r.status === 'Resit' && !data.results.some(x => x.enrollmentId === r.enrollmentId && x.type === r.type && num(x.attempt) > num(r.attempt))).length} still to book`, tone: resits ? 'in' : 'nu', icon: 'cal', tab: 'Resit' },
          { label: 'Average score', value: marks.length ? `${Math.round(average(marks))}%` : '—', note: pass.length ? `Pass mark ${pass[0]}${pass.length > 1 ? `–${pass[pass.length - 1]}` : ''}%` : 'No pass mark set', tone: marks.length ? 'in' : 'nu', icon: 'chart' },
          { label: `Logbook hours · ${new Date(`${month}-01`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`, value: String(sum(log, r => num(r.hours))), note: plural(new Set(log.map(r => r.studentId)).size, 'trainee'), tone: log.length ? 'in' : 'nu', icon: 'book', tab: 'Logbook' },
          { label: 'Failed', value: String(failed), note: failed ? 'Must take the course again' : `Nobody in ${year}`, tone: failed ? 'cr' : 'ok', icon: 'alert' },
        ];
      },
      tabs: [...['Written', 'Practical', 'Logbook'].map(type => ({ label: type, match: (r: Rec) => r.type === type })), { label: 'Waiting sign-off', match: waits }, { label: 'Resit', match: r => r.status === 'Resit' || (r.status === 'Scheduled' && num(r.attempt) > 1) }],
      filters: [{ key: 'course', label: 'Course', value: r => text(r.courseName) }, { key: 'assessor', label: 'Assessor', value: r => text(r.assessor) || '—' }],
      panels: () => {
        const open = seated.filter(e => logged(e) && ['Enrolled', 'Passed'].includes(text(e.status))).map(e => ({ e, signed: signedHours(data.results, e.id), hours: num(page.course(e.courseId)?.practicalHours) })).sort((a, b) => a.signed / a.hours - b.signed / b.hours);
        const byCourse = page.published.map(c => ({ c, list: data.results.filter(r => r.courseId === c.id && r.type !== 'Logbook' && num(r.attempt) <= 1 && r.status !== 'Scheduled' && day(r.date).startsWith(year)) })).filter(x => x.list.length)
          .map(x => ({ ...x, share: x.list.filter(r => ['Passed', 'Waiting sign-off'].includes(text(r.status))).length / x.list.length })).sort((a, b) => b.share - a.share);
        return <>
          <Panel title="Logbook progress" sub="Signed hours against what the certificate needs" icon="book" empty={!open.length && 'Nobody is collecting logbook hours now.'}><Bars items={open.slice(0, 6).map(({ e, signed, hours }) => ({ key: text(e.id), label: `${text(e.studentName)} · ${text(e.courseName)} · ${signed} / ${hours} h`, share: signed / hours, text: percent(Math.min(signed, hours), hours), tone: signed >= hours ? 'ok' : signed / hours >= 0.5 ? 'in' : 'at' }))} /></Panel>
          <Panel title="Pass rate by course" sub={`% passed first try · ${year}`} icon="chart" empty={!byCourse.length && `No test result in ${year} yet.`}><Bars items={byCourse.slice(0, 6).map(({ c, share }) => ({ key: text(c.id), label: text(c.name), share, text: `${Math.round(share * 100)}%`, tone: share >= 0.8 ? 'ok' : 'at' }))} /></Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={r => ({ id: text(r.id), title: text(r.studentName), ref: kind(r), status: text(r.status), tone: TONE[text(r.status)], lines: [['Course', text(r.courseName)], ['Score', score(r)], ['Assessor', text(r.assessor) || '—'], ['Date', dayText(r.date)]] })} /> }],
      flow: ['Scheduled', 'Done', 'Assessor sign-off', 'Passed', 'Certificate issued'],
      flowStage: r => data.certificates.some(c => c.enrollmentId === r.enrollmentId) ? 'Certificate issued' : r.status === 'Passed' ? 'Passed' : waits(r) ? 'Assessor sign-off' : r.status === 'Scheduled' ? 'Scheduled' : 'Done',
      extraButtons: [
        { label: 'Log practical hours', icon: 'clock', form: { title: 'Log practical hours', submit: 'Send for signature', sections: [{ legend: 'Hours', fields: [...picks(logged), { name: 'hours', label: 'Hours', kind: 'number', required: true }, { name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'place', label: 'Place', required: true }, { name: 'notes', label: 'What was done', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos or paper', kind: 'file', wide: true }] }], hint: () => <p className="fnote">The hours count after the trainer signs them.</p>, onSubmit: v => save('assessments', { ...v, ...ids(v), action: 'log-hours' }) } },
        { label: 'Sign off logbook', icon: 'edit', run: () => waitingLog.length ? ask({ title: 'Sign off logbook', submit: 'Sign', initial: signStart, fields: [{ name: 'entry', label: 'Hours', kind: 'select', options: waitingLog.map(label), required: true }, ...signFields], onSave: v => sign(waitingLog.find(r => label(r) === v.entry)?.id, v) }) : say(signers.length ? 'No logbook hours wait for a signature.' : 'Only a trainer who can sign off practical work may sign.') },
      ],
      createLabel: 'Record result', onCreate: () => undefined,
      form: {
        title: 'Record result', submit: 'Save result', flowNote: 'Scheduled → Done → Assessor sign-off → Passed → Certificate issued',
        sections: [{ legend: 'Result', fields: [...picks(tested), { name: 'type', label: 'Type', kind: 'select', optionsOf: v => testsOf(page.course(page.courses.id(v.course)) || {}), required: true }, scoreField(v => stepsFor(page.courses.id(v.course), v.type)), { name: 'date', label: 'Day of the test', kind: 'date' }, { name: 'files', label: 'Checklist', kind: 'file' }, { name: 'photos', label: 'Photos', kind: 'file' }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }] }],
        onValue: name => (['who', 'course', 'type'].includes(name) ? { score: '', ...(name === 'type' ? {} : { type: '' }), ...(name === 'who' ? { course: '' } : {}) } : {}) as Values,
        hint: v => { const c = page.course(page.courses.id(v.course)); const steps = stepsFor(c?.id, v.type); const pass = c ? passMarkOf(c, v.type) : 0; const score = steps.length ? stepScore(steps.map(step => list(v.score).find(mark => mark.text === step) || {})) : num(v.score); const full = steps.length ? steps.every(step => list(v.score).some(mark => mark.text === step)) : !!v.score; return <p className="fnote">{c ? `Pass mark ${pass}%.${full ? score >= pass ? ' This is a pass.' : ' Below the pass mark: the first time a resit can be booked, the second time the course is failed.' : ''}` : 'Only people with a seat in a course that has a test are listed. Logbook hours have their own button.'}</p>; },
        onSubmit: v => save('assessments', { ...scoreBody(v), ...ids(v), action: 'record' }),
      },
      actions: [
        { label: 'Sign off', tone: 'primary', show: maySign, ask: { title: 'Sign off', submit: 'Sign', fields: signFields, initial: () => signStart }, run: (r, v = {}) => sign(r.id, v) },
        { label: 'Record score', tone: 'primary', show: r => r.status === 'Scheduled' && day(r.date) <= today, ask: { title: 'Record score', submit: 'Save result', initial: r => ({ date: day(r.date) }), fields: r => [scoreField(() => stepsFor(r.courseId, r.type)), { name: 'date', label: 'Day of the test', kind: 'date', required: true }, { name: 'files', label: 'Checklist', kind: 'file' }, { name: 'notes', label: 'Notes', kind: 'textarea' }] }, run: (r, v = {}) => save('assessments', { ...scoreBody(v), action: 'record', studentId: r.studentId, courseId: r.courseId, type: r.type }) },
        { label: 'Book resit', tone: 'primary', show: r => r.status === 'Resit' && !data.results.some(x => x.enrollmentId === r.enrollmentId && x.type === r.type && num(x.attempt) > num(r.attempt)), ask: { title: 'Book resit', submit: 'Book', fields: [{ name: 'date', label: 'Day', kind: 'date', required: true }] }, run: (r, v) => save('assessments', { ...v, action: 'resit', id: r.id }, 'Resit booked') },
        { label: 'Return', show: maySign, ask: { title: 'Return', submit: 'Return', fields: [...signFields, ...REASON], initial: () => signStart }, run: (r, v = {}) => save('assessments', { action: 'send-back', id: r.id, trainerId: page.trainers.id(v.trainer), files: v.files, reason: v.reason }, 'Returned') },
      ],
      ...page.extras(),
      more: r => [
        ['Date', dayText(r.date)], ['Evidence', [plural(page.filesOf(r.id).length, 'file'), text(r.place)].filter(Boolean).join(' · ')], ['Pass mark', r.type === 'Logbook' ? `${need(r)} hours signed` : `${num(r.passMark) || num(page.course(r.courseId)?.passMark)}%`],
        ...(list(r.steps).length ? [['Checklist', `${list(r.steps).filter(step => step.pass === true).length} of ${list(r.steps).length} steps passed${list(r.steps).some(step => step.pass !== true) ? ` · failed: ${list(r.steps).filter(step => step.pass !== true).map(step => text(step.text)).join(', ')}` : ''}`] as [string, string]] : []),
        ...(text(r.notes) ? [['Notes', text(r.notes)] as [string, string]] : []), ...(waits(r) ? [['Waiting', plural(agoDays(r.since, today), 'day')] as [string, string]] : []), ...(text(r.signedBy) ? [['Signed by', `${text(r.signedBy)} · ${dayText(r.signedAt)}`] as [string, string]] : []), ...(text(r.returned) ? [['Sent back', text(r.returned)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, month, save, head, isMe, ask, say]);

  return <ProtoV2 label="Assessments and logbook"><PageV2 config={config} rows={data.results} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
