'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { ORG_DEPARTMENTS_FINANCE as STATIC_DEPTS } from '@/data/finance';
import { PETTY_CASH_CODE, PETTY_BANK_CODE } from '@/lib/finance-codes';
import {
  PETTY_CATEGORIES, PETTY_CATEGORY_LIMITS, PETTY_TRANSACTION_LIMIT,
  findPettyDuplicate, pettyCountsInBalance, pettyLimitFor, pettyMonthOf, pettyStatus,
} from '@/lib/petty-cash-policy';
import type { PettyCashEntry, PettyCashReconciliation } from '@/types';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Petty Cash — the approved design, running the old Petty Cash
 * screen (inline in Finance.tsx, still at ?legacy).
 *
 * The ledger (1050) and its entries, approvals and month-end sign-off all
 * come from the Finance page's own state and handlers, so there is still one
 * petty-cash model. Record expense and replenish keep every old check: the
 * ledger account, the category limits, the duplicate receipt check, the
 * future-date and signed-off-month blocks, and the custodian on a top-up.
 */

type Entry = { kind: 'entry'; key: string } & PettyCashEntry;
type Month = { kind: 'month'; key: string; month: string; book: number; record?: PettyCashReconciliation };
type Legacy = { kind: 'legacy'; key: string } & PettyCashEntry;
type Row = Entry | Month | Legacy;

type Account = { id: string; code: string; name: string; type: string; isActive: number };

const money = (n: unknown) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const files = (v: string | undefined) => {
  try { return JSON.parse(v || '[]') as { name: string; size: number; type: string; data?: string }[]; } catch { return []; }
};
const isoDate = (d: string) => (d.split('-')[0].length === 4 ? d : d.split('-').reverse().join('-'));
const signedOff = (r?: PettyCashReconciliation) => Boolean(r?.signedOffBy && r.signedOffBy.trim());

const movement = (e: PettyCashEntry) => (e.fromVoucher ? (e.type === 'topup' ? 'Cash In' : 'Cash Out') : (e.type === 'topup' ? 'Top Up' : 'Expense'));
const display = (e: PettyCashEntry) => (e.ledgerPosted === false && pettyStatus(e) === 'Approved' ? 'Unposted' : pettyStatus(e));

const TONE: Record<string, Tone> = {
  Approved: 'ok', 'Pending Approval': 'at', Rejected: 'cr', Unposted: 'at',
  'Signed off': 'ok', Open: 'at', 'Not posted': 'nu',
};

export default function FinancePettyCashV2(props: {
  entries: PettyCashEntry[];
  openingBalance: number;
  balance: number;
  loadError: string;
  legacy: PettyCashEntry[];
  recons: PettyCashReconciliation[];
  canApprove: boolean;
  canTopUp: boolean;
  startTab?: string;
  startQuery?: string;
  onReload: () => Promise<void>;
  onApproved: (entry: PettyCashEntry) => Promise<void> | void;
  onSaved: () => Promise<void> | void;
  onSignOff: (month: string, countedCash: number, notes: string) => void;
  onReopen: (month: string) => void;
}) {
  const { entries, openingBalance, balance, loadError, legacy, recons, canApprove, canTopUp } = props;
  const departments = useAdminDeptNames(STATIC_DEPTS);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountError, setAccountError] = useState('');

  useEffect(() => {
    apiJson<Account[]>('/api/accounting?table=chart_of_accounts')
      .then(rows => setAccounts(Array.isArray(rows) ? rows : []))
      .catch(e => setAccountError(e instanceof Error ? e.message : 'The chart of accounts could not be loaded.'));
  }, []);

  const approved = entries.filter(pettyCountsInBalance);
  const pending = entries.filter(e => pettyStatus(e) === 'Pending Approval');
  const topUps = approved.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0);
  const spent = approved.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  const lastTopUp = approved.filter(e => e.type === 'topup').sort((a, b) => b.date.localeCompare(a.date))[0];
  const custodian = approved.filter(e => e.type === 'topup' && e.custodian)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.custodian || '—';
  const reconciled = new Set(recons.filter(signedOff).map(r => r.month));
  const months = [...new Set(entries.map(e => pettyMonthOf(isoDate(e.date))))].sort().reverse();
  const bookAt = (month: string) => openingBalance + approved
    .filter(e => pettyMonthOf(isoDate(e.date)) <= month)
    .reduce((s, e) => s + (e.type === 'topup' ? e.amount : -e.amount), 0);

  const rows = useMemo<Row[]>(() => [
    ...entries.map((e, i) => ({ ...e, kind: 'entry' as const, key: e.id || `${e.date}:${e.receiptNo}:${e.amount}:${i}` })),
    ...months.map(month => ({ kind: 'month' as const, key: 'PCR-' + month, month, book: bookAt(month), record: recons.find(r => r.month === month) })),
    ...legacy.filter(l => !entries.some(e => e.id === l.id)).map((e, i) => ({ ...e, kind: 'legacy' as const, key: 'old-' + (e.id || i) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [entries, recons, legacy, openingBalance]);

  const accountOptions = (mode: 'topup' | 'expense') => accounts
    .filter(a => Number(a.isActive) === 1 && a.id !== PETTY_CASH_CODE
      && (mode === 'expense' ? a.type === 'Expense' : ['Asset', 'Equity'].includes(a.type)));
  const label = (a: Account) => `${a.code} · ${a.name}`;
  const accountId = (text: string | undefined, mode: 'topup' | 'expense') =>
    accountOptions(mode).find(a => label(a) === text)?.id || '';

  const entryFields = (mode: 'topup' | 'expense'): FormField[] => {
    const options = accountOptions(mode);
    const bank = options.find(a => a.id === PETTY_BANK_CODE);
    return [
      { name: 'date', label: 'Date', kind: 'date', required: true, value: today() },
      { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true },
      {
        name: 'account', label: mode === 'expense' ? 'Expense ledger account' : 'Funding account (bank or opening equity)',
        kind: 'select', required: true, wide: true, options: options.map(label),
        value: mode === 'topup' && bank ? label(bank) : undefined,
        hint: mode === 'topup'
          ? 'Use 1010 · Bank Account for a normal replenishment (or an equity account for an opening float). The petty-cash account 1050 cannot fund itself.'
          : 'Expenses post to an expense account. Add accounts in Accounting → Chart of Accounts.',
      },
      { name: 'description', label: 'Description', required: true, wide: true, hint: mode === 'topup' ? 'Source of funds' : 'What was purchased?' },
      { name: 'custodian', label: 'Custodian', required: mode === 'topup', hint: 'Float holder' },
      ...(mode === 'topup'
        ? [{ name: 'source', label: 'Source', kind: 'select', options: ['Bank replenishment', 'Custodian reimbursement'], value: 'Bank replenishment' } as FormField]
        : [
          { name: 'department', label: 'Department', kind: 'select', required: true, options: departments } as FormField,
          {
            name: 'category', label: 'Category', kind: 'select', options: PETTY_CATEGORIES, value: 'Office Supplies',
            hint: `Limits: ${PETTY_CATEGORIES.map(c => `${c} ${PETTY_CATEGORY_LIMITS[c].toLocaleString()}`).join(' · ')} · max AED ${PETTY_TRANSACTION_LIMIT.toLocaleString()} per transaction`,
          } as FormField,
          { name: 'receiptNo', label: 'Receipt No.', hint: 'Typed, or read from the receipt file name when left empty' } as FormField,
        ]),
      { name: 'files', label: mode === 'expense' ? 'Receipt' : 'Supporting documents', kind: 'file', wide: true },
    ];
  };

  const saveEntry = async (mode: 'topup' | 'expense', v: Record<string, string>) => {
    const amount = Number(v.amount);
    const description = String(v.description || '').trim();
    const date = String(v.date || '');
    const category = mode === 'topup' ? 'Top Up' : (v.category || 'Office Supplies');
    const custodianName = String(v.custodian || '').trim();
    const attached = files(v.files);
    const receiptFile = attached[attached.length - 1];
    const receiptHash = receiptFile
      ? `${String(receiptFile.name || '').toLowerCase()}|${receiptFile.size || 0}|${String(receiptFile.type || '').toLowerCase()}`
      : '';
    let receiptNo = String(v.receiptNo || '').trim();
    if (mode === 'expense' && !receiptNo && receiptFile) receiptNo = /(\d{3,10})/.exec(String(receiptFile.name || ''))?.[1] || '';
    const ledgerAccountId = accountId(v.account, mode);

    if (!(amount > 0) || !description) throw new Error('Enter a positive amount and a description.');
    if (!ledgerAccountId) throw new Error('Select the ledger account for this entry.');
    if (mode === 'expense' && !v.department) throw new Error('Please select a department.');
    if (mode === 'topup' && !custodianName) throw new Error('Please name the custodian holding the float.');
    if (date > today()) throw new Error('The date cannot be in the future.');
    if (reconciled.has(date.slice(0, 7))) throw new Error('This month is reconciled and signed off. Reopen it before adding entries.');
    const limit = mode === 'expense' ? pettyLimitFor(category) : PETTY_TRANSACTION_LIMIT;
    if (mode === 'expense' && amount > limit) throw new Error(`This category is limited to AED ${limit.toLocaleString()} per transaction.`);
    const id = crypto.randomUUID();
    if (mode === 'expense') {
      const duplicate = findPettyDuplicate(entries, { id, type: 'expense', receiptNo, amount, receiptHash });
      if (duplicate) throw new Error(`Duplicate receipt: already recorded on ${duplicate.date} as "${duplicate.description}".`);
    }
    await apiJson('/api/finance/petty-cash', {
      method: 'POST',
      body: JSON.stringify({
        id, ledgerAccountId, type: mode, amount, description, date, category,
        receiptNo, receiptHash: receiptHash || undefined,
        department: mode === 'expense' ? v.department : undefined,
        custodian: custodianName || undefined,
        source: mode === 'topup' ? (v.source === 'Custodian reimbursement' ? 'Custodian reimbursement' : 'Bank replenishment') : undefined,
        files: attached,
      } satisfies PettyCashEntry),
    });
    await props.onSaved();
    await props.onReload();
    if (mode === 'topup') return `Petty cash replenished with ${money(amount)}.`;
    return canApprove
      ? `Expense recorded: ${money(amount)}${receiptNo ? ` · receipt ${receiptNo}` : ''}.`
      : `Expense sent to a Finance manager for approval: ${money(amount)}${receiptNo ? ` · receipt ${receiptNo}` : ''}.`;
  };

  const isEntry = (r: Row): r is Entry => r.kind === 'entry';

  const statusText = (r: Row) => (r.kind === 'month' ? (signedOff(r.record) ? 'Signed off' : 'Open') : r.kind === 'legacy' ? 'Not posted' : display(r));
  const legacyCount = rows.filter(r => r.kind === 'legacy').length;

  const config: PageConfig<Row> = {
    title: 'Petty Cash',
    purpose: 'Finance · the petty-cash float, expenses and their approval, and the month-end count',
    crumb: 'Petty Cash',
    icon: 'wallet',
    listTitle: 'Petty cash transactions',
    listSub: `Balance and voucher movements come from the Petty Cash ledger (${PETTY_CASH_CODE}).`,
    idOf: r => r.key,
    refOf: r => (r.kind === 'month' ? `Month ${r.month}` : r.voucherReference || r.receiptNo || r.date),
    detailTitle: r => (r.kind === 'month' ? `Month-end reconciliation ${r.month}` : r.description),
    statusOf: statusText,
    statusTone: TONE,
    searchText: r => (r.kind === 'month'
      ? r.month
      : [r.date, isoDate(r.date), r.description, r.category, r.receiptNo, r.department, r.custodian, r.voucherReference].join(' ')),
    dateOf: r => (r.kind === 'month' ? `${r.month}-01` : isoDate(r.date)),
    allMatch: r => r.kind === 'entry',
    start: { tab: props.startTab, query: props.startQuery || undefined },
    onRefresh: props.onReload,
    columns: [
      { key: 'date', label: 'Date', kind: 'date', value: r => (r.kind === 'month' ? r.month : isoDate(r.date)) },
      { key: 'description', label: 'Description', value: r => (r.kind === 'month' ? `Book balance at month end` : r.description) },
      { key: 'type', label: 'Type', value: r => (r.kind === 'month' ? 'Month-end' : movement(r)) },
      { key: 'status', label: 'Status', kind: 'status', value: statusText },
      { key: 'category', label: 'Category', value: r => (r.kind === 'month' ? '' : r.category || '—') },
      { key: 'receipt', label: 'Receipt #', kind: 'ref', value: r => (r.kind === 'month' ? '' : r.receiptNo || '—') },
      { key: 'custodian', label: 'Custodian', kind: 'person', value: r => (r.kind === 'month' ? r.record?.signedOffBy || '' : r.custodian || '—') },
      {
        key: 'amount', label: 'Amount', kind: 'money',
        value: r => (r.kind === 'month' ? money(r.book) : `${r.type === 'topup' ? '+' : '-'} ${money(r.amount)}`),
      },
    ],
    tabs: [
      { label: 'Expenses', match: r => r.kind === 'entry' && r.type === 'expense' },
      { label: 'Top-ups', match: r => r.kind === 'entry' && r.type === 'topup' },
      { label: 'Pending approval', match: r => r.kind === 'entry' && pettyStatus(r) === 'Pending Approval' },
      { label: 'Month-end', match: r => r.kind === 'month' },
      ...(legacyCount ? [{ label: 'Browser recovery', match: (r: Row) => r.kind === 'legacy' }] : []),
    ],
    chips: ['Category', 'Type', { label: 'Department', of: r => (r.kind === 'month' ? '' : r.department || '') }],
    kpis: () => [
      {
        label: 'Current balance', value: money(balance), icon: 'wallet',
        tone: balance < 1000 ? 'cr' : balance < 5000 ? 'at' : 'ok',
        note: balance < 1000 ? 'Low balance · please top up' : balance < 5000 ? 'Balance running low' : `Ledger ${PETTY_CASH_CODE}`,
      },
      {
        label: 'Pending approval', icon: 'clock', tab: 'Pending approval',
        value: pending.length ? `${pending.length} · ${money(pending.reduce((s, e) => s + e.amount, 0))}` : '0',
        tone: pending.length ? 'at' : 'ok',
        note: pending.length ? 'Expenses waiting for Finance approval' : 'Nothing waiting',
      },
      { label: 'Cash in / out', icon: 'coins', value: `${money(topUps)} / ${money(spent)}`, note: 'Approved and posted movements' },
      { label: 'Custodian', icon: 'user', value: custodian, note: lastTopUp ? `Float since ${isoDate(lastTopUp.date)}` : 'No replenishment yet' },
    ],
    panels: list => {
      const byCat = new Map<string, number>();
      list.filter(isEntry).filter(e => e.type === 'expense' && pettyCountsInBalance(e))
        .forEach(e => byCat.set(e.category || 'Other', (byCat.get(e.category || 'Other') || 0) + e.amount));
      const items = [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }));
      return <BarsPanel title="Spending by category" sub="AED, approved expenses in view" icon="wallet"
        items={items.length ? items : [{ label: 'No approved expenses yet', value: 0 }]} />;
    },
    notes: [
      ...(loadError ? [{ text: loadError, tone: 'cr' as Tone }] : []),
      ...(accountError ? [{ text: `Ledger accounts: ${accountError}`, tone: 'cr' as Tone }] : []),
      ...(legacyCount ? [{
        text: `${legacyCount} older browser cash record${legacyCount > 1 ? 's are' : ' is'} kept for reconciliation (Browser recovery tab). They have not been posted again or discarded. Reconcile them against your ledger and opening balance before recording adjustments.`,
        tone: 'at' as Tone,
      }] : []),
    ],
    rowNotes: r => {
      if (r.kind === 'month') {
        if (signedOff(r.record)) return [{ text: `Signed off by ${r.record?.signedOffBy} on ${r.record?.signedOffDate}. Counted ${money(r.record?.countedCash)} · variance ${money(r.record?.difference)}.`, tone: Math.abs(Number(r.record?.difference) || 0) < 0.01 ? 'ok' : 'cr' }];
        return [{ text: canApprove ? 'Count the cash, then sign off the month. Entries dated in a signed-off month are locked.' : 'A Finance manager signs off the month after counting the cash.', tone: 'in' }];
      }
      if (r.kind === 'legacy') return [{ text: 'An older browser record. It is not in the ledger and is kept only for reconciliation.', tone: 'at' }];
      const notes: { text: string; tone?: Tone }[] = [];
      if (pettyStatus(r) === 'Pending Approval') notes.push({ text: canApprove ? 'Waiting for your approval.' : 'Waiting for a Finance manager to approve.', tone: 'at' });
      if (r.rejectionReason) notes.push({ text: `Rejected: ${r.rejectionReason}`, tone: 'cr' });
      if (r.ledgerPosted === false && pettyStatus(r) === 'Approved') notes.push({ text: 'Approved but not yet posted to the ledger.', tone: 'at' });
      return notes;
    },
    flowFor: r => (r.kind === 'entry' && r.type === 'expense' && !r.fromVoucher
      ? (pettyStatus(r) === 'Rejected' ? ['Submitted', 'Rejected'] : ['Submitted', 'Approved', 'Posted'])
      : r.kind === 'month' ? ['Open', 'Signed off'] : undefined),
    stageOf: r => (r.kind === 'entry' && r.type === 'expense' && !r.fromVoucher
      ? (pettyStatus(r) === 'Pending Approval' ? 'Submitted' : pettyStatus(r) === 'Rejected' ? 'Rejected' : r.ledgerPosted === false ? 'Approved' : 'Posted')
      : statusText(r)),
    more: r => {
      if (r.kind === 'month') return [
        ['Book balance', money(r.book)],
        ['Counted cash', r.record ? money(r.record.countedCash) : '—'],
        ['Variance', r.record ? money(r.record.difference) : '—'],
        ['Notes', r.record?.notes || '—'],
      ];
      return [
        ['Voucher reference', r.voucherReference || '—'],
        ['Department', r.department || '—'],
        ['Source', r.fromVoucher ? 'Accounting voucher' : r.source || (r.type === 'topup' ? 'Bank replenishment' : '—')],
        ['Submitted by', r.submittedBy || '—'],
        [pettyStatus(r) === 'Rejected' ? 'Rejected by' : 'Approved by', r.approvedBy ? `${r.approvedBy}${r.approvedDate ? ` · ${r.approvedDate}` : ''}` : '—'],
        ['Rejection reason', r.rejectionReason || '—'],
      ];
    },
    documents: r => (r.kind === 'month' ? [] : (r.files || []).map(f => ({
      name: f.name, meta: f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : '', href: f.data,
    }))),
    actions: [
      {
        label: 'Approve', tone: 'primary',
        show: r => canApprove && r.kind === 'entry' && pettyStatus(r) === 'Pending Approval',
        run: async r => {
          if (r.kind !== 'entry') return;
          await apiJson('/api/finance/petty-cash', { method: 'POST', body: JSON.stringify({ action: 'approve', id: r.id }) });
          await props.onReload();
          await props.onApproved(r);
          return `Approved: ${r.description}.`;
        },
      },
      {
        label: 'Reject', tone: 'danger', title: 'Reject petty-cash expense', submit: 'Reject expense',
        show: r => canApprove && r.kind === 'entry' && pettyStatus(r) === 'Pending Approval',
        fields: r => [{ name: 'reason', label: `Reason for rejecting ${r.kind === 'month' ? 'this expense' : r.description || 'this expense'}`, kind: 'textarea', required: true, wide: true }],
        run: async (r, v) => {
          if (r.kind !== 'entry') return;
          if (!String(v.reason || '').trim()) throw new Error('Give the reason for rejecting it.');
          await apiJson('/api/finance/petty-cash', { method: 'POST', body: JSON.stringify({ action: 'reject', id: r.id, reason: v.reason }) });
          await props.onReload();
          return `Rejected: ${r.description}.`;
        },
      },
      {
        label: 'Sign off month', tone: 'primary', submit: 'Sign off',
        show: r => canApprove && r.kind === 'month' && !signedOff(r.record),
        title: 'Month-end reconciliation',
        intro: 'Count the cash in the box and enter the total. The variance against the book balance is saved with your sign-off.',
        fields: r => [
          { name: 'counted', label: 'Counted cash (AED)', kind: 'money', required: true, hint: r.kind === 'month' ? `Book balance ${money(r.book)}` : undefined },
          { name: 'notes', label: 'Notes', wide: true, hint: 'Variance explanation (if any)' },
        ],
        run: (r, v) => {
          if (r.kind !== 'month') return;
          if (String(v.counted ?? '') === '' || !Number.isFinite(Number(v.counted)) || Number(v.counted) < 0) throw new Error('Enter the counted cash.');
          const counted = Number(v.counted);
          props.onSignOff(r.month, counted, String(v.notes || ''));
          const variance = Math.round((counted - r.book) * 100) / 100;
          return `${r.month} signed off. Variance ${money(variance)}.`;
        },
      },
      {
        label: 'Reopen month', tone: 'secondary',
        show: r => canApprove && r.kind === 'month' && signedOff(r.record),
        run: r => { if (r.kind === 'month') props.onReopen(r.month); },
      },
    ],
    toolActions: [
      {
        label: 'Record expense', icon: 'receipt', title: 'Record expense',
        intro: canApprove ? 'You can approve this expense immediately.' : 'This expense will be sent to a Finance manager for approval.',
        submit: canApprove ? 'Record expense' : 'Submit for approval',
        fields: () => entryFields('expense'),
        run: v => saveEntry('expense', v),
      },
      {
        label: 'Replenish', icon: 'plus', title: 'Petty cash top up', submit: 'Top up', show: canTopUp,
        fields: () => entryFields('topup'),
        run: v => saveEntry('topup', v),
      },
    ],
    emptyText: 'No transactions yet',
  };

  return (
    <ProtoV2 label="Finance Petty Cash">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
