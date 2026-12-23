'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { APPEAL_DAYS, APPEAL_RESULTS, canAppeal, CONFIRM_HOURS, fineDue, HEAD, num, OFFENCES, shiftDays, SUPERVISOR, type Rec } from '@/lib/destination-rules';
import { gapText, percent, REASON, text } from '../marketing/useMarketing';
import { dayText, iso, money, plural, sum, type Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Fines & Penalties (11-Destinations--fines.html). */

const TONE: Record<string, Tone> = { Issued: 'at', Confirmed: 'in', Paid: 'ok', Appealed: 'at', Cancelled: 'nu' };
export const FINE_FIELDS: FormField[] = [
  { name: 'offence', label: 'Offence', kind: 'select', options: OFFENCES, required: true }, { name: 'offender', label: 'Offender name', required: true }, { name: 'idNo', label: 'Emirates ID or vehicle plate', required: true }, { name: 'phone', label: 'Phone' },
  { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'files', label: 'Photos', kind: 'file', required: true, wide: true }, { name: 'note', label: 'Note', kind: 'textarea', wide: true },
];
export const APPEAL_FIELDS: FormField[] = [{ name: 'result', label: 'Result', kind: 'select', options: APPEAL_RESULTS, required: true }, { name: 'amount', label: 'New amount (AED), when it is reduced', kind: 'money' }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }];
/** "Fine stays" is a rejected appeal; the other results accept it. */
export const appealBody = (id: unknown, v?: Values): Rec => ({ action: v?.result === APPEAL_RESULTS[0] ? 'reject' : 'approve', id, ...v });

export default function FinesV2() {
  const page = useDestination();
  const { data, today, now, month, year, save, sites, supervisor, decides, person } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (f: Rec) => text(f.status);
    const due = (f: Rec) => fineDue(f, data.settings);
    const late = (f: Rec) => status(f) === 'Confirmed' && !!due(f) && due(f) < today;
    const hasPhoto = (f: Rec) => page.filesOf(f.id).length > 0;
    const act = (action: string, message: string) => (f: Rec, v?: Values) => save('fines', { action, id: f.id, ...v }, message);
    const confirms = (f: Rec) => status(f) === 'Issued' && !f.returnReason && decides(SUPERVISOR, f.createdBy, f.issuingOfficer);
    return {
      title: 'Fines & Penalties', purpose: 'Destinations · fines given at the sites, with proof, payment and appeals', crumb: 'Fines & Penalties', home: HOME, icon: 'flag', titleFirst: true, onRefresh: page.reload,
      idOf: f => text(f.id), detailRef: f => text(f.fineNo || f.id), detailTitle: f => text(f.violationCategory), statusOf: status, statusTone: TONE, dateOf: f => iso(f.dateTime),
      searchText: f => [f.violationCategory, f.fineNo, f.offender, f.destName, f.issuingOfficer, f.receiptNo].map(text).join(' '), listTitle: 'Fines', emptyText: 'No fine yet. Start with Issue fine.',
      columns: [
        { key: 'violationCategory', label: 'Offence' }, { key: 'fineNo', label: 'Fine no.', kind: 'ref' }, { key: 'site', label: 'Site', value: page.siteName }, { key: 'issuingOfficer', label: 'Issued by', kind: 'person', value: f => person(f.issuingOfficer) }, { key: 'offender', label: 'Offender' },
        { key: 'amount', label: 'Amount', kind: 'money' }, { key: 'date', label: 'Date', kind: 'date', value: f => dayText(f.dateTime) }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const live = list.filter(f => status(f) !== 'Cancelled');
        const issued = live.filter(f => iso(f.dateTime).startsWith(month));
        const waiting = list.filter(f => status(f) === 'Issued');
        const slow = waiting.filter(f => now - Date.parse(text(f.dateTime)) > CONFIRM_HOURS * 3600000).length;
        const payable = live.filter(f => ['Confirmed', 'Paid'].includes(status(f)) && iso(f.dateTime).startsWith(year));
        const paid = payable.filter(f => status(f) === 'Paid');
        const appeals = list.filter(f => status(f) === 'Appealed');
        const again = new Set(live.filter(f => num(f.times) > 1).map(f => text(f.offender)));
        const proof = live.filter(hasPhoto).length;
        return [
          { label: 'Issued this month', value: String(issued.length), note: money(sum(issued, f => num(f.amount))), tone: 'in', icon: 'flag' },
          { label: 'Waiting confirmation', value: String(waiting.length), note: slow ? `${slow} over ${CONFIRM_HOURS} hours` : `Limit ${CONFIRM_HOURS} hours`, tone: slow ? 'cr' : waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Issued' },
          { label: 'Paid', value: percent(paid.length, payable.length), note: `${money(sum(paid, f => num(f.paidAmount) || num(f.amount)))} in ${year}`, tone: !payable.length ? 'nu' : paid.length / payable.length >= 0.7 ? 'ok' : 'at', icon: 'coins', tab: 'Paid' },
          { label: 'Appeals open', value: String(appeals.length), note: `Possible for ${APPEAL_DAYS} days`, tone: appeals.length ? 'at' : 'ok', icon: 'msg', tab: 'Appealed' },
          { label: 'Repeat offenders', value: String(again.size), note: [...again].slice(0, 2).join(', ') || 'None', tone: again.size ? 'at' : 'ok', icon: 'users' },
          { label: 'Evidence attached', value: percent(proof, live.length), note: 'A photo is required', tone: !live.length ? 'nu' : proof === live.length ? 'ok' : 'cr', icon: 'image' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (f: Rec) => status(f) === label })),
      filters: [{ key: 'site', label: 'Site', value: page.siteName }, { key: 'by', label: 'Issued by', value: f => person(f.issuingOfficer) }],
      flow: ['Issued', 'Supervisor confirmation', 'Paid', 'Closed'], flowStage: f => ({ Issued: 'Issued', Confirmed: 'Supervisor confirmation', Appealed: 'Supervisor confirmation', Paid: 'Paid', Cancelled: 'Closed' } as Record<string, string>)[status(f)] || '',
      createLabel: 'Issue fine', onCreate: () => undefined,
      form: {
        title: 'Issue fine', submit: 'Issue fine', flowNote: 'Issued → Supervisor confirmation → Paid → Closed',
        sections: [{ legend: 'Fine', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, ...FINE_FIELDS] }],
        hint: () => <p className="fnote">Only supervisors see the full ID number and phone. Others see the last digits.</p>,
        onSubmit: v => save('fines', { ...v, action: 'create', destId: sites.id(v.site) }, 'Fine issued'),
      },
      edit: { title: 'Edit fine', submit: 'Save changes', sections: [{ legend: 'Fine', fields: FINE_FIELDS.map(f => f.name === 'files' ? { ...f, label: 'More photos', required: false } : f) }], values: f => ({ offence: text(f.violationCategory), offender: text(f.offender), idNo: text(f.idNo), phone: text(f.phone), amount: text(f.amount), note: text(f.resolutionDetails), files: '' }), onSave: (f, v) => save('fines', { action: 'update', id: f.id, ...v }, 'Fine saved') },
      canEdit: f => status(f) === 'Issued' && page.mayChange(f, f.issuingOfficer),
      actions: [
        { label: 'Confirm', tone: 'primary', show: confirms, run: act('approve', 'Fine confirmed') },
        { label: 'Send back', show: confirms, ask: { title: 'Send back for changes', submit: 'Send back', fields: REASON }, run: act('return', 'Sent back') },
        { label: 'Cancel', tone: 'danger', show: f => confirms(f) || (status(f) === 'Confirmed' && decides(SUPERVISOR, f.issuingOfficer) && supervisor), ask: { title: 'Cancel fine', submit: 'Cancel fine', fields: REASON }, run: (f, v) => save('fines', { action: status(f) === 'Issued' ? 'reject' : 'cancel', id: f.id, ...v }, 'Fine cancelled') },
        { label: 'Record payment', tone: 'primary', show: f => supervisor && status(f) === 'Confirmed', ask: { title: 'Record payment', submit: 'Save payment', initial: () => ({ date: today }), fields: [{ name: 'receiptNo', label: 'Receipt number', required: true }, { name: 'date', label: 'Paid on', kind: 'date', required: true }] }, run: act('pay', 'Payment saved') },
        { label: 'Add appeal', show: f => canAppeal(f, today), ask: { title: 'The offender appeals', submit: 'Save appeal', fields: [{ name: 'reason', label: 'What the offender says', kind: 'textarea', required: true }] }, run: act('appeal', 'Appeal saved') },
        { label: 'Decide appeal', tone: 'primary', show: f => status(f) === 'Appealed' && decides(HEAD, f.issuingOfficer, f.confirmedBy), ask: { title: 'Decide appeal', submit: 'Save decision', fields: APPEAL_FIELDS }, run: (f, v) => save('fines', appealBody(f.id, v), 'Appeal decided') },
      ],
      ...page.extras(),
      more: f => [
        ['Emirates ID or plate', text(f.idNo) || '—'], ...(text(f.phone) ? [['Phone', text(f.phone)] as [string, string]] : []), ...(num(f.times) > 1 ? [['Repeat offender', `${num(f.times)} fines on this ID or plate`] as [string, string]] : []),
        ...(status(f) === 'Issued' ? [['Waiting', f.returnReason ? `Sent back: ${text(f.returnReason)}` : `${gapText(f.dateTime)} for a supervisor`] as [string, string]] : []),
        ...(f.confirmedAt ? [['Confirmed', `${dayText(f.confirmedAt)} · ${person(f.confirmedBy)}`], ['Pay before', `${dayText(due(f))}${late(f) ? ' · late' : ''}`], ['Appeal possible until', dayText(shiftDays(iso(f.confirmedAt), APPEAL_DAYS))]] as [string, string][] : []),
        ...(f.appealReason ? [['Appeal', `${text(f.appealReason)}${f.appealStatus && f.appealStatus !== 'Open' ? ` · ${text(f.appealStatus)}` : ''}`] as [string, string]] : []), ...(f.receiptNo ? [['Receipt', `${text(f.receiptNo)} · ${dayText(f.paymentDate)}`] as [string, string]] : []),
        ...(f.cancelReason ? [['Cancelled because', text(f.cancelReason)] as [string, string]] : []), ['Note', text(f.resolutionDetails) || '—'],
      ],
    };
  }, [page, data, today, now, month, year, save, sites, supervisor, decides, person]);

  return <ProtoV2 label="Fines and penalties"><PageV2 config={config} rows={[...data.fines].reverse()} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
