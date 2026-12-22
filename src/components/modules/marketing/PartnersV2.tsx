'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { num, PARTNER_KINDS, partnerStage, type Rec } from '@/lib/marketing-rules';
import { average, CardsView, dayText, iso, money, plural, sum } from '../projects/shared';
import { compact, HOME, labelsOf, REASON, text, useMarketing } from './useMarketing';

/* Marketing · Partners & Influencers (09-Marketing--partners.html), over /api/marketing/partners. */

const TONE: Record<string, Tone> = { Draft: 'nu', 'Under review': 'at', Approved: 'ok', 'Contract ending': 'at', Inactive: 'nu' };

export default function PartnersV2() {
  const page = useMarketing();
  const { data, today, year, manager, mayChange, save, campaigns } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (p: Rec) => partnerStage(p, today);
    const jobsOf = (p: Rec) => data.jobs.filter(j => j.partnerId === p.id).sort((a, b) => text(b.date).localeCompare(text(a.date)));
    const jobLabels = (p: Rec) => labelsOf(jobsOf(p), j => `${text(j.work)} · ${dayText(j.date)}`);
    const rating = (p: Rec) => { const rated = jobsOf(p).map(j => num(j.rating)).filter(Boolean); return rated.length ? average(rated) : 0; };
    const brought = (p: Rec) => sum(jobsOf(p), j => num(j.bookings));
    const last = (p: Rec) => { const [job] = jobsOf(p); return job ? `${text(job.work)} · ${dayText(job.date)}` : '—'; };
    const results = (p: Rec) => { const all = jobsOf(p); return all.length ? [plural(all.length, 'job'), brought(p) ? plural(brought(p), 'booking') : ''].filter(Boolean).join(' · ') : '—'; };
    const stars = (p: Rec) => rating(p) ? `${rating(p).toFixed(1)} / 5` : '—';
    const decides = (p: Rec) => stage(p) === 'Under review' && page.decides('Marketing Manager', p.createdBy);
    const disclosure = (p: Rec) => {
      if (p.category !== 'Influencer') return 'Not needed for this kind';
      const [job] = jobsOf(p).filter(j => j.disclosure);
      return !job ? 'Check before booking' : job.disclosure === 'Yes' ? '#ad used on the last job' : 'Missing on the last job. Ask them to add #ad.';
    };
    const fields: FormField[] = [
      { name: 'name', label: 'Name', required: true }, { name: 'category', label: 'Kind', kind: 'select', options: PARTNER_KINDS, required: true }, { name: 'services', label: 'Service', required: true },
      { name: 'followers', label: 'Followers', kind: 'number' }, { name: 'contactPerson', label: 'Contact', required: true }, { name: 'email', label: 'Email' }, { name: 'contractExpiry', label: 'Contract ends', kind: 'date' },
      { name: 'files', label: 'Contract', kind: 'file', wide: true },
    ];
    return {
      title: 'Partners & Influencers', purpose: 'Marketing · agencies, media, printers and influencers, with what each job brought in',
      crumb: 'Partners & Influencers', home: HOME, icon: 'truck', titleFirst: true, onRefresh: page.reload,
      idOf: p => text(p.id), detailRef: p => text(p.ref || p.id), detailTitle: p => text(p.name), statusOf: stage, statusTone: TONE, dateOf: p => iso(p.createdAt),
      searchText: p => [p.name, p.category, p.services, p.contactPerson, p.email, stage(p)].join(' '),
      listTitle: 'Partners', emptyText: 'No partners yet. Add the first one with Add partner.',
      columns: [
        { key: 'name', label: 'Partner' }, { key: 'category', label: 'Kind' }, { key: 'services', label: 'Service' }, { key: 'followers', label: 'Followers', kind: 'num', value: p => num(p.followers) ? compact(num(p.followers)) : '—' },
        { key: 'lastJob', label: 'Last job', value: last }, { key: 'results', label: 'Results', value: results }, { key: 'rating', label: 'Rating', value: stars }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const creators = list.filter(p => p.category === 'Influencer');
        const ending = list.filter(p => stage(p) === 'Contract ending');
        const review = list.filter(p => stage(p) === 'Under review');
        const jobs = creators.flatMap(jobsOf).filter(j => text(j.date).startsWith(year));
        const bookings = sum(jobs, j => num(j.bookings));
        const cost = sum(jobs.filter(j => j.status === 'Done'), j => num(j.cost));
        const rated = list.map(rating).filter(Boolean);
        return [
          { label: 'Partners', value: String(list.length), note: plural(creators.length, 'influencer'), tone: 'in', icon: 'users' },
          { label: 'Contracts ending · 30 days', value: String(ending.length), note: ending[0] ? text(ending[0].name) : 'None ending soon', tone: ending.length ? 'at' : 'ok', icon: 'cal', tab: 'Contract ending' },
          { label: `Influencer bookings · ${year}`, value: compact(bookings), note: 'From rated jobs', tone: bookings ? 'ok' : 'nu', icon: 'ticket', tab: 'Influencer' },
          { label: 'Cost per influencer booking', value: bookings && cost ? money(cost / bookings) : '—', note: 'Job cost ÷ bookings', tone: 'nu', icon: 'coins' },
          { label: 'Average rating', value: rated.length ? `${average(rated).toFixed(1)} / 5` : '—', note: rated.length ? `${plural(rated.length, 'partner')} rated` : 'No job rated yet', tone: !rated.length ? 'nu' : average(rated) >= 4 ? 'ok' : 'at', icon: 'star' },
          { label: 'Under review', value: String(review.length), note: review[0] ? text(review[0].name) : 'None waiting', tone: review.length ? 'at' : 'ok', icon: 'clock' },
        ];
      },
      tabs: [...['Agency', 'Influencer', 'Media', 'Printer'].map(label => ({ label, match: (p: Rec) => p.category === label })), { label: 'Contract ending', match: p => stage(p) === 'Contract ending' }],
      filters: [{ key: 'kind', label: 'Kind', value: p => text(p.category) }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={p => ({
        id: text(p.id), title: text(p.name), ref: text(p.category), status: stage(p), tone: TONE[stage(p)] || 'nu', lines: [['Service', text(p.services) || '—'], ['Followers', num(p.followers) ? compact(num(p.followers)) : '—'], ['Results', results(p)], ['Rating', stars(p)]],
      })} /> }],
      createLabel: 'Add partner', onCreate: () => undefined,
      form: { title: 'Add partner', submit: 'Save', sections: [{ legend: 'Partner', fields }], flowNote: 'Under review → Marketing Manager → Approved', onSubmit: v => save('partners', { action: 'create', ...v }, 'Saved. The Marketing Manager reviews it.'), onDraft: v => save('partners', { action: 'draft', ...v }, 'Saved as draft') },
      edit: { title: 'Edit partner', submit: 'Save changes', sections: [{ legend: 'Partner', fields }], values: p => ({ name: text(p.name), category: text(p.category), services: text(p.services), followers: num(p.followers) ? text(p.followers) : '', contactPerson: text(p.contactPerson), email: text(p.email), contractExpiry: iso(p.contractExpiry) }),
        onSave: (p, v) => save('partners', { action: 'update', id: p.id, ...v }, 'Partner saved') },
      canEdit: p => mayChange(p), canDelete: p => !mayChange(p) ? false : stage(p) === 'Draft' || 'Only a draft can be deleted. Make the partner inactive instead.', onDelete: p => save('partners', { action: 'delete', id: p.id }, 'Partner deleted'),
      actions: [
        ...page.decisions('partners', decides),
        { label: 'Reject', tone: 'danger', show: decides, ask: { title: 'Reject this partner', submit: 'Reject', fields: REASON }, run: (p, v) => save('partners', { action: 'reject', id: p.id, reason: v?.reason }, 'Rejected') },
        { label: 'Send for review', tone: 'primary', show: p => stage(p) === 'Draft' && mayChange(p), run: p => save('partners', { action: 'submit', id: p.id }, 'Sent for review') },
        { label: 'Book job', tone: 'primary', show: p => ['Approved', 'Contract ending'].includes(stage(p)), ask: { title: 'Book job', submit: 'Book', initial: () => ({ date: today }), note: 'This plans the job. Its payment goes through Spend & Budget.',
          fields: [{ name: 'work', label: 'Work', required: true }, { name: 'campaign', label: 'Campaign', kind: 'select', options: page.campaignLabels() }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'cost', label: 'Agreed cost (AED)', kind: 'money' }] },
          run: (p, v) => save('partners', { action: 'job', id: p.id, work: v?.work, date: v?.date, cost: v?.cost, campaignId: campaigns.id(v?.campaign) }, 'Job booked') },
        { label: 'Rate job', show: p => jobsOf(p).length > 0, ask: { title: 'Rate job', submit: 'Save rating',
          fields: p => [{ name: 'job', label: 'Job', kind: 'select', options: jobLabels(p).all, required: true }, { name: 'rating', label: 'Rating', kind: 'select', options: ['5', '4', '3', '2', '1'], required: true }, { name: 'bookings', label: 'Bookings it brought', kind: 'number' },
            ...(p.category === 'Influencer' ? [{ name: 'disclosure', label: 'Posts carried the #ad label', kind: 'select' as const, options: ['Yes', 'No'], required: true }] : [])] },
          run: (p, v) => save('partners', { action: 'rate', id: p.id, jobId: jobLabels(p).id(v?.job), rating: v?.rating, bookings: v?.bookings, disclosure: v?.disclosure }, 'Rating saved') },
        { label: 'Renew contract', show: p => manager && ['Approved', 'Contract ending'].includes(stage(p)), ask: { title: 'Renew contract', submit: 'Renew', fields: [{ name: 'expiry', label: 'New end date', kind: 'date', required: true }, { name: 'files', label: 'New contract', kind: 'file' }] },
          run: (p, v) => save('partners', { action: 'renew', id: p.id, ...v }, 'Contract renewed') },
        { label: 'Make inactive', show: p => manager && ['Approved', 'Contract ending'].includes(stage(p)), run: p => save('partners', { action: 'active', id: p.id }, 'Inactive') },
        { label: 'Review again', show: p => manager && stage(p) === 'Inactive', run: p => save('partners', { action: 'active', id: p.id }, 'Back under review') },
      ],
      ...page.extras(),
      more: p => [
        ['Contract', iso(p.contractExpiry) ? `${iso(p.contractExpiry) < today ? 'Ended' : 'Ends'} ${dayText(p.contractExpiry)}` : 'No end date'], ['Disclosure', disclosure(p)], ['Contact', [text(p.contactPerson), text(p.email)].filter(Boolean).join(' · ') || '—'],
        ...jobsOf(p).slice(0, 5).map((j): [string, string] => [text(j.id), [text(j.work), dayText(j.date), num(j.cost) ? money(num(j.cost)) : '', j.rating ? `${num(j.rating)} / 5` : 'Not rated yet'].filter(Boolean).join(' · ')]),
        ...(text(p.decisionReason) ? [['Reason given', text(p.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, manager, mayChange, save, campaigns]);

  return <ProtoV2 label="Partners and influencers"><PageV2 config={config} rows={data.partners} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
