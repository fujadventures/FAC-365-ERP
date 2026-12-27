'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { USERS } from '@/data/users';
import { apiJson } from '@/lib/api-client';
import { parseProjectJson } from '@/lib/project-workspace';
import { isWorkReportAdmin, missingSubmissionFields } from '@/lib/work-reports';
import { PERIOD_WORD, type PeriodWork, type ReportStage, type ReportWords } from '@/lib/workspace-rules';
import type { WorkReportAttachment, WorkReportPeriodType, WorkReportStatus } from '@/types/work-reports';
import { dayText, goto, plural, stampText, todayIso, type Rec, type Values } from '../projects/shared';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · My Work Reports (02-My-workspace--work-reports.html). The workflow stays on /api/work-reports; the page fills in what the registers know. */

interface Report {
  id: string; ref: string; type: WorkReportPeriodType; key: string; label: string; from: string; to: string; stage: ReportStage; status: WorkReportStatus; done: number; filled: number; hours: number | null; reviewer: string;
  sent: string; onTime: boolean | null; reason: string; updated: string; words: ReportWords; files: { name: string; size: number }[]; history: { title: string; by: string; at: string }[];
}
interface Period { type: WorkReportPeriodType; key: string; label: string; from: string; to: string; last: boolean; deadline: string; done: number; hours: number | null; fill: PeriodWork['fill'] }
const EMPTY = {
  today: todayIso(), year: todayIso().slice(0, 4), reports: [] as Report[], periods: [] as Period[], reviews: 0, reviewer: false, needs: { planned: false, file: false },
  week: { stage: '' as ReportStage | '', done: 0, deadline: '' }, month: { done: 0, hours: null as number | null }, onTime: null as { on: number; of: number } | null,
};
const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'in', 'Manager review': 'at', Approved: 'ok', Returned: 'cr', Rejected: 'cr' };
const WORDS: FormSection[] = [
  { legend: 'Filled from my tasks', fields: [
    { name: 'responsibilities', label: 'Tasks finished', kind: 'textarea', required: true, wide: true }, { name: 'activities', label: 'Work in progress', kind: 'textarea', required: true, wide: true },
    { name: 'pending', label: 'Late or waiting', kind: 'textarea', required: true, wide: true }, { name: 'planned', label: 'Planned next', kind: 'textarea', wide: true },
  ] },
  { legend: 'My notes', fields: [
    { name: 'achievements', label: 'Results', kind: 'textarea', required: true, wide: true }, { name: 'challenges', label: 'Problems', kind: 'textarea', wide: true }, { name: 'support', label: 'Support needed', kind: 'textarea', wide: true }, { name: 'remarks', label: 'Remarks', kind: 'textarea', wide: true },
  ] },
];
const KEYS = ['responsibilities', 'activities', 'achievements', 'pending', 'planned', 'challenges', 'support', 'remarks'] as const;
const wordsOf = (v: Values) => Object.fromEntries(KEYS.map(key => [key, v[key] ?? ''])) as unknown as ReportWords;
const hoursText = (hours: number | null) => hours === null ? '—' : String(hours);
const LEGACY = '/my-work-reports?legacy=1';

/** The file window gives { name, size, data }; the reports keep the type as well. */
const filesOf = (value: string | undefined): WorkReportAttachment[] => parseProjectJson<{ name: string; size: number; data: string }[]>(value, []).map(file => ({ ...file, type: /^data:([^;,]*)/.exec(file.data)?.[1] || '' }));

export default function WorkReportsV2() {
  const page = useWorkspace('reports', EMPTY);
  const { currentUser, addNotification } = useERP();
  const { data, send, reload } = page;

  const config = useMemo<PageConfig<Report>>(() => {
    const { periods, needs, week, month, onTime, year } = data;
    const url = (r: Pick<Report, 'id'>) => '/api/work-reports/' + encodeURIComponent(r.id);
    const option = (p: Period) => `${PERIOD_WORD[p.type]} · ${p.label}`;
    const chosen = (v: Values) => periods.find(p => option(p) === v.period);
    const editable = (r: Report) => r.stage === 'Draft' || r.stage === 'Returned';
    const missing = (words: ReportWords, files: unknown[]) => missingSubmissionFields({ ...words, attachments: files as WorkReportAttachment[] }, { requirePlanned: needs.planned, requireAttachments: needs.file });
    const submit = async (r: Pick<Report, 'id' | 'ref' | 'label'>, again = false) => {
      const result = await send(url(r) + '/actions', 'POST', { action: again ? 'resubmit' : 'submit' }, 'Sent to Administration');
      if (!result.error) for (const user of USERS.filter(u => isWorkReportAdmin(u) && u.username !== currentUser?.username)) {
        addNotification({ message: `${currentUser?.name} submitted a work report (${r.ref} — ${r.label}) for review.`, user: user.username, read: false, date: new Date().toISOString(), requestId: r.id });
      }
      return result;
    };
    const create = async (v: Values, send_: boolean) => {
      const period = chosen(v);
      if (!period) return { error: 'Choose the period.' };
      const attachments = filesOf(v.files);
      if (attachments.some(file => file.size > 1024 * 1024)) return { error: 'Each file must be up to 1 MB.' };
      const words = wordsOf(v);
      if (send_ && missing(words, attachments).length) return { error: needs.file && !attachments.length ? 'Attach a supporting file before you send the report.' : 'Fill in the sections marked as required before you send the report.' };
      const saved = await send('/api/work-reports', 'POST', { periodType: period.type, periodKey: period.key, periodLabel: period.label, periodStart: period.from, periodEnd: period.to, ...words, attachments }, 'Draft saved');
      if (saved.error || !send_) return saved;
      const report = (saved.data as { report?: { id: string; reportNo: string; periodLabel: string } } | undefined)?.report;
      const sent = report ? await submit({ id: report.id, ref: report.reportNo, label: report.periodLabel }) : { error: 'Saved as a draft. Open it to send it.' };
      // The draft exists now: the window closes, so a second try cannot make a second draft.
      return sent.error ? { message: 'Saved as a draft. Open it to send it.' } : sent;
    };
    const withFiles = async (r: Report, more: WorkReportAttachment[]) => {
      if (more.some(file => file.size > 1024 * 1024)) return { error: 'Each file must be up to 1 MB.' };
      const now = await apiJson<{ attachments?: WorkReportAttachment[] }>(url(r));
      return send(url(r), 'PUT', { attachments: [...(now.attachments || []), ...more] }, 'Files added');
    };
    const downloadFiles = async (r: Report) => {
      const now = await apiJson<{ attachments?: WorkReportAttachment[] }>(url(r));
      const kept = (now.attachments || []).filter(file => file.data);
      for (const file of kept) { const link = document.createElement('a'); link.href = file.data!; link.download = file.name; link.click(); }
      return kept.length ? {} : { error: 'Only the names of these files were kept.' };
    };
    const first = periods.find(p => p.type === 'weekly') ?? periods[0];
    const preset = (p?: Period): Values => p ? { period: option(p), ...p.fill } : {};
    const all = data.reports.reduce((sum, r) => ({ done: sum.done + r.done, filled: sum.filled + r.filled }), { done: 0, filled: 0 });
    const returned = data.reports.filter(r => r.stage === 'Returned').length;
    const hint = (v: Values) => { const p = chosen(v); return p ? <p className="rnote"><span>{`${plural(p.done, 'task')} finished in this period. Send it by ${dayText(p.deadline)}.`}</span></p> : null; };
    return {
      title: 'My Work Reports', purpose: 'My workspace · weekly and monthly reports, filled in from the tasks I finished so I only add notes', crumb: 'My Work Reports', home: HOME, icon: 'file', onRefresh: reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => `${PERIOD_WORD[r.type]} report`, statusOf: r => r.stage, statusTone: TONE, dateOf: r => r.to, searchText: r => [r.ref, r.label, PERIOD_WORD[r.type], r.reviewer, r.stage, ...Object.values(r.words)].join(' '),
      listTitle: 'Reports', emptyText: 'No report yet. Start one: your finished tasks are filled in for you.',
      columns: [
        { key: 'ref', label: 'Report', kind: 'ref' }, { key: 'label', label: 'Period' }, { key: 'done', label: 'Tasks done', kind: 'num', value: r => String(r.done) }, { key: 'hours', label: 'Hours', kind: 'num', value: r => hoursText(r.hours) },
        { key: 'filled', label: 'Filled from tasks', value: r => r.done ? `${r.filled} of ${r.done}` : '—' }, { key: 'reviewer', label: 'Reviewer' }, { key: 'stage', label: 'Status', kind: 'status' },
      ],
      kpis: () => [
        { label: 'This week', value: week.stage || 'Not started', note: week.stage ? plural(week.done, 'finished task') : `Send by ${dayText(week.deadline)}`, tone: week.stage ? TONE[week.stage] : 'at', icon: 'cal' },
        { label: `On time · ${year}`, value: onTime ? `${Math.round(onTime.on / onTime.of * 100)}%` : '—', note: onTime ? `${onTime.on} of ${onTime.of} reports` : 'No report sent yet', tone: !onTime ? 'nu' : onTime.on === onTime.of ? 'ok' : 'at', icon: 'clock' },
        { label: 'Returned', value: String(returned), note: returned ? 'Correct and send again' : 'None', tone: returned ? 'cr' : 'ok', icon: 'undo', tab: 'Returned' },
        { label: 'Hours this month', value: hoursText(month.hours), note: month.hours === null ? 'No approved timesheet' : 'From approved timesheets', tone: month.hours === null ? 'nu' : 'in', icon: 'clock' },
        { label: 'Tasks done this month', value: String(month.done), note: 'From all departments', tone: 'ok', icon: 'check' },
        { label: 'Filled automatically', value: all.done ? `${Math.round(all.filled / all.done * 100)}%` : '—', note: all.done ? 'Finished tasks in my reports' : 'No finished task yet', tone: all.done ? 'ok' : 'nu', icon: 'star' },
      ],
      notes: data.reviews ? [{ text: `Reports of other people waiting for your review: ${data.reviews}`, tone: 'at' as const }] : [],
      tabs: ['Draft', 'Submitted', 'Manager review', 'Approved', 'Returned'].map(label => ({ label, match: (r: Report) => r.stage === label })),
      filters: [{ key: 'type', label: 'Period', value: r => PERIOD_WORD[r.type] }],
      flow: ['Draft', 'Submitted', 'Manager review', 'Approved'], flowStage: r => r.stage === 'Returned' ? 'Draft' : r.stage,
      extraButtons: data.reviewer ? [{ label: 'Review reports', icon: 'inbox', run: () => goto(LEGACY) }] : [],
      createLabel: 'New work report', onCreate: () => undefined, createPreset: preset(first),
      form: {
        title: 'New work report', submit: 'Send', flowNote: 'Administration checks it first, then your manager approves it.', hint,
        sections: [{ legend: 'Period', fields: [{ name: 'period', label: 'Period', kind: 'select', options: periods.map(option), required: true, wide: true }] }, ...WORDS, { legend: 'Files', fields: [{ name: 'files', label: 'Files (up to 1 MB each)', kind: 'file', wide: true }] }],
        onValue: (name, v) => name === 'period' ? { ...chosen(v)?.fill } : {},
        onSubmit: v => create(v, true), onDraft: v => create(v, false),
      },
      edit: { title: 'Edit report', submit: 'Save changes', sections: WORDS, values: r => ({ ...r.words }), onSave: (r, v) => send(url(r), 'PUT', wordsOf(v) as unknown as Rec, 'Report saved') },
      canEdit: editable, onDelete: r => send(url(r), 'DELETE', {}, 'Draft deleted'), canDelete: r => r.stage === 'Draft' ? true : 'Only a draft can be deleted.',
      actions: [
        { label: 'Send', tone: 'primary', show: editable, run: r => {
          if (missing(r.words, r.files).length) return { error: needs.file && !r.files.length ? 'Attach a supporting file before you send the report.' : 'Fill in the sections marked as required before you send the report.' };
          return submit(r, r.stage === 'Returned');
        } },
        { label: 'Download the files', show: r => r.files.length > 0, run: downloadFiles },
      ],
      documents: r => r.files.map(file => ({ name: file.name, meta: `${Math.max(1, Math.round(file.size / 1024))} KB` })),
      onAttach: (r, files) => editable(r) ? withFiles(r, filesOf(files)) : { error: 'Files can be added to a draft or a returned report only.' },
      history: r => r.history.map(h => ({ title: h.title, meta: `${h.by} · ${stampText(h.at)}` })),
      more: r => ([
        ['Kind', PERIOD_WORD[r.type]], ['Sent', r.sent ? stampText(r.sent) : ''], ['On time', r.onTime === null ? '' : r.onTime ? 'Yes' : 'No'], ['Why it came back', r.reason],
        ...WORDS.flatMap(section => section.fields).map(field => [field.label, r.words[field.name as keyof ReportWords]]),
      ] as [string, string][]).filter(([, value]) => !!value),
    };
  }, [data, send, reload, currentUser, addNotification]);

  return <ProtoV2 label="My Work Reports"><PageV2 config={config} rows={data.reports} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
