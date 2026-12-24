'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { COURSE_TYPES, courseStage, day, HEAD, lengthText, num, sessionStage, staleMaterials, stepsOf, validText, type Rec } from '@/lib/training-rules';
import { REASON, text } from '../marketing/useMarketing';
import { CardsView, dayText, money, plural } from '../projects/shared';
import { courseForm, sessionForm } from './parts';
import { fileLine, HOME, useTraining } from './useTraining';

/* Training · Courses (14-Training--courses.html). */

const TONE: Record<string, Tone> = { Draft: 'nu', 'In approval': 'at', Published: 'ok', 'Needs update': 'at', Archived: 'nu' };
const FIELD: [string, string][] = [['name', 'Name'], ['category', 'Type'], ['hours', 'Length'], ['capacity', 'Capacity'], ['price', 'Fee'], ['validMonths', 'Certificate months'], ['prerequisites', 'Needs first'], ['syllabus', 'Outline'], ['passMark', 'Pass mark'], ['practicalSignoff', 'Practical sign-off'], ['checklist', 'Checklist'], ['practicalHours', 'Logbook hours'], ['audience', 'Who must take it'], ['duty', 'Duty'], ['ratio', 'Trainees per trainer']];

export default function CoursesV2() {
  const page = useTraining();
  const { data, today, year, save, courses } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (c: Rec) => courseStage(c, data.materials, today);
    const live = (c: Rec) => c.status === 'Published';
    const runsIn = (from: string, c?: Rec) => data.sessions.filter(s => (!c || s.courseId === c.id) && day(s.startDate).startsWith(from) && sessionStage(s, 0, today) === 'Completed').length;
    const rating = (c: Rec) => page.ratingOf(f => f.courseId === c.id);
    const mandatory = (c: Rec) => live(c) && page.rules.some(rule => rule.courseId === c.id);
    const materials = (c: Rec) => data.materials.filter(m => m.courseId === c.id).sort((a, b) => num(b.version) - num(a.version));
    const form = courseForm(page);
    const materialFields: FormField[] = [{ name: 'title', label: 'Title', required: true }, { name: 'files', label: 'File', kind: 'file' }, { name: 'link', label: 'Or a link (video, quiz)' }, { name: 'reviewBy', label: 'Check it again by', kind: 'date' }];
    const base = page.extras();
    const changed = (c: Rec) => { const next = c.pending as Rec | undefined; return next ? FIELD.filter(([key]) => String(next[key] ?? '') !== String(c[key] ?? '')).map(([key, label]) => `${label}: ${key === 'prerequisites' ? page.needText(next) : key === 'checklist' ? stepsOf(next).join(', ') || 'none' : text(next[key]) || 'none'}`).join(' · ') || 'No change' : ''; };
    const cell = {
      length: (c: Rec) => lengthText(c.hours), valid: (c: Rec) => validText(c.validMonths), who: (c: Rec) => [...new Set([text(c.audience), ...page.rules.filter(r => r.courseId === c.id).map(r => r.role)])].filter(name => name && name !== 'Nobody').join(', ') || 'Nobody',
    };
    return {
      title: 'Courses', purpose: 'Training · the course catalogue with what each course needs first, how long its certificate lasts, its fee and its materials', crumb: 'Courses', home: HOME, icon: 'book', titleFirst: true, onRefresh: page.reload,
      idOf: c => text(c.id), detailRef: c => text(c.code), detailTitle: c => text(c.name), statusOf: c => text(c.status), stageOf: stage, statusTone: TONE, dateOf: c => text(c.createdDate), searchText: c => `${text(c.name)} ${text(c.code)} ${text(c.category)} ${text(c.syllabus)}`,
      listTitle: 'Courses', emptyText: 'No course yet. Start with New course.',
      columns: [
        { key: 'name', label: 'Course' }, { key: 'code', label: 'Code', kind: 'ref' }, { key: 'category', label: 'Type' }, { key: 'length', label: 'Length', value: cell.length }, { key: 'valid', label: 'Certificate valid', value: cell.valid }, { key: 'price', label: 'Fee', kind: 'money', value: c => text(num(c.price)) },
        { key: 'runs', label: `Runs · ${year}`, kind: 'num', value: c => String(runsIn(year, c)) }, { key: 'rating', label: 'Rating', value: c => rating(c).text }, { key: 'status', label: 'Status', kind: 'status', value: stage, tone: c => TONE[stage(c)] },
      ],
      kpis: () => {
        const published = page.published;
        const must = data.courses.filter(mandatory);
        const [now, before] = [runsIn(year), runsIn(String(Number(year) - 1))];
        const all = page.ratingOf(() => true);
        const old = published.flatMap(c => staleMaterials(c.id, data.materials, today).map(m => ({ c, m })));
        const waiting = data.courses.filter(c => stage(c) === 'In approval');
        return [
          { label: 'Published courses', value: String(published.length), note: `${published.filter(c => num(c.validMonths)).length} with certificates`, tone: published.length ? 'in' : 'nu', icon: 'book' },
          { label: 'Mandatory courses', value: String(must.length), note: 'Auto-assigned by role', tone: must.length ? 'in' : 'nu', icon: 'shield', tab: 'Mandatory' },
          { label: `Sessions run · ${year}`, value: String(now), note: before ? `${now >= before ? '+' : '−'}${Math.abs(now - before)} vs ${Number(year) - 1}` : 'None the year before', tone: now ? 'ok' : 'nu', icon: 'cal' },
          { label: 'Average rating', value: all.text, note: all.n ? `${all.n} ${all.n === 1 ? 'reply' : 'replies'}` : 'No feedback yet', tone: !all.n ? 'nu' : all.mark >= 4 ? 'ok' : 'at', icon: 'star' },
          { label: 'Material out of date', value: String(old.length), note: old.length ? `${text(old[0].m.title)}, due ${dayText(old[0].m.reviewBy)}` : 'All materials are fresh', tone: old.length ? 'at' : 'ok', icon: 'file', tab: 'Needs update' },
          { label: 'In approval', value: String(waiting.length), note: waiting.length ? text(waiting[0].name) : 'Nothing waits', tone: waiting.length ? 'at' : 'ok', icon: 'check', tab: 'In approval' },
        ];
      },
      tabs: [...COURSE_TYPES.filter(type => type !== 'Online').map(type => ({ label: type, match: (c: Rec) => type === 'Mandatory' ? c.category === type || mandatory(c) : c.category === type })), { label: 'Needs update', match: c => stage(c) === 'Needs update' }, { label: 'In approval', match: c => stage(c) === 'In approval' }],
      filters: [{ key: 'type', label: 'Type', value: c => text(c.category), options: COURSE_TYPES }, { key: 'trainer', label: 'Trainer', value: c => data.trainers.filter(t => t.status !== 'Inactive' && Array.isArray(t.teaches) && t.teaches.includes(c.id)).map(t => text(t.name)) }],
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={c => ({ id: text(c.id), title: text(c.name), ref: text(c.code), status: stage(c), tone: TONE[stage(c)], lines: [['Type', text(c.category)], ['Length', cell.length(c)], ['Certificate valid', cell.valid(c)], ['Fee', money(num(c.price))], ['Rating', rating(c).text]] })} /> }],
      firstView: 'Cards', viewOrder: ['Cards', 'Table'],
      flow: ['Draft', 'Training Manager', 'Published'], flowStage: c => stage(c) === 'In approval' ? 'Training Manager' : c.status === 'Published' ? 'Published' : 'Draft',
      extraButtons: [{ label: 'Upload material', icon: 'upload', form: {
        title: 'Upload material', submit: 'Upload', sections: [{ legend: 'Material', fields: [{ name: 'course', label: 'Course', kind: 'select', options: data.courses.filter(c => c.status !== 'Archived').map(c => courses.label(c.id)), required: true }, ...materialFields] }],
        hint: () => <p className="fnote">A file with the same title becomes the next version. When the check date passes, the course shows Needs update.</p>, onSubmit: v => save('courses', { ...v, action: 'material', courseId: courses.id(v.course) }, 'Material saved'),
      } }],
      createLabel: 'New course', onCreate: () => undefined,
      form: { title: 'New course', submit: 'Send for approval', sections: form.sections, flowNote: 'Draft → Training Manager → Published', onSubmit: v => save('courses', { ...form.body(v), action: 'create' }), onDraft: v => save('courses', { ...form.body(v), action: 'create', draft: true }) },
      edit: { title: 'Change course', submit: 'Save changes', sections: courseForm(page, {}).sections, values: form.values, onSave: (c, v) => save('courses', { ...form.body(v), action: 'edit', id: c.id }, 'Course changed') },
      canEdit: c => c.status === 'Draft',
      actions: [
        { label: 'Publish', tone: 'primary', show: c => stage(c) === 'In approval' && page.decides(HEAD, c.askedBy), run: c => save('courses', { action: 'approve', id: c.id }, 'Course published') },
        { label: 'Return', show: c => stage(c) === 'In approval' && page.decides(HEAD, c.askedBy), ask: { title: 'Return course', submit: 'Return', fields: REASON }, run: (c, v) => save('courses', { action: 'return', id: c.id, ...v }, 'Course returned') },
        { label: 'Send for approval', tone: 'primary', show: c => c.status === 'Draft', run: c => save('courses', { action: 'submit', id: c.id }, 'Sent for approval') },
        { label: 'Schedule a session', tone: 'primary', show: c => live(c) && c.category !== 'Online' && !c.pending, ask: { title: 'Schedule a session', submit: 'Schedule session', fields: c => sessionForm(page, c).fields, initial: c => sessionForm(page, c).initial }, run: (c, v = {}) => save('sessions', { ...sessionForm(page, c).body(v), action: 'create' }) },
        { label: 'New version', show: c => live(c) && !c.pending, ask: { title: 'New version', submit: 'Send for approval', note: 'The published version stays in use until the new one is approved.', fields: c => courseForm(page, c).fields, initial: form.values }, run: (c, v = {}) => save('courses', { ...form.body(v), action: 'version', id: c.id }, 'New version sent for approval') },
        { label: 'Add material', show: c => c.status !== 'Archived', ask: { title: 'Add material', submit: 'Upload', fields: materialFields }, run: (c, v) => save('courses', { ...v, action: 'material', courseId: c.id }, 'Material saved') },
        { label: 'Archive', tone: 'danger', show: c => ['Published', 'Draft'].includes(text(c.status)), ask: { title: 'Archive course', submit: 'Archive', note: 'People who asked or wait for it are told, and nobody can be enrolled any more. Certificates stay valid.', fields: [] }, run: c => save('courses', { action: 'archive', id: c.id }, 'Course archived') },
        { label: 'Bring back', show: c => c.status === 'Archived', run: c => save('courses', { action: 'restore', id: c.id }, 'Back to draft') },
      ],
      ...base,
      documents: c => page.filesOf(c.id, ...materials(c).map(m => m.id)).map(file => { const m = materials(c).find(item => item.id === file.recordId); return { ...fileLine(file), ...(m ? { name: `${text(m.title)} v${num(m.version)} · ${text(file.name)}` } : {}) }; }),
      more: c => [
        ['Needs first', page.needText(c)], ['Materials', materials(c).map(m => `${text(m.title)} v${num(m.version)}${day(m.reviewBy) ? ` (check by ${dayText(m.reviewBy)})` : ''}${m.url ? ` · ${text(m.url)}` : ''}`).join(' · ') || 'None yet'], ['Who must take it', cell.who(c)],
        ['Pass mark', num(c.passMark) ? `${num(c.passMark)}%${num(c.practicalSignoff) ? ' · practical sign-off' : ''}` : stepsOf(c).length ? 'Every step of the checklist' : 'No test'], ...(stepsOf(c).length ? [['Practical checklist', stepsOf(c).map((step, i) => `${i + 1}. ${step}`).join(' · ')] as [string, string]] : []), ...(num(c.practicalHours) ? [['Logbook', `${num(c.practicalHours)} hours to sign`] as [string, string]] : []), ...(text(c.duty) ? [['Duty the certificate allows', text(c.duty)] as [string, string]] : []),
        ...(num(c.ratio) ? [['Trainees per trainer', String(num(c.ratio))] as [string, string]] : []), ['Version', String(num(c.version) || 1)], ['Outline', text(c.syllabus) || '—'],
        ...(c.pending ? [['New version waits', changed(c)] as [string, string]] : []), ...(stage(c) === 'In approval' ? [['Waiting for', `the ${page.seatName(HEAD)}`] as [string, string]] : []), ...(text(c.returned) ? [['Sent back', text(c.returned)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, save, courses]);

  return <ProtoV2 label="Courses"><PageV2 config={config} rows={data.courses} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
