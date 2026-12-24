'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { balanceOf, compliance, day, DOCS_SOON, guideStage, HEAD, invoiceLive, ofOperator, operatorStage, papersDue, permitActive, sameHolder, text, type Rec } from '@/lib/services-rules';
import { openMail } from '../events/useEvents';
import { REASON } from '../marketing/useMarketing';
import { average, CardsView, dayText, goto, money, plural, sum, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · Tourism Operators (16-Services--operators.html). */

const TONE: Record<string, Tone> = { Active: 'ok', 'Documents due': 'at', 'Under review': 'at', Blocked: 'cr' };
const NO_PORTAL = 'The ERP has no portal for operators yet. Applications are entered by the Services team.';

export default function OperatorsV2() {
  const page = useServices();
  const { data, today, save, head, grace } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (o: Rec) => operatorStage(o, today);
    const at = (...stages: string[]) => (o: Rec) => stages.includes(stage(o));
    const holder = (o: Rec): Rec => ({ operatorId: o.id, company: o.name });
    const permitsOf = (o: Rec) => data.permits.filter(p => ofOperator(p, o) && permitActive(p, today, grace));
    const guidesOf = (o: Rec) => data.guides.filter(g => ofOperator(g, o) && ['Licensed', 'Renewal due'].includes(guideStage(g, today)));
    const checksOf = (o: Rec) => data.inspections.filter(i => i.doneAt && sameHolder(i, holder(o))).sort((a, b) => text(b.doneAt).localeCompare(text(a.doneAt)));
    const score = (o: Rec) => compliance(o, checksOf(o), data.violations.filter(v => sameHolder(v, holder(o))), today);
    const due = (o: Rec) => sum(data.invoices.filter(i => invoiceLive(i) && (i.operatorId ? i.operatorId === o.id : sameHolder({ company: i.payer }, { company: o.name }))), balanceOf);
    const noDates = (o: Rec) => !day(o.licenseExpiry) || !day(o.insuranceExpiry);
    const papers = (o: Rec) => { const ends = papersDue(o, today)[0]; return ends ? `${ends.name} ${ends.until < today ? 'ended' : 'ends'} ${dayText(ends.until, false)}` : noDates(o) ? 'Not recorded' : 'Valid'; };
    const act = (action: string) => (o: Rec, v?: Values) => save('operators', { ...v, action, id: o.id });
    const face: FormField[] = [{ name: 'name', label: 'Company', required: true }, { name: 'licenseNo', label: 'Trade licence no.', required: true }];
    const dates: FormField[] = [{ name: 'licenseExpiry', label: 'Licence expiry', kind: 'date', required: true }, { name: 'insuranceExpiry', label: 'Insurance expiry', kind: 'date', required: true }];
    const contact: FormField[] = [{ name: 'contact', label: 'Contact', required: true }, { name: 'email', label: 'Email', required: true }, { name: 'mobile', label: 'Mobile' }];
    const files: FormField = { name: 'files', label: 'Documents', kind: 'file', required: true, wide: true };
    return {
      title: 'Tourism Operators', purpose: 'Services · companies working on FAC sites, with their permits, guides, documents, compliance score and money owed', crumb: 'Tourism Operators', home: HOME, icon: 'brief', titleFirst: true, onRefresh: page.reload,
      idOf: o => text(o.id), detailTitle: o => text(o.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: o => [o.name, o.licenseNo, o.contact, o.email, o.id].map(text).join(' '), listTitle: 'Operators', emptyText: 'No operator yet. Start with Add operator.',
      note: 'Compliance score = valid documents, inspection results and violations in the last 12 months. A blocked operator cannot apply for permits or book site slots.',
      columns: [
        { key: 'name', label: 'Company', clamp: true }, { key: 'licenseNo', label: 'Trade licence', kind: 'ref', value: o => text(o.licenseNo) || 'Not recorded' }, { key: 'permits', label: 'Permits', kind: 'num', value: o => String(permitsOf(o).length) }, { key: 'guides', label: 'Guides', kind: 'num', value: o => String(guidesOf(o).length) },
        { key: 'score', label: 'Compliance', kind: 'progress', value: o => { const n = score(o); return n === null ? '—' : `${n}%`; } }, { key: 'papers', label: 'Documents', value: papers }, { key: 'last', label: 'Last inspection', kind: 'date', value: o => checksOf(o)[0] ? dayText(checksOf(o)[0].doneAt) : 'Never' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const active = list.filter(o => permitsOf(o).length).length;
        const papersSoon = list.filter(o => o.status !== 'Blocked' && papersDue(o, today).length).length;
        const blank = list.filter(noDates).length;
        const blocked = list.filter(at('Blocked')).length;
        const scores = list.map(score).filter((n): n is number => n !== null);
        return [
          { label: 'Operators', value: String(list.length), note: plural(sum(list, o => guidesOf(o).length), 'licensed guide'), tone: 'in', icon: 'brief' },
          { label: 'Active', value: String(active), note: 'With an active permit', tone: active ? 'ok' : 'nu', icon: 'check' },
          { label: `Documents due · ${DOCS_SOON} days`, value: String(papersSoon), note: blank ? `${blank} with no dates recorded` : 'Licence and insurance', tone: papersSoon || blank ? 'at' : 'ok', icon: 'file', tab: 'Documents due' },
          { label: 'Blocked', value: String(blocked), note: 'Cannot book sites', tone: blocked ? 'cr' : 'ok', icon: 'lock', tab: 'Blocked' },
          { label: 'Average compliance', value: scores.length ? `${Math.round(average(scores))}%` : '—', note: scores.length ? `${scores.length} of ${list.length} have a score` : 'Nothing recorded yet', tone: !scores.length ? 'nu' : average(scores) >= 80 ? 'ok' : 'at', icon: 'shield' },
          { label: 'Using the portal', value: '—', note: 'No portal yet', tone: 'nu', icon: 'globe' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: at(label) })), filters: [{ key: 'permits', label: 'Permits', value: o => permitsOf(o).length ? 'With an active permit' : 'No active permit' }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={o => ({ id: text(o.id), title: text(o.name), ref: text(o.licenseNo) || text(o.id), status: stage(o), tone: TONE[stage(o)], ...(score(o) === null ? {} : { progress: score(o)! }), lines: [['Permits', String(permitsOf(o).length)], ['Guides', String(guidesOf(o).length)], ['Documents', papers(o)]] })} /> }],
      flow: ['Registered', 'Documents checked', 'Active', 'Review', 'Blocked'], flowStage: o => ({ 'Under review': 'Registered', 'Documents due': 'Review', Blocked: 'Blocked', Active: 'Active' } as Record<string, string>)[stage(o)],
      extraButtons: [{ label: 'Invite to portal', icon: 'send', disabledReason: NO_PORTAL }], createLabel: 'Add operator', onCreate: () => undefined,
      form: { title: 'Add operator', submit: 'Save', flowNote: 'Registered → Documents checked → Active → Review → Blocked', sections: [{ legend: 'Operator', fields: [...face, ...dates, ...contact, files] }], onSubmit: v => save('operators', { ...v, action: 'create' }) },
      edit: { title: 'Edit operator', submit: 'Save changes', sections: [{ legend: 'Operator', fields: [...face, ...contact] }], values: o => Object.fromEntries(['name', 'licenseNo', 'contact', 'email', 'mobile'].map(name => [name, text(o[name])])), onSave: (o, v) => save('operators', { ...v, action: 'update', id: o.id }) },
      canEdit: () => page.staff, onDelete: o => save('operators', { action: 'delete', id: o.id }, 'Operator deleted'),
      canDelete: o => data.permits.some(p => ofOperator(p, o)) || data.guides.some(g => ofOperator(g, o)) ? 'An operator with permits or guides stays in the register.' : page.mayChange(o) || `Only the person who added it or the ${page.seatName(HEAD)} can delete it.`,
      actions: [
        { label: 'Documents are complete', tone: 'primary', show: o => at('Under review')(o) && !noDates(o), run: act('check') },
        { label: 'Add new documents', tone: 'primary', show: o => !at('Blocked')(o) && (noDates(o) || papersDue(o, today).length > 0), ask: { title: 'Add new documents', submit: 'Save documents', initial: o => ({ licenseExpiry: day(o.licenseExpiry), insuranceExpiry: day(o.insuranceExpiry) }), fields: [...dates, files] }, run: act('papers') },
        { label: 'Open permits', run: () => { goto('/services/permits'); return {}; } },
        { label: 'Request documents', show: o => !!text(o.email), ask: { title: 'Request documents', submit: 'Open mail', note: 'Your mail app opens with this text. The request is kept here.', initial: o => ({ note: papersDue(o, today).map(p => p.name).join(', ') || (noDates(o) ? 'Trade licence, Insurance' : '') }), fields: [{ name: 'note', label: 'Documents needed', kind: 'textarea', required: true }] }, run: async (o, v = {}) => {
          const mail = await openMail([text(o.email)], 'Documents needed by Fujairah Adventures Centre', `Dear ${text(o.contact) || text(o.name)},\n\nPlease send us these documents: ${v.note}.\n\nFujairah Adventures Centre, Services`);
          return mail.error ? mail : save('operators', { ...v, action: 'request', id: o.id });
        } },
        { label: 'Block', tone: 'danger', show: o => head && !at('Blocked')(o), ask: { title: 'Block operator', submit: 'Block', note: 'New permits, renewals and guide licences are refused. Permits already issued stay valid until you suspend them.', fields: REASON }, run: act('block') },
        { label: 'Unblock', tone: 'primary', show: o => head && at('Blocked')(o), ask: { title: 'Unblock operator', submit: 'Unblock', fields: REASON }, run: act('unblock') },
      ],
      ...page.extras<Rec>(),
      more: o => {
        const asked = data.requests.filter(r => r.operatorId === o.id).sort((a, b) => text(b.date).localeCompare(text(a.date)))[0];
        const violations = page.violationsOf(holder(o));
        const list: [string, unknown][] = [
          ['Contact', [o.contact, o.mobile, o.email].map(text).filter(Boolean).join(' · ')], ['Balance due', money(due(o))], ['Portal account', 'No portal yet'], ['Licence until', day(o.licenseExpiry) ? dayText(o.licenseExpiry) : 'Not recorded'], ['Insurance until', day(o.insuranceExpiry) ? dayText(o.insuranceExpiry) : 'Not recorded'],
          ['Active permits', permitsOf(o).map(p => text(p.permitNo) || text(p.facRef)).join(', ') || 'None'], ['Licensed guides', guidesOf(o).map(g => text(g.name)).join(', ') || 'None'], ['Violations in 12 months', violations.map(v => `${text(v.severity)} ${text(v.type).toLowerCase()}: ${text(v.what)}`).join('; ') || 'None'],
          ['Documents asked', asked ? `${dayText(asked.date)} · ${text(asked.note)}` : ''], ['Blocked because', at('Blocked')(o) ? o.blockedReason : ''], ['Registered', day(o.registeredDate) ? dayText(o.registeredDate) : ''],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, save, head, grace]);

  return <ProtoV2 label="Tourism operators"><PageV2 config={config} rows={data.operators} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
