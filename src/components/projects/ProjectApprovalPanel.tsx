'use client';

import { useState, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import {
  STAGE_LABELS, PROJECT_ROLE_LABELS, DEFAULT_WORKFLOW,
  normalizeConfig, projectRolesForUser, availableActions, actionRequiresReason,
  currentStageId, isApprovalOverdue, type Actor, type WorkflowAction,
} from '@/lib/project-workflow';
import { downloadReportTable, type ReportTable } from '@/lib/report-export';
import type { Project, ProjectWorkflowStage, ProjectWorkflowConfig } from '@/types';

interface Props {
  project: Project;
  config?: ProjectWorkflowConfig | null;
  threshold?: number;
  slaDays?: number;
  onUpdated?: () => void;
  reviewActions?: WorkflowAction[];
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
export default function ProjectApprovalPanel({ project, config, threshold = 0, onUpdated, reviewActions }: Props) {
  const ctx = useERP();
  const cfg = normalizeConfig(config || DEFAULT_WORKFLOW);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<{ action: WorkflowAction; needsReason: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState('');
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const closing = modal?.action === 'Submit Closure';

  const needsTarget = modal?.action === 'Delegate' || modal?.action === 'Reassign';
  const needsAmount = modal?.action === 'Submit Budget Increase';

  const user = ctx.currentUser;
  const actor: Actor = {
    name: user?.name || '',
    username: user?.username,
    role: user?.role || '',
    dept: user?.dept || '',
    roles: projectRolesForUser(user),
  };

  const stageId = currentStageId(project);
  const stageLabel = STAGE_LABELS[stageId] || stageId;
  const tone = STAGE_TONE[stageId] || '#6B7280';
  const actions = reviewActions ?? availableActions({ project, actor, config: cfg, threshold });
  const history = Array.isArray(project.workflowHistory) ? project.workflowHistory : [];

  const downloadFinal = async () => {
    setBusy(true);
    setError('');
    try {
      const report = await apiJson<ReportTable>('/api/projects/workspace?closeoutReport=' + encodeURIComponent(project.id));
      await downloadReportTable(report, 'pdf', 'Projects');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the report.'); }
    finally { setBusy(false); }
  };

  const runAction = useCallback(async (action: WorkflowAction, why: string, note: string, to = '', amt = '') => {
    setBusy(true);
    setError('');
    try {
      const res = await apiJson<{ ok: boolean; toStage: string; toStatus: string; patch: Partial<Project> }>(
        '/api/projects/review',
        { method: 'POST', body: JSON.stringify({ projectId: project.id, expectedStage: stageId, expectedStatus: project.status || '', expectedHistoryLength: history.length, action, reason: why, comment: note, delegateTo: to, amount: Number(amt) || 0, evidence: action === 'Submit Closure' ? evidence : undefined }) },
      );
      if (!reviewActions) {
        ctx.updateProject(project.id, res.patch);
        ctx.addNotification({
          message: `Project "${project.name}": ${action} (${stageLabel} → ${STAGE_LABELS[res.toStage] || res.toStage})`,
          user: project.pm || actor.name, read: false, date: new Date().toISOString(),
          requestId: project.id, type: 'project',
        });
      }
      setModal(null); setReason(''); setComment('');
      onUpdated?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }, [project, history.length, stageId, stageLabel, ctx, actor.name, onUpdated, reviewActions, evidence]);

  const onActionClick = (action: WorkflowAction) => {
    if (action === 'Submit Closure') {
      setEvidence({});
      setComment(project.closureNote || '');
      setModal({ action, needsReason: false });
    } else if (actionRequiresReason(action) || action === 'Request Clarification') { setModal({ action, needsReason: action !== 'Request Clarification' }); }
    else { void runAction(action, '', ''); }
  };

  return (
    <div style={{ marginTop: 12, border: '1px solid var(--card-border)', borderRadius: 10, padding: 12, background: 'var(--row-hover)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted, #6B7280)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Workflow</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: tone, borderRadius: 6, padding: '2px 8px' }}>{stageLabel}</span>
        {project.status && <span style={{ fontSize: 12, color: 'var(--text-muted, #6B7280)' }}>Status: {project.status}</span>}
        {stageId === 'completed' && <button type="button" className="btn-sm btn-primary" disabled={busy}
          onClick={() => void downloadFinal()}>Download Final Report</button>}
        {project.currentApprover && (
          <span style={{ fontSize: 12, color: 'var(--text-muted, #6B7280)' }}>
            Awaiting: {PROJECT_ROLE_LABELS[project.currentApprover as keyof typeof PROJECT_ROLE_LABELS] || project.currentApprover}
          </span>
        )}
        {project.delegatedTo && (
          <span style={{ fontSize: 12, color: '#7A3B15' }}>Delegated to {project.delegatedTo}{project.delegatedUntil ? ` until ${project.delegatedUntil}` : ''}</span>
        )}
        {project.assignedApprover && (
          <span style={{ fontSize: 12, color: '#006B97' }}>Assigned: {project.assignedApprover}</span>
        )}
        {project.approverDueDate && (
          <span style={{
            fontSize: 12, padding: '2px 8px',
            background: isApprovalOverdue(project) ? 'rgba(197,48,48,0.12)' : 'rgba(0,81,114,0.08)',
            color: isApprovalOverdue(project) ? '#C53030' : '#005172',
          }}>
            {isApprovalOverdue(project) ? 'Overdue since ' : 'Due '}{new Date(project.approverDueDate).toLocaleDateString()}
          </span>
        )}
        {Number(project.escalationLevel) > 0 && (
          <span style={{ fontSize: 12, color: 'var(--fac-accent)' }}>Escalated (L{project.escalationLevel})</span>
        )}
      </div>

      {error && (
        <div style={{ fontSize: 12, color: 'var(--fac-danger)', background: 'rgba(197,48,48,0.08)', border: '1px solid rgba(197,48,48,0.25)', borderRadius: 10, padding: '6px 10px', marginBottom: 8 }}>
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
          <summary style={{ fontSize: 12, cursor: 'pointer', color: 'var(--fac-primary)', fontWeight: 600 }}>
            Approval history ({history.length})
          </summary>
          <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
            {[...history].reverse().map((h, i) => (
              <li key={i} style={{ fontSize: 12, color: 'var(--text-main)', padding: '3px 0', borderBottom: '1px dashed var(--card-border)' }}>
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
              {!closing && <div className="form-group">
                <label className="form-label">Reason {modal.needsReason ? '*' : ''}</label>
                <textarea className="form-input" rows={3} value={reason} onChange={e => setReason(e.target.value)}
                  placeholder="Explain the reason for this action" />
              </div>}
              <div className="form-group">
                <label className="form-label">{closing ? 'Outcome and handover' : 'Comment'}</label>
                <textarea className="form-input" rows={2} value={comment} onChange={e => setComment(e.target.value)} />
              </div>
              {closing && [
                ['finalDeliverables', 'Final deliverables'], ['acceptanceEvidence', 'Acceptance evidence'],
                ['lessonsLearned', 'Lessons learned'], ['sponsorSignOff', 'Sponsor sign-off reference'],
              ].map(([key, label]) => <label key={key} className="form-group" style={{ display: 'block' }}>
                <span className="form-label">{label}</span>
                <textarea className="form-input" rows={2} maxLength={4000}
                  value={evidence[key] ?? String(project[key as keyof Project] || '')}
                  onChange={event => setEvidence(current => ({ ...current, [key]: event.target.value }))} />
              </label>)}
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModal(null)}>Cancel</button>
                <button type="button" className="btn-submit"
                  disabled={busy || (closing && !comment.trim()) || (modal.needsReason && !reason.trim()) || (modal.action === 'Request Clarification' && !comment.trim()) || (needsTarget && !target.trim()) || (needsAmount && !(Number(amount) > 0))}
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
      <span style={{ fontSize: 12, color: 'var(--text-muted, #6B7280)', marginLeft: 4 }}>{STAGE_LABELS[stageId] || stageId}</span>
    </div>
  );
}
