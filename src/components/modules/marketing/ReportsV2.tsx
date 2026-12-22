'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { ATTRIBUTION, bookingsByChannel, campaignStage, FIGURES, num, REPORT_SOURCES, SCHEDULES, topicsOf, type Rec } from '@/lib/marketing-rules';
import { downloadReportTable, type ReportCell } from '@/lib/report-export';
import { average, Bars, CardsView, dayText, daysBetween, iso, Panel, plural, sentence, stampText, sum } from '../projects/shared';
import { campaignNumbers, compact, figure, followers, HOME, percent, text, useMarketing } from './useMarketing';

/*
 * Marketing · Reports (09-Marketing--reports.html). Each report is built from
 * live records when it is run and downloaded; /api/marketing/reports keeps its
 * owner, schedule and last run. Nothing is emailed: a scheduled report shows
 * "Due" until it is run.
 */

const TONE: Record<string, Tone> = { Ready: 'ok', Due: 'at', Draft: 'nu' };
const EVERY: Record<string, number> = { Weekly: 7, Monthly: 31, Quarterly: 92 };
/** The design's standing reports, in the order of REPORT_SOURCES. */
const STANDING = [
  ['Leads, bookings, cost per booking and return', 'Campaigns', 'Monthly'], ['Which channel brings bookings', 'Campaigns', 'Weekly'], ['By budget line and campaign', 'Money', 'Monthly'],
  ['Ratings, topics and answer rate', 'Guests', 'Weekly'], ['Would you recommend us? (0 to 10)', 'Guests', 'Monthly'], ['Who changed what and when', 'Audit', 'On demand'],
].map(([about, group, schedule], i): Rec => ({ id: REPORT_SOURCES[i], name: REPORT_SOURCES[i], source: REPORT_SOURCES[i], about, group, schedule }));
const own = (r: Rec) => text(r.id).startsWith('MRP-');
const npsOf = (list: Rec[]) => list.length ? Math.round((list.filter(r => num(r.nps) >= 9).length - list.filter(r => num(r.nps) <= 6).length) / list.length * 100) : 0;
const signed = (n: number) => (n > 0 ? '+' : '') + n;

export default function ReportsV2() {
  const page = useMarketing();
  const { data, today, year, month, person, people, save, manager, isMe } = page;

  const rows = useMemo<Rec[]>(() => [
    ...STANDING.map(r => { const saved = data.reports.find(s => s.id === r.id); return { ...r, ...saved, schedule: saved?.schedule || r.schedule }; }),
    ...data.reports.filter(own).map(s => { const base = STANDING.find(r => r.source === s.source) || STANDING[0]; return { ...base, ...s, source: base.source }; }),
  ], [data.reports]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (r: Rec) => r.draft ? 'Draft' : EVERY[text(r.schedule)] && (!r.lastRun || daysBetween(iso(r.lastRun), today) >= EVERY[text(r.schedule)]) ? 'Due' : 'Ready';
    const ownerOf = (r: Rec) => text(r.owner) ? person(r.owner) : r.source === 'Marketing audit trail' ? 'System' : 'Marketing';
    const build = (source: string): { headers: string[]; rows: ReportCell[][] } => {
      switch (source) {
        case 'Channel performance': {
          const last = new Map(bookingsByChannel(data.bookings, ATTRIBUTION[0]));
          const first = new Map(bookingsByChannel(data.bookings, ATTRIBUTION[1]));
          const names = [...new Set([...last.keys(), ...first.keys(), ...data.posts.map(p => text(p.platform)).filter(Boolean)])];
          return { headers: ['Channel', 'Bookings (last touch)', 'Bookings (first touch)', 'Posts', 'Reach', 'Interactions'], rows: names.map(name => {
            const posts = data.posts.filter(p => p.platform === name && p.status === 'Published');
            return [name, last.get(name) || 0, first.get(name) || 0, posts.length, sum(posts, p => num(p.reach)), sum(posts, p => num(p.engagement))];
          }) };
        }
        case 'Spend vs budget': return { headers: ['By', 'Name', 'Budget', 'Reserved', 'Committed', 'Spent', 'Free'], rows: [
          ...data.lines.filter(l => l.approved || l.spent || l.committed || l.reserved).map(l => ['Budget line', l.line, l.approved, l.reserved, l.committed, l.spent, l.free]),
          ...data.campaigns.filter(c => num(c.approvedBudget)).map(c => {
            const mine = data.expenses.filter(e => e.campaignId === c.id);
            const at = (...stages: string[]) => sum(mine.filter(e => stages.includes(text(e.stage))), e => num(e.paidAmount ?? e.amount));
            return ['Campaign', text(c.name), num(c.approvedBudget), at('Approved', 'With Finance'), at('LPO issued'), at('Paid'), num(c.approvedBudget) - at('Approved', 'With Finance', 'LPO issued', 'Paid')];
          }),
        ] };
        case 'Reviews and feeling': {
          const line = (by: string, name: string, list: Rec[]): ReportCell[] => {
            const rated = list.map(m => num(m.rating)).filter(Boolean);
            return [by, name, list.length, rated.length ? Number(average(rated).toFixed(1)) : '', list.filter(m => m.feeling === 'Positive').length, list.filter(m => m.feeling === 'Negative').length, percent(list.filter(m => m.repliedAt).length, list.length)];
          };
          return { headers: ['By', 'Name', 'Messages', 'Average rating', 'Positive', 'Negative', 'Answered'], rows: [
            ...[...new Set(data.messages.map(m => text(m.source)))].map(name => line('Source', name, data.messages.filter(m => m.source === name))),
            ...[...new Set(data.messages.flatMap(m => topicsOf(m.message)))].map(name => line('Topic', name, data.messages.filter(m => topicsOf(m.message).includes(name)))),
          ] };
        }
        case 'Visitor survey': return { headers: ['Month', 'Replies', 'Would recommend (9 to 10)', 'Neutral (7 to 8)', 'Would not (0 to 6)', 'NPS'], rows: [...new Set(data.nps.map(r => iso(r.date).slice(0, 7)))].sort().reverse().map(key => {
          const list = data.nps.filter(r => iso(r.date).slice(0, 7) === key);
          const yes = list.filter(r => num(r.nps) >= 9).length;
          const no = list.filter(r => num(r.nps) <= 6).length;
          return [key || 'No date', list.length, yes, list.length - yes - no, no, signed(npsOf(list))];
        }) };
        case 'Marketing audit trail': return { headers: ['When', 'Area', 'Record', 'Who', 'What', 'Details'], rows: data.history.map(h => [stampText(h.date), sentence(text(h.refType)), text(h.recordId), person(h.actor), sentence(text(h.action)), text(h.details)]) };
        default: return { headers: ['Campaign', 'Goal', 'Status', 'Target', 'Reached', 'Leads', 'Bookings', 'Booking value', 'Spent', 'Cost per booking', 'Return'], rows: data.campaigns.map(c => {
          const n = campaignNumbers(data, c);
          return [text(c.name), text(c.goal), campaignStage(c, today), num(c.target), n.reached, n.leads, n.bookings, n.value, n.spent, n.bookings && n.spent ? Math.round(n.spent / n.bookings) : '', n.spent && n.value ? `${(n.value / n.spent).toFixed(1)}×` : ''];
        }) };
      }
    };
    const download = async (r: Rec, kind: 'xlsx' | 'pdf' = 'pdf') => {
      const table = build(text(r.source));
      if (!table.rows.length) return { error: `There is nothing to report yet for ${text(r.name)}.` };
      try {
        await downloadReportTable({ title: text(r.name), subtitle: `${text(r.about)} · ${dayText(today)}`, orientation: 'landscape', ...table }, kind, 'Marketing');
        return { message: 'Report downloaded' };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const runNow = async (r: Rec) => { const made = await download(r); return 'error' in made ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); };
    const mayChange = (r: Rec) => manager || (own(r) && (isMe(r.createdBy) || isMe(r.owner)));
    const schedule = { name: 'schedule', label: 'Schedule', kind: 'select' as const, options: SCHEDULES };
    const bookedIn = (prefix: string) => sum(data.bookings.filter(b => text(b.date).startsWith(prefix)), b => num(b.count));
    return {
      title: 'Reports', purpose: 'Marketing · results reports and the monthly visitor survey',
      crumb: 'Reports', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => own(r) ? text(r.id) : text(r.group), detailTitle: r => text(r.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined,
      searchText: r => [r.name, r.about, r.group, ownerOf(r), r.schedule].join(' '),
      listTitle: 'Reports',
      columns: [
        { key: 'name', label: 'Report' }, { key: 'owner', label: 'Owner', kind: 'person', value: ownerOf }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => r.lastRun ? dayText(r.lastRun) : 'Not run yet' }, { key: 'schedule', label: 'Schedule' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const now = bookedIn(year);
        // Compared with the same part of last year.
        const lastYear = String(Number(year) - 1);
        const before = sum(data.bookings.filter(b => text(b.date).startsWith(lastYear) && iso(b.date) <= lastYear + today.slice(4)), b => num(b.count));
        const value = sum(data.bookings.filter(b => text(b.date).startsWith(year)), b => num(b.value));
        const spent = sum(data.lines, l => l.spent);
        const google = figure(data.figures, 'Google rating');
        const fans = followers(data.figures);
        const planned = list.filter(r => EVERY[text(r.schedule)] && !r.draft);
        const due = planned.filter(r => stage(r) === 'Due').length;
        return [
          { label: `Bookings from marketing · ${year}`, value: compact(now), note: before ? `${signed(Math.round((now / before - 1) * 100))}% on last year` : now ? 'No bookings saved last year' : 'None recorded yet', tone: now ? 'ok' : 'nu', icon: 'ticket' },
          { label: 'Return on spend', value: spent && value ? `${(value / spent).toFixed(1)}×` : '—', note: 'Booking value ÷ spend', tone: !spent ? 'nu' : value >= spent ? 'ok' : 'at', icon: 'chart' },
          { label: 'Would recommend (NPS)', value: data.nps.length ? signed(npsOf(data.nps)) : '—', note: data.nps.length ? `${data.nps.length.toLocaleString('en-US')} replies` : 'No survey replies yet', tone: !data.nps.length ? 'nu' : npsOf(data.nps) >= 30 ? 'ok' : 'at', icon: 'heart', tab: 'Guests' },
          { label: 'Google rating', value: google ? `${google.value.toFixed(1)} / 5` : '—', note: google ? `Figure of ${google.month}` : 'Add it with Monthly figures', tone: google ? 'ok' : 'nu', icon: 'star' },
          { label: 'Followers', value: fans.any ? compact(fans.total) : '—', note: fans.any ? fans.change ? `${signed(fans.change)} on the month before` : 'Typed in once a month' : 'Add them with Monthly figures', tone: fans.any ? 'ok' : 'nu', icon: 'users' },
          { label: 'Scheduled reports', value: String(planned.length), note: due ? `${due} due to run` : 'All up to date', tone: due ? 'at' : 'ok', icon: 'cal' },
        ];
      },
      tabs: ['Campaigns', 'Guests', 'Money', 'Audit'].map(label => ({ label, match: r => r.group === label })),
      filters: [{ key: 'owner', label: 'Owner', value: ownerOf }],
      panelColumns: 1,
      panels: () => {
        const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(Number(year), Number(month.slice(5)) - 6 + i, 1))).map(d => ({ key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), n: bookedIn(d.toISOString().slice(0, 7)) }));
        const most = Math.max(...months.map(m => m.n));
        return (
          <Panel title="Bookings from marketing per month" sub="Last 6 months" icon="chart" empty={!most && 'No bookings recorded in the last 6 months. They come from Record results on a campaign and from won leads.'}>
            <Bars items={months.map(m => ({ key: m.key, label: m.label, share: m.n / most, text: m.n.toLocaleString('en-US'), tone: 'in' }))} />
          </Panel>
        );
      },
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: text(r.id), title: text(r.name), ref: text(r.group), status: stage(r), tone: TONE[stage(r)], lines: [['Owner', ownerOf(r)], ['Schedule', text(r.schedule)], ['Last run', r.lastRun ? dayText(r.lastRun) : 'Not run yet']] })} /> }],
      extraButtons: [{ label: 'Monthly figures', icon: 'edit', form: {
        title: 'Monthly figures', submit: 'Save figure', sections: [{ legend: 'Figure', fields: [{ name: 'figure', label: 'Figure', kind: 'select', options: FIGURES, required: true }, { name: 'month', label: 'Month (YYYY-MM)', required: true }, { name: 'value', label: 'Value', required: true }] }],
        hint: v => { const last = v.figure ? figure(data.figures, v.figure) : null; return <p className="fnote">Google, TripAdvisor and the social sites are not connected, so these figures are typed in once a month, for example {month}.{last ? ` Last saved: ${last.value.toLocaleString('en-US')} for ${last.month}.` : ''}</p>; },
        onSubmit: v => save('reports', { action: 'figure', ...v }, 'Figure saved'),
      } }],
      createLabel: 'New report', onCreate: () => undefined,
      form: { title: 'New report', submit: 'Submit', sections: [{ legend: 'Details', fields: [{ name: 'name', label: 'Report', required: true }, { name: 'source', label: 'Built from', kind: 'select', options: REPORT_SOURCES, required: true }, { name: 'owner', label: 'Owner', kind: 'select', options: people }, schedule] }],
        hint: () => <p className="fnote">The last run is filled in when the report is run. Reports are downloaded, not emailed.</p>, onSubmit: v => save('reports', { action: 'create', ...v }, 'Report added'), onDraft: v => save('reports', { action: 'draft', ...v }, 'Saved as draft') },
      edit: { title: 'Edit report', submit: 'Save changes', sections: [{ legend: 'Details', fields: [{ name: 'name', label: 'Report', required: true }, { name: 'owner', label: 'Owner', kind: 'select', options: people }, { ...schedule, required: true }] }], values: r => ({ name: text(r.name), owner: text(r.owner) ? person(r.owner) : '', schedule: text(r.schedule) }),
        onSave: (r, v) => !own(r) && v.name !== r.name ? { error: 'A standing report keeps its name.' } : save('reports', { action: 'update', id: r.id, ...v }, 'Report saved') },
      canEdit: mayChange, canDelete: r => own(r) ? mayChange(r) : 'A standing report cannot be deleted.', onDelete: r => save('reports', { action: 'delete', id: r.id }, 'Report deleted'),
      downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', run: runNow },
        { label: 'Schedule', show: mayChange, ask: { title: 'Schedule', submit: 'Save schedule', initial: r => ({ schedule: text(r.schedule) }), fields: [{ ...schedule, required: true }] }, run: (r, v) => save('reports', { action: 'schedule', id: r.id, schedule: v?.schedule }, 'Schedule saved') },
        { label: 'Download PDF', run: r => download(r) }, { label: 'Download Excel', run: r => download(r, 'xlsx') },
      ],
      ...page.extras(),
      more: r => [['About', text(r.about)], ['Built from', text(r.source)], ['Last run by', text(r.lastRunBy) || 'Not run yet']],
    };
  }, [page, data, today, year, month, person, people, save, manager, isMe]);

  return <ProtoV2 label="Marketing reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
