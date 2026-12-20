'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

/** Field-level change history (B4b): who changed which field, from what, to what. */
type Change = { id: number; at: string; actor: string | null; onBehalfOf: string | null; entity: string; recordId: string; op: string; field: string | null; oldValue: string | null; newValue: string | null };

const label = (field: string) => field.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c) => ' ' + c.toLowerCase());
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const empty = <span style={{ color: 'var(--text-sub, #5A5750)' }}>empty</span>;

export function ChangeHistory({ entity, recordId, showRecord = false, filters = false }: { entity?: string; recordId?: string; showRecord?: boolean; filters?: boolean }) {
  const [rows, setRows] = useState<Change[] | null>(null);
  const [err, setErr] = useState('');
  const [fEntity, setFEntity] = useState('');
  const [fActor, setFActor] = useState('');
  const [fId, setFId] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 100;

  const load = useCallback(() => {
    const p = new URLSearchParams();
    const e = entity || fEntity, id = recordId || fId;
    if (e) p.set('entity', e);
    if (id) p.set('id', id);
    if (fActor) p.set('actor', fActor);
    p.set('limit', String(limit)); p.set('offset', String(offset));
    apiFetch('/api/audit/changes?' + p.toString()).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || `Error ${r.status}`); setRows([]); return; }
      setErr(''); setRows(d.changes || []);
    }).catch(() => { setErr('Could not load the change history.'); setRows([]); });
  }, [entity, recordId, fEntity, fId, fActor, offset]);
  useEffect(load, [load]);

  const th: React.CSSProperties = { textAlign: 'start', fontSize: 12, fontWeight: 600, padding: '8px 10px', background: '#F7F6F2', borderBottom: '1px solid #E6E2D6' };
  const td: React.CSSProperties = { fontSize: 13, padding: '8px 10px', borderBottom: '1px solid #E6E2D6', verticalAlign: 'top', overflowWrap: 'anywhere' };

  return (
    <div data-testid="change-history">
      {filters ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input className="form-input pa-filter" placeholder="Record type (e.g. requests, leave_requests)" aria-label="Record type" value={fEntity} onChange={e => { setFEntity(e.target.value.trim()); setOffset(0); }} />
          <input className="form-input pa-filter" placeholder="Record number" aria-label="Record number" value={fId} onChange={e => { setFId(e.target.value.trim()); setOffset(0); }} />
          <input className="form-input pa-filter" placeholder="Person (username)" aria-label="Person" value={fActor} onChange={e => { setFActor(e.target.value.trim()); setOffset(0); }} />
        </div>
      ) : null}
      {err ? <div role="alert" style={{ color: '#8A2318', fontSize: 13, marginBottom: 8 }}>{err}</div> : null}
      {rows === null ? <div style={{ fontSize: 13 }}>Loading…</div> : rows.length === 0 && !err ? (
        <div style={{ fontSize: 13, color: 'var(--text-sub, #5A5750)' }}>No changes recorded yet. Changes are recorded from 16 Dec 2026.</div>
      ) : rows.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: showRecord ? 760 : 520 }}>
            <thead><tr>
              <th style={th}>When</th><th style={th}>Who</th>{showRecord ? <th style={th}>Record</th> : null}<th style={th}>Field</th><th style={th}>Before</th><th style={th}>After</th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{when(r.at)}</td>
                  <td style={td}>{r.actor}{r.onBehalfOf ? <div style={{ fontSize: 12, color: 'var(--text-sub, #5A5750)' }}>for {r.onBehalfOf}</div> : null}</td>
                  {showRecord ? <td style={td}>{r.entity}<div style={{ fontSize: 12, color: 'var(--text-sub, #5A5750)' }}>{r.recordId}</div></td> : null}
                  <td style={td}>{r.op === 'create' ? 'Created' : r.op === 'delete' ? 'Deleted' : label(r.field || '')}</td>
                  <td style={td}>{r.op === 'update' || r.op === 'delete' ? (r.oldValue ?? empty) : ''}</td>
                  <td style={td}>{r.op === 'update' ? (r.newValue ?? empty) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {filters ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <button className="btn-sm btn-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Newer</button>
          <button className="btn-sm btn-secondary" disabled={(rows?.length || 0) < limit} onClick={() => setOffset(offset + limit)}>Older</button>
        </div>
      ) : null}
    </div>
  );
}
