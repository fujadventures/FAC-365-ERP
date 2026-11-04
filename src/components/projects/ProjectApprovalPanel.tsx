'use client';

import { useState, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import {
  STAGE_LABELS, PROJECT_ROLE_LABELS, DEFAULT_WORKFLOW,
  normalizeConfig, projectRolesForUser, availableActions, actionRequiresReason,
  currentStageId, applyAction, isApprovalOverdue, type Actor, type WorkflowAction,
} from '@/lib/project-workflow';
import type { Project, ProjectWorkflowStage, ProjectWorkflowStep, ProjectWorkflowConfig } from '@/types';

interface Props {
  project: Project;
  config?: ProjectWorkflowConfig | null;
  threshold?: number;
  slaDays?: number;
  onUpdated?: () => void;
}

const STAGE_TONE: Record<string, string> = {
  draft: '#6B7280', 'dept-manager': '#D4A017', finance: '#D4A017',
  strategic: '#7A3B15', final: '#D4A017', approved: '#2563EB', planned: '#006B97',
  'in-progress': '#005172', closure: '#A85622', completed: '#2E6B4F',
  returned: '#A85622', rejected: '#C53030', 'on-hold': '#A85622', cancelled: '#6B7280',
};

/**
 * Embedded approval workflow control for a single project. Renders the current
 * stage, the legal actions for the signed-in user and the review history, and
 * drives transitions through the server guard at /api/projects/review.
 */
export default function ProjectApprovalPanel({ project, config, threshold = 0, slaDays = 5, onUpdated }: Props) {
  const ctx = useERP();
  const cfg = normalizeConfig(config || DEFAULT_WORKFLOW);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<{ action: WorkflowAction; needsReason: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState('');

  const needsTarget = modal?.action === 'Delegate' || modal?.action === 'Reassign';
  const needsAmount = modal?.action === 'Submit Budget Increase';

  const user = ctx.currentUser;
  const actor: Actor = {
    name: user?.name || '',
    role: user?.role || '',
    dept: user?.dept || '',
    roles: projectRolesForUser(user),
  };

  const stageId = currentStageId(project);
  const stageLabel = STAGE_LABELS[stageId] || stageId;
  const tone = STAGE_TONE[stageId] || '#6B7280';
  const actions = availableActions({ project, actor, config: cfg, threshold });
  const history = Array.isArray(project.workflowHistory) ? project.workflowHistory : [];

  const runAction = useCallback(async (action: WorkflowAction, why: string, note: string, to = '', amt = '') => {
    setBusy(true);
    setError('');
    try {
      const res = await apiJson<{ ok: boolean; toStage: string; toStatus: string; nextApprover?: string; review?: { id: string } }>(
        '/api/projects/review',
        { method: 'POST', body: JSON.stringify({ projectId: project.id, action, reason: why, comment: note, delegateTo: to, amount: Number(amt) || 0 }) },
      );
      // Apply the identical patch locally so this client's copy (incl. the
      // workflowHistory) never clobbers the server-recorded review on push.
      const local = applyAction({ project, action, actor, config: cfg, threshold, reason: why, comment: note, delegateTo: to, amount: Number(amt) || 0, slaDays });
      const nextHistory: ProjectWorkflowStep[] = local.step ? [...history, local.step] : history;
      ctx.updateProject(project.id, {
        ...(local.patch || {}),
        workflowStage: res.toStage,
        status: res.toStatus,
        currentApprover: res.nextApprover || (local.patch?.currentApprover ?? ''),
        workflowHistory: nextHistory,
      } as Partial<Project>);
      ctx.addActivity({
        projectId: project.id, user: actor.name,
        action: `${action}: ${stageLabel} → ${STAGE_LABELS[res.toStage] || res.toStage}`,
        details: why || note, date: new Date().toISOString(),
      });
      ctx.addReview({
        id: res.review?.id,
        projectId: project.id, stageId, stageName: stageLabel, action,
        actor: actor.name, actorRole: actor.role, reason: why, comment: note,
        fromStage: stageId, toStage: res.toStage, fromStatus: project.status || '',
        toStatus: res.toStatus, date: new Date().toISOString(),
      });
      ctx.addAuditLog({
        user: actor.name, action: `project.${action.toLowerCase().replace(/\s+/g, '_')}`,
        module: 'projects', ip: '',
      });
      ctx.addNotification({
        message: `Project "${project.name}": ${action} (${stageLabel} → ${STAGE_LABELS[res.toStage] || res.toStage})`,
        user: project.pm || actor.name, read: false, date: new Date().toISOString(),
        requestId: project.id, type: 'project',
      });
      setModal(null); setReason(''); setComment('');
      onUpdated?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }, [project, actor, cfg, threshold, slaDays, onUpdated]);

  const onActionClick = (action: WorkflowAction) => {
    if (actionRequiresReason(action)) { setModal({ action, needsReason: true }); }
    else { void runAction(action, '', ''); }
  };

  return (
    <div style={{ marginTop: 12, border: '1px solid var(--card-border)', borderRadius: 10, padding: 12, background: 'var(--row-hover)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted, #6B7280)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Workflow</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: tone, borderRadius: 6, padding: '2px 8px' }}>{stageLabel}</span>
        {project.status && <span style={{ fontSize: 11, color: 'var(--text-muted, #6B7280)' }}>Status: {project.status}</span>}
        {project.currentApprover && (
          <span style={{ fontSize: 11, color: 'var(--text-muted, #6B7280)' }}>
            Awaiting: {PROJECT_ROLE_LABELS[project.currentApprover as keyof typeof PROJECT_ROLE_LABELS] || project.currentApprover}
          </span>
        )}
        {project.delegatedTo && (
          <span style={{ fontSize: 11, color: '#7A3B15' }}>Delegated to {project.delegatedTo}{project.delegatedUntil ? ` until ${project.delegatedUntil}` : ''}</span>
        )}
        {project.assignedApprover && (
          <span style={{ fontSize: 11, color: '#006B97' }}>Assigned: {project.assignedApprover}</span>
        )}
        {project.approverDueDate && (
          <span style={{
            fontSize: 11, padding: '2px 8px',
            background: isApprovalOverdue(project) ? 'rgba(197,48,48,0.12)' : 'rgba(0,81,114,0.08)',
            color: isApprovalOverdue(project) ? '#C53030' : '#005172',
          }}>
            {isApprovalOverdue(project) ? 'Overdue since ' : 'Due '}{new Date(project.approverDueDate).toLocaleDateString()}
          </span>
        )}
        {Number(project.escalationLevel) > 0 && (
          <span style={{ fontSize: 11, color: '#A85622' }}>Escalated (L{project.escalationLevel})</span>
        )}
      </div>

      {error && (
        <div style={{ fontSize: 12, color: '#C53030', background: 'rgba(197,48,48,0.08)', border: '1px solid rgba(197,48,48,0.25)', borderRadius: 8, padding: '6px 10px', marginBottom: 8 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: history.length ? 10 : 0 }}>
        {actions.length === 0 && (
          <span style={{ fontSize: 12, color: 'var(--text-muted, #6B7280)' }}>No workflow actions available to you at this stage.</span>
        )}
        {actions.map(a => (
          <button key={a} type="button" className="btn-sm" disabled={busy}
            onClick={() => onActionClick(a)}
            style={{
              background: a === 'Reject' || a === 'Cancel' ? '#C53030' : a === 'Approve' || a === 'Approve Closure' ? '#2E6B4F' : '#005172',
              color: '#fff', opacity: busy ? 0.6 : 1,
            }}>
            {busy ? '...' : a}
          </button>
        ))}
      </div>

      {history.length > 0 && (
        <details style={{ marginTop: 4 }}>
          <summary style={{ fontSize: 12, cursor: 'pointer', color: '#005172', fontWeight: 600 }}>
            Approval history ({history.length})
          </summary>
          <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
            {[...history].reverse().map((h, i) => (
              <li key={i} style={{ fontSize: 11.5, color: 'var(--text-main)', padding: '3px 0', borderBottom: '1px dashed var(--card-border)' }}>
                <strong>{h.action}</strong> by {h.actor}{h.actorRole ? ` (${h.actorRole})` : ''} → {h.stageName || h.stage}
                {h.reason ? ` — "${h.reason}"` : ''} {h.comment ? `— ${h.comment}` : ''}
                <span style={{ color: 'var(--text-muted, #6B7280)' }}> · {new Date(h.date).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {modal && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="form-head">
              <span className="form-title">{modal.action} — {stageLabel}</span>
              <button className="form-close" onClick={() => setModal(null)}>✕</button>
            </div>
            <div className="form-body">
              {needsTarget && (
                <div className="form-group">
                  <label className="form-label">Assign to *</label>
                  <select className="form-input" value={target} onChange={e => setTarget(e.target.value)}>
                    <option value="">Select person…</option>
                    {Array.from(new Set((ctx.employees || []).map(e => e.name))).filter(Boolean).map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              )}
              {needsAmount && (
                <div className="form-group">
                  <label className="form-label">Additional amount *</label>
                  <input type="number" className="form-input" min={0} value={amount} onChange={e => setAmount(e.target.value)}
                    placeholder="e.g. 25000" />
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Reason {modal.needsReason ? '*' : ''}</label>
                <textarea className="form-input" rows={3} value={reason} onChange={e => setReason(e.target.value)}
                  placeholder="Explain the reason for this action" />
              </div>
              <div className="form-group">
                <label className="form-label">Comment</label>
                <textarea className="form-input" rows={2} value={comment} onChange={e => setComment(e.target.value)} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModal(null)}>Cancel</button>
                <button type="button" className="btn-submit"
                  disabled={busy || (modal.needsReason && !reason.trim()) || (needsTarget && !target.trim()) || (needsAmount && !(Number(amount) > 0))}
                  onClick={() => void runAction(modal.action, reason, comment, target, amount)}>
                  {busy ? 'Working…' : `Confirm ${modal.action}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Compact stage progress strip used in lists. */
export function WorkflowStageStrip({ project, config }: { project: Project; config?: ProjectWorkflowConfig | null }) {
  const cfg = normalizeConfig(config || DEFAULT_WORKFLOW);
  const stageId = currentStageId(project);
  const gates: ProjectWorkflowStage[] = cfg.stages.filter(s => !s.terminal).sort((a, b) => a.order - b.order);
  const order = ['draft', ...gates.map(g => g.id), 'approved', 'planned', 'in-progress', 'closure', 'completed'];
  const idx = order.indexOf(stageId);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      {order.map((s, i) => {
        const done = idx >= 0 && i < idx;
        const cur = i === idx;
        return (
          <span key={s} title={STAGE_LABELS[s] || s} style={{
            width: 8, height: 8, borderRadius: '50%',
            background: cur ? '#005172' : done ? '#2E6B4F' : 'var(--card-border)',
            outline: cur ? '2px solid rgba(0,81,114,0.25)' : 'none',
          }} />
        );
      })}
      <span style={{ fontSize: 11, color: 'var(--text-muted, #6B7280)', marginLeft: 4 }}>{STAGE_LABELS[stageId] || stageId}</span>
    </div>
  );
}
