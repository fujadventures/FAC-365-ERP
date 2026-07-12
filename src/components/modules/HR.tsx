'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEventType } from '@/components/ui/CalendarView';
import { EMPLOYEES } from '@/data/employees';
import { USERS } from '@/data/users';
import {
  INITIAL_ATTENDANCE, INITIAL_LEAVE_BALANCES, INITIAL_LEAVE_REQUESTS,
  INITIAL_SERVICE_REQUESTS, INITIAL_JOBS, INITIAL_CANDIDATES,
  INITIAL_PAYROLL, INITIAL_PERFORMANCES, INITIAL_HR_ACTIVITIES,
  INITIAL_HR_CALENDAR_EVENTS, DEPARTMENTS,
  INITIAL_HR_REQUESTS, INITIAL_EMPLOYEE_DOCUMENTS, HR_REQ_TYPES, DOC_CATEGORIES,
} from '@/data/hr';
import type {
  Employee, AttendanceRecord, LeaveRequest, HRServiceRequest,
  JobPosting, Candidate, MonthlyPayroll, PerformanceReview,
  HRActivity, HRCalendarEvent, EmpLeaveBalance,
  HRDocRequest, EmployeeDocument, HRReqType, HRReqPriority, HRReqStatus,
} from '@/types';
import { sanitizeRichHtml } from '@/lib/crypto';

type View = 'dashboard' | 'employees' | 'attendance' | 'leave' | 'requests' | 'recruitment' | 'payroll' | 'performance' | 'calendar' | 'users' | 'hr-requests' | 'hr-dashboard' | 'exec-dashboard';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard',   label: 'Dashboard',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'hr-dashboard', label: 'HR Analytics',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'employees',   label: 'Employees',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7.5" cy="6.5" r="2.5"/><path d="M2 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="13" cy="6.5" r="2"/><path d="M11 17c0-2.5 2-4 4.5-4S20 14.5 20 17"/></svg>' },
  { id: 'attendance',  label: 'Attendance',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m7 13 2 2 4-4"/></svg>' },
  { id: 'leave',       label: 'Leave Management',     icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m8 11 4 4"/><path d="m12 11-4 4"/></svg>' },
  { id: 'hr-requests', label: 'Request Management',   icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'requests',    label: 'HR Requests',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'recruitment', label: 'Recruitment',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 6v8"/><path d="M6 10h8"/></svg>' },
  { id: 'payroll',     label: 'Payroll',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="4" width="18" height="12" rx="2"/><path d="M1 8h18"/><rect x="12" y="10" width="6" height="3" rx="1"/></svg>' },
  { id: 'performance', label: 'Performance',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'calendar',    label: 'Calendar',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/></svg>' },
  { id: 'users',       label: 'Users & Departments',  icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="8" r="3"/><path d="M5 17c0-3 2-5 5-5s5 2 5 5"/><rect x="2" y="3" width="16" height="14" rx="2"/></svg>' },
  { id: 'exec-dashboard', label: 'Executive View',    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 2v16M2 10h16"/><circle cx="10" cy="10" r="2"/></svg>' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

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
      .badge-red { background: #fee2e2; color: #b83030; }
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
  const { currentUser, setEmployees, syncEmpDocuments } = useERP();

  const [view, setView] = useState<View>('dashboard');
  const th: React.CSSProperties = { padding: '8px 10px', fontWeight: 600, fontSize: 11, textAlign: 'left', color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' };

  const [hrEmployees, setHrEmployees] = useState<Employee[]>(() => loadPersisted(LS.EMPLOYEES, EMPLOYEES));
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => loadPersisted(LS.ATTENDANCE, INITIAL_ATTENDANCE));
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(() => loadPersisted(LS.LEAVES, INITIAL_LEAVE_REQUESTS));
  const [leaveBalances, setLeaveBalances] = useState<Record<string, EmpLeaveBalance>>(() => loadPersisted(LS.LEAVE_BALANCE, INITIAL_LEAVE_BALANCES));
  const [serviceRequests, setServiceRequests] = useState<HRServiceRequest[]>(() => loadPersisted(LS.SERVICE_REQ, INITIAL_SERVICE_REQUESTS));
  const [jobs, setJobs] = useState<JobPosting[]>(() => loadPersisted(LS.JOBS, INITIAL_JOBS));
  const [candidates, setCandidates] = useState<Candidate[]>(() => loadPersisted(LS.CANDIDATES, INITIAL_CANDIDATES));
  const [payrolls, setPayrolls] = useState<MonthlyPayroll[]>(() => loadPersisted(LS.PAYROLL, INITIAL_PAYROLL));
  const [performances, setPerformances] = useState<PerformanceReview[]>(() => loadPersisted(LS.PERFORMANCE, INITIAL_PERFORMANCES));
  const [activities, setActivities] = useState<HRActivity[]>(() => loadPersisted(LS.ACTIVITIES, INITIAL_HR_ACTIVITIES));
  const [calendarEvents, setCalendarEvents] = useState<HRCalendarEvent[]>(() => loadPersisted(LS.CALENDAR, INITIAL_HR_CALENDAR_EVENTS));
  const [hrRequests, setHrRequests] = useState<HRDocRequest[]>(() => loadPersisted(LS.HR_REQUESTS, INITIAL_HR_REQUESTS));
  const [empDocuments, setEmpDocuments] = useState<EmployeeDocument[]>(() => loadPersisted(LS.EMP_DOCUMENTS, INITIAL_EMPLOYEE_DOCUMENTS));

  useEffect(() => { savePersisted(LS.EMPLOYEES, hrEmployees); }, [hrEmployees]);
  useEffect(() => { setEmployees(hrEmployees); }, [hrEmployees, setEmployees]);
  useEffect(() => { savePersisted(LS.ATTENDANCE, attendance); }, [attendance]);
  useEffect(() => { savePersisted(LS.LEAVES, leaveRequests); }, [leaveRequests]);
  useEffect(() => { savePersisted(LS.LEAVE_BALANCE, leaveBalances); }, [leaveBalances]);
  useEffect(() => { savePersisted(LS.SERVICE_REQ, serviceRequests); }, [serviceRequests]);
  useEffect(() => { savePersisted(LS.JOBS, jobs); }, [jobs]);
  useEffect(() => { savePersisted(LS.CANDIDATES, candidates); }, [candidates]);
  useEffect(() => { savePersisted(LS.PAYROLL, payrolls); }, [payrolls]);
  useEffect(() => { savePersisted(LS.PERFORMANCE, performances); }, [performances]);
  useEffect(() => { savePersisted(LS.ACTIVITIES, activities); }, [activities]);
  useEffect(() => { savePersisted(LS.CALENDAR, calendarEvents); }, [calendarEvents]);
  useEffect(() => { savePersisted(LS.HR_REQUESTS, hrRequests); }, [hrRequests]);
  useEffect(() => { savePersisted(LS.EMP_DOCUMENTS, empDocuments); }, [empDocuments]);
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
  const [payrollMonth, setPayrollMonth] = useState(new Date().getMonth());
  const [payrollYear, setPayrollYear] = useState(new Date().getFullYear());
  const [attendanceDate, setAttendanceDate] = useState(today());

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
  const newJoiners = useMemo(() => hrEmployees.filter(e => e.join >= '2026-01-01').length, [hrEmployees]);

  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const hrStats = [
    { icon: '', val: hrEmployees.length, lbl: 'Total Employees', color: '#005172' },
    { icon: '', val: activeCount, lbl: 'Active Employees', color: '#1A6B4A' },
    { icon: '', val: pendingLeaveCount, lbl: 'Pending Leave', color: '#EA580C' },
    { icon: '', val: pendingServiceCount, lbl: 'HR Requests Pending', color: '#6366F1' },
    { icon: '', val: todayAttendees.length, lbl: 'Today Present', color: '#005172' },
  ];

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
            <>
              <div style={{
                marginBottom: 20,
                padding: '18px 22px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, #F7F3EE 0%, #F0E8E0 100%)',
                border: '1px solid rgba(161,92,47,0.12)',
                boxShadow: '0 1px 4px rgba(161,92,47,0.06)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#3C3625', fontFamily: "'Poppins',sans-serif", letterSpacing: '-0.3px' }}>HR Dashboard</div>
                    <div style={{ fontSize: 11, color: '#8A8670', marginTop: 2 }}>Overview of HR operations</div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
                <button className="btn-primary btn-sm" onClick={() => setShowForm('leave')} style={{ borderRadius: 20, padding: '6px 16px', fontSize: 11, fontWeight: 500, background: 'linear-gradient(135deg,#A15C2F,#C47A4A)', border: 'none', color: '#fff', cursor: 'pointer', boxShadow: '0 2px 8px rgba(161,92,47,0.2)' }}> New Leave Request</button>
                <button className="btn-primary btn-sm" onClick={() => setShowForm('service')} style={{ borderRadius: 20, padding: '6px 16px', fontSize: 11, fontWeight: 500, background: 'linear-gradient(135deg,#A15C2F,#C47A4A)', border: 'none', color: '#fff', cursor: 'pointer', boxShadow: '0 2px 8px rgba(161,92,47,0.2)' }}> New HR Request</button>
                <button className="btn-outline btn-sm" onClick={() => setView('employees')} style={{ borderRadius: 20, padding: '6px 16px', fontSize: 11, fontWeight: 500, border: '1px solid rgba(161,92,47,0.25)', color: '#A15C2F', background: 'rgba(161,92,47,0.06)', cursor: 'pointer' }}> Manage Employees</button>
                <button className="btn-outline btn-sm" onClick={() => setView('attendance')} style={{ borderRadius: 20, padding: '6px 16px', fontSize: 11, fontWeight: 500, border: '1px solid rgba(161,92,47,0.25)', color: '#A15C2F', background: 'rgba(161,92,47,0.06)', cursor: 'pointer' }}> Record Attendance</button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 12, marginBottom: 20 }}>
                {[{
                  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /></svg>,
                  bg: '#DFEEF3', color: '#005172',
                  val: hrEmployees.length, lbl: 'Total Employees',
                  trend: `${activeCount} active`,
                }, {
                  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.5c1.7.4 3 2 3 3.9 0 1.9-1.3 3.5-3 3.9" /></svg>,
                  bg: '#E4F2EA', color: '#2E8B57',
                  val: activeCount, lbl: 'Active Employees',
                  trend: `${hrEmployees.length - activeCount} inactive`,
                }, {
                  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></svg>,
                  bg: '#F7EFDD', color: '#C98A1B',
                  val: pendingLeaveCount, lbl: 'Pending Leave',
                  trend: `${leaveRequests.length - pendingLeaveCount} processed`,
                }, {
                  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><path d="M9 14l2 2 4-4" /></svg>,
                  bg: '#F3E3DC', color: '#A85622',
                  val: pendingServiceCount, lbl: 'HR Requests Pending',
                  trend: `${serviceRequests.length - pendingServiceCount} resolved`,
                }, {
                  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>,
                  bg: '#E4EEF0', color: '#005172',
                  val: todayAttendees.length, lbl: 'Today Present',
                  trend: `of ${hrEmployees.length}`,
                }].map((k, i) => (
                  <div key={i} style={{
                    background: 'rgba(255,255,255,0.78)',
                    backdropFilter: 'blur(10px)',
                    WebkitBackdropFilter: 'blur(10px)',
                    borderRadius: 14,
                    padding: '14px 16px',
                    border: '1px solid rgba(161,92,47,0.07)',
                    boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <div style={{ width: 28, height: 28, borderRadius: 7, background: k.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: k.color }}>{k.icon}</div>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: k.color }}>{k.trend}</span>
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1.2, letterSpacing: '-0.4px' }}>{k.val}</div>
                    <div style={{ fontSize: 11, fontWeight: 500, color: '#8A8670', marginTop: 4 }}>{k.lbl}</div>
                  </div>
                ))}
              <BudgetSummaryCard dept="HR" />
              </div>

              {/* ── People & Attendance ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#3C3625', fontFamily: "'Poppins',sans-serif" }}>People &amp; Attendance</div>
                  <div style={{ fontSize: 10, color: '#8A8670', marginTop: 1 }}>Workforce distribution and daily attendance</div>
                </div>
              </div>
              <div className="panel-row" style={{ marginBottom: 18 }}>
                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Department Headcount</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Employee distribution across departments</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {(() => {
                      const deptCounts = DEPARTMENTS.map(d => ({ dept: d, count: hrEmployees.filter(e => e.dept === d).length })).filter(d => d.count > 0).sort((a, b) => b.count - a.count);
                      const maxCount = Math.max(1, ...deptCounts.map(d => d.count));
                      const deptColors = ['#005172', '#A85622', '#4B471A', '#C98A1B', '#2E8B57', '#6366F1', '#B83030'];
                      return deptCounts.slice(0, 7).map((d, i) => (
                        <div key={d.dept} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 10, fontWeight: 600, color: '#5A5640', minWidth: 75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.dept}</span>
                          <div className="bar-track" style={{ flex: 1, height: 4, background: 'rgba(161,92,47,0.08)', borderRadius: 2, overflow: 'hidden' }}>
                            <div className="bar-fill" style={{ width: `${(d.count / maxCount) * 100}%`, height: '100%', background: deptColors[i % deptColors.length], borderRadius: 2 }} />
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#3C3625', minWidth: 18, textAlign: 'right' }}>{d.count}</span>
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Attendance Overview</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Today's status breakdown</div>
                  </div>
                  {(() => {
                    const todayRecs = attendance.filter(a => a.date === today());
                    const pres = todayRecs.filter(a => a.status === 'Present').length;
                    const late = todayRecs.filter(a => a.status === 'Late').length;
                    const abs = todayRecs.filter(a => a.status === 'Absent').length;
                    const half = todayRecs.filter(a => a.status === 'Half Day').length;
                    const total = todayRecs.length || 1;
                    return (
                      <>
                        <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
                          {[
                            { label: 'Present', count: pres, color: '#2E8B57' },
                            { label: 'Late', count: late, color: '#C98A1B' },
                            { label: 'Absent', count: abs, color: '#B83030' },
                            { label: 'Half Day', count: half, color: '#6366F1' },
                          ].map(s => (
                            <div key={s.label} style={{ flex: 1, textAlign: 'center', padding: '7px 2px', borderRadius: 8, background: s.color + '0D' }}>
                              <div style={{ fontSize: 15, fontWeight: 700, color: s.color, fontFamily: "'Poppins',sans-serif" }}>{s.count}</div>
                              <div style={{ fontSize: 7, color: '#8A8670', marginTop: 1 }}>{s.label}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ display: 'flex', height: 3, borderRadius: 2, overflow: 'hidden', gap: 1 }}>
                          <div style={{ flex: pres || 0.01, background: '#2E8B57' }} />
                          <div style={{ flex: late || 0.01, background: '#C98A1B' }} />
                          <div style={{ flex: abs || 0.01, background: '#B83030' }} />
                          <div style={{ flex: half || 0.01, background: '#6366F1' }} />
                        </div>
                        <div style={{ fontSize: 9, color: '#8A8670', marginTop: 6, textAlign: 'center' }}>{todayRecs.length} of {hrEmployees.length} employees recorded</div>
                      </>
                    );
                  })()}
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Leave Balances</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Annual leave remaining</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {hrEmployees.filter(emp => leaveBalances[emp.id]).slice(0, 5).map(emp => {
                      const b = leaveBalances[emp.id];
                      const remaining = b.annual.total - b.annual.used;
                      const pct = b.annual.total > 0 ? (remaining / b.annual.total) * 100 : 0;
                      return (
                        <div key={emp.id} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <div style={{ width: 18, height: 18, borderRadius: 5, background: emp.color || '#005172', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 6, fontWeight: 700, flexShrink: 0 }}>
                            {emp.name.split(' ').map(w => w[0]).join('').slice(0, 2)}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 9, fontWeight: 600, color: '#3C3625', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{emp.name}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <div className="bar-track" style={{ flex: 1, height: 3, background: 'rgba(161,92,47,0.08)', borderRadius: 2, overflow: 'hidden' }}>
                                <div className="bar-fill" style={{ width: `${pct}%`, height: '100%', background: remaining > 10 ? '#2E8B57' : remaining > 5 ? '#C98A1B' : '#B83030', borderRadius: 2 }} />
                              </div>
                              <span style={{ fontSize: 8, fontWeight: 700, color: '#3C3625', minWidth: 26, textAlign: 'right' }}>{remaining}/{b.annual.total}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* ── Recruitment & Performance ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 0, marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#3C3625', fontFamily: "'Poppins',sans-serif" }}>Recruitment &amp; Performance</div>
                  <div style={{ fontSize: 10, color: '#8A8670', marginTop: 1 }}>Hiring pipeline, reviews and payroll summary</div>
                </div>
              </div>
              <div className="panel-row" style={{ marginBottom: 18 }}>
                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Recruitment Pipeline</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Candidates by stage</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {[
                      { step: 'New', cnt: candidates.filter(c => c.interviewStatus === 'New').length, c: '#6366F1' },
                      { step: 'Shortlisted', cnt: candidates.filter(c => c.interviewStatus === 'Shortlisted').length, c: '#005172' },
                      { step: 'Interviewed', cnt: candidates.filter(c => c.interviewStatus === 'Interviewed').length, c: '#C98A1B' },
                      { step: 'Offer Made', cnt: candidates.filter(c => c.interviewStatus === 'Offer Made').length, c: '#A85622' },
                      { step: 'Hired', cnt: candidates.filter(c => c.interviewStatus === 'Hired').length, c: '#2E8B57' },
                    ].map((s, i, arr) => (
                      <div key={s.step}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 16, height: 16, borderRadius: '50%', background: s.c, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 7, fontWeight: 700, flexShrink: 0 }}>{i + 1}</div>
                          <span style={{ fontSize: 10, fontWeight: 600, color: '#3C3625', flex: 1 }}>{s.step}</span>
                          <span style={{ fontSize: 9, fontWeight: 700, color: s.c, background: s.c + '15', padding: '1px 7px', borderRadius: 6 }}>{s.cnt}</span>
                        </div>
                        {i < arr.length - 1 && <div style={{ width: 1, height: 5, background: 'rgba(161,92,47,0.1)', marginLeft: 8 }} />}
                      </div>
                    ))}
                  </div>
                  {candidates.length === 0 && <div style={{ fontSize: 10, color: '#8A8670', textAlign: 'center', padding: 10 }}>No candidates yet</div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: '#8A8670', marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(161,92,47,0.06)' }}>
                    <span>{jobs.filter(j => j.status === 'Open').length} open positions</span>
                    <span>{candidates.length} total candidates</span>
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Performance Summary</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Recent review scores</div>
                  </div>
                  {performances.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {performances.slice(0, 5).map(p => {
                        const pct = p.kpiScore;
                        const bc = pct >= 80 ? '#2E8B57' : pct >= 60 ? '#C98A1B' : '#B83030';
                        return (
                          <div key={p.id} style={{ padding: '5px 0', borderBottom: '1px solid rgba(161,92,47,0.04)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                              <span style={{ fontSize: 9, fontWeight: 600, color: '#3C3625' }}>{p.empName}</span>
                              <span style={{ fontSize: 9, fontWeight: 700, color: bc }}>{p.kpiScore}%</span>
                            </div>
                            <div className="bar-track" style={{ height: 3, background: 'rgba(161,92,47,0.08)', borderRadius: 2, overflow: 'hidden' }}>
                              <div className="bar-fill" style={{ width: `${pct}%`, height: '100%', background: bc, borderRadius: 2 }} />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8, color: '#8A8670', marginTop: 1 }}>
                              <span>{p.rating}</span>
                              <span>{p.targetsAchieved}/{p.targetsTotal} targets</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 10, color: '#8A8670', textAlign: 'center', padding: 14 }}>No reviews recorded yet</div>
                  )}
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Payroll Snapshot</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Current month overview</div>
                  </div>
                  {(() => {
                    const currentMonth = new Date().getMonth();
                    const currentYear = new Date().getFullYear();
                    const monthPay = payrolls.filter(p => p.month === currentMonth && p.year === currentYear);
                    const totalPay = monthPay.reduce((s, p) => s + p.netPay, 0);
                    const paidC = monthPay.filter(p => p.status === 'Paid').length;
                    const procC = monthPay.filter(p => p.status === 'Processed').length;
                    const draftC = monthPay.filter(p => p.status === 'Draft').length;
                    return (
                      <>
                        <div style={{ textAlign: 'center', padding: '8px 0' }}>
                          <div style={{ fontSize: 20, fontWeight: 700, color: '#3C3625', fontFamily: "'Poppins',sans-serif" }}>AED {totalPay.toLocaleString('en-AE')}</div>
                          <div style={{ fontSize: 9, color: '#8A8670', marginTop: 1 }}>Total · {monthNames[currentMonth]} {currentYear}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {[
                            { label: 'Paid', count: paidC, color: '#2E8B57' },
                            { label: 'Processed', count: procC, color: '#005172' },
                            { label: 'Draft', count: draftC, color: '#C98A1B' },
                          ].map(s => (
                            <div key={s.label} style={{ flex: 1, textAlign: 'center', padding: '5px 2px', borderRadius: 6, background: s.color + '0D' }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: s.color }}>{s.count}</div>
                              <div style={{ fontSize: 7, color: '#8A8670', marginTop: 1 }}>{s.label}</div>
                            </div>
                          ))}
                        </div>
                        {monthPay.length === 0 && <div style={{ fontSize: 10, color: '#8A8670', textAlign: 'center', padding: 6 }}>No payroll entries for this month</div>}
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* ── Calendar & Activity ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 0, marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#3C3625', fontFamily: "'Poppins',sans-serif" }}>Calendar &amp; Activity</div>
                  <div style={{ fontSize: 10, color: '#8A8670', marginTop: 1 }}>Scheduled events and recent HR actions</div>
                </div>
              </div>
              <div className="panel-row" style={{ marginBottom: 0 }}>
                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>HR Calendar</div>
                      <div style={{ fontSize: 9, color: '#8A8670' }}>Schedule and events</div>
                    </div>
                    <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                      <button className="btn-sm" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); } else setCalMonth(m => m - 1); }}
                        style={{ width: 22, height: 22, borderRadius: 5, border: '1px solid rgba(161,92,47,0.15)', background: 'rgba(255,255,255,0.6)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#A15C2F', lineHeight: 1, padding: 0 }}>
                        &#8249;
                      </button>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#A15C2F', fontFamily: "'Poppins',sans-serif", minWidth: 90, textAlign: 'center' }}>{monthNames[calMonth]} {calYear}</span>
                      <button className="btn-sm" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); } else setCalMonth(m => m + 1); }}
                        style={{ width: 22, height: 22, borderRadius: 5, border: '1px solid rgba(161,92,47,0.15)', background: 'rgba(255,255,255,0.6)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#A15C2F', lineHeight: 1, padding: 0 }}>
                        &#8250;
                      </button>
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', fontSize: 8, fontWeight: 600, color: '#8A8670', textAlign: 'center', marginBottom: 3 }}>
                      {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d}>{d}</div>)}
                    </div>
                    {(() => {
                      const first = new Date(calYear, calMonth, 1).getDay();
                      const days = new Date(calYear, calMonth + 1, 0).getDate();
                      const rows: React.ReactNode[] = [];
                      let cells: React.ReactNode[] = [];
                      for (let i = 0; i < first; i++) cells.push(<div key={`e${i}`} />);
                      for (let d = 1; d <= days; d++) {
                        const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                        const dayEvents = calendarEvents.filter(e => e.date === dateStr);
                        const isToday = dateStr === today();
                        const isSelected = dateStr === selectedDate;
                        cells.push(
                          <div key={d} onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                            style={{ textAlign: 'center', padding: '3px 0', fontSize: 9, cursor: 'pointer',
                              borderRadius: 6, background: isSelected ? 'rgba(161,92,47,0.12)' : isToday ? 'linear-gradient(135deg,#A15C2F,#C47A4A)' : 'transparent',
                              color: isToday ? '#fff' : isSelected ? '#A15C2F' : '#3C3625', fontWeight: isToday || isSelected ? 700 : 400,
                              transition: 'all 0.12s ease',
                            }}>
                            {d}
                            {dayEvents.length > 0 && <div style={{ display: 'flex', justifyContent: 'center', gap: 1, marginTop: 1 }}>{dayEvents.slice(0, 2).map(e => (
                              <span key={e.id} style={{ fontSize: 4, color: e.type === 'Birthday' ? '#EA580C' : e.type === 'Leave' ? '#6366F1' : e.type === 'Contract Renewal' ? '#B83030' : e.type === 'Interview' ? '#1A6B4A' : '#A85622' }}>&#9679;</span>
                            ))}</div>}
                          </div>
                        );
                        if (cells.length === 7) { rows.push(<div key={rows.length} style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1 }}>{cells}</div>); cells = []; }
                      }
                      if (cells.length) rows.push(<div key={rows.length} style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1 }}>{cells}</div>);
                      return rows;
                    })()}
                    {selectedDate && (
                      <div style={{ marginTop: 8, padding: '8px 10px', background: 'rgba(161,92,47,0.06)', borderRadius: 8, border: '1px solid rgba(161,92,47,0.1)' }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: '#A15C2F', marginBottom: 3 }}>{selectedDate}</div>
                        {calendarEvents.filter(e => e.date === selectedDate).map(e => (
                          <div key={e.id} style={{ fontSize: 9, padding: '3px 0', display: 'flex', gap: 6, alignItems: 'center', color: '#3C3625' }}>
                            <span style={{ width: 5, height: 5, borderRadius: '50%', flexShrink: 0, background: e.type === 'Birthday' ? '#EA580C' : e.type === 'Leave' ? '#6366F1' : e.type === 'Contract Renewal' ? '#B83030' : e.type === 'Interview' ? '#1A6B4A' : '#A85622' }} />
                            <span>{e.title}</span>
                          </div>
                        ))}
                        {calendarEvents.filter(e => e.date === selectedDate).length === 0 && <span style={{ fontSize: 9, color: '#8A8670' }}>No events</span>}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Upcoming Events</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>This month's calendar events</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {(() => {
                      const monthStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
                      const monthEvents = calendarEvents.filter(e => e.date.startsWith(monthStr)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
                      return monthEvents.length > 0 ? monthEvents.map(e => (
                        <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 8px', borderRadius: 6, background: 'rgba(161,92,47,0.04)' }}>
                          <div style={{
                            width: 28, height: 28, borderRadius: 6, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            background: e.type === 'Birthday' ? 'rgba(234,88,12,0.1)' : e.type === 'Leave' ? 'rgba(99,102,241,0.1)' : e.type === 'Contract Renewal' ? 'rgba(184,48,48,0.1)' : e.type === 'Interview' ? 'rgba(26,107,74,0.1)' : 'rgba(168,86,34,0.1)',
                            color: e.type === 'Birthday' ? '#EA580C' : e.type === 'Leave' ? '#6366F1' : e.type === 'Contract Renewal' ? '#B83030' : e.type === 'Interview' ? '#1A6B4A' : '#A85622',
                          }}>
                            <span style={{ fontSize: 9, fontWeight: 700, lineHeight: 1 }}>{new Date(e.date).getDate()}</span>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 9.5, fontWeight: 600, color: '#3C3625', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</div>
                            <div style={{ fontSize: 8, color: '#8A8670', marginTop: 1 }}>{e.type} · {e.empName}</div>
                          </div>
                        </div>
                      )) : <div style={{ fontSize: 10, color: '#8A8670', textAlign: 'center', padding: 14 }}>No events this month</div>;
                    })()}
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.78)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderRadius: 14,
                  padding: 16,
                  border: '1px solid rgba(161,92,47,0.07)',
                  boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
                  flex: 1,
                }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#3C3625', marginBottom: 2 }}>Recent Activity</div>
                    <div style={{ fontSize: 9, color: '#8A8670' }}>Latest HR actions</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                    {activities.slice(0, 6).map((a, idx) => (
                      <div key={a.id} style={{
                        display: 'flex', gap: 8, alignItems: 'flex-start', padding: '7px 0',
                        borderBottom: idx < Math.min(activities.slice(0, 6).length, 6) - 1 ? '1px solid rgba(161,92,47,0.05)' : 'none',
                        fontSize: 9,
                      }}>
                        <div style={{
                          width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: a.type === 'Employee' ? 'rgba(0,81,114,0.1)' : a.type === 'Leave' ? 'rgba(201,138,27,0.1)' : a.type === 'Payroll' ? 'rgba(46,139,87,0.1)' : a.type === 'Document' ? 'rgba(168,86,34,0.1)' : a.type === 'Request' ? 'rgba(99,102,241,0.1)' : 'rgba(168,86,34,0.1)',
                          color: a.type === 'Employee' ? '#005172' : a.type === 'Leave' ? '#C98A1B' : a.type === 'Payroll' ? '#2E8B57' : a.type === 'Document' ? '#A85622' : a.type === 'Request' ? '#6366F1' : '#A85622',
                        }}>
                          {a.type === 'Employee' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /></svg> :
                           a.type === 'Leave' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></svg> :
                           a.type === 'Payroll' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="1" y="4" width="18" height="12" rx="2" /><path d="M1 8h18" /><rect x="12" y="10" width="6" height="3" rx="1" /></svg> :
                           a.type === 'Document' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" /><path d="M12 2v4h4" /></svg> :
                           a.type === 'Request' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><path d="M9 14l2 2 4-4" /></svg> :
                           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="8" /><path d="M10 6v8M6 10h8" /></svg>}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ color: '#3C3625', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.description}</div>
                          <div style={{ color: '#8A8670', marginTop: 1 }}>{a.date} &middot; {a.user}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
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
                    <div className="emp-dept">{statusBadge(emp.dept)}</div>
                    <div className="emp-status">{statusBadge(emp.status)}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── ATTENDANCE ─── */}
          {view === 'attendance' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Attendance Dashboard</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="date" className="form-input" style={{ width: 150, fontSize: 11, padding: '4px 8px' }} value={attendanceDate} onChange={e => setAttendanceDate(e.target.value)} />
                  {isHRAdmin && <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('attendance'); }}>+ Record</button>}
                </div>
              </div>

              {/* Attendance Stats */}
              {(() => {
                const dayRecs = attendance.filter(a => a.date === attendanceDate);
                const present = dayRecs.filter(a => a.status === 'Present').length;
                const late = dayRecs.filter(a => a.status === 'Late').length;
                const absent = dayRecs.filter(a => a.status === 'Absent').length;
                const half = dayRecs.filter(a => a.status === 'Half Day').length;
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 16 }}>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>{present}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Present</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#EA580C' }}>{late}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Late</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #B83030' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#B83030' }}>{absent}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Absent</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #6366F1' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#6366F1' }}>{half}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Half Day</div></div>
                  </div>
                );
              })()}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 80px 80px 60px', gap: 8, padding: '6px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', borderBottom: '1px solid var(--border)' }}>
                  <span>Employee</span><span>In → Out</span><span>Hours</span><span>Overtime</span><span>Status</span>
                </div>
                {(attendanceDate ? attendance.filter(a => a.date === attendanceDate) : attendance).map(a => {
                  const emp = hrEmployees.find(e => e.id === a.empId);
                  return (
                    <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 80px 80px 60px', gap: 8, padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11, alignItems: 'center' }}>
                      <span style={{ fontWeight: 600 }}>{emp?.name || a.empId}</span>
                      <span>{a.checkIn} → {a.checkOut}</span>
                      <span>{a.totalHours}h</span>
                      <span>{a.overtime > 0 ? `${a.overtime}h` : '—'}</span>
                      <span>{statusBadge(a.status)}</span>
                    </div>
                  );
                })}
                {attendance.filter(a => a.date === attendanceDate).length === 0 && (
                  <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No attendance records for this date</div></div>
                )}
              </div>

              {/* Monthly Summary */}
              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-title"> Monthly Attendance Summary (June 2026)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 10, fontSize: 11 }}>
                  <div><span className="badge badge-green">Present</span> {attendance.filter(a => a.status === 'Present').length}</div>
                  <div><span className="badge badge-gold">Late</span> {attendance.filter(a => a.status === 'Late').length}</div>
                  <div><span className="badge badge-red">Absent</span> {attendance.filter(a => a.status === 'Absent').length}</div>
                  <div><span className="badge badge-blue">Half Day</span> {attendance.filter(a => a.status === 'Half Day').length}</div>
                  <div><span className="badge badge-blue">Overtime</span> {attendance.reduce((s, a) => s + a.overtime, 0).toFixed(1)}h</div>
                </div>
              </div>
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
                    <div key={lr.id} className="card" style={{ borderLeft: `4px solid ${lr.status === 'Approved' ? '#1A6B4A' : lr.status === 'Rejected' ? '#B83030' : '#EA580C'}` }}>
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
                              <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 10 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                                  updateLeaveBalance(lr.empId, lr.type, 'pending', -lr.days);
                                  addActivity('Leave', `Manager approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id}`);
                                }}> Approve</button>
                            )}
                            {lr.status === 'Manager Approved' && isHRAdmin && (
                              <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 10 }}
                                onClick={() => {
                                  setLeaveRequests(prev => prev.map(x => x.id === lr.id ? { ...x, status: 'Approved', hrReview: { by: currentUser?.name || '', date: today() } } : x));
                                  updateLeaveBalance(lr.empId, lr.type, 'used', lr.days);
                                  addActivity('Leave', `Leave approved: ${lr.empName} (${lr.type})`, currentUser?.name || '', `${lr.id} HR reviewed`);
                                }}> HR Review</button>
                            )}
                            {lr.status === 'Pending' && isManager && (
                              <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 10 }}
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
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Manager Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x));
                              addActivity('Request', `Manager approved: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> Manager</button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 9 }} onClick={() => setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: 'Rejected' } : x))}></button>
                          </>
                        )}
                        {(sr.status === 'Pending' || sr.status === 'Manager Approved') && isHRAdmin && (
                          <>
                            <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af', fontSize: 9 }} onClick={() => {
                              setServiceRequests(prev => prev.map(x => x.id === sr.id ? { ...x, status: sr.requiresManager ? 'Manager Approved' : 'HR Processing', hrApproval: sr.requiresManager ? null : { by: currentUser?.name || '', date: today() }, managerApproval: sr.requiresManager ? { by: '', date: '' } : null } : x));
                              addActivity('Request', `HR processing: ${sr.empName} (${sr.type})`, currentUser?.name || '', sr.id);
                            }}> HR Process</button>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }} onClick={() => {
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
                                  {c.rating > 0 && <span style={{ fontSize: 10, color: '#EA580C' }}> {c.rating}/5</span>}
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
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #005172' }}><div style={{ fontSize: 20, fontWeight: 700, color: '#005172' }}>{formatCurrency(totalPayroll)}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Total Payroll</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 20, fontWeight: 700, color: '#1A6B4A' }}>{monthRecs.length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Employees</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 20, fontWeight: 700, color: '#EA580C' }}>{formatCurrency(totalBonus)}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Total Bonus</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #6366F1' }}><div style={{ fontSize: 20, fontWeight: 700, color: '#6366F1' }}>{paid}/{monthRecs.length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Paid</div></div>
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
                          <span>Bonus: <strong style={{ color: '#1A6B4A' }}>{formatCurrency(p.bonus)}</strong></span>
                          <span>Deductions: <strong style={{ color: '#B83030' }}>-{formatCurrency(p.deductions)}</strong></span>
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
                              <tr><td style="color:#B83030">Deductions</td><td style="text-align:right;color:#B83030">-${formatCurrency(p.deductions)}</td></tr>
                              <tr style="border-top:2px solid #005172"><td style="font-weight:700;font-size:14px">Net Pay</td><td style="text-align:right;font-weight:700;font-size:14px;color:#005172">${formatCurrency(p.netPay)}</td></tr>
                            </table>
                            <p style="font-size:11px;color:#888;text-align:center;margin-top:16px">Payment Date: ${p.paymentDate || 'Pending'} · Status: ${p.status}</p>
                          </div>`);
                        }}> Slip</button>
                        {isHRAdmin && p.status === 'Processed' && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }} onClick={() => {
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
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>{exc}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Excellent</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #005172' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#005172' }}>{good}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Good</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#EA580C' }}>{avg}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Average</div></div>
                    <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #B83030' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#B83030' }}>{ni}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Needs Improv.</div></div>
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
                            <div style={{ height: '100%', width: `${pr.kpiScore}%`, background: pr.kpiScore >= 90 ? '#1A6B4A' : pr.kpiScore >= 75 ? '#005172' : pr.kpiScore >= 60 ? '#EA580C' : '#B83030', borderRadius: 6 }} />
                          </div>
                          <span style={{ fontSize: 16, fontWeight: 700, color: pr.kpiScore >= 90 ? '#1A6B4A' : pr.kpiScore >= 75 ? '#005172' : '#EA580C' }}>{pr.kpiScore}%</span>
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
                { type: 'Review', color: '#6366F1', icon: '' },
                { type: 'Training', color: '#0D9488', icon: '' },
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
                          <div className="avatar" style={{ width: 28, height: 28, fontSize: 10, background: u.role === 'Super Admin' ? 'linear-gradient(135deg,#B83030,#4B471A)' : u.role === 'Manager' ? 'linear-gradient(135deg,#A85622,#6E6A28)' : 'linear-gradient(135deg,#005172,#006B97)' }}>{u.avatar}</div>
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
            const [reqTab, setReqTab] = useState<'my-requests' | 'new-request' | 'all-requests'>('my-requests');
            const [reqFilter, setReqFilter] = useState('');
            const [reqStatusFilter, setReqStatusFilter] = useState('');
            const [reqDateFrom, setReqDateFrom] = useState('');
            const [reqDateTo, setReqDateTo] = useState('');
            const [reqTypeFilter, setReqTypeFilter] = useState('');
            const [fReq, setFReq] = useState({ type: '' as HRReqType | '', subject: '', description: '', priority: 'Normal' as HRReqPriority, requiredDate: '', remarks: '', files: [] as Attachment[] });
            const [selectedReq, setSelectedReq] = useState<HRDocRequest | null>(null);
            const [reqComment, setReqComment] = useState('');
            const myReqs = hrRequests.filter(r => r.empId === currentUser?.username);
            const filteredReqs = (reqTab === 'my-requests' ? myReqs : hrRequests).filter(r => (!reqStatusFilter || r.status === reqStatusFilter) && (!reqTypeFilter || r.type === reqTypeFilter) && (!reqDateFrom || r.submittedDate >= reqDateFrom) && (!reqDateTo || r.submittedDate <= reqDateTo) && (!reqFilter || r.subject.toLowerCase().includes(reqFilter.toLowerCase()) || r.reqNo.toLowerCase().includes(reqFilter.toLowerCase())));
            const reqStats = { total: myReqs.length, pending: myReqs.filter(r => r.status === 'Draft' || r.status === 'Submitted' || r.status === 'HR Review' || r.status === 'Manager Approval').length, approved: myReqs.filter(r => r.status === 'Approved' || r.status === 'In Progress').length, rejected: myReqs.filter(r => r.status === 'Rejected').length, completed: myReqs.filter(r => r.status === 'Completed' || r.status === 'Closed').length };
            const nextReqNo = () => `HR-${String(hrRequests.length + 1).padStart(4, '0')}`;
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

                {reqTab === 'my-requests' && (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 8, marginBottom: 14 }}>
                  <div className='kpi-card k1' style={{ padding: 10, textAlign: 'center' }}><div className='kpi-value' style={{ fontSize: 20 }}>{reqStats.total}</div><div className='kpi-label'>Total</div></div>
                  <div className='kpi-card k2' style={{ padding: 10, textAlign: 'center' }}><div className='kpi-value' style={{ fontSize: 20 }}>{reqStats.pending}</div><div className='kpi-label'>Pending</div></div>
                  <div className='kpi-card k3' style={{ padding: 10, textAlign: 'center' }}><div className='kpi-value' style={{ fontSize: 20 }}>{reqStats.approved}</div><div className='kpi-label'>Approved</div></div>
                  <div className='kpi-card k4' style={{ padding: 10, textAlign: 'center' }}><div className='kpi-value' style={{ fontSize: 20 }}>{reqStats.rejected}</div><div className='kpi-label'>Rejected</div></div>
                  <div className='kpi-card k5' style={{ padding: 10, textAlign: 'center' }}><div className='kpi-value' style={{ fontSize: 20 }}>{reqStats.completed}</div><div className='kpi-label'>Completed</div></div>
                </div>)}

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
                          <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff', fontSize: 9, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: r.status === 'Submitted' ? 'HR Review' as HRReqStatus : r.status === 'HR Review' ? 'Approved' as HRReqStatus : 'Approved' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Reviewed' } } : x)); }}>✓</button>
                          <button className="btn-sm" style={{ background: '#DC2626', color: '#fff', fontSize: 9, padding: '2px 6px', marginLeft: 4 }} onClick={e => { e.stopPropagation(); const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason, hrReview: { by: currentUser?.name || '', date: today(), comment: reason } } : x)); }}>✕</button>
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
                    {r.rejectionReason && <div style={{ marginBottom: 10, padding: 8, background: '#FEF2F2', borderRadius: 8, border: '1px solid #FCA5A5', fontSize: 12 }}><strong style={{ color: '#DC2626' }}>Rejection Reason:</strong> {r.rejectionReason}</div>}
                    {r.hrReview && <div style={{ marginBottom: 10, padding: 8, background: '#F0FDF4', borderRadius: 8, border: '1px solid #BBF7D0', fontSize: 11 }}><strong>HR Review:</strong> {r.hrReview.comment} — <em>{r.hrReview.by}, {r.hrReview.date}</em></div>}
                    {r.managerApproval && <div style={{ marginBottom: 10, padding: 8, background: '#EFF6FF', borderRadius: 8, border: '1px solid #BFDBFE', fontSize: 11 }}><strong>Manager Approval:</strong> {r.managerApproval.comment} — <em>{r.managerApproval.by}, {r.managerApproval.date}</em></div>}
                    {r.comments.length > 0 && <div style={{ marginBottom: 10 }}><strong style={{ fontSize: 12 }}>Comments</strong>{r.comments.map((c, i) => <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}><strong>{c.by}</strong> <span style={{ color: 'var(--text-sub)', fontSize: 10 }}>({c.date})</span><p style={{ margin: '2px 0 0' }}>{c.text}</p></div>)}</div>}
                    {isHRAdmin && <div style={{ display: 'flex', gap: 6, marginTop: 12 }}><input className="form-input" style={{ flex: 1, fontSize: 11, padding: '6px 8px' }} placeholder="Add comment..." value={reqComment} onChange={e => setReqComment(e.target.value)} />
                      <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => { if (reqComment.trim()) { setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, comments: [...x.comments, { by: currentUser?.name || '', date: today(), text: reqComment }] } : x)); setReqComment(''); } }}>Send</button></div>}
                    {r.attachments.length > 0 && <div style={{ marginTop: 10 }}><strong style={{ fontSize: 12 }}>Attachments</strong>{r.attachments.map((a, i) => <div key={i} style={{ fontSize: 11, padding: '4px 0', color: '#005172' }}>📎 {a.name} ({(a.size / 1024).toFixed(1)} KB)</div>)}</div>}
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 14 }}>
                      {isHRAdmin && r.status === 'Submitted' && <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'HR Review' as HRReqStatus, hrReview: { by: currentUser?.name || '', date: today(), comment: 'Under review' } } : x))}>Move to HR Review</button>}
                      {isHRAdmin && r.status === 'HR Review' && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved' as HRReqStatus } : x))}>Approve</button>}
                      {isHRAdmin && r.status === 'Approved' && <button className="btn-sm" style={{ background: '#6366F1', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'In Progress' as HRReqStatus } : x))}>Start Processing</button>}
                      {isHRAdmin && r.status === 'In Progress' && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Completed' as HRReqStatus, completedDate: today() } : x))}>Mark Completed</button>}
                      {isHRAdmin && r.status === 'Completed' && <button className="btn-sm" style={{ background: '#4B471A', color: '#fff' }} onClick={() => setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Closed' as HRReqStatus } : x))}>Close Request</button>}
                      {isHRAdmin && r.status !== 'Rejected' && r.status !== 'Closed' && <button className="btn-sm" style={{ background: '#DC2626', color: '#fff' }} onClick={() => { const reason = prompt('Rejection reason:'); if (reason) setHrRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' as HRReqStatus, rejectionReason: reason } : x)); }}>Reject</button>}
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
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 16 }}>
                <div className='kpi-card k1' style={{ padding: 14 }}><div className='kpi-value'>{pendingReqs.length}</div><div className='kpi-label'>Pending Requests</div></div>
                <div className='kpi-card k2' style={{ padding: 14 }}><div className='kpi-value'>{todayReqs.length}</div><div className='kpi-label'>Approved Today</div></div>
                <div className='kpi-card k3' style={{ padding: 14 }}><div className='kpi-value'>{hrRequests.filter(r => r.status === 'Rejected').length}</div><div className='kpi-label'>Rejected</div></div>
                <div className='kpi-card k4' style={{ padding: 14 }}><div className='kpi-value'>{completedReqs.length}</div><div className='kpi-label'>Completed</div></div>
                <div className='kpi-card k5' style={{ padding: 14 }}><div className='kpi-value'>{avgTime}d</div><div className='kpi-label'>Avg Processing</div></div>
                <div className='kpi-card k6' style={{ padding: 14 }}><div className='kpi-value'>{expiringDocs.length}</div><div className='kpi-label'>Expiring Docs</div></div>
              </div>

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
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#1A6B4A', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Monthly HR Requests</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 80, padding: '4px 0' }}>
                    {monthlyReqs.map((m, i) => (<div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', background: 'linear-gradient(to top, #1A6B4A, #2D8A5E)', height: Math.max(3, (m.count / Math.max(1, ...monthlyReqs.map(x => x.count))) * 70), borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                      <span style={{ fontSize: 7, color: 'var(--text-sub)' }}>{['J','F','M','A','M','J','J','A','S','O','N','D'][i]}</span>
                    </div>))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#DC2626', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Document Compliance</div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Document Compliance Rate</span><span style={{ fontWeight: 700 }}>{hrEmployees.length > 0 ? Math.round(((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100) : 0}%</span></div>
                    <div style={{ height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', background: hrEmployees.length > 0 && missingDocs.length < hrEmployees.length / 2 ? '#1A6B4A' : '#DC2626', borderRadius: 6, width: `${hrEmployees.length > 0 ? ((hrEmployees.length - missingDocs.length) / hrEmployees.length) * 100 : 0}%` }} />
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
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#4B471A', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Expiry Monitoring</div>
                  {[
                    { label: 'Employees with Expiring Visas', count: empDocuments.filter(d => d.category === 'Identity Documents' && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#DC2626' },
                    { label: 'Expiring Emirates IDs', count: empDocuments.filter(d => d.name.toLowerCase().includes('emirates') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#EA580C' },
                    { label: 'Expiring Passports', count: empDocuments.filter(d => d.name.toLowerCase().includes('passport') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#A85622' },
                    { label: 'Expiring Labour Cards', count: empDocuments.filter(d => d.name.toLowerCase().includes('labour') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length, color: '#6366F1' },
                    { label: 'Missing Documents', count: missingDocs.length, color: '#4B471A' },
                    { label: 'Expired Documents', count: empDocuments.filter(d => d.status === 'Expired').length, color: '#DC2626' },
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
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 16 }}>
                <div className='kpi-card k1' style={{ padding: 16 }}><div className='kpi-value'>{activeEmployees.length}</div><div className='kpi-label'>Total Employees</div></div>
                <div className='kpi-card k2' style={{ padding: 16 }}><div className='kpi-value'>{activeVisas}</div><div className='kpi-label'>Active Visas</div></div>
                <div className='kpi-card k3' style={{ padding: 16 }}><div className='kpi-value'>{expiringSoon.length}</div><div className='kpi-label'>Visas Expiring Soon</div></div>
                <div className='kpi-card k4' style={{ padding: 16 }}><div className='kpi-value'>{empDocuments.filter(d => d.name.toLowerCase().includes('emirates') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length}</div><div className='kpi-label'>Emirates IDs Expiring</div></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 16 }}>
                <div className='kpi-card k5' style={{ padding: 16 }}><div className='kpi-value'>{empDocuments.filter(d => d.name.toLowerCase().includes('passport') && (d.status === 'Expiring Soon' || d.status === 'Expired')).length}</div><div className='kpi-label'>Passports Expiring</div></div>
                <div className='kpi-card k6' style={{ padding: 16 }}><div className='kpi-value'>{hrOpenReqs.length}</div><div className='kpi-label'>Open HR Requests</div></div>
                <div className='kpi-card k1' style={{ padding: 16 }}><div className='kpi-value'>{hrCompletedReqs.length}</div><div className='kpi-label'>Completed Requests</div></div>
                <div className='kpi-card k2' style={{ padding: 16 }}><div className='kpi-value'>{avgResTime}d</div><div className='kpi-label'>Avg Resolution Time</div></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Department-wise HR Requests</div>
                  {deptHrStats.slice(0, 10).map(d => { const max = Math.max(...deptHrStats.map(x => x.total), 1); return (<div key={d.dept} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 10 }}><span style={{ minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.dept}</span><div style={{ flex: 1, height: 12, background: '#DAD7CB', borderRadius: 6, overflow: 'hidden', display: 'flex' }}><div style={{ height: '100%', background: '#005172', width: `${(d.total / max) * 100}%` }} /></div><span style={{ fontWeight: 700, minWidth: 16, textAlign: 'right', fontSize: 10 }}>{d.total}</span></div>); })}
                  {deptHrStats.length === 0 && <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-sub)', fontSize: 11 }}>No data</div>}
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#1A6B4A', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Monthly HR Trends</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 90, padding: '4px 0' }}>
                    {monthlyTrend.map((m, i) => (<div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <div style={{ width: '100%', background: 'linear-gradient(to top, #1A6B4A, #2D8A5E)', height: Math.max(3, (m.count / maxMonth) * 80), borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                      <span style={{ fontSize: 7, color: 'var(--text-sub)' }}>{m.month.slice(0, 3)}</span>
                    </div>))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#4B471A', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Employee Document Compliance</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ position: 'relative', width: 80, height: 80 }}>
                      <svg viewBox="0 0 36 36" style={{ width: 80, height: 80 }}>
                        <path d="M18 2a16 16 0 1 1 0 32 16 16 0 0 1 0-32" fill="none" stroke="#DAD7CB" strokeWidth="3" />
                        <path d="M18 2a16 16 0 0 1 16 16" fill="none" stroke={complianceRate >= 80 ? '#1A6B4A' : complianceRate >= 50 ? '#EA580C' : '#DC2626'} strokeWidth="3" strokeDasharray={`${complianceRate}, 100`} />
                      </svg>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: 18, fontWeight: 800, color: complianceRate >= 80 ? '#1A6B4A' : complianceRate >= 50 ? '#EA580C' : '#DC2626' }}>{complianceRate}%</div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Employees with documents</span><span style={{ fontWeight: 700 }}>{hrEmployees.length - hrEmployees.filter(e => !empDocuments.some(d => d.empId === e.id)).length}/{hrEmployees.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}><span>Expiring / Expired documents</span><span style={{ fontWeight: 700, color: '#DC2626' }}>{expiringSoon.length}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}><span>Total documents on file</span><span style={{ fontWeight: 700 }}>{empDocuments.length}</span></div>
                    </div>
                  </div>
                </div>
                <div className='card' style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Quick Actions</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button className="btn-sm" style={{ background: '#005172', color: '#fff', fontSize: 10 }} onClick={() => setView('hr-requests')}>📋 View All HR Requests</button>
                    <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff', fontSize: 10 }} onClick={() => setView('hr-dashboard')}>📊 View HR Analytics</button>
                    <button className="btn-sm" style={{ background: '#A85622', color: '#fff', fontSize: 10 }} onClick={() => setView('employees')}>👥 Manage Employees</button>
                    <button className="btn-sm" style={{ background: '#4B471A', color: '#fff', fontSize: 10 }} onClick={() => { const csv = [['Name','Dept','Role','Email','Status'], ...hrEmployees.map(e => [e.name, e.dept, e.role, e.email, e.status])].map(r => r.join(',')).join('\n'); const b = new Blob([csv], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'hr_employees_report.csv'; a.click(); }}>⬇ Export Employee Report</button>
                  </div>
                </div>
              </div>
            </div>);
          })()}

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
      color: editEmployee?.color || ['#005172','#1A6B4A','#EA580C','#6366F1','#A85622','#6E6A28','#DC2626','#4B471A'][Math.floor(Math.random() * 8)],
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
