'use client';

/**
 * Financial Statements — Trial Balance, P&L, Balance Sheet, Cash Flow,
 * Fiscal Period close, plus FX rates and cost centers administration.
 * Response shapes match lib/accounting.ts compute* functions.
 */
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { closeChecklist } from '@/lib/finance-close';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { apiJson } from '@/lib/api-client';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar from '@/components/ui/PageActionBar';

const fc = (n: number) => (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear()}-01-01`;

type Tab = 'tb' | 'pnl' | 'bs' | 'cashflow' | 'periods' | 'settings';

interface TBRow { accountId: string; accountCode: string; accountName: string; type: string; debit: number; credit: number; balance: number }
interface TBResponse { rows: TBRow[]; totalDebit: number; totalCredit: number; balanced: boolean }
interface PnLRow { accountCode: string; accountName: string; type: string; amount: number }
interface PnLResponse { periodStart: string; periodEnd: string; revenue: PnLRow[]; expenses: PnLRow[]; totalRevenue: number; totalExpenses: number; netProfit: number; currency: string }
interface BSRow { accountCode: string; accountName: string; amount: number }
interface BSSection { title: string; rows: BSRow[]; total: number }
interface BSResponse { asOf: string; assets: BSSection; liabilities: BSSection; equity: BSSection; totalAssets: number; totalLiabilities: number; totalEquity: number; balanced: boolean }
interface CashLine { accountId: string; accountCode: string; accountName: string; amount: number }
interface CashFlow {
  periodStart: string; periodEnd: string; operating: CashLine[]; investing: CashLine[]; financing: CashLine[];
  netOperating: number; netInvesting: number; netFinancing: number; netChange: number;
  openingCash: number; closingCash: number; balanced: boolean;
}
interface CloseEvidence { bank: number; supplierInvoices: number; customerInvoices: number; depreciationDrafts: number; depreciationPosted: number; journalDrafts: number; vat?: number }
interface Period { evidence?: CloseEvidence; id: string; name: string; periodType: string; startDate: string; endDate: string; status: string; closedAt: string; closedBy: string; journalEntryId: string; checklist?: { task: string; checkedBy: string; checkedAt: string }[] }
interface FXRate { id: string; baseCurrency: string; quoteCurrency: string; rate: number; rateDate: string; source: string }
interface CostCenter { id: string; code: string; name: string; department: string; manager: string; status: string }

const badge = (s: string) => {
  const m: Record<string, string> = { Open: 'badge-green', Closed: 'badge-gray', Closing: 'badge-gold', Active: 'badge-green' };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

function StmtTable({ title, rows, total }: { title: string; rows: BSRow[]; total: number }) {
  return (
    <div className="table-wrap" style={{ marginBottom: 14 }}>
      <div className="table-header"><div className="table-title">{title}</div></div>
      <table>
        <thead><tr><th>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.accountCode}><td>{r.accountCode}</td><td>{r.accountName}</td><td style={{ textAlign: 'right' }}>{fc(r.amount)}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={3} style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)' }}>No balances</td></tr>}
        </tbody>
        <tfoot><tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}><td colSpan={2}>Total</td><td style={{ textAlign: 'right' }}>{fc(total)}</td></tr></tfoot>
      </table>
    </div>
  );
}

export default function FinancialStatements() {
  const { currentUser } = useERP();
  const canClose = canProcessPurchase(currentUser);
  const [tab, setTab] = useState<Tab>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'periods' ? 'periods' : 'tb');
  const [reviewPeriodId, setReviewPeriodId] = useState('');
  const [tb, setTb] = useState<TBResponse | null>(null);
  const [pnl, setPnl] = useState<PnLResponse | null>(null);
  const [bs, setBs] = useState<BSResponse | null>(null);
  const [cash, setCash] = useState<CashFlow | null>(null);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [fx, setFx] = useState<FXRate[]>([]);
  const [ccs, setCcs] = useState<CostCenter[]>([]);
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(today());
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [periodForm, setPeriodForm] = useState<{ name: string; periodType: string; startDate: string; endDate: string } | null>(null);
  const [fxForm, setFxForm] = useState<{ baseCurrency: string; quoteCurrency: string; rate: number; rateDate: string } | null>(null);
  const [ccForm, setCcForm] = useState<{ name: string; department: string; manager: string } | null>(null);

  const loadPeriods = useCallback(async () => {
    try { setPeriods(await apiJson<Period[]>('/api/finance/periods')); } catch { /* ignore */ }
  }, []);
  const loadSettings = useCallback(async () => {
    try {
      const [f, c] = await Promise.all([
        apiJson<FXRate[]>('/api/finance/fx'),
        apiJson<CostCenter[]>('/api/finance/cost-centers'),
      ]);
      setFx(f || []); setCcs(c || []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { loadPeriods(); loadSettings(); }, [loadPeriods, loadSettings]);

  async function loadTb() {
    setBusy(true);
    try { setTb(await apiJson('/api/accounting?action=trial-balance')); setMsg(''); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function loadPnl() {
    setBusy(true);
    try { setPnl(await apiJson(`/api/accounting?action=pnl&from=${from}&to=${to}`)); setMsg(''); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function loadBs() {
    setBusy(true);
    try { setBs(await apiJson(`/api/accounting?action=balance-sheet&asOf=${to}`)); setMsg(''); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function loadCash() {
    setBusy(true);
    try { setCash(await apiJson(`/api/finance/cash-flow?from=${from}&to=${to}`)); setMsg(''); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function closePeriod(periodId: string) {
    setBusy(true);
    try {
      const res = await apiJson<{ netProfit?: number; error?: string }>('/api/finance/periods', {
        method: 'POST', body: JSON.stringify({ action: 'close', periodId }),
      });
      if (res.error) setMsg(res.error);
      else { setMsg(res.netProfit === undefined ? 'Period locked for posting' : `Period closed — net profit ${fc(res.netProfit)}`); loadPeriods(); }
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveCheck(periodId: string, task: string, checked: boolean) {
    setBusy(true);
    setMsg('');
    try {
      await apiJson('/api/finance/periods', { method: 'POST', body: JSON.stringify({ action: 'check', periodId, task, checked }) });
      await loadPeriods();
    } catch (error) { setMsg((error as Error).message); }
    finally { setBusy(false); }
  }
  const reviewPeriod = periods.find(period => period.id === reviewPeriodId);

  async function reopenPeriod(periodId: string) {
    setBusy(true);
    try {
      await apiJson('/api/finance/periods', { method: 'POST', body: JSON.stringify({ action: 'reopen', periodId }) });
      setMsg('Period reopened'); loadPeriods();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function createPeriod() {
    if (!periodForm?.name || !periodForm.startDate || !periodForm.endDate || periodForm.endDate < periodForm.startDate) return setMsg('Enter a period name and dates. End date cannot be before start date.');
    setBusy(true);
    try {
      await apiJson('/api/finance/periods', { method: 'POST', body: JSON.stringify({ action: 'create', ...periodForm }) });
      setMsg('Period created'); setPeriodForm(null); loadPeriods();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveFx() {
    if (!fxForm?.baseCurrency || !fxForm?.quoteCurrency || !Number.isFinite(fxForm.rate) || fxForm.rate <= 0 || fxForm.baseCurrency === fxForm.quoteCurrency) return setMsg('Select two different currencies and enter a positive exchange rate.');
    setBusy(true);
    try {
      await apiJson('/api/finance/fx', { method: 'POST', body: JSON.stringify(fxForm) });
      setMsg('Rate saved'); setFxForm(null); loadSettings();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveCc() {
    if (!ccForm?.name) return setMsg('Cost center name is required');
    setBusy(true);
    try {
      await apiJson('/api/finance/cost-centers', { method: 'POST', body: JSON.stringify(ccForm) });
      setMsg('Cost center created'); setCcForm(null); loadSettings();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'tb', label: 'Trial Balance' },
    { id: 'pnl', label: 'Profit & Loss' },
    { id: 'bs', label: 'Balance Sheet' },
    { id: 'cashflow', label: 'Cash Flow' },
    { id: 'periods', label: 'Period Close' },
    { id: 'settings', label: 'FX & Cost Centers' },
  ];

  function switchTab(id: Tab) {
    setTab(id);
    if (id === 'tb' && !tb) loadTb();
    if (id === 'pnl' && !pnl) loadPnl();
    if (id === 'bs' && !bs) loadBs();
    if (id === 'cashflow' && !cash) loadCash();
  }

  useFinanceReport(() => {
    if (tab === 'tb') return tb ? financeReport('Trial Balance', [
      ...tb.rows, { accountCode: '', accountName: 'Total', type: '', debit: tb.totalDebit, credit: tb.totalCredit,
        balance: tb.totalDebit - tb.totalCredit },
    ], [
      ['Code', 'accountCode'], ['Account', 'accountName'], ['Type', 'type'],
      ['Debit', 'debit'], ['Credit', 'credit'], ['Balance', 'balance'],
    ]) : null;
    if (tab === 'periods') return financeReport('Fiscal Periods', periods, [
      ['Period', 'name'], ['Type', 'periodType'], ['Start', 'startDate'], ['End', 'endDate'],
      ['Status', 'status'], ['Closed By', 'closedBy'], ['Closed At', 'closedAt'],
    ]);
    if (tab === 'settings') return financeReport('Finance Settings', [
      ...fx.map(row => ({ type: 'Exchange Rate', code: row.baseCurrency + '/' + row.quoteCurrency, detail: row.source, rate: row.rate, date: row.rateDate })),
      ...ccs.map(row => ({ type: 'Cost Center', code: row.code, detail: row.name + ' · ' + row.department, rate: null, date: row.status })),
    ], [['Type', 'type'], ['Code', 'code'], ['Details', 'detail'], ['Rate', 'rate'], ['Date / Status', 'date']]);
    const statementRows = (
      groups: { label: string; rows: { accountCode: string; accountName: string; amount: number }[]; total: number }[],
      totals: { accountName: string; amount: number }[] = [],
    ) => [
      ...groups.flatMap(group => [
        ...group.rows.map(row => ({ ...row, group: group.label })),
        { group: group.label, accountCode: '', accountName: 'Total ' + group.label, amount: group.total },
      ]),
      ...totals.map(row => ({ ...row, group: 'Summary', accountCode: '' })),
    ];
    const columns = [['Section', 'group'], ['Code', 'accountCode'], ['Account', 'accountName'], ['Amount', 'amount']] as const;
    if (tab === 'pnl' && pnl) return financeReport('Profit and Loss ' + pnl.periodStart + ' to ' + pnl.periodEnd, statementRows([
      { label: 'Revenue', rows: pnl.revenue, total: pnl.totalRevenue },
      { label: 'Expenses', rows: pnl.expenses, total: pnl.totalExpenses },
    ], [{ accountName: 'Net Profit', amount: pnl.netProfit }]), columns);
    if (tab === 'bs' && bs) return financeReport('Balance Sheet ' + bs.asOf, statementRows([
      { label: 'Assets', ...bs.assets }, { label: 'Liabilities', ...bs.liabilities }, { label: 'Equity', ...bs.equity },
    ]), columns);
    if (tab === 'cashflow' && cash) return financeReport('Cash Flow ' + cash.periodStart + ' to ' + cash.periodEnd, statementRows([
      { label: 'Operating', rows: cash.operating, total: cash.netOperating },
      { label: 'Investing', rows: cash.investing, total: cash.netInvesting },
      { label: 'Financing', rows: cash.financing, total: cash.netFinancing },
    ], [{ accountName: 'Opening Cash', amount: cash.openingCash }, { accountName: 'Net Change', amount: cash.netChange },
      { accountName: 'Closing Cash', amount: cash.closingCash }]), columns);
    return null;
  });

  const loadActive = () => {
    if (tab === 'tb') loadTb();
    else if (tab === 'pnl') loadPnl();
    else if (tab === 'bs') loadBs();
    else if (tab === 'cashflow') loadCash();
  };
  const activeReport = tab === 'tb' ? 'Trial Balance'
    : tab === 'pnl' ? 'Profit & Loss'
      : tab === 'bs' ? 'Balance Sheet'
        : tab === 'cashflow' ? 'Cash Flow Statement' : '';
  const reportLoaded = tab === 'tb' ? Boolean(tb) : tab === 'pnl' ? Boolean(pnl) : tab === 'bs' ? Boolean(bs) : tab === 'cashflow' ? Boolean(cash) : true;

  return (
    <div>
      <PageActionBar title="Financial Statements">
        <div className="pa-dates">
          <input type="date" className="form-input" style={{ width: 140 }} value={from} onChange={e => setFrom(e.target.value)} aria-label="Report start date" />
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <input type="date" className="form-input" style={{ width: 140 }} value={to} onChange={e => setTo(e.target.value)} aria-label="Report end date" />
        </div>
        {activeReport && <button className="btn-primary btn-sm" disabled={busy} onClick={loadActive}>{reportLoaded ? 'Refresh' : `Load ${activeReport}`}</button>}
        {tab === 'periods' && canClose && <button className="btn-primary btn-sm" onClick={() => setPeriodForm({ name: '', periodType: 'Month', startDate: today(), endDate: today() })}>+ New Period</button>}
        {tab === 'settings' && <button className="btn-primary btn-sm" onClick={() => setFxForm({ baseCurrency: 'AED', quoteCurrency: 'USD', rate: 0, rateDate: today() })}>+ Add Rate</button>}
        {tab === 'settings' && <button className="btn-outline btn-sm" onClick={() => setCcForm({ name: '', department: '', manager: '' })}>+ Add Cost Center</button>}
      </PageActionBar>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 10, fontSize: 14 }}>{msg}</div>}

      <ModuleSubNav label="Statement screens" tabs={tabs} active={tab}
        onSelect={id => switchTab(id as Tab)} />

      {tab === 'tb' && (
        tb ? (
          <>
            <div className="table-wrap">
              <div className="table-header"><div className="table-title">Trial Balance</div></div>
              <table>
                <thead><tr><th>Code</th><th>Account</th><th>Type</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th></tr></thead>
                <tbody>
                  {tb.rows.map(r => (
                    <tr key={r.accountId}>
                      <td>{r.accountCode}</td><td>{r.accountName}</td><td>{r.type}</td>
                      <td style={{ textAlign: 'right' }}>{r.debit ? fc(r.debit) : ''}</td>
                      <td style={{ textAlign: 'right' }}>{r.credit ? fc(r.credit) : ''}</td>
                    </tr>
                  ))}
                  {!tb.rows.length && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Chart of accounts is empty</td></tr>}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}>
                    <td colSpan={3}>Totals</td>
                    <td style={{ textAlign: 'right' }}>{fc(tb.totalDebit)}</td>
                    <td style={{ textAlign: 'right' }}>{fc(tb.totalCredit)}</td>
                  </tr>
                </tfoot>
              </table>
              <div style={{ padding: '8px 12px', fontSize: 14, color: tb.balanced ? 'var(--good)' : 'var(--bad)' }}>
                {tb.balanced ? 'Balanced ✓' : 'OUT OF BALANCE'}
              </div>
            </div>
          </>
        ) : (
          <div className="empty-state"><div className="empty-title">No trial balance loaded</div><div className="fin-sub">Use Load Trial Balance above for the selected period.</div></div>
        )
      )}

      {tab === 'pnl' && (pnl ? (
        <>
          <StmtTable title="Revenue" rows={pnl.revenue.map(r => ({ accountCode: r.accountCode, accountName: r.accountName, amount: r.amount }))} total={pnl.totalRevenue} />
          <StmtTable title="Expenses" rows={pnl.expenses.map(r => ({ accountCode: r.accountCode, accountName: r.accountName, amount: r.amount }))} total={pnl.totalExpenses} />
          <div className="stat-tile" style={{ maxWidth: 320, marginLeft: 'auto' }}>
            <div className="stat-lbl">Net Profit</div>
            <div className="stat-val" style={{ color: pnl.netProfit >= 0 ? 'var(--good, #1F6E43)' : 'var(--bad, #A32A22)' }}>{fc(pnl.netProfit)}</div>
          </div>
        </>
      ) : <div className="empty-state"><div className="empty-title">No profit and loss loaded</div><div className="fin-sub">Use Load Profit & Loss above for the selected period.</div></div>)}

      {tab === 'bs' && (bs ? (
        <>
          <StmtTable title="Assets" rows={bs.assets.rows} total={bs.totalAssets} />
          <StmtTable title="Liabilities" rows={bs.liabilities.rows} total={bs.totalLiabilities} />
          <StmtTable title="Equity" rows={bs.equity.rows} total={bs.totalEquity} />
          <div className="stat-tile" style={{ maxWidth: 380, marginLeft: 'auto' }}>
            <div className="stat-lbl">Liabilities + Equity</div>
            <div className="stat-val">{fc(bs.totalLiabilities + bs.totalEquity)}</div>
            <div className="stat-trend">{bs.balanced ? 'Balanced ✓' : 'OUT OF BALANCE'}</div>
          </div>
        </>
      ) : <div className="empty-state"><div className="empty-title">No balance sheet loaded</div><div className="fin-sub">Use Load Balance Sheet above for the selected period.</div></div>)}

      {tab === 'cashflow' && (cash ? (
        <>
          <div className="stat-grid-4" style={{ marginBottom: 14 }}>
            <div className="stat-tile"><div className="stat-lbl">Opening Cash</div><div className="stat-val">{fc(cash.openingCash)}</div></div>
            <div className="stat-tile"><div className="stat-lbl">Net Change</div><div className="stat-val">{fc(cash.netChange)}</div></div>
            <div className="stat-tile"><div className="stat-lbl">Closing Cash</div><div className="stat-val">{fc(cash.closingCash)}</div></div>
            <div className="stat-tile"><div className="stat-lbl">Ties Out</div><div className="stat-val" style={{ color: cash.balanced ? 'var(--good, #1F6E43)' : 'var(--bad, #A32A22)' }}>{cash.balanced ? '✓' : '✗'}</div></div>
          </div>
          <StmtTable title="Operating Activities" rows={cash.operating.map(l => ({ accountCode: l.accountCode, accountName: l.accountName, amount: l.amount }))} total={cash.netOperating} />
          <StmtTable title="Investing Activities" rows={cash.investing.map(l => ({ accountCode: l.accountCode, accountName: l.accountName, amount: l.amount }))} total={cash.netInvesting} />
          <StmtTable title="Financing Activities" rows={cash.financing.map(l => ({ accountCode: l.accountCode, accountName: l.accountName, amount: l.amount }))} total={cash.netFinancing} />
        </>
      ) : <div className="empty-state"><div className="empty-title">No cash flow statement loaded</div><div className="fin-sub">Use Load Cash Flow Statement above for the selected period.</div></div>)}

      {tab === 'periods' && (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Type</th><th>Start</th><th>End</th><th>Status</th><th>Closed By</th><th>Actions</th></tr></thead>
              <tbody>
                {periods.map(p => (
                  <tr key={p.id}>
                    <td>{p.name}</td><td>{p.periodType}</td><td>{p.startDate}</td><td>{p.endDate}</td><td>{badge(p.status)}</td><td>{p.closedBy || '—'}</td>
                    <td style={{ display: 'flex', gap: 4 }}>
                      <button className="btn-xs btn-ghost" onClick={() => setReviewPeriodId(p.id)}>
                        Checklist ({p.checklist?.length ?? 0}/{closeChecklist.length})
                      </button>
                      {canClose && p.status === 'Open' && <button className="btn-xs btn-ghost" disabled={busy || p.checklist?.length !== closeChecklist.length || !!(p.evidence?.bank || p.evidence?.depreciationDrafts || p.evidence?.journalDrafts)} onClick={() => closePeriod(p.id)}>Close</button>}
                      {canClose && p.status === 'Closed' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => { if (confirm('Reopen this period for posting and reset its checklist?')) void reopenPeriod(p.id); }}>Reopen</button>}
                    </td>
                  </tr>
                ))}
                {!periods.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No fiscal periods yet — create one to enable period close</td></tr>}
              </tbody>
            </table>
          </div>
          {reviewPeriod && <section className="card" aria-label="Month-end close checklist" style={{ marginTop: 12, padding: 16 }}>
            <h3>{reviewPeriod.name} checklist</h3>
            {reviewPeriod.evidence && <p>Counts reflect current ERP records. Unmatched bank lines and draft postings must be resolved before closing. Confirm statement coverage and depreciation separately.</p>}
            <button type="button" className="btn-xs btn-ghost" onClick={() => void loadPeriods()}>Refresh checks</button>
            {closeChecklist.map(task => {
              const checked = reviewPeriod.checklist?.find(item => item.task === task.id);
              const evidence = reviewPeriod.evidence;
              const details = evidence && {
                bank: evidence.bank + ' unmatched statement lines through period end',
                invoices: evidence.supplierInvoices + ' open supplier invoices · ' + evidence.customerInvoices + ' open customer invoices through period end',
                assets: evidence.depreciationDrafts + ' draft runs · ' + evidence.depreciationPosted + ' posted runs in this period',
                vat: (evidence.vat ?? 0) + ' VAT entries to review in this period',
                journals: evidence.journalDrafts + ' draft journals in this period',
              }[task.id];
              return <div key={task.id} style={{ marginBlock: 8 }}>
                <label>
                  <input type="checkbox" checked={!!checked} disabled={!canClose || busy || reviewPeriod.status !== 'Open'}
                    onChange={event => void saveCheck(reviewPeriod.id, task.id, event.target.checked)} />
                  {' '}{task.label}{checked && <small> · {checked.checkedBy}</small>}
                </label>
                {details && <div><small>{details}</small></div>}
              </div>;
            })}
          </section>}
        </>
      )}

      {tab === 'settings' && (
        <>
          <div className="card-header" style={{ marginTop: 4 }}>
            <div className="card-title">Exchange Rates</div>
          </div>
          <div className="table-wrap" style={{ marginBottom: 20 }}>
            <table>
              <thead><tr><th>Base</th><th>Quote</th><th>Rate</th><th>Date</th><th>Source</th></tr></thead>
              <tbody>
                {fx.map(r => (
                  <tr key={r.id}><td>{r.baseCurrency}</td><td>{r.quoteCurrency}</td><td>{r.rate}</td><td>{r.rateDate}</td><td>{r.source}</td></tr>
                ))}
                {!fx.length && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)' }}>No exchange rates</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="card-header">
            <div className="card-title">Cost Centers</div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Manager</th><th>Status</th></tr></thead>
              <tbody>
                {ccs.map(c => (
                  <tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{c.department}</td><td>{c.manager}</td><td>{badge(c.status)}</td></tr>
                ))}
                {!ccs.length && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)' }}>No cost centers</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {periodForm && (
        <div className="modal-overlay" onClick={() => setPeriodForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Fiscal Period</div>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" placeholder="FY2026 Q1" value={periodForm.name} onChange={e => setPeriodForm({ ...periodForm, name: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Type</label>
              <select className="form-select" value={periodForm.periodType} onChange={e => setPeriodForm({ ...periodForm, periodType: e.target.value })}>
                <option>Month</option><option>Quarter</option><option>Year</option>
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Start *</label><input type="date" className="form-input" value={periodForm.startDate} onChange={e => setPeriodForm({ ...periodForm, startDate: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">End *</label><input type="date" className="form-input" value={periodForm.endDate} onChange={e => setPeriodForm({ ...periodForm, endDate: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setPeriodForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={createPeriod}>Create</button></div>
          </div>
        </div>
      )}

      {fxForm && (
        <div className="modal-overlay" onClick={() => setFxForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Add Exchange Rate</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Base *</label><input className="form-input" value={fxForm.baseCurrency} onChange={e => setFxForm({ ...fxForm, baseCurrency: e.target.value.toUpperCase() })} /></div>
              <div className="form-group"><label className="form-label">Quote *</label><input className="form-input" value={fxForm.quoteCurrency} onChange={e => setFxForm({ ...fxForm, quoteCurrency: e.target.value.toUpperCase() })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Rate *</label><input type="number" step="0.000001" className="form-input" value={fxForm.rate} onChange={e => setFxForm({ ...fxForm, rate: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Date</label><input type="date" className="form-input" value={fxForm.rateDate} onChange={e => setFxForm({ ...fxForm, rateDate: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setFxForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveFx}>Save</button></div>
          </div>
        </div>
      )}

      {ccForm && (
        <div className="modal-overlay" onClick={() => setCcForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Cost Center</div>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={ccForm.name} onChange={e => setCcForm({ ...ccForm, name: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Department</label><input className="form-input" value={ccForm.department} onChange={e => setCcForm({ ...ccForm, department: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Manager</label><input className="form-input" value={ccForm.manager} onChange={e => setCcForm({ ...ccForm, manager: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setCcForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveCc}>Save</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
