'use client';
import PageActionBar from '@/components/ui/PageActionBar';
import './hr/HRWhiteTables.css';
import './hr/HRWorkspace.css';

import EmployeesPage from './hr/EmployeesPage';
import HrProtoPage from '@/components/hr-proto/HrProtoPage';
import HrEmployeeRelations from './hr/HrEmployeeRelations';
import {editedAttachments,attachmentParts,todayPresent,approvedOn,expiringVisas} from '@/lib/hr-editing';
import EmployeeLifecycle from './hr/EmployeeLifecycle';
import LeaveReconciliation from './hr/LeaveReconciliation';
import DataTable from './hr/HRRegister';
import OnboardingChecklist from './OnboardingChecklist';
import HireCandidateForm from './HireCandidateForm';
import { useModuleView } from '@/lib/use-module-view';
import { isHrAdmin, isPayrollStaff } from '@/lib/hr-roles';
import {
  LEAVE_BUCKET_KEYS, LEAVE_BUCKET_LABELS, LEAVE_POLICY_MAX_DAYS, type LeavePolicy,
} from '@/lib/leave-policy';

import HrAnalyticsDashboard from '@/components/modules/hr/HrAnalyticsDashboard';
import HrDashboard, { type HrAction } from '@/components/modules/hr/HrDashboard';
import { onLeaveToday } from '@/lib/hr-dashboard';
import AttendancePage from './hr/AttendancePage';
import EmployeeDocumentsCenter from '@/components/modules/hr/EmployeeDocumentsCenter';
import { useEmployeeDocuments } from '@/hooks/useEmployeeDocuments';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useERP } from '@/context/ERPContext';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import StatTile from '@/components/ui/StatTile';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import PayrollWPS from '@/components/modules/PayrollWPS';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import { Plus, Users, ClipboardList, CalendarDays, UserCheck, Clock } from 'lucide-react';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEvent, CalEventType } from '@/components/ui/CalendarView';
import { DEPT_COLORS } from '@/data/constants';
import {
  INITIAL_ATTENDANCE, INITIAL_LEAVE_BALANCES, INITIAL_LEAVE_REQUESTS,
  INITIAL_SERVICE_REQUESTS, INITIAL_JOBS, INITIAL_CANDIDATES,
  INITIAL_PAYROLL, INITIAL_PERFORMANCES, INITIAL_HR_ACTIVITIES,
  INITIAL_HR_CALENDAR_EVENTS, DEPARTMENTS as STATIC_DEPARTMENTS,
  INITIAL_HR_REQUESTS, HR_REQ_TYPES,
} from '@/data/hr';
import type { Employee, AttendanceRecord, LeaveRequest, HRServiceRequest,
  JobPosting, Candidate, MonthlyPayroll, PerformanceReview,
  HRActivity, HRCalendarEvent, EmpLeaveBalance, LeaveBalanceRow,
  HRDocRequest, HRReqType, HRReqPriority, HRReqStatus,
} from '@/types';
import { HR_VIEWS, type HrView } from '@/data/hr-navigation';
import { sanitizeRichHtml } from '@/lib/crypto';
import { withPrintReportDashboard } from '@/lib/print-report-dashboard';
import { apiFetch, apiJson } from '@/lib/api-client';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface } from "@/components/ui/DashboardPrimitives";


type View = HrView;

/* Sidebar child id (hr-*) → internal view. Mirrors NAV_ITEMS children for 'hr'. */
const VIEW_MAP: Record<string, View> = {
  'hr': 'dashboard', 'hr-dashboard': 'hr-dashboard', 'hr-admin': 'dashboard',
  'hr-employees': 'employees', 'employee-management': 'employees', 'hr-documents': 'documents',
  'hr-attendance': 'attendance', 'hr-leave': 'leave', 'hr-requests': 'hr-requests',
  'hr-recruitment': 'recruitment', 'hr-onboarding': 'onboarding',
  'hr-performance': 'performance', 'hr-self-service': 'self-service',
  'hr-payroll': 'payroll', 'hr-wps': 'wps', 'hr-approvals': 'approvals',
  'hr-calendar': 'calendar', 'hr-executive': 'exec-dashboard',
  'hr-budget': 'my-budget', 'hr-users': 'users', 'hr-settings': 'settings',
};

/* ─── Server-persisted dataset hook (same pattern as marketing/useDataset) ─── */
/* Rows pulled from the server may carry JSON-text columns; rehydrate any.    */
function decodeRows<T extends { id: string }>(rows: Record<string, unknown>[]): T[] {
  return rows.map(r => {
    const out: Record<string, unknown> = {};
    Object.entries(r).forEach(([k, v]) => {
      if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
        try { out[k] = JSON.parse(v); } catch { out[k] = v; }
      } else out[k] = v;
    });
    return out as unknown as T;
  });
}

/* Legacy job rows can carry requiredSkills as a JSON object or as comma text
   instead of a string list, so nothing may call .join() on it directly. */
function skillNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((s): s is string => typeof s === 'string' && s.trim() !== '');
  if (typeof value === 'string') return value.split(',').map(s => s.trim()).filter(Boolean);
  return [];
}

/**
 * Dataset persisted to the server store (/api/data) and mirrored to
 * localStorage.
 *
 * The server answer is authoritative, including an empty one: a record HR
 * removed cannot rise again from this browser's cache. Only rows this screen
 * actually touched are pushed back, as one batch, and the answer is read — an
 * approval the workflow refuses is reported instead of surviving as a silent
 * local edit. A record this screen deletes is deleted on the server too, and
 * stays out of sight until that delete lands.
 */
function useHRDataset<T extends { id: string }>(table: string, lsKey: string, initial: T[], reloadKey?: unknown) {
  const [rows, setRowsState] = useState<T[]>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const s = localStorage.getItem(lsKey);
      const cached = s ? JSON.parse(s) : null;
      // A cache written by an older build can hold a different shape (leave
      // balances used to be an object keyed by employee), so only an array is
      // usable here.
      return Array.isArray(cached) ? (cached as T[]) : initial;
    } catch { return initial; }
  });
  const [hydrated, setHydrated] = useState(false);
  const [syncError, setSyncError] = useState('');
  const rowsRef = useRef(rows);
  /** Ids this screen changed and the server has not agreed to yet. */
  const dirty = useRef<Set<string>>(new Set());
  /** Server-held ids this screen removed, waiting for the delete to land. */
  const removed = useRef<Set<string>>(new Set());
  /** Ids the last server answer said the store holds. */
  const serverIds = useRef<Set<string>>(new Set());

  const setRows = useCallback((update: T[] | ((prev: T[]) => T[])) => {
    const prev = rowsRef.current;
    const next = typeof update === 'function' ? (update as (p: T[]) => T[])(prev) : update;
    const before = new Map(prev.map(r => [String(r.id), JSON.stringify(r)]));
    next.forEach(r => { if (before.get(String(r.id)) !== JSON.stringify(r)) dirty.current.add(String(r.id)); });
    const present = new Set(next.map(r => String(r.id)));
    prev.forEach(r => { const id = String(r.id); if (!present.has(id) && serverIds.current.has(id)) removed.current.add(id); });
    Array.from(dirty.current).forEach(id => { if (!present.has(id)) dirty.current.delete(id); });
    rowsRef.current = next;
    setRowsState(next);
  }, []);

  const applyServer = useCallback((server: T[]) => {
    const byId = new Map<string, T>();
    server.forEach(r => byId.set(String(r.id), r));
    const held = rowsRef.current.filter(r => dirty.current.has(String(r.id)));
    held.forEach(r => byId.set(String(r.id), r));
    Array.from(dirty.current).forEach(id => { if (!held.some(r => String(r.id) === id)) dirty.current.delete(id); });
    serverIds.current = new Set(server.map(r => String(r.id)));
    Array.from(removed.current).forEach(id => { if (!serverIds.current.has(id)) removed.current.delete(id); });
    // A removal this device queued but has not landed must not rise again
    // from the server answer it is still waiting on.
    const next = [...byId.values()].filter(r => !removed.current.has(String(r.id)));
    rowsRef.current = next;
    setRowsState(next);
    try { localStorage.setItem(lsKey, JSON.stringify(next)); } catch { /* ignore */ }
  }, [lsKey]);

  const load = useCallback(async (attempt = 0): Promise<void> => {
    try {
      const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}`);
      if(res.status===401||res.status===403){rowsRef.current=[];dirty.current.clear();removed.current.clear();setRowsState([]);try{localStorage.removeItem(lsKey)}catch{}setSyncError('HR access is unavailable. Cached records are hidden. Sign in with an authorised account.');return;}
      if (res.status === 401 && attempt < 3) { setTimeout(() => void load(attempt + 1), 1500); return; }
      const d: unknown = res.ok ? await res.json() : null;
      if (!Array.isArray(d)) throw new Error(`unexpected answer for ${table}`);
      applyServer(decodeRows<T>(d as Record<string, unknown>[]));
      setSyncError('');
    } catch {
      setSyncError('Showing the copy saved on this device — the server could not be reached.');
    } finally {
      setHydrated(true);
    }
  }, [table, applyServer]);

  useEffect(() => {
    setHydrated(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, reloadKey]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(lsKey, JSON.stringify(rows)); } catch { /* ignore */ }
    }
    if (!hydrated) return;
    const queue = rows.filter(r => dirty.current.has(String(r.id)));
    const deletions = Array.from(removed.current);
    if (!queue.length && !deletions.length) return;
    let live = true;
    // Coalesce a burst of edits on one screen into a single request.
    const timer = setTimeout(async () => {
      let failure = '';
      try {
        if (queue.length) {
          const res = await apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: queue }) });
          const body = await res.json().catch(() => null) as
            { error?: string; rejected?: { id: unknown; reason: string }[] } | null;
          if (!live) return;
          const refused = new Map((body?.rejected || []).map(x => [String(x.id), x.reason]));
          queue.forEach(r => { if (!refused.has(String(r.id))) dirty.current.delete(String(r.id)); });
          if (!res.ok || refused.size) {
            failure = refused.get(String(queue.find(r => refused.has(String(r.id)))?.id ?? ''))
              || body?.error
              || `The server refused this ${ROW_LABELS[table] || 'record'} change.`;
          }
        }
        for (const id of deletions) {
          if (failure) break;
          const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
          const body = await res.json().catch(() => null) as { error?: string } | null;
          if (!live) return;
          if (res.ok) { removed.current.delete(id); serverIds.current.delete(id); }
          else failure = body?.error || `The server refused to remove this ${ROW_LABELS[table] || 'record'}.`;
        }
        if(failure){try{localStorage.setItem(lsKey+'_recovery',JSON.stringify(queue))}catch{}queue.forEach(r=>dirty.current.delete(String(r.id)));}
        await load();
        if (failure) setSyncError(failure);
        if (!failure) window.dispatchEvent(new Event('hr-records-changed'));
      } catch {
        if (live) setSyncError('Saved on this device; the server was not reached. It will be retried on the next change.');
      }
    }, 200);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, hydrated, table]);

  useEffect(()=>{const refresh=()=>{void load()};window.addEventListener('focus',refresh);window.addEventListener('hr-records-changed',refresh);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('hr-records-changed',refresh)}},[load]);
  return { rows, setRows, hydrated, syncError, refresh: load };
}

const ROW_LABELS: Record<string, string> = {
  leave_requests: 'leave request',
  hr_service_requests: 'service request',
  hr_doc_requests: 'document request',
  attendance: 'attendance',
  payroll: 'payroll',
  candidates: 'candidate',
  job_postings: 'job',
  performance_reviews: 'review',
  employees: 'employee',
  leave_balances: 'leave entitlement',
  hr_activities: 'HR log entry',
  hr_calendar_events: 'calendar event',
};

/**
 * Record numbers count up from the highest id on record, never from the length
 * of the list: after a deletion the two agree by accident and the new record
 * takes over an existing one in the server store.
 */
function nextId(prefix: string, ids: (string | undefined | null)[], pad = 3): string {
  const max = ids.reduce((m, id) => Math.max(m, parseInt(String(id ?? '').slice(prefix.length), 10) || 0), 0);
  return `${prefix}${String(max + 1).padStart(pad, '0')}`;
}

/* ─── leave entitlement ledger ─── */

const LEAVE_BUCKETS = LEAVE_BUCKET_KEYS;
type LeaveBucket = EmpLeaveBalance['annual'];

/** Which bucket a leave request draws from. */
const bucketFor = (leaveType: string): keyof EmpLeaveBalance =>
  leaveType === 'Annual Leave' ? 'annual'
    : leaveType === 'Sick Leave' ? 'sick'
      : leaveType === 'Emergency Leave' ? 'emergency' : 'unpaid';

/**
 * A bucket as it comes back from the store: sql.js keeps a nested object as
 * JSON text, so it can arrive as text, as an object, or as nothing at all.
 */
function normalizeBucket(value: unknown): LeaveBucket {
  let src: unknown = value;
  if (typeof src === 'string') { try { src = JSON.parse(src); } catch { src = null; } }
  const o = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>;
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return { total: num(o.total), used: num(o.used), pending: num(o.pending) };
}

/**
 * The entitlements the shipped policy produces, kept only as this browser's
 * offline cache — the server's answer, including an empty one, is what HR
 * reads.
 */
const INITIAL_LEAVE_BALANCE_ROWS: LeaveBalanceRow[] = Object.entries(INITIAL_LEAVE_BALANCES)
  .map(([empId, b]) => ({ id: `LB-${empId}`, empId, ...b }));

const LS = {
  ATTENDANCE: 'hr_attendance', LEAVES: 'hr_leaves',
  LEAVE_BALANCE: 'hr_leave_balance', SERVICE_REQ: 'hr_service_req', JOBS: 'hr_jobs',
  CANDIDATES: 'hr_candidates', PAYROLL: 'hr_payroll', PERFORMANCE: 'hr_performance',
  ACTIVITIES: 'hr_activities', CALENDAR: 'hr_calendar',
  HR_REQUESTS: 'hr_requests', EMP_DOCUMENTS: 'hr_emp_documents',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const initials = (name: string) => name.split(' ').slice(0, 2).map(w => w[0]).join('');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Active: 'badge-green', Inactive: 'badge-gray', 'On Leave': 'badge-gold',
    Pending: 'badge-gold', 'Manager Approved': 'badge-blue', 'HR Reviewed': 'badge-blue',
    'HR Processing': 'badge-blue', Approved: 'badge-green', Rejected: 'badge-red',
    Completed: 'badge-green', Open: 'badge-green', Closed: 'badge-gray', 'On Hold': 'badge-gold',
    Paid: 'badge-green', Processed: 'badge-blue', Draft: 'badge-gray',
    New: 'badge-gray', Shortlisted: 'badge-blue', Interviewed: 'badge-gold', 'Offer Made': 'badge-blue', Hired: 'badge-green',
    Present: 'badge-green', Late: 'badge-gold', Absent: 'badge-red', 'Half Day': 'badge-blue',
    Excellent: 'badge-green', Good: 'badge-blue', Average: 'badge-gold', 'Needs Improvement': 'badge-red',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 22px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; padding-bottom: 12px; }
      .header h1 { margin: 0; } .meta { font-size: 12px; color: #666; margin-top: 4px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th { background: #005172; color: #fff; padding: 8px 10px; text-align: left; font-weight: 600; }
      td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
      tr:nth-child(even) td { background: #f8fafc; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
      .badge-green { background: #dcfce7; color: #166534; }
      .badge-red { background: #fee2e2; color: #A32A22; }
      .badge-gold { background: #fef3c7; color: #92400e; }
      .badge-blue { background: #dbeafe; color: #1e40af; }
      .badge-gray { background: #f1f5f9; color: #475569; }
      @media print { body { padding: 20px; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · ${now()}</div></div>
    ${withPrintReportDashboard(sanitizeRichHtml(bodyHtml), title)}<div class="footer"><p style="text-align:center;font-size:11px;color:#888;margin-top:24px;border-top:1px solid #e2e8f0;padding-top:12px">HR Module · Fujairah Adventures Centre ERP</p></div>
    <script>window.print()</script></body></html>`);
  w.document.close();
};

export default function HR() {
  /* The employee master is the bridged `employees` table, held in ERPContext and
     synced with the server there. HR used to keep a second copy in this screen,
     which meant a browser's cached list could overwrite the shared one. */
  const { currentUser, employees: hrEmployees, setEmployees, syncEmpDocuments, activeModule, deptBudgets, setActiveModule } = useERP();
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);

  const [selectedDept,setSelectedDept]=useState<string|null>(null);
  const [employeeSyncError,setEmployeeSyncError]=useState('');
  useEffect(()=>{const onError=(e:Event)=>setEmployeeSyncError(String((e as CustomEvent).detail||'Employee sync failed'));window.addEventListener('hr-sync-error',onError);return()=>window.removeEventListener('hr-sync-error',onError)},[]);
  const [showReconciliation,setShowReconciliation]=useState(false);
  const [view, setView] = useModuleView<View>('hr', 'dashboard', HR_VIEWS, { view: 'requests', slug: 'service-requests' }, VIEW_MAP[activeModule as string] || 'dashboard', VIEW_MAP);
  const th: React.CSSProperties = { padding: '8px 10px', fontWeight: 600, fontSize: 11, textAlign: 'left', color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' };

  const [hireCandidate,setHireCandidate]=useState<Candidate|null>(null);
  const [attendanceReloadKey, setAttendanceReloadKey] = useState(0);
  const { rows: attendance, setRows: setAttendance, syncError: attendanceSync } = useHRDataset<AttendanceRecord>('attendance', LS.ATTENDANCE, INITIAL_ATTENDANCE, attendanceReloadKey);
  const { rows: leaveRequests, setRows: setLeaveRequests, syncError: leaveSync, refresh: refreshLeaves } = useHRDataset<LeaveRequest>('leave_requests', LS.LEAVES, INITIAL_LEAVE_REQUESTS);
  const { rows: balanceRows, setRows: setBalanceRows, syncError: balanceSync, refresh: refreshBalances } = useHRDataset<LeaveBalanceRow>('leave_balances', LS.LEAVE_BALANCE, INITIAL_LEAVE_BALANCE_ROWS);
  const { rows: serviceRequests, setRows: setServiceRequests, syncError: serviceSync, refresh: refreshService } = useHRDataset<HRServiceRequest>('hr_service_requests', LS.SERVICE_REQ, INITIAL_SERVICE_REQUESTS);
  const { rows: jobs, setRows: setJobs, syncError: jobsSync,refresh:refreshJobs } = useHRDataset<JobPosting>('job_postings', LS.JOBS, INITIAL_JOBS);
  const { rows: candidates, setRows: setCandidates, syncError: candidatesSync } = useHRDataset<Candidate>('candidates', LS.CANDIDATES, INITIAL_CANDIDATES);
  const { rows: payrolls, setRows: setPayrolls, syncError: payrollSync } = useHRDataset<MonthlyPayroll>('payroll', LS.PAYROLL, INITIAL_PAYROLL);
  const { rows: performances, setRows: setPerformances, syncError: performanceSync,refresh:refreshPerformances } = useHRDataset<PerformanceReview>('performance_reviews', LS.PERFORMANCE, INITIAL_PERFORMANCES);
  const { rows: activities, setRows: setActivities, syncError: activitiesSync } = useHRDataset<HRActivity>('hr_activities', LS.ACTIVITIES, INITIAL_HR_ACTIVITIES);
  const { rows: calendarEvents, setRows: setCalendarEvents, syncError: calendarSync } = useHRDataset<HRCalendarEvent>('hr_calendar_events', LS.CALENDAR, INITIAL_HR_CALENDAR_EVENTS);
  const { rows: hrRequests, setRows: setHrRequests, syncError: docRequestSync } = useHRDataset<HRDocRequest>('hr_doc_requests', LS.HR_REQUESTS, INITIAL_HR_REQUESTS);
  // Documents are loaded through the guarded employee-file API (permission
  // filtered + audited); they are never read from the generic data endpoint.
  const { documents: empDocuments, loading: empDocsLoading, error: empDocsError, reload: reloadEmpDocuments } = useEmployeeDocuments();

  /* The entitlement rows keyed the way the rest of the screen reads them. A
     bucket that has never been recorded is absent, not zero. */
  useEffect(() => { const refresh=()=>{void refreshBalances();}; window.addEventListener('hr-records-changed',refresh); return()=>window.removeEventListener('hr-records-changed',refresh); },[refreshBalances]);
  const leaveBalances = useMemo(() => {
    const out: Record<string, EmpLeaveBalance> = {};
    balanceRows.forEach(row => {
      if (!row.empId || Number(row.year)!==new Date().getFullYear()) return;
      out[row.empId] = {
        annual: normalizeBucket(row.annual), sick: normalizeBucket(row.sick),
        emergency: normalizeBucket(row.emergency), unpaid: normalizeBucket(row.unpaid),
      };
    });
    return out;
  }, [balanceRows]);

  useEffect(() => { syncEmpDocuments(empDocuments); }, [empDocuments, syncEmpDocuments]);

  const [showForm, setShowForm] = useState<'employee' | 'leave' | 'service' | 'job' | 'candidate' | 'payroll' | 'performance' | 'attendance' | 'entitlement' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [leaveTab, setLeaveTab] = useState<'requests' | 'balances'>('requests');
  const [leaveDesignPreview, setLeaveDesignPreview] = useState(false);
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [jobFilter, setJobFilter] = useState<string>('all');
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [docEmpFilter, setDocEmpFilter] = useState<string | null>(null);
  const [payrollMonth, setPayrollMonth] = useState(new Date().getMonth());
  const [payrollYear, setPayrollYear] = useState(new Date().getFullYear());

  /* Doc-request workbench state (hoisted out of the view IIFE — hooks rules). */
  const [reqTab, setReqTab] = useState<'my-requests' | 'new-request' | 'all-requests'>('my-requests');
  const [reqFilter, setReqFilter] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('');
  const [reqDateFrom, setReqDateFrom] = useState('');
  const [reqDateTo, setReqDateTo] = useState('');
  const [reqTypeFilter, setReqTypeFilter] = useState('');
  const [fReq, setFReq] = useState({ type: '' as HRReqType | '', subject: '', description: '', priority: 'Normal' as HRReqPriority, requiredDate: '', remarks: '', files: [] as Attachment[] });
  const [selectedReq, setSelectedReq] = useState<HRDocRequest | null>(null);
  const [reqComment, setReqComment] = useState('');

  /* Mirrors the server policy in lib/hr-roles.ts: a Manager leads a team and
     is not an HR administrator, and salary money belongs to HR + Finance. */
  const isHRAdmin = isHrAdmin(currentUser);
  const isPayrollViewer = isPayrollStaff(currentUser);

  /* Who this account actually manages, as the server reads the directory.
     "Manager" in a job title is not a team, and the bridge refuses approvals
     from anyone outside the requester's reporting line. */
  const [managedScope, setManagedScope] = useState<{ isManager: boolean; teamEmpIds: string[] } | null>(null);
  useEffect(() => {
    let live = true;
    setManagedScope(null);
    apiJson<{ isManager: boolean; teamEmpIds: string[] }>('/api/hr/scope')
      .then(s => { if (live) setManagedScope(s); })
      .catch(() => { /* fail closed: only HR administration keeps approval buttons */ });
    return () => { live = false; };
  }, [currentUser?.username]);

  /* The account register is the system-administration store on the server, not
     the list shipped in the code: a screen that reads the shipped list shows
     accounts that were renamed, closed or added months ago. Only the role that
     manages accounts may read it, and the screen says so when it cannot. */
  type AccountRow = {
    username: string; name: string; role: string; dept: string;
    email: string; status: string; lastLogin: string | null; avatar: string;
  };
  const canManageAccounts = String(currentUser?.role || '').toLowerCase() === 'super admin';
  const [accountsReloadKey, setAccountsReloadKey] = useState(0);
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [accountsError, setAccountsError] = useState('');
  useEffect(() => {
    if (view !== 'users' || !canManageAccounts) return;
    let live = true;
    setAccounts(null);
    setAccountsError('');
    apiJson<{ users?: AccountRow[] }>('/api/admin/users')
      .then(d => { if (live) setAccounts(Array.isArray(d?.users) ? d.users : []); })
      .catch(() => { if (live) setAccountsError('The account register could not be read from the server.'); });
    return () => { live = false; };
  }, [view, canManageAccounts, accountsReloadKey]);

  /* The leave policy is a server record (erp_settings), not a label printed on
     this screen: HR administration edits it here and a new entitlement starts
     from it. `canEdit` is the server's answer, so the screen never offers a save
     the API would refuse. */
  const [leavePolicy, setLeavePolicy] = useState<LeavePolicy | null>(null);
  const [canEditPolicy, setCanEditPolicy] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const [policyReloadKey, setPolicyReloadKey] = useState(0);
  useEffect(() => {
    let live = true;
    setPolicyError('');
    apiJson<{ policy?: LeavePolicy; canEdit?: boolean }>('/api/hr/settings')
      .then(d => {
        if (!live) return;
        setLeavePolicy(d?.policy ?? null);
        setCanEditPolicy(d?.canEdit === true);
        if (!d?.policy) setPolicyError('The leave policy could not be read from the server.');
      })
      .catch(() => {
        if (!live) return;
        setLeavePolicy(null);
        setCanEditPolicy(false);
        setPolicyError('The leave policy could not be read from the server.');
      });
    return () => { live = false; };
  }, [policyReloadKey]);

  const canManagerSign = (empId: string) => isHRAdmin || (!!managedScope && managedScope.isManager && managedScope.teamEmpIds.includes(empId));

  const addActivity = useCallback((type: HRActivity['type'], desc: string, user: string, details: string) => {
    setActivities(prev => [{ id: `HA-${Date.now()}`, date: now(), type, description: desc, user, details }, ...prev]);
  }, []);

  /**
   * The ledger move a leave decision makes. `total` is the entitlement HR
   * grants, so an employee with no entitlement row is left alone here rather
   * than invented by the approval that should only consume their days.
   */
  /** HR administration sets the yearly entitlement; the ledger keeps used/pending. */
  const saveEntitlement = useCallback((empId: string, totals: Record<keyof EmpLeaveBalance, number>) => {
    const emp = hrEmployees.find(e => e.id === empId);
    setBalanceRows(prev => {
      const existing = prev.find(r => String(r.empId) === String(empId) && Number(r.year)===new Date().getFullYear());
      const buckets = {} as Record<keyof EmpLeaveBalance, LeaveBucket>;
      LEAVE_BUCKETS.forEach(k => {
        buckets[k] = { ...(existing ? normalizeBucket(existing[k]) : { total: 0, used: 0, pending: 0 }), total: totals[k] };
      });
      const row: LeaveBalanceRow = {
        id: existing?.id || `LB-${empId}-${new Date().getFullYear()}`,
        empId,
        empName: emp?.name || existing?.empName || '',
        dept: emp?.dept || existing?.dept || '',
        year: existing?.year || String(new Date().getFullYear()),
        ...buckets,
        updatedAt: now(),
      };
      return existing ? prev.map(r => (String(r.empId) === String(empId) ? row : r)) : [row, ...prev];
    });
  }, [hrEmployees, setBalanceRows]);

  /* The calendar screen and the dashboard agenda read one list: what the
     calendar edits is what HR analytics counts. */
  const calendarCalEvents = useMemo<CalEvent[]>(() => calendarEvents.map(e => ({
    id: e.id, date: e.date, title: e.title, type: e.type, description: e.details,
  })), [calendarEvents]);

  const applyCalendarEvents = useCallback((next: CalEvent[]) => {
    setCalendarEvents(prev => {
      const had = new Map(prev.map(e => [String(e.id), e]));
      return next.map(ev => ({
        id: ev.id,
        title: ev.title,
        date: ev.date,
        type: (ev.type || 'Meeting') as HRCalendarEvent['type'],
        // An event tied to an employee keeps its owner; one added straight from
        // the calendar is a shared HR event and belongs to no one person.
        empId: had.get(String(ev.id))?.empId ?? '',
        empName: had.get(String(ev.id))?.empName ?? '',
        details: ev.description ?? '',
      }));
    });
  }, [setCalendarEvents]);

  const activeCount = useMemo(() => hrEmployees.filter(e => e.status === 'Active').length, [hrEmployees]);
  const pendingLeaveCount = useMemo(() => leaveRequests.filter(r => r.status === 'Pending').length, [leaveRequests]);
  const pendingServiceCount = useMemo(() => serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved').length, [serviceRequests]);
  const todayAttendees = useMemo(() => attendance.filter(a => a.date === today()), [attendance]);
  const newJoiners = useMemo(() => hrEmployees.filter(e => e.join >= `${new Date().getFullYear()}-01-01`).length, [hrEmployees]);

  /* The dashboard shell surfaces a short list of real items that still need a
     decision. Each one opens the register where the existing role checks live,
     so nothing here bypasses an approval gate. */
  const dashboardPending: PendingItem[] = [
    ...leaveRequests.filter(r => r.status === 'Pending').slice(0, 2).map(r => ({
      id: `leave-${r.id}`,
      title: `${r.type} — ${r.empName}`,
      refNo: r.id,
      owner: r.empName,
      submitted: r.submittedDate,
      due: r.to,
      status: r.status,
      onClick: () => { setLeaveTab('requests'); setView('leave'); },
    })),
    ...serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved').slice(0, 2).map(r => ({
      id: `service-${r.id}`,
      title: `${r.type} — ${r.empName}`,
      refNo: r.id,
      owner: r.empName,
      submitted: r.submittedDate,
      status: r.status,
      onClick: () => { setServiceFilter('all'); setView('requests'); },
    })),
    ...hrRequests.filter(r => r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval').slice(0, 1).map(r => ({
      id: `request-${r.id}`,
      title: r.subject || r.type,
      refNo: r.reqNo,
      owner: r.empName,
      submitted: r.submittedDate,
      due: r.requiredDate,
      priority: r.priority,
      status: r.status,
      onClick: () => { setSelectedReq(r); setView('hr-requests'); },
    })),
  ];

  /* "Needs my action" on the HR dashboard: real waiting items, each opening the register
     where the existing approval checks live. */
  const hrActions: HrAction[] = [
    ...leaveRequests.filter(r => r.status === 'Pending').slice(0, 2).map(r => ({
      id: `leave-${r.id}`, title: `Leave · ${r.empName}`, detail: [`${r.days} ${Number(r.days) === 1 ? 'day' : 'days'}`, r.dept].filter(Boolean).join(' · '),
      tone: 'at' as const, button: 'Review', primary: true, onClick: () => { setLeaveTab('requests'); setView('leave'); },
    })),
    ...expiringVisas(empDocuments, today(), 7).slice(0, 1).map(d => ({
      id: `visa-${d.empId ?? ''}-${d.expiryDate}`, title: `Visa renewal · ${(d.employeeName || '').split(' ')[0] || 'Employee'}`,
      detail: d.expiryDate === today() ? 'Expires today' : `Expires ${d.expiryDate}`, tone: 'cr' as const, button: 'Renew', onClick: () => setView('documents'),
    })),
    ...dashboardPending.filter(p => !p.id.startsWith('leave-')).map(p => ({
      id: p.id, title: p.title.replace(' — ', ' · '), detail: [p.refNo, p.status].filter(Boolean).join(' · '), tone: '' as const, button: 'Open', onClick: () => p.onClick?.(),
    })),
  ];

  const dashboardQuickActions: DashboardAction[] = [
    { label: 'New Leave', icon: <Plus size={16} />, primary: true, tone: 'teal', onClick: () => { setEditId(null); setShowForm('leave'); } },
    { label: 'New HR Request', icon: <ClipboardList size={16} />, tone: 'orange', onClick: () => { setEditId(null); setShowForm('service'); } },
    { label: 'Record Attendance', icon: <UserCheck size={16} />, tone: 'green', onClick: () => { setEditId(null); setShowForm('attendance'); } },
    { label: 'Employee Register', icon: <Users size={16} />, tone: 'teal', onClick: () => setView('employees') },
    { label: 'HR Analytics', icon: <CalendarDays size={16} />, tone: 'ghost', onClick: () => setView('hr-dashboard') },
  ];

  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  /* Rows saved before the payroll table grew a dept column carry none. */
  const payrollDept = (p: MonthlyPayroll) => p.dept || hrEmployees.find(e => e.id === p.empId)?.dept || '';

  const hrStats = [
    { icon: <Users size={18}/>, val: hrEmployees.length, lbl: 'Total Employees', color: '#005172' },
    { icon: <UserCheck size={18}/>, val: activeCount, lbl: 'Active Employees', color: '#2E6B4F' },
    { icon: <CalendarDays size={18}/>, val: pendingLeaveCount, lbl: 'Pending Leave', color: '#C46A35' },
    { icon: <ClipboardList size={18}/>, val: pendingServiceCount, lbl: 'HR Requests Pending', color: '#0A3E56' },
    { icon: <Clock size={18}/>, val: todayPresent(attendance,today()), lbl: 'Today Present', color: '#006B97' },
  ];

  /* A change the workflow refused, or a server this device could not reach,
     must not read as a saved record. */
  const syncIssues = Array.from(new Set([
    attendanceSync, leaveSync, serviceSync, jobsSync,
    candidatesSync, payrollSync, performanceSync, docRequestSync,
    balanceSync, activitiesSync, calendarSync,
  ].map(msg => msg.trim()).filter(Boolean)));

  return (
    <div className="hr-white-tables hr-workspace" data-hr-view={view}>
      {view !== 'dashboard' && view !== 'employees' && view !== 'attendance' && view !== 'leave' && <ModuleHeader moduleId="hr" title={HR_VIEWS.find(v => v.id === view)?.label} />}
      {view==='hr-dashboard'&&<nav aria-label="Human Resources dashboard tabs" style={{display:'flex',gap:8,margin:'14px 0 20px'}}><Button variant={(view as string)==='dashboard'?'primary':'outline-premium'} size="sm" aria-current={(view as string)==='dashboard'?'page':undefined} onClick={()=>setView('dashboard')}>Human Resources</Button><Button variant={view==='hr-dashboard'?'primary':'outline-premium'} size="sm" aria-current={view==='hr-dashboard'?'page':undefined} onClick={()=>setView('hr-dashboard')}>HR Analytics</Button></nav>}
      {hireCandidate&&<HireCandidateForm candidateId={hireCandidate.id} name={hireCandidate.name} department={jobs.find(j=>j.id===hireCandidate.jobId)?.department||''} title={jobs.find(j=>j.id===hireCandidate.jobId)?.title||''} onClose={()=>setHireCandidate(null)} onSaved={()=>{window.location.reload()}}/>}

      <div style={{ flex: 1, minWidth: 0 }}>
        {syncIssues.length > 0 && (
          <div role="alert" className="card" style={{ borderLeft: '4px solid var(--fac-danger)', padding: '10px 12px', marginBottom: 12 }}>
            {syncIssues.map(msg => (
              <div key={msg} style={{ fontSize: 12, color: 'var(--fac-danger)', lineHeight: 1.5 }}>{msg}</div>
            ))}
          </div>
        )}

          

          {(view as string) === 'dashboard' && (
            <HrDashboard
              employees={hrEmployees} attendance={attendance} leaves={leaveRequests} serviceRequests={serviceRequests}
              jobs={jobs} documents={empDocuments} budgets={deptBudgets} actions={hrActions} today={today()}
              onOpen={target => {
                if (target === 'finance') { setActiveModule('finance' as Parameters<typeof setActiveModule>[0]); return; }
                if (target === 'leave') setLeaveTab('requests');
                if (target === 'requests') setServiceFilter('all');
                setView(target as View);
              }}
              onRefresh={() => { setAttendanceReloadKey(k => k + 1); void refreshLeaves?.(); void refreshService?.(); void refreshJobs?.(); void reloadEmpDocuments?.(); }}
            />
          )}

          {/* ─── EMPLOYEES ─── */}
          {employeeSyncError&&<p role="alert">{employeeSyncError}</p>}
          {view === 'employees' && (
            <EmployeesPage
              employees={hrEmployees}
              departments={DEPARTMENTS}
              documents={empDocuments}
              canEdit={isHRAdmin}
              initialDepartment={selectedDept || ''}
              onAdd={() => { setEditId(null); setShowForm('employee'); }}
              onEdit={employee => { setEditId(employee.id); setShowForm('employee'); }}
              onDocuments={employee => { setDocEmpFilter(employee.id); setView('documents'); }}
              onPrint={() => {
                printContent('Employee Directory', `<table><thead><tr><th>ID</th><th>Name</th><th>Dept</th><th>Role</th><th>Status</th><th>Email</th><th>Phone</th><th>Join Date</th></tr></thead>
                <tbody>${hrEmployees.map(e => `<tr><td>${e.id}</td><td>${e.name}</td><td>${e.dept}</td><td>${e.role}</td><td><span class="badge badge-${e.status === 'Active' ? 'green' : e.status === 'On Leave' ? 'gold' : 'gray'}">${e.status}</span></td><td>${e.email}</td><td>${e.phone}</td><td>${e.join}</td></tr>`).join('')}</tbody></table>`);
              }}
            />
          )}

          {/* ─── ATTENDANCE — enterprise Attendance Center (five views, one engine) ─── */}
          {view === 'attendance' && (
            <AttendancePage
              attendance={attendance}
              hrEmployees={hrEmployees}
              leaveRequests={leaveRequests}
              deptNames={DEPARTMENTS}
              isHRAdmin={isHRAdmin}
              currentUser={currentUser}
              onRecordsChanged={() => setAttendanceReloadKey(k => k + 1)}
              onAdd={() => { setEditId(null); setShowForm('attendance'); }}
            />
          )}

          {/* ─── LEAVE MANAGEMENT ─── */}
          {view === 'leave' && leaveDesignPreview && (
            <div>
              <button type="button" className="btn btn-secondary" style={{ marginBottom: 12 }} onClick={() => setLeaveDesignPreview(false)}>
                ← Back to live data
              </button>
              <HrProtoPage page="leave" />
            </div>
          )}
          {view === 'leave' && !leaveDesignPreview && (
            <>
              <div className="hr-compact-page-tools" aria-label="Leave management controls">
                <h2>Leave Management</h2>
                <div className="hr-compact-tabs">
                <Button size="sm" style={{ background: leaveTab === 'requests' ? 'var(--burnt-lt)' : 'transparent', color: leaveTab === 'requests' ? 'var(--burnt)' : 'var(--text-sub)' }} onClick={() => setLeaveTab('requests')}> Requests ({leaveRequests.length})</Button>
                <Button size="sm" style={{ background: leaveTab === 'balances' ? 'var(--burnt-lt)' : 'transparent', color: leaveTab === 'balances' ? 'var(--burnt)' : 'var(--text-sub)' }} onClick={() => setLeaveTab('balances')}> Leave Balances</Button>
                </div>
                <Button size="sm" variant="outline-premium" onClick={() => setLeaveDesignPreview(true)}>Design preview</Button>
                <Button variant="primary" onClick={() => { setEditId(null); setShowForm('leave'); }}>+ New Leave</Button>
              </div>

              {leaveTab === 'requests' && (
                <DataTable<LeaveRequest> title="Leave Requests" ariaLabel="Leave requests register" exportName="HR Leave Requests" exportSection="HR" ownDownloads defaultDense rows={leaveRequests} initialSort={{key:'from',dir:'desc'}} columns={[
                  {key:'id',label:'Reference',hidden:true},{key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'type',label:'Leave Type'},{key:'from',label:'From'},{key:'to',label:'To'},{key:'days',label:'Days',numeric:true},{key:'status',label:'Status',render:(_,r)=>statusBadge(r.status)},
                  {key:'reason',label:'Reason',hidden:true},{key:'manager',label:'Manager Approval',value:r=>r.managerApproval?`${r.managerApproval.by} · ${r.managerApproval.date}`:'Pending',hidden:true},{key:'hrReview',label:'HR Review',value:r=>r.hrReview?`${r.hrReview.by} · ${r.hrReview.date}`:'Pending',hidden:true},
                  {key:'actions',label:'Actions',sortable:false,render:(_,lr)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                            {lr.status === 'Pending' && canManagerSign(lr.empId) && (
                              <Button size="sm" variant="success" style={{ fontSize: 12 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                                  addActivity('Leave', `Manager approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id}`);
                                }}> Approve</Button>
                            )}
                            {lr.status === 'Manager Approved' && isHRAdmin && (
                              <Button size="sm" variant="success" style={{ fontSize: 12 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Approved', hrReview: { by: currentUser?.name || '', date: today() } } : x));
                                  addActivity('Leave', `Leave approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id} HR reviewed`);
                                }}> HR Review</Button>
                            )}
                            {lr.status === 'Pending' && canManagerSign(lr.empId) && (
                              <Button size="sm" variant="danger" style={{ fontSize: 12 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Rejected' } : x));
                                }}> Reject</Button>
                            )}
                  </div>},
                ]}/>
              )}

              {leaveTab === 'balances' && (() => {
                const recorded=hrEmployees.filter(emp=>leaveBalances[emp.id]);
                return <><div className="fin-filters"><p style={{margin:0,fontSize:12,color:'var(--text-sub)'}}>Entitlements are recorded for {recorded.length} of {hrEmployees.length} employees.</p>{isHRAdmin&&<><Button size="sm" variant="outline-premium" onClick={()=>setShowReconciliation(true)}>Review Leave Reconciliation</Button><Button variant="primary" onClick={()=>{setEditId(null);setShowForm('entitlement');}}>+ Set Entitlements</Button></>}</div>
                <DataTable<Employee> title="Leave Balances" ariaLabel="Leave entitlements register" exportName="HR Leave Balances" exportSection="HR" ownDownloads defaultDense rows={recorded} columns={[
                  {key:'name',label:'Employee'},{key:'dept',label:'Department'},
                  ...LEAVE_BUCKETS.flatMap(key=>[
                    {key:key+'Available',label:LEAVE_BUCKET_LABELS[key]+' Available',numeric:true,value:(r:Employee)=>{const b=leaveBalances[r.id][key];return b.total-b.used-b.pending;}},
                    {key:key+'Total',label:LEAVE_BUCKET_LABELS[key]+' Entitlement',numeric:true,hidden:true,value:(r:Employee)=>leaveBalances[r.id][key].total},
                    {key:key+'Used',label:LEAVE_BUCKET_LABELS[key]+' Used',numeric:true,hidden:true,value:(r:Employee)=>leaveBalances[r.id][key].used},
                    {key:key+'Pending',label:LEAVE_BUCKET_LABELS[key]+' Pending',numeric:true,hidden:true,value:(r:Employee)=>leaveBalances[r.id][key].pending},
                  ]),{key:'actions',label:'Actions',sortable:false,render:(_,emp)=>isHRAdmin?<Button size="sm" variant="outline-premium" onClick={()=>{setEditId(emp.id);setShowForm('entitlement');}}>Edit entitlements</Button>:null},
                ]} emptyMessage="No balance on record. Set entitlements before approving leave." footerNote="Available excludes approved usage and pending reservations. Columns includes entitlement, used and pending amounts."/></>;
              })()}
            </>
          )}

          {/* ─── HR REQUESTS ─── */}
          {view === 'requests' && (
            <>
              <div className="hr-compact-page-tools">
                <div className="section-label" style={{ margin: 0 }}> HR Service Requests ({serviceRequests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button size="sm" onClick={() => {
                    printContent('HR Service Requests', `<table><thead><tr><th>ID</th><th>Employee</th><th>Type</th><th>Status</th><th>Date</th></tr></thead>
                    <tbody>${serviceRequests.map(r => `<tr><td>${r.id}</td><td>${r.empName}</td><td>${r.type}</td><td><span class="badge badge-${r.status === 'Completed' ? 'green' : r.status === 'Rejected' ? 'red' : 'gold'}">${r.status}</span></td><td>${r.submittedDate}</td></tr>`).join('')}</tbody></table>`);
                  }}>Print</Button>
                  <Button variant="primary" onClick={() => { setEditId(null); setShowForm('service'); }}>+ New Request</Button>
                </div>
              </div>

              {/* Filter */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'Pending', 'Manager Approved', 'HR Processing', 'Completed', 'Rejected'].map(f => (
                  <Button key={f} size="sm"
                    style={{ background: serviceFilter === f ? 'var(--burnt-lt)' : 'transparent', color: serviceFilter === f ? 'var(--burnt)' : 'var(--text-sub)' }}
                    onClick={() => setServiceFilter(f)}>{f === 'all' ? 'All' : f}</Button>
                ))}
              </div>

              <DataTable<HRServiceRequest> title="Service Requests" ariaLabel="HR service requests register" exportName="HR Service Requests" exportSection="HR" ownDownloads defaultDense rows={serviceFilter==='all'?serviceRequests:serviceRequests.filter(r=>r.status===serviceFilter)} columns={[
                {key:'id',label:'Reference'}, {key:'empName',label:'Employee'}, {key:'dept',label:'Department'}, {key:'type',label:'Request Type'}, {key:'submittedDate',label:'Submitted'}, {key:'status',label:'Status',render:v=>statusBadge(String(v))}, {key:'details',label:'Details',hidden:true}, {key:'completedDate',label:'Completed',hidden:true},
                {key:'managerApproval',label:'Manager Approval',hidden:true,render:(_,sr)=>sr.managerApproval?`${sr.managerApproval.by} · ${sr.managerApproval.date}`:'—'}, {key:'hrApproval',label:'HR Approval',hidden:true,render:(_,sr)=>sr.hrApproval?`${sr.hrApproval.by} · ${sr.hrApproval.date}`:'—'},
                {key:'actions',label:'Actions',sortable:false,render:(_,sr)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>                        {sr.status === 'Pending' && canManagerSign(sr.empId) && sr.requiresManager && (
                          <>
                            <Button size="sm" variant="success" style={{ fontSize: 12 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                              addActivity('Request', `Manager approved: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> Manager</Button>
                            <Button size="sm" variant="danger" style={{ fontSize: 12 }} onClick={() => setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Rejected' } : x))}>Reject</Button>
                          </>
                        )}
                        {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && (
                          <>
                            <Button size="sm" variant="primary" style={{ fontSize: 12 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: sr.requiresManager ? 'Manager Approved' : 'HR Processing', hrApproval: sr.requiresManager ? null : { by: currentUser?.name || '', date: today() }, managerApproval: sr.requiresManager ? { by: '', date: '' } : null } : x));
                              addActivity('Request', `HR processing: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> HR Process</Button>
                            <Button size="sm" variant="success" style={{ fontSize: 12 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Completed', hrApproval: { by: currentUser?.name || '', date: today() }, completedDate: today() } : x));
                              addActivity('Document', `Request completed: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> Complete</Button>
                          </>
                        )}</div>},
              ]}/>

            </>
          )}

          {/* ─── RECRUITMENT ─── */}
          {view === 'recruitment' && (
            <>
              <div className="hr-compact-page-tools">
                <div className="section-label" style={{ margin: 0 }}> Recruitment</div>
                <div className="hr-compact-tabs">
                {['all', 'Open', 'Closed', 'On Hold'].map(f => (
                  <Button key={f} size="sm"
                    style={{ background: jobFilter === f ? 'var(--burnt-lt)' : 'transparent', color: jobFilter === f ? 'var(--burnt)' : 'var(--text-sub)' }}
                    onClick={() => setJobFilter(f)}>{f === 'all' ? 'All Jobs' : f}</Button>
                ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>

                  {isHRAdmin && <Button variant="primary" onClick={() => { setEditId(null); setShowForm('job'); }}>+ New Job</Button>}
                </div>
              </div>

<DataTable<JobPosting> title="Job Openings" ariaLabel="Job openings register" exportName="HR Job Openings" exportSection="HR" ownDownloads defaultDense rows={jobFilter==='all'?jobs:jobs.filter(j=>j.status===jobFilter)} columns={[
                {key:'title',label:'Job Title'},{key:'department',label:'Department'},{key:'type',label:'Employment Type'},{key:'openings',label:'Openings',numeric:true},{key:'status',label:'Status',render:(_,j)=>statusBadge(j.status)},{key:'postedDate',label:'Posted Date'},
                {key:'experience',label:'Experience',hidden:true},{key:'salaryRange',label:'Salary Range',hidden:true},{key:'description',label:'Description',hidden:true},{key:'skills',label:'Required Skills',hidden:true,value:j=>skillNames(j.requiredSkills).join(', ')},{key:'candidates',label:'Candidates',numeric:true,value:j=>candidates.filter(c=>c.jobId===j.id).length},
                {key:'actions',label:'Actions',sortable:false,render:(_,job)=>isHRAdmin?<div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Button size="sm" variant="outline-premium" onClick={()=>{setEditId(job.id);setShowForm('job');}}>Edit Job</Button><Button size="sm" variant="outline-premium" onClick={()=>{setEditId(job.id);setShowForm('candidate');}}>Add Candidate</Button></div>:null},
              ]}/>
              <div style={{marginTop:18}}><DataTable<Candidate> title="Candidates" ariaLabel="Candidates register" exportName="HR Candidates" exportSection="HR" ownDownloads defaultDense rows={candidates.filter(c=>jobFilter==='all'||jobs.some(j=>j.id===c.jobId&&j.status===jobFilter))} columns={[
                {key:'name',label:'Candidate'},{key:'job',label:'Job Title',value:c=>jobs.find(j=>j.id===c.jobId)?.title||c.jobId},{key:'email',label:'Email'},{key:'phone',label:'Phone',hidden:true},{key:'appliedDate',label:'Applied Date'},{key:'interviewDate',label:'Interview Date'},{key:'interviewStatus',label:'Stage',render:(_,c)=>statusBadge(c.interviewStatus)},{key:'rating',label:'Rating / 5',numeric:true},
                {key:'actions',label:'Actions',sortable:false,render:(_,c)=>isHRAdmin&&!['Hired','Rejected'].includes(c.interviewStatus)?<select aria-label={'Update candidate stage for '+c.name} className="form-select" style={{fontSize:12,minWidth:160}} value={c.interviewStatus} onChange={e=>{if(e.target.value==='Hired'){setHireCandidate(c);return;}setCandidates(prev=>prev.map(x=>x.id===c.id?{...x,interviewStatus:e.target.value as Candidate['interviewStatus']}:x));}}><option value="New">New</option><option value="Shortlisted">Shortlisted</option><option value="Interviewed">Interviewed</option><option value="Offer Made">Offer Made</option>{c.interviewStatus==='Offer Made'&&<option value="Hired">Hire & Start Onboarding</option>}<option value="Rejected">Rejected</option></select>:null},
              ]}/></div>
            </>
          )}

          {/* ─── PAYROLL ─── */}
          {view === 'payroll' && (
            <>
              <div className="hr-compact-page-tools">
                <div className="section-label" style={{ margin: 0 }}> Payroll Management</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select className="form-select" style={{ width: 80, fontSize: 12, padding: '4px 6px' }} value={payrollMonth} onChange={e => setPayrollMonth(Number(e.target.value))}>
                    {monthNames.map((m, i) => <option key={i} value={i}>{m}</option>)}
                  </select>
                  <select className="form-select" style={{ width: 70, fontSize: 12, padding: '4px 6px' }} value={payrollYear} onChange={e => setPayrollYear(Number(e.target.value))}>
                    {[2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <Button size="sm" onClick={() => {
                    const recs = payrolls.filter(p => Number(p.month) === payrollMonth + 1 && p.year === payrollYear);
                    printContent(`Payroll — ${monthNames[payrollMonth]} ${payrollYear}`, `<table><thead><tr><th>Employee</th><th>Basic</th><th>Allowances</th><th>Overtime</th><th>Bonus</th><th>Deductions</th><th>Net Pay</th><th>Status</th></tr></thead>
                    <tbody>${recs.map(p => `<tr><td>${p.empName}</td><td>${formatCurrency(p.basic)}</td><td>${formatCurrency(p.allowances)}</td><td>${formatCurrency(p.overtime)}</td><td>${formatCurrency(p.bonus)}</td><td>${formatCurrency(p.deductions)}</td><td><strong>${formatCurrency(p.netPay)}</strong></td><td><span class="badge badge-${p.status === 'Paid' ? 'green' : p.status === 'Processed' ? 'blue' : 'gray'}">${p.status}</span></td></tr>`).join('')}</tbody></table>
                    <div class="section"><h3>Summary</h3><p>Total Payroll: ${formatCurrency(recs.reduce((s, p) => s + p.netPay, 0))} · ${recs.length} employees</p></div>`);
                  }}>🖨</Button>
                  {isPayrollViewer && <Button variant="primary" onClick={() => setView('wps')}>Payroll Runs & Payments</Button>}
                  {isHRAdmin && <Button size="sm" variant="outline-premium" onClick={() => { setEditId(null); setShowForm('payroll'); }}>Add Manual Payroll</Button>}
                </div>
              </div>

              {/* Summary Cards */}
              {(() => {
                const monthRecs = payrolls.filter(p => Number(p.month) === payrollMonth + 1 && p.year === payrollYear);
                const totalPayroll = monthRecs.reduce((s, p) => s + p.netPay, 0);
                const totalBonus = monthRecs.reduce((s, p) => s + p.bonus, 0);
                const totalOvertime = monthRecs.reduce((s, p) => s + p.overtime, 0);
                const paid = monthRecs.filter(p => p.status === 'Paid').length;
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 16 }}>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid var(--fac-primary)' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: 'var(--fac-primary)' }}>{formatCurrency(totalPayroll)}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Total Payroll</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #2E6B4F' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#2E6B4F' }}>{monthRecs.length}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Employees</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A35' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#C46A35' }}>{formatCurrency(totalBonus)}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Total Bonus</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #0A3E56' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#0A3E56' }}>{paid}/{monthRecs.length}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Paid</div></div>
                  </div>
                );
              })()}

              {/* Payroll Records */}
              <DataTable<MonthlyPayroll> title="Monthly Payroll" ariaLabel="Monthly payroll register" exportName="HR Monthly Payroll" exportSection="HR" ownDownloads defaultDense rows={payrolls.filter(p=>Number(p.month)===payrollMonth+1&&p.year===payrollYear)} columns={[
                {key:'empName',label:'Employee'}, {key:'dept',label:'Department',render:(_,p)=>payrollDept(p)},
                ...(['basic','allowances','overtime','bonus','deductions','netPay'] as const).map(key=>({key,label:({basic:'Basic',allowances:'Allowances',overtime:'Overtime',bonus:'Bonus',deductions:'Deductions',netPay:'Net Pay'})[key],render:(v:unknown)=>formatCurrency(Number(v)||0)})),
                {key:'status',label:'Status',render:v=>statusBadge(String(v))}, {key:'paymentDate',label:'Payment Date',hidden:true}, {key:'actions',label:'Actions',sortable:false,render:(_,p)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>                        <Button size="sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => {
                          printContent('Salary Slip', `<div style="border:2px solid #005172;padding:24px;max-width:600px;margin:0 auto;">
                            <h1 style="text-align:center;font-size:18px;border-bottom:2px solid #005172;padding-bottom:10px">Fujairah Adventures Centre</h1>
                            <h2 style="text-align:center;font-size:14px;margin:10px 0">Salary Slip — ${monthNames[p.month - 1]} ${p.year}</h2>
                            <table style="margin:16px 0"><tr><td style="font-weight:700">Employee:</td><td>${p.empName}</td><td style="font-weight:700">Department:</td><td>${payrollDept(p)}</td></tr></table>
                            <table style="margin:16px 0">
                              <tr><th style="background:#f1f5f9;color:#333;padding:6px 10px;border-bottom:2px solid #005172">Component</th><th style="background:#f1f5f9;color:#333;padding:6px 10px;border-bottom:2px solid #005172">Amount</th></tr>
                              <tr><td>Basic Salary</td><td style="text-align:right">${formatCurrency(p.basic)}</td></tr>
                              <tr><td>Allowances</td><td style="text-align:right">${formatCurrency(p.allowances)}</td></tr>
                              <tr><td>Overtime</td><td style="text-align:right">${formatCurrency(p.overtime)}</td></tr>
                              <tr><td>Bonus</td><td style="text-align:right">${formatCurrency(p.bonus)}</td></tr>
                              <tr><td style="color:#A32A22">Deductions</td><td style="text-align:right;color:#A32A22">-${formatCurrency(p.deductions)}</td></tr>
                              <tr style="border-top:2px solid #005172"><td style="font-weight:700;font-size:14px">Net Pay</td><td style="text-align:right;font-weight:700;font-size:14px;color:#005172">${formatCurrency(p.netPay)}</td></tr>
                            </table>
                            <p style="font-size:11px;color:#888;text-align:center;margin-top:16px">Payment Date: ${p.paymentDate || 'Pending'} · Status: ${p.status}</p>
                          </div>`);
                        }}> Slip</Button>
                        {isHRAdmin&&!p.id.startsWith('WPS:')&&p.status==='Draft'&&<Button size="sm" variant="outline-premium" onClick={async()=>{try{await apiJson('/api/payroll',{method:'POST',body:JSON.stringify({action:'prepare-manual',data:{id:p.id}})});window.dispatchEvent(new Event('hr-records-changed'));setView('wps');}catch(e){alert(e instanceof Error?e.message:'Could not prepare payroll run.')}}}>Prepare Payroll Run</Button>}
                        {p.id.startsWith('WPS:')&&isPayrollViewer&&<Button size="sm" variant="outline-premium" onClick={()=>setView('wps')}>Open Payroll Run</Button>}</div>},
              ]}/>

            </>
          )}

          {/* ─── PERFORMANCE ─── */}
          {view === 'performance' && (
            <>
              <div className="hr-compact-page-tools">
                <div className="section-label" style={{ margin: 0 }}> Performance Management (KPI & Reviews)</div>
                <div style={{ display: 'flex', gap: 8 }}>

                  {isHRAdmin && <Button variant="primary" onClick={() => { setEditId(null); setShowForm('performance'); }}>+ New Review</Button>}
                </div>
              </div>

              {/* Rating Distribution */}
              {(() => {
                const exc = performances.filter(p => p.rating === 'Excellent').length;
                const good = performances.filter(p => p.rating === 'Good').length;
                const avg = performances.filter(p => p.rating === 'Average').length;
                const ni = performances.filter(p => p.rating === 'Needs Improvement').length;
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 16 }}>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #2E6B4F' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#2E6B4F' }}>{exc}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Excellent</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid var(--fac-primary)' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: 'var(--fac-primary)' }}>{good}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Good</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A35' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#C46A35' }}>{avg}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Average</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid var(--fac-danger)' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: 'var(--fac-danger)' }}>{ni}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Needs Improv.</div></div>
                  </div>
                );
              })()}

              <DataTable<PerformanceReview> title="Performance Reviews" ariaLabel="Performance reviews register" exportName="HR Performance Reviews" exportSection="HR" ownDownloads defaultDense rows={performances} initialSort={{key:'reviewDate',dir:'desc'}} columns={[
                {key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'period',label:'Review Period',value:pr=>`${pr.year}-${String(pr.month).padStart(2,'0')}`,render:(_,pr)=>`${monthNames[pr.month-1]} ${pr.year}`},{key:'kpiScore',label:'Score %',numeric:true,render:(_,pr)=><strong>{pr.kpiScore}%</strong>},{key:'rating',label:'Rating',render:(_,pr)=>statusBadge(pr.rating)},{key:'targetsAchieved',label:'Achieved',numeric:true},{key:'targetsTotal',label:'Targets',numeric:true},{key:'reviewedBy',label:'Reviewed By'},{key:'reviewDate',label:'Review Date'},{key:'managerFeedback',label:'Feedback',hidden:true},{key:'description',label:'Notes',hidden:true},{key:'actions',label:'Actions',sortable:false,render:(_,pr)=>isHRAdmin?<Button size="sm" variant="outline-premium" onClick={()=>{setEditId(pr.id);setShowForm('performance');}}>Edit Review</Button>:null},
              ]}/>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <CalendarView
              moduleName="HR"
              lsKey={LS.CALENDAR}
              events={calendarCalEvents}
              onEventsChange={applyCalendarEvents}
              eventTypes={[
                { type: 'Leave', color: '#A85622', icon: '' },
                { type: 'Review', color: '#0A3E56', icon: '' },
                { type: 'Training', color: '#006B97', icon: '' },
                { type: 'Meeting', color: '#005172', icon: '' },
              ]}
            />
          )}

          {view === 'users' && (
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">All System Users</div>
                  <div className="panel-sub">
                    {canManageAccounts
                      ? (accounts ? `${accounts.length} accounts in the directory` : (accountsError || 'Reading the account directory…'))
                      : 'Managed by system administration'}
                  </div>
                </div>
                {canManageAccounts && accountsError && (
                  <Button size="sm" variant="outline-premium" onClick={() => setAccountsReloadKey(k => k + 1)}> Retry</Button>
                )}
              </div>
              {!canManageAccounts ? (
                <div style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-sub)' }}>
                  Accounts — who can sign in, with which role and reporting line — are managed by system administration.
                  Staff records, including department and designation, are held in the{' '}
                  <Button size="sm" variant="ghost" onClick={() => setView('employees')}>Employee register</Button>.
                </div>
              ) : accountsError ? (
                <div style={{ padding: '14px 16px', fontSize: 12, color: 'var(--fac-danger)' }}>{accountsError}</div>
              ) : accounts === null ? (
                <div style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-sub)' }}>Reading the account directory…</div>
              ) : (
                <DataTable<AccountRow> title="System User Directory" ariaLabel="System user directory register" rowKey="username" rows={accounts} columns={[{key:'name',label:'User'},{key:'username',label:'Username'},{key:'role',label:'Role'},{key:'dept',label:'Department'},{key:'email',label:'Email'},{key:'status',label:'Status',render:(_,u)=>statusBadge(u.status||'Active')}]}/>

              )}
            </div>
          )}

          {view === 'hr-requests' && (() => {
            const myReqs = hrRequests.filter(r => r.empId === currentUser?.username);
            const filteredReqs = (reqTab === 'my-requests' ? myReqs : hrRequests).filter(r => (!reqStatusFilter || r.status === reqStatusFilter) && (!reqTypeFilter || r.type === reqTypeFilter) && (!reqDateFrom || r.submittedDate >= reqDateFrom) && (!reqDateTo || r.submittedDate <= reqDateTo) && (!reqFilter || r.subject.toLowerCase().includes(reqFilter.toLowerCase()) || r.reqNo.toLowerCase().includes(reqFilter.toLowerCase())));
            const reqStats = { total: myReqs.length, pending: myReqs.filter(r => r.status === 'Draft' || r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval').length, approved: myReqs.filter(r => r.status === 'Approved' || r.status === 'In Progress').length, rejected: myReqs.filter(r => r.status === 'Rejected').length, completed: myReqs.filter(r => r.status === 'Completed' || r.status === 'Closed').length };
            const nextReqNo = () => `HR-${String(hrRequests.reduce((m, r) => Math.max(m, parseInt(r.reqNo?.replace('HR-', '') || '0', 10) || 0, 0), 0) + 1).padStart(4, '0')}`;
            const submitReq = () => { if (!fReq.type || !fReq.subject) return; const emp = hrEmployees.find(e => e.email === currentUser?.email) || hrEmployees[0]; setHrRequests(prev => [{ id: `HRREQ-${Date.now()}`, reqNo: nextReqNo(), empId: currentUser?.username || '', empName: currentUser?.name || '', dept: emp?.dept || '', designation: emp?.role || '', type: fReq.type as HRReqType, subject: fReq.subject, description: fReq.description, priority: fReq.priority, requiredDate: fReq.requiredDate, attachments: fReq.files.map(f => ({ name: f.name, size: f.size, type: f.type, data: f.data || '' })), remarks: fReq.remarks, status: 'Submitted', rejectionReason: '', hrReview: null, managerApproval: null, submittedBy: currentUser?.name || '', submittedDate: today(), completedDate: '', comments: [] }, ...prev]); setFReq({ type: '', subject: '', description: '', priority: 'Normal', requiredDate: '', remarks: '', files: [] }); setReqTab('my-requests'); };
            return (<div className="panel">
              <div className="panel-head">
                <div><div className="panel-title">HR Request Management</div><div className="panel-sub">{hrRequests.length} total requests</div></div>
                <Button variant="primary" onClick={() => setReqTab('new-request')}>+ New Request</Button>
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                <Button variant={reqTab === 'my-requests' ? 'primary' : 'secondary'} size="sm" onClick={() => setReqTab('my-requests')}>My Requests</Button>
                <Button variant={reqTab === 'all-requests' ? 'primary' : 'secondary'} size="sm" onClick={() => setReqTab('all-requests')}>All Requests {isHRAdmin ? `(${hrRequests.length})` : ''}</Button>
              </div>

              {reqTab === 'new-request' && (<div className="form-window" style={{ maxWidth: 640, margin: '0 auto', position: 'relative', boxShadow: 'none', border: '1px solid var(--border)' }}>
                <div className="form-head"><div className="form-title">New HR Request</div></div>
                <div className="form-body">
                  <div className="form-row"><div className="form-group"><label className="form-label">Request Type *</label>
                    <select className="form-select" value={fReq.type} onChange={e => setFReq(f => ({ ...f, type: e.target.value as HRReqType }))}><option value=''>Select type...</option>
                      {HR_REQ_TYPES.map(t => <option key={t.id} value={t.label}>{t.label}</option>)}</select></div>
                    <div className="form-group"><label className="form-label">Priority</label>
                      <select className="form-select" value={fReq.priority} onChange={e => setFReq(f => ({ ...f, priority: e.target.value as HRReqPriority }))}>
                        <option value='Low'>Low</option><option value='Normal'>Normal</option><option value='High'>High</option><option value='Urgent'>Urgent</option></select></div>
                  </div>
                  <div className="form-group"><label className="form-label">Subject *</label><input className="form-input" value={fReq.subject} onChange={e => setFReq(f => ({ ...f, subject: e.target.value }))} placeholder="Brief subject line" /></div>
                  <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={3} value={fReq.description} onChange={e => setFReq(f => ({ ...f, description: e.target.value }))} placeholder="Describe your request in detail" /></div>
                  <div className="form-row"><div className="form-group"><label className="form-label">Required Date</label><input className="form-input" type="date" value={fReq.requiredDate} onChange={e => setFReq(f => ({ ...f, requiredDate: e.target.value }))} /></div>
                    <div className="form-group"><label className="form-label">Remarks</label><input className="form-input" value={fReq.remarks} onChange={e => setFReq(f => ({ ...f, remarks: e.target.value }))} placeholder="Additional remarks" /></div>
                  </div>
                  <div className="form-group"><label className="form-label">Attachment (PDF, Image, DOCX)</label>
                    <FileUpload files={fReq.files} setFiles={(fn) => setFReq(s => ({...s, files: typeof fn === 'function' ? fn(s.files) : fn}))} color="#A85622"/></div>
                  <div className="form-actions"><Button variant="secondary" onClick={() => setReqTab('my-requests')}>Cancel</Button><Button variant="primary" onClick={submitReq} disabled={!fReq.type || !fReq.subject}>Submit Request</Button></div>
                </div>
              </div>)}

              {reqTab !== 'new-request' && (<>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
                  <input className="form-input" style={{ width: 180, fontSize: 12, padding: '4px 8px' }} placeholder="Search requests..." value={reqFilter} onChange={e => setReqFilter(e.target.value)} />
                  <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={reqTypeFilter} onChange={e => setReqTypeFilter(e.target.value)}><option value=''>All Types</option>{HR_REQ_TYPES.map(t => <option key={t.id} value={t.label}>{t.label}</option>)}</select>
                  <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={reqStatusFilter} onChange={e => setReqStatusFilter(e.target.value)}><option value=''>All Status</option><option>Draft</option><option>Submitted</option><option>HR Review</option><option>Manager Approval</option><option>Approved</option><option>In Progress</option><option>Completed</option><option>Closed</option><option>Rejected</option></select>
                  <input className="form-input" type="date" style={{ width: 130, fontSize: 12, padding: '4px 6px' }} value={reqDateFrom} onChange={e => setReqDateFrom(e.target.value)} placeholder="From" />
                  <input className="form-input" type="date" style={{ width: 130, fontSize: 12, padding: '4px 6px' }} value={reqDateTo} onChange={e => setReqDateTo(e.target.value)} placeholder="To" />
                  <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filteredReqs.length} requests</span>
                </div>

                {reqTab === 'my-requests' && (<DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 8, marginBottom: 14 }}>
                  <DashboardMetric className='kpi-card k1' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.total}</div><div data-metric-label className='kpi-label'>Total</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k2' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.pending}</div><div data-metric-label className='kpi-label'>Pending</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k3' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.approved}</div><div data-metric-label className='kpi-label'>Approved</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k4' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.rejected}</div><div data-metric-label className='kpi-label'>Rejected</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k5' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.completed}</div><div data-metric-label className='kpi-label'>Completed</div></DashboardMetric>
                </DashboardMetricGrid>)}

                <DataTable<HRDocRequest> title="Document Requests" ariaLabel="HR document requests register" rows={filteredReqs} columns={[{key:'reqNo',label:'Request No'},{key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'type',label:'Type'},{key:'subject',label:'Subject'},{key:'priority',label:'Priority'},{key:'submittedDate',label:'Submitted Date'},{key:'status',label:'Status',render:v=>statusBadge(String(v))},{key:'requiredDate',label:'Required Date',hidden:true},{key:'completedDate',label:'Completed',hidden:true},{key:'description',label:'Description',hidden:true},{key:'remarks',label:'Remarks',hidden:true},{key:'rejectionReason',label:'Rejection Reason',hidden:true},{key:'actions',label:'Actions',sortable:false,render:(_,r)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>                        <Button size="sm" variant="primary" style={{ fontSize: 12, padding: '2px 6px' }} onClick={e => { e.stopPropagation(); setSelectedReq(selectedReq?.id === r.id ? null : r); }}>Open Request</Button>
                        {isHRAdmin && (r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval') && <>
                          <Button size="sm" variant="success" style={{ fontSize: 12, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: r.status === 'Submitted' ? 'HR Review' as HRReqStatus : r.status === 'HR Review' ? 'Approved' as HRReqStatus : 'Approved' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Reviewed' } } : x)); }}>Review / Approve</Button>
                          <Button size="sm" variant="danger" style={{ fontSize: 12, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason, hrReview: { by: currentUser?.name || '', date: today(), comment: reason } } : x)); }}>Reject</Button>
                        </>}</div>}]}/>

                {filteredReqs.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No requests found</div>}
              </>)}

              {selectedReq && (() => { const r = selectedReq; return (
                <div className="modal-overlay hr-clean-dialog" onClick={() => setSelectedReq(null)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, padding: 0, borderRadius: 14, maxHeight: '80vh', overflow: 'auto' }}>
                  <div style={{ background: '#2C3E50', color: '#fff', padding: '14px 18px', borderRadius: '12px 12px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{r.reqNo} - {r.type}</div>
                    <button onClick={() => setSelectedReq(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: '#fff' }}>✕ Close</button>
                  </div>
                  <div style={{ padding: 16 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '5px 14px', fontSize: 12, marginBottom: 14 }}>
                      <span style={{ color: '#8C9A9E' }}>Employee:</span><span style={{ fontWeight: 600 }}>{r.empName}</span>
                      <span style={{ color: '#8C9A9E' }}>Department:</span><span>{r.dept}</span>
                      <span style={{ color: '#8C9A9E' }}>Designation:</span><span>{r.designation}</span>
                      <span style={{ color: '#8C9A9E' }}>Subject:</span><span>{r.subject}</span>
                      <span style={{ color: '#8C9A9E' }}>Priority:</span><span><span className={`badge ${r.priority === 'Urgent' ? 'badge-red' : r.priority === 'High' ? 'badge-gold' : r.priority === 'Normal' ? 'badge-blue' : 'badge-gray'}`} style={{ fontSize: 12 }}>{r.priority}</span></span>
                      <span style={{ color: '#8C9A9E' }}>Status:</span><span><span className={`badge ${r.status === 'Approved' || r.status === 'Completed' || r.status === 'Closed' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 12 }}>{r.status}</span></span>
                      <span style={{ color: '#8C9A9E' }}>Submitted:</span><span>{r.submittedDate}</span>
                      {r.completedDate && <><span style={{ color: '#8C9A9E' }}>Completed:</span><span>{r.completedDate}</span></>}
                    </div>
                    {r.description && <div style={{ marginBottom: 10, padding: 10, background: '#F8F6F3', borderRadius: 10, fontSize: 12 }}><strong>Description:</strong><p style={{ margin: '4px 0 0', color: 'var(--text-sub)' }}>{r.description}</p></div>}
                    {r.remarks && <div style={{ marginBottom: 10, fontSize: 12 }}><strong>Remarks:</strong> {r.remarks}</div>}
                    {r.rejectionReason && <div style={{ marginBottom: 10, padding: 8, background: '#FEF2F2', borderRadius: 10, border: '1px solid #FCA5A5', fontSize: 12 }}><strong style={{ color: 'var(--fac-danger)' }}>Rejection Reason:</strong> {r.rejectionReason}</div>}
                    {r.hrReview && <div style={{ marginBottom: 10, padding: 8, background: '#F0FDF4', borderRadius: 10, border: '1px solid #BBF7D0', fontSize: 12 }}><strong>HR Review:</strong> {r.hrReview.comment} — <em>{r.hrReview.by}, {r.hrReview.date}</em></div>}
                    {r.managerApproval && <div style={{ marginBottom: 10, padding: 8, background: '#EFF6FF', borderRadius: 10, border: '1px solid #BFDBFE', fontSize: 12 }}><strong>Manager Approval:</strong> {r.managerApproval.comment} — <em>{r.managerApproval.by}, {r.managerApproval.date}</em></div>}
                    {r.comments.length > 0 && <div style={{ marginBottom: 10 }}><strong style={{ fontSize: 12 }}>Comments</strong>{r.comments.map((c, i) => <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}><strong>{c.by}</strong> <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>({c.date})</span><p style={{ margin: '2px 0 0' }}>{c.text}</p></div>)}</div>}
                    {isHRAdmin && <div style={{ display: 'flex', gap: 6, marginTop: 12 }}><input className="form-input" style={{ flex: 1, fontSize: 12, padding: '6px 8px' }} placeholder="Add comment..." value={reqComment} onChange={e => setReqComment(e.target.value)} />
                      <Button size="sm" variant="primary" onClick={() => { if (reqComment.trim()) { setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, comments: [...x.comments, { by: currentUser?.name || '', date: today(), text: reqComment }] } : x)); setReqComment(''); } }}>Send</Button></div>}
                    {r.attachments.length > 0 && <div style={{ marginTop: 10 }}><strong style={{ fontSize: 12 }}>Attachments</strong>{r.attachments.map((a, i) => <div key={i} style={{ fontSize: 12, padding: '4px 0', color: 'var(--fac-primary)' }}>📎 {a.name} ({(a.size / 1024).toFixed(1)} KB)</div>)}</div>}
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 14 }}>
                      {isHRAdmin && r.status === 'Submitted' && <Button size="sm" variant="primary" onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'HR Review' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Under review' } } : x))}>Move to HR Review</Button>}
                      {isHRAdmin && r.status === 'HR Review' && <Button size="sm" variant="success" onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved' as HRReqStatus } : x))}>Approve</Button>}
                      {isHRAdmin && r.status === 'Approved' && <Button size="sm" variant="dark" onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'In Progress' as HRReqStatus } : x))}>Start Processing</Button>}
                      {isHRAdmin && r.status === 'In Progress' && <Button size="sm" variant="success" onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Completed' as HRReqStatus, completedDate: today() } : x))}>Mark Completed</Button>}
                      {isHRAdmin && r.status === 'Completed' && <Button size="sm" variant="dark" onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Closed' as HRReqStatus } : x))}>Close Request</Button>}
                      {isHRAdmin && r.status !== 'Rejected' && r.status !== 'Closed' && <Button size="sm" variant="danger" onClick={() => { const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason } : x)); }}>Reject</Button>}
                    </div>
                  </div>
                </div></div>)})()}
            </div>);
          })()}

          {view === 'hr-dashboard' && (() => {
            const pendingReqs = hrRequests.filter(r => r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval');
            const completedReqs = hrRequests.filter(r => r.status === 'Completed' || r.status === 'Closed');
            const avgTime = completedReqs.length > 0 ? Math.round(completedReqs.reduce((s, r) => s + (r.completedDate && r.submittedDate ? (new Date(r.completedDate).getTime() - new Date(r.submittedDate).getTime()) / 86400000 : 0), 0) / completedReqs.length) : 0;
            const approvedToday = approvedOn(hrRequests,today());
            const deptStats = [...new Set(hrRequests.map(r => r.dept))].map(d => ({ dept: d, count: hrRequests.filter(r => r.dept === d).length }));
            const typeStats = [...new Set(hrRequests.map(r => r.type))].map(t => ({ type: t, count: hrRequests.filter(r => r.type === t).length })).sort((a, b) => b.count - a.count);
            const monthlyReqs = Array.from({ length: 12 }, (_, i) => { const m = (i + 1).toString().padStart(2, '0'); return { month: m, count: hrRequests.filter(r => r.submittedDate.slice(0,4) === String(new Date().getFullYear()) && r.submittedDate.slice(5, 7) === m).length }; });
            const expiringDocs = empDocuments.filter(d => d.status === 'Expiring Soon' || d.status === 'Expired');
            const missingDocs = hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id));
            return (<div>
              <HrAnalyticsDashboard employees={hrEmployees} attendance={attendance} leaves={leaveRequests} serviceRequests={serviceRequests} documentRequests={hrRequests} jobs={jobs} candidates={candidates} performances={performances} payroll={isPayrollViewer ? payrolls : []} calendar={calendarEvents} canReview={isHRAdmin} canViewPayroll={isPayrollViewer} onNavigate={setView} onDepartment={department=>{setSelectedDept(department);setView('employees')}} onReview={(kind,id)=>{if(kind==='leave'){setLeaveTab('requests');setView('leave')}else if(kind==='service'){setServiceFilter('all');setView('requests')}else{setSelectedReq(hrRequests.find(r=>r.id===id)||null);setView('hr-requests')}}}/>

              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 16 }}>
                <DashboardMetric className='kpi-card k1' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{pendingReqs.length}</div><div data-metric-label className='kpi-label'>Pending Requests</div></DashboardMetric>
                <DashboardMetric className='kpi-card k2' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{approvedToday}</div><div data-metric-label className='kpi-label'>Approved Today</div></DashboardMetric>
                <DashboardMetric className='kpi-card k3' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{hrRequests.filter(r => r.status === 'Rejected').length}</div><div data-metric-label className='kpi-label'>Rejected</div></DashboardMetric>
                <DashboardMetric className='kpi-card k4' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{completedReqs.length}</div><div data-metric-label className='kpi-label'>Completed</div></DashboardMetric>
                <DashboardMetric className='kpi-card k5' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{avgTime}d</div><div data-metric-label className='kpi-label'>Avg Processing</div></DashboardMetric>
                <DashboardMetric className='kpi-card k6' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{expiringDocs.length}</div><div data-metric-label className='kpi-label'>Expiring Docs</div></DashboardMetric>
              </DashboardMetricGrid>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-danger)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Document Compliance</div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}><span>Document Compliance Rate</span><span style={{ fontWeight: 700 }}>{hrEmployees.length > 0 ? Math.round(((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100) : 0}%</span></div>
                    <div style={{ height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', background: hrEmployees.length > 0 && missingDocs.length < hrEmployees.length / 2 ? '#2E6B4F' : '#A32A22', borderRadius: 6, width: `${hrEmployees.length > 0 ? ((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100 : 0}%` }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginTop: 8, marginBottom: 6 }}>Expiry Alerts</div>
                  <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr style={{ background: 'var(--table-head)', borderBottom: '1px solid var(--card-border)' }}><th style={{ padding: '4px 6px', textAlign: 'left' }}>Document</th><th style={{ padding: '4px 6px', textAlign: 'center' }}>Status</th><th style={{ padding: '4px 6px', textAlign: 'center' }}>Expiry</th></tr></thead>
                    <tbody>{expiringDocs.slice(0, 8).map(d => (
                      <tr key={d.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '4px 6px', fontWeight: 600 }}>{d.name}</td>
                        <td style={{ padding: '4px 6px', textAlign: 'center' }}><span className={`badge ${d.status === 'Expired' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 12 }}>{d.status}</span></td>
                        <td style={{ padding: '4px 6px', textAlign: 'center' }}>{d.expiryDate}</td>
                      </tr>
                    ))}</tbody></table></div>
                  {expiringDocs.length === 0 && <div style={{ textAlign: 'center', padding: 12, color: 'var(--text-sub)', fontSize: 12 }}>No expiry alerts in the accessible document register</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Expiry Monitoring</div>
                  {[
                    { label: 'Employees with Expiring Visas', count: empDocuments.filter(d => d.category === 'Identity Documents' && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#A32A22' },
                    { label: 'Expiring Emirates IDs', count: empDocuments.filter(d => d.name.toLowerCase().includes('emirates') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#C46A35' },
                    { label: 'Expiring Passports', count: empDocuments.filter(d => d.name.toLowerCase().includes('passport') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#A85622' },
                    { label: 'Expiring Labour Cards', count: empDocuments.filter(d => d.name.toLowerCase().includes('labour') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#0A3E56' },
                    { label: 'Missing Documents', count: missingDocs.length, color: '#13262D' },
                    { label: 'Expired Documents', count: empDocuments.filter(d => d.status === 'Expired').length, color: '#A32A22' },
                  ].map((s, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: i < 5 ? '1px dashed var(--border)' : 'none' }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: 12 }}>{s.label}</span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: s.color }}>{s.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>);
          })()}

          {view === 'exec-dashboard' && (() => {
            const activeEmployees = hrEmployees.filter(e => e.status === 'Active');
            const activeVisas = new Set(empDocuments.filter(d => /visa/i.test(d.name + ' ' + d.category) && d.status !== 'Expired' && d.status !== 'Replaced' && d.status !== 'Deleted').map(d=>d.empId)).size;
            const hrOpenReqs = hrRequests.filter(r => r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected');
            const hrCompletedReqs = hrRequests.filter(r => r.status === 'Completed' || r.status === 'Closed');
            const avgResTime = hrCompletedReqs.length > 0 ? Math.round(hrCompletedReqs.reduce((s, r) => s + (r.completedDate && r.submittedDate ? (new Date(r.completedDate).getTime() - new Date(r.submittedDate).getTime()) / 86400000 : 0), 0) / hrCompletedReqs.length) : 0;
            const deptHrStats = [...new Set(hrRequests.map(r => r.dept))].map(d => ({ dept: d, total: hrRequests.filter(r => r.dept === d).length, pending: hrRequests.filter(r => r.dept === d && r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected').length }));
            const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const monthlyTrend = Array.from({ length: 12 }, (_, i) => { const m = (i + 1).toString().padStart(2, '0'); return { month: monthNames[i], count: hrRequests.filter(r => r.submittedDate.slice(0,4) === String(new Date().getFullYear()) && r.submittedDate.slice(5, 7) === m).length }; });
            const maxMonth = Math.max(...monthlyTrend.map(x => x.count), 1);
            const expiringSoon = empDocuments.filter(d => d.status === 'Expiring Soon' || d.status === 'Expired');
            const complianceRate = hrEmployees.length > 0 ? Math.round(((hrEmployees.length - hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id)).length) / hrEmployees.length) * 100) : 0;
            return (<div>
              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 16 }}>
                <DashboardMetric className='kpi-card k1' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{activeEmployees.length}</div><div data-metric-label className='kpi-label'>Total Employees</div></DashboardMetric>
                <DashboardMetric className='kpi-card k2' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{activeVisas}</div><div data-metric-label className='kpi-label'>Active Visas</div></DashboardMetric>
                <DashboardMetric className='kpi-card k3' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{expiringVisas(empDocuments,today()).length}</div><div data-metric-label className='kpi-label'>Visas Expiring Soon</div></DashboardMetric>
                <DashboardMetric className='kpi-card k4' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{empDocuments.filter(d => d.name.toLowerCase().includes('emirates') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length}</div><div data-metric-label className='kpi-label'>Emirates IDs Expiring</div></DashboardMetric>
              </DashboardMetricGrid>
              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 16 }}>
                <DashboardMetric className='kpi-card k5' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{empDocuments.filter(d => d.name.toLowerCase().includes('passport') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length}</div><div data-metric-label className='kpi-label'>Passports Expiring</div></DashboardMetric>
                <DashboardMetric className='kpi-card k6' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{hrOpenReqs.length}</div><div data-metric-label className='kpi-label'>Open HR Requests</div></DashboardMetric>
                <DashboardMetric className='kpi-card k1' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{hrCompletedReqs.length}</div><div data-metric-label className='kpi-label'>Completed Requests</div></DashboardMetric>
                <DashboardMetric className='kpi-card k2' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{avgResTime}d</div><div data-metric-label className='kpi-label'>Avg Resolution Time</div></DashboardMetric>
              </DashboardMetricGrid>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Department-wise HR Requests</div>
                  {deptHrStats.slice(0, 10).map(d => { const max = Math.max(...deptHrStats.map(x => x.total), 1); return (<div key={d.dept} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 12 }}><span style={{ minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.dept}</span><div style={{ flex: 1, height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden', display: 'flex' }}><div style={{ height: '100%', background: 'var(--fac-primary)', width: `${(d.total / max) * 100}%` }} /></div><span style={{ fontWeight: 700, minWidth: 16, textAlign: 'right', fontSize: 12 }}>{d.total}</span></div>); })}
                  {deptHrStats.length === 0 && <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-sub)', fontSize: 12 }}>No data</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#2E6B4F', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Monthly HR Trends</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 90, padding: '4px 0' }}>
                    {monthlyTrend.map((m, i) => (<div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', background: 'linear-gradient(to top, #2E6B4F, #2D8A5E)', height: Math.max(3, (m.count / maxMonth) * 80), borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                      <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{m.month.slice(0, 3)}</span>
                    </div>))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Employee Document Compliance</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ position: 'relative', width: 80, height: 80 }}>
                      <svg viewBox="0 0 36 36" style={{ width: 80, height: 80 }}>
                        <path d="M18 2a16 16 0 1 1 0 32 16 16 0 0 1 0-32" fill="none" stroke="#DAD7CB" strokeWidth="3" />
                        <path d="M18 2a16 16 0 0 1 16 16" fill="none" stroke={complianceRate >= 80 ? '#2E6B4F' : complianceRate >= 50 ? '#C46A35' : '#A32A22'} strokeWidth="3" strokeDasharray={`${complianceRate}, 100`} />
                      </svg>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: 18, fontWeight: 800, color: complianceRate >= 80 ? '#2E6B4F' : complianceRate >= 50 ? '#C46A35' : '#A32A22' }}>{complianceRate}%</div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}><span>Employees with documents</span><span style={{ fontWeight: 700 }}>{hrEmployees.length - hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id)).length}/{hrEmployees.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}><span>Expiring / Expired documents</span><span style={{ fontWeight: 700, color: 'var(--fac-danger)' }}>{expiringSoon.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>Total documents on file</span><span style={{ fontWeight: 700 }}>{empDocuments.length}</span></div>
                    </div>
                  </div>
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Reports</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Button size="sm" variant="dark" style={{ fontSize: 12 }} onClick={() => { const csv = [['Name','Dept','Role','Email','Status'], ...hrEmployees.map(e => [e.name, e.dept, e.role, e.email, e.status])].map(r => r.join(',')).join('\n'); const b = new Blob([csv], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'hr_employees_report.csv'; a.click(); }}>⬇ Export Employee Report</Button>
                  </div>
                </div>
              </div>
            </div>);
          })()}

          {view === 'my-budget' && <EnterpriseBudgetModule noHeader department="HR" />}

          {/* ─── APPROVALS (unified queue) ─── */}
          {view === 'approvals' && (() => {
            const leaveQueue = leaveRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved');
            const serviceQueue = serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved');
            const docQueue = hrRequests.filter(r => r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval');
            return (<>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label" style={{ margin: 0 }}> Approval Centre ({leaveQueue.length + serviceQueue.length + docQueue.length})</div>
                <Button size="sm" onClick={() => {
                  const rows = [
                    ...leaveQueue.map(r => `<tr><td>Leave</td><td>${r.empName}</td><td>${r.type}</td><td>${r.days}</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                    ...serviceQueue.map(r => `<tr><td>Service</td><td>${r.empName}</td><td>${r.type}</td><td>—</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                    ...docQueue.map(r => `<tr><td>Document</td><td>${r.empName}</td><td>${r.type}</td><td>—</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                  ];
                  printContent('Pending Approvals', `<table><thead><tr><th>Type</th><th>Employee</th><th>Subject / Type</th><th>Days</th><th>Status</th><th>Submitted</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
                }}>🖨 Print</Button>
              </div>

              <div className="panel hr-approval-section">
                <DataTable<LeaveRequest> title="Leave Approvals" ariaLabel="Leave Approvals" exportName="HR Leave Approvals" exportSection="HR" ownDownloads defaultDense rows={leaveQueue} columns={[
                  {key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'type',label:'Leave Type'},{key:'from',label:'From'},{key:'to',label:'To'},{key:'days',label:'Days',numeric:true},{key:'reason',label:'Reason',hidden:true},{key:'status',label:'Status',render:(_,lr)=>statusBadge(lr.status)},
                  {key:'actions',label:'Actions',sortable:false,render:(_,lr)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                          {lr.status === 'Pending' && canManagerSign(lr.empId) && <Button size="sm" variant="success" onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Leave', `Manager approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', lr.id);
                          }}>✓ Manager</Button>}
                          {lr.status === 'Pending' && canManagerSign(lr.empId) && <Button size="sm" variant="danger" onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Rejected' } : x));
                            addActivity('Leave', `Rejected: ${lr.empName} (${lr.type})`, currentUser?.name || '', lr.id);
                          }}>✕ Reject</Button>}
                          {lr.status === 'Manager Approved' && isHRAdmin && <Button size="sm" variant="success" onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Approved', hrReview: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Leave', `Leave approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id} HR reviewed`);
                          }}>✓ HR Review</Button>}
</div>},
                ]}/>
              </div>

              <div className="panel hr-approval-section" style={{ marginTop: 12 }}>
                <DataTable<HRServiceRequest> title="Service Request Approvals" ariaLabel="Service Request Approvals" exportName="HR Service Request Approvals" exportSection="HR" ownDownloads defaultDense rows={serviceQueue} columns={[
                  {key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'type',label:'Request Type'},{key:'submittedDate',label:'Submitted'},{key:'details',label:'Details',hidden:true},{key:'status',label:'Status',render:(_,sr)=>statusBadge(sr.status)},
                  {key:'actions',label:'Actions',sortable:false,render:(_,sr)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                          {sr.status === 'Pending' && canManagerSign(sr.empId) && sr.requiresManager && <Button size="sm" variant="success" onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Request', `Manager approved: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>✓ Manager</Button>}
                          {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && <Button size="sm" variant="primary" onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: sr.requiresManager ? 'Manager Approved' : 'HR Processing', hrApproval: sr.requiresManager ? null : { by: currentUser?.name || '', date: today() }, managerApproval: sr.requiresManager ? { by: '', date: '' } : null } : x));
                            addActivity('Request', `HR processing: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>HR Process</Button>}
                          {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && <Button size="sm" variant="success" onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Completed', hrApproval: { by: currentUser?.name || '', date: today() }, completedDate: today() } : x));
                            addActivity('Document', `Request completed: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>✓ Complete</Button>}
</div>},
                ]}/>
              </div>

              <div className="panel hr-approval-section" style={{ marginTop: 12 }}>
                <DataTable<HRDocRequest> title="Document Request Approvals" ariaLabel="Document Request Approvals" exportName="HR Document Request Approvals" exportSection="HR" ownDownloads defaultDense rows={docQueue} columns={[
                  {key:'reqNo',label:'Reference'},{key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'subject',label:'Subject'},{key:'type',label:'Request Type'},{key:'submittedDate',label:'Submitted'},{key:'status',label:'Status',render:(_,r)=>statusBadge(r.status)},
                  {key:'actions',label:'Actions',sortable:false,render:(_,r)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Button size="sm" variant="outline-premium" onClick={()=>setSelectedReq(r)}>Open Request</Button>
                          {isHRAdmin && r.status === 'Submitted' && <Button size="sm" variant="primary" onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'HR Review' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Under review' } } : x)); }}>→ HR Review</Button>}
                          {isHRAdmin && (r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval') && <Button size="sm" variant="success" onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Approved' } } : x)); }}>✓</Button>}
                          {isHRAdmin && <Button size="sm" variant="danger" onClick={e => { e.stopPropagation(); const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason, hrReview: { by: currentUser?.name || '', date: today(), comment: reason } } : x)); }}>✕</Button>}
</div>},
                ]}/>
              </div>
            </>);
          })()}

          {/* ─── EMPLOYEE DOCUMENTS ─── */}
          {view === 'documents' && (
            <EmployeeDocumentsCenter
              employees={hrEmployees}
              documents={empDocuments}
              loading={empDocsLoading}
              loadError={empDocsError}
              reload={reloadEmpDocuments}
              currentUser={currentUser}
              th={th}
              initialEmpId={docEmpFilter}
              onOpenRequests={() => setView('hr-requests')}
            />
          )}

          {/* ─── ONBOARDING ─── */}
          {view === 'onboarding' && <HROnboardingView th={th} hrEmployees={hrEmployees} serviceRequests={serviceRequests} setServiceRequests={setServiceRequests} isHRAdmin={isHRAdmin} statusBadge={statusBadge} initials={initials} documents={empDocuments} />}

          {/* ─── SELF-SERVICE ─── */}
          {view === 'self-service' && <HRSelfServiceView th={th} hrEmployees={hrEmployees} serviceRequests={serviceRequests} hrRequests={hrRequests} payrolls={payrolls} attendance={attendance} leaveBalances={leaveBalances} startNewRequest={() => { setEditId(null); setShowForm('service'); }} statusBadge={statusBadge} setView={setView} />}

          {/* ─── PAYROLL & WPS ─── */}
          {view === 'wps' && <PayrollWPS embedded />}

          {/* ─── SETTINGS ─── */}
          {view === 'grievances' && <HrEmployeeRelations kind="grievances" />}
          {view === 'announcements' && <HrEmployeeRelations kind="announcements" />}
          {view === 'settings' && (
            <HRSettingsView
              th={th} hrEmployees={hrEmployees} DEPARTMENTS={DEPARTMENTS} jobs={jobs} HR_REQ_TYPES={HR_REQ_TYPES}
              policy={leavePolicy} canEditPolicy={canEditPolicy} policyError={policyError}
              onPolicyRetry={() => setPolicyReloadKey(k => k + 1)}
              onPolicySaved={p => { setLeavePolicy(p); setCanEditPolicy(true); }}
            />
          )}

      </div>

      {/* ─── FORMS ─── */}

      {/* Employee Form */}
      {showForm === 'employee' && (
        <EmployeeForm
          editEmployee={editId ? hrEmployees.find(e => e.id === editId) || null : null}
          employees={hrEmployees}
          onSave={async(emp) => {
            const row={...emp,id:editId||('E-'+crypto.randomUUID())};
            const result=await apiJson<{savedRows?:Employee[];error?:string;rejected?:unknown[]}>('/api/data',{method:'POST',body:JSON.stringify({table:'employees',data:row})});
            if(result.error||result.rejected?.length)throw new Error(result.error||'Employee could not be saved.');
            const saved=result.savedRows?.[0];if(!saved)throw new Error('The server did not confirm this employee save.');
            setEmployees(prev=>[saved,...prev.filter(x=>x.id!==saved.id)]);
            setShowForm(null);setEditId(null);
            addActivity('Employee',editId?'Employee updated':'Employee added',currentUser?.name||'',saved.id);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showReconciliation&&<div className="modal-overlay hr-clean-dialog"><div className="modal finance-entry-form" role="dialog" aria-label="Leave reconciliation" style={{width:'min(1200px,96vw)',maxWidth:'min(1200px,96vw)',maxHeight:'90vh',overflow:'auto'}}><Button size="sm" onClick={()=>setShowReconciliation(false)}>Close</Button><LeaveReconciliation/></div></div>}
      {/* Leave Form */}
      {showForm === 'leave' && (
        <LeaveForm
          employees={hrEmployees}
          leaveBalances={leaveBalances}
          onSave={(lv) => {
            setLeaveRequests(prev => [{ ...lv, id: nextId('LV-', prev.map(r => r.id)), status: 'Pending', managerApproval: null, hrReview: null, submittedBy: currentUser?.name || '', submittedDate: today() }, ...prev]);
            setShowForm(null);
            addActivity('Leave', `Leave requested: ${lv.empName} (${lv.type})`, currentUser?.name || '', `${lv.days} days`);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {/* Leave Entitlements Form */}
      {showForm === 'entitlement' && (
        <LeaveEntitlementForm
          employees={hrEmployees}
          balances={leaveBalances}
          policy={leavePolicy}
          initialEmpId={editId}
          onSave={(empId, totals) => {
            saveEntitlement(empId, totals);
            setShowForm(null); setEditId(null);
            addActivity('Leave', `Entitlements set: ${hrEmployees.find(e => e.id === empId)?.name || empId}`, currentUser?.name || '',
              LEAVE_BUCKETS.map(k => `${k} ${totals[k]}`).join(' · '));
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {/* Service Request Form */}
      {showForm === 'service' && (
        <ServiceRequestForm
          employees={hrEmployees}
          onSave={(sr) => {
            setServiceRequests(prev => [{ ...sr, id: nextId('SR-', prev.map(r => r.id)), status: 'Pending', managerApproval: null, hrApproval: null, submittedBy: currentUser?.name || '', submittedDate: today(), completedDate: '' }, ...prev]);
            setShowForm(null);
            addActivity('Request', `Request submitted: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.details);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {/* Job Form */}
      {showForm === 'job' && (
        <JobForm
          editJob={editId ? jobs.find(j => j.id === editId) || null : null}
          onSave={async(job)=>{
            const row={...job,id:editId||('job_postings-'+crypto.randomUUID())};
            const result=await apiJson<{savedRows?:Record<string,unknown>[];error?:string;rejected?:unknown[]}>('/api/data',{method:'POST',body:JSON.stringify({table:'job_postings',data:row})});
            if(result.error||result.rejected?.length||!result.savedRows?.length)throw new Error(result.error||'The server did not confirm this save.');
            await refreshJobs();setShowForm(null);setEditId(null);
            addActivity('Recruitment','Job saved',currentUser?.name||'',row.id);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {/* Candidate Form */}
      {showForm === 'candidate' && (
        <CandidateForm
          jobs={jobs}
          jobId={editId || ''}
          onSave={(cand) => {
            setCandidates(prev => [{ ...cand, id: nextId('CAN-', prev.map(c => c.id)), appliedDate: today() }, ...prev]);
            setShowForm(null);
            addActivity('Recruitment', `Candidate added: ${cand.name}`, currentUser?.name || '', cand.jobId);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {/* Payroll Form */}
      {showForm === 'payroll' && (
        <PayrollForm
          employees={hrEmployees}
          month={payrollMonth + 1}
          year={payrollYear}
          onSave={(p) => {
            setPayrolls(prev => [{ ...p, id: nextId('PAY-', prev.map(r => r.id)), status: 'Draft', paymentDate: '', slipData: '' }, ...prev]);
            setShowForm(null);
            addActivity('Payroll', `Payroll added: ${p.empName}`, currentUser?.name || '', `${monthNames[p.month - 1]} ${p.year}`);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {/* Performance Form */}
      {showForm === 'performance' && (
        <PerformanceForm
          editReview={editId ? performances.find(p => p.id === editId) || null : null}
          employees={hrEmployees}
          onSave={async(pr)=>{
            const row={...pr,id:editId||('performance_reviews-'+crypto.randomUUID())};
            const result=await apiJson<{savedRows?:Record<string,unknown>[];error?:string;rejected?:unknown[]}>('/api/data',{method:'POST',body:JSON.stringify({table:'performance_reviews',data:row})});
            if(result.error||result.rejected?.length||!result.savedRows?.length)throw new Error(result.error||'The server did not confirm this save.');
            await refreshPerformances();setShowForm(null);setEditId(null);
            addActivity('Employee','Performance review saved',currentUser?.name||'',row.id);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {/* Attendance Form */}
      {showForm === 'attendance' && (
        <AttendanceForm
          employees={hrEmployees}
          onSave={async (a,reason) => {
            await apiJson('/api/attendance/correct',{method:'POST',body:JSON.stringify({empId:a.empId,date:a.date,checkIn:a.checkIn,checkOut:a.checkOut,status:a.status,reason})});
            setAttendanceReloadKey(n=>n+1);setShowForm(null);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

    </div>
  );
}

/* ─── INLINE FORM COMPONENTS ─── */

function EmployeeForm({ editEmployee, employees, onSave, onClose }: {
  editEmployee: Employee | null; employees: Employee[]; onSave: (e: Employee) => void | Promise<void>; onClose: () => void;
}) {
  const [original]=useState(editEmployee);
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);
  const [avatar,setAvatar]=useState(original?.avatar||''),[photoLoading,setPhotoLoading]=useState(false);
  const [name, setName] = useState(original?.name || '');
  const [dept, setDept] = useState(original?.dept || '');
  const [role, setRole] = useState(original?.role || '');
  const [email, setEmail] = useState(original?.email || '');
  const [phone, setPhone] = useState(original?.phone || '');
  const [status, setStatus] = useState(original?.status || 'Active');
  const [nationality, setNationality] = useState(original?.nationality || 'UAE');
  const [visa, setVisa] = useState(original?.visa || 'Citizen');
  const [join, setJoin] = useState(original?.join || '');
  const [probationEnd,setProbationEnd]=useState(original?.probationEnd||'');
  const [description, setDescription] = useState(original?.description || '');
  const retained=attachmentParts(original?.files);
  const [files, setFiles] = useState<Attachment[]>(retained.editable);
  const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState('');
  const handleSubmit = async(e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !dept || !role) return;
    setSaving(true);setSaveError('');try{await onSave({
      ...original,avatar,id: original?.id || '', name, dept, role, nationality, visa, status, email, phone, join, probationEnd,
      tasks: original?.tasks || 0, perf: original?.perf || 0,
      color: original?.color || ['#005172','#2E6B4F','#C46A35','#0A3E56','#A85622','#7A3B15','#A32A22','#13262D'][Math.floor(Math.random() * 8)],
      access: original?.access || {}, description, files: editedAttachments(original?.files,files) as Attachment[],
    });}catch(error){setSaveError(error instanceof Error?error.message:'Employee could not be saved.');}finally{setSaving(false);}
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editEmployee ? ' Edit Employee' : ' Add Employee'}</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}><label className="form-group">Profile photo<input className="form-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){setSaveError('Choose a JPG, PNG or WebP photo up to 2 MB.');return;}setPhotoLoading(true);const reader=new FileReader();reader.onload=()=>{setAvatar(String(reader.result));setPhotoLoading(false)};reader.onerror=()=>{setSaveError('The photo could not be read.');setPhotoLoading(false)};reader.readAsDataURL(file)}}/></label>{saveError&&<p role="alert">{saveError}</p>}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Full Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)} required>
                <option value="">Select</option>
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <label className="form-group">Probation review / end date<input type="date" className="form-input" value={probationEnd} onChange={e=>setProbationEnd(e.target.value)} min={join||undefined}/></label>
          <div className="form-group"><label className="form-label">Job Title *</label><input className="form-input" value={role} onChange={e => setRole(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Email</label><input className="form-input" type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={phone} onChange={e => setPhone(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Nationality</label>
              <select className="form-select" value={nationality} onChange={e => setNationality(e.target.value)}>
                <option value="UAE">UAE</option><option value="India">India</option><option value="Egypt">Egypt</option><option value="Syria">Syria</option><option value="Jordan">Jordan</option><option value="Other">Other</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Visa</label>
              <select className="form-select" value={visa} onChange={e => setVisa(e.target.value)}>
                <option value="Citizen">Citizen</option><option value="Residence">Residence</option><option value="Visit">Visit</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Join Date</label><input className="form-input" type="date" value={join} onChange={e => setJoin(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="Active">Active</option><option value="Inactive">Inactive</option><option value="On Leave">On Leave</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          {retained.legacy.length>0&&<p className="fin-sub">{retained.legacy.length} legacy attachment(s) are retained unchanged.</p>}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving||photoLoading}>{editEmployee ? 'Update' : 'Add Employee'}</Button></div>
        </form>
      </div>
    </div>
  );
}

function LeaveForm({ employees, leaveBalances, onSave, onClose }: {
  employees: Employee[]; leaveBalances: Record<string, EmpLeaveBalance>; onSave: (l: Omit<LeaveRequest, 'id' | 'status' | 'managerApproval' | 'hrReview' | 'submittedBy' | 'submittedDate'>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [type, setType] = useState<'Annual Leave' | 'Sick Leave' | 'Emergency Leave' | 'Unpaid Leave'>('Annual Leave');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const days = to >= from ? Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1 : 0;
  const bl = empId ? leaveBalances[empId] : null;
  const balKey = bucketFor(type);
  /* No entitlement row means HR has not recorded one yet — that is a gap to
     flag, not a zero balance that would block every request. */
  const remaining = bl ? bl[balKey].total - bl[balKey].used - bl[balKey].pending : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !Number.isFinite(days) || days <= 0) {alert('Choose a valid leave date range.');return;}
    if (remaining === null) {alert('HR must record your leave entitlement first.');return;}
    if (remaining !== null && days > remaining) { alert(`Insufficient ${type} balance. Remaining: ${remaining} days`); return; }
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', type, from, to, days, reason, description, files });
  };

  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Leave Request</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Leave Type *</label>
            <select className="form-select" value={type} onChange={e => setType(e.target.value as typeof type)}>
              {(['Annual Leave', 'Sick Leave', 'Emergency Leave', 'Unpaid Leave'] as const).map(t => (
                <option key={t} value={t}>{t}{remaining !== null ? ` (Balance: ${remaining})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">From *</label><input className="form-input" type="date" value={from} onChange={e => setFrom(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">To *</label><input className="form-input" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} required /></div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>
            {days} day{days > 1 ? 's' : ''} · {remaining !== null
              ? `Remaining ${type} balance: ${remaining} days`
              : `No ${type} entitlement recorded for this employee — HR confirms the balance when it approves the request.`}
          </div>
          <div className="form-group"><label className="form-label">Reason</label><textarea className="form-input" rows={3} value={reason} onChange={e => setReason(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={setFiles} maxFiles={30} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Submit Leave</Button></div>
        </form>
      </div>
    </div>
  );
}

/**
 * The yearly entitlement HR grants. Used and pending days belong to the leave
 * ledger and are shown, not edited here — changing a total must never rewrite
 * days an employee has already taken.
 */
function LeaveEntitlementForm({ employees, balances, policy, initialEmpId, onSave, onClose }: {
  employees: Employee[]; balances: Record<string, EmpLeaveBalance>; policy: LeavePolicy | null; initialEmpId: string | null;
  onSave: (empId: string, totals: Record<keyof EmpLeaveBalance, number>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(initialEmpId || '');
  /* null until HR types: the policy may still be loading when this opens, and an
     entitlement already on record always beats the default. */
  const [edited, setEdited] = useState<Record<keyof EmpLeaveBalance, number> | null>(null);
  const recorded = empId ? balances[empId] : undefined;
  const totals: Record<keyof EmpLeaveBalance, number> = edited ?? {
    annual: recorded?.annual.total ?? policy?.annual ?? 0,
    sick: recorded?.sick.total ?? policy?.sick ?? 0,
    emergency: recorded?.emergency.total ?? policy?.emergency ?? 0,
    unpaid: recorded?.unpaid.total ?? policy?.unpaid ?? 0,
  };
  const pick = (id: string) => { setEmpId(id); setEdited(null); };
  const labels = LEAVE_BUCKET_LABELS;
  const invalid = LEAVE_BUCKETS.some(k => !Number.isFinite(totals[k]) || totals[k] < 0 || totals[k] > LEAVE_POLICY_MAX_DAYS);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || invalid) return;
    onSave(empId, totals);
  };

  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Leave Entitlements</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => pick(e.target.value)} required disabled={!!initialEmpId}>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          {empId && (
            <table style={{ width: '100%', fontSize: 12, marginBottom: 8 }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '4px 6px' }}>Leave type</th><th style={{ textAlign: 'left', padding: '4px 6px' }}>Entitlement (days/year)</th><th style={{ textAlign: 'left', padding: '4px 6px' }}>Used / pending</th></tr></thead>
              <tbody>
                {LEAVE_BUCKETS.map(k => (
                  <tr key={k}>
                    <td style={{ padding: '4px 6px', fontWeight: 600 }}>{labels[k]}</td>
                    <td style={{ padding: '4px 6px' }}>
                      <input className="form-input" style={{ width: 90 }} type="number" min={0} max={LEAVE_POLICY_MAX_DAYS} step={1} value={totals[k]}
                        onChange={e => setEdited({ ...totals, [k]: Number(e.target.value) })} aria-label={`${labels[k]} entitlement`} />
                    </td>
                    <td style={{ padding: '4px 6px', color: 'var(--text-sub)' }}>
                      {recorded ? `${recorded[k].used} / ${recorded[k].pending}` : 'No days taken on record'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>
            {empId && !recorded
              ? (policy
                ? 'Prefilled from the default leave policy — saving grants these days to this employee.'
                : 'No entitlement on record and the leave policy is unavailable. Enter the days HR administration approved.')
              : 'Entitlements are granted by HR administration and stored against the employee, not this browser.'}
          </div>
          {invalid && <div role="alert" style={{ fontSize: 12, color: 'var(--fac-danger)' }}>Entitlements must be between 0 and {LEAVE_POLICY_MAX_DAYS} days.</div>}
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!empId || invalid}>Save Entitlements</Button></div>
        </form>
      </div>
    </div>
  );
}

function ServiceRequestForm({ employees, onSave, onClose }: {
  employees: Employee[]; onSave: (s: Omit<HRServiceRequest, 'id' | 'status' | 'managerApproval' | 'hrApproval' | 'submittedBy' | 'submittedDate' | 'completedDate'>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [type, setType] = useState<HRServiceRequest['type']>('Salary Certificate');
  const [details, setDetails] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !details) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', type, details, requiresManager: type === 'Attendance Correction' || type === 'Resignation', files });
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Service Request</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Request Type *</label>
            <select className="form-select" value={type} onChange={e => setType(e.target.value as HRServiceRequest['type'])}>
              {(['Salary Certificate', 'Experience Letter', 'Attendance Correction', 'Data Update', 'Onboarding', 'Resignation'] as const).map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Details *</label><textarea className="form-input" rows={4} value={details} onChange={e => setDetails(e.target.value)} required placeholder="Describe your request..." /></div>
          <FileUpload files={files} setFiles={setFiles} maxFiles={30} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Submit Request</Button></div>
        </form>
      </div>
    </div>
  );
}

function JobForm({ editJob, onSave, onClose }: {
  editJob: JobPosting | null; onSave: (j: Omit<JobPosting, 'id' | 'postedBy' | 'postedDate'>) => void | Promise<void>; onClose: () => void;
}) {
  const [original]=useState(editJob);
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);
  const [title, setTitle] = useState(original?.title || '');
  const [department, setDepartment] = useState(original?.department || '');
  const [skills, setSkills] = useState(skillNames(original?.requiredSkills).join(', '));
  const [experience, setExperience] = useState(original?.experience || '');
  const [type, setType] = useState(original?.type || 'Full-time');
  const [openings, setOpenings] = useState(original?.openings || 1);
  const [salaryRange, setSalaryRange] = useState(original?.salaryRange || '');
  const [description, setDescription] = useState(original?.description || '');
  const [status, setStatus] = useState(original?.status || 'Open');
  const retained=attachmentParts(original?.files);
  const [files, setFiles] = useState<Attachment[]>(retained.editable);
  const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState('');
  const handleSubmit = async(e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !department) return;
    setSaving(true);setSaveError('');try{await onSave({
      ...original,title, department, requiredSkills: skills===skillNames(original?.requiredSkills).join(', ')?original?.requiredSkills||[]:skills.split(',').map(s => s.trim()).filter(Boolean),
      experience, type: type as JobPosting['type'], openings, salaryRange, status: status as JobPosting['status'], description, files: editedAttachments(original?.files,files) as Attachment[],
    });}catch(error){setSaveError(error instanceof Error?error.message:'Save failed.');}finally{setSaving(false);}
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editJob ? ' Edit Job' : ' Post New Job'}</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>{saveError&&<p role="alert">{saveError}</p>}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Job Title *</label><input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)} required>
                <option value="">Select</option>{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Required Skills (comma separated)</label><input className="form-input" value={skills} onChange={e => setSkills(e.target.value)} placeholder="e.g. Digital Marketing, Analytics" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Experience</label><input className="form-input" value={experience} onChange={e => setExperience(e.target.value)} placeholder="e.g. 3-5 years" /></div>
            <div className="form-group"><label className="form-label">Type</label>
              <select className="form-select" value={type} onChange={e => setType(e.target.value as typeof type)}>
                <option value="Full-time">Full-time</option><option value="Part-time">Part-time</option><option value="Contract">Contract</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Openings</label><input className="form-input" type="number" min={1} value={openings} onChange={e => setOpenings(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Salary Range</label><input className="form-input" value={salaryRange} onChange={e => setSalaryRange(e.target.value)} placeholder="AED 8,000 - 12,000" /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="Open">Open</option><option value="Closed">Closed</option><option value="On Hold">On Hold</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={3} value={description} onChange={e => setDescription(e.target.value)} /></div>
          {retained.legacy.length>0&&<p className="fin-sub">{retained.legacy.length} legacy attachment(s) are retained unchanged.</p>}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{editJob ? 'Update' : 'Post Job'}</Button></div>
        </form>
      </div>
    </div>
  );
}

function CandidateForm({ jobs, jobId, onSave, onClose }: {
  jobs: JobPosting[]; jobId: string; onSave: (c: Omit<Candidate, 'id' | 'appliedDate'>) => void; onClose: () => void;
}) {
  const [selectedJob, setSelectedJob] = useState(jobId || jobs[0]?.id || '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cvName, setCvName] = useState('');
  const [interviewDate, setInterviewDate] = useState('');
  const [feedback, setFeedback] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !selectedJob) return;
    onSave({ jobId: selectedJob, name, email, phone, cvName, cvData: '', interviewDate, interviewStatus: 'New', feedback, rating: 0, description, files });
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Add Candidate</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Job *</label>
            <select className="form-select" value={selectedJob} onChange={e => setSelectedJob(e.target.value)} required>
              {jobs.map(j => <option key={j.id} value={j.id}>{j.department ? `${j.title} (${j.department})` : j.title}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Full Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Email *</label><input className="form-input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={phone} onChange={e => setPhone(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">CV File Name</label><input className="form-input" value={cvName} onChange={e => setCvName(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Interview Date</label><input className="form-input" type="date" value={interviewDate} onChange={e => setInterviewDate(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Feedback</label><textarea className="form-input" rows={2} value={feedback} onChange={e => setFeedback(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={setFiles} maxFiles={30} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Add Candidate</Button></div>
        </form>
      </div>
    </div>
  );
}

function PayrollForm({ employees, month, year, onSave, onClose }: {
  employees: Employee[]; month: number; year: number; onSave: (p: Omit<MonthlyPayroll, 'id' | 'status' | 'paymentDate' | 'slipData'>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [basic, setBasic] = useState(0);
  const [allowances, setAllowances] = useState(0);
  const [overtime, setOvertime] = useState(0);
  const [bonus, setBonus] = useState(0);
  const [deductions, setDeductions] = useState(0);
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const netPay = basic + allowances + overtime + bonus - deductions;
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || basic <= 0) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', month, year, basic, allowances, overtime, bonus, deductions, netPay, description, files });
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Add Payroll Record</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Basic Salary *</label><input className="form-input" type="number" min={0} value={basic || ''} onChange={e => setBasic(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Allowances</label><input className="form-input" type="number" min={0} value={allowances || ''} onChange={e => setAllowances(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Overtime</label><input className="form-input" type="number" min={0} value={overtime || ''} onChange={e => setOvertime(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Bonus</label><input className="form-input" type="number" min={0} value={bonus || ''} onChange={e => setBonus(Number(e.target.value))} /></div>
          </div>
          <div className="form-group"><label className="form-label">Deductions</label><input className="form-input" type="number" min={0} value={deductions || ''} onChange={e => setDeductions(Number(e.target.value))} /></div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 12 }}>Net Pay: {formatCurrency(netPay)}</div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={setFiles} maxFiles={30} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save Payroll</Button></div>
        </form>
      </div>
    </div>
  );
}

function PerformanceForm({ editReview, employees, onSave, onClose }: {
  editReview: PerformanceReview | null; employees: Employee[]; onSave: (p: Omit<PerformanceReview, 'id'>) => void | Promise<void>; onClose: () => void;
}) {
  const {currentUser: reviewer} = useERP();
  const [original]=useState(editReview);
  const reviewerName = reviewer?.name || reviewer?.username || '';
  const [empId, setEmpId] = useState(original?.empId || employees[0]?.id || '');
  const [month, setMonth] = useState(original?.month || new Date().getMonth() + 1);
  const [year, setYear] = useState(original?.year || new Date().getFullYear());
  const [kpiScore, setKpiScore] = useState(original?.kpiScore || 0);
  const [feedback, setFeedback] = useState(original?.managerFeedback || '');
  const [targetsAchieved, setTargetsAchieved] = useState(original?.targetsAchieved || 0);
  const [targetsTotal, setTargetsTotal] = useState(original?.targetsTotal || 0);
  const [description, setDescription] = useState(original?.description || '');
  const retained=attachmentParts(original?.files);
  const [files, setFiles] = useState<Attachment[]>(retained.editable);
  const emp = employees.find(e => e.id === empId);
  const rating = kpiScore >= 90 ? 'Excellent' : kpiScore >= 75 ? 'Good' : kpiScore >= 60 ? 'Average' : 'Needs Improvement';
  const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState('');
  const handleSubmit = async(e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !Number.isFinite(kpiScore) || kpiScore < 0 || kpiScore > 100 || targetsAchieved > targetsTotal) {alert('Check the score and target totals.');return;}
    setSaving(true);setSaveError('');try{await onSave({ ...original,empId, empName: emp?.name || '', dept: emp?.dept || '', month, year, kpiScore, managerFeedback: feedback, rating: rating as PerformanceReview['rating'], targetsAchieved, targetsTotal, reviewedBy: reviewerName, reviewDate: today(), description, files: editedAttachments(original?.files,files) as Attachment[] });}catch(error){setSaveError(error instanceof Error?error.message:'Save failed.');}finally{setSaving(false);}
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editReview ? ' Edit Review' : ' New Performance Review'}</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>{saveError&&<p role="alert">{saveError}</p>}
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Month</label>
              <select className="form-select" value={month} onChange={e => setMonth(Number(e.target.value))}>
                {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Year</label>
              <select className="form-select" value={year} onChange={e => setYear(Number(e.target.value))}>
                {[2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">KPI Score (0-100) *</label><input className="form-input" type="number" min={0} max={100} value={kpiScore || ''} onChange={e => setKpiScore(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Rating</label><div style={{ padding: '6px 0' }}>{statusBadge(rating)}</div></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Targets Achieved</label><input className="form-input" type="number" min={0} value={targetsAchieved || ''} onChange={e => setTargetsAchieved(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Total Targets</label><input className="form-input" type="number" min={0} value={targetsTotal || ''} onChange={e => setTargetsTotal(Number(e.target.value))} /></div>
          </div>
          <div className="form-group"><label className="form-label">Manager Feedback</label><textarea className="form-input" rows={3} value={feedback} onChange={e => setFeedback(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          {retained.legacy.length>0&&<p className="fin-sub">{retained.legacy.length} legacy attachment(s) are retained unchanged.</p>}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{editReview ? 'Update' : 'Save Review'}</Button></div>
        </form>
      </div>
    </div>
  );
}

function AttendanceForm({ employees, onSave, onClose }: {
  employees: Employee[]; onSave: (a: AttendanceRecord,reason:string) => Promise<void>; onClose: () => void;
}) {
  const [reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [date, setDate] = useState(today());
  const [checkIn, setCheckIn] = useState('08:00');
  const [checkOut, setCheckOut] = useState('16:00');
  const [status, setStatus] = useState<'Present' | 'Late' | 'Absent' | 'Half Day'>('Present');
  const calc = (inTime: string, outTime: string) => {
    const [ih, im] = inTime.split(':').map(Number);
    const [oh, om] = outTime.split(':').map(Number);
    return Math.round(((oh * 60 + om) - (ih * 60 + im)) / 6) / 10;
  };
  const totalHours = calc(checkIn, checkOut);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !date) return;
    const isLate = checkIn > '08:00';
    const isEarly = checkOut < '16:00';
    const overtime = Math.max(0, calc('16:00', checkOut));
    setBusy(true);setError('');try{await onSave({ id: `ATT-${Date.now()}`, empId, date, checkIn, checkOut, totalHours, late: isLate, early: isEarly, overtime, status },reason);}catch(e){setError(e instanceof Error?e.message:'Attendance save failed.')}finally{setBusy(false)}
  };
  return (
    <div className="modal-overlay hr-clean-dialog" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Record Attendance</div><button className="form-close" type="button" aria-label="Close form" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Date *</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Check In</label><input className="form-input" type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Check Out</label><input className="form-input" type="time" value={checkOut} onChange={e => setCheckOut(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Status</label>
            <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
              <option value="Present">Present</option><option value="Late">Late</option><option value="Absent">Absent</option><option value="Half Day">Half Day</option>
            </select>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}> {totalHours.toFixed(1)}h · {checkIn > '08:00' ? ' Late' : ' On time'} · Overtime: {Math.max(0, calc('16:00', checkOut)).toFixed(1)}h</div>
          <label className="form-group">Reason for recording / correction<input required className="form-input" value={reason} onChange={e=>setReason(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy?'Saving…':'Record'}</Button></div>
        </form>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   HR SUB-VIEWS  (documents · onboarding · self-service · settings)
   ═══════════════════════════════════════════════════════════════════════════════ */

function HROnboardingView({ th, hrEmployees, serviceRequests, setServiceRequests, isHRAdmin, statusBadge, initials, documents }: {
  th: React.CSSProperties; hrEmployees: Employee[]; serviceRequests: HRServiceRequest[];
  setServiceRequests: React.Dispatch<React.SetStateAction<HRServiceRequest[]>>;
  documents: {empId:string}[];
  isHRAdmin: boolean; statusBadge: (s: string) => React.ReactNode; initials: (n: string) => string;
}) {
  const [checklistReady,setChecklistReady]=useState<Record<string,boolean>>({});
  const [selectedChecklist,setSelectedChecklist]=useState('');
  const hires90 = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 90);
    const c = cutoff.toISOString().slice(0, 10);
    return hrEmployees.filter(e => e.join && e.join >= c).sort((a, b) => b.join.localeCompare(a.join));
  }, [hrEmployees]);
  const onboardReqs = serviceRequests.filter(r => r.type === 'Onboarding');
  const probationEnd = (_join: string) => 'Not recorded — confirm employment terms';

  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
      <div className="section-label" style={{ margin: 0 }}> Onboarding & New Joiners</div>
      <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>New hires within the last 90 days · probation dates from employee records</span>
    </div>

    <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 14 }}>
      <DashboardMetric className="kpi-card k1" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{hires90.length}</div><div data-metric-label className="kpi-label">Joiners (90 Days)</div></DashboardMetric>
      <DashboardMetric className="kpi-card k2" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{onboardReqs.length}</div><div data-metric-label className="kpi-label">Onboarding Requests</div></DashboardMetric>
      <DashboardMetric className="kpi-card k5" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{onboardReqs.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length}</div><div data-metric-label className="kpi-label">Onboarding Open</div></DashboardMetric>
    </DashboardMetricGrid>

    <div className="panel" style={{ marginBottom: 12 }}>
      <div className="panel-head"><div><div className="panel-title">New Joiners</div><div className="panel-sub">{hires90.length} recent hires</div></div></div>
      <DataTable<Employee> title="New Joiners" ariaLabel="New joiners register" exportName="HR New Joiners" exportSection="HR" ownDownloads defaultDense rows={hires90} columns={[
        {key:'name',label:'Employee'},{key:'dept',label:'Department'},{key:'role',label:'Job Title'},{key:'join',label:'Joining Date'},{key:'probationEnd',label:'Probation Ends'},{key:'status',label:'Employee Status',render:(_,e)=>statusBadge(e.status)},
        {key:'onboarding',label:'Onboarding',value:e=>{const r=onboardReqs.find(r=>r.empId===e.id);return r?r.status:'Not submitted';}},{key:'documents',label:'Documents',numeric:true,value:e=>documents.filter(d=>d.empId===e.id).length},
      ]}/>
    </div>

    <div className="panel">
      <div className="panel-head"><div><div className="panel-title">Onboarding Service Requests</div><div className="panel-sub">Type "Onboarding" requests</div></div></div>
      <DataTable<HRServiceRequest> title="Onboarding Requests" ariaLabel="Onboarding requests register" exportName="HR Onboarding Requests" exportSection="HR" ownDownloads defaultDense rows={onboardReqs} columns={[
        {key:'id',label:'Reference',hidden:true},{key:'empName',label:'Employee'},{key:'dept',label:'Department'},{key:'submittedDate',label:'Submitted'},{key:'status',label:'Status',render:(_,r)=>statusBadge(r.status)},{key:'completedDate',label:'Completed'},{key:'details',label:'Details',hidden:true},
        {key:'actions',label:'Actions',sortable:false,render:(_,r)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Button size="sm" variant="outline-premium" onClick={()=>setSelectedChecklist(r.id)}>View Checklist</Button>{isHRAdmin&&!['Completed','Rejected'].includes(r.status)&&<Button size="sm" variant="outline-premium" disabled={!checklistReady[r.id]} title="Complete the three verification checks first" onClick={()=>setServiceRequests(prev=>prev.map(x=>x.id===r.id?{...x,status:'Completed',hrApproval:{by:'Onboarding',date:today()},completedDate:today()}:x))}>Complete Onboarding</Button>}</div>},
      ]}/>
    </div>
    {isHRAdmin&&<details style={{marginTop:16}}><summary>Contracts, probation & resignation clearance</summary><EmployeeLifecycle/></details>}
    {selectedChecklist&&<div className="modal-overlay hr-clean-dialog"><div className="modal finance-entry-form" role="dialog" aria-modal="true" aria-label="Onboarding checklist" style={{maxWidth:900,maxHeight:'85vh',overflowY:'auto'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><h3>Onboarding Verification</h3><Button size="sm" variant="outline-premium" onClick={()=>setSelectedChecklist('')}>Close</Button></div><OnboardingChecklist requestId={selectedChecklist} canEdit={isHRAdmin} onReady={ready=>setChecklistReady(prev=>prev[selectedChecklist]===ready?prev:{...prev,[selectedChecklist]:ready})}/></div></div>}
  </>);
}

function HRSelfServiceView({ th, hrEmployees, serviceRequests, hrRequests, payrolls, attendance, leaveBalances, startNewRequest, statusBadge, setView }: {
  th: React.CSSProperties; hrEmployees: Employee[]; serviceRequests: HRServiceRequest[]; hrRequests: HRDocRequest[];
  payrolls: MonthlyPayroll[]; attendance: AttendanceRecord[]; leaveBalances: Record<string, EmpLeaveBalance>;
  startNewRequest: () => void; statusBadge: (s: string) => React.ReactNode;
  setView: React.Dispatch<React.SetStateAction<View>>;
}) {
  const { currentUser } = useERP();
  const me = hrEmployees.find(e => e.email === currentUser?.email) || null;
  const myEmpId = me?.id || currentUser?.username || '';
  const mine = (empId?: string, _name?: string) => !!myEmpId && (empId === myEmpId || empId === currentUser?.username);
  const myService = serviceRequests.filter(r => mine(r.empId, r.empName));
  const myDocs = hrRequests.filter(r => mine(r.empId, r.empName));
  const myPayslips = payrolls.filter(p => mine(p.empId, p.empName)&&['Processed','Paid'].includes(p.status)).sort((a, b) => b.year - a.year || b.month - a.month).slice(0, 8);
  const myAttend = attendance.filter(a => a.empId === myEmpId).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const bal = me ? leaveBalances[me.id] : undefined;

  if (!currentUser) {
    return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 12 }}>Please sign in to use the employee self-service portal.</div>;
  }

  return (<>
    <PageActionBar title="My HR · Self-Service">
      
      <div style={{ display: 'flex', gap: 8 }}>
        <Button size="sm" onClick={() => setView(v => 'employees')}>👥 Directory</Button>
        <Button variant="primary" onClick={startNewRequest}>+ New Service Request</Button>
      </div>
    </PageActionBar>

    {!me && (
      <div style={{ marginBottom: 12, padding: '10px 14px', border: '1px dashed var(--border)', borderRadius: 10, fontSize: 12, color: 'var(--text-sub)' }}>
        Sign in with an employee file linked to your account to see leave balances and payslips here.
      </div>
    )}

    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }} className="card-sm">
      <div className="emp-avatar" style={{ background: me?.color || '#005172', width: 44, height: 44, fontSize: 16 }}>{me ? initials(me.name) : '?'}</div>
      <div>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{me?.name || currentUser?.name}</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{me ? `${me.role} · ${me.dept}` : currentUser?.role} {me?.email ? `· ${me.email}` : ''}</div>
      </div>
    </div>

    <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 14 }}>
      <DashboardMetric className="kpi-card k1" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{bal ? bal.annual.total - bal.annual.used - bal.annual.pending : '—'}</div><div data-metric-label className="kpi-label">Annual Leave Left</div></DashboardMetric>
      <DashboardMetric className="kpi-card k2" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{myService.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length + myDocs.filter(r => r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected').length}</div><div data-metric-label className="kpi-label">My Open Requests</div></DashboardMetric>
      <DashboardMetric className="kpi-card k3" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{myAttend.filter(a => a.date >= new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)).length}</div><div data-metric-label className="kpi-label">Attendance (7 Days)</div></DashboardMetric>
      <DashboardMetric className="kpi-card k5" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{myPayslips.length}</div><div data-metric-label className="kpi-label">Payslips Available</div></DashboardMetric>
    </DashboardMetricGrid>

    <div className="panel" style={{ marginBottom: 12 }}>
      <div className="panel-head"><div><div className="panel-title">My Service & Document Requests</div><div className="panel-sub">{myService.length + myDocs.length} total</div></div></div>
      <DataTable title="My Requests" ariaLabel="My HR requests register" exportName="My HR Requests" exportSection="HR" ownDownloads defaultDense rows={[...myService.map(r=>({...r,kind:'Service',id:'Service-'+r.id})),...myDocs.map(r=>({...r,kind:'Document',id:'Document-'+r.id}))]} initialSort={{key:'submittedDate',dir:'desc'}} columns={[
        {key:'kind',label:'Category'}, {key:'type',label:'Request Type'}, {key:'submittedDate',label:'Submitted'}, {key:'status',label:'Status',render:v=>statusBadge(String(v))}, {key:'details',label:'Details',render:(_,r)=>('subject' in r?r.subject:'')||('details' in r?r.details:r.description)||'—'},
      ]}/>

    </div>

    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">My Payslips</div><div className="panel-sub">Latest {myPayslips.length}</div></div></div>
        <DataTable<MonthlyPayroll> title="My Payslips" rows={myPayslips} columns={[{key:'month',label:'Month'},{key:'year',label:'Year'},{key:'basic',label:'Basic',hidden:true},{key:'allowances',label:'Allowances',hidden:true},{key:'overtime',label:'Overtime',hidden:true},{key:'deductions',label:'Deductions',hidden:true},{key:'netPay',label:'Net Pay',render:v=>formatCurrency(Number(v))},{key:'status',label:'Status',render:v=>statusBadge(String(v))},{key:'paymentDate',label:'Paid On'}]}/>

      </div>

      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">My Recent Attendance</div><div className="panel-sub">Last {myAttend.length} records</div></div></div>
        <DataTable<AttendanceRecord> title="My Attendance" rows={myAttend} columns={[{key:'date',label:'Date'},{key:'checkIn',label:'Check In'},{key:'checkOut',label:'Check Out'},{key:'totalHours',label:'Hours',numeric:true},{key:'status',label:'Status',render:v=>statusBadge(String(v))},{key:'late',label:'Late',hidden:true},{key:'overtime',label:'Overtime Hours',hidden:true}]}/>

      </div>
    </div>
  </>);
}

function HRSettingsView({ th, hrEmployees, DEPARTMENTS, jobs, HR_REQ_TYPES, policy, canEditPolicy, policyError, onPolicyRetry, onPolicySaved }: {
  th: React.CSSProperties; hrEmployees: Employee[]; DEPARTMENTS: string[]; jobs: JobPosting[];
  HR_REQ_TYPES: { id: string; label: string; category: string }[];
  policy: LeavePolicy | null; canEditPolicy: boolean; policyError: string;
  onPolicyRetry: () => void; onPolicySaved: (p: LeavePolicy) => void;
}) {
  const deptCount = (d: string) => hrEmployees.filter(e => e.dept === d && e.status === 'Active').length;
  const openJobs = (d: string) => jobs.filter(j => j.department === d && j.status !== 'Closed').length;

  return (<>
    <div className="hr-compact-page-tools">
      <div className="section-label" style={{ margin: 0 }}> HR Module Settings</div>
      <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Live configuration · leave policy managed by HR administration</span>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">Departments</div><div className="panel-sub">{DEPARTMENTS.length} departments</div></div></div>
        <DataTable title="Departments" rows={DEPARTMENTS.map(d=>({id:d,department:d,activeEmployees:deptCount(d),openJobs:openJobs(d)}))} columns={[{key:'department',label:'Department'},{key:'activeEmployees',label:'Active Employees',numeric:true},{key:'openJobs',label:'Open Jobs',numeric:true}]}/>

      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="panel" style={{ flex: 1 }}>
          <div className="panel-head"><div><div className="panel-title">Service Request Types</div><div className="panel-sub">{HR_REQ_TYPES.length} configured categories</div></div></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 14px 14px' }}>
            {HR_REQ_TYPES.map(t => (
              <span key={t.id} className="badge badge-blue" style={{ fontSize: 12 }}>{t.label}</span>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Reference Formats</div><div className="panel-sub">Document numbering</div></div></div>
          <div style={{ padding: '8px 14px 14px', fontSize: 12, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px' }}>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Doc requests:</span><span className="td-mono">HR-0001 (counts up from the highest on record)</span>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Activities:</span><span className="td-mono">{'HA-<timestamp>'}</span>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Attendance:</span><span className="td-mono">{'ATT-<timestamp> manual · ATT-<empId>-<date> device'}</span>
          </div>
        </div>
        <LeavePolicyPanel
          policy={policy} canEdit={canEditPolicy} error={policyError}
          onRetry={onPolicyRetry} onSaved={onPolicySaved}
        />
      </div>
    </div>
  </>);
}

/**
 * The days a new entitlement starts from, read from erp_settings and written
 * back through /api/hr/settings — a route only HR administration may call.
 * Everyone else sees the recorded policy and who owns it.
 */
function LeavePolicyPanel({ policy, canEdit, error, onRetry, onSaved }: {
  policy: LeavePolicy | null; canEdit: boolean; error: string;
  onRetry: () => void; onSaved: (p: LeavePolicy) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<LeavePolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const start = () => { setDraft(policy ? { ...policy } : null); setMsg(''); setEditing(true); };
  const invalid = !!draft && LEAVE_BUCKETS.some(k => !Number.isFinite(draft[k]) || draft[k] < 0 || draft[k] > LEAVE_POLICY_MAX_DAYS);

  const save = async () => {
    if (!draft || invalid || busy) return;
    setBusy(true); setMsg('');
    try {
      const d = await apiJson<{ policy?: LeavePolicy }>('/api/hr/settings', { method: 'PUT', body: JSON.stringify({ policy: draft }) });
      onSaved(d?.policy ?? draft);
      setEditing(false);
      setMsg('Policy saved.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'The policy could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">Default Leave Policy</div>
          <div className="panel-sub">{canEdit ? 'Days granted per employee each year' : 'Read-only · managed by HR administration'}</div>
        </div>
        {canEdit && !editing && !!policy && !error && <Button size="sm" variant="ghost" onClick={start}>Edit policy</Button>}
      </div>
      <div style={{ padding: '8px 14px 14px', fontSize: 12 }}>
        {error ? (
          <div>
            <div role="alert" style={{ color: 'var(--fac-danger)', marginBottom: 6 }}>{error}</div>
            <Button size="sm" variant="ghost" onClick={onRetry}>Retry</Button>
          </div>
        ) : !policy ? (
          <div style={{ color: 'var(--text-sub)' }}>Reading the leave policy…</div>
        ) : editing && draft ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {LEAVE_BUCKETS.map(k => (
                <div key={k}>
                  <label className="form-label" htmlFor={`leave-policy-${k}`}>{LEAVE_BUCKET_LABELS[k]}</label>
                  <input id={`leave-policy-${k}`} className="form-input" style={{ width: '100%' }} type="number"
                    min={0} max={LEAVE_POLICY_MAX_DAYS} step={1} value={draft[k]}
                    aria-label={`${LEAVE_BUCKET_LABELS[k]} policy days`}
                    onChange={e => setDraft({ ...draft, [k]: Number(e.target.value) })} />
                </div>
              ))}
            </div>
            {invalid && <div role="alert" style={{ color: 'var(--fac-danger)', marginTop: 6 }}>Days must be between 0 and {LEAVE_POLICY_MAX_DAYS}.</div>}
            <div className="form-actions" style={{ marginTop: 10 }}>
              <Button variant="secondary" onClick={() => { setEditing(false); setMsg(''); }}>Cancel</Button>
              <Button variant="primary" disabled={busy || invalid} onClick={save}>{busy ? 'Saving…' : 'Save Policy'}</Button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px' }}>
              <span style={{ fontWeight: 600 }}>Annual:</span><span className="td-mono">{policy.annual} days</span>
              <span style={{ fontWeight: 600 }}>Sick:</span><span className="td-mono">{policy.sick} days</span>
              <span style={{ fontWeight: 600 }}>Emergency:</span><span className="td-mono">{policy.emergency} days</span>
              <span style={{ fontWeight: 600 }}>Unpaid:</span><span className="td-mono">{policy.unpaid} days</span>
            </div>
            <div style={{ color: 'var(--text-sub)', marginTop: 8 }}>
              A new entitlement starts from these days. The days each employee actually holds are granted in Leave Management → Leave Balances.
            </div>
          </>
        )}
        {msg && <div role={msg === 'Policy saved.' ? 'status' : 'alert'} style={{ color: msg === 'Policy saved.' ? 'var(--text-sub)' : '#A32A22', marginTop: 8 }}>{msg}</div>}
      </div>
    </div>
  );
}
