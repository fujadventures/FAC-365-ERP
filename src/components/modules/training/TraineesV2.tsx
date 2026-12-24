'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { ageOn, certStage, childMissing, day, FITNESS, hoursOf, isChild, learnedOn, list, missingFor, num, OPEN_ENROLMENT, type Rec } from '@/lib/training-rules';
import { downloadReportTable } from '@/lib/report-export';
import { percent, text } from '../marketing/useMarketing';
import { useAsk } from '../events/useEvents';
import { CardsView, dayText, plural, sum, type Saved } from '../projects/shared';
import { studentsField } from './classParts';
import { classField, classId, GUEST_FIELDS, GUEST_NOTE, maybePayFields } from './parts';
import { fileLine, HOME, useTraining } from './useTraining';

/* Training · Trainees (14-Training--trainees.html): every employee and every outside trainee with their learning record. */

const TONE: Record<string, Tone> = { 'Up to date': 'ok', 'Expiring soon': 'at', 'Missing mandatory': 'cr', Inactive: 'nu' };
interface Trainee { id: string; name: string; kind: 'Staff' | 'Outside'; group: string; raw: Rec; done: Rec[]; hours: number; valid: Rec[]; next?: Rec; missing: string[]; status: string }

export default function TraineesV2() {
  const page = useTraining();
  const { data, today, year, save, courses } = page;
  const { ask, node } = useAsk();

  const rows = useMemo<Trainee[]>(() => {
    const build = (raw: Rec, kind: Trainee['kind'], group: string): Trainee => {
      const id = text(raw.id);
      const own = data.enrollments.filter(e => e.studentId === id);
      const certs = data.certificates.filter(c => c.studentId === id);
      const next = certs.filter(c => day(c.expiryDate) && ['Valid', 'Expiring soon', 'Expired'].includes(certStage(c, today, data.settings.remindDays))).sort((a, b) => text(a.expiryDate).localeCompare(text(b.expiryDate)))[0];
      const missing = kind === 'Staff' ? missingFor(raw, page.rules, data.groups, data, today).map(rule => text(page.course(rule.courseId)?.name)) : [];
      return {
        id, name: text(raw.name), kind, group, raw, done: own.filter(e => e.status === 'Passed'), hours: Math.round(sum(own.filter(e => learnedOn(e, data.sessions).startsWith(year)), e => hoursOf(e, data)) * 10) / 10, valid: page.goodCerts(id), next, missing,
        status: raw.status === 'Inactive' ? 'Inactive' : missing.length ? 'Missing mandatory' : next && ['Expiring soon', 'Expired'].includes(certStage(next, today, data.settings.remindDays)) ? 'Expiring soon' : 'Up to date',
      };
    };
    return [...data.staffList.map(p => build(p, 'Staff', text(p.dept) || '—')), ...data.trainees.map(p => build(p, 'Outside', text(p.company) || 'Private'))];
  }, [page, data, today, year]);

  const config = useMemo<PageConfig<Trainee>>(() => {
    const planned = (t: Trainee) => data.enrollments.filter(e => e.studentId === t.id && OPEN_ENROLMENT.includes(text(e.status)));
    const lines = (t: Trainee) => data.enrollments.filter(e => e.studentId === t.id && ['Enrolled', 'Passed', 'Failed'].includes(text(e.status))).map(e => {
      const cert = data.certificates.find(c => c.enrollmentId === e.id);
      return [text(e.courseName), text(e.batchName) || 'Online', dayText(learnedOn(e, data.sessions)), text(e.status), hoursOf(e, data), text(cert?.number) || '—', cert ? dayText(cert.expiryDate) : '—'];
    });
    const transcript = async (t: Trainee): Promise<Saved> => {
      const outside = data.certificates.filter(c => c.studentId === t.id && c.type === 'Outside').map(c => [text(c.courseName), text(c.signedBy), dayText(c.issueDate), 'Outside certificate', '—', text(c.number), dayText(c.expiryDate)]);
      const table = [...lines(t), ...outside];
      if (!table.length) return { error: `${t.name} has no course yet.` };
      try {
        await downloadReportTable({ title: `Transcript · ${t.name}`, subtitle: `${t.group} · ${dayText(today)}`, orientation: 'landscape', headers: ['Course', 'Class', 'Date', 'Result', 'Hours', 'Certificate', 'Valid until'], rows: table }, 'pdf', 'Training');
        return { message: 'Transcript downloaded' };
      } catch { return { error: 'The transcript could not be created. Please try again.' }; }
    };
    const labels = new Map(rows.map((t, i) => [`${t.name} · ${t.group}${rows.findIndex(other => other.name === t.name && other.group === t.group) === i ? '' : ` (${day(t.raw.birthDate) || t.id.slice(-6)})`}`, t]));
    const child = (t: Trainee) => isChild(t.raw, today);
    /** A child still needs a guardian, and a signed form for each course that is booked. */
    const papers = (t: Trainee) => child(t) ? [...new Set([...childMissing(t.raw, undefined, today), ...planned(t).flatMap(e => childMissing(t.raw, e, today).map(name => name === 'consent form' ? `consent form for ${text(e.courseName)}` : name))])] : [];
    const enrolFields = (t: Trainee): FormField[] => [
      { name: 'course', label: 'Course', kind: 'select', options: page.published.map(c => courses.label(c.id)), required: true }, classField(page, v => courses.id(v.course), t.kind === 'Outside'),
      ...(t.kind === 'Outside' ? maybePayFields(today) : []), ...(child(t) ? [{ name: 'consent', label: 'Signed consent form', kind: 'file' } as FormField] : []), { name: 'reason', label: 'Reason', kind: 'textarea', required: t.kind === 'Staff' },
    ];
    const base = page.extras();
    const asRec = (t: Trainee) => ({ id: t.id });
    return {
      title: 'Trainees', purpose: 'Training · every trainee, staff and outside, with their full learning record, hours and certificates', crumb: 'Trainees', home: HOME, icon: 'user', titleFirst: true, onRefresh: page.reload,
      idOf: t => t.id, detailRef: t => `${t.kind} · ${t.group}`, detailTitle: t => t.name, statusOf: t => t.status, statusTone: TONE, dateOf: () => undefined, searchText: t => `${t.name} ${t.group} ${text(t.raw.email)} ${text(t.raw.mobile)} ${t.id}`,
      listTitle: 'Trainees', emptyText: 'No trainee yet.',
      columns: [
        { key: 'name', label: 'Trainee', kind: 'person' }, { key: 'kind', label: 'Kind' }, { key: 'group', label: 'Department / company' }, { key: 'done', label: 'Courses done', kind: 'num', value: t => String(t.done.length) }, { key: 'hours', label: `Hours · ${year}`, kind: 'num', value: t => String(t.hours) },
        { key: 'valid', label: 'Valid certificates', kind: 'num', value: t => String(t.valid.length) }, { key: 'next', label: 'Next expiry', value: t => t.next ? `${text(t.next.courseName)} · ${dayText(t.next.expiryDate)}` : t.missing.length ? `${t.missing[0]} · missing` : '—' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const active = rows.filter(t => t.status !== 'Inactive');
        const out = active.filter(t => t.kind === 'Outside');
        const hours = Math.round(sum(rows, t => t.hours));
        const learners = rows.filter(t => t.hours).length;
        const short = active.filter(t => t.missing.length);
        const ending = data.certificates.filter(c => certStage(c, today, data.settings.remindDays) === 'Expiring soon');
        const again = ending.filter(c => data.enrollments.some(e => e.studentId === c.studentId && e.courseId === c.courseId && OPEN_ENROLMENT.includes(text(e.status))));
        const companies = new Set(out.map(t => text(t.raw.company)).filter(Boolean));
        const learned = out.filter(t => t.done.length);
        const back = learned.filter(t => data.enrollments.filter(e => e.studentId === t.id && !['Cancelled', 'Rejected'].includes(text(e.status))).length > 1).length;
        return [
          { label: 'Trainees', value: String(active.length), note: `${active.length - out.length} staff · ${out.length} outside`, tone: 'in', icon: 'users' },
          { label: `Training hours · ${year}`, value: hours.toLocaleString('en-US'), note: learners ? `${Math.round(hours / learners)} h per person` : 'No class attended yet', tone: hours ? 'ok' : 'nu', icon: 'clock' },
          { label: 'Missing mandatory', value: String(short.length), note: short.length ? short.slice(0, 2).map(t => t.name.split(' ')[0]).join(', ') : page.rules.length ? 'Everybody is covered' : 'No role rule yet', tone: short.length ? 'cr' : 'ok', icon: 'alert', tab: 'Missing mandatory' },
          { label: `Expiring in ${data.settings.remindDays} days`, value: String(ending.length), note: ending.length ? `${again.length} already enrolled` : 'Nothing ends soon', tone: ending.length ? 'at' : 'ok', icon: 'cal', tab: 'Expiring soon' },
          { label: 'Outside companies', value: String(companies.size), note: [...companies].slice(0, 2).join(', ') || 'None yet', tone: companies.size ? 'in' : 'nu', icon: 'bank', tab: 'Outside' },
          { label: 'Repeat outside trainees', value: percent(back, learned.length), note: learned.length ? 'Came back for a 2nd course' : 'Nobody finished yet', tone: back ? 'ok' : 'nu', icon: 'refresh' },
        ];
      },
      tabs: [{ label: 'Staff', match: t => t.kind === 'Staff' }, { label: 'Outside', match: t => t.kind === 'Outside' }, { label: 'Expiring soon', match: t => t.status === 'Expiring soon' }, { label: 'Missing mandatory', match: t => t.missing.length > 0 && t.status !== 'Inactive' }],
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={t => ({ id: t.id, title: t.name, ref: `${t.kind} · ${t.group}`, status: t.status, tone: TONE[t.status], lines: [['Courses done', String(t.done.length)], [`Hours · ${year}`, String(t.hours)], ['Valid certificates', String(t.valid.length)], ['Next expiry', t.next ? `${text(t.next.courseName)} · ${dayText(t.next.expiryDate)}` : '—']] })} /> }],
      filters: [{ key: 'dept', label: 'Department', value: t => t.kind === 'Staff' ? t.group : [], options: [...new Set(rows.filter(t => t.kind === 'Staff').map(t => t.group))].sort() }, { key: 'company', label: 'Company', value: t => t.kind === 'Outside' ? t.group : [], options: [...new Set(rows.filter(t => t.kind === 'Outside').map(t => t.group))].sort() },
        { key: 'age', label: 'Age', value: t => t.kind === 'Staff' ? [] : child(t) ? papers(t).length ? ['Under 18', 'Under 18, papers missing'] : 'Under 18' : 'Adult', options: ['Adult', 'Under 18', 'Under 18, papers missing'] }],
      extraButtons: [{ label: 'Import from Excel', icon: 'upload', run: () => ask({ title: 'Import students', submit: 'Import', note: 'All rows are saved, or none. A student who is here already is not added twice.', fields: [{ name: 'school', label: 'School or company' }, studentsField(today)], onSave: v => save('trainees', { action: 'import', school: v.school, rows: list(v.rows) }) }) }, { label: 'Download transcript', icon: 'download', form: { title: 'Download transcript', submit: 'Download', sections: [{ legend: 'Transcript', fields: [{ name: 'who', label: 'Trainee', kind: 'select', options: [...labels.keys()].sort(), required: true }] }], onSubmit: v => { const t = labels.get(v.who); return t ? transcript(t) : { error: 'Choose the trainee.' }; } } }],
      createLabel: 'Add outside trainee', onCreate: () => undefined,
      form: { title: 'Add outside trainee', submit: 'Add trainee', sections: [{ legend: 'Outside trainee', fields: GUEST_FIELDS }], hint: () => <p className="fnote">Only for people outside the centre. Employees come from HR by themselves. {GUEST_NOTE}</p>, onSubmit: v => save('trainees', { ...v, action: 'create' }, 'Trainee added') },
      edit: { title: 'Change trainee', submit: 'Save changes', values: t => Object.fromEntries(GUEST_FIELDS.map(f => [f.name, text(t.raw[f.name])])), onSave: (t, v) => save('trainees', { ...v, action: 'edit', id: t.id }, 'Trainee changed') },
      canEdit: t => t.kind === 'Outside',
      downloadRow: transcript,
      actions: [
        { label: 'Enrol', tone: 'primary', show: t => t.status !== 'Inactive', ask: { title: 'Enrol', submit: 'Enrol', note: 'Staff go through their approvals. An outside trainee gets an invoice when the course has a fee.', fields: enrolFields }, run: (t, v = {}) => save('enrolments', { ...v, action: t.kind === 'Outside' ? 'outside' : 'nominate', studentId: t.id, courseId: courses.id(v.course), sessionId: classId(page, v) }) },
        { label: 'Download transcript', run: transcript },
        { label: 'Swim test or medical form', show: t => t.status !== 'Inactive', ask: { title: 'Swim test or medical form', submit: 'Save', note: 'Courses that need it first open up as soon as it is passed.', initial: () => ({ date: today, passed: 'Yes' }), fields: [
          { name: 'type', label: 'Type', kind: 'select', options: FITNESS, required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'passed', label: 'Passed', kind: 'select', options: ['Yes', 'No'], required: true }, { name: 'validUntil', label: 'Last valid day', kind: 'date' }, { name: 'note', label: 'Note', kind: 'textarea' }, { name: 'files', label: 'Paper', kind: 'file' },
        ] }, run: (t, v) => save('trainees', { ...v, action: 'fitness', studentId: t.id }) },
        { label: 'Mark inactive', tone: 'danger', show: t => t.kind === 'Outside' && t.status !== 'Inactive', run: t => save('trainees', { action: 'inactive', id: t.id }, 'Marked inactive') },
        { label: 'Mark active', show: t => t.status === 'Inactive', run: t => save('trainees', { action: 'active', id: t.id }, 'Marked active') },
      ],
      documents: t => page.filesOf(t.id, ...data.enrollments.filter(e => e.studentId === t.id && e.consentFile).map(e => e.consentFile), ...data.fitness.filter(f => f.studentId === t.id).map(f => f.id), ...data.certificates.filter(c => c.studentId === t.id).map(c => c.id)).map(fileLine),
      history: t => [t.id, ...data.enrollments.filter(e => e.studentId === t.id).map(e => text(e.id))].flatMap(id => base.history({ id })),
      comments: t => base.comments(asRec(t)), onComment: (t, words) => base.onComment(asRec(t), words), onAttach: (t, files) => base.onAttach(asRec(t), files),
      more: t => [
        ['Learning record', t.done.length ? `${plural(t.done.length, 'course')} · ${t.done.map(e => text(e.courseName)).join(', ')}` : 'No course finished yet'],
        ['Next planned', planned(t).map(e => `${text(e.courseName)}${text(e.batchName) ? ` ${text(e.batchName)}` : ''} · ${text(e.status)}`).join(' · ') || 'Nothing planned'], ...(t.missing.length ? [['Missing', t.missing.join(', ')] as [string, string]] : []),
        ['Certificates', data.certificates.filter(c => c.studentId === t.id && !['Renewed', 'Revoked'].includes(text(c.status))).map(c => `${text(c.courseName)} ${text(c.number)} (${certStage(c, today, data.settings.remindDays)}${day(c.expiryDate) ? `, ${dayText(c.expiryDate)}` : ''})`).join(' · ') || 'None'],
        ...data.fitness.filter(f => f.studentId === t.id).slice(-4).map((f): [string, string] => [text(f.type), `${text(f.result)} · ${dayText(f.date)}${day(f.validUntil) ? ` · valid until ${dayText(f.validUntil)}` : ''}`]),
        ...(t.kind === 'Outside' ? [['Emirates ID', text(t.raw.idNumber) || '—'], ...(day(t.raw.birthDate) ? [['Date of birth', `${dayText(t.raw.birthDate)} · ${ageOn(t.raw.birthDate, today)} years`]] : []), ...(child(t) ? [['Guardian', [text(t.raw.guardian), text(t.raw.guardianPhone)].filter(Boolean).join(' · ') || '—'], ['Papers', papers(t).length ? `Missing: ${papers(t).join(', ')}` : 'Complete']] : []), ['Mobile', text(t.raw.mobile) || '—'], ['Email', text(t.raw.email) || '—'], ['Nationality', text(t.raw.nationality) || '—'], ['Emergency contact', text(t.raw.emergencyContact) || '—']] as [string, string][] : [['Role', text(t.raw.role) || '—'], ['Manager', text(t.raw.manager) || '—'], ['Joined', dayText(t.raw.joinDate) || '—']] as [string, string][]),
      ],
    };
  }, [page, rows, data, today, year, save, courses, ask]);

  return <ProtoV2 label="Trainees"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
