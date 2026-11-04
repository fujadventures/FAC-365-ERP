'use client';

import HrAnalyticsDashboard from '@/components/modules/hr/HrAnalyticsDashboard';
import AttendanceCenter from '@/components/modules/hr/attendance/AttendanceCenter';
import EmployeeDocumentsCenter from '@/components/modules/hr/EmployeeDocumentsCenter';
import { useEmployeeDocuments } from '@/hooks/useEmployeeDocuments';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import StatTile from '@/components/ui/StatTile';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import PayrollWPS from '@/components/modules/PayrollWPS';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Button } from '@/components/ui/Button';
import { Plus, Users, ClipboardList, CalendarDays, UserCheck, Clock } from 'lucide-react';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEventType } from '@/components/ui/CalendarView';
import { EMPLOYEES } from '@/data/employees';
import { USERS } from '@/data/users';
import { DEPT_COLORS } from '@/data/constants';
import {
  INITIAL_ATTENDANCE, INITIAL_LEAVE_BALANCES, INITIAL_LEAVE_REQUESTS,
  INITIAL_SERVICE_REQUESTS, INITIAL_JOBS, INITIAL_CANDIDATES,
  INITIAL_PAYROLL, INITIAL_PERFORMANCES, INITIAL_HR_ACTIVITIES,
  INITIAL_HR_CALENDAR_EVENTS, DEPARTMENTS as STATIC_DEPARTMENTS,
  INITIAL_HR_REQUESTS, HR_REQ_TYPES,
} from '@/data/hr';
import type {
  Employee, AttendanceRecord, LeaveRequest, HRServiceRequest,
  JobPosting, Candidate, MonthlyPayroll, PerformanceReview,
  HRActivity, HRCalendarEvent, EmpLeaveBalance,
  HRDocRequest, HRReqType, HRReqPriority, HRReqStatus,
} from '@/types';
import { sanitizeRichHtml } from '@/lib/crypto';
import { apiFetch } from '@/lib/api-client';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface } from "@/components/ui/DashboardPrimitives";


type View = 'dashboard' | 'hr-dashboard' | 'employees' | 'documents' | 'attendance' | 'leave' | 'requests' | 'hr-requests' | 'approvals' | 'recruitment' | 'onboarding' | 'performance' | 'self-service' | 'payroll' | 'wps' | 'calendar' | 'exec-dashboard' | 'my-budget' | 'users' | 'settings';

/* Sidebar child id (hr-*) → internal view. Mirrors NAV_ITEMS children for 'hr'. */
const VIEW_MAP: Record<string, View> = {
  'hr': 'dashboard', 'hr-dashboard': 'hr-dashboard', 'hr-admin': 'dashboard',
  'hr-employees': 'employees', 'hr-documents': 'documents',
  'hr-attendance': 'attendance', 'hr-leave': 'leave', 'hr-requests': 'hr-requests',
  'hr-recruitment': 'recruitment', 'hr-onboarding': 'onboarding',
  'hr-performance': 'performance', 'hr-self-service': 'self-service',
  'hr-payroll': 'payroll', 'hr-wps': 'wps', 'hr-approvals': 'approvals',
  'hr-calendar': 'calendar', 'hr-executive': 'exec-dashboard',
  'hr-budget': 'my-budget', 'hr-users': 'users', 'hr-settings': 'settings',
};

/* Task-based navigation: 9 entries. Related screens become tabs inside each
   entry, so the sidebar stays focused on the work an HR user actually does. */
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard',   label: 'HR Dashboard',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'hr-dashboard', label: 'HR Analytics',       icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'employees',   label: 'Employees',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7.5" cy="6.5" r="2.5"/><path d="M2 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="13" cy="6.5" r="2"/><path d="M11 17c0-2.5 2-4 4.5-4S20 14.5 20 17"/></svg>' },
  { id: 'documents',   label: 'Documents',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><path d="M8 10h6M8 13h6"/></svg>' },
  { id: 'attendance',  label: 'Attendance',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m7 13 2 2 4-4"/></svg>' },
  { id: 'leave',       label: 'Leave Management',     icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m8 11 4 4"/><path d="m12 11-4 4"/></svg>' },
  { id: 'requests',    label: 'Service Requests',     icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'hr-requests', label: 'Doc Requests',         icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="14" height="14" rx="2"/><circle cx="10" cy="10" r="3"/><path d="M10 7v6M7 10h6"/></svg>' },
  { id: 'approvals',   label: 'Approvals',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M6.5 10.5l2.3 2.3 4.7-5"/></svg>' },
  { id: 'recruitment', label: 'Recruitment',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 6v8"/><path d="M6 10h8"/></svg>' },
  { id: 'onboarding',  label: 'Onboarding',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 17V9l7-5 7 5v8"/><path d="M8 17v-5h4v5"/></svg>' },
  { id: 'performance', label: 'Performance',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'self-service', label: 'Self-Service',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="7" r="3"/><path d="M4 17c0-3 2.7-5 6-5s6 2 6 5"/></svg>' },
  { id: 'payroll',     label: 'Payroll',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="4" width="18" height="12" rx="2"/><path d="M1 8h18"/><rect x="12" y="10" width="6" height="3" rx="1"/></svg>' },
  { id: 'wps',         label: 'Payroll & WPS',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="16" height="10" rx="2"/><path d="M2 9h16"/><circle cx="12" cy="12" r="1.5"/></svg>' },
  { id: 'calendar',    label: 'Calendar',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/></svg>' },
  { id: 'exec-dashboard', label: 'Executive View',    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 2v16M2 10h16"/><circle cx="10" cy="10" r="2"/></svg>' },
  { id: 'my-budget',   label: 'My Budget',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
  { id: 'users',       label: 'Users & Departments',  icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="8" r="3"/><path d="M5 17c0-3 2-5 5-5s5 2 5 5"/><rect x="2" y="3" width="16" height="14" rx="2"/></svg>' },
  { id: 'settings',    label: 'Settings',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="2.5"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/></svg>' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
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

/**
 * Dataset persisted to the server store (/api/data) and mirrored to
 * localStorage. Hydrates from the server on mount; every change is pushed up.
 */
function useHRDataset<T extends { id: string }>(table: string, lsKey: string, initial: T[], reloadKey?: unknown) {
  const [rows, setRows] = useState<T[]>(() => {
    if (typeof window === 'undefined') return initial;
    try { const s = localStorage.getItem(lsKey); return s ? (JSON.parse(s) as T[]) : initial; } catch { return initial; }
  });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = (attempt = 0): void => {
      apiFetch(`/api/data?table=${encodeURIComponent(table)}`)
        .then(r => {
          if (r.status === 401 && attempt < 3) { setTimeout(() => load(attempt + 1), 1500); return null; }
          return r.ok ? r.json() : null;
        })
        .then((d: unknown) => {
          if (cancelled) return;
          if (Array.isArray(d) && d.length) {
            const parsed = decodeRows<T>(d as Record<string, unknown>[]);
            setRows(parsed);
            try { localStorage.setItem(lsKey, JSON.stringify(parsed)); } catch { /* ignore */ }
          }
          setHydrated(true);
        })
        .catch(() => setHydrated(true));
    };
    load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, reloadKey]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(lsKey, JSON.stringify(rows)); } catch { /* ignore */ }
    }
    if (!hydrated) return;
    rows.forEach(row => {
      apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row as unknown as Record<string, unknown> }) }).catch(() => { /* offline → local cache */ });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, hydrated, table]);

  return { rows, setRows, hydrated };
}

const LS = {
  EMPLOYEES: 'hr_employees', ATTENDANCE: 'hr_attendance', LEAVES: 'hr_leaves',
  LEAVE_BALANCE: 'hr_leave_balance', SERVICE_REQ: 'hr_service_req', JOBS: 'hr_jobs',
  CANDIDATES: 'hr_candidates', PAYROLL: 'hr_payroll', PERFORMANCE: 'hr_performance',
  ACTIVITIES: 'hr_activities', CALENDAR: 'hr_calendar',
  HR_REQUESTS: 'hr_requests', EMP_DOCUMENTS: 'hr_emp_documents',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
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
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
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
    ${sanitizeRichHtml(bodyHtml)}<div class="footer"><p style="text-align:center;font-size:11px;color:#888;margin-top:24px;border-top:1px solid #e2e8f0;padding-top:12px">HR Module · Fujairah Adventures Centre ERP</p></div>
    <script>window.print()</script></body></html>`);
  w.document.close();
};

export default function HR() {
  const { currentUser, setEmployees, syncEmpDocuments, activeModule } = useERP();
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);

  const [view, setView] = useState<View>(() => VIEW_MAP[activeModule as string] || 'dashboard');
  /* Deep-link: sidebar child ids (hr-*) map onto the internal view. */
  useEffect(() => {
    const mapped = VIEW_MAP[activeModule as string];
    if (mapped) setView(mapped);
  }, [activeModule]);
  const th: React.CSSProperties = { padding: '8px 10px', fontWeight: 600, fontSize: 11, textAlign: 'left', color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' };

  const [hrEmployees, setHrEmployees] = useState<Employee[]>(() => loadPersisted(LS.EMPLOYEES, EMPLOYEES));
  const [attendanceReloadKey, setAttendanceReloadKey] = useState(0);
  const { rows: attendance, setRows: setAttendance } = useHRDataset<AttendanceRecord>('attendance', LS.ATTENDANCE, INITIAL_ATTENDANCE, attendanceReloadKey);
  const { rows: leaveRequests, setRows: setLeaveRequests } = useHRDataset<LeaveRequest>('leave_requests', LS.LEAVES, INITIAL_LEAVE_REQUESTS);
  const [leaveBalances, setLeaveBalances] = useState<Record<string, EmpLeaveBalance>>(() => loadPersisted(LS.LEAVE_BALANCE, INITIAL_LEAVE_BALANCES));
  const { rows: serviceRequests, setRows: setServiceRequests } = useHRDataset<HRServiceRequest>('hr_service_requests', LS.SERVICE_REQ, INITIAL_SERVICE_REQUESTS);
  const { rows: jobs, setRows: setJobs } = useHRDataset<JobPosting>('job_postings', LS.JOBS, INITIAL_JOBS);
  const { rows: candidates, setRows: setCandidates } = useHRDataset<Candidate>('candidates', LS.CANDIDATES, INITIAL_CANDIDATES);
  const { rows: payrolls, setRows: setPayrolls } = useHRDataset<MonthlyPayroll>('payroll', LS.PAYROLL, INITIAL_PAYROLL);
  const { rows: performances, setRows: setPerformances } = useHRDataset<PerformanceReview>('performance_reviews', LS.PERFORMANCE, INITIAL_PERFORMANCES);
  const [activities, setActivities] = useState<HRActivity[]>(() => loadPersisted(LS.ACTIVITIES, INITIAL_HR_ACTIVITIES));
  const [calendarEvents, setCalendarEvents] = useState<HRCalendarEvent[]>(() => loadPersisted(LS.CALENDAR, INITIAL_HR_CALENDAR_EVENTS));
  const { rows: hrRequests, setRows: setHrRequests } = useHRDataset<HRDocRequest>('hr_doc_requests', LS.HR_REQUESTS, INITIAL_HR_REQUESTS);
  // Documents are loaded through the guarded employee-file API (permission
  // filtered + audited); they are never read from the generic data endpoint.
  const { documents: empDocuments, loading: empDocsLoading, error: empDocsError, reload: reloadEmpDocuments } = useEmployeeDocuments();

  useEffect(() => { savePersisted(LS.EMPLOYEES, hrEmployees); }, [hrEmployees]);
  useEffect(() => { setEmployees(hrEmployees); }, [hrEmployees, setEmployees]);
  useEffect(() => { savePersisted(LS.LEAVE_BALANCE, leaveBalances); }, [leaveBalances]);
  useEffect(() => { savePersisted(LS.ACTIVITIES, activities); }, [activities]);
  useEffect(() => { savePersisted(LS.CALENDAR, calendarEvents); }, [calendarEvents]);
  useEffect(() => { syncEmpDocuments(empDocuments); }, [empDocuments, syncEmpDocuments]);

  const [showForm, setShowForm] = useState<'employee' | 'leave' | 'service' | 'job' | 'candidate' | 'payroll' | 'performance' | 'attendance' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [leaveTab, setLeaveTab] = useState<'requests' | 'balances'>('requests');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [jobFilter, setJobFilter] = useState<string>('all');
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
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

  const isHRAdmin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'HR' || currentUser?.dept === 'Human Resources' || currentUser?.role === 'Manager';
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const addActivity = useCallback((type: HRActivity['type'], desc: string, user: string, details: string) => {
    setActivities(prev => [{ id: `HA-${Date.now()}`, date: now(), type, description: desc, user, details }, ...prev]);
  }, []);

  const updateLeaveBalance = useCallback((empId: string, type: string, field: 'used' | 'pending', delta: number) => {
    setLeaveBalances(prev => {
      const b = prev[empId];
      if (!b) return prev;
      const key = type === 'Annual Leave' ? 'annual' : type === 'Sick Leave' ? 'sick' : type === 'Emergency Leave' ? 'emergency' : 'unpaid';
      return { ...prev, [empId]: { ...b, [key]: { ...b[key], [field]: b[key][field] + delta } } };
    });
  }, []);

  const activeCount = useMemo(() => hrEmployees.filter(e => e.status === 'Active').length, [hrEmployees]);
  const pendingLeaveCount = useMemo(() => leaveRequests.filter(r => r.status === 'Pending').length, [leaveRequests]);
  const pendingServiceCount = useMemo(() => serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved').length, [serviceRequests]);
  const todayAttendees = useMemo(() => attendance.filter(a => a.date === today()), [attendance]);
  const newJoiners = useMemo(() => hrEmployees.filter(e => e.join >= `${new Date().getFullYear()}-01-01`).length, [hrEmployees]);

  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const hrStats = [
    { icon: <Users size={18}/>, val: hrEmployees.length, lbl: 'Total Employees', color: '#005172' },
    { icon: <UserCheck size={18}/>, val: activeCount, lbl: 'Active Employees', color: '#2E6B4F' },
    { icon: <CalendarDays size={18}/>, val: pendingLeaveCount, lbl: 'Pending Leave', color: '#C46A35' },
    { icon: <ClipboardList size={18}/>, val: pendingServiceCount, lbl: 'HR Requests Pending', color: '#0A3E56' },
    { icon: <Clock size={18}/>, val: todayAttendees.length, lbl: 'Today Present', color: '#006B97' },
  ];

  /* Screens grouped under one sidebar entry render as tabs above the content. */
  const groupTabs: { id: View; label: string }[] =
    view === 'dashboard' || view === 'hr-dashboard'
      ? [{ id: 'dashboard', label: 'Overview' }, { id: 'hr-dashboard', label: 'HR Analytics' }]
      : view === 'employees' || view === 'onboarding' || view === 'documents'
      ? [{ id: 'employees', label: 'Employees' }, { id: 'onboarding', label: 'Onboarding' }, { id: 'documents', label: 'Documents' }]
      : view === 'attendance' || view === 'leave' || view === 'calendar'
      ? [{ id: 'attendance', label: 'Attendance' }, { id: 'leave', label: 'Leave' }, { id: 'calendar', label: 'HR Calendar' }]
      : view === 'payroll' || view === 'wps'
      ? [{ id: 'payroll', label: 'Payroll' }, { id: 'wps', label: 'WPS' }]
      : view === 'requests' || view === 'hr-requests'
      ? [{ id: 'requests', label: 'Service Requests' }, { id: 'hr-requests', label: 'Document Requests' }]
      : [];

  /* Highlight the sidebar entry that owns the current tab. */
  const navView: View =
    view === 'hr-dashboard' ? 'dashboard'
    : view === 'onboarding' || view === 'documents' ? 'employees'
    : view === 'leave' || view === 'calendar' ? 'attendance'
    : view === 'wps' ? 'payroll'
    : view === 'hr-requests' ? 'requests'
    : view;

  return (
    <div>
      <ModuleHeader moduleId="hr" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">HR Module</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)}>
              <span dangerouslySetInnerHTML={{ __html: v.icon }} />
              <span style={{flex:1}}>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>
          

          {view === 'dashboard' && (
            <DashboardSurface><>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 16 }}>
                {hrStats.map((s, i) => (
                  <StatTile
                    key={s.lbl}
                    icon={s.icon}
                    value={s.val}
                    label={s.lbl}
                    iconBg={s.color + '14'}
                    iconColor={s.color}
                    caption={s.lbl === 'Total Employees' ? hrEmployees.length + ' on record' : undefined}
                  />
                ))}
              </div>
              <DepartmentKpiDeck department="HR" sources={{presentToday:attendance.filter(r=>r.date===today()&&r.status==='Present'),absentToday:attendance.filter(r=>r.date===today()&&r.status==='Absent'),lateToday:attendance.filter(r=>r.date===today()&&r.status==='Late'),leaves:leaveRequests,requests:serviceRequests,onboarding:serviceRequests.filter(r=>r.type==='Onboarding'),jobs,documents:empDocuments,candidates,documentRequests:hrRequests}}/>
            </></DashboardSurface>
          )}

          {/* ─── EMPLOYEES ─── */}
          {view === 'employees' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Employee Management ({hrEmployees.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Employee Directory', `<table><thead><tr><th>ID</th><th>Name</th><th>Dept</th><th>Role</th><th>Status</th><th>Email</th><th>Phone</th><th>Join Date</th></tr></thead>
                    <tbody>${hrEmployees.map(e => `<tr><td>${e.id}</td><td>${e.name}</td><td>${e.dept}</td><td>${e.role}</td><td><span class="badge badge-${e.status === 'Active' ? 'green' : e.status === 'On Leave' ? 'gold' : 'gray'}">${e.status}</span></td><td>${e.email}</td><td>${e.phone}</td><td>${e.join}</td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('employee'); }}>+ Add Employee</button>}
                </div>
              </div>

              {/* Dept filter */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                <button className="btn-sm" style={{ background: !selectedDept ? 'var(--burnt-lt)' : 'transparent', color: !selectedDept ? 'var(--burnt)' : 'var(--text-sub)' }} onClick={() => setSelectedDept(null)}>All</button>
                {DEPARTMENTS.map(d => {
                  const count = hrEmployees.filter(e => e.dept === d).length;
                  return count > 0 && (
                    <button key={d} className="btn-sm" style={{ background: selectedDept === d ? 'var(--burnt-lt)' : 'transparent', color: selectedDept === d ? 'var(--burnt)' : 'var(--text-sub)' }}
                      onClick={() => setSelectedDept(selectedDept === d ? null : d)}>
                      {d} <span style={{ opacity: 0.6 }}>({count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Employee Grid */}
              <div className="emp-grid">
                {(selectedDept ? hrEmployees.filter(e => e.dept === selectedDept) : hrEmployees).map(emp => (
                  <div key={emp.id} className="emp-card" style={{ cursor: 'pointer', position: 'relative' }}
                    onClick={() => { setEditId(emp.id); setShowForm('employee'); }}>
                    <div className="emp-avatar" style={{ background: emp.color || '#005172' }}>{initials(emp.name)}</div>
                    <div className="emp-name">{emp.name}</div>
                    <div className="emp-role" style={{ fontSize: 10 }}>{emp.role}</div>
                    <div className="emp-dept" style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 12, fontSize: 9, fontWeight: 600, background: (DEPT_COLORS[emp.dept] || '#D1D5DB') + '20', color: DEPT_COLORS[emp.dept] || '#6B7280' }}>{emp.dept}</div>
                    <div className="emp-status">{statusBadge(emp.status)}</div>
                    <button
                      className="btn-sm"
                      title={`Open ${emp.name}'s document folder`}
                      style={{ marginTop: 8, fontSize: 9, padding: '2px 8px' }}
                      onClick={e => {
                        e.stopPropagation();
                        setDocEmpFilter(emp.id);
                        setView('documents');
                      }}
                    >
                      📁 Documents ({empDocuments.filter(d => d.empId === emp.id).length})
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── ATTENDANCE — enterprise Attendance Center (five views, one engine) ─── */}
          {view === 'attendance' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
                {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('attendance'); }}>+ Record</button>}
              </div>
              <AttendanceCenter
                attendance={attendance}
                hrEmployees={hrEmployees}
                leaveRequests={leaveRequests}
                deptNames={DEPARTMENTS}
                isHRAdmin={isHRAdmin}
                currentUser={currentUser}
                onRecordsChanged={() => setAttendanceReloadKey(k => k + 1)}
              />
            </>
          )}

          {/* ─── LEAVE MANAGEMENT ─── */}
          {view === 'leave' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Leave Management</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Leave Requests', `<table><thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Status</th></tr></thead>
                    <tbody>${leaveRequests.map(r => `<tr><td>${r.empName}</td><td>${r.type}</td><td>${r.from}</td><td>${r.to}</td><td>${r.days}</td><td><span class="badge badge-${r.status === 'Approved' ? 'green' : r.status === 'Rejected' ? 'red' : 'gold'}">${r.status}</span></td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('leave'); }}>+ New Leave</button>
                </div>
              </div>

              {/* Tabs */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                <button className="btn-sm" style={{ background: leaveTab === 'requests' ? 'var(--burnt-lt)' : 'transparent', color: leaveTab === 'requests' ? 'var(--burnt)' : 'var(--text-sub)' }} onClick={() => setLeaveTab('requests')}> Requests ({leaveRequests.length})</button>
                <button className="btn-sm" style={{ background: leaveTab === 'balances' ? 'var(--burnt-lt)' : 'transparent', color: leaveTab === 'balances' ? 'var(--burnt)' : 'var(--text-sub)' }} onClick={() => setLeaveTab('balances')}> Leave Balances</button>
              </div>

              {leaveTab === 'requests' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {leaveRequests.map(lr => (
                    <div key={lr.id} className="card" style={{ borderLeft: `4px solid ${lr.status === 'Approved' ? '#2E6B4F' : lr.status === 'Rejected' ? '#A32A22' : '#C46A35'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-main)' }}>{lr.empName}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}>{lr.dept} — {lr.type} ({lr.days} day{lr.days > 1 ? 's' : ''})</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{lr.from} → {lr.to}</div>
                          {lr.reason && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2, fontStyle: 'italic' }}>"{lr.reason}"</div>}
                          {lr.managerApproval && <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}> Manager: {lr.managerApproval.by} on {lr.managerApproval.date}</div>}
                          {lr.hrReview && <div style={{ fontSize: 10, color: 'var(--muted)' }}> HR: {lr.hrReview.by} on {lr.hrReview.date}</div>}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                          <div>{statusBadge(lr.status)}</div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {lr.status === 'Pending' && isManager && (
                              <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F', fontSize: 10 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                                  updateLeaveBalance(lr.empId, lr.type, 'pending', -lr.days);
                                  addActivity('Leave', `Manager approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id}`);
                                }}> Approve</button>
                            )}
                            {lr.status === 'Manager Approved' && isHRAdmin && (
                              <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F', fontSize: 10 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Approved', hrReview: { by: currentUser?.name || '', date: today() } } : x));
                                  updateLeaveBalance(lr.empId, lr.type, 'used', lr.days);
                                  addActivity('Leave', `Leave approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id} HR reviewed`);
                                }}> HR Review</button>
                            )}
                            {lr.status === 'Pending' && isManager && (
                              <button className="btn-sm" style={{ background: '#fee2e2', color: '#A32A22', fontSize: 10 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Rejected' } : x));
                                  updateLeaveBalance(lr.empId, lr.type, 'pending', -lr.days);
                                }}> Reject</button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {leaveTab === 'balances' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {hrEmployees.filter(emp => leaveBalances[emp.id]).map(emp => {
                    const b = leaveBalances[emp.id];
                    return (
                      <div key={emp.id} className="card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                          <div className="emp-avatar" style={{ background: emp.color || '#005172', width: 30, height: 30, fontSize: 11 }}>{initials(emp.name)}</div>
                          <div><div style={{ fontWeight: 600, fontSize: 13 }}>{emp.name}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{emp.dept}</div></div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, fontSize: 11 }}>
                          {(['annual', 'sick', 'emergency', 'unpaid'] as const).map(k => (
                            <div key={k} className="card-sm" style={{ padding: 8 }}>
                              <div style={{ fontWeight: 700, fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div>
                              <div style={{ fontSize: 16, fontWeight: 700, color: '#005172' }}>{b[k].total - b[k].used}</div>
                              <div style={{ fontSize: 10, color: 'var(--muted)' }}>{b[k].used} used · {b[k].pending} pending</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ─── HR REQUESTS ─── */}
          {view === 'requests' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> HR Service Requests ({serviceRequests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('HR Service Requests', `<table><thead><tr><th>ID</th><th>Employee</th><th>Type</th><th>Status</th><th>Date</th></tr></thead>
                    <tbody>${serviceRequests.map(r => `<tr><td>${r.id}</td><td>${r.empName}</td><td>${r.type}</td><td><span class="badge badge-${r.status === 'Completed' ? 'green' : r.status === 'Rejected' ? 'red' : 'gold'}">${r.status}</span></td><td>${r.submittedDate}</td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('service'); }}>+ New Request</button>
                </div>
              </div>

              {/* Filter */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'Pending', 'Manager Approved', 'HR Processing', 'Completed', 'Rejected'].map(f => (
                  <button key={f} className="btn-sm"
                    style={{ background: serviceFilter === f ? 'var(--burnt-lt)' : 'transparent', color: serviceFilter === f ? 'var(--burnt)' : 'var(--text-sub)' }}
                    onClick={() => setServiceFilter(f)}>{f === 'all' ? 'All' : f}</button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(serviceFilter === 'all' ? serviceRequests : serviceRequests.filter(r => r.status === serviceFilter)).map(sr => (
                  <div key={sr.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{sr.type}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{sr.empName} — {sr.dept}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sr.details}</div>
                        {sr.managerApproval && <div style={{ fontSize: 10, color: 'var(--muted)' }}> Manager: {sr.managerApproval.by} ({sr.managerApproval.date})</div>}
                        {sr.hrApproval && <div style={{ fontSize: 10, color: 'var(--muted)' }}> HR: {sr.hrApproval.by} ({sr.hrApproval.date})</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {statusBadge(sr.status)}
                        {sr.status === 'Pending' && isManager && sr.requiresManager && (
                          <>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F', fontSize: 9 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                              addActivity('Request', `Manager approved: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> Manager</button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#A32A22', fontSize: 9 }} onClick={() => setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Rejected' } : x))}></button>
                          </>
                        )}
                        {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && (
                          <>
                            <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af', fontSize: 9 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: sr.requiresManager ? 'Manager Approved' : 'HR Processing', hrApproval: sr.requiresManager ? null : { by: currentUser?.name || '', date: today() }, managerApproval: sr.requiresManager ? { by: '', date: '' } : null } : x));
                              addActivity('Request', `HR processing: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> HR Process</button>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F', fontSize: 9 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Completed', hrApproval: { by: currentUser?.name || '', date: today() }, completedDate: today() } : x));
                              addActivity('Document', `Request completed: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> Complete</button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── RECRUITMENT ─── */}
          {view === 'recruitment' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Recruitment</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Job Openings', `<table><thead><tr><th>Title</th><th>Dept</th><th>Type</th><th>Openings</th><th>Status</th></tr></thead>
                    <tbody>${jobs.map(j => `<tr><td>${j.title}</td><td>${j.department}</td><td>${j.type}</td><td>${j.openings}</td><td><span class="badge badge-${j.status === 'Open' ? 'green' : 'gray'}">${j.status}</span></td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('job'); }}>+ New Job</button>}
                </div>
              </div>

              {/* Job Filters */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                {['all', 'Open', 'Closed', 'On Hold'].map(f => (
                  <button key={f} className="btn-sm"
                    style={{ background: jobFilter === f ? 'var(--burnt-lt)' : 'transparent', color: jobFilter === f ? 'var(--burnt)' : 'var(--text-sub)' }}
                    onClick={() => setJobFilter(f)}>{f === 'all' ? 'All Jobs' : f}</button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(jobFilter === 'all' ? jobs : jobs.filter(j => j.status === jobFilter)).map(job => {
                  const jobCandidates = candidates.filter(c => c.jobId === job.id);
                  return (
                    <div key={job.id} className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{job.title}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{job.department} · {job.type} · {job.experience} exp · {job.salaryRange}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{job.description}</div>
                          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>
                             {job.requiredSkills.join(', ')} ·  {job.openings} opening{job.openings > 1 ? 's' : ''} ·  {job.postedDate}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          {statusBadge(job.status)}
                          {isHRAdmin && <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(job.id); setShowForm('job'); }}></button>}
                        </div>
                      </div>
                      {/* Candidates for this job */}
                      {jobCandidates.length > 0 && (
                        <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6, color: 'var(--text-sub)' }}>Candidates ({jobCandidates.length})</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {jobCandidates.map(c => (
                              <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                                <div>
                                  <span style={{ fontWeight: 600 }}>{c.name}</span>
                                  <span style={{ color: 'var(--text-sub)', marginLeft: 6 }}>{c.email}</span>
                                  <span style={{ color: 'var(--muted)', marginLeft: 6 }}> {c.appliedDate}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                  {statusBadge(c.interviewStatus)}
                                  {c.interviewDate && <span style={{ fontSize: 10, color: 'var(--muted)' }}> {c.interviewDate}</span>}
                                  {c.rating > 0 && <span style={{ fontSize: 10, color: '#C46A35' }}> {c.rating}/5</span>}
                                  {isHRAdmin && c.interviewStatus !== 'Hired' && c.interviewStatus !== 'Rejected' && (
                                    <select className="form-select" style={{ fontSize: 9, width: 90, padding: '2px 4px' }} value={c.interviewStatus}
                                      onChange={e => setCandidates(prev => prev.map(x => x.id === c.id ? { ...x, interviewStatus: e.target.value as Candidate['interviewStatus'] } : x))}>
                                      <option value="New">New</option><option value="Shortlisted">Shortlisted</option>
                                      <option value="Interviewed">Interviewed</option><option value="Offer Made">Offer Made</option>
                                      <option value="Hired">Hired</option><option value="Rejected">Rejected</option>
                                    </select>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {isHRAdmin && (
                        <div style={{ marginTop: 8 }}>
                          <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px' }} onClick={() => { setEditId(job.id); setShowForm('candidate'); }}>+ Add Candidate</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ─── PAYROLL ─── */}
          {view === 'payroll' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Payroll Management</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select className="form-select" style={{ width: 80, fontSize: 11, padding: '4px 6px' }} value={payrollMonth} onChange={e => setPayrollMonth(Number(e.target.value))}>
                    {monthNames.map((m, i) => <option key={i} value={i}>{m}</option>)}
                  </select>
                  <select className="form-select" style={{ width: 70, fontSize: 11, padding: '4px 6px' }} value={payrollYear} onChange={e => setPayrollYear(Number(e.target.value))}>
                    {[2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <button className="btn-sm" onClick={() => {
                    const recs = payrolls.filter(p => p.month === payrollMonth + 1 && p.year === payrollYear);
                    printContent(`Payroll — ${monthNames[payrollMonth]} ${payrollYear}`, `<table><thead><tr><th>Employee</th><th>Basic</th><th>Allowances</th><th>Overtime</th><th>Bonus</th><th>Deductions</th><th>Net Pay</th><th>Status</th></tr></thead>
                    <tbody>${recs.map(p => `<tr><td>${p.empName}</td><td>${formatCurrency(p.basic)}</td><td>${formatCurrency(p.allowances)}</td><td>${formatCurrency(p.overtime)}</td><td>${formatCurrency(p.bonus)}</td><td>${formatCurrency(p.deductions)}</td><td><strong>${formatCurrency(p.netPay)}</strong></td><td><span class="badge badge-${p.status === 'Paid' ? 'green' : p.status === 'Processed' ? 'blue' : 'gray'}">${p.status}</span></td></tr>`).join('')}</tbody></table>
                    <div class="section"><h3>Summary</h3><p>Total Payroll: ${formatCurrency(recs.reduce((s, p) => s + p.netPay, 0))} · ${recs.length} employees</p></div>`);
                  }}></button>
                  {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('payroll'); }}>+ Add Payroll</button>}
                </div>
              </div>

              {/* Summary Cards */}
              {(() => {
                const monthRecs = payrolls.filter(p => p.month === payrollMonth + 1 && p.year === payrollYear);
                const totalPayroll = monthRecs.reduce((s, p) => s + p.netPay, 0);
                const totalBonus = monthRecs.reduce((s, p) => s + p.bonus, 0);
                const totalOvertime = monthRecs.reduce((s, p) => s + p.overtime, 0);
                const paid = monthRecs.filter(p => p.status === 'Paid').length;
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 16 }}>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #005172' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#005172' }}>{formatCurrency(totalPayroll)}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Total Payroll</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #2E6B4F' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#2E6B4F' }}>{monthRecs.length}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Employees</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A35' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#C46A35' }}>{formatCurrency(totalBonus)}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Total Bonus</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #0A3E56' }}><div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#0A3E56' }}>{paid}/{monthRecs.length}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Paid</div></div>
                  </div>
                );
              })()}

              {/* Payroll Records */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {payrolls.filter(p => p.month === payrollMonth + 1 && p.year === payrollYear).map(p => (
                  <div key={p.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{p.empName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{p.dept}</div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11 }}>
                          <span>Basic: <strong>{formatCurrency(p.basic)}</strong></span>
                          <span>Allowances: <strong>{formatCurrency(p.allowances)}</strong></span>
                          <span>Overtime: <strong>{formatCurrency(p.overtime)}</strong></span>
                          <span>Bonus: <strong style={{ color: '#2E6B4F' }}>{formatCurrency(p.bonus)}</strong></span>
                          <span>Deductions: <strong style={{ color: '#A32A22' }}>-{formatCurrency(p.deductions)}</strong></span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: '#005172' }}>{formatCurrency(p.netPay)}</div>
                        {statusBadge(p.status)}
                        <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }} onClick={() => {
                          printContent('Salary Slip', `<div style="border:2px solid #005172;padding:24px;max-width:600px;margin:0 auto;">
                            <h1 style="text-align:center;font-size:18px;border-bottom:2px solid #005172;padding-bottom:10px">Fujairah Adventures Centre</h1>
                            <h2 style="text-align:center;font-size:14px;margin:10px 0">Salary Slip — ${monthNames[p.month - 1]} ${p.year}</h2>
                            <table style="margin:16px 0"><tr><td style="font-weight:700">Employee:</td><td>${p.empName}</td><td style="font-weight:700">Department:</td><td>${p.dept}</td></tr></table>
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
                        }}> Slip</button>
                        {isHRAdmin && p.status === 'Processed' && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F', fontSize: 9 }} onClick={() => {
                            setPayrolls(prev => prev.map(x => x.id === p.id ? { ...x, status: 'Paid', paymentDate: today() } : x));
                            addActivity('Payroll', `Salary paid: ${p.empName}`, currentUser?.name || '', `${monthNames[p.month - 1]} ${p.year}`);
                          }}> Mark Paid</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {payrolls.filter(p => p.month === payrollMonth + 1 && p.year === payrollYear).length === 0 && (
                  <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No payroll records for {monthNames[payrollMonth]} {payrollYear}</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── PERFORMANCE ─── */}
          {view === 'performance' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Performance Management (KPI & Reviews)</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Performance Reviews', `<table><thead><tr><th>Employee</th><th>Dept</th><th>Period</th><th>KPI Score</th><th>Rating</th><th>Targets</th></tr></thead>
                    <tbody>${performances.map(p => `<tr><td>${p.empName}</td><td>${p.dept}</td><td>${monthNames[p.month - 1]} ${p.year}</td><td>${p.kpiScore}%</td><td><span class="badge badge-${p.rating === 'Excellent' ? 'green' : p.rating === 'Good' ? 'blue' : p.rating === 'Average' ? 'gold' : 'red'}">${p.rating}</span></td><td>${p.targetsAchieved}/${p.targetsTotal}</td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('performance'); }}>+ New Review</button>}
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
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #2E6B4F' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#2E6B4F' }}>{exc}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Excellent</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #005172' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#005172' }}>{good}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Good</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A35' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#C46A35' }}>{avg}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Average</div></div>
                    <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #A32A22' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#A32A22' }}>{ni}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Needs Improv.</div></div>
                  </div>
                );
              })()}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {performances.map(pr => (
                  <div key={pr.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>{pr.empName}</span>
                          <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{pr.dept}</span>
                          <span style={{ fontSize: 10, color: 'var(--muted)' }}>{monthNames[pr.month - 1]} {pr.year}</span>
                        </div>
                        {/* Score bar */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                          <div style={{ flex: 1, height: 10, background: 'var(--border)', borderRadius: 6, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${pr.kpiScore}%`, background: pr.kpiScore >= 90 ? '#2E6B4F' : pr.kpiScore >= 75 ? '#005172' : pr.kpiScore >= 60 ? '#C46A35' : '#A32A22', borderRadius: 6 }} />
                          </div>
                          <span style={{ fontSize: 16, fontWeight: 700, color: pr.kpiScore >= 90 ? '#2E6B4F' : pr.kpiScore >= 75 ? '#005172' : '#C46A35' }}>{pr.kpiScore}%</span>
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11 }}>
                          <span> Targets: {pr.targetsAchieved}/{pr.targetsTotal}</span>
                          <span> Reviewed by: {pr.reviewedBy}</span>
                          <span> {pr.reviewDate}</span>
                        </div>
                        {pr.managerFeedback && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 4, fontStyle: 'italic' }}>"{pr.managerFeedback}"</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {statusBadge(pr.rating)}
                        {isHRAdmin && <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(pr.id); setShowForm('performance'); }}></button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <CalendarView
              moduleName="HR"
              lsKey="hr_calendar"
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
                  <div className="panel-sub">{USERS.length} total accounts</div>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr>
                    <th>User</th><th>Username</th><th>Role</th><th>Department</th><th>Email</th><th>Status</th>
                  </tr></thead>
                  <tbody>
                    {USERS.map(u => (
                      <tr key={u.id}>
                        <td style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="avatar" style={{ width: 28, height: 28, fontSize: 10, background: u.role === 'Super Admin' ? 'linear-gradient(135deg,#A32A22,#13262D)' : u.role === 'Manager' ? 'linear-gradient(135deg,#A85622,#7A3B15)' : 'linear-gradient(135deg,#005172,#006B97)' }}>{u.avatar}</div>
                          <span style={{ fontWeight: 600, fontSize: 12 }}>{u.name}</span>
                        </td>
                        <td className="td-mono" style={{ fontSize: 11 }}>{u.username}</td>
                        <td><span className={`status-tag ${u.role === 'Super Admin' ? 'tag-rejected' : u.role === 'Manager' ? 'tag-progress' : 'tag-pending'}`} style={{ fontSize: 9 }}>{u.role}</span></td>
                        <td className="td-sub" style={{ fontSize: 11 }}>{u.dept}</td>
                        <td style={{ fontSize: 11, color: 'var(--text-sub)' }}>{u.email}</td>
                        <td><span className={`status-tag ${u.status === 'Active' ? 'tag-completed' : 'tag-draft'}`} style={{ fontSize: 9 }}>{u.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
                <button className="btn-primary" onClick={() => setReqTab('new-request')}>+ New Request</button>
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                <button className={`btn-sm ${reqTab === 'my-requests' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setReqTab('my-requests')}>My Requests</button>
                <button className={`btn-sm ${reqTab === 'all-requests' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setReqTab('all-requests')}>All Requests {isHRAdmin ? `(${hrRequests.length})` : ''}</button>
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
                  <div className="form-actions"><button className="btn-secondary" onClick={() => setReqTab('my-requests')}>Cancel</button><button className="btn-primary" onClick={submitReq} disabled={!fReq.type || !fReq.subject}>Submit Request</button></div>
                </div>
              </div>)}

              {reqTab !== 'new-request' && (<>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
                  <input className="form-input" style={{ width: 180, fontSize: 11, padding: '4px 8px' }} placeholder="Search requests..." value={reqFilter} onChange={e => setReqFilter(e.target.value)} />
                  <select className="form-select" style={{ width: 'auto', fontSize: 11, padding: '4px 8px' }} value={reqTypeFilter} onChange={e => setReqTypeFilter(e.target.value)}><option value=''>All Types</option>{HR_REQ_TYPES.map(t => <option key={t.id} value={t.label}>{t.label}</option>)}</select>
                  <select className="form-select" style={{ width: 'auto', fontSize: 11, padding: '4px 8px' }} value={reqStatusFilter} onChange={e => setReqStatusFilter(e.target.value)}><option value=''>All Status</option><option>Draft</option><option>Submitted</option><option>HR Review</option><option>Manager Approval</option><option>Approved</option><option>In Progress</option><option>Completed</option><option>Closed</option><option>Rejected</option></select>
                  <input className="form-input" type="date" style={{ width: 130, fontSize: 11, padding: '4px 6px' }} value={reqDateFrom} onChange={e => setReqDateFrom(e.target.value)} placeholder="From" />
                  <input className="form-input" type="date" style={{ width: 130, fontSize: 11, padding: '4px 6px' }} value={reqDateTo} onChange={e => setReqDateTo(e.target.value)} placeholder="To" />
                  <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>{filteredReqs.length} requests</span>
                </div>

                {reqTab === 'my-requests' && (<DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 8, marginBottom: 14 }}>
                  <DashboardMetric className='kpi-card k1' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.total}</div><div data-metric-label className='kpi-label'>Total</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k2' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.pending}</div><div data-metric-label className='kpi-label'>Pending</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k3' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.approved}</div><div data-metric-label className='kpi-label'>Approved</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k4' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.rejected}</div><div data-metric-label className='kpi-label'>Rejected</div></DashboardMetric>
                  <DashboardMetric className='kpi-card k5' style={{ padding: 10, textAlign: 'center' }}><div data-metric-value className='kpi-value' style={{ fontSize: 20 }}>{reqStats.completed}</div><div data-metric-label className='kpi-label'>Completed</div></DashboardMetric>
                </DashboardMetricGrid>)}

                <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                    <th style={{ ...th, width: 100 }}>Req #</th><th style={th}>Type</th><th style={th}>Subject</th><th style={{ ...th, textAlign: 'center' }}>Priority</th><th style={{ ...th, textAlign: 'center' }}>Date</th><th style={{ ...th, textAlign: 'center' }}>Status</th><th style={{ ...th, textAlign: 'center' }}>Actions</th>
                  </tr></thead>
                  <tbody>{filteredReqs.map(r => (
                    <tr key={r.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelectedReq(selectedReq?.id === r.id ? null : r)}>
                      <td className="td-mono" style={{ fontSize: 10 }}>{r.reqNo}</td>
                      <td style={{ fontSize: 11 }}>{r.type}</td>
                      <td style={{ fontSize: 11, fontWeight: 600 }}>{r.subject}</td>
                      <td style={{ textAlign: 'center' }}><span className={`badge ${r.priority === 'Urgent' ? 'badge-red' : r.priority === 'High' ? 'badge-gold' : r.priority === 'Normal' ? 'badge-blue' : 'badge-gray'}`} style={{ fontSize: 9 }}>{r.priority}</span></td>
                      <td style={{ textAlign: 'center', fontSize: 10 }}>{r.submittedDate}</td>
                      <td style={{ textAlign: 'center' }}><span className={`badge ${r.status === 'Approved' || r.status === 'Completed' || r.status === 'Closed' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 9 }}>{r.status}</span></td>
                      <td style={{ textAlign: 'center' }}>
                        <button className="btn-sm" style={{ background: '#005172', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={e => { e.stopPropagation(); setSelectedReq(selectedReq?.id === r.id ? null : r); }}>👁</button>
                        {isHRAdmin && (r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval') && <>
                          <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff', fontSize: 9, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: r.status === 'Submitted' ? 'HR Review' as HRReqStatus : r.status === 'HR Review' ? 'Approved' as HRReqStatus : 'Approved' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Reviewed' } } : x)); }}>✓</button>
                          <button className="btn-sm" style={{ background: '#A32A22', color: '#fff', fontSize: 9, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason, hrReview: { by: currentUser?.name || '', date: today(), comment: reason } } : x)); }}>✕</button>
                        </>}
                      </td>
                    </tr>
                  ))}</tbody></table></div>
                {filteredReqs.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No requests found</div>}
              </>)}

              {selectedReq && (() => { const r = selectedReq; return (
                <div className="modal-overlay" onClick={() => setSelectedReq(null)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, padding: 0, borderRadius: 12, maxHeight: '80vh', overflow: 'auto' }}>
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
                      <span style={{ color: '#8C9A9E' }}>Priority:</span><span><span className={`badge ${r.priority === 'Urgent' ? 'badge-red' : r.priority === 'High' ? 'badge-gold' : r.priority === 'Normal' ? 'badge-blue' : 'badge-gray'}`} style={{ fontSize: 9 }}>{r.priority}</span></span>
                      <span style={{ color: '#8C9A9E' }}>Status:</span><span><span className={`badge ${r.status === 'Approved' || r.status === 'Completed' || r.status === 'Closed' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 9 }}>{r.status}</span></span>
                      <span style={{ color: '#8C9A9E' }}>Submitted:</span><span>{r.submittedDate}</span>
                      {r.completedDate && <><span style={{ color: '#8C9A9E' }}>Completed:</span><span>{r.completedDate}</span></>}
                    </div>
                    {r.description && <div style={{ marginBottom: 10, padding: 10, background: '#F8F6F3', borderRadius: 8, fontSize: 12 }}><strong>Description:</strong><p style={{ margin: '4px 0 0', color: 'var(--text-sub)' }}>{r.description}</p></div>}
                    {r.remarks && <div style={{ marginBottom: 10, fontSize: 12 }}><strong>Remarks:</strong> {r.remarks}</div>}
                    {r.rejectionReason && <div style={{ marginBottom: 10, padding: 8, background: '#FEF2F2', borderRadius: 8, border: '1px solid #FCA5A5', fontSize: 12 }}><strong style={{ color: '#A32A22' }}>Rejection Reason:</strong> {r.rejectionReason}</div>}
                    {r.hrReview && <div style={{ marginBottom: 10, padding: 8, background: '#F0FDF4', borderRadius: 8, border: '1px solid #BBF7D0', fontSize: 11 }}><strong>HR Review:</strong> {r.hrReview.comment} — <em>{r.hrReview.by}, {r.hrReview.date}</em></div>}
                    {r.managerApproval && <div style={{ marginBottom: 10, padding: 8, background: '#EFF6FF', borderRadius: 8, border: '1px solid #BFDBFE', fontSize: 11 }}><strong>Manager Approval:</strong> {r.managerApproval.comment} — <em>{r.managerApproval.by}, {r.managerApproval.date}</em></div>}
                    {r.comments.length > 0 && <div style={{ marginBottom: 10 }}><strong style={{ fontSize: 12 }}>Comments</strong>{r.comments.map((c, i) => <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}><strong>{c.by}</strong> <span style={{ color: 'var(--text-sub)', fontSize: 10 }}>({c.date})</span><p style={{ margin: '2px 0 0' }}>{c.text}</p></div>)}</div>}
                    {isHRAdmin && <div style={{ display: 'flex', gap: 6, marginTop: 12 }}><input className="form-input" style={{ flex: 1, fontSize: 11, padding: '6px 8px' }} placeholder="Add comment..." value={reqComment} onChange={e => setReqComment(e.target.value)} />
                      <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => { if (reqComment.trim()) { setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, comments: [...x.comments, { by: currentUser?.name || '', date: today(), text: reqComment }] } : x)); setReqComment(''); } }}>Send</button></div>}
                    {r.attachments.length > 0 && <div style={{ marginTop: 10 }}><strong style={{ fontSize: 12 }}>Attachments</strong>{r.attachments.map((a, i) => <div key={i} style={{ fontSize: 11, padding: '4px 0', color: '#005172' }}>📎 {a.name} ({(a.size / 1024).toFixed(1)} KB)</div>)}</div>}
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 14 }}>
                      {isHRAdmin && r.status === 'Submitted' && <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'HR Review' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Under review' } } : x))}>Move to HR Review</button>}
                      {isHRAdmin && r.status === 'HR Review' && <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved' as HRReqStatus } : x))}>Approve</button>}
                      {isHRAdmin && r.status === 'Approved' && <button className="btn-sm" style={{ background: '#0A3E56', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'In Progress' as HRReqStatus } : x))}>Start Processing</button>}
                      {isHRAdmin && r.status === 'In Progress' && <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Completed' as HRReqStatus, completedDate: today() } : x))}>Mark Completed</button>}
                      {isHRAdmin && r.status === 'Completed' && <button className="btn-sm" style={{ background: '#13262D', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Closed' as HRReqStatus } : x))}>Close Request</button>}
                      {isHRAdmin && r.status !== 'Rejected' && r.status !== 'Closed' && <button className="btn-sm" style={{ background: '#A32A22', color: '#fff' }} onClick={() => { const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason } : x)); }}>Reject</button>}
                    </div>
                  </div>
                </div></div>)})()}
            </div>);
          })()}

          {view === 'hr-dashboard' && (() => {
            const pendingReqs = hrRequests.filter(r => r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval');
            const completedReqs = hrRequests.filter(r => r.status === 'Completed' || r.status === 'Closed');
            const avgTime = completedReqs.length > 0 ? Math.round(completedReqs.reduce((s, r) => s + (r.completedDate && r.submittedDate ? (new Date(r.completedDate).getTime() - new Date(r.submittedDate).getTime()) / 86400000 : 0), 0) / completedReqs.length) : 0;
            const todayReqs = hrRequests.filter(r => r.submittedDate === today());
            const deptStats = [...new Set(hrRequests.map(r => r.dept))].map(d => ({ dept: d, count: hrRequests.filter(r => r.dept === d).length }));
            const typeStats = [...new Set(hrRequests.map(r => r.type))].map(t => ({ type: t, count: hrRequests.filter(r => r.type === t).length })).sort((a, b) => b.count - a.count);
            const monthlyReqs = Array.from({ length: 12 }, (_, i) => { const m = (i + 1).toString().padStart(2, '0'); return { month: m, count: hrRequests.filter(r => r.submittedDate.slice(5, 7) === m).length }; });
            const expiringDocs = empDocuments.filter(d => d.status === 'Expiring Soon' || d.status === 'Expired');
            const missingDocs = hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id));
            return (<div>
              <HrAnalyticsDashboard employees={hrEmployees} attendance={attendance} leaves={leaveRequests} serviceRequests={serviceRequests} documentRequests={hrRequests} jobs={jobs} candidates={candidates} performances={performances} payroll={isHRAdmin?payrolls:[]} calendar={calendarEvents} canReview={isHRAdmin} canViewPayroll={isHRAdmin} onNavigate={setView} onDepartment={department=>{setSelectedDept(department);setView('employees')}} onReview={(kind,id)=>{if(kind==='leave'){setLeaveTab('requests');setView('leave')}else if(kind==='service'){setServiceFilter('all');setView('requests')}else{setSelectedReq(hrRequests.find(r=>r.id===id)||null);setView('hr-requests')}}}/>

              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 16 }}>
                <DashboardMetric className='kpi-card k1' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{pendingReqs.length}</div><div data-metric-label className='kpi-label'>Pending Requests</div></DashboardMetric>
                <DashboardMetric className='kpi-card k2' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{todayReqs.length}</div><div data-metric-label className='kpi-label'>Approved Today</div></DashboardMetric>
                <DashboardMetric className='kpi-card k3' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{hrRequests.filter(r => r.status === 'Rejected').length}</div><div data-metric-label className='kpi-label'>Rejected</div></DashboardMetric>
                <DashboardMetric className='kpi-card k4' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{completedReqs.length}</div><div data-metric-label className='kpi-label'>Completed</div></DashboardMetric>
                <DashboardMetric className='kpi-card k5' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{avgTime}d</div><div data-metric-label className='kpi-label'>Avg Processing</div></DashboardMetric>
                <DashboardMetric className='kpi-card k6' style={{ padding: 14 }}><div data-metric-value className='kpi-value'>{expiringDocs.length}</div><div data-metric-label className='kpi-label'>Expiring Docs</div></DashboardMetric>
              </DashboardMetricGrid>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Requests by Department</div>
                  {deptStats.slice(0, 8).map(d => { const max = Math.max(...deptStats.map(x => x.count), 1); return (<div key={d.dept} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 10 }}><span style={{ minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.dept}</span><div style={{ flex: 1, height: 10, background: '#DAD7CB', borderRadius: 5, overflow: 'hidden' }}><div style={{ height: '100%', background: '#005172', borderRadius: 5, width: `${(d.count / max) * 100}%` }} /></div><span style={{ fontWeight: 700, minWidth: 20, textAlign: 'right' }}>{d.count}</span></div>); })}
                  {deptStats.length === 0 && <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-sub)', fontSize: 11 }}>No data</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#A85622', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Top Request Types</div>
                  {typeStats.slice(0, 8).map(t => { const max = Math.max(...typeStats.map(x => x.count), 1); return (<div key={t.type} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 10 }}><span style={{ minWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.type}</span><div style={{ flex: 1, height: 10, background: '#DAD7CB', borderRadius: 5, overflow: 'hidden' }}><div style={{ height: '100%', background: '#A85622', borderRadius: 5, width: `${(t.count / max) * 100}%` }} /></div><span style={{ fontWeight: 700, minWidth: 20, textAlign: 'right' }}>{t.count}</span></div>); })}
                  {typeStats.length === 0 && <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-sub)', fontSize: 11 }}>No data</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#2E6B4F', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Monthly HR Requests</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 80, padding: '4px 0' }}>
                    {monthlyReqs.map((m, i) => (<div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', background: 'linear-gradient(to top, #2E6B4F, #2D8A5E)', height: Math.max(3, (m.count / Math.max(1, ...monthlyReqs.map(x => x.count))) * 70), borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                      <span style={{ fontSize: 7, color: 'var(--text-sub)' }}>{['J','F','M','A','M','J','J','A','S','O','N','D'][i]}</span>
                    </div>))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#A32A22', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Document Compliance</div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Document Compliance Rate</span><span style={{ fontWeight: 700 }}>{hrEmployees.length > 0 ? Math.round(((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100) : 0}%</span></div>
                    <div style={{ height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', background: hrEmployees.length > 0 && missingDocs.length < hrEmployees.length / 2 ? '#2E6B4F' : '#A32A22', borderRadius: 6, width: `${hrEmployees.length > 0 ? ((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100 : 0}%` }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginTop: 8, marginBottom: 6 }}>Expiry Alerts</div>
                  <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                    <thead><tr style={{ background: 'var(--table-head)', borderBottom: '1px solid var(--card-border)' }}><th style={{ padding: '4px 6px', textAlign: 'left' }}>Document</th><th style={{ padding: '4px 6px', textAlign: 'center' }}>Status</th><th style={{ padding: '4px 6px', textAlign: 'center' }}>Expiry</th></tr></thead>
                    <tbody>{expiringDocs.slice(0, 8).map(d => (
                      <tr key={d.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '4px 6px', fontWeight: 600 }}>{d.name}</td>
                        <td style={{ padding: '4px 6px', textAlign: 'center' }}><span className={`badge ${d.status === 'Expired' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 8 }}>{d.status}</span></td>
                        <td style={{ padding: '4px 6px', textAlign: 'center' }}>{d.expiryDate}</td>
                      </tr>
                    ))}</tbody></table></div>
                  {expiringDocs.length === 0 && <div style={{ textAlign: 'center', padding: 12, color: 'var(--text-sub)', fontSize: 11 }}>All documents compliant</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#13262D', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Expiry Monitoring</div>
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
                      <span style={{ flex: 1, fontSize: 11 }}>{s.label}</span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: s.color }}>{s.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>);
          })()}

          {view === 'exec-dashboard' && (() => {
            const activeEmployees = hrEmployees.filter(e => e.status === 'Active');
            const activeVisas = activeEmployees.length;
            const hrOpenReqs = hrRequests.filter(r => r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected');
            const hrCompletedReqs = hrRequests.filter(r => r.status === 'Completed' || r.status === 'Closed');
            const avgResTime = hrCompletedReqs.length > 0 ? Math.round(hrCompletedReqs.reduce((s, r) => s + (r.completedDate && r.submittedDate ? (new Date(r.completedDate).getTime() - new Date(r.submittedDate).getTime()) / 86400000 : 0), 0) / hrCompletedReqs.length) : 0;
            const deptHrStats = [...new Set(hrRequests.map(r => r.dept))].map(d => ({ dept: d, total: hrRequests.filter(r => r.dept === d).length, pending: hrRequests.filter(r => r.dept === d && r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected').length }));
            const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const monthlyTrend = Array.from({ length: 12 }, (_, i) => { const m = (i + 1).toString().padStart(2, '0'); return { month: monthNames[i], count: hrRequests.filter(r => r.submittedDate.slice(5, 7) === m).length }; });
            const maxMonth = Math.max(...monthlyTrend.map(x => x.count), 1);
            const expiringSoon = empDocuments.filter(d => d.status === 'Expiring Soon' || d.status === 'Expired');
            const complianceRate = hrEmployees.length > 0 ? Math.round(((hrEmployees.length - hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id)).length) / hrEmployees.length) * 100) : 0;
            return (<div>
              <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 16 }}>
                <DashboardMetric className='kpi-card k1' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{activeEmployees.length}</div><div data-metric-label className='kpi-label'>Total Employees</div></DashboardMetric>
                <DashboardMetric className='kpi-card k2' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{activeVisas}</div><div data-metric-label className='kpi-label'>Active Visas</div></DashboardMetric>
                <DashboardMetric className='kpi-card k3' style={{ padding: 16 }}><div data-metric-value className='kpi-value'>{expiringSoon.length}</div><div data-metric-label className='kpi-label'>Visas Expiring Soon</div></DashboardMetric>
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
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Department-wise HR Requests</div>
                  {deptHrStats.slice(0, 10).map(d => { const max = Math.max(...deptHrStats.map(x => x.total), 1); return (<div key={d.dept} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 10 }}><span style={{ minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.dept}</span><div style={{ flex: 1, height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden', display: 'flex' }}><div style={{ height: '100%', background: '#005172', width: `${(d.total / max) * 100}%` }} /></div><span style={{ fontWeight: 700, minWidth: 16, textAlign: 'right', fontSize: 10 }}>{d.total}</span></div>); })}
                  {deptHrStats.length === 0 && <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-sub)', fontSize: 11 }}>No data</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#2E6B4F', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Monthly HR Trends</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 90, padding: '4px 0' }}>
                    {monthlyTrend.map((m, i) => (<div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', background: 'linear-gradient(to top, #2E6B4F, #2D8A5E)', height: Math.max(3, (m.count / maxMonth) * 80), borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                      <span style={{ fontSize: 7, color: 'var(--text-sub)' }}>{m.month.slice(0, 3)}</span>
                    </div>))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#13262D', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Employee Document Compliance</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ position: 'relative', width: 80, height: 80 }}>
                      <svg viewBox="0 0 36 36" style={{ width: 80, height: 80 }}>
                        <path d="M18 2a16 16 0 1 1 0 32 16 16 0 0 1 0-32" fill="none" stroke="#DAD7CB" strokeWidth="3" />
                        <path d="M18 2a16 16 0 0 1 16 16" fill="none" stroke={complianceRate >= 80 ? '#2E6B4F' : complianceRate >= 50 ? '#C46A35' : '#A32A22'} strokeWidth="3" strokeDasharray={`${complianceRate}, 100`} />
                      </svg>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: 18, fontWeight: 800, color: complianceRate >= 80 ? '#2E6B4F' : complianceRate >= 50 ? '#C46A35' : '#A32A22' }}>{complianceRate}%</div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Employees with documents</span><span style={{ fontWeight: 700 }}>{hrEmployees.length - hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id)).length}/{hrEmployees.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Expiring / Expired documents</span><span style={{ fontWeight: 700, color: '#A32A22' }}>{expiringSoon.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}><span>Total documents on file</span><span style={{ fontWeight: 700 }}>{empDocuments.length}</span></div>
                    </div>
                  </div>
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Reports</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button className="btn-sm" style={{ background: '#13262D', color: '#fff', fontSize: 10 }} onClick={() => { const csv = [['Name','Dept','Role','Email','Status'], ...hrEmployees.map(e => [e.name, e.dept, e.role, e.email, e.status])].map(r => r.join(',')).join('\n'); const b = new Blob([csv], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'hr_employees_report.csv'; a.click(); }}>⬇ Export Employee Report</button>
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
                <button className="btn-sm" onClick={() => {
                  const rows = [
                    ...leaveQueue.map(r => `<tr><td>Leave</td><td>${r.empName}</td><td>${r.type}</td><td>${r.days}</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                    ...serviceQueue.map(r => `<tr><td>Service</td><td>${r.empName}</td><td>${r.type}</td><td>—</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                    ...docQueue.map(r => `<tr><td>Document</td><td>${r.empName}</td><td>${r.type}</td><td>—</td><td>${r.status}</td><td>${r.submittedDate}</td></tr>`),
                  ];
                  printContent('Pending Approvals', `<table><thead><tr><th>Type</th><th>Employee</th><th>Subject / Type</th><th>Days</th><th>Status</th><th>Submitted</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
                }}>🖨 Print</button>
              </div>

              <div className="panel">
                <div className="panel-head"><div><div className="panel-title">Leave Approvals</div><div className="panel-sub">{leaveQueue.length} awaiting action</div></div></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {leaveQueue.map(lr => (
                    <div key={lr.id} className="card" style={{ borderLeft: lr.status === 'Pending' ? '4px solid #C46A35' : '4px solid #1e40af' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{lr.empName} <span style={{ fontWeight: 400, color: 'var(--text-sub)', fontSize: 11 }}>— {lr.dept}</span></div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{lr.type} · {lr.days} day{lr.days > 1 ? 's' : ''} · {lr.from} → {lr.to}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {statusBadge(lr.status)}
                          {lr.status === 'Pending' && isManager && <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }} onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                            updateLeaveBalance(lr.empId, lr.type, 'pending', -lr.days);
                            addActivity('Leave', `Manager approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', lr.id);
                          }}>✓ Manager</button>}
                          {lr.status === 'Pending' && isManager && <button className="btn-sm" style={{ background: '#fee2e2', color: '#A32A22' }} onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Rejected' } : x));
                            updateLeaveBalance(lr.empId, lr.type, 'pending', -lr.days);
                            addActivity('Leave', `Rejected: ${lr.empName} (${lr.type})`, currentUser?.name || '', lr.id);
                          }}>✕ Reject</button>}
                          {lr.status === 'Manager Approved' && isHRAdmin && <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }} onClick={() => {
                            setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Approved', hrReview: { by: currentUser?.name || '', date: today() } } : x));
                            updateLeaveBalance(lr.empId, lr.type, 'used', lr.days);
                            addActivity('Leave', `Leave approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id} HR reviewed`);
                          }}>✓ HR Review</button>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {leaveQueue.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>✅ No leave requests awaiting approval</div>}
                </div>
              </div>

              <div className="panel" style={{ marginTop: 12 }}>
                <div className="panel-head"><div><div className="panel-title">Service Request Approvals</div><div className="panel-sub">{serviceQueue.length} awaiting action</div></div></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {serviceQueue.map(sr => (
                    <div key={sr.id} className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{sr.type} <span style={{ fontWeight: 400, color: 'var(--text-sub)', fontSize: 11 }}>— {sr.empName} ({sr.dept})</span></div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sr.details}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {statusBadge(sr.status)}
                          {sr.status === 'Pending' && isManager && sr.requiresManager && <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }} onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Request', `Manager approved: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>✓ Manager</button>}
                          {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af' }} onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: sr.requiresManager ? 'Manager Approved' : 'HR Processing', hrApproval: sr.requiresManager ? null : { by: currentUser?.name || '', date: today() }, managerApproval: sr.requiresManager ? { by: '', date: '' } : null } : x));
                            addActivity('Request', `HR processing: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>HR Process</button>}
                          {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }} onClick={() => {
                            setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Completed', hrApproval: { by: currentUser?.name || '', date: today() }, completedDate: today() } : x));
                            addActivity('Document', `Request completed: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                          }}>✓ Complete</button>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {serviceQueue.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>✅ No service requests awaiting approval</div>}
                </div>
              </div>

              <div className="panel" style={{ marginTop: 12 }}>
                <div className="panel-head"><div><div className="panel-title">Document Requests</div><div className="panel-sub">{docQueue.length} in review pipeline</div></div></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {docQueue.map(r => (
                    <div key={r.id} className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', cursor: 'pointer' }} onClick={() => setSelectedReq(r)}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{r.reqNo} · {r.subject} <span style={{ fontWeight: 400, color: 'var(--text-sub)', fontSize: 11 }}>— {r.empName}</span></div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.type} · submitted {r.submittedDate}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {statusBadge(r.status)}
                          {isHRAdmin && r.status === 'Submitted' && <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af' }} onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'HR Review' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Under review' } } : x)); }}>→ HR Review</button>}
                          {isHRAdmin && (r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval') && <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Approved' } } : x)); }}>✓</button>}
                          {isHRAdmin && <button className="btn-sm" style={{ background: '#A32A22', color: '#fff' }} onClick={e => { e.stopPropagation(); const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason, hrReview: { by: currentUser?.name || '', date: today(), comment: reason } } : x)); }}>✕</button>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {docQueue.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>✅ No document requests in review</div>}
                </div>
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
          {view === 'onboarding' && <HROnboardingView th={th} hrEmployees={hrEmployees} serviceRequests={serviceRequests} setServiceRequests={setServiceRequests} isHRAdmin={isHRAdmin} statusBadge={statusBadge} initials={initials} />}

          {/* ─── SELF-SERVICE ─── */}
          {view === 'self-service' && <HRSelfServiceView th={th} hrEmployees={hrEmployees} serviceRequests={serviceRequests} hrRequests={hrRequests} payrolls={payrolls} attendance={attendance} leaveBalances={leaveBalances} startNewRequest={() => { setEditId(null); setShowForm('service'); }} statusBadge={statusBadge} setView={setView} />}

          {/* ─── PAYROLL & WPS ─── */}
          {view === 'wps' && <PayrollWPS />}

          {/* ─── SETTINGS ─── */}
          {view === 'settings' && <HRSettingsView th={th} hrEmployees={hrEmployees} DEPARTMENTS={DEPARTMENTS} jobs={jobs} HR_REQ_TYPES={HR_REQ_TYPES} />}

        </div>
      </div>

      {/* ─── FORMS ─── */}

      {/* Employee Form */}
      {showForm === 'employee' && (
        <EmployeeForm
          editEmployee={editId ? hrEmployees.find(e => e.id === editId) || null : null}
          employees={hrEmployees}
          onSave={(emp) => {
            if (editId) {
              setHrEmployees(prev => prev.map(x => x.id === editId ? emp : x));
            } else {
              setHrEmployees(prev => [{ ...emp, id: `E${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            }
            setShowForm(null); setEditId(null);
            addActivity('Employee', editId ? `Employee updated: ${emp.name}` : `Employee added: ${emp.name}`, currentUser?.name || '', `${emp.dept}`);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {/* Leave Form */}
      {showForm === 'leave' && (
        <LeaveForm
          employees={hrEmployees}
          leaveBalances={leaveBalances}
          onSave={(lv) => {
            setLeaveRequests(prev => [{ ...lv, id: `LV-${String(prev.length + 1).padStart(3, '0')}`, status: 'Pending', managerApproval: null, hrReview: null, submittedBy: currentUser?.name || '', submittedDate: today() }, ...prev]);
            updateLeaveBalance(lv.empId, lv.type, 'pending', lv.days);
            setShowForm(null);
            addActivity('Leave', `Leave requested: ${lv.empName} (${lv.type})`, currentUser?.name || '', `${lv.days} days`);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {/* Service Request Form */}
      {showForm === 'service' && (
        <ServiceRequestForm
          employees={hrEmployees}
          onSave={(sr) => {
            setServiceRequests(prev => [{ ...sr, id: `SR-${String(prev.length + 1).padStart(3, '0')}`, status: 'Pending', managerApproval: null, hrApproval: null, submittedBy: currentUser?.name || '', submittedDate: today(), completedDate: '' }, ...prev]);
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
          onSave={(job) => {
            if (editId) {
              setJobs(prev => prev.map(x => x.id === editId ? { ...x, ...job } : x));
            } else {
              setJobs(prev => [{ ...job, id: `JOB-${String(prev.length + 1).padStart(3, '0')}`, postedBy: currentUser?.name || '', postedDate: today() } as JobPosting, ...prev]);
            }
            setShowForm(null); setEditId(null);
            addActivity('Recruitment', editId ? `Job updated: ${job.title}` : `Job posted: ${job.title}`, currentUser?.name || '', job.department);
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
            setCandidates(prev => [{ ...cand, id: `CAN-${String(prev.length + 1).padStart(3, '0')}`, appliedDate: today() }, ...prev]);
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
            setPayrolls(prev => [{ ...p, id: `PAY-${String(prev.length + 1).padStart(3, '0')}`, status: 'Draft', paymentDate: '', slipData: '' }, ...prev]);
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
          onSave={(pr) => {
            if (editId) {
              setPerformances(prev => prev.map(x => x.id === editId ? { ...x, ...pr } : x));
            } else {
              setPerformances(prev => [{ ...pr, id: `PRF-${String(prev.length + 1).padStart(3, '0')}` } as PerformanceReview, ...prev]);
            }
            setShowForm(null); setEditId(null);
            addActivity('Employee', `Performance review: ${pr.empName} (${pr.rating})`, currentUser?.name || '', `${pr.kpiScore}%`);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {/* Attendance Form */}
      {showForm === 'attendance' && (
        <AttendanceForm
          employees={hrEmployees}
          onSave={(a) => {
            setAttendance(prev => [a, ...prev]);
            setShowForm(null);
            addActivity('Attendance', `Attendance recorded: ${hrEmployees.find(e => e.id === a.empId)?.name || a.empId}`, currentUser?.name || '', a.date);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

    </div>
  );
}

/* ─── INLINE FORM COMPONENTS ─── */

function EmployeeForm({ editEmployee, employees, onSave, onClose }: {
  editEmployee: Employee | null; employees: Employee[]; onSave: (e: Employee) => void; onClose: () => void;
}) {
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);
  const [name, setName] = useState(editEmployee?.name || '');
  const [dept, setDept] = useState(editEmployee?.dept || '');
  const [role, setRole] = useState(editEmployee?.role || '');
  const [email, setEmail] = useState(editEmployee?.email || '');
  const [phone, setPhone] = useState(editEmployee?.phone || '');
  const [status, setStatus] = useState(editEmployee?.status || 'Active');
  const [nationality, setNationality] = useState(editEmployee?.nationality || 'UAE');
  const [visa, setVisa] = useState(editEmployee?.visa || 'Citizen');
  const [join, setJoin] = useState(editEmployee?.join || '');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !dept || !role) return;
    onSave({
      id: editEmployee?.id || '', name, dept, role, nationality, visa, status, email, phone, join,
      tasks: editEmployee?.tasks || 0, perf: editEmployee?.perf || 0,
      color: editEmployee?.color || ['#005172','#2E6B4F','#C46A35','#0A3E56','#A85622','#7A3B15','#A32A22','#13262D'][Math.floor(Math.random() * 8)],
      access: editEmployee?.access || {}, description, files: [...files, ...filesB, ...filesC],
    });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editEmployee ? ' Edit Employee' : ' Add Employee'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Full Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Department *</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)} required>
                <option value="">Select</option>
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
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
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editEmployee ? 'Update' : 'Add Employee'}</button></div>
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
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const days = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1);
  const bl = empId ? leaveBalances[empId] : null;
  const balKey = type === 'Annual Leave' ? 'annual' : type === 'Sick Leave' ? 'sick' : type === 'Emergency Leave' ? 'emergency' : 'unpaid';
  const remaining = bl ? bl[balKey].total - bl[balKey].used - bl[balKey].pending : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || days <= 0) return;
    if (days > remaining) { alert(`Insufficient ${type} balance. Remaining: ${remaining} days`); return; }
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', type, from, to, days, reason, description, files: [...files, ...filesB, ...filesC] });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Leave Request</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Leave Type *</label>
            <select className="form-select" value={type} onChange={e => setType(e.target.value as typeof type)}>
              {(['Annual Leave', 'Sick Leave', 'Emergency Leave', 'Unpaid Leave'] as const).map(t => (
                <option key={t} value={t}>{t}{bl ? ` (Balance: ${remaining})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">From *</label><input className="form-input" type="date" value={from} onChange={e => setFrom(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">To *</label><input className="form-input" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} required /></div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 8 }}> {days} day{days > 1 ? 's' : ''} ·  Remaining {type} balance: {remaining} days</div>
          <div className="form-group"><label className="form-label">Reason</label><textarea className="form-input" rows={3} value={reason} onChange={e => setReason(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Leave</button></div>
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
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !details) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', type, details, requiresManager: type === 'Attendance Correction' || type === 'Resignation', files: [...files, ...filesB, ...filesC] });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Service Request</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Request</button></div>
        </form>
      </div>
    </div>
  );
}

function JobForm({ editJob, onSave, onClose }: {
  editJob: JobPosting | null; onSave: (j: Omit<JobPosting, 'id' | 'postedBy' | 'postedDate'>) => void; onClose: () => void;
}) {
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);
  const [title, setTitle] = useState(editJob?.title || '');
  const [department, setDepartment] = useState(editJob?.department || '');
  const [skills, setSkills] = useState(editJob?.requiredSkills.join(', ') || '');
  const [experience, setExperience] = useState(editJob?.experience || '');
  const [type, setType] = useState(editJob?.type || 'Full-time');
  const [openings, setOpenings] = useState(editJob?.openings || 1);
  const [salaryRange, setSalaryRange] = useState(editJob?.salaryRange || '');
  const [description, setDescription] = useState(editJob?.description || '');
  const [status, setStatus] = useState(editJob?.status || 'Open');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !department) return;
    onSave({
      title, department, requiredSkills: skills.split(',').map(s => s.trim()).filter(Boolean),
      experience, type: type as JobPosting['type'], openings, salaryRange, status: status as JobPosting['status'], description, files: [...files, ...filesB, ...filesC],
    });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editJob ? ' Edit Job' : ' Post New Job'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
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
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editJob ? 'Update' : 'Post Job'}</button></div>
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
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !selectedJob) return;
    onSave({ jobId: selectedJob, name, email, phone, cvName, cvData: '', interviewDate, interviewStatus: 'New', feedback, rating: 0, description, files: [...files, ...filesB, ...filesC] });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Add Candidate</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Job *</label>
            <select className="form-select" value={selectedJob} onChange={e => setSelectedJob(e.target.value)} required>
              {jobs.map(j => <option key={j.id} value={j.id}>{j.title} ({j.department})</option>)}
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
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Add Candidate</button></div>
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
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const netPay = basic + allowances + overtime + bonus - deductions;
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || basic <= 0) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', month, year, basic, allowances, overtime, bonus, deductions, netPay, description, files: [...files, ...filesB, ...filesC] });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Add Payroll Record</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <div style={{ fontSize: 14, fontWeight: 700, color: '#005172', marginBottom: 12 }}>Net Pay: {formatCurrency(netPay)}</div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Save Payroll</button></div>
        </form>
      </div>
    </div>
  );
}

function PerformanceForm({ editReview, employees, onSave, onClose }: {
  editReview: PerformanceReview | null; employees: Employee[]; onSave: (p: Omit<PerformanceReview, 'id'>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(editReview?.empId || employees[0]?.id || '');
  const [month, setMonth] = useState(editReview?.month || new Date().getMonth() + 1);
  const [year, setYear] = useState(editReview?.year || new Date().getFullYear());
  const [kpiScore, setKpiScore] = useState(editReview?.kpiScore || 0);
  const [feedback, setFeedback] = useState(editReview?.managerFeedback || '');
  const [targetsAchieved, setTargetsAchieved] = useState(editReview?.targetsAchieved || 0);
  const [targetsTotal, setTargetsTotal] = useState(editReview?.targetsTotal || 0);
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const rating = kpiScore >= 90 ? 'Excellent' : kpiScore >= 75 ? 'Good' : kpiScore >= 60 ? 'Average' : 'Needs Improvement';
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || kpiScore <= 0) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', month, year, kpiScore, managerFeedback: feedback, rating: rating as PerformanceReview['rating'], targetsAchieved, targetsTotal, reviewedBy: '', reviewDate: today(), description, files: [...files, ...filesB, ...filesC] });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editReview ? ' Edit Review' : ' New Performance Review'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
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
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
          <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editReview ? 'Update' : 'Save Review'}</button></div>
        </form>
      </div>
    </div>
  );
}

function AttendanceForm({ employees, onSave, onClose }: {
  employees: Employee[]; onSave: (a: AttendanceRecord) => void; onClose: () => void;
}) {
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
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !date) return;
    const isLate = checkIn > '08:00';
    const isEarly = checkOut < '16:00';
    const overtime = Math.max(0, calc('16:00', checkOut));
    onSave({ id: `ATT-${Date.now()}`, empId, date, checkIn, checkOut, totalHours, late: isLate, early: isEarly, overtime, status });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Record Attendance</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Record</button></div>
        </form>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   HR SUB-VIEWS  (documents · onboarding · self-service · settings)
   ═══════════════════════════════════════════════════════════════════════════════ */

function HROnboardingView({ th, hrEmployees, serviceRequests, setServiceRequests, isHRAdmin, statusBadge, initials }: {
  th: React.CSSProperties; hrEmployees: Employee[]; serviceRequests: HRServiceRequest[];
  setServiceRequests: React.Dispatch<React.SetStateAction<HRServiceRequest[]>>;
  isHRAdmin: boolean; statusBadge: (s: string) => React.ReactNode; initials: (n: string) => string;
}) {
  const hires90 = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 90);
    const c = cutoff.toISOString().slice(0, 10);
    return hrEmployees.filter(e => e.join && e.join >= c).sort((a, b) => b.join.localeCompare(a.join));
  }, [hrEmployees]);
  const onboardReqs = serviceRequests.filter(r => r.type === 'Onboarding');
  const probationEnd = (join: string) => {
    try { const d = new Date(join); d.setDate(d.getDate() + 90); return d.toISOString().slice(0, 10); } catch { return '—'; }
  };

  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
      <div className="section-label" style={{ margin: 0 }}> Onboarding & New Joiners</div>
      <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>New hires within the last 90 days · probation ends after 3 months</span>
    </div>

    <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 14 }}>
      <DashboardMetric className="kpi-card k1" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{hires90.length}</div><div data-metric-label className="kpi-label">Joiners (90 Days)</div></DashboardMetric>
      <DashboardMetric className="kpi-card k2" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{onboardReqs.length}</div><div data-metric-label className="kpi-label">Onboarding Requests</div></DashboardMetric>
      <DashboardMetric className="kpi-card k5" style={{ textAlign: 'center' }}><div data-metric-value className="kpi-value" style={{ fontSize: 22 }}>{onboardReqs.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length}</div><div data-metric-label className="kpi-label">Onboarding Open</div></DashboardMetric>
    </DashboardMetricGrid>

    <div className="panel" style={{ marginBottom: 12 }}>
      <div className="panel-head"><div><div className="panel-title">New Joiners</div><div className="panel-sub">{hires90.length} recent hires</div></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {hires90.map(e => {
          const docCount = 0; /* documents listed in Documents view */
          const selfOnboard = onboardReqs.find(r => r.empId === e.id);
          return (
            <div key={e.id} className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div className="emp-avatar" style={{ background: e.color || '#005172', width: 34, height: 34, fontSize: 12 }}>{initials(e.name)}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{e.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{e.role} · {e.dept}</div>
                </div>
                {statusBadge(e.status)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 10px', fontSize: 11 }}>
                <span style={{ color: 'var(--text-sub)' }}>Joined:</span><span>{e.join}</span>
                <span style={{ color: 'var(--text-sub)' }}>Probation ends:</span><span>{probationEnd(e.join)}</span>
                <span style={{ color: 'var(--text-sub)' }}>Onboarding request:</span>
                <span>{selfOnboard ? <>{selfOnboard.type} — {statusBadge(selfOnboard.status)}</> : 'None submitted'}</span>
              </div>
              {docCount > 0 && <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 6 }}>{docCount} document(s) on file</div>}
            </div>
          );
        })}
      </div>
      {hires90.length === 0 && <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-sub)', fontSize: 12 }}>No employees have joined in the last 90 days. New employee records with recent join dates appear here automatically.</div>}
    </div>

    <div className="panel">
      <div className="panel-head"><div><div className="panel-title">Onboarding Service Requests</div><div className="panel-sub">Type "Onboarding" requests</div></div></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {onboardReqs.map(r => (
          <div key={r.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{r.empName} <span style={{ fontWeight: 400, color: 'var(--text-sub)', fontSize: 11 }}>— {r.dept}</span></div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.details || '—'} · submitted {r.submittedDate}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {statusBadge(r.status)}
                {isHRAdmin && r.status !== 'Completed' && r.status !== 'Rejected' && <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }} onClick={() =>
                  setServiceRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Completed', hrApproval: { by: 'Onboarding', date: today() }, completedDate: today() } : x))
                }>✓ Complete</button>}
              </div>
            </div>
          </div>
        ))}
        {onboardReqs.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>No onboarding requests submitted. Employees or HR can raise one via Service Requests.</div>}
      </div>
    </div>
  </>);
}

function HRSelfServiceView({ th, hrEmployees, serviceRequests, hrRequests, payrolls, attendance, leaveBalances, startNewRequest, statusBadge, setView }: {
  th: React.CSSProperties; hrEmployees: Employee[]; serviceRequests: HRServiceRequest[]; hrRequests: HRDocRequest[];
  payrolls: MonthlyPayroll[]; attendance: AttendanceRecord[]; leaveBalances: Record<string, EmpLeaveBalance>;
  startNewRequest: () => void; statusBadge: (s: string) => React.ReactNode;
  setView: React.Dispatch<React.SetStateAction<View>>;
}) {
  const { currentUser } = useERP();
  const me = hrEmployees.find(e => e.email === currentUser?.email) || hrEmployees.find(e => e.name === currentUser?.name) || null;
  const myEmpId = me?.id || currentUser?.username || '';
  const mine = (empId?: string, name?: string) => empId === myEmpId || empId === currentUser?.username || name === currentUser?.name;
  const myService = serviceRequests.filter(r => mine(r.empId, r.empName));
  const myDocs = hrRequests.filter(r => mine(r.empId, r.empName));
  const myPayslips = payrolls.filter(p => mine(p.empId, p.empName)).sort((a, b) => b.year - a.year || b.month - a.month).slice(0, 8);
  const myAttend = attendance.filter(a => a.empId === myEmpId).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const bal = me ? leaveBalances[me.id] : undefined;

  if (!currentUser) {
    return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 12 }}>Please sign in to use the employee self-service portal.</div>;
  }

  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
      <div className="section-label" style={{ margin: 0 }}> My HR · Self-Service</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn-sm" onClick={() => setView(v => 'employees')}>👥 Directory</button>
        <button className="btn-primary" onClick={startNewRequest}>+ New Service Request</button>
      </div>
    </div>

    {!me && (
      <div style={{ marginBottom: 12, padding: '10px 14px', border: '1px dashed var(--border)', borderRadius: 8, fontSize: 11, color: 'var(--text-sub)' }}>
        Sign in with an employee file linked to your account to see leave balances and payslips here.
      </div>
    )}

    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }} className="card-sm">
      <div className="emp-avatar" style={{ background: me?.color || '#005172', width: 44, height: 44, fontSize: 16 }}>{me ? initials(me.name) : '?'}</div>
      <div>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{me?.name || currentUser?.name}</div>
        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{me ? `${me.role} · ${me.dept}` : currentUser?.role} {me?.email ? `· ${me.email}` : ''}</div>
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {[...myService.map(s => ({ kind: 'Service', r: s as { id: string; type: string; status: string; submittedDate: string; details?: string; subject?: string } })),
          ...myDocs.map(s => ({ kind: 'Document', r: s as { id: string; type: string; status: string; submittedDate: string; details?: string; subject?: string } }))]
          .sort((a, b) => b.r.submittedDate.localeCompare(a.r.submittedDate))
          .slice(0, 12)
          .map(({ kind, r }) => (
            <div key={kind + r.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{r.type} <span style={{ color: 'var(--text-sub)', fontWeight: 400, fontSize: 10 }}>· {kind === 'Document' ? 'document request' : 'service request'}</span></div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>{r.subject || r.details || '—'} · {r.submittedDate}</div>
                </div>
                {statusBadge(r.status)}
              </div>
            </div>
          ))}
        {myService.length === 0 && myDocs.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>You have no requests yet. Use "+ New Service Request" above.</div>}
      </div>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">My Payslips</div><div className="panel-sub">Latest {myPayslips.length}</div></div></div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={th}>Month</th><th style={th}>Net Pay</th><th style={th}>Status</th><th style={th}>Paid On</th>
          </tr></thead>
          <tbody>{myPayslips.map(p => (
            <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ fontSize: 11 }}>{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][p.month] || p.month} {p.year}</td>
              <td style={{ fontSize: 11, fontWeight: 700, color: '#005172' }}>{formatCurrency(p.netPay)}</td>
              <td style={{ textAlign: 'center' }}>{statusBadge(p.status)}</td>
              <td style={{ fontSize: 10, textAlign: 'center', color: 'var(--text-sub)' }}>{p.paymentDate || '—'}</td>
            </tr>
          ))}</tbody></table></div>
        {myPayslips.length === 0 && <div style={{ textAlign: 'center', padding: 18, color: 'var(--text-sub)', fontSize: 12 }}>No payslips found for your record.</div>}
      </div>

      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">My Recent Attendance</div><div className="panel-sub">Last {myAttend.length} records</div></div></div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={th}>Date</th><th style={th}>In</th><th style={th}>Out</th><th style={th}>Hours</th><th style={th}>Status</th>
          </tr></thead>
          <tbody>{myAttend.map(a => (
            <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ fontSize: 11 }}>{a.date}</td>
              <td style={{ fontSize: 11, textAlign: 'center' }}>{a.checkIn}</td>
              <td style={{ fontSize: 11, textAlign: 'center' }}>{a.checkOut}</td>
              <td style={{ fontSize: 11, textAlign: 'center' }}>{a.totalHours?.toFixed(1)}h</td>
              <td style={{ textAlign: 'center' }}>{statusBadge(a.status)}</td>
            </tr>
          ))}</tbody></table></div>
        {myAttend.length === 0 && <div style={{ textAlign: 'center', padding: 18, color: 'var(--text-sub)', fontSize: 12 }}>No attendance records found for your employee ID.</div>}
      </div>
    </div>
  </>);
}

function HRSettingsView({ th, hrEmployees, DEPARTMENTS, jobs, HR_REQ_TYPES }: {
  th: React.CSSProperties; hrEmployees: Employee[]; DEPARTMENTS: string[]; jobs: JobPosting[];
  HR_REQ_TYPES: { id: string; label: string; category: string }[];
}) {
  const deptCount = (d: string) => hrEmployees.filter(e => e.dept === d && e.status === 'Active').length;
  const openJobs = (d: string) => jobs.filter(j => j.department === d && j.status !== 'Closed').length;

  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
      <div className="section-label" style={{ margin: 0 }}> HR Module Settings</div>
      <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>Configuration reference · managed by HR administration</span>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">Departments</div><div className="panel-sub">{DEPARTMENTS.length} departments</div></div></div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={th}>Department</th><th style={{ ...th, textAlign: 'center' }}>Active Employees</th><th style={{ ...th, textAlign: 'center' }}>Open Jobs</th>
          </tr></thead>
          <tbody>{DEPARTMENTS.map(d => (
            <tr key={d} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ fontSize: 11, fontWeight: 600 }}>{d}</td>
              <td style={{ fontSize: 11, textAlign: 'center' }}>{deptCount(d)}</td>
              <td style={{ fontSize: 11, textAlign: 'center', color: openJobs(d) > 0 ? '#B45309' : 'var(--text-sub)' }}>{openJobs(d)}</td>
            </tr>
          ))}</tbody></table></div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="panel" style={{ flex: 1 }}>
          <div className="panel-head"><div><div className="panel-title">Service Request Types</div><div className="panel-sub">{HR_REQ_TYPES.length} configured categories</div></div></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 14px 14px' }}>
            {HR_REQ_TYPES.map(t => (
              <span key={t.id} className="badge badge-blue" style={{ fontSize: 10 }}>{t.label}</span>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Reference Formats</div><div className="panel-sub">Document numbering</div></div></div>
          <div style={{ padding: '8px 14px 14px', fontSize: 11, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px' }}>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Doc requests:</span><span className="td-mono">HR-0001 (auto-increment)</span>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Activities:</span><span className="td-mono">HA-{new Date().getFullYear()}…</span>
            <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>Attendance:</span><span className="td-mono">ATT-{new Date().getFullYear()}…</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Default Leave Policy</div><div className="panel-sub">Per-employee annual allocation</div></div></div>
          <div style={{ padding: '8px 14px 14px', fontSize: 11, display: 'grid', gridTemplateColumns: 'auto auto 1fr', gap: '3px 12px' }}>
            <span style={{ fontWeight: 600 }}>Annual:</span><span className="td-mono">30 days</span>
            <span style={{ fontWeight: 600 }}>Sick:</span><span className="td-mono">15 days</span>
            <span style={{ fontWeight: 600 }}>Emergency:</span><span className="td-mono">6 days</span>
            <span style={{ fontWeight: 600 }}>Unpaid:</span><span className="td-mono">30 days</span>
          </div>
        </div>
      </div>
    </div>
  </>);
}
