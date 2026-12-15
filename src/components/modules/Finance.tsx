'use client';

import { FinanceReportScope, financeReport } from '@/components/reports/FinanceReportDownloads';
import { lpoToRecord } from '@/lib/lpo-store';
import { canApprovePurchase, canProcessPurchase, purchaseStorage, selectFinanceBudget } from '@/lib/finance-purchase-posting';
import { apiJson } from '@/lib/api-client';
import { nextFacRequestNo, shortRequestRef } from '@/lib/request-number';
import { dubaiDate } from '@/lib/department-kpis';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { FINANCE_VIEWS as VIEWS, FINANCE_VIEW_ALIAS, FINANCE_VIEW_ROUTES, type FinanceView as View } from '@/data/finance-navigation';
import {useFinanceWorkflow} from '@/lib/use-finance-workflow';
import { useModuleView } from '@/lib/use-module-view';

import FinanceOverview from './FinanceOverview';
import FinanceDashboard from './finance/FinanceDashboard';
import FinanceDashboardLive from './finance/FinanceDashboardLive';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import BudgetManagement from './finance/BudgetManagement';
import PurchaseRequests from './finance/PurchaseRequests';
import EventFinance from './EventFinance';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import type { ButtonVariant } from '@/components/ui/FAC360Buttons';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import FinanceRequestWorkflow from '@/components/modules/FinanceRequestWorkflow';
import FinanceRequestsV2 from '@/components/modules/finance/FinanceRequestsV2';
import FinanceApprovalsV2 from '@/components/modules/finance/FinanceApprovalsV2';
import FinanceProcurementV2 from '@/components/modules/finance/FinanceProcurementV2';
import FinanceBudgetsV2 from '@/components/modules/finance/FinanceBudgetsV2';
import FinanceSuppliersV2 from '@/components/modules/finance/FinanceSuppliersV2';
import FinancePayablesV2 from '@/components/modules/finance/FinancePayablesV2';
import FinanceReceivablesV2 from './finance/FinanceReceivablesV2';
import FinanceBankingV2 from './finance/FinanceBankingV2';
import FinanceEventFinanceV2 from './finance/FinanceEventFinanceV2';
import FinanceSettingsV2 from '@/components/modules/finance/FinanceSettingsV2';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import LPOManagementSystem from '@/components/modules/LPOManagementSystem';
import LPOSystem from '@/components/modules/LPOSystem';
import Procurement from '@/components/modules/Procurement';
import Accounting from '@/components/modules/Accounting';
import VATCompliance from '@/components/modules/VATCompliance';
import FinanceVATV2 from '@/components/modules/finance/FinanceVATV2';
import FinanceStatementsV2 from '@/components/modules/finance/FinanceStatementsV2';
import FinancePettyCashV2 from '@/components/modules/finance/FinancePettyCashV2';
import FinanceProjectBudgetsV2 from '@/components/modules/finance/FinanceProjectBudgetsV2';
import FinanceFixedAssetsV2 from '@/components/modules/finance/FinanceFixedAssetsV2';
import FinanceLedgerV2 from '@/components/modules/finance/FinanceLedgerV2';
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
  PettyCashEntry, PettyCashReconciliation,
} from '@/types';
import { sanitizeRichHtml } from '@/lib/crypto';
import { withPrintReportDashboard } from '@/lib/print-report-dashboard';
import { useServerDataset } from '@/lib/use-server-dataset';
import { ProjectFinanceQueue } from '@/components/projects/ProjectFinanceQueue';
import {
  FIN_TABLES, activityCodec, budgetCodec, calendarCodec, purchaseCodec, reconCodec,
} from '@/lib/finance-datasets';
import {
  PETTY_CATEGORIES, PETTY_CATEGORY_LIMITS, PETTY_TRANSACTION_LIMIT,
  findPettyDuplicate, pettyCountsInBalance, pettyLimitFor, pettyMonthOf, pettyStatus,
} from '@/lib/petty-cash-policy';
import { USERS } from '@/data/users';
import { PETTY_CASH_CODE, PETTY_BANK_CODE } from '@/lib/finance-codes';
import { DashboardMetricGrid, DashboardStat } from "@/components/ui/DashboardPrimitives";
import DataTable, { type DataTableColumn } from '@/components/ui/DataTable';


const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {} // prettier-ignore
};

const LS = { BUDGETS: purchaseStorage.budgets, HISTORY: purchaseStorage.history, ACTIVITIES: 'fin_activities_v2', CALENDAR: 'fin_calendar_v2', PURCHASES: purchaseStorage.requests, PETTY: 'fin_petty_v3', PETTY_RECON: 'fin_petty_recons_v1' };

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
    ${withPrintReportDashboard(sanitizeRichHtml(bodyHtml), title)}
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
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

/* â”€â”€â”€ Screen scaffold â”€â”€â”€
   Every Finance tab opens with the same title row, keeps its actions in one
   right-aligned cluster, and puts filters in their own row above the register. */
function FinHead({ title, count, children }: { title: string; count?: number; children?: React.ReactNode }) {
  return <PageActionBar title={title} count={count}>{children}</PageActionBar>;
}

function FinQueueNote({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <div className="fin-note" role="status">
      <span>{label}</span>
      <div className="fin-actions"><Button size="sm" className="fin-chip" type="button" onClick={onClear}>Show all</Button></div>
    </div>
  );
}

const priorityTag = (p: string) => <span className="fin-priority" data-priority={p}>{p}</span>;

const signedAmount = (amount: number, positive: boolean) => (
  <span className={positive ? 'fin-in' : 'fin-out'}>{positive ? '+' : '-'}{formatCurrency(amount)}</span>
);

/* The four numbers every budget card and the budget print-out show. */
const funds = (budget?: FinanceBudget) => ({
  allocated: budget?.totalAllocated || 0,
  used: budget?.usedAmount || 0,
  available: budget?.remainingAmount || 0,
  committed: budget?.pendingAmount || 0,
  pct: budget && budget.totalAllocated > 0 ? Math.min((budget.usedAmount / budget.totalAllocated) * 100, 100) : 0,
});

/* Procurement rows are merged into the Finance register and keep their own
   status vocabulary, so the row type widens status and adds the source. */
type PurchaseRow = Omit<PurchaseRequest, 'status'> & { source: string; status: string };

/* One status vocabulary for the purchase register: the chips, the KPI cards and
   the deep links (?queue=) all read from the same map. */
const FILTER_STATUSES: Record<string, string[]> = {
  draft: ['Draft'],
  pending: ['Pending Manager Approval', 'Quotations Pending', 'Manager Approval', 'Finance Review', 'Finance Approval', 'Pending'],
  approved: ['Approved'],
  ordered: ['Ordered', 'LPO Generated'],
  received: ['Received', 'Goods Received', 'Invoice Submitted', 'Invoice Verified', 'Paid', 'Closed'],
  rejected: ['Rejected'], returned: ['Returned'],
};
const PURCHASE_FILTERS: [string, string][] = [
  ['all', 'All'], ['draft', 'Draft'], ['pending', 'Pending Approval'], ['approved', 'Approved'],
  ['ordered', 'Ordered'], ['received', 'Received'], ['returned', 'Returned'],
  ['rejected', 'Rejected'], ['urgent', 'High / Urgent'],
];
const PURCHASE_QUEUES = [
  { key: 'pending', label: 'Awaiting approval' },
  { key: 'approved', label: 'Awaiting order' },
  { key: 'ordered', label: 'Ordered' },
  { key: 'received', label: 'Received / later stages' },
];

/* The distribution bar reads the same status map as the select, in the order
   a request travels through the pipeline. */
const PURCHASE_SEGMENTS: { key: string; short: string; tone: string }[] = [
  { key: 'draft', short: 'Draft', tone: 'flat' },
  { key: 'pending', short: 'To approve', tone: 'watch' },
  { key: 'approved', short: 'Approved', tone: 'ok' },
  { key: 'ordered', short: 'Ordered', tone: 'soft' },
  { key: 'received', short: 'Paid', tone: 'done' },
  { key: 'rejected', short: 'Rejected', tone: 'crit' },
];

/* Requested dates arrive as dd-mm-yyyy or ISO depending on where they were saved. */
const parseDate = (value?: string): number => {
  if (!value) return 0;
  const dmy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(value.trim());
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
};
const PERIODS: [string, string][] = [
  ['', 'All time'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['ytd', 'This year'],
];
const inPeriod = (value: string | undefined, period: string): boolean => {
  if (!period) return true;
  const t = parseDate(value);
  if (!t) return false;
  if (period === 'ytd') return new Date(t).getFullYear() === new Date().getFullYear();
  return Date.now() - t <= Number(period) * 86400000;
};

/* Approval timeline in the request drawer. */
const stepState = (done: boolean, current: boolean, blocked: boolean) =>
  blocked ? 'blocked' : done ? 'done' : current ? 'current' : 'pending';
function purchaseTimeline(p: PurchaseRow, commitment?: BudgetHistoryEntry) {
  const s = p.status;
  const received = FILTER_STATUSES.received.includes(s);
  const ordered = FILTER_STATUSES.ordered.includes(s);
  const rejected = s === 'Rejected' || s === 'Returned';
  const approved = s === 'Approved' || ordered || received;
  const submitted = s !== 'Draft';
  return [
    { state: stepState(submitted, !submitted, false), title: 'Request submitted',
      meta: `${p.requestedBy || '—'} · ${p.requestedDate || '—'}` },
    { state: stepState(approved, submitted && !approved && !rejected, rejected), title: 'Manager approval',
      meta: approved ? `${p.approvedBy || 'Approved'} · ${p.approvedDate || '—'}` : rejected ? 'Returned to requester' : 'Awaiting decision' },
    { state: stepState(!!commitment, approved && !commitment && !received, false), title: 'Finance commitment',
      meta: commitment ? (commitment.actualInvoiceId
        ? `Invoice ${commitment.actualInvoiceNo} · ${formatCurrency(commitment.actualAmount ?? 0)}`
        : `Committed ${formatCurrency(commitment.amount)}`) : approved ? 'Budget ring-fenced on approval' : '—' },
    { state: stepState(ordered || received, approved && !ordered && !received, false), title: 'Order placed',
      meta: ordered || received ? 'Supplier engaged' : approved ? 'Ready to order' : '—' },
    { state: stepState(received, ordered, false), title: 'Received / later stages',
      meta: received ? 'Closed' : ordered ? 'Awaiting goods and invoice' : '—' },
  ];
}

const defaultBudget = (dept: string): FinanceBudget => ({
  id: '', department: dept, fiscalYear: new Date().getFullYear(), fiscalMonth: new Date().getMonth() + 1,
  totalAllocated: 0, usedAmount: 0, remainingAmount: 0, pendingAmount: 0,
  status: 'Active', description: '', attachmentName: '', attachmentData: '',
  createdBy: '', createdAt: today(), approvedBy: '', approvedAt: '',
});

export default function Finance() {
  const { currentUser, syncDeptBudgets, syncBudgetHistory, lpoData } = useERP();
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [view, , viewHref] = useModuleView<View>('finance', 'dashboard', VIEWS, FINANCE_VIEW_ALIAS, undefined, FINANCE_VIEW_ROUTES);
  const { rows: budgets, setRows: setBudgets, acceptServerRow: acceptBudget } = useServerDataset<FinanceBudget>(
    FIN_TABLES.BUDGETS, LS.BUDGETS, INITIAL_FINANCE_BUDGETS, budgetCodec);
  const [budgetHistory, setBudgetHistory] = useState<BudgetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, INITIAL_BUDGET_HISTORY));
  const { rows: recordedActivities, setRows: setActivities } = useServerDataset<FinanceActivity>(
    FIN_TABLES.ACTIVITIES, LS.ACTIVITIES, INITIAL_FINANCE_ACTIVITIES, activityCodec);
  const [auditActivities, setAuditActivities] = useState<FinanceActivity[]>([]);
  const [auditError, setAuditError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => { apiJson<FinanceActivity[]>('/api/finance/activity').then(rows => { if (active && Array.isArray(rows)) {setAuditActivities(rows);setAuditError(false);} }).catch(() => {if(active)setAuditError(true);}); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('finance-records-changed', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('finance-records-changed', refresh); };
  }, []);
  const activities = useMemo(() => {
    const merged = new Map(auditActivities.map(row => [row.id, row]));
    recordedActivities.forEach(row => merged.set(row.id, row));
    return [...merged.values()].sort((a,b) => b.date.localeCompare(a.date));
  }, [auditActivities, recordedActivities]);

  /* Keeps the Finance calendar register mirrored to the server. */
  const {rows:calendarEvents,setRows:setCalendarEvents,hydrated:calendarReady}=useServerDataset<FinanceCalendarEvent>(
    FIN_TABLES.CALENDAR, LS.CALENDAR, INITIAL_FINANCE_CALENDAR_EVENTS, calendarCodec);
  useEffect(()=>{
    if(!calendarReady)return;
    try{
      const old=JSON.parse(localStorage.getItem('fin_calendar')||'[]') as FinanceCalendarEvent[];
      const missing=old.filter(e=>e.id&&!calendarEvents.some(c=>c.id===e.id));
      if(missing.length)setCalendarEvents(current=>[...current,...missing]);
    }catch{}
  },[calendarReady,calendarEvents,setCalendarEvents]);
  const { rows: purchaseReqs, acceptServerRow: acceptPurchase } = useServerDataset<PurchaseRequest>(
    FIN_TABLES.PURCHASES, LS.PURCHASES, INITIAL_PURCHASE_REQUESTS, purchaseCodec);
  const [pettyCashHistory,setPettyCashHistory]=useState<PettyCashEntry[]>([]);
  const [pettyLedger, setPettyLedger] = useState({ openingBalance: 0, balance: 0 });
  const pettyLoadVersion = useRef(0);
  const [pettyLoadError,setPettyLoadError]=useState('');
  const [legacyPetty]=useState<PettyCashEntry[]>(()=>loadPersisted<PettyCashEntry[]>('fin_petty_v3',[]));
  const { rows: pettyRecons, setRows: setPettyRecons } = useServerDataset<PettyCashReconciliation>(
    FIN_TABLES.PETTY_RECON, LS.PETTY_RECON, [], reconCodec);
  const canApprovePetty = canProcessPurchase(currentUser);

  const reloadPetty = useCallback(async () => {
    const version = ++pettyLoadVersion.current;
    try {
      const result = await apiJson<{ entries: PettyCashEntry[]; openingBalance: number; balance: number }>('/api/finance/petty-cash');
      if (version !== pettyLoadVersion.current) return;
      setPettyCashHistory(result.entries);
      setPettyLedger({ openingBalance: result.openingBalance, balance: result.balance });
      setPettyLoadError('');
    } catch (error) {
      if (version === pettyLoadVersion.current) setPettyLoadError(error instanceof Error ? error.message : 'Could not load petty cash.');
    }
  }, []);
  useEffect(() => {
    const refresh = () => { void reloadPetty(); };
    refresh();
    window.addEventListener('finance-records-changed', refresh);
    window.addEventListener('focus', refresh);
    const timer = view === 'pettycash' ? window.setInterval(refresh, 15000) : undefined;
    return () => {
      pettyLoadVersion.current += 1;
      window.removeEventListener('finance-records-changed', refresh);
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [reloadPetty, view]);
  const [showForm, setShowForm] = useState<'budget' | 'purchase' | 'petty-topup' | 'petty-expense' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [budgetFormDept, setBudgetFormDept] = useState<string | null>(null);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [pettyDetail, setPettyDetail] = useState<PettyCashEntry | null>(null);
  const [pettyMonthFilter, setPettyMonthFilter] = useState<string | null>(null);
  const [budgetDeptFilter, setBudgetDeptFilter] = useState<string | null>(null);
  const [queue, setQueue] = useState('');
  const purchaseFilter = view === 'purchases' ? queue : '';
  const [prDept, setPrDept] = useState('');
  const [prRequestor, setPrRequestor] = useState('');
  const [prPeriod, setPrPeriod] = useState('');
  const [prQuery, setPrQuery] = useState('');
  const [prDetail, setPrDetail] = useState<PurchaseRow | null>(null);
  useEffect(() => {
    const syncQueue = () => setQueue(new URLSearchParams(window.location.search).get('queue') || '');
    syncQueue();
    return subscribeToNavigation(syncQueue);
  }, []);
  const [purchaseError, setPurchaseError] = useState('');
  const [budgetError, setBudgetError] = useState('');
  const [postingPurchase, setPostingPurchase] = useState(false);

  useEffect(() => { syncDeptBudgets(budgets); }, [budgets, syncDeptBudgets]);
  /* Budget history is an audit trail: localStorage stays the fast cache, but
     every revision is also written to finance_budget_history so a cleared
     browser cannot erase it. */
  const historySynced = useRef<Set<string>>(new Set());
  useEffect(() => {
    savePersisted(LS.HISTORY, budgetHistory);
    syncBudgetHistory(budgetHistory);
    const unsynced = budgetHistory.filter(entry => entry.id && !historySynced.current.has(entry.id));
    if (!unsynced.length) return;
    unsynced.forEach(entry => historySynced.current.add(entry.id));
    void apiJson('/api/data', {
      method: 'POST',
      body: JSON.stringify({ table: 'finance_budget_history', data: unsynced }),
    }).catch(() => { unsynced.forEach(entry => historySynced.current.delete(entry.id)); });
  }, [budgetHistory, syncBudgetHistory]);
  useEffect(() => {
    let active = true;
    void apiJson<BudgetHistoryEntry[]>('/api/data?table=finance_budget_history').then(saved => {
      if (!active || !Array.isArray(saved)) return;
      saved.forEach(entry => historySynced.current.add(entry.id));
      setBudgetHistory(current => [...saved, ...current.filter(entry => !saved.some(row => row.id === entry.id))]);
    }).catch(() => {});
    void apiJson<BudgetHistoryEntry[]>('/api/data?table=finance_purchase_postings').then(postings => {
      if (!active || !Array.isArray(postings)) return;
      postings.forEach(entry => historySynced.current.add(entry.id));
      setBudgetHistory(current => [...postings, ...current.filter(entry => !postings.some(posting => posting.id === entry.id))]);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const isFinanceAdmin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = canApprovePurchase(currentUser);
  const canOrderOrReceive = canProcessPurchase(currentUser);

  /* One role gate for the purchase register: the row menu and the drawer CTA
     ask the same question so they can never offer different actions. */
  const purchaseActions = (p: PurchaseRow) => {
    const to = (status: Parameters<typeof changePurchaseStatus>[1], label: string, variant: string) =>
      ({ label, variant, run: () => changePurchaseStatus(p.id, status) });
    if (p.source === 'Procurement') return [];
    if (p.status === 'Draft') return [to('Pending Manager Approval', 'Submit for Approval', 'secondary')];
    if (p.status === 'Pending Manager Approval' && isManager)
      return [to('Approved', 'Approve', 'primary'), to('Rejected', 'Reject', 'danger')];
    if (p.status === 'Approved' && canOrderOrReceive) return [to('Ordered', 'Mark Ordered', 'secondary')];
    if (p.status === 'Ordered' && canOrderOrReceive) return [to('Received', 'Mark Received', 'secondary')];
    return [];
  };

  const actCounterRef = useRef(0);
  const addActivity = useCallback((type: FinanceActivity['type'], desc: string, dept: string, amount: number, details: string) => {
    actCounterRef.current += 1;
    setActivities(prev => [{ id: `FA-${Date.now()}-${actCounterRef.current}`, date: today(), type, description: desc, department: dept, amount, user: currentUser?.name || '', details }, ...prev]);
  }, [currentUser]);

  const saveBudget = (budget: FinanceBudget | null, id: string) => {
    const previous = budgets.find(item => item.id === id);
    if (!budget && budgetHistory.some(entry => entry.budgetId === id && entry.action === 'Commitment' && !entry.actualInvoiceId)) {
      setPurchaseError('This budget has an open purchase commitment.');
      return;
    }
    /* Approval is server-owned: a preparer's line starts as Draft and only a
       Finance manager can activate it (see /api/finance/budgets/approve). */
    const approval: Pick<FinanceBudget, 'status' | 'approvedBy' | 'approvedAt' | 'createdBy' | 'createdAt'> = previous
      ? {
        status: !isManager && previous.status !== 'Draft' ? previous.status : (budget?.status ?? previous.status),
        approvedBy: previous.approvedBy,
        approvedAt: previous.approvedAt,
        createdBy: previous.createdBy,
        createdAt: previous.createdAt,
      }
      : {
        status: isManager ? (budget?.status ?? 'Active') : 'Draft',
        approvedBy: isManager ? (currentUser?.name || '') : '',
        approvedAt: isManager ? new Date().toISOString() : '',
        createdBy: currentUser?.username || '',
        createdAt: today(),
      };
    setBudgets(current => previous
      ? current.flatMap(item => item.id !== id ? [item] : budget ? [{
        ...budget, ...approval, usedAmount: item.usedAmount, pendingAmount: item.pendingAmount,
        purchasePostingVersion: item.purchasePostingVersion,
        remainingAmount: budget.totalAllocated - item.usedAmount - item.pendingAmount,
      }] : [])
      : budget ? [{ ...budget, ...approval, id }, ...current] : current);
    setBudgetHistory(current => [{
      id: 'BH-' + crypto.randomUUID(), budgetId: id, date: today(), requestId: '',
      amount: budget?.totalAllocated ?? previous?.totalAllocated ?? 0,
      department: budget?.department ?? previous?.department ?? '',
      action: !budget ? 'Deduction' : previous ? 'Adjustment' : 'Allocation',
      description: !budget ? 'Budget deleted' : previous ? 'Budget updated' : (`Budget created${approval.status === 'Draft' ? ' (awaiting approval)' : ''}`),
      approvedBy: currentUser?.name || '',
    }, ...current]);
    setEditId(null); setShowForm(null); setBudgetFormDept(null);
  };

  const decideBudget = async (budget: FinanceBudget, action: 'approve' | 'reject', reason = '') => {
    setBudgetError('');
    try {
      const result = await apiJson<{ budget: FinanceBudget }>('/api/finance/budgets/approve', {
        method: 'POST',
        body: JSON.stringify({ id: budget.id, action, reason }),
      });
      acceptBudget(result.budget);
      setBudgetHistory(current => [{
        id: 'BH-' + crypto.randomUUID(), budgetId: budget.id, date: today(), requestId: '',
        amount: budget.totalAllocated, department: budget.department,
        action: action === 'approve' ? 'Allocation' : 'Adjustment',
        description: action === 'approve'
          ? `Budget approved by ${currentUser?.name || currentUser?.username || ''}`
          : `Budget returned: ${reason || 'no reason given'}`,
        approvedBy: currentUser?.name || '',
      }, ...current]);
    } catch (error) {
      setBudgetError((error as Error).message || 'Budget approval failed.');
    }
  };
  const [budgetDecision, setBudgetDecision] = useState<FinanceBudget | null>(null);

  const [eventHolds, setEventHolds] = useState<Record<string, number>>({});
  useEffect(() => {
    if (view !== 'budget' && view !== 'dashboard') return;
    const controller = new AbortController();
    const refreshHolds = () => void apiJson<{ holds: Record<string, number> }>('/api/finance/event-finance?budgetHolds=1',
      { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setEventHolds(result.holds || {});
    }).catch(() => {});
    refreshHolds();
    const timer = window.setInterval(refreshHolds, 15000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [view, budgets]);
  // These copies are for display only. Finance saves the original budget rows.
  const displayedBudgets = budgets.map(budget => ({
    ...budget,
    remainingAmount: Math.round((budget.remainingAmount - (eventHolds[budget.id] || 0)) * 100) / 100,
    pendingAmount: Math.round(((budget.pendingAmount || 0) + (eventHolds[budget.id] || 0)) * 100) / 100,
  }));
  const totalBudget = budgets.reduce((s, b) => s + b.totalAllocated, 0);
  const totalUsed = budgets.reduce((s, b) => s + b.usedAmount, 0);
  const totalPending = displayedBudgets.reduce((s, b) => s + (b.pendingAmount || 0), 0);
  const totalRemaining = displayedBudgets.reduce((s, b) => s + b.remainingAmount, 0);

  const {rows:sharedProcurement}=useFinanceWorkflow<{id:string;items?:{name:string;qty:number}[];dept:string;requester?:string;totalEstimated?:number;priority?:PurchaseRequest['priority'];status:string;requesterName?:string;date?:string;justification?:string}>('procurement','procurement_v1');
  const procPRs = useMemo(() => {
    if (view !== 'purchases' && view !== 'dashboard') return [];
    const requests=sharedProcurement;
    return requests.filter(request => isFinanceAdmin || isManager || request.requester === currentUser?.username)
      .map(request => {
        const quantity = request.items?.reduce((sum, item) => sum + item.qty, 0) || 0;
        return {
          id: request.id, source: 'Procurement', itemName: request.items?.[0]?.name || 'Multiple items',
          description: request.justification || '', department: request.dept,
          quantity, totalCost: request.totalEstimated || 0,
          estimatedCost: quantity ? (request.totalEstimated || 0) / quantity : 0,
          priority: request.priority || 'Medium', status: request.status,
          requestedBy: request.requesterName || '', requestedDate: request.date || '',
          approvedBy: '', approvedDate: '', attachments: [], notes: '',
        };
      });
  }, [view, isFinanceAdmin, isManager, currentUser?.username, sharedProcurement]);

  const commitments = new Map(budgetHistory.filter(entry => entry.action === 'Commitment')
    .map(entry => [entry.requestId, entry]));
  const register: PurchaseRow[] = [...purchaseReqs.map(request => ({ ...request, source: 'Finance' })), ...procPRs];
  /* The three toolbar selects narrow the register before the status split, so
     the KPI cards, the distribution bar and the table always agree. */
  const scopedRegister = register.filter(request =>
    (!prDept || request.department === prDept)
    && (!prRequestor || request.requestedBy === prRequestor)
    && inPeriod(request.requestedDate, prPeriod));
  const purchasesFor = (key: string): PurchaseRow[] => key === 'urgent'
    ? scopedRegister.filter(request => request.priority === 'Urgent' || request.priority === 'High')
    : FILTER_STATUSES[key] ? scopedRegister.filter(request => FILTER_STATUSES[key].includes(request.status)) : scopedRegister;
  const visiblePurchases = purchasesFor(purchaseFilter);
  const purchaseFacets = {
    departments: [...new Set(register.map(r => r.department).filter(Boolean))].sort(),
    requestors: [...new Set(register.map(r => r.requestedBy).filter(Boolean))].sort(),
  };
  /* The drawer follows the live row, so approving from it updates the timeline. */
  const detailRow = prDetail
    ? scopedRegister.find(p => p.source === prDetail.source && p.id === prDetail.id) ?? null
    : null;
  const visibleBudgets = queue === 'frozen' ? displayedBudgets.filter(budget => budget.status === 'Frozen') : displayedBudgets;
  const budgetRows = queue === 'frozen'
    ? visibleBudgets.map(budget => ({ department: budget.department, budget }))
    : [...visibleBudgets.map(budget=>({department:budget.department,budget})), ...ORG_DEPARTMENTS_FINANCE.filter(department=>!visibleBudgets.some(b=>b.department===department)).map(department=>({department,budget:undefined}))];
  const utilPct = totalBudget > 0 ? Math.round((totalUsed / totalBudget) * 100) : 0;
  const printBudgetOverview = () => printContent('Budget Overview — All Departments',
    `<table><thead><tr><th>Department</th><th>Allocated</th><th>Spent</th><th>Available</th><th>Committed</th><th>Utilization</th></tr></thead>
    <tbody>${budgetRows.map(({ department, budget }) => { const f = funds(budget); return `<tr><td>${department}</td><td>${formatCurrency(f.allocated)}</td><td>${formatCurrency(f.used)}</td><td>${formatCurrency(f.available)}</td><td>${formatCurrency(f.committed)}</td><td>${f.allocated > 0 ? Math.round(f.used / f.allocated * 100) : 0}%</td></tr>`; }).join('')}</tbody></table>
    <div class="section"><h3>Summary</h3><p>Total Allocated: ${formatCurrency(totalBudget)} · Total Spent: ${formatCurrency(totalUsed)} · Total Available: ${formatCurrency(totalRemaining)} · Committed: ${formatCurrency(totalPending)}</p></div>`);
  const historyRows = budgetDeptFilter ? budgetHistory.filter(h => h.department === budgetDeptFilter) : budgetHistory;
  const historyAllocated = historyRows.reduce((s, h) => s + (h.action === 'Allocation' || h.action === 'Adjustment' ? h.amount : 0), 0);
  const historyDeducted = historyRows.reduce((s, h) => s + (h.action === 'Deduction' ? h.amount : h.actualAmount ?? 0), 0);

  /* Filters apply to the register. The balance always comes from ledger 1050. */
  const approvedPetty = pettyCashHistory.filter(pettyCountsInBalance);
  const pendingPetty = pettyCashHistory.filter(e => pettyStatus(e) === 'Pending Approval');
  const pettyCashBalance = pettyLedger.balance;
  const visiblePetty = queue === 'expenses' ? pettyCashHistory.filter(entry => entry.type === 'expense') : pettyCashHistory;
  const monthKey = (date: string) => { const p = date.split('-'); return p[0].length === 4 ? `${p[0]}-${p[1]}` : `${p[2]}-${p[1]}`; };
  const pettyMonths = [...new Set(pettyCashHistory.map(e => monthKey(e.date)))].sort().reverse();
  const pettyRows = visiblePetty.filter(e => (!pettyMonthFilter || monthKey(e.date) === pettyMonthFilter)
    && (!selectedDate || e.date === selectedDate || e.date.split('-').reverse().join('-') === selectedDate));
  const pettyTopUps = approvedPetty.filter(e => e.type === 'topup').reduce((s, e) => s + e.amount, 0);
  const pettyExpenses = approvedPetty.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  const lastPettyTopUp = approvedPetty.filter(e => e.type === 'topup').sort((a, b) => b.date.localeCompare(a.date))[0];
  const pettyNet = pettyRows.filter(pettyCountsInBalance).reduce((s, e) => s + (e.type === 'topup' ? e.amount : -e.amount), 0);
  const pettyCustodian = approvedPetty.filter(e => e.type === 'topup' && e.custodian)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.custodian || '—';
  const reconciledMonths = new Set(pettyRecons.filter(r => r.signedOffBy && r.signedOffBy.trim()).map(r => r.month));

  const overviewDate = dubaiDate();
  const currentFiscalYear = Number(overviewDate.slice(0, 4));
  const [overviewYear, setOverviewYear] = useState<number | null>(null);
  const overviewYears = [...new Set([currentFiscalYear, ...budgets.map(budget => budget.fiscalYear).filter(Number.isFinite)])].sort((a, b) => b - a);
  const selectedYear = overviewYear !== null && overviewYears.includes(overviewYear) ? overviewYear
    : overviewYears.find(year => year <= currentFiscalYear && budgets.some(budget => budget.fiscalYear === year)) ?? currentFiscalYear;
  const overviewBudgets = displayedBudgets.filter(budget => budget.fiscalYear === selectedYear);

  const changePurchaseStatus = async (id: string, status: PurchaseRequest['status']) => {
    if (postingPurchase || ((status === 'Ordered' || status === 'Received') && !canOrderOrReceive) ||
      ((status === 'Approved' || status === 'Rejected') && !isManager)) return;
    setPostingPurchase(true);
    setPurchaseError('');
    try {
      const result = await apiJson<{
        request: PurchaseRequest; budget?: FinanceBudget; history?: BudgetHistoryEntry; posted?: boolean;
      }>('/api/finance/purchase-requests', {
        method: 'POST', body: JSON.stringify({ id, status }),
      });
      acceptPurchase(result.request);
      if (result.budget) acceptBudget(result.budget);
      const history = result.history;
      if (history) setBudgetHistory(current => [history, ...current.filter(entry => entry.id !== history.id)]);
      if (result.posted) addActivity('Budget', 'Funds committed: ' + result.request.itemName,
        result.request.department, result.request.totalCost, id + ' reserved by ' + currentUser?.name);
    } catch (error) {
      setPurchaseError(error instanceof Error ? error.message : 'Unable to save this purchase.');
    } finally {
      setPostingPurchase(false);
    }
  };

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];


  const buildFinanceReport = () => {
    if (view === 'dashboard' || view === 'budget') {
      const reportBudgets = view === 'dashboard'
        ? overviewBudgets
        : budgetDeptFilter ? visibleBudgets.filter(budget => budget.department === budgetDeptFilter) : visibleBudgets;
      const rows = reportBudgets.map(budget => ({
        ...budget,
        allocatedLabel: formatCurrency(budget.totalAllocated),
        spentLabel: formatCurrency(budget.usedAmount),
        committedLabel: formatCurrency(budget.pendingAmount),
        availableLabel: formatCurrency(budget.remainingAmount),
      }));
      const allocated = reportBudgets.reduce((sum, budget) => sum + budget.totalAllocated, 0);
      const spent = reportBudgets.reduce((sum, budget) => sum + budget.usedAmount, 0);
      const committed = reportBudgets.reduce((sum, budget) => sum + budget.pendingAmount, 0);
      const available = reportBudgets.reduce((sum, budget) => sum + budget.remainingAmount, 0);
      const utilisation = allocated > 0 ? Math.round((spent / allocated) * 100) : 0;
      return financeReport(
        view === 'dashboard' ? `Budget Report — ${selectedYear}` : 'Department Budgets Report',
        rows,
        [
          ['Department', 'department'], ['Year', 'fiscalYear'], ['Period', 'fiscalMonth'],
          ['Allocated', 'allocatedLabel'], ['Spent', 'spentLabel'], ['Committed', 'committedLabel'],
          ['Available', 'availableLabel'], ['Status', 'status'],
        ],
        {
          subtitle: `Fujairah Adventures Centre · Finance · Fiscal year ${selectedYear}`,
          meta: [
            { label: 'Fiscal year', value: String(selectedYear) },
            { label: 'Scope', value: view === 'dashboard' ? 'All departments' : budgetDeptFilter || 'All departments' },
            { label: 'Budget lines', value: String(reportBudgets.length) },
            { label: 'Prepared by', value: currentUser?.name || currentUser?.username || '' },
            { label: 'Generated', value: today() },
            { label: 'Currency', value: 'AED' },
          ],
          summary: [
            { label: 'Total allocated', value: formatCurrency(allocated) },
            { label: 'Spent', value: formatCurrency(spent) },
            { label: 'Committed', value: formatCurrency(committed) },
            { label: 'Available', value: formatCurrency(available) },
            { label: 'Utilisation', value: `${utilisation}%` },
          ],
          totals: [
            'TOTAL', '', '',
            formatCurrency(allocated), formatCurrency(spent), formatCurrency(committed), formatCurrency(available), '',
          ],
          notes: [
            'Committed amounts are approved requests that are still waiting for a supplier invoice.',
            'Available = allocated − spent − committed. A negative available balance is flagged in the register.',
          ],
          signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
          orientation: 'landscape',
          columnWidths: [16, 7, 8, 12, 12, 12, 12, 10],
          aligns: ['left', 'center', 'center', 'right', 'right', 'right', 'right', 'left'],
          generatedBy: currentUser?.name || currentUser?.username || '',
        },
      );
    }
    if (view === 'purchases') {
      const rows = visiblePurchases.map(request => ({
        ...request,
        requestLabel: String((request as { facRef?: string }).facRef || request.id || ''),
        totalLabel: formatCurrency(request.totalCost),
      }));
      const totalValue = visiblePurchases.reduce((sum, request) => sum + request.totalCost, 0);
      const pending = visiblePurchases.filter(request => /draft|pending|approval/i.test(request.status)).length;
      const ordered = visiblePurchases.filter(request => /approved|ordered|lpo/i.test(request.status)).length;
      const received = visiblePurchases.filter(request => /received|paid|closed|completed/i.test(request.status)).length;
      const scope = [
        prDept || 'All departments',
        prRequestor || 'Anyone',
        prPeriod || 'All time',
        purchaseFilter || 'All statuses',
      ].join(' · ');
      return financeReport('Purchase Requests Report', rows, [
        ['Request', 'requestLabel'], ['Source', 'source'], ['Item', 'itemName'], ['Department', 'department'],
        ['Qty', 'quantity'], ['Total', 'totalLabel'], ['Requested', 'requestedDate'],
        ['Priority', 'priority'], ['Status', 'status'],
      ], {
        subtitle: `Fujairah Adventures Centre · Finance · ${scope}`,
        meta: [
          { label: 'Department', value: prDept || 'All departments' },
          { label: 'Requested by', value: prRequestor || 'Anyone' },
          { label: 'Period', value: prPeriod || 'All time' },
          { label: 'Status filter', value: purchaseFilter || 'All statuses' },
          { label: 'Prepared by', value: currentUser?.name || currentUser?.username || '' },
          { label: 'Generated', value: today() },
        ],
        summary: [
          { label: 'Requests', value: String(visiblePurchases.length) },
          { label: 'Pending approval', value: String(pending) },
          { label: 'Approved / ordered', value: String(ordered) },
          { label: 'Received / closed', value: String(received) },
          { label: 'Total value', value: formatCurrency(totalValue) },
        ],
        totals: ['TOTAL', '', '', '', '', formatCurrency(totalValue), '', '', ''],
        notes: [
          'Requests raised in Procurement and Finance are merged by reference; duplicates are suppressed.',
          'Budget commitment is shown on screen and is deducted when a request is approved.',
        ],
        signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
        orientation: 'landscape',
        columnWidths: [16, 9, 22, 11, 6, 10, 9, 8, 13],
        aligns: ['left', 'left', 'left', 'left', 'right', 'right', 'left', 'left', 'left'],
        generatedBy: currentUser?.name || currentUser?.username || '',
      });
    }
    if (view === 'pettycash') {
      const reportMonth = pettyMonthFilter || pettyMonthOf(today());
      const periodLabel = pettyMonthFilter || (selectedDate ? selectedDate : 'All time');
      const reconciliation = pettyRecons.find(item => item.month === reportMonth);
      const pendingTotal = pendingPetty.reduce((sum, entry) => sum + entry.amount, 0);
      const reportRows = pettyRows.map(entry => ({
        ...entry,
        reference: entry.voucherReference || entry.id || '',
        typeLabel: pettyMovementLabel(entry),
        statusLabel: pettyDisplayStatus(entry),
        amountLabel: `${entry.type === 'topup' ? '+' : '-'} ${formatCurrency(entry.amount)}`,
        approvalLabel: entry.approvedBy
          ? `${entry.approvedBy}${entry.approvedDate ? ' · ' + entry.approvedDate : ''}`
          : pettyStatus(entry) === 'Pending Approval' ? 'Awaiting approval' : '—',
      }));
      return financeReport('Petty Cash Report', reportRows, [
        ['Date', 'date'], ['Reference', 'reference'], ['Type', 'typeLabel'], ['Status', 'statusLabel'],
        ['Description', 'description'], ['Category', 'category'], ['Department', 'department'],
        ['Custodian', 'custodian'], ['Receipt #', 'receiptNo'], ['Amount', 'amountLabel'],
        ['Approved By', 'approvalLabel'],
      ], {
        subtitle: `Fujairah Adventures Centre · Finance · ${periodLabel}`,
        meta: [
          { label: 'Reporting period', value: periodLabel },
          { label: 'Custodian', value: pettyCustodian },
          { label: 'Entries', value: String(pettyRows.length) },
          { label: 'Prepared by', value: currentUser?.name || currentUser?.username || '' },
          { label: 'Generated', value: today() },
          { label: 'Currency', value: 'AED' },
        ],
        summary: [
          { label: 'Current balance', value: formatCurrency(pettyCashBalance) },
          { label: 'Total cash in', value: formatCurrency(pettyTopUps) },
          { label: 'Total cash out', value: formatCurrency(pettyExpenses) },
          { label: 'Pending approval', value: `${pendingPetty.length} · ${formatCurrency(pendingTotal)}` },
          { label: 'Reconciliation', value: reconciliation?.signedOffBy ? 'Signed off' : 'Open' },
        ],
        totals: [
          'TOTAL', '', '', '', '', '', '', '', '',
          `${pettyNet >= 0 ? '+' : '-'} ${formatCurrency(Math.abs(pettyNet))}`, '',
        ],
        notes: [
          'The balance includes the ledger opening balance and all posted debits and credits to account 1050.',
          reconciliation?.signedOffBy
            ? `Month-end reconciliation ${reconciliation.month}: counted ${formatCurrency(reconciliation.countedCash)}, book ${formatCurrency(reconciliation.systemBalance)}, variance ${formatCurrency(reconciliation.difference)} — signed by ${reconciliation.signedOffBy} on ${reconciliation.signedOffDate}.`
            : 'This period has not yet been reconciled and signed off.',
          'Receipts and supporting documents are retained with each entry in the ERP.',
        ],
        signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
        orientation: 'landscape',
        columnWidths: [9, 17, 8, 10, 22, 11, 11, 12, 9, 10, 13],
        aligns: ['left', 'left', 'left', 'left', 'left', 'left', 'left', 'left', 'left', 'right', 'left'],
        generatedBy: currentUser?.name || currentUser?.username || '',
      });
    }
    if (view === 'activity') return financeReport('Finance Activity Log', activities, [
      ['Date', 'date'], ['Activity', 'type'], ['Description', 'description'], ['Department', 'department'],
      ['Amount', 'amount'], ['User', 'user'], ['Details', 'details'],
    ]);
    if (view === 'lpos' || view === 'lpo-mgmt') {
      const orders = new Map<string, {
        number: string; request: string; title: string; supplier: string; department: string; date: string;
        total: number; status: string; invoice?: string; payment?: string;
      }>(lpoData.map(order => {
        const document = lpoToRecord(order);
        return [document.lpoNumber, {
          number: document.lpoNumber, request: document.requestId, title: document.requestTitle,
          supplier: document.supplier, department: document.dept, date: document.createdDate,
          total: document.totalAmount, status: view === 'lpos' ? document.status : order.status,
          invoice: order.invoiceNo, payment: order.paymentStatus,
        }] as const;
      }));
      if (view === 'lpo-mgmt') {
        const workflow = loadPersisted<{
          lpoNumber: string; id: string; title: string; vendorName: string; dept: string; lpoCreatedDate?: string;
          date: string; estimatedAmount: number; status: string; invoiceNumber: string;
        }[]>('fin_wf_reqs_v2', []);
        for (const row of workflow) {
          if (!row.lpoNumber) continue;
          orders.set(row.lpoNumber, {
            number: row.lpoNumber, request: row.id, title: row.title, supplier: row.vendorName,
            department: row.dept, date: row.lpoCreatedDate || row.date, total: row.estimatedAmount,
            status: row.status,
            invoice: row.invoiceNumber, payment: ['Payment Completed', 'Completed'].includes(row.status)
              ? 'Paid' : row.status === 'Payment Processing' ? 'Processing' : 'Pending',
          });
        }
      }
      const lpoRows = [...orders.values()].map(order => ({
        ...order,
        totalLabel: formatCurrency(order.total),
      }));
      const totalValue = lpoRows.reduce((sum, order) => sum + order.total, 0);
      const paid = lpoRows.filter(order => order.payment === 'Paid').length;
      const pendingPayment = lpoRows.filter(order => order.payment !== 'Paid').length;
      const invoices = lpoRows.filter(order => Boolean(order.invoice)).length;
      const title = view === 'lpos' ? 'LPO Documents Report' : 'LPO Ledger Report';
      return financeReport(title, lpoRows, [
        ['Order', 'number'], ['Request', 'request'], ['Title', 'title'], ['Supplier', 'supplier'],
        ['Department', 'department'], ['Date', 'date'], ['Total', 'totalLabel'],
        ['Status', 'status'], ['Invoice', 'invoice'], ['Payment Status', 'payment'],
      ], {
        subtitle: `Fujairah Adventures Centre · Finance · ${view === 'lpos' ? 'LPO documents' : 'LPO ledger'}`,
        meta: [
          { label: 'Register', value: view === 'lpos' ? 'LPO documents' : 'LPO ledger' },
          { label: 'Orders', value: String(lpoRows.length) },
          { label: 'Period', value: 'All time' },
          { label: 'Prepared by', value: currentUser?.name || currentUser?.username || '' },
          { label: 'Generated', value: today() },
          { label: 'Currency', value: 'AED' },
        ],
        summary: [
          { label: 'Total LPOs', value: String(lpoRows.length) },
          { label: 'Total value', value: formatCurrency(totalValue) },
          { label: 'Paid', value: String(paid) },
          { label: 'Payment pending', value: String(pendingPayment) },
          { label: 'Invoices linked', value: String(invoices) },
        ],
        totals: ['TOTAL', '', '', '', '', '', formatCurrency(totalValue), '', '', ''],
        notes: [
          'Issued LPOs are retained for audit and cannot be deleted.',
          'Payment status follows the linked invoice and payment records in the ledger.',
        ],
        signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
        orientation: 'landscape',
        columnWidths: [13, 13, 20, 14, 11, 9, 10, 12, 11, 10],
        aligns: ['left', 'left', 'left', 'left', 'left', 'left', 'right', 'left', 'left', 'left'],
        generatedBy: currentUser?.name || currentUser?.username || '',
      });
    }
    return null;
  };

  /* â”€â”€ Petty-cash approval + month-end reconciliation â”€â”€ */
  const [pettyDecision, setPettyDecision] = useState<PettyCashEntry | null>(null);
  const [pettyError, setPettyError] = useState('');

  const approvePetty = async (entry: PettyCashEntry) => {
    setPettyError('');
    try {
      await apiJson('/api/finance/petty-cash', {
        method: 'POST', body: JSON.stringify({ action: 'approve', id: entry.id }),
      });
      await reloadPetty();
      const budgetRows = await apiJson<Record<string, unknown>[]>('/api/data?table=finance_budgets');
      setBudgets(budgetRows.filter(r => !r.isDeleted).map(budgetCodec.fromRow));
      addActivity('Budget', `Petty cash approved: ${entry.description}`, entry.department || 'Finance', entry.amount, `Approved by ${currentUser?.name || ''}`);
    } catch (error) {
      setPettyError(error instanceof Error ? error.message : 'The expense could not be approved.');
    }
  };

  const rejectPetty = async (entry: PettyCashEntry, reason: string) => {
    setPettyError('');
    try {
      await apiJson('/api/finance/petty-cash', {
        method: 'POST', body: JSON.stringify({ action: 'reject', id: entry.id, reason }),
      });
      await reloadPetty();
    } catch (error) {
      setPettyError(error instanceof Error ? error.message : 'The expense could not be rejected.');
    }
  };

  const signOffMonth = (month: string, countedCash: number, notes: string) => {
    const systemBalance = pettyLedger.openingBalance + approvedPetty
      .filter(e => pettyMonthOf(e.date) <= month)
      .reduce((sum, e) => sum + (e.type === 'topup' ? e.amount : -e.amount), 0);
    const record: PettyCashReconciliation = {
      id: 'PCR-' + month,
      month,
      countedCash,
      systemBalance,
      difference: Math.round((countedCash - systemBalance) * 100) / 100,
      signedOffBy: currentUser?.name || currentUser?.username || '',
      signedOffDate: today(),
      notes,
    };
    setPettyRecons(current => [record, ...current.filter(item => item.month !== month)]);
  };

  const reopenMonth = (month: string) => {
    if (!window.confirm(`Reopen ${month}? Entries dated in this month become editable again.`)) return;
    setPettyRecons(current => current.filter(item => item.month !== month));
  };

  return (
    <div>
      {/* Rebuilt pages draw their own prototype header, so the legacy module
          header is skipped for them to avoid two titles. */}
      {view !== 'dashboard' && view !== 'finreq' && view !== 'approvals' && view !== 'procurement' && view !== 'settings' && (
        <ModuleHeader moduleId="finance" title={VIEWS.find(v => v.id === view)?.label} />
      )}

      <div>
          <FinanceReportScope key={view} fallback={buildFinanceReport}>
          {purchaseError && view !== 'purchases' && <p role="alert">{purchaseError}</p>}
          {budgetError && (view === 'budget' || view === 'dashboard') && <p className="fin-note" role="alert">{budgetError}</p>}
          {/* â”€â”€â”€ DASHBOARD â”€â”€â”€ */}
          {view === 'dashboard' && USE_PROTO_DASHBOARD && (
            typeof window !== 'undefined' && window.location.search.includes('legacy')
              ? <ProtoDashboard module="finance" />
              : <FinanceDashboardLive year={selectedYear} years={overviewYears} setYear={setOverviewYear}
                budgets={overviewBudgets} canViewFinance={isFinanceAdmin || canProcessPurchase(currentUser)} today={overviewDate}
                pending={register.filter(row => FILTER_STATUSES.pending.includes(row.status)).length}
                readyToOrder={register.filter(row => FILTER_STATUSES.approved.includes(row.status)).length}
                links={{
                  budget: viewHref('budget'), approvals: viewHref('purchases') + '?queue=pending',
                  ordering: viewHref('purchases') + '?queue=approved', payables: viewHref('payables') + '?tab=aging',
                  receivables: viewHref('receivables') + '?tab=aging', close: viewHref('statements') + '?tab=periods',
                  activity: viewHref('activity'), calendar: viewHref('calendar'), settings: viewHref('settings'),
                  approvalsInbox: viewHref('approvals'),
                }}
                onQuickAction={key => {
                  if (key === 'budget') { window.location.assign(viewHref('budget')); return; }
                  window.location.assign(viewHref('accounting') + '?tx=' + (key === 'receipt' ? 'receipts' : key === 'payment' ? 'payments' : 'purchase-invoice'));
                }}
              />
          )}
          {view === 'dashboard' && !USE_PROTO_DASHBOARD && (
            <FinanceDashboard year={selectedYear} years={overviewYears} setYear={setOverviewYear}
              budgets={overviewBudgets} canViewFinance={isFinanceAdmin || canProcessPurchase(currentUser)} today={overviewDate}
              pending={register.filter(row => FILTER_STATUSES.pending.includes(row.status)).length}
              readyToOrder={register.filter(row => FILTER_STATUSES.approved.includes(row.status)).length}
              links={{
                budget: viewHref('budget'), approvals: viewHref('purchases') + '?queue=pending',
                ordering: viewHref('purchases') + '?queue=approved', payables: viewHref('payables') + '?tab=aging',
                receivables: viewHref('receivables') + '?tab=aging', close: viewHref('statements') + '?tab=periods',
              }}
              onQuickAction={key => {
                if (key === 'budget') { window.location.assign(viewHref('budget')); return; }
                else window.location.assign(viewHref('accounting') + '?tx=' + (key === 'receipt' ? 'receipts' : key === 'payment' ? 'payments' : 'purchase-invoice'));
              }}
            />
          )}

          {/* â”€â”€â”€ BUDGET â”€â”€â”€ */}
          {view === 'budget' && (
            typeof window !== 'undefined' && window.location.search.includes('legacy')
              ? <BudgetManagement
                budgets={visibleBudgets}
                year={selectedYear}
                canManage={isFinanceAdmin}
                onCreate={() => { setEditId(null); setShowForm('budget'); }}
              />
              : <FinanceBudgetsV2
                budgets={visibleBudgets}
                history={budgetHistory}
                canManage={isFinanceAdmin}
                canApprove={isManager}
                onCreate={() => { setEditId(null); setBudgetFormDept(''); setShowForm('budget'); }}
                onEdit={b => { setEditId(b.id); setBudgetFormDept(''); setShowForm('budget'); }}
                onApprove={b => { const budget = budgets.find(x => x.id === b.id); if (budget) void decideBudget(budget, 'approve'); }}
                onReturn={b => { const budget = budgets.find(x => x.id === b.id); if (budget) setBudgetDecision(budget); }}
                onDelete={b => { void saveBudget(null, b.id); }}
                onPrint={printBudgetOverview}
                onBudgetsChanged={list => list.forEach(b => acceptBudget(b))}
              />
          )}
          {(view as string) === 'budget-legacy' && (
            <>
              <FinHead title="Budgets">
                <Button type="button" variant="outline-premium" size="sm" onClick={printBudgetOverview}>
                  Print
                </Button>
                {isFinanceAdmin && <Button variant="primary" onClick={() => { setEditId(null); setShowForm('budget'); }}>+ Create Budget</Button>}
              </FinHead>

              {queue === 'frozen' && <FinQueueNote label="Showing frozen budget lines" onClear={() => navigateTo(viewHref('budget'))} />}

              <DashboardMetricGrid>
                <DashboardStat label="Committed" value={formatCurrency(totalPending)} hint="Open purchase commitments and funds allocated to events" />
                <DashboardStat label="Total Allocated" value={formatCurrency(totalBudget)} />
                <DashboardStat label="Actual Spending" value={formatCurrency(totalUsed)} caption={`${utilPct}% of allocation`} />
                <DashboardStat label="Available" value={formatCurrency(totalRemaining)} warn={totalRemaining < 0} />
              </DashboardMetricGrid>

              <DataTable
                title="Department Budgets" ariaLabel="Department budgets" exportName="Department Budgets"
                rows={budgetRows} rowKey={row=>row.budget?.id||row.department} toolsInPageBar={false} defaultDense
                onRowClick={row=>setBudgetDeptFilter(budgetDeptFilter===row.department?null:row.department)}
                footerNote={budgetDeptFilter?`History filtered to ${budgetDeptFilter}`:'Select a department to filter its history'}
                columns={[
                  {key:'department',label:'Department'},
                  {key:'period',label:'Period',value:r=>r.budget?`${r.budget.fiscalMonth?monthNames[r.budget.fiscalMonth-1]+' ':''}${r.budget.fiscalYear}`:'—'},
                  {key:'allocated',label:'Allocated (AED)',numeric:true,value:r=>r.budget?funds(r.budget).allocated:null,render:(_,r)=>r.budget?formatCurrency(funds(r.budget).allocated):'—'},
                  {key:'spent',label:'Spent (AED)',numeric:true,value:r=>r.budget?funds(r.budget).used:null,render:(_,r)=>r.budget?formatCurrency(funds(r.budget).used):'—'},
                  {key:'available',label:'Available (AED)',numeric:true,value:r=>r.budget?funds(r.budget).available:null,render:(_,r)=>r.budget?formatCurrency(funds(r.budget).available):'—'},
                  {key:'committed',label:'Committed (AED)',numeric:true,value:r=>r.budget?funds(r.budget).committed:null,render:(_,r)=>r.budget?formatCurrency(funds(r.budget).committed):'—'},
                  {key:'status',label:'Status',value:r=>r.budget?.status||'Not allocated',render:(_,r)=>r.budget?statusBadge(r.budget.status):<span className="badge badge-gray">Not allocated</span>},
                  {key:'description',label:'Notes',hidden:true,value:r=>r.budget?.description||''},
                  {key:'actions',label:'Actions',sortable:false,render:(_,r)=>{const draft=r.budget?.status==='Draft';return isFinanceAdmin||draft?<div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{isFinanceAdmin&&<Button type="button" variant="outline-premium" size="sm" onClick={e=>{e.stopPropagation();setEditId(r.budget?.id||null);setBudgetFormDept(r.budget?'':r.department);setShowForm('budget');}}>{r.budget?'Edit':'Create'}</Button>}{draft&&isManager&&<><Button type="button" variant="primary" size="sm" onClick={e=>{e.stopPropagation();void decideBudget(r.budget!,'approve');}}>Approve</Button><Button type="button" variant="danger" size="sm" onClick={e=>{e.stopPropagation();setBudgetDecision(r.budget!);}}>Return</Button></>}{r.budget&&isFinanceAdmin&&<Button type="button" variant="danger" size="sm" onClick={e=>{e.stopPropagation();if(confirm('Delete this budget?'))void saveBudget(null,r.budget!.id);}}>Delete</Button>}</div>:null}},
                ]}
              />

              <DataTable
                title="Budget History"
                toolsInPageBar={false}
                ownDownloads
                ariaLabel="Budget history"
                exportName={`budget-history${budgetDeptFilter ? '-' + budgetDeptFilter.toLowerCase().replace(/\s+/g, '-') : ''}`}
                columns={[
                  { key: 'date', label: 'Date', width: 100 },
                  { key: 'action', label: 'Action', width: 110 },
                  { key: 'department', label: 'Department', width: 130 },
                  { key: 'description', label: 'Description' },
                  {
                    key: 'amount', label: 'Amount', numeric: true, align: 'right', width: 130,
                    value: h => h.amount,
                    render: (_, h) => signedAmount(h.amount, h.action !== 'Deduction'),
                  },
                  {
                    key: 'settled', label: 'Settled by', width: 170,
                    value: h => h.actualInvoiceNo || '',
                    csv: h => h.actualInvoiceNo || '',
                    render: (_, h) => h.actualInvoiceId
                      ? <>Invoice {h.actualInvoiceNo} · <span className="fin-out">{formatCurrency(h.actualAmount ?? 0)}</span></>
                      : '—',
                  },
                  { key: 'approvedBy', label: 'Approved by', width: 130, hidden: true },
                ] satisfies DataTableColumn<BudgetHistoryEntry>[]
                }
                rows={historyRows}
                totals={{
                  amount: <span className={historyDeducted > historyAllocated ? 'fin-out' : 'fin-in'}>
                    {formatCurrency(historyAllocated)} in · {formatCurrency(historyDeducted)} out
                  </span>,
                }}
                footerNote={budgetDeptFilter ? ` · filtered to ${budgetDeptFilter}` : undefined}
                emptyMessage="No budget history yet"
              />
            </>
          )}

          {/* â”€â”€â”€ PURCHASE REQUESTS â”€â”€â”€ */}
          {view === 'purchases' && (
            <PurchaseRequests
              rows={register as unknown as import('./finance/PurchaseRequests').PurchaseRow[]}
              year={selectedYear}
              canCreate={isFinanceAdmin}
              onCreate={() => { setEditId(null); setShowForm('purchase'); }}
            />
          )}
          {(view as string) === 'purchases-legacy' && (
            <>
              <FinHead title="Purchase Requests" count={visiblePurchases.length}>
                <ActionSearch value={prQuery} onChange={setPrQuery} placeholder="Search requests, items or people…" />
                <select className="form-select pa-filter" aria-label="Filter purchase requests by status" value={purchaseFilter || 'all'}
                  onChange={e => navigateTo(viewHref('purchases') + (e.target.value === 'all' ? '' : '?queue=' + e.target.value))}>
                  {PURCHASE_FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <select className="form-select pa-filter" aria-label="Filter purchase requests by department" value={prDept} onChange={e => setPrDept(e.target.value)}>
                  <option value="">All departments</option>
                  {purchaseFacets.departments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <select className="form-select pa-filter" aria-label="Filter purchase requests by requestor" value={prRequestor} onChange={e => setPrRequestor(e.target.value)}>
                  <option value="">Anyone</option>
                  {purchaseFacets.requestors.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <select className="form-select pa-filter" aria-label="Filter purchase requests by period" value={prPeriod} onChange={e => setPrPeriod(e.target.value)}>
                  {PERIODS.map(([value, label]) => <option key={value || 'all'} value={value}>{label}</option>)}
                </select>
                <Button type="button" variant="outline-premium" size="sm" onClick={() => {
                  if (!visiblePurchases.length) return;
                  printContent('Purchase Requests',
                    `<table><thead><tr><th>ID</th><th>Source</th><th>Item</th><th>Dept</th><th>Qty</th><th>Total Cost</th><th>Priority</th><th>Status</th></tr></thead>
                    <tbody>${visiblePurchases.map(p => `<tr><td>${p.id}</td><td>${p.source}</td><td>${p.itemName}</td><td>${p.department}</td><td>${p.quantity}</td><td>${formatCurrency(p.totalCost)}</td><td>${p.priority}</td><td>${p.status}</td></tr>`).join('')}</tbody></table>`);
                }}>Print</Button>
                <Button variant="primary" onClick={() => { setEditId(null); setShowForm('purchase'); }}>+ New Purchase Request</Button>
              </FinHead>

              <DashboardMetricGrid>
                {PURCHASE_QUEUES.map(queueDef => {
                  const rows = purchasesFor(queueDef.key);
                  return (
                    <DashboardStat key={queueDef.key} label={queueDef.label} value={rows.length}
                      caption={formatCurrency(rows.reduce((sum, row) => sum + row.totalCost, 0))}
                      onClick={() => navigateTo(viewHref('purchases') + '?queue=' + queueDef.key)} />
                  );
                })}
              </DashboardMetricGrid>

              {visiblePurchases.length > 0 && (
              <div className="fin-bar-card">
                <div className="fin-bar" role="img"
                  aria-label={`Requests by status: ${PURCHASE_SEGMENTS.map(seg => `${seg.short} ${purchasesFor(seg.key).length}`).join(', ')}`}>
                  {PURCHASE_SEGMENTS.map(seg => {
                    const n = purchasesFor(seg.key).length;
                    const share = visiblePurchases.length ? n / visiblePurchases.length : 0;
                    return n > 0 && (
                      <div key={seg.key} className="fin-bar-seg" data-tone={seg.tone}
                        style={{ flexBasis: `${share * 100}%` }} title={`${seg.short}: ${n}`}>
                        {share >= 0.1 ? `${seg.short} ${n}` : ''}
                      </div>
                    );
                  })}
                </div>
                <div className="fin-bar-total">
                  <div className="fin-drawer-title">Requests by status</div>
                  <strong>{visiblePurchases.length}</strong>
                </div>
              </div>
              )}

              {purchaseError && <p className="fin-note" role="alert">{purchaseError}</p>}

              <div className={detailRow ? 'fin-with-drawer' : undefined}>
              <DataTable<PurchaseRow>
                title="Purchase Requests"
                reportOverride={buildFinanceReport}
                ariaLabel="Purchase requests"
                rowKey={p => p.source + ':' + p.id}
                exportName={`purchase-requests${purchaseFilter ? '-' + purchaseFilter : ''}`}
                searchPlaceholder="Search requests, items or people…"
                query={prQuery}
                onQueryChange={setPrQuery}
                searchInToolbar={false}
                initialSort={{ key: 'requestedDate', dir: 'desc' }}
                stickyFirstColumn
                onRowClick={p => setPrDetail(p)}
                columns={[
                  { key: 'id', label: 'Request', width: 110,
                    render: (_value, row) => (
                      <span title={row.facRef || row.id} style={{ fontVariantNumeric: 'tabular-nums' }}>{shortRequestRef(row.facRef || row.id)}</span>
                    ) },
                  { key: 'itemName', label: 'Item' },
                  { key: 'source', label: 'Source', width: 110 },
                  { key: 'department', label: 'Department', width: 130 },
                  { key: 'quantity', label: 'Qty', numeric: true, align: 'right', width: 70 },
                  { key: 'estimatedCost', label: 'Unit cost', numeric: true, align: 'right', width: 110, hidden: true,
                    render: (_, p) => formatCurrency(p.estimatedCost) },
                  { key: 'totalCost', label: 'Total', numeric: true, align: 'right', width: 120,
                    render: (_, p) => <strong>{formatCurrency(p.totalCost)}</strong> },
                  { key: 'priority', label: 'Priority', width: 100, render: (_, p) => priorityTag(p.priority) },
                  { key: 'status', label: 'Status', width: 170, render: (_, p) => statusBadge(p.status) },
                  { key: 'requestedDate', label: 'Requested', width: 105 },
                  { key: 'requestedBy', label: 'By', width: 130, hidden: true },
                  { key: 'description', label: 'Justification', hidden: true },
                  { key: 'notes', label: 'Notes', hidden: true },
                  { key: 'approvedBy', label: 'Approval', width: 160, hidden: true,
                    value: p => p.approvedBy,
                    render: (_, p) => p.approvedBy ? <>Approved by {p.approvedBy}<span className="fin-sub">{p.approvedDate}</span></> : '—' },
                  { key: 'attachments', label: 'Files', width: 70, align: 'right',
                    value: p => p.attachments.length,
                    csv: p => p.attachments.length,
                    render: (_, p) => p.attachments.length || '—' },
                  { key: 'commitment', label: 'Budget commitment', width: 200,
                    value: p => { const c = p.source === 'Finance' ? commitments.get(p.id) : undefined; return c ? (c.actualInvoiceId ? `Invoice ${c.actualInvoiceNo}` : `Committed ${c.amount}`) : ''; },
                    csv: p => { const c = p.source === 'Finance' ? commitments.get(p.id) : undefined; return c ? (c.actualInvoiceId ? `${c.actualInvoiceNo} · ${c.actualAmount ?? 0}` : `${c.amount} committed`) : ''; },
                    render: (_, p) => {
                      const c = p.source === 'Finance' ? commitments.get(p.id) : undefined;
                      if (!c) return '—';
                      return c.actualInvoiceId
                        ? <>Spent {formatCurrency(c.actualAmount ?? 0)}<span className="fin-sub">Invoice {c.actualInvoiceNo}</span></>
                        : <><span className="fin-committed">Committed {formatCurrency(c.amount)}</span><span className="fin-sub">Awaiting supplier invoice</span></>;
                    } },
                  { key: 'actions', label: '', width: 52, align: 'right', sortable: false,
                    value: () => '', csv: () => '',
                    render: (_, p) => {
                      const actions = purchaseActions(p);
                      return (
                        <details className="fin-menu" onClick={e => e.stopPropagation()}>
                          <summary aria-label={`Actions for ${p.id}`}>â‹¯</summary>
                          <div className="fin-menu-panel">
                            <Button type="button" variant="outline-premium" size="sm" onClick={() => setPrDetail(p)}>View details</Button>
                            {p.source === 'Procurement' ? (
                              <a className="btn-sm btn-outline" href={viewHref('procurement') + '?request=' + encodeURIComponent(p.id)}>Open in Procurement</a>
                            ) : actions.length
                              ? actions.map(a => (
                                <Button key={a.label} type="button" size="sm" variant={a.variant as ButtonVariant}
                                  disabled={postingPurchase} onClick={() => void a.run()}>{a.label}</Button>
                              ))
                              : <span className="fin-sub fin-menu-empty">No action for your role</span>}
                          </div>
                        </details>
                      );
                    } },
                ]}
                rows={visiblePurchases}
                totals={{ totalCost: <strong>{formatCurrency(visiblePurchases.reduce((sum, p) => sum + p.totalCost, 0))}</strong> }}
                emptyMessage="No purchase requests"
              />
              {detailRow && (() => {
                const commitment = detailRow.source === 'Finance' ? commitments.get(detailRow.id) : undefined;
                const actions = purchaseActions(detailRow);
                return (
                  <aside className="fin-drawer" aria-label={`Request ${detailRow.id}`}>
                    <div className="fin-drawer-head">
                      <span className="fin-drawer-title">Request</span>
                      <button type="button" className="fin-close" aria-label="Close details" onClick={() => setPrDetail(null)}>×</button>
                    </div>
                    <div className="fin-drawer-ref">{detailRow.id}</div>
                    <div className="fin-drawer-status">{statusBadge(detailRow.status)}{priorityTag(detailRow.priority)}</div>

                    <div className="fin-kv fin-drawer-kv">
                      <span>Item</span><strong>{detailRow.itemName}</strong>
                      <span>Department</span><strong>{detailRow.department}</strong>
                      <span>Quantity</span><strong>{detailRow.quantity}</strong>
                      <span>Unit cost</span><strong>{formatCurrency(detailRow.estimatedCost)}</strong>
                      <span>Total</span><strong>{formatCurrency(detailRow.totalCost)}</strong>
                      <span>Source</span><strong>{detailRow.source}</strong>
                      <span>Requestor</span><strong>{detailRow.requestedBy || '—'}</strong>
                      <span>Requested</span><strong>{detailRow.requestedDate || '—'}</strong>
                      <span>Files</span><strong>{detailRow.attachments.length || '—'}</strong>
                    </div>

                    {(detailRow.description || detailRow.notes) && (
                      <div className="fin-drawer-notes">
                        {detailRow.description && <p className="fin-sub">{detailRow.description}</p>}
                        {detailRow.notes && <p className="fin-sub">Notes: {detailRow.notes}</p>}
                      </div>
                    )}

                    <div className="fin-timeline">
                      {purchaseTimeline(detailRow, commitment).map(step => (
                        <div key={step.title} className="fin-step" data-state={step.state}>
                          <div className="fin-step-title">{step.title}</div>
                          <div className="fin-step-meta">{step.meta}</div>
                        </div>
                      ))}
                    </div>

                    <div className="fin-actions fin-drawer-cta">
                      {detailRow.source === 'Procurement' ? (
                        <a className="btn btn-primary" href={viewHref('procurement') + '?request=' + encodeURIComponent(detailRow.id)}>Open in Procurement</a>
                      ) : (
                        <>
                          <Button type="button" variant="primary"
                            onClick={() => { setEditId(detailRow.id); setShowForm('purchase'); }}>Open Request</Button>
                          {actions.map(a => (
                            <Button key={a.label} type="button" size="sm" variant={a.variant as ButtonVariant}
                              disabled={postingPurchase} onClick={() => void a.run()}>{a.label}</Button>
                          ))}
                        </>
                      )}
                    </div>
                  </aside>
                );
              })()}
              </div>
            </>
          )}

          {/* â”€â”€â”€ PETTY CASH â”€â”€â”€ */}
          {view === 'pettycash' && !(typeof window !== 'undefined' && window.location.search.includes('legacy')) && (
            <FinancePettyCashV2
              entries={pettyCashHistory}
              openingBalance={pettyLedger.openingBalance}
              balance={pettyLedger.balance}
              loadError={pettyLoadError}
              legacy={legacyPetty}
              recons={pettyRecons}
              canApprove={canApprovePetty}
              canTopUp={isFinanceAdmin}
              startTab={queue === 'expenses' ? 'Expenses' : undefined}
              startQuery={selectedDate || undefined}
              onReload={reloadPetty}
              onApproved={async entry => {
                const budgetRows = await apiJson<Record<string, unknown>[]>('/api/data?table=finance_budgets');
                setBudgets(budgetRows.filter(r => !r.isDeleted).map(budgetCodec.fromRow));
                addActivity('Budget', `Petty cash approved: ${entry.description}`, entry.department || 'Finance', entry.amount, `Approved by ${currentUser?.name || ''}`);
              }}
              onSaved={async () => {
                const budgetRows = await apiJson<Record<string, unknown>[]>('/api/data?table=finance_budgets');
                setBudgets(budgetRows.filter(r => !r.isDeleted).map(budgetCodec.fromRow));
                window.dispatchEvent(new Event('finance-records-changed'));
              }}
              onSignOff={signOffMonth}
              onReopen={reopenMonth}
            />
          )}
          {view === 'pettycash' && typeof window !== 'undefined' && window.location.search.includes('legacy') && (
            <>
              <>{pettyLoadError&&<p role="alert">{pettyLoadError}</p>}
              {!!legacyPetty.filter(e=>!pettyCashHistory.some(r=>r.id===e.id)).length&&<details><summary>Older browser cash records — retain for reconciliation</summary><p>These recovery records have not been posted again or discarded. Reconcile them against your ledger and opening balance before recording adjustments.</p><DataTable ownDownloads title="Petty cash browser recovery" columns={[{key:'date',label:'Date'},{key:'type',label:'Type'},{key:'description',label:'Description'},{key:'amount',label:'Amount',numeric:true}]} rows={legacyPetty.filter(e=>!pettyCashHistory.some(r=>r.id===e.id))}/></details>}<p className="fin-sub">Balance and voucher movements come from the Petty Cash ledger (1050).</p></><FinHead title="Petty Cash" count={pettyRows.length}>
                <select className="form-select pa-filter" aria-label="Filter petty cash transactions by month"
                  value={pettyMonthFilter || ''} onChange={e => setPettyMonthFilter(e.target.value || null)}>
                  <option value="">All months</option>
                  {pettyMonths.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                {pettyMonthFilter && <Button type="button" variant="outline-premium" size="sm" onClick={() => setPettyMonthFilter(null)}>Clear month</Button>}
                {selectedDate && <Button type="button" variant="outline-premium" size="sm" onClick={() => setSelectedDate(null)}>Clear {selectedDate}</Button>}
                {(pettyMonthFilter || selectedDate) && (
                  <span className="pa-note">Net for selection <strong className={pettyNet >= 0 ? 'fin-in' : 'fin-out'}>{formatCurrency(pettyNet)}</strong></span>
                )}
                <Button type="button" variant="outline-premium" size="sm" onClick={() => {
                  if (!pettyRows.length) return;
                  printContent('Petty Cash History',
                    `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Category</th><th>Receipt</th><th>Amount</th></tr></thead>
                    <tbody>${pettyRows.map(e => `<tr><td>${e.date}</td><td>${pettyMovementLabel(e)}</td><td>${e.description}</td><td>${e.category || '—'}</td><td>${e.receiptNo || '—'}</td><td>${formatCurrency(e.amount)}</td></tr>`).join('')}</tbody></table>
                    <div class="section"><h3>Summary</h3><p style="font-size:13px">Current Balance: ${formatCurrency(pettyCashBalance)} · Total Cash In: ${formatCurrency(pettyTopUps)} · Total Cash Out: ${formatCurrency(pettyExpenses)}</p></div>`);
                }}>Print</Button>
                {isFinanceAdmin && <Button variant="secondary" onClick={() => { setEditId(null); setShowForm('petty-topup'); }}>+ Replenish Petty Cash</Button>}
                <Button variant="primary" onClick={() => { setEditId(null); setShowForm('petty-expense'); }}>+ Record Expense</Button>
              </FinHead>

              {queue === 'expenses' && <FinQueueNote label="Showing expense entries" onClear={() => navigateTo(viewHref('pettycash'))} />}
              <DashboardMetricGrid>
                <DashboardStat label="Current Balance" value={formatCurrency(pettyCashBalance)}
                  warn={pettyCashBalance < 1000}
                  caption={pettyCashBalance < 1000 ? 'Low balance — please top up'
                    : pettyCashBalance < 5000 ? 'Balance running low'
                      : `Ledger ${PETTY_CASH_CODE}`} />
                <DashboardStat label="Pending Approval"
                  value={pendingPetty.length ? `${pendingPetty.length} · ${formatCurrency(pendingPetty.reduce((s, e) => s + e.amount, 0))}` : '0'}
                  warn={pendingPetty.length > 0}
                  caption={pendingPetty.length ? 'Expenses waiting for Finance approval' : 'Nothing waiting'} />
                <DashboardStat label="Total Cash In" value={formatCurrency(pettyTopUps)} />
                <DashboardStat label="Total Cash Out" value={formatCurrency(pettyExpenses)} />
                <DashboardStat label="Custodian" value={pettyCustodian}
                  caption={lastPettyTopUp ? `Float since ${lastPettyTopUp.date}` : 'No replenishment yet'} />
              </DashboardMetricGrid>

              <PettyReconciliationPanel
                months={pettyMonths}
                recons={pettyRecons}
                canApprove={canApprovePetty}
                approved={approvedPetty}
                openingBalance={pettyLedger.openingBalance}
                onSignOff={signOffMonth}
                onReopen={reopenMonth}
              />

              <DataTable<PettyCashEntry>
                title="Petty Cash Transactions"
                reportOverride={buildFinanceReport}
                ariaLabel="Petty cash transactions"
                exportName={`petty-cash${pettyMonthFilter ? '-' + pettyMonthFilter : ''}`}
                rowKey={e => e.id || `${e.date}:${e.receiptNo}:${e.amount}`}
                onRowClick={e => setPettyDetail(e)}
                initialSort={{ key: 'date', dir: 'desc' }}
                columns={[
                  { key: 'date', label: 'Date', width: 110 },
                  {
                    key: 'type', label: 'Type', width: 95,
                    render: (_, e) => <span className="fin-muted">{pettyMovementLabel(e)}</span>,
                  },
                  {
                    key: 'status', label: 'Status', width: 145,
                    render: (_, e) => {
                      const status = pettyDisplayStatus(e);
                      return <span className={`badge ${status === 'Approved' ? 'badge-green' : status === 'Rejected' ? 'badge-red' : 'badge-gold'}`}>{status}</span>;
                    },
                  },
                  { key: 'description', label: 'Description' },
                  { key: 'voucherReference', label: 'Voucher Reference', width: 155 },
                  {
                    key: 'category', label: 'Category', width: 130,
                    render: v => v ? <span className="badge badge-gray">{String(v)}</span> : <span className="fin-muted">—</span>,
                  },
                  {
                    key: 'receiptNo', label: 'Receipt #', width: 130,
                    render: v => v ? String(v) : <span className="fin-muted">—</span>,
                  },
                  {
                    key: 'custodian', label: 'Custodian', width: 140,
                    render: v => v ? String(v) : <span className="fin-muted">—</span>,
                  },
                  {
                    key: 'amount', label: 'Amount', numeric: true, align: 'right', width: 130,
                    render: (_, e) => signedAmount(e.amount, e.type === 'topup'),
                  },
                  { key: 'department', label: 'Department', width: 130, hidden: true },
                  {
                    key: 'files', label: 'Files', width: 70, align: 'center',
                    value: e => e.files?.length ?? 0, csv: e => e.files?.length ?? 0,
                    render: (_, e) => e.files?.length || <span className="fin-muted">—</span>,
                  },
                  {
                    key: 'actions', label: '', width: 150, sortable: false,
                    value: () => '', csv: () => '',
                    render: (_, e) => pettyStatus(e) === 'Pending Approval' && canApprovePetty ? (
                      <div style={{ display: 'flex', gap: 4 }} onClick={event => event.stopPropagation()}>
                        <Button type="button" variant="primary" size="sm" onClick={() => void approvePetty(e)}>Approve</Button>
                        <Button type="button" variant="danger" size="sm" onClick={() => setPettyDecision(e)}>Reject</Button>
                      </div>
                    ) : null,
                  },
                ] satisfies DataTableColumn<PettyCashEntry>[]
                }
                rows={pettyRows}
                totals={{ amount: signedAmount(Math.abs(pettyNet), pettyNet >= 0) }}
                emptyMessage={selectedDate ? 'No transactions on this date' : 'No transactions yet'}
              />
            </>
          )}

          {/* â”€â”€â”€ CALENDAR â”€â”€â”€ */}
          {view === 'calendar' && (
            <CalendarView
              moduleName="Finance"
              lsKey="fin_calendar"
              events={calendarEvents}
              onEventsChange={events=>setCalendarEvents(events as FinanceCalendarEvent[])}
              eventTypes={[
                { type: 'Budget Review', color: '#2E6B4F' },
                { type: 'Payment Due', color: '#A32A22' },
                { type: 'Audit', color: '#005172' },
                { type: 'Report', color: '#A85622' },
                { type: 'Petty Cash', color: '#0A3E56' },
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

          {/* â”€â”€â”€ ACTIVITY â”€â”€â”€ */}
          {view === 'activity' && (
            <>
              {auditError && <p role="alert">The posted accounting and workflow activity could not be refreshed. Existing activity remains visible; refresh this page to retry.</p>}
              <FinHead title="Finance Activity Log" count={activities.length}>
                <Button type="button" variant="outline-premium" size="sm" onClick={() => {
                  if (!activities.length) return;
                  printContent('Finance Activity Log',
                    `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Department</th><th>Amount</th><th>User</th></tr></thead>
                    <tbody>${activities.map(a => `<tr><td>${a.date}</td><td>${a.type}</td><td>${a.description}</td><td>${a.department}</td><td>${formatCurrency(a.amount)}</td><td>${a.user}</td></tr>`).join('')}</tbody></table>`);
                }}>Print</Button>
              </FinHead>

              <DashboardMetricGrid>
                <DashboardStat label="LPOs Created" value={activities.filter(a => a.type === 'LPO').length} />
                <DashboardStat label="Budget Actions" value={activities.filter(a => a.type === 'Budget').length} />
                <DashboardStat label="Payments" value={activities.filter(a => a.type === 'Payment').length} />
                <DashboardStat label="Other Actions" value={activities.filter(a => !['LPO', 'Budget', 'Payment'].includes(a.type)).length} />
              </DashboardMetricGrid>

              <DataTable<FinanceActivity>
                title="Activity Log"
                ariaLabel="Finance activity log"
                exportName="finance-activity"
                initialSort={{ key: 'date', dir: 'desc' }}
                columns={[
                  { key: 'date', label: 'Date', width: 110 },
                  { key: 'type', label: 'Type', width: 120, render: v => <span className="badge badge-gray">{String(v)}</span> },
                  {
                    key: 'description', label: 'Description',
                    render: (_, a) => <>{a.description}{a.details && <div className="fin-sub">{a.details}</div>}</>,
                  },
                  { key: 'department', label: 'Department', width: 140 },
                  {
                    key: 'amount', label: 'Amount', numeric: true, align: 'right', width: 130,
                    render: (_, a) => a.amount > 0 ? <strong>{formatCurrency(a.amount)}</strong> : <span className="fin-muted">—</span>,
                  },
                  { key: 'user', label: 'Recorded by', width: 150 },
                ] satisfies DataTableColumn<FinanceActivity>[]
                }
                rows={activities}
                emptyMessage="No activity recorded yet"
              />
            </>
          )}
          {view === 'event-finance' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <EventFinance /> : <FinanceEventFinanceV2 />)}
          {/* Project budgets are prepared here as well as in the project: the
              same engine, seen from the side that holds the money. */}
          {view === 'project-budgets' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <ProjectFinanceQueue /> : <FinanceProjectBudgetsV2 />)}
          {/* Rebuilt Requests page (prototype-v2 layout, real records).
              The old three-dashboard screen stays reachable at ?legacy. */}
          {view === 'finreq' && (typeof window !== 'undefined' && window.location.search.includes('legacy')
            ? <FinanceRequestWorkflow />
            : <FinanceRequestsV2 />)}
          {view === 'approvals' && <FinanceApprovalsV2 />}
          {view === 'suppliers' && <FinanceSuppliersV2 />}
          {view === 'settings' && <FinanceSettingsV2 />}
          {view === 'lpos' && <LPOSystem embedded />}
          {view === 'lpo-mgmt' && <LPOManagementSystem />}
          {view === 'procurement' && (typeof window !== 'undefined' && window.location.search.includes('legacy')
            ? <Procurement embedded />
            : <FinanceProcurementV2 />)}
          {view === 'accounting' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <Accounting embedded /> : <FinanceLedgerV2 />)}
          {view === 'vat' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <VATCompliance embedded /> : <FinanceVATV2 />)}
          {view === 'receivables' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <ReceivablesCenter /> : <FinanceReceivablesV2 />)}
          {view === 'payables' && (typeof window !== 'undefined' && window.location.search.includes('legacy')
            ? <PayablesCenter currentUser={{ username: currentUser?.username, role: currentUser?.role, dept: currentUser?.dept }} onBudgetPosted={(budget, commitment) => {
              acceptBudget(budget);
              setBudgetHistory(current => [commitment, ...current.filter(entry => entry.id !== commitment.id)]);
            }} />
            : <FinancePayablesV2 onBudgetPosted={(budget, commitment) => {
              acceptBudget(budget);
              setBudgetHistory(current => [commitment, ...current.filter(entry => entry.id !== commitment.id)]);
            }} />)}
          {view === 'banking' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <BankingCenter /> : <FinanceBankingV2 />)}
          {view === 'fixedassets' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <FixedAssetsCenter /> : <FinanceFixedAssetsV2 />)}
          {view === 'statements' && (typeof window !== 'undefined' && window.location.search.includes('legacy') ? <FinancialStatements /> : <FinanceStatementsV2 />)}
          </FinanceReportScope>
      </div>

      {/* â”€â”€â”€ FORMS â”€â”€â”€ */}
      {showForm === 'budget' && (
        <BudgetForm editBudget={editId ? budgets.find(b => b.id === editId) : null} presetDept={budgetFormDept}
          onSave={budget => void saveBudget(budget, editId || 'BGT-' + crypto.randomUUID())}
          onClose={() => { setShowForm(null); setEditId(null); setBudgetFormDept(null); }} />
      )}

      {showForm === 'purchase' && (
        <PurchaseForm editPurchase={editId ? purchaseReqs.find(p => p.id === editId) : null} onSave={async p => {
          setPurchaseError('');
          try {
            const id = editId || nextFacRequestNo([...procPRs, ...purchaseReqs]);
            const request = { ...p, id, requestedBy: p.requestedBy || currentUser?.name || currentUser?.username || '' };
            const result = await apiJson<{ success: boolean }>('/api/data', {
              method: 'POST', body: JSON.stringify({ table: FIN_TABLES.PURCHASES, data: purchaseCodec.toRow(request) }),
            });
            if (!result.success) throw new Error('The purchase request could not be saved.');
            acceptPurchase(request);
            setEditId(null);
            setShowForm(null);
            addActivity('LPO', 'Purchase request saved: ' + p.itemName, p.department, p.totalCost, id + ' for ' + p.quantity + ' units');
          } catch (error) {
            setPurchaseError(error instanceof Error ? error.message : 'Unable to save this purchase.');
          }
        }} onClose={() => { setShowForm(null); setEditId(null); }} />
      )}

      {(showForm==='petty-topup'||showForm==='petty-expense')&&<PettyCashForm
        mode={showForm==='petty-topup'?'topup':'expense'}
        existing={pettyCashHistory}
        reconciledMonths={[...reconciledMonths]}
        canApprove={canApprovePetty}
        onSave={async entry=>{
          await apiJson('/api/finance/petty-cash',{method:'POST',body:JSON.stringify(entry)});
          const budgetRows=await apiJson<Record<string,unknown>[]>('/api/data?table=finance_budgets');
          setBudgets(budgetRows.filter(r=>!r.isDeleted).map(budgetCodec.fromRow));
          setShowForm(null);window.dispatchEvent(new Event('finance-records-changed'));
        }} onClose={()=>setShowForm(null)}/>}
      {/* Petty Cash Detail */}
      {pettyDetail && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setPettyDetail(null)}>
          <div className="form-window finance-entry-form" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">Petty Cash Entry Details</div>
              <button className="form-close" onClick={() => setPettyDetail(null)}>âœ•</button>
            </div>
            <div className="form-body">
              <DetailRow label="Date" value={pettyDetail.date} />
              <DetailRow label="Type" value={pettyMovementLabel(pettyDetail)} />
              {pettyDetail.voucherReference && <DetailRow label="Voucher Reference" value={pettyDetail.voucherReference} />}
              <DetailRow label="Amount" value={formatCurrency(pettyDetail.amount)} />
              <DetailRow label="Description" value={pettyDetail.description} />
              <DetailRow label="Category" value={pettyDetail.category || '—'} />
              <DetailRow label="Receipt No." value={pettyDetail.receiptNo || '—'} />
              <DetailRow label="Department" value={pettyDetail.department || '—'} />
              <DetailRow label="Status" value={pettyDisplayStatus(pettyDetail)} />
              <DetailRow label="Custodian" value={pettyDetail.custodian || '—'} />
              <DetailRow label="Source" value={pettyDetail.fromVoucher ? 'Accounting voucher' : pettyDetail.source || (pettyDetail.type === 'topup' ? 'Bank replenishment' : '—')} />
              <DetailRow label="Submitted By" value={pettyDetail.submittedBy || '—'} />
              {pettyDetail.approvedBy && <DetailRow label="Approved By" value={`${pettyDetail.approvedBy}${pettyDetail.approvedDate ? ` · ${pettyDetail.approvedDate}` : ''}`} />}
              {pettyDetail.rejectionReason && <DetailRow label="Rejection Reason" value={pettyDetail.rejectionReason} />}
              {pettyDetail.files && pettyDetail.files.length > 0 && (
                <div className="fin-stack">
                  <div className="form-label" style={{ margin: 0 }}>Attachments</div>
                  <div className="fin-list">{pettyDetail.files.map((f, i) => <div key={i}>{f.name}</div>)}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {pettyError && <p className="fin-note" role="alert">{pettyError}</p>}
      <ReasonDialog
        open={Boolean(pettyDecision)}
        title="Reject petty-cash expense"
        label={`Reason for rejecting ${pettyDecision?.description || 'this expense'}`}
        confirmLabel="Reject expense"
        onClose={() => setPettyDecision(null)}
        onSubmit={reason => {
          const entry = pettyDecision;
          setPettyDecision(null);
          if (entry) void rejectPetty(entry, reason);
        }}
      />
      <ReasonDialog
        open={Boolean(budgetDecision)}
        title="Return budget for revision"
        label={`Why is ${budgetDecision?.department || 'this'} ${budgetDecision?.fiscalYear || ''} budget being returned?`}
        confirmLabel="Return budget"
        onClose={() => setBudgetDecision(null)}
        onSubmit={reason => {
          const entry = budgetDecision;
          setBudgetDecision(null);
          if (entry) void decideBudget(entry, 'reject', reason);
        }}
      />
    </div>
  );
}

/* â”€â”€ Budget Form â”€â”€ */
function BudgetForm({ editBudget, presetDept, onSave, onClose }: { editBudget?: FinanceBudget | null; presetDept?: string | null; onSave: (b: FinanceBudget) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [department, setDepartment] = useState(editBudget?.department || presetDept || '');
  const [totalAllocated, setTotalAllocated] = useState(String(editBudget?.totalAllocated ?? ''));
  const [description, setDescription] = useState(editBudget?.description || '');
  const [fiscalYear, setFiscalYear] = useState(editBudget?.fiscalYear || new Date().getFullYear());
  const fiscalMonth = editBudget?.fiscalMonth ?? new Date().getMonth() + 1;
  const [files, setFiles] = useState<Attachment[]>(editBudget?.files || []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!department || totalAllocated === '' || !Number.isFinite(Number(totalAllocated)) || Number(totalAllocated) < 0 || !Number.isInteger(fiscalYear) || fiscalYear < 1900 || fiscalYear > 9999) return;
    const amount = Number(totalAllocated);
    onSave({
      id: editBudget?.id || '', department, fiscalYear, fiscalMonth,
      totalAllocated: amount, usedAmount: editBudget?.usedAmount || 0,
      remainingAmount: amount - (editBudget?.usedAmount || 0) - (editBudget?.pendingAmount || 0),
      pendingAmount: editBudget?.pendingAmount || 0,
      status: editBudget?.status || 'Active', description, attachmentName: '', attachmentData: '',
      createdBy: editBudget?.createdBy || '', createdAt: editBudget?.createdAt || today(),
      approvedBy: editBudget?.approvedBy || '', approvedAt: editBudget?.approvedAt || '',
      files: files,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editBudget ? 'Edit Budget' : 'Create Budget'}</div><button className="form-close" onClick={onClose}>âœ•</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                <option value="">Select Department</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Total Allocated (AED) *</label>
              <input className="form-input" type="number" min={0} step="0.01" value={totalAllocated} onChange={e => setTotalAllocated(e.target.value)} />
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
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">{editBudget ? 'Update' : 'Create'} Budget</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* â”€â”€ Purchase Request Form â”€â”€ */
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
  const [files, setFiles] = useState<Attachment[]>(editPurchase?.files || []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(estimatedCost) || estimatedCost <= 0 || !department) return;
    const attachments = editPurchase?.attachments?.length ? editPurchase.attachments : attachName ? [{ name: attachName, dataUrl: '' }] : [];
    onSave({
      id: editPurchase?.id || '', itemName, description, quantity, estimatedCost,
      totalCost: quantity * estimatedCost, department, priority,
      status: editPurchase?.status || 'Draft',
      requestedBy: editPurchase?.requestedBy || '',
      requestedDate: editPurchase?.requestedDate || today(),
      approvedBy: editPurchase?.approvedBy || '',
      approvedDate: editPurchase?.approvedDate || '',
      attachments, notes, files: files,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editPurchase ? ' Edit Purchase Request' : ' New Purchase Request'}</div><button className="form-close" onClick={onClose}>âœ•</button></div>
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
            <div className="form-group"><label className="form-label">Est. Cost per Unit (AED) *</label><input className="form-input" type="number" min={0} step="0.01" value={estimatedCost || ''} onChange={e => setEstimatedCost(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          {quantity > 0 && estimatedCost > 0 && (
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)', textAlign: 'center', padding: '8px 0', background: 'var(--row-hover)', borderRadius: 10, marginBottom: 8 }}>
              Total Estimated: {formatCurrency(quantity * estimatedCost)}
            </div>
          )}
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={description} onChange={e => setDescription(e.target.value)} rows={2} /></div>
          <div className="form-group"><label className="form-label"> Attachment (Quotation/Spec)</label><input className="form-input" value={attachName} onChange={e => setAttachName(e.target.value)} placeholder="File name..." /></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Justification, delivery address, etc." /></div>
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{editPurchase ? 'Update' : 'Create'} Request</Button></div>
        </form>
      </div>
    </div>
  );
}

/* â”€â”€ Petty Cash month-end reconciliation â”€â”€ */
function pettyMovementLabel(entry: PettyCashEntry) {
  if (entry.fromVoucher) return entry.type === 'topup' ? 'Cash In' : 'Cash Out';
  return entry.type === 'topup' ? 'Top Up' : 'Expense';
}

function pettyDisplayStatus(entry: PettyCashEntry) {
  return entry.ledgerPosted === false && pettyStatus(entry) === 'Approved' ? 'Unposted' : pettyStatus(entry);
}

function PettyReconciliationPanel({ months, recons, canApprove, approved, openingBalance, onSignOff, onReopen }: {
  months: string[];
  recons: PettyCashReconciliation[];
  canApprove: boolean;
  approved: PettyCashEntry[];
  openingBalance: number;
  onSignOff: (month: string, countedCash: number, notes: string) => void;
  onReopen: (month: string) => void;
}) {
  const [selected, setSelected] = useState(months[0] || today().slice(0, 7));
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  if (!months.length) return null;
  const month = months.includes(selected) ? selected : months[0];
  const record = recons.find(item => item.month === month);
  const signedOff = Boolean(record?.signedOffBy && record.signedOffBy.trim());
  const bookBalance = openingBalance + approved
    .filter(entry => pettyMonthOf(entry.date) <= month)
    .reduce((sum, entry) => sum + (entry.type === 'topup' ? entry.amount : -entry.amount), 0);
  const countedValue = Number(counted);
  const variance = counted === '' ? null : Math.round((countedValue - bookBalance) * 100) / 100;

  return (
    <div className="card-sm" style={{ padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 12 }}>Month-end reconciliation</strong>
        <select className="form-select pa-filter" style={{ maxWidth: 140 }} aria-label="Reconciliation month"
          value={month} onChange={event => { setSelected(event.target.value); setCounted(''); setNotes(''); }}>
          {months.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <span className={`badge ${signedOff ? 'badge-green' : 'badge-gold'}`}>
          {signedOff ? `Signed off by ${record?.signedOffBy} · ${record?.signedOffDate}` : 'Open'}
        </span>
        <span className="fin-sub">Book balance {formatCurrency(bookBalance)}</span>
        {signedOff && record && <span className="fin-sub">Counted {formatCurrency(record.countedCash)} · Variance {formatCurrency(record.difference)}</span>}
        <span style={{ flex: 1 }} />
        {signedOff && canApprove && (
          <Button type="button" variant="outline-premium" size="sm" onClick={() => onReopen(month)}>Reopen month</Button>
        )}
      </div>
      {!signedOff && canApprove && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Counted cash (AED)</label>
            <input className="form-input" type="number" min={0} step="0.01" style={{ width: 150 }}
              value={counted} onChange={event => setCounted(event.target.value)} />
          </div>
          <div className="form-group" style={{ margin: 0, flex: '1 1 220px' }}>
            <label className="form-label">Notes</label>
            <input className="form-input" value={notes} onChange={event => setNotes(event.target.value)} placeholder="Variance explanation (if any)" />
          </div>
          {variance !== null && (
            <span className={`badge ${Math.abs(variance) < 0.01 ? 'badge-green' : 'badge-red'}`}>
              Variance {formatCurrency(variance)}
            </span>
          )}
          <Button type="button" variant="primary" size="sm" disabled={counted === ''}
            onClick={() => { onSignOff(month, countedValue, notes); setCounted(''); setNotes(''); }}>
            Sign off {month}
          </Button>
        </div>
      )}
    </div>
  );
}

/* â”€â”€ Petty Cash Form â”€â”€ */
function PettyCashForm({ mode, existing, reconciledMonths, canApprove, onSave, onClose }: {
  mode: 'topup' | 'expense';
  existing: PettyCashEntry[];
  reconciledMonths: string[];
  canApprove: boolean;
  onSave: (e: PettyCashEntry) => Promise<void>;
  onClose: () => void;
}) {
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [minimized, setMinimized] = useState(false);
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Office Supplies');
  const [date, setDate] = useState(today());
  const [custodian, setCustodian] = useState('');
  const [source, setSource] = useState<'Bank replenishment' | 'Custodian reimbursement'>('Bank replenishment');
  const [entryId] = useState(() => crypto.randomUUID());
  const [ledgerAccountId, setLedgerAccountId] = useState('');
  const [ledgerAccounts, setLedgerAccounts] = useState<{ id: string; code: string; name: string; type: string; isActive: number }[]>([]);
  const [saveError, setSaveError] = useState(''), [saving, setSaving] = useState(false);
  useEffect(() => {
    apiJson<typeof ledgerAccounts>('/api/accounting?table=chart_of_accounts')
      .then(accounts => {
        setLedgerAccounts(accounts);
        // Default the funding account to the bank when it exists, so a normal
        // replenishment never starts on the petty-cash account itself.
        if (mode === 'topup') {
          setLedgerAccountId(previous => previous || accounts.find(a => a.id === PETTY_BANK_CODE && Number(a.isActive) === 1)?.id || '');
        }
      })
      .catch(e => setSaveError(e.message));
  }, [mode]);

  const [receiptNo, setReceiptNo] = useState('');
  const [department, setDepartment] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);

  const receiptFile = files[files.length - 1];
  const receiptHash = receiptFile
    ? `${String(receiptFile.name || '').toLowerCase()}|${receiptFile.size || 0}|${String(receiptFile.type || '').toLowerCase()}`
    : '';
  const monthClosed = reconciledMonths.includes(date.slice(0, 7));
  const limit = mode === 'expense' ? pettyLimitFor(category) : PETTY_TRANSACTION_LIMIT;

  /* Receipt capture: use the browser text detector when available (Chromium
     Shape Detection), otherwise read a receipt number from the file name.
     Either way the operator can always type/correct the number. */
  useEffect(() => {
    if (mode !== 'expense') return;
    const file = files[files.length - 1];
    if (!file) return;
    let cancelled = false;
    (async () => {
      try {
        const Detector = (window as unknown as { TextDetector?: new () => { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> } }).TextDetector;
        if (Detector && file.data) {
          const image = new Image();
          image.src = file.data;
          await image.decode();
          const blocks = await new Detector().detect(image);
          const text = (blocks || []).map(block => block.rawValue || '').join(' ');
          const match = /(?:receipt|invoice|inv|no\.?)[^\d]{0,8}(\d{3,10})/i.exec(text) || /\b(\d{4,10})\b/.exec(text);
          if (match && !cancelled) setReceiptNo(previous => previous || match[1]);
          return;
        }
        const match = /(\d{3,10})/.exec(String(file.name || ''));
        if (match && !cancelled) setReceiptNo(previous => previous || match[1]);
      } catch { /* detector unavailable — manual entry */ }
    })();
    return () => { cancelled = true; };
  }, [files, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    if (!amount || !description) return;
    if (mode === 'expense' && !department) { setSaveError('Please select a department.'); return; }
    if (mode === 'topup' && !custodian.trim()) { setSaveError('Please name the custodian holding the float.'); return; }
    if (date > today()) { setSaveError('The date cannot be in the future.'); return; }
    if (monthClosed) { setSaveError('This month is reconciled and signed off. Reopen it before adding entries.'); return; }
    if (mode === 'expense' && amount > limit) {
      setSaveError(`This category is limited to AED ${limit.toLocaleString()} per transaction.`);
      return;
    }
    if (mode === 'expense') {
      const duplicate = findPettyDuplicate(existing, { id: entryId, type: 'expense', receiptNo, amount, receiptHash });
      if (duplicate) {
        setSaveError(`Duplicate receipt: already recorded on ${duplicate.date} as "${duplicate.description}".`);
        return;
      }
    }
    setSaving(true);
    try {
      await onSave({
        id: entryId, ledgerAccountId, type: mode, amount, description, date,
        category: mode === 'topup' ? 'Top Up' : category,
        receiptNo, receiptHash: receiptHash || undefined,
        department: mode === 'expense' ? department : undefined,
        custodian: custodian.trim() || undefined,
        source: mode === 'topup' ? source : undefined,
        files,
      });
    } catch (e) { setSaveError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window finance-entry-form" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{mode === 'topup' ? ' Petty Cash Top Up' : ' Record Expense'}</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>âœ•</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          {saveError && <p role="alert">{saveError}</p>}
          {monthClosed && <p role="alert">This month is reconciled and signed off. Reopen it before adding entries.</p>}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input className="form-input" type="date" max={today()} value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Amount (AED) *</label><input className="form-input" type="number" min={0.01} step="0.01" value={amount || ''} onChange={e => setAmount(Number(e.target.value))} required /></div>
          </div>
          <div className="form-group">
            <label className="form-label">{mode === 'expense' ? 'Expense ledger account' : 'Funding account (bank or opening equity)'}</label>
            <select required className="form-select" value={ledgerAccountId} onChange={e => setLedgerAccountId(e.target.value)}>
              <option value="">Select ledger account</option>
              {ledgerAccounts
                .filter(a => Number(a.isActive) === 1
                  && a.id !== PETTY_CASH_CODE
                  && (mode === 'expense' ? a.type === 'Expense' : ['Asset', 'Equity'].includes(a.type)))
                .map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
            <div className="fin-sub">
              {mode === 'topup'
                ? 'Use 1010 — Bank Account for a normal replenishment (or an equity account for an opening float). The petty-cash account 1050 cannot fund itself.'
                : 'Expenses post to an expense account. Add accounts in Accounting → Chart of Accounts.'}
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description *</label><input className="form-input" value={description} onChange={e => setDescription(e.target.value)} required placeholder={mode === 'topup' ? 'Source of funds' : 'What was purchased?'} /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Custodian {mode === 'topup' ? '*' : ''}</label>
              <input className="form-input" list="petty-custodian-list" value={custodian} onChange={e => setCustodian(e.target.value)} placeholder="Float holder" />
              <datalist id="petty-custodian-list">{USERS.map(user => <option key={user.username} value={user.name} />)}</datalist>
            </div>
            {mode === 'topup' ? (
              <div className="form-group"><label className="form-label">Source</label>
                <select className="form-select" value={source} onChange={e => setSource(e.target.value as typeof source)}>
                  <option value="Bank replenishment">Bank replenishment</option>
                  <option value="Custodian reimbursement">Custodian reimbursement</option>
                </select>
              </div>
            ) : (
              <div className="form-group"><label className="form-label">Department *</label>
                <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                  <option value="">Select Dept</option>
                  {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            )}
          </div>
          {mode === 'expense' && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Category</label>
                  <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                    {PETTY_CATEGORIES.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                  <div className="fin-sub">Limit AED {PETTY_CATEGORY_LIMITS[category].toLocaleString()} · max AED {PETTY_TRANSACTION_LIMIT.toLocaleString()} per transaction</div>
                </div>
                <div className="form-group"><label className="form-label">Receipt No.</label><input className="form-input" value={receiptNo} onChange={e => setReceiptNo(e.target.value)} placeholder="Scanned or typed" /></div>
              </div>
              <div className="fin-sub" style={{ marginBottom: 8 }}>
                {canApprove ? 'You can approve this expense immediately.' : 'This expense will be sent to a Finance manager for approval.'}
              </div>
            </>
          )}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving || monthClosed}>{mode === 'topup' ? 'Top Up' : (canApprove ? 'Record Expense' : 'Submit for Approval')}</Button></div>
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


