/*
 * IT project workspace — a department-scoped register over the SHARED projects
 * store (ERPContext state, bridge-persisted to the `projects` table). Records
 * created here are the same records the enterprise Projects module manages;
 * budgets stay reconciled with Finance through the same fields.
 */
'use client';
import React, { useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import {
  useIt, ITBadge as B, formatMoney, daysUntil, thStyle, tdStyle, uid, today,
} from './shared';
import { useItRecordId } from './shared';
import type { Project, ProjectTask } from '@/types';

const IT_PROJECT_STATUSES = ['Planning', 'In Progress', 'On Hold', 'Testing', 'Completed', 'Cancelled'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const RISKS = ['Low', 'Medium', 'High', 'Critical'];

const riskColor = (r: string) =>
  r === 'Critical' ? '#A32A22' : r === 'High' ? '#C46A34' : r === 'Medium' ? '#005172' : '#405866';

export default function ProjectsView(): React.ReactElement {
  const ctx = useERP();
  const it = useIt();
  const userName = it.currentUser?.name || '';

  /* IT scope: department is IT or category is IT (legacy seeds included). */
  const itProjects = useMemo(() =>
    ctx.projects.filter(p => p.dept === 'IT' || p.category === 'IT'),
  [ctx.projects]);

  const [filters, setFilters] = useState({ q: '', status: '', priority: '', pm: '', riskMin: '' });
  const recordId = useItRecordId();
  const [selId, setSelId] = useState<string | null>(recordId || null);
  const [showForm, setShowForm] = useState(false);
  const pg = useMemo(() => ({ page: 0, size: 999 }), []);

  const filtered = useMemo(() => itProjects.filter(p =>
    (!filters.status || p.status === filters.status) &&
    (!filters.priority || p.priority === filters.priority) &&
    (!filters.pm || p.pm === filters.pm) &&
    (!filters.riskMin || (filters.riskMin === 'High' ? riskLevelNum(p.riskLevel) >= 3 : p.riskLevel === filters.riskMin)) &&
    (!filters.q || `${p.name} ${p.code} ${p.pm} ${p.objectives || ''}`.toLowerCase().includes(filters.q.toLowerCase()))
  ), [itProjects, filters]);

  /* Finance reconciliation fields */
  const projectFinancials = (p: Project) => {
    const approved = Number(p.approvedBudget || p.budget || 0);
    const actual = Number(p.actualBudget || p.spent || 0);
    const remaining = approved - actual;
    const variancePct = approved > 0 ? Math.round((actual / approved) * 100) : 0;
    const costs = ctx.projectCosts?.filter((c: { projectId: string }) => c.projectId === p.id) as unknown as { amount: number; date: string; description: string }[] | undefined;
    const committedFromCosts = (costs || []).reduce((s, c) => s + Number(c.amount || 0), 0);
    return { approved, actual, remaining, variancePct, costs: costs || [], committedFromCosts };
  };

  const stats = useMemo(() => ({
    total: itProjects.length,
    active: itProjects.filter(p => !['Completed', 'Cancelled'].includes(p.status)).length,
    atRisk: itProjects.filter(p => p.riskLevel === 'High' || p.riskLevel === 'Critical').length,
    overdue: itProjects.filter(p => p.endDate && (daysUntil(p.endDate) || 9) < 0 && !['Completed', 'Cancelled'].includes(p.status)).length,
    approvedPending: itProjects.filter(p => (p as unknown as { workflowStage?: string }).workflowStage === 'Pending Approval').length,
  }), [itProjects]);

  const sel = itProjects.find(p => p.id === selId) || null;
  const selTasks = sel ? ctx.projectTasks.filter((t: ProjectTask) => t.projectId === sel.id) : [];

  return (
    <div>
      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.total}</div><div className="kpi-label">IT Projects</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.active}</div><div className="kpi-label">Active</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20, color: stats.atRisk ? '#C46A34' : undefined }}>{stats.atRisk}</div><div className="kpi-label">At Risk</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20, color: stats.overdue ? '#A32A22' : undefined }}>{stats.overdue}</div><div className="kpi-label">Overdue</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.approvedPending}</div><div className="kpi-label">Pending Approvals</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}>
          <div className="kpi-value" style={{ fontSize: 20 }}>
            {(() => {
              const { approved, actual } = itProjects.reduce((s, p) => {
                const f = projectFinancials(p); return { approved: s.approved + f.approved, actual: s.actual + f.actual };
              }, { approved: 0, actual: 0 });
              return approved > 0 ? `${Math.round((actual / approved) * 100)}%` : '—';
            })()}
          </div><div className="kpi-label">Budget Utilization</div>
        </div>
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: 190, fontSize: 12, padding: '4px 8px' }} placeholder="Search name, code, PM…"
            value={filters.q} onChange={e => setFilters({ ...filters, q: e.target.value })} />
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All Status</option>{IT_PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.priority} onChange={e => setFilters({ ...filters, priority: e.target.value })}>
            <option value="">All Priority</option>{PRIORITIES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.riskMin} onChange={e => setFilters({ ...filters, riskMin: e.target.value })}>
            <option value="">All Risk</option>{RISKS.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.pm} onChange={e => setFilters({ ...filters, pm: e.target.value })}>
            <option value="">All Managers</option>
            {Array.from(new Set(itProjects.map(p => p.pm).filter(Boolean))).map(m => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-sm" onClick={() => it.exportCsv('it-projects', filtered, p => ({
            Code: p.code || p.id, Name: p.name, PM: p.pm, Status: p.status, Priority: p.priority,
            Risk: p.riskLevel, Start: p.startDate, End: p.endDate,
            ApprovedBudget: projectFinancials(p).approved, Actual: projectFinancials(p).actual, Progress: `${p.progress || 0}%`,
          }))}>⇩ Export</button>
          <button className="btn-primary" onClick={() => setShowForm(true)}>+ New IT Project</button>
        </div>
      </div>

      {/* Register */}
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="it-projects-table">
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Code</th><th style={thStyle}>Project</th><th style={thStyle}>PM</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Status</th><th style={{ ...thStyle, textAlign: 'center' }}>Priority</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Risk</th><th style={{ ...thStyle, textAlign: 'center' }}>Start / End</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Budget vs Actual</th><th style={{ ...thStyle, textAlign: 'center' }}>Progress</th>
        </tr></thead>
        <tbody>{filtered.slice(pg.page * pg.size).slice(0, pg.size).map(p => {
          const f = projectFinancials(p);
          return (
            <tr key={p.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelId(p.id)}>
              <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text-sub)' }}>{p.code || p.id}</td>
              <td style={{ ...tdStyle, fontWeight: 600, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</td>
              <td style={tdStyle}>{p.pm || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={p.status} /></td>
              <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{p.priority}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><span style={{ color: riskColor(p.riskLevel), fontWeight: 700 }}>{p.riskLevel || '—'}</span></td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>
                {p.startDate?.slice(0, 10) || '—'} → <span style={{ color: p.endDate && (daysUntil(p.endDate) || 0) < 0 && !['Completed', 'Cancelled'].includes(p.status) ? '#A32A22' : undefined }}>{p.endDate?.slice(0, 10) || '—'}</span>
              </td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>
                {f.approved > 0 ? <>{formatMoney(f.actual)}<div style={{ color: f.remaining < 0 ? '#A32A22' : 'var(--text-sub)', fontSize: 12 }}>{f.remaining < 0 ? '⚠ overrun' : `${f.variancePct}% used`}</div></> : <span style={{ color: 'var(--text-sub)' }}>No budget set</span>}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                <div style={{ width: 70, height: 8, background: 'var(--input-bg)', borderRadius: 6, margin: '0 auto' }}>
                  <div style={{ width: `${p.progress || 0}%`, height: '100%', background: (p.progress || 0) === 100 ? '#1F6E43' : '#2779A2', borderRadius: 6 }} />
                </div>
                <span style={{ fontSize: 12 }}>{p.progress || 0}%</span>
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>
          No IT projects registered. Create one here — it lives in the shared enterprise Projects register (department IT).
        </div>
      )}

      {/* Detail workspace */}
      {sel && (
        <div className="modal-overlay" onClick={() => setSelId(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 700, padding: 16, maxHeight: '85vh', overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <strong style={{ fontSize: 14 }}>{sel.code || sel.id} — {sel.name}</strong>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setSelId(null)}>✕</button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}><B s={sel.status} /><B s={sel.priority} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12, marginBottom: 12 }}>
              <span style={{ color: 'var(--text-sub)' }}>Objectives:</span><span>{sel.objectives || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Scope:</span><span>{sel.scope || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>PM / Team:</span><span>{sel.pm || '—'}{sel.team?.length ? ` · ${sel.team.join(', ')}` : ''}</span>
              <span style={{ color: 'var(--text-sub)' }}>Dates:</span><span>{sel.startDate?.slice(0, 10) || '—'} → {sel.endDate?.slice(0, 10) || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Risk:</span><span style={{ color: riskColor(sel.riskLevel), fontWeight: 700 }}>{sel.riskLevel || '—'}</span>
            </div>

            {it.isItAdmin && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {IT_PROJECT_STATUSES.map(s => (
                  <button key={s} className={`btn-sm ${sel.status === s ? 'btn-primary' : 'btn-ghost'}`} style={{ fontSize: 12 }}
                    onClick={() => { ctx.updateProject(sel.id, { status: s }); it.audit('project status', 'projects', sel.code || sel.id, `${sel.status} → ${s}`); }}>{s}</button>
                ))}
                <select className="form-select" style={{ fontSize: 12, padding: '2px 4px', width: 100 }} value={sel.riskLevel}
                  onChange={e => { ctx.updateProject(sel.id, { riskLevel: e.target.value }); it.audit('project risk', 'projects', sel.code || sel.id, e.target.value); }}>
                  {RISKS.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
            )}

            {/* Budget & expenses */}
            <div className="card" style={{ padding: 12, marginBottom: 12 }}>
              <strong style={{ fontSize: 12 }}>Budget & Expenses</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 8, fontSize: 12 }}>
                <div><div style={{ color: 'var(--text-sub)', fontSize: 12 }}>Approved</div><strong>{formatMoney(projectFinancials(sel).approved)}</strong></div>
                <div><div style={{ color: 'var(--text-sub)', fontSize: 12 }}>Actual</div><strong>{formatMoney(projectFinancials(sel).actual)}</strong></div>
                <div><div style={{ color: 'var(--text-sub)', fontSize: 12 }}>Remaining</div><strong style={{ color: projectFinancials(sel).remaining < 0 ? '#A32A22' : '#1F6E43' }}>{formatMoney(projectFinancials(sel).remaining)}</strong></div>
                <div><div style={{ color: 'var(--text-sub)', fontSize: 12 }}>Variance</div><strong>{projectFinancials(sel).variancePct}%</strong></div>
              </div>
              {it.isItAdmin && (
                <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Actual cost / approved budget:</span>
                  <input type="number" className="form-input" style={{ width: 110, fontSize: 12 }} defaultValue={sel.actualBudget || 0} id="iprj-actual" />
                  <input type="number" className="form-input" style={{ width: 110, fontSize: 12 }} defaultValue={sel.approvedBudget || sel.budget || 0} id="iprj-approved" />
                  <button className="btn-sm" onClick={() => {
                    const a = Number((document.getElementById('iprj-actual') as HTMLInputElement)?.value || 0);
                    const b = Number((document.getElementById('iprj-approved') as HTMLInputElement)?.value || 0);
                    const driven = a > Number(sel.actualBudget || 0);
                    ctx.updateProject(sel.id, { actualBudget: a, spent: a, approvedBudget: b, budget: b });
                    it.audit('project budget reconciled', 'projects', sel.code || sel.id, `actual=${a} approved=${b}`);
                    if (driven) it.toast('Project budgets updated — Finance sees the same approved figures in the shared register.');
                  }}>Update</button>
                  <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Single record — no duplicate finance transactions.</span>
                </div>
              )}
            </div>

            {/* Tasks */}
            <div className="card" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 12 }}>Tasks ({selTasks.length})</strong>
                {it.isItAdmin && <button className="btn-sm" onClick={() => {
                  const title = window.prompt('Task title:') || '';
                  if (!title.trim()) return;
                  const assignee = window.prompt('Assignee:', userName) || '';
                  ctx.addTask({
                    id: `TSK-${uid()}`, projectId: sel.id, task: title, title, description: '',
                    assignee, dept: 'IT', status: 'Open', priority: 'Medium',
                    startDate: today(), dueDate: '', estimatedHrs: 0, actualHrs: 0,
                    progress: 0, phase: 'development', parentTaskId: '', isSubtask: false,
                    dependencies: [], attachments: [], comments: [],
                  } as never);
                  it.audit('project task created', 'project_tasks', `${sel.code}/${title}`, assignee);
                }}>+ Add Task</button>}
              </div>
              <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ background: 'var(--table-head)' }}><th style={thStyle}>Task</th><th style={thStyle}>Assignee</th><th style={{ ...thStyle, textAlign: 'center' }}>Due</th><th style={{ ...thStyle, textAlign: 'center' }}>Status</th></tr></thead>
                <tbody>{selTasks.map((t: ProjectTask) => (
                  <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={tdStyle}>{t.title}</td>
                    <td style={tdStyle}>{t.assignee}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{t.dueDate?.slice(0, 10) || '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      {it.isItAdmin ? (
                        <select className="form-select" style={{ fontSize: 12, padding: '1px 4px', width: 90 }} value={t.status}
                          onChange={e => ctx.updateTask(t.id, { status: e.target.value, progress: e.target.value === 'Completed' ? 100 : t.progress })}>
                          {['Open', 'In Progress', 'Completed', 'Blocked'].map(s => <option key={s}>{s}</option>)}
                        </select>
                      ) : <B s={t.status} />}
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
              {selTasks.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No tasks yet. Manage the full workspace in the Projects module.</div>}
            </div>
          </div>
        </div>
      )}

      {/* Create form */}
      {showForm && <ProjectCreateForm onClose={() => setShowForm(false)} onCreate={(p) => {
        const created = ctx.addProject(p as never);
        it.audit('IT project created', 'projects', created.code || created.id, created.name);
        setShowForm(false);
      }} currentUser={userName} />}
    </div>
  );
}

const riskLevelNum = (r?: string) => ({ Low: 1, Medium: 2, High: 3, Critical: 4 }[r || 'Low'] || 1);

function ProjectCreateForm({ onClose, onCreate, currentUser }: {
  onClose: () => void;
  onCreate: (p: Omit<Project, 'id'>) => void;
  currentUser: string;
}) {
  const [f, setF] = useState({
    name: '', objectives: '', scope: '', pm: currentUser, priority: 'Medium' as string,
    startDate: today(), endDate: '', budget: 0, approvedBudget: 0, riskLevel: 'Medium' as string,
    status: 'Planning' as string, desc: '',
  });
  const valid = f.name.trim() && f.objectives.trim() && f.startDate && f.endDate && f.endDate >= f.startDate;
  const color = '#282313';
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 540 }} onClick={e => e.stopPropagation()}>
        <div className="form-head" style={{ background: color }}><div className="form-title">New IT Project</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body" style={{ maxHeight: '68vh', overflow: 'auto' }}>
          <div className="form-group"><label className="form-label">Project name *</label>
            <input className="form-input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Business objectives *</label>
            <textarea className="form-input" rows={2} value={f.objectives} onChange={e => setF({ ...f, objectives: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Scope</label>
            <textarea className="form-input" rows={2} value={f.scope} onChange={e => setF({ ...f, scope: e.target.value })} /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Project manager</label>
              <input className="form-input" value={f.pm} onChange={e => setF({ ...f, pm: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={f.priority} onChange={e => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Start date *</label>
              <input className="form-input" type="date" value={f.startDate} onChange={e => setF({ ...f, startDate: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Target end date *</label>
              <input className="form-input" type="date" value={f.endDate} onChange={e => setF({ ...f, endDate: e.target.value })} />
              {f.endDate && f.startDate && f.endDate < f.startDate && <div style={{ fontSize: 12, color: 'var(--fac-danger)' }}>End date must be after start date</div>}</div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Approved budget</label>
              <input className="form-input" type="number" value={f.approvedBudget} onChange={e => setF({ ...f, approvedBudget: Number(e.target.value) })} /></div>
            <div className="form-group"><label className="form-label">Risk assessment</label>
              <select className="form-select" value={f.riskLevel} onChange={e => setF({ ...f, riskLevel: e.target.value })}>{RISKS.map(r => <option key={r}>{r}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{IT_PROJECT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
            Project code is assigned by the shared Projects register (PRJ-IT-YYYY-###). Budget figures stay reconciled with Finance.
          </div>
          <div className="form-actions">
            <button className="btn-cancel" onClick={onClose}>Cancel</button>
            <button className="btn-submit" disabled={!valid} onClick={() => onCreate({
              code: '', name: f.name, status: f.status, priority: f.priority,
              budget: f.approvedBudget, spent: 0, completion: 0, pm: f.pm, dept: 'IT', category: 'IT',
              client: 'Internal', riskLevel: f.riskLevel, startDate: f.startDate, endDate: f.endDate,
              team: [], desc: f.desc, objectives: f.objectives, deliverables: '', color,
              actualBudget: 0, progress: 0, phase: 'Planning',
              phaseProgress: { planning: 0, development: 0, testing: 0, deployment: 0, completion: 0 },
              estimatedBudget: f.approvedBudget, approvedBudget: f.approvedBudget, currency: 'AED',
              justification: f.objectives, scope: f.scope,
            })}>Create Project</button>
          </div>
        </div>
      </div>
    </div>
  );
}
