'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/Progress';
import { PROJECT_STATUSES, PROJECT_PRIORITIES } from '@/data/constants';

const num = (n: number) => n.toLocaleString();
const today = new Date().toISOString().slice(0, 10);

const STATUS_FILTERS = ['All', 'In Progress', 'Planning', 'On Hold', 'Completed'];

const priorityColor = (p: string) =>
  p === 'Critical' ? '#C53030' : p === 'High' ? '#A85622' : p === 'Medium' ? '#6E6A28' : '#005172';

const statusColor = (s: string) =>
  s === 'Completed' ? '#1A6B4A' : s === 'In Progress' ? '#005172' : s === 'On Hold' ? '#A85622' : '#6E6A28';

interface ProjectForm {
  name: string;
  status: string;
  priority: string;
  budget: string;
  pm: string;
  dept: string;
  startDate: string;
  endDate: string;
  desc: string;
  team: string;
}

interface TaskForm {
  projectId: string;
  task: string;
  assignee: string;
  status: string;
  priority: string;
  dueDate: string;
  estimatedHrs: string;
}

const EMPTY_PROJECT: ProjectForm = {
  name: '', status: 'Planning', priority: 'Medium', budget: '', pm: '',
  dept: '', startDate: today, endDate: today, desc: '', team: '',
};

const EMPTY_TASK: TaskForm = {
  projectId: '', task: '', assignee: '', status: 'Pending',
  priority: 'Medium', dueDate: today, estimatedHrs: '',
};

const TASK_STATUSES = ['Pending', 'In Progress', 'Completed', 'On Hold'];

export default function Projects() {
  const { projects, projectTasks, employees, addProject, updateProject, deleteProject, addTask, updateTask, deleteTask, currentUser } = useERP();

  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const deptEmployees = currentUser && !isSuperAdmin ? employees.filter(e => e.dept === currentUser.dept) : employees;

  const [filter, setFilter] = useState('All');
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [projModalOpen, setProjModalOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [projForm, setProjForm] = useState<ProjectForm>(EMPTY_PROJECT);
  const [taskForm, setTaskForm] = useState<TaskForm>(EMPTY_TASK);

  const totalProjects = projects.length;
  const inProgress = projects.filter(p => p.status === 'In Progress').length;
  const completed = projects.filter(p => p.status === 'Completed').length;
  const onHold = projects.filter(p => p.status === 'On Hold').length;

  const filtered = filter === 'All' ? projects : projects.filter(p => p.status === filter);
  const selProjectObj = projects.find(p => p.id === selectedProject);
  const selTasks = selectedProject ? projectTasks.filter(t => t.projectId === selectedProject) : [];

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    addProject({
      name: projForm.name,
      status: projForm.status,
      priority: projForm.priority,
      budget: Number(projForm.budget),
      spent: 0,
      completion: 0,
      pm: projForm.pm,
      dept: projForm.dept,
      startDate: projForm.startDate,
      endDate: projForm.endDate,
      team: projForm.team.split(',').map(s => s.trim()).filter(Boolean),
      desc: projForm.desc,
    });
    setProjModalOpen(false);
    setProjForm(EMPTY_PROJECT);
  };

  const openAddTask = (projectId?: string) => {
    setEditTaskId(null);
    setTaskForm({ ...EMPTY_TASK, projectId: projectId || '' });
    setTaskModalOpen(true);
  };

  const openEditTask = (taskId: string) => {
    const t = projectTasks.find(x => x.id === taskId);
    if (!t) return;
    setEditTaskId(taskId);
    setTaskForm({
      projectId: t.projectId,
      task: t.task || t.title || '',
      assignee: t.assignee,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      estimatedHrs: String(t.estimatedHrs),
    });
    setTaskModalOpen(true);
  };

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      projectId: taskForm.projectId,
      task: taskForm.task,
      assignee: taskForm.assignee,
      status: taskForm.status,
      priority: taskForm.priority,
      dueDate: taskForm.dueDate,
      estimatedHrs: Number(taskForm.estimatedHrs),
      actualHrs: 0,
    };
    if (editTaskId) {
      updateTask(editTaskId, payload);
    } else {
      addTask(payload);
    }
    setTaskModalOpen(false);
  };

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#006B97,#003A52)' }}>
        <div>
          <div className="dept-hero-title">Project Management</div>
          <div className="dept-hero-sub">Track projects, tasks, and milestones</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{totalProjects}</div>
            <div className="dept-hero-stat-lbl">Total Projects</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{inProgress}</div>
            <div className="dept-hero-stat-lbl">In Progress</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{completed}</div>
            <div className="dept-hero-stat-lbl">Completed</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{onHold}</div>
            <div className="dept-hero-stat-lbl">On Hold</div>
          </div>
        </div>
      </div>

      {/* Filter + Add */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {STATUS_FILTERS.map(f => (
            <button
              key={f}
              className={filter === f ? 'btn-primary' : 'btn-sm'}
              onClick={() => setFilter(f)}
              style={filter !== f ? { background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)' } : {}}
            >{f}</button>
          ))}
        </div>
        <button className="btn-primary" onClick={() => { setProjForm(EMPTY_PROJECT); setProjModalOpen(true); }}>+ Add Project</button>
      </div>

      {/* Project Cards — 2 per row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 28 }}>
        {filtered.map(p => {
          const budgetPct = p.budget > 0 ? Math.min(100, Math.round((p.spent / p.budget) * 100)) : 0;
          const isSelected = selectedProject === p.id;
          return (
            <div
              key={p.id}
              className="card"
              onClick={() => setSelectedProject(isSelected ? null : p.id)}
              style={{ cursor: 'pointer', borderLeft: isSelected ? `3px solid #006B97` : '3px solid transparent', transition: 'border 0.2s' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div>
                  <span className="badge" style={{ background: '#006B97', color: '#fff', fontSize: 11, marginRight: 6 }}>{p.id}</span>
                  <span className="badge" style={{ background: priorityColor(p.priority), color: '#fff', fontSize: 11 }}>{p.priority}</span>
                </div>
                <span className="badge" style={{ background: statusColor(p.status), color: '#fff', fontSize: 11 }}>{p.status}</span>
              </div>
              <div className="card-title" style={{ marginBottom: 4 }}>{p.name}</div>
              <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>PM: {p.pm} · {p.dept}</div>
              <ProgressBar label={`Completion`} value={p.completion} color="#006B97" />
              <div style={{ marginTop: 8 }}>
                <ProgressBar label={`Budget: AED ${num(p.spent)} / ${num(p.budget)}`} value={budgetPct} color={budgetPct > 90 ? '#C53030' : '#A85622'} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 12, color: '#888' }}>
                <span>👥 {p.team.length} members</span>
                <span>{p.startDate} → {p.endDate}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn-sm" style={{ background: '#006B97', color: '#fff' }} onClick={e => { e.stopPropagation(); openAddTask(p.id); }}>+ Add Task</button>
                <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={e => { e.stopPropagation(); deleteProject(p.id); if (selectedProject === p.id) setSelectedProject(null); }}>Delete</button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tasks Section */}
      {selectedProject && selProjectObj && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label">Tasks — {selectedProject} {selProjectObj.name}</div>
            <button className="btn-sm" style={{ background: '#006B97', color: '#fff' }} onClick={() => openAddTask(selectedProject)}>+ Add Task</button>
          </div>
          <div className="table-wrap">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr className="table-header">
                  <th style={{ textAlign: 'left', padding: '8px 12px' }}>ID</th>
                  <th style={{ textAlign: 'left', padding: '8px 12px' }}>Task</th>
                  <th style={{ textAlign: 'left', padding: '8px 12px' }}>Assignee</th>
                  <th style={{ textAlign: 'center', padding: '8px 12px' }}>Status</th>
                  <th style={{ textAlign: 'center', padding: '8px 12px' }}>Priority</th>
                  <th style={{ textAlign: 'center', padding: '8px 12px' }}>Due Date</th>
                  <th style={{ textAlign: 'center', padding: '8px 12px' }}>Hrs</th>
                  <th style={{ textAlign: 'center', padding: '8px 12px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {selTasks.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: '#888' }}>No tasks yet.</td></tr>
                ) : selTasks.map(t => (
                  <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 12 }}>{t.id}</td>
                    <td style={{ padding: '8px 12px' }}>{t.task || t.title}</td>
                    <td style={{ padding: '8px 12px' }}>{t.assignee}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                      <span className="badge" style={{ background: statusColor(t.status), color: '#fff', fontSize: 11 }}>{t.status}</span>
                    </td>
                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                      <span className="badge" style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 11 }}>{t.priority}</span>
                    </td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', fontSize: 12 }}>{t.dueDate}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', fontSize: 12 }}>{t.estimatedHrs}h</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                      <button className="btn-sm" onClick={() => openEditTask(t.id)} style={{ marginRight: 4 }}>Edit</button>
                      <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={() => deleteTask(t.id)}>Del</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Project Modal */}
      {projModalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">+ Add Project</span>
              <button className="form-close" onClick={() => setProjModalOpen(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleAddProject}>
              <div className="form-group">
                <label className="form-label">Project Name</label>
                <input className="form-input" value={projForm.name} onChange={e => setProjForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={projForm.status} onChange={e => setProjForm(f => ({ ...f, status: e.target.value }))}>
                    {PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={projForm.priority} onChange={e => setProjForm(f => ({ ...f, priority: e.target.value }))}>
                    {PROJECT_PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Budget (AED)</label>
                  <input type="number" className="form-input" value={projForm.budget} onChange={e => setProjForm(f => ({ ...f, budget: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <input className="form-input" value={projForm.dept} onChange={e => setProjForm(f => ({ ...f, dept: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Project Manager</label>
                <select className="form-select" value={projForm.pm} onChange={e => setProjForm(f => ({ ...f, pm: e.target.value }))}>
                  <option value="">Select PM</option>
                  {deptEmployees.map(emp => <option key={emp.id} value={emp.name}>{emp.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Start Date</label>
                  <input type="date" className="form-input" value={projForm.startDate} onChange={e => setProjForm(f => ({ ...f, startDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">End Date</label>
                  <input type="date" className="form-input" value={projForm.endDate} onChange={e => setProjForm(f => ({ ...f, endDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <input className="form-input" value={projForm.desc} onChange={e => setProjForm(f => ({ ...f, desc: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Team (comma-separated)</label>
                <input className="form-input" value={projForm.team} onChange={e => setProjForm(f => ({ ...f, team: e.target.value }))} placeholder="Name 1, Name 2" />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setProjModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">Add Project</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Task Modal */}
      {taskModalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{editTaskId ? 'Edit Task' : '+ Add Task'}</span>
              <button className="form-close" onClick={() => setTaskModalOpen(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleTaskSubmit}>
              <div className="form-group">
                <label className="form-label">Project</label>
                <select className="form-select" value={taskForm.projectId} onChange={e => setTaskForm(f => ({ ...f, projectId: e.target.value }))} required>
                  <option value="">Select Project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Task</label>
                <input className="form-input" value={taskForm.task} onChange={e => setTaskForm(f => ({ ...f, task: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Assignee</label>
                <select className="form-select" value={taskForm.assignee} onChange={e => setTaskForm(f => ({ ...f, assignee: e.target.value }))}>
                  <option value="">Select Assignee</option>
                  {deptEmployees.map(emp => <option key={emp.id} value={emp.name}>{emp.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={taskForm.status} onChange={e => setTaskForm(f => ({ ...f, status: e.target.value }))}>
                    {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={taskForm.priority} onChange={e => setTaskForm(f => ({ ...f, priority: e.target.value }))}>
                    {PROJECT_PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Due Date</label>
                  <input type="date" className="form-input" value={taskForm.dueDate} onChange={e => setTaskForm(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Estimated Hours</label>
                  <input type="number" className="form-input" value={taskForm.estimatedHrs} onChange={e => setTaskForm(f => ({ ...f, estimatedHrs: e.target.value }))} />
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setTaskModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editTaskId ? 'Save Changes' : 'Add Task'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
