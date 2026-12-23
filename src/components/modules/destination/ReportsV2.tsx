'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { closedDays, findingsOf, incidentOpen, num, patrolCover, RATING_TOPICS, REPORTS, responseMinutes, SCHEDULES, shiftDays, visitorsBetween, type Rec } from '@/lib/destination-rules';
import { downloadReportTable, type ReportCell } from '@/lib/report-export';
import { openMail } from '../events/useEvents';
import { compact, percent, text } from '../marketing/useMarketing';
import { average, Bars, dayText, iso, Panel, plural, stampText, sum, type Saved } from '../projects/shared';
import { HOME, minutesText, useDestination } from './useDestination';

/* Destinations · Reports & Visitors (11-Destinations--reports.html). Reports are built from live records when they are downloaded. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'nu' };
const ABOUT: Record<string, { shows: string; format: 'Excel' | 'PDF' }> = {
  [REPORTS[0]]: { shows: 'Visitors by day and month, per site', format: 'Excel' }, [REPORTS[1]]: { shows: 'By type, site and response time', format: 'PDF' }, [REPORTS[2]]: { shows: 'Issued, paid and appealed', format: 'Excel' },
  [REPORTS[3]]: { shows: 'Checkpoints scanned against plan', format: 'PDF' }, [REPORTS[4]]: { shows: 'Inspection scores and open actions', format: 'PDF' },
};
interface Row { id: string; raw: Rec }

export default function ReportsV2() {
  const page = useDestination();
  const { data, today, year, month, save, person } = page;
  const rows = useMemo<Row[]>(() => REPORTS.map(id => ({ id, raw: data.reports.find(r => r.id === id) || {} })), [data.reports]);

  const config = useMemo<PageConfig<Row>>(() => {
    const start = `${year}-01-01`;
    const stage = (r: Row) => !r.raw.lastRun && r.raw.schedule && r.raw.schedule !== SCHEDULES[0] ? 'Scheduled' : 'Ready';
    const thisYear = (value: unknown) => iso(value).startsWith(year);
    const build = (r: Row): { headers: string[]; rows: ReportCell[][] } => {
      if (r.id === REPORTS[0]) return { headers: ['Site', 'Today', 'Last 7 days', 'Last 30 days', 'This month', `In ${year}`], rows: data.sites.map(s => [text(s.name), ...[today, shiftDays(today, -6), shiftDays(today, -29), `${month}-01`, start].map(from => visitorsBetween(data.counts, from, today, s.id))]) };
      if (r.id === REPORTS[1]) return { headers: ['Reference', 'Date', 'Site', 'Type', 'Severity', 'What happened', 'Response (min)', 'Status'], rows: data.incidents.filter(i => thisYear(i.dateTime)).map(i => [text(i.incidentNo), dayText(i.dateTime), page.siteName(i), text(i.type), text(i.severity), text(i.description), responseMinutes(i) ?? '—', text(i.status)]) };
      if (r.id === REPORTS[2]) return { headers: ['Fine no.', 'Date', 'Site', 'Offence', 'Issued by', 'Amount (AED)', 'Paid (AED)', 'Status', 'Appeal'], rows: data.fines.filter(f => thisYear(f.dateTime)).map(f => [text(f.fineNo), dayText(f.dateTime), page.siteName(f), text(f.violationCategory), person(f.issuingOfficer), num(f.amount), num(f.paidAmount), text(f.status), text(f.appealStatus) || '—']) };
      if (r.id === REPORTS[3]) return { headers: ['Site', 'Shifts · 30 days', 'Checkpoints planned', 'Checkpoints scanned', 'Cover'], rows: data.sites.flatMap(s => {
        const shifts = data.shifts.filter(x => x.destId === s.id && x.status !== 'Cancelled' && iso(x.scheduledDate) > shiftDays(today, -30) && iso(x.scheduledDate) <= today);
        const cover = patrolCover(shifts, data.scans, data.sites);
        return shifts.length ? [[text(s.name), shifts.length, cover.due, cover.done, percent(cover.done, cover.due)]] : [];
      }) };
      return { headers: ['Site', 'Status', 'Last inspection', 'Score', 'Findings', 'Actions open'], rows: data.sites.map(s => {
        const last = data.inspections.filter(i => i.destId === s.id && i.finishedAt).sort((a, b) => text(b.finishedAt).localeCompare(text(a.finishedAt)))[0];
        return [text(s.name), page.stageOf(s.id), last ? dayText(last.finishedAt) : 'Not inspected', last ? `${num(last.score)}%` : '—', last ? findingsOf(last).length : '—', data.works.filter(w => w.destId === s.id && w.inspectionId && !['Checked', 'Rejected', 'Cancelled'].includes(text(w.status))).length];
      }) };
    };
    const download = async (r: Row, format: string = ABOUT[r.id].format): Promise<Saved> => {
      const table = build(r);
      if (!table.rows.length) return { error: `There is nothing to report yet for ${r.id}.` };
      try {
        await downloadReportTable({ title: r.id, subtitle: `Destinations · ${dayText(today)}`, orientation: 'landscape', ...table }, format === 'PDF' ? 'pdf' : 'xlsx', 'Destinations');
        return { message: 'Report downloaded' };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const run = async (r: Row) => { const made = await download(r); return made.error ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); };
    const closed = data.warnings.map(w => ({ w, days: closedDays(w, start, today) })).filter(x => x.days);
    return {
      title: 'Reports & Visitors', purpose: 'Destinations · visitor numbers, safety and what visitors say', crumb: 'Reports & Visitors', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: () => 'Report', detailTitle: r => r.id, statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.id} ${ABOUT[r.id].shows}`, listTitle: 'Standard reports',
      columns: [
        { key: 'id', label: 'Report' }, { key: 'shows', label: 'Shows', value: r => ABOUT[r.id].shows }, { key: 'owner', label: 'Owner', kind: 'person', value: r => person(r.raw.scheduledBy || r.raw.lastRunBy || 'Destinations') }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => r.raw.lastRun ? dayText(r.raw.lastRun) : '—' },
        { key: 'schedule', label: 'Schedule', value: r => text(r.raw.schedule) || SCHEDULES[0] }, { key: 'format', label: 'Format', value: r => ABOUT[r.id].format }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => {
        const people = visitorsBetween(data.counts, start, today);
        const days = new Map<string, number>();
        data.counts.filter(c => thisYear(c.date)).forEach(c => days.set(text(c.date), (days.get(text(c.date)) || 0) + num(c.in)));
        const busiest = [...days].sort((a, b) => b[1] - a[1])[0];
        const incidents = data.incidents.filter(i => thisYear(i.dateTime));
        const times = incidents.map(responseMinutes).filter((n): n is number => n !== null);
        const marks = data.ratings.filter(r => thisYear(r.date)).map(r => num(r.rating));
        const lost = sum(closed, x => x.days);
        return [
          { label: 'Visitors this year', value: compact(people), note: people ? `From ${plural(days.size, 'day')} of gate counts` : 'No gate counts yet', tone: people ? 'in' : 'nu', icon: 'users' },
          { label: 'Busiest day', value: busiest?.[1] ? busiest[1].toLocaleString('en-US') : '—', note: busiest?.[1] ? dayText(busiest[0]) : 'No gate counts yet', tone: 'nu', icon: 'cal' },
          { label: 'Incidents per 10K visitors', value: people ? (incidents.length / people * 10000).toFixed(1) : '—', note: `${plural(incidents.length, 'incident')} · ${incidents.filter(incidentOpen).length} open`, tone: people ? 'in' : 'nu', icon: 'alert' },
          { label: 'Response time', value: times.length ? minutesText(average(times)) : '—', note: 'Target 10 min', tone: !times.length ? 'nu' : average(times) <= 10 ? 'ok' : 'at', icon: 'clock' },
          { label: 'Days closed', value: String(lost), note: `${plural(new Set(closed.map(x => x.w.destId)).size, 'site')} in ${year}`, tone: lost ? 'at' : 'ok', icon: 'lock' },
          { label: 'Visitor rating', value: marks.length ? `${average(marks).toFixed(1)} / 5` : '—', note: marks.length ? plural(marks.length, 'opinion') : 'No opinions yet', tone: !marks.length ? 'nu' : average(marks) >= 4 ? 'ok' : 'at', icon: 'star' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (r: Row) => stage(r) === label })),
      filters: [{ key: 'schedule', label: 'Schedule', value: r => text(r.raw.schedule) || SCHEDULES[0] }, { key: 'format', label: 'Format', value: r => ABOUT[r.id].format }],
      panelColumns: 3,
      panels: () => {
        const months = Array.from({ length: Number(month.slice(5)) }, (_, i) => { const key = `${year}-${String(i + 1).padStart(2, '0')}`; return { key, n: visitorsBetween(data.counts, `${key}-01`, `${key}-31`) }; }).filter(m => m.n);
        const most = Math.max(1, ...months.map(m => m.n));
        const reasons = new Map<string, number>();
        closed.forEach(x => reasons.set(text(x.w.type), (reasons.get(text(x.w.type)) || 0) + x.days));
        const why = [...reasons].sort((a, b) => b[1] - a[1]);
        const topics = RATING_TOPICS.map(topic => ({ topic, list: data.ratings.filter(r => r.topic === topic && thisYear(r.date)) })).filter(t => t.list.length).sort((a, b) => b.list.length - a.list.length);
        return <>
          <Panel title={`Visitors by month · ${year}`} sub="People who came in" icon="chart" empty={!months.length && 'No gate counts this year. Add them on the Sites page.'}><Bars items={months.map(m => ({ key: m.key, label: new Date(`${m.key}-01`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), share: m.n / most, text: m.n.toLocaleString('en-US'), tone: 'in' }))} /></Panel>
          <Panel title="Days closed by reason" sub={year} icon="lock" empty={!why.length && 'No site was closed this year.'}><Bars items={why.map(([type, n]) => ({ label: type, share: n / why[0][1], text: plural(n, 'day'), tone: 'at' }))} /></Panel>
          <Panel title="What visitors say" sub="Opinions by topic and average mark" icon="msg" empty={!topics.length && 'No opinions yet. Add them on the Sites page.'}><Bars items={topics.map(({ topic, list }) => { const mark = average(list.map(r => num(r.rating))); return { label: `${topic} · ${plural(list.length, 'opinion')}`, share: mark / 5, text: `${mark.toFixed(1)} / 5`, tone: mark >= 4 ? 'ok' : mark >= 3 ? 'at' : 'cr' }; })} /></Panel>
        </>;
      },
      extraButtons: [{ label: 'Schedule by email', icon: 'mail', form: {
        title: 'Schedule by email', submit: 'Save schedule', sections: [{ legend: 'Schedule', fields: [{ name: 'report', label: 'Report', kind: 'select', options: REPORTS, required: true }, { name: 'schedule', label: 'How often', kind: 'select', options: SCHEDULES, required: true }, { name: 'sendTo', label: 'Send to (email addresses)', wide: true }] }],
        hint: () => <p className="fnote">The ERP keeps the plan but does not send email by itself. When it is time, open the report and press Email it.</p>, onSubmit: v => save('reports', { action: 'schedule', id: v.report, schedule: v.schedule, sendTo: v.sendTo }, 'Schedule saved'),
      } }],
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', show: () => true, run },
        { label: 'Download PDF', run: r => download(r, 'PDF') }, { label: 'Download Excel', run: r => download(r, 'Excel') },
        { label: 'Schedule', ask: { title: 'Schedule report', submit: 'Save schedule', initial: r => ({ schedule: text(r.raw.schedule), sendTo: text(r.raw.sendTo) }), fields: [{ name: 'schedule', label: 'How often', kind: 'select', options: SCHEDULES, required: true }, { name: 'sendTo', label: 'Send to (email addresses)' }] }, run: (r, v) => save('reports', { action: 'schedule', id: r.id, ...v }, 'Schedule saved') },
        { label: 'Email it', show: r => !!text(r.raw.sendTo), run: async r => { const made = await download(r); return made.error ? made : openMail(text(r.raw.sendTo).split(/[,;\s]+/), `${r.id} · ${dayText(today)}`, `Dear colleague,\n\nPlease find ${r.id} attached (the file is in your downloads).\n\nDestinations`); } },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      more: r => [['Last run', r.raw.lastRun ? `${stampText(r.raw.lastRun)} · ${person(r.raw.lastRunBy)}` : 'Not yet'], ['Schedule', [text(r.raw.schedule) || SCHEDULES[0], text(r.raw.sendTo)].filter(Boolean).join(' · ')], ['Lines in it now', String(build(r).rows.length)]],
    };
  }, [page, data, today, year, month, save, person]);

  return <ProtoV2 label="Destinations reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
