'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { isPayablesJournal, round2 } from '@/lib/accounting';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import type { ChartOfAccount, Ledger, TrialBalanceRow } from '@/types';
import type { Attachment } from '@/components/ui/FileUpload';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import {
  AccountForm, JournalForm, VoucherForm, LS_JOURNALS, VOUCHERS, load, mapLedgerData, voucherKindOf, voucherNumber,
  type COAAccount, type FiscalYear, type JournalEntry, type JournalLine, type VoucherKind,
} from '@/components/modules/Accounting';

/*
 * Finance · General Ledger — the approved design, running the old Accounting
 * screen (still at ?legacy).
 *
 * Without ?tx it is the accounts side: Chart of Accounts (with hierarchy,
 * edit, activate/deactivate, delete), Ledgers (edit, delete, and a dated
 * statement with opening and closing balance), Fiscal Periods and the review
 * of old browser journals. With ?tx=<voucher> (the sidebar links) it is that
 * voucher register: view, post, edit a draft journal, reverse.
 *
 * The old account, ledger, journal and voucher forms open unchanged on top of
 * the page, so every rule they enforce stays the same.
 */

type Chart = { kind: 'chart'; depth: number } & COAAccount;
type Led = { kind: 'ledger' } & COAAccount;
type Line = { kind: 'line'; id: string; date: string; reference: string; description: string; debit: number; credit: number; balance: number; journalId: string };
type Jour = { kind: 'journal'; voucher: VoucherKind } & JournalEntry;
type Period = { kind: 'period' } & FiscalYear;
type Browser = { kind: 'browser'; review: string } & JournalEntry;
type Row = Chart | Led | Line | Jour | Period | Browser;

type ApiEntry = Omit<JournalEntry, 'lines' | 'attachments'> & { lines: string | JournalLine[]; attachments?: string | Attachment[] };

const money = (n: number) => 'AED ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const vno = (j: JournalEntry) => voucherNumber(j) || 'Draft';
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => today().slice(0, 8) + '01';
const TONE: Record<string, Tone> = {
  Active: 'ok', Inactive: 'nu', Draft: 'at', Posted: 'ok', Reversed: 'nu', Open: 'ok', Closed: 'nu', Movement: 'in',
  'Ready for review': 'at', 'Account mapping required': 'cr', 'Out of balance': 'cr', 'Review matching reference': 'at',
  'Already in shared ledger': 'ok', 'Matches shared journal': 'ok', 'Historical reversal — manual review': 'at',
};

const txFromUrl = (): VoucherKind | null => {
  if (typeof window === 'undefined') return null;
  const tx = new URLSearchParams(window.location.search).get('tx');
  return tx && VOUCHERS.some(v => v.id === tx) ? tx as VoucherKind : null;
};

export default function FinanceLedgerV2() {
  const { currentUser } = useERP();
  const isFin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const canPost = canProcessPurchase(currentUser);
  const canManage = isFin;

  const [tx, setTx] = useState<VoucherKind | null>(txFromUrl);
  const [chartAccounts, setChartAccounts] = useState<COAAccount[]>([]);
  const [accounts, setAccounts] = useState<COAAccount[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [periods, setPeriods] = useState<FiscalYear[]>([]);
  const [legacy] = useState<JournalEntry[]>(() => load(LS_JOURNALS, []));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [hierarchy, setHierarchy] = useState(false);
  const [statement, setStatement] = useState<{ ledgerId: string; from: string; to: string } | null>(null);
  const [form, setForm] = useState<'' | 'account' | 'ledger' | 'journal' | 'voucher'>('');
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [startTab, setStartTab] = useState<string | undefined>(undefined);
  const [pageKey, setPageKey] = useState(0);

  const loadLedger = useCallback(async () => {
    const [coa, ledgerRows, entries, trialBalance, fiscal] = await Promise.all([
      apiJson<ChartOfAccount[]>('/api/accounting?table=chart_of_accounts'),
      apiJson<Ledger[]>('/api/accounting?table=ledgers'),
      apiJson<ApiEntry[]>('/api/accounting?table=journal_entries'),
      apiJson<{ rows: TrialBalanceRow[] }>('/api/accounting?action=trial-balance'),
      apiJson<FiscalYear[]>('/api/finance/periods'),
    ]);
    const mapped = mapLedgerData(coa, ledgerRows, entries, trialBalance);
    setChartAccounts(mapped.chartAccounts);
    setAccounts(mapped.accounts);
    setJournals(mapped.journals);
    setPeriods(fiscal);
    setReady(true);
    setError('');
  }, []);
  useEffect(() => { void loadLedger().catch(e => setError(e instanceof Error ? e.message : 'Could not load the shared ledger.')); }, [loadLedger]);
  useEffect(() => {
    const sync = () => { setTx(txFromUrl()); setPageKey(k => k + 1); };
    return subscribeToNavigation(sync);
  }, []);

  /* Same write path as the old screen: one POST, then reload and tell the rest of Finance. */
  const write = useCallback(async (action: string, table: string, data: unknown) => {
    if (!ready || saving) return false;
    setSaving(true); setFormError('');
    try {
      await apiJson('/api/accounting', { method: 'POST', body: JSON.stringify({ action, table, data }) });
      window.dispatchEvent(new Event('finance-records-changed'));
      await loadLedger();
      return true;
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'The ledger could not be updated.');
      return false;
    } finally { setSaving(false); }
  }, [ready, saving, loadLedger]);
  const writeOrThrow = async (action: string, table: string, data: unknown) => {
    await apiJson('/api/accounting', { method: 'POST', body: JSON.stringify({ action, table, data }) });
    window.dispatchEvent(new Event('finance-records-changed'));
    await loadLedger();
  };
  const accountPayload = (a: COAAccount) => ({
    id: a.id, code: a.code, name: a.name, nameAr: a.nameAr, type: a.type, description: a.category,
    isActive: a.active && !a.archived, parentId: a.parentId || '', currency: a.currency || 'AED',
    usageType: a.usageType || 'Posting', openingBalance: a.openingBalance || 0,
  });
  const ledgerPayload = (l: COAAccount) => ({
    id: l.id, code: l.code, name: l.name, nameAr: l.nameAr, type: l.type, chartOfAccountId: l.chartOfAccountId || '',
    description: l.category, isActive: l.active && !l.archived, currency: l.currency || 'AED', openingBalance: l.openingBalance || 0,
  });
  const saveJournal = (entry: JournalEntry, postNow = false) => write('post-entry', 'journal_entries', { ...entry, postNow });

  const reconcileLegacy = useCallback((entry: JournalEntry) => {
    if (journals.some(row => row.id === 'LEGACY-' + entry.id || row.id === entry.id)) return 'Already in shared ledger';
    if (entry.reference) {
      const matches = journals.filter(row => row.reference === entry.reference);
      const signature = (row: JournalEntry) => row.lines.map(line =>
        [line.accountCode || accounts.find(a => a.id === line.accountId)?.code || line.accountId,
          Number(line.debit).toFixed(2), Number(line.credit).toFixed(2)].join(':')).sort().join('|');
      if (matches.some(row => row.date === entry.date && signature(row) === signature(entry))) return 'Matches shared journal';
      if (matches.length) return 'Review matching reference';
    }
    if (entry.status === 'Reversed') return 'Historical reversal — manual review';
    if (entry.lines.some(line => !accounts.some(a => a.code === line.accountCode && a.active))) return 'Account mapping required';
    const debit = entry.lines.reduce((s, l) => s + Number(l.debit), 0);
    const credit = entry.lines.reduce((s, l) => s + Number(l.credit), 0);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit <= 0 || Math.abs(debit - credit) >= 0.005) return 'Out of balance';
    return 'Ready for review';
  }, [journals, accounts]);

  /* Ledger statement: posted lines for one ledger, opening balance carried from before the range. */
  const statementData = useMemo(() => {
    if (!statement) return null;
    const acct = accounts.find(a => a.id === statement.ledgerId);
    if (!acct) return null;
    const relevant = journals.filter(j => j.status === 'Posted')
      .map(j => ({ ...j, lines: j.lines.filter(l => l.accountId === statement.ledgerId) }))
      .filter(j => j.lines.length).sort((a, b) => a.date.localeCompare(b.date));
    const visible = relevant.filter(j => (!statement.from || j.date >= statement.from) && (!statement.to || j.date <= statement.to));
    const opening = round2(relevant.filter(j => statement.from && j.date < statement.from)
      .flatMap(j => j.lines).reduce((s, l) => s + l.debit - l.credit, Number(acct.openingBalance || 0)));
    let running = opening;
    const lines: Line[] = visible.flatMap(j => j.lines.map((l, i) => {
      running = round2(running + l.debit - l.credit);
      return { kind: 'line' as const, id: `${j.id}:${i}`, date: j.date, reference: vno(j), description: l.description || j.description || '', debit: l.debit, credit: l.credit, balance: running, journalId: j.id };
    }));
    const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
    const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
    return { acct, lines, opening, debit, credit, closing: round2(opening + debit - credit) };
  }, [statement, accounts, journals]);

  const chartRows = useMemo<Chart[]>(() => {
    const sorted = [...chartAccounts].sort((a, b) => a.code.localeCompare(b.code));
    if (!hierarchy) return sorted.map(a => ({ kind: 'chart' as const, depth: 0, ...a }));
    const ids = new Set(sorted.map(a => a.id));
    const kids = new Map<string, COAAccount[]>();
    const roots: COAAccount[] = [];
    for (const a of sorted) {
      const p = a.parentId && ids.has(a.parentId) ? a.parentId : null;
      if (!p) roots.push(a); else kids.set(p, [...(kids.get(p) || []), a]);
    }
    const out: Chart[] = []; const seen = new Set<string>();
    const walk = (list: COAAccount[], depth: number) => { for (const a of list) { if (seen.has(a.id)) continue; seen.add(a.id); out.push({ kind: 'chart', depth, ...a }); walk(kids.get(a.id) || [], depth + 1); } };
    walk(roots, 0);
    for (const a of sorted) if (!seen.has(a.id)) out.push({ kind: 'chart', depth: 0, ...a });
    return out;
  }, [chartAccounts, hierarchy]);

  const rows = useMemo<Row[]>(() => tx
    ? journals.filter(j => voucherKindOf(j) === tx).map(j => ({ kind: 'journal' as const, voucher: tx, ...j }))
    : [
      ...chartRows,
      ...[...accounts].sort((a, b) => a.code.localeCompare(b.code)).map(a => ({ kind: 'ledger' as const, ...a })),
      ...(statementData?.lines || []),
      ...periods.map(p => ({ kind: 'period' as const, ...p })),
      ...(ready ? legacy.map(j => ({ kind: 'browser' as const, review: reconcileLegacy(j), ...j })) : []),
    ], [tx, journals, chartRows, accounts, statementData, periods, legacy, ready, reconcileLegacy]);

  const config = useMemo<PageConfig<Row>>(() => {
    const meta = VOUCHERS.find(v => v.id === tx);
    const statusOf = (r: Row): string => {
      if (r.kind === 'chart' || r.kind === 'ledger') return r.active ? 'Active' : 'Inactive';
      if (r.kind === 'journal' || r.kind === 'browser') return r.kind === 'browser' ? r.review : r.status;
      if (r.kind === 'period') return r.status;
      return 'Movement';
    };
    const refOf = (r: Row) => r.kind === 'chart' || r.kind === 'ledger' ? r.code : r.kind === 'journal' || r.kind === 'browser' ? vno(r) : r.kind === 'line' ? r.reference : r.name;
    const nameOf = (r: Row) => r.kind === 'chart' ? `${r.depth ? '\u00a0\u00a0'.repeat(r.depth) + '↳ ' : ''}${r.name}${r.hasChildren ? ' (group)' : ''}`
      : r.kind === 'ledger' ? r.name : r.kind === 'period' ? `${r.startDate} to ${r.endDate}` : r.description || '—';
    const debitOf = (r: Row) => r.kind === 'journal' || r.kind === 'browser' ? r.lines.reduce((s, l) => s + Number(l.debit), 0) : r.kind === 'line' ? r.debit : null;
    const creditOf = (r: Row) => r.kind === 'journal' || r.kind === 'browser' ? r.lines.reduce((s, l) => s + Number(l.credit), 0) : r.kind === 'line' ? r.credit : null;
    const canReverse = (j: JournalEntry) => canPost && j.status === 'Posted' && !isPayablesJournal(j.id) && !j.reversalOf && !journals.some(x => x.reversalOf === j.id);
    const openForm = (kind: typeof form, id: string | null = null) => { setEditId(id); setFormError(''); setForm(kind); };
    const lineText = (l: JournalLine) => `${l.accountCode} · ${l.accountName}`;
    const lineAmount = (l: JournalLine) => l.debit ? `Dr ${money(l.debit)}` : `Cr ${money(l.credit)}`;

    const voucherConfig: Omit<PageConfig<Row>, 'idOf' | 'statusOf'> = {
      title: meta?.label || 'Vouchers',
      purpose: 'Finance · General Ledger · balanced double-entry vouchers in the shared ledger',
      crumb: meta?.label || 'Vouchers',
      home: { label: 'General Ledger', href: '/finance/accounting' },
      icon: 'book',
      listTitle: `${meta?.label || 'Vouchers'} register`,
      listSub: 'Each voucher posts as a balanced journal. The FAC document number is given when it is posted.',
      emptyText: ready ? `No ${(meta?.label || 'vouchers').toLowerCase()} yet. Use “${meta?.addLabel}” to record the first one.` : 'Loading ledger data…',
      createLabel: isFin && ready ? meta?.addLabel : undefined,
      onCreate: isFin && ready ? () => { if (tx === 'journal') openForm('journal'); else openForm('voucher'); } : undefined,
      tabs: [
        { label: 'Draft', match: (r: Row) => r.kind === 'journal' && r.status === 'Draft' },
        { label: 'Posted', match: (r: Row) => r.kind === 'journal' && r.status === 'Posted' },
        { label: 'Reversed', match: (r: Row) => r.kind === 'journal' && r.status === 'Reversed' },
      ],
      columns: [
        { key: 'no', label: 'Document no.', kind: 'ref', value: refOf },
        { key: 'ref', label: 'External reference', value: r => r.kind === 'journal' ? r.reference || '—' : '—' },
        { key: 'date', label: 'Date', kind: 'date', value: r => r.kind === 'journal' ? r.date : '' },
        { key: 'desc', label: 'Description', value: nameOf },
        { key: 'lines', label: 'Ledger lines', value: r => r.kind === 'journal' ? r.lines.slice(0, 2).map(l => `${l.accountCode} ${l.debit ? 'Dr' : 'Cr'}`).join(' · ') + (r.lines.length > 2 ? ` +${r.lines.length - 2}` : '') : '' },
        { key: 'dr', label: 'Debit', kind: 'money', value: r => money(debitOf(r) || 0) },
        { key: 'cr', label: 'Credit', kind: 'money', value: r => money(creditOf(r) || 0) },
        { key: 'status', label: 'Status', kind: 'status', value: statusOf, tone: r => TONE[statusOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const js = list.filter((r): r is Jour => r.kind === 'journal');
        const month = today().slice(0, 7);
        const posted = js.filter(j => j.status === 'Posted');
        return [
          { label: 'This month', value: money(posted.filter(j => j.date.startsWith(month)).reduce((s, j) => s + j.totalDebit, 0)), note: 'Posted, calendar month', tone: 'nu', icon: 'cal', tab: 'Posted' },
          { label: 'Drafts', value: String(js.filter(j => j.status === 'Draft').length), note: 'Not posted yet', tone: js.some(j => j.status === 'Draft') ? 'at' : 'ok', icon: 'edit', tab: 'Draft' },
          { label: 'Posted', value: String(posted.length), note: money(posted.reduce((s, j) => s + j.totalDebit, 0)), tone: 'ok', icon: 'check', tab: 'Posted' },
          { label: 'This year', value: money(posted.filter(j => j.date.startsWith(month.slice(0, 4))).reduce((s, j) => s + j.totalDebit, 0)), note: 'Posted, calendar year', tone: 'nu', icon: 'chart', tab: 'Posted' },
        ];
      },
      actions: [
        {
          label: 'Post', tone: 'primary', show: r => r.kind === 'journal' && isFin && r.status === 'Draft' && canPost,
          title: 'Post this voucher to the ledger?', fields: [],
          run: async r => { if (r.kind === 'journal') await writeOrThrow('post-entry', 'journal_entries', { ...r, postNow: true }); return 'Posted to the ledger'; },
        },
        {
          label: 'Edit draft', tone: 'secondary', show: r => r.kind === 'journal' && isFin && r.status === 'Draft' && r.voucher === 'journal',
          fields: [], run: async r => { openForm('journal', r.id); },
        },
        {
          label: 'Reverse', tone: 'secondary', show: r => r.kind === 'journal' && canReverse(r),
          title: 'Reverse this voucher',
          intro: 'This posts an offsetting journal dated today. The original stays in the ledger.',
          fields: [{ name: 'confirm', label: 'Confirm', kind: 'select', required: true, options: ['Post the offsetting journal'], value: 'Post the offsetting journal' }],
          submit: 'Reverse',
          run: async r => { if (r.kind === 'journal') await writeOrThrow('reverse-entry', 'journal_entries', { id: r.id }); return 'Offsetting journal posted'; },
        },
      ],
      toolActions: [
        {
          label: 'Voucher type', icon: 'list', title: 'Show another voucher type',
          fields: [{ name: 'kind', label: 'Voucher type', kind: 'select', required: true, options: VOUCHERS.map(v => v.label), value: meta?.label }],
          submit: 'Show',
          run: async v => { const k = VOUCHERS.find(x => x.label === v.kind); if (k) navigateTo(`/finance/accounting?tx=${k.id}`); },
        },
      ],
    };

    const accountsConfig: Omit<PageConfig<Row>, 'idOf' | 'statusOf'> = {
      title: 'General Ledger',
      purpose: 'Finance · Chart of accounts, ledgers, statements and fiscal periods',
      crumb: 'General Ledger',
      home: { label: 'Finance', href: '/finance' },
      icon: 'book',
      listTitle: 'Accounts',
      listSub: 'The chart of accounts classifies; ledgers carry the postings and balances.',
      emptyText: ready ? 'Nothing here yet' : 'Loading ledger data… accounts, journals and periods',
      allMatch: r => r.kind === 'chart',
      createLabel: canManage && ready ? 'New chart account' : undefined,
      onCreate: canManage && ready ? () => openForm('account') : undefined,
      start: startTab ? { tab: startTab } : undefined,
      tabs: [
        { label: 'Ledgers', match: (r: Row) => r.kind === 'ledger' },
        ...(statementData ? [{ label: 'Ledger statement', match: (r: Row) => r.kind === 'line' }] : []),
        { label: 'Fiscal periods', match: (r: Row) => r.kind === 'period' },
        ...(legacy.length ? [{ label: 'Browser journals', match: (r: Row) => r.kind === 'browser' }] : []),
      ],
      chips: [
        { label: 'Type', of: r => r.kind === 'chart' || r.kind === 'ledger' ? r.type : '' },
        { label: 'Usage', of: r => r.kind === 'chart' ? (r.isGroup ? 'Group' : 'Posting') : '' },
        { label: 'Status', of: r => r.kind === 'chart' || r.kind === 'ledger' ? statusOf(r) : '' },
      ],
      columns: [
        { key: 'code', label: 'Code / reference', kind: 'ref', value: refOf },
        { key: 'name', label: 'Account / description', value: nameOf },
        { key: 'type', label: 'Type / date', value: r => r.kind === 'chart' || r.kind === 'ledger' ? r.type : r.kind === 'line' || r.kind === 'browser' ? r.date : r.kind === 'period' ? r.name : '' },
        { key: 'usage', label: 'Usage / chart', value: r => r.kind === 'chart' ? (r.isGroup ? 'Group' : 'Posting') : r.kind === 'ledger' ? (r.chartOfAccountCode ? `${r.chartOfAccountCode} · ${r.chartOfAccountName}` : '—') : '' },
        { key: 'dr', label: 'Debit', kind: 'money', value: r => { const v = debitOf(r); return v == null ? '' : money(v); } },
        { key: 'cr', label: 'Credit', kind: 'money', value: r => { const v = creditOf(r); return v == null ? '' : money(v); } },
        { key: 'bal', label: 'Balance / ledgers', kind: 'money', value: r => r.kind === 'ledger' ? money(r.balance) : r.kind === 'line' ? money(r.balance) : r.kind === 'chart' ? `${r.ledgerCount || 0} ledgers` : '' },
        { key: 'status', label: 'Status', kind: 'status', value: statusOf, tone: r => TONE[statusOf(r)] ?? 'nu' },
      ],
      kpis: () => {
        const draft = journals.filter(j => j.status === 'Draft').length;
        const open = periods.filter(p => p.status === 'Open').length;
        return statementData ? [
          { label: 'Opening balance', value: money(statementData.opening), note: `${statementData.acct.code} · from ${statement?.from || 'the start'}`, tone: 'nu', icon: 'book', tab: 'Ledger statement' },
          { label: 'Debit movements', value: money(statementData.debit), note: `${statementData.lines.length} posted lines`, tone: 'nu', icon: 'down', tab: 'Ledger statement' },
          { label: 'Credit movements', value: money(statementData.credit), note: 'In the selected dates', tone: 'nu', icon: 'arrow', tab: 'Ledger statement' },
          { label: 'Closing balance', value: money(statementData.closing), note: `To ${statement?.to || 'today'}`, tone: 'in', icon: 'scale', tab: 'Ledger statement' },
        ] : [
          { label: 'Chart accounts', value: String(chartAccounts.length), note: `${chartAccounts.filter(a => !a.active).length} inactive`, tone: 'nu', icon: 'list', tab: 'All' },
          { label: 'Ledgers', value: String(accounts.length), note: `${accounts.filter(a => a.active).length} active`, tone: 'nu', icon: 'book', tab: 'Ledgers' },
          { label: 'Draft vouchers', value: String(draft), note: 'Not posted yet', tone: draft ? 'at' : 'ok', icon: 'edit' },
          { label: 'Open fiscal periods', value: String(open), note: 'Close them in Reports & Statements', tone: 'nu', icon: 'cal', tab: 'Fiscal periods' },
        ];
      },
      note: statementData ? `Statement for ${statementData.acct.code} · ${statementData.acct.name}, ${statement?.from || 'start'} to ${statement?.to || 'today'}. Posted journals only.` : undefined,
      panels: () => {
        const by = new Map<string, number>();
        for (const a of accounts) by.set(a.type, (by.get(a.type) || 0) + Math.abs(a.balance));
        const items = [...by.entries()].map(([label, value]) => ({ label, value: Math.round(value), tone: 'in' as Tone }));
        return <BarsPanel title="Ledger balances by type" sub="AED, from the trial balance" icon="scale" items={items.length ? items : [{ label: 'No balances yet', value: 0 }]} />;
      },
      rowNotes: r => {
        if (r.kind === 'browser') return [{ text: 'This journal was kept in an old browser only. Compare it with the shared ledger before copying it as a draft.', tone: 'at' }];
        if (r.kind === 'period') return [{ text: 'Periods are opened and closed in Reports & Statements, under Period Close.', tone: 'nu' }];
        if ((r.kind === 'chart' || r.kind === 'ledger') && !r.active) return [{ text: 'Inactive: it does not accept journal postings.', tone: 'nu' }];
        return [];
      },
      actions: [
        {
          label: 'Open statement', tone: 'primary', show: r => r.kind === 'ledger',
          title: 'Ledger statement', intro: 'Shows posted lines for this ledger, with the balance carried in from before the first date.',
          fields: r => [
            { name: 'from', label: 'From', kind: 'date', value: statement?.ledgerId === r.id ? statement.from : monthStart() },
            { name: 'to', label: 'To', kind: 'date', value: statement?.ledgerId === r.id ? statement.to : today() },
          ],
          submit: 'Show statement',
          run: async (r, v) => { setStatement({ ledgerId: r.id, from: v.from || '', to: v.to || '' }); setStartTab('Ledger statement'); setPageKey(k => k + 1); },
        },
        { label: 'Edit ledger', tone: 'secondary', show: r => r.kind === 'ledger' && canManage, fields: [], run: async r => { openForm('ledger', r.id); } },
        {
          label: 'Delete ledger', tone: 'danger', show: r => r.kind === 'ledger' && canManage,
          title: 'Delete this ledger?', intro: 'Ledgers that already have transactions must be deactivated instead.',
          fields: [], submit: 'Delete',
          run: async r => {
            if (!window.confirm(`Delete ledger ${refOf(r)}? Ledgers that already have transactions must be deactivated instead.`)) return;
            await apiJson(`/api/accounting?table=ledgers&id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
            if (statement?.ledgerId === r.id) setStatement(null);
            await loadLedger(); return 'Ledger deleted';
          },
        },
        { label: 'Edit account', tone: 'secondary', show: r => r.kind === 'chart' && canManage, fields: [], run: async r => { openForm('account', r.id); } },
        {
          label: 'Deactivate', tone: 'secondary', show: r => r.kind === 'chart' && canManage && r.active,
          title: 'Deactivate this account?', intro: 'It will stop accepting journal postings. You can activate it again later.',
          fields: [{ name: 'confirm', label: 'Confirm', kind: 'select', required: true, options: ['Deactivate the account'], value: 'Deactivate the account' }],
          submit: 'Deactivate',
          run: async r => { if (r.kind === 'chart') await writeOrThrow('create', 'chart_of_accounts', accountPayload({ ...r, active: false, archived: true })); return 'Account deactivated'; },
        },
        {
          label: 'Activate', tone: 'secondary', show: r => r.kind === 'chart' && canManage && !r.active, fields: [],
          run: async r => { if (r.kind === 'chart') await writeOrThrow('create', 'chart_of_accounts', accountPayload({ ...r, active: true, archived: false })); return 'Account activated'; },
        },
        {
          label: 'Delete account', tone: 'danger', show: r => r.kind === 'chart' && canManage, fields: [],
          run: async r => {
            if (!window.confirm(`Delete chart account ${refOf(r)}? Accounts linked to ledgers or transactions must be kept.`)) return;
            await apiJson(`/api/accounting?table=chart_of_accounts&id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
            await loadLedger(); return 'Chart account deleted';
          },
        },
        {
          label: 'Open voucher', tone: 'secondary', show: r => r.kind === 'line', fields: [],
          run: async r => { if (r.kind !== 'line') return; const j = journals.find(x => x.id === r.journalId); if (j) navigateTo(`/finance/accounting?tx=${voucherKindOf(j)}`); },
        },
        {
          label: 'Open Period Close', tone: 'primary', show: r => r.kind === 'period', fields: [],
          run: async () => { navigateTo('/finance/statements?tab=periods'); },
        },
        {
          label: 'Copy as reviewed draft', tone: 'primary', show: r => r.kind === 'browser' && canPost && r.review === 'Ready for review',
          title: 'Copy this browser journal to the shared ledger as a draft?',
          intro: 'Only do this after you have reviewed the lines against the shared ledger. It is saved as a draft and is not posted.',
          fields: [{ name: 'confirm', label: 'Review', kind: 'select', required: true, options: ['I reviewed this journal'], value: 'I reviewed this journal' }],
          submit: 'Copy as draft',
          run: async r => {
            if (r.kind !== 'browser') return;
            const lines = r.lines.map(l => ({ ...l, accountId: accounts.find(a => a.code === l.accountCode && a.active)!.id }));
            await writeOrThrow('post-entry', 'journal_entries', { ...r, id: 'LEGACY-' + r.id, lines, status: 'Draft', postNow: false });
            return 'Copied as a draft';
          },
        },
      ],
      toolActions: [
        { label: hierarchy ? 'Flat list' : 'Hierarchy', icon: 'layers', fields: [], run: async () => { setHierarchy(h => !h); } },
        ...(canManage ? [{ label: 'New ledger', icon: 'plus' as const, show: ready, fields: [], run: async () => { openForm('ledger'); } }] : []),
        ...(statementData ? [{ label: 'Close statement', icon: 'x' as const, fields: [], run: async () => { setStatement(null); setStartTab('Ledgers'); setPageKey(k => k + 1); } }] : []),
      ],
    };

    return {
      ...(tx ? voucherConfig : accountsConfig),
      idOf: r => `${r.kind}:${r.id}`,
      refOf,
      detailTitle: r => `${refOf(r)} · ${nameOf(r).trim()}`,
      statusOf,
      stageOf: statusOf,
      statusTone: TONE,
      searchText: r => [refOf(r), nameOf(r), statusOf(r), r.kind === 'journal' || r.kind === 'browser' ? r.reference + ' ' + r.lines.map(lineText).join(' ') : '', r.kind === 'chart' || r.kind === 'ledger' ? r.nameAr + ' ' + r.category : ''].join(' '),
      dateOf: r => r.kind === 'journal' || r.kind === 'line' || r.kind === 'browser' ? r.date : undefined,
      onRefresh: () => loadLedger(),
      flowFor: r => r.kind === 'journal' ? ['Draft', 'Posted'] : undefined,
      documents: r => r.kind === 'journal' ? (r.attachments || []).map(a => ({ name: a.name, meta: `${a.type || 'file'} · ${Math.max(1, Math.round((a.size || 0) / 1024))} KB`, href: a.data && a.data.startsWith('data:') ? a.data : undefined })) : [],
      more: r => {
        if (r.kind === 'journal' || r.kind === 'browser') return [
          ['Document no.', vno(r)], ['External reference', r.reference || '—'], ['Date', r.date], ['Description', r.description || '—'],
          ['Created by', r.createdBy || '—'], ['Posted by', r.postedBy || '—'], ...(r.reversalOf ? [['Reverses', (() => { const o = journals.find(x => x.id === r.reversalOf); return o ? vno(o) : r.reversalOf; })()] as [string, string]] : []),
          ...(r.kind === 'journal' && journals.some(x => x.reversalOf === r.id) ? [['Reversed by', vno(journals.find(x => x.reversalOf === r.id)!)] as [string, string]] : []),
          ...r.lines.map((l, i) => [`Line ${i + 1} · ${lineText(l)}`, `${lineAmount(l)}${l.description ? ` · ${l.description}` : ''}`] as [string, string]),
          ['Totals', `Dr ${money(debitOf(r) || 0)} · Cr ${money(creditOf(r) || 0)}`],
        ];
        if (r.kind === 'chart') {
          const parent = chartAccounts.find(a => a.id === r.parentId);
          return [['Code', r.code], ['Name', r.name], ['Arabic name', r.nameAr || '—'], ['Type', r.type], ['Usage', r.isGroup ? 'Group' : 'Posting'],
            ['Parent', parent ? `${parent.code} · ${parent.name}` : '—'], ['Description', r.category || '—'], ['Ledgers', String(r.ledgerCount || 0)],
            ['Currency', r.currency || 'AED'], ['Created by', r.createdBy || '—'], ['Created', r.created || '—'], ['Modified', r.modified || '—']];
        }
        if (r.kind === 'ledger') return [['Code', r.code], ['Name', r.name], ['Arabic name', r.nameAr || '—'], ['Type', r.type],
          ['Chart account', r.chartOfAccountCode ? `${r.chartOfAccountCode} · ${r.chartOfAccountName}` : '—'], ['Opening balance', money(r.openingBalance || 0)],
          ['Balance', money(r.balance)], ['Currency', r.currency || 'AED'], ['Description', r.category || '—']];
        if (r.kind === 'line') return [['Date', r.date], ['Voucher', r.reference], ['Description', r.description || '—'], ['Debit', money(r.debit)], ['Credit', money(r.credit)], ['Running balance', money(r.balance)]];
        return [['Fiscal year', r.name], ['Start', r.startDate], ['End', r.endDate], ['Status', r.status], ['Closed', r.closedAt || '—']];
      },
    };
  }, [tx, ready, isFin, canPost, canManage, journals, chartAccounts, accounts, periods, legacy, statement, statementData, startTab, hierarchy, loadLedger]);

  const close = () => { setForm(''); setEditId(null); setFormError(''); };
  return (
    <>
      <ProtoV2 label="Finance General Ledger">
        <PageV2 key={pageKey} config={config} rows={rows} loading={!ready && !error} error={error || undefined} />
      </ProtoV2>
      {/* The old forms, unchanged, on top of the page. */}
      {form === 'account' && <AccountForm editAcct={editId ? chartAccounts.find(a => a.id === editId) : null} accounts={chartAccounts} context="coa" busy={saving} error={formError}
        onSave={async a => { if (await write('create', 'chart_of_accounts', accountPayload(a))) close(); }} onClose={close} />}
      {form === 'ledger' && <AccountForm editAcct={editId ? accounts.find(a => a.id === editId) : null} accounts={accounts} chartAccounts={chartAccounts} context="ledger" busy={saving} error={formError}
        onSave={async l => { if (await write('create', 'ledgers', ledgerPayload(l))) close(); }} onClose={close} />}
      {form === 'journal' && <JournalForm editJ={editId ? journals.find(j => j.id === editId) : null} accounts={accounts} busy={saving} error={formError}
        onSave={async j => { if (await saveJournal(j)) close(); }} onClose={close} />}
      {form === 'voucher' && tx && tx !== 'journal' && <VoucherForm kind={tx} accounts={accounts} canPost={canPost} busy={saving} error={formError}
        onSave={async (entry, postNow) => { if (await saveJournal(entry, postNow)) close(); }} onClose={close} />}
    </>
  );
}
