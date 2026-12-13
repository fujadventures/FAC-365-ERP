/*
 * Risk register — 5×5 likelihood/impact matrix, mitigation tracking and review
 * history. Risk score and severity are computed from the matrix position on
 * every save. Persisted to `event_risks`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, nextRef, uid, today, nowStr, daysUntil,
  RISK_CATEGORIES, RISK_LIKELIHOOD, RISK_IMPACT, RISK_STATUSES, riskSeverityColor,
} from './shared';
import type { EventRisk } from './shared';

const LIKELIHOOD_SCORE: Record<string, number> = { Rare: 1, Unlikely: 2, Possible: 3, Likely: 4, 'Almost Certain': 5 };
const IMPACT_SCORE: Record<string, number> = { Insignificant: 1, Minor: 2, Moderate: 3, Major: 4, Severe: 5 };

function severityOf(score: number): string {
  if (score <= 4) return 'Low';
  if (score <= 9) return 'Medium';
  if (score <= 14) return 'High';
  return 'Critical';
}

export default function RiskView() {
  const ctx = useEvents();
  const ds = ctx.datasets.risks;

  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [detail, setDetail] = useState<EventRisk | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(r => !eventFilter || r.eventId === eventFilter)
    .filter(r => !statusFilter || r.status === statusFilter)
    .filter(r => !catFilter || r.category === catFilter)
    .sort((a, b) => (Number(b.riskScore) || 0) - (Number(a.riskScore) || 0)),
  [ds.rows, eventFilter, statusFilter, catFilter]);

  const open = ds.rows.filter(r => r.status === 'Open');
  const critical = ds.rows.filter(r => r.severity === 'Critical' && r.status === 'Open');
  const high = ds.rows.filter(r => r.severity === 'High' && r.status === 'Open');
  const overdue = ds.rows.filter(r => r.status === 'Open' && r.targetDate && r.targetDate < today());

  const matrix = useMemo(() => {
    const grid: number[][] = Array.from({ length: 5 }, () => Array(5).fill(0));
    ds.rows.filter(r => r.status === 'Open').forEach(r => {
      const li = (LIKELIHOOD_SCORE[r.likelihood] || 1) - 1;
      const ii = (IMPACT_SCORE[r.impact] || 1) - 1;
      grid[li][ii] += 1; // row = likelihood, col = impact
    });
    return grid;
  }, [ds.rows]);

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const likelihood = String(data.likelihood || 'Possible');
    const impact = String(data.impact || 'Moderate');
    const score = (LIKELIHOOD_SCORE[likelihood] || 3) * (IMPACT_SCORE[impact] || 3);
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventRisk = {
      ...(base as unknown as EventRisk),
      ...(data as unknown as EventRisk),
      id: isNew ? uid() : String(data.id),
      riskNo: String(base.riskNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'riskNo', 'RSK-')),
      eventId, eventTitle: eventTitle(eventId),
      likelihood, impact, riskScore: score, severity: severityOf(score),
      status: String(data.status || base.status || 'Open'),
      residualRisk: String(data.residualRisk || base.residualRisk || ''),
      owner: String(data.owner || base.owner || ''),
      reviewHistory: Array.isArray(base.reviewHistory) ? base.reviewHistory : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Risk added' : 'Risk updated', 'event_risks', rec.id, `${rec.riskNo} · score ${rec.riskScore}`);
    if (isNew && rec.severity === 'Critical') ctx.notify('Risk', 'Critical risk identified', `${rec.riskNo}: ${rec.description}`, rec.id, 'event_risks', 'Critical');
    ctx.toast(isNew ? 'Risk added.' : 'Risk updated.');
    setEditing(null);
  };

  const changeStatus = (r: EventRisk, status: string) => {
    const entry = `${nowStr()} — ${ctx.currentUser?.name || 'User'}: ${r.status} → ${status}`;
    const patch = { status, reviewHistory: [...(r.reviewHistory || []), entry], updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...r, ...patch });
    ctx.audit(`Risk ${status.toLowerCase()}`, 'event_risks', r.id, entry);
    if (status === 'Mitigated') ctx.notify('Risk', 'Risk mitigated', `${r.riskNo} marked mitigated.`, r.id, 'event_risks');
    ctx.toast(`Risk marked ${status.toLowerCase()}.`);
  };

  const remove = (r: EventRisk) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete risks.'); return; }
    if (!window.confirm(`Delete risk ${r.riskNo}?`)) return;
    ds.setRows(prev => prev.filter(x => x.id !== r.id));
    ctx.audit('Risk deleted', 'event_risks', r.id, r.riskNo);
    setDetail(null);
    ctx.toast('Risk deleted.');
  };

  const cellColor = (li: number, ii: number): string => {
    const sev = severityOf((li + 1) * (ii + 1));
    return riskSeverityColor(sev);
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Risk Register</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>5×5 likelihood / impact assessment with mitigation and review history.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-risks', rows, r => ({
              Ref: r.riskNo, Event: r.eventTitle, Category: r.category, Description: r.description,
              Likelihood: r.likelihood, Impact: r.impact, Score: r.riskScore, Severity: r.severity,
              Owner: r.owner, TargetDate: r.targetDate, Status: r.status, Residual: r.residualRisk,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', category: 'Safety', likelihood: 'Possible', impact: 'Moderate', status: 'Open', owner: ctx.currentUser?.name || '' })}>+ New Risk</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Total risks" value={ds.rows.length} />
        <Kpi label="Open" value={open.length} warn={open.length > 0} />
        <Kpi label="Critical open" value={critical.length} warn={critical.length > 0} onClick={() => { setStatusFilter('Open'); }} />
        <Kpi label="High open" value={high.length} warn={high.length > 0} />
        <Kpi label="Overdue treatment" value={overdue.length} warn={overdue.length > 0} />
        <Kpi label="Mitigated" value={ds.rows.filter(r => r.status === 'Mitigated').length} />
      </div>

      <div className="split-panel" style={{ ['--rail']: '340px', marginBottom: 12 } as React.CSSProperties}>
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Ref</th><th style={thStyle}>Risk</th><th style={thStyle}>Event</th>
                <th style={thStyle}>L × I</th><th style={thStyle}>Score</th><th style={thStyle}>Severity</th>
                <th style={thStyle}>Owner</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
              </tr></thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={9} msg="No risks recorded yet." />}
                {rows.map(r => (
                  <tr key={r.id}>
                    <td style={tdStyle}><strong>{r.riskNo}</strong></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => setDetail(r)}>{r.description}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{r.category}</div></td>
                    <td style={tdStyle}>{r.eventTitle || eventTitle(r.eventId)}</td>
                    <td style={tdStyle}>{r.likelihood} × {r.impact}</td>
                    <td style={tdStyle}><strong style={{ color: riskSeverityColor(r.severity) }}>{r.riskScore}</strong></td>
                    <td style={tdStyle}><EvBadge s={r.severity} color={`badge-${r.severity === 'Critical' || r.severity === 'High' ? 'red' : r.severity === 'Medium' ? 'gold' : 'green'}`} /></td>
                    <td style={tdStyle}>{r.owner || '—'}{r.targetDate ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>by {r.targetDate}</div> : null}</td>
                    <td style={tdStyle}><EvBadge s={r.status} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {r.status === 'Open' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => changeStatus(r, 'Mitigated')}>Mitigate</button>}
                        {r.status !== 'Closed' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => changeStatus(r, 'Closed')}>Close</button>}
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setDetail(r)}>View</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Panel title="5 × 5 risk matrix" action={`${open.length} open`}>
            <div style={{ display: 'grid', gridTemplateColumns: '52px repeat(5, minmax(44px, 1fr))', gap: 3, fontSize: 12, overflowX: 'auto' }}>
              <div />
              {RISK_IMPACT.map(i => <div key={i} style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-sub)' }}>{i.slice(0, 4)}</div>)}
              {[...RISK_LIKELIHOOD].reverse().map((l) => {
                const li = LIKELIHOOD_SCORE[l] - 1;
                return (
                  <React.Fragment key={l}>
                    <div style={{ fontWeight: 700, color: 'var(--text-sub)', display: 'flex', alignItems: 'center' }}>{l}</div>
                    {RISK_IMPACT.map((imp) => {
                      const ii = IMPACT_SCORE[imp] - 1;
                      const n = matrix[li][ii];
                      return (
                        <div key={imp} title={`${l} × ${imp} — score ${(li + 1) * (ii + 1)}`} style={{
                          height: 32, borderRadius: 6, background: cellColor(li, ii), opacity: n > 0 ? 1 : 0.28,
                          color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12,
                        }}>{n > 0 ? n : ''}</div>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>Rows: likelihood · Columns: impact · cells show open risk count.</div>
          </Panel>
          <Panel title="Top open risks">
            {open.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No open risks.</div> : open.slice(0, 6).map(r => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, marginBottom: 4, cursor: 'pointer' }} onClick={() => setDetail(r)}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.riskNo} · {r.description}</span>
                <strong style={{ color: riskSeverityColor(r.severity) }}>{r.riskScore}</strong>
              </div>
            ))}
          </Panel>
        </div>
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 170 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {RISK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 170 }} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
          <option value="">All categories</option>
          {RISK_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} risk(s)</span>
      </Toolbar>

      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 680, width: '94vw' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <strong>{detail.riskNo} · {detail.description}</strong>
              <button className="btn-sm" onClick={() => setDetail(null)}>✕</button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}><EvBadge s={detail.severity} /><EvBadge s={detail.status} /><EvBadge s={detail.category} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
              <div><strong>Event</strong><br />{detail.eventTitle || eventTitle(detail.eventId)}</div>
              <div><strong>Score</strong><br />{detail.riskScore} ({detail.likelihood} × {detail.impact})</div>
              <div><strong>Owner</strong><br />{detail.owner || '—'}</div>
              <div><strong>Target date</strong><br />{detail.targetDate || '—'}{detail.targetDate ? ` (${daysUntil(detail.targetDate)} days)` : ''}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Preventive controls</strong><br />{detail.preventiveControls || '—'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Mitigation actions</strong><br />{detail.mitigationActions || '—'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Residual risk</strong><br />{detail.residualRisk || '—'}</div>
            </div>
            <div style={{ marginTop: 10 }}>
              <strong style={{ fontSize: 12 }}>Review history</strong>
              {(detail.reviewHistory || []).length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No reviews yet.</div> : (
                <ul style={{ fontSize: 12, margin: '4px 0 0 16px', color: 'var(--text-sub)' }}>
                  {detail.reviewHistory.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
              <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => { setEditing(detail as unknown as Record<string, unknown>); setDetail(null); }}>Edit</button>
              {detail.status !== 'Mitigated' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)' }} onClick={() => { changeStatus(detail, 'Mitigated'); setDetail(null); }}>Mark mitigated</button>}
              {detail.status !== 'Accepted' && <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => { changeStatus(detail, 'Accepted'); setDetail(null); }}>Accept</button>}
              {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)' }} onClick={() => remove(detail)}>Delete</button>}
            </div>
          </div>
        </div>
      )}

      {editing && (
        <RecordForm title={editing.id ? 'Edit risk' : 'New risk'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'description', label: 'Risk description', type: 'text', required: true, span: 2 },
          { key: 'category', label: 'Category', type: 'select', options: RISK_CATEGORIES },
          { key: 'owner', label: 'Risk owner', type: 'text' },
          { key: 'likelihood', label: 'Likelihood', type: 'select', options: RISK_LIKELIHOOD },
          { key: 'impact', label: 'Impact', type: 'select', options: RISK_IMPACT },
          { key: 'status', label: 'Status', type: 'select', options: RISK_STATUSES },
          { key: 'targetDate', label: 'Treatment target date', type: 'date' },
          { key: 'preventiveControls', label: 'Preventive controls', type: 'textarea' },
          { key: 'mitigationActions', label: 'Mitigation actions', type: 'textarea' },
          { key: 'residualRisk', label: 'Residual risk', type: 'textarea' },
        ]} initial={editing} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save risk' : 'Add risk'} width={720} />
      )}
    </div>
  );
}
