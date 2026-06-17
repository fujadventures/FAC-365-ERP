'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import {
  INITIAL_LPO_DATA, INITIAL_BUDGET_DATA, INITIAL_FINANCE_BUDGETS,
  INITIAL_BUDGET_HISTORY, INITIAL_FINANCE_ACTIVITIES,
  INITIAL_FINANCE_CALENDAR_EVENTS, INITIAL_PURCHASE_REQUESTS,
  SUPPLIERS, ORG_DEPARTMENTS_FINANCE,
} from '@/data/finance';
import type {
  LPO, LPOAttachment, FinanceBudget, BudgetHistoryEntry,
  FinanceActivity, FinanceCalendarEvent, PurchaseRequest,
  PettyCashEntry,
} from '@/types';

type View = 'dashboard' | 'budget' | 'lpos' | 'purchases' | 'pettycash' | 'calendar' | 'activity';
type LPOView = 'all' | 'pending' | 'approved' | 'paid';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊' },
  { id: 'budget', label: 'Budget', icon: '💰' },
  { id: 'lpos', label: 'LPO System', icon: '📦' },
  { id: 'purchases', label: 'Purchase Requests', icon: '🛒' },
  { id: 'pettycash', label: 'Petty Cash', icon: '💵' },
  { id: 'calendar', label: 'Calendar', icon: '📅' },
  { id: 'activity', label: 'Activity Log', icon: '📜' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {} // prettier-ignore
};

const LS = { BUDGETS: 'fin_budgets', LPOS: 'fin_lpos', HISTORY: 'fin_history', ACTIVITIES: 'fin_activities', CALENDAR: 'fin_calendar', PURCHASES: 'fin_purchases', PETTY: 'fin_petty' };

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
  const { currentUser } = useERP();
  const [view, setView] = useState<View>('dashboard');
  const [lpoFilter, setLpoFilter] = useState<LPOView>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [budgets, setBudgets] = useState<FinanceBudget[]>(() => loadPersisted(LS.BUDGETS, INITIAL_FINANCE_BUDGETS));
  const [lpos, setLpos] = useState<LPO[]>(() => loadPersisted(LS.LPOS, INITIAL_LPO_DATA));
  const [budgetHistory, setBudgetHistory] = useState<BudgetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, INITIAL_BUDGET_HISTORY));
  const [activities, setActivities] = useState<FinanceActivity[]>(() => loadPersisted(LS.ACTIVITIES, INITIAL_FINANCE_ACTIVITIES));
  const [calendarEvents, setCalendarEvents] = useState<FinanceCalendarEvent[]>(() => loadPersisted(LS.CALENDAR, INITIAL_FINANCE_CALENDAR_EVENTS));
  const [purchaseReqs, setPurchaseReqs] = useState<PurchaseRequest[]>(() => loadPersisted(LS.PURCHASES, INITIAL_PURCHASE_REQUESTS));
  const [pettyCashBalance, setPettyCashBalance] = useState(15000);
  const [pettyCashHistory, setPettyCashHistory] = useState<PettyCashEntry[]>(() => loadPersisted(LS.PETTY, []));

  const [showForm, setShowForm] = useState<'budget' | 'lpo' | 'purchase' | 'petty-topup' | 'petty-expense' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [budgetDeptFilter, setBudgetDeptFilter] = useState<string | null>(null);

  useEffect(() => { savePersisted(LS.BUDGETS, budgets); }, [budgets]);
  useEffect(() => { savePersisted(LS.LPOS, lpos); }, [lpos]);
  useEffect(() => { savePersisted(LS.HISTORY, budgetHistory); }, [budgetHistory]);
  useEffect(() => { savePersisted(LS.ACTIVITIES, activities); }, [activities]);
  useEffect(() => { savePersisted(LS.CALENDAR, calendarEvents); }, [calendarEvents]);
  useEffect(() => { savePersisted(LS.PURCHASES, purchaseReqs); }, [purchaseReqs]);
  useEffect(() => { savePersisted(LS.PETTY, pettyCashHistory); }, [pettyCashHistory]);

  const isFinanceAdmin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const addActivity = useCallback((type: FinanceActivity['type'], desc: string, dept: string, amount: number, details: string) => {
    setActivities(prev => [{ id: `FA-${Date.now()}`, date: today(), type, description: desc, department: dept, amount, user: currentUser?.name || '', details }, ...prev]);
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
  const pendingLPOs = lpos.filter(l => l.status === 'Manager Approval' || l.status === 'Finance Approval');
  const activeLPOs = lpos.filter(l => l.status !== 'Paid' && l.status !== 'Rejected');
  const paidLPOs = lpos.filter(l => l.status === 'Paid');

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const filteredLpos = useMemo(() => {
    let items = lpos;
    if (lpoFilter === 'pending') items = items.filter(l => l.status === 'Manager Approval' || l.status === 'Finance Approval');
    else if (lpoFilter === 'approved') items = items.filter(l => l.status === 'Approved');
    else if (lpoFilter === 'paid') items = items.filter(l => l.status === 'Paid');
    if (searchTerm) items = items.filter(l =>
      l.supplier.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.dept.toLowerCase().includes(searchTerm.toLowerCase())
    );
    return items;
  }, [lpos, lpoFilter, searchTerm]);

  const calEvents = useMemo(() => {
    return calendarEvents.filter(e => {
      const d = new Date(e.date);
      return d.getMonth() === calMonth && d.getFullYear() === calYear;
    });
  }, [calendarEvents, calMonth, calYear]);

  const handleApproveManager = (id: string) => {
    setLpos(prev => prev.map(l => l.id === id ? { ...l, status: 'Finance Approval', managerApproval: 'Approved', approvedByManager: currentUser?.name || '' } : l));
    const lpo = lpos.find(l => l.id === id);
    if (lpo) addActivity('LPO', `Manager approved LPO ${id}`, lpo.dept, lpo.amount, `${id} approved by ${currentUser?.name}`);
  };

  const handleApproveFinance = (id: string) => {
    setLpos(prev => prev.map(l => l.id === id ? { ...l, status: 'Approved', financeApproval: 'Approved', approvedByFinance: currentUser?.name || '' } : l));
    const lpo = lpos.find(l => l.id === id);
    if (lpo) {
      deductBudget(lpo.dept, lpo.amount, id, lpo.description, currentUser?.name || '');
      addActivity('Payment', `Finance approved LPO ${id}`, lpo.dept, lpo.amount, `${id} approved for payment`);
    }
  };

  const handleMarkPaid = (id: string) => {
    setLpos(prev => prev.map(l => l.id === id ? { ...l, status: 'Paid', paymentStatus: 'Paid', closedDate: today() } : l));
    const lpo = lpos.find(l => l.id === id);
    if (lpo) addActivity('Payment', `Payment completed for ${id}`, lpo.dept, lpo.amount, `${id} paid to ${lpo.supplier}`);
  };

  const handleReject = (id: string) => {
    setLpos(prev => prev.map(l => l.id === id ? { ...l, status: 'Rejected' } : l));
    const lpo = lpos.find(l => l.id === id);
    if (lpo) addActivity('LPO', `LPO ${id} rejected`, lpo.dept, lpo.amount, `${id} was rejected`);
  };

  const printContent = (title: string, bodyHtml: string) => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
      <style> *{box-sizing:border-box;margin:0;padding:0} body{font-family:'Segoe UI',Arial,sans-serif;padding:30px 40px;color:#1a1a1a;line-height:1.5}
      h1{font-size:22px;margin-bottom:6px;color:#005172} .header{text-align:center;margin-bottom:24px;border-bottom:3px solid #005172;padding-bottom:14px}
      .meta{display:flex;gap:20px;font-size:12px;color:#555;margin-bottom:18px;flex-wrap:wrap}
      table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13px} th,td{padding:8px 12px;text-align:left;border-bottom:1px solid #ddd}
      th{background:#005172;color:#fff;font-weight:600;font-size:12px} tr:nth-child(even){background:#f9f9f9}
      .section{margin:18px 0} .section h3{font-size:15px;color:#005172;margin-bottom:8px;border-bottom:1px solid #ddd;padding-bottom:4px}
      .badge{display:inline-block;padding:2px 10px;border-radius:10px;font-size:11px;font-weight:600}
      .badge-green{background:#D1FAE5;color:#065F46} .badge-red{background:#FEE2E2;color:#991B1B}
      .badge-gold{background:#FEF3C7;color:#92400E} .badge-blue{background:#DBEAFE;color:#1E40AF}
      .footer{margin-top:30px;padding-top:12px;border-top:1px solid #ccc;font-size:11px;color:#888;text-align:center}
      @media print{body{padding:20px}}
      </style></head><body>
      <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · Generated ${now()}</div></div>
      ${bodyHtml}<div class="footer">Finance Module · Fujairah Adventures Centre ERP</div>
      <script>window.print()</script></body></html>`);
    w.document.close();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: "'Playfair Display', serif" }}>💰 Finance Department</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>Budget Management • LPO System • Payments • Financial Control</div>
        </div>
        <input className="form-input" placeholder="Search..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={{ width: 180, padding: '5px 10px', fontSize: 11 }} />
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        <div style={{ width: 160, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {VIEWS.map(v => (
              <button key={v.id} onClick={() => setView(v.id)} style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
                border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                background: view === v.id ? 'var(--burnt-lt)' : 'transparent',
                color: view === v.id ? 'var(--burnt)' : 'var(--text-sub)',
                fontWeight: view === v.id ? 700 : 500, fontSize: 11, fontFamily: 'inherit',
                textAlign: 'left', transition: 'all .1s',
              }}>
                <span>{v.icon}</span><span>{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 18 }}>
                {[
                  { icon: '💰', value: formatCurrency(totalBudget), label: 'Total Budget', color: '#005172' },
                  { icon: '💸', value: formatCurrency(totalUsed), label: 'Total Expenses', color: '#B83030' },
                  { icon: '✅', value: pendingLPOs.length, label: 'Pending Approvals', color: '#EA580C' },
                  { icon: '📦', value: activeLPOs.length, label: 'Active LPOs', color: '#1A6B4A' },
                  { icon: '📊', value: formatCurrency(totalRemaining), label: 'Remaining Budget', color: '#4B471A' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}` }}>
                    <div className="stat-icon">{s.icon}</div>
                    <div className="stat-val" style={{ color: s.color }}>{typeof s.value === 'number' ? s.value : s.value}</div>
                    <div className="stat-lbl">{s.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
                {isFinanceAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('budget'); }}>💰 Create Budget</button>}
                <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#005172,#006B97)' }} onClick={() => { setEditId(null); setShowForm('lpo'); }}>📦 New LPO</button>
                <button className="btn-sm" onClick={() => { setView('lpos'); setLpoFilter('pending'); }}>⏳ Pending LPOs ({pendingLPOs.length})</button>
                <button className="btn-sm" onClick={() => { setView('budget'); }}>💰 Budget Overview</button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                {/* Department Budget Utilization */}
                <div className="card">
                  <div className="card-title">📊 Department Budget Utilization</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {budgets.slice(0, 7).map(b => {
                      const pct = b.totalAllocated > 0 ? Math.min((b.usedAmount / b.totalAllocated) * 100, 100) : 0;
                      const pctPending = b.totalAllocated > 0 ? (b.pendingAmount / b.totalAllocated) * 100 : 0;
                      return (
                        <div key={b.department}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{b.department}</span>
                            <span style={{ color: 'var(--text-sub)' }}>{formatCurrency(b.usedAmount)} / {formatCurrency(b.totalAllocated)}</span>
                          </div>
                          <div style={{ height: 10, background: 'var(--border)', borderRadius: 6, overflow: 'hidden', position: 'relative' }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: pct > 90 ? '#B83030' : pct > 70 ? '#EA580C' : '#1A6B4A', borderRadius: 6, transition: 'width .3s' }} />
                            {pctPending > 0 && <div style={{ position: 'absolute', top: 0, left: `${pct}%`, height: '100%', width: `${pctPending}%`, background: '#FCD34D', opacity: 0.6, borderRadius: 6 }} title={`Pending: ${formatCurrency(b.pendingAmount)}`} />}
                          </div>
                          <div style={{ display: 'flex', gap: 8, fontSize: 9, color: 'var(--muted)', marginTop: 2 }}>
                            <span>{pct.toFixed(0)}% used</span>
                            {b.pendingAmount > 0 && <span>+{pctPending.toFixed(0)}% pending</span>}
                            <span style={{ marginLeft: 'auto' }}>{formatCurrency(b.remainingAmount)} left</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <button className="btn-sm" style={{ marginTop: 10 }} onClick={() => setView('budget')}>View All Departments →</button>
                </div>

                {/* Recent LPO Activity */}
                <div className="card">
                  <div className="card-title">📦 Recent LPO Activity</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {lpos.slice(0, 5).map(l => (
                      <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                        onClick={() => setView('lpos')}>
                        <span style={{ fontSize: 20, color: l.status === 'Paid' ? '#1A6B4A' : l.status === 'Rejected' ? '#B83030' : '#005172' }}>📄</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.supplier} — {l.description.slice(0, 40)}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{l.id} · {l.date} · {formatCurrency(l.amount)}</div>
                        </div>
                        {statusBadge(l.status)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Activity Feed */}
              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-title">📜 Recent Activity</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {activities.slice(0, 6).map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ fontSize: 14 }}>{a.type === 'Budget' ? '💰' : a.type === 'LPO' ? '📦' : a.type === 'Payment' ? '💳' : '📄'}</span>
                        <div>
                          <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>{a.description}</span>
                          <span style={{ color: 'var(--text-sub)', marginLeft: 6 }}>— {a.department}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>{formatCurrency(a.amount)}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.date}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ─── BUDGET ─── */}
          {view === 'budget' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>💰 Budget Management — All Departments</div>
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
                  }}>🖨️</button>
                  {isFinanceAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('budget'); }}>+ Create Budget</button>}
                </div>
              </div>

              {/* Summary Bar */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                <div className="stat-tile" style={{ borderTop: '3px solid #005172' }}>
                  <div className="stat-val" style={{ color: '#005172' }}>15</div>
                  <div className="stat-lbl">Total Departments</div>
                </div>
                <div className="stat-tile" style={{ borderTop: '3px solid #1A6B4A' }}>
                  <div className="stat-val" style={{ color: '#1A6B4A' }}>{formatCurrency(totalBudget)}</div>
                  <div className="stat-lbl">Total Allocated</div>
                </div>
                <div className="stat-tile" style={{ borderTop: '3px solid #B83030' }}>
                  <div className="stat-val" style={{ color: '#B83030' }}>{formatCurrency(totalUsed)}</div>
                  <div className="stat-lbl">Total Used ({totalBudget > 0 ? ((totalUsed / totalBudget) * 100).toFixed(0) : 0}%)</div>
                </div>
                <div className="stat-tile" style={{ borderTop: '3px solid #EA580C' }}>
                  <div className="stat-val" style={{ color: '#EA580C' }}>{formatCurrency(totalRemaining)}</div>
                  <div className="stat-lbl">Total Remaining</div>
                </div>
              </div>

              {/* All Department Cards — Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {ORG_DEPARTMENTS_FINANCE.map(dept => {
                  const b = budgets.find(x => x.department === dept);
                  const allocated = b?.totalAllocated || 0;
                  const used = b?.usedAmount || 0;
                  const remaining = b?.remainingAmount || 0;
                  const pending = b?.pendingAmount || 0;
                  const pct = allocated > 0 ? Math.min((used / allocated) * 100, 100) : 0;
                  const topColor = !b ? '#D1D5DB' : pct > 90 ? '#B83030' : pct > 70 ? '#EA580C' : '#1A6B4A';
                  return (
                    <div key={dept} className="card-sm" style={{ borderTop: `3px solid ${topColor}`, opacity: b ? 1 : 0.65, cursor: 'pointer' }} onClick={() => setBudgetDeptFilter(budgetDeptFilter === dept ? null : dept)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>{dept}</div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          {b ? statusBadge(b.status) : <span className="badge badge-gray" style={{ fontSize: 8 }}>No Budget</span>}
                          {isFinanceAdmin && (
                            <button className="btn-sm" style={{ fontSize: 8, padding: '2px 6px' }}
                              onClick={() => {
                                if (b) { setEditId(b.id); setShowForm('budget'); }
                                else {
                                  const newB = { id: '', department: dept, fiscalYear: new Date().getFullYear(), fiscalMonth: 1, totalAllocated: 0, usedAmount: 0, remainingAmount: 0, pendingAmount: 0, status: 'Active' as const, description: '', attachmentName: '', attachmentData: '', createdBy: currentUser?.name || '', createdAt: today(), approvedBy: '', approvedAt: '' };
                                  setBudgets(prev => [{ ...newB, id: `BGT-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
                                  addActivity('Budget', `Budget created for ${dept}`, dept, 0, `New budget by ${currentUser?.name}`);
                                }
                              }}>✏️</button>
                          )}
                        </div>
                      </div>
                      {b && (
                        <>
                          <div style={{ height: 10, background: 'var(--border)', borderRadius: 6, overflow: 'hidden', marginBottom: 6, position: 'relative' }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: pct > 90 ? '#B83030' : pct > 70 ? '#EA580C' : '#1A6B4A', borderRadius: 6, transition: 'width .3s' }} />
                            {pending > 0 && <div style={{ position: 'absolute', top: 0, left: `${pct}%`, height: '100%', width: `${Math.min((pending / allocated) * 100, 100 - pct)}%`, background: '#FCD34D', opacity: 0.5, borderRadius: 6 }} />}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, fontSize: 11 }}>
                            <span style={{ color: 'var(--text-sub)' }}>Allocated</span>
                            <span style={{ fontWeight: 600, textAlign: 'right' }}>{formatCurrency(allocated)}</span>
                            <span style={{ color: 'var(--text-sub)' }}>Used</span>
                            <span style={{ fontWeight: 600, textAlign: 'right', color: pct > 90 ? '#B83030' : 'var(--text-main)' }}>{formatCurrency(used)} ({pct.toFixed(0)}%)</span>
                            <span style={{ color: 'var(--text-sub)' }}>Remaining</span>
                            <span style={{ fontWeight: 600, textAlign: 'right', color: remaining < 0 ? '#B83030' : '#1A6B4A' }}>{formatCurrency(remaining)}</span>
                            {pending > 0 && <><span style={{ color: 'var(--text-sub)' }}>Pending</span><span style={{ fontWeight: 600, textAlign: 'right', color: '#EA580C' }}>{formatCurrency(pending)}</span></>}
                          </div>
                          {b.description && <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>{b.description}</div>}
                          <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 4 }}>📅 {b.createdAt} · 👤 {b.createdBy || '—'}{b.approvedBy ? ` · ✅ ${b.approvedBy}` : ''}</div>
                        </>
                      )}
                      {!b && <div style={{ textAlign: 'center', padding: 14, fontSize: 11, color: 'var(--muted)' }}>No budget. Click ✏️ to create.</div>}
                    </div>
                  );
                })}
              </div>

              {/* Budget History */}
              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>📜 Budget History {budgetDeptFilter && <span style={{ fontSize: 11, color: 'var(--text-sub)', fontWeight: 400 }}>— <strong>{budgetDeptFilter}</strong></span>}</span>
                  {budgetDeptFilter && <button className="btn-sm" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => setBudgetDeptFilter(null)}>✕ Clear Filter</button>}
                </div>
                {budgetDeptFilter && (
                  <div style={{ marginBottom: 10, display: 'flex', gap: 10, fontSize: 11, flexWrap: 'wrap' }}>
                    {(() => { const d = budgetHistory.filter(h => h.department === budgetDeptFilter); const alloc = d.reduce((s, x) => s + (x.action === 'Allocation' || x.action === 'Adjustment' ? x.amount : 0), 0); const ded = d.reduce((s, x) => s + (x.action === 'Deduction' ? x.amount : 0), 0); return <><span>➕ Total Allocated: <strong style={{ color: '#1A6B4A' }}>{formatCurrency(alloc)}</strong></span><span>➖ Total Deducted: <strong style={{ color: '#B83030' }}>{formatCurrency(ded)}</strong></span><span>📄 Entries: <strong>{d.length}</strong></span></>; })()}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(budgetDeptFilter ? budgetHistory.filter(h => h.department === budgetDeptFilter) : budgetHistory).length === 0
                  ? <div style={{ fontSize: 12, color: 'var(--muted)', padding: 16, textAlign: 'center' }}>No budget history yet</div>
                  : (budgetDeptFilter ? budgetHistory.filter(h => h.department === budgetDeptFilter) : budgetHistory).map(h => (
                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', marginBottom: 4, fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ fontSize: 14 }}>{h.action === 'Allocation' ? '➕' : h.action === 'Deduction' ? '➖' : h.action === 'Adjustment' ? '🔧' : '🔄'}</span>
                        <div>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}</span>
                          <span style={{ color: 'var(--text-sub)', marginLeft: 6 }}>{h.description}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <span style={{ color: h.action === 'Deduction' ? '#B83030' : '#1A6B4A', fontWeight: 600 }}>{h.action === 'Deduction' ? '-' : '+'}{formatCurrency(h.amount)}</span>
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

          {/* ─── LPO SYSTEM ─── */}
          {view === 'lpos' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📦 LPO System ({lpos.length} total)</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(['all', 'pending', 'approved', 'paid'] as const).map(f => (
                      <button key={f} className="btn-sm" style={{ background: lpoFilter === f ? 'var(--burnt-lt)' : 'transparent', color: lpoFilter === f ? 'var(--burnt)' : 'var(--text-sub)', fontWeight: lpoFilter === f ? 700 : 400 }}
                        onClick={() => setLpoFilter(f)}>
                        {f === 'all' ? 'All' : f === 'pending' ? `Pending (${pendingLPOs.length})` : f === 'approved' ? 'Approved' : 'Paid'}
                      </button>
                    ))}
                  </div>
                  <button className="btn-sm" onClick={() => {
                    const items = lpoFilter === 'all' ? lpos : filteredLpos;
                    if (!items.length) return;
                    printContent('LPO Report',
                      `<table><thead><tr><th>ID</th><th>Supplier</th><th>Description</th><th>Dept</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
                      <tbody>${items.map(l => `<tr><td>${l.id}</td><td>${l.supplier}</td><td>${l.description}</td><td>${l.dept}</td><td>${formatCurrency(l.amount)}</td><td><span class="badge badge-${l.status === 'Paid' ? 'green' : l.status === 'Rejected' ? 'red' : 'gold'}">${l.status}</span></td><td>${l.date}</td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Total: ${items.length} · Value: ${formatCurrency(items.reduce((s, l) => s + l.amount, 0))}</p></div>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('lpo'); }}>+ New LPO</button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredLpos.length === 0 ? (
                  <div className="placeholder"><div className="ph-icon">📦</div><div className="ph-title">No LPOs found</div></div>
                ) : filteredLpos.map(l => (
                  <div key={l.id} className="card" style={{ borderLeft: `4px solid ${l.priority === 'Urgent' ? '#B83030' : l.priority === 'High' ? '#EA580C' : l.priority === 'Medium' ? '#6E6A28' : '#6B7280'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{l.id}</span>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{l.supplier}</span>
                          {l.priority === 'Urgent' && <span className="badge" style={{ background: '#B83030', color: '#fff', fontSize: 8, padding: '1px 6px' }}>URGENT</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{l.description}</div>
                        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-sub)', marginBottom: 4, flexWrap: 'wrap' }}>
                          <span>📂 {l.dept}</span>
                          <span>📁 {l.category}</span>
                          <span>📅 {l.date}</span>
                          {l.invoiceNo && <span>🧾 {l.invoiceNo}</span>}
                          <span>👤 {l.createdBy}</span>
                        </div>
                        {/* Attachments display */}
                        {l.attachments.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                            {l.attachments.map((a, i) => (
                              <span key={i} className="badge" style={{
                                background: a.category === 'Quotation' ? '#DBEAFE' : a.category === 'Approval' ? '#D1FAE5' : '#FEF3C7',
                                color: a.category === 'Quotation' ? '#1E40AF' : a.category === 'Approval' ? '#065F46' : '#92400E',
                                fontSize: 9, padding: '2px 8px',
                              }}>
                                {a.category === 'Quotation' ? '📄' : a.category === 'Approval' ? '✅' : '📎'} {a.name}
                              </span>
                            ))}
                          </div>
                        )}
                        {/* Approval chain */}
                        <div style={{ display: 'flex', gap: 8, fontSize: 10, color: 'var(--muted)', flexWrap: 'wrap' }}>
                          <span>👤 Manager: {l.managerApproval === 'Approved' ? `✅ ${l.approvedByManager}` : l.managerApproval === 'Rejected' ? '❌ Rejected' : '⏳ Pending'}</span>
                          <span>🏦 Finance: {l.financeApproval === 'Approved' ? `✅ ${l.approvedByFinance}` : l.financeApproval === 'Rejected' ? '❌ Rejected' : '⏳ Pending'}</span>
                          <span>💳 Payment: {l.paymentStatus === 'Paid' ? `✅ ${l.closedDate}` : l.paymentStatus === 'Processing' ? '⏳ Processing' : '⏳ Pending'}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', marginLeft: 12, minWidth: 100 }}>
                        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-main)' }}>{formatCurrency(l.amount)}</div>
                        {statusBadge(l.status)}
                      </div>
                    </div>
                    {/* Approval Actions */}
                    <div style={{ display: 'flex', gap: 6, marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                      {l.status === 'Manager Approval' && isManager && (
                        <>
                          <button className="btn-submit" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => handleApproveManager(l.id)}>✅ Approve (Manager)</button>
                          <button className="btn-danger" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => handleReject(l.id)}>❌ Reject</button>
                        </>
                      )}
                      {l.status === 'Finance Approval' && isFinanceAdmin && (
                        <>
                          <button className="btn-submit" style={{ fontSize: 10, padding: '4px 12px', background: '#1A6B4A' }} onClick={() => handleApproveFinance(l.id)}>🏦 Finance Approve & Deduct Budget</button>
                          <button className="btn-danger" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => handleReject(l.id)}>❌ Reject</button>
                        </>
                      )}
                      {l.status === 'Approved' && l.paymentStatus === 'Pending' && isFinanceAdmin && (
                        <button className="btn-submit" style={{ fontSize: 10, padding: '4px 12px', background: '#005172' }} onClick={() => handleMarkPaid(l.id)}>💳 Mark as Paid</button>
                      )}
                      {l.status === 'Paid' && <span style={{ fontSize: 11, color: '#1A6B4A', fontWeight: 600 }}>✅ Payment completed on {l.closedDate}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── PURCHASE REQUESTS ─── */}
          {view === 'purchases' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>🛒 Purchase Requests ({purchaseReqs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    if (!purchaseReqs.length) return;
                    printContent('Purchase Requests',
                      `<table><thead><tr><th>ID</th><th>Item</th><th>Dept</th><th>Qty</th><th>Total Cost</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${purchaseReqs.map(p => `<tr><td>${p.id}</td><td>${p.itemName}</td><td>${p.department}</td><td>${p.quantity}</td><td>${formatCurrency(p.totalCost)}</td><td>${p.priority}</td><td><span class="badge badge-${p.status === 'Approved'||p.status==='Received' ? 'green' : p.status==='Rejected' ? 'red' : p.status==='Pending Manager Approval' ? 'gold' : 'gray'}">${p.status}</span></td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('purchase'); }}>+ New Request</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                {[['all','All'],['draft','Draft'],['pending','Pending Approval'],['approved','Approved'],['ordered','Ordered'],['received','Received']].map(([k,l]) => (
                  <button key={k} className="btn-sm" style={{ background: searchTerm === k ? 'var(--burnt-lt)' : 'transparent', color: searchTerm === k ? 'var(--burnt)' : 'var(--text-sub)', fontWeight: searchTerm === k ? 700 : 400 }}
                    onClick={() => setSearchTerm(searchTerm === k ? '' : k)}>{l}</button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {purchaseReqs.filter(p => {
                  if (!searchTerm || ['all','draft','pending','approved','ordered','received'].includes(searchTerm) === false) return true;
                  if (searchTerm === 'draft') return p.status === 'Draft';
                  if (searchTerm === 'pending') return p.status === 'Pending Manager Approval';
                  if (searchTerm === 'approved') return p.status === 'Approved';
                  if (searchTerm === 'ordered') return p.status === 'Ordered';
                  if (searchTerm === 'received') return p.status === 'Received';
                  return true;
                }).length === 0 ? <div className="placeholder"><div className="ph-icon">🛒</div><div className="ph-title">No purchase requests</div></div>
                : purchaseReqs.filter(p => {
                    if (!searchTerm || ['all','draft','pending','approved','ordered','received'].includes(searchTerm) === false) return true;
                    if (searchTerm === 'draft') return p.status === 'Draft';
                    if (searchTerm === 'pending') return p.status === 'Pending Manager Approval';
                    if (searchTerm === 'approved') return p.status === 'Approved';
                    if (searchTerm === 'ordered') return p.status === 'Ordered';
                    if (searchTerm === 'received') return p.status === 'Received';
                    return true;
                  }).map(p => (
                  <div key={p.id} className="card" style={{ borderLeft: `4px solid ${p.priority === 'Urgent' ? '#B83030' : p.priority === 'High' ? '#EA580C' : p.priority === 'Medium' ? '#6E6A28' : '#6B7280'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{p.id}</span>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{p.itemName}</span>
                          {p.priority === 'Urgent' && <span className="badge" style={{ background: '#B83030', color: '#fff', fontSize: 8, padding: '1px 6px' }}>URGENT</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{p.description}</div>
                        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-sub)', flexWrap: 'wrap', marginBottom: 4 }}>
                          <span>📂 {p.department}</span>
                          <span>📦 Qty: {p.quantity}</span>
                          <span>💰 {formatCurrency(p.totalCost)} ({formatCurrency(p.estimatedCost)}/unit)</span>
                          <span>📅 {p.requestedDate}</span>
                          <span>👤 {p.requestedBy}</span>
                        </div>
                        {p.attachments.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 4 }}>
                            {p.attachments.map((a, i) => <span key={i} className="badge badge-blue" style={{ fontSize: 9, padding: '2px 8px' }}>📎 {a.name}</span>)}
                          </div>
                        )}
                        {p.notes && <div style={{ fontSize: 10, color: 'var(--text-sub)', fontStyle: 'italic' }}>📝 {p.notes}</div>}
                        {p.approvedBy && <div style={{ fontSize: 10, color: '#1A6B4A', marginTop: 2 }}>✅ Approved by {p.approvedBy} on {p.approvedDate}</div>}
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
                          }}>✅ Approve</button>
                          <button className="btn-danger" style={{ fontSize: 10, padding: '4px 12px' }} onClick={() => {
                            setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Rejected' } : x));
                          }}>❌ Reject</button>
                        </>
                      )}
                      {p.status === 'Approved' && <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Ordered' } : x))}>📦 Mark Ordered</button>}
                      {p.status === 'Ordered' && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Received' } : x))}>✅ Mark Received</button>}
                      {p.status === 'Draft' && <button className="btn-sm" onClick={() => setPurchaseReqs(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Pending Manager Approval' } : x))}>📤 Submit for Approval</button>}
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
                <div className="section-label" style={{ margin: 0 }}>💵 Petty Cash Management</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    if (!pettyCashHistory.length) return;
                    printContent('Petty Cash History',
                      `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Category</th><th>Amount</th><th>Receipt</th></tr></thead>
                      <tbody>${pettyCashHistory.map(e => `<tr><td>${e.date}</td><td>${e.type === 'topup' ? 'Top Up' : 'Expense'}</td><td>${e.description}</td><td>${e.category || '—'}</td><td>${formatCurrency(e.amount)}</td><td>${e.receiptNo || '—'}</td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Current Balance: ${formatCurrency(pettyCashBalance)} · Total Top Ups: ${formatCurrency(pettyCashHistory.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0))} · Total Expenses: ${formatCurrency(pettyCashHistory.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0))}</p></div>`);
                  }}>🖨️</button>
                  {isFinanceAdmin && <button className="btn-primary" style={{ background: '#1A6B4A' }} onClick={() => { setEditId(null); setShowForm('petty-topup'); }}>💰 Top Up</button>}
                  <button className="btn-primary" style={{ background: '#B83030' }} onClick={() => { setEditId(null); setShowForm('petty-expense'); }}>💸 Record Expense</button>
                </div>
              </div>

              {/* Balance Card */}
              <div className="card" style={{ textAlign: 'center', padding: 28, marginBottom: 16, borderTop: `4px solid ${pettyCashBalance < 1000 ? '#B83030' : '#1A6B4A'}` }}>
                <div style={{ fontSize: 13, color: 'var(--text-sub)', marginBottom: 4 }}>Petty Cash Balance</div>
                <div style={{ fontSize: 42, fontWeight: 900, color: pettyCashBalance < 1000 ? '#B83030' : '#1A6B4A', fontFamily: "'Playfair Display', serif" }}>{formatCurrency(pettyCashBalance)}</div>
                {pettyCashBalance < 1000 && <div style={{ fontSize: 12, color: '#B83030', marginTop: 6 }}>⚠️ Low balance — Please top up</div>}
                {pettyCashBalance < 5000 && pettyCashBalance >= 1000 && <div style={{ fontSize: 11, color: '#EA580C', marginTop: 4 }}>📉 Balance running low</div>}
                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 8 }}>
                  Total Top Ups: {formatCurrency(pettyCashHistory.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0))} ·
                  Total Expenses: {formatCurrency(pettyCashHistory.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0))} ·
                  {pettyCashHistory.length} transactions
                </div>
              </div>

              {/* Transaction History */}
              <div className="card">
                <div className="card-title">📋 Transaction History</div>
                {pettyCashHistory.length === 0 ? <div style={{ fontSize: 12, color: 'var(--muted)', padding: 16, textAlign: 'center' }}>No transactions yet</div>
                : pettyCashHistory.map(e => (
                    <div key={`${e.date}-${e.amount}-${Math.random()}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1 }}>
                        <span style={{ fontSize: 18 }}>{e.type === 'topup' ? '💰' : '💸'}</span>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{e.description}</div>
                          <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{e.category}{e.receiptNo ? ` · Receipt: ${e.receiptNo}` : ''}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, color: e.type === 'topup' ? '#1A6B4A' : '#B83030' }}>{e.type === 'topup' ? '+' : '-'}{formatCurrency(e.amount)}</span>
                        <span className={`badge ${e.type === 'topup' ? 'badge-green' : 'badge-red'}`} style={{ fontSize: 9 }}>{e.type === 'topup' ? 'Top Up' : 'Expense'}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{e.date}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📅 Finance Calendar</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button className="btn-sm" onClick={() => { setSelectedDate(null); if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); } else setCalMonth(calMonth - 1); }}>◀</button>
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)', minWidth: 160, textAlign: 'center', display: 'inline-block' }}>{monthNames[calMonth]} {calYear}</span>
                  <button className="btn-sm" onClick={() => { setSelectedDate(null); if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); } else setCalMonth(calMonth + 1); }}>▶</button>
                  <button className="btn-sm" onClick={() => { const d = new Date(); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()); setSelectedDate(null); }} style={{ marginLeft: 4 }}>Today</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 20 }}>
                {/* Mini Calendar Grid */}
                <div style={{ flex: '0 0 320px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
                    {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
                      <div key={d} style={{ textAlign: 'center', fontSize: 9, fontWeight: 700, color: 'var(--text-sub)', padding: '4px 0', textTransform: 'uppercase' }}>{d}</div>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1 }}>
                    {(() => {
                      const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
                      const firstDay = new Date(calYear, calMonth, 1).getDay();
                      const eventMap = new Map<string, FinanceCalendarEvent[]>();
                      calendarEvents.forEach(e => {
                        if (!eventMap.has(e.date)) eventMap.set(e.date, []);
                        eventMap.get(e.date)!.push(e);
                      });
                      const todayStr = today();
                      const typeColor = (t: string) => ({ 'LPO Deadline': '#B83030', 'Payment Due': '#EA580C', 'Budget Review': '#005172', 'Invoice Submission': '#6E6A28', 'Subscription Renewal': '#4B471A' }[t] || '#888');
                      return (
                        <>
                          {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
                          {Array.from({ length: daysInMonth }).map((_, i) => {
                            const day = i + 1;
                            const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                            const isToday = dateStr === todayStr;
                            const isSel = dateStr === selectedDate;
                            const dayEvents = eventMap.get(dateStr) || [];
                            return (
                              <div key={day} onClick={() => setSelectedDate(isSel ? null : dateStr)} style={{
                                textAlign: 'center', padding: '5px 0', cursor: 'pointer', borderRadius: 6,
                                fontSize: 11, fontWeight: isToday ? 800 : 500,
                                background: isSel ? '#005172' : isToday ? '#F0EED8' : 'transparent',
                                color: isSel ? '#fff' : 'var(--text-main)',
                                transition: 'all .1s',
                              }}>
                                <div>{day}</div>
                                {dayEvents.length > 0 && (
                                  <div style={{ display: 'flex', justifyContent: 'center', gap: 1, marginTop: 1 }}>
                                    {dayEvents.slice(0, 3).map(e => (
                                      <div key={e.id} style={{ width: 5, height: 5, borderRadius: '50%', background: typeColor(e.type), display: 'inline-block' }} />
                                    ))}
                                    {dayEvents.length > 3 && <span style={{ fontSize: 7, color: 'var(--text-sub)' }}>+</span>}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </>
                      );
                    })()}
                  </div>
                  {/* Legend */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    {[['LPO Deadline','#B83030'],['Payment Due','#EA580C'],['Budget Review','#005172'],['Invoice','#6E6A28'],['Subscription','#4B471A']].map(([l, c]) => (
                      <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 9, color: 'var(--text-sub)' }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: c }} />
                        <span>{l}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Events Detail Panel */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="card" style={{ maxHeight: 500, overflowY: 'auto' }}>
                    <div className="card-title" style={{ position: 'sticky', top: 0, background: 'var(--card)', zIndex: 1, paddingBottom: 8 }}>
                      {selectedDate ? `📅 ${selectedDate}` : `📅 ${monthNames[calMonth]} ${calYear}`}
                      <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-sub)', marginLeft: 6 }}>
                        ({(selectedDate ? calendarEvents.filter(e => e.date === selectedDate) : calEvents).length})
                      </span>
                    </div>
                    {(selectedDate ? calendarEvents.filter(e => e.date === selectedDate) : calEvents).length === 0 ? (
                      <div style={{ textAlign: 'center', padding: 24, fontSize: 12, color: 'var(--muted)' }}>
                        {selectedDate ? 'No events on this date' : 'No events this month'}
                      </div>
                    ) : (selectedDate ? calendarEvents.filter(e => e.date === selectedDate) : calEvents).map(e => (
                      <div key={e.id} style={{
                        padding: 10, borderRadius: 8, marginBottom: 8,
                        background: 'var(--row-hover)', border: '1px solid var(--border)',
                        borderLeft: `3px solid ${{ 'LPO Deadline': '#B83030', 'Payment Due': '#EA580C', 'Budget Review': '#005172', 'Invoice Submission': '#6E6A28', 'Subscription Renewal': '#4B471A' }[e.type] || '#888'}`,
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>{e.title}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>{e.date}</span>
                            {statusBadge(e.status)}
                          </div>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 2 }}>
                          {e.type === 'LPO Deadline' ? '⏰' : e.type === 'Payment Due' ? '💳' : e.type === 'Budget Review' ? '📊' : e.type === 'Invoice Submission' ? '📄' : '🔄'} {e.type}
                          <span style={{ marginLeft: 8 }}>📂 {e.department}</span>
                          {e.amount > 0 && <span style={{ marginLeft: 8, fontWeight: 600 }}>{formatCurrency(e.amount)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ─── ACTIVITY ─── */}
          {view === 'activity' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📜 Finance Activity Log ({activities.length})</div>
                <button className="btn-sm" onClick={() => printContent('Finance Activity Log',
                  `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Department</th><th>Amount</th><th>User</th></tr></thead>
                  <tbody>${activities.map(a => `<tr><td>${a.date}</td><td>${a.type}</td><td>${a.description}</td><td>${a.department}</td><td>${formatCurrency(a.amount)}</td><td>${a.user}</td></tr>`).join('')}</tbody></table>`)}>🖨️</button>
              </div>

              {/* Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '📦', label: 'LPOs Created', value: activities.filter(a => a.type === 'LPO').length, color: '#005172' },
                  { icon: '💰', label: 'Budget Actions', value: activities.filter(a => a.type === 'Budget').length, color: '#1A6B4A' },
                  { icon: '💳', label: 'Payments', value: activities.filter(a => a.type === 'Payment').length, color: '#4B471A' },
                  { icon: '📄', label: 'Other Actions', value: activities.filter(a => !['LPO', 'Budget', 'Payment'].includes(a.type)).length, color: '#6E6A28' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}` }}>
                    <div className="stat-icon">{s.icon}</div>
                    <div className="stat-val" style={{ color: s.color }}>{s.value}</div>
                    <div className="stat-lbl">{s.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {activities.length === 0 ? <div className="placeholder"><div className="ph-title">No activity recorded yet</div></div>
                : activities.map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 8, background: 'var(--row-hover)', border: '1px solid var(--border)', fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flex: 1 }}>
                        <span style={{ fontSize: 18 }}>{a.type === 'Budget' ? '💰' : a.type === 'LPO' ? '📦' : a.type === 'Payment' ? '💳' : a.type === 'Invoice' ? '📄' : a.type === 'Subscription' ? '🔄' : '🔧'}</span>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{a.description}</div>
                          <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{a.details}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0 }}>
                        <span style={{ fontWeight: 700, color: a.type === 'Payment' ? '#1A6B4A' : 'var(--text-main)' }}>{a.amount > 0 ? formatCurrency(a.amount) : '—'}</span>
                        <span style={{ color: 'var(--muted)' }}>{a.department}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.date}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.user}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ─── FORMS ─── */}
      {showForm === 'budget' && (
        <BudgetForm editBudget={editId ? budgets.find(b => b.id === editId) : null} onSave={(b) => {
          if (editId) {
            setBudgets(prev => prev.map(x => x.id === editId ? b : x));
            setEditId(null);
          } else {
            setBudgets(prev => [{ ...b, id: `BGT-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
          }
          setShowForm(null);
        }} onClose={() => { setShowForm(null); setEditId(null); }} />
      )}

      {showForm === 'lpo' && (
        <LPOForm editLPO={editId ? lpos.find(l => l.id === editId) : null} onSave={(l) => {
          if (editId) {
            setLpos(prev => prev.map(x => x.id === editId ? l : x));
            setEditId(null);
          } else {
            setLpos(prev => [{ ...l, id: `LPO-${Date.now()}` }, ...prev]);
          }
          setShowForm(null);
          addActivity('LPO', `LPO Created: ${l.description.slice(0, 40)}`, l.dept, l.amount, `New LPO for ${l.supplier}`);
        }} onClose={() => { setShowForm(null); setEditId(null); }} />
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
    </div>
  );
}

/* ── Budget Form ── */
function BudgetForm({ editBudget, onSave, onClose }: { editBudget?: FinanceBudget | null; onSave: (b: FinanceBudget) => void; onClose: () => void }) {
  const [department, setDepartment] = useState(editBudget?.department || '');
  const [totalAllocated, setTotalAllocated] = useState(editBudget?.totalAllocated || 0);
  const [description, setDescription] = useState(editBudget?.description || '');
  const [fiscalYear, setFiscalYear] = useState(editBudget?.fiscalYear || new Date().getFullYear());
  const [fiscalMonth, setFiscalMonth] = useState(editBudget?.fiscalMonth || new Date().getMonth() + 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!department || !totalAllocated) return;
    onSave({
      id: editBudget?.id || '', department, fiscalYear, fiscalMonth,
      totalAllocated, usedAmount: editBudget?.usedAmount || 0,
      remainingAmount: totalAllocated - (editBudget?.usedAmount || 0) - (editBudget?.pendingAmount || 0),
      pendingAmount: editBudget?.pendingAmount || 0,
      status: 'Active', description, attachmentName: '', attachmentData: '',
      createdBy: editBudget?.createdBy || '', createdAt: editBudget?.createdAt || today(),
      approvedBy: editBudget?.approvedBy || '', approvedAt: editBudget?.approvedAt || '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editBudget ? '✏️ Edit Budget' : '💰 Create Budget'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                <option value="">Select Department</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Total Allocated (AED) *</label>
              <input className="form-input" type="number" min={0} step={1000} value={totalAllocated || ''} onChange={e => setTotalAllocated(Number(e.target.value))} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Fiscal Year</label>
              <input className="form-input" type="number" value={fiscalYear} onChange={e => setFiscalYear(Number(e.target.value))} />
            </div>
            <div className="form-group"><label className="form-label">Fiscal Month</label>
              <select className="form-select" value={fiscalMonth} onChange={e => setFiscalMonth(Number(e.target.value))}>
                {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description</label>
            <textarea className="form-input" value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Budget purpose and notes..." />
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editBudget ? 'Update' : 'Create'} Budget</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── LPO Form ── */
function LPOForm({ editLPO, onSave, onClose }: { editLPO?: LPO | null; onSave: (l: LPO) => void; onClose: () => void }) {
  const [supplier, setSupplier] = useState(editLPO?.supplier || '');
  const [description, setDescription] = useState(editLPO?.description || '');
  const [amount, setAmount] = useState(editLPO?.amount || 0);
  const [dept, setDept] = useState(editLPO?.dept || '');
  const [category, setCategory] = useState(editLPO?.category || 'IT Equipment');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editLPO?.priority || 'Medium');
  const [quotationName, setQuotationName] = useState(editLPO?.attachments.find(a => a.category === 'Quotation')?.name || '');
  const [approvalName, setApprovalName] = useState(editLPO?.attachments.find(a => a.category === 'Approval')?.name || '');
  const [supportingName, setSupportingName] = useState(editLPO?.attachments.find(a => a.category === 'Supporting')?.name || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier || !description || !amount || !dept) return;
    const attachments: LPOAttachment[] = [];
    if (quotationName) attachments.push({ name: quotationName, size: 0, category: 'Quotation', dataUrl: '' });
    if (approvalName) attachments.push({ name: approvalName, size: 0, category: 'Approval', dataUrl: '' });
    if (supportingName) attachments.push({ name: supportingName, size: 0, category: 'Supporting', dataUrl: '' });
    onSave({
      id: editLPO?.id || '', supplier, description, amount, dept, category, priority,
      status: 'Manager Approval', date: today(), invoiceNo: '',
      attachments, createdBy: '', approvedByManager: '', approvedByFinance: '',
      managerApproval: 'Pending', financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 540 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLPO ? '✏️ Edit LPO' : '📦 New LPO'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Supplier *</label>
              <input className="form-input" value={supplier} onChange={e => setSupplier(e.target.value)} required list="suppliers" placeholder="Type or select" />
              <datalist id="suppliers">{SUPPLIERS.map(s => <option key={s} value={s} />)}</datalist>
            </div>
            <div className="form-group"><label className="form-label">Amount (AED) *</label>
              <input className="form-input" type="number" min={0} step={100} value={amount || ''} onChange={e => setAmount(Number(e.target.value))} required />
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description *</label>
            <textarea className="form-input" value={description} onChange={e => setDescription(e.target.value)} rows={2} required />
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)} required>
                <option value="">Select</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Category</label>
              <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                <option value="IT Equipment">IT Equipment</option>
                <option value="Safety & Medical">Safety & Medical</option>
                <option value="Hiking & Climbing">Hiking & Climbing</option>
                <option value="Office Supplies">Office Supplies</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Services">Services</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                <option value="Low">Low</option><option value="Medium">Medium</option>
                <option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>📎 Attachments (3 files required for full processing)</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 10 }}>📄 Quotation / Invoice</label>
                <input className="form-input" placeholder="File name..." value={quotationName} onChange={e => setQuotationName(e.target.value)} style={{ fontSize: 10, padding: '4px 8px' }} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 10 }}>✅ Approval Document</label>
                <input className="form-input" placeholder="File name..." value={approvalName} onChange={e => setApprovalName(e.target.value)} style={{ fontSize: 10, padding: '4px 8px' }} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 10 }}>📎 Supporting File</label>
                <input className="form-input" placeholder="File name..." value={supportingName} onChange={e => setSupportingName(e.target.value)} style={{ fontSize: 10, padding: '4px 8px' }} />
              </div>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editLPO ? 'Update' : 'Create LPO'} → Submit for Approval</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Purchase Request Form ── */
function PurchaseForm({ editPurchase, onSave, onClose }: { editPurchase?: PurchaseRequest | null; onSave: (p: PurchaseRequest) => void; onClose: () => void }) {
  const [itemName, setItemName] = useState(editPurchase?.itemName || '');
  const [description, setDescription] = useState(editPurchase?.description || '');
  const [quantity, setQuantity] = useState(editPurchase?.quantity || 1);
  const [estimatedCost, setEstimatedCost] = useState(editPurchase?.estimatedCost || 0);
  const [department, setDepartment] = useState(editPurchase?.department || '');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editPurchase?.priority || 'Medium');
  const [notes, setNotes] = useState(editPurchase?.notes || '');
  const [attachName, setAttachName] = useState(editPurchase?.attachments[0]?.name || '');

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
      attachments, notes,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editPurchase ? '✏️ Edit Purchase Request' : '🛒 New Purchase Request'}</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <div className="form-group"><label className="form-label">📎 Attachment (Quotation/Spec)</label><input className="form-input" value={attachName} onChange={e => setAttachName(e.target.value)} placeholder="File name..." /></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Justification, delivery address, etc." /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editPurchase ? 'Update' : 'Create'} Request</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Petty Cash Form ── */
function PettyCashForm({ mode, onSave, onClose }: { mode: 'topup' | 'expense'; onSave: (e: PettyCashEntry) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Office Supplies');
  const [receiptNo, setReceiptNo] = useState('');
  const [department, setDepartment] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !description) return;
    if (mode === 'expense' && !department) { alert('Please select a department'); return; }
    onSave({ type: mode, amount, description, date: today(), category: mode === 'topup' ? 'Top Up' : category, receiptNo, department: mode === 'expense' ? department : undefined });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{mode === 'topup' ? '💰 Petty Cash Top Up' : '💸 Record Expense'}</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{mode === 'topup' ? 'Top Up' : 'Record Expense'}</button></div>
        </form>
      </div>
    </div>
  );
}
