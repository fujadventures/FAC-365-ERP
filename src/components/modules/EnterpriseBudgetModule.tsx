'use client';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { BackButton } from '@/components/ui/Breadcrumbs';
import { sanitizeRichHtml } from '@/lib/crypto';
import { useServerDataset } from '@/lib/use-server-dataset';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { FIN_TABLES } from '@/lib/finance-datasets';
import {
  BUDGET_PLAN_LS_KEY, budgetPlanCodec, canonicalBudgetDept,
  type BudgetPlan, type BudgetPlanApproval, type BudgetPlanItem,
} from '@/lib/budget-plan';

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const uid = () => `BGT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const CATEGORIES = ['Equipment', 'Software', 'Maintenance', 'Training', 'Marketing', 'Operational', 'Miscellaneous'];
const BUDGET_TYPES = ['Annual Budget', 'Operational Budget', 'Capital (CAPEX)', 'Operational Expense (OPEX)', 'Project Budget', 'Emergency Budget'];
const PERIODS = ['Monthly', 'Quarterly', 'Half-Yearly', 'Annual'];
const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP'];

/* The plan shape belongs to src/lib/budget-plan.ts, because that is exactly
   what the server keeps in finance_budgets.data. Aliasing the old names here
   keeps the screen honest about the stored record instead of inventing its own. */
type BudgetItem = BudgetPlanItem;
type ApprovalLog = BudgetPlanApproval;
type EnterpriseBudget = BudgetPlan;

const GLASS_CARD = {
  borderRadius: 4,
  padding: '14px 16px',
  borderWidth: 1,
  borderStyle: 'solid' as const,
  borderColor: 'var(--border)',
};

const sc = (s: string) => s === 'Approved' ? '#1F6E43' : s === 'Rejected' ? '#A32A22' : s === 'Submitted' ? '#DA7C44' : s === 'Returned' ? '#C46A34' : '#767266';

/* statusBadge → shared ui/Badge (single status-color map) */
const statusBadge = (s: string) => <Badge status={s} />;

const approvalSteps = ['Employee', 'Line Manager', 'Department Head', 'Finance', 'CEO / Director'];

export default function EnterpriseBudgetModule({ noHeader, department, listTable = false }: { noHeader?: boolean; department?: string; listTable?: boolean }) {
  const { currentUser } = useERP();
  const { rows: budgets, setRows: setBudgets, syncError } = useServerDataset<EnterpriseBudget>(
    FIN_TABLES.BUDGETS, BUDGET_PLAN_LS_KEY, [], budgetPlanCodec);
  const [view, setView] = useState<'list' | 'form' | 'detail'>('list');
  const [current, setCurrent] = useState<EnterpriseBudget | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  /* â”€â”€â”€ Form state â”€â”€â”€ */
  const [title, setTitle] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [bType, setBType] = useState(BUDGET_TYPES[0]);
  const [period, setPeriod] = useState(PERIODS[3]);
  const [currency, setCurrency] = useState('AED');
  const [justification, setJustification] = useState('');
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [documents, setDocuments] = useState<{ name: string; data: string; type: string }[]>([]);
  const [jsonDoc, setJsonDoc] = useState('');
  const [justError, setJustError] = useState(false);
  const justRef = useRef<HTMLDivElement>(null);

  /* â”€â”€â”€ Item form â”€â”€â”€ */
  const [showItemForm, setShowItemForm] = useState(false);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const [itemCode, setItemCode] = useState('');
  const [itemCat, setItemCat] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [itemUnit, setItemUnit] = useState('Unit');
  const [itemPrice, setItemPrice] = useState(0);


  /* One department vocabulary for the whole register: the screen is opened as
     "Event Management" or "Asset Management", but the rows are filed under the
     department the staff records use, so Events reads its own budget back. */
  const dept = canonicalBudgetDept(department || currentUser?.dept || '');
  /* An embedded department screen stays on that department's plans even when
     Finance opens it; only the central register widens to the whole company. */
  const seesEveryDepartment = !department
    && (hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Finance', 'Accounting'));
  const costCenters: Record<string, string> = {
    Finance: 'CC-FIN', Marketing: 'CC-MKT', HR: 'CC-HR', IT: 'CC-IT',
    Assets: 'CC-AST', Projects: 'CC-PRJ', Training: 'CC-TRN',
    Administration: 'CC-ADM', Strategy: 'CC-STR', Exploration: 'CC-EXP',
    Destination: 'CC-DEST', Services: 'CC-SRV', Events: 'CC-EVT',
  };
  const costCenter = costCenters[dept] || 'CC-GEN';

  const nextCode = useMemo(() => {
    const all = items;
    const nums = all.map(i => { const m = i.code.match(/\d+/); return m ? parseInt(m[0]) : 0; });
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `ITM-${String(max + 1).padStart(3, '0')}`;
  }, [items]);

  const calcTotal = (q: number, p: number) => q * p;

  const totalsByCategory = useMemo(() => {
    const t: Record<string, number> = {};
    CATEGORIES.forEach(c => t[c] = 0);
    items.forEach(i => { t[i.category] = (t[i.category] || 0) + i.totalAmount; });
    return t;
  }, [items]);

  const grandTotal = useMemo(() => items.reduce((s, i) => s + i.totalAmount, 0), [items]);

  const resetForm = () => {
    setTitle(''); setYear(new Date().getFullYear()); setBType(BUDGET_TYPES[0]);
    setPeriod(PERIODS[3]); setCurrency('AED'); setJustification(''); setItems([]);
    setDocuments([]); setJsonDoc(''); setEditId(null); setJustError(false);
  };

  const handleNew = () => {
    resetForm(); setCurrent(null); setView('form');
  };

  const handleEdit = (b: EnterpriseBudget) => {
    setEditId(b.id); setTitle(b.title); setYear(b.year); setBType(b.type);
    setPeriod(b.period); setCurrency(b.currency); setJustification(b.justification);
    setItems([...b.items]); setDocuments([...b.documents]); setCurrent(null); setView('form');
  };

  const handleView = (b: EnterpriseBudget) => {
    setCurrent(b); setView('detail');
  };

  /* â”€â”€â”€ Item CRUD â”€â”€â”€ */
  const openItemForm = (item?: BudgetItem) => {
    if (item) {
      setEditItemId(item.id); setItemCode(item.code); setItemCat(item.category);
      setItemName(item.name); setItemDesc(item.description); setItemQty(item.quantity);
      setItemUnit(item.unit); setItemPrice(item.unitPrice);
    } else {
      setItemCode(nextCode); setItemName(''); setItemDesc(''); setItemCat(''); setItemQty(1); setItemUnit(''); setItemPrice(0);
    }
    setShowItemForm(true);
  };

  const saveItem = () => {
    if (!itemName || itemPrice <= 0) return;
    const total = calcTotal(itemQty, itemPrice);
    const item: BudgetItem = {
      id: editItemId || uid(), code: itemCode, category: itemCat, name: itemName,
      description: itemDesc, quantity: itemQty, unit: itemUnit, unitPrice: itemPrice,
      totalAmount: total, priority: 'Low' as const,
    };
    if (editItemId) setItems(prev => prev.map(i => i.id === editItemId ? item : i));
    else setItems(prev => [...prev, item]);
    setShowItemForm(false);
  };

  const deleteItem = (id: string) => setItems(prev => prev.filter(i => i.id !== id));
  const duplicateItem = (item: BudgetItem) => {
    const dup = { ...item, id: uid(), code: nextCode, name: item.name + ' (copy)' };
    setItems(prev => [...prev, dup]);
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= items.length) return;
    const arr = [...items];
    [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
    setItems(arr);
  };

  /* â”€â”€â”€ File upload â”€â”€â”€ */
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setDocuments(prev => [...prev, { name: file.name, data: reader.result as string, type: file.type }]);
    };
    reader.readAsDataURL(file);
  };
  const removeDoc = (idx: number) => setDocuments(prev => prev.filter((_, i) => i !== idx));

  /* â”€â”€â”€ Save / Submit â”€â”€â”€ */
  const handleSave = (status: EnterpriseBudget['status'] = 'Draft') => {
    if (!currentUser) return;
    if (status !== 'Draft' && !justification.trim()) { setJustError(true); return; }
    setJustError(false);
    const budget: EnterpriseBudget = {
      id: editId || uid(),
      title, year, type: bType, department: dept, costCenter,
      employeeName: currentUser.name, employeeId: currentUser.username,
      manager: currentUser.name,
      period, currency, status, items, justification, documents,
      approvalLog: editId ? budgets.find(b => b.id === editId)?.approvalLog || [] : [],
      createdAt: editId ? budgets.find(b => b.id === editId)?.createdAt || now() : now(),
      updatedAt: now(),
      submittedAt: status === 'Submitted' ? now() : undefined,
    };
    if (editId) setBudgets(prev => prev.map(b => b.id === editId ? budget : b));
    else setBudgets(prev => [budget, ...prev]);
    setView('list');
  };

  /* â”€â”€â”€ Approval actions â”€â”€â”€ */
  const handleApproval = (budgetId: string, action: 'Approved' | 'Rejected' | 'Returned', comment: string) => {
    const b = budgets.find(b => b.id === budgetId);
    if (!b) return;
    const currentStep = b.approvalLog.filter(l => l.action === 'Approved').length + 1;
    const stepLabel = approvalSteps[currentStep] || approvalSteps[approvalSteps.length - 1];
    const log: ApprovalLog = { step: stepLabel, approver: currentUser?.name || '', action, comment, date: now() };
    const newLog = [...b.approvalLog, log];
    const approvedCount = newLog.filter(l => l.action === 'Approved').length;
    let newStatus: EnterpriseBudget['status'] = 'Submitted';
    if (action === 'Rejected') newStatus = 'Rejected';
    else if (action === 'Returned') newStatus = 'Returned';
    else if (approvedCount >= approvalSteps.length - 1) newStatus = 'Approved';
    else newStatus = 'Submitted';
    setBudgets(prev => prev.map(x => x.id === budgetId ? { ...x, status: newStatus, approvalLog: newLog, updatedAt: now() } : x));
  };

  /* â”€â”€â”€ Formatted rich text helpers â”€â”€â”€ */
  const execCmd = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    if (justRef.current) justRef.current.focus();
  };

  /* â”€â”€â”€ Filtered budget list â”€â”€â”€ */
  const filtered = useMemo(() => {
    /* A department prepares its own plan; Finance and the organisation manager
       read the whole register, because signing budgets off is their job. */
    let list = seesEveryDepartment ? budgets : budgets.filter(b => b.department === dept);
    if (search) list = list.filter(b => b.title.toLowerCase().includes(search.toLowerCase()) || b.id.toLowerCase().includes(search.toLowerCase()));
    if (filterStatus) list = list.filter(b => b.status === filterStatus);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [budgets, dept, search, filterStatus, seesEveryDepartment]);

  {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• RENDER â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}

  useFinanceReport(() => {
    if (view === 'detail' && current) return financeReport('Budget ' + current.title, current.items, [
      ['Code', 'code'], ['Item', 'name'], ['Category', 'category'], ['Quantity', 'quantity'],
      ['Unit', 'unit'], ['Unit Price', 'unitPrice'], ['Total', 'totalAmount'], ['Priority', 'priority'],
    ]);
    return financeReport('Department Budget Requests', filtered, [
      ['Budget', 'id'], ['Title', 'title'], ['Year', 'year'], ['Department', 'department'], ['Period', 'period'],
      ['Currency', 'currency'], ['Amount', row => row.items.reduce((sum, item) => sum + item.totalAmount, 0)], ['Status', 'status'],
    ]);
  });

  if (view === 'list') {
    return (
      <div className="module-content">
        {!noHeader && <ModuleHeader moduleId="budget-management" />}
        {syncError && (
          <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 12, textAlign: 'left', fontWeight: 400 }}>
            The server refused this budget: {syncError}. The plan stays in this browser until Finance accepts it.
          </div>
        )}
        <div style={{ ...GLASS_CARD, marginBottom: 16 }}>
          <PageActionBar title={department ? 'Budget lines' : 'Enterprise Budget'} count={filtered.length}>
            <ActionSearch value={search} onChange={setSearch} placeholder="Search title or number…" />
            <select className="form-select pa-filter" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} aria-label="Filter budgets by status">
              <option value="">All Status</option>
              {['Draft', 'Submitted', 'Approved', 'Rejected', 'Returned'].map(s => <option key={s}>{s}</option>)}
            </select>
            <button className="btn-primary btn-sm" onClick={handleNew}>+ New Budget</button>
          </PageActionBar>
          {/* Summary Stats */}
          {filtered.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 14 }}>
              {[
                { label: 'Total Budgets', value: String(filtered.length), color: '#005172' },
                { label: 'Grand Total', value: fc(filtered.reduce((s, b) => s + grandTotalOf(b), 0)), color: '#A85622' },
                { label: 'Approved', value: fc(filtered.filter(b => b.status === 'Approved').reduce((s, b) => s + grandTotalOf(b), 0)), color: '#1F6E43' },
                { label: 'Pending Approval', value: String(filtered.filter(b => b.status === 'Submitted').length), color: '#DA7C44' },
              ].map(stat => (
                <div data-inner-kpi key={stat.label} style={{ background: 'var(--card)', borderRadius: 10, padding: '10px 14px', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border)', borderTop: `3px solid ${stat.color}` }}>
                  <div data-metric-label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)', textTransform: 'uppercase' }}>{stat.label}</div>
                  <div data-metric-value style={{ fontSize: 20, fontWeight: 800, color: stat.color, marginTop: 2 }}>{stat.value}</div>
                </div>
              ))}
            </div>
          )}
          {listTable ? <DataTable
            title="Budget Register"
            rows={filtered}
            columns={[
              { key: 'id', label: 'Budget ID' },
              { key: 'title', label: 'Title', render: (_, row) => <button className="btn-sm btn-ghost" onClick={() => handleView(row)}>{row.title}</button> },
              { key: 'year', label: 'Year' },
              { key: 'period', label: 'Period' },
              { key: 'type', label: 'Type' },
              { key: 'itemCount', label: 'Items', value: row => row.items.length, numeric: true, align: 'right' },
              { key: 'grandTotal', label: 'Total (AED)', value: grandTotalOf, render: (_, row) => fc(grandTotalOf(row)), numeric: true, align: 'right' },
              { key: 'status', label: 'Status', render: (_, row) => statusBadge(row.status) },
              { key: 'actions', label: 'Actions', sortable: false, render: (_, row) => (
                <button className="btn-sm" onClick={() => handleEdit(row)}>Edit</button>
              ) },
            ]}
            searchable={false}
            defaultDense
            exportSection="Services Portal"
            emptyMessage={search || filterStatus ? 'No matching budgets found.' : 'No budgets yet. Use New Budget to create one.'}
          /> : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', fontSize: 12, color: 'var(--fac-text-sub)' }}>
              {search || filterStatus ? 'No matching budgets found.' : 'No budgets yet. Click "+ New Budget" to create one.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 12 }}>
              {filtered.map(b => {
                const approvedSteps = b.approvalLog.filter(l => l.action === 'Approved').length;
                const totalSteps = approvalSteps.length - 1;
                const byCat: Record<string, number> = {};
                b.items.forEach(i => { byCat[i.category] = (byCat[i.category] || 0) + i.totalAmount; });
                const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                  <div key={b.id} style={{ ...GLASS_CARD, padding: '14px 16px', cursor: 'pointer', borderTop: `3px solid ${sc(b.status)}`, display: 'flex', flexDirection: 'column', gap: 8 }} onClick={() => handleView(b)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', letterSpacing: '0.3px' }}>{b.id}</div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--fac-text)', marginTop: 1 }}>{b.title}</div>
                      </div>
                      {statusBadge(b.status)}
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--fac-text-sub)' }}>
                      <span>ðŸ“… {b.year} · {b.period}</span>
                      <span>ðŸ“‚ {b.type}</span>
                      <span>ðŸ“¦ {b.items.length} items</span>
                    </div>
                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--fac-text-sub)', fontWeight: 600 }}>Total Budget</span>
                      <span style={{ fontSize: 20, fontWeight: 900, color: sc(b.status) }}>{fc(grandTotalOf(b))}</span>
                    </div>
                    {topCats.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {topCats.map(([cat, amt]) => (
                          <div key={cat} style={{ fontSize: 12, background: 'var(--row-hover)', borderRadius: 6, padding: '2px 8px', color: 'var(--fac-text)', fontWeight: 600 }}>
                            {cat}: {fc(amt)}
                          </div>
                        ))}
                      </div>
                    )}
                    {b.status === 'Submitted' && (
                      <div style={{ background: 'var(--row-hover)', borderRadius: 6, padding: '6px 10px' }}>
                        <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                          {approvalSteps.slice(0, -1).map((s, i) => (
                            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                              <div style={{ width: 18, height: 18, borderRadius: '50%', background: i <= approvedSteps ? sc('Approved') : '#E8E7E3', display: 'flex', alignItems: 'center', justifyContent: 'center', color: i <= approvedSteps ? '#fff' : '#A7A296', fontSize: 12, fontWeight: 700 }}>
                                {String(i + 1)}
                              </div>
                              {i < approvalSteps.length - 2 && <div style={{ width: 10, height: 2, background: i < approvedSteps ? sc('Approved') : '#E8E7E3' }} />}
                            </div>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>Approval: {approvedSteps}/{totalSteps}</div>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                      <button className="btn-sm btn-ghost" style={{ fontSize: 12 }} onClick={e => { e.stopPropagation(); handleEdit(b); }}>âœ Edit</button>
                      {b.status === 'Submitted' && (
                        <button className="btn-sm btn-ghost" style={{ fontSize: 12, color: '#1F6E43' }} onClick={e => { e.stopPropagation(); handleView(b); }}>ðŸ‘ Review</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  function grandTotalOf(b: EnterpriseBudget) {
    return b.items.reduce((s, i) => s + i.totalAmount, 0);
  }

  if (view === 'detail' && current) {
    const b = current;
    const byCat: Record<string, number> = {};
    b.items.forEach(i => { byCat[i.category] = (byCat[i.category] || 0) + i.totalAmount; });
    return (
      <div className="module-content">
        {!noHeader && <ModuleHeader moduleId="budget-management" />}
        <div style={{ ...GLASS_CARD, borderTop: `3px solid ${sc(b.status)}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--fac-text)' }}>{b.title}</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 1 }}>{b.id} · {b.department} · {b.year}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {statusBadge(b.status)}
              <BackButton onClick={() => setView('list')} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 12 }}>
            {[
              { label: 'Type', value: b.type }, { label: 'Period', value: b.period },
              { label: 'Currency', value: b.currency }, { label: 'Cost Center', value: b.costCenter },
              { label: 'Employee', value: b.employeeName }, { label: 'Manager', value: b.manager },
            ].map(m => (
              <div key={m.label} style={{ borderBottom: '1px solid var(--border)', padding: '4px 0' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)', textTransform: 'uppercase' }}>{m.label}</div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text)' }}>{m.value}</div>
              </div>
            ))}
          </div>

          {/* Items */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Budget Items ({b.items.length})</div>
            <div className="table-wrap">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: 'var(--table-head)' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>Code</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>Category</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>Item</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Unit Price</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {b.items.map(item => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '5px 8px', fontWeight: 600 }}>{item.code}</td>
                      <td style={{ padding: '5px 8px' }}><span className={`badge ${item.category === 'Equipment' ? 'badge-blue' : item.category === 'Software' ? 'badge-green' : item.category === 'Training' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 12 }}>{item.category}</span></td>
                      <td style={{ padding: '5px 8px' }}>{item.name}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right' }}>{item.quantity} {item.unit}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fc(item.unitPrice)}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>{fc(item.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Summary by category */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
            {CATEGORIES.filter(c => (byCat[c] || 0) > 0).map(c => (
              <div key={c} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', padding: '4px 0' }}>
                <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{c}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)' }}>{fc(byCat[c] || 0)}</span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #3C3625', padding: '6px 0', gridColumn: '1 / -1' }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--fac-text)' }}>Grand Total</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: sc(b.status) }}>{fc(grandTotalOf(b))}</span>
            </div>
          </div>

          {/* Justification */}
          {b.justification && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>Business Justification</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text)', background: 'var(--row-hover)', borderRadius: 6, padding: 10 }} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(b.justification) }} />
            </div>
          )}

          {/* Documents */}
          {b.documents.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>Supporting Documents ({b.documents.length})</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {b.documents.map((d, i) => (
                  <a key={i} href={d.data} download={d.name} style={{ fontSize: 12, color: 'var(--fac-primary)', fontWeight: 600, textDecoration: 'underline', padding: '2px 6px', background: 'var(--row-hover)', borderRadius: 6 }}>
                    {d.name}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Approval log */}
          {b.approvalLog.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>Approval History</div>
              {b.approvalLog.map((log, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                  <div title={log.action} aria-label={log.action} style={{ width: 20, height: 20, borderRadius: '50%', background: log.action === 'Approved' ? '#D5F9E0' : log.action === 'Rejected' ? '#FEE3DE' : '#FCF4CE', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>
                    {log.action === 'Approved' ? 'A' : log.action === 'Rejected' ? 'R' : 'S'}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text)' }}>{log.step} — {log.action} by {log.approver}</div>
                    {log.comment && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>"{log.comment}"</div>}
                    <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{log.date}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Approval actions */}
          {b.status === 'Submitted' && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <ApprovalActions budget={b} onAction={(action, comment) => handleApproval(b.id, action, comment)} />
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            {(b.status === 'Draft' || b.status === 'Returned') && (
              <button className="btn-sm btn-primary" onClick={() => handleEdit(b)}>Edit Budget</button>
            )}
            <BackButton label="Back to List" onClick={() => setView('list')} />
          </div>
        </div>
      </div>
    );
  }

  {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• FORM VIEW â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
  return (
    <div className="module-content">
      {!noHeader && <ModuleHeader moduleId="budget-management" />}
      <div style={{ ...GLASS_CARD, borderTop: '3px solid var(--fac-primary)' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--fac-text)', marginBottom: 4 }}>
          {editId ? 'Edit Budget' : 'New Budget Request'}
        </div>
        <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 12 }}>Fill in the details below. Items with calculations are automatic.</div>

        {/* Budget Info */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 12 }}>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Budget Title</label><input className="form-input" style={{ fontSize: 12, padding: '6px 10px' }} placeholder="e.g. IT Infrastructure 2027" value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Budget Year</label><input className="form-input" style={{ fontSize: 12, padding: '6px 10px' }} type="number" value={year} onChange={e => setYear(Number(e.target.value))} /></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Budget Type</label><select className="form-select" style={{ fontSize: 12, padding: '6px 8px' }} value={bType} onChange={e => setBType(e.target.value)}>{BUDGET_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Department <span style={{ color: 'var(--fac-text-sub)' }}>(auto)</span></label><input className="form-input" style={{ fontSize: 12, padding: '6px 10px', background: 'var(--row-hover)' }} value={dept} disabled /></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Cost Center <span style={{ color: 'var(--fac-text-sub)' }}>(auto)</span></label><input className="form-input" style={{ fontSize: 12, padding: '6px 10px', background: 'var(--row-hover)' }} value={costCenter} disabled /></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Employee <span style={{ color: 'var(--fac-text-sub)' }}>(auto)</span></label><input className="form-input" style={{ fontSize: 12, padding: '6px 10px', background: 'var(--row-hover)' }} value={currentUser?.name || ''} disabled /></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Budget Period</label><select className="form-select" style={{ fontSize: 12, padding: '6px 8px' }} value={period} onChange={e => setPeriod(e.target.value)}>{PERIODS.map(p => <option key={p}>{p}</option>)}</select></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Currency</label><select className="form-select" style={{ fontSize: 12, padding: '6px 8px' }} value={currency} onChange={e => setCurrency(e.target.value)}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Status</label><div style={{ padding: '6px 0', fontSize: 12, fontWeight: 600, color: 'var(--fac-text)' }}>{editId ? budgets.find(b => b.id === editId)?.status || 'Draft' : 'Draft'}</div></div>
        </div>

        {/* Items Grid */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)' }}>Budget Items ({items.length})</div>
            <button className="btn-sm btn-primary" style={{ fontSize: 12 }} onClick={() => openItemForm()}>+ Add Item</button>
          </div>
          {items.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', fontStyle: 'italic', padding: '16px 0', textAlign: 'center' }}>No items added. Click "+ Add Item" to start building your budget.</div>
          ) : (
            <div className="table-wrap">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: 'var(--table-head)' }}>
                    <th style={{ padding: '5px 6px', textAlign: 'left', width: 20 }}></th>
                    <th style={{ padding: '5px 6px', textAlign: 'left' }}>Code</th>
                    <th style={{ padding: '5px 6px', textAlign: 'left' }}>Category</th>
                    <th style={{ padding: '5px 6px', textAlign: 'left' }}>Item Name</th>
                    <th style={{ padding: '5px 6px', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '5px 6px', textAlign: 'left' }}>Unit</th>
                    <th style={{ padding: '5px 6px', textAlign: 'right' }}>Unit Price</th>
                    <th style={{ padding: '5px 6px', textAlign: 'right' }}>Total</th>
                    <th style={{ padding: '5px 6px', textAlign: 'center', width: 60 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '4px 4px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                          <button style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 12, color: 'var(--fac-text-sub)', lineHeight: 1 }} onClick={() => moveItem(idx, -1)} disabled={idx === 0}>â–²</button>
                          <button style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 12, color: 'var(--fac-text-sub)', lineHeight: 1 }} onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1}>â–¼</button>
                        </div>
                      </td>
                      <td style={{ padding: '4px 6px', fontWeight: 600, fontSize: 12 }}>{item.code}</td>
                      <td style={{ padding: '4px 6px' }}><span className={`badge ${item.category === 'Equipment' ? 'badge-blue' : item.category === 'Software' ? 'badge-green' : item.category === 'Training' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 12 }}>{item.category}</span></td>
                      <td style={{ padding: '4px 6px', fontWeight: 600 }}>{item.name}</td>
                      <td style={{ padding: '4px 6px', textAlign: 'right' }}>{item.quantity}</td>
                      <td style={{ padding: '4px 6px', fontSize: 12 }}>{item.unit}</td>
                      <td style={{ padding: '4px 6px', textAlign: 'right' }}>{fc(item.unitPrice)}</td>
                      <td style={{ padding: '4px 6px', textAlign: 'right', fontWeight: 700, color: 'var(--fac-primary)' }}>{fc(item.totalAmount)}</td>
                      <td style={{ padding: '4px 4px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                          <button className="btn-sm btn-ghost" style={{ fontSize: 12, padding: '1px 4px' }} onClick={() => openItemForm(item)}>âœŽ</button>
                          <button className="btn-sm btn-ghost" style={{ fontSize: 12, padding: '1px 4px', color: 'var(--fac-danger)' }} onClick={() => deleteItem(item.id)}>âœ•</button>
                          <button className="btn-sm btn-ghost" style={{ fontSize: 12, padding: '1px 4px', color: 'var(--fac-primary)' }} onClick={() => duplicateItem(item)}>â§‰</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Summary */}
          {items.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6, marginTop: 10 }}>
              {CATEGORIES.filter(c => (totalsByCategory[c] || 0) > 0).map(c => (
                <div key={c} style={{ background: 'var(--row-hover)', borderRadius: 6, padding: '6px 10px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)', textTransform: 'uppercase' }}>{c}</div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--fac-text)' }}>{fc(totalsByCategory[c] || 0)}</div>
                </div>
              ))}
              <div style={{ background: '#00517210', borderRadius: 6, padding: '6px 10px', border: '1px solid var(--fac-primary)30' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)', textTransform: 'uppercase' }}>Grand Total</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--fac-primary)' }}>{fc(grandTotal)}</div>
              </div>
            </div>
          )}
        </div>

        {/* Business Justification */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>Business Justification <span style={{ color: 'var(--fac-danger)' }}>*</span></div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6, flexWrap: 'wrap' }}>
            {[
              { cmd: 'bold', label: 'B' },
              { cmd: 'italic', label: 'I' },
              { cmd: 'underline', label: 'U' },
              { cmd: 'insertUnorderedList', label: '•' },
              { cmd: 'insertOrderedList', label: '1.' },
            ].map(b => (
              <button key={b.cmd} type="button" style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onMouseDown={e => { e.preventDefault(); execCmd(b.cmd); }}>
                {b.label}
              </button>
            ))}
          </div>
          <div ref={justRef}
            contentEditable
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(justification) }}
            onInput={() => { setJustification(justRef.current?.innerHTML || ''); setJustError(false); }}
            style={{ minHeight: 120, padding: 10, fontSize: 12, lineHeight: 1.6, border: `1px solid ${justError ? '#A32A22' : 'var(--border)'}`, borderRadius: 6, background: 'var(--card)', outline: 'none', color: 'var(--fac-text)' }}
          />
          {justError && <div style={{ fontSize: 12, color: 'var(--fac-danger)', marginTop: 2 }}>Justification is required before submitting.</div>}
          <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 4 }}>Explain why the budget is required, business objectives, expected benefits, ROI, risks if not approved, and impact on operations.</div>
        </div>

        {/* Supporting Documents */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>Supporting Documents</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <label style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)', background: 'var(--card)' }}>
              + Attach File
              <input type="file" style={{ display: 'none' }} onChange={handleFile} />
            </label>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Quotations, invoices, proposals, images, PDF, Excel, Word</span>
          </div>
          {documents.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {documents.map((d, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--row-hover)', borderRadius: 6, padding: '3px 8px', fontSize: 12 }}>
                  <span style={{ color: 'var(--fac-primary)', fontWeight: 600 }}>{d.name}</span>
                  <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 12, padding: 0 }} onClick={() => removeDoc(i)}>âœ•</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <button className="btn-cancel" onClick={() => setView('list')}>Cancel</button>
          <button className="btn-sm" style={{ background: 'var(--row-hover)', border: '1px solid var(--border)', padding: '7px 18px', borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            onClick={() => handleSave('Draft')}>Save as Draft</button>
          <button className="btn-submit" disabled={!title || items.length === 0}
            onClick={() => handleSave('Submitted')}>Submit for Approval</button>
        </div>
      </div>

      {/* Item Form Modal */}
      {showItemForm && (
        <div className="modal-overlay" onClick={() => setShowItemForm(false)}>
          <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">{editItemId ? 'Edit Item' : 'Add Budget Item'}</div>
              <button className="form-close" onClick={() => setShowItemForm(false)}>âœ•</button>
            </div>
            <div style={{ padding: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Item Code</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px', background: 'var(--row-hover)' }} value={itemCode} disabled /></div>
                <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Category</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px' }} placeholder="e.g. Equipment, Software..." value={itemCat} onChange={e => setItemCat(e.target.value)} /></div>
              </div>
              <div className="field" style={{ marginBottom: 8 }}><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Item Name</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px', width: '100%' }} placeholder="e.g. Desktop Computer" value={itemName} onChange={e => setItemName(e.target.value)} /></div>
              <div className="field" style={{ marginBottom: 8 }}><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Description</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px', width: '100%' }} placeholder="Optional description" value={itemDesc} onChange={e => setItemDesc(e.target.value)} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
                <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Quantity</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px' }} type="number" min={1} value={itemQty} onChange={e => setItemQty(Math.max(1, Number(e.target.value)))} /></div>
                <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Unit</label><input className="form-input" style={{ fontSize: 12, padding: '5px 8px' }} placeholder="e.g. Unit, Box, License" value={itemUnit} onChange={e => setItemUnit(e.target.value)} /></div>
                <div className="field"><label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>Unit Price (AED)</label>
                  <div style={{ display: 'flex', alignItems: 'center', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 6, padding: '0 8px' }}>
                    <span style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginRight: 4 }}>AED</span>
                    <input className="form-input" style={{ width: '100%', border: 'none', padding: '5px 0', fontSize: 12, outline: 'none', boxShadow: 'none' }} type="text" inputMode="numeric" placeholder="0" value={itemPrice ? itemPrice.toLocaleString('en-AE') : ''} onChange={e => { const v = e.target.value.replace(/[^0-9]/g, ''); setItemPrice(v ? Number(v) : 0); }} />
                  </div>
                </div>
              </div>
              <div style={{ background: 'var(--row-hover)', borderRadius: 6, padding: '8px 12px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Total Amount</span>
                <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--fac-primary)' }}>{fc(calcTotal(itemQty, itemPrice))}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn-cancel" onClick={() => setShowItemForm(false)}>Cancel</button>
                <button className="btn-submit" disabled={!itemName || itemPrice <= 0} onClick={saveItem}>{editItemId ? 'Update' : 'Add'} Item</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* â•â•â•â•â•â•â•â•â•â•â• Approval Actions Component â•â•â•â•â•â•â•â•â•â•â• */
function ApprovalActions({ budget, onAction }: { budget: EnterpriseBudget; onAction: (action: 'Approved' | 'Rejected' | 'Returned', comment: string) => void }) {
  const { currentUser } = useERP();
  const [comment, setComment] = useState('');
  const [action, setAction] = useState<'Approved' | 'Rejected' | 'Returned' | null>(null);

  const approvedSteps = budget.approvalLog.filter(l => l.action === 'Approved').length;
  const nextStep = approvedSteps + 1;
  const stepLabel = ['Line Manager', 'Department Head', 'Finance', 'CEO / Director'][nextStep - 1] || 'Final';

  const canApprove =
    (nextStep === 1 && currentUser?.role === 'Manager') ||
    (nextStep === 2 && (currentUser?.role === 'Manager' || currentUser?.role === 'Super Admin')) ||
    (nextStep === 3 && currentUser?.dept === 'Finance') ||
    (nextStep === 4 && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager'));

  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Approval Action — {stepLabel}</div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <select className="form-select" style={{ fontSize: 12, padding: '5px 8px', width: 130 }} value={action || ''} onChange={e => setAction(e.target.value as any)}>
          <option value="">Select action...</option>
          <option value="Approved">Approve</option>
          <option value="Returned">Return for Revision</option>
          <option value="Rejected">Reject</option>
        </select>
        <input className="form-input" style={{ flex: 1, minWidth: 140, padding: '5px 8px', fontSize: 12 }} placeholder="Add comment..." value={comment} onChange={e => setComment(e.target.value)} />
        <button className="btn-sm btn-primary" disabled={!action || (action !== 'Approved' && !comment)} onClick={() => { onAction(action!, comment); setComment(''); setAction(null); }}>
          Submit
        </button>
      </div>
    </div>
  );
}
