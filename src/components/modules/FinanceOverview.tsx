'use client';
import { Wallet, RefreshCw } from 'lucide-react';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { closeChecklist } from '@/lib/finance-close';
import type { FinanceBudget } from '@/types';
import { DashboardStat } from '@/components/ui/DashboardPrimitives';
import PageActionBar from '@/components/ui/PageActionBar';
import ViewExport from '@/components/ui/ViewExport';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';

type Invoice = { invoiceId: string; invoiceNo: string; dueDate: string; date: string; balance: number; currency: string; supplierName?: string; customerName?: string };
type Period = { name: string; status: string; periodType: string; startDate: string; endDate: string; checklist?: { task: string }[]; evidence?: { bank: number; depreciationDrafts: number; journalDrafts: number } };
type Source<T> = { data: T | null; failed: boolean };

const money = (amount: number, currency = 'AED') => currency + ' ' + amount.toLocaleString('en-AE', { maximumFractionDigits: 2 });

function useOverviewSource<T>(url: string, enabled: boolean): Source<T> {
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{const refresh=()=>setRefresh(n=>n+1);window.addEventListener('finance-records-changed',refresh);window.addEventListener('focus',refresh);const timer=setInterval(refresh,30000);return()=>{clearInterval(timer);window.removeEventListener('finance-records-changed',refresh);window.removeEventListener('focus',refresh)}},[]);
  const [source, setSource] = useState<Source<T>>({ data: null, failed: false });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    apiJson<T>(url).then(data => {
      if (active) setSource({ data, failed: false });
    }).catch(() => {
      if (active) setSource({ data: null, failed: true });
    });
    return () => { active = false; };
  }, [url, enabled, refresh]);
  return enabled ? source : { data: null, failed: false };
}

interface Props {
  year: number;
  years: number[];
  setYear: (year: number) => void;
  budgets: FinanceBudget[];
  canViewFinance: boolean;
  pending: number;
  readyToOrder: number;
  today: string;
  links: { budget: string; approvals: string; ordering: string; payables: string; receivables: string; close: string };
}

export default function FinanceOverview({ year, years, setYear, budgets, canViewFinance, pending, readyToOrder, today, links }: Props) {
  const ap = useOverviewSource<{ aging: Invoice[] }>('/api/ap/aging?asOf=' + today, canViewFinance);
  const ar = useOverviewSource<{ aging: Invoice[] }>('/api/ar/aging?asOf=' + today, canViewFinance);
  const periods = useOverviewSource<Period[]>('/api/finance/periods', canViewFinance);
  const awaitingInvoice = useOverviewSource<{ id: string }[]>('/api/finance/purchase-requests', canViewFinance);
  const overview=useOverviewSource<{budgets:FinanceBudget[];cashBalance:number;pettyCash:number;openLpos:number;openRequests:number;legacyRecords:number;assetBookValue:number;monthly:{month:number;expenses:number;revenue:number}[]}>('/api/finance/overview?year='+year,canViewFinance);
  const cutoff = new Date(today + 'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate() + 7);
  const dueThrough = cutoff.toISOString().slice(0, 10);
  const outstanding = (invoice: Invoice) => invoice.balance > 0 && !!invoice.dueDate && !!invoice.date && invoice.date <= today;
  const supplierBills = ap.data?.aging?.filter(invoice => outstanding(invoice) && invoice.dueDate <= dueThrough);
  const customerBills = ar.data?.aging?.filter(invoice => outstanding(invoice) && invoice.dueDate < today);
  const invoiceRows = [
    ...(supplierBills ?? []).map(invoice => ({ ...invoice, name: invoice.supplierName, action: 'Supplier bill', href: links.payables })),
    ...(customerBills ?? []).map(invoice => ({ ...invoice, name: invoice.customerName, action: 'Customer collection', href: links.receivables })),
  ].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const openMonths = periods.data?.filter(period => period.status === 'Open' && period.periodType === 'Month' && period.startDate <= today);
  const period = openMonths?.sort((a, b) => a.endDate.localeCompare(b.endDate))[0];

  const departments = new Map<string, { allocated: number; spent: number; committed: number; available: number }>();
  const totals = { allocated: 0, spent: 0, committed: 0, available: 0 };
  for (const budget of (overview.data?.budgets ?? budgets)) {
    const row = departments.get(budget.department) ?? { allocated: 0, spent: 0, committed: 0, available: 0 };
    row.allocated += budget.totalAllocated;
    row.spent += budget.usedAmount;
    row.committed += budget.pendingAmount || 0;
    row.available += budget.remainingAmount;
    totals.allocated += budget.totalAllocated;
    totals.spent += budget.usedAmount;
    totals.committed += budget.pendingAmount || 0;
    totals.available += budget.remainingAmount;
    departments.set(budget.department, row);
  }

  const budgetRows = [...departments].sort(([a], [b]) => a.localeCompare(b))
    .map(([department, amounts]) => ({ department, ...amounts }));
  const budgetReport = () => financeReport('Department Budgets - ' + year,
    budgetRows.length ? [...budgetRows, { department: 'Total', ...totals }] : [], [
    ['Department', 'department'], ['Approved (AED)', 'allocated'], ['Spent (AED)', 'spent'],
    ['Committed (AED)', 'committed'], ['Available (AED)', 'available'],
  ]);
  useFinanceReport(budgetReport);

  const billSummary = (invoices: Invoice[] | undefined, failed: boolean) => {
    if (!invoices) return failed ? 'Unavailable' : 'Loading…';
    const byCurrency = new Map<string, number>();
    for (const invoice of invoices) {
      const currency = invoice.currency || 'AED';
      byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + invoice.balance);
    }
    return invoices.length + ' · ' + ([...byCurrency].map(([currency, amount]) => money(amount, currency)).join(' · ') || money(0));
  };

  return <div className="f360-page">
    <PageActionBar title="Finance Overview"><Button type="button" variant="outline-premium" size="sm" onClick={()=>window.dispatchEvent(new Event('finance-records-changed'))}>Refresh</Button>
      <span className="pa-note">Work queues as of {today}</span>
      <label className="pa-select">Budget fiscal year{' '}
        <select className="form-select" style={{ width: 'auto' }} value={year} onChange={event => setYear(Number(event.target.value))}>
          {years.map(option => <option key={option}>{option}</option>)}
        </select>
      </label>
    </PageActionBar>
    <div className="f360-kpis" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
      {[
        { label: 'Approved budget', value: budgets.length ? money(totals.allocated) : '—', foot: 'Fiscal ' + year, tone: 'in' },
        { label: 'Open commitments', value: budgets.length ? money(totals.committed) : '—', foot: 'Pending purchase approvals', tone: 'at' },
        { label: 'Actual spending', value: budgets.length ? money(totals.spent) : '—', foot: 'Posted to date', tone: 'ok' },
        { label: 'Available budget', value: budgets.length ? money(totals.available) : '—', foot: totals.available < 0 ? 'Over budget' : 'Remaining', tone: totals.available < 0 ? 'cr' : 'ok' },
        { label: 'Cash position', value: overview.data ? money(overview.data.cashBalance) : '—', foot: 'Posted cash and bank', tone: 'in' },
        { label: 'Receivables due', value: ar.data ? money((ar.data.aging ?? []).reduce((total, invoice) => total + invoice.balance, 0)) : '—', foot: 'Owed by customers', tone: 'at' },
      ].map(card => (
        <div key={card.label} className="f360-kpi">
          <div className="f360-kpi-top">
            <span className={`f360-kpi-icon ${card.tone}`} aria-hidden="true"><Wallet size={16} /></span>
            <i className={`f360-kpi-dot ${card.tone}`} aria-hidden="true" />
          </div>
          <div className="f360-kpi-label">{card.label}</div>
          <div className="f360-kpi-value">{card.value}</div>
          <div className="f360-kpi-foot">{card.foot}</div>
        </div>
      ))}
    </div>
    {!budgets.length && <p className="fin-sub">No budget lines for {year}.</p>}
    <div className="fin-split" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,390px),1fr))' }}>
      <div className="f360-pane">
        <h3 style={{ marginTop: 0 }}>Needs Attention</h3>
        <ul className="fin-list" style={{ paddingInlineStart: 18 }}>
          <li><a href={links.approvals}>Purchases awaiting approval</a> · {pending}</li>
          <li><a href={links.ordering}>Approved purchases awaiting order</a> · {readyToOrder}</li>
          {canViewFinance && <>
          <li><a href={links.payables.split('?')[0]}>Received purchases ready to invoice</a> · {awaitingInvoice.data?.length ?? (awaitingInvoice.failed ? 'Unavailable' : 'Loading…')}</li>
          <li><a href={links.payables}>Supplier bills overdue or due within 7 days</a> · {billSummary(supplierBills, ap.failed)}</li>
          <li><a href={links.receivables}>Overdue customer invoices</a> · {billSummary(customerBills, ar.failed)}</li>
          </>}
        </ul>
        {invoiceRows.length > 0 && <div className="table-wrap">
          <table>
            <caption style={{ textAlign: 'start' }}>Next {Math.min(invoiceRows.length, 6)} invoice actions by due date</caption>
            <thead><tr><th>Reference</th><th>Action</th><th>Due</th><th>Outstanding</th></tr></thead>
            <tbody>{invoiceRows.slice(0, 6).map(invoice => <tr key={invoice.action + invoice.invoiceId}>
              <td><a href={invoice.href + '&invoice=' + encodeURIComponent(invoice.invoiceId)}>{invoice.invoiceNo}</a><div className="fin-sub">{invoice.name}</div></td>
              <td>{invoice.action}</td><td>{invoice.dueDate}</td><td>{money(invoice.balance, invoice.currency)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
      {canViewFinance && <div className="f360-pane">
        <h3 style={{ marginTop: 0 }}>Month-End Close</h3>
        {period ? <>
          <p>{period.name} · {period.checklist?.length ?? 0} of {closeChecklist.length} checks complete</p>
          {period.evidence ? <ul>
            <li>{period.evidence.bank} unmatched bank statement lines</li>
            <li>{period.evidence.depreciationDrafts} draft depreciation runs</li>
            <li>{period.evidence.journalDrafts} draft journals</li>
          </ul> : <p>Close details are unavailable for this account.</p>}
        </> : <p>{periods.failed ? 'Period data unavailable.' : periods.data ? 'No open monthly period through today.' : 'Loading periods…'}</p>}
        <a href={links.close} className="btn-sm btn-outline">Open Period Close</a>
      </div>}
    </div>
    {canViewFinance && <div className="f360-pane">
      <h3 style={{marginTop:0}}>Connected Finance Summary</h3>
      {overview.failed?<p role="alert">Finance summary unavailable. Refresh to retry.</p>:!overview.data?.monthly?<p role="status">Loading financial records…</p>:<>
        <div className="fin-kv"><span>Posted cash and bank balance</span><strong>{money(overview.data.cashBalance)}</strong><span>Recorded petty cash balance</span><strong>{money(overview.data.pettyCash)}</strong><span>Open LPO records</span><strong>{overview.data.openLpos}</strong><span>Open requests and requisitions</span><strong>{overview.data.openRequests}</strong><span>Active asset book value</span><strong>{money(overview.data.assetBookValue)}</strong></div>
        {!!overview.data.legacyRecords&&<p role="status">{overview.data.legacyRecords} imported legacy workflow records need accounting reconciliation. Historical paid labels are not newly posted payments.</p>}
        <h4>Monthly posted activity · {year}</h4>
        <p className="fin-sub">Blue: revenue · Orange: expenses · Amounts from posted ledger entries</p>
        {overview.data.monthly.some(m=>m.expenses||m.revenue)?<svg viewBox="0 0 740 280" role="img" aria-label="Monthly posted revenue and expense comparison" style={{width:'100%',height:'auto',maxHeight:240}}>
          <line x1="35" x2="735" y1="135" y2="135" stroke="var(--border)"/>
          {overview.data.monthly.map((m,i)=>{
            const max=Math.max(1,...overview.data!.monthly.flatMap(m=>[Math.abs(m.revenue),Math.abs(m.expenses)]));
            return <g key={m.month}>{[m.revenue,m.expenses].map((value,j)=>{
              const h=Math.abs(value)/max*115;
              return <rect key={j} x={40+i*57+j*19} y={value>=0?135-h:135} width="16" height={h} fill={j?'#a85622':'#005172'} rx="2"><title>{m.month}: {j?'Expenses':'Revenue'} {money(value)}</title></rect>;
            })}<text x={56+i*57} y="270" textAnchor="middle" fontSize="10" fill="currentColor">{new Date(year,i,1).toLocaleDateString('en-GB',{month:'short'})}</text></g>;
          })}
        </svg>:<p>No posted revenue or expenses for this year.</p>}
        <div className="table-wrap"><table aria-label="Monthly posted revenue and expenses"><thead><tr><th>Month</th><th>Revenue</th><th>Expenses</th></tr></thead><tbody>{overview.data.monthly.map(m=><tr key={m.month}><th>{new Date(year,m.month-1,1).toLocaleDateString('en-GB',{month:'short'})}</th><td>{money(m.revenue)}</td><td>{money(m.expenses)}</td></tr>)}</tbody></table></div>
      </>}
    </div>}
    <div className="f360-pane">
      <h3 style={{ marginTop: 0 }}>Budget by Department · {year}</h3>
      {budgetRows.length ? <div className="table-wrap">
        <table aria-label={`Department budgets for ${year}`}>
          <thead><tr><th scope="col">Department</th><th scope="col">Approved</th><th scope="col">Spent</th><th scope="col">Committed</th><th scope="col">Available</th></tr></thead>
          <tbody>{budgetRows.map(row => <tr key={row.department}>
            <th scope="row">{row.department}</th>
            <td>{money(row.allocated)}</td><td>{money(row.spent)}</td><td>{money(row.committed)}</td>
            <td className={row.available < 0 ? 'fin-out' : undefined}>{money(row.available)}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Total</th><td>{money(totals.allocated)}</td><td>{money(totals.spent)}</td><td>{money(totals.committed)}</td><td>{money(totals.available)}</td></tr></tfoot>
        </table>
      </div> : <p>No department budgets for this year.</p>}
      <a href={links.budget} className="btn-sm btn-outline">Open Budgets</a>
    </div>
  </div>;
}
