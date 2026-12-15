'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { EMIRATES, INVOICE_VAT_CODES, VAT_CODES } from '@/lib/vat-codes';
import type { VATTransaction } from '@/types';
import type { VATChecks, VATPaper, VATSettings } from '@/lib/vat-workpapers';

/*
 * Finance · VAT & Tax — the approved design, running the old VAT screen
 * (VATCompliance.tsx, still at ?legacy).
 *
 * Register: every posted tax line, with "Review tax fields". Workpapers:
 * reconcile a period (a live working paper appears as its own row), prepare
 * the VAT201 draft, refresh it, submit with the three evidence checks,
 * approve (a different finance manager), return to draft, and record the
 * external EmaraTax filing. Tools: evidenced adjustment, VAT settings and the
 * internal e-invoice preview. Nothing here files with the FTA, as before.
 */

type Report = VATPaper['report'];
type Bootstrap = {
  settings: VATSettings; transactions: VATTransaction[]; returns: VATPaper[]; legacyReturns: Record<string, unknown>[];
  accounts: { id: string; code: string; name: string; type: string }[]; canApprove: boolean;
  provider: { status: string; required: string[] }; journals: { id: string; date: string; reference: string }[];
  audit: { id: string; date: string; actor: string; action: string; target: string }[];
};

type Tx = { kind: 'tx' } & VATTransaction;
type Paper = { kind: 'paper' } & VATPaper;
type Live = { kind: 'live'; id: string; periodStart: string; periodEnd: string; report: Report };
type Legacy = { kind: 'legacy'; id: string; periodStart: string; periodEnd: string; status: string; netVAT: number | null; filedAt: string };
type Row = Tx | Paper | Live | Legacy;

const money = (n: number | null | undefined) => n == null || !Number.isFinite(Number(n)) ? 'Unavailable' : 'AED ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TONE: Record<string, Tone> = {
  'Needs review': 'at', Reviewed: 'ok', 'Live working paper': 'in',
  Draft: 'nu', 'In Review': 'at', Approved: 'ok', Filed: 'ok', 'Legacy return': 'nu',
};
const CHECKS: [keyof VATChecks, string][] = [
  ['sourceDocuments', 'Source invoices, tax dates, Emirate allocations and recovery evidence reviewed'],
  ['customsAndReverseCharge', 'Customs imports, reverse charge and tourist refund evidence reviewed (including none applicable)'],
  ['adjustments', 'Adjustments, credit notes, late documents and required separate corrections reviewed'],
];
const YES = 'Yes, reviewed';
const NOT_YET = 'Not yet';

export default function FinanceVATV2() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setData(await apiJson<Bootstrap>('/api/vat')); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load VAT records'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => !data ? [] : [
    ...(live ? [live] : []),
    ...data.returns.map(p => ({ kind: 'paper' as const, ...p })),
    ...data.transactions.map(t => ({ kind: 'tx' as const, ...t })),
    ...data.legacyReturns.map((r, i) => ({
      kind: 'legacy' as const, id: 'legacy-' + String(r.id ?? i), periodStart: String(r.periodStart || '—'), periodEnd: String(r.periodEnd || '—'),
      status: String(r.status || 'Unknown'), netVAT: r.netVAT == null ? null : Number(r.netVAT), filedAt: String(r.filedAt || '—'),
    })),
  ], [data, live]);

  const config = useMemo<PageConfig<Row>>(() => {
    const canApprove = !!data?.canApprove;
    const post = async (body: object) => { await apiJson('/api/vat', { method: 'POST', body: JSON.stringify(body) }); };
    const workflow = async (p: VATPaper, action: string, extra: Record<string, unknown> = {}) => {
      await post({ action, id: p.id, version: p.version, from: p.periodStart, to: p.periodEnd, checks: p.checks, notes: '', filingReference: '', filedDate: '', ...extra });
      await load();
    };
    const stageOf = (r: Row): string => {
      if (r.kind === 'tx') return r.reviewRequired ? 'Needs review' : 'Reviewed';
      if (r.kind === 'paper') return r.status;
      if (r.kind === 'live') return 'Live working paper';
      return 'Legacy return';
    };
    const period = (r: { periodStart: string; periodEnd: string }) => `${r.periodStart} to ${r.periodEnd}`;
    const refOf = (r: Row) => r.kind === 'tx' ? r.reference : r.kind === 'paper' ? `VAT201 v${r.version}` : r.kind === 'live' ? 'Live preview' : 'Legacy';
    const reportOf = (r: Row) => r.kind === 'paper' || r.kind === 'live' ? r.report : null;
    const canClassify = (t: VATTransaction) => !t.id.includes(':REV:') && (!t.taxCode || INVOICE_VAT_CODES.some(c => c.value === t.taxCode));
    const accountLabel = (a: { code: string; name: string }) => `${a.code} · ${a.name}`;
    const journalLabel = (j: { date: string; reference: string }) => `${j.date} · ${j.reference}`;
    const codeLabel = (v?: string) => VAT_CODES.find(c => c.value === v)?.label || v || 'Needs review';

    const reportPairs = (rep: Report): [string, string][] => [
      ['Output VAT', money(rep.outputVAT)], ['Recoverable input VAT', money(rep.inputVAT)], ['Net VAT', money(rep.netVAT)],
      ...rep.boxes.map(b => [`Box ${b.box} · ${b.label}`, `Net ${money(b.amount)} · VAT ${money(b.vat)} · Adj ${money(b.adjustment)}`] as [string, string]),
      ...rep.emirates.map(e => [`Standard-rated · ${e.emirate}`, `Net ${money(e.amount)} · VAT ${money(e.vat)}`] as [string, string]),
      ['Output VAT in ledger', `${money(rep.reconciliation.outputGL)} · difference ${money(rep.reconciliation.outputDifference)}`],
      ['Input VAT in ledger', `${money(rep.reconciliation.inputGL)} · difference ${money(rep.reconciliation.inputDifference)}`],
      ['Snapshot', rep.hash || '—'],
    ];

    const s = data?.settings;
    const settingsFields = (): FormField[] => !s || !data ? [] : [
      { name: 'legalName', label: 'Legal organisation name', kind: 'text', required: true, wide: true, value: s.legalName },
      { name: 'trn', label: 'VAT TRN', kind: 'text', required: true, value: s.trn, hint: 'Verify against the registration certificate; this screen does not check FTA registration.' },
      { name: 'tradeLicence', label: 'Trade licence number', kind: 'text', value: s.tradeLicence || '', hint: 'Printed on e-invoices as the legal registration.' },
      { name: 'address', label: 'Registered address', kind: 'text', wide: true, value: s.address || '' },
      { name: 'periodStart', label: 'Assigned period start', kind: 'date', value: s.periodStart },
      { name: 'periodEnd', label: 'Assigned period end', kind: 'date', value: s.periodEnd },
      { name: 'dueDate', label: 'Assigned due date', kind: 'date', value: s.dueDate },
      { name: 'outputAccountId', label: 'Output VAT ledger account', kind: 'select', options: data.accounts.filter(a => a.type === 'Liability').map(accountLabel), value: (() => { const a = data.accounts.find(x => x.id === s.outputAccountId); return a ? accountLabel(a) : ''; })() },
      { name: 'inputAccountId', label: 'Recoverable input VAT ledger account', kind: 'select', options: data.accounts.filter(a => a.type === 'Asset').map(accountLabel), value: (() => { const a = data.accounts.find(x => x.id === s.inputAccountId); return a ? accountLabel(a) : ''; })() },
      { name: 'registrationConfirmed', label: 'Legal name and TRN checked against the registration certificate', kind: 'select', wide: true, options: ['Checked', 'Not checked'], value: s.registrationConfirmed ? 'Checked' : 'Not checked' },
      { name: 'periodConfirmed', label: 'Period and due date checked against the assigned EmaraTax return', kind: 'select', wide: true, options: ['Checked', 'Not checked'], value: s.periodConfirmed ? 'Checked' : 'Not checked' },
    ];

    return {
      title: 'VAT & Tax',
      purpose: 'Finance · VAT register, VAT201 working papers and reconciliation',
      crumb: 'VAT & Tax',
      home: { label: 'Finance', href: '/finance' },
      icon: 'percent',
      idOf: r => r.id,
      refOf,
      detailTitle: r => r.kind === 'tx' ? `${r.reference} · ${r.customerSupplier}` : `VAT201 · ${period(r)}`,
      statusOf: stageOf,
      stageOf,
      statusTone: TONE,
      searchText: r => r.kind === 'tx' ? JSON.stringify(r) : [period(r), stageOf(r), refOf(r)].join(' '),
      emptyText: data ? 'No posted tax transactions yet' : 'Loading VAT records…',
      listTitle: 'VAT register',
      listSub: 'Posted invoice lines and reviewed adjustments. Receipts, payments and LPOs do not create a second VAT entry.',
      allMatch: r => r.kind === 'tx',
      columns: [
        { key: 'date', label: 'Tax date / period', value: r => r.kind === 'tx' ? r.date : period(r) },
        { key: 'ref', label: 'Reference', kind: 'ref', value: refOf },
        { key: 'party', label: 'Party / prepared by', value: r => r.kind === 'tx' ? r.customerSupplier : r.kind === 'paper' ? r.preparedBy : '—' },
        { key: 'code', label: 'Tax code', value: r => r.kind === 'tx' ? codeLabel(r.taxCode) : '—' },
        { key: 'net', label: 'Net', kind: 'money', value: r => r.kind === 'tx' ? money(r.taxableAmount) : '—' },
        { key: 'vat', label: 'VAT / net VAT', kind: 'money', value: r => r.kind === 'tx' ? money(r.vatAmount) : r.kind === 'legacy' ? money(r.netVAT) : money(reportOf(r)?.netVAT) },
        { key: 'rec', label: 'Recoverable', kind: 'money', value: r => r.kind === 'tx' && r.type === 'Purchase' ? money(r.recoverableVAT ?? 0) : '—' },
        { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => TONE[stageOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const tx = list.filter((r): r is Tx => r.kind === 'tx');
        const out = tx.filter(t => t.type === 'Sale').reduce((a, t) => a + Number(t.vatAmount || 0), 0);
        const inp = tx.filter(t => t.type === 'Purchase').reduce((a, t) => a + Number(t.recoverableVAT || 0), 0);
        const review = tx.filter(t => t.reviewRequired).length;
        const open = list.filter(r => r.kind === 'paper' && r.status !== 'Filed').length;
        return [
          { label: 'Output VAT', value: money(out), note: 'On posted sales lines', tone: 'nu', icon: 'percent', tab: 'All' },
          { label: 'Recoverable input VAT', value: money(inp), note: 'On posted purchase lines', tone: 'nu', icon: 'receipt', tab: 'All' },
          { label: 'Lines to review', value: String(review), note: 'Tax fields not reviewed', tone: review ? 'at' : 'ok', icon: 'alert', tab: 'Needs review' },
          { label: 'Open workpapers', value: String(open), note: s?.dueDate ? `Assigned due date ${s.dueDate}` : 'No due date set in VAT settings', tone: open ? 'at' : 'ok', icon: 'file', tab: 'Workpapers' },
        ];
      },
      tabs: [
        { label: 'Needs review', match: (r: Row) => r.kind === 'tx' && !!r.reviewRequired },
        { label: 'Workpapers', match: (r: Row) => r.kind === 'paper' || r.kind === 'live' },
        { label: 'Legacy returns', match: (r: Row) => r.kind === 'legacy' },
      ],
      chips: [{ label: 'Tax code', of: r => r.kind === 'tx' ? codeLabel(r.taxCode) : '' }, { label: 'Type', of: r => r.kind === 'tx' ? r.type : '' }],
      dateOf: r => r.kind === 'tx' ? r.date : undefined,
      onRefresh: () => load(),
      note: data ? `E-invoicing: ${data.provider.status}. Live transmission is disabled and nothing here files with the FTA. Approved returns are filed separately in EmaraTax.` : undefined,
      panels: list => {
        const tx = list.filter((r): r is Tx => r.kind === 'tx');
        const by = new Map<string, number>();
        for (const t of tx) by.set(codeLabel(t.taxCode), (by.get(codeLabel(t.taxCode)) || 0) + Number(t.vatAmount || 0));
        const items = [...by.entries()].map(([label, v]) => ({ label, value: Math.round(v), tone: 'in' as Tone }));
        return <BarsPanel title="VAT by tax code" sub="AED, posted lines in view" icon="percent" items={items.length ? items : [{ label: 'No posted tax lines yet', value: 0 }]} />;
      },
      flowFor: r => r.kind === 'paper' ? ['Draft', 'In Review', 'Approved', 'Filed'] : undefined,
      rowNotes: r => {
        const rep = reportOf(r);
        const notes: { text: string; tone?: Tone }[] = [];
        if (r.kind === 'tx' && r.issues?.length) notes.push({ text: r.issues.join(' '), tone: 'at' });
        if (rep) notes.push(rep.issues.length ? { text: `Resolve before approval: ${rep.issues.join(' ')}`, tone: 'cr' } : { text: r.kind === 'paper' && r.status !== 'Draft' ? 'Ledger amounts reconcile.' : 'Ledger amounts reconcile. Complete the evidence review before submitting.', tone: 'ok' });
        if (r.kind === 'live') notes.push({ text: 'This is a live preview and is not saved. Prepare the draft to keep it.', tone: 'in' });
        if (r.kind === 'paper') notes.push({ text: `Prepared by ${r.preparedBy}${r.approvedBy ? ` · approved by ${r.approvedBy}` : ''}. Approval needs a different finance manager.`, tone: 'nu' });
        if (r.kind === 'paper' && r.status === 'Filed') notes.push({ text: `Filed in EmaraTax: ${r.filingReference} on ${r.filedDate}. This snapshot is locked.`, tone: 'ok' });
        if (r.kind === 'legacy') notes.push({ text: 'Historical record, read-only, without the new reconciliation snapshot.', tone: 'nu' });
        return notes;
      },
      actions: [
        {
          label: 'Review tax fields', tone: 'primary',
          show: r => r.kind === 'tx' && canClassify(r),
          title: 'Review tax fields',
          intro: 'Amounts stay tied to the posted invoice. Changing input recovery may need a separate ledger reclassification before reconciliation passes.',
          fields: r => r.kind !== 'tx' ? [] : [
            { name: 'taxCode', label: 'Tax classification', kind: 'select', required: true, options: INVOICE_VAT_CODES.filter(c => r.vatRate === 5 ? c.value === 'STANDARD' : c.value !== 'STANDARD').map(c => c.label), value: INVOICE_VAT_CODES.find(c => c.value === (r.taxCode || 'STANDARD'))?.label },
            { name: 'taxDate', label: 'Tax date', kind: 'date', required: true, value: r.date },
            ...(r.type === 'Sale'
              ? [{ name: 'emirate', label: 'Supply emirate', kind: 'select' as const, options: [...EMIRATES], value: r.emirate || '' }]
              : [{ name: 'recoverablePercent', label: 'Recoverable VAT %', kind: 'number' as const, value: String(r.recoverablePercent ?? 100) }]),
            { name: 'evidenceReference', label: 'Invoice / evidence reference', kind: 'text', value: r.evidenceReference || '' },
            { name: 'reason', label: 'Review reason', kind: 'textarea', wide: true },
          ],
          submit: 'Save reviewed classification',
          run: async (r, v) => {
            if (r.kind !== 'tx') return;
            const code = INVOICE_VAT_CODES.find(c => c.label === v.taxCode)?.value || 'STANDARD';
            await post({ action: 'classify', id: r.id, version: r.metadataVersion || 0, data: {
              taxCode: code, emirate: v.emirate || '', recoverablePercent: Number(v.recoverablePercent ?? 100), taxDate: v.taxDate, evidenceReference: v.evidenceReference || '', reason: v.reason || '',
            } });
            setLive(null);
            await load();
            return 'Classification saved';
          },
        },
        {
          label: 'Prepare draft', tone: 'primary',
          show: r => r.kind === 'live',
          title: 'Prepare the VAT201 draft for this period?',
          fields: [],
          run: async r => {
            if (r.kind !== 'live') return;
            await post({ action: 'prepare', from: r.periodStart, to: r.periodEnd, checks: { sourceDocuments: false, customsAndReverseCharge: false, adjustments: false }, notes: '' });
            setLive(null);
            await load();
            return 'Draft workpaper prepared';
          },
        },
        {
          label: 'Refresh source data', tone: 'secondary',
          show: r => r.kind === 'paper' && r.status === 'Draft',
          title: 'Refresh this draft from the posted records?',
          fields: [],
          run: async r => { if (r.kind === 'paper') await workflow(r, 'refresh'); return 'Draft refreshed'; },
        },
        {
          label: 'Submit for approval', tone: 'primary',
          show: r => r.kind === 'paper' && r.status === 'Draft',
          title: 'Submit this return for approval',
          intro: 'Submitting needs all three evidence reviews done and no open reconciliation issues.',
          fields: r => r.kind !== 'paper' ? [] : [
            ...CHECKS.map(([key, label]) => ({ name: key, label, kind: 'select' as const, required: true, wide: true, options: [YES, NOT_YET], value: r.checks[key] ? YES : NOT_YET })),
            { name: 'notes', label: 'Review notes', kind: 'textarea', wide: true },
          ],
          submit: 'Submit for approval',
          run: async (r, v) => {
            if (r.kind !== 'paper') return;
            if (r.report.issues.length) throw new Error('Resolve the reconciliation issues before submitting.');
            const checks = Object.fromEntries(CHECKS.map(([key]) => [key, v[key] === YES])) as VATChecks;
            if (!Object.values(checks).every(Boolean)) throw new Error('Complete all three evidence reviews before submitting.');
            await workflow(r, 'submit', { checks, notes: v.notes || '' });
            return 'Submitted for approval';
          },
        },
        {
          label: 'Approve reconciled return', tone: 'primary',
          show: r => canApprove && r.kind === 'paper' && r.status === 'In Review',
          title: 'Approve this reconciled return?',
          fields: [{ name: 'notes', label: 'Approval notes', kind: 'textarea', wide: true }],
          submit: 'Approve',
          run: async (r, v) => { if (r.kind === 'paper') await workflow(r, 'approve', { notes: v.notes || '' }); return 'Return approved'; },
        },
        {
          label: 'Return to draft', tone: 'secondary',
          show: r => canApprove && r.kind === 'paper' && ['In Review', 'Approved'].includes(r.status),
          title: 'Return this workpaper to draft',
          fields: [{ name: 'notes', label: 'Reason', kind: 'textarea', required: true, wide: true }],
          submit: 'Return to draft',
          run: async (r, v) => { if (r.kind === 'paper') await workflow(r, 'reopen', { notes: v.notes || '' }); return 'Returned to draft'; },
        },
        {
          label: 'Record external filing', tone: 'primary',
          show: r => canApprove && r.kind === 'paper' && r.status === 'Approved',
          title: 'Record the EmaraTax filing',
          intro: 'File separately in EmaraTax. This records evidence of that filing; it does not submit anything to the FTA.',
          fields: [
            { name: 'filingReference', label: 'EmaraTax filing reference', kind: 'text', required: true },
            { name: 'filedDate', label: 'External filing date', kind: 'date', required: true, hint: 'On or after the period end, and not later than today.' },
          ],
          submit: 'Record filing',
          run: async (r, v) => { if (r.kind === 'paper') await workflow(r, 'record-filing', { filingReference: v.filingReference, filedDate: v.filedDate }); return 'External filing recorded'; },
        },
      ],
      toolActions: [
        {
          label: 'Reconcile period', icon: 'scale', show: !!data,
          title: 'Reconcile a VAT period',
          intro: 'Select the exact FTA-assigned period. No return period is assumed.',
          fields: () => [
            { name: 'from', label: 'Period start', kind: 'date', required: true, value: s?.periodStart || '' },
            { name: 'to', label: 'Period end', kind: 'date', required: true, value: s?.periodEnd || '' },
          ],
          submit: 'Reconcile',
          run: async v => {
            if (!v.from || !v.to || v.from > v.to) throw new Error('Enter a period start on or before the period end.');
            const report = await apiJson<Report>(`/api/vat?action=compute-return&from=${encodeURIComponent(v.from)}&to=${encodeURIComponent(v.to)}`);
            setLive({ kind: 'live', id: `live-${v.from}-${v.to}`, periodStart: v.from, periodEnd: v.to, report });
            return 'Live working paper added to Workpapers. Open it to prepare the draft.';
          },
        },
        {
          label: 'Record adjustment', icon: 'edit', show: !!data,
          title: 'Record an evidenced VAT adjustment',
          intro: 'Use an existing posted journal for reverse charge, customs or an evidenced correction. This does not create a payment, invoice or journal.',
          fields: () => [
            { name: 'type', label: 'Type', kind: 'select', required: true, options: ['Purchase', 'Sale'], value: 'Purchase' },
            { name: 'taxCode', label: 'Tax code', kind: 'select', required: true, options: VAT_CODES.map(c => c.label), value: VAT_CODES.find(c => c.value === 'RCM')?.label },
            { name: 'date', label: 'Tax date', kind: 'date', required: true },
            { name: 'reference', label: 'Unique adjustment reference', kind: 'text', required: true },
            { name: 'customerSupplier', label: 'Party', kind: 'text' },
            { name: 'taxableAmount', label: 'Signed net amount (AED)', kind: 'number', value: '0' },
            { name: 'vatRate', label: 'VAT rate (0 or 5)', kind: 'number', value: '5' },
            { name: 'recoverablePercent', label: 'Recoverable input VAT %', kind: 'number', value: '100' },
            { name: 'adjustment', label: 'VAT201 adjustment column, AED (standard-rated only)', kind: 'number', value: '0' },
            { name: 'vatAmount', label: 'Negative VAT refund, AED (tourist refund only)', kind: 'number', value: '0' },
            { name: 'emirate', label: 'Supply emirate', kind: 'select', options: [...EMIRATES] },
            { name: 'journalEntryId', label: 'Existing posted journal', kind: 'select', wide: true, options: (data?.journals || []).map(journalLabel) },
            { name: 'evidenceReference', label: 'Evidence reference', kind: 'text' },
            { name: 'reason', label: 'Reason and tax treatment', kind: 'textarea', wide: true },
          ],
          submit: 'Save adjustment',
          run: async v => {
            const code = VAT_CODES.find(c => c.label === v.taxCode)?.value || 'RCM';
            const journal = data?.journals.find(j => journalLabel(j) === v.journalEntryId);
            await post({ action: 'create-adjustment', data: {
              type: v.type, taxCode: code, date: v.date, reference: v.reference, customerSupplier: v.customerSupplier || '',
              taxableAmount: Number(v.taxableAmount) || 0, vatRate: Number(v.vatRate) || 0, vatAmount: Number(v.vatAmount) || 0,
              recoverablePercent: Number(v.recoverablePercent) || 0, adjustment: Number(v.adjustment) || 0, emirate: v.emirate || '',
              journalEntryId: journal?.id || '', evidenceReference: v.evidenceReference || '', reason: v.reason || '',
            } });
            setLive(null);
            await load();
            return 'Adjustment saved';
          },
        },
        {
          label: 'VAT settings', icon: 'settings', show: !!data?.canApprove,
          title: 'UAE VAT registration',
          fields: settingsFields,
          submit: 'Save VAT configuration',
          run: async v => {
            if (!s || !data) return;
            const find = (label: string) => data.accounts.find(a => accountLabel(a) === label)?.id || '';
            await post({ action: 'settings', data: {
              ...s, legalName: v.legalName, trn: (v.trn || '').trim(), tradeLicence: (v.tradeLicence || '').trim(), address: (v.address || '').trim(), periodStart: v.periodStart || '', periodEnd: v.periodEnd || '', dueDate: v.dueDate || '',
              outputAccountId: find(v.outputAccountId), inputAccountId: find(v.inputAccountId),
              registrationConfirmed: v.registrationConfirmed === 'Checked', periodConfirmed: v.periodConfirmed === 'Checked',
            } });
            await load();
            return 'VAT configuration saved';
          },
        },
        {
          label: 'E-invoice preview', icon: 'eye', show: !!data,
          title: 'Stage an internal e-invoice preview',
          intro: data ? `${data.provider.status}. Live transmission is disabled and no accredited provider is connected. Still needed: ${data.provider.required.join('; ')}. This preview is not a PINT-AE document and nothing is sent.` : undefined,
          fields: () => [{
            name: 'invoice', label: 'Posted customer invoice', kind: 'select', required: true, wide: true,
            options: [...new Map((data?.transactions || []).filter(t => t.sourceTable === 'customer_invoices' && !t.id.includes(':REV:')).map(t => [t.invoiceId, t])).values()].map(t => `${t.reference} · ${t.customerSupplier}`),
          }],
          submit: 'Stage preview',
          run: async v => {
            const t = (data?.transactions || []).find(x => x.sourceTable === 'customer_invoices' && `${x.reference} · ${x.customerSupplier}` === v.invoice);
            if (!t?.invoiceId) throw new Error('Select a posted customer invoice.');
            await post({ action: 'stage-invoice', invoiceId: t.invoiceId });
            await load();
            return 'Internal preview staged. Nothing was sent to a provider or the FTA.';
          },
        },
      ],
      history: r => r.kind === 'paper' || r.kind === 'tx' ? (data?.audit || []).filter(a => a.target === r.id).map(a => ({ title: a.action, meta: `${a.actor} · ${a.date}` })) : [],
      more: r => {
        if (r.kind === 'tx') return [
          ['Type', r.type], ['Tax date', r.date], ['Reference', r.reference], ['Party', r.customerSupplier], ['Party TRN', r.partyTRN || '—'],
          ['Tax code', codeLabel(r.taxCode)], ['Emirate', r.emirate || '—'], ['Net', money(r.taxableAmount)], ['VAT', money(r.vatAmount)],
          ['Recoverable', r.type === 'Purchase' ? money(r.recoverableVAT ?? 0) : '—'], ['Evidence', r.evidenceReference || '—'], ['Journal', r.journalEntryId || '—'],
        ];
        if (r.kind === 'legacy') return [['Period', period(r)], ['Status', r.status], ['Net VAT', money(r.netVAT)], ['Filed date', r.filedAt]];
        const rep = r.report;
        return [
          ['Period', period(r)],
          ...(r.kind === 'paper' ? [['Status', `${r.status} · version ${r.version}`], ...CHECKS.map(([key, label]) => [label, r.checks[key] ? 'Reviewed' : 'Not yet'])] as [string, string][] : []),
          ...reportPairs(rep),
        ];
      },
    };
  }, [data, load]);

  return (
    <ProtoV2 label="Finance VAT">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
