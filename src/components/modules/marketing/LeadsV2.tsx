'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { LEAD_ACTIVITIES, LEAD_TYPES, leadScore, leadStage, num, type Rec } from '@/lib/marketing-rules';
import { addDays, average, BoardView, dayText, iso, money, plural, short, stampText, sum, type CardFace, type Values } from '../projects/shared';
import { HOME, labelsOf, leadName, oldest, openLead, percent, REASON, text, useMarketing } from './useMarketing';

/* Marketing · Leads (09-Marketing--leads.html), over /api/marketing/leads. */

const TONE: Record<string, Tone> = { New: 'at', Contacted: 'in', 'Quote sent': 'in', Won: 'ok', Lost: 'cr' };
const STAGES = Object.keys(TONE);
const INTERESTS = ['Wadi walk', 'Kayak', 'Winter Camp', 'Snoopy Island boat', 'Night hike'];
const QUOTE: FormField[] = [
  { name: 'amount', label: 'Amount with 5% VAT (AED)', kind: 'money', required: true }, { name: 'validUntil', label: 'Valid until', kind: 'date', required: true },
  { name: 'note', label: 'What is offered', kind: 'textarea', required: true, wide: true },
];

export default function LeadsV2() {
  const page = useMarketing();
  const { data, today, year, mayChange, person, save, campaigns } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const score = (l: Rec) => leadScore(l, data.settings);
    const contactName = (l: Rec) => text(l.contact) || [text(l.firstName), text(l.lastName)].filter(Boolean).join(' ');
    const worth = (l: Rec) => num(l.estimatedValue);
    const quotable = labelsOf(data.leads.filter(openLead), leadName);
    const fields: FormField[] = [
      { name: 'company', label: 'Organisation', required: true }, { name: 'type', label: 'Type', kind: 'select', options: LEAD_TYPES, required: true },
      { name: 'contact', label: 'Contact name', required: true }, { name: 'phone', label: 'Phone', required: true }, { name: 'email', label: 'Email' },
      { name: 'interest', label: 'Interest', kind: 'select', options: INTERESTS, required: true }, { name: 'people', label: 'People', kind: 'number', required: true }, { name: 'preferredDate', label: 'Preferred date', kind: 'date' },
      { name: 'campaign', label: 'Came from campaign', kind: 'select', options: page.campaignLabels(['Approved', 'Live', 'Paused', 'Completed']) }, { name: 'value', label: 'Expected value (AED)', kind: 'money' },
    ];
    const body = (v: Values): Rec => { const { campaign, ...rest } = v; return { ...rest, campaignId: campaigns.id(campaign) }; };
    const face = (l: Rec): CardFace => ({
      id: text(l.id), title: leadName(l), status: leadStage(l), tone: TONE[leadStage(l)] || 'nu',
      lines: [['Score', `${score(l).band} · ${score(l).score}`], ['People', num(l.people) ? String(num(l.people)) : '—'], ['Value', worth(l) ? money(worth(l)) : '—'], ['Next', text(l.nextStep) || '—']],
    });
    return {
      title: 'Leads & Groups', purpose: 'Marketing · group, school, corporate and hotel partner enquiries from first contact to booking',
      crumb: 'Leads & Groups', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      idOf: l => text(l.id), detailRef: l => [text(l.type), contactName(l)].filter(Boolean).join(' · ') || 'Lead', detailTitle: leadName, statusOf: leadStage, statusTone: TONE, dateOf: l => iso(l.createdAt),
      searchText: l => [leadName(l), contactName(l), l.email, l.phone, l.type, l.interest, person(l.owner), l.nextStep].join(' '),
      listTitle: 'Leads', emptyText: 'No leads yet. Add the first one with New lead.',
      columns: [
        { key: 'company', label: 'Lead', value: leadName }, { key: 'type', label: 'Type' }, { key: 'score', label: 'Score', value: l => `${score(l).band} · ${score(l).score}` }, { key: 'interest', label: 'Interest' },
        { key: 'people', label: 'People', kind: 'num' }, { key: 'estimatedValue', label: 'Value', kind: 'money' }, { key: 'owner', label: 'Owner', kind: 'person', value: l => person(l.owner) },
        { key: 'nextStep', label: 'Next step' }, { key: 'status', label: 'Status', kind: 'status', value: leadStage },
      ],
      kpis: list => {
        const live = list.filter(openLead);
        const quoted = list.filter(l => leadStage(l) === 'Quote sent');
        const won = list.filter(l => leadStage(l) === 'Won' && text(l.wonAt || l.updatedAt).startsWith(year));
        const hot = live.filter(l => score(l).band === 'Hot').length;
        const groups = list.map(l => num(l.people)).filter(Boolean);
        // Only leads a day old or already answered can be judged.
        const judged = list.filter(l => l.firstContactAt || iso(l.createdAt) < addDays(today, -1));
        const quick = judged.filter(l => l.firstContactAt && Date.parse(text(l.firstContactAt)) - Date.parse(text(l.createdAt)) <= 86400000).length;
        return [
          { label: 'Open leads', value: String(live.length), note: `${short(sum(live, worth))} value`, tone: 'in', icon: 'users' },
          { label: 'Quotes waiting', value: String(quoted.length), note: quoted.length ? `Oldest ${plural(oldest(quoted, 'quotedAt', today), 'day')}` : 'None waiting', tone: quoted.length ? 'at' : 'ok', icon: 'file', tab: 'Quote sent' },
          { label: `Won · ${year}`, value: String(won.length), note: short(sum(won, worth)), tone: 'ok', icon: 'award', tab: 'Won' },
          { label: 'Hot leads', value: String(hot), note: 'Score 80+ · call today', tone: hot ? 'cr' : 'nu', icon: 'flag', tab: 'Hot' },
          { label: 'Average group', value: groups.length ? String(Math.round(average(groups))) : '—', note: 'people', tone: 'nu', icon: 'user' },
          { label: 'Reply within a day', value: percent(quick, judged.length), note: 'Target 90%', tone: !judged.length ? 'nu' : quick / judged.length >= 0.9 ? 'ok' : 'at', icon: 'clock' },
        ];
      },
      tabs: [
        { label: 'Hot', match: l => openLead(l) && score(l).band === 'Hot' }, ...STAGES.map(label => ({ label, match: (l: Rec) => leadStage(l) === label })),
        ...['School', 'Corporate'].map(label => ({ label, match: (l: Rec) => l.type === label })),
      ],
      filters: [{ key: 'type', label: 'Type', value: l => text(l.type) }, { key: 'owner', label: 'Owner', value: l => person(l.owner) }, { key: 'score', label: 'Score', value: l => score(l).band }],
      firstView: 'Board', viewOrder: ['Board', 'Table'],
      views: [{ label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={STAGES} stageOf={leadStage} face={face} /> }],
      flow: ['New', 'Contacted', 'Quote sent', 'Won', 'Booked'], flowStage: l => l.bookedAt ? 'Booked' : leadStage(l),
      extraButtons: [{ label: 'Send quote', icon: 'send', disabledReason: quotable.all.length ? undefined : 'No open lead to quote.', form: {
        title: 'Send quote', submit: 'Save quote', sections: [{ legend: 'Quote', fields: [{ name: 'lead', label: 'Lead', kind: 'select', options: quotable.all, required: true, wide: true }, ...QUOTE] }],
        onSubmit: v => save('leads', { action: 'quote', id: quotable.id(v.lead), amount: v.amount, validUntil: v.validUntil, note: v.note }, 'Quote saved'),
      } }],
      createLabel: 'New lead', onCreate: () => undefined,
      form: { title: 'New lead', submit: 'Save lead', sections: [{ legend: 'Lead', fields }], flowNote: 'New → Contacted → Quote sent → Won → Booked', onSubmit: v => save('leads', { action: 'create', ...body(v) }, 'Lead saved'), onDraft: v => save('leads', { action: 'draft', ...body(v) }, 'Saved as draft') },
      edit: {
        title: 'Edit lead', submit: 'Save changes', sections: [{ legend: 'Lead', fields }],
        values: l => ({ company: leadName(l), type: text(l.type), contact: contactName(l), phone: text(l.phone), email: text(l.email), interest: text(l.interest), people: num(l.people) ? text(l.people) : '', preferredDate: iso(l.preferredDate), campaign: campaigns.label(l.campaignId), value: worth(l) ? String(worth(l)) : '' }),
        onSave: (l, v) => save('leads', { action: 'update', id: l.id, ...body(v), source: l.source }, 'Lead saved'),
      },
      canEdit: () => true, canDelete: l => !mayChange(l) ? false : leadStage(l) === 'New' || 'Only a new lead can be deleted. Mark it as lost instead.', onDelete: l => save('leads', { action: 'delete', id: l.id }, 'Lead deleted'),
      actions: [
        { label: 'Log contact', show: openLead, ask: { title: 'Log contact', submit: 'Save', initial: l => ({ nextStep: text(l.nextStep) }), fields: [
          { name: 'kind', label: 'What happened', kind: 'select', options: LEAD_ACTIVITIES, required: true }, { name: 'note', label: 'Note', kind: 'textarea' }, { name: 'nextStep', label: 'Next step' }] },
          run: (l, v) => save('leads', { action: 'log', id: l.id, ...v }, 'Contact saved') },
        { label: 'Send quote', tone: 'primary', show: openLead, ask: { title: 'Send quote', submit: 'Save quote', note: 'The quote is kept with the lead. Send it from your email program.', fields: QUOTE, initial: l => ({ amount: worth(l) ? String(worth(l)) : '', validUntil: addDays(today, 14), note: [text(l.interest), num(l.people) ? `${num(l.people)} people` : ''].filter(Boolean).join(' · ') }) },
          run: (l, v) => save('leads', { action: 'quote', id: l.id, ...v }, 'Quote saved') },
        { label: 'Mark won', tone: 'primary', show: l => leadStage(l) === 'Quote sent', run: l => save('leads', { action: 'won', id: l.id }, 'Won. Create the booking next.') },
        { label: 'Mark lost', tone: 'danger', show: openLead, ask: { title: 'Mark lost', submit: 'Mark lost', fields: REASON }, run: (l, v) => save('leads', { action: 'lost', id: l.id, reason: v?.reason }, 'Marked as lost') },
        { label: 'Create booking', tone: 'primary', show: l => leadStage(l) === 'Won' && !l.bookedAt, ask: { title: 'Create booking', submit: 'Create booking', initial: l => ({ date: iso(l.preferredDate), value: String(worth(l) || '') }),
          fields: [{ name: 'date', label: 'Visit date', kind: 'date', required: true }, { name: 'value', label: 'Booking value (AED)', kind: 'money', required: true }] },
          run: (l, v) => save('leads', { action: 'book', id: l.id, ...v }, 'Booked') },
      ],
      ...page.extras(),
      more: l => {
        const quote = data.quotes.find(q => q.id === l.quoteId);
        const activity = Array.isArray(l.activity) ? l.activity as Rec[] : [];
        return [
          ['Contact', contactName(l) || '—'], ['Phone', text(l.phone) || '—'], ['Email', text(l.email) || '—'], ['Preferred date', dayText(l.preferredDate)],
          ['Why this score', score(l).reasons.join(' · ') || 'Nothing scored yet'], ['Came from', campaigns.label(l.campaignId) || text(l.source) || '—'],
          ...(quote ? [['Quote', `${money(num(quote.total))} · valid until ${dayText(quote.validUntil)}`] as [string, string]] : []), ...(l.bookedAt ? [['Booked for', dayText(l.visitDate)] as [string, string]] : []),
          ...(text(l.lostReason) ? [['Lost reason', text(l.lostReason)] as [string, string]] : []),
          ...activity.slice(-5).reverse().map((a): [string, string] => [text(a.kind), [stampText(a.date), text(a.note)].filter(Boolean).join(' · ')]),
        ];
      },
    };
  }, [page, data, today, year, mayChange, person, save, campaigns]);

  return <ProtoV2 label="Leads"><PageV2 config={config} rows={data.leads} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
