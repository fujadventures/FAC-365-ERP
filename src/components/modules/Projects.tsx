'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import { EMPLOYEES } from '@/data/employees';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import KPIReport from '@/components/ui/KPIReport';
import type { CalEventType } from '@/components/ui/CalendarView';
import ProjectGantt from '@/components/modules/ProjectGantt';

/* ─── Extended local types ─── */
type ProjectView = 'dashboard' | 'projects' | 'tasks' | 'board' | 'reports' | 'calendar' | 'gantt';
type TaskView = 'list' | 'board';
type Role = 'employee' | 'coordinator' | 'manager' | 'strategic' | 'admin';

interface Milestone {
  id: string; name: string; description: string; projectId: string;
  taskIds: string[]; dueDate: string; completedDate: string;
  status: 'Pending' | 'In Progress' | 'Completed';
  progress: number; priority: string; createdBy: string; createdAt: string;
}
interface TaskComment {
  id: string; user: string; text: string; date: string;
}
interface ExtendedTask {
  taskId: string; progress: number; comments: TaskComment[];
  dailyUpdates: { date: string; text: string }[]; attachments: string[];
  completionApproved: boolean; returnedForRework: boolean; reworkNote: string;
}
interface ProjectAttachment {
  name: string; url: string;
}
interface ProjectActivity {
  id: string; projectId: string; user: string; action: string; date: string;
}
interface ProjectNotification {
  id: string; message: string; read: boolean; date: string; link?: string;
}

/* ─── Persistence helpers ─── */
const LS_KEYS = {
  MILESTONES: 'proj_milestones', ATTACHMENTS: 'proj_attachments',
  EXT_TASKS: 'proj_ext_tasks', ACTIVITIES: 'proj_activities',
  NOTIFS: 'proj_notifs',
};
const loadP = <T,>(k: string, fb: T): T => {
  if (typeof window === 'undefined') return fb;
  try { const s = localStorage.getItem(k); return s ? JSON.parse(s) as T : fb; } catch { return fb; }
};
const saveP = (k: string, d: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(k, JSON.stringify(d)); } catch {}
};

/* ─── Helpers ─── */
const today = () => new Date().toISOString().slice(0, 10);
const num = (n: number) => n.toLocaleString();
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const statusColor = (s: string) => {
  const map: Record<string, string> = {
    Draft: '#6B7280', 'Pending Approval': '#D4A017', Approved: '#2563EB',
    Planning: '#0D9488', 'In Progress': '#005172',
    'On Hold': '#A85622', Delayed: '#C53030', Completed: '#1A6B4A', Cancelled: '#6B7280',
    'Not Started': '#6B7280', Assigned: '#005172', 'Under Review': '#6E6A28',
    Rejected: '#C53030',
  };
  return map[s] || '#6B7280';
};
const priorityColor = (p: string) =>
  p === 'Critical' ? '#C53030' : p === 'High' ? '#A85622' : p === 'Medium' ? '#6E6A28' : '#005172';
const statusBadge = (s: string) => {
  const cls: Record<string, string> = {
    Completed: 'badge-green', 'In Progress': 'badge-blue', 'On Hold': 'badge-gold',
    Planning: 'badge-gray', 'Pending Approval': 'badge-burnt', Delayed: 'badge-red',
    Cancelled: 'badge-red', 'Not Started': 'badge-gray', Assigned: 'badge-blue',
    'Under Review': 'badge-gold', Rejected: 'badge-red',
  };
  return <span className={`badge ${cls[s] || 'badge-gray'}`}>{s}</span>;
};

const PROJECT_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Planning', 'In Progress', 'On Hold', 'Delayed', 'Completed', 'Cancelled'];
const TASK_STATUSES = ['Not Started', 'Assigned', 'In Progress', 'Under Review', 'Completed', 'Rejected', 'Delayed'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const DEPTS = ['Management', 'Strategy', 'Finance', 'HR', 'Marketing', 'IT', 'Rangers', 'Training', 'Permits', 'Projects', 'Destination', 'Exploration', 'Support'];

/* ─── Empty forms ─── */
interface ProjectForm {
  name: string; code: string; desc: string; dept: string; coordinator: string;
  pm: string; team: string; startDate: string; endDate: string;
  priority: string; budget: string; status: string;
  category: string; client: string; riskLevel: string; objectives: string; deliverables: string;
}
const EMPTY_PROJECT: ProjectForm = {
  name: '', code: '', desc: '', dept: '', coordinator: '', pm: '', team: '',
  startDate: today(), endDate: today(), priority: 'Medium', budget: '', status: 'Planning',
  category: '', client: '', riskLevel: 'Medium', objectives: '', deliverables: '',
};
interface TaskForm {
  name: string; desc: string; assignee: string; dept: string; priority: string;
  dueDate: string; estHrs: string; projectId: string;
}
const EMPTY_TASK: TaskForm = {
  name: '', desc: '', assignee: '', dept: '', priority: 'Medium',
  dueDate: today(), estHrs: '', projectId: '',
};
interface MilestoneForm { name: string; description: string; projectId: string; taskIds: string[]; dueDate: string; priority: string; }
const EMPTY_MILESTONE: MilestoneForm = { name: '', description: '', projectId: '', taskIds: [], dueDate: today(), priority: 'Medium' };

/* ─── Seed extended data ─── */
const SEED_MILESTONES: Milestone[] = [
  { id: 'MS-001', name: 'Design Approval', description: 'Approve the trail design layout and materials', projectId: 'PRJ-001', taskIds: ['TSK-001'], dueDate: '2025-04-01', completedDate: '2025-03-28', status: 'Completed', progress: 100, priority: 'High', createdBy: 'Salem Al Neyadi', createdAt: '2025-01-20' },
  { id: 'MS-002', name: 'Phase 1 Complete', description: 'Complete all Phase 1 construction work', projectId: 'PRJ-001', taskIds: ['TSK-002'], dueDate: '2025-06-01', completedDate: '', status: 'In Progress', progress: 65, priority: 'High', createdBy: 'Salem Al Neyadi', createdAt: '2025-01-20' },
  { id: 'MS-003', name: 'System Go-Live', description: 'GPS tracking system fully operational', projectId: 'PRJ-003', taskIds: ['TSK-010'], dueDate: '2025-06-30', completedDate: '', status: 'In Progress', progress: 70, priority: 'Critical', createdBy: 'Omar Al Dhaheri', createdAt: '2025-02-01' },
];
const SEED_EXT_TASKS: ExtendedTask[] = [];
const SEED_ACTIVITIES: ProjectActivity[] = [
  { id: 'A1', projectId: 'PRJ-001', user: 'Salem Al Neyadi', action: 'Created project', date: '2025-01-10' },
];
const SEED_NOTIFS: ProjectNotification[] = [];

/* ─── compute project completion from tasks ─── */
function calcCompletion(projectId: string, tasks: any[], extTasks: ExtendedTask[]): number {
  const pts = tasks.filter((t: any) => t.projectId === projectId);
  if (!pts.length) return 0;
  const total = pts.reduce((s: number, t: any) => {
    const ext = extTasks.find(e => e.taskId === t.id);
    return s + (ext?.progress || (t.status === 'Completed' ? 100 : t.status === 'In Progress' ? 50 : 0));
  }, 0);
  return Math.round(total / pts.length);
}

/* ─── Main Component ─── */
export default function Projects() {
  const ctx = useERP();
  const { projects, projectTasks, currentUser, employees } = ctx;

  /* Persisted local state */
  const [milestones, setMilestones] = useState<Milestone[]>(() => loadP(LS_KEYS.MILESTONES, SEED_MILESTONES));
  const [attachments, setAttachments] = useState<ProjectAttachment[]>(() => loadP(LS_KEYS.ATTACHMENTS, []));
  const [extTasks, setExtTasks] = useState<ExtendedTask[]>(() => loadP(LS_KEYS.EXT_TASKS, SEED_EXT_TASKS));
  const [activities, setActivities] = useState<ProjectActivity[]>(() => loadP(LS_KEYS.ACTIVITIES, SEED_ACTIVITIES));
  const [notifs, setNotifs] = useState<ProjectNotification[]>(() => loadP(LS_KEYS.NOTIFS, SEED_NOTIFS));

  useEffect(() => { saveP(LS_KEYS.MILESTONES, milestones); }, [milestones]);
  useEffect(() => { saveP(LS_KEYS.ATTACHMENTS, attachments); }, [attachments]);
  useEffect(() => { saveP(LS_KEYS.EXT_TASKS, extTasks); }, [extTasks]);
  useEffect(() => { saveP(LS_KEYS.ACTIVITIES, activities); }, [activities]);
  useEffect(() => { saveP(LS_KEYS.NOTIFS, notifs); }, [notifs]);

  /* UI State */
  const [view, setView] = useState<ProjectView>('dashboard');
  const [taskView, setTaskView] = useState<TaskView>('list');
  const [showProjForm, setShowProjForm] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showMsForm, setShowMsForm] = useState(false);
  const [editProjId, setEditProjId] = useState<string | null>(null);
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [editMsId, setEditMsId] = useState<string | null>(null);
  const [pf, setPf] = useState<ProjectForm>(EMPTY_PROJECT);
  const [tf, setTf] = useState<TaskForm>(EMPTY_TASK);
  const [mf, setMf] = useState<MilestoneForm>(EMPTY_MILESTONE);
  const [selProject, setSelProject] = useState<string | null>(null);
  const [selTask, setSelTask] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [projFiles, setProjFiles] = useState<Attachment[]>([]);
  const [projFilesB, setProjFilesB] = useState<Attachment[]>([]);
  const [projFilesC, setProjFilesC] = useState<Attachment[]>([]);
  const [taskFiles, setTaskFiles] = useState<Attachment[]>([]);
  const [taskFilesB, setTaskFilesB] = useState<Attachment[]>([]);
  const [taskFilesC, setTaskFilesC] = useState<Attachment[]>([]);
  const [msFiles, setMsFiles] = useState<Attachment[]>([]);
  const [msFilesB, setMsFilesB] = useState<Attachment[]>([]);
  const [msFilesC, setMsFilesC] = useState<Attachment[]>([]);
  const [taskComment, setTaskComment] = useState('');
  const [taskUpdate, setTaskUpdate] = useState('');
  const [taskProg, setTaskProg] = useState(0);
  const [reportView, setReportView] = useState<'overview' | 'delayed' | 'dept' | 'kpi'>('overview');
  const [filterMsProject, setFilterMsProject] = useState('');

  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const userDept = currentUser?.dept || '';
  const userName = currentUser?.name || '';
  const isManager = currentUser?.role === 'Manager' || isSuperAdmin;
  const isStrategy = userDept === 'Strategy';

  /* Determine user role for project access */
  const userRole: Role = useMemo(() => {
    if (isSuperAdmin) return 'admin';
    if (isStrategy) return 'strategic';
    if (isManager) return 'manager';
    if (userDept === 'Projects') return 'coordinator';
    return 'employee';
  }, [isSuperAdmin, isStrategy, isManager, userDept]);

  /* Filter projects by role */
  const visibleProjects = useMemo(() => {
    let list = [...projects];
    if (filterStatus) list = list.filter(p => p.status === filterStatus);
    if (searchTerm) list = list.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.id.toLowerCase().includes(searchTerm.toLowerCase()));
    if (userRole === 'employee') list = list.filter(p => p.team.includes(userName) || p.pm === userName);
    if (userRole === 'coordinator') list = list.filter(p => p.dept === userDept || p.team.includes(userName));
    if (userRole === 'manager') list = list.filter(p => p.dept === userDept);
    return list;
  }, [projects, filterStatus, searchTerm, userRole, userName, userDept]);

  const visibleTasks = useMemo(() => {
    let list = [...projectTasks];
    if (userRole === 'employee') list = list.filter(t => t.assignee === userName);
    if (userRole === 'coordinator') {
      const myProjIds = projects.filter(p => p.dept === userDept || p.team.includes(userName)).map(p => p.id);
      list = list.filter(t => myProjIds.includes(t.projectId));
    }
    if (userRole === 'manager') {
      const deptProjIds = projects.filter(p => p.dept === userDept).map(p => p.id);
      list = list.filter(t => deptProjIds.includes(t.projectId));
    }
    return list;
  }, [projectTasks, projects, userRole, userName, userDept]);

  /* Stats */
  const stats = useMemo(() => {
    const total = projects.length;
    const active = projects.filter(p => p.status === 'In Progress').length;
    const completed = projects.filter(p => p.status === 'Completed').length;
    const delayed = projects.filter(p => p.status === 'Delayed').length;
    const planning = projects.filter(p => p.status === 'Planning').length;
    const onHold = projects.filter(p => p.status === 'On Hold').length;
    const totalTasks = projectTasks.length;
    const doneTasks = projectTasks.filter(t => t.status === 'Completed').length;
    const myTasks = projectTasks.filter(t => t.assignee === userName).length;
    const myDone = projectTasks.filter(t => t.assignee === userName && t.status === 'Completed').length;
    const myPending = projectTasks.filter(t => t.assignee === userName && (t.status === 'Not Started' || t.status === 'Assigned')).length;
    const overdue = projectTasks.filter(t => t.dueDate < today() && t.status !== 'Completed').length;
    const avgCompletion = total ? Math.round(projects.reduce((s, p) => s + p.completion, 0) / total) : 0;
    return { total, active, completed, delayed, planning, onHold, totalTasks, doneTasks, myTasks, myDone, myPending, overdue, avgCompletion };
  }, [projects, projectTasks, userName]);

  /* Notifications */
  const addNotif = useCallback((msg: string, link?: string) => {
    const n: ProjectNotification = { id: uid(), message: msg, read: false, date: today(), link };
    setNotifs(prev => [n, ...prev]);
  }, []);
  const unreadNotifs = notifs.filter(n => !n.read).length;

  /* Activity */
  const addActivity = useCallback((projectId: string, action: string) => {
    const a: ProjectActivity = { id: uid(), projectId, user: userName, action, date: today() };
    setActivities(prev => [a, ...prev]);
  }, [userName]);

  /* ─── Project CRUD ─── */
  const handleProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, any> = {
      name: pf.name, code: pf.code, status: pf.status, priority: pf.priority,
      budget: Number(pf.budget), pm: pf.pm, dept: pf.dept,
      startDate: pf.startDate, endDate: pf.endDate,
      team: pf.team.split(',').map(s => s.trim()).filter(Boolean),
      desc: pf.desc,
      category: pf.category, client: pf.client, riskLevel: pf.riskLevel,
      objectives: pf.objectives, deliverables: pf.deliverables,
      progress: 0,
    };
    if (editProjId) {
      ctx.updateProject(editProjId, payload as any);
      addActivity(editProjId, `Updated project "${pf.name}"`);
      addNotif(`Project "${pf.name}" updated`);
    } else {
      ctx.addProject({ ...payload, spent: 0, completion: 0 } as any);
      addNotif(`New project "${pf.name}" created`);
    }
    setShowProjForm(false); setEditProjId(null); setPf(EMPTY_PROJECT); setProjFiles([]);
  };

  const openEditProj = (p: typeof projects[0]) => {
    setPf({
      name: p.name, code: (p as any).code || p.id, desc: p.desc, dept: p.dept,
      coordinator: '', pm: p.pm, team: p.team.join(', '),
      startDate: p.startDate, endDate: p.endDate,
      priority: p.priority, budget: String(p.budget), status: p.status,
      category: (p as any).category || '', client: (p as any).client || '',
      riskLevel: (p as any).riskLevel || 'Medium',
      objectives: (p as any).objectives || '', deliverables: (p as any).deliverables || '',
    });
    setEditProjId(p.id);
    setShowProjForm(true);
  };

  /* ─── Task CRUD ─── */
  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const assigneeName = employees.find(em => em.id === tf.assignee)?.name || tf.assignee;
    if (editTaskId) {
      ctx.updateTask(editTaskId, {
        task: tf.name, assignee: assigneeName,
        priority: tf.priority, dueDate: tf.dueDate,
        estimatedHrs: Number(tf.estHrs), status: 'Assigned',
        projectId: tf.projectId,
      } as any);
      addNotif(`Task "${tf.name}" updated`);
    } else {
      ctx.addTask({
        projectId: tf.projectId, task: tf.name, assignee: assigneeName,
        priority: tf.priority, dueDate: tf.dueDate,
        estimatedHrs: Number(tf.estHrs), actualHrs: 0, status: 'Assigned',
      } as any);
      const pName = projects.find(p => p.id === tf.projectId)?.name || '';
      addNotif(`New task "${tf.name}" assigned to ${assigneeName} in ${pName}`);
    }
    setShowTaskForm(false); setEditTaskId(null); setTf(EMPTY_TASK); setTaskFiles([]);
  };

  const openEditTask = (t: typeof projectTasks[0]) => {
    const emp = employees.find(e => e.name === t.assignee);
    setTf({
      name: t.task || t.title || '', desc: '', assignee: emp?.id || t.assignee,
      dept: '', priority: t.priority, dueDate: t.dueDate,
      estHrs: String(t.estimatedHrs), projectId: t.projectId,
    });
    setEditTaskId(t.id);
    setShowTaskForm(true);
  };

  /* ─── Task progress update ─── */
  const updateTaskProgress = (taskId: string, progress: number, updateText?: string) => {
    setExtTasks(prev => {
      const existing = prev.find(e => e.taskId === taskId);
      const entry = { date: today(), text: updateText || `Progress updated to ${progress}%` };
      if (existing) return prev.map(e => e.taskId === taskId ? { ...e, progress, dailyUpdates: [...e.dailyUpdates, entry] } : e);
      return [...prev, { taskId, progress, comments: [], dailyUpdates: [entry], attachments: [], completionApproved: false, returnedForRework: false, reworkNote: '' }];
    });
    if (progress >= 100) {
      ctx.updateTask(taskId, { status: 'Completed' } as any);
      const t = projectTasks.find(x => x.id === taskId);
      if (t) {
        addNotif(`Task "${t.task || t.title}" marked complete`);
        addActivity(t.projectId, `Task "${t.task || t.title}" completed`);
      }
    }
  };

  const addTaskComment = (taskId: string) => {
    if (!taskComment.trim()) return;
    setExtTasks(prev => {
      const existing = prev.find(e => e.taskId === taskId);
      const c: TaskComment = { id: uid(), user: userName, text: taskComment, date: today() };
      if (existing) return prev.map(e => e.taskId === taskId ? { ...e, comments: [...e.comments, c] } : e);
      return [...prev, { taskId, progress: 0, comments: [c], dailyUpdates: [], attachments: [], completionApproved: false, returnedForRework: false, reworkNote: '' }];
    });
    setTaskComment('');
  };

  const approveTaskCompletion = (taskId: string) => {
    setExtTasks(prev => prev.map(e => e.taskId === taskId ? { ...e, completionApproved: true } : e));
    addNotif(`Task completion approved`);
  };

  const returnTaskForRework = (taskId: string, note: string) => {
    setExtTasks(prev => prev.map(e => e.taskId === taskId ? { ...e, returnedForRework: true, reworkNote: note, completionApproved: false, progress: Math.max(50, e.progress - 20) } : e));
    ctx.updateTask(taskId, { status: 'Under Review' } as any);
    addNotif(`Task returned for rework: ${note}`);
  };

  /* ─── Milestones ─── */
  const handleMsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editMsId) {
      setMilestones(prev => prev.map(m => m.id === editMsId ? { ...m, name: mf.name, description: mf.description, projectId: mf.projectId, taskIds: mf.taskIds, dueDate: mf.dueDate, priority: mf.priority, files: msFiles } as unknown as Milestone : m));
      addNotif(`Milestone "${mf.name}" updated`);
    } else {
      const ms = { id: `MS-${uid().slice(0, 4)}`, name: mf.name, description: mf.description, projectId: mf.projectId, taskIds: mf.taskIds, dueDate: mf.dueDate, completedDate: '', status: 'Pending', progress: 0, priority: mf.priority, createdBy: userName, createdAt: today(), files: msFiles } as Milestone;
      setMilestones(prev => [...prev, ms]);
      const pName = projects.find(p => p.id === mf.projectId)?.name || '';
      addNotif(`New milestone "${mf.name}" created for ${pName}`);
      addActivity(mf.projectId, `Created milestone "${mf.name}"`);
    }
    setShowMsForm(false); setEditMsId(null); setMf(EMPTY_MILESTONE); setMsFiles([]);
  };

  /* ─── Auto-update milestone progress from linked tasks ─── */
  useEffect(() => {
    if (!projectTasks || !extTasks) return;
    setMilestones(prev => prev.map(ms => {
      if (!ms.taskIds?.length) return ms;
      const linkedTasks = projectTasks.filter(t => ms.taskIds.includes(t.id));
      if (!linkedTasks.length) return ms;
      const avgProg = Math.round(linkedTasks.reduce((s, t) => {
        const ext = extTasks.find(e => e.taskId === t.id);
        const p = ext?.progress ?? (t.status === 'Completed' ? 100 : t.status === 'In Progress' ? 50 : 0);
        return s + p;
      }, 0) / linkedTasks.length);
      const newStatus: Milestone['status'] = avgProg >= 100 ? 'Completed' : avgProg > 0 ? 'In Progress' : 'Pending';
      const newCompleted = avgProg >= 100 && ms.status !== 'Completed' ? today() : ms.completedDate;
      if (avgProg !== ms.progress || newStatus !== ms.status) {
        if (newStatus === 'Completed' && ms.status !== 'Completed') {
          addNotif(`Milestone "${ms.name}" completed!`);
        }
        return { ...ms, progress: avgProg, status: newStatus, completedDate: newCompleted };
      }
      return ms;
    }));
  }, [projectTasks, extTasks]);

  /* ─── Calendar helpers ─── */
  const calendarDays = useMemo(() => {
    const days: { date: string; tasks: typeof projectTasks }[] = [];
    const start = new Date(); start.setDate(1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const ds = d.toISOString().slice(0, 10);
      days.push({ date: ds, tasks: visibleTasks.filter(t => t.dueDate === ds) });
    }
    return days;
  }, [visibleTasks]);

  /* FAC KPI — Delayed Departments */
  function DelayedDepartmentsView() {
    const juneKpis: { name: string; owner: string; achievement: number; evidence: string; sheet: string }[] =
      (() => { try { const s = localStorage.getItem('proj_kpi_monthly'); if (!s) return []; const d = JSON.parse(s); return d['2026-06'] || []; } catch { return []; } })();
    const delayed = juneKpis.filter(k => k.achievement === 0);
    const sheetMap: Record<string, { owner: string; name: string; evidence: string }[]> = {};
    delayed.forEach(k => { const key = k.sheet; if (!sheetMap[key]) sheetMap[key] = []; sheetMap[key].push({ owner: k.owner, name: k.name, evidence: k.evidence }); });
    const owners = [...new Set(delayed.map(k => k.owner))];
    const totalAll = juneKpis.length;
    const delayedAll = delayed.length;
    const pct = totalAll ? Math.round((delayedAll / totalAll) * 100) : 0;
    return <div>
      <div style={{ display: 'flex', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
        <div className="card" style={{ padding: '14px 20px', flex: 1, minWidth: 180, borderLeft: '4px solid #C53030' }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>June 2026 KPI Delay Rate</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#C53030' }}>{pct}%</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{delayedAll} of {totalAll} KPIs unachieved</div>
        </div>
        <div className="card" style={{ padding: '14px 20px', flex: 1, minWidth: 180, borderLeft: '4px solid #EA580C' }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>Affected Owners</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#EA580C' }}>{owners.length}</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{owners.join(' - ')}</div>
        </div>
      </div>
      {Object.entries(sheetMap).map(([sheet, kpis]) => {
        const sheetOwners = [...new Set(kpis.map(k => k.owner))];
        return <div key={sheet} className="card" style={{ padding: 16, marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: '#C53030' }}>Sheet {sheet} — {kpis.length} Delayed KPIs</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 8 }}>Owners: {sheetOwners.map((o, i) => <span key={o} style={{ display: 'inline-block', background: 'rgba(197,48,48,0.08)', padding: '2px 8px', borderRadius: 4, marginRight: 4, fontWeight: 600, color: '#C53030' }}>{o}</span>)}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
              <th style={{ textAlign: 'left', padding: '8px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>KPI</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Owner</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Evidence</th>
            </tr></thead>
            <tbody>{kpis.map((k, i) => <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '6px 10px', fontSize: 11 }}>{k.name}</td>
              <td style={{ padding: '6px 10px', fontSize: 11, fontWeight: 600 }}>{k.owner}</td>
              <td style={{ padding: '6px 10px', fontSize: 11, color: 'var(--text-sub)' }}>{k.evidence}</td>
            </tr>)}</tbody>
          </table>
        </div>;
      })}
      {juneKpis.length === 0 && <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>No KPI data found for June 2026. Upload KPI data in the KPI Report tab.</div>}
    </div>;
  }

  /* ─── Render ─── */
  if (!currentUser) return null;

  return (
    <div>
      <ModuleHeader moduleId="projects">
        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ borderLeft: '2px solid #003A5230', paddingLeft: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#003A52' }}>{stats.total}</div>
            <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Projects</div>
          </div>
          <div style={{ borderLeft: '2px solid #003A5230', paddingLeft: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#1A6B4A' }}>{stats.active}</div>
            <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Active</div>
          </div>
          <div style={{ borderLeft: '2px solid #003A5230', paddingLeft: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#C53030' }}>{stats.delayed}</div>
            <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Delayed</div>
          </div>
          <div style={{ borderLeft: '2px solid #003A5230', paddingLeft: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#005172' }}>{stats.doneTasks}</div>
            <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Tasks Done</div>
          </div>
        </div>
      </ModuleHeader>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '6px 10px', background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
        {([
          { id: 'dashboard' as ProjectView, label: 'Dashboard', icon: '' },
          { id: 'projects' as ProjectView, label: 'Projects', icon: '' },
          { id: 'tasks' as ProjectView, label: 'Tasks', icon: '' },
          { id: 'board' as ProjectView, label: 'Kanban', icon: '' },
          { id: 'reports' as ProjectView, label: 'Reports', icon: '' },
          { id: 'calendar' as ProjectView, label: 'Calendar', icon: '' },
          { id: 'gantt' as ProjectView, label: 'Gantt', icon: '' },
        ]).map(t => (
          <button key={t.id} onClick={() => setView(t.id)}
            style={{ padding: '7px 16px', borderRadius: 8, border: view === t.id ? '1px solid #005172' : '1px solid transparent', cursor: 'pointer', fontSize: 12,
              background: view === t.id ? '#005172' : 'var(--row-hover)',
              color: view === t.id ? '#fff' : 'var(--text-main)',
              fontWeight: view === t.id ? 700 : 500,
              transition: 'all 0.15s', boxShadow: view === t.id ? '0 2px 6px rgba(0,81,114,0.2)' : 'none' }}>
            {t.icon} {t.label}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <button onClick={() => setShowNotifPanel(true)}
          style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12,
            background: unreadNotifs ? '#C53030' : 'var(--row-hover)', color: unreadNotifs ? '#fff' : 'var(--text-main)', position: 'relative', fontWeight: 500 }}>
           {unreadNotifs > 0 && <span style={{ position: 'absolute', top: -5, right: -5, background: '#C53030', color: '#fff', borderRadius: '50%', width: 18, height: 18, fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--card)', fontWeight: 700 }}>{unreadNotifs}</span>}
        </button>
      </div>

      {/* ======== DASHBOARD VIEW ======== */}
      {view === 'dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <DeptEmployees dept="Projects" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 16 }}>
              {([
                { label: 'Total Projects', value: stats.total, color: '#005172', bg: 'rgba(0,81,114,0.08)', onClick: () => setView('projects') },
                { label: 'Active', value: stats.active, color: '#0D9488', bg: 'rgba(13,148,136,0.08)', onClick: () => { setFilterStatus('In Progress'); setView('projects'); } },
                { label: 'Completed', value: stats.completed, color: '#1A6B4A', bg: 'rgba(26,107,74,0.08)', onClick: () => { setFilterStatus('Completed'); setView('projects'); } },
                { label: 'Delayed', value: stats.delayed, color: '#C53030', bg: 'rgba(197,48,48,0.08)', onClick: () => { setFilterStatus('Delayed'); setView('projects'); } },
                ...(userRole === 'employee' ? [
                  { label: 'My Tasks', value: stats.myTasks, color: '#6E6A28', bg: 'rgba(110,106,40,0.08)', onClick: () => setView('tasks') },
                  { label: 'Done', value: stats.myDone, color: '#1A6B4A', bg: 'rgba(26,107,74,0.08)', onClick: () => setView('tasks') },
                  { label: 'Pending', value: stats.myPending, color: '#EA580C', bg: 'rgba(234,88,12,0.08)', onClick: () => setView('tasks') },
                ] : [
                  { label: 'Total Tasks', value: stats.totalTasks, color: '#6E6A28', bg: 'rgba(110,106,40,0.08)', onClick: () => setView('tasks') },
                  { label: 'Tasks Done', value: stats.doneTasks, color: '#1A6B4A', bg: 'rgba(26,107,74,0.08)', onClick: () => setView('tasks') },
                  { label: 'Overdue', value: stats.overdue, color: '#C53030', bg: 'rgba(197,48,48,0.08)', onClick: () => setView('tasks') },
                ]),
                { label: 'Avg Completion', value: `${stats.avgCompletion}%`, color: '#A85622', bg: 'rgba(168,86,34,0.08)', onClick: () => setView('reports') },
              ] as const).map((k) => (
                <div key={k.label} onClick={k.onClick} style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: '14px 16px', border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', cursor: 'pointer', flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif" }}>{k.label}</div>
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: `linear-gradient(135deg,${k.color}22,${k.color}44)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg viewBox="0 0 20 20" fill="none" stroke={k.color} strokeWidth="1.5" style={{ width: 15, height: 15 }}>
                        {k.label === 'Total Projects' || k.label === 'Active' ? <><path d="M10 2a6 6 0 0 0-6 6c0 4 6 10 6 10s6-6 6-10a6 6 0 0 0-6-6z"/><circle cx="10" cy="8" r="2"/></> : 
                         k.label === 'Completed' ? <path d="M9 2 2 10h3v8h10v-8h3L11 2z" strokeLinejoin="round"/> : 
                         k.label === 'Delayed' ? <><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 2"/></> : 
                         k.label === 'My Tasks' || k.label === 'Total Tasks' ? <><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8h14"/></> : 
                         k.label === 'Done' || k.label === 'Tasks Done' ? <path d="M7 10l2 2 4-4"/> : 
                         k.label === 'Pending' ? <><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 2"/></> : 
                         k.label === 'Overdue' ? <><circle cx="10" cy="10" r="8"/><path d="M10 6v4l2.5 1.5"/></> : 
                         <><rect x="3" y="10" width="4" height="7" rx="0.5"/><rect x="8.5" y="6" width="4" height="11" rx="0.5"/><rect x="14" y="3" width="4" height="14" rx="0.5"/></>}
                      </svg>
                    </div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1.1 }}>{k.value}</div>
                </div>
              ))}
          <BudgetSummaryCard dept="Projects" />
          </div>

          {/* Main content: 2-column layout */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
            {/* LEFT COLUMN */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {userRole === 'employee' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                    <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>My Projects</div>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Total: {visibleProjects.length}</div>
                      <div>
                        {visibleProjects.length === 0 ? (
                          <div className="empty-state">
                            <div className="empty-title">No projects assigned</div>
                            <div className="empty-desc">You are not assigned to any projects yet</div>
                          </div>
                        ) : visibleProjects.slice(0, 5).map(p => (
                          <div key={p.id} onClick={() => setShowDetail(showDetail === p.id ? null : p.id)}
                            style={{ cursor: 'pointer', padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div><strong style={{ fontSize: 13 }}>{p.name}</strong><div style={{ color: 'var(--text-sub)', fontSize: 11 }}> {p.startDate} → {p.endDate}</div></div>
                              <div style={{ textAlign: 'right' }}>
                                <span className={`status-tag ${p.status === 'Completed' ? 'completed' : p.status === 'Delayed' ? 'overdue' : p.status === 'In Progress' || p.status === 'Approved' || p.status === 'Planning' ? 'progress' : 'draft'}`} style={{ background: statusColor(p.status), color: '#fff', fontSize: 10 }}>{p.status}</span>
                                <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginTop: 2 }}>{p.completion}%</div>
                              </div>
                            </div>
                            {showDetail === p.id && (
                              <div style={{ marginTop: 8, padding: 8, background: 'var(--input-bg)', borderRadius: 8 }}>
                                <div style={{ fontSize: 11, marginBottom: 4 }}><strong>PM:</strong> {p.pm} · <strong>Dept:</strong> {p.dept}</div>
                                <div style={{ fontSize: 11, marginBottom: 4 }}><strong>Progress:</strong>
                                  <div style={{ height: 4, background: 'var(--card)', borderRadius: 2, overflow: 'hidden', marginTop: 2 }}>
                                    <div style={{ height: '100%', width: `${p.completion}%`, background: '#005172', borderRadius: 2 }} />
                                  </div>
                                </div>
                                <div style={{ fontSize: 11 }}><strong>Milestones:</strong> {milestones.filter(m => m.projectId === p.id && m.status === 'Completed').length}/{milestones.filter(m => m.projectId === p.id).length} done</div>
                              </div>
                            )}
                          </div>
                        ))}
                        {visibleProjects.length > 5 && <div style={{ textAlign: 'center', padding: 8, fontSize: 11, color: '#005172', cursor: 'pointer' }} onClick={() => setView('projects')}>View all {visibleProjects.length} projects →</div>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                    <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>My Tasks</div>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Pending: {stats.myPending} · Overdue: {stats.overdue}</div>
                      <div>
                        {visibleTasks.length === 0 ? (
                          <div className="empty-state">
                            <div className="empty-title">No tasks assigned</div>
                            <div className="empty-desc">You have no pending tasks</div>
                          </div>
                        ) : visibleTasks.slice(0, 5).map(t => {
                          const ext = extTasks.find(e => e.taskId === t.id);
                          const prog = ext?.progress || (t.status === 'Completed' ? 100 : t.status === 'In Progress' ? 50 : 0);
                          return (
                            <div key={t.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                <div>
                                  <strong style={{ fontSize: 13, cursor: 'pointer' }} onClick={() => setSelTask(selTask === t.id ? null : t.id)}>{t.task || t.title}</strong>
                                  <div style={{ color: t.dueDate < today() && t.status !== 'Completed' ? '#C53030' : 'var(--text-sub)', fontSize: 11 }}>
                                    Due: {t.dueDate} {t.dueDate < today() && t.status !== 'Completed' ? ' Overdue' : ''}
                                  </div>
                                </div>
                                <span className={`status-tag ${t.status === 'Completed' ? 'completed' : t.status === 'In Progress' ? 'progress' : t.status === 'Delayed' || t.status === 'Rejected' ? 'overdue' : t.status === 'Not Started' || t.status === 'Assigned' ? 'pending' : 'draft'}`} style={{ background: statusColor(t.status), color: '#fff', fontSize: 10 }}>{t.status}</span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                <div style={{ flex: 1, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                                  <div style={{ height: '100%', width: `${prog}%`, background: prog >= 100 ? '#1A6B4A' : '#005172', borderRadius: 2 }} />
                                </div>
                                <span style={{ fontSize: 10, fontWeight: 700, color: prog >= 100 ? '#1A6B4A' : '#005172', minWidth: 30, textAlign: 'right' }}>{prog}%</span>
                                <input type="range" min={0} max={100} value={prog}
                                  onChange={e => updateTaskProgress(t.id, Number(e.target.value))}
                                  style={{ width: 80, height: 4 }} />
                              </div>
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button className="btn-sm" onClick={() => { setTaskUpdate(''); setSelTask(t.id); }}
                                  style={{ background: '#005172', color: '#fff', fontSize: 10, padding: '2px 8px' }}> Update</button>
                                <select className="form-select" style={{ width: 'auto', padding: '2px 6px', fontSize: 9 }} value={t.status}
                                  onChange={e => { ctx.updateTask(t.id, { status: e.target.value } as any); addNotif(`Task "${t.task || t.title}" status changed to ${e.target.value}`); }}>
                                  {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                        {visibleTasks.length > 5 && <div style={{ textAlign: 'center', padding: 8, fontSize: 11, color: '#005172', cursor: 'pointer' }} onClick={() => setView('tasks')}>View all {visibleTasks.length} tasks →</div>}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {(userRole === 'coordinator' || userRole === 'manager') && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                  <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>Project Progress</div>
                    <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Avg: {stats.avgCompletion}%</div>
                    <div>
                      {visibleProjects.length === 0 ? (
                        <div className="empty-state">
                          <div className="empty-title">No projects found</div>
                          <div className="empty-desc">No projects match your criteria</div>
                        </div>
                      ) : visibleProjects.slice(0, 8).map(p => (
                        <div key={p.id} style={{ marginBottom: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                            <span><strong>{p.name}</strong> <span style={{ color: 'var(--text-sub)' }}>· {p.pm}</span></span>
                            <span style={{ color: statusColor(p.status), fontWeight: 700, fontSize: 11 }}>{p.status} · {p.completion}%</span>
                          </div>
                          <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${p.completion}%`, background: p.completion >= 100 ? '#1A6B4A' : '#005172', borderRadius: 4, transition: 'width 0.3s' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {userRole === 'strategic' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                    <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>Project Analytics</div>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Key performance metrics</div>
                      <div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          {[
                            { label: 'Completion Rate', value: `${stats.avgCompletion}%`, color: '#005172' },
                            { label: 'Success Rate', value: `${stats.total ? Math.round(stats.completed / stats.total * 100) : 0}%`, color: '#1A6B4A' },
                            { label: 'Delayed Rate', value: `${stats.total ? Math.round(stats.delayed / stats.total * 100) : 0}%`, color: '#C53030' },
                            { label: 'Task Completion', value: `${stats.totalTasks ? Math.round(stats.doneTasks / stats.totalTasks * 100) : 0}%`, color: '#A85622' },
                          ].map(m => (
                            <div key={m.label} style={{ background: 'var(--input-bg)', borderRadius: 8, padding: '10px 12px' }}>
                              <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 2 }}>{m.label}</div>
                              <div style={{ fontSize: 20, fontWeight: 800, color: m.color, fontFamily: "'Playfair Display',serif" }}>{m.value}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                    <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>Dept Performance</div>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Department-wise project completion</div>
                      <div>
                        {DEPTS.filter(d => projects.filter(p => p.dept === d).length > 0).slice(0, 6).length === 0 ? (
                          <div className="empty-state">
                            <div className="empty-title">No department data</div>
                            <div className="empty-desc">Projects need to be created to see department performance</div>
                          </div>
                        ) : DEPTS.filter(d => projects.filter(p => p.dept === d).length > 0).slice(0, 6).map(d => {
                          const dProjs = projects.filter(p => p.dept === d);
                          const dAvg = dProjs.length ? Math.round(dProjs.reduce((s, p) => s + p.completion, 0) / dProjs.length) : 0;
                          return (
                            <div key={d} style={{ marginBottom: 8 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                                <span>{d}</span><strong>{dAvg}%</strong>
                              </div>
                              <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${dAvg}%`, background: dAvg >= 80 ? '#1A6B4A' : dAvg >= 50 ? '#005172' : '#C53030', borderRadius: 2 }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>This Month</div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>{new Date().toLocaleString('default', { month: 'long', year: 'numeric' })}</div>
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1, fontSize: 9 }}>
                      {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                        <div key={d} style={{ textAlign: 'center', fontWeight: 700, padding: '2px 0', color: 'var(--text-sub)', fontSize: 8 }}>{d}</div>
                      ))}
                      {calendarDays.map((d, i) => {
                        const hasTasks = d.tasks.length > 0;
                        const isToday = d.date === today();
                        return (
                          <div key={i} style={{
                            padding: '3px 0', textAlign: 'center', borderRadius: 4, fontSize: 9,
                            background: isToday ? '#005172' : hasTasks ? 'rgba(0,81,114,0.1)' : 'transparent',
                            color: isToday ? '#fff' : hasTasks ? '#005172' : 'var(--text)',
                            fontWeight: isToday || hasTasks ? 700 : 400,
                            cursor: hasTasks ? 'pointer' : 'default',
                          }} title={d.tasks.map(t => `${t.task || t.title}`).join(', ')}>
                            {new Date(d.date).getDate()}
                            {hasTasks && <div style={{ fontSize: 6, marginTop: 0 }}>●</div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>Recent Activity</div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Latest project events</div>
                  <div>
                    <div style={{ maxHeight: 220, overflowY: 'auto', fontSize: 11 }}>
                      {activities.length === 0 ? (
                        <div className="empty-state">
                          <div className="empty-title">No activity yet</div>
                          <div className="empty-desc">Activity will appear as projects are updated</div>
                        </div>
                      ) : activities.slice(0, 10).map(a => (
                        <div key={a.id} style={{ padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                          <span style={{ fontWeight: 700, color: '#005172' }}>{a.user}</span>
                          <span style={{ color: 'var(--text)' }}> {a.action}</span>
                          <div style={{ color: 'var(--text-sub)', fontSize: 9, marginTop: 1 }}>{a.date}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {userRole !== 'employee' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                  <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 8, fontFamily: "'Poppins',sans-serif" }}>Resource Workload</div>
                    <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif", marginBottom: 10 }}>Task distribution by assignee</div>
                    <div>
                      {(() => {
                        const taskAssignees = [...new Set(visibleTasks.map(t => t.assignee))].slice(0, 8);
                        return taskAssignees.length === 0 ? (
                          <div className="empty-state">
                            <div className="empty-title">No tasks assigned</div>
                            <div className="empty-desc">Tasks need to be assigned to see workload</div>
                          </div>
                        ) : taskAssignees.map(name => {
                          const total = visibleTasks.filter(t => t.assignee === name).length;
                          const done = visibleTasks.filter(t => t.assignee === name && t.status === 'Completed').length;
                          const pct = total ? Math.round(done / total * 100) : 0;
                          const overdue = visibleTasks.filter(t => t.assignee === name && t.dueDate < today() && t.status !== 'Completed').length;
                          return (
                            <div key={name} style={{ marginBottom: 8, fontSize: 11 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                                <span style={{ fontWeight: 600 }}>{name}</span>
                                <span style={{ color: overdue > 0 ? '#C53030' : 'var(--text-sub)' }}>
                                  {done}/{total} tasks {overdue > 0 && `· ${overdue} overdue`}
                                </span>
                              </div>
                              <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${pct}%`, background: overdue > 0 ? '#C53030' : '#005172', borderRadius: 2 }} />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======== PROJECTS VIEW ======== */}
      {view === 'projects' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
                <option value="">All Statuses</option>
                {PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <input className="form-input" style={{ width: 200, padding: '4px 8px', fontSize: 11 }} placeholder="Search projects..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
            </div>
            {(userRole === 'admin' || userRole === 'manager' || userRole === 'coordinator') && (
              <button className="btn-primary" onClick={() => { setPf(EMPTY_PROJECT); setEditProjId(null); setShowProjForm(true); }}>+ Add Project</button>
            )}
          </div>

          {/* Project cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {visibleProjects.map(p => {
              const pMs = milestones.filter(m => m.id.startsWith('MS'));
              const budgetPct = p.budget > 0 ? Math.min(100, Math.round((p.spent / p.budget) * 100)) : 0;
              return (
                <div key={p.id} className="card" style={{ cursor: 'pointer', borderLeft: `3px solid ${statusColor(p.status)}` }}
                  onClick={() => setShowDetail(showDetail === p.id ? null : p.id)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                    <div>
                      <span className="badge" style={{ background: '#005172', color: '#fff', fontSize: 10, marginRight: 4 }}>{p.id}</span>
                      <span className="badge" style={{ background: priorityColor(p.priority), color: '#fff', fontSize: 10 }}>{p.priority}</span>
                      {(p as any).category && <span className="badge" style={{ background: '#6B7280', color: '#fff', fontSize: 9, marginLeft: 3 }}>{(p as any).category}</span>}
                    </div>
                    {statusBadge(p.status)}
                  </div>
                  <div className="card-title" style={{ fontSize: 14, marginBottom: 2 }}>{p.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 4 }}>
                    PM: {p.pm} · {p.dept} · {p.startDate} → {p.endDate}
                    {(p as any).client && <span> · Client: {(p as any).client}</span>}
                    {(p as any).riskLevel && <span> · Risk: <strong>{(p as any).riskLevel}</strong></span>}
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                      <span>Progress</span><span style={{ fontWeight: 700 }}>{p.completion}%</span>
                    </div>
                    <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${p.completion}%`, background: p.completion >= 100 ? '#1A6B4A' : '#005172', borderRadius: 4 }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                      <span>Budget: AED {num(p.spent)} / {num(p.budget)}</span>
                    </div>
                    <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${budgetPct}%`, background: budgetPct > 90 ? '#C53030' : '#A85622', borderRadius: 2 }} />
                    </div>
                  </div>
                  {showDetail === p.id && (
                    <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                      <div style={{ fontSize: 11, marginBottom: 6 }}><strong>Description:</strong> {p.desc || 'N/A'}</div>
                      <div style={{ fontSize: 11, marginBottom: 4 }}>
                        {(p as any).category && <span><strong>Category:</strong> {(p as any).category} · </span>}
                        {(p as any).client && <span><strong>Client:</strong> {(p as any).client} · </span>}
                        {(p as any).riskLevel && <span><strong>Risk:</strong> {(p as any).riskLevel}</span>}
                      </div>
                      {(p as any).objectives && <div style={{ fontSize: 11, marginBottom: 4 }}><strong>Objectives:</strong> {(p as any).objectives}</div>}
                      {(p as any).deliverables && <div style={{ fontSize: 11, marginBottom: 6 }}><strong>Deliverables:</strong> {(p as any).deliverables}</div>}
                      <div style={{ fontSize: 11, marginBottom: 6 }}><strong>Team:</strong> {p.team.join(', ')}</div>
                      <div style={{ fontSize: 11, marginBottom: 8 }}>
                        <strong>Milestones:</strong> {milestones.filter(m => m.projectId === p.id && m.status === 'Completed').length}/{milestones.filter(m => m.projectId === p.id).length} completed
                        {milestones.filter(m => m.projectId === p.id).length > 0 && (
                          <span style={{ marginLeft: 12 }}>
                            Avg: <strong>{Math.round(milestones.filter(m => m.projectId === p.id).reduce((s, m) => s + m.progress, 0) / Math.max(1, milestones.filter(m => m.projectId === p.id).length))}%</strong>
                          </span>
                        )}
                      </div>
                      {/* Per-milestone progress */}
                      {milestones.filter(m => m.projectId === p.id).slice(0, 3).map(m => (
                        <div key={m.id} style={{ marginBottom: 4, fontSize: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>{m.name}</span><span style={{ fontWeight: 700, color: m.progress >= 100 ? '#1A6B4A' : '#005172' }}>{m.progress}%</span>
                          </div>
                          <div style={{ height: 3, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${m.progress}%`, background: m.progress >= 100 ? '#1A6B4A' : '#005172', borderRadius: 2 }} />
                          </div>
                        </div>
                      ))}
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn-sm" onClick={e => { e.stopPropagation(); openEditProj(p); }}> Edit</button>
                        <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={e => { e.stopPropagation(); ctx.deleteProject(p.id); addNotif(`Project "${p.name}" deleted`); }}> Delete</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Advanced Milestones */}
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 16, marginTop: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="section-label" style={{ margin: 0 }}> Milestones</div>
                <select className="form-select" style={{ width: 'auto', padding: '2px 8px', fontSize: 11 }} value={filterMsProject} onChange={e => setFilterMsProject(e.target.value)}>
                  <option value="">All Projects</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
                </select>
              </div>
              <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => { setMf(EMPTY_MILESTONE); setEditMsId(null); setShowMsForm(true); }}>+ Add Milestone</button>
            </div>
            {(() => {
              const filtered = filterMsProject ? milestones.filter(m => m.projectId === filterMsProject) : milestones;
              const avgProg = filtered.length ? Math.round(filtered.reduce((s, m) => s + m.progress, 0) / filtered.length) : 0;
              const doneCount = filtered.filter(m => m.status === 'Completed').length;
              return (
                <>
                  <div style={{ display: 'flex', gap: 16, marginBottom: 14, fontSize: 11 }}>
                    <span>Total: <strong>{filtered.length}</strong></span>
                    <span>Completed: <strong style={{ color: '#1A6B4A' }}>{doneCount}</strong></span>
                    <span>Avg Progress: <strong style={{ color: avgProg >= 80 ? '#1A6B4A' : avgProg >= 40 ? '#005172' : '#EA580C' }}>{avgProg}%</strong></span>
                    <span>Overdue: <strong style={{ color: '#C53030' }}>{filtered.filter(m => m.status !== 'Completed' && m.dueDate < today()).length}</strong></span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {filtered.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 20 }}>No milestones found.</div>
                    : filtered.map(m => {
                      const proj = projects.find(p => p.id === m.projectId);
                      const linkedTasks = (m.taskIds || []).length ? projectTasks.filter(t => (m.taskIds || []).includes(t.id)) : [];
                      const isOverdue = m.status !== 'Completed' && m.dueDate < today();
                      return (
                        <div key={m.id} style={{
                          padding: '12px 14px', borderRadius: 10, fontSize: 12,
                          background: m.status === 'Completed' ? 'rgba(26,107,74,0.06)' : isOverdue ? 'rgba(197,48,48,0.05)' : 'var(--input-bg)',
                          border: `1px solid ${m.status === 'Completed' ? '#1A6B4A30' : isOverdue ? '#C5303030' : 'transparent'}`,
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 700, fontSize: 13 }}>{m.name}</span>
                                <span className="badge" style={{ background: priorityColor(m.priority), color: '#fff', fontSize: 9 }}>{m.priority}</span>
                                {isOverdue && <span style={{ color: '#C53030', fontWeight: 700, fontSize: 10 }}> OVERDUE</span>}
                              </div>
                              <div style={{ color: 'var(--text-sub)', fontSize: 11, marginTop: 2 }}>{m.description || '—'}</div>
                              <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 10, color: 'var(--text-sub)' }}>
                                <span> Due: {m.dueDate}</span>
                                {proj && <span> {proj.name}</span>}
                                <span> {m.createdBy}</span>
                                {m.completedDate && m.status === 'Completed' && <span style={{ color: '#1A6B4A' }}> Completed: {m.completedDate}</span>}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 700, fontSize: 16, color: m.progress >= 100 ? '#1A6B4A' : '#005172' }}>{m.progress}%</div>
                                {statusBadge(m.status)}
                              </div>
                            </div>
                          </div>
                          {/* Progress bar */}
                          <div style={{ height: 6, background: 'var(--card)', borderRadius: 4, overflow: 'hidden', marginBottom: 6 }}>
                            <div style={{ height: '100%', width: `${m.progress}%`, background: m.progress >= 100 ? '#1A6B4A' : '#005172', borderRadius: 4, transition: 'width 0.5s' }} />
                          </div>
                          {/* Linked tasks */}
                          {linkedTasks.length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', fontSize: 10 }}>
                              {linkedTasks.map(t => (
                                <span key={t.id} className="badge" style={{ background: t.status === 'Completed' ? '#1A6B4A' : t.status === 'In Progress' ? '#005172' : '#6B7280', color: '#fff', fontSize: 9 }}>{t.task || t.title}</span>
                              ))}
                            </div>
                          )}
                          {/* Actions */}
                          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                            <select className="form-select" style={{ width: 'auto', padding: '2px 6px', fontSize: 10 }} value={m.status} onChange={e => {
                              const newStatus = e.target.value as Milestone['status'];
                              setMilestones(prev => prev.map(x => x.id === m.id ? { ...x, status: newStatus, completedDate: newStatus === 'Completed' ? today() : x.completedDate, progress: newStatus === 'Completed' ? 100 : x.progress } : x));
                              if (newStatus === 'Completed') addNotif(`Milestone "${m.name}" marked complete`);
                            }}>
                              <option>Pending</option><option>In Progress</option><option>Completed</option>
                            </select>
                            <button className="btn-sm" onClick={() => { setMf({ name: m.name, description: m.description, projectId: m.projectId, taskIds: m.taskIds || [], dueDate: m.dueDate, priority: m.priority }); setEditMsId(m.id); setShowMsForm(true); }}></button>
                            <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={() => { setMilestones(prev => prev.filter(x => x.id !== m.id)); addNotif(`Milestone "${m.name}" deleted`); }}></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ======== TASKS VIEW ======== */}
      {view === 'tasks' && (
        <div>
          {/* Task controls */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 8 }}>
              <button style={{ padding: '6px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: taskView === 'list' ? 700 : 500,
                background: taskView === 'list' ? '#005172' : 'transparent', color: taskView === 'list' ? '#fff' : 'var(--text-main)',
                boxShadow: taskView === 'list' ? '0 1px 4px rgba(0,81,114,0.15)' : 'none' }} onClick={() => setTaskView('list')}> List</button>
              <button style={{ padding: '6px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: taskView === 'board' ? 700 : 500,
                background: taskView === 'board' ? '#005172' : 'transparent', color: taskView === 'board' ? '#fff' : 'var(--text-main)',
                boxShadow: taskView === 'board' ? '0 1px 4px rgba(0,81,114,0.15)' : 'none' }} onClick={() => setTaskView('board')}> Board</button>
            </div>
            {(userRole === 'admin' || userRole === 'manager' || userRole === 'coordinator') && (
              <button className="btn-primary" onClick={() => { setTf(EMPTY_TASK); setEditTaskId(null); setShowTaskForm(true); }}>+ Add Task</button>
            )}
          </div>

          {taskView === 'list' ? (
            <div className="table-wrap">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                    <th style={{ textAlign: 'left', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>D</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Task</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Assignee</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Status</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Priority</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Progress</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Due</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTasks.length === 0 ? (
                    <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)' }}>No tasks found.</td></tr>
                  ) : visibleTasks.map(t => {
                    const ext = extTasks.find(e => e.taskId === t.id);
                    const prog = ext?.progress || (t.status === 'Completed' ? 100 : t.status === 'In Progress' ? 50 : 0);
                    const isOverdue = t.dueDate < today() && t.status !== 'Completed';
                    return (
                      <tr key={t.id} style={{ borderBottom: '1px solid var(--border)', background: isOverdue ? 'rgba(197,48,48,0.05)' : 'transparent' }}
                        onClick={() => setSelTask(selTask === t.id ? null : t.id)}>
                        <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: 11 }}>{t.id}</td>
                        <td style={{ padding: '8px 10px', fontSize: 12 }}>{t.task || t.title}</td>
                        <td style={{ padding: '8px 10px', fontSize: 12 }}>{t.assignee}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>{statusBadge(t.status)}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}><span className="badge" style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 10 }}>{t.priority}</span></td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'center' }}>
                            <div style={{ width: 40, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${prog}%`, background: prog >= 100 ? '#1A6B4A' : '#005172', borderRadius: 2 }} />
                            </div>
                            <span style={{ fontSize: 10, fontWeight: 600 }}>{prog}%</span>
                          </div>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11, color: isOverdue ? '#C53030' : 'inherit', fontWeight: isOverdue ? 700 : 400 }}>{t.dueDate}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <button className="btn-sm" onClick={e => { e.stopPropagation(); openEditTask(t); }} style={{ marginRight: 4 }}></button>
                          <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={e => { e.stopPropagation(); ctx.deleteTask(t.id); }}></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Kanban Board */
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              {[
                { title: 'To Do', statuses: ['Not Started', 'Assigned'], color: '#6B7280' },
                { title: 'In Progress', statuses: ['In Progress'], color: '#005172' },
                { title: 'Review', statuses: ['Under Review', 'Delayed'], color: '#EA580C' },
                { title: 'Done', statuses: ['Completed'], color: '#1A6B4A' },
              ].map(col => (
                <div key={col.title} style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 10, minHeight: 300 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: col.color }}>{col.title}</div>
                  {visibleTasks.filter(t => col.statuses.includes(t.status)).map(t => {
                    const ext = extTasks.find(e => e.taskId === t.id);
                    const prog = ext?.progress || 0;
                    return (
                      <div key={t.id} style={{ background: 'var(--input-bg)', borderRadius: 8, padding: 10, marginBottom: 8, cursor: 'pointer', borderLeft: `3px solid ${priorityColor(t.priority)}` }}
                        onClick={() => setSelTask(selTask === t.id ? null : t.id)}>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{t.task || t.title}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{t.assignee} · {t.id}</div>
                        {prog > 0 && (
                          <div style={{ height: 4, background: 'var(--card)', borderRadius: 2, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${prog}%`, background: col.color, borderRadius: 2 }} />
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                          <span className="badge" style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 9 }}>{t.priority}</span>
                          <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{t.dueDate}</span>
                        </div>
                        {/* Quick status change */}
                        <div style={{ marginTop: 6 }}>
                          <select className="form-select" style={{ width: '100%', padding: '2px 4px', fontSize: 10 }} value={t.status}
                            onChange={e => ctx.updateTask(t.id, { status: e.target.value } as any)}>
                            {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {/* ======== KANBAN BOARD (standalone) ======== */}
      {view === 'board' && (
        <div>
          {/* Board controls */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
                <option value="">All Statuses</option>
                {PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterMsProject} onChange={e => setFilterMsProject(e.target.value)}>
                <option value="">All Projects</option>
                {visibleProjects.map(p => <option key={p.id}>{p.name}</option>)}
              </select>
              <input className="form-input" style={{ width: 180, padding: '4px 8px', fontSize: 11 }} placeholder="Search cards..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
            </div>
            {(userRole === 'admin' || userRole === 'manager' || userRole === 'coordinator') && (
              <button className="btn-primary" onClick={() => { setTf(EMPTY_TASK); setEditTaskId(null); setShowTaskForm(true); }}>+ Add Task</button>
            )}
          </div>

          {/* Board columns */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, overflowX: 'auto' }}>
            {TASK_STATUSES.map(col => {
              const colTasks = visibleTasks.filter(t => t.status === col && (!searchTerm || ((t.task || t.title || '')).toLowerCase().includes(searchTerm.toLowerCase()) || (t.assignee || '').toLowerCase().includes(searchTerm.toLowerCase())));
              return (
                <div key={col}
                  onDragOver={e => { e.preventDefault(); e.currentTarget.style.background = 'var(--row-hover)'; }}
                  onDragLeave={e => { e.currentTarget.style.background = ''; }}
                  onDrop={e => { e.preventDefault(); e.currentTarget.style.background = ''; const id = e.dataTransfer.getData('text/plain'); if (id) ctx.updateTask(id, { status: col } as any); }}
                  style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 8, minHeight: 400, maxHeight: 600, overflowY: 'auto', transition: 'background 0.15s' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 8, padding: '4px 8px', borderRadius: 6, background: statusColor(col), color: '#fff', textAlign: 'center' }}>
                    {col} <span style={{ fontWeight: 400 }}>({colTasks.length})</span>
                  </div>
                  {colTasks.map(t => {
                    const ext = extTasks.find(e => e.taskId === t.id);
                    const prog = ext?.progress || 0;
                    const isOverdue = t.dueDate < today() && t.status !== 'Completed';
                    return (
                      <div key={t.id} draggable
                        onDragStart={e => { e.dataTransfer.setData('text/plain', t.id); e.currentTarget.style.opacity = '0.4'; }}
                        onDragEnd={e => { e.currentTarget.style.opacity = '1'; }}
                        style={{ background: isOverdue ? 'rgba(197,48,48,0.05)' : 'var(--input-bg)', borderRadius: 8, padding: 8, marginBottom: 6, borderLeft: `3px solid ${priorityColor(t.priority)}`, cursor: 'grab', transition: 'opacity 0.15s' }}
                        onClick={() => setSelTask(selTask === t.id ? null : t.id)}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div style={{ fontSize: 11, fontWeight: 600, flex: 1 }}>{t.task || t.title}</div>
                          {isOverdue && <span style={{ color: '#C53030', fontSize: 9 }}></span>}
                        </div>
                        <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 2 }}>{t.assignee}</div>
                        {/* Mini progress bar */}
                        {prog > 0 && (
                          <div style={{ height: 3, background: 'var(--card)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
                            <div style={{ height: '100%', width: `${prog}%`, background: statusColor(col), borderRadius: 2 }} />
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                          <span className="badge" style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 8 }}>{t.priority}</span>
                          <span style={{ fontSize: 8, color: isOverdue ? '#C53030' : 'var(--text-sub)' }}>{t.dueDate}</span>
                        </div>
                        {/* Quick status change */}
                        <div style={{ marginTop: 4 }}>
                          <select className="form-select" style={{ width: '100%', padding: '2px 4px', fontSize: 9 }} value={t.status}
                            onClick={e => e.stopPropagation()}
                            onChange={e => { e.stopPropagation(); ctx.updateTask(t.id, { status: e.target.value } as any); }}>
                            {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                  {colTasks.length === 0 && <div style={{ fontSize: 10, color: 'var(--text-sub)', textAlign: 'center', padding: 16, opacity: 0.5 }}>Drop cards here</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======== REPORTS VIEW ======== */}
      {view === 'reports' && (
        <div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 16, padding: 4, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 8, flexWrap: 'wrap' }}>
            {([
              { id: 'overview' as any, label: 'Overview', icon: '' },
              { id: 'delayed' as any, label: 'Delayed', icon: '' },
              { id: 'dept' as any, label: 'Department', icon: '' },
              { id: 'kpi' as any, label: 'KPI Report', icon: '' },
            ]).map(r => (
              <button key={r.id} style={{ padding: '6px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: reportView === r.id ? 700 : 500,
                background: reportView === r.id ? '#005172' : 'transparent', color: reportView === r.id ? '#fff' : 'var(--text-main)',
                boxShadow: reportView === r.id ? '0 1px 4px rgba(0,81,114,0.15)' : 'none' }} onClick={() => setReportView(r.id)}>{r.icon} {r.label}</button>
            ))}
            <div style={{ flex: 1 }} />
            <button style={{ padding: '6px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
              background: '#A85622', color: '#fff', boxShadow: '0 1px 4px rgba(168,86,34,0.2)' }}
              onClick={() => {
                const csv = [['Project', 'Status', 'Completion%', 'PM', 'Dept', 'Budget', 'Spent'].join(',')].concat(
                  projects.map(p => [p.name, p.status, p.completion, p.pm, p.dept, p.budget, p.spent].join(','))
                ).join('\n');
                const blob = new Blob([csv], { type: 'text/csv' });
                const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'projects_report.csv'; a.click();
              }}> Export CSV</button>
          </div>

          {reportView === 'overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 16 }}>
                <div className="section-label" style={{ marginBottom: 12 }}> Status Distribution</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {PROJECT_STATUSES.filter(s => projects.filter(p => p.status === s).length > 0).map(s => {
                    const count = projects.filter(p => p.status === s).length;
                    const pct = stats.total ? Math.round(count / stats.total * 100) : 0;
                    return (
                      <div key={s}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                          <span>{s}</span><strong>{count} ({pct}%)</strong>
                        </div>
                        <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: statusColor(s), borderRadius: 3 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 16 }}>
                <div className="section-label" style={{ marginBottom: 12 }}> Department Distribution</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {DEPTS.filter(d => projects.filter(p => p.dept === d).length > 0).map(d => {
                    const count = projects.filter(p => p.dept === d).length;
                    const pct = stats.total ? Math.round(count / stats.total * 100) : 0;
                    return (
                      <div key={d}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                          <span>{d}</span><strong>{count}</strong>
                        </div>
                        <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: '#005172', borderRadius: 2 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {reportView === 'delayed' && <DelayedDepartmentsView />}

          {reportView === 'dept' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
              {DEPTS.filter(d => projects.filter(p => p.dept === d).length > 0).map(d => {
                const dProjs = projects.filter(p => p.dept === d);
                const dAvg = dProjs.length ? Math.round(dProjs.reduce((s, p) => s + p.completion, 0) / dProjs.length) : 0;
                const dDone = dProjs.filter(p => p.status === 'Completed').length;
                const dActive = dProjs.filter(p => p.status === 'In Progress').length;
                const dTasks = projectTasks.filter(t => dProjs.some(p => p.id === t.projectId));
                const dTaskDone = dTasks.filter(t => t.status === 'Completed').length;
                return (
                  <div key={d} style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, padding: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{d}</div>
                    <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Projects</span><strong>{dProjs.length}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Active</span><strong>{dActive}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Completed</span><strong>{dDone}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Avg Progress</span><strong>{dAvg}%</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tasks Done</span><strong>{dTaskDone}/{dTasks.length}</strong></div>
                      <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
                        <div style={{ height: '100%', width: `${dAvg}%`, background: '#005172', borderRadius: 2 }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {reportView === 'kpi' && <KPIReport employees={employees} />}
        </div>
      )}

      {/* ======== CALENDAR VIEW ======== */}
      {view === 'calendar' && (
        <CalendarView
          moduleName="Projects"
          lsKey="proj_calendar"
          eventTypes={[
            { type: 'Milestone', color: '#005172', icon: '' },
            { type: 'Deadline', color: '#C53030', icon: '' },
            { type: 'Review', color: '#6366F1', icon: '' },
            { type: 'Meeting', color: '#A85622', icon: '' },
          ]}
        />
      )}

      {/* ======== GANTT VIEW ======== */}
      {view === 'gantt' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterDept} onChange={e => setFilterDept(e.target.value)}>
              <option value="">All Departments</option>
              {DEPTS.map(d => <option key={d}>{d}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">All Statuses</option>
              {PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterPriority} onChange={e => setFilterPriority(e.target.value)}>
              <option value="">All Priorities</option>
              {PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
          <ProjectGantt
            projects={visibleProjects}
            tasks={visibleTasks}
            filterDept={filterDept}
            filterStatus={filterStatus}
            filterPriority={filterPriority}
          />
        </div>
      )}

      {/* ======== MODALS ======== */}

      {/* Add/Edit Project */}
      {showProjForm && (
        <div className="modal-overlay" onClick={() => setShowProjForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="form-head">
              <span className="form-title">{editProjId ? ' Edit Project' : ' New Project'}</span>
              <button className="form-close" onClick={() => setShowProjForm(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleProjectSubmit}>
              <div className="form-group">
                <label className="form-label">Project Name *</label>
                <input className="form-input" value={pf.name} onChange={e => setPf(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Project Code</label>
                  <input className="form-input" value={pf.code} onChange={e => setPf(f => ({ ...f, code: e.target.value }))} placeholder="PRJ-001" />
                </div>
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-select" value={pf.category} onChange={e => setPf(f => ({ ...f, category: e.target.value }))}>
                    <option value="">Select</option>
                    <option>Infrastructure</option><option>Technology</option><option>Tourism</option>
                    <option>Environment</option><option>Community</option><option>Operations</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Client / Sponsor</label>
                  <input className="form-input" value={pf.client} onChange={e => setPf(f => ({ ...f, client: e.target.value }))} placeholder="Fujairah Gov" />
                </div>
                <div className="form-group">
                  <label className="form-label">Risk Level</label>
                  <select className="form-select" value={pf.riskLevel} onChange={e => setPf(f => ({ ...f, riskLevel: e.target.value }))}>
                    <option>Low</option><option>Medium</option><option>High</option><option>Critical</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={2} value={pf.desc} onChange={e => setPf(f => ({ ...f, desc: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <select className="form-select" value={pf.dept} onChange={e => setPf(f => ({ ...f, dept: e.target.value }))}>
                    <option value="">Select</option>
                    {DEPTS.map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={pf.priority} onChange={e => setPf(f => ({ ...f, priority: e.target.value }))}>
                    {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Project Manager</label>
                  <input className="form-input" value={pf.pm} onChange={e => setPf(f => ({ ...f, pm: e.target.value }))} list="emps" />
                  <datalist id="emps">{employees.map(e => <option key={e.id} value={e.name} />)}</datalist>
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={pf.status} onChange={e => setPf(f => ({ ...f, status: e.target.value }))}>
                    {PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Start Date</label>
                  <input type="date" className="form-input" value={pf.startDate} onChange={e => setPf(f => ({ ...f, startDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">End Date</label>
                  <input type="date" className="form-input" value={pf.endDate} onChange={e => setPf(f => ({ ...f, endDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Budget (AED)</label>
                  <input type="number" className="form-input" value={pf.budget} onChange={e => setPf(f => ({ ...f, budget: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Team (comma-sep)</label>
                  <input className="form-input" value={pf.team} onChange={e => setPf(f => ({ ...f, team: e.target.value }))} placeholder="Name 1, Name 2" />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Objectives</label>
                <textarea className="form-input" rows={2} value={pf.objectives} onChange={e => setPf(f => ({ ...f, objectives: e.target.value }))} placeholder="Key objectives of this project" />
              </div>
              <div className="form-group">
                <label className="form-label">Deliverables</label>
                <textarea className="form-input" rows={2} value={pf.deliverables} onChange={e => setPf(f => ({ ...f, deliverables: e.target.value }))} placeholder="Expected deliverables" />
              </div>
              <FileUpload files={projFiles} setFiles={(fn) => setProjFiles(typeof fn === 'function' ? fn(projFiles) : fn)} color="#005172" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowProjForm(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editProjId ? 'Update' : 'Create Project'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Task */}
      {showTaskForm && (
        <div className="modal-overlay" onClick={() => setShowTaskForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="form-head">
              <span className="form-title">{editTaskId ? ' Edit Task' : ' New Task'}</span>
              <button className="form-close" onClick={() => setShowTaskForm(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleTaskSubmit}>
              <div className="form-group">
                <label className="form-label">Task Name *</label>
                <input className="form-input" value={tf.name} onChange={e => setTf(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Related Project *</label>
                <select className="form-select" value={tf.projectId} onChange={e => setTf(f => ({ ...f, projectId: e.target.value }))} required>
                  <option value="">Select Project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Assignee</label>
                  <select className="form-select" value={tf.assignee} onChange={e => setTf(f => ({ ...f, assignee: e.target.value }))}>
                    <option value="">Select</option>
                    {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={tf.priority} onChange={e => setTf(f => ({ ...f, priority: e.target.value }))}>
                    {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Due Date</label>
                  <input type="date" className="form-input" value={tf.dueDate} onChange={e => setTf(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Est. Hours</label>
                  <input type="number" className="form-input" value={tf.estHrs} onChange={e => setTf(f => ({ ...f, estHrs: e.target.value }))} />
                </div>
              </div>
              <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={tf.desc} onChange={e => setTf(f => ({...f, desc: e.target.value}))} placeholder="Describe in detail" /></div>
              <FileUpload files={taskFiles} setFiles={(fn) => setTaskFiles(typeof fn === 'function' ? fn(taskFiles) : fn)} color="#005172" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowTaskForm(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editTaskId ? 'Update' : 'Create Task'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Milestone */}
      {showMsForm && (
        <div className="modal-overlay" onClick={() => setShowMsForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="form-head">
              <span className="form-title">{editMsId ? ' Edit Milestone' : ' New Milestone'}</span>
              <button className="form-close" onClick={() => setShowMsForm(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleMsSubmit}>
              <div className="form-group">
                <label className="form-label">Milestone Name *</label>
                <input className="form-input" value={mf.name} onChange={e => setMf(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={2} value={mf.description} onChange={e => setMf(f => ({ ...f, description: e.target.value }))} placeholder="Describe what this milestone represents..." />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Project *</label>
                  <select className="form-select" value={mf.projectId} onChange={e => setMf(f => ({ ...f, projectId: e.target.value }))} required>
                    <option value="">Select Project</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={mf.priority} onChange={e => setMf(f => ({ ...f, priority: e.target.value }))}>
                    {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Linked Tasks</label>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxHeight: 100, overflowY: 'auto', padding: 4 }}>
                  {projectTasks.filter(t => !mf.projectId || t.projectId === mf.projectId).length === 0 ? (
                    <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>No tasks available for selected project.</span>
                  ) : projectTasks.filter(t => !mf.projectId || t.projectId === mf.projectId).map(t => {
                    const isSelected = mf.taskIds.includes(t.id);
                    return (
                      <button key={t.id} type="button" onClick={() => setMf(f => ({ ...f, taskIds: isSelected ? f.taskIds.filter(id => id !== t.id) : [...f.taskIds, t.id] }))}
                        style={{ padding: '4px 10px', borderRadius: 6, fontSize: 10, border: `1px solid ${isSelected ? '#005172' : 'var(--border)'}`, background: isSelected ? '#005172' : 'transparent', color: isSelected ? '#fff' : 'var(--text)', cursor: 'pointer' }}>
                        {t.task || t.title} ({t.status})
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Due Date</label>
                  <input type="date" className="form-input" value={mf.dueDate} onChange={e => setMf(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
              </div>
              <FileUpload files={msFiles} setFiles={(fn) => setMsFiles(typeof fn === 'function' ? fn(msFiles) : fn)} color="#005172" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowMsForm(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editMsId ? 'Update Milestone' : 'Add Milestone'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Detail / Update Modal */}
      {selTask && (() => {
        const t = projectTasks.find(x => x.id === selTask);
        if (!t) return null;
        const ext = extTasks.find(e => e.taskId === t.id);
        return (
          <div className="modal-overlay" onClick={() => setSelTask(null)}>
            <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 500, background: 'var(--card)', borderRadius: 16, border: '1px solid var(--card-border)', boxShadow: '0 24px 64px rgba(0,0,0,.4)', padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div><strong style={{ fontSize: 16 }}>{t.task || t.title}</strong> <span className="badge" style={{ background: '#005172', color: '#fff', fontSize: 10 }}>{t.id}</span></div>
                <button onClick={() => setSelTask(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-sub)' }}></button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, marginBottom: 16 }}>
                <div><strong>Assignee:</strong> {t.assignee}</div>
                <div><strong>Status:</strong> {statusBadge(t.status)}</div>
                <div><strong>Priority:</strong> <span className="badge" style={{ background: priorityColor(t.priority), color: '#fff' }}>{t.priority}</span></div>
                <div><strong>Due:</strong> <span style={{ color: t.dueDate < today() && t.status !== 'Completed' ? '#C53030' : 'inherit' }}>{t.dueDate}</span></div>
                <div><strong>Est. Hours:</strong> {t.estimatedHrs}h</div>
                <div><strong>Actual Hours:</strong> {t.actualHrs || 0}h</div>
              </div>

              {/* Progress Update */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}> Progress: {ext?.progress || 0}%</div>
                <input type="range" min={0} max={100} value={ext?.progress || 0}
                  onChange={e => updateTaskProgress(t.id, Number(e.target.value))}
                  style={{ width: '100%' }} />
              </div>

              {/* Daily Update */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}> Daily Update</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="form-input" value={taskUpdate} onChange={e => setTaskUpdate(e.target.value)} placeholder="What did you work on?" style={{ fontSize: 12, flex: 1 }} />
                  <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => { if (taskUpdate.trim()) { updateTaskProgress(t.id, ext?.progress || 0, taskUpdate); setTaskUpdate(''); } }}>Post</button>
                </div>
              </div>

              {/* Updates History */}
              {ext && ext.dailyUpdates.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}> Recent Updates</div>
                  <div style={{ maxHeight: 120, overflowY: 'auto', fontSize: 11 }}>
                    {ext.dailyUpdates.slice(-5).reverse().map((u, i) => (
                      <div key={i} style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                        <span style={{ color: 'var(--text-sub)' }}>{u.date}:</span> {u.text}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Comments */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}> Comments</div>
                <div style={{ maxHeight: 120, overflowY: 'auto', fontSize: 11, marginBottom: 6 }}>
                  {ext?.comments.map(c => (
                    <div key={c.id} style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                      <strong>{c.user}</strong> <span style={{ color: 'var(--text-sub)' }}>{c.date}</span>
                      <div>{c.text}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="form-input" value={taskComment} onChange={e => setTaskComment(e.target.value)} placeholder="Add comment..." style={{ fontSize: 12, flex: 1 }} />
                  <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => addTaskComment(t.id)}>Send</button>
                </div>
              </div>

              {/* Dependencies */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}> Dependencies</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', fontSize: 11 }}>
                  {projectTasks.filter(pt => pt.projectId === t.projectId && pt.id !== t.id).slice(0, 6).map(pt => {
                    const isDep = (t as any).dependencies?.some((d: any) => d.taskId === pt.id);
                    return (
                      <button key={pt.id} type="button" onClick={() => {
                        const deps: { taskId: string; type: string }[] = (t as any).dependencies || [];
                        const exists = deps.find((d: any) => d.taskId === pt.id);
                        const newDeps = exists ? deps.filter((d: any) => d.taskId !== pt.id) : [...deps, { taskId: pt.id, type: 'FS' }];
                        const updatedTask = { ...t, dependencies: newDeps };
                        ctx.updateTask(t.id, updatedTask as any);
                      }}
                        style={{ padding: '3px 8px', borderRadius: 6, border: `1px solid ${isDep ? '#005172' : 'var(--border)'}`, background: isDep ? '#005172' : 'transparent', color: isDep ? '#fff' : 'var(--text-sub)', cursor: 'pointer', fontSize: 10 }}>
                        {pt.task || pt.title} {isDep ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manager actions */}
              {(userRole === 'admin' || userRole === 'manager') && t.status === 'Completed' && !ext?.completionApproved && (
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => approveTaskCompletion(t.id)}> Approve</button>
                  <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }}
                    onClick={() => { const n = prompt('Reason for rework:'); if (n) returnTaskForRework(t.id, n); }}> Return for Rework</button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Notifications Panel */}
      {showNotifPanel && (
        <div className="modal-overlay" onClick={() => setShowNotifPanel(false)}>
          <div className="modal-overlay-end" onClick={e => e.stopPropagation()} style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 360, background: 'var(--card)', boxShadow: '-4px 0 20px rgba(0,0,0,0.2)', zIndex: 1001, padding: 20, overflowY: 'auto', display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div className="section-label"> Notifications</div>
              <button onClick={() => { setNotifs(prev => prev.map(n => ({ ...n, read: true }))); }} className="btn-sm" style={{ background: '#005172', color: '#fff' }}>Mark All Read</button>
            </div>
            {notifs.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 40 }}>No notifications.</div>
            ) : notifs.map(n => (
              <div key={n.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: n.read ? 0.6 : 1 }}>
                <div style={{ fontSize: 12 }}>{n.message}</div>
                <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>{n.date}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
