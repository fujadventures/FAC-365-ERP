'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { CATEGORIES, daysFrom, groupOf, itemsOf, jobCost, jobDone, nextRun, num, plusDays, reliabilityOf, REPLACE_AT, replaceNotRepair, REPORT_FORMATS, REPORT_SCHEDULES, REPORTS, reportTable, text, type Row } from '@/lib/asset-rules';
import { downloadReportTable } from '@/lib/report-export';
import { percent } from '../marketing/useMarketing';
import { Bars, dayText, money, Panel, plural, short, stampText, sum, type Saved, type Values } from '../projects/shared';
import { HOME, outText, useAssets } from './useAssets';

/* Assets · Reports & Insights (07-Assets--reports.html). Reports are built from live records when they are downloaded. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'in' };
type Report = typeof REPORTS[number] & { id: string; raw: Row };

export default function ReportsV2({ start: opening }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, now, save, usable, staff } = page;
  const rows = useMemo<Report[]>(() => REPORTS.map(report => ({ ...report, id: report.name, raw: data.schedules.find(row => row.report === report.name) || {} })), [data.schedules]);

  const config = useMemo<PageConfig<Report>>(() => {
    const planned = (r: Report) => r.raw.status === 'Scheduled';
    const stage = (r: Report) => planned(r) ? 'Scheduled' : 'Ready';
    const format = (r: Report) => planned(r) ? text(r.raw.format) : r.format;
    const last = (r: Report) => text(r.raw.ranAt) || (planned(r) && text(r.raw.lastRun) !== text(r.raw.createdAt) ? text(r.raw.lastRun) : '');
    const build = (r: Report) => reportTable(r.name, { today, now: data.now, assets: data.assets, jobs: data.jobs, lines: data.lines, counts: data.counts });
    const download = async (r: Report, as: string = format(r)): Promise<Saved> => {
      const table = build(r);
      if (!table.rows.length) return { error: `There is nothing to report yet in ${r.name}.` };
      try { await downloadReportTable({ title: r.name, subtitle: `Assets · ${dayText(today)}`, orientation: 'landscape', ...table }, as === 'PDF' ? 'pdf' : 'xlsx', 'Assets'); return { message: 'Report downloaded' }; } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const run = async (r: Report) => { const made = await download(r); return made.error || !staff ? made : save('reports', { action: 'ran', report: r.name }, 'Report run and downloaded'); };
    const PLAN: FormField[] = [{ name: 'owner', label: 'Send to', kind: 'select', options: page.accounts, required: true }, { name: 'schedule', label: 'How often', kind: 'select', options: REPORT_SCHEDULES, required: true }, { name: 'format', label: 'Format', kind: 'select', options: REPORT_FORMATS, required: true }];
    const year = today.slice(0, 4);
    const start = plusDays(today, -89);
    const care = data.jobs.filter(j => jobDone(j) && text(j.completedDate).startsWith(year));
    const groupName = (id: unknown) => { const a = page.asset(id); return a ? groupOf(a) : ''; };
    /** Days each asset was handed out in the last 90 days. */
    const used = new Map<string, number>();
    data.requests.forEach(r => itemsOf(r).forEach(item => {
      const from = text(r.issuedAt || r.issuedDate).slice(0, 10);
      if (!from) return;
      const to = text(item.returnedAt).slice(0, 10) || today;
      const days = daysFrom(from > start ? from : start, to) + 1;
      if (to >= start && days > 0) used.set(item.assetId, Math.min(90, (used.get(item.assetId) || 0) + days));
    }));
    return {
      title: 'Reports & Insights', purpose: 'Assets · how reliable, available and costly the assets are — and what to repair or replace', crumb: 'Reports & Insights', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload, ...(opening ? { start: opening } : {}),
      idOf: r => r.id, detailRef: () => 'Report', detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.name} ${r.shows}`, listTitle: 'Standard reports',
      columns: [
        { key: 'name', label: 'Report' }, { key: 'shows', label: 'Shows' }, { key: 'owner', label: 'Owner', kind: 'person', value: r => text(r.raw.owner) || text(r.raw.ranBy) || '—' }, { key: 'last', label: 'Last run', kind: 'date', value: r => last(r) ? dayText(last(r)) : 'Not yet' },
        { key: 'schedule', label: 'Schedule', value: r => planned(r) ? text(r.raw.schedule) : 'When you ask' }, { key: 'format', label: 'Format', value: format }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => {
        const r = reliabilityOf(new Set(usable.map(a => text(a.id))), data.jobs, now);
        const fleet = usable.filter(a => ['Boats', 'Vehicles'].includes(groupOf(a)));
        const down = sum(fleet, a => num(a.downHours));
        const lent = usable.filter(a => used.get(text(a.id)));
        const cost = sum(data.jobs.filter(j => jobDone(j) && daysFrom(j.completedDate, today) <= 365), jobCost);
        const swap = usable.filter(a => replaceNotRepair(a, num(a.repairsTotal))).length;
        const failed = new Set(data.jobs.map(j => j.assetId)).size;
        return [
          { label: 'Time between failures', value: r.between === null ? '—' : `${Math.round(r.between / 24).toLocaleString('en-US')} days`, note: r.failures ? `MTBF · ${plural(r.failures, 'failure')} in a year` : 'No failure in 12 months', tone: r.failures ? 'in' : 'nu', icon: 'shield' },
          { label: 'Time to fix', value: r.fix === null ? '—' : outText(r.fix), note: r.fix === null ? 'No repair finished yet' : 'MTTR · target 3 days', tone: r.fix === null ? 'nu' : r.fix <= 72 ? 'ok' : 'at', icon: 'clock' },
          { label: 'Available', value: fleet.length ? `${Math.round((1 - down / (fleet.length * 90 * 24)) * 100)}%` : '—', note: 'Boats and vehicles · last 90 days', tone: !fleet.length ? 'nu' : down ? 'at' : 'ok', icon: 'truck' },
          { label: 'Utilisation', value: percent(lent.length, usable.length), note: `${lent.length} of ${usable.length.toLocaleString('en-US')} lent out in 90 days`, tone: lent.length ? 'in' : 'nu', icon: 'chart' },
          { label: 'Care cost per asset', value: failed && cost ? money(cost / failed) : 'AED 0', note: 'Assets with a job · 12 months', tone: 'nu', icon: 'coins' },
          { label: 'Replace, not repair', value: String(swap), note: `Repairs over ${REPLACE_AT * 100}% of value`, tone: swap ? 'cr' : 'ok', icon: 'alert' },
        ];
      },
      panelColumns: 3,
      panels: () => {
        const costs = CATEGORIES.map(name => ({ name, n: sum(care.filter(j => groupName(j.assetId) === name), jobCost) })).filter(c => c.n).sort((a, b) => b.n - a.n);
        const worst = usable.filter(a => num(a.repairsTotal) && num(a.purchaseCost)).map(a => ({ a, share: num(a.repairsTotal) / num(a.purchaseCost) })).sort((a, b) => b.share - a.share).slice(0, 5);
        const use = CATEGORIES.map(name => { const own = usable.filter(a => groupOf(a) === name); return { name, share: own.length ? sum(own, a => used.get(text(a.id)) || 0) / (own.length * 90) : 0 }; }).filter(u => u.share).sort((a, b) => b.share - a.share);
        return <>
          <Panel title={`Care cost by category · ${year}`} sub="Repairs, parts and service" icon="coins" empty={!costs.length && 'No job with a cost was finished this year.'}><Bars items={costs.map(c => ({ label: c.name, share: c.n / costs[0].n, text: short(c.n), tone: 'in' }))} /></Panel>
          <Panel title="Repair or replace" sub="Repairs so far against the purchase cost" icon="scale" empty={!worst.length && 'No asset has a repair cost yet.'}><Bars items={worst.map(({ a, share }) => ({ key: text(a.id), label: text(a.name), share, text: `${Math.round(share * 100)}% · ${share > REPLACE_AT ? 'replace' : share > 0.3 ? 'watch' : 'keep'}`, tone: share > REPLACE_AT ? 'cr' : share > 0.3 ? 'at' : 'ok' }))} /></Panel>
          <Panel title="Utilisation by type" sub="Share of days handed out · last 90 days" icon="chart" empty={!use.length && 'Nothing was handed out in the last 90 days.'}><Bars items={use.map(u => ({ label: u.name, share: u.share, text: u.share < 0.01 ? 'under 1%' : `${Math.round(u.share * 100)}%`, tone: 'ok' }))} /></Panel>
        </>;
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (r: Report) => stage(r) === label })),
      filters: [{ key: 'schedule', label: 'Schedule', value: r => planned(r) ? text(r.raw.schedule) : 'When you ask' }, { key: 'format', label: 'Format', value: format }],
      extraButtons: [{ label: 'Schedule by email', icon: 'mail', ...(staff ? {} : { disabledReason: 'The Assets team sets the schedule.' }), form: {
        title: 'Schedule by email', submit: 'Save schedule', sections: [{ legend: 'Schedule', fields: [{ name: 'report', label: 'Report', kind: 'select', options: REPORTS.map(r => r.name), required: true }, ...PLAN] }],
        hint: () => <p className="fnote">The ERP sends it as an attachment when email is set up. The person also gets a notice in the ERP.</p>, onSubmit: v => save('reports', { action: 'schedule', ...v }, 'Schedule saved'),
      } }],
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', run }, { label: 'Download PDF', run: r => download(r, 'PDF') }, { label: 'Download Excel', run: r => download(r, 'Excel') },
        { label: 'Schedule', show: () => staff, ask: { title: 'Schedule report', submit: 'Save schedule', fields: PLAN, initial: r => ({ owner: text(r.raw.owner), schedule: planned(r) ? text(r.raw.schedule) : r.schedule, format: format(r) }) }, run: (r, v?: Values) => save('reports', { action: 'schedule', report: r.name, ...v }, 'Schedule saved') },
        { label: 'Stop schedule', tone: 'danger', show: r => staff && planned(r), run: r => save('reports', { action: 'stop', report: r.name }, 'Schedule stopped') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Report>>,
      more: r => [['Lines in it now', String(build(r).rows.length)], ['Last run', last(r) ? `${stampText(last(r))}${r.raw.ranBy ? ` · ${text(r.raw.ranBy)}` : ''}` : 'Not yet'], ...(planned(r) ? [['Next', dayText(nextRun(r.raw))] as [string, string]] : [])],
    };
  }, [page, data, today, now, save, usable, staff, opening]);

  return <ProtoV2 label="Asset reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
