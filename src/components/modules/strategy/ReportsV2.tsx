'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { downloadReportTable } from '@/lib/report-export';
import { selfScore, strategicProgress } from '@/lib/strategy-pack';
import { strategyReport } from '@/lib/strategy-reports';
import { ALL_REPORTS, benefitsOf, day, dubaiDate, initiativeStage, KPI_STATES, measure, num, periodEnd, REPORT_AREAS, RUNNING, SCHEDULES, text, WAITING, type Rec } from '@/lib/strategy-rules';
import { Bars, CardsView, dayText, Panel, short, stampText, sum, type Saved } from '../projects/shared';
import { HOME, share, useStrategy } from './useStrategy';

/* Strategy · Reports (13-Strategy--reports.html). Reports are built from live records when they are downloaded. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'in' };
interface Row { id: string; name: string; area: string; about: string; report: string; usual: string; own: boolean; raw: Rec }

export default function ReportsV2() {
  const page = useStrategy();
  const { data, today, year, save, staff, faces, progress } = page;
  const rows = useMemo<Row[]>(() => [
    ...ALL_REPORTS.map((r): Row => ({ id: r.name, name: r.name, area: r.area, about: r.about, report: r.name, usual: r.schedule, own: false, raw: data.schedules.find(s => s.id === r.name) || {} })),
    ...data.schedules.filter(s => !ALL_REPORTS.some(r => r.name === s.id)).map((s): Row => { const base = ALL_REPORTS.find(r => r.name === s.report); return { id: text(s.id), name: text(s.name), area: base?.area || '', about: base?.about || '', report: text(s.report), usual: base?.schedule || '', own: true, raw: s }; }),
  ], [data.schedules]);

  const config = useMemo<PageConfig<Row>>(() => {
    const plan = (r: Row) => text(r.raw.schedule) || SCHEDULES[0];
    const stage = (r: Row) => plan(r) === SCHEDULES[0] ? 'Ready' : 'Scheduled';
    const owner = (r: Row) => text(r.raw.owner) || 'Strategy';
    const last = (r: Row) => r.raw.lastRun ? dayText(r.raw.lastRun) : 'Not yet';
    const table = (r: Row) => strategyReport(r.report, data as unknown as Rec);
    const download = async (r: Row, format: 'pdf' | 'xlsx' = 'pdf'): Promise<Saved> => {
      const made = table(r);
      if (!made.rows.length) return { error: `There is nothing to report yet for ${r.name}.` };
      try { await downloadReportTable({ title: r.name, subtitle: `Strategy · ${dayText(today)}`, orientation: 'landscape', ...made }, format, 'Strategy'); return { message: 'Report downloaded' }; }
      catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const planFields: FormField[] = [{ name: 'owner', label: 'Owner', kind: 'select', options: page.people, required: true }, { name: 'schedule', label: 'Schedule', kind: 'select', options: SCHEDULES, required: true }];
    /** What the KPIs showed at the end of each quarter, from the figures up to that month. */
    const quarters = [3, 6, 9, 12].map((month, at) => {
      const end = `${year}-${String(month).padStart(2, '0')}`;
      const first = `${year}-${String(month - 2).padStart(2, '0')}`;
      if (`${first}-01` > today) return { label: `Q${at + 1}`, value: null, note: '—' };
      const upTo = { ...data, readings: data.readings.filter(r => text(r.period) <= end), auto: Object.fromEntries(Object.entries(data.auto).map(([id, points]) => [id, points.filter(p => p.period <= end)])) };
      const running = periodEnd(end) > today;
      const states = [...measure(upTo, running ? today : periodEnd(end)).faces.values()].map(f => f.status).filter(s => s !== KPI_STATES[3]);
      const on = states.filter(s => s === KPI_STATES[0]).length;
      return { label: `Q${at + 1}${running ? ' so far' : ''}`, value: states.length ? Math.round(on / states.length * 100) : null, note: states.length ? `${Math.round(on / states.length * 100)}%` : '—' };
    });
    return {
      title: 'Reports', purpose: 'Strategy · scorecard, board pack and benefit reports, built from live data', crumb: 'Reports', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.area, detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.name} ${r.area} ${r.about} ${owner(r)}`, listTitle: 'Reports',
      columns: [{ key: 'name', label: 'Report' }, { key: 'owner', label: 'Owner', kind: 'person', value: owner }, { key: 'lastRun', label: 'Last run', kind: 'date', value: last }, { key: 'schedule', label: 'Schedule', value: plan }, { key: 'status', label: 'Status', kind: 'status', value: stage }],
      kpis: () => {
        const total = strategicProgress(data.goals, progress);
        const read = [...faces.values()].filter(f => f.status !== KPI_STATES[3]);
        const on = read.filter(f => f.status === KPI_STATES[0]).length;
        const live = data.initiatives.filter(i => RUNNING.includes(text(i.status)));
        const good = live.filter(i => initiativeStage(i, today) !== 'At risk').length;
        const benefit = sum(data.initiatives.flatMap(benefitsOf), b => num(b.amount));
        const score = selfScore(data.criteria);
        const moved = data.targets.filter(t => t.from !== null && dubaiDate(t.createdAt).startsWith(year));
        const wait = moved.filter(t => t.status === WAITING).length;
        return [
          { label: 'Strategy progress', value: total === null ? '—' : `${total}%`, note: total === null ? 'Not measured yet' : 'To 2030', tone: total === null ? 'nu' : 'in', icon: 'target' },
          { label: 'KPIs on target', value: share(on, read.length), note: read.length ? `${on} of ${read.length} with a reading` : 'No reading yet', tone: !read.length ? 'nu' : on / read.length >= 0.75 ? 'ok' : 'at', icon: 'chart' },
          { label: 'Initiatives on track', value: share(good, live.length), note: live.length ? `${good} of ${live.length} running` : 'None running', tone: !live.length ? 'nu' : good === live.length ? 'ok' : 'at', icon: 'flag' },
          { label: 'Benefits delivered', value: benefit ? `AED ${short(benefit)}` : '—', note: 'Measured', tone: benefit ? 'ok' : 'nu', icon: 'coins' },
          { label: 'Excellence score', value: score === null ? '—' : `${score}%`, note: score === null ? 'Not scored yet' : 'Self score', tone: score === null ? 'nu' : 'in', icon: 'award' },
          { label: `Target changes · ${year}`, value: String(moved.length), note: !moved.length ? 'None' : wait ? `${wait} waiting` : 'All decided', tone: wait ? 'at' : 'ok', icon: 'history' },
        ];
      },
      tabs: REPORT_AREAS.map(area => ({ label: area, match: (r: Row) => r.area === area })), filters: [{ key: 'owner', label: 'Owner', value: owner }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: r.id, title: r.name, ref: r.about, status: stage(r), tone: TONE[stage(r)], lines: [['Owner', owner(r)], ['Last run', last(r)], ['Schedule', plan(r)]] })} /> }],
      panelColumns: 1,
      panels: () => <Panel title="KPIs on target by quarter" sub="% of KPIs" icon="chart" empty={!quarters.some(q => q.value !== null) && 'No KPI has a target and a reading yet this year.'}><Bars items={quarters.map(q => ({ label: q.label, share: (q.value ?? 0) / 100, text: q.note, tone: q.value === null ? 'nu' : 'in' }))} /></Panel>,
      ...(staff ? { createLabel: 'New report', onCreate: () => undefined, form: { title: 'New report', submit: 'Submit', sections: [{ legend: 'Report', fields: [{ name: 'report', label: 'Report', kind: 'select' as const, options: ALL_REPORTS.map(r => r.name), required: true }, { name: 'name', label: 'Name', required: true }, ...planFields] }], hint: v => <p className="fnote">{v.schedule && v.schedule !== SCHEDULES[0] ? 'The owner gets a reminder in the ERP when the report is due.' : 'Run it whenever you need it.'}</p>, onSubmit: v => save('reports', { ...v, action: 'create' }, 'Report saved') } } : {}),
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', show: () => staff, run: async r => { const made = await download(r); return made.error ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); } },
        { label: 'Schedule', show: () => staff, ask: { title: 'Schedule report', submit: 'Save schedule', note: 'The owner gets a reminder in the ERP when it is due.', fields: planFields, initial: r => ({ owner: text(r.raw.owner), schedule: r.raw.schedule ? plan(r) : r.usual }) }, run: (r, v) => save('reports', { ...v, action: 'schedule', id: r.id }, 'Schedule saved') },
        { label: 'Download PDF', run: r => download(r) }, { label: 'Download Excel', run: r => download(r, 'xlsx') },
        { label: 'Remove', tone: 'danger', show: r => r.own && staff, ask: { title: 'Remove report', submit: 'Remove', note: 'Only this saved report goes. The records stay.', fields: [] }, run: r => save('reports', { action: 'delete', id: r.id }, 'Report removed') },
      ],
      ...(staff ? page.extras<Row>(r => r.id) : {}),
      more: r => { const made = table(r); return [['About', r.about], ['Shows', made.headers.join(', ')], ['Lines in it now', String(made.rows.length)], ['Last run', r.raw.lastRun ? `${stampText(r.raw.lastRun)} · ${page.person(r.raw.lastRunBy)}` : 'Not yet'], ['Usual schedule', r.usual]]; },
    };
  }, [page, data, today, year, save, staff, faces, progress]);

  return <ProtoV2 label="Strategy reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
