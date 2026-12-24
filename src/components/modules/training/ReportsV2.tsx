'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, IMPACT_DAYS, learnedOn, num, REPORTS, SCHEDULES, type Rec } from '@/lib/training-rules';
import { reportCount, trainingReport } from '@/lib/training-reports';
import { downloadReportTable } from '@/lib/report-export';
import { percent, text } from '../marketing/useMarketing';
import { Bars, CardsView, dayText, Facts, Panel, plural, stampText, type Saved } from '../projects/shared';
import { HOME, useTraining } from './useTraining';

/* Training · Reports & Evaluation (14-Training--reports.html). Reports are built from live records when they are downloaded. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'in' };
const FORMATS = ['PDF', 'Excel'];
interface Row { id: string; name: string; group: string; about: string; report: string; format: string; own: boolean; raw: Rec }

export default function ReportsV2() {
  const page = useTraining();
  const { data, today, year, month, save } = page;
  const rows = useMemo<Row[]>(() => {
    const kept = (id: string) => data.reports.find(r => r.id === id) || {};
    return [...REPORTS.map((r): Row => ({ id: r.id, name: r.id, group: r.group, about: r.about, report: r.id, format: text(kept(r.id).format) || r.format, own: false, raw: kept(r.id) })),
      ...data.reports.filter(r => !REPORTS.some(x => x.id === r.id)).map((r): Row => { const base = REPORTS.find(x => x.id === r.report); return { id: text(r.id), name: text(r.name), group: base?.group || '', about: base?.about || '', report: text(r.report), format: text(r.format) || base?.format || 'PDF', own: true, raw: r }; })];
  }, [data.reports]);

  const config = useMemo<PageConfig<Row>>(() => {
    const plan = (r: Row) => text(r.raw.schedule) || SCHEDULES[0];
    const stage = (r: Row) => plan(r) === SCHEDULES[0] ? 'Ready' : 'Scheduled';
    const source = data as unknown as Rec;
    const download = async (r: Row, format = r.format): Promise<Saved> => {
      const table = trainingReport(r.report, source);
      if (!table.rows.length) return { error: `There is nothing to report yet for ${r.name}.` };
      try {
        await downloadReportTable({ title: r.name, subtitle: `Training · ${dayText(today)}`, orientation: 'landscape', ...table }, format === 'PDF' ? 'pdf' : 'xlsx', 'Training');
        return { message: 'Report downloaded' };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const owners = [...new Set(Object.values(data.names))].sort();
    const planFields: FormField[] = [{ name: 'owner', label: 'Owner (gets it by email)', kind: 'select', options: owners, required: true }, { name: 'schedule', label: 'Schedule', kind: 'select', options: SCHEDULES, required: true }, { name: 'format', label: 'Format', kind: 'select', options: FORMATS, required: true }];
    const finished = data.enrollments.filter(e => ['Passed', 'Failed'].includes(text(e.status)) && (day(e.finishedAt) || day(e.passedAt) || learnedOn(e, data.sessions)).startsWith(year));
    const passed = finished.filter(e => e.status === 'Passed').length;
    const answers = data.impact.filter(i => day(i.date).startsWith(year));
    const replies = data.feedback.filter(f => day(f.date).startsWith(year));
    const over = data.enrollments.filter(e => ['Enrolled', 'Passed', 'Failed'].includes(text(e.status)) && data.sessions.some(s => s.id === e.batchId && s.status !== 'Cancelled' && (s.status === 'Completed' || day(s.endDate || s.startDate) < today) && day(s.startDate).startsWith(year))).length;
    return {
      title: 'Reports & Evaluation', purpose: 'Training · reports plus four checks on every course: did they like it, did they learn, do they use it, did results change', crumb: 'Reports & Evaluation', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.group, detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.name} ${r.about} ${r.group}`, listTitle: 'Reports',
      columns: [
        { key: 'name', label: 'Report' }, { key: 'owner', label: 'Owner', kind: 'person', value: r => text(r.raw.owner) || 'Training' }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => r.raw.lastRun ? dayText(r.raw.lastRun) : 'Not yet' }, { key: 'schedule', label: 'Schedule', value: plan },
        { key: 'format', label: 'Format' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => {
        const liked = page.ratingOf(f => day(f.date).startsWith(year));
        const uses = answers.filter(i => i.answer === 'Yes').length;
        const planned = rows.filter(r => stage(r) === 'Scheduled').length;
        return [
          { label: 'Liked it', value: liked.text, note: liked.n ? 'Feedback after each session' : 'No feedback yet', tone: !liked.n ? 'nu' : liked.mark >= 4 ? 'ok' : 'at', icon: 'star' },
          { label: 'Learned it', value: percent(passed, finished.length), note: finished.length ? 'Passed the course' : 'No course finished yet', tone: !finished.length ? 'nu' : passed / finished.length >= 0.8 ? 'ok' : 'at', icon: 'check' },
          { label: 'Uses it at work', value: percent(uses, answers.length), note: answers.length ? `Manager check after ${IMPACT_DAYS} days` : `Asked after ${IMPACT_DAYS} days`, tone: !answers.length ? 'nu' : uses / answers.length >= 0.8 ? 'ok' : 'at', icon: 'brief' },
          { label: 'Results', value: '—', note: 'No measure agreed yet', tone: 'nu', icon: 'target' },
          { label: 'Feedback replies', value: over ? `${Math.min(100, Math.round(replies.length / over * 100))}%` : '—', note: over ? `${replies.length} of ${over}` : 'No class has ended yet', tone: !over ? 'nu' : replies.length / over >= 0.7 ? 'ok' : 'at', icon: 'msg' },
          { label: 'Scheduled reports', value: String(planned), note: planned ? 'Sent by email' : 'None is planned', tone: planned ? 'in' : 'nu', icon: 'mail', tab: 'Scheduled' },
        ];
      },
      tabs: [...['Hours', 'Compliance', 'Evaluation', 'Money'].map(group => ({ label: group, match: (r: Row) => r.group === group })), { label: 'Scheduled', match: r => stage(r) === 'Scheduled' }],
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={r => ({ id: r.id, title: r.name, ref: r.group, status: stage(r), tone: TONE[stage(r)], lines: [['Owner', text(r.raw.owner) || 'Training'], ['Last run', r.raw.lastRun ? dayText(r.raw.lastRun) : 'Not yet'], ['Schedule', plan(r)], ['Format', r.format]] })} /> }],
      filters: [{ key: 'owner', label: 'Owner', value: r => text(r.raw.owner) || 'Training' }],
      panels: () => {
        const rated = data.courses.map(c => ({ c, r: page.ratingOf(f => f.courseId === c.id) })).filter(x => x.r.n).sort((a, b) => b.r.mark - a.r.mark);
        const said = data.feedback.filter(f => text(f.text) && day(f.date).startsWith(month)).slice(-6).reverse();
        return <>
          <Panel title="Rating by course" sub="Average out of 5" icon="star" empty={!rated.length && 'No feedback yet. Employees answer in My training. Trainers write down what outside students say.'}><Bars items={rated.slice(0, 7).map(({ c, r }) => ({ key: text(c.id), label: `${text(c.name)} · ${r.n} ${r.n === 1 ? 'reply' : 'replies'}`, share: r.mark / 5, text: r.mark.toFixed(1), tone: r.mark >= 4 ? 'ok' : r.mark >= 3 ? 'at' : 'cr' }))} /></Panel>
          <Panel title="What trainees said · this month" sub="From the feedback form, without names" icon="msg" empty={!said.length && 'Nobody wrote a comment this month.'}><Facts items={said.map(f => [text(page.course(f.courseId)?.name) || 'Course', `${num(f.rating)} / 5 · ${text(f.text)}`])} /></Panel>
        </>;
      },
      createLabel: 'New report', onCreate: () => undefined,
      form: { title: 'New report', submit: 'Save report', sections: [{ legend: 'Report', fields: [{ name: 'report', label: 'What it shows', kind: 'select', options: REPORTS.map(r => r.id), required: true }, { name: 'name', label: 'Name' }, ...planFields] }], hint: v => <p className="fnote">{REPORTS.find(r => r.id === v.report)?.about || 'Choose what the report shows.'} {v.schedule && v.schedule !== SCHEDULES[0] ? 'The ERP sends it to the owner by itself when it is due.' : ''}</p>, onSubmit: v => save('reports', { ...v, action: 'create' }, 'Report saved') },
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', run: async r => { const made = await download(r); return made.error ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); } },
        { label: 'Download PDF', run: r => download(r, 'PDF') }, { label: 'Download Excel', run: r => download(r, 'Excel') },
        { label: 'Schedule', ask: { title: 'Schedule report', submit: 'Save schedule', note: 'On its day the report goes to the owner by email, or as an ERP alert when email is not set up.', fields: planFields, initial: r => ({ owner: text(r.raw.owner), schedule: plan(r), format: r.format }) }, run: (r, v) => save('reports', { ...v, action: 'schedule', id: r.id }, 'Schedule saved') },
        { label: 'Remove', tone: 'danger', show: r => r.own, ask: { title: 'Remove report', submit: 'Remove', note: 'Only this saved report goes. The records stay.', fields: [] }, run: r => save('reports', { action: 'remove', id: r.id }, 'Report removed') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      more: r => [['Shows', r.about], ['Last run', r.raw.lastRun ? `${stampText(r.raw.lastRun)} · ${page.person(r.raw.lastRunBy)}` : 'Not yet'], ['Lines in it now', String(reportCount(r.report, source))]],
    };
  }, [page, rows, data, today, year, month, save]);

  return <ProtoV2 label="Reports and evaluation"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
