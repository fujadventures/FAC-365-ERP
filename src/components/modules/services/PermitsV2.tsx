'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import {
  day, documentsFor, EVENT, feeRule, gap, HEAD, invoiceLive, invoiceStage, isLong, listOf, missingDocuments, NOTICE_DAYS, num, PERMIT_FLOW, permitActive, permitRef, permitStage, permitTitle, shiftDays, sitesOf, text, typeOf, VAT_CHOICES, withVat, type Rec,
} from '@/lib/services-rules';
import { openMail } from '../events/useEvents';
import { percent, REASON } from '../marketing/useMarketing';
import { BoardView, dayText, goto, money, MonthView, plural, sum, type Values } from '../projects/shared';
import { feeSchedule, papersHint, permitCertificate, permitFields, permitValues } from './parts';
import { HOME, useServices } from './useServices';

/* Services · Permits & Licences (16-Services--permits.html). */

const TONE: Record<string, Tone> = { Draft: 'nu', Applied: 'nu', 'Under review': 'at', 'Waiting payment': 'at', Issued: 'ok', 'Renewal due': 'at', Expired: 'cr', Suspended: 'cr', Rejected: 'cr', Renewed: 'nu' };
const BOARD = ['Applied', 'Under review', 'Waiting payment', 'Issued', 'Renewal due', 'Expired'];

export default function PermitsV2() {
  const page = useServices();
  const { data, today, save, head, grace, stage, decides } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const act = (action: string) => (p: Rec, v?: Values) => save('permits', { ...v, action, id: p.id });
    const at = (...stages: string[]) => (p: Rec) => stages.includes(stage(p));
    const fields = permitFields(page, true);
    const loose = permitFields(page, false);
    const sections = (own: typeof fields) => [{ legend: 'Applicant', fields: own.applicant }, { legend: 'Permit', fields: own.permit }];
    const bill = (p: Rec) => page.invoiceOf(p.invoiceId);
    const billOn = (p: Rec) => invoiceLive(bill(p));
    const papers = (p: Rec) => documentsFor(data.rules, p.type);
    const noticesOf = (p: Rec) => data.notices.filter(n => n.permitId === p.id).sort((a, b) => text(a.sentAt).localeCompare(text(b.sentAt)));
    const speed = data.services.find(s => s.id === 'permit');
    const running = (p: Rec) => permitActive(p, today, grace);
    const decide = (p: Rec) => at('Under review')(p) && decides(HEAD, p.createdBy);
    return {
      title: 'Permits & Licences', purpose: 'Services · every permit and licence from application to certificate, including events by others on FAC sites and renewals', crumb: 'Permits & Licences', home: HOME, icon: 'file', titleFirst: true, onRefresh: page.reload,
      idOf: p => text(p.id), detailRef: permitRef, detailTitle: permitTitle, statusOf: stage, statusTone: TONE, dateOf: p => day(p.submittedDate), searchText: p => [permitTitle(p), permitRef(p), p.id, p.company, sitesOf(p), p.contact, p.tradeLicense].map(text).join(' '), listTitle: 'Permits', emptyText: 'No permit yet. Start with New permit.',
      note: 'A permit is issued only after review, approval and payment. Its certificate has a QR code that shows the live status, so rangers can scan it on site.',
      columns: [
        { key: 'title', label: 'Permit', value: permitTitle, clamp: true }, { key: 'no', label: 'Permit no.', kind: 'ref', value: permitRef }, { key: 'company', label: 'Holder', clamp: true }, { key: 'type', label: 'Type', value: typeOf }, { key: 'sites', label: 'Sites', value: sitesOf, clamp: true },
        { key: 'expiryDate', label: 'Expires', kind: 'date', value: p => day(p.expiryDate) ? dayText(p.expiryDate) : '—' }, { key: 'fee', label: 'Fee', kind: 'money', value: p => p.approvedAt ? num(p.fee) ? money(num(p.fee)) : 'No fee' : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const active = list.filter(running);
        const review = list.filter(at('Applied', 'Under review'));
        const oldest = Math.max(0, ...review.map(p => gap(day(p.submittedDate), today)).filter(Number.isFinite));
        const pay = list.filter(at('Waiting payment'));
        const renew = list.filter(at('Renewal due'));
        const told = renew.filter(p => noticesOf(p).some(n => n.until === day(p.expiryDate))).length;
        const expired = list.filter(p => at('Expired')(p) && isLong(p));
        return [
          { label: 'Active permits', value: String(active.length), note: active.length ? plural(new Set(active.map(p => text(p.company))).size, 'holder') : 'None issued', tone: active.length ? 'ok' : 'nu', icon: 'file' },
          { label: 'Waiting review', value: String(review.length), note: review.length ? `Oldest ${plural(oldest, 'day')}` : 'Nothing waiting', tone: review.length ? 'at' : 'ok', icon: 'inbox', tab: 'Under review' },
          { label: 'Waiting payment', value: String(pay.length), note: pay.length ? money(sum(pay, p => withVat(num(p.fee), p.vat))) : 'Nothing open', tone: pay.length ? 'at' : 'ok', icon: 'coins', tab: 'Waiting payment' },
          { label: 'Renewals due · 60 days', value: String(renew.length), note: !renew.length ? 'None' : told === renew.length ? 'Notices sent' : `${told} of ${renew.length} notices sent`, tone: renew.length ? 'at' : 'ok', icon: 'refresh', tab: 'Renewal due' },
          { label: 'Expired, still working?', value: String(expired.length), note: expired.length ? 'Send inspector' : 'None', tone: expired.length ? 'cr' : 'ok', icon: 'alert', tab: 'Expired' },
          { label: 'Issued on time', value: speed?.count ? percent(speed.onTime || 0, 1) : '—', note: speed?.count ? `Target ${speed.target} working days` : 'None issued this year', tone: !speed?.count ? 'nu' : speed.status === 'Meets standard' ? 'ok' : 'at', icon: 'clock' },
        ];
      },
      tabs: [...['Applied', 'Under review', 'Waiting payment', 'Issued', 'Renewal due', 'Expired'].map(label => ({ label, match: at(label) })), { label: EVENT, match: p => p.type === EVENT }],
      filters: [{ key: 'type', label: 'Type', value: typeOf }, { key: 'site', label: 'Site', value: p => listOf(p.sites).length ? listOf(p.sites) : 'Not recorded' }, { key: 'holder', label: 'Holder', value: p => text(p.company) }],
      views: [
        { label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={BOARD} stageOf={stage} face={p => ({ id: text(p.id), title: text(p.company), ref: permitRef(p), status: stage(p), tone: TONE[stage(p)], lines: [['Permit', permitTitle(p)], ['Expires', dayText(p.expiryDate)]] })} /> },
        { label: 'Calendar', render: (list, open) => <MonthView items={list.filter(p => day(p.expiryDate) && !['Draft', 'Rejected', 'Renewed'].includes(stage(p))).map(p => ({ id: text(p.id), date: day(p.expiryDate), title: `${text(p.company)} ends`, tone: TONE[stage(p)], open: () => open(p) }))} /> },
      ],
      flow: PERMIT_FLOW, flowStage: p => ({ Applied: p.returnReason ? 'Applied' : 'Document check', 'Under review': HEAD, 'Waiting payment': 'Invoice paid', Issued: 'Issued', Suspended: 'Issued', 'Renewal due': 'Renewal', Expired: 'Renewal', Renewed: 'Renewal' } as Record<string, string>)[stage(p)] || '',
      extraButtons: [
        feeSchedule(page),
        { label: 'Expiry calendar', icon: 'cal', view: 'Calendar' },
        ...(head ? [{ label: 'Grace period', icon: 'clock' as const, form: { title: 'Grace period', submit: 'Save', sections: [{ legend: 'After the last day', fields: [{ name: 'grace', label: `Days a holder may still work (now ${grace})`, kind: 'number' as const, required: true }] }], onSubmit: (v: Values) => save('fees', { ...v, action: 'grace' }) } }] : []),
      ],
      createLabel: 'New permit', onCreate: () => undefined,
      form: { title: 'New permit', submit: 'Submit application', flowNote: PERMIT_FLOW.join(' → '), sections: sections(fields), hint: v => papersHint(data.rules, v), onSubmit: v => save('permits', { ...v, action: 'create' }), onDraft: v => save('permits', { ...v, action: 'draft' }) },
      edit: { title: 'Edit permit', submit: 'Save changes', sections: sections(loose), values: permitValues, onSave: (p, v) => save('permits', { ...v, papers: listOf(p.papers).join(', '), action: 'update', id: p.id }) },
      canEdit: p => page.staff && at('Draft', 'Applied')(p),
      onDelete: p => save('permits', { action: 'delete', id: p.id }, 'Permit deleted'), canDelete: p => !at('Draft', 'Applied')(p) ? 'A permit that was checked stays in the register.' : page.mayChange(p) || `Only the person who made it or the ${page.seatName(HEAD)} can delete it.`,
      downloadRow: p => at('Issued', 'Renewal due', 'Expired', 'Suspended', 'Renewed')(p) ? permitCertificate(page, p) : { error: 'The certificate is ready after the permit is issued.' },
      actions: [
        { label: 'Submit', tone: 'primary', show: at('Draft'), run: p => save('permits', { ...permitValues(p), action: 'send', id: p.id }) },
        { label: 'Check documents', tone: 'primary', show: p => at('Applied')(p) && !p.returnReason, ask: { title: 'Check documents', submit: 'Documents are complete', note: 'Choose every document you have seen. If one is missing, close this and use Return for documents.', initial: p => ({ papers: listOf(p.papers).join(', ') }), fields: p => papers(p).length ? [{ name: 'papers', label: 'Documents seen', kind: 'select', multiple: true, options: papers(p) }] : [] }, run: act('check') },
        { label: 'Approve', tone: 'primary', show: decide, ask: { title: 'Approve permit', submit: 'Approve', note: 'Enter 0 when this permit has no fee. It is then issued at once.', initial: p => { const own = feeRule(data.rules, p.type, p.category); return { fee: own ? text(own.amount) : '', vat: text(own?.vat) }; }, fields: [{ name: 'fee', label: 'Fee before VAT (AED)', kind: 'money', required: true }, { name: 'vat', label: 'VAT treatment', kind: 'select', options: VAT_CHOICES, required: true }] }, run: act('approve') },
        { label: 'Return for documents', show: p => at('Applied')(p) && !p.returnReason || decide(p), ask: { title: 'Return for documents', submit: 'Return', initial: p => ({ reason: missingDocuments(p, data.rules).length ? `Please add: ${missingDocuments(p, data.rules).join(', ')}.` : '' }), fields: REASON }, run: act('return') },
        { label: 'Reject', tone: 'danger', show: p => at('Applied', 'Under review', 'Waiting payment')(p) && !billOn(p) && decides(HEAD, p.createdBy), ask: { title: 'Reject permit', submit: 'Reject', fields: REASON }, run: act('reject') },
        { label: 'Issue invoice', tone: 'primary', show: p => at('Waiting payment')(p) && !billOn(p), run: act('invoice') },
        { label: 'Issue permit', tone: 'primary', show: p => at('Waiting payment')(p) && !!bill(p) && invoiceStage(bill(p)!, today) === 'Paid', run: act('issue') },
        { label: 'Certificate', show: at('Issued', 'Renewal due', 'Expired', 'Suspended'), run: p => permitCertificate(page, p) },
        { label: 'Send renewal notice', show: p => isLong(p) && at('Renewal due', 'Expired')(p) && !!text(p.email), run: async p => {
          const mail = await openMail([text(p.email)], `Permit ${permitRef(p)} ends on ${dayText(p.expiryDate)}`, `Dear ${text(p.contact) || text(p.company)},\n\nYour permit ${permitRef(p)} ends on ${dayText(p.expiryDate)}. Please send us these documents to renew it: ${papers(p).join(', ') || 'trade licence and insurance'}.\n\nFujairah Adventures Centre, Services`);
          return mail.error ? mail : save('permits', { action: 'notice', id: p.id });
        } },
        { label: 'Renew', tone: 'primary', show: p => isLong(p) && at('Renewal due', 'Expired')(p), ask: { title: 'Renew permit', submit: 'Submit renewal', note: 'The company stays the same. The renewal has its own document check, approval and invoice.',
          initial: p => ({ ...permitValues(p), startDate: day(p.expiryDate) >= today ? shiftDays(day(p.expiryDate), 1) : today, expiryDate: '' }), fields: [...fields.applicant.slice(1), ...fields.permit] }, run: (p, v) => save('permits', { ...v, company: p.company, action: 'renew', id: p.id }) },
        { label: 'Plan a check', show: at('Expired'), run: () => { goto('/services/inspections'); return {}; } },
        { label: 'Suspend', tone: 'danger', show: p => head && running(p), ask: { title: 'Suspend permit', submit: 'Suspend', note: 'The certificate shows it at once.', fields: REASON }, run: act('suspend') },
        { label: 'End suspension', show: p => head && at('Suspended')(p), ask: { title: 'End suspension', submit: 'End suspension', fields: REASON }, run: act('lift') },
      ],
      ...page.extras<Rec>(),
      more: p => {
        const invoice = bill(p);
        const missing = missingDocuments(p, data.rules);
        const seen = !!p.checkedAt || listOf(p.papers).length > 0;
        const list: [string, unknown][] = [
          ['Contact', [p.contact, p.mobile, p.email].map(text).filter(Boolean).join(' · ')], ['Trade licence no.', p.tradeLicense || 'Not recorded'], ['Valid from', day(p.startDate) ? dayText(p.startDate) : ''],
          ['Documents', !papers(p).length ? 'No list for this type' : !seen ? `To check: ${papers(p).join(', ')}` : missing.length ? `Missing: ${missing.join(', ')}` : `Complete: ${papers(p).join(', ')}`], ['Returned', at('Applied', 'Draft')(p) ? p.returnReason : ''],
          ['Invoice', invoice ? `${text(invoice.invoiceNo) || 'Draft in Finance'} · ${money(num(invoice.totalAmount))} · ${invoiceStage(invoice, today)}` : p.approvedAt ? num(p.fee) ? 'Not asked for yet' : 'No fee' : p.invoice], ['VAT', p.vat],
          ['Certificate', at('Issued', 'Renewal due', 'Expired', 'Suspended')(p) ? `QR code shows ${stage(p)} now` : ''], ['Renewal notices', isLong(p) && !at('Draft', 'Applied', 'Under review', 'Waiting payment', 'Rejected')(p) ? noticesOf(p).map(n => `${text(n.days)} days: ${dayText(n.sentAt)}`).join(' · ') || `None sent. They go out at ${NOTICE_DAYS.join(', ')} days.` : ''],
          ['Suspended because', at('Suspended')(p) ? p.suspendReason : ''], ['Rejected because', at('Rejected')(p) ? p.rejectReason : ''], ['Renews', p.renewalOfNo], ['Renewed by', p.renewedByNo], ['Note', p.notes || p.activities],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, save, head, grace, stage, decides]);

  return <ProtoV2 label="Permits and licences"><PageV2 config={config} rows={data.permits} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
