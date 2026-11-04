'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import FinanceRequestWorkflow from '@/components/modules/FinanceRequestWorkflow';
import LPOManagementSystem from '@/components/modules/LPOManagementSystem';
import LPOSystem from '@/components/modules/LPOSystem';
import Procurement from '@/components/modules/Procurement';
import Accounting from '@/components/modules/Accounting';
import ReceivablesCenter from '@/components/modules/ReceivablesCenter';
import PayablesCenter from '@/components/modules/PayablesCenter';
import BankingCenter from '@/components/modules/BankingCenter';
import FixedAssetsCenter from '@/components/modules/FixedAssetsCenter';
import FinancialStatements from '@/components/modules/FinancialStatements';

import type { CalEventType } from '@/components/ui/CalendarView';
import {
  INITIAL_BUDGET_DATA, INITIAL_FINANCE_BUDGETS,
  INITIAL_BUDGET_HISTORY, INITIAL_FINANCE_ACTIVITIES,
  INITIAL_FINANCE_CALENDAR_EVENTS, INITIAL_PURCHASE_REQUESTS, INITIAL_PETTY_CASH,
  SUPPLIERS, ORG_DEPARTMENTS_FINANCE as STATIC_ORG_DEPARTMENTS_FINANCE,
} from '@/data/finance';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import type {
  FinanceBudget, BudgetHistoryEntry,
  FinanceActivity, FinanceCalendarEvent, PurchaseRequest,
  PettyCashEntry,
} from '@/types';
import { sanitizeRichHtml } from '@/lib/crypto';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


type View = 'dashboard' | 'budget' | 'lpos' | 'lpo-mgmt' | 'purchases' | 'procurement' | 'pettycash' | 'calendar' | 'activity' | 'finreq'
  | 'receivables' | 'payables' | 'banking' | 'fixedassets' | 'statements' | 'accounting';

/* Task-based navigation: 9 entries. Related screens live in tabs. */
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg>' },
  { id: 'budget', label: 'Budget', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 5.5A1.5 1.5 0 014 4h4.59a1.5 1.5 0 011.06.44l1.35 1.35a1.5 1.5 0 001.06.44H16a1.5 1.5 0 011.5 1.5v8.27A1.5 1.5 0 0116 17.5H4A1.5 1.5 0 012.5 16V5.5z"/></svg>' },
  { id: 'lpos', label: 'LPO System', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4.5 3A1.5 1.5 0 016 1.5h5.59a1.5 1.5 0 011.06.44l3.41 3.41a1.5 1.5 0 01.44 1.06V17A1.5 1.5 0 0115 18.5H6A1.5 1.5 0 014.5 17V3z"/><path d="M6.5 8.5h7M6.5 11.5h7M6.5 14.5h4"/></svg>' },
  { id: 'lpo-mgmt', label: 'LPO Management', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 4h14M3 10h14M3 16h14"/><path d="M7 4v12M13 4v12"/></svg>' },
  { id: 'purchases', label: 'Purchase Requests', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M6 15l-4-4 4-4M14 15l4-4-4-4M2 11h16"/></svg>' },
  { id: 'procurement', label: 'Procurement', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 2.5h2l1.6 8.2a1.5 1.5 0 001.47 1.2h7.1a1.5 1.5 0 001.46-1.13L17 6H5"/><circle cx="8" cy="16.5" r="1.2"/><circle cx="14.5" cy="16.5" r="1.2"/></svg>' },
  { id: 'pettycash', label: 'Petty Cash', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 17h16M6 13V7M10 13V4M14 13V9M18 13V5"/></svg>' },
  { id: 'calendar', label: 'Calendar', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="4.5" width="15" height="13" rx="2"/><path d="M2.5 8.5h15M6 2v4M14 2v4"/></svg>' },
  { id: 'activity', label: 'Activity Log', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.5V10l3 2"/></svg>' },
  { id: 'finreq', label: 'Finance Requests', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M14 2v6h6"/></svg>' },
  { id: 'receivables', label: 'Receivables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/></svg>' },
  { id: 'payables', label: 'Payables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 4h12v12H4z"/><path d="M7 8h6M7 12h4"/></svg>' },
  { id: 'banking', label: 'Banking', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 16.5h15"/></svg>' },
  { id: 'fixedassets', label: 'Fixed Assets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="6" width="14" height="10" rx="1.5"/><path d="M7 6V4.5A1.5 1.5 0 018.5 3h3A1.5 1.5 0 0113 4.5V6"/></svg>' },
  { id: 'statements', label: 'Statements', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 2.5h10v15H5z"/><path d="M8 6.5h4M8 10h4M8 13.5h2"/></svg>' },
  { id: 'accounting', label: 'Accounting', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 3.5h12v13H4z"/><path d="M4 7h12M8 7v9.5M7 7v9.5"/></svg>' },
];

/* Screens grouped as tabs inside one sidebar entry. */
const VIEW_TABS: Partial<Record<View, { id: View; label: string }[]>> = {
  dashboard: [{ id: 'dashboard', label: 'Overview' }, { id: 'calendar', label: 'Calendar' }],
  purchases: [{ id: 'purchases', label: 'Purchase Requests' }, { id: 'lpo-mgmt', label: 'LPO Management' }],
  receivables: [{ id: 'receivables', label: 'Receivables' }, { id: 'payables', label: 'Payables' }, { id: 'banking', label: 'Banking' }, { id: 'statements', label: 'Statements' }],
};

const VIEW_PARENT: Partial<Record<View, View>> = {
  calendar: 'dashboard', 'lpo-mgmt': 'purchases',
  payables: 'receivables', banking: 'receivables', statements: 'receivables',
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {} // prettier-ignore
};

const LS = { BUDGETS: 'fin_budgets_v2', HISTORY: 'fin_history_v2', ACTIVITIES: 'fin_activities_v2', CALENDAR: 'fin_calendar_v2', PURCHASES: 'fin_purchases_v2', PETTY: 'fin_petty_v3' };

// Preserve existing budget records; cleanup requires an explicit migration.

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; color: #1a1a1a; line-height: 1.5; }
      h1 { font-size: 22px; margin-bottom: 6px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; padding-bottom: 14px; }
      .header .sub { font-size: 13px; color: #666; }
      .meta { display: flex; gap: 20px; font-size: 12px; color: #555; margin-bottom: 18px; flex-wrap: wrap; }
      .meta span { background: #f5f5f5; padding: 4px 12px; border-radius: 4px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid #ddd; }
      th { background: #005172; color: #fff; font-weight: 600; font-size: 12px; }
      tr:nth-child(even) { background: #f9f9f9; }
      .section { margin: 18px 0; }
      .section h3 { font-size: 15px; color: #005172; margin-bottom: 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 600; }
      .badge-gold { background: #FEF3C7; color: #92400E; }
      .badge-green { background: #D1FAE5; color: #065F46; }
      .badge-red { background: #FEE2E2; color: #991B1B; }
      .badge-blue { background: #DBEAFE; color: #1E40AF; }
      .badge-gray { background: #F3F4F6; color: #374151; }
      .footer { margin-top: 30px; padding-top: 12px; border-top: 1px solid #ccc; font-size: 11px; color: #888; text-align: center; }
      @media print { body { padding: 20px; } .no-print { display: none !important; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="sub">${title}</div></div>
    ${sanitizeRichHtml(bodyHtml)}
    <div class="footer">Generated on ${now()} · Fujairah Adventures Centre ERP System</div>
    <script>window.print();</script>
    </body></html>`);
  w.document.close();
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', 'Manager Approval': 'badge-gold', Approved: 'badge-green',
    Rejected: 'badge-red', 'Finance Approval': 'badge-gold', 'Payment Processing': 'badge-blue',
    Paid: 'badge-green', Active: 'badge-green', Frozen: 'badge-blue', Closed: 'badge-gray',
    Completed: 'badge-green', Overdue: 'badge-red',
    Pending: 'badge-gold', Processing: 'badge-blue',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const defaultBudget = (dept: string): FinanceBudget => ({
  id: '', department: dept, fiscalYear: new Date().getFullYear(), fiscalMonth: new Date().getMonth() + 1,
  totalAllocated: 0, usedAmount: 0, remainingAmount: 0, pendingAmount: 0,
  status: 'Active', description: '', attachmentName: '', attachmentData: '',
  createdBy: '', createdAt: today(), approvedBy: '', approvedAt: '',
});

export default function Finance() {
  const { currentUser, syncDeptBudgets, syncBudgetHistory } = useERP();
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [view, setView] = useState<View>('dashboard');
  const [budgets, setBudgets] = useState<FinanceBudget[]>(() => loadPersisted(LS.BUDGETS, INITIAL_FINANCE_BUDGETS));
  const [budgetHistory, setBudgetHistory] = useState<BudgetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, INITIAL_BUDGET_HISTORY));
  const [activities, setActivities] = useState<FinanceActivity[]>(() => {
    const loaded = loadPersisted<FinanceActivity[]>(LS.ACTIVITIES, INITIAL_FINANCE_ACTIVITIES);
    const seen = new Set<string>(); return loaded.filter(a => { if (seen.has(a.id)) return false; seen.add(a.id); return true; });
  });
  const [calendarEvents, setCalendarEvents] = useState<FinanceCalendarEvent[]>(() => loadPersisted(LS.CALENDAR, INITIAL_FINANCE_CALENDAR_EVENTS));
  const [purchaseReqs, setPurchaseReqs] = useState<PurchaseRequest[]>(() => loadPersisted(LS.PURCHASES, INITIAL_PURCHASE_REQUESTS));
  const [pettyCashBalance, setPettyCashBalance] = useState(() => {
    const saved = loadPersisted<PettyCashEntry[]>(LS.PETTY, INITIAL_PETTY_CASH);
    const expenses = saved.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
    return 15000 - expenses;
  });
  const [pettyCashHistory, setPettyCashHistory] = useState<PettyCashEntry[]>(() => loadPersisted(LS.PETTY, INITIAL_PETTY_CASH));

  const [showForm, setShowForm] = useState<'budget' | 'purchase' | 'petty-topup' | 'petty-expense' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [budgetFormDept, setBudgetFormDept] = useState<string | null>(null);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [pettyDetail, setPettyDetail] = useState<PettyCashEntry | null>(null);
  const [pettyMonthFilter, setPettyMonthFilter] = useState<string | null>(null);
  const [budgetDeptFilter, setBudgetDeptFilter] = useState<string | null>(null);
  const [purchaseFilter, setPurchaseFilter] = useState('');

  useEffect(() => { savePersisted(LS.BUDGETS, budgets); syncDeptBudgets(budgets); }, [budgets, syncDeptBudgets]);
  useEffect(() => { savePersisted(LS.HISTORY, budgetHistory); syncBudgetHistory(budgetHistory); }, [budgetHistory, syncBudgetHistory]);
  useEffect(() => { savePersisted(LS.ACTIVITIES, activities); }, [activities]);
  useEffect(() => { savePersisted(LS.CALENDAR, calendarEvents); }, [calendarEvents]);
  useEffect(() => { savePersisted(LS.PURCHASES, purchaseReqs); }, [purchaseReqs]);
  useEffect(() => { savePersisted(LS.PETTY, pettyCashHistory); }, [pettyCashHistory]);

  const isFinanceAdmin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const actCounterRef = useRef(0);
  const addActivity = useCallback((type: FinanceActivity['type'], desc: string, dept: string, amount: number, details: string) => {
    actCounterRef.current += 1;
    setActivities(prev => [{ id: `FA-${Date.now()}-${actCounterRef.current}`, date: today(), type, description: desc, department: dept, amount, user: currentUser?.name || '', details }, ...prev]);
  }, [currentUser]);

  const deductBudget = useCallback((dept: string, amount: number, requestId: string, desc: string, approvedBy: string) => {
    setBudgets(prev => prev.map(b => b.department === dept ? {
      ...b, usedAmount: b.usedAmount + amount, remainingAmount: b.totalAllocated - (b.usedAmount + amount) - b.pendingAmount,
    } : b));
    setBudgetHistory(prev => [{
      id: `BH-${Date.now()}`, budgetId: budgets.find(b => b.department === dept)?.id || '', date: today(),
      requestId, amount, department: dept, action: 'Deduction', description: desc, approvedBy,
    }, ...prev]);
    addActivity('Budget', `Budget deduction: ${desc}`, dept, amount, `AED ${amount.toLocaleString()} deducted from ${dept} budget`);
  }, [budgets, addActivity]);

  const totalBudget = budgets.reduce((s, b) => s + b.totalAllocated, 0);
  const totalUsed = budgets.reduce((s, b) => s + b.usedAmount, 0);
  const totalPending = budgets.reduce((s, b) => s + b.pendingAmount, 0);
  const totalRemaining = budgets.reduce((s, b) => s + b.remainingAmount, 0);
  const alertBudgets = budgets.filter(b => b.totalAllocated > 0 && b.usedAmount / b.totalAllocated > 0.7);

  const procPRs = useMemo(() => {
    try {
      const raw = localStorage.getItem('procurement_v1');
      if (!raw) return [];
      const prs = JSON.parse(raw);
      return prs.map((p: any) => ({
        id: p.id, itemName: p.items?.[0]?.name || 'Multiple Items', description: p.justification || '',
        quantity: p.items?.reduce((s: number, i: any) => s + i.qty, 0) || 0,
        estimatedCost: p.totalEstimated || 0, totalCost: p.totalEstimated || 0,
        department: p.dept, priority: p.priority || 'Medium',
        status: p.status === 'Draft' ? 'Draft' : p.status === 'Quotations Pending' ? 'Pending Manager Approval' : p.status === 'Manager Approval' ? 'Pending Manager Approval' : p.status === 'Finance Review' ? 'Pending Manager Approval' : p.status === 'LPO Generated' ? 'Approved' : p.status === 'Goods Received' ? 'Received' : p.status === 'Paid' || p.status === 'Closed' ? 'Received' : p.status === 'Rejected' ? 'Rejected' : 'Draft',
        requestedBy: p.requesterName || '', requestedDate: p.date || '',
        approvedBy: p.finApprovedBy || p.mgrApprovedBy || '', approvedDate: '',
        attachments: [], notes: p.justification || '', files: [],
      }));
    } catch { return []; }
  }, []);

  const allPurchaseReqs = [...procPRs, ...purchaseReqs];

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const navView: View = VIEW_PARENT[view] ?? view;
  const groupTabs = VIEW_TABS[view] ?? VIEW_TABS[navView] ?? [];

  return (
    <div>
      <ModuleHeader moduleId="finance" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Finance</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)}>
              <span dangerouslySetInnerHTML={{ __html: v.icon }} />
              <span style={{flex:1}}>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>
          
          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
            <DashboardSurface><>


              {/* ── KPI Cards ── */}
              <DepartmentKpiDeck department="Finance" sources={{budgets,purchases:purchaseReqs,pettyExpenses:pettyCashHistory.filter(r=>r.type==='expense')}}/>

              {/* ── Department chart: budget utilisation ── */}
              {budgets.length > 0 && (
                <DashboardPanel className="panel" style={{marginTop:4}}>
                  <div className="panel-head"><div><div className="panel-title">Budget vs Expense</div><div className="panel-sub">Allocated budget compared with recorded spend by department</div></div><button className="btn-sm btn-ghost" onClick={()=>setView('budget')}>Open budgets</button></div>
                  <div className="bar-chart" style={{height:130, gap:5, padding:'8px 0'}}>
                    {budgets.slice(0,8).map(b => { const maxA = Math.max(b.totalAllocated, ...budgets.map(x=>x.totalAllocated), 1); const aH = (b.totalAllocated/maxA)*100; const uH = (b.usedAmount/maxA)*100; return (
                      <div key={b.id} className="bar-group">
                        <div className="bar-pair"><div className="bar" style={{height:aH,background:'var(--teal)',opacity:0.45,borderRadius:'3px 3px 0 0',flex:1}} /><div className="bar" style={{height:uH,background:'var(--rust)',borderRadius:'3px 3px 0 0',flex:1}} /></div>
                        <div className="bar-label" style={{fontSize:7.5,transform:'rotate(-35deg)',whiteSpace:'nowrap',marginTop:2}}>{b.department.length>7?b.department.slice(0,7)+'…':b.department}</div>
                      </div>
                    );})}
                  </div>
                  <div className="chart-legend"><span className="legend-dot" style={{background:'var(--teal)',opacity:0.45}} /><span className="legend-text">Allocated</span><span className="legend-dot" style={{background:'var(--rust)'}} /><span className="legend-text">Actual Spend</span></div>
                </DashboardPanel>
              )}

              {(activities.length > 0 || alertBudgets.length > 0) && (
                <MoreAnalysis>
                  <div className="bottom-row" style={{gridTemplateColumns: activities.length > 0 && alertBudgets.length > 0 ? '1fr 1fr' : '1fr'}}>
                    {activities.length > 0 && (
                      <DashboardPanel className="panel">
                        <div className="panel-head"><div><div className="panel-title">Recent Activity</div><div className="panel-sub">Latest finance actions</div></div><button className="btn-sm btn-ghost" onClick={()=>setView('activity')}>Open activity</button></div>
                        {activities.slice(0,5).map(a => (
                          <div key={a.id} className="list-item" style={{padding:'7px 0'}}>
                            <div className="list-icon" style={{background:'var(--sand-soft)'}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg></div>
                            <div style={{flex:1,minWidth:0}}><div className="list-title" style={{fontSize:11.5}}>{a.description.slice(0,40)}</div><div className="list-meta" style={{fontSize:10}}>{a.date} · {a.department}</div></div>
                            <div style={{textAlign:'right'}}><div style={{fontSize:11,fontWeight:700}}>{a.amount > 0 ? formatCurrency(a.amount) : ''}</div><span className={`badge ${a.type === 'Budget' ? 'badge-blue' : a.type === 'Payment' ? 'badge-green' : 'badge-gray'}`} style={{fontSize:8}}>{a.type}</span></div>
                          </div>
                        ))}
                      </DashboardPanel>
                    )}
                    {alertBudgets.length > 0 && (
                      <DashboardPanel className="panel">
                        <div className="panel-head"><div><div className="panel-title">Budget Alerts</div><div className="panel-sub">Departments near or over their limit</div></div><button className="btn-sm btn-ghost" onClick={()=>setView('budget')}>Review budgets</button></div>
                        <div style={{display:'flex',flexDirection:'column',gap:5}}>
                          {alertBudgets.slice(0,4).map(b=>{const pct=(b.usedAmount/b.totalAllocated)*100;const over=pct>100;return (
                            <div key={b.id} className="alert-item" style={over?{background:'#FDECEA',border:'1px solid #FECACA',padding:'6px 10px'}:{padding:'6px 10px'}}>
                              <div style={{flex:1}}>
                                <div className="flex-between"><span style={{fontSize:11,fontWeight:600}}>{b.department}</span><span className="status-tag" style={{background:over||pct>90?'#FDECEA':'#F7EFDD',color:over||pct>90?'var(--danger)':'var(--warning)',fontSize:8.5}}>{over?'Exceeded':`${pct.toFixed(0)}%`}</span></div>
                                <div style={{fontSize:9.5,color:'var(--text-soft)',marginTop:1}}>{formatCurrency(b.usedAmount)} / {formatCurrency(b.totalAllocated)}</div>
                              </div>
                            </div>
                          )})}
                        </div>
                      </DashboardPanel>
                    )}
                  </div>
                </MoreAnalysis>
              )}
            </></DashboardSurface>
          )}

          {/* ─── BUDGET ─── */}
          {view === 'budget' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Budget Management — All Departments</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    const allDepts = ORG_DEPARTMENTS_FINANCE.map(dept => {
                      const b = budgets.find(x => x.department === dept);
                      return b || { department: dept, totalAllocated: 0, usedAmount: 0, remainingAmount: 0, pendingAmount: 0 };
                    });
                    printContent('Budget Overview — All Departments',
                      `<table><thead><tr><th>Department</th><th>Allocated</th><th>Used</th><th>Remaining</th><th>Pending</th><th>Utilization</th></tr></thead>
                      <tbody>${allDepts.map(b => `<tr><td>${b.department}</td><td>${formatCurrency(b.totalAllocated)}</td><td>${formatCurrency(b.usedAmount)}</td><td>${formatCurrency(b.remainingAmount)}</td><td>${formatCurrency(b.pendingAmount)}</td><td>${b.totalAllocated > 0 ? ((b.usedAmount / b.totalAllocated) * 100).toFixed(0) : 0}%</td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Total Allocated: ${formatCurrency(totalBudget)} · Total Used: ${formatCurrency(totalUsed)} · Total Remaining: ${formatCurrency(totalRemaining)} · Pending: ${formatCurrency(totalPending)}</p></div>`);
                  }}></button>
                  {isFinanceAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('budget'); }}>+ Create Budget</button>}
                </div>
              </div>

              {/* Summary Bar */}
              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #005172' }}>
                  <div data-metric-value className="stat-val" style={{ color: '#005172' }}>15</div>
                  <div data-metric-label className="stat-lbl">Total Departments</div>
                </DashboardMetric>
                <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #2E6B4F' }}>
                  <div data-metric-value className="stat-val" style={{ color: '#2E6B4F' }}>{formatCurrency(totalBudget)}</div>
                  <div data-metric-label className="stat-lbl">Total Allocated</div>
                </DashboardMetric>
                <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #A32A22' }}>
                  <div data-metric-value className="stat-val" style={{ color: '#A32A22' }}>{formatCurrency(totalUsed)}</div>
                  <div data-metric-label className="stat-lbl">Total Used ({totalBudget > 0 ? ((totalUsed / totalBudget) * 100).toFixed(0) : 0}%)</div>
                </DashboardMetric>
                <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #C46A35' }}>
                  <div data-metric-value className="stat-val" style={{ color: '#C46A35' }}>{formatCurrency(totalRemaining)}</div>
                  <div data-metric-label className="stat-lbl">Total Remaining</div>
                </DashboardMetric>
              </DashboardMetricGrid>

              {/* All Department Cards — Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {ORG_DEPARTMENTS_FINANCE.map(dept => {
                  const b = budgets.find(x => x.department === dept);
                  const allocated = b?.totalAllocated || 0;
                  const used = b?.usedAmount || 0;
                  const remaining = b?.remainingAmount || 0;
                  const pending = b?.pendingAmount || 0;
                  const pct = allocated > 0 ? Math.min((used / allocated) * 100, 100) : 0;
                  const topColor = !b ? '#D1D5DB' : pct > 90 ? '#A32A22' : pct > 70 ? '#C46A35' : '#2E6B4F';
                  return (
                    <div key={dept} className="card-sm" style={{ borderTop: `3px solid ${topColor}`, opacity: b ? 1 : 0.65, cursor: 'pointer' }} onClick={() => setBudgetDeptFilter(budgetDeptFilter === dept ? null : dept)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>{dept}</div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          {b ? statusBadge(b.status) : <span className="badge badge-gray" style={{ fontSize: 8 }}>No Budget</span>}
                          {isFinanceAdmin && (
                            <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px', cursor: 'pointer' }}
                              onClick={(e) => { e.stopPropagation(); setEditId(b?.id || null); setBudgetFormDept(b ? '' : dept); setShowForm('budget'); }}>
                              {b ? 'Edit' : 'Create'}
                            </button>
                          )}
                          {isFinanceAdmin && b && (
                            <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px', cursor: 'pointer', color: '#A32A22' }}
                              onClick={(e) => { e.stopPropagation(); if (confirm('Delete this budget?')) { setBudgets(prev => { const next = prev.filter(x => x.id !== b.id); savePersisted(LS.BUDGETS, next); return next; }); setBudgetHistory(prev => [{ id: `BH-${Date.now()}-${prev.length}`, budgetId: b.id, date: today(), requestId: '', amount: b.totalAllocated, department: b.department, action: 'Deduction', description: 'Budget deleted', approvedBy: currentUser?.name || '' }, ...prev]); } }}>
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                      {b && (
                        <>
                          <div style={{ height: 10, background: 'var(--border)', borderRadius: 6, overflow: 'hidden', marginBottom: 6, position: 'relative' }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: pct > 90 ? '#A32A22' : pct > 70 ? '#C46A35' : '#2E6B4F', borderRadius: 6, transition: 'width .3s' }} />
                            {pending > 0 && <div style={{ position: 'absolute', top: 0, left: `${pct}%`, height: '100%', width: `${Math.min((pending / allocated) * 100, 100 - pct)}%`, background: '#FCD34D', opacity: 0.5, borderRadius: 6 }} />}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, fontSize: 11 }}>
                            <span style={{ color: 'var(--text-sub)' }}>Allocated</span>
                            <span style={{ fontWeight: 600, textAlign: 'right' }}>{formatCurrency(allocated)}</span>
                            <span style={{ color: 'var(--text-sub)' }}>Used</span>
                            <span style={{ fontWeight: 600, textAlign: 'right', color: pct > 90 ? '#A32A22' : 'var(--text-main)' }}>{formatCurrency(used)} ({pct.toFixed(0)}%)</span>
                            <span style={{ color: 'var(--text-sub)' }}>Remaining</span>
                            <span style={{ fontWeight: 600, textAlign: 'right', color: remaining < 0 ? '#A32A22' : '#2E6B4F' }}>{formatCurrency(remaining)}</span>
                            {pending > 0 && <><span style={{ color: 'var(--text-sub)' }}>Pending</span><span style={{ fontWeight: 600, textAlign: 'right', color: '#C46A35' }}>{formatCurrency(pending)}</span></>}
                          </div>
                          {b.description && <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>{b.description}</div>}
                          <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 4 }}> {b.createdAt} ·  {b.createdBy || '—'}{b.approvedBy ? ` ·  ${b.approvedBy}` : ''}</div>
                        </>
                      )}
                      {!b && <div style={{ textAlign: 'center', padding: 14, fontSize: 11, color: 'var(--muted)' }}>No budget. Click  to create.</div>}
                    </div>
                  );
                })}
              </div>

              {/* Budget History */}
              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span> Budget History {budgetDeptFilter && <span style={{ fontSize: 11, color: 'var(--text-sub)', fontWeight: 400 }}>— <strong>{budgetDeptFilter}</strong></span>}</span>
                  {budgetDeptFilter && <button className="btn-sm" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => setBudgetDeptFilter(null)}> Clear Filter</button>}
                </div>
                {budgetDeptFilter && (
                  <div style={{ marginBottom: 10, display: 'flex', gap: 10, fontSize: 11, flexWrap: 'wrap' }}>
                    {(() => { const d = budgetHistory.filter(h => h.department === budgetDeptFilter); const alloc = d.reduce((s, x) => s + (x.action === 'Allocation' || x.action === 'Adjustment' ? x.amount : 0), 0); const ded = d.reduce((s, x) => s + (x.action === 'Deduction' ? x.amount : 0), 0); return <><span> Total Allocated: <strong style={{ color: '#2E6B4F' }}>{formatCurrency(alloc)}</strong></span><span> Total Deducted: <strong style={{ color: '#A32A22' }}>{formatCurrency(ded)}</strong></span><span> Entries: <strong>{d.length}</strong></span></>; })()}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(budgetDeptFilter ? budgetHistory.filter(h => h.department === budgetDeptFilter) : budgetHistory).length === 0
                  ? <div style={{ fontSize: 12, color: 'var(--muted)', padding: 16, textAlign: 'center' }}>No budget history yet</div>
                  : (budgetDeptFilter ? budgetHistory.filter(h => h.department === budgetDeptFilter) : budgetHistory).map(h => (
                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', marginBottom: 4, fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ fontSize: 14 }}>{h.action === 'Allocation' ? '' : h.action === 'Deduction' ? '' : h.action === 'Adjustment' ? '' : ''}</span>
                        <div>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}</span>
                          <span style={{ color: 'var(--text-sub)', marginLeft: 6 }}>{h.description}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <span style={{ color: h.action === 'Deduction' ? '#A32A22' : '#2E6B4F', fontWeight: 600 }}>{h.action === 'Deduction' ? '-' : '+'}{formatCurrency(h.amount)}</span>
                        <span style={{ color: 'var(--text-sub)' }}>{h.department}</span>
                        <span style={{ color: 'var(--muted)' }}>{h.date}</span>
                        <span style={{ color: 'var(--muted)' }}>by {h.approvedBy}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ─── PURCHASE REQUESTS ─── */}
          {view === 'purchases' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Purchase Requests ({allPurchaseReqs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    if (!allPurchaseReqs.length) return;
                    printContent('Purchase Requests',
                      `<table><thead><tr><th>ID</th><th>Item</th><th>Dept</th><th>Qty</th><th>Total Cost</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${allPurchaseReqs.map((p: any) => `<tr><td>${p.id}</td><td>${p.itemName}</td><td>${p.department}</td><td>${p.quantity}</td><td>${formatCurrency(p.totalCost)}</td><td>${p.priority}</td><td><span class="badge badge-${p.status === 'Approved'||p.status==='Received' ? 'green' : p.status==='Rejected' ? 'red' : p.status==='Pending Manager Approval' ? 'gold' : 'gray'}">${p.status}</span></td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('purchase'); }}>+ New Request</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                {[['all','All'],['draft','Draft'],['pending','Pending Approval'],['approved','Approved'],['ordered','Ordered'],['received','Received']].map(([k,l]) => (
                  <button key={k} className="btn-sm" style={{ background: purchaseFilter === k ? 'var(--burnt-lt)' : 'transparent', color: purchaseFilter === k ? 'var(--burnt)' : 'var(--text-sub)', fontWeight: purchaseFilter === k ? 700 : 400 }}
                    onClick={() => setPurchaseFilter(purchaseFilter === k ? '' : k)}>{l}</button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {purchaseReqs.filter(p => {
                  if (!purchaseFilter || ['all','draft','pending','approved','ordered','received'].includes(purchaseFilter) === false) return true;
                  if (purchaseFilter === 'draft') return p.status === 'Draft';
                  if (purchaseFilter === 'pending') return p.status === 'Pending Manager Approval';
                  if (purchaseFilter === 'approved') return p.status === 'Approved';
                  if (purchaseFilter === 'ordered') return p.status === 'Ordered';
                  if (purchaseFilter === 'received') return p.status === 'Received';
                  return true;
                }).length === 0 ? <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No purchase requests</div></div>
                : purchaseReqs.filter(p => {
                    if (!purchaseFilter || ['all','draft','pending','approved','ordered','received'].includes(purchaseFilter) === false) return true;
                    if (purchaseFilter === 'draft') return p.status === 'Draft';
                    if (purchaseFilter === 'pending') return p.status === 'Pending Manager Approval';
                    if (purchaseFilter === 'approved') return p.status === 'Approved';
                    if (purchaseFilter === 'ordered') return p.status === 'Ordered';
                    if (purchaseFilter === 'received') return p.status === 'Received';
                    return true;
                  }).map(p => (
                  <div key={p.id} className="card" style={{ borderLeft: `4px solid ${p.priority === 'Urgent' ? '#A32A22' : p.priority === 'High' ? '#C46A35' : p.priority === 'Medium' ? '#7A3B15' : '#6B7280'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{p.id}</span>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{p.itemName}</span>
                          {p.priority === 'Urgent' && <span className="badge" style={{ background: '#A32A22', color: '#fff', fontSize: 8, padding: '1px 6px' }}>URGENT</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{p.description}</div>
                        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-sub)', flexWrap: 'wrap', marginBottom: 4 }}>
                          <span> {p.department}</span>
                          <span> Qty: {p.quantity}</span>
                          <span> {formatCurrency(p.totalCost)} ({formatCurrency(p.estimatedCost)}/unit)</span>
                          <span> {p.requestedDate}</span>
                          <span> {p.requestedBy}</span>
                        </div>
                        {p.attachments.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 4 }}>
                            {p.attachments.map((a, i) => <span key={i} className="badge badge-blue" style={{ fontSize: 9, padding: '2px 8px' }}> {a.name}</span>)}
                          </div>
                        )}
                        {p.notes && <div style={{ fontSize: 10, color: 'var(--text-sub)', fontStyle: 'italic' }}> {p.notes}</div>}
                        {p.approvedBy && <div style={{ fontSize: 10, color: '#2E6B4F', marginTop: 2 }}> Approved by {p.approvedBy} on {p.approvedDate}</div>}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', marginLeft: 12 }}>
                        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-main)' }}>{formatCurrency(p.totalCost)}</div>
                        {statusBadge(p.status)}
                      </div>
                    </div>
                    {/* Actions */}
                    <div style={{ display: 'flex', gap: 6, marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                      {p.status === 'Pending Manager Approval' && isManager && (
                        <>
                          <button className="btn-submit" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => {
                            setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Approved', approvedBy: currentUser?.name || '', approvedDate: today() } : x));
                            deductBudget(p.department, p.totalCost, p.id, `Purchase: ${p.itemName}`, currentUser?.name || '');
                            addActivity('Budget', `Purchase approved: ${p.itemName}`, p.department, p.totalCost, `${p.id} approved by ${currentUser?.name}`);
                          }}> Approve</button>
                          <button className="btn-danger" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => {
                            setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Rejected' } : x));
                          }}> Reject</button>
                        </>
                      )}
                      {p.status === 'Approved' && <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Ordered' } : x))}> Mark Ordered</button>}
                      {p.status === 'Ordered' && <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Received' } : x))}> Mark Received</button>}
                      {p.status === 'Draft' && <button className="btn-sm" onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Pending Manager Approval' } : x))}> Submit for Approval</button>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── PETTY CASH ─── */}
          {view === 'pettycash' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Petty Cash Management</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    if (!pettyCashHistory.length) return;
                    printContent('Petty Cash History',
                      `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Category</th><th>Amount</th><th>Receipt</th></tr></thead>
                      <tbody>${pettyCashHistory.map(e => `<tr><td>${e.date}</td><td>${e.type === 'topup' ? 'Top Up' : 'Expense'}</td><td>${e.description}</td><td>${e.category || '—'}</td><td>${formatCurrency(e.amount)}</td><td>${e.receiptNo || '—'}</td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Current Balance: ${formatCurrency(pettyCashBalance)} · Total Top Ups: ${formatCurrency(pettyCashHistory.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0))} · Total Expenses: ${formatCurrency(pettyCashHistory.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0))}</p></div>`);
                  }}></button>
                  {isFinanceAdmin && <button className="btn-primary" style={{ background: '#A85622' }} onClick={() => { setEditId(null); setShowForm('petty-topup'); }}> Top Up</button>}
                  <button className="btn-primary" style={{ background: '#005172' }} onClick={() => { setEditId(null); setShowForm('petty-expense'); }}> Record Expense</button>
                </div>
              </div>

              {/* Petty Cash Dashboard */}
              {(() => {
                const totalTopUps = pettyCashHistory.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0);
                const totalExpenses = pettyCashHistory.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
                const lastTopup = pettyCashHistory.filter(e => e.type === 'topup').sort((a, b) => b.date.localeCompare(a.date))[0];
                const months = [...new Set(pettyCashHistory.map(e => {
                  const p = e.date.split('-');
                  if (p[0].length === 4) return `${p[0]}-${p[1]}`;
                  return `${p[2]}-${p[1]}`;
                }))].sort().reverse();
                const filterMonth = pettyMonthFilter;
                const filtered = filterMonth
                  ? pettyCashHistory.filter(e => {
                      const p = e.date.split('-');
                      if (p[0].length === 4) return `${p[0]}-${p[1]}` === filterMonth;
                      return `${p[2]}-${p[1]}` === filterMonth;
                    })
                  : pettyCashHistory;
                const monthTopUps = filtered.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0);
                const monthExpenses = filtered.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
                return <>
                  {/* Stats Row */}
                  <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                    <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #2E6B4F' }}>
                      <div className="stat-icon"></div>
                      <div data-metric-value className="stat-val" style={{ color: '#2E6B4F', fontSize: 22 }}>{formatCurrency(totalTopUps)}</div>
                      <div data-metric-label className="stat-lbl">Total Top Ups</div>
                    </DashboardMetric>
                    <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #A32A22' }}>
                      <div className="stat-icon"></div>
                      <div data-metric-value className="stat-val" style={{ color: '#A32A22', fontSize: 22 }}>{formatCurrency(totalExpenses)}</div>
                      <div data-metric-label className="stat-lbl">Total Expenses</div>
                    </DashboardMetric>
                    <DashboardMetric className="stat-tile" style={{ borderTop: '3px solid #005172' }}>
                      <div className="stat-icon"></div>
                      <div data-metric-value className="stat-val" style={{ color: '#005172', fontSize: 22 }}>{lastTopup ? lastTopup.date : '—'}</div>
                      <div data-metric-label className="stat-lbl">Last Top Up Date</div>
                    </DashboardMetric>
                    <DashboardMetric className="stat-tile" style={{ borderTop: `3px solid ${pettyCashBalance < 1000 ? '#A32A22' : '#2E6B4F'}` }}>
                      <div className="stat-icon"></div>
                      <div data-metric-value className="stat-val" style={{ color: pettyCashBalance < 1000 ? '#A32A22' : '#2E6B4F', fontSize: 22 }}>{formatCurrency(pettyCashBalance)}</div>
                      <div data-metric-label className="stat-lbl">Current Balance</div>
                    </DashboardMetric>
                  </DashboardMetricGrid>
                  {pettyCashBalance < 1000 && <div style={{ fontSize: 12, color: '#A32A22', marginBottom: 12, textAlign: 'center' }}> Low balance — Please top up</div>}
                  {pettyCashBalance < 5000 && pettyCashBalance >= 1000 && <div style={{ fontSize: 11, color: '#C46A35', marginBottom: 12, textAlign: 'center' }}> Balance running low</div>}

                  {/* Month Filter */}
                  <div className="card" style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-sub)' }}>Filter by Month:</span>
                      <select className="form-select" style={{ width: 180, fontSize: 11 }} value={pettyMonthFilter || ''} onChange={e => setPettyMonthFilter(e.target.value || null)}>
                        <option value="">All Months</option>
                        {months.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                      {filterMonth && (
                        <div style={{ display: 'flex', gap: 16, fontSize: 11, color: 'var(--text-sub)' }}>
                          <span>Top Ups: <strong style={{ color: '#2E6B4F' }}>{formatCurrency(monthTopUps)}</strong></span>
                          <span>Expenses: <strong style={{ color: '#A32A22' }}>{formatCurrency(monthExpenses)}</strong></span>
                          <span>Net: <strong style={{ color: monthTopUps - monthExpenses >= 0 ? '#2E6B4F' : '#A32A22' }}>{formatCurrency(monthTopUps - monthExpenses)}</strong></span>
                        </div>
                      )}
                      {filterMonth && <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setPettyMonthFilter(null)}>Clear</button>}
                    </div>
                  </div>
                </>;
              })()}

              {/* Petty Cash Transaction History */}
              <div className="card">
                <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span> Transaction History{selectedDate ? ` · ${selectedDate}` : ''}</span>
                  {selectedDate && <button className="btn-sm" onClick={() => setSelectedDate(null)}>Clear Filter</button>}
                </div>
                {(() => {
                  const filtered = pettyCashHistory.filter(e => {
                    if (selectedDate) {
                      const nd = e.date.split('-').reverse().join('-');
                      if (e.date !== selectedDate && nd !== selectedDate) return false;
                    }
                    if (pettyMonthFilter) {
                      const p = e.date.split('-');
                      const em = p[0].length === 4 ? `${p[0]}-${p[1]}` : `${p[2]}-${p[1]}`;
                      if (em !== pettyMonthFilter) return false;
                    }
                    return true;
                  });
                  if (filtered.length === 0) return <div style={{ fontSize: 12, color: 'var(--muted)', padding: 16, textAlign: 'center' }}>{selectedDate ? 'No transactions on this date' : 'No transactions yet'}</div>;
                  return <>
                    <div style={{ display: 'grid', gridTemplateColumns: '90px 110px 1fr 80px 100px', gap: 8, padding: '8px 12px', background: 'var(--row-hover)', borderRadius: '8px 8px 0 0', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      <div>Date</div>
                      <div>Receipt #</div>
                      <div>Description</div>
                      <div>Category</div>
                      <div style={{ textAlign: 'right' }}>Amount</div>
                    </div>
                    <div style={{ maxHeight: 400, overflowY: 'auto' }}>
                    {filtered.map((e, i) => (
                      <div key={`${e.date}-${e.amount}-${i}`}
                        onClick={() => setPettyDetail(e)}
                        style={{ display: 'grid', gridTemplateColumns: '90px 110px 1fr 80px 100px', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 11, cursor: 'pointer', transition: 'background .1s', alignItems: 'center' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--row-hover)')}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}>
                        <div style={{ color: 'var(--text-sub)' }}>{e.date}</div>
                        <div style={{ color: 'var(--text-sub)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.receiptNo || '—'}</div>
                        <div style={{ fontWeight: 500, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.description}</div>
                        <div><span className="badge badge-gray" style={{ fontSize: 9 }}>{e.category || '—'}</span></div>
                        <div style={{ textAlign: 'right', fontWeight: 700, color: e.type === 'topup' ? '#2E6B4F' : '#A32A22' }}>{e.type === 'topup' ? '+' : '-'}{formatCurrency(e.amount)}</div>
                      </div>
                    ))}
                    </div>
                  </>;
                })()}
              </div>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <CalendarView
              moduleName="Finance"
              lsKey="fin_calendar"
              eventTypes={[
                { type: 'Budget Review', color: '#2E6B4F', icon: '' },
                { type: 'Payment Due', color: '#C53030', icon: '' },
                { type: 'Audit', color: '#005172', icon: '' },
                { type: 'Report', color: '#A85622', icon: '' },
                { type: 'Petty Cash', color: '#0A3E56', icon: '' },
              ]}
              onDateClick={(date) => setSelectedDate(date)}
              extraEvents={pettyCashHistory.map(e => ({
                title: `${e.type === 'topup' ? '+' : '-'}${formatCurrency(e.amount)} · ${e.description}`,
                date: e.date.includes('-') && e.date.split('-')[0].length === 4 ? e.date : e.date.split('-').reverse().join('-'),
                type: 'Petty Cash',
                description: `${e.category || ''}${e.receiptNo ? ` · Receipt: ${e.receiptNo}` : ''}`,
              }))}
            />
          )}

          {/* ─── ACTIVITY ─── */}
          {view === 'activity' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Finance Activity Log ({activities.length})</div>
                <button className="btn-sm" onClick={() => printContent('Finance Activity Log',
                  `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Department</th><th>Amount</th><th>User</th></tr></thead>
                  <tbody>${activities.map(a => `<tr><td>${a.date}</td><td>${a.type}</td><td>${a.description}</td><td>${a.department}</td><td>${formatCurrency(a.amount)}</td><td>${a.user}</td></tr>`).join('')}</tbody></table>`)}></button>
              </div>

              {/* Summary Cards */}
              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '', label: 'LPOs Created', value: activities.filter(a => a.type === 'LPO').length, color: '#005172' },
                  { icon: '', label: 'Budget Actions', value: activities.filter(a => a.type === 'Budget').length, color: '#2E6B4F' },
                  { icon: '', label: 'Payments', value: activities.filter(a => a.type === 'Payment').length, color: '#13262D' },
                  { icon: '', label: 'Other Actions', value: activities.filter(a => !['LPO', 'Budget', 'Payment'].includes(a.type)).length, color: '#7A3B15' },
                ].map(s => (
                  <DashboardMetric key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}` }}>
                    <div className="stat-icon">{s.icon}</div>
                    <div data-metric-value className="stat-val" style={{ color: s.color }}>{s.value}</div>
                    <div data-metric-label className="stat-lbl">{s.label}</div>
                  </DashboardMetric>
                ))}
              </DashboardMetricGrid>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {activities.length === 0 ? <div className="placeholder"><div className="ph-title">No activity recorded yet</div></div>
                : activities.map((a, i) => (
                    <div key={`${a.id}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 8, background: 'var(--row-hover)', border: '1px solid var(--border)', fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flex: 1 }}>
                        <span style={{ fontSize: 18 }}>{a.type === 'Budget' ? '' : a.type === 'LPO' ? '' : a.type === 'Payment' ? '' : a.type === 'Invoice' ? '' : a.type === 'Subscription' ? '' : ''}</span>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{a.description}</div>
                          <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{a.details}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0 }}>
                        <span style={{ fontWeight: 700, color: a.type === 'Payment' ? '#2E6B4F' : 'var(--text-main)' }}>{a.amount > 0 ? formatCurrency(a.amount) : '—'}</span>
                        <span style={{ color: 'var(--muted)' }}>{a.department}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.date}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.user}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}
          {view === 'finreq' && <FinanceRequestWorkflow />}
          {view === 'lpos' && <LPOSystem />}
          {view === 'lpo-mgmt' && <LPOManagementSystem />}
          {view === 'procurement' && <Procurement embedded />}
          {view === 'accounting' && <Accounting embedded />}
          {view === 'receivables' && <ReceivablesCenter />}
          {view === 'payables' && <PayablesCenter />}
          {view === 'banking' && <BankingCenter />}
          {view === 'fixedassets' && <FixedAssetsCenter />}
          {view === 'statements' && <FinancialStatements />}
        </div>
      </div>

      {/* ─── FORMS ─── */}
      {showForm === 'budget' && (
        <BudgetForm editBudget={editId ? budgets.find(b => b.id === editId) : null} presetDept={budgetFormDept} onSave={(b) => {
          if (editId) {
            setBudgets(prev => prev.map(x => x.id === editId ? b : x));
            setBudgetHistory(prev => [{ id: `BH-${Date.now()}-${prev.length}`, budgetId: editId, date: today(), requestId: '', amount: b.totalAllocated, department: b.department, action: 'Adjustment', description: 'Budget updated', approvedBy: currentUser?.name || '' }, ...prev]);
          } else {
            const id = `BGT-${Date.now()}`;
            setBudgets(prev => [{ ...b, id }, ...prev]);
            setBudgetHistory(prev => [{ id: `BH-${Date.now()}-${prev.length}`, budgetId: id, date: today(), requestId: '', amount: b.totalAllocated, department: b.department, action: 'Allocation', description: 'Budget created', approvedBy: currentUser?.name || '' }, ...prev]);
          }
          setEditId(null); setShowForm(null); setBudgetFormDept(null);
        }} onClose={() => { setShowForm(null); setEditId(null); setBudgetFormDept(null); }} />
      )}

      {showForm === 'purchase' && (
        <PurchaseForm editPurchase={editId ? purchaseReqs.find(p => p.id === editId) : null} onSave={(p) => {
          if (editId) {
            setPurchaseReqs(prev => prev.map(x => x.id === editId ? p : x));
            setEditId(null);
          } else {
            setPurchaseReqs(prev => [{ ...p, id: `PR-${String(purchaseReqs.length + 1).padStart(3, '0')}` }, ...prev]);
          }
          setShowForm(null);
          addActivity('LPO', `Purchase request created: ${p.itemName}`, p.department, p.totalCost, `${p.id} for ${p.quantity} units`);
        }} onClose={() => { setShowForm(null); setEditId(null); }} />
      )}

      {showForm === 'petty-topup' && (
        <PettyCashForm mode="topup" onSave={(entry) => {
          setPettyCashBalance(prev => prev + entry.amount);
          setPettyCashHistory(prev => [entry, ...prev]);
          setShowForm(null);
          addActivity('Budget', `Petty cash top up: ${formatCurrency(entry.amount)}`, 'Finance', entry.amount, `New balance: ${formatCurrency(pettyCashBalance + entry.amount)}`);
        }} onClose={() => setShowForm(null)} />
      )}

      {showForm === 'petty-expense' && (
        <PettyCashForm mode="expense" onSave={(entry) => {
          if (entry.amount > pettyCashBalance) { alert('Insufficient petty cash balance!'); return; }
          setPettyCashBalance(prev => prev - entry.amount);
          setPettyCashHistory(prev => [entry, ...prev]);
          setShowForm(null);
          const dept = entry.department || 'Finance';
          deductBudget(dept, entry.amount, `PC-${Date.now()}`, `Petty Cash: ${entry.description}`, currentUser?.name || '');
          addActivity('Budget', `Petty cash expense: ${entry.description}`, dept, entry.amount, `Expense: ${entry.category} by ${currentUser?.name}`);
        }} onClose={() => setShowForm(null)} />
      )}

      {/* Petty Cash Detail */}
      {pettyDetail && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setPettyDetail(null)}>
          <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> Petty Cash Entry Details</div>
              <button className="form-close" onClick={() => setPettyDetail(null)}>✕</button>
            </div>
            <div className="form-body">
              <DetailRow label="Date" value={pettyDetail.date} />
              <DetailRow label="Type" value={pettyDetail.type === 'topup' ? 'Top Up' : 'Expense'} />
              <DetailRow label="Amount" value={formatCurrency(pettyDetail.amount)} />
              <DetailRow label="Description" value={pettyDetail.description} />
              <DetailRow label="Category" value={pettyDetail.category || '—'} />
              <DetailRow label="Receipt No." value={pettyDetail.receiptNo || '—'} />
              <DetailRow label="Department" value={pettyDetail.department || '—'} />
              {pettyDetail.files && pettyDetail.files.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Attachments</div>
                  {pettyDetail.files.map((f, i) => <div key={i} style={{ fontSize: 11, color: 'var(--text-main)' }}>📎 {f.name}</div>)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Budget Form ── */
function BudgetForm({ editBudget, presetDept, onSave, onClose }: { editBudget?: FinanceBudget | null; presetDept?: string | null; onSave: (b: FinanceBudget) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [department, setDepartment] = useState(editBudget?.department || presetDept || '');
  const [totalAllocated, setTotalAllocated] = useState(String(editBudget?.totalAllocated ?? ''));
  const [description, setDescription] = useState(editBudget?.description || '');
  const [fiscalYear, setFiscalYear] = useState(editBudget?.fiscalYear || new Date().getFullYear());
  const fiscalMonth = new Date().getMonth() + 1;
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!department || totalAllocated === '' || Number(totalAllocated) < 0) return;
    const amount = Number(totalAllocated);
    onSave({
      id: editBudget?.id || '', department, fiscalYear, fiscalMonth,
      totalAllocated: amount, usedAmount: editBudget?.usedAmount || 0,
      remainingAmount: amount - (editBudget?.usedAmount || 0) - (editBudget?.pendingAmount || 0),
      pendingAmount: editBudget?.pendingAmount || 0,
      status: 'Active', description, attachmentName: '', attachmentData: '',
      createdBy: editBudget?.createdBy || '', createdAt: editBudget?.createdAt || today(),
      approvedBy: editBudget?.approvedBy || '', approvedAt: editBudget?.approvedAt || '',
      files: [...files, ...filesB, ...filesC],
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editBudget ? ' Edit Budget' : ' Create Budget'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                <option value="">Select Department</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Total Allocated (AED) *</label>
              <input className="form-input" type="number" min={0} step={1000} value={totalAllocated} onChange={e => setTotalAllocated(e.target.value)} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Fiscal Year</label>
              <input className="form-input" type="number" value={fiscalYear} onChange={e => setFiscalYear(Number(e.target.value))} />
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description</label>
            <textarea className="form-input" value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Budget purpose and notes..." />
          </div>
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editBudget ? 'Update' : 'Create'} Budget</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Purchase Request Form ── */
function PurchaseForm({ editPurchase, onSave, onClose }: { editPurchase?: PurchaseRequest | null; onSave: (p: PurchaseRequest) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [itemName, setItemName] = useState(editPurchase?.itemName || '');
  const [description, setDescription] = useState(editPurchase?.description || '');
  const [quantity, setQuantity] = useState(editPurchase?.quantity || 1);
  const [estimatedCost, setEstimatedCost] = useState(editPurchase?.estimatedCost || 0);
  const [department, setDepartment] = useState(editPurchase?.department || '');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editPurchase?.priority || 'Medium');
  const [notes, setNotes] = useState(editPurchase?.notes || '');
  const [attachName, setAttachName] = useState(editPurchase?.attachments[0]?.name || '');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName || !quantity || !estimatedCost || !department) return;
    const attachments = attachName ? [{ name: attachName, dataUrl: '' }] : [];
    onSave({
      id: editPurchase?.id || '', itemName, description, quantity, estimatedCost,
      totalCost: quantity * estimatedCost, department, priority,
      status: editPurchase?.status || 'Draft',
      requestedBy: editPurchase?.requestedBy || '',
      requestedDate: editPurchase?.requestedDate || today(),
      approvedBy: editPurchase?.approvedBy || '',
      approvedDate: editPurchase?.approvedDate || '',
      attachments, notes, files: [...files, ...filesB, ...filesC],
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editPurchase ? ' Edit Purchase Request' : ' New Purchase Request'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Item Name *</label><input className="form-input" value={itemName} onChange={e => setItemName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                <option value="">Select</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Quantity *</label><input className="form-input" type="number" min={1} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Est. Cost per Unit (AED) *</label><input className="form-input" type="number" min={0} step={10} value={estimatedCost || ''} onChange={e => setEstimatedCost(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          {quantity > 0 && estimatedCost > 0 && (
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)', textAlign: 'center', padding: '8px 0', background: 'var(--row-hover)', borderRadius: 8, marginBottom: 8 }}>
              Total Estimated: {formatCurrency(quantity * estimatedCost)}
            </div>
          )}
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={description} onChange={e => setDescription(e.target.value)} rows={2} /></div>
          <div className="form-group"><label className="form-label"> Attachment (Quotation/Spec)</label><input className="form-input" value={attachName} onChange={e => setAttachName(e.target.value)} placeholder="File name..." /></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Justification, delivery address, etc." /></div>
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editPurchase ? 'Update' : 'Create'} Request</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Petty Cash Form ── */
function PettyCashForm({ mode, onSave, onClose }: { mode: 'topup' | 'expense'; onSave: (e: PettyCashEntry) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [minimized, setMinimized] = useState(false);
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Office Supplies');
  const [receiptNo, setReceiptNo] = useState('');
  const [department, setDepartment] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !description) return;
    if (mode === 'expense' && !department) { alert('Please select a department'); return; }
    onSave({ type: mode, amount, description, date: today(), category: mode === 'topup' ? 'Top Up' : category, receiptNo, department: mode === 'expense' ? department : undefined, files: [...files, ...filesB, ...filesC] });
  };

  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{mode === 'topup' ? ' Petty Cash Top Up' : ' Record Expense'}</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Amount (AED) *</label><input className="form-input" type="number" min={1} step={10} value={amount || ''} onChange={e => setAmount(Number(e.target.value))} required /></div>
          <div className="form-group"><label className="form-label">Description *</label><input className="form-input" value={description} onChange={e => setDescription(e.target.value)} required placeholder={mode === 'topup' ? 'Source of funds' : 'What was purchased?'} /></div>
          {mode === 'expense' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Department *</label>
                <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                  <option value="">Select Dept</option>
                  {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Category</label>
                <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="Office Supplies">Office Supplies</option><option value="Transport">Transport</option>
                  <option value="Meals">Meals</option><option value="Maintenance">Maintenance</option><option value="Other">Other</option>
                </select>
              </div>
            </div>
          )}
          {mode === 'expense' && (
            <div className="form-group"><label className="form-label">Receipt No.</label><input className="form-input" value={receiptNo} onChange={e => setReceiptNo(e.target.value)} /></div>
          )}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{mode === 'topup' ? 'Top Up' : 'Record Expense'}</button></div>
        </form>
        )}
      </div>
    </div>
  );
}

const DetailRow = ({ label, value }: { label: string; value: string }) => (
  <div style={{ display: 'flex', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
    <div style={{ width: 140, fontWeight: 600, color: 'var(--text-sub)', flexShrink: 0 }}>{label}</div>
    <div style={{ flex: 1, color: 'var(--text-main)', wordBreak: 'break-word' }}>{value}</div>
  </div>
);
