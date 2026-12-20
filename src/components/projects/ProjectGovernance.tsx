'use client';

import { useMemo, useState } from 'react';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { computePerformance } from '@/lib/project-metrics';
import type { Project, ProjectChangeRequest } from '@/types';

function num(n: number | undefined): string {
  return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const bar = (pct: number, color: string) => (
  <div style={{ height: 6, background: 'var(--input-bg, #eee)', borderRadius: 6, overflow: 'hidden' }}>
    <div style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, background: color, borderRadius: 6 }} />
  </div>
);

const EMPTY_CR = {
  type: 'Scope', title: '', description: '', impactScope: '', impactSchedule: '',
  impactBudget: '', impactRisk: '', proposedStartDate: '', proposedEndDate: '', proposedBudget: '',
};

/**
 * F3/F5/F7: performance + benefits roll-up for a single project, plus the F4
 * change-control log with create/decide actions against the locked baseline.
 */
export default function ProjectGovernance({ project }: { project: Project }) {
  const ctx = useERP();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showCrForm, setShowCrForm] = useState(false);
  const [cr, setCr] = useState(EMPTY_CR);

  const tasks = useMemo(() => (ctx.projectTasks || []).filter(t => t.projectId === project.id), [ctx.projectTasks, project.id]);
  const changes = useMemo(
    () => (ctx.projectChangeRequests || []).filter((c: ProjectChangeRequest) => c.projectId === project.id),
    [ctx.projectChangeRequests, project.id],
  );
  const perf = useMemo(() => computePerformance(project, tasks), [project, tasks]);
  const locked = String(project.baselineLocked).toLowerCase() === 'true';
  const coveringFor = useCoveringFor(ctx.currentUser?.username);
  const canDecide = ctx.currentUser?.role === 'Super Admin' || ctx.currentUser?.role === 'Manager'
    || coveringFor.some(u => u.role === 'Manager'); // out of office (B4b); the server checks the project

  const submitCr = async () => {
    setBusy(true);
    setError('');
    try {
      await apiJson('/api/projects/change-request', {
        method: 'POST',
        body: JSON.stringify({ action: 'create', projectId: project.id, ...cr, proposedBudget: Number(cr.proposedBudget) || 0 }),
      });
      setCr(EMPTY_CR);
      setShowCrForm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit change request');
    } finally { setBusy(false); }
  };

  const decide = async (id: string, decision: 'Approved' | 'Rejected') => {
    const reason = decision === 'Rejected' ? (window.prompt('Reason for rejection?') || '') : '';
    if (decision === 'Rejected' && !reason.trim()) return;
    setBusy(true);
    setError('');
    try {
      await apiJson('/api/projects/change-request', { method: 'POST', body: JSON.stringify({ action: 'decide', id, decision, reason }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to decide');
    } finally { setBusy(false); }
  };

  return (
    <div style={{ marginTop: 12, borderTop: '1px dashed var(--border)', paddingTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 8 }}>Performance &amp; Benefits</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>Progress</span><span style={{ fontWeight: 700 }}>{perf.progress}%</span></div>
          {bar(perf.progress, perf.progress >= 100 ? '#1F6E43' : '#005172')}
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>Budget used</span>
            <span style={{ fontWeight: 700, color: perf.isOverBudget ? '#C4332A' : '#1F6E43' }}>{num(perf.budget.actual)} / {num(perf.budget.budget)}</span>
          </div>
          {bar(perf.budget.budget > 0 ? (perf.budget.actual / perf.budget.budget) * 100 : 0, perf.isOverBudget ? '#C4332A' : '#A85622')}
        </div>
        <div style={{ fontSize: 12 }}>
          Schedule: <strong>{perf.schedule.actualPct}%</strong> vs planned {perf.schedule.plannedPct}%
          <span style={{ color: perf.isDelayed ? '#C4332A' : '#1F6E43', marginLeft: 4 }}>({perf.schedule.variancePct >= 0 ? '+' : ''}{perf.schedule.variancePct}%)</span>
        </div>
        <div style={{ fontSize: 12 }}>
          KPI achievement: <strong>{perf.kpiPct}%</strong>{perf.openTasks > 0 ? ` · ${perf.openTasks} open task(s)` : ''}
        </div>
      </div>

      {perf.kpis.length > 0 && (
        <table style={{ width: '100%', fontSize: 12, marginTop: 8, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: 'var(--fac-text-sub)' }}><th>KPI</th><th>Target</th><th>Actual</th><th>%</th></tr></thead>
          <tbody>
            {perf.kpis.map(k => (
              <tr key={k.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td>{k.name}</td><td>{num(k.target)} {k.unit}</td><td>{num(k.actual)} {k.unit}</td>
                <td>{k.target > 0 ? Math.min(100, Math.round((k.actual / k.target) * 100)) : (k.actual > 0 ? 100 : 0)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#8B6652' }}>Change Requests ({changes.length})</span>
        {locked && (
          <button type="button" className="btn-sm" disabled={busy} onClick={() => setShowCrForm(v => !v)} style={{ background: '#8B6652', color: '#fff' }}>
            {showCrForm ? 'Close' : 'New Change Request'}
          </button>
        )}
        {!locked && <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Baseline not locked yet</span>}
      </div>

      {error && <div style={{ fontSize: 12, color: 'var(--fac-danger)', marginTop: 6 }}>{error}</div>}

      {showCrForm && (
        <div style={{ marginTop: 8, border: '1px solid var(--border)', borderRadius: 10, padding: 10 }}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Type</label>
              <select className="form-select" value={cr.type} onChange={e => setCr(f => ({ ...f, type: e.target.value }))}>
                {['Scope', 'Schedule', 'Budget', 'Milestone', 'KPI'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Title *</label>
              <input className="form-input" value={cr.title} onChange={e => setCr(f => ({ ...f, title: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea className="form-input" rows={2} value={cr.description} onChange={e => setCr(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Scope Impact</label><input className="form-input" value={cr.impactScope} onChange={e => setCr(f => ({ ...f, impactScope: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Schedule Impact</label><input className="form-input" value={cr.impactSchedule} onChange={e => setCr(f => ({ ...f, impactSchedule: e.target.value }))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Budget Impact</label><input className="form-input" value={cr.impactBudget} onChange={e => setCr(f => ({ ...f, impactBudget: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Risk Impact</label><input className="form-input" value={cr.impactRisk} onChange={e => setCr(f => ({ ...f, impactRisk: e.target.value }))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Proposed Start</label><input type="date" className="form-input" value={cr.proposedStartDate} onChange={e => setCr(f => ({ ...f, proposedStartDate: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Proposed End</label><input type="date" className="form-input" value={cr.proposedEndDate} onChange={e => setCr(f => ({ ...f, proposedEndDate: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Proposed Budget</label><input type="number" className="form-input" value={cr.proposedBudget} onChange={e => setCr(f => ({ ...f, proposedBudget: e.target.value }))} /></div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={() => setShowCrForm(false)}>Cancel</button>
            <button type="button" className="btn-submit" disabled={busy || !cr.title.trim()} onClick={() => void submitCr()}>Submit</button>
          </div>
        </div>
      )}

      {changes.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {changes.map((c: ProjectChangeRequest) => (
            <li key={c.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <strong>#{c.id.slice(-4)}</strong> {c.type}: {c.title} — <em>{c.status}</em>
              {c.decisionReason ? ` (${c.decisionReason})` : ''}
              {c.status === 'Pending' && canDecide && (
                <span style={{ marginLeft: 6 }}>
                  <button type="button" className="btn-sm" disabled={busy} onClick={() => void decide(c.id, 'Approved')}>Approve</button>
                  <button type="button" className="btn-sm" disabled={busy} onClick={() => void decide(c.id, 'Rejected')}>Reject</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
