'use client';

import { useState, type FormEvent } from 'react';
import { DataTable } from '@/components/ui/DataTable';
import { apiJson } from '@/lib/api-client';
import type { ProjectRisk, ProjectCapacity } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';

const workspaceUrl = '/api/projects/workspace';
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const currentMonday = () => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return dateString(date);
};

export function ProjectPlanning({ projects, tasks, employees, risks, capacity, projectId, onRisk, onCapacity }: {
  projects: { id: string; name: string }[];
  tasks: ProjectTask[];
  employees: { id: string; name: string; status: string }[];
  risks: ProjectRisk[];
  capacity: ProjectCapacity[];
  projectId: string;
  onRisk: (record: ProjectRisk) => void;
  onCapacity: (record: ProjectCapacity) => void;
}) {
  const [risk, setRisk] = useState<ProjectRisk | null>(null);
  const [riskStatus, setRiskStatus] = useState('');
  const [week, setWeek] = useState(currentMonday);
  const [person, setPerson] = useState('');
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = employees.filter(employee => employee.status === 'Active');
  const end = new Date(week + 'T00:00:00Z');
  end.setUTCDate(end.getUTCDate() + 6);
  const weekEnd = week ? dateString(end) : '';
  const visibleRisks = risks.filter(row => (!projectId || row.projectId === projectId) && (!riskStatus || row.status === riskStatus));
  const eligibleProjects = new Set(projects.map(project => project.id));
  const workload = active.map(employee => {
    const available = capacity.find(row => row.id === employee.id)?.hours ?? null;
    const assigned = tasks.filter(task => eligibleProjects.has(task.projectId) && (task.assigneeEmployeeId ? task.assigneeEmployeeId === employee.id : task.assignee === employee.name) &&
      !['Done', 'Completed', 'Cancelled'].includes(task.status) && task.dueDate && task.dueDate >= week && task.dueDate <= weekEnd)
      .reduce((sum, task) => sum + Number(task.estimatedHrs || 0), 0);
    return { id: employee.id, name: employee.name, available, assigned, remaining: available == null ? null : available - assigned };
  });

  const save = async (event: FormEvent, kind: 'risk' | 'capacity') => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const record = kind === 'risk' ? risk! : { id: person, hours, version: capacity.find(row => row.id === person)?.version || 0 };
      const options = { method: 'POST', body: JSON.stringify({ kind, id: record.id, version: record.version, record }) };
      if (kind === 'risk') { onRisk(await apiJson<ProjectRisk>(workspaceUrl, options)); setRisk(null); }
      else { onCapacity(await apiJson<ProjectCapacity>(workspaceUrl, options)); setPerson(''); setHours(''); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this record.'); }
    finally { setBusy(false); }
  };

  return <div style={{ display: 'grid', gap: 16 }}>
    {error && <p role="alert">{error}</p>}
    <DataTable title="Risk Register" rows={visibleRisks} columns={[
      { key: 'name', label: 'Risk' }, { key: 'projectId', label: 'Project', value: row => projects.find(project => project.id === row.projectId)?.name || row.projectId },
      { key: 'owner', label: 'Owner' }, { key: 'dueDate', label: 'Due Date' }, { key: 'severity', label: 'Severity' },
      { key: 'status', label: 'Status' }, { key: 'response', label: 'Response' },
      { key: 'actions', label: 'Actions', render: (_, row) => <button className="btn-sm btn-outline" onClick={() => { setError(''); setRisk(row); }}>Edit</button> },
    ]} exportSection="Projects" defaultDense toolbarExtra={<>
      <select className="form-select" aria-label="Risk status" value={riskStatus} onChange={event => setRiskStatus(event.target.value)}>
        <option value="">All risk statuses</option><option>Open</option><option>Monitoring</option><option>Resolved</option>
      </select>
      <button className="btn-sm btn-primary" disabled={!projects.length} onClick={() => {
        setError(''); setRisk({ id: crypto.randomUUID(), projectId, name: '', owner: '', dueDate: '', severity: 'Medium', status: 'Open', response: '', version: 0 });
      }}>+ Add Risk</button>
    </>} emptyMessage="No risks match this view." />
    {risk && <form className="card" onSubmit={event => void save(event, 'risk')}>
      <div className="form-row">
        <label>Risk <input className="form-input" value={risk.name} required onChange={event => setRisk({ ...risk, name: event.target.value })} /></label>
        <label>Project <select className="form-select" required value={risk.projectId} disabled={!!projectId || risk.version > 0} onChange={event => setRisk({ ...risk, projectId: event.target.value })}>
          <option value="">Choose a project</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label>Owner <select className="form-select" required value={risk.owner} onChange={event => setRisk({ ...risk, owner: event.target.value })}>
          <option value="">Choose an employee</option>{active.map(employee => <option key={employee.id}>{employee.name}</option>)}
          {risk.owner && !active.some(employee => employee.name === risk.owner) && <option>{risk.owner}</option>}
        </select></label>
        <label>Due date <input type="date" className="form-input" required value={risk.dueDate} onChange={event => setRisk({ ...risk, dueDate: event.target.value })} /></label>
        <label>Severity <select className="form-select" value={risk.severity} onChange={event => setRisk({ ...risk, severity: event.target.value })}>
          {['Low', 'Medium', 'High', 'Critical'].map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label>Status <select className="form-select" value={risk.status} onChange={event => setRisk({ ...risk, status: event.target.value })}>
          {['Open', 'Monitoring', 'Resolved'].map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <label>Response <textarea className="form-input" value={risk.response} onChange={event => setRisk({ ...risk, response: event.target.value })} /></label>
      <div className="form-actions"><button type="button" className="btn-sm" onClick={() => setRisk(null)}>Cancel</button><button className="btn-sm btn-primary" disabled={busy}>Save Risk</button></div>
    </form>}
    <DataTable title="Weekly Employee Capacity" rows={workload} columns={[
      { key: 'name', label: 'Employee' }, { key: 'assigned', label: 'Estimated Hours Due', numeric: true },
      { key: 'available', label: 'Available Hours', render: value => value == null ? 'Set availability' : String(value) },
      { key: 'remaining', label: 'Hours Remaining', render: value => value == null ? '-' : String(value) },
    ]} exportSection="Projects" defaultDense toolbarExtra={<label>Week starting <input type="date" className="form-input" value={week} onChange={event => setWeek(event.target.value)} /></label>} />
    <form className="page-action-bar" onSubmit={event => void save(event, 'capacity')}>
      <label>Employee <select className="form-select" required value={person} onChange={event => {
        setPerson(event.target.value); setHours(String(capacity.find(row => row.id === event.target.value)?.hours ?? ''));
      }}><option value="">Choose an employee</option>{active.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></label>
      <label>Weekly availability <input type="number" required min="0" max="168" step="0.25" className="form-input" value={hours} onChange={event => setHours(event.target.value)} /></label>
      <button className="btn-sm btn-primary" disabled={busy}>Save Availability</button>
    </form>
  </div>;
}
