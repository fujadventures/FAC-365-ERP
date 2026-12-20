'use client';

/**
 * My Tasks & Daily Work — one personal workspace page.
 *
 * Tabs: Overview · Tasks · Daily report · Notes · Team (managers only).
 *
 * Every number and list comes from the server API. The rules (who may see,
 * edit, delete, assign or request more time) live in `src/lib/my-tasks.ts` and
 * the routes enforce them, so this screen never decides permissions alone.
 * Daily reports are `work_reports` rows with periodType 'daily', so the existing
 * approval chain, history and deadlines apply unchanged.
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { ModuleTabs } from '@/components/ui/ModuleTabs';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { Button } from '@/components/ui/Button';
import { DashboardStat, DashboardSurface, DashboardPanel } from '@/components/ui/DashboardPrimitives';
import { apiJson } from '@/lib/api-client';
import { USERS } from '@/data/users';
import type { SystemUser } from '@/types';
import type { MyTask, MyTaskPriority, MyTaskStatus, StickyNote, TaskReminder } from '@/types/my-tasks';
import type { EmployeeWorkReport } from '@/types/work-reports';
import {
  TASK_PRIORITIES, TASK_STATUSES, OPEN_STATUSES, STICKY_COLOURS, STICKY_COLOUR_HEX,
  actorOf, canAssignTo, canDecideExtension, canDeleteTask, canEditTask, canRequestExtension,
  canSeeTask, displayStatus, isTaskManager, isTaskAdmin, taskCounters, todayInDubai,
} from '@/lib/my-tasks';
import { periodFor } from '@/lib/work-reports';

const TZ = 'Asia/Dubai';

const STATUS_HEX: Record<string, string> = {
  'Not Started': '#6B7280',
  'In Progress': '#005172',
  'Pending Approval': '#C98A1B',
  'On Hold': '#7A3B15',
  Completed: '#2E6B4F',
  Overdue: '#A32A22',
  Cancelled: '#6B7280',
};

const PRIORITY_HEX: Record<string, string> = {
  Low: '#6B7280', Medium: '#7A3B15', High: '#C46A35', Urgent: '#A32A22',
};

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};

function StatusPill({ status }: { status: string }) {
  const color = STATUS_HEX[status] || '#6B7280';
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, color, background: `${color}18`, whiteSpace: 'nowrap' }}>
      {status}
    </span>
  );
}

function PriorityPill({ priority }: { priority: string }) {
  const color = PRIORITY_HEX[priority] || '#6B7280';
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, color, background: `${color}14`, whiteSpace: 'nowrap' }}>
      {priority}
    </span>
  );
}

function Modal({ title, subtitle, onClose, children, footer }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
}) {
  /* The page sits in a stacking context below the sidebar, so a plain fixed
     overlay would be covered by it. The portal puts the dialog on <body>. */
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(19,38,45,0.4)', padding: 16 }}
      onClick={onClose} role="presentation">
      <div className="card" style={{ width: '100%', maxWidth: 640, maxHeight: '90vh', overflow: 'auto', padding: 20, background: 'var(--fac-card, #fff)', borderRadius: 14, boxShadow: '0 24px 60px rgba(19,38,45,0.22)' }}
        onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--fac-primary)' }}>{title}</div>
            {subtitle && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button className="btn-ghost" aria-label="Close" style={{ fontSize: 18, lineHeight: 1, padding: '2px 8px' }} onClick={onClose}>×</button>
        </div>
        {children}
        {footer && <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

const Th = ({ label }: { label: string }) => (
  <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, color: 'var(--fac-text-sub)', fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</th>
);
const Td = ({ children, small }: { children: React.ReactNode; small?: boolean }) => (
  <td style={{ padding: '7px 8px', fontSize: small ? 10 : 12, color: 'var(--fac-text)', borderBottom: '1px solid var(--fac-border)', verticalAlign: 'top' }}>{children}</td>
);

type Tab = 'overview' | 'tasks' | 'report' | 'notes' | 'team';

type DailyKey = 'activities' | 'inProgress' | 'pending' | 'delayed' | 'delayReason' | 'support' | 'planned';

const DAILY_FIELDS: { key: DailyKey; label: string; placeholder: string; required?: boolean }[] = [
  { key: 'activities', label: 'Completed work today', placeholder: 'What did you finish today?', required: true },
  { key: 'inProgress', label: 'Work in progress', placeholder: 'What is still moving?' },
  { key: 'pending', label: 'Pending work', placeholder: 'What is waiting?' },
  { key: 'delayed', label: 'Delayed tasks', placeholder: 'What is late?' },
  { key: 'delayReason', label: 'Reason for delay', placeholder: 'Why is it late?' },
  { key: 'support', label: 'Support required', placeholder: 'What do you need, and from whom?' },
  { key: 'planned', label: "Tomorrow's plan", placeholder: 'What comes next?' },
];
const emptyDaily = (): Record<DailyKey, string> => ({
  activities: '', inProgress: '', pending: '', delayed: '', delayReason: '', support: '', planned: '',
});

export default function MyTasksDailyWork() {
  const { currentUser, addNotification } = useERP();
  const user = currentUser as SystemUser | null;
  const actor = useMemo(() => (user ? actorOf(user) : null), [user]);
  const isManager = isTaskManager(actor);
  const isAdmin = isTaskAdmin(actor);
  const today = todayInDubai();

  /* ── data ──────────────────────────────────────────────────────────────── */
  const [tasks, setTasks] = useState<MyTask[]>([]);
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [reports, setReports] = useState<EmployeeWorkReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick(t => t + 1), []);

  const [tab, setTab] = useState<Tab>('overview');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setLoading(true);
    Promise.all([
      apiJson<{ tasks: MyTask[] }>('/api/my-tasks?scope=all'),
      apiJson<{ notes: StickyNote[] }>('/api/my-sticky-notes'),
      apiJson<EmployeeWorkReport[]>('/api/work-reports'),
      apiJson<{ today: string; reminders: TaskReminder[]; alerts?: { key: string; kind: string; message: string }[] }>('/api/my-tasks/reminders'),
    ]).then(([t, n, r, rem]) => {
      if (!alive) return;
      setTasks(t.tasks || []);
      setNotes(n.notes || []);
      setReports(Array.isArray(r) ? r : []);
      setError('');
      /* The server logs each reminder before it returns it, so this list is
         only the reminders that this person has not seen yet. */
      rem.reminders.forEach(item => addNotification({
        message: `[${item.kind === 'report-missing' ? 'Daily report' : item.kind === 'task-overdue' ? 'Overdue' : 'Due soon'}] ${item.message}`,
        user: user.username, read: false, date: new Date().toISOString(), requestId: item.key,
      }));
      /* New task, comment and report decisions reach the same inbox. */
      (rem.alerts ?? []).forEach(item => addNotification({
        message: `[${item.kind === 'task-assigned' ? 'New task' : item.kind === 'task-comment' ? 'Comment' : 'Daily report'}] ${item.message}`,
        user: user.username, read: false, date: new Date().toISOString(), requestId: `alert:${item.key}`,
      }));
    }).catch(e => { if (alive) setError(String((e as Error).message || e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, user?.username]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  /* ── derived ───────────────────────────────────────────────────────────── */
  const myTasks = useMemo(() => tasks.filter(t => t.assignedTo === user?.username || t.assignedBy === user?.username), [tasks, user?.username]);
  const counters = useMemo(() => taskCounters(myTasks, today), [myTasks, today]);
  const teamTasks = useMemo(
    () => tasks.filter(t => t.dept === user?.dept && t.assignedTo !== user?.username),
    [tasks, user?.dept, user?.username],
  );

  const dailyPeriod = useMemo(() => periodFor('daily', new Date(), TZ), []);
  const myDaily = useMemo(
    () => reports.filter(r => r.empId === user?.username && r.periodType === 'daily'),
    [reports, user?.username],
  );
  const todayReport = useMemo(() => myDaily.find(r => r.periodKey === today) || null, [myDaily, today]);
  const dailyEditable = !todayReport || ['Draft', 'Returned to Employee', 'Returned by Manager'].includes(todayReport.status);

  const teamMembers = useMemo(() => {
    const list = USERS.filter(u => (isAdmin ? true : u.dept === user?.dept) && u.status !== 'Inactive');
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [isAdmin, user?.dept]);

  const assignable = useMemo(
    () => teamMembers.filter(u => canAssignTo(actor, u.username, u.dept)),
    [teamMembers, actor],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return myTasks
      .filter(t => !statusFilter || displayStatus(t, today) === statusFilter)
      .filter(t => !q || `${t.title} ${t.description} ${t.assignedToName}`.toLowerCase().includes(q))
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.updatedAt.localeCompare(a.updatedAt));
  }, [myTasks, query, statusFilter, today]);

  const todayList = useMemo(() => myTasks.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate === today), [myTasks, today]);
  const overdueList = useMemo(() => myTasks.filter(t => displayStatus(t, today) === 'Overdue'), [myTasks, today]);
  const nextList = useMemo(
    () => myTasks.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled' && t.dueDate > today)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5),
    [myTasks, today],
  );
  const pinnedNotes = useMemo(() => notes.filter(n => n.pinned).slice(0, 4), [notes]);

  const teamRows = useMemo(() => teamMembers
    .filter(u => u.username !== user?.username)
    .map(u => {
      const own = teamTasks.filter(t => t.assignedTo === u.username);
      const open = own.filter(t => !['Completed', 'Cancelled'].includes(t.status));
      const late = own.filter(t => displayStatus(t, today) === 'Overdue');
      const report = reports.find(r => r.empId === u.username && r.periodType === 'daily' && r.periodKey === today);
      return { user: u, open: open.length, late: late.length, report, tasks: own };
    })
    .sort((a, b) => b.late - a.late || b.open - a.open), [teamMembers, teamTasks, reports, today, user?.username]);

  const extensionQueue = useMemo(
    () => teamTasks.filter(t => t.extension?.status === 'Pending' && canDecideExtension(t, actor)),
    [teamTasks, actor],
  );

  /* ── task actions ──────────────────────────────────────────────────────── */
  const [detail, setDetail] = useState<MyTask | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const emptyNew = {
    title: '', description: '', assignedTo: user?.username || '', priority: 'Medium' as MyTaskPriority,
    status: 'Not Started' as MyTaskStatus, startDate: today, dueDate: '', recurrence: 'None',
  };
  const [newTask, setNewTask] = useState(emptyNew);
  const [busy, setBusy] = useState(false);

  const patchTask = useCallback(async (id: string, body: Record<string, unknown>) => {
    const res = await apiJson<{ task: MyTask }>(`/api/my-tasks/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    setTasks(prev => prev.map(t => (t.id === res.task.id ? res.task : t)));
    setDetail(d => (d && d.id === res.task.id ? res.task : d));
    refresh();
    return res.task;
  }, [refresh]);

  const fail = (e: unknown) => setError(String((e as Error).message || e));

  const createTask = async () => {
    if (!newTask.title.trim()) { setError('Task name is required'); return; }
    setBusy(true); setError('');
    try {
      const res = await apiJson<{ task: MyTask }>('/api/my-tasks', { method: 'POST', body: JSON.stringify({ ...newTask, dept: user?.dept }) });
      setTasks(prev => [res.task, ...prev]);
      if (res.task.assignedTo !== user?.username) {
        addNotification({
          message: `New task from ${user?.name}: "${res.task.title}" is due ${res.task.dueDate ? fmtDate(res.task.dueDate) : 'with no date'}.`,
          user: res.task.assignedTo, read: false, date: new Date().toISOString(), requestId: res.task.id,
        });
      }
      setShowCreate(false);
      setNewTask(emptyNew);
      setNotice('Task created.');
      refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const deleteTask = async (task: MyTask) => {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    try {
      await apiJson(`/api/my-tasks/${task.id}`, { method: 'DELETE' });
      setTasks(prev => prev.filter(t => t.id !== task.id));
      setDetail(null);
      setNotice('Task deleted.');
    } catch (e) { fail(e); }
  };

  /* ── daily report ──────────────────────────────────────────────────────── */
  const [daily, setDaily] = useState(emptyDaily());
  const [dailyBusy, setDailyBusy] = useState(false);
  const [dailyMsg, setDailyMsg] = useState('');
  const dailyLoaded = useRef('');

  useEffect(() => {
    if (!todayReport || dailyLoaded.current === todayReport.id) return;
    dailyLoaded.current = todayReport.id;
    setDaily({
      activities: todayReport.activities || '',
      inProgress: todayReport.inProgress || '',
      pending: todayReport.pending || '',
      delayed: todayReport.delayed || '',
      delayReason: todayReport.delayReason || '',
      support: todayReport.support || '',
      planned: todayReport.planned || '',
    });
  }, [todayReport]);

  const saveDaily = async (thenSubmit: boolean) => {
    if (!user) return;
    if (!daily.activities.trim()) { setDailyMsg('Write the completed work first.'); return; }
    setDailyBusy(true); setDailyMsg('');
    try {
      let report = todayReport;
      const body = {
        periodType: 'daily',
        periodKey: dailyPeriod.periodKey,
        periodLabel: dailyPeriod.periodLabel,
        periodStart: dailyPeriod.periodStart,
        periodEnd: dailyPeriod.periodEnd,
        empDept: user.dept,
        designation: user.role,
        ...daily,
      };
      if (!report) {
        report = await apiJson<{ report: EmployeeWorkReport }>('/api/work-reports', { method: 'POST', body: JSON.stringify(body) }).then(d => d.report);
      } else {
        report = await apiJson<{ report: EmployeeWorkReport }>(`/api/work-reports/${report.id}`, { method: 'PUT', body: JSON.stringify(daily) }).then(d => d.report);
      }
      if (!report) throw new Error('The daily report could not be saved');
      const saved: EmployeeWorkReport = report;
      if (thenSubmit) {
        const submitted: EmployeeWorkReport = await apiJson<{ report: EmployeeWorkReport }>(`/api/work-reports/${saved.id}/actions`, {
          method: 'POST', body: JSON.stringify({ action: saved.status === 'Draft' ? 'submit' : 'resubmit' }),
        }).then(d => d.report);
        setDailyMsg('Daily report submitted for review.');
        addNotification({
          message: `${user.name} submitted the daily work report for ${today}.`,
          user: submitted.managerUsername || 'admin', read: false, date: new Date().toISOString(), requestId: submitted.id,
        });
      } else {
        setDailyMsg('Draft saved.');
      }
      refresh();
    } catch (e) { setDailyMsg(String((e as Error).message || e)); } finally { setDailyBusy(false); }
  };

  /* ── notes ─────────────────────────────────────────────────────────────── */
  const [noteDraft, setNoteDraft] = useState<Record<string, { text: string; colour: string }>>({});
  const noteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const myNotes = useMemo(() => notes.filter(n => n.owner === user?.username), [notes, user?.username]);

  const addNote = async () => {
    try {
      const res = await apiJson<{ note: StickyNote }>('/api/my-sticky-notes', {
        method: 'POST', body: JSON.stringify({ text: 'New note — write here…', colour: 'Sand' }),
      });
      setNotes(prev => [res.note, ...prev]);
      setNoteDraft(prev => ({ ...prev, [res.note.id]: { text: res.note.text, colour: res.note.colour } }));
    } catch (e) { fail(e); }
  };

  const saveNote = useCallback(async (note: StickyNote, patch: Record<string, unknown>) => {
    try {
      const res = await apiJson<{ note: StickyNote }>(`/api/my-sticky-notes/${note.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setNotes(prev => prev.map(n => (n.id === res.note.id ? res.note : n)));
    } catch (e) { fail(e); }
  }, []);

  const typeNote = (note: StickyNote, text: string) => {
    setNoteDraft(prev => ({ ...prev, [note.id]: { text, colour: prev[note.id]?.colour || note.colour } }));
    clearTimeout(noteTimers.current[note.id]);
    noteTimers.current[note.id] = setTimeout(() => {
      if (text.trim()) saveNote(note, { text });
    }, 800);
  };

  const deleteNote = async (note: StickyNote) => {
    if (!window.confirm('Delete this note?')) return;
    try {
      await apiJson(`/api/my-sticky-notes/${note.id}`, { method: 'DELETE' });
      setNotes(prev => prev.filter(n => n.id !== note.id));
    } catch (e) { fail(e); }
  };

  const noteToTask = async (note: StickyNote) => {
    try {
      const res = await apiJson<{ task: MyTask }>(`/api/my-sticky-notes/${note.id}`, {
        method: 'PATCH', body: JSON.stringify({ action: 'to-task' }),
      });
      setTasks(prev => [res.task, ...prev]);
      setNotes(prev => prev.map(n => (n.id === note.id ? { ...n, taskId: res.task.id } : n)));
      setNotice('Note turned into a task.');
    } catch (e) { fail(e); }
  };

  if (!user) return null;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'tasks', label: 'Tasks', count: counters.total },
    { id: 'report', label: 'Daily report' },
    { id: 'notes', label: 'Notes', count: notes.length },
    ...(isManager ? [{ id: 'team', label: 'Team', count: teamRows.length }] : []),
  ];

  return (
    <div id="module" style={{ paddingBottom: 80 }}>
      <ModuleHeader moduleId="planner" />

      <PageActionBar>
        <ModuleTabs inline active={tab} onChange={id => setTab(id as Tab)} ariaLabel="My tasks and daily work sections" tabs={tabs} />
        {tab === 'tasks' && (
          <>
            <ActionSearch value={query} onChange={setQuery} placeholder="Search tasks…" />
            <select className="form-select pa-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Filter tasks by status">
              <option value="">All statuses</option>
              {TASK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </>
        )}
        {(tab === 'tasks' || tab === 'overview') && (
          <Button size="sm" variant="primary" onClick={() => { setNewTask(emptyNew); setShowCreate(true); }}>+ New task</Button>
        )}
        {tab === 'notes' && <Button size="sm" variant="primary" onClick={addNote}>+ New note</Button>}
        {tab === 'report' && dailyEditable && (
          <Button size="sm" variant="primary" loading={dailyBusy} onClick={() => saveDaily(true)}>Submit daily report</Button>
        )}
      </PageActionBar>

      {error && (
        <div style={{ margin: '8px 0', padding: '8px 12px', borderRadius: 10, background: '#FCE8E8', color: 'var(--fac-danger)', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span>{error}</span><button className="btn-ghost" onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {notice && <div style={{ margin: '8px 0', padding: '8px 12px', borderRadius: 10, background: '#E4F2EA', color: '#2E6B4F', fontSize: 12 }}>{notice}</div>}
      {loading && <div style={{ padding: 24, color: 'var(--fac-text-sub)', fontSize: 12 }}>Loading your work…</div>}

      {/* ═══ OVERVIEW ═══ */}
      {!loading && tab === 'overview' && (
        <DashboardSurface>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 12 }}>
            <DashboardStat label="My open tasks" value={counters.total - counters.completed} caption={`${counters.completed} completed`} />
            <DashboardStat label="Due today" value={counters.dueToday} />
            <DashboardStat label="Overdue" value={counters.overdue} warn={counters.overdue > 0} />
            <DashboardStat label="In progress" value={counters.inProgress} />
            <DashboardStat label="Pending approval" value={counters.pendingApproval} />
            <DashboardStat
              label="Today's daily report"
              value={todayReport ? todayReport.status : 'Not started'}
              warn={!todayReport}
              caption={todayReport ? `Submitted ${fmtTime(todayReport.lastSubmittedAt || todayReport.submittedAt)}` : 'Due by 23:00'}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: 12, marginTop: 12 }}>
            <DashboardPanel className="panel">
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Due today ({todayList.length})</div>
              {todayList.length === 0
                ? <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Nothing is due today.</div>
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {todayList.slice(0, 8).map(t => (
                      <button key={t.id} onClick={() => setDetail(t)} className="btn-ghost"
                        style={{ textAlign: 'left', padding: '8px 10px', borderLeft: `3px solid ${PRIORITY_HEX[t.priority] || '#6B7280'}`, borderRadius: 8, background: 'var(--fac-surface-soft, #FAF8F2)' }}>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{t.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--fac-text-sub)' }}>{t.priority} · {t.progress}% · {t.assignedToName}</div>
                      </button>
                    ))}
                  </div>}
            </DashboardPanel>

            <DashboardPanel className="panel">
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Overdue ({overdueList.length})</div>
              {overdueList.length === 0
                ? <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>No overdue task. Good.</div>
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {overdueList.slice(0, 8).map(t => (
                      <button key={t.id} onClick={() => setDetail(t)} className="btn-ghost"
                        style={{ textAlign: 'left', padding: '8px 10px', borderLeft: '3px solid #A32A22', borderRadius: 8, background: '#FCE8E8' }}>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{t.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--fac-text-sub)' }}>Due {fmtDate(t.dueDate)}</div>
                      </button>
                    ))}
                  </div>}
            </DashboardPanel>

            <DashboardPanel className="panel">
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Next deadlines</div>
              {nextList.length === 0
                ? <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>No upcoming deadline.</div>
                : nextList.map(t => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '5px 0', borderBottom: '1px solid var(--fac-border)' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                      <span style={{ color: 'var(--fac-text-sub)', whiteSpace: 'nowrap' }}>{fmtDate(t.dueDate)}</span>
                    </div>
                  ))}
            </DashboardPanel>

            {pinnedNotes.length > 0 && (
              <DashboardPanel className="panel">
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Pinned notes</div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {pinnedNotes.map(n => (
                    <div key={n.id} style={{ padding: 10, borderRadius: 10, background: STICKY_COLOUR_HEX[n.colour] || '#F3EEE3', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 90, overflow: 'hidden' }}>{n.text}</div>
                  ))}
                </div>
              </DashboardPanel>
            )}
          </div>
        </DashboardSurface>
      )}

      {/* ═══ TASKS ═══ */}
      {!loading && tab === 'tasks' && (
        <DashboardPanel className="panel">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <Th label="Task" /><Th label="Status" /><Th label="Priority" /><Th label="Due" />
              <Th label="Progress" /><Th label="Assigned to" /><Th label="Actions" />
            </tr></thead>
            <tbody>
              {filtered.map(t => {
                const shown = displayStatus(t, today);
                return (
                  <tr key={t.id}>
                    <Td>
                      <button className="btn-ghost" style={{ padding: 0, textAlign: 'left', fontWeight: 600 }} onClick={() => setDetail(t)}>{t.title}</button>
                      {t.assignedBy !== user.username && <div style={{ fontSize: 10, color: 'var(--fac-text-sub)' }}>From {t.assignedByName}</div>}
                    </Td>
                    <Td><StatusPill status={shown} /></Td>
                    <Td><PriorityPill priority={t.priority} /></Td>
                    <Td small>{fmtDate(t.dueDate)}</Td>
                    <Td small>{t.progress}%</Td>
                    <Td small>{t.assignedToName}</Td>
                    <Td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {t.status !== 'Completed' && t.status !== 'Cancelled' && (
                          <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px', color: '#2E6B4F' }}
                            onClick={() => patchTask(t.id, { status: 'Completed' }).catch(fail)}>Complete</button>
                        )}
                        {canEditTask(t, actor) && t.status !== 'Completed' && (
                          <select className="form-select" style={{ fontSize: 11, padding: '2px 6px', width: 'auto' }} value={OPEN_STATUSES.includes(t.status) ? t.status : 'In Progress'}
                            aria-label={`Change status of ${t.title}`}
                            onChange={e => patchTask(t.id, { status: e.target.value }).catch(fail)}>
                            {OPEN_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        )}
                        {canDeleteTask(t, actor) && (
                          <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px', color: 'var(--fac-danger)' }} onClick={() => deleteTask(t)}>Delete</button>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{ padding: 20, textAlign: 'center', color: 'var(--fac-text-sub)', fontSize: 12 }}>No task matches this view. Use “+ New task” to add one.</td></tr>
              )}
            </tbody>
          </table>
        </DashboardPanel>
      )}

      {/* ═══ DAILY REPORT ═══ */}
      {!loading && tab === 'report' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: 12 }}>
          <DashboardPanel className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{dailyPeriod.periodLabel}</div>
              {todayReport ? <StatusPill status={todayReport.status} /> : <StatusPill status="Not started" />}
            </div>
            <div style={{ fontSize: 11, color: 'var(--fac-text-sub)', marginBottom: 12 }}>
              {todayReport?.reportNo ? `${todayReport.reportNo} · ` : ''}Send it before 23:00. Save a draft at any time.
            </div>

            {DAILY_FIELDS.map(f => (
              <div className="form-group" key={f.key}>
                <label className="form-label">{f.label}{f.required ? ' *' : ''}</label>
                <textarea className="form-input" rows={f.key === 'activities' ? 4 : 2} value={daily[f.key]}
                  placeholder={f.placeholder} disabled={!dailyEditable}
                  onChange={e => setDaily(prev => ({ ...prev, [f.key]: e.target.value }))} />
              </div>
            ))}

            {dailyMsg && <div style={{ fontSize: 12, margin: '6px 0', color: dailyMsg.startsWith('Daily report submitted') || dailyMsg === 'Draft saved.' ? '#2E6B4F' : 'var(--fac-danger)' }}>{dailyMsg}</div>}

            {dailyEditable && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button size="sm" variant="secondary" loading={dailyBusy} onClick={() => saveDaily(false)}>Save draft</Button>
                <Button size="sm" variant="primary" loading={dailyBusy} onClick={() => saveDaily(true)}>Submit for review</Button>
              </div>
            )}
            {!dailyEditable && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>This report is with the reviewer. You can edit it again if it is returned.</div>}
          </DashboardPanel>

          <DashboardPanel className="panel">
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>My daily reports</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><Th label="Date" /><Th label="Status" /><Th label="Submitted" /><Th label="Reviewer note" /></tr></thead>
              <tbody>
                {myDaily.slice().sort((a, b) => b.periodKey.localeCompare(a.periodKey)).slice(0, 20).map(r => (
                  <tr key={r.id}>
                    <Td small>{fmtDate(r.periodKey)}</Td>
                    <Td><StatusPill status={r.status} /></Td>
                    <Td small>{fmtDate(r.lastSubmittedAt || r.submittedAt)}</Td>
                    <Td small><span style={{ display: 'block', maxWidth: 200, whiteSpace: 'normal' }}>{r.returnReason || r.adminComments || '—'}</span></Td>
                  </tr>
                ))}
                {myDaily.length === 0 && <tr><td colSpan={4} style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--fac-text-sub)' }}>No daily report yet.</td></tr>}
              </tbody>
            </table>

            {todayReport && (todayReport.history || []).length > 0 && (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, margin: '14px 0 6px' }}>History of today's report</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(todayReport.history || []).filter(h => h.visibility === 'all' || isManager || isAdmin).slice().reverse().map(h => (
                    <div key={h.id} style={{ fontSize: 11, color: 'var(--fac-text-sub)', borderLeft: '2px solid var(--fac-border)', paddingLeft: 8 }}>
                      <strong style={{ color: 'var(--fac-text)' }}>{h.action}</strong> · {h.actorName} · {fmtDate(h.date)} {fmtTime(h.date)}
                      {h.comment && <div style={{ whiteSpace: 'pre-wrap' }}>{h.comment}</div>}
                    </div>
                  ))}
                </div>
              </>
            )}
          </DashboardPanel>
        </div>
      )}

      {/* ═══ NOTES ═══ */}
      {!loading && tab === 'notes' && (
        <div>
          {myNotes.length === 0 && notes.length === 0 && (
            <div className="card" style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--fac-text-sub)' }}>No note yet. Use “+ New note”.</div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,240px),1fr))', gap: 12 }}>
            {notes.map(n => {
              const mine = n.owner === user.username;
              const draft = noteDraft[n.id];
              return (
                <div key={n.id} className="card" style={{ padding: 12, background: STICKY_COLOUR_HEX[draft?.colour || n.colour] || '#F3EEE3', border: n.pinned ? '2px solid #A85622' : '1px solid var(--fac-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: 10, color: '#4D5F64' }}>{mine ? 'My note' : `Shared by ${n.ownerName}`}{n.taskId ? ' · task made' : ''}</span>
                    {mine && (
                      <button className="btn-ghost" aria-label={n.pinned ? 'Unpin note' : 'Pin note'} style={{ fontSize: 12, padding: '0 4px' }}
                        onClick={() => saveNote(n, { pinned: !n.pinned })}>{n.pinned ? 'Unpin' : 'Pin'}</button>
                    )}
                  </div>
                  <textarea className="form-input" rows={5} readOnly={!mine}
                    style={{ background: 'transparent', border: 'none', fontSize: 12, resize: 'vertical', padding: 0 }}
                    value={draft?.text ?? n.text}
                    onChange={e => typeNote(n, e.target.value)} />
                  {mine && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
                      <select className="form-select" style={{ fontSize: 11, padding: '2px 6px', width: 'auto' }} aria-label="Note colour"
                        value={draft?.colour || n.colour}
                        onChange={e => {
                          const colour = e.target.value;
                          setNoteDraft(prev => ({ ...prev, [n.id]: { text: prev[n.id]?.text ?? n.text, colour } }));
                          saveNote(n, { colour });
                        }}>
                        {STICKY_COLOURS.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      {!n.taskId && <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => noteToTask(n)}>Make a task</button>}
                      <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px', color: 'var(--fac-danger)' }} onClick={() => deleteNote(n)}>Delete</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══ TEAM (managers) ═══ */}
      {!loading && tab === 'team' && isManager && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {extensionQueue.length > 0 && (
            <DashboardPanel className="panel">
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Deadline extension requests ({extensionQueue.length})</div>
              {extensionQueue.map(t => (
                <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--fac-border)', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 200 }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{t.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--fac-text-sub)' }}>
                      {t.assignedToName} asks for {fmtDate(t.extension.requestedDue)} — {t.extension.reason}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="xs" variant="secondary" onClick={() => patchTask(t.id, { action: 'decide-extension', approve: true }).catch(fail)}>Approve</Button>
                    <Button size="xs" variant="destructive" onClick={() => patchTask(t.id, { action: 'decide-extension', approve: false }).catch(fail)}>Refuse</Button>
                  </div>
                </div>
              ))}
            </DashboardPanel>
          )}

          <DashboardPanel className="panel">
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>My team</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><Th label="Employee" /><Th label="Department" /><Th label="Open tasks" /><Th label="Overdue" /><Th label="Today's daily report" /><Th label="Actions" /></tr></thead>
              <tbody>
                {teamRows.map(row => (
                  <tr key={row.user.username}>
                    <Td>{row.user.name}</Td>
                    <Td small>{row.user.dept}</Td>
                    <Td small>{row.open}</Td>
                    <Td small>{row.late > 0 ? <span style={{ color: 'var(--fac-danger)', fontWeight: 700 }}>{row.late}</span> : 0}</Td>
                    <Td>{row.report ? <StatusPill status={row.report.status} /> : <span style={{ fontSize: 11, color: 'var(--fac-danger)' }}>Missing</span>}</Td>
                    <Td>
                      <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }}
                        onClick={() => { setStatusFilter(''); setQuery(row.user.name); setTab('tasks'); }}>
                        View tasks
                      </button>
                    </Td>
                  </tr>
                ))}
                {teamRows.length === 0 && <tr><td colSpan={6} style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--fac-text-sub)' }}>No team member in your department.</td></tr>}
              </tbody>
            </table>
          </DashboardPanel>

          <DashboardPanel className="panel">
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Team tasks needing attention</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><Th label="Task" /><Th label="Employee" /><Th label="Status" /><Th label="Due" /><Th label="Progress" /></tr></thead>
              <tbody>
                {teamTasks
                  .filter(t => t.status !== 'Completed' && t.status !== 'Cancelled')
                  .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
                  .slice(0, 20)
                  .map(t => (
                    <tr key={t.id}>
                      <Td><button className="btn-ghost" style={{ padding: 0, fontWeight: 600 }} onClick={() => setDetail(t)}>{t.title}</button></Td>
                      <Td small>{t.assignedToName}</Td>
                      <Td><StatusPill status={displayStatus(t, today)} /></Td>
                      <Td small>{fmtDate(t.dueDate)}</Td>
                      <Td small>{t.progress}%</Td>
                    </tr>
                  ))}
                {teamTasks.length === 0 && <tr><td colSpan={5} style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--fac-text-sub)' }}>No task from your team yet.</td></tr>}
              </tbody>
            </table>
          </DashboardPanel>
        </div>
      )}

      {/* ═══ NEW TASK ═══ */}
      {showCreate && (
        <Modal title="New task" subtitle="Give it to yourself, or to a person in your team." onClose={() => setShowCreate(false)}
          footer={<>
            <Button size="sm" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button size="sm" variant="primary" loading={busy} onClick={createTask}>Create task</Button>
          </>}>
          <div className="form-group">
            <label className="form-label">Task name *</label>
            <input className="form-input" value={newTask.title} autoFocus onChange={e => setNewTask(p => ({ ...p, title: e.target.value }))} placeholder="For example: send the weekly report" />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea className="form-input" rows={3} value={newTask.description} onChange={e => setNewTask(p => ({ ...p, description: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="form-group">
              <label className="form-label">Assigned to</label>
              <select className="form-select" value={newTask.assignedTo} onChange={e => setNewTask(p => ({ ...p, assignedTo: e.target.value }))}>
                {assignable.map(u => <option key={u.username} value={u.username}>{u.name}{u.username === user.username ? ' (me)' : ''}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={newTask.priority} onChange={e => setNewTask(p => ({ ...p, priority: e.target.value as MyTaskPriority }))}>
                {TASK_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Start date</label>
              <input className="form-input" type="date" value={newTask.startDate} onChange={e => setNewTask(p => ({ ...p, startDate: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Due date</label>
              <input className="form-input" type="date" value={newTask.dueDate} onChange={e => setNewTask(p => ({ ...p, dueDate: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Repeat</label>
              <select className="form-select" value={newTask.recurrence} onChange={e => setNewTask(p => ({ ...p, recurrence: e.target.value }))}>
                <option value="None">Does not repeat</option>
                <option value="Daily">Every day</option>
                <option value="Weekly">Every week</option>
                <option value="Monthly">Every month</option>
              </select>
            </div>
          </div>
        </Modal>
      )}

      {/* ═══ TASK DETAIL ═══ */}
      {detail && <TaskDetail task={detail} actor={actor} today={today} onClose={() => setDetail(null)}
        onPatch={patchTask} onDelete={deleteTask} onComment={async (id, text) => {
          await apiJson(`/api/my-tasks/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
          const fresh = await apiJson<{ task: MyTask }>(`/api/my-tasks/${id}`);
          setTasks(prev => prev.map(t => (t.id === fresh.task.id ? fresh.task : t)));
          setDetail(fresh.task);
        }} />}
    </div>
  );
}

/* ── Task detail ─────────────────────────────────────────────────────────── */

function TaskDetail({ task, actor, today, onClose, onPatch, onDelete, onComment }: {
  task: MyTask;
  actor: ReturnType<typeof actorOf> | null;
  today: string;
  onClose: () => void;
  onPatch: (id: string, body: Record<string, unknown>) => Promise<MyTask>;
  onDelete: (task: MyTask) => Promise<void>;
  onComment: (id: string, text: string) => Promise<void>;
}) {
  const [comment, setComment] = useState('');
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [requestedDue, setRequestedDue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(String((e as Error).message || e)); } finally { setBusy(false); }
  };

  const canEdit = canEditTask(task, actor);
  const shown = displayStatus(task, today);

  return (
    <Modal title={task.title} subtitle={`${task.assignedToName} · ${task.dept}${task.assignedBy !== task.assignedTo ? ` · from ${task.assignedByName}` : ''}`} onClose={onClose}
      footer={<>
        {canRequestExtension(task, actor) && task.status !== 'Completed' && task.status !== 'Cancelled' && task.extension?.status !== 'Pending' && (
          <Button size="sm" variant="secondary" onClick={() => setExtensionOpen(v => !v)}>Ask for more time</Button>
        )}
        {canDeleteTask(task, actor) && <Button size="sm" variant="destructive" onClick={() => onDelete(task)}>Delete task</Button>}
        <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
      </>}>
      {err && <div style={{ fontSize: 12, color: 'var(--fac-danger)', marginBottom: 8 }}>{err}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <StatusPill status={shown} />
        <PriorityPill priority={task.priority} />
        <span style={{ fontSize: 11, color: 'var(--fac-text-sub)', alignSelf: 'center' }}>Due {fmtDate(task.dueDate)} · {task.progress}%</span>
      </div>

      {task.description && <div style={{ fontSize: 12, whiteSpace: 'pre-wrap', marginBottom: 10 }}>{task.description}</div>}

      {canEdit && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8, marginBottom: 10 }}>
          <div className="form-group">
            <label className="form-label">Status</label>
            <select className="form-select" value={task.status} disabled={busy}
              onChange={e => run(() => onPatch(task.id, { status: e.target.value }))}>
              {TASK_STATUSES.filter(s => s !== 'Overdue').map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Progress (%)</label>
            <input className="form-input" type="number" min={0} max={100} value={task.progress} disabled={busy}
              onChange={e => run(() => onPatch(task.id, { progress: Number(e.target.value) }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Due date</label>
            <input className="form-input" type="date" value={task.dueDate} disabled={busy}
              onChange={e => run(() => onPatch(task.id, { dueDate: e.target.value }))} />
          </div>
        </div>
      )}

      {task.extension?.status && task.extension.status !== 'None' && (
        <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: '#F7EBDF', marginBottom: 10 }}>
          <strong>More time: {task.extension.status}</strong> — new date {fmtDate(task.extension.requestedDue)}. {task.extension.reason}
          {task.extension.comment ? ` Manager note: ${task.extension.comment}` : ''}
        </div>
      )}

      {extensionOpen && (
        <div style={{ border: '1px solid var(--fac-border)', borderRadius: 10, padding: 10, marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Ask for a later due date</div>
          <div className="form-group">
            <label className="form-label">New due date</label>
            <input className="form-input" type="date" value={requestedDue} onChange={e => setRequestedDue(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Reason</label>
            <textarea className="form-input" rows={2} value={reason} onChange={e => setReason(e.target.value)} />
          </div>
          <Button size="sm" variant="primary" loading={busy}
            onClick={() => run(async () => {
              await onPatch(task.id, { action: 'request-extension', requestedDue, reason });
              setExtensionOpen(false); setReason('');
            })}>Send request</Button>
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 700, margin: '10px 0 6px' }}>Comments ({task.comments?.length || 0})</div>
      {(task.comments || []).map(c => (
        <div key={c.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--fac-border)' }}>
          <strong>{c.userName}</strong> <span style={{ color: 'var(--fac-text-sub)', fontSize: 11 }}>{fmtDate(c.date)} {fmtTime(c.date)}</span>
          <div style={{ whiteSpace: 'pre-wrap' }}>{c.text}</div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input className="form-input" style={{ flex: 1 }} value={comment} placeholder="Add a comment…" onChange={e => setComment(e.target.value)} />
        <Button size="sm" variant="secondary" loading={busy} disabled={!comment.trim()}
          onClick={() => run(async () => { await onComment(task.id, comment.trim()); setComment(''); })}>Send</Button>
      </div>

      {(task.auditTrail || []).length > 0 && (
        <>
          <div style={{ fontSize: 12, fontWeight: 700, margin: '12px 0 6px' }}>History</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {task.auditTrail.slice(0, 10).map(a => (
              <div key={a.id} style={{ fontSize: 11, color: 'var(--fac-text-sub)' }}>
                <strong style={{ color: 'var(--fac-text)' }}>{a.action}</strong> · {a.userName} · {fmtDate(a.date)} {fmtTime(a.date)}
                {a.details ? ` — ${a.details}` : ''}
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
