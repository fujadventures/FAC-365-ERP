'use client';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { DEFAULT_WORKFLOW, normalizeConfig, PROJECT_ROLE_LABELS } from '@/lib/project-workflow';
import type { ProjectRole, ProjectWorkflowConfig, ProjectWorkflowStage, StageCondition } from '@/types';

const APPROVER_ROLES: ProjectRole[] = [
  'dept-manager', 'finance-reviewer', 'strategic-reviewer', 'final-approver', 'project-admin',
];
const CONDITIONS: { id: StageCondition; label: string }[] = [
  { id: 'always', label: 'Always required' },
  { id: 'ifFinance', label: 'When budget over threshold / Finance dept' },
  { id: 'ifStrategic', label: 'Strategic projects only' },
  { id: 'ifBudgetOverThreshold', label: 'When budget over threshold' },
];

const card: React.CSSProperties = {
  background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 4,
  boxShadow: 'var(--sh)', padding: 14,
};

/**
 * Administrator editor for the project approval workflow. The stages are stored
 * as JSON in erp_settings (projectWorkflowConfig) and read by the server guard.
 */
export default function ProjectWorkflowConfig() {
  const [config, setConfig] = useState<ProjectWorkflowConfig>(() => normalizeConfig(DEFAULT_WORKFLOW));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiJson<{ ok: boolean; config: ProjectWorkflowConfig }>('/api/projects/workflow-config');
        if (!cancelled) setConfig(normalizeConfig(res.config));
      } catch {
        if (!cancelled) setError('Could not load workflow configuration.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const update = (i: number, patch: Partial<ProjectWorkflowStage>) =>
    setConfig(c => ({ ...c, stages: c.stages.map((s, idx) => idx === i ? { ...s, ...patch } : s) }));

  const addStage = () => setConfig(c => ({
    ...c,
    stages: [...c.stages, {
      id: `stage-${Date.now().toString(36)}`, name: 'New Approval Stage', order: c.stages.length + 1,
      approverRole: 'dept-manager', condition: 'always',
    }],
  }));

  const removeStage = (i: number) => setConfig(c => ({
    ...c, stages: c.stages.filter((_, idx) => idx !== i).map((s, idx) => ({ ...s, order: idx + 1 })),
  }));

  const move = (i: number, dir: -1 | 1) => setConfig(c => {
    const stages = [...c.stages];
    const j = i + dir;
    if (j < 0 || j >= stages.length) return c;
    [stages[i], stages[j]] = [stages[j], stages[i]];
    return { ...c, stages: stages.map((s, idx) => ({ ...s, order: idx + 1 })) };
  });

  const save = async () => {
    setSaving(true); setMsg(''); setError('');
    try {
      const res = await apiJson<{ ok: boolean; config: ProjectWorkflowConfig }>('/api/projects/workflow-config', {
        method: 'PUT', body: JSON.stringify({ config }),
      });
      setConfig(normalizeConfig(res.config));
      setMsg('Workflow saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => setConfig(normalizeConfig(DEFAULT_WORKFLOW));

  if (loading) return <div style={{ ...card, ...mutedStyle }}>Loading workflow configuration…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{config.name}</div>
            <div style={mutedStyle}>Define the approval gates every project must pass. Conditions let stages be skipped per project.</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-sm" onClick={addStage}>+ Add Stage</button>
            <button className="btn-sm" onClick={reset}>Reset default</button>
            <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Workflow'}</button>
          </div>
        </div>
        {msg && <div style={{ marginTop: 8, fontSize: 12, color: '#1F6E43' }}>{msg}</div>}
        {error && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--fac-danger)' }}>{error}</div>}
      </div>

      {config.stages.map((s, i) => (
        <div key={s.id} style={{ ...card, display: 'grid', gridTemplateColumns: '28px 1fr 200px 240px auto', gap: 10, alignItems: 'center' }}>
          <div style={{ fontWeight: 700, textAlign: 'center' }}>{i + 1}</div>
          <input className="form-input" value={s.name} onChange={e => update(i, { name: e.target.value })} />
          <select className="form-select" value={s.approverRole} onChange={e => update(i, { approverRole: e.target.value as ProjectWorkflowStage['approverRole'] })}>
            {APPROVER_ROLES.map(r => <option key={r} value={r}>{PROJECT_ROLE_LABELS[r]}</option>)}
          </select>
          <select className="form-select" value={s.condition} onChange={e => update(i, { condition: e.target.value as StageCondition })}>
            {CONDITIONS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn-sm" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
            <button className="btn-sm" onClick={() => move(i, 1)} disabled={i === config.stages.length - 1}>↓</button>
            <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => removeStage(i)}>✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}

const mutedStyle: React.CSSProperties = { color: 'var(--text-muted, #767266)', fontSize: 12 };
