'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { OFFENCES } from '@/lib/destination-rules';
import { ANSWERS, answersOf, CHECKLIST_FOR, CHECKLISTS, day, FOLLOW_SOON, gap, HEAD, inspectionStage, num, permitActive, permitRef, plain, problemsOf, riskScore, SEVERITIES, sitesOf, text, VAT_CHOICES, type Rec } from '@/lib/services-rules';
import { PlaceMap } from '../destination/useDestination';
import { esc, htmlTable, PanelButtons, printPage, useAsk } from '../events/useEvents';
import { percent, REASON } from '../marketing/useMarketing';
import { dayText, Facts, money, MonthView, Panel, plural, stampText, sum, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · Inspections & Violations (16-Services--inspections.html). */

const TONE: Record<string, Tone> = { Scheduled: 'in', Passed: 'ok', Failed: 'cr', 'Follow-up due': 'at', Closed: 'nu' };
const FLOW = ['Scheduled', 'On site', 'Result', 'Follow-up', 'Closed'];

export default function InspectionsV2() {
  const page = useServices();
  const { ask, node } = useAsk();
  const { data, today, year, month, save, people, permits, riskOf, stage: permitNow, decides } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (i: Rec) => inspectionStage(i, today);
    const at = (...stages: string[]) => (i: Rec) => stages.includes(stage(i));
    const permitOf = (i: Rec) => page.permitOf(i.permitId);
    const checkOf = (i: Rec) => data.violations.filter(v => v.inspectionId === i.id);
    const openFine = (i: Rec) => checkOf(i).find(v => v.type === 'Fine' && v.fineStatus === 'Confirmed' && !v.invoiceId);
    const siteOf = (i: Rec) => data.sites.find(site => site.id === i.siteId || plain(site.name) === plain(i.site));
    const act = (action: string) => (i: Rec, v?: Values) => save('inspections', { ...v, action, id: i.id });
    // The holders with the strongest reasons for a visit come first.
    const risk = new Map(data.permits.filter(p => ['Issued', 'Renewal due', 'Expired', 'Suspended'].includes(permitNow(p))).map(p => [p, riskOf(p)] as const));
    const visit = [...risk].sort((a, b) => riskScore(b[1]) - riskScore(a[1]));
    const holders = [...new Set(visit.map(([p]) => text(p.company)))];
    const permitsFor = (holder: unknown) => visit.filter(([p]) => text(p.company) === holder).map(([p]) => permits.label(p.id));
    const fields: FormField[] = [
      { name: 'holder', label: 'Holder', kind: 'select', options: holders, required: true }, { name: 'permit', label: 'Permit', kind: 'select', optionsOf: v => permitsFor(v.holder), required: true }, page.placeField(),
      { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'inspector', label: 'Inspector', kind: 'select', options: people, required: true }, { name: 'checklist', label: 'Checklist', kind: 'select', options: Object.keys(CHECKLISTS), required: true },
    ];
    const fill = (name: string, v: Values): Values => {
      const permit = name === 'holder' ? permitsFor(v.holder)[0] : name === 'permit' ? v.permit : '';
      const row = page.permitOf(permits.id(permit));
      const sites = row && Array.isArray(row.sites) ? row.sites.map(text) : [];
      return { ...(name === 'holder' ? { permit: permit || '' } : {}), ...(row ? { checklist: CHECKLIST_FOR[text(row.type)] || v.checklist || '', ...(sites.length === 1 && sites[0] !== 'All sites' ? { site: sites[0] } : {}) } : {}) };
    };
    const body = (v: Values): Rec => ({ ...v, permitId: permits.id(v.permit) });
    const hint = (v: Values) => {
      const row = page.permitOf(permits.id(v.permit));
      if (!row) return <p className="fnote">Holders with the most reasons for a visit are at the top of the list.</p>;
      const reasons = riskOf(row);
      return <p className="fnote">{`${permitRef(row)}: ${permitNow(row)}, sites: ${sitesOf(row)}. `}{reasons.length ? `Why visit: ${reasons.join(', ')}.` : 'No special reason. A normal check.'}</p>;
    };
    const fineFields = (i: Rec): FormField[] => [
      { name: 'severity', label: 'Severity', kind: 'select', options: SEVERITIES, required: true }, { name: 'offence', label: 'Offence', kind: 'select', options: OFFENCES, required: true }, { name: 'offender', label: 'Person or company', required: true }, { name: 'idNo', label: 'ID or trade licence no.', required: true },
      { name: 'phone', label: 'Phone', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'note', label: `What happened at ${text(i.site)}`, kind: 'textarea', required: true }, { name: 'files', label: 'Photos', kind: 'file', required: true },
    ];
    const reviews = data.reviews.filter(r => r.status === 'Open');
    const reviewText = (r: Rec) => `${text(r.holder)} · ${permitRef(page.permitOf(r.permitId) || { id: r.permitId })}`;
    return {
      title: 'Inspections & Violations', purpose: 'Services · site checks of permit holders with a checklist, photos as evidence, warnings, fines and suspensions', crumb: 'Inspections & Violations', home: HOME, icon: 'check', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailTitle: i => `${text(i.checklist)} check · ${text(i.holder)}`, statusOf: stage, statusTone: TONE, dateOf: i => day(i.date), searchText: i => [i.id, i.holder, i.site, i.inspector, i.checklist, i.permitNo].map(text).join(' '), listTitle: 'Inspections', emptyText: 'No site check yet. Start with Plan inspection.',
      note: 'Fines on sites are recorded once, in the Destinations fines table, and linked here. Two serious violations within 12 months start a suspension review.',
      columns: [
        { key: 'checklist', label: 'Inspection', value: i => `${text(i.checklist)} check` }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'holder', label: 'Holder', clamp: true }, { key: 'site', label: 'Site', clamp: true }, { key: 'date', label: 'Date', kind: 'date', value: i => dayText(i.date) }, { key: 'inspector', label: 'Inspector', kind: 'person' },
        { key: 'result', label: 'Result', value: i => i.result === 'Failed' ? problemsOf(i).length > 1 ? `${problemsOf(i).length} problems` : problemsOf(i)[0] || 'Problem' : i.result ? 'All good' : '—', clamp: true }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const now = list.filter(i => day(i.date).startsWith(month));
        const done = list.filter(i => i.doneAt && day(i.date).startsWith(year));
        const passed = done.filter(i => i.result === 'Passed').length;
        const follow = list.filter(at('Follow-up due'));
        const next = follow.map(i => day(i.followUp)).sort()[0];
        const fines = data.violations.filter(v => v.type === 'Fine' && v.status !== 'Cancelled' && day(v.date).startsWith(year));
        const picked = list.filter(i => day(i.date).startsWith(year));
        const risky = picked.filter(i => i.fromRisk).length;
        return [
          { label: 'This month', value: String(now.length), note: now.length ? `${now.filter(i => i.doneAt).length} done` : 'None planned', tone: now.length ? 'in' : 'nu', icon: 'check' },
          { label: 'Passed first time', value: percent(passed, done.length), note: done.length ? `${passed} of ${done.length}` : 'No result yet', tone: !done.length ? 'nu' : passed / done.length >= 0.9 ? 'ok' : 'at', icon: 'award', tab: 'Passed' },
          { label: 'Follow-ups due', value: String(follow.length), note: next ? gap(today, next) < 0 ? 'Late' : `Next ${dayText(next, false)}` : `None in ${FOLLOW_SOON} days`, tone: follow.length ? next && next < today ? 'cr' : 'at' : 'ok', icon: 'clock', tab: 'Follow-up due' },
          { label: `Fines · ${year}`, value: money(sum(fines, v => num(v.amount))), note: plural(fines.length, 'fine'), tone: fines.length ? 'at' : 'nu', icon: 'flag' },
          { label: 'Suspension reviews', value: String(reviews.length), note: reviews.length > 1 ? `${text(reviews[0].holder)} and ${reviews.length - 1} more` : text(reviews[0]?.holder) || 'None open', tone: reviews.length ? 'cr' : 'ok', icon: 'shield' },
          { label: 'Checked from a risk list', value: percent(risky, picked.length), note: 'Not only random', tone: picked.length ? 'in' : 'nu', icon: 'target' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: at(label) })), filters: [{ key: 'site', label: 'Site', value: i => text(i.site) }, { key: 'inspector', label: 'Inspector', value: i => text(i.inspector) }],
      views: [
        { label: 'Calendar', render: (list, open) => <MonthView items={list.map(i => ({ id: text(i.id), date: day(i.date), title: `${text(i.holder)}, ${text(i.site)}`, tone: TONE[stage(i)], open: () => open(i) }))} /> },
        { label: 'Map', render: (list, open) => <PlaceMap help="Add latitude and longitude on the Destinations Sites page." points={list.map(i => ({ id: text(i.id), site: siteOf(i), label: text(i.site), note: `${text(i.holder)}, ${dayText(i.date, false)}`, tone: TONE[stage(i)], open: () => open(i) }))} /> },
      ],
      panelColumns: 1,
      ...(reviews.length ? { panels: () => <Panel title="Suspension reviews" sub="The manager decides if the permit is suspended" icon="shield"><>
        <Facts items={reviews.map(r => [reviewText(r), `${text(r.why)} · since ${dayText(r.since)}`])} />
        <PanelButtons items={reviews.filter(r => decides(HEAD, ...(r.manual ? [r.createdBy] : []))).slice(0, 4).flatMap(r => [
          { label: `Suspend ${text(r.holder)}`, icon: 'lock' as const, run: () => ask({ title: `Suspend ${text(r.holder)}`, submit: 'Suspend permit', note: text(r.why), fields: REASON, onSave: v => save('inspections', { ...v, action: 'approve', id: r.id }) }) },
          { label: `Keep ${text(r.holder)} valid`, icon: 'check' as const, run: () => ask({ title: `Keep ${text(r.holder)} valid`, submit: 'Keep valid', note: text(r.why), fields: REASON, onSave: v => save('inspections', { ...v, action: 'reject', id: r.id }) }) },
        ])} />
      </></Panel> } : {}),
      flow: FLOW, flowStage: i => ({ Scheduled: day(i.date) === today ? 'On site' : 'Scheduled', Passed: 'Closed', Failed: 'Result', 'Follow-up due': 'Follow-up', Closed: 'Closed' } as Record<string, string>)[stage(i)],
      extraButtons: [{ label: 'Inspector route for the day', icon: 'route', form: {
        title: 'Inspector route for the day', submit: 'Print route', sections: [{ legend: 'Route', fields: [{ name: 'inspector', label: 'Inspector', kind: 'select', options: [...new Set(data.inspections.filter(at('Scheduled', 'Failed', 'Follow-up due')).map(i => text(i.inspector)))], required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }] }],
        onSubmit: v => {
          const stops = data.inspections.filter(i => i.inspector === v.inspector && (at('Scheduled')(i) ? day(i.date) === v.date : at('Failed', 'Follow-up due')(i) && day(i.followUp) === v.date))
            .sort((a, b) => num(siteOf(b)?.latitude) - num(siteOf(a)?.latitude) || text(a.site).localeCompare(text(b.site)));
          if (!stops.length) return { error: 'This inspector has no site check or follow-up on that day.' };
          printPage(`Route ${v.date}`, `<h1>Inspector route</h1><p>${esc(v.inspector)} · ${esc(dayText(v.date))} · from north to south</p>${htmlTable(['', 'Site', 'Holder', 'Permit', 'Check', 'Contact'], stops.map((i, n) => [n + 1, i.site, i.holder, i.permitNo, at('Scheduled')(i) ? `${text(i.checklist)} check` : `Follow-up: ${problemsOf(i).join(', ')}`, [permitOf(i)?.contact, permitOf(i)?.mobile].map(text).filter(Boolean).join(', ')]))}`);
          return { message: 'Print window opened' };
        },
      } }],
      createLabel: 'Plan inspection', onCreate: () => undefined,
      form: { title: 'Plan inspection', submit: 'Plan', flowNote: FLOW.join(' → '), sections: [{ legend: 'Inspection', fields }], onValue: fill, hint, onSubmit: v => save('inspections', { ...body(v), action: 'create' }) },
      edit: { title: 'Edit inspection', submit: 'Save changes', values: i => ({ holder: text(i.holder), permit: permits.label(i.permitId), site: text(i.site), date: day(i.date), inspector: text(i.inspector), checklist: text(i.checklist) }), onSave: (i, v) => save('inspections', { ...body(v), action: 'update', id: i.id }) },
      canEdit: i => at('Scheduled')(i) && page.mayChange(i, i.inspector),
      onDelete: i => save('inspections', { action: 'delete', id: i.id }, 'Inspection deleted'), canDelete: i => !at('Scheduled')(i) ? 'A check with a result stays in the register.' : page.mayChange(i, i.inspector) || `Only the person who planned it or the ${page.seatName(HEAD)} can delete it.`,
      actions: [
        { label: 'Record result', tone: 'primary', show: i => at('Scheduled')(i) && day(i.date) <= today, ask: { title: 'Record result', submit: 'Save result', note: 'If one point is a problem, add a photo, a note and a follow-up date.', fields: i => [
          ...(CHECKLISTS[text(i.checklist)] || []).map((item, n): FormField => ({ name: `answer${n}`, label: item, kind: 'select', options: ANSWERS, required: true })),
          { name: 'note', label: 'What was found', kind: 'textarea' }, { name: 'followUp', label: 'Follow-up date', kind: 'date' }, { name: 'files', label: 'Photos', kind: 'file' },
        ] }, run: (i, v = {}) => save('inspections', { action: 'result', id: i.id, note: v.note, followUp: v.followUp, files: v.files, answers: (CHECKLISTS[text(i.checklist)] || []).map((item, n) => ({ item, answer: v[`answer${n}`] })) }) },
        { label: 'Record follow-up', tone: 'primary', show: at('Failed', 'Follow-up due'), ask: { title: 'Record follow-up', submit: 'Save follow-up', fields: [{ name: 'fixed', label: 'Is the problem fixed?', kind: 'select', options: ['Fixed', 'Not fixed'], required: true }, { name: 'note', label: 'What you saw', kind: 'textarea', required: true }, { name: 'followUp', label: 'Next follow-up date, if not fixed', kind: 'date' }, { name: 'files', label: 'Photos', kind: 'file' }] }, run: act('follow') },
        { label: 'Issue warning', show: i => i.result === 'Failed', ask: { title: 'Issue warning', submit: 'Issue warning', initial: i => ({ reason: problemsOf(i).join(', ') }), fields: [{ name: 'severity', label: 'Severity', kind: 'select', options: SEVERITIES, required: true }, ...REASON] }, run: act('warning') },
        { label: 'Issue fine', tone: 'danger', show: i => i.result === 'Failed', ask: { title: 'Issue fine', submit: 'Issue fine', note: 'The fine goes to Destinations, Fines. A second person there confirms it before the invoice.', initial: i => { const p = permitOf(i); return { offender: text(i.holder), idNo: text(p?.tradeLicense), phone: text(p?.mobile), note: text(i.note) }; }, fields: fineFields }, run: act('fine') },
        { label: 'Invoice the fine', tone: 'primary', show: i => !!openFine(i), ask: { title: 'Invoice the fine', submit: 'Ask Finance', note: 'Finance gets a draft invoice in Receivables.', fields: [{ name: 'vat', label: 'VAT treatment', kind: 'select', options: VAT_CHOICES, required: true }] }, run: (i, v) => save('inspections', { ...v, action: 'invoice', id: i.id, violationId: openFine(i)?.id }) },
        { label: 'Start suspension review', show: i => !!permitOf(i) && permitActive(permitOf(i)!, today, page.grace) && i.result === 'Failed' && !reviews.some(r => r.permitId === i.permitId), ask: { title: 'Start suspension review', submit: 'Start review', fields: REASON }, run: act('review') },
      ],
      ...page.extras<Rec>(),
      more: i => {
        const followUps = (Array.isArray(i.followUps) ? i.followUps : []) as Rec[];
        const list: [string, unknown][] = [
          ['Permit', [i.permitNo, permitOf(i) ? permitNow(permitOf(i)!) : ''].map(text).filter(Boolean).join(' · ')], ['Why this holder', Array.isArray(i.why) && i.why.length ? i.why.join(', ') : 'Normal check'],
          ...(answersOf(i).length ? answersOf(i).map((a): [string, unknown] => [a.item, a.answer]) : [['Checklist', (CHECKLISTS[text(i.checklist)] || []).join('; ')] as [string, unknown]]),
          ['What was found', i.note], ['Checked', i.doneAt ? `${stampText(i.doneAt)} · ${text(i.doneBy)}` : ''], ['Follow-up date', at('Failed', 'Follow-up due')(i) ? dayText(i.followUp) : ''], ...followUps.map((f): [string, unknown] => [`Follow-up ${dayText(f.date)}`, `${text(f.fixed)} · ${text(f.note)} · ${text(f.by)}`]),
          ...checkOf(i).map((v): [string, unknown] => [`${text(v.severity)} ${text(v.type).toLowerCase()}`, v.type === 'Fine' ? `${text(v.fineNo)} · ${money(num(v.amount))} · ${text(v.what)} · ${text(v.fineStatus)} in Destinations${v.invoiceId ? ', invoiced' : ''}` : text(v.what)]),
          ['Evidence', i.doneAt ? plural(data.files.filter(f => f.recordId === i.id).length, 'file') : ''],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, month, save, people, permits, riskOf, permitNow, decides, ask]);

  return <ProtoV2 label="Inspections and violations"><PageV2 config={config} rows={data.inspections} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
