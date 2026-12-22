'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { ATTRIBUTION, BUDGET_LINES, CAMPAIGN_CHANNELS, campaignReserve, campaignStage, GOALS, num, pacing, type Rec } from '@/lib/marketing-rules';
import { Bars, BoardView, dayText, daysBetween, iso, money, MonthView, Panel, plural, short, sum, type CardFace, type Values } from '../projects/shared';
import { campaignNumbers, ChannelPanel, channelsOf, compact, HOME, labelsOf, percent, REASON, recent, text, useMarketing } from './useMarketing';

/* Marketing · Campaigns (09-Marketing--campaigns.html), over /api/marketing/campaigns. */

const TONE: Record<string, Tone> = { Draft: 'nu', 'In approval': 'at', Approved: 'in', Live: 'ok', Completed: 'ok', Paused: 'at', Cancelled: 'cr' };
const UNIT: Record<string, string> = { Bookings: 'bookings', 'Event sign-ups': 'sign-ups', Leads: 'leads', Awareness: 'reach' };
const planned = (c: Rec) => num(c.approvedBudget) || num(c.plannedBudget) || num(c.budget);

export default function CampaignsV2() {
  const page = useMarketing();
  const { data, today, mayChange, person, people, save } = page;
  const [model, setModel] = useState(0);

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (c: Rec) => campaignStage(c, today);
    const numbers = new Map(data.campaigns.map(c => [c.id, campaignNumbers(data, c)]));
    const of = (c: Rec) => numbers.get(c.id)!;
    const used = (c: Rec) => num(c.approvedBudget) ? Math.round(of(c).spent / num(c.approvedBudget) * 100) : 0;
    const running = (c: Rec) => ['Approved', 'Live', 'Paused'].includes(stage(c));
    const goalShare = (c: Rec) => num(c.target) ? of(c).reached / num(c.target) : 0;
    const events = labelsOf(data.events, e => text(e.title));
    const last30 = data.bookings.filter(b => b.campaignId && recent(b.date, today));
    const decides = (c: Rec) => stage(c) === 'In approval' && page.decides(text(c.stage) || 'Marketing Manager', c.createdBy, c.owner);
    const financeStep = `Finance (over ${short(data.settings.financeAbove)})`;
    const dates = (c: Rec) => `${dayText(c.startDate, false)} – ${dayText(c.endDate, iso(c.endDate).slice(0, 4) !== today.slice(0, 4))}`;
    const sections: FormSection[] = [
      { legend: 'Campaign', fields: [
        { name: 'name', label: 'Campaign name', required: true }, { name: 'goal', label: 'Goal', kind: 'select', options: GOALS, required: true },
        { name: 'target', label: 'Target number', kind: 'number', required: true }, { name: 'event', label: 'Linked event', kind: 'select', options: ['None', ...events.all] },
        { name: 'audience', label: 'Audience', required: true }, { name: 'channels', label: 'Channels', kind: 'select', options: CAMPAIGN_CHANNELS, multiple: true, required: true },
      ] },
      { legend: 'Plan', fields: [
        { name: 'startDate', label: 'Start', kind: 'date', required: true }, { name: 'endDate', label: 'End', kind: 'date', required: true },
        { name: 'budget', label: 'Budget (AED)', kind: 'money', required: true }, { name: 'line', label: 'Budget line', kind: 'select', options: BUDGET_LINES, required: true },
        { name: 'brief', label: 'Brief', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Creative files', kind: 'file', wide: true },
      ] },
    ];
    // The owner is the person who creates the campaign; it can be handed over when editing.
    const editSections: FormSection[] = [sections[0], { ...sections[1], fields: [...sections[1].fields.slice(0, 4), { name: 'owner', label: 'Owner', kind: 'select', options: people }, ...sections[1].fields.slice(4)] }];
    const body = (v: Values): Rec => { const { event, ...rest } = v; return { ...rest, eventId: events.id(event) }; };
    const lineNote = (v: Values) => {
      const line = data.lines.find(l => l.line === v.line);
      if (!line) return null;
      const over = num(v.budget) > Math.max(0, line.free);
      return (
        <p className={`rnote ${over ? 'at' : 'in'}`}><span>
          {line.line} has {money(Math.max(0, line.free))} free.
          {over ? ' This campaign cannot be approved until money is moved to this line in Spend & Budget.' : ''}
          {num(v.budget) > data.settings.financeAbove ? ` Finance also approves it, because it is over ${money(data.settings.financeAbove)}.` : ''}
        </span></p>
      );
    };
    const face = (c: Rec): CardFace => ({
      id: text(c.id), title: text(c.name), ref: text(c.ref || c.id), status: stage(c), tone: TONE[stage(c)] || 'nu', progress: Math.min(100, used(c)),
      lines: [['Goal', text(c.goal) || '—'], ['Owner', person(c.owner)], ['Dates', dates(c)], ['Bookings', String(of(c).bookings)]],
    });
    const copyable = labelsOf(data.campaigns.filter(c => running(c) || stage(c) === 'Completed'), c => text(c.name));
    return {
      title: 'Campaigns', purpose: 'Marketing · every campaign with its goal, money, leads and real bookings, and which channel brought them',
      crumb: 'Campaigns', home: HOME, icon: 'mega', titleFirst: true, onRefresh: page.reload,
      idOf: c => text(c.id), detailRef: c => text(c.ref || c.id), detailTitle: c => text(c.name), statusOf: stage, statusTone: TONE, dateOf: c => iso(c.startDate),
      searchText: c => [c.name, c.ref || c.id, c.goal, person(c.owner), c.audience, channelsOf(c).join(' '), stage(c)].join(' '),
      emptyText: 'No campaigns yet. Start with New campaign.',
      columns: [
        { key: 'name', label: 'Campaign' }, { key: 'ref', label: 'Code', kind: 'ref', value: c => text(c.ref || c.id) }, { key: 'goal', label: 'Goal' },
        { key: 'owner', label: 'Owner', kind: 'person', value: c => person(c.owner) }, { key: 'dates', label: 'Dates', value: dates },
        { key: 'used', label: 'Budget used', kind: 'progress', value: c => `${used(c)}%` }, { key: 'leads', label: 'Leads', kind: 'num', value: c => compact(of(c).leads) },
        { key: 'bookings', label: 'Bookings', kind: 'num', value: c => compact(of(c).bookings) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const ids = new Set(list.map(c => c.id));
        const live = list.filter(c => stage(c) === 'Live').length;
        const month = sum(last30.filter(b => ids.has(b.campaignId)), b => num(b.count));
        const bookings = sum(list, c => of(c).bookings);
        const value = sum(list, c => of(c).value);
        const spent = sum(list, c => of(c).spent);
        const leads = data.leads.filter(l => ids.has(l.campaignId));
        const budget = sum(list, c => num(c.approvedBudget));
        return [
          { label: 'Live campaigns', value: String(live), note: `${list.filter(c => stage(c) === 'In approval').length} more in approval`, tone: 'ok', icon: 'mega', tab: 'Live' },
          { label: 'Bookings from campaigns', value: compact(month), note: 'Last 30 days', tone: month ? 'ok' : 'nu', icon: 'ticket' },
          { label: 'Cost per booking', value: bookings && spent ? money(spent / bookings) : '—', note: bookings ? 'Paid spend ÷ bookings' : 'No bookings recorded yet', tone: 'in', icon: 'coins' },
          { label: 'Return on spend', value: spent && value ? `${(value / spent).toFixed(1)}×` : '—', note: 'Booking value ÷ spend', tone: !spent ? 'nu' : value >= spent ? 'ok' : 'at', icon: 'chart' },
          { label: 'Leads', value: compact(leads.length), note: leads.length ? `${percent(leads.filter(l => l.bookedAt).length, leads.length)} became bookings` : 'None from a campaign yet', tone: 'in', icon: 'users' },
          { label: 'Budget used', value: percent(spent, budget), note: budget ? `${short(spent)} of ${short(budget)}` : 'No approved budget yet', tone: !budget ? 'nu' : spent > budget ? 'cr' : 'at', icon: 'wallet' },
        ];
      },
      tabs: [
        ...['Draft', 'In approval', 'Live', 'Completed'].map(label => ({ label, match: (c: Rec) => stage(c) === label })),
        ...['Bookings', 'Awareness'].map(label => ({ label, match: (c: Rec) => c.goal === label })),
      ],
      filters: [{ key: 'goal', label: 'Goal', value: c => text(c.goal) }, { key: 'owner', label: 'Owner', value: c => person(c.owner) }, { key: 'channel', label: 'Channel', value: c => channelsOf(c)[0] || '' }],
      panels: list => {
        const goals = list.filter(c => ['Live', 'Paused', 'Completed'].includes(stage(c)) && num(c.target)).sort((a, b) => goalShare(b) - goalShare(a)).slice(0, 6);
        return <>
          <ChannelPanel bookings={last30} model={ATTRIBUTION[model]} />
          <Panel title="Goal reached" sub="Against the target set at approval" icon="target" empty={!goals.length && 'No live campaign with a target yet.'}>
            <Bars items={goals.map(c => ({
              key: text(c.id), label: `${text(c.name)} · ${compact(of(c).reached)} / ${compact(num(c.target))} ${UNIT[text(c.goal)] || ''}`,
              share: goalShare(c), text: `${Math.round(goalShare(c) * 100)}%`, tone: goalShare(c) >= 0.5 ? 'ok' : 'at',
            }))} />
          </Panel>
        </>;
      },
      views: [
        { label: 'Board', render: (list, open) => (
          <BoardView rows={list} open={open} stageOf={stage} face={face}
            stages={['Draft', 'In approval', 'Approved', 'Live', 'Paused', 'Completed', ...(list.some(c => stage(c) === 'Cancelled') ? ['Cancelled'] : [])]} />
        ) },
        { label: 'Calendar', render: (list, open) => (
          <MonthView items={list.flatMap(c => [['startDate', 'starts'], ['endDate', 'ends']].filter(([key]) => iso(c[key])).map(([key, word]) => ({
            id: `${c.id}-${key}`, date: iso(c[key]), title: `${text(c.name)} ${word}`, tone: TONE[stage(c)] || 'nu', open: () => open(c),
          })))} />
        ) },
      ],
      flow: ['Draft', 'Fund check', 'Marketing Manager', financeStep, 'Live', 'Results report'],
      flowStage: c => stage(c) === 'Draft' ? 'Draft' : stage(c) === 'In approval' ? (text(c.stage) === 'Finance' ? financeStep : 'Marketing Manager') : stage(c) === 'Completed' ? 'Results report' : stage(c) === 'Cancelled' ? 'Cancelled' : 'Live',
      extraButtons: [
        { label: 'Copy last year', icon: 'layers', disabledReason: copyable.all.length ? undefined : 'No approved campaign to copy yet.', form: {
          title: 'Copy last year', submit: 'Copy as draft',
          sections: [{ legend: 'Copy', fields: [{ name: 'campaign', label: 'Campaign to copy', kind: 'select', options: copyable.all, required: true }, { name: 'name', label: 'New name', required: true }] }],
          onValue: (name, v): Values => name === 'campaign' && !v.name ? { name: v.campaign } : {},
          hint: () => <p className="fnote">The dates move one year forward. Everything else is copied into a new draft.</p>,
          onSubmit: v => save('campaigns', { action: 'copy', id: copyable.id(v.campaign), name: v.name, year: true }, 'Copied as a draft'),
        } },
        { label: `Attribution: ${ATTRIBUTION[model]}`, icon: 'route', run: () => setModel(now => (now + 1) % ATTRIBUTION.length) },
      ],
      createLabel: 'New campaign', onCreate: () => undefined,
      form: {
        title: 'New campaign', sections, submit: 'Send for approval', hint: lineNote, flowNote: `Fund check → Marketing Manager → ${financeStep} → Live → Results report`,
        onSubmit: v => save('campaigns', { action: 'create', ...body(v) }, 'Sent for approval'), onDraft: v => save('campaigns', { action: 'draft', ...body(v) }, 'Saved as draft'),
      },
      edit: {
        title: 'Edit campaign', submit: 'Save changes', sections: editSections,
        values: c => ({
          name: text(c.name), goal: text(c.goal), target: num(c.target) ? text(c.target) : '', event: events.label(c.eventId), audience: text(c.audience), channels: channelsOf(c).filter(x => CAMPAIGN_CHANNELS.includes(x)).join(', '),
          startDate: iso(c.startDate), endDate: iso(c.endDate), budget: text(c.plannedBudget || planned(c) || ''), line: text(c.line), owner: text(c.owner) ? person(c.owner) : '', brief: text(c.brief || c.objectives),
        }),
        onSave: (c, v) => save('campaigns', { action: 'update', id: c.id, ...body(v), ...(v.owner === person(c.owner) ? { owner: c.owner } : {}) }, 'Campaign saved'),
      },
      canEdit: c => mayChange(c) && !['Completed', 'Cancelled'].includes(stage(c)),
      canDelete: c => !mayChange(c) ? false : stage(c) === 'Draft' || 'Only a draft can be deleted.', onDelete: c => save('campaigns', { action: 'delete', id: c.id }, 'Campaign deleted'),
      actions: [
        ...page.decisions('campaigns', decides),
        { label: 'Reject', tone: 'danger', show: decides, ask: { title: 'Reject this campaign', submit: 'Reject', fields: REASON }, run: (c, v) => save('campaigns', { action: 'reject', id: c.id, reason: v?.reason }, 'Rejected') },
        { label: 'Send for approval', tone: 'primary', show: c => stage(c) === 'Draft' && mayChange(c), run: c => save('campaigns', { action: 'submit', id: c.id }, 'Sent for approval') },
        { label: 'Pause', show: c => stage(c) === 'Live' && mayChange(c), run: c => save('campaigns', { action: 'pause', id: c.id }, 'Paused') },
        { label: 'Resume', show: c => stage(c) === 'Paused' && mayChange(c), run: c => save('campaigns', { action: 'resume', id: c.id }, 'Running again') },
        { label: 'Copy', show: () => page.staff, run: c => save('campaigns', { action: 'copy', id: c.id }, 'Copied as a draft') },
        { label: 'Record results', show: c => (running(c) || stage(c) === 'Completed') && mayChange(c), ask: {
          title: 'Record bookings', submit: 'Save results', note: 'Count the bookings that arrived through the tracking link of this campaign.', initial: c => ({ date: today, channel: channelsOf(c)[0] || '' }),
          fields: [
            { name: 'count', label: 'Bookings', kind: 'number', required: true }, { name: 'value', label: 'Booking value (AED)', kind: 'money' },
            { name: 'channel', label: 'Last channel before booking', kind: 'select', options: CAMPAIGN_CHANNELS, required: true },
            { name: 'firstChannel', label: 'First channel they saw', kind: 'select', options: CAMPAIGN_CHANNELS }, { name: 'date', label: 'Date', kind: 'date', required: true },
          ],
        }, run: (c, v) => save('campaigns', { action: 'results', id: c.id, ...v }, 'Results saved') },
        { label: 'Close with report', tone: 'primary', show: c => running(c) && mayChange(c), ask: {
          title: 'Close with report', submit: 'Close campaign',
          fields: [{ name: 'worked', label: 'What worked', kind: 'textarea', required: true }, { name: 'change', label: 'What to change next time', kind: 'textarea', required: true }],
        }, run: (c, v) => save('campaigns', { action: 'close', id: c.id, ...v }, 'Closed with a report') },
      ],
      ...page.extras(),
      more: c => {
        const n = of(c);
        const report = c.report as Rec | undefined;
        const left = iso(c.endDate) ? daysBetween(today, iso(c.endDate)) : 0;
        return [
          ['Audience', text(c.audience) || '—'], ['Channels', channelsOf(c).join(', ') || '—'],
          ['Target', num(c.target) ? `${compact(n.reached)} of ${compact(num(c.target))} ${UNIT[text(c.goal)] || ''}` : '—'],
          ['Cost per booking', n.bookings && n.spent ? money(n.spent / n.bookings) : '—'], ['Best channel', n.best],
          ['Tracking link', text(c.trackingLink) || 'Made when the campaign is approved'], ['Booking value', money(n.value)],
          ['Spend pacing', pacing(c, n.spent, today)], ['Journey', text(c.brief || c.objectives) || '—'],
          ['Budget', planned(c) ? `${money(planned(c))}${text(c.line) ? ` on ${text(c.line)}` : ''}` : '—'],
          ['Fund check', num(c.approvedBudget) ? `${money(campaignReserve(c, data.expenses, today))} still reserved` : 'Checked at approval'], ['Linked event', events.label(c.eventId) || 'None'],
          ...(stage(c) === 'Live' && iso(c.endDate) ? [['Time left', left >= 0 ? plural(left, 'day') : `Ended ${plural(-left, 'day')} ago. Close it with a report.`] as [string, string]] : []),
          ...(text(c.decisionReason) ? [['Reason given', text(c.decisionReason)] as [string, string]] : []),
          ...(report ? [['What worked', text(report.worked)], ['Change next time', text(report.change)]] as [string, string][] : []),
        ];
      },
    };
  }, [page, data, today, model, mayChange, person, people, save]);

  return <ProtoV2 label="Campaigns"><PageV2 config={config} rows={data.campaigns} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
