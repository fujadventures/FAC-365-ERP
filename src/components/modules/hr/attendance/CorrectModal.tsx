'use client';
import { useState } from 'react';
import type { DayDetail } from '@/lib/attendance';

/**
 * Reason-required correction dialog. Used by Daily and Calendar views.
 * Every save is audited server-side (POST /api/attendance/correct),
 * which refuses corrections without a reason.
 */
export function CorrectModal({ detail, onClose, onSaved }: {
  detail: DayDetail;
  onClose: () => void;
  onSaved: (saved: boolean) => void;
}) {
  const [checkIn, setCheckIn] = useState(detail.checkIn || '');
  const [checkOut, setCheckOut] = useState(detail.checkOut === detail.checkIn ? '' : (detail.checkOut || ''));
  const [status, setStatus] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = (): void => {
    if (!reason.trim()) { setErr('A reason is required.'); return; }
    setBusy(true);
    void (async () => {
      try {
        const { apiFetch } = await import('@/lib/api-client');
        const res = await apiFetch('/api/attendance/correct', {
          method: 'POST',
          body: JSON.stringify({
            empId: detail.empId, date: detail.date, recordId: detail.recordId,
            checkIn, checkOut, status, reason,
          }),
        });
        const out = await res.json();
        if (!res.ok || out.ok === false) {
          setErr(String(out.error || `Save failed (HTTP ${res.status})`));
          setBusy(false);
          return;
        }
        onSaved(true);
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Save failed');
        setBusy(false);
      }
    })();
  };

  return (
    <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, background: 'rgba(19,38,45,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 80 }}>
      <div className="card" style={{ width: 380, maxWidth: '92vw', padding: 16 }}>
        <div className="card-title">Correct attendance — {detail.name} ({detail.empId})</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>{detail.date} · current status: {detail.displayStatus || '—'}</div>
        <div style={{ display: 'grid', gap: 8 }}>
          <label style={{ fontSize: 12 }}>Check-in (HH:mm)
            <input className="form-input" value={checkIn} onChange={e => setCheckIn(e.target.value)} placeholder="e.g. 08:05" style={{ marginTop: 2 }} />
          </label>
          <label style={{ fontSize: 12 }}>Check-out (HH:mm; cross-midnight shifts supported)
            <input className="form-input" value={checkOut} onChange={e => setCheckOut(e.target.value)} placeholder="e.g. 16:30 or 01:30" style={{ marginTop: 2 }} />
          </label>
          <label style={{ fontSize: 12 }}>Status override
            <select className="form-input" value={status} onChange={e => setStatus(e.target.value)} style={{ marginTop: 2 }}>
              <option value="">Recompute from punches</option>
              {['Present', 'Late', 'Half Day', 'Absent'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12 }}>Reason (required, audited)
            <textarea className="form-input" rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Missing checkout punch — employee confirmed 16:25 exit" style={{ marginTop: 2 }} />
          </label>
          {err ? <div style={{ fontSize: 12, color: 'var(--fac-danger)' }}>{err}</div> : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save correction'}</button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
            Stored with user, timestamp, old and new values in the audit trail (module hr.attendance). Summaries recalculate on the next view refresh.
          </div>
        </div>
      </div>
    </div>
  );
}
