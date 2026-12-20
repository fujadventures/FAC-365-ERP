'use client';

import { PageSummary, type SummaryItem, count, sum, n0, inMonth, isoToday, aedShort } from '@/components/ui/PageSummary';
import { isFacDocumentNumber, voucherKindFromReference } from '@/lib/document-number';
import { accountingSummary, mapVouchers } from '@/lib/finance-accounting';

import { financeReport, useFinanceReport, ReportDownloads } from '@/components/reports/FinanceReportDownloads';
import { useCallback, useEffect, useState, useMemo } from 'react';
import {Receipt,CreditCard,ShoppingCart,TrendingUp,BookOpen,ArrowLeftRight} from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { apiJson } from '@/lib/api-client';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { isPayablesJournal, round2 } from '@/lib/accounting';
import { buildVoucherJournal } from '@/lib/accounting-engine';
import type { ChartOfAccount, Ledger, TrialBalanceRow } from '@/types';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { extractDocument, type ExtractedInvoice } from '@/lib/invoice-extract';

import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import { filterByQuery } from '@/lib/search-filter';

interface COAAccount {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  category: string;
  parentId: string | null;
  usageType: 'Posting' | 'Group';
  hasChildren: boolean;
  isGroup: boolean;
  balance: number;
  openingBalance?: number;
  currency?: string;
  active: boolean;
  archived: boolean;
  createdBy: string;
  created: string;
  modified: string;
  /** Ledger-only link back to the chart-of-accounts classification. */
  chartOfAccountId?: string;
  chartOfAccountCode?: string;
  chartOfAccountName?: string;
  /** Chart-of-accounts rows show how many operational ledgers use them. */
  ledgerCount?: number;
}

interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description: string;
}

interface JournalEntry {
  id: string;
  entryNo?: string;
  voucherKind?: import('@/lib/document-number').FacVoucherKind;
  date: string;
  reference: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  approvedBy: string;
  approvedAt: string;
  postedBy: string;
  postedAt: string;
  reversedBy: string;
  reversedAt: string;
  reversalOf?: string;
  createdBy: string;
  createdAt: string;
  attachments: Attachment[];
}

interface FiscalYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'Open' | 'Closed';
  closedAt: string;
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const stamp = (value?: string) => value ? value.replace('T', ' ').slice(0, 16) : '—';

type VoucherKind = 'receipts' | 'payments' | 'purchase-invoice' | 'sales-invoice' | 'journal' | 'contra';

const voucherNumber = (entry: JournalEntry) => isFacDocumentNumber(entry.entryNo) ? entry.entryNo : entry.reference || 'Draft';

const VOUCHERS: { id: VoucherKind; label: string; prefix: string; addLabel: string; icon: typeof Receipt }[] = [
  { id: 'receipts', label: 'Receipts', prefix: 'REC', addLabel: 'New Receipt', icon: Receipt },
  { id: 'payments', label: 'Payments', prefix: 'PAY', addLabel: 'New Payment', icon: CreditCard },
  { id: 'purchase-invoice', label: 'Purchase Invoice', prefix: 'PINV', addLabel: 'New Purchase Invoice', icon: ShoppingCart },
  { id: 'sales-invoice', label: 'Sales Invoice', prefix: 'SINV', addLabel: 'New Sales Invoice', icon: TrendingUp },
  { id: 'journal', label: 'Journal Entries', prefix: 'JE', addLabel: 'New Journal', icon: BookOpen },
  { id: 'contra', label: 'Contra Entries', prefix: 'CTR', addLabel: 'New Contra Entry', icon: ArrowLeftRight },
];

/** Vouchers are classified by their reference prefix, so one ledger stays the source of truth.
 *  Older records whose reference lost its prefix are inferred from their postings. */
const voucherKindOf = (entry: { reference?: string; entryNo?: string; voucherKind?: VoucherKind; lines?: JournalLine[] }): VoucherKind => {
  const kind = entry.voucherKind || voucherKindFromReference(entry.entryNo) || voucherKindFromReference(entry.reference);
  if (kind) return kind;

  const lines = Array.isArray(entry.lines) ? entry.lines : [];
  if (lines.length >= 2) {
    const codeOf = (line: JournalLine) => String(line.accountCode || line.accountId || '');
    const nameOf = (line: JournalLine) => String(line.accountName || '');
    const isCashBank = (line: JournalLine) => ['1000', '1010', '1050'].includes(codeOf(line)) || /cash|bank|petty/i.test(nameOf(line));
    const isReceivable = (line: JournalLine) => codeOf(line) === '1100' || /receivable/i.test(nameOf(line));
    const isPayable = (line: JournalLine) => codeOf(line) === '2000' || /payable/i.test(nameOf(line));
    const isRevenue = (line: JournalLine) => /^4/.test(codeOf(line)) || /revenue|sales/i.test(nameOf(line));
    const isVatInput = (line: JournalLine) => codeOf(line) === '1310' || /vat input/i.test(nameOf(line));
    const isVatOutput = (line: JournalLine) => codeOf(line) === '2210' || /vat output/i.test(nameOf(line));
    const debits = lines.filter(line => line.debit > 0);
    const credits = lines.filter(line => line.credit > 0);
    if (debits.length === 1 && credits.length === 1) {
      const debit = debits[0];
      const credit = credits[0];
      if (isCashBank(debit) && isCashBank(credit)) return 'contra';
      if (isCashBank(debit) && isReceivable(credit)) return 'receipts';
      if (isCashBank(credit) && !isCashBank(debit)) return 'payments';
    }
    if (debits.some(isVatInput) && credits.length === 1 && isPayable(credits[0])) return 'purchase-invoice';
    if (debits.length === 1 && isReceivable(debits[0]) && credits.some(isRevenue)) return 'sales-invoice';
  }
  return 'journal';
};

const LS_JOURNALS = 'acc_journals_v1';

const load = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fallback; } catch { return fallback; }
};


const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');



export default function Accounting({ embedded = false }: { embedded?: boolean }) {
  const { currentUser } = useERP();
  const isFin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const [tab, setTab] = useState<'transactions' | 'coa' | 'ledger' | 'fiscal' | 'reconciliation'>('coa');
  const [voucher, setVoucher] = useState<VoucherKind>('receipts');
  const [voucherForm, setVoucherForm] = useState<VoucherKind | null>(null);
  /* `accounts` is the operational ledger list used by vouchers and journals.
     `chartAccounts` is the classification list shown in Chart of Accounts. */
  const [accounts, setAccounts] = useState<COAAccount[]>([]);
  const [chartAccounts, setChartAccounts] = useState<COAAccount[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [legacyJournals] = useState<JournalEntry[]>(() => load(LS_JOURNALS, []));
  const [ledgerReady, setLedgerReady] = useState(false);
  const [ledgerError, setLedgerError] = useState('');
  const [ledgerNotice, setLedgerNotice] = useState('');
  const [savingLedger, setSavingLedger] = useState(false);
  const canPost = canProcessPurchase(currentUser);
  /* Account setup is a Finance function; every Finance user may add accounts,
     while posting journals and closing periods stay manager-only. */
  const canManageAccounts = isFin;
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [showForm, setShowForm] = useState<'' | 'account' | 'ledger' | 'journal' | 'voucher' | 'journal-detail'>('');
  const [editId, setEditId] = useState<string | null>(null);
  const [viewJournalId, setViewJournalId] = useState<string | null>(null);
  const [viewAccountId, setViewAccountId] = useState<string | null>(null);
  const [acctTypeFilter, setAcctTypeFilter] = useState('');
  const [usageFilter, setUsageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [hierarchy, setHierarchy] = useState(false);
  const [query, setQuery] = useState('');
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null);
  const [ledgerDateFrom, setLedgerDateFrom] = useState(today().slice(0, 8) + '01');
  const [ledgerDateTo, setLedgerDateTo] = useState(today());

  const loadLedger = useCallback(async () => {
    const [coa, ledgerRows, entries, trialBalance, fiscalPeriods] = await Promise.all([
      apiJson<ChartOfAccount[]>('/api/accounting?table=chart_of_accounts'),
      apiJson<Ledger[]>('/api/accounting?table=ledgers'),
      apiJson<(Omit<JournalEntry, 'lines' | 'attachments'> & { lines: string | JournalLine[]; attachments?: string | Attachment[] })[]>('/api/accounting?table=journal_entries'),
      apiJson<{ rows: TrialBalanceRow[] }>('/api/accounting?action=trial-balance'),
      apiJson<FiscalYear[]>('/api/finance/periods'),
    ]);
    const balances = new Map(trialBalance.rows.map(row => [row.accountId,
      row.type === 'Asset' || row.type === 'Expense' ? row.debit - row.credit : row.credit - row.debit]));
    const childIds = new Set(coa.map(account => account.parentId).filter(Boolean) as string[]);
    const mappedCoa = coa.map(account => ({
      ...account, nameAr: account.nameAr || '', category: account.description || '',
      parentId: account.parentId || null,
      usageType: (account.usageType || 'Posting') as COAAccount['usageType'],
      balance: 0, active: Number(account.isActive ?? 1) !== 0,
      archived: Number(account.isActive ?? 1) === 0, createdBy: account.createdBy || '',
      created: account.createdAt || '', modified: account.updatedAt || '',
      hasChildren: childIds.has(account.id),
      isGroup: account.usageType === 'Group' || childIds.has(account.id),
    }));

    /* Older databases may not have ledgers yet: derive them from posting
       chart accounts so the screen stays usable until the server back-fill. */
    const ledgerSource: Ledger[] = ledgerRows.length
      ? ledgerRows
      : mappedCoa.filter(account => !account.isGroup).map(account => ({
        id: account.id, code: account.code, name: account.name, nameAr: account.nameAr,
        type: account.type, chartOfAccountId: account.id, currency: account.currency || 'AED',
        description: account.category, openingBalance: account.openingBalance || 0,
        isActive: account.active, createdBy: account.createdBy,
        createdAt: account.created, updatedAt: account.modified,
      }));

    const ledgerCounts = new Map<string, number>();
    for (const ledger of ledgerSource) {
      const key = ledger.chartOfAccountId || '';
      ledgerCounts.set(key, (ledgerCounts.get(key) || 0) + 1);
    }
    setChartAccounts(mappedCoa.map(account => ({ ...account, ledgerCount: ledgerCounts.get(account.id) || 0 })));

    setAccounts(ledgerSource.map(ledger => {
      const chart = mappedCoa.find(account => account.id === ledger.chartOfAccountId);
      return {
        ...ledger,
        nameAr: ledger.nameAr || '', category: ledger.description || '',
        parentId: null, usageType: 'Posting', hasChildren: false, isGroup: false,
        balance: balances.get(ledger.id) ?? 0,
        active: Number(ledger.isActive ?? 1) !== 0,
        archived: Number(ledger.isActive ?? 1) === 0,
        createdBy: ledger.createdBy || '', created: ledger.createdAt || '', modified: ledger.updatedAt || '',
        chartOfAccountId: ledger.chartOfAccountId || '',
        chartOfAccountCode: chart?.code || '',
        chartOfAccountName: chart?.name || '',
      };
    }));
    setJournals(entries.map(entry => {
      const lines: JournalLine[] = typeof entry.lines === 'string' ? JSON.parse(entry.lines) : entry.lines;
      return {
        ...entry,
        lines: lines.map(line => {
          const account = ledgerSource.find(item => item.id === line.accountId || item.code === line.accountId);
          return {
            ...line,
            accountCode: line.accountCode || account?.code || line.accountId || '',
            accountName: line.accountName || account?.name || '',
          };
        }),
        attachments: typeof entry.attachments === 'string' ? JSON.parse(entry.attachments) : entry.attachments || [],
      };
    }));
    setFiscalYears(fiscalPeriods);
    setLedgerReady(true);
  }, []);

  useEffect(() => {
    void loadLedger().catch(error => setLedgerError(error.message || 'Could not load the shared ledger.'));
  }, [loadLedger]);

  /* Voucher links live in the global sidebar: /finance/accounting?tx=receipts
     The same query keeps the in-page type filter and the sidebar highlight aligned. */
  useEffect(() => {
    const sync = () => {
      const tx = new URLSearchParams(window.location.search).get('tx');
      if (tx && VOUCHERS.some(item => item.id === tx)) {
        setTab('transactions');
        setVoucher(tx as VoucherKind);
      } else {
        setTab(current => current === 'transactions' ? 'coa' : current);
      }
    };
    sync();
    return subscribeToNavigation(sync);
  }, []);

  const chooseVoucher = (kind: VoucherKind) => {
    setVoucher(kind);
    if (typeof window !== 'undefined' && window.location.pathname === '/finance/accounting') {
      navigateTo(`/finance/accounting?tx=${kind}`, true);
    }
  };

  const writeLedger = async (action: string, table: string, data: unknown) => {
    if (!ledgerReady || savingLedger) return false;
    setSavingLedger(true);
    setLedgerError('');
    try {
      await apiJson('/api/accounting', { method: 'POST', body: JSON.stringify({ action, table, data }) });
      window.dispatchEvent(new Event('finance-records-changed'));
      await loadLedger();
      return true;
    } catch (error) {
      setLedgerError(error instanceof Error ? error.message : 'The ledger could not be updated.');
      return false;
    } finally { setSavingLedger(false); }
  };
  const saveAccount = (account: COAAccount) => writeLedger('create', 'chart_of_accounts', {
    id: account.id, code: account.code, name: account.name, nameAr: account.nameAr,
    type: account.type, description: account.category,
    isActive: account.active && !account.archived,
    parentId: account.parentId || '', currency: account.currency || 'AED',
    usageType: account.usageType || 'Posting',
    openingBalance: account.openingBalance || 0,
  }).then(saved => {
    if (saved) setLedgerNotice(`Chart account ${account.code} — ${account.name} saved.`);
    return saved;
  });
  const saveLedger = (ledger: COAAccount) => writeLedger('create', 'ledgers', {
    id: ledger.id, code: ledger.code, name: ledger.name, nameAr: ledger.nameAr,
    type: ledger.type, chartOfAccountId: ledger.chartOfAccountId || '',
    description: ledger.category, isActive: ledger.active && !ledger.archived,
    currency: ledger.currency || 'AED',
    openingBalance: ledger.openingBalance || 0,
  }).then(saved => {
    if (saved) {
      setLedgerNotice(`Ledger ${ledger.code} — ${ledger.name} saved.`);
      // Open the new/edited ledger immediately so its postings are visible.
      if (tab === 'ledger') setLedgerAccountId(ledger.id);
    }
    return saved;
  });
  const deleteAccount = async (account: COAAccount) => {
    if (!canManageAccounts) return;
    if (!window.confirm(`Delete chart account ${account.code} — ${account.name}? Accounts linked to ledgers or transactions must be kept.`)) return;
    setSavingLedger(true);
    setLedgerError('');
    try {
      await apiJson(`/api/accounting?table=chart_of_accounts&id=${encodeURIComponent(account.id)}`, { method: 'DELETE' });
      await loadLedger();
    } catch (error) {
      setLedgerError(error instanceof Error ? error.message : 'The chart account could not be deleted.');
    } finally { setSavingLedger(false); }
  };
  const deleteLedger = async (ledger: COAAccount) => {
    if (!canManageAccounts) return;
    if (!window.confirm(`Delete ledger ${ledger.code} — ${ledger.name}? Ledgers that already have transactions must be deactivated instead.`)) return;
    setSavingLedger(true);
    setLedgerError('');
    try {
      await apiJson(`/api/accounting?table=ledgers&id=${encodeURIComponent(ledger.id)}`, { method: 'DELETE' });
      setLedgerAccountId(current => current === ledger.id ? null : current);
      await loadLedger();
    } catch (error) {
      setLedgerError(error instanceof Error ? error.message : 'The ledger could not be deleted.');
    } finally { setSavingLedger(false); }
  };
  const saveJournal = (entry: JournalEntry, postNow = false) =>
    writeLedger('post-entry', 'journal_entries', { ...entry, postNow });

  const legacyTotals = (entry: JournalEntry) => entry.lines.reduce((totals, line) => ({
    debit: totals.debit + Number(line.debit), credit: totals.credit + Number(line.credit),
  }), { debit: 0, credit: 0 });

  const reconcileLegacy = (entry: JournalEntry) => {
    if (journals.some(row => row.id === 'LEGACY-' + entry.id || row.id === entry.id)) return 'Already in shared ledger';
    if (entry.reference) {
      const matches = journals.filter(row => row.reference === entry.reference);
      const signature = (row: JournalEntry) => row.lines.map(line =>
        [line.accountCode || accounts.find(account => account.id === line.accountId)?.code || line.accountId,
          Number(line.debit).toFixed(2), Number(line.credit).toFixed(2)].join(':')
      ).sort().join('|');
      if (matches.some(row => row.date === entry.date && signature(row) === signature(entry))) return 'Matches shared journal';
      if (matches.length) return 'Review matching reference';
    }
    if (entry.status === 'Reversed') return 'Historical reversal — manual review';
    if (entry.lines.some(line => !accounts.some(account => account.code === line.accountCode && account.active))) {
      return 'Account mapping required';
    }
    const { debit, credit } = legacyTotals(entry);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit <= 0 || Math.abs(debit - credit) >= 0.005) return 'Out of balance';
    return 'Ready for review';
  };
  const copyLegacyDraft = async (entry: JournalEntry) => {
    if (reconcileLegacy(entry) !== 'Ready for review' ||
      !confirm('You reviewed this browser journal. Copy it to the shared ledger as a draft?')) return;
    const lines = entry.lines.map(line => ({
      ...line, accountId: accounts.find(account => account.code === line.accountCode && account.active)!.id,
    }));
    await saveJournal({ ...entry, id: 'LEGACY-' + entry.id, lines, status: 'Draft' });
  };



  /* Chart of Accounts is a classification list only; it never shows balances. */
  const filteredAccts = useMemo(() => {
    let r = filterByQuery(chartAccounts, query);
    if (acctTypeFilter) r = r.filter(a => a.type === acctTypeFilter);
    if (usageFilter) r = r.filter(a => a.isGroup === (usageFilter === 'Group'));
    if (statusFilter === 'Active') r = r.filter(a => a.active && !a.archived);
    if (statusFilter === 'Inactive') r = r.filter(a => !a.active || a.archived);
    return r;
  }, [chartAccounts, acctTypeFilter, usageFilter, statusFilter, query]);

  const filteredLedgers = useMemo(() => {
    let r = filterByQuery(accounts, query);
    if (statusFilter === 'Active') r = r.filter(a => a.active && !a.archived);
    if (statusFilter === 'Inactive') r = r.filter(a => !a.active || a.archived);
    return r;
  }, [accounts, statusFilter, query]);

  /* Flat or indented hierarchy, always sorted by account code. */
  const displayedAccts = useMemo(() => {
    const sorted = [...filteredAccts].sort((a, b) => a.code.localeCompare(b.code));
    if (!hierarchy) return sorted.map(account => ({ account, depth: 0 }));
    const visibleIds = new Set(sorted.map(account => account.id));
    const roots: COAAccount[] = [];
    const children = new Map<string, COAAccount[]>();
    for (const account of sorted) {
      const parentId = account.parentId && visibleIds.has(account.parentId) ? account.parentId : null;
      if (!parentId) { roots.push(account); continue; }
      const list = children.get(parentId) || [];
      list.push(account);
      children.set(parentId, list);
    }
    const out: { account: COAAccount; depth: number }[] = [];
    const seen = new Set<string>();
    const walk = (list: COAAccount[], depth: number) => {
      for (const account of list) {
        if (seen.has(account.id)) continue;
        seen.add(account.id);
        out.push({ account, depth });
        walk(children.get(account.id) || [], depth + 1);
      }
    };
    walk(roots, 0);
    // Any item trapped in a cycle still renders once, not lost.
    for (const account of sorted) if (!seen.has(account.id)) out.push({ account, depth: 0 });
    return out;
  }, [filteredAccts, hierarchy]);

  const postedJournals = useMemo(() => journals.filter(j => j.status === 'Posted'), [journals]);
  /* One search box on the action line filters every register and its export. */
  const shownLegacy = useMemo(() => filterByQuery(legacyJournals, query), [legacyJournals, query]);
  const shownFiscal = useMemo(() => filterByQuery(fiscalYears, query), [fiscalYears, query]);
  const voucherMeta = VOUCHERS.find(item => item.id === voucher) ?? VOUCHERS[0];
  const voucherRows = useMemo(() => journals.filter(entry => voucherKindOf(entry) === voucher), [journals, voucher]);
  const shownVouchers = useMemo(() => filterByQuery(voucherRows, query), [voucherRows, query]);

  /* Register header figures — prototype 03-Finance--accounting. Real vouchers only. */
  const accountingStats = useMemo(() => {
    const rows = mapVouchers(shownVouchers as unknown as Parameters<typeof mapVouchers>[0], voucherMeta.label);
    return accountingSummary(rows, new Date().toISOString().slice(0, 10));
  }, [shownVouchers, voucherMeta.label]);

  useFinanceReport(() => {
    if (tab === 'reconciliation') return financeReport('Browser Journal Reconciliation', shownLegacy, [
      ['Document No.', row => voucherNumber(row) || ''], ['External Reference', 'reference'], ['Date', 'date'], ['Description', 'description'], ['Debit', 'totalDebit'],
      ['Credit', 'totalCredit'], ['Browser Status', 'status'], ['Review', reconcileLegacy],
    ]);
    if (tab === 'transactions') return financeReport(`${voucherMeta.label} Vouchers`, shownVouchers, [
      ['Document No.', row => voucherNumber(row) || ''], ['External Reference', 'reference'], ['Date', 'date'], ['Description', 'description'], ['Voucher', row => voucherKindOf(row)],
      ['Debit', 'totalDebit'], ['Credit', 'totalCredit'], ['Status', 'status'],
    ], {
      subtitle: `Fujairah Adventures Centre · Accounting · ${voucherMeta.label}`,
      summary: [
        { label: 'Vouchers', value: String(shownVouchers.length) },
        { label: 'Posted', value: String(shownVouchers.filter(row => row.status === 'Posted').length) },
        { label: 'Draft', value: String(shownVouchers.filter(row => row.status === 'Draft').length) },
        { label: 'Debit total', value: fc(shownVouchers.reduce((sum, row) => sum + row.totalDebit, 0)) },
        { label: 'Credit total', value: fc(shownVouchers.reduce((sum, row) => sum + row.totalCredit, 0)) },
      ],
      notes: [
        'Each voucher is posted as a balanced double-entry journal in the shared ledger.',
        'The FAC document number is assigned when the voucher is posted.',
      ],
      signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
      columnWidths: [16, 10, 30, 14, 12, 12, 10],
      aligns: ['left', 'left', 'left', 'left', 'right', 'right', 'left'],
      generatedBy: currentUser?.name || currentUser?.username || '',
    });
    if (tab === 'ledger') {
      if (!ledgerAccountId) return null;
      let balance = 0;
      const rows = postedJournals.flatMap(journal => journal.lines.filter(line => line.accountId === ledgerAccountId)
        .map(line => ({ ...line, date: journal.date, reference: journal.reference, balance: balance += line.debit - line.credit })));
      return financeReport('General Ledger', rows, [
        ['Date', 'date'], ['Reference', 'reference'], ['Account', 'accountName'], ['Description', 'description'],
        ['Debit', 'debit'], ['Credit', 'credit'], ['Balance', 'balance'],
      ]);
    }
    if (tab === 'fiscal') return financeReport('Fiscal Periods', shownFiscal, [
      ['Fiscal Year', 'name'], ['Start', 'startDate'], ['End', 'endDate'], ['Status', 'status'], ['Closed', 'closedAt'],
    ]);
    return financeReport('Chart of Accounts', filteredAccts, [
      ['Code', 'code'], ['Account', 'name'], ['Arabic Name', 'nameAr'], ['Type', 'type'],
      ['Usage', row => row.isGroup ? 'Group' : 'Posting'], ['Description', 'category'],
      ['Ledgers', row => String(row.ledgerCount || 0)], ['Status', row => row.active ? 'Active' : 'Inactive'],
    ]);
  });

  const accountingTabs = [
    { id: 'coa', label: ledgerReady ? `Chart of Accounts (${chartAccounts.length})` : 'Chart of Accounts' },
    { id: 'ledger', label: ledgerReady ? `General Ledger (${accounts.length})` : 'General Ledger' },
    { id: 'fiscal', label: 'Fiscal Periods' },
    ...(legacyJournals.length ? [{ id: 'reconciliation', label: 'Reconcile Browser Journals' }] : []),
  ];



  return (
    <div className={'fip' + (embedded ? '' : ' module-content')}>
      {!embedded && <ModuleHeader moduleId="accounting" />}
      <PageSummary label="General ledger summary" items={(() => {
        const drafts = journals.filter(j => j.status === 'Draft');
        const month = journals.filter(j => j.status === 'Posted' && inMonth(j.date));
        const unbalanced = journals.filter(j => Math.abs(n0(j.totalDebit) - n0(j.totalCredit)) > 0.005);
        const openFy = fiscalYears.find(f => f.status === 'Open' && String(f.startDate) <= isoToday() && String(f.endDate) >= isoToday());
        return [
          { label: 'Posted this month', value: month.length, caption: `${aedShort(sum(month, j => n0(j.totalDebit)))} total debit`, onClick: () => setTab('transactions') },
          { label: 'Drafts to post', value: drafts.length, caption: 'Entries saved but not posted', tone: drafts.length ? 'warn' : undefined, onClick: () => setTab('transactions') },
          { label: 'Out of balance', value: unbalanced.length, caption: 'Debit and credit differ', tone: unbalanced.length ? 'crit' : 'ok' },
          { label: 'Accounts', value: accounts.length, caption: `${count(accounts, a => (a as unknown as { isActive?: unknown }).isActive !== 0 && (a as unknown as { isActive?: unknown }).isActive !== false)} active in the chart`, onClick: () => setTab('coa') },
          { label: 'Current fiscal year', value: openFy ? openFy.name : '—', caption: openFy ? `Open until ${String(openFy.endDate).slice(0, 10)}` : 'No open fiscal year covers today', tone: openFy ? undefined : 'crit', onClick: () => setTab('fiscal') },
        ] as SummaryItem[];
      })()} />
      {tab !== 'transactions' && (
        <ModuleSubNav label="Accounting screens" tabs={accountingTabs} active={tab}
          onSelect={id => setTab(id as typeof tab)} />
      )}
      <PageActionBar title={tab === 'transactions' ? voucherMeta.label : undefined}
        count={tab === 'transactions' ? shownVouchers.length : undefined} compact={tab === 'transactions'}>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search codes, references, accounts…" />
        {tab === 'coa' && <select className="form-select pa-filter" value={acctTypeFilter} onChange={e => setAcctTypeFilter(e.target.value)} aria-label="Filter accounts by type">
          <option value="">All Types</option>
          <option value="Asset">Assets</option>
          <option value="Liability">Liabilities</option>
          <option value="Equity">Equity</option>
          <option value="Revenue">Revenue</option>
          <option value="Expense">Expenses</option>
        </select>}
        {tab === 'coa' && <select className="form-select pa-filter" value={usageFilter} onChange={e => setUsageFilter(e.target.value)} aria-label="Filter accounts by usage">
          <option value="">All Usage</option>
          <option value="Posting">Posting accounts</option>
          <option value="Group">Group accounts</option>
        </select>}
        {tab === 'coa' && <select className="form-select pa-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Filter accounts by status">
          <option value="">All Status</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>}
        {tab === 'coa' && (
          <Button variant="outline-premium" size="sm" type="button" aria-pressed={hierarchy}
            title="Show parent and sub-account hierarchy"
            onClick={() => setHierarchy(value => !value)}>
            {hierarchy ? 'Flat list' : 'Hierarchy'}
          </Button>
        )}
        {tab === 'coa' && canManageAccounts && (
          <Button variant="primary" size="sm"
            disabled={!ledgerReady || savingLedger}
            onClick={() => { setEditId(null); setLedgerError(''); setShowForm('account'); }}>
            + New Chart Account
          </Button>
        )}
        {tab === 'transactions' && (
          <select className="form-select pa-filter" style={{ width: 190 }} value={voucher}
            onChange={e => chooseVoucher(e.target.value as VoucherKind)}
            aria-label="Filter vouchers by type">
            {VOUCHERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        )}
        {tab === 'transactions' && isFin && <Button variant="primary" size="sm" disabled={!ledgerReady || savingLedger}
          onClick={() => {
            if (voucher === 'journal') { setEditId(null); setShowForm('journal'); }
            else { setVoucherForm(voucher); setShowForm('voucher'); }
          }}>+ {voucherMeta.addLabel}</Button>}
        {tab === 'ledger' && <select className="form-select pa-filter" style={{ width: 220 }} value={ledgerAccountId || ''} onChange={e => setLedgerAccountId(e.target.value || null)} aria-label="Ledger account">
          <option value="">Select Account</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
        </select>}
        {tab === 'ledger' && <span className="pa-dates">
          <input type="date" className="form-input" style={{ width: 140 }} value={ledgerDateFrom} onChange={e => setLedgerDateFrom(e.target.value)} aria-label="Ledger from" />
          <input type="date" className="form-input" style={{ width: 140 }} value={ledgerDateTo} onChange={e => setLedgerDateTo(e.target.value)} aria-label="Ledger to" />
        </span>}
        {tab === 'ledger' && canManageAccounts && (
          <Button variant="primary" size="sm" disabled={!ledgerReady || savingLedger}
            onClick={() => { setEditId(null); setLedgerError(''); setShowForm('ledger'); }}>
            New Ledger
          </Button>
        )}
        {tab === 'ledger' && canManageAccounts && (
          <Button variant="outline-premium" size="sm" disabled={!ledgerReady || savingLedger || !ledgerAccountId}
            title={ledgerAccountId ? 'Edit the selected ledger' : 'Select a ledger to edit'}
            onClick={() => { setEditId(ledgerAccountId); setLedgerError(''); setShowForm('ledger'); }}>
            Edit Ledger
          </Button>
        )}
        {tab === 'ledger' && <Button variant="outline-premium" size="sm" onClick={() => { setLedgerAccountId(null); setLedgerDateFrom(today().slice(0, 8) + '01'); setLedgerDateTo(today()); }}>Reset</Button>}
        {tab === 'ledger' && <Button variant="outline-premium" size="sm" onClick={() => setTab('coa')}>Chart of Accounts</Button>}
      </PageActionBar>
      <div id="module-body" aria-busy={!ledgerReady}>
        {!ledgerReady && !ledgerError && (
          <div className="fin-loading" role="status" aria-live="polite">
            <span className="fin-loading-dot" aria-hidden="true" />
            Loading ledger data… accounts, journals and periods
          </div>
        )}

        {/* ─── CHART OF ACCOUNTS ─── */}
        {tab === 'coa' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--row-hover)' }}>
                  <th style={{ padding: 6, textAlign: 'left', width: 90 }}>Code</th>
                  <th style={{ padding: 6, textAlign: 'left' }}>Account Name</th>
                  <th style={{ padding: 6, textAlign: 'left', width: 90 }}>Type</th>
                  <th style={{ padding: 6, textAlign: 'left', width: 90 }}>Usage</th>
                  <th style={{ padding: 6, textAlign: 'left' }}>Description</th>
                  <th style={{ padding: 6, textAlign: 'center', width: 80 }}>Ledgers</th>
                  <th style={{ padding: 6, textAlign: 'center', width: 80 }}>Status</th>
                  {canManageAccounts && <th style={{ padding: 6, textAlign: 'center', width: 190 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {displayedAccts.map(({ account: a, depth }) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid var(--border)', opacity: a.active ? 1 : 0.55 }}>
                    <td style={{ padding: 6, fontWeight: 600, paddingLeft: 6 + depth * 16 }}>
                      {depth > 0 && <span style={{ color: 'var(--muted)', marginRight: 4 }}>↳</span>}{a.code}
                    </td>
                    <td style={{ padding: 6 }}>
                      <div>{a.name}{a.hasChildren ? <span style={{ marginLeft: 5, fontSize: 12, color: 'var(--muted)' }}>(group)</span> : null}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.nameAr}</div>
                    </td>
                    <td style={{ padding: 6 }}><span className="badge" style={{ fontSize: 12, background: a.type === 'Asset' ? '#D5EDFB' : a.type === 'Liability' ? '#FCF4C7' : a.type === 'Equity' ? '#D3ECFB' : a.type === 'Revenue' ? '#D5F9E0' : '#FEE3DE', color: a.type === 'Asset' ? '#005172' : a.type === 'Liability' ? '#914103' : a.type === 'Equity' ? '#A85622' : a.type === 'Revenue' ? '#4B471A' : '#A32A22' }}>{a.type}</span></td>
                    <td style={{ padding: 6 }}>{a.isGroup ? <span className="badge badge-gray" style={{ fontSize: 12 }}>Group</span> : <span className="badge badge-green" style={{ fontSize: 12 }}>Posting</span>}</td>
                    <td style={{ padding: 6, color: 'var(--text-sub)' }}>{a.category}</td>
                    <td style={{ padding: 6, textAlign: 'center', fontWeight: 600 }}>{a.ledgerCount || 0}</td>
                    <td style={{ padding: 6, textAlign: 'center' }}>{a.active ? <span className="badge badge-green" style={{ fontSize: 12 }}>Active</span> : <span className="badge badge-red" style={{ fontSize: 12 }}>Inactive</span>}</td>
                    {canManageAccounts && <td style={{ padding: 6, textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => setViewAccountId(a.id)}>View</Button>
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => { setEditId(a.id); setLedgerError(''); setShowForm('account'); }}>Edit</Button>
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 6px', color: a.active ? '#A32A22' : '#1F6E43' }}
                        disabled={savingLedger}
                        onClick={() => {
                          if (!a.active || window.confirm(`Deactivate ${a.name}? It will stop accepting journal postings.`)) {
                            void saveAccount({ ...a, active: !a.active, archived: a.active });
                          }
                        }}>{a.active ? 'Deactivate' : 'Activate'}</Button>
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 6px', color: 'var(--fac-danger)' }} disabled={savingLedger} onClick={() => void deleteAccount(a)}>Delete</Button>
                    </td>}
                  </tr>
                ))}
                {!filteredAccts.length && (
                  <tr className="empty-row">
                    <td colSpan={canManageAccounts ? 8 : 7}>{query.trim() ? `No chart accounts match “${query.trim()}”.` : 'No chart accounts yet.'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {ledgerNotice && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, padding: '7px 10px', border: '1px solid #BAD7C3', background: '#EEF7F0', color: '#1F6E43', borderRadius: 6 }}>
            <span style={{ flex: 1 }}>{ledgerNotice}</span>
            <Button type="button" size="sm" style={{ fontSize: 12, padding: '2px 7px' }} onClick={() => setLedgerNotice('')}>Dismiss</Button>
          </div>
        )}
        {ledgerError && <p role="alert">{ledgerError}</p>}
        {tab === 'reconciliation' && <section aria-label="Browser journal reconciliation">
          <p>Compare these browser records with the shared ledger before copying a reviewed entry as a draft.</p>
          <p>{ledgerReady ? legacyJournals.filter(entry => reconcileLegacy(entry) === 'Ready for review').length + ' ready for manager review' : 'Waiting for shared ledger'}</p>
          <table><thead><tr><th>Reference</th><th>Date</th><th>Debit</th><th>Credit</th><th>Review</th><th>Action</th></tr></thead>
            <tbody>{legacyJournals.map(entry => {
              const review = ledgerReady ? reconcileLegacy(entry) : 'Waiting for shared ledger';
              const { debit, credit } = legacyTotals(entry);
              return <tr key={entry.id}><td>{entry.reference}</td><td>{entry.date}</td><td>{fc(debit)}</td>
                <td>{fc(credit)}</td><td>{review}
                  <details><summary>Review lines</summary>
                    {entry.lines.map((line, index) => <div key={index}>
                      {line.accountCode || line.accountId} {line.accountName} · Dr {fc(line.debit)} · Cr {fc(line.credit)}
                    </div>)}
                  </details>
                </td>
                <td>{canPost && ledgerReady && review === 'Ready for review' &&
                  <Button size="sm" disabled={savingLedger} onClick={() => void copyLegacyDraft(entry)}>Copy as reviewed draft</Button>}</td></tr>;
            })}</tbody>
          </table>
        </section>}

        {/* ─── TRANSACTIONS / VOUCHERS ─── */}
        {tab === 'transactions' && (
          <>
          <div className="fip-cards" style={{ marginBottom: 12 }}>
            {[
              { label: 'This month', value: fc(accountingStats.thisMonth), foot: 'Calendar month' },
              { label: 'Pending', value: fc(accountingStats.pending), foot: 'Awaiting a decision' },
              { label: 'Records', value: String(accountingStats.records), foot: 'Current voucher type' },
              { label: 'Overdue', value: String(accountingStats.overdue), foot: 'Flagged overdue' },
              { label: 'Average', value: fc(accountingStats.average), foot: 'Per voucher this month' },
              { label: 'This year', value: fc(accountingStats.thisYear), foot: 'Calendar year' },
            ].map(card => (
              <article key={card.label} className="fip-card">
                <div className="fip-label">{card.label}</div>
                <div className="fip-value">{card.value}</div>
                <div className="fip-foot">{card.foot}</div>
              </article>
            ))}
          </div>
          <div className="fip-pane" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table data-export-managed aria-label={voucherMeta.label} style={{ width: '100%', minWidth: 980, fontSize: 12, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--row-hover)' }}>
                    <th style={{ padding: '8px 10px', textAlign: 'left', width: 150, borderBottom: '1px solid var(--border)' }}>Document No.</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', width: 190, borderBottom: '1px solid var(--border)' }}>External Reference</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', width: 105, borderBottom: '1px solid var(--border)' }}>Date</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Description</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Ledger lines</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right', width: 125, borderBottom: '1px solid var(--border)' }}>Debit</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right', width: 125, borderBottom: '1px solid var(--border)' }}>Credit</th>
                    <th style={{ padding: '8px 10px', textAlign: 'center', width: 85, borderBottom: '1px solid var(--border)' }}>Status</th>
                    <th style={{ padding: '8px 10px', textAlign: 'center', width: 170, borderBottom: '1px solid var(--border)' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {shownVouchers.map((j, index) => {
                    const canReverse = canPost && j.status === 'Posted' && !isPayablesJournal(j.id) && !j.reversalOf
                      && !journals.some(row => row.reversalOf === j.id);
                    return (
                      <tr key={j.id} style={{ borderBottom: '1px solid var(--border)', background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
                        <td style={{ padding: '9px 10px', fontWeight: 700 }}>{voucherNumber(j)}</td>
                        <td style={{ padding: '9px 10px' }}>{j.reference || '—'}</td>
                        <td style={{ padding: '9px 10px' }}>{j.date}</td>
                        <td style={{ padding: '9px 10px' }}>{j.description || '—'}</td>
                        <td style={{ padding: '9px 10px', color: 'var(--text-sub)' }}>
                          {j.lines.slice(0, 3).map((line, lineIndex) => (
                            <div key={lineIndex} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 330 }}>
                              <strong>{line.accountCode}</strong> · {line.accountName}
                              <span style={{ color: 'var(--muted)' }}> — {line.debit ? `Dr ${fc(line.debit)}` : `Cr ${fc(line.credit)}`}</span>
                            </div>
                          ))}
                          {j.lines.length > 3 && <div style={{ color: 'var(--muted)' }}>+{j.lines.length - 3} more lines</div>}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>{fc(j.totalDebit)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600 }}>{fc(j.totalCredit)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'center' }}>
                          {j.status === 'Posted'
                            ? <span className="badge badge-green" style={{ fontSize: 12 }}>Posted</span>
                            : j.status === 'Reversed'
                              ? <span className="badge badge-red" style={{ fontSize: 12 }}>Reversed</span>
                              : <span className="badge badge-gray" style={{ fontSize: 12 }}>Draft</span>}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <Button size="sm" style={{ fontSize: 12, padding: '2px 7px' }}
                            onClick={() => { setViewJournalId(j.id); setShowForm('journal-detail'); }}>View</Button>
                          {isFin && j.status === 'Draft' && canPost && (
                            <Button size="sm" style={{ fontSize: 12, padding: '2px 7px', marginLeft: 4 }} disabled={savingLedger}
                              onClick={() => void saveJournal(j, true)}>Post</Button>
                          )}
                          {isFin && j.status === 'Draft' && voucher === 'journal' && (
                            <Button size="sm" style={{ fontSize: 12, padding: '2px 7px', marginLeft: 4 }}
                              onClick={() => { setEditId(j.id); setShowForm('journal'); }}>Edit</Button>
                          )}
                          {canReverse && (
                            <Button size="sm" style={{ fontSize: 12, padding: '2px 7px', marginLeft: 4 }}
                              disabled={savingLedger}
                              onClick={() => { if (confirm('Post an offsetting journal dated today?')) void writeLedger('reverse-entry', 'journal_entries', { id: j.id }); }}>Reverse</Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {ledgerReady && shownVouchers.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ padding: '26px 16px', textAlign: 'center' }}>
                        <div style={{ fontWeight: 600, fontSize: 12 }}>No {voucherMeta.label.toLowerCase()} yet</div>
                        <div style={{ color: 'var(--muted)', marginTop: 3 }}>Use “+ {voucherMeta.addLabel}” above to record the first one.</div>
                      </td>
                    </tr>
                  )}
                </tbody>
                {shownVouchers.length > 0 && (
                  <tfoot>
                    <tr style={{ background: 'var(--row-hover)', fontWeight: 700 }}>
                      <td colSpan={4} style={{ padding: '9px 10px' }}>Total ({shownVouchers.length} {voucherMeta.label.toLowerCase()})</td>
                      <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(shownVouchers.reduce((sum, row) => sum + row.totalDebit, 0))}</td>
                      <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(shownVouchers.reduce((sum, row) => sum + row.totalCredit, 0))}</td>
                      <td colSpan={2} style={{ padding: '9px 10px' }} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
          </>
        )}

        {/* ─── GENERAL LEDGER ─── */}
        {tab === 'ledger' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label" style={{ margin: 0 }}>General Ledger</div>
            {ledgerAccountId ? (() => {
              const acct = accounts.find(a => a.id === ledgerAccountId);
              if (!acct) return null;
              const relevant = journals.filter(j => j.status === 'Posted').map(j => ({
                ...j,
                lines: j.lines.filter(l => l.accountId === ledgerAccountId),
              })).filter(j => j.lines.length > 0).sort((a, b) => a.date.localeCompare(b.date));
              const visible = relevant.filter(j => (!ledgerDateFrom || j.date >= ledgerDateFrom) && (!ledgerDateTo || j.date <= ledgerDateTo));
              const opening = round2(relevant.filter(j => ledgerDateFrom && j.date < ledgerDateFrom)
                .flatMap(j => j.lines).reduce((sum, line) => sum + line.debit - line.credit, Number(acct.openingBalance || 0)));
              const visibleLines = visible.flatMap(j => j.lines.map(line => ({ journal: j, line })));
              const totalDebit = round2(visibleLines.reduce((sum, row) => sum + row.line.debit, 0));
              const totalCredit = round2(visibleLines.reduce((sum, row) => sum + row.line.credit, 0));
              const closing = round2(opening + totalDebit - totalCredit);
              let running = opening;
              const summary = [
                ['Opening balance', fc(opening)],
                ['Debit movements', fc(totalDebit)],
                ['Credit movements', fc(totalCredit)],
                ['Closing balance', fc(closing)],
              ];
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{acct.code} — {acct.name}</div>
                    <span className="badge badge-gray" style={{ fontSize: 12 }}>{acct.type}</span>
                    {acct.chartOfAccountCode && (
                      <span className="badge badge-gray" style={{ fontSize: 12 }} title="Related chart of accounts">
                        Chart {acct.chartOfAccountCode} — {acct.chartOfAccountName}
                      </span>
                    )}
                    {acct.active
                      ? <span className="badge badge-green" style={{ fontSize: 12 }}>Active</span>
                      : <span className="badge badge-red" style={{ fontSize: 12 }}>Inactive</span>}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                    {summary.map(([label, value]) => (
                      <div key={label} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '9px 11px', background: 'var(--panel, transparent)' }}>
                        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)' }}>{label}</div>
                        <div style={{ fontSize: 14, fontWeight: 700, marginTop: 3 }}>{value}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', minWidth: 780, fontSize: 12, borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: 'var(--row-hover)' }}>
                            <th style={{ padding: '8px 10px', textAlign: 'left', width: 110, borderBottom: '1px solid var(--border)' }}>Date</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left', width: 130, borderBottom: '1px solid var(--border)' }}>Reference</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Description</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', width: 130, borderBottom: '1px solid var(--border)' }}>Debit</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', width: 130, borderBottom: '1px solid var(--border)' }}>Credit</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', width: 140, borderBottom: '1px solid var(--border)' }}>Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr style={{ background: '#F8F7F3' }}>
                            <td colSpan={5} style={{ padding: '9px 10px', fontWeight: 600 }}>
                              Opening balance
                              <span style={{ marginLeft: 6, fontWeight: 400, color: 'var(--muted)' }}>
                                {ledgerDateFrom ? `as of ${ledgerDateFrom}` : 'account opening'}
                              </span>
                            </td>
                            <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 700 }}>{fc(opening)}</td>
                          </tr>
                          {visibleLines.length === 0 && (
                            <tr>
                              <td colSpan={6} style={{ padding: '26px 16px', textAlign: 'center' }}>
                                <div style={{ fontWeight: 600, fontSize: 12 }}>No transactions posted to this account yet</div>
                                <div style={{ color: 'var(--muted)', marginTop: 3 }}>
                                  Post a voucher or journal entry from Transactions and it will appear here automatically.
                                </div>
                              </td>
                            </tr>
                          )}
                          {visibleLines.map(({ journal: j, line: l }, index) => {
                            running = round2(running + l.debit - l.credit);
                            return (
                              <tr key={`${j.id}-${index}`} style={{ borderBottom: '1px solid var(--border)', background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
                                <td style={{ padding: '8px 10px' }}>{j.date}</td>
                                <td style={{ padding: '8px 10px', fontWeight: 600 }}>{voucherNumber(j)}</td>
                                <td style={{ padding: '8px 10px' }}>{l.description || j.description}</td>
                                <td style={{ padding: '8px 10px', textAlign: 'right' }}>{l.debit ? fc(l.debit) : '—'}</td>
                                <td style={{ padding: '8px 10px', textAlign: 'right' }}>{l.credit ? fc(l.credit) : '—'}</td>
                                <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>{fc(running)}</td>
                              </tr>
                            );
                          })}
                          {visibleLines.length > 0 && (
                            <tr style={{ background: 'var(--row-hover)', fontWeight: 700 }}>
                              <td colSpan={3} style={{ padding: '9px 10px' }}>Total movements</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(totalDebit)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(totalCredit)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(closing)}</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              );
            })() : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="empty-title" style={{ fontSize: 14 }}>Ledgers ({filteredLedgers.length})</div>
                <div className="empty-sub">Every voucher and journal posts to a ledger. Select a ledger to open its account view.</div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', minWidth: 880, fontSize: 12, borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--row-hover)' }}>
                          <th style={{ padding: 8, textAlign: 'left', width: 90, borderBottom: '1px solid var(--border)' }}>Code</th>
                          <th style={{ padding: 8, textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Ledger</th>
                          <th style={{ padding: 8, textAlign: 'left', width: 200, borderBottom: '1px solid var(--border)' }}>Related Chart of Accounts</th>
                          <th style={{ padding: 8, textAlign: 'left', width: 90, borderBottom: '1px solid var(--border)' }}>Type</th>
                          <th style={{ padding: 8, textAlign: 'right', width: 120, borderBottom: '1px solid var(--border)' }}>Balance</th>
                          <th style={{ padding: 8, textAlign: 'center', width: 80, borderBottom: '1px solid var(--border)' }}>Status</th>
                          {canManageAccounts && <th style={{ padding: 8, textAlign: 'center', width: 150, borderBottom: '1px solid var(--border)' }}>Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLedgers.map(a => (
                          <tr key={a.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', opacity: a.active ? 1 : 0.55 }}
                            onClick={() => setLedgerAccountId(a.id)}>
                            <td style={{ padding: 8, fontWeight: 600 }}>{a.code}</td>
                            <td style={{ padding: 8 }}>
                              <div>{a.name}</div>
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.nameAr}</div>
                            </td>
                            <td style={{ padding: 8, color: 'var(--text-sub)' }}>
                              {a.chartOfAccountCode ? `${a.chartOfAccountCode} — ${a.chartOfAccountName}` : '—'}
                            </td>
                            <td style={{ padding: 8 }}>{a.type}</td>
                            <td style={{ padding: 8, textAlign: 'right', fontWeight: 600, color: a.balance < 0 ? '#A32A22' : '#1F6E43' }}>{fc(a.balance)}</td>
                            <td style={{ padding: 8, textAlign: 'center' }}>
                              {a.active ? <span className="badge badge-green" style={{ fontSize: 12 }}>Active</span> : <span className="badge badge-red" style={{ fontSize: 12 }}>Inactive</span>}
                            </td>
                            {canManageAccounts && <td style={{ padding: 8, textAlign: 'center', whiteSpace: 'nowrap' }} onClick={event => event.stopPropagation()}>
                              <Button type="button" size="sm" style={{ fontSize: 12, padding: '2px 7px' }}
                                onClick={() => setLedgerAccountId(a.id)}>Open</Button>
                              <Button type="button" size="sm" style={{ fontSize: 12, padding: '2px 7px', marginLeft: 4 }}
                                onClick={() => { setEditId(a.id); setLedgerError(''); setShowForm('ledger'); }}>Edit</Button>
                              <Button type="button" size="sm" style={{ fontSize: 12, padding: '2px 7px', marginLeft: 4, color: 'var(--fac-danger)' }}
                                disabled={savingLedger} onClick={() => void deleteLedger(a)}>Delete</Button>
                            </td>}
                          </tr>
                        ))}
                        {!filteredLedgers.length && (
                          <tr><td colSpan={canManageAccounts ? 7 : 6} style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>
                            {query.trim() ? `No ledgers match “${query.trim()}”.` : 'No ledgers yet.'}
                          </td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                {canManageAccounts && (
                  <Button type="button" variant="primary" size="sm" style={{ alignSelf: 'flex-start' }}
                    onClick={() => { setEditId(null); setLedgerError(''); setShowForm('ledger'); }}>
                    + New Ledger
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'fiscal' && (
          <div className="card-sm">
            <a className="btn-sm" href="/finance/statements?tab=periods">Open Period Close</a>
            {shownFiscal.map(period => <p key={period.id}>
              <strong>{period.name}</strong> · {period.startDate} to {period.endDate} · {period.status}
            </p>)}
          </div>
        )}

          </div>{/* module-body */}

      {/* ─── CHART ACCOUNT FORM (classification list) ─── */}
      {showForm === 'account' && <AccountForm editAcct={editId ? chartAccounts.find(a => a.id === editId) : null} accounts={chartAccounts} context="coa" busy={savingLedger} error={ledgerError} onSave={async a => {
        const isNew = !editId;
        if (await saveAccount(a)) {
          setShowForm(''); setEditId(null);
          // A filter or search must never hide a freshly created account.
          if (isNew && tab === 'coa') { setQuery(''); setAcctTypeFilter(''); setUsageFilter(''); setStatusFilter(''); }
        }
      }} onClose={() => { setShowForm(''); setEditId(null); setLedgerError(''); }} />}

      {/* ─── LEDGER FORM (posting accounts) ─── */}
      {showForm === 'ledger' && <AccountForm editAcct={editId ? accounts.find(a => a.id === editId) : null} accounts={accounts} chartAccounts={chartAccounts} context="ledger" busy={savingLedger} error={ledgerError} onSave={async l => {
        if (await saveLedger(l)) { setShowForm(''); setEditId(null); }
      }} onClose={() => { setShowForm(''); setEditId(null); setLedgerError(''); }} />}

      {viewAccountId && (() => {
        const account = chartAccounts.find(item => item.id === viewAccountId);
        if (!account) return null;
        return <AccountDetails account={account} accounts={chartAccounts} canManage={canManageAccounts}
          onEdit={() => { setViewAccountId(null); setEditId(account.id); setLedgerError(''); setShowForm('account'); }}
          onClose={() => setViewAccountId(null)} />;
      })()}

      {/* ─── JOURNAL FORM ─── */}
      {showForm === 'journal' && <JournalForm editJ={editId ? journals.find(j => j.id === editId) : null} accounts={accounts} busy={savingLedger} error={ledgerError} onSave={async j => {
        if (await saveJournal(j)) { setShowForm(''); setEditId(null); }
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── VOUCHER FORM (receipts, payments, invoices, contra) ─── */}
      {showForm === 'voucher' && voucherForm && voucherForm !== 'journal' && (
        <VoucherForm
          kind={voucherForm}
          accounts={accounts}
          canPost={canPost}
          busy={savingLedger}
          error={ledgerError}
          onSave={async (entry, postNow) => {
            if (await saveJournal(entry, postNow)) { setShowForm(''); setVoucherForm(null); }
          }}
          onClose={() => { setShowForm(''); setVoucherForm(null); }}
        />
      )}

      {/* ─── JOURNAL DETAIL ─── */}
      {showForm === 'journal-detail' && viewJournalId && (() => {
        const j = journals.find(x => x.id === viewJournalId);
        if (!j) return null;
        return (
          <div className="modal-overlay" onClick={() => { setShowForm(''); setViewJournalId(null); }}>
            <div className="form-window finance-entry-form" style={{ width: 760 }} onClick={e => e.stopPropagation()}>
              <div className="form-head"><div className="form-title">{voucherNumber(j)}</div><button className="form-close" onClick={() => { setShowForm(''); setViewJournalId(null); }}>✕</button></div>
              <div className="form-body">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, fontSize: 12 }}>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Reference</div><strong>{j.reference}</strong></div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Date</div><strong>{j.date}</strong></div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Status</div>{j.status === 'Posted' ? <span className="badge badge-green">Posted</span> : j.status === 'Reversed' ? <span className="badge badge-red">Reversed</span> : <span className="badge badge-gray">Draft</span>}</div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Attachments</div><strong>{j.attachments.length}</strong></div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Created by</div><strong>{j.createdBy || '—'}</strong><div style={{ color: 'var(--muted)' }}>{stamp(j.createdAt)}</div></div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px' }}><div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Posted by</div><strong>{j.postedBy || '—'}</strong><div style={{ color: 'var(--muted)' }}>{j.postedAt ? stamp(j.postedAt) : '—'}</div></div>
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '7px 9px', fontSize: 12, marginTop: 10 }}>
                  <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)' }}>Description</div>
                  <div>{j.description || '—'}</div>
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden', marginTop: 12 }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead><tr style={{ background: 'var(--row-hover)' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Account</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Description</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: 120, borderBottom: '1px solid var(--border)' }}>Debit</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: 120, borderBottom: '1px solid var(--border)' }}>Credit</th>
                    </tr></thead>
                    <tbody>
                      {j.lines.map((l, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid var(--border)', background: i % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
                          <td style={{ padding: '8px 10px' }}><strong>{l.accountCode}</strong> — {l.accountName}</td>
                          <td style={{ padding: '8px 10px', color: 'var(--text-sub)' }}>{l.description || '—'}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'right' }}>{l.debit ? fc(l.debit) : '—'}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'right' }}>{l.credit ? fc(l.credit) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ fontWeight: 700, background: 'var(--row-hover)' }}>
                        <td style={{ padding: '9px 10px' }} colSpan={2}>Totals</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(j.totalDebit)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{fc(j.totalCredit)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}


    </div>
  );
}

/* ─── ACCOUNT FORM ─── */
/* ─── VOUCHER FORM (receipts, payments, invoices, contra) ─── */
function VoucherForm({ kind, accounts, canPost, busy, error, onSave, onClose }: {
  kind: Exclude<VoucherKind, 'journal'>;
  accounts: COAAccount[];
  canPost: boolean;
  busy: boolean;
  error: string;
  onSave: (entry: JournalEntry, postNow: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const meta = VOUCHERS.find(item => item.id === kind)!;
  const active = accounts.filter(account => account.active && !account.archived && !account.isGroup);
  const byCode = (code: string) => active.find(account => account.code === code)?.id || '';
  const assets = active.filter(account => account.type === 'Asset');
  const cashAccounts = assets.filter(account => ['1000', '1010', '1050'].includes(account.code) || /cash|bank|petty/i.test(account.name));
  const expenses = active.filter(account => account.type === 'Expense');
  const revenues = active.filter(account => account.type === 'Revenue');
  const liabilities = active.filter(account => account.type === 'Liability');
  const invoice = kind === 'purchase-invoice' || kind === 'sales-invoice';

  const [date, setDate] = useState(today());
  const [reference, setReference] = useState('');
  const [draftId] = useState(() => 'VCH-' + (crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2)));
  const [description, setDescription] = useState('');
  const [party, setParty] = useState('');
  const [amount, setAmount] = useState('');
  const [vatRate, setVatRate] = useState('5');
  const [moneyAccount, setMoneyAccount] = useState(() => {
    if (kind === 'receipts' || kind === 'payments') return byCode('1010') || byCode('1000');
    if (kind === 'contra') return byCode('1000');
    if (kind === 'sales-invoice') return byCode('1100');
    return '';
  });
  const [counterAccount, setCounterAccount] = useState(() => {
    if (kind === 'receipts') return byCode('1100');
    if (kind === 'payments') return byCode('5100');
    if (kind === 'purchase-invoice') return byCode('5100');
    if (kind === 'sales-invoice') return byCode('4000');
    if (kind === 'contra') return byCode('1010');
    return '';
  });
  const [payableAccount, setPayableAccount] = useState(() => byCode('2000'));
  const [vatAccount, setVatAccount] = useState(() => kind === 'purchase-invoice' ? byCode('1310') : byCode('2210'));
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [scanError, setScanError] = useState('');
  const [detected, setDetected] = useState<ExtractedInvoice | null>(null);

  const handleFilesAdded = async (picked: File[]) => {
    const file = picked[0];
    if (!file) return;
    setScanning(true);
    setScanError('');
    setDetected(null);
    setScanNote('Reading document…');
    try {
      const result = await extractDocument(file, setScanNote);
      setDetected(result);
      if (result.date) setDate(result.date);
      if (result.invoiceNumber) {
        const cleanReference = result.invoiceNumber
          .replace(new RegExp('^' + meta.prefix + '[-_ ]?', 'i'), '')
          .trim();
        setReference(cleanReference);
      }
      if (result.supplierName) setParty(result.supplierName);
      const detectedAmount = invoice
        ? (result.subtotal ?? (result.total != null ? Math.max(0, result.total - (result.vatAmount || 0)) : null))
        : (result.total ?? result.subtotal);
      if (detectedAmount != null && detectedAmount > 0) setAmount(String(Math.round(detectedAmount * 100) / 100));
      if (invoice && result.vatRate != null && result.vatRate > 0) setVatRate(String(result.vatRate));
      if (!description.trim()) {
        setDescription(result.supplierName
          ? `${result.supplierName}${result.invoiceNumber ? ' · ' + result.invoiceNumber : ''}`
          : 'Captured from attachment');
      }
      setScanNote(`Captured from ${file.name}`);
    } catch (scanFailure) {
      setScanError(scanFailure instanceof Error ? scanFailure.message : 'The document could not be read.');
      setScanNote('');
    } finally {
      setScanning(false);
    }
  };

  const value = round2(Number(amount) || 0);
  const vatRateNum = Number(vatRate) || 0;
  const vat = invoice ? round2(value * vatRateNum / 100) : 0;
  const total = round2(value + vat);
  const money = active.find(account => account.id === moneyAccount);
  const counter = active.find(account => account.id === counterAccount);
  const payable = active.find(account => account.id === payableAccount);
  const vatAcct = active.find(account => account.id === vatAccount);
  const title = description.trim() || party.trim();

  const ledgerRef = (account?: COAAccount) => account
    ? { id: account.id, code: account.code, name: account.name }
    : null;
  /* One deterministic Dr/Cr pattern per voucher type lives in the accounting
     engine, so the voucher, ledger and statements can never disagree. */
  const journal = buildVoucherJournal({
    kind,
    description: title,
    amount: value,
    vatRate: vatRateNum,
    money: ledgerRef(money),
    counter: ledgerRef(counter),
    payable: ledgerRef(payable),
    vat: ledgerRef(vatAcct),
  });
  const ready = value > 0 && !!date && !!title && journal.balanced && journal.errors.length === 0;

  const buildEntry = (): JournalEntry | null => {
    if (!ready) return null;
    const text = title;
    return {
      id: draftId, date, voucherKind: kind,
      reference: reference.trim(),
      description: kind === 'receipts' && party.trim() ? `${party.trim()} — ${text}` : kind === 'payments' && party.trim() ? `${party.trim()} — ${text}` : text,
      lines: journal.lines.map(line => ({
        ...line,
        accountCode: line.accountCode || '',
        accountName: line.accountName || '',
        description: line.description || '',
      })), totalDebit: journal.totalDebit, totalCredit: journal.totalCredit, status: 'Draft',
      approvedBy: '', approvedAt: '', postedBy: '', postedAt: '', reversedBy: '', reversedAt: '',
      createdBy: '', createdAt: now(), attachments,
    };
  };

  const submit = async (postNow: boolean) => {
    const entry = buildEntry();
    if (!entry) return;
    await onSave(entry, postNow);
  };

  const accountOptions = (list: COAAccount[]) => list.map(account =>
    <option key={account.id} value={account.id}>{account.code} — {account.name}</option>);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 620 }} onClick={event => event.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{meta.addLabel}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <form className="form-body" onSubmit={event => { event.preventDefault(); void submit(canPost); }}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label>
              <input type="date" className="form-input" value={date} max={today()} onChange={event => setDate(event.target.value)} required />
            </div>
            <div className="form-group"><label className="form-label">External reference</label>
              <input className="form-input" value={reference} onChange={event => setReference(event.target.value)} placeholder="Supplier invoice or bank reference" />
            </div>
          </div>
          {invoice && (
            <div className="form-group">
              <label className="form-label">{kind === 'purchase-invoice' ? 'Supplier' : 'Customer'}</label>
              <input className="form-input" value={party} onChange={event => setParty(event.target.value)} placeholder={kind === 'purchase-invoice' ? 'Supplier name' : 'Customer name'} />
            </div>
          )}
          <div className="form-row">
            <div className="form-group"><label className="form-label">{invoice ? 'Net amount (AED) *' : 'Amount (AED) *'}</label>
              <input type="number" min="0.01" step="0.01" className="form-input" value={amount} onChange={event => setAmount(event.target.value)} required />
            </div>
            {invoice && (
              <div className="form-group"><label className="form-label">VAT rate (%)</label>
                <input type="number" min="0" step="0.01" className="form-input" value={vatRate} onChange={event => setVatRate(event.target.value)} />
              </div>
            )}
          </div>

          {kind === 'receipts' && <>
            <div className="form-group"><label className="form-label">Received in (cash / bank) *</label>
              <select className="form-select" value={moneyAccount} onChange={event => setMoneyAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions(cashAccounts)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Credit account (customer / income) *</label>
              <select className="form-select" value={counterAccount} onChange={event => setCounterAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions(active)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Received from (optional)</label>
              <input className="form-input" value={party} onChange={event => setParty(event.target.value)} placeholder="Payer name" />
            </div>
          </>}

          {kind === 'payments' && <>
            <div className="form-group"><label className="form-label">Paid from (cash / bank) *</label>
              <select className="form-select" value={moneyAccount} onChange={event => setMoneyAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions(cashAccounts)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Debit account (expense / supplier) *</label>
              <select className="form-select" value={counterAccount} onChange={event => setCounterAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions([...expenses, ...liabilities])}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Paid to (optional)</label>
              <input className="form-input" value={party} onChange={event => setParty(event.target.value)} placeholder="Payee name" />
            </div>
          </>}

          {kind === 'purchase-invoice' && <>
            <div className="form-group"><label className="form-label">Expense / inventory account *</label>
              <select className="form-select" value={counterAccount} onChange={event => setCounterAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions([...expenses, ...assets])}
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">VAT input account</label>
                <select className="form-select" value={vatAccount} onChange={event => setVatAccount(event.target.value)}>
                  <option value="">None</option>{accountOptions(assets)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Payable account (supplier) *</label>
                <select className="form-select" value={payableAccount} onChange={event => setPayableAccount(event.target.value)} required>
                  <option value="">Select account</option>{accountOptions(liabilities)}
                </select>
              </div>
            </div>
          </>}

          {kind === 'sales-invoice' && <>
            <div className="form-group"><label className="form-label">Revenue account *</label>
              <select className="form-select" value={counterAccount} onChange={event => setCounterAccount(event.target.value)} required>
                <option value="">Select account</option>{accountOptions(revenues)}
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">VAT output account</label>
                <select className="form-select" value={vatAccount} onChange={event => setVatAccount(event.target.value)}>
                  <option value="">None</option>{accountOptions(liabilities)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Receivable account (customer) *</label>
                <select className="form-select" value={moneyAccount} onChange={event => setMoneyAccount(event.target.value)} required>
                  <option value="">Select account</option>{accountOptions(assets)}
                </select>
              </div>
            </div>
          </>}

          {kind === 'contra' && <>
            <div className="form-row">
              <div className="form-group"><label className="form-label">From account *</label>
                <select className="form-select" value={moneyAccount} onChange={event => setMoneyAccount(event.target.value)} required>
                  <option value="">Select account</option>{accountOptions(cashAccounts)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">To account *</label>
                <select className="form-select" value={counterAccount} onChange={event => setCounterAccount(event.target.value)} required>
                  <option value="">Select account</option>{accountOptions(cashAccounts)}
                </select>
              </div>
            </div>
          </>}

          <div className="form-group"><label className="form-label">Description *</label>
            <input className="form-input" value={description} onChange={event => setDescription(event.target.value)} required placeholder="What is this voucher for?" />
          </div>
          {invoice && vat > 0 && (
            <div className="fin-sub" style={{ marginBottom: 6 }}>Net {fc(value)} · VAT {fc(vat)} · Total {fc(total)}</div>
          )}
          <FileUpload files={attachments} setFiles={setAttachments} color="#005172" onFilesAdded={handleFilesAdded} />
          {scanning && (
            <div className="fin-loading" role="status" aria-live="polite" style={{ marginTop: 6 }}>
              <span className="fin-loading-dot" aria-hidden="true" />
              {scanNote || 'Reading document…'}
            </div>
          )}
          {scanError && <p role="alert" style={{ color: 'var(--fac-danger)' }}>{scanError}</p>}
          {detected && (
            <div style={{ border: '1px solid #BAD7C3', background: '#EEF7F0', borderRadius: 10, padding: '10px 12px', marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 12, color: '#1F6E43' }}>Data captured from document</strong>
                <Button type="button" size="sm" style={{ fontSize: 12, padding: '2px 7px' }} onClick={() => setDetected(null)}>Dismiss</Button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px 12px', marginTop: 8, fontSize: 12 }}>
                {[
                  ['Company / supplier', detected.supplierName],
                  ['Invoice / receipt no', detected.invoiceNumber],
                  ['Date', detected.date],
                  ['Currency', detected.currency],
                  ['Subtotal', detected.subtotal != null ? fc(detected.subtotal) : ''],
                  ['VAT rate', detected.vatRate != null ? `${detected.vatRate}%` : ''],
                  ['VAT amount', detected.vatAmount != null ? fc(detected.vatAmount) : ''],
                  ['Total', detected.total != null ? fc(detected.total) : ''],
                  ['TRN', detected.trn],
                  ['Confidence', `${Math.round(detected.confidence)}%`],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--muted)' }}>{label}</div>
                    <div style={{ fontWeight: 600 }}>{value || '—'}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 7, fontSize: 12, color: 'var(--muted)' }}>
                The form fields above were filled automatically. Review the amounts before saving — OCR can misread a value.
              </div>
            </div>
          )}
          {(error) && <p role="alert">{error}</p>}
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="button" variant="outline-premium" size="sm" disabled={!ready || busy} onClick={() => void submit(false)}>Save Draft</Button>
            {canPost && <Button type="submit" variant="primary" disabled={!ready || busy}>{busy ? 'Posting…' : 'Post Voucher'}</Button>}
          </div>
        </form>
      </div>
    </div>
  );
}

function AccountForm({ editAcct, accounts, chartAccounts = [], context = 'coa', busy = false, error = '', onSave, onClose }: {
  editAcct?: COAAccount | null; accounts: COAAccount[]; chartAccounts?: COAAccount[];
  context?: 'coa' | 'ledger'; busy?: boolean; error?: string;
  onSave: (a: COAAccount) => void; onClose: () => void;
}) {
  const { currentUser } = useERP();
  const ledger = context === 'ledger';
  const hasChildren = !!editAcct?.hasChildren;
  const [code, setCode] = useState(editAcct?.code || '');
  const [name, setName] = useState(editAcct?.name || '');
  const [nameAr, setNameAr] = useState(editAcct?.nameAr || '');
  const [chartType, setChartType] = useState<COAAccount['type']>(editAcct?.type || 'Expense');
  const [category, setCategory] = useState(editAcct?.category || '');
  const [usage, setUsage] = useState<COAAccount['usageType']>(hasChildren ? 'Group' : (editAcct?.usageType || 'Posting'));
  const [active, setActive] = useState(editAcct ? editAcct.active : true);
  const [openingBalance, setOpeningBalance] = useState(String(editAcct?.openingBalance ?? ''));
  const [currency, setCurrency] = useState(editAcct?.currency || 'AED');
  const [parentId, setParentId] = useState(editAcct?.parentId || '');
  const [chartOfAccountId, setChartOfAccountId] = useState(editAcct?.chartOfAccountId || '');
  const selectedChart = chartAccounts.find(account => account.id === chartOfAccountId);
  // A ledger inherits its type from the chart account it is classified under.
  const type: COAAccount['type'] = ledger ? (selectedChart?.type || editAcct?.type || 'Expense') : chartType;

  // A parent must be a Group account of the same type, and never one of this
  // account's own descendants (that would create a cycle).
  const blockedIds = new Set<string>([editAcct?.id || '']);
  let changed = true;
  while (changed) {
    changed = false;
    for (const account of accounts) {
      if (account.parentId && blockedIds.has(account.parentId) && !blockedIds.has(account.id)) {
        blockedIds.add(account.id);
        changed = true;
      }
    }
  }
  const parentOptions = accounts.filter(account =>
    account.type === type && account.isGroup && !account.archived && !blockedIds.has(account.id));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">
            {ledger
              ? (editAcct ? 'Edit Ledger' : 'New Ledger')
              : (editAcct ? 'Edit Chart Account' : 'New Chart Account')}
          </div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        {!editAcct && (
          <p style={{ margin: '0 16px 10px', fontSize: 12, lineHeight: 1.5, color: 'var(--text-sub)' }}>
            {ledger
              ? <>Ledgers receive every journal posting. Choose the related <strong>Chart of Accounts</strong> classification so the ledger inherits its type.</>
              : <>The chart of accounts is a classification list only. It organises accounts for reporting; postings go to <strong>ledgers</strong>.</>}
          </p>
        )}
        <form className="form-body" onSubmit={e => {
          e.preventDefault();
          if (busy || !code.trim() || !name.trim()) return;
          if (ledger && !chartOfAccountId) return;
          onSave({
            id: editAcct?.id || `${ledger ? 'ldg' : 'acc'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            code: code.trim(), name: name.trim(), nameAr: nameAr.trim(), type, category,
            parentId: ledger ? null : (parentId || null),
            currency: currency.trim() || 'AED',
            usageType: ledger ? 'Posting' : usage,
            openingBalance: Number(openingBalance) || 0,
            balance: editAcct?.balance || 0, active, archived: !active,
            hasChildren: ledger ? false : hasChildren,
            isGroup: ledger ? false : (usage === 'Group' || hasChildren),
            chartOfAccountId: ledger ? chartOfAccountId : undefined,
            chartOfAccountCode: ledger ? selectedChart?.code : undefined,
            chartOfAccountName: ledger ? selectedChart?.name : undefined,
            createdBy: editAcct?.createdBy || currentUser?.username || '',
            created: editAcct?.created || now(), modified: now(),
          });
        }}>
          {error && (
            <div role="alert" style={{ marginBottom: 10, padding: '8px 10px', fontSize: 12, lineHeight: 1.5, border: '1px solid #E4C6B7', background: '#FCEFED', color: 'var(--fac-danger)', borderRadius: 6 }}>
              {error}
            </div>
          )}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Ledger Code *</label><input className="form-input" value={code} onChange={e => setCode(e.target.value)} required placeholder={ledger ? 'e.g. 1020-01' : 'e.g. 1020'} /></div>
            <div className="form-group"><label className="form-label">{ledger ? 'Ledger Type' : 'Account Type *'}</label>
              {ledger ? (
                <input className="form-input" value={type} readOnly disabled title="Inherited from the related chart of accounts" />
              ) : (
                <select className="form-select" value={chartType} disabled={hasChildren} onChange={e => {
                  const next = e.target.value as COAAccount['type'];
                  setChartType(next);
                  const parent = accounts.find(account => account.id === parentId);
                  if (parent && parent.type !== next) setParentId('');
                }} required>
                  <option value="Asset">Asset</option><option value="Liability">Liability</option><option value="Equity">Equity</option><option value="Revenue">Revenue</option><option value="Expense">Expense</option>
                </select>
              )}
              {!ledger && hasChildren && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>Move its sub-accounts first to change this account type.</div>}
              {ledger && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>Inherited from the related chart of accounts.</div>}
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Ledger Name (English) *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Ledger Name (Arabic)</label><input className="form-input" value={nameAr} onChange={e => setNameAr(e.target.value)} /></div>
          </div>
          {ledger ? (
            <div className="form-group"><label className="form-label">Related Chart of Accounts *</label>
              <select className="form-select" value={chartOfAccountId} onChange={e => setChartOfAccountId(e.target.value)} required>
                <option value="">Select chart account</option>
                {chartAccounts.map(account => (
                  <option key={account.id} value={account.id} disabled={!account.active || account.archived}>
                    {account.code} — {account.name}{account.isGroup ? ' (group)' : ''}{!account.active || account.archived ? ' · inactive' : ''}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                The ledger inherits this account&apos;s type ({type}) and reports under it in the trial balance.
              </div>
            </div>
          ) : (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Account Usage *</label>
                <select className="form-select" value={usage} onChange={e => setUsage(e.target.value as COAAccount['usageType'])} required>
                  <option value="Posting" disabled={hasChildren}>Posting Account</option>
                  <option value="Group">Group Account</option>
                </select>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                  {hasChildren ? 'This account has sub-accounts and must stay a Group account.' : usage === 'Posting' ? 'Classification only — postings go to ledgers.' : 'Organises sub-accounts; cannot receive postings.'}
                </div>
              </div>
              <div className="form-group"><label className="form-label">Status *</label>
                <select className="form-select" value={active ? 'Active' : 'Inactive'} onChange={e => setActive(e.target.value === 'Active')}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
          )}
          {ledger && (
            <div className="form-group"><label className="form-label">Status *</label>
              <select className="form-select" value={active ? 'Active' : 'Inactive'} onChange={e => setActive(e.target.value === 'Active')}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>Inactive ledgers stop accepting journal postings.</div>
            </div>
          )}
          <div className="form-row">
            {!ledger && (
              <div className="form-group"><label className="form-label">Parent Account (optional)</label>
                <select className="form-select" value={parentId} onChange={e => setParentId(e.target.value)}>
                  <option value="">— None —</option>
                  {parentOptions.map(account => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
                </select>
                {!parentOptions.length && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>No Group account of this type yet. Create a Group account first to build a hierarchy.</div>}
              </div>
            )}
            <div className="form-group"><label className="form-label">Currency</label><input className="form-input" value={currency} onChange={e => setCurrency(e.target.value)} placeholder="AED" /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Opening Balance</label><input type="number" step="0.01" className="form-input" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-group"><label className="form-label">Description</label><input className="form-input" placeholder={ledger ? 'What this ledger is used for' : 'What this account classifies'} value={category} onChange={e => setCategory(e.target.value)} /></div>
          {editAcct && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, color: 'var(--text-sub)' }}>
              <div><strong>Created by</strong><br />{editAcct.createdBy || '—'}</div>
              <div><strong>Created date</strong><br />{stamp(editAcct.created)}</div>
              <div><strong>Last updated</strong><br />{stamp(editAcct.modified)}</div>
            </div>
          )}
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Saving…' : ledger ? (editAcct ? 'Save Ledger' : 'Create Ledger') : (editAcct ? 'Save Chart Account' : 'Create Chart Account')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── LEDGER ACCOUNT DETAILS ─── */
function AccountDetails({ account, accounts, canManage, onEdit, onClose }: {
  account: COAAccount; accounts: COAAccount[]; canManage: boolean; onEdit: () => void; onClose: () => void;
}) {
  const parent = accounts.find(item => item.id === account.parentId);
  const field = (label: string, value: string | number | undefined | null) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)' }}>{label}</span>
      <span style={{ fontSize: 12, color: 'var(--text)' }}>{value || '—'}</span>
    </div>
  );
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{account.code} — {account.name}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <div className="form-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-gray" style={{ fontSize: 12 }}>{account.type}</span>
            <span className="badge badge-gray" style={{ fontSize: 12 }}>{account.isGroup ? 'Group classification' : 'Posting classification'}</span>
            {account.active ? <span className="badge badge-green" style={{ fontSize: 12 }}>Active</span> : <span className="badge badge-red" style={{ fontSize: 12 }}>Inactive</span>}
            <span className="badge" style={{ fontSize: 12, background: '#D5EDFB', color: '#005172' }}>
              {account.ledgerCount || 0} ledger{(account.ledgerCount || 0) === 1 ? '' : 's'} linked
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
            {field('Account code', account.code)}
            {field('Account name', account.name)}
            {field('Arabic name', account.nameAr)}
            {field('Account type', account.type)}
            {field('Account usage', account.isGroup ? 'Group Account' : 'Posting Account')}
            {field('Status', account.active ? 'Active' : 'Inactive')}
            {field('Parent account', parent ? `${parent.code} — ${parent.name}` : 'None')}
            {field('Currency', account.currency || 'AED')}
            {field('Linked ledgers', String(account.ledgerCount || 0))}
            {field('Created by', account.createdBy)}
            {field('Created date', stamp(account.created))}
            {field('Last updated', stamp(account.modified))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)' }}>Description</span>
            <span style={{ fontSize: 12, color: 'var(--text)' }}>{account.category || '—'}</span>
          </div>
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
            {canManage && <Button type="button" variant="primary" onClick={onEdit}>Edit Chart Account</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── JOURNAL FORM ─── */
function JournalForm({ editJ, accounts, busy, error, onSave, onClose }: { editJ?: JournalEntry | null; accounts: COAAccount[]; busy: boolean; error: string; onSave: (j: JournalEntry) => void; onClose: () => void }) {
  const { currentUser } = useERP();
  const [journalId] = useState(() => editJ?.id || `JN-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [date, setDate] = useState(editJ?.date || today());
  const [reference, setReference] = useState(editJ?.reference || '');
  const [description, setDescription] = useState(editJ?.description || '');
  const [lines, setLines] = useState<JournalLine[]>(editJ?.lines || [{ accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, description: '' }]);
  const [attachments, setAttachments] = useState<Attachment[]>(editJ?.attachments || []);
  const [kind, setKind] = useState<'manual' | 'income' | 'expense'>('manual');
  const [moneyAccount, setMoneyAccount] = useState('');
  const [categoryAccount, setCategoryAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [bankRefs, setBankRefs] = useState<string[]>([]);
  const [bankError, setBankError] = useState('');
  const guided = kind !== 'manual';

  useEffect(() => {
    if (!guided) return;
    let cancelled = false;
    apiJson<{ glAccountId: string; isActive: number }[]>('/api/bank/accounts')
      .then(banks => { if (!cancelled) setBankRefs(banks.filter(bank => Number(bank.isActive) === 1).map(bank => bank.glAccountId)); })
      .catch(() => { if (!cancelled) setBankError('Linked bank accounts could not be loaded.'); });
    return () => { cancelled = true; };
  }, [guided]);

  const activeAccounts = accounts.filter(a => a.active && !a.archived && !a.isGroup);
  const moneyAccounts = activeAccounts.filter(a => a.type === 'Asset' &&
    (a.code === '1000' || bankRefs.includes(a.id) || bankRefs.includes(a.code)));
  const categoryAccounts = activeAccounts.filter(a => a.type === (kind === 'income' ? 'Revenue' : 'Expense'));
  const money = moneyAccounts.find(a => a.id === moneyAccount);
  const category = categoryAccounts.find(a => a.id === categoryAccount);
  const value = round2(Number(amount));
  const totalDr = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCr = round2(lines.reduce((s, l) => s + l.credit, 0));
  const balanced = totalDr === totalCr;
  const canSave = !!description.trim() && (guided
    ? !!money && !!category && Number.isFinite(value) && value > 0
    : balanced && totalDr > 0 && lines.length >= 2 && lines.every(line => !!line.accountId && (line.debit > 0 || line.credit > 0)));

  const addLine = () => setLines(prev => [...prev, { accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, description: '' }]);

  const updateLine = (i: number, upd: Partial<JournalLine>) => {
    setLines(prev => prev.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, ...upd };
      if (upd.accountId) {
        const acct = accounts.find(a => a.id === upd.accountId);
        if (acct) { n.accountCode = acct.code; n.accountName = acct.name; }
      }
      return n;
    }));
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 720 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editJ ? 'Edit Journal' : 'New Journal Entry'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={e => { e.preventDefault(); if (!canSave || busy) return;
          const debitAccount = kind === 'income' ? money : category;
          const creditAccount = kind === 'income' ? category : money;
          const journalLines = guided && debitAccount && creditAccount ? [debitAccount, creditAccount].map((account, i) => ({
            accountId: account.id, accountCode: account.code, accountName: account.name,
            debit: i === 0 ? value : 0, credit: i === 1 ? value : 0, description: description.trim(),
          })) : lines;
          onSave({
            id: journalId, date, reference: reference.trim() || journalId,
            description: description.trim(), lines: journalLines, totalDebit: guided ? value : totalDr, totalCredit: guided ? value : totalCr, status: 'Draft',
            approvedBy: '', approvedAt: '', postedBy: '', postedAt: '', reversedBy: '', reversedAt: '',
            createdBy: currentUser?.name || '', createdAt: now(), attachments,
          });
        }}>
          {!editJ && <div className="form-group"><label className="form-label" htmlFor="journal-kind">Transaction type</label>
            <select id="journal-kind" className="form-select" value={kind} onChange={e => {
              setKind(e.target.value as typeof kind);
              setCategoryAccount('');
            }}>
              <option value="manual">Manual journal</option><option value="income">Income received</option><option value="expense">Expense paid</option>
            </select>
          </div>}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input type="date" className="form-input" value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label" htmlFor="journal-reference">Reference</label><input id="journal-reference" className="form-input" value={reference} onChange={e => setReference(e.target.value)} placeholder="Receipt or bank reference" /></div>
          </div>
          <div className="form-group"><label className="form-label" htmlFor="journal-description">Description *</label><input id="journal-description" className="form-input" value={description} onChange={e => setDescription(e.target.value)} required /></div>
          {guided ? <>
            <div className="form-group"><label className="form-label" htmlFor="journal-money">Cash or bank account *</label>
              <select id="journal-money" className="form-select" value={moneyAccount} onChange={e => setMoneyAccount(e.target.value)} required>
                <option value="">Select cash or bank</option>
                {moneyAccounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label" htmlFor="journal-category">{kind === 'income' ? 'Income account' : 'Expense account'} *</label>
              <select id="journal-category" className="form-select" value={categoryAccount} onChange={e => setCategoryAccount(e.target.value)} required>
                <option value="">Select an account</option>
                {categoryAccounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label" htmlFor="journal-amount">Amount (AED) *</label>
              <input id="journal-amount" className="form-input" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required />
            </div>
            {bankError && <p role="alert">{bankError}</p>}
            <p>Save the balanced entry as a draft. A Finance manager or administrator posts it after review. Record supplier bills in Payables.</p>
          </> : <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 8 }}>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Journal Lines (Dr: {fc(totalDr)} / Cr: {fc(totalCr)})</span>
              <Button type="button" size="sm" onClick={addLine}>+ Add Line</Button>
            </div>
            {!balanced && <div style={{ background: '#FCF4C7', padding: '4px 8px', borderRadius: 6, fontSize: 12, marginBottom: 6, color: '#914103' }}>Debits and credits must balance (diff: {fc(Math.abs(totalDr - totalCr))})</div>}
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select className="form-select" style={{ width: 200, fontSize: 12 }} value={l.accountId} onChange={e => updateLine(i, { accountId: e.target.value })} required>
                  <option value="">Select account</option>
                  {accounts.filter(a => a.active && !a.archived && !a.isGroup).map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                </select>
                <input className="form-input" style={{ width: 120, fontSize: 12 }} placeholder="Description" value={l.description} onChange={e => updateLine(i, { description: e.target.value })} />
                <input type="number" min={0} step={0.01} className="form-input" style={{ width: 100, fontSize: 12 }} placeholder="Debit" value={l.debit || ''} onChange={e => updateLine(i, { debit: Number(e.target.value) || 0, credit: 0 })} />
                <input type="number" min={0} step={0.01} className="form-input" style={{ width: 100, fontSize: 12 }} placeholder="Credit" value={l.credit || ''} onChange={e => updateLine(i, { credit: Number(e.target.value) || 0, debit: 0 })} />
                {lines.length > 1 && <button type="button" style={{ background: 'none', border: 'none', color: 'var(--fac-danger)', cursor: 'pointer' }} onClick={() => setLines(prev => prev.filter((_, j) => j !== i))}>✕</button>}
              </div>
            ))}
          </div>}
          {error && <p role="alert">{error}</p>}
          <FileUpload files={attachments} setFiles={setAttachments} color="#005172" />
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!canSave || busy}>{guided ? 'Save Draft' : editJ ? 'Update Journal' : 'Create Journal'}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
