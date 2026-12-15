'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { closeChecklist } from '@/lib/finance-close';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Reports & Statements — the approved design, running the old
 * Financial Statements screen (FinancialStatements.tsx, still at ?legacy).
 *
 * Trial balance, profit and loss, balance sheet and cash flow for the chosen
 * dates, each from the same server calculation as before. Period close with
 * its four-point checklist and the ERP evidence counts, close and reopen.
 * Exchange rates and cost centres, with the same add forms.
 */

type TBRow = { accountId: string; accountCode: string; accountName: string; type: string; debit: number; credit: number; balance: number };
type TBResponse = { rows: TBRow[]; totalDebit: number; totalCredit: number; balanced: boolean };
type PnLRow = { accountCode: string; accountName: string; type: string; amount: number };
type PnLResponse = { periodStart: string; periodEnd: string; revenue: PnLRow[]; expenses: PnLRow[]; totalRevenue: number; totalExpenses: number; netProfit: number; currency: string };
type BSRow = { accountCode: string; accountName: string; amount: number };
type BSSection = { title: string; rows: BSRow[]; total: number };
type BSResponse = { asOf: string; assets: BSSection; liabilities: BSSection; equity: BSSection; totalAssets: number; totalLiabilities: number; totalEquity: number; balanced: boolean };
type CashLine = { accountId: string; accountCode: string; accountName: string; amount: number };
type CashFlow = {
  periodStart: string; periodEnd: string; operating: CashLine[]; investing: CashLine[]; financing: CashLine[];
  netOperating: number; netInvesting: number; netFinancing: number; netChange: number; openingCash: number; closingCash: number; balanced: boolean;
};
type CloseEvidence = { bank: number; supplierInvoices: number; customerInvoices: number; depreciationDrafts: number; depreciationPosted: number; journalDrafts: number };
type Period = { evidence?: CloseEvidence; id: string; name: string; periodType: string; startDate: string; endDate: string; status: string; closedAt: string; closedBy: string; journalEntryId: string; checklist?: { task: string; checkedBy: string; checkedAt: string }[] };
type FXRate = { id: string; baseCurrency: string; quoteCurrency: string; rate: number; rateDate: string; source: string };
type CostCenter = { id: string; code: string; name: string; department: string; manager: string; status: string };

type Stmt = 'Profit & Loss' | 'Balance Sheet' | 'Cash Flow';
type Row =
  | ({ kind: 'tb'; id: string } & TBRow)
  | { kind: 'stmt'; id: string; statement: Stmt; section: string; accountCode: string; accountName: string; amount: number; total: boolean }
  | ({ kind: 'period' } & Period)
  | ({ kind: 'fx' } & FXRate)
  | ({ kind: 'cc' } & CostCenter);

const money = (n: unknown) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const DONE = 'Done';
const NOT_DONE = 'Not done';
const TONE: Record<string, Tone> = { Open: 'ok', Closing: 'at', Closed: 'nu', Active: 'ok', Inactive: 'nu', Total: 'in', Balanced: 'ok', 'Out of balance': 'cr', Rate: 'nu' };

export default function FinanceStatementsV2() {
  const { currentUser } = useERP();
  const canClose = canProcessPurchase(currentUser);
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(today());
  const [tb, setTb] = useState<TBResponse | null>(null);
  const [pnl, setPnl] = useState<PnLResponse | null>(null);
  const [bs, setBs] = useState<BSResponse | null>(null);
  const [cash, setCash] = useState<CashFlow | null>(null);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [fx, setFx] = useState<FXRate[]>([]);
  const [ccs, setCcs] = useState<CostCenter[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const loadPeriods = useCallback(async () => {
    try { setPeriods(await apiJson<Period[]>('/api/finance/periods') || []); } catch { /* as before: the period list stays as it was */ }
  }, []);
  const loadSettings = useCallback(async () => {
    try {
      const [f, c] = await Promise.all([apiJson<FXRate[]>('/api/finance/fx'), apiJson<CostCenter[]>('/api/finance/cost-centers')]);
      setFx(f || []); setCcs(c || []);
    } catch { /* as before */ }
  }, []);
  const loadStatements = useCallback(async (f: string, t: string) => {
    const errors: string[] = [];
    const get = async <R,>(url: string, set: (v: R) => void, label: string) => {
      try { set(await apiJson<R>(url)); } catch (e) { errors.push(`${label}: ${(e as Error).message}`); }
    };
    await Promise.all([
      get<TBResponse>('/api/accounting?action=trial-balance', setTb, 'Trial balance'),
      get<PnLResponse>(`/api/accounting?action=pnl&from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`, setPnl, 'Profit and loss'),
      get<BSResponse>(`/api/accounting?action=balance-sheet&asOf=${encodeURIComponent(t)}`, setBs, 'Balance sheet'),
      get<CashFlow>(`/api/finance/cash-flow?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`, setCash, 'Cash flow'),
    ]);
    setError(errors.join(' · '));
    setLoaded(true);
  }, []);

  useEffect(() => { void loadPeriods(); void loadSettings(); void loadStatements(yearStart(), today()); }, [loadPeriods, loadSettings, loadStatements]);
  const reload = useCallback(async () => { await Promise.all([loadStatements(from, to), loadPeriods(), loadSettings()]); }, [from, to, loadStatements, loadPeriods, loadSettings]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const r of tb?.rows || []) out.push({ kind: 'tb', ...r, id: 'tb:' + r.accountId });
    const add = (statement: Stmt, section: string, lines: { accountCode: string; accountName: string; amount: number }[], total: number) => {
      lines.forEach((l, i) => out.push({ kind: 'stmt', id: `${statement}:${section}:${l.accountCode}:${i}`, statement, section, accountCode: l.accountCode, accountName: l.accountName, amount: Number(l.amount) || 0, total: false }));
      out.push({ kind: 'stmt', id: `${statement}:${section}:total`, statement, section, accountCode: '', accountName: `Total ${section.toLowerCase()}`, amount: Number(total) || 0, total: true });
    };
    if (pnl) {
      add('Profit & Loss', 'Revenue', pnl.revenue, pnl.totalRevenue);
      add('Profit & Loss', 'Expenses', pnl.expenses, pnl.totalExpenses);
      out.push({ kind: 'stmt', id: 'pnl:net', statement: 'Profit & Loss', section: 'Result', accountCode: '', accountName: 'Net profit', amount: pnl.netProfit, total: true });
    }
    if (bs) {
      add('Balance Sheet', 'Assets', bs.assets.rows, bs.totalAssets);
      add('Balance Sheet', 'Liabilities', bs.liabilities.rows, bs.totalLiabilities);
      add('Balance Sheet', 'Equity', bs.equity.rows, bs.totalEquity);
      out.push({ kind: 'stmt', id: 'bs:le', statement: 'Balance Sheet', section: 'Check', accountCode: '', accountName: 'Liabilities + equity', amount: bs.totalLiabilities + bs.totalEquity, total: true });
    }
    if (cash) {
      out.push({ kind: 'stmt', id: 'cf:open', statement: 'Cash Flow', section: 'Cash', accountCode: '', accountName: 'Opening cash', amount: cash.openingCash, total: true });
      add('Cash Flow', 'Operating activities', cash.operating, cash.netOperating);
      add('Cash Flow', 'Investing activities', cash.investing, cash.netInvesting);
      add('Cash Flow', 'Financing activities', cash.financing, cash.netFinancing);
      out.push({ kind: 'stmt', id: 'cf:net', statement: 'Cash Flow', section: 'Cash', accountCode: '', accountName: 'Net change', amount: cash.netChange, total: true });
      out.push({ kind: 'stmt', id: 'cf:close', statement: 'Cash Flow', section: 'Cash', accountCode: '', accountName: 'Closing cash', amount: cash.closingCash, total: true });
    }
    for (const p of periods) out.push({ kind: 'period', ...p });
    for (const r of fx) out.push({ kind: 'fx', ...r });
    for (const c of ccs) out.push({ kind: 'cc', ...c });
    return out;
  }, [tb, pnl, bs, cash, periods, fx, ccs]);

  const config = useMemo<PageConfig<Row>>(() => {
    const statusOf = (r: Row): string => {
      if (r.kind === 'tb') return r.debit || r.credit ? (r.debit >= r.credit ? 'Debit' : 'Credit') : 'Nil';
      if (r.kind === 'stmt') return r.total ? 'Total' : r.statement === 'Balance Sheet' ? 'Balance' : 'Movement';
      if (r.kind === 'period') return r.status;
      if (r.kind === 'fx') return 'Rate';
      return r.status;
    };
    const refOf = (r: Row): string => r.kind === 'tb' || r.kind === 'stmt' ? r.accountCode || '—' : r.kind === 'period' ? r.periodType : r.kind === 'fx' ? `${r.baseCurrency}/${r.quoteCurrency}` : r.code;
    const nameOf = (r: Row): string => r.kind === 'tb' || r.kind === 'stmt' ? r.accountName : r.kind === 'period' ? r.name : r.kind === 'fx' ? `${r.baseCurrency} to ${r.quoteCurrency}` : r.name;
    const checked = (p: Period, task: string) => p.checklist?.find(c => c.task === task);
    const evidenceText = (p: Period, task: string) => {
      const e = p.evidence;
      if (!e) return '';
      return ({
        bank: `${e.bank} unmatched statement lines through period end`,
        invoices: `${e.supplierInvoices} open supplier invoices · ${e.customerInvoices} open customer invoices through period end`,
        assets: `${e.depreciationDrafts} draft runs · ${e.depreciationPosted} posted runs in this period`,
        journals: `${e.journalDrafts} draft journals in this period`,
      } as Record<string, string>)[task] || '';
    };
    const blockers = (p: Period) => {
      const out: string[] = [];
      const done = closeChecklist.filter(t => checked(p, t.id)).length;
      if (done !== closeChecklist.length) out.push(`${closeChecklist.length - done} checklist item${closeChecklist.length - done === 1 ? '' : 's'} not done`);
      if (p.evidence?.bank) out.push(`${p.evidence.bank} unmatched bank lines`);
      if (p.evidence?.depreciationDrafts) out.push(`${p.evidence.depreciationDrafts} draft depreciation runs`);
      if (p.evidence?.journalDrafts) out.push(`${p.evidence.journalDrafts} draft journals`);
      return out;
    };
    const periodsPost = (body: object) => apiJson<{ netProfit?: number; error?: string }>('/api/finance/periods', { method: 'POST', body: JSON.stringify(body) });
    const dates = `${from} to ${to}`;

    return {
      title: 'Reports & Statements',
      purpose: `Finance · Trial balance, statements and period close · ${dates}`,
      crumb: 'Reports & Statements',
      home: { label: 'Finance', href: '/finance' },
      icon: 'chart',
      idOf: r => `${r.kind}:${r.id}`,
      refOf,
      detailTitle: r => r.kind === 'stmt' ? `${r.statement} · ${r.accountName}` : `${refOf(r)} · ${nameOf(r)}`,
      statusOf,
      statusTone: TONE,
      searchText: r => JSON.stringify(r),
      emptyText: loaded ? 'Chart of accounts is empty' : 'Loading statements…',
      listTitle: 'Accounts and statements',
      listSub: 'All is the trial balance of every posted journal. The statements use the dates in Reporting dates.',
      allMatch: r => r.kind === 'tb',
      start: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'periods' ? { tab: 'Period close' } : undefined,
      columns: [
        { key: 'ref', label: 'Code / type', kind: 'ref', value: refOf },
        { key: 'name', label: 'Account / name', value: nameOf },
        { key: 'sec', label: 'Section / details', value: r => r.kind === 'tb' ? r.type : r.kind === 'stmt' ? `${r.statement} · ${r.section}` : r.kind === 'period' ? `${r.startDate} to ${r.endDate}` : r.kind === 'fx' ? `${r.rateDate} · ${r.source || '—'}` : `${r.department || '—'} · ${r.manager || '—'}` },
        { key: 'dr', label: 'Debit', kind: 'money', value: r => r.kind === 'tb' && r.debit ? money(r.debit) : '' },
        { key: 'cr', label: 'Credit', kind: 'money', value: r => r.kind === 'tb' && r.credit ? money(r.credit) : '' },
        { key: 'amt', label: 'Amount / rate', kind: 'money', value: r => r.kind === 'stmt' ? money(r.amount) : r.kind === 'fx' ? String(r.rate) : r.kind === 'period' ? `${(r.checklist?.length ?? 0)}/${closeChecklist.length} checked` : '' },
        { key: 'status', label: 'Status', kind: 'status', value: statusOf, tone: r => TONE[statusOf(r)] ?? 'nu' },
      ],
      kpis: () => [
        { label: 'Trial balance', value: tb ? (tb.balanced ? 'Balanced' : 'Out of balance') : '—', note: tb ? `Debits ${money(tb.totalDebit)} · credits ${money(tb.totalCredit)}` : 'Not loaded', tone: tb ? (tb.balanced ? 'ok' : 'cr') : 'nu', icon: 'scale', tab: 'All' },
        { label: 'Net profit', value: pnl ? money(pnl.netProfit) : '—', note: pnl ? `Revenue ${money(pnl.totalRevenue)} · expenses ${money(pnl.totalExpenses)}` : 'Not loaded', tone: pnl ? (pnl.netProfit >= 0 ? 'ok' : 'cr') : 'nu', icon: 'chart', tab: 'Profit & Loss' },
        { label: 'Balance sheet', value: bs ? (bs.balanced ? 'Balanced' : 'Out of balance') : '—', note: bs ? `Assets ${money(bs.totalAssets)} as of ${bs.asOf}` : 'Not loaded', tone: bs ? (bs.balanced ? 'ok' : 'cr') : 'nu', icon: 'layers', tab: 'Balance Sheet' },
        { label: 'Closing cash', value: cash ? money(cash.closingCash) : '—', note: cash ? (cash.balanced ? `Net change ${money(cash.netChange)} · ties out` : 'Does not tie out to the cash accounts') : 'Not loaded', tone: cash ? (cash.balanced ? 'ok' : 'cr') : 'nu', icon: 'wallet', tab: 'Cash Flow' },
      ],
      tabs: [
        { label: 'Profit & Loss', match: (r: Row) => r.kind === 'stmt' && r.statement === 'Profit & Loss' },
        { label: 'Balance Sheet', match: (r: Row) => r.kind === 'stmt' && r.statement === 'Balance Sheet' },
        { label: 'Cash Flow', match: (r: Row) => r.kind === 'stmt' && r.statement === 'Cash Flow' },
        { label: 'Period close', match: (r: Row) => r.kind === 'period' },
        { label: 'FX & cost centres', match: (r: Row) => r.kind === 'fx' || r.kind === 'cc' },
      ],
      chips: [
        { label: 'Account type', of: r => r.kind === 'tb' ? r.type : '' },
        { label: 'Section', of: r => r.kind === 'stmt' ? r.section : '' },
      ],
      onRefresh: () => reload(),
      note: error ? `Some figures could not be loaded: ${error}` : undefined,
      panels: () => {
        const items = pnl ? [
          { label: 'Revenue', value: Math.round(pnl.totalRevenue), tone: 'ok' as Tone },
          { label: 'Expenses', value: Math.round(pnl.totalExpenses), tone: 'at' as Tone },
        ] : [{ label: 'Profit and loss not loaded', value: 0 }];
        return <BarsPanel title="Revenue and expenses" sub={`AED, ${dates}`} icon="chart" items={items} />;
      },
      flowFor: r => r.kind === 'period' ? ['Open', 'Closed'] : undefined,
      rowNotes: r => {
        if (r.kind === 'period' && r.status === 'Open') {
          const b = blockers(r);
          return [b.length ? { text: `Before closing: ${b.join(' · ')}.`, tone: 'at' } : { text: 'Checklist complete and no blocking records. Ready to close.', tone: 'ok' }];
        }
        if (r.kind === 'period' && r.status === 'Closed') return [{ text: `Closed by ${r.closedBy || '—'}${r.closedAt ? ` on ${r.closedAt.slice(0, 10)}` : ''}. Posting into these dates is locked.`, tone: 'nu' }];
        if (r.kind === 'stmt' && r.statement === 'Balance Sheet' && bs && !bs.balanced) return [{ text: 'The balance sheet is out of balance.', tone: 'cr' }];
        if (r.kind === 'stmt' && r.statement === 'Cash Flow' && cash && !cash.balanced) return [{ text: 'The cash flow does not tie out to the cash accounts.', tone: 'cr' }];
        return [];
      },
      actions: [
        {
          label: 'Checklist', tone: 'primary', show: r => r.kind === 'period',
          title: 'Month-end close checklist',
          intro: 'Counts reflect current ERP records. Unmatched bank lines and draft postings must be resolved before closing. Confirm statement coverage and depreciation separately.',
          fields: r => r.kind !== 'period' ? [] : closeChecklist.map(t => {
            const c = checked(r, t.id);
            const ev = evidenceText(r, t.id);
            return {
              name: t.id, label: t.label, kind: 'select' as const, wide: true, options: [DONE, NOT_DONE], value: c ? DONE : NOT_DONE,
              hint: [ev, c ? `Checked by ${c.checkedBy}` : ''].filter(Boolean).join(' · ') || undefined,
            };
          }),
          submit: 'Save checklist',
          run: async (r, v) => {
            if (r.kind !== 'period') return;
            if (!canClose || r.status !== 'Open') throw new Error(r.status !== 'Open' ? 'This period is not open, so its checklist cannot change.' : 'Only finance managers can update the close checklist.');
            let changes = 0;
            for (const t of closeChecklist) {
              const want = v[t.id] === DONE;
              if (want !== !!checked(r, t.id)) { await periodsPost({ action: 'check', periodId: r.id, task: t.id, checked: want }); changes++; }
            }
            await loadPeriods();
            return changes ? 'Checklist saved' : 'No changes';
          },
        },
        {
          label: 'Close period', tone: 'primary', show: r => canClose && r.kind === 'period' && r.status === 'Open',
          fields: [],
          run: async r => {
            if (r.kind !== 'period') return;
            const b = blockers(r);
            if (b.length) throw new Error(`Not ready to close: ${b.join(' · ')}.`);
            if (typeof window !== 'undefined' && !window.confirm(`Close ${r.name}? Posting into ${r.startDate} to ${r.endDate} will be locked.`)) return;
            const res = await periodsPost({ action: 'close', periodId: r.id });
            if (res.error) throw new Error(res.error);
            await loadPeriods();
            return res.netProfit === undefined ? 'Period locked for posting' : `Period closed. Net profit ${money(res.netProfit)}`;
          },
        },
        {
          label: 'Reopen', tone: 'secondary', show: r => canClose && r.kind === 'period' && r.status === 'Closed',
          fields: [],
          run: async r => {
            if (r.kind !== 'period') return;
            if (typeof window !== 'undefined' && !window.confirm('Reopen this period for posting and reset its checklist?')) return;
            await periodsPost({ action: 'reopen', periodId: r.id });
            await loadPeriods();
            return 'Period reopened';
          },
        },
      ],
      toolActions: [
        {
          label: 'Reporting dates', icon: 'cal',
          title: 'Reporting dates',
          intro: 'Profit and loss and cash flow use the range. The balance sheet is as of the end date. The trial balance always covers every posted journal.',
          fields: () => [
            { name: 'from', label: 'From', kind: 'date', required: true, value: from },
            { name: 'to', label: 'To', kind: 'date', required: true, value: to },
          ],
          submit: 'Load statements',
          run: async v => {
            if (!v.from || !v.to || v.to < v.from) throw new Error('The end date cannot be before the start date.');
            setFrom(v.from); setTo(v.to);
            await loadStatements(v.from, v.to);
            return `Statements loaded for ${v.from} to ${v.to}`;
          },
        },
        {
          label: 'New period', icon: 'plus', show: canClose,
          title: 'New fiscal period',
          fields: () => [
            { name: 'name', label: 'Name', kind: 'text', required: true, hint: 'For example FY2026 Q1' },
            { name: 'periodType', label: 'Type', kind: 'select', options: ['Month', 'Quarter', 'Year'], value: 'Month' },
            { name: 'startDate', label: 'Start', kind: 'date', required: true, value: today() },
            { name: 'endDate', label: 'End', kind: 'date', required: true, value: today() },
          ],
          submit: 'Save',
          run: async v => {
            if (!v.name || !v.startDate || !v.endDate || v.endDate < v.startDate) throw new Error('Enter a period name and dates. End date cannot be before start date.');
            await periodsPost({ action: 'create', name: v.name, periodType: v.periodType || 'Month', startDate: v.startDate, endDate: v.endDate });
            await loadPeriods();
            return 'Period created';
          },
        },
        {
          label: 'Add rate', icon: 'coins',
          title: 'Add exchange rate',
          fields: () => [
            { name: 'baseCurrency', label: 'Base', kind: 'text', required: true, value: 'AED' },
            { name: 'quoteCurrency', label: 'Quote', kind: 'text', required: true, value: 'USD' },
            { name: 'rate', label: 'Rate', kind: 'number', required: true },
            { name: 'rateDate', label: 'Date', kind: 'date', value: today() },
          ],
          submit: 'Save',
          run: async v => {
            const body = { baseCurrency: (v.baseCurrency || '').trim().toUpperCase(), quoteCurrency: (v.quoteCurrency || '').trim().toUpperCase(), rate: Number(v.rate), rateDate: v.rateDate || today() };
            if (!body.baseCurrency || !body.quoteCurrency || !Number.isFinite(body.rate) || body.rate <= 0 || body.baseCurrency === body.quoteCurrency) throw new Error('Select two different currencies and enter a positive exchange rate.');
            await apiJson('/api/finance/fx', { method: 'POST', body: JSON.stringify(body) });
            await loadSettings();
            return 'Rate saved';
          },
        },
        {
          label: 'Add cost centre', icon: 'tag',
          title: 'New cost centre',
          fields: () => [
            { name: 'name', label: 'Name', kind: 'text', required: true },
            { name: 'department', label: 'Department', kind: 'text' },
            { name: 'manager', label: 'Manager', kind: 'text' },
          ],
          submit: 'Save',
          run: async v => {
            if (!(v.name || '').trim()) throw new Error('Cost center name is required');
            await apiJson('/api/finance/cost-centers', { method: 'POST', body: JSON.stringify({ name: v.name, department: v.department || '', manager: v.manager || '' }) });
            await loadSettings();
            return 'Cost center created';
          },
        },
      ],
      history: r => r.kind === 'period' ? (r.checklist || []).map(c => ({ title: `Checked: ${closeChecklist.find(t => t.id === c.task)?.label || c.task}`, meta: `${c.checkedBy} · ${(c.checkedAt || '').slice(0, 10)}` })) : [],
      more: r => {
        if (r.kind === 'tb') return [['Code', r.accountCode], ['Account', r.accountName], ['Type', r.type], ['Debit', money(r.debit)], ['Credit', money(r.credit)], ['Balance', money(r.balance)]];
        if (r.kind === 'stmt') return [['Statement', r.statement], ['Section', r.section], ['Code', r.accountCode || '—'], ['Account', r.accountName], ['Amount', money(r.amount)], ['Dates', r.statement === 'Balance Sheet' ? `As of ${bs?.asOf || to}` : dates]];
        if (r.kind === 'period') return [
          ['Type', r.periodType], ['Dates', `${r.startDate} to ${r.endDate}`], ['Status', r.status], ['Closed by', r.closedBy || '—'], ['Closed at', r.closedAt || '—'], ['Closing journal', r.journalEntryId || '—'],
          ...closeChecklist.map(t => { const c = checked(r, t.id); const ev = evidenceText(r, t.id); return [t.label, `${c ? `Done · ${c.checkedBy}` : 'Not done'}${ev ? ` · ${ev}` : ''}`] as [string, string]; }),
        ];
        if (r.kind === 'fx') return [['Pair', `${r.baseCurrency}/${r.quoteCurrency}`], ['Rate', String(r.rate)], ['Date', r.rateDate], ['Source', r.source || '—']];
        return [['Code', r.code], ['Name', r.name], ['Department', r.department || '—'], ['Manager', r.manager || '—'], ['Status', r.status]];
      },
    };
  }, [bs, canClose, cash, error, from, loadPeriods, loadSettings, loadStatements, loaded, pnl, reload, tb, to]);

  return (
    <ProtoV2 label="Finance Reports and Statements">
      <PageV2 config={config} rows={rows} loading={!loaded} />
    </ProtoV2>
  );
}

