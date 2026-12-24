'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, DEBRIEF_DAYS, dubaiDate, gap, HEAD, listOf, text, type Rec } from '@/lib/exploration-rules';
import { percent, REASON } from '../marketing/useMarketing';
import { CardsView, dayText, plural, stampText, sum, type Values } from '../projects/shared';
import { choices, fileHref, HOME, isMedia, isPhoto, useExploration } from './useExploration';

/* Exploration · Field Reports & Media (12-Exploration--field.html). */

const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'at', Reviewed: 'ok', Returned: 'cr' };
const lessonsOf = (r: Rec) => (Array.isArray(r.lessons) ? r.lessons : []) as Rec[];

export default function ReportsV2() {
  const page = useExploration();
  const { data, year, save, missions, missionOf, decides, person } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (r: Rec) => text(r.status) || 'Draft';
    const media = (r: Rec) => page.filesOf(r.id).filter(isMedia);
    const unsent = (r: Rec) => choices(media(r).filter(file => !listOf(r.sentFiles).includes(text(file.id))), file => text(file.name));
    const labels = choices(data.reports, r => `${text(r.id)} · ${text(r.missionName)}`);
    const ready = data.reports.filter(r => status(r) === 'Reviewed' && unsent(r).all.length);
    const reportOf = (v: Values) => data.reports.find(r => r.id === labels.id(v.report)) || {};
    const back = (r: Rec) => { const m = missionOf(r.missionId); return day(m?.returnedAt) || (['Debrief', 'Completed'].includes(text(m?.status)) ? day(m?.endDate) : ''); };
    const open = data.missions.filter(m => ['In the field', 'Debrief'].includes(text(m.status)));
    const fields = (): FormField[] => [
      { name: 'mission', label: 'Mission', kind: 'select', options: open.map(m => missions.label(m.id)), required: true, wide: true }, { name: 'summary', label: 'Summary', kind: 'textarea', required: true, wide: true }, { name: 'findings', label: 'Findings (one on each line)', kind: 'textarea', wide: true },
      { name: 'incidents', label: 'Incidents and near misses', kind: 'textarea', wide: true }, { name: 'lessons', label: 'Lessons learned (one on each line)', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos, video and GPX', kind: 'file', video: true, gpx: true, wide: true },
    ];
    const act = (action: string, message?: string) => (r: Rec, v?: Values) => save('reports', { ...v, action, id: r.id }, message);
    const signs = (r: Rec) => status(r) === 'Submitted' && decides(HEAD, r.createdBy);
    const mine = (r: Rec) => ['Draft', 'Returned'].includes(status(r)) && page.mayChange(r);
    const sendFields = (options: (v: Values) => string[]): FormField[] => [{ name: 'media', label: 'Photos and video', kind: 'select', multiple: true, optionsOf: options, required: true, wide: true }, { name: 'people', label: 'People who can be recognised, if any', wide: true }];
    return {
      title: 'Field Reports & Media', purpose: 'Exploration · what each mission brought home, and what we learned', crumb: 'Field Reports & Media', home: HOME, icon: 'camera', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.id), detailTitle: r => text(r.missionName) || text(r.id), statusOf: status, statusTone: TONE, dateOf: r => day(r.date), searchText: r => [r.missionName, r.id, r.missionId, r.author, r.content, ...listOf(r.findings)].map(text).join(' '),
      listTitle: 'Reports', emptyText: 'No field report yet. Write one when a mission is back.',
      columns: [
        { key: 'missionName', label: 'Report', value: r => text(r.missionName) || text(r.id) }, { key: 'missionId', label: 'Mission', kind: 'ref' }, { key: 'author', label: 'Author', kind: 'person', value: r => person(r.author) }, { key: 'back', label: 'Returned', kind: 'date', value: r => back(r) ? dayText(back(r)) : '—' },
        { key: 'findingCount', label: 'Findings', kind: 'num', value: r => String(listOf(r.findings).length) }, { key: 'photoCount', label: 'Photos', kind: 'num', value: r => String(media(r).length) }, { key: 'lessonCount', label: 'Lessons', kind: 'num', value: r => String(lessonsOf(r).length) }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const wait = list.filter(r => status(r) === 'Submitted');
        const yearly = list.filter(r => day(r.date).startsWith(year));
        const timed = yearly.filter(r => r.submittedAt && back(r));
        const fast = timed.filter(r => gap(back(r), dubaiDate(r.submittedAt)) <= DEBRIEF_DAYS).length;
        const pictures = yearly.flatMap(media);
        const lessons = yearly.flatMap(lessonsOf);
        const acted = lessons.filter(l => l.actedAt).length;
        const sent = sum(yearly, r => listOf(r.sentFiles).length);
        const findings = sum(yearly, r => listOf(r.findings).length);
        return [
          { label: 'Reports waiting review', value: String(wait.length), note: wait[0] ? text(wait[0].missionName) : 'Nothing waiting', tone: wait.length ? 'at' : 'ok', icon: 'inbox', tab: 'Submitted' },
          { label: 'Debrief within 7 days', value: percent(fast, timed.length), note: timed.length ? `${fast} of ${timed.length}` : 'No report sent yet', tone: !timed.length ? 'nu' : fast === timed.length ? 'ok' : 'at', icon: 'clock' },
          { label: `Photos and video · ${year}`, value: String(pictures.length), note: plural(pictures.filter(isPhoto).length, 'photo'), tone: 'in', icon: 'camera' },
          { label: 'Sent to Marketing', value: String(sent), note: sent ? 'In the media library' : 'None yet', tone: sent ? 'ok' : 'nu', icon: 'share' },
          { label: `Lessons learned · ${year}`, value: String(lessons.length), note: `${acted} acted on`, tone: lessons.length && acted < lessons.length ? 'at' : 'ok', icon: 'book' },
          { label: `Findings · ${year}`, value: String(findings), note: plural(yearly.length, 'report'), tone: 'in', icon: 'search' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (r: Rec) => status(r) === label })), filters: [{ key: 'mission', label: 'Mission', value: r => text(r.missionId) }, { key: 'author', label: 'Author', value: r => person(r.author) }],
      views: [{ label: 'Cards', render: (rows, openRow) => <CardsView rows={rows} open={openRow} face={r => { const file = page.filesOf(r.id).find(isPhoto); return { id: text(r.id), title: text(r.missionName) || text(r.id), ref: text(r.id), image: file ? `${fileHref(file.id)}&show` : undefined, status: status(r), tone: TONE[status(r)] || 'nu', lines: [['Author', person(r.author)], ['Returned', back(r) ? dayText(back(r)) : '—'], ['Findings', String(listOf(r.findings).length)], ['Lessons', String(lessonsOf(r).length)]] }; }} /> }],
      flow: ['Draft', 'Submitted', page.seatName(HEAD), 'Reviewed'], flowStage: r => status(r) === 'Submitted' ? page.seatName(HEAD) : status(r) === 'Returned' ? 'Draft' : status(r),
      extraButtons: [{ label: 'Send media to Marketing', icon: 'share', ...(ready.length ? {} : { disabledReason: 'No reviewed report has photos or video that are still to be sent.' }), form: { title: 'Send media to Marketing', submit: 'Send to Marketing', sections: [{ legend: 'Media', fields: [{ name: 'report', label: 'Report', kind: 'select', options: ready.map(r => labels.label(r.id)), required: true, wide: true }, ...sendFields(v => unsent(reportOf(v)).all)] }], hint: () => <p className="fnote">Marketing approves each file in its media library. The place is taken out of the pictures first.</p>, onValue: name => (name === 'report' ? { media: '' } : {}) as Values, onSubmit: v => save('reports', { action: 'send-media', id: labels.id(v.report), fileIds: unsent(reportOf(v)).ids(v.media), people: v.people }) } }],
      createLabel: 'Write field report', onCreate: () => undefined,
      form: { title: 'Write field report', submit: 'Submit report', flowNote: `Draft → Submitted → ${page.seatName(HEAD)} → Reviewed`, sections: [{ legend: 'Report', fields: fields() }], hint: () => <p className="fnote">{open.length ? 'Write no exact place of a heritage find here. Record finds on the Heritage Finds page.' : 'No mission is in the field or in debrief, so there is nothing to report on yet.'}</p>, onSubmit: v => save('reports', { ...v, action: 'create', missionId: missions.id(v.mission) }), onDraft: v => save('reports', { ...v, action: 'draft', missionId: missions.id(v.mission) }) },
      edit: { title: 'Edit report', submit: 'Save changes', sections: [{ legend: 'Report', fields: fields().map(f => f.name === 'mission' ? { ...f, options: missions.all } : f) }], values: r => ({ mission: missions.label(r.missionId), summary: text(r.content), findings: listOf(r.findings).join('\n'), incidents: text(r.incidents), lessons: lessonsOf(r).map(l => text(l.text)).join('\n'), files: '' }), onSave: (r, v) => save('reports', { ...v, action: 'update', id: r.id, missionId: missions.id(v.mission) }, 'Report saved') },
      canEdit: mine, onDelete: r => save('reports', { action: 'delete', id: r.id }, 'Draft deleted'), canDelete: r => status(r) !== 'Draft' ? 'Only a draft can be deleted.' : page.mayChange(r) || 'Only its author can delete a draft.',
      attachVideo: true, attachGpx: true,
      actions: [
        { label: 'Submit report', tone: 'primary', show: mine, run: r => save('reports', { action: 'update', send: 'Yes', id: r.id, missionId: r.missionId, summary: r.content, findings: listOf(r.findings).join('\n'), incidents: r.incidents, lessons: lessonsOf(r).map(l => text(l.text)).join('\n') }) },
        { label: 'Review', tone: 'primary', show: signs, ask: { title: 'Review report', submit: 'Mark as reviewed', fields: [{ name: 'reason', label: 'Review note', kind: 'textarea' }] }, run: act('approve', 'Report reviewed') },
        { label: 'Return', show: signs, ask: { title: 'Return report', submit: 'Return', fields: REASON }, run: act('return', 'Returned to the author') },
        { label: 'Send media to Marketing', show: r => status(r) === 'Reviewed' && unsent(r).all.length > 0, ask: { title: 'Send media to Marketing', submit: 'Send to Marketing', note: 'Marketing approves each file in its media library.', fields: r => sendFields(() => unsent(r).all) }, run: (r, v = {}) => save('reports', { action: 'send-media', id: r.id, fileIds: unsent(r).ids(v.media), people: v.people }) },
        { label: 'Act on a lesson', show: r => lessonsOf(r).some(l => !l.actedAt), ask: { title: 'Act on a lesson', submit: 'Save', fields: r => [{ name: 'lesson', label: 'Lesson', kind: 'select', options: choices(lessonsOf(r).filter(l => !l.actedAt), l => text(l.text)).all, required: true }, { name: 'what', label: 'What was changed?', kind: 'textarea', required: true }] }, run: (r, v = {}) => save('reports', { action: 'lesson', id: r.id, lessonId: choices(lessonsOf(r).filter(l => !l.actedAt), l => text(l.text)).id(v.lesson), what: v.what }) },
      ],
      ...page.extras<Rec>(),
      more: r => {
        const list: [string, unknown][] = [
          ['Summary', r.content], ...listOf(r.findings).map((f, i): [string, unknown] => [`Finding ${i + 1}`, f]), ['Incidents and near misses', r.incidents], ...lessonsOf(r).map((l): [string, unknown] => ['Lessons learned', `${text(l.text)}${l.actedAt ? ` · acted on ${dayText(l.actedAt)}: ${text(l.what)}` : ' · not acted on yet'}`]),
          ['Media sent to Marketing', listOf(r.sentFiles).length ? `${plural(listOf(r.sentFiles).length, 'file')} on ${dayText(r.sentAt)}` : 'Not yet'], ['Review note', r.reviewNote], ['Reviewed by', r.reviewedAt ? `${text(r.reviewedBy)} · ${stampText(r.reviewedAt)}` : ''],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, year, save, missions, missionOf, decides, person]);

  const rows = useMemo(() => [...data.reports].sort((a, b) => Number(b.status === 'Submitted') - Number(a.status === 'Submitted') || text(b.date).localeCompare(text(a.date))), [data.reports]);
  return <ProtoV2 label="Field reports and media"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
