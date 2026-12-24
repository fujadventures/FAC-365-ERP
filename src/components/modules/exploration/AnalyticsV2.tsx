'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { explorationReport } from '@/lib/exploration-reports';
import { day, dubaiDate, fieldHours, fixesOf, incidentRate, num, personHours, REPORTS, SCHEDULES, text, type Rec } from '@/lib/exploration-rules';
import { downloadReportTable } from '@/lib/report-export';
import { percent } from '../marketing/useMarketing';
import { Bars, CardsView, dayText, Panel, plural, stampText, sum, type Saved } from '../projects/shared';
import { HOME, useExploration } from './useExploration';

/* Exploration · Analytics (12-Exploration--analytics.html). Reports are built from live records when they are downloaded. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'in' };
const TARGET = 0.95;
interface Row { id: string; name: string; area: string; report: string; usual: string; own: boolean; raw: Rec }

export default function AnalyticsV2() {
  const page = useExploration();
  const { data, today, year, now, save } = page;
  const rows = useMemo<Row[]>(() => [
    ...REPORTS.map((r): Row => ({ id: r.name, name: r.name, area: r.area, report: r.name, usual: r.schedule, own: false, raw: data.schedules.find(s => s.id === r.name) || {} })),
    ...data.schedules.filter(s => !REPORTS.some(r => r.name === s.id)).map((s): Row => { const base = REPORTS.find(r => r.name === s.report); return { id: text(s.id), name: text(s.name), area: base?.area || '', report: text(s.report), usual: base?.schedule || '', own: true, raw: s }; }),
  ], [data.schedules]);

  const config = useMemo<PageConfig<Row>>(() => {
    const plan = (r: Row) => text(r.raw.schedule) || SCHEDULES[0];
    const stage = (r: Row) => plan(r) === SCHEDULES[0] ? 'Ready' : 'Scheduled';
    const owner = (r: Row) => text(r.raw.owner) || 'Exploration';
    const table = (r: Row) => explorationReport(r.report, data as unknown as Rec);
    const download = async (r: Row, format: 'pdf' | 'xlsx' = 'pdf'): Promise<Saved> => {
      const made = table(r);
      if (!made.rows.length) return { error: `There is nothing to report yet for ${r.name}.` };
      try { await downloadReportTable({ title: r.name, subtitle: `Exploration · ${dayText(today)}`, orientation: 'landscape', ...made }, format, 'Exploration'); return { message: 'Report downloaded' }; }
      catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const planFields: FormField[] = [{ name: 'owner', label: 'Owner', kind: 'select', options: [...new Set(data.officers.map(user => text(user.name)))].sort(), required: true }, { name: 'schedule', label: 'Schedule', kind: 'select', options: SCHEDULES, required: true }];
    const ran = data.missions.filter(m => day(m.startDate).startsWith(year) && !['Planning', 'In approval', 'Approved', 'Cancelled'].includes(text(m.status)));
    return {
      title: 'Analytics', purpose: 'Exploration · how much we explored, how safely, and the reports about it', crumb: 'Analytics', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.area, detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.name} ${r.area} ${owner(r)}`, listTitle: 'Reports',
      columns: [{ key: 'name', label: 'Report' }, { key: 'owner', label: 'Owner', kind: 'person', value: owner }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => r.raw.lastRun ? dayText(r.raw.lastRun) : 'Not yet' }, { key: 'schedule', label: 'Schedule', value: plan }, { key: 'status', label: 'Status', kind: 'status', value: stage }],
      kpis: () => {
        const teams = data.teams.filter(t => dubaiDate(t.startedAt).startsWith(year));
        const hours = personHours(teams, now);
        const rate = incidentRate(data.incidents.filter(i => dubaiDate(i.at).startsWith(year)), hours);
        const days = Math.round(sum(teams, t => fieldHours(t, now)) / 24 * 10) / 10;
        const km = Math.round(sum(data.surveys.filter(s => day(s.date).startsWith(year)), s => num(s.km)) * 10) / 10;
        const finds = data.finds.filter(f => day(f.discoveredAt).startsWith(year)).length;
        const due = data.incidents.flatMap(fixesOf).filter(f => day(f.due).startsWith(year) && (f.doneAt || f.due < today));
        const timely = due.filter(f => f.doneAt && dubaiDate(f.doneAt) <= f.due).length;
        return [
          { label: `Missions · ${year}`, value: String(ran.length), note: `${ran.filter(m => m.status === 'Completed').length} completed`, tone: 'in', icon: 'flag' },
          { label: 'Days in the field', value: String(days), note: teams.length ? plural(teams.length, 'team') : 'Nobody went out yet', tone: days ? 'ok' : 'nu', icon: 'cal' },
          { label: 'Incident rate', value: rate === null ? '—' : String(rate), note: 'Per 1,000 person-hours', tone: rate === null ? 'nu' : rate ? 'at' : 'ok', icon: 'alert' },
          { label: 'Km mapped', value: String(km), note: `Surveys in ${year}`, tone: 'in', icon: 'route' },
          { label: 'Finds recorded', value: String(finds), note: `${data.finds.length} in the register`, tone: 'in', icon: 'image' },
          { label: 'Actions closed on time', value: percent(timely, due.length), note: `Target ${TARGET * 100}%`, tone: !due.length ? 'nu' : timely / due.length >= TARGET ? 'ok' : 'cr', icon: 'check' },
        ];
      },
      tabs: ['Missions', 'Safety', 'Heritage'].map(area => ({ label: area, match: (r: Row) => r.area === area })), filters: [{ key: 'owner', label: 'Owner', value: owner }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: r.id, title: r.name, ref: r.area, status: stage(r), tone: TONE[stage(r)], lines: [['Owner', owner(r)], ['Last run', r.raw.lastRun ? dayText(r.raw.lastRun) : 'Not yet'], ['Schedule', plan(r)]] })} /> }],
      panelColumns: 1,
      panels: () => {
        const months = Array.from({ length: Number(today.slice(5, 7)) }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).slice(-6);
        const counts = months.map(month => ran.filter(m => day(m.startDate).startsWith(month)).length);
        const top = Math.max(1, ...counts);
        return <Panel title="Missions per month" sub={`Started in ${year}`} icon="chart" empty={!ran.length && 'No mission has started this year.'}><Bars items={months.map((month, i) => ({ key: month, label: new Date(`${month}-15`).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3), share: counts[i] / top, text: String(counts[i]), tone: 'in' }))} /></Panel>;
      },
      createLabel: 'New report', onCreate: () => undefined,
      form: { title: 'New report', submit: 'Save report', sections: [{ legend: 'Report', fields: [{ name: 'report', label: 'Report', kind: 'select', options: REPORTS.map(r => r.name), required: true }, { name: 'name', label: 'Name', required: true }, ...planFields] }], hint: v => <p className="fnote">{v.schedule && v.schedule !== SCHEDULES[0] ? 'The owner gets a reminder in the ERP when the report is due.' : 'Run it whenever you need it.'}</p>, onSubmit: v => save('analytics', { ...v, action: 'create' }, 'Report saved') },
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', run: async r => { const made = await download(r); return made.error ? made : save('analytics', { action: 'run', id: r.id }, 'Report run and downloaded'); } },
        { label: 'Schedule', ask: { title: 'Schedule report', submit: 'Save schedule', note: 'The owner gets a reminder in the ERP when it is due.', fields: planFields, initial: r => ({ owner: text(r.raw.owner), schedule: r.raw.schedule ? plan(r) : r.usual }) }, run: (r, v) => save('analytics', { ...v, action: 'schedule', id: r.id }, 'Schedule saved') },
        { label: 'Download PDF', run: r => download(r) }, { label: 'Download Excel', run: r => download(r, 'xlsx') },
        { label: 'Remove', tone: 'danger', show: r => r.own && page.mayChange(r.raw), ask: { title: 'Remove report', submit: 'Remove', note: 'Only this saved report goes. The records stay.', fields: [] }, run: r => save('analytics', { action: 'delete', id: r.id }, 'Report removed') },
      ],
      history: r => page.extras<Rec>().history({ id: r.id }),
      more: r => [['Shows', table(r).headers.join(', ')], ['Lines in it now', String(table(r).rows.length)], ['Last run', r.raw.lastRun ? `${stampText(r.raw.lastRun)} · ${page.person(r.raw.lastRunBy)}` : 'Not yet'], ['Usual schedule', r.usual]],
    };
  }, [page, data, today, year, now, save]);

  return <ProtoV2 label="Exploration analytics"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
