'use client';

import { parseProjectJson } from '@/lib/project-workspace';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import {
  DEFAULT_WORKFLOW, normalizeConfig, projectRolesForUser, availableActions,
  currentStageId, STAGE_LABELS,
} from '@/lib/project-workflow';
import { apiJson } from '@/lib/api-client';
import ModuleHeader from '@/components/ui/ModuleHeader';
import type { WorkflowAction } from '@/lib/project-workflow';
import type { Project, ProjectWorkflowConfig } from '@/types';
import ProjectApprovalPanel, { WorkflowStageStrip } from '@/components/projects/ProjectApprovalPanel';

interface ViewProps { config?: ProjectWorkflowConfig | null; threshold?: number; onOpenProject?: (id: string) => void; }

const card: React.CSSProperties = {
  background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 4,
  boxShadow: 'var(--sh)', padding: 14,
};
const muted: React.CSSProperties = { color: 'var(--text-muted, #767266)' };

function Empty({ text }: { text: string }) {
  return <div style={{ ...card, textAlign: 'center', ...muted, fontSize: 14, padding: 28 }}>{text}</div>;
}

function useActor() {
  const ctx = useERP();
  const roles = useMemo(() => projectRolesForUser(ctx.currentUser), [ctx.currentUser]);
  return { ctx, roles, name: ctx.currentUser?.name || '' };
}

/* ─────────────────────────── My Projects ─────────────────────────── */
export function MyProjectsView({ config, threshold, onOpenProject }: ViewProps) {
  const { ctx, name } = useActor();
  const [openId, setOpenId] = useState<string | null>(null);
  const mine = ctx.projects.filter(p => p.pm === name || (p.team || []).includes(name));
  if (!mine.length) return <Empty text="You are not assigned to any project yet." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {mine.map(p => (
        <div key={p.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
              <div style={{ fontSize: 12, ...muted }}>{p.dept} · {p.pm || 'No PM'} · {p.projectNumber || p.id}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{p.completion || 0}%</div>
              <button className="btn-sm" onClick={() => { setOpenId(openId === p.id ? null : p.id); onOpenProject?.(p.id); }}>
                {openId === p.id ? 'Hide' : 'Details'}
              </button>
            </div>
          </div>
          <div style={{ marginTop: 8 }}><WorkflowStageStrip project={p} config={config} /></div>
          {openId === p.id && <ProjectApprovalPanel project={p} config={config} threshold={threshold} />}
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────── My Tasks ─────────────────────────── */
export function MyTasksView() {
  const { ctx, name } = useActor();
  const today = new Date().toISOString().slice(0, 10);
  const tasks = ctx.projectTasks.filter(t => t.assignee === name);
  if (!tasks.length) return <Empty text="No tasks are assigned to you." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {tasks.map(t => {
        const overdue = t.dueDate && t.dueDate < today && t.status !== 'Completed';
        const pname = ctx.projects.find(p => p.id === t.projectId)?.name || t.projectId;
        return (
          <div key={t.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{t.task || t.title}</div>
              <div style={{ fontSize: 12, ...muted }}>{pname} · due {t.dueDate || '—'}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {overdue && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-danger)' }}>Overdue</span>}
              <span style={{ fontSize: 12 }}>{t.status}</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{t.progress || 0}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────────────────── Pending Approvals ─────────────────────── */
export function PendingApprovalsView({ config, threshold }: ViewProps) {
  const { ctx, roles, name } = useActor();
  const cfg = normalizeConfig(config || DEFAULT_WORKFLOW);
  const actor = { name, username: ctx.currentUser?.username, role: ctx.currentUser?.role || '', dept: ctx.currentUser?.dept || '', roles };
  const pending = ctx.projects.filter(p => availableActions({ project: p, actor, config: cfg, threshold }).length > 0
    && !['draft', 'completed', 'cancelled'].includes(currentStageId(p)));
  if (!pending.length) return <Empty text="Nothing is waiting on you." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {pending.map(p => (
        <div key={p.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
              <div style={{ fontSize: 12, ...muted }}>
                {p.dept} · submitted by {p.submittedBy || '—'} · {STAGE_LABELS[currentStageId(p)] || currentStageId(p)}
              </div>
            </div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              AED {Number(p.estimatedBudget || p.budget || 0).toLocaleString()}
            </div>
          </div>
          <ProjectApprovalPanel project={p} config={config} threshold={threshold} />
        </div>
      ))}
    </div>
  );
}

/* ──────────────────────── Activity & Audit ──────────────────────── */
export function ActivityAuditView({ projectId = '' }: { projectId?: string }) {
  const { ctx } = useActor();
  const [tab, setTab] = useState<'reviews' | 'activity' | 'audit'>('reviews');
  const projName = (id: string) => ctx.projects.find(p => p.id === id)?.name || id;

  const reviews = ctx.projectReviews.filter(row => !projectId || row.projectId === projectId);
  const activity = ctx.projectActivity.filter(row => !projectId || row.projectId === projectId);
  const audit = ctx.auditLogs.filter(a => (a.module || '').startsWith('project') && !projectId);

  const rowStyle: React.CSSProperties = { ...card, padding: '8px 12px', fontSize: 12 };

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {(['reviews', 'activity', 'audit'] as const).map(t => (
          <button key={t} className="btn-sm" onClick={() => setTab(t)}
            style={{ background: tab === t ? '#005172' : 'var(--row-hover)', color: tab === t ? '#fff' : 'var(--text-main)' }}>
            {t === 'reviews' ? `Reviews (${reviews.length})` : t === 'activity' ? `Activity (${activity.length})` : `Audit (${audit.length})`}
          </button>
        ))}
      </div>

      {tab === 'reviews' && (reviews.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {reviews.map(r => (
            <div key={r.id} style={rowStyle}>
              <strong>{r.action}</strong> · {projName(r.projectId)} · {r.fromStage} → {r.toStage}
              {r.reason ? ` — "${r.reason}"` : ''} {r.comment ? `— ${r.comment}` : ''}
              <div style={muted}>{r.actor} ({r.actorRole}) · {new Date(r.date).toLocaleString()}</div>
            </div>
          ))}
        </div>
      ) : <Empty text="No approval reviews recorded yet." />)}

      {tab === 'activity' && (activity.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {activity.map(a => (
            <div key={a.id} style={rowStyle}>
              <strong>{a.action}</strong> · {projName(a.projectId)} {a.details ? `— ${a.details}` : ''}
              <div style={muted}>{a.user} · {new Date(a.date).toLocaleString()}</div>
            </div>
          ))}
        </div>
      ) : <Empty text="No project activity yet." />)}

      {tab === 'audit' && (audit.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {audit.map((a, i) => (
            <div key={i} style={rowStyle}>
              <strong>{a.action}</strong> <div style={muted}>{a.user} · {a.time ? new Date(a.time).toLocaleString() : ''}</div>
            </div>
          ))}
        </div>
      ) : <Empty text="No audit entries for projects yet." />)}
    </div>
  );
}

export function projectStageLabel(p: Project): string {
  const id = currentStageId(p);
  return STAGE_LABELS[id] || id;
}


/** The breakdown is stored as JSON rows; older projects hold plain text. */
function breakdownLine(value: unknown): string {
  const rows = parseProjectJson<unknown>(value, null);
  if (!Array.isArray(rows)) return String(value);
  return rows.map(row => `${row?.category || 'Other'} AED ${Number(row?.amount || 0).toLocaleString()}`).join(', ');
}

type ReviewQueueItem = { project: Project & { procurementNotes?: string }; actions: WorkflowAction[] };

/** `embedded`: shown above another screen, so it draws nothing until a project waits. */
export function AssignedProjectApprovals({ embedded = false }: { embedded?: boolean } = {}) {
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setQueue(await apiJson<ReviewQueueItem[]>('/api/projects/review')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load project approvals.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  if (embedded && !error && !queue.length) return null;
  return (
    <div className="module-content">
      {!embedded && <ModuleHeader moduleId="projects-approvals" />}
      <div className="page-action-bar">
        <h2 className="page-action-title">Project Approvals</h2>
        <button className="btn-sm" disabled={loading} onClick={() => void refresh()}>Refresh</button>
      </div>
      {error ? <p role="alert">{error}</p> : loading ? <p role="status">Loading project approvals…</p> :
        queue.length === 0 ? <Empty text="Nothing is waiting on you." /> :
        queue.map(({ project, actions }) => (
          <article key={project.id} style={{ ...card, marginBottom: 12 }}>
            <h3>{project.name}</h3>
            <p>{project.dept} · Submitted by {project.submittedBy || '—'}</p>
            <p>Estimated budget {project.currency || 'AED'} {Number(project.estimatedBudget || project.budget || 0).toLocaleString()}</p>
            {project.objectives && <p>{project.objectives}</p>}
            {project.fundingSource && <p>Funding source · {project.fundingSource}</p>}
            {project.costType && <p>Cost type · {project.costType}</p>}
            {project.budgetBreakdown && <p>Budget breakdown · {breakdownLine(project.budgetBreakdown)}</p>}
            {project.procurementNotes && <p>Procurement · {project.procurementNotes}</p>}
            {project.strategicAlignment && <p>Strategic alignment · {project.strategicAlignment}</p>}
            <ProjectApprovalPanel project={project} reviewActions={actions} onUpdated={() => void refresh()} />
          </article>
        ))}
    </div>
  );
}
