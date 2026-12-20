'use client';

/**
 * My Work Reports — Employee Reporting & Approval Management.
 *
 * Role-adaptive module:
 *   • Employee        → dashboard, own report history, create/edit drafts, submit
 *   • Administration  → review dashboard, management table, return/forward, analytics
 *   • Manager         → pending approvals, approve/reject/return
 *   • Super Admin     → + reporting configuration (deadlines, requirements)
 *
 * All workflow transitions go through the server API — this UI never decides
 * permissions locally; the API re-validates every action.
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { ModuleTabs } from '@/components/ui/ModuleTabs';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { apiJson } from '@/lib/api-client';
import { USERS } from '@/data/users';
import { EMPLOYEES } from '@/data/employees';
import type { SystemUser } from '@/types';
import type {
  EmployeeWorkReport, WorkReportStatus, WorkReportPeriodType, WorkReportConfig, WorkReportHistoryEntry,
} from '@/types/work-reports';
import { WORK_REPORT_STATUS_COLORS } from '@/types/work-reports';
import {
  isWorkReportAdmin, isWorkReportManager, EMPLOYEE_EDITABLE,
  missingSubmissionFields, periodFor, periodDeadline, isOverdueFor,
  missingSubmissions, computeAnalytics,
} from '@/lib/work-reports';
import { DashboardMetric, DashboardPanel, DashboardSurface } from "@/components/ui/DashboardPrimitives";
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';


const DEPTS = [...new Set(EMPLOYEES.map(e => e.dept))].filter(Boolean).sort();
const nowStr = () => new Date().toISOString();
const fmtDT = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};
const fmtD = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const daysSince = (iso?: string | null) => {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86400000));
};

function StatusBadge({ status, size = 11 }: { status: WorkReportStatus; size?: number }) {
  const color = WORK_REPORT_STATUS_COLORS[status] || '#767266';
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: size,
      fontWeight: 700, color, background: `${color}18`, whiteSpace: 'nowrap',
    }}>{status}</span>
  );
}

function Card({ label, value, color, bg, suffix, hint }: { label: string; value: string | number; color: string; bg: string; suffix?: string; hint?: string }) {
  return (
    <DashboardMetric className="kpi-card">
      <div data-metric-label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <div data-metric-label style={{ fontSize: 12, fontWeight: 500, color: 'var(--fac-text-sub)' }}>{label}</div>
        <div style={{ width: 28, height: 28, borderRadius: 6, background: bg, flexShrink: 0 }} />
      </div>
      <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--fac-text)', lineHeight: 1.1 }}>{value}{suffix || ''}</div>
      {hint && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 4 }}>{hint}</div>}
    </DashboardMetric>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <DashboardPanel className="panel">
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>{title}</div>
      {subtitle && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 8 }}>{subtitle}</div>}
      {children}
    </DashboardPanel>
  );
}

/** In-app notification helper — mirrors the ERP notification convention. */
type NotifUser = { username: string; name: string; role: string; dept: string };

export default function MyWorkReports() {
  const { currentUser, addNotification } = useERP();
  const user = currentUser as SystemUser | null;
  const isAdmin = isWorkReportAdmin(user as NotifUser | null);
  // Out of office (B4b): the managers this account covers for today.
  const coveringFor = useCoveringFor(user?.username);
  const isManager = isWorkReportManager(user as NotifUser | null) || coveringFor.length > 0;
  const isSuperAdmin = user?.role === 'Super Admin';

  // ── data ────────────────────────────────────────────────────────────────────
  const [reports, setReports] = useState<EmployeeWorkReport[]>([]);
  const [config, setConfig] = useState<WorkReportConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const refresh = useCallback(() => setReloadTick(t => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      apiJson<EmployeeWorkReport[]>('/api/work-reports'),
      apiJson<WorkReportConfig>('/api/work-reports/config'),
    ]).then(([r, c]) => {
      if (!alive) return;
      setReports(r);
      setConfig(c);
      setError('');
    }).catch(e => { if (alive) setError(String(e.message || e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reloadTick]);

  // ── tabs (role-adaptive) ────────────────────────────────────────────────────
  type Tab = 'dashboard' | 'management' | 'approvals' | 'history' | 'form' | 'analytics' | 'settings';
  const [tab, setTab] = useState<Tab>('dashboard');
  const [editingId, setEditingId] = useState<string | null>(null);

  // ── form state ──────────────────────────────────────────────────────────────
  const [formPeriodType, setFormPeriodType] = useState<WorkReportPeriodType>('weekly');
  const [formPeriodOffset, setFormPeriodOffset] = useState(0); // 0 = current open period
  const [form, setForm] = useState({
    responsibilities: '', activities: '', achievements: '', pending: '',
    challenges: '', planned: '', support: '', remarks: '',
  });
  const [formAttachments, setFormAttachments] = useState<Attachment[]>([]);
  const [formBusy, setFormBusy] = useState(false);
  const [formMsg, setFormMsg] = useState('');

  const tabs = useMemo<{ id: Tab; label: string }[]>(() => {
    const t: { id: Tab; label: string }[] = [{ id: 'dashboard', label: 'Dashboard' }];
    if (isAdmin) t.push({ id: 'management', label: 'Report Management' });
    if (isManager) t.push({ id: 'approvals', label: 'Pending Approvals' });
    t.push({ id: 'history', label: isAdmin || isManager ? 'All Reports' : 'My Reports' });
    t.push({ id: 'form', label: editingId ? 'Edit Report' : 'New Report' });
    if (isAdmin || isManager) t.push({ id: 'analytics', label: 'Analytics' });
    if (isSuperAdmin) t.push({ id: 'settings', label: 'Settings' });
    return t;
  }, [isAdmin, isManager, isSuperAdmin, editingId]);

  const periodOptions = useMemo(() => {
    const out: { offset: number; periodType: WorkReportPeriodType; periodKey: string; periodLabel: string; periodStart: string; periodEnd: string }[] = [];
    const tz = config?.timezone || 'Asia/Dubai';
    for (let i = 0; i < 4; i++) {
      const wk = periodFor('weekly', new Date(Date.now() - i * 7 * 86400000), tz);
      out.push({ offset: i, periodType: 'weekly', ...wk });
    }
    for (let i = 0; i < 4; i++) {
      const d = new Date();
      d.setUTCDate(15);
      d.setUTCMonth(d.getUTCMonth() - i);
      const mo = periodFor('monthly', d, tz);
      out.push({ offset: i, periodType: 'monthly', ...mo });
    }
    for (let i = 0; i < 4; i++) {
      const d = new Date();
      d.setUTCDate(15);
      d.setUTCMonth(d.getUTCMonth() - (i * 3));
      const q = periodFor('quarterly', d, tz);
      out.push({ offset: i, periodType: 'quarterly', ...q });
    }
    for (let i = 0; i < 3; i++) {
      const d = new Date();
      d.setUTCMonth(5);
      d.setUTCFullYear(d.getUTCFullYear() - i);
      const y = periodFor('yearly', d, tz);
      out.push({ offset: i, periodType: 'yearly', ...y });
    }
    return out;
  }, [config?.timezone]);

  const currentPeriod = useMemo(() => {
    return periodOptions.find(p => p.periodType === formPeriodType && p.offset === formPeriodOffset)
      || periodOptions.find(p => p.periodType === formPeriodType)!;
  }, [periodOptions, formPeriodType, formPeriodOffset]);

  const draftForPeriod = useMemo(() =>
    reports.find(r => r.empId === user?.username && r.periodType === currentPeriod.periodType && r.periodKey === currentPeriod.periodKey),
  [reports, user?.username, currentPeriod]);

  const deadlineOf = useMemo(() => {
    if (!config || !currentPeriod) return null;
    return periodDeadline(currentPeriod.periodType, currentPeriod.periodStart, config);
  }, [config, currentPeriod]);

  // Load an existing report into the form.
  const openForm = useCallback((r: EmployeeWorkReport | null) => {
    if (r) {
      setEditingId(r.id);
      setFormPeriodType(r.periodType);
      setForm({
        responsibilities: r.responsibilities, activities: r.activities,
        achievements: r.achievements, pending: r.pending, challenges: r.challenges,
        planned: r.planned, support: r.support, remarks: r.remarks,
      });
      setFormAttachments((r.attachments || []) as Attachment[]);
    } else {
      setEditingId(null);
      setForm({ responsibilities: '', activities: '', achievements: '', pending: '', challenges: '', planned: '', support: '', remarks: '' });
      setFormAttachments([]);
      const continueable = draftForPeriod && (draftForPeriod.status === 'Draft' || draftForPeriod.status === 'Returned to Employee' || draftForPeriod.status === 'Returned by Manager');
      if (continueable) {
        // Continue the editable record for this period instead of creating a duplicate.
        setEditingId(draftForPeriod.id);
        setForm({
          responsibilities: draftForPeriod.responsibilities, activities: draftForPeriod.activities,
          achievements: draftForPeriod.achievements, pending: draftForPeriod.pending,
          challenges: draftForPeriod.challenges, planned: draftForPeriod.planned,
          support: draftForPeriod.support, remarks: draftForPeriod.remarks,
        });
        setFormAttachments((draftForPeriod.attachments || []) as Attachment[]);
      }
    }
    setFormPeriodOffset(0);
    setTab('form');
    setFormMsg('');
  }, [draftForPeriod]);

  // ── dialogs ────────────────────────────────────────────────────────────────
  type DialogKind = 'return' | 'forward' | 'mark-reviewed' | 'approve' | 'reject' | 'manager-return';
  const [dialog, setDialog] = useState<{ kind: DialogKind; report: EmployeeWorkReport; comment: string } | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [viewer, setViewer] = useState<EmployeeWorkReport | null>(null);

  // ── management table filters ───────────────────────────────────────────────
  const [fSearch, setFSearch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fType, setFType] = useState('');
  const [fDept, setFDept] = useState('');
  const [fManager, setFManager] = useState('');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // ── analytics filters ──────────────────────────────────────────────────────
  const [aFrom, setAFrom] = useState('');
  const [aTo, setATo] = useState('');
  const [aDept, setADept] = useState('');
  const [aEmp, setAEmp] = useState('');
  const [aManager, setAManager] = useState('');
  const [aType, setAType] = useState<'all' | WorkReportPeriodType>('all');

  // ── action-line search (per view) ──────────────────────────────────────────
  const [dashQuery, setDashQuery] = useState('');
  const [aQuery, setAQuery] = useState('');

  // ── actions ────────────────────────────────────────────────────────────────
  const act = useCallback(async (report: EmployeeWorkReport, action: string, comment?: string) => {
    const updated = await apiJson<{ success: boolean; report: EmployeeWorkReport }>(`/api/work-reports/${report.id}/actions`, {
      method: 'POST', body: JSON.stringify({ action, comment: comment || '' }),
    });
    return updated.report;
  }, []);

  /** In-app notifications per target user (ERP convention). */
  const notifyUsers = useCallback((targets: string[], message: string, requestId: string) => {
    [...new Set(targets.filter(t => t && t !== user?.username))].forEach(u =>
      addNotification({ message, user: u, read: false, date: nowStr(), requestId }));
  }, [addNotification, user?.username]);

  const adminUsernames = useMemo(() => USERS.filter(u => u.dept === 'Administration' || u.role === 'Super Admin').map(u => u.username), []);

  const doAction = useCallback(async (kind: DialogKind, report: EmployeeWorkReport, comment: string) => {
    const updated = await act(report, kind, comment);
    if (kind === 'return') {
      notifyUsers([updated.empId], `Your work report ${updated.reportNo} (${updated.periodLabel}) was returned by ${user?.name}: ${comment}`, updated.id);
    } else if (kind === 'forward') {
      notifyUsers([updated.managerUsername], `Work report ${updated.reportNo} (${updated.periodLabel}) from ${updated.empName} is awaiting your approval.`, updated.id);
    } else if (kind === 'approve') {
      notifyUsers([updated.empId, ...adminUsernames], `Work report ${updated.reportNo} (${updated.periodLabel}) has been approved by ${user?.name}.`, updated.id);
    } else if (kind === 'reject') {
      notifyUsers([updated.empId, ...adminUsernames], `Work report ${updated.reportNo} (${updated.periodLabel}) was rejected by ${user?.name}: ${comment}`, updated.id);
    } else if (kind === 'manager-return') {
      notifyUsers([updated.empId, ...adminUsernames], `Work report ${updated.reportNo} (${updated.periodLabel}) was returned for revision by ${user?.name}: ${comment}`, updated.id);
    }
    setDialog(null);
    refresh();
  }, [act, notifyUsers, refresh, user?.name, adminUsernames]);

  const submitReport = useCallback(async (report: EmployeeWorkReport, action: 'submit' | 'resubmit') => {
    const updated = await act(report, action);
    notifyUsers(adminUsernames, `${updated.empName} submitted ${updated.periodType === 'weekly' ? 'a weekly' : 'a monthly'} work report (${updated.reportNo} — ${updated.periodLabel}) for review.`, updated.id);
    if (action === 'resubmit') {
      notifyUsers([updated.managerUsername], `${updated.empName} resubmitted work report ${updated.reportNo} (${updated.periodLabel}) after revision.`, updated.id);
    }
    refresh();
  }, [act, notifyUsers, adminUsernames, refresh]);

  const deleteDraft = useCallback(async (report: EmployeeWorkReport) => {
    await apiJson(`/api/work-reports/${report.id}`, { method: 'DELETE' });
    refresh();
  }, [refresh]);

  // ── derive open periods for overdue/missing analytics (server TZ) ──────────
  // derive open periods for overdue/missing analytics (server TZ)
  const openPeriods = useMemo(() => {
    const tz = config?.timezone || 'Asia/Dubai';
    const w = periodFor('weekly', new Date(), tz);
    const m = periodFor('monthly', new Date(), tz);
    const q = periodFor('quarterly', new Date(), tz);
    const y = periodFor('yearly', new Date(), tz);
    return {
      weekly: { periodKey: w.periodKey, periodStart: w.periodStart },
      monthly: { periodKey: m.periodKey, periodStart: m.periodStart },
      quarterly: { periodKey: q.periodKey, periodStart: q.periodStart },
      yearly: { periodKey: y.periodKey, periodStart: y.periodStart },
    };
  }, [config?.timezone]);

  const missing = useMemo(() => {
    if (!user) return [];
    return missingSubmissions(reports, EMPLOYEES as unknown as { id: string; username?: string; name: string; dept: string; status?: string }[], openPeriods);
  }, [reports, openPeriods, user]);

  const overdueCount = useMemo(() => {
    if (!config) return 0;
    return missing.filter(m => {
      const start = openPeriods[m.periodType as keyof typeof openPeriods]?.periodStart;
      return !!start && isOverdueFor(m.periodType, start, config, new Date());
    }).length;
  }, [missing, config, openPeriods]);

  // ── filtered sets ───────────────────────────────────────────────────────────
  /* The action line owns the text search, so it lands on the rows via
     filterByQuery below rather than inside this memo. */
  const mgmtList = useMemo(() => {
    let list = [...reports];
    if (fStatus) list = list.filter(r => r.status === fStatus);
    if (fType) list = list.filter(r => r.periodType === fType);
    if (fDept) list = list.filter(r => r.empDept === fDept);
    if (fManager) list = list.filter(r => r.managerUsername === fManager);
    if (fFrom) list = list.filter(r => r.periodStart >= fFrom);
    if (fTo) list = list.filter(r => r.periodStart <= fTo);
    return list;
  }, [reports, fStatus, fType, fDept, fManager, fFrom, fTo]);

  const myReports = useMemo(() =>
    reports.filter(r => r.empId === user?.username).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
  [reports, user?.username]);

  const myPending = useMemo(() =>
    isManager && user
      ? reports.filter(r => r.status === 'Pending Manager Approval' && r.empId !== user.username
          && (r.managerUsername === user.username || coveringFor.some(c => c.username === r.managerUsername)))
      : [],
  [reports, isManager, user, coveringFor]);

  const analytics = useMemo(() => computeAnalytics(reports, EMPLOYEES as unknown as { dept: string; status?: string }[], {
    from: aFrom || undefined, to: aTo || undefined, dept: aDept || undefined,
    empId: aEmp || undefined, manager: aManager || undefined,
    periodType: aType,
  }), [reports, aFrom, aTo, aDept, aEmp, aManager, aType]);

  // ── rows on screen + the download of exactly those rows ────────────────────
  /* Each view gates its registration, so only the tab the user is looking at
     owns the Excel/PDF pair on its action line. */
  const dashList = isAdmin || isManager ? reports : myReports;
  const dashShown = filterByQuery(dashList, dashQuery);
  const dashPending = filterByQuery(myPending, dashQuery);
  const mgmtShown = filterByQuery(mgmtList, fSearch);
  const histShown = filterByQuery(isAdmin || isManager ? mgmtList : myReports, fSearch);
  const analyticsShown = filterByQuery(analytics.deptCompliance, aQuery);

  useFinanceReport(() => financeReport('Work Reports Dashboard', dashShown, [
    ['Report No', 'reportNo'], ['Employee', 'empName'], ['Department', 'empDept'], ['Type', 'periodType'],
    ['Period', 'periodLabel'], ['Status', 'status'], ['Manager', 'managerName'],
    ['Submitted', r => fmtDT(r.lastSubmittedAt || r.submittedAt)], ['Last Updated', r => fmtDT(r.updatedAt)],
  ]), tab === 'dashboard');

  useFinanceReport(() => financeReport('Report Management', mgmtShown, [
    ['Report No', 'reportNo'], ['Employee', 'empName'], ['Emp ID', 'empId'], ['Department', 'empDept'],
    ['Type', 'periodType'], ['Period', 'periodLabel'],
    ['Submitted', r => fmtDT(r.lastSubmittedAt || r.submittedAt)], ['Assigned Manager', 'managerName'],
    ['Status', 'status'], ['Last Updated', r => fmtDT(r.updatedAt)],
  ]), tab === 'management');

  useFinanceReport(() => financeReport(isAdmin || isManager ? 'All Reports' : 'My Reports', histShown, [
    ['Report No', 'reportNo'], ['Type', 'periodType'], ['Period', 'periodLabel'],
    ['Submitted', r => fmtDT(r.lastSubmittedAt || r.submittedAt)], ['Status', 'status'],
    ['Comments', r => r.returnReason || r.adminComments || ''], ['Last Updated', r => fmtDT(r.updatedAt)],
  ]), tab === 'history');

  useFinanceReport(() => financeReport('Work Report Analytics', analyticsShown, [
    ['Department', 'dept'], ['Submitted Employees', 'submitted'], ['Active Employees', 'total'],
    ['Compliance %', d => d.total ? Math.round((d.submitted / d.total) * 100) : 0],
  ]), tab === 'analytics');

  // ── reminder polling (Administration dashboard) ────────────────────────────
  const sentRemindersRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    try {
      const raw = localStorage.getItem('wr_reminders_sent');
      sentRemindersRef.current = new Set<string>(raw ? JSON.parse(raw) : []);
    } catch { sentRemindersRef.current = new Set(); }
    let alive = true;
    apiJson<{ reminders: { key: string; empId: string; empName: string; periodType: string; periodKey: string; kind: string; message: string }[] }>('/api/work-reports/reminders')
      .then(({ reminders }) => {
        if (!alive || !sentRemindersRef.current) return;
        const sent = sentRemindersRef.current;
        let dirty = false;
        reminders.forEach(r => {
          if (sent.has(r.key)) return; // dedupe — never notify twice for the same event
          sent.add(r.key);
          dirty = true;
          const target = r.kind === 'overdue' ? null : r.empId;
          const audience = target ? [r.empId, ...adminUsernames] : adminUsernames;
          audience.forEach(a => addNotification({
            message: r.kind === 'overdue'
              ? `OVERDUE: ${r.message} (${r.periodType} report for ${r.periodKey})`
              : `Reminder: ${r.message} (${r.periodType} report for ${r.periodKey})`,
            user: a, read: false, date: nowStr(), requestId: r.key,
          }));
        });
        if (dirty) {
          try { localStorage.setItem('wr_reminders_sent', JSON.stringify([...sent].slice(-400))); } catch {}
        }
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, reports]);

  // ════════════════════════════════════════════════════════════════════════════
  if (!user) return null;

  const visibleHistory = (r: EmployeeWorkReport): WorkReportHistoryEntry[] =>
    (r.history || []).filter(h => h.visibility === 'all' || isAdmin || isManager);

  const canEdit = (r: EmployeeWorkReport) => r.empId === user.username && EMPLOYEE_EDITABLE.includes(r.status);
  const canResubmit = (r: EmployeeWorkReport) => r.empId === user.username && (r.status === 'Returned to Employee' || r.status === 'Returned by Manager');
  const canSubmitDraft = (r: EmployeeWorkReport) => r.empId === user.username && r.status === 'Draft';
  const canActAdmin = (r: EmployeeWorkReport) => isAdmin && (r.status === 'Submitted' || r.status === 'Pending Administration Review');
  const canActManager = (r: EmployeeWorkReport) => isManager && r.status === 'Pending Manager Approval' && r.managerUsername === user.username;

  const downloadAttachment = (a: Attachment) => {
    if (!a.data) return;
    const link = document.createElement('a');
    link.href = a.data;
    link.download = a.name;
    link.click();
  };

  // ── form save / submit ─────────────────────────────────────────────────────
  const formMissing = missingSubmissionFields(
    { ...form, attachments: formAttachments as unknown as EmployeeWorkReport['attachments'] },
    config || { requireAttachments: false, requirePlanned: false },
  );

  const validateFormPeriod = (): string | null => {
    if (draftForPeriod && editingId !== draftForPeriod.id) {
      return `You already have a report (${draftForPeriod.reportNo}) for this period. Open it from My Reports instead.`;
    }
    return null;
  };

  const saveForm = async (thenSubmit: boolean) => {
    if (!user) return;
    setFormMsg('');
    const dupErr = validateFormPeriod();
    if (dupErr) { setFormMsg(dupErr); return; }
    if (thenSubmit && formMissing.length) {
      setFormMsg(`Complete the required fields before submitting: ${formMissing.join(', ')}`);
      return;
    }
    setFormBusy(true);
    try {
      let target: EmployeeWorkReport;
      if (editingId) {
        target = await apiJson<{ report: EmployeeWorkReport }>(`/api/work-reports/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, attachments: formAttachments }),
        }).then(d => d.report);
      } else {
        const created = await apiJson<{ report: EmployeeWorkReport }>('/api/work-reports', {
          method: 'POST',
          body: JSON.stringify({
            periodType: currentPeriod.periodType,
            periodKey: currentPeriod.periodKey,
            periodLabel: currentPeriod.periodLabel,
            periodStart: currentPeriod.periodStart,
            periodEnd: currentPeriod.periodEnd,
            empDept: user.dept,
            ...form,
            attachments: formAttachments,
          }),
        }).then(d => d.report);
        target = created;
        setEditingId(created.id);
      }
      if (thenSubmit) {
        const action = target.status === 'Draft' ? 'submit' : 'resubmit';
        await submitReport(target, action as 'submit' | 'resubmit');
        setFormMsg('Report submitted and sent to the Administration Department.');
        setTab('history');
      } else {
        setFormMsg('Draft saved.');
      }
      refresh();
    } catch (e) {
      setFormMsg(String((e as Error).message || e));
    } finally {
      setFormBusy(false);
    }
  };

  // ── shared table row actions ────────────────────────────────────────────────
  const RowActions = ({ r }: { r: EmployeeWorkReport }) => (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => setViewer(r)}>View</button>
      {canEdit(r) && <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => openForm(r)}>Edit</button>}
      {canSubmitDraft(r) && <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-primary)' }} onClick={() => submitReport(r, 'submit').catch(e => setError(String((e as Error).message || e)))}>Submit</button>}
      {canResubmit(r) && <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-primary)' }} onClick={() => submitReport(r, 'resubmit').catch(e => setError(String((e as Error).message || e)))}>Resubmit</button>}
      {canEdit(r) && r.status === 'Draft' && (
        <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-danger)' }}
          onClick={() => { if (window.confirm(`Delete draft ${r.reportNo}?`)) deleteDraft(r).catch(e => setError(String((e as Error).message || e))); }}>
          Delete
        </button>
      )}
      {canActAdmin(r) && (
        <>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12 }}
            onClick={() => setDialog({ kind: 'mark-reviewed', report: r, comment: '' })}>Mark Reviewed</button>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-danger)' }}
            onClick={() => setDialog({ kind: 'return', report: r, comment: '' })}>Return</button>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: '#1F6E43' }}
            onClick={() => setDialog({ kind: 'forward', report: r, comment: '' })}>Forward to Manager</button>
        </>
      )}
      {canActManager(r) && (
        <>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: '#1F6E43' }}
            onClick={() => setDialog({ kind: 'approve', report: r, comment: '' })}>Approve</button>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-danger)' }}
            onClick={() => setDialog({ kind: 'reject', report: r, comment: '' })}>Reject</button>
          <button className="btn-ghost" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--fac-danger)' }}
            onClick={() => setDialog({ kind: 'manager-return', report: r, comment: '' })}>Return</button>
        </>
      )}
    </div>
  );

  const Th = ({ label, w }: { label: string; w?: number }) => (
    <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 12, color: 'var(--fac-text-sub)', fontWeight: 600, whiteSpace: 'nowrap', width: w }}>{label}</th>
  );
  const Td = ({ children, small }: { children: React.ReactNode; small?: boolean }) => (
    <td style={{ padding: '6px 8px', fontSize: small ? 10 : 11, color: 'var(--fac-text)', borderBottom: '1px solid #EDEBE2' }}>{children}</td>
  );

  // ── settings ────────────────────────────────────────────────────────────────
  const [settings, setSettings] = useState<Partial<WorkReportConfig>>({});
  useEffect(() => { if (config) setSettings(config); }, [config]);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  const saveSettings = async () => {
    setSettingsBusy(true);
    setSettingsMsg('');
    try {
      const next = await apiJson<{ config: WorkReportConfig }>('/api/work-reports/config', { method: 'PUT', body: JSON.stringify(settings) });
      setConfig(next.config);
      setSettingsMsg('Configuration saved.');
      refresh();
    } catch (e) { setSettingsMsg(String((e as Error).message || e)); }
    finally { setSettingsBusy(false); }
  };

  const TABS = tabs.map(t => ({ id: t.id, label: t.label }));

  const activeHeadcount = EMPLOYEES.filter(e => !e.status || e.status === 'Active').length;
  const reportCompliancePct = activeHeadcount
    ? Math.round((new Set([...reports.filter(r => r.status !== 'Draft').map(r => r.empId)]).size / activeHeadcount) * 100)
    : 0;

  /* The section switch is a control on the line, not a row above it. */
  const sectionTabs = <ModuleTabs inline active={tab} onChange={(id) => setTab(id as Tab)} ariaLabel="Work report sections" tabs={TABS} />;

  return (
    <div id="module" style={{ paddingBottom: 100 }}>

      {error && <div style={{ margin: '8px 0', padding: '8px 12px', borderRadius: 10, background: '#FCE8E5', color: 'var(--fac-danger)', fontSize: 12 }}>{error}</div>}
      {loading && <div style={{ padding: 24, color: 'var(--fac-text-sub)', fontSize: 12 }}>Loading reports…</div>}

      {/* ═══ DASHBOARD (role-adaptive) ═══ */}
      {!loading && tab === 'dashboard' && (
        <DashboardSurface><div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* One action line high on the page: search, create, the reports list and the export pair. */}
          <PageActionBar>
            {sectionTabs}
            <ActionSearch value={dashQuery} onChange={setDashQuery} placeholder="Search report, employee, period…" />
            {/* Kept because it clears the form state; the New Report tab does not.
                The All Reports button was dropped — that tab already exists. */}
            <button className="btn-primary btn-sm" onClick={() => openForm(null)}>+ New Report</button>
          </PageActionBar>
          {isAdmin ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
                <Card label="Total Reports Received" value={reports.filter(r => r.status !== 'Draft').length} color="#005172" bg="#E0EDF5" />
                <Card label="🔔 Awaiting Your Review" value={reports.filter(r => r.status === 'Submitted' || r.status === 'Pending Administration Review').length} color="#DA7C44" bg="#F4F0DD" />
                <Card label="Returned to Employees" value={reports.filter(r => r.status === 'Returned to Employee').length} color="#B44237" bg="#FCE8E5" />
                <Card label="Forwarded to Managers" value={reports.filter(r => r.status === 'Pending Manager Approval').length} color="#0A3E56" bg="#E5EDF2" />
                <Card label="Approved" value={reports.filter(r => r.status === 'Approved').length} color="#1F6E43" bg="#E5F2E9" />
                <Card label="Rejected" value={reports.filter(r => r.status === 'Rejected').length} color="#C0382E" bg="#FCE8E5" />
                <Card label="Overdue / Missing" value={overdueCount} color="#A32A22" bg="#FCE8E5" hint={`${missing.length} missing across open weekly, monthly, quarterly & yearly periods`} />
              </div>
              <Panel title="Follow-up on overdue submissions" subtitle="Employees who have not submitted the currently open weekly, monthly, quarterly or yearly reports">
                {missing.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>All caught up — no missing submissions for the open periods.</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr><Th label="Employee" /><Th label="Employee ID" /><Th label="Department" /><Th label="Report Type" /><Th label="Period" /><Th label="State" /></tr></thead>
                    <tbody>
                      {missing.slice(0, 25).map((m, i) => {
                        const start = openPeriods[m.periodType as keyof typeof openPeriods]?.periodStart || openPeriods.monthly.periodStart;
                        const od = config ? isOverdueFor(m.periodType, start, config, new Date()) : false;
                        return (
                          <tr key={`${m.empId}-${m.periodType}`}>
                            <Td>{m.empName}</Td><Td small>{m.empId}</Td><Td small>{m.dept}</Td>
                            <Td small>{m.periodType}</Td><Td small>{m.periodKey}</Td>
                            <Td>{od ? <StatusBadge status="Returned to Employee" size={9} /> : <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>open</span>}</Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </Panel>

              {/* ── Recently Submitted Reports (Admin quick view) ── */}
              {(() => {
                const pendingAdmin = dashShown
                  .filter(r => r.status === 'Submitted' || r.status === 'Pending Administration Review')
                  .sort((a, b) => (b.lastSubmittedAt || b.submittedAt || '').localeCompare(a.lastSubmittedAt || a.submittedAt || ''))
                  .slice(0, 10);
                if (pendingAdmin.length === 0) return null;
                return (
                  <Panel title="Recently Submitted Reports" subtitle="Click View or use Report Management for full actions">
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead><tr>
                        <Th label="Report No" /><Th label="Employee" /><Th label="Dept" /><Th label="Type" />
                        <Th label="Period" /><Th label="Submitted" /><Th label="Status" /><Th label="Actions" />
                      </tr></thead>
                      <tbody>
                        {pendingAdmin.map(r => (
                          <tr key={r.id}>
                            <Td small>{r.reportNo}</Td>
                            <Td>{r.empName}</Td>
                            <Td small>{r.empDept}</Td>
                            <Td small>{r.periodType}</Td>
                            <Td small>{r.periodLabel}</Td>
                            <Td small>{fmtDT(r.lastSubmittedAt || r.submittedAt)}</Td>
                            <Td><StatusBadge status={r.status} /></Td>
                            <Td><RowActions r={r} /></Td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                );
              })()}
            </>
          ) : isManager ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
                <Card label="Awaiting Your Approval" value={myPending.length} color="#DA7C44" bg="#F4F0DD" />
                <Card label="Approved (by you)" value={reports.filter(r => r.status === 'Approved' && r.managerUsername === user.username).length} color="#1F6E43" bg="#E5F2E9" />
                <Card label="Rejected (by you)" value={reports.filter(r => r.status === 'Rejected' && r.managerUsername === user.username).length} color="#C0382E" bg="#FCE8E5" />
                <Card label="My Own Drafts" value={myReports.filter(r => r.status === 'Draft').length} color="#767266" bg="#EFEDE4" />
              </div>
              {dashPending.length > 0 && (
                <Panel title="Reports awaiting your decision" subtitle="Reports forwarded by the Administration Department">
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr><Th label="Report No" /><Th label="Employee" /><Th label="Department" /><Th label="Period" /><Th label="Submitted" /><Th label="Days Pending" /><Th label="Actions" /></tr></thead>
                    <tbody>{dashPending.map(r => (
                      <tr key={r.id}>
                        <Td small>{r.reportNo}</Td><Td>{r.empName}</Td><Td small>{r.empDept}</Td><Td small>{r.periodLabel}</Td><Td small>{fmtDT(r.lastSubmittedAt || r.submittedAt)}</Td><Td>{daysSince(r.lastSubmittedAt || r.submittedAt)}</Td>
                        <Td><RowActions r={r} /></Td>
                      </tr>
                    ))}</tbody>
                  </table>
                </Panel>
              )}
            </>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12 }}>
                <Card label="Total Reports" value={myReports.length} color="#005172" bg="#E0EDF5" />
                <Card label="Drafts" value={myReports.filter(r => r.status === 'Draft').length} color="#767266" bg="#EFEDE4" />
                <Card label="Awaiting Admin Review" value={myReports.filter(r => r.status === 'Submitted' || r.status === 'Pending Administration Review').length} color="#DA7C44" bg="#F4F0DD" />
                <Card label="Returned to Me" value={myReports.filter(r => r.status === 'Returned to Employee').length} color="#B44237" bg="#FCE8E5" />
                <Card label="Awaiting Manager" value={myReports.filter(r => r.status === 'Pending Manager Approval').length} color="#282313" bg="#EFEDE4" />
                <Card label="Returned by Manager" value={myReports.filter(r => r.status === 'Returned by Manager').length} color="#B44237" bg="#FCE8E5" />
                <Card label="Approved" value={myReports.filter(r => r.status === 'Approved').length} color="#1F6E43" bg="#E5F2E9" />
                <Card label="Rejected" value={myReports.filter(r => r.status === 'Rejected').length} color="#C0382E" bg="#FCE8E5" />
              </div>
            </>
          )}
        </div></DashboardSurface>
      )}

      {/* ═══ REPORT MANAGEMENT (Administration) ═══ */}
      {!loading && tab === 'management' && isAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <PageActionBar>
            {sectionTabs}
            <ActionSearch value={fSearch} onChange={v => { setFSearch(v); setPage(1); }} placeholder="Search employee / report no…" />
            <select className="form-select pa-filter" value={fStatus} onChange={e => { setFStatus(e.target.value); setPage(1); }} aria-label="Filter reports by status">
              <option value="">All statuses</option>
              {(['Draft', 'Submitted', 'Pending Administration Review', 'Returned to Employee', 'Pending Manager Approval', 'Returned by Manager', 'Approved', 'Rejected'] as WorkReportStatus[]).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="form-select pa-filter" value={fType} onChange={e => { setFType(e.target.value); setPage(1); }} aria-label="Filter reports by type">
              <option value="">All periods</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option>
            </select>
            <select className="form-select pa-filter" value={fDept} onChange={e => { setFDept(e.target.value); setPage(1); }} aria-label="Filter reports by department">
              <option value="">All departments</option>{DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="form-select pa-filter" value={fManager} onChange={e => { setFManager(e.target.value); setPage(1); }} aria-label="Filter reports by manager">
              <option value="">All managers</option>{USERS.filter(u => u.role === 'Manager' || u.role === 'Super Admin').map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
            </select>
            <span className="pa-dates">
              <input className="form-input" type="date" value={fFrom} onChange={e => { setFFrom(e.target.value); setPage(1); }} aria-label="Period from" />
              <span>to</span>
              <input className="form-input" type="date" value={fTo} onChange={e => { setFTo(e.target.value); setPage(1); }} aria-label="Period to" />
            </span>
            {(fSearch || fStatus || fType || fDept || fManager || fFrom || fTo) && (
              <button className="btn-sm btn-outline" onClick={() => {
                setFSearch(''); setFStatus(''); setFType(''); setFDept(''); setFManager(''); setFFrom(''); setFTo(''); setPage(1);
              }}>Clear</button>
            )}
          </PageActionBar>
          <Panel title={`Reports (${mgmtShown.length})`}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <Th label="Report No" /><Th label="Employee" /><Th label="Emp ID" /><Th label="Dept" /><Th label="Type" />
                <Th label="Period" /><Th label="Submitted" /><Th label="Assigned Manager" /><Th label="Status" /><Th label="Days Pending" /><Th label="Actions" />
              </tr></thead>
              <tbody>
                {mgmtShown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(r => (
                  <tr key={r.id}>
                    <Td small>{r.reportNo}</Td>
                    <Td>{r.empName}</Td>
                    <Td small>{r.empId}</Td>
                    <Td small>{r.empDept}</Td>
                    <Td small>{r.periodType}</Td>
                    <Td small>{r.periodLabel}</Td>
                    <Td small>{fmtDT(r.lastSubmittedAt || r.submittedAt)}</Td>
                    <Td small>{r.managerName}</Td>
                    <Td><StatusBadge status={r.status} /></Td>
                    <Td>{daysSince(r.lastSubmittedAt || r.submittedAt)}</Td>
                    <Td><RowActions r={r} /></Td>
                  </tr>
                ))}
                {mgmtShown.length === 0 && <tr><td colSpan={11} style={{ padding: 16, textAlign: 'center', color: 'var(--fac-text-sub)', fontSize: 12 }}>No reports match the filters.</td></tr>}
              </tbody>
            </table>
            {mgmtShown.length > PAGE_SIZE && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 12, color: 'var(--fac-text-sub)' }}>
                <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(p => p - 1)} style={{ fontSize: 12, padding: '3px 10px' }}>Prev</button>
                <span>Page {page} of {Math.ceil(mgmtShown.length / PAGE_SIZE)}</span>
                <button className="btn-ghost" disabled={page * PAGE_SIZE >= mgmtShown.length} onClick={() => setPage(p => p + 1)} style={{ fontSize: 12, padding: '3px 10px' }}>Next</button>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* ═══ PENDING APPROVALS (Manager) ═══ */}
      {!loading && tab === 'approvals' && isManager && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Panel title="Reports awaiting your approval" subtitle="Only reports assigned to you per the ERP reporting hierarchy are shown">
            {myPending.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Nothing pending. All assigned reports have been decided.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><Th label="Report No" /><Th label="Employee" /><Th label="Type" /><Th label="Period" /><Th label="Submitted" /><Th label="Days Pending" /><Th label="Actions" /></tr></thead>
                <tbody>{myPending.map(r => (
                  <tr key={r.id}>
                    <Td small>{r.reportNo}</Td><Td>{r.empName}</Td><Td small>{r.periodType}</Td><Td small>{r.periodLabel}</Td>
                    <Td small>{fmtDT(r.lastSubmittedAt || r.submittedAt)}</Td><Td>{daysSince(r.lastSubmittedAt || r.submittedAt)}</Td>
                    <Td><RowActions r={r} /></Td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </Panel>
        </div>
      )}

      {/* ═══ MY / ALL REPORTS (history) ═══ */}
      {!loading && tab === 'history' && (
        <Panel title={isAdmin || isManager ? 'All Reports' : 'My Report History'}>
          <PageActionBar>
            {sectionTabs}
            <ActionSearch value={fSearch} onChange={v => { setFSearch(v); setPage(1); }} placeholder="Search report, period, status…" />
            {(isAdmin || isManager) && (
              <select className="form-select pa-filter" value={fStatus} onChange={e => { setFStatus(e.target.value); setPage(1); }} aria-label="Filter reports by status">
                <option value="">All statuses</option>{(['Draft', 'Submitted', 'Pending Administration Review', 'Returned to Employee', 'Pending Manager Approval', 'Returned by Manager', 'Approved', 'Rejected'] as WorkReportStatus[]).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </PageActionBar>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <Th label="Report No" /><Th label="Type" /><Th label="Period" /><Th label="Submitted" />
              <Th label="Status" /><Th label="Reviewer Comments" /><Th label="Last Updated" /><Th label="Actions" />
            </tr></thead>
            <tbody>
              {((isAdmin || isManager
                ? histShown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                : histShown
              )).map(r => (
                <tr key={r.id}>
                  <Td small>{r.reportNo}</Td>
                  <Td small>{r.periodType}</Td>
                  <Td small>{r.periodLabel}</Td>
                  <Td small>{fmtDT(r.lastSubmittedAt || r.submittedAt)}</Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td small>
                    <div style={{ maxWidth: 220, whiteSpace: 'normal' }}>
                      {r.returnReason ? `${r.returnReason}` : r.adminComments ? `${r.adminComments}` : '—'}
                    </div>
                  </Td>
                  <Td small>{fmtDT(r.updatedAt)}</Td>
                  <Td><RowActions r={r} /></Td>
                </tr>
              ))}
              {(histShown).length === 0 && (
                <tr><td colSpan={8} style={{ padding: 16, textAlign: 'center', color: 'var(--fac-text-sub)', fontSize: 12 }}>No reports yet{isAdmin || isManager ? '' : ' — start your first report from the Dashboard'}.</td></tr>
              )}
            </tbody>
          </table>
          {(isAdmin || isManager) && histShown.length > PAGE_SIZE && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 12, color: 'var(--fac-text-sub)' }}>
              <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(p => p - 1)} style={{ fontSize: 12, padding: '3px 10px' }}>Prev</button>
              <span>Page {page} of {Math.ceil(histShown.length / PAGE_SIZE)}</span>
              <button className="btn-ghost" disabled={page * PAGE_SIZE >= histShown.length} onClick={() => setPage(p => p + 1)} style={{ fontSize: 12, padding: '3px 10px' }}>Next</button>
            </div>
          )}
        </Panel>
      )}

      {/* ═══ NEW / EDIT REPORT FORM ═══ */}
      {!loading && tab === 'form' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Panel title={editingId ? 'Edit Work Report' : 'New Work Report'} subtitle="Fields marked * are mandatory before submission. Save as draft any time and finish later.">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Report Type *</label>
                <select className="form-input" value={formPeriodType} disabled={!!editingId}
                  onChange={e => { setFormPeriodType(e.target.value as WorkReportPeriodType); setFormPeriodOffset(0); }}>
                  <option value="weekly">Weekly Report</option>
                  <option value="monthly">Monthly Report</option>
                  <option value="quarterly">Quarterly Report</option>
                  <option value="yearly">Yearly Report</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Reporting Period *</label>
                <select className="form-input" value={`${formPeriodType}-${formPeriodOffset}`} disabled={!!editingId}
                  onChange={e => { const v = e.target.value.split('-'); setFormPeriodType(v[0] as WorkReportPeriodType); setFormPeriodOffset(Number(v[1])); }}>
                  {periodOptions.filter(p => p.periodType === formPeriodType).map(p => (
                    <option key={`${p.periodType}-${p.offset}`} value={`${p.periodType}-${p.offset}`}>{p.periodLabel}</option>
                  ))}
                </select>
                {editingId && reports.find(r => r.id === editingId)?.periodLabel}
              </div>
              <div className="form-group">
                <label className="form-label">Period Start / End</label>
                <input className="form-input" disabled value={currentPeriod ? `${fmtD(currentPeriod.periodStart)} — ${fmtD(currentPeriod.periodEnd)}` : ''} />
              </div>
              <div className="form-group">
                <label className="form-label">Submission Deadline</label>
                <input className="form-input" disabled value={deadlineOf ? fmtDT(deadlineOf) : '—'} />
              </div>
              <div className="form-group">
                <label className="form-label">Employee</label>
                <input className="form-input" disabled value={user.name} />
              </div>
              <div className="form-group">
                <label className="form-label">Department</label>
                <input className="form-input" disabled value={user.dept} />
              </div>
            </div>
            {currentPeriod?.periodKey && draftForPeriod && editingId !== draftForPeriod.id && (
              <div style={{ marginTop: 8, padding: '6px 10px', borderRadius: 10, background: '#F4F0DD', fontSize: 12, color: '#97671B' }}>
                A report ({draftForPeriod.reportNo}) already exists for this period — duplicate submissions are not allowed. Open it from My Reports instead.
              </div>
            )}
          </Panel>

          <Panel title="Report Content">
            {([['responsibilities', 'Key Responsibilities & Tasks Completed *', 4], ['activities', 'Work Activities & Progress *', 4], ['achievements', 'Achievements & Deliverables *', 3], ['pending', 'Pending Tasks & Incomplete Activities *', 3], ['challenges', 'Challenges or Issues Encountered', 2], ['planned', 'Planned Activities for the Next Reporting Period', 3], ['support', 'Support or Resources Required', 2], ['remarks', 'Additional Remarks', 2]] as [keyof typeof form, string, number][]).map(([k, label, rows]) => (
              <div className="form-group" key={k}>
                <label className="form-label">{label}</label>
                <textarea className="form-input" rows={rows} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
              </div>
            ))}
            <FileUpload files={formAttachments} setFiles={setFormAttachments} color="#005172" />
            {formMsg && (
              <div style={{ marginTop: 8, padding: '6px 10px', borderRadius: 10, fontSize: 12, background: formMsg.includes('submitted') || formMsg.includes('Draft saved') ? '#E5F2E9' : '#FCE8E5', color: formMsg.includes('submitted') || formMsg.includes('Draft saved') ? '#1F6E43' : '#A32A22' }}>
                {formMsg}{formMissing.length > 0 && formMsg.includes('required fields') ? ` (missing: ${formMissing.join(', ')})` : ''}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn-ghost" disabled={formBusy} onClick={() => saveForm(false)} style={{ padding: '8px 16px', fontSize: 12 }}>
                {formBusy ? 'Saving…' : 'Save Draft'}
              </button>
              <button className="btn-primary" disabled={formBusy} onClick={() => saveForm(true)} style={{ padding: '8px 16px', fontSize: 12 }}>
                {formBusy ? 'Submitting…' : 'Submit Report'}
              </button>
              <button className="btn-ghost" disabled={formBusy} onClick={() => setTab('history')} style={{ padding: '8px 16px', fontSize: 12 }}>Cancel</button>
            </div>
          </Panel>
        </div>
      )}

      {/* ═══ ANALYTICS (Administration / Manager) ═══ */}
      {!loading && tab === 'analytics' && (isAdmin || isManager) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <PageActionBar>
            {sectionTabs}
            <ActionSearch value={aQuery} onChange={setAQuery} placeholder="Search department…" />
            <select className="form-select pa-filter" value={aDept} onChange={e => setADept(e.target.value)} aria-label="Filter analytics by department">
              <option value="">All departments</option>{DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="form-select pa-filter" value={aEmp} onChange={e => setAEmp(e.target.value)} aria-label="Filter analytics by employee">
              <option value="">All employees</option>
              {EMPLOYEES.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <select className="form-select pa-filter" value={aManager} onChange={e => setAManager(e.target.value)} aria-label="Filter analytics by manager">
              <option value="">All managers</option>
              {USERS.filter(u => u.role === 'Manager' || u.role === 'Super Admin').map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
            </select>
            <select className="form-select pa-filter" value={aType} onChange={e => setAType(e.target.value as typeof aType)} aria-label="Filter analytics by report type">
              <option value="all">All periods</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option>
            </select>
            <span className="pa-dates">
              <input className="form-input" type="date" value={aFrom} onChange={e => setAFrom(e.target.value)} aria-label="Analytics range from" />
              <span>to</span>
              <input className="form-input" type="date" value={aTo} onChange={e => setATo(e.target.value)} aria-label="Analytics range to" />
            </span>
          </PageActionBar>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
            <Card label="Submission Compliance" value={reportCompliancePct} suffix="%" color="#1F6E43" bg="#E5F2E9" hint="employees with ≥1 submitted report vs. total active" />
            <Card label="Weekly Submissions" value={analytics.weekly} color="#005172" bg="#E0EDF5" />
            <Card label="Monthly Submissions" value={analytics.monthly} color="#0A3E56" bg="#E5EDF2" />
                <Card label="Quarterly" value={(analytics as any).quarterly ?? reports.filter(r=>r.periodType==='quarterly').length} color="#4B471A" bg="#F5F0D8" />
                <Card label="Yearly" value={(analytics as any).yearly ?? reports.filter(r=>r.periodType==='yearly').length} color="#5C3925" bg="#F7EEE9" />
            <Card label="Pending Admin Review" value={analytics.pendingAdmin} color="#DA7C44" bg="#F4F0DD" />
            <Card label="Pending Manager Approval" value={analytics.pendingManager} color="#282313" bg="#EFEDE4" />
            <Card label="Approved" value={analytics.approved} color="#1F6E43" bg="#E5F2E9" />
            <Card label="Rejected" value={analytics.rejected} color="#C0382E" bg="#FCE8E5" />
            <Card label="Returned" value={analytics.returned} color="#B44237" bg="#FCE8E5" />
            <Card label="Overdue (open periods)" value={overdueCount} color="#A32A22" bg="#FCE8E5" />
            <Card label="Avg Admin Review" value={analytics.avgAdminReviewHours ?? '—'} suffix={analytics.avgAdminReviewHours != null ? 'h' : ''} color="#005172" bg="#E0EDF5" />
            <Card label="Avg Manager Decision" value={analytics.avgManagerDecisionHours ?? '—'} suffix={analytics.avgManagerDecisionHours != null ? 'h' : ''} color="#0A3E56" bg="#E5EDF2" />
          </div>
          <Panel title="Department compliance" subtitle="Employees with at least one submitted report vs. active headcount">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {analyticsShown.map(d => {
                const pct = d.total ? Math.round((d.submitted / d.total) * 100) : 0;
                return (
                  <div key={d.dept}>
                    <div style={{ fontSize: 12, marginBottom: 2, color: 'var(--fac-text)' }}>{d.dept} — {d.submitted}/{d.total} ({pct}%)</div>
                    <div style={{ height: 6, background: '#EFEDE4', borderRadius: 6 }}>
                      <div style={{ height: 6, width: `${pct}%`, background: '#1F6E43', borderRadius: 6 }} />
                    </div>
                  </div>
                );
              })}
              {analyticsShown.length === 0 && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>No data for the selected filters.</div>}
            </div>
          </Panel>
        </div>
      )}

      {/* ═══ SETTINGS (Super Admin) ═══ */}
      {!loading && tab === 'settings' && isSuperAdmin && config && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Panel title="Reporting Configuration" subtitle="Deadlines, requirements, and reminder behaviour — applies to all employees">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Weekly deadline — weekday</label>
                <select className="form-input" value={settings.weeklyDeadlineDay ?? config.weeklyDeadlineDay} onChange={e => setSettings(s => ({ ...s, weeklyDeadlineDay: Number(e.target.value) }))}>
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
                </select>
              </div>
                            <div className="form-group">
                <label className="form-label">Monthly deadline - day of month</label>
                <input className="form-input" type="number" min={1} max={28} value={settings.monthlyDeadlineDay ?? config.monthlyDeadlineDay} onChange={e => setSettings(s => ({ ...s, monthlyDeadlineDay: Number(e.target.value) }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Quarterly deadline - day of next quarter month</label>
                <input className="form-input" type="number" min={1} max={28} value={(settings as any).quarterlyDeadlineDay ?? (config as any).quarterlyDeadlineDay ?? 10} onChange={e => setSettings(s => ({ ...s, quarterlyDeadlineDay: Number(e.target.value) } as any))} />
              </div>
              <div className="form-group">
                <label className="form-label">Yearly deadline - day of January</label>
                <input className="form-input" type="number" min={1} max={28} value={(settings as any).yearlyDeadlineDay ?? (config as any).yearlyDeadlineDay ?? 20} onChange={e => setSettings(s => ({ ...s, yearlyDeadlineDay: Number(e.target.value) } as any))} />
              </div>
              <div className="form-group">
                <label className="form-label">Deadline hour (org timezone)</label>
                <input className="form-input" type="number" min={0} max={23} value={settings.deadlineHour ?? config.deadlineHour} onChange={e => setSettings(s => ({ ...s, deadlineHour: Number(e.target.value) }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Timezone (calendar)</label>
                <select className="form-input" value={settings.timezone ?? config.timezone} onChange={e => setSettings(s => ({ ...s, timezone: e.target.value }))}>
                  {['Asia/Dubai', 'Asia/Riyadh', 'Asia/Qatar', 'UTC', 'Europe/London'].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Max attachments per report</label>
                <input className="form-input" type="number" min={1} max={10} value={settings.maxAttachments ?? config.maxAttachments} onChange={e => setSettings(s => ({ ...s, maxAttachments: Number(e.target.value) }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Remind N days before deadline</label>
                <input className="form-input" type="number" min={0} max={10} value={settings.remindDaysBefore ?? config.remindDaysBefore} onChange={e => setSettings(s => ({ ...s, remindDaysBefore: Number(e.target.value) }))} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fac-text)' }}>
                <input type="checkbox" checked={settings.requireAttachments ?? config.requireAttachments} onChange={e => setSettings(s => ({ ...s, requireAttachments: e.target.checked }))} />
                Require supporting attachments
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fac-text)' }}>
                <input type="checkbox" checked={settings.requirePlanned ?? config.requirePlanned} onChange={e => setSettings(s => ({ ...s, requirePlanned: e.target.checked }))} />
                Require next-period plan
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fac-text)' }}>
                <input type="checkbox" checked={settings.remindersEnabled ?? config.remindersEnabled} onChange={e => setSettings(s => ({ ...s, remindersEnabled: e.target.checked }))} />
                Deadline reminders enabled
              </label>
            </div>
            {settingsMsg && <div style={{ marginTop: 8, fontSize: 12, color: settingsMsg.includes('saved') ? '#1F6E43' : '#A32A22' }}>{settingsMsg}</div>}
            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <button className="btn-primary" disabled={settingsBusy} onClick={saveSettings} style={{ padding: '8px 16px', fontSize: 12 }}>{settingsBusy ? 'Saving…' : 'Save Configuration'}</button>
            </div>
          </Panel>
        </div>
      )}

      {/* ═══ VIEWER MODAL ═══ */}
      {viewer && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={() => setViewer(null)}>
          <div style={{ background: '#FDFCF9', borderRadius: 14, width: 'min(860px, 95vw)', maxHeight: '85vh', overflow: 'auto', padding: 20 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--fac-text)' }}>{viewer.reportNo}</div>
                <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{viewer.periodType === 'weekly' ? 'Weekly' : 'Monthly'} report · {viewer.periodLabel} · {fmtD(viewer.periodStart)} — {fmtD(viewer.periodEnd)}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <StatusBadge status={viewer.status} />
                <button className="btn-ghost" onClick={() => setViewer(null)} style={{ padding: '4px 10px', fontSize: 12 }}>Close</button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 8, marginBottom: 12 }}>
              {[['Employee', viewer.empName], ['Employee ID', viewer.empId], ['Department', viewer.empDept], ['Designation', viewer.designation || '—'], ['Assigned Manager', viewer.managerName]].map(([l, v]) => (
                <div key={l} style={{ background: '#F4F3EC', borderRadius: 10, padding: '6px 10px' }}>
                  <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', textTransform: 'uppercase' }}>{l}</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-text)', fontWeight: 600 }}>{v}</div>
                </div>
              ))}
            </div>
            {([['Key Responsibilities & Tasks Completed', viewer.responsibilities], ['Work Activities & Progress', viewer.activities], ['Achievements & Deliverables', viewer.achievements], ['Pending Tasks & Incomplete Activities', viewer.pending], ['Challenges or Issues Encountered', viewer.challenges], ['Planned Activities for Next Period', viewer.planned], ['Support or Resources Required', viewer.support], ['Additional Remarks', viewer.remarks]] as [string, string][]).map(([l, v]) => v ? (
              <div key={l} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 2 }}>{l}</div>
                <div style={{ fontSize: 12, color: 'var(--fac-text)', whiteSpace: 'pre-wrap', background: '#F4F3EC', borderRadius: 10, padding: 8 }}>{v}</div>
              </div>
            ) : null)}
            {viewer.returnReason && (
              <div style={{ marginTop: 6, padding: 8, borderRadius: 10, background: '#FCE8E5', fontSize: 12, color: 'var(--fac-danger)' }}>
                <strong>Return / rejection reason:</strong> {viewer.returnReason}
              </div>
            )}
            {(viewer.attachments || []).length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 4 }}>Supporting Attachments</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {viewer.attachments.map((a, i) => (
                    <button key={i} className="btn-ghost" style={{ fontSize: 12, padding: '3px 8px' }}
                      onClick={() => downloadAttachment(a as Attachment)}>{a.name}{a.data ? '' : ' (metadata only)'}</button>
                  ))}
                </div>
              </div>
            )}
            {viewer.adminComments && (isAdmin || isManager) && (
              <div style={{ marginTop: 10, padding: 8, borderRadius: 10, background: '#F4F0DD', fontSize: 12, color: '#97671B' }}>
                <strong>Administration review notes (internal):</strong> {viewer.adminComments}
              </div>
            )}
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 6 }}>Approval History</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {visibleHistory(viewer).map(h => (
                  <div key={h.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ width: 8, height: 8, borderRadius: 6, background: 'var(--fac-primary)', marginTop: 4, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--fac-text)' }}><strong>{h.action}</strong> — {h.actorName} ({h.actorRole}) · {fmtDT(h.date)}</div>
                      {h.comment && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', whiteSpace: 'pre-wrap' }}>{h.comment}</div>}
                    </div>
                  </div>
                ))}
                {visibleHistory(viewer).length === 0 && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>No history yet.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ ACTION DIALOGS (return / forward / approve / reject) ═══ */}
      {dialog && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={() => setDialog(null)}>
          <div style={{ background: '#FDFCF9', borderRadius: 14, width: 'min(520px, 94vw)', padding: 20 }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--fac-text)', marginBottom: 4 }}>
              {dialog.kind === 'return' && `Return ${dialog.report.reportNo} to ${dialog.report.empName}`}
              {dialog.kind === 'forward' && `Forward ${dialog.report.reportNo} to ${dialog.report.managerName}`}
              {dialog.kind === 'mark-reviewed' && `Mark ${dialog.report.reportNo} as reviewed`}
              {dialog.kind === 'approve' && `Approve ${dialog.report.reportNo}`}
              {dialog.kind === 'reject' && `Reject ${dialog.report.reportNo}`}
              {dialog.kind === 'manager-return' && `Return ${dialog.report.reportNo} for revision`}
            </div>
            {dialog.kind === 'forward' ? (
              <p style={{ fontSize: 12, color: 'var(--fac-text)', margin: '6px 0 12px' }}>
                The report will be sent to <strong>{dialog.report.managerName}</strong> for final approval. The employee and the assigned Manager will be notified. Continue?
              </p>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: '6px 0 12px' }}>
                {dialog.kind === 'return' || dialog.kind === 'reject' || dialog.kind === 'manager-return'
                  ? 'A written reason is mandatory and will be visible to the employee.'
                  : 'Optional comment for the record.'}
              </p>
            )}
            <textarea className="form-input" rows={3} autoFocus placeholder={dialog.kind === 'return' || dialog.kind === 'reject' || dialog.kind === 'manager-return' ? 'Reason (required)…' : 'Comment (optional)…'}
              value={dialog.comment} onChange={e => setDialog(d => d ? { ...d, comment: e.target.value } : d)} />
            {actionError && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--fac-danger)' }}>{actionError}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
              <button className="btn-ghost" disabled={dialogBusy} onClick={() => { setDialog(null); setActionError(''); }} style={{ padding: '7px 14px', fontSize: 12 }}>Cancel</button>
              <button className="btn-primary" data-testid="wr-dialog-confirm" disabled={dialogBusy} onClick={async () => {
                if (!dialog) return;
                const mustReason = ['return', 'reject', 'manager-return'].includes(dialog.kind);
                if (mustReason && !dialog.comment.trim()) { setActionError('A reason is required.'); return; }
                setDialogBusy(true);
                setActionError('');
                try {
                  await doAction(dialog.kind, dialog.report, dialog.kind === 'approve' ? dialog.comment.trim() : dialog.comment.trim());
                  setTab(dialog.kind === 'forward' || dialog.kind === 'approve' ? 'management' : tab);
                } catch (e) {
                  setActionError(String((e as Error).message || e));
                } finally {
                  setDialogBusy(false);
                }
              }} style={{ padding: '7px 16px', fontSize: 12 }}>
                {dialogBusy ? 'Working…'
                  : dialog.kind === 'return' ? 'Return to Employee'
                    : dialog.kind === 'forward' ? 'Confirm & Forward'
                      : dialog.kind === 'mark-reviewed' ? 'Mark Reviewed'
                        : dialog.kind === 'approve' ? 'Approve'
                          : dialog.kind === 'reject' ? 'Reject'
                            : 'Return for Revision'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
