'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { AID_LEVELS, day, guideStage, HEAD, hoursThisYear, LANGUAGES, listOf, pauseReason, shiftDays, shiftMonths, text, TRAINING_HOURS, type Rec } from '@/lib/services-rules';
import { suggest } from '../assets/parts';
import { REASON } from '../marketing/useMarketing';
import { average, CardsView, dayText, plural, type Values } from '../projects/shared';
import { guideCard } from './parts';
import { HOME, useServices } from './useServices';

/* Services · Guide Licences (16-Services--guides.html). */

const TONE: Record<string, Tone> = { Licensed: 'ok', 'Renewal due': 'at', Suspended: 'cr', Applied: 'nu', Rejected: 'cr' };

export default function GuidesV2() {
  const page = useServices();
  const { data, today, year, save, head, decides } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (g: Rec) => guideStage(g, today);
    const at = (...stages: string[]) => (g: Rec) => stages.includes(stage(g));
    const act = (action: string) => (g: Rec, v?: Values) => save('guides', { ...v, action, id: g.id });
    const hours = (g: Rec) => hoursThisYear(g.id, data.guideHours, year);
    const langs = (g: Rec) => listOf(g.languages).join(', ') || 'Not recorded';
    const aid = (g: Rec) => !day(g.aidUntil) ? 'Not recorded' : day(g.aidUntil) < today ? `Expired ${dayText(g.aidUntil)}` : `${text(g.aidLevel)} · ${dayText(g.aidUntil)}`;
    const waits = (g: Rec) => at('Applied')(g) && !g.returnReason && decides(HEAD, g.createdBy);
    const licensed = (g: Rec) => ['Licensed', 'Approved'].includes(text(g.status));
    const nextYear = (from: string) => shiftDays(shiftMonths(from, 12), -1);
    const who: FormField[] = [{ name: 'name', label: 'Name', required: true }, { name: 'company', label: 'Company', required: true, render: suggest(data.operators.map(o => text(o.name))) }, { name: 'languages', label: 'Languages', kind: 'select', multiple: true, options: LANGUAGES, required: true }, { name: 'mobile', label: 'Mobile' }];
    const aidFields: FormField[] = [{ name: 'aidLevel', label: 'First aid level', kind: 'select', options: AID_LEVELS, required: true }, { name: 'aidUntil', label: 'First aid expiry', kind: 'date', required: true }];
    return {
      title: 'Guide Licences', purpose: 'Services · licensed guides with languages, first aid, training hours and renewal; a licence pauses by itself if first aid expires', crumb: 'Guide Licences', home: HOME, icon: 'user', titleFirst: true, onRefresh: page.reload,
      idOf: g => text(g.id), detailRef: g => text(g.licenceNo) || text(g.id), detailTitle: g => text(g.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: g => [g.name, g.licenceNo, g.id, g.company, langs(g)].map(text).join(' '), listTitle: 'Guides', emptyText: 'No guide yet. Start with Register guide.',
      columns: [
        { key: 'name', label: 'Guide', kind: 'person' }, { key: 'licenceNo', label: 'Licence no.', kind: 'ref', value: g => text(g.licenceNo) || '—' }, { key: 'company', label: 'Company', value: g => text(g.company) || '—' }, { key: 'languages', label: 'Languages', value: langs }, { key: 'aid', label: 'First aid', value: aid },
        { key: 'expiryDate', label: 'Licence expires', kind: 'date', value: g => day(g.expiryDate) ? dayText(g.expiryDate) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const live = list.filter(at('Licensed', 'Renewal due'));
        const due = list.filter(at('Renewal due')).length;
        const paused = list.filter(at('Suspended'));
        const noAid = paused.filter(g => /First aid/.test(pauseReason(g, today))).length;
        const spoken = new Set(live.flatMap(g => listOf(g.languages)));
        const mean = average(live.map(hours));
        const applied = list.filter(at('Applied')).length;
        return [
          { label: 'Licensed guides', value: String(live.length), note: live.length ? `With ${plural(new Set(live.map(g => text(g.company))).size, 'operator')}` : 'None yet', tone: live.length ? 'ok' : 'nu', icon: 'user', tab: 'Licensed' },
          { label: 'Renewal due · 60 days', value: String(due), note: due ? 'Renew before the last day' : 'None', tone: due ? 'at' : 'ok', icon: 'refresh', tab: 'Renewal due' },
          { label: 'Suspended', value: String(paused.length), note: noAid ? `${noAid} with first aid expired` : paused.length ? 'See the reason in each' : 'None', tone: paused.length ? 'cr' : 'ok', icon: 'alert', tab: 'Suspended' },
          { label: 'Languages', value: String(spoken.size), note: [...spoken].slice(0, 3).join(', ') || 'None recorded', tone: spoken.size ? 'in' : 'nu', icon: 'globe' },
          { label: 'Training hours (avg)', value: live.length ? String(Math.round(mean * 10) / 10) : '—', note: `Need ${TRAINING_HOURS} a year`, tone: !live.length ? 'nu' : mean >= TRAINING_HOURS ? 'ok' : 'at', icon: 'book' },
          { label: 'Applications', value: String(applied), note: applied ? `Waiting for the ${page.seatName(HEAD)}` : 'Nothing waiting', tone: applied ? 'at' : 'ok', icon: 'inbox', tab: 'Applied' },
        ];
      },
      tabs: ['Licensed', 'Renewal due', 'Suspended', 'Applied'].map(label => ({ label, match: at(label) })), filters: [{ key: 'company', label: 'Company', value: g => text(g.company) || 'Not recorded' }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={g => ({ id: text(g.id), title: text(g.name), ref: text(g.licenceNo) || text(g.id), status: stage(g), tone: TONE[stage(g)], lines: [['Company', text(g.company) || '—'], ['Languages', langs(g)], ['First aid', aid(g)]] })} /> }],
      flow: ['Applied', 'Checks', 'Licensed', 'Renewal'], flowStage: g => ({ Applied: g.returnReason ? 'Applied' : 'Checks', Licensed: 'Licensed', Suspended: 'Licensed', 'Renewal due': 'Renewal' } as Record<string, string>)[stage(g)] || '',
      extraButtons: [{ label: 'Guide card with QR', icon: 'qr', ...(data.guides.some(licensed) ? {} : { disabledReason: 'No guide is licensed yet.' }), form: {
        title: 'Guide card with QR', submit: 'Print card', sections: [{ legend: 'Card', fields: [{ name: 'guide', label: 'Guide', kind: 'select', options: data.guides.filter(licensed).map(g => page.guides.label(g.id)), required: true }] }],
        onSubmit: v => { const guide = data.guides.find(g => g.id === page.guides.id(v.guide)); return guide ? guideCard(page, guide) : { error: 'Choose the guide.' }; },
      } }],
      createLabel: 'Register guide', onCreate: () => undefined,
      form: { title: 'Register guide', submit: 'Send', flowNote: 'Applied → Checks → Licensed → Renewal', sections: [{ legend: 'Guide', fields: [...who, { name: 'aidFile', label: 'First aid certificate', kind: 'file', required: true }, ...aidFields, { name: 'idFile', label: 'Emirates ID', kind: 'file', required: true }, { name: 'photoFile', label: 'Photo', kind: 'file', required: true }] }], onSubmit: v => save('guides', { ...v, action: 'create' }) },
      edit: { title: 'Edit guide', submit: 'Save changes', sections: [{ legend: 'Guide', fields: [...who, page.siteField({ required: false, label: 'Sites allowed' }), { name: 'files', label: 'More documents', kind: 'file', wide: true }] }],
        values: g => ({ name: text(g.name), company: text(g.company), languages: listOf(g.languages).join(', '), mobile: text(g.mobile), sites: listOf(g.sites).join(', '), files: '' }), onSave: (g, v) => save('guides', { ...v, action: 'update', id: g.id }) },
      canEdit: g => page.staff && !at('Rejected')(g), onDelete: g => save('guides', { action: 'delete', id: g.id }, 'Guide deleted'),
      canDelete: g => !at('Applied', 'Rejected')(g) ? 'A licensed guide stays in the register.' : page.mayChange(g) || `Only the person who registered the guide or the ${page.seatName(HEAD)} can delete it.`,
      actions: [
        { label: 'Approve', tone: 'primary', show: waits, ask: { title: 'Approve guide licence', submit: 'Approve', note: 'Check the first aid certificate, the Emirates ID and the photo in Documents first.', initial: () => ({ expiryDate: nextYear(today) }), fields: [{ name: 'expiryDate', label: 'Licence valid until', kind: 'date', required: true }] }, run: act('approve') },
        { label: 'Return', show: waits, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: act('return') },
        { label: 'Reject', tone: 'danger', show: waits, ask: { title: 'Reject guide', submit: 'Reject', fields: REASON }, run: act('reject') },
        { label: 'New first aid certificate', tone: 'primary', show: g => !at('Rejected')(g), ask: { title: 'New first aid certificate', submit: 'Save certificate', initial: g => ({ aidLevel: text(g.aidLevel) }), fields: [...aidFields, { name: 'files', label: 'Certificate', kind: 'file', required: true }] }, run: act('first-aid') },
        { label: 'Renew', tone: 'primary', show: g => head && licensed(g) && (at('Renewal due')(g) || day(g.expiryDate) < today), ask: { title: 'Renew licence', submit: 'Renew', note: `The guide needs ${TRAINING_HOURS} training hours in the last 12 months and valid first aid.`, initial: g => ({ expiryDate: nextYear(day(g.expiryDate) > today ? shiftDays(day(g.expiryDate), 1) : today) }), fields: [{ name: 'expiryDate', label: 'Licence valid until', kind: 'date', required: true }] }, run: act('renew') },
        { label: 'Add training hours', show: licensed, ask: { title: 'Add training hours', submit: 'Save hours', initial: () => ({ date: today }), fields: [{ name: 'course', label: 'Training', required: true }, { name: 'hours', label: 'Hours', kind: 'number', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }] }, run: act('hours') },
        { label: 'Print card', show: g => licensed(g) || g.status === 'Suspended', run: g => guideCard(page, g) },
        { label: 'Suspend', tone: 'danger', show: g => head && licensed(g), ask: { title: 'Suspend guide', submit: 'Suspend', fields: REASON }, run: act('suspend') },
        { label: 'End suspension', show: g => head && g.status === 'Suspended', ask: { title: 'End suspension', submit: 'End suspension', fields: REASON }, run: act('lift') },
      ],
      ...page.extras<Rec>(),
      more: g => {
        const list: [string, unknown][] = [
          ['Why suspended', at('Suspended')(g) ? `${pauseReason(g, today)}${g.status === 'Suspended' ? '' : '. It opens again by itself when the papers are in date.'}` : ''], ['Training hours this year', `${hours(g)} of ${TRAINING_HOURS}`], ['Sites allowed', listOf(g.sites).join(', ') || 'Not recorded'], ['Mobile', g.mobile],
          ...data.guideHours.filter(h => h.guideId === g.id).slice(-5).map((h): [string, unknown] => [`Training ${dayText(h.date)}`, `${text(h.course)} · ${plural(Number(h.hours), 'hour')}`]), ['Returned', at('Applied')(g) ? g.returnReason : ''], ['Rejected because', at('Rejected')(g) ? g.rejectReason : ''], ['Registered', day(g.registeredDate) ? dayText(g.registeredDate) : ''], ['Note', g.notes],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, head, decides]);

  return <ProtoV2 label="Guide licences"><PageV2 config={config} rows={data.guides} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
