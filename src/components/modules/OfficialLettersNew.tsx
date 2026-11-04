'use client';

import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { INITIAL_LETTERS } from '@/data/administration';
import type { AdvancedLetter } from '@/types';

const LS_KEY = 'fac_letters_v1';
const SEQ_KEY = 'fac_letters_seq';

const loadLS = (k: string, fb: any): any => {
  if (typeof window === 'undefined') return fb;
  try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : fb; } catch { return fb; }
};
const saveLS = (k: string, d: any) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch {} };

const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

const statusBadge = (s: string) => ({
  Draft: 'ol-badge ol-sn', 'Pending Manager Approval': 'ol-pd', Approved: 'ol-ok',
  Sent: 'ol-pd', Archived: 'ol-lo', Rejected: 'ol-hi', 'Returned for Correction': 'ol-pd',
  New: 'ol-sn', Completed: 'ol-ok',
}[s] || 'ol-sn');

const statusText = (s: string) => ({
  Draft: 'Draft', 'Pending Manager Approval': 'Pending Approval', Approved: 'Approved',
  Sent: 'Sent', Archived: 'Archived', Rejected: 'Rejected', 'Returned for Correction': 'Returned for Correction',
  New: 'New', Completed: 'Completed',
}[s] || s);

const priorityLabel = (p: string) => ({
  Low: 'Low', Medium: 'Medium', High: 'High', Urgent: 'Urgent',
}[p] || 'Medium');

const priorityStyle = (p: string) => ({ Low: 'ol-lo', Medium: 'ol-sn', High: 'ol-pd', Urgent: 'ol-hi' }[p] || 'ol-sn');

export default function OfficialLettersNew() {
  const ctx = useERP();
  const { currentUser, addNotification } = ctx;

  const [letters, setLetters] = useState<AdvancedLetter[]>(() => {
    const v = localStorage.getItem('adv_letters_v');
    if (v !== '1') { localStorage.removeItem('adv_letters'); localStorage.setItem('adv_letters_v', '1'); }
    return loadLS(LS_KEY, INITIAL_LETTERS.map(l => ({ ...l, body: '', signatures: [], auditTrail: [], tags: l.direction === 'Outgoing' ? ['FAC', 'OUTGOING'] : ['FAC'], cc: [], bcc: [], qrData: '' } as AdvancedLetter)));
  });
  const [view, setView] = useState<'table' | 'create' | 'view' | 'edit'>('table');
  const [filter, setFilter] = useState({ q: '', status: '', priority: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [seq, setSeq] = useState(() => loadLS(SEQ_KEY, 100));

  const filtered = useMemo(() => {
    return letters.filter(l => {
      if (filter.q && !l.subject.toLowerCase().includes(filter.q.toLowerCase()) && !l.letterNo.toLowerCase().includes(filter.q.toLowerCase())) return false;
      if (filter.status && l.status !== filter.status) return false;
      if (filter.priority && l.priority !== filter.priority) return false;
      if (filter.dateFrom && l.date < filter.dateFrom) return false;
      if (filter.dateTo && l.date > filter.dateTo) return false;
      return true;
    });
  }, [letters, filter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const pageLetters = filtered.slice((page - 1) * 10, page * 10);

  const stats = {
    total: letters.length,
    approved: letters.filter(l => l.status === 'Approved').length,
    pending: letters.filter(l => l.status === 'Draft' || l.status === 'Pending Manager Approval').length,
    highPriority: letters.filter(l => l.priority === 'High' || l.priority === 'Urgent').length,
  };

  const handleCreate = (l: AdvancedLetter) => {
    const newLetter: AdvancedLetter = {
      ...l,
      id: `LTR-${uid()}`,
      letterNo: `OUT/${String(seq).padStart(3, '0')}/2026`,
      status: 'Draft' as const,
      createdBy: currentUser?.name || 'Admin',
      auditTrail: [{ action: 'Created', actor: currentUser?.name || 'Admin', date: now(), details: 'Letter created' } as any],
    };
    setLetters(prev => {
      const next = [newLetter, ...prev];
      saveLS(LS_KEY, next);
      return next;
    });
    addNotification({ message: `Letter ${l.letterNo} created`, user: l.createdBy, read: false, date: now(), type: 'letters', requestId: l.id });
    setView('table');
    setSeq(seq + 1);
  };

  const deleteLetter = (id: string) => {
    setLetters(prev => {
      const next = prev.filter(l => l.id !== id);
      saveLS(LS_KEY, next);
      return next;
    });
  };

  return (
    <div className="fac-ol-root">
      <div className="fac-ol-hd">
        <div className="fac-ol-hd-top">
          <div>
            <h1>Official Letters</h1>
            <p>Official correspondence issued by Fujairah Adventures Centre</p>
          </div>
          <div className="fac-ol-hd__tot">
            <span className="t"><b className="num">{stats.total}</b> total</span>
            <span className="t"><b className="num">{stats.approved}</b> approved</span>
            <span className="t"><b className="num">{stats.pending}</b> pending / draft</span>
            <span className="t"><b className="num">{stats.highPriority}</b> high priority</span>
          </div>
        </div>
        <div className="fac-ol-tabs">
          <div className="fac-ol-tab on">Compose</div>
          <div className="fac-ol-tab">FAC Official Letter</div>
          <div className="fac-ol-tab">Approved</div>
          <div className="fac-ol-tab on">Outgoing Letters</div>
          <div className="fac-ol-tab">Incoming <span className="cnt num">16</span></div>
          <div className="fac-ol-tab">Manager</div>
          <div className="fac-ol-tab">Dashboard</div>
          <div className="fac-ol-tab">Register</div>
          <div className="fac-ol-tab">History</div>
          <div className="fac-ol-tab">Templates</div>
          <div className="fac-ol-tab">Archive</div>
          <div className="fac-ol-tab">Search</div>
        </div>
      </div>

      <div className="fac-ol-body">
        <div className="fac-ol-bar">
          <div className="fac-ol-seg">
            <div className="on">Outgoing <span className="num">0</span></div>
            <div className="on">All <span className="num">30</span></div>
          </div>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#6E6850' }}>Showing <b style={{ color: 'var(--fac-text)' }}>{pageLetters.length}</b> of <b style={{ color: 'var(--fac-text)' }}>{filtered.length}</b> letters</span>
          <button className="fac-ol-btn-pri">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Create Official Letter
          </button>
        </div>

        <div className="fac-ol-search-card">
          <div className="fac-ol-srow">
            <div className="fld">
              <label>Search</label>
              <div className="inp"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>Letter no, subject, sender, recipient, keywords…</div>
            </div>
            <div className="fld"><label>Letter type</label><div className="inp"><b>All</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg></div></div>
            <div className="fld"><label>Date range</label><div className="inp"><b>Any date</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg></div></div>
            <div className="fld"><label>Status</label><div className="inp"><b>All statuses</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg></div></div>
            <div className="more"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46"/></svg>More filters</div>
          </div>
          <div className="fac-ol-meta">
            <span className="show">Showing <b className="num">{pageLetters.length}</b> of <b className="num">{filtered.length}</b> letters</span>
            <span className="rows">Rows <span className="sel num">25<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg></span></span>
            <span className="more exp xls"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Excel</span>
            <span className="more exp pdf"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>PDF</span>
          </div>
        </div>

        <div className="fac-ol-stats">
          <div className="stat c-ocean"><div className="lab">Total</div><div className="val num">{stats.total}</div></div>
          <div className="stat c-green"><div className="lab">Approved</div><div className="val num"><b>{stats.approved}</b></div></div>
          <div className="stat c-sunset"><div className="lab">Pending / Draft</div><div className="val num"><b>{stats.pending}</b></div></div>
          <div className="stat c-ink"><div className="lab">High priority</div><div className="val num"><b>{stats.highPriority}</b></div></div>
        </div>

        <div className="fac-ol-table-wrap">
          <table className="letters">
            <thead><tr>
              <th style={{ width: 36 }}>#</th>
              <th>Subject</th>
              <th style={{ width: 56 }}>Attach.</th>
              <th>Party</th>
              <th>Reference No.</th>
              <th>Date</th>
              <th>Priority</th>
              <th>Status</th>
              <th style={{ width: 130 }}>Actions</th>
            </tr></thead>
            <tbody>
              {pageLetters.map((l, i) => (
                <tr key={l.id}>
                  <td className="num">{page * 10 - 10 + i + 1}</td>
                  <td>
                    <div className="subj ar" dir="rtl" style={{ textAlign: 'left' }}>{l.subject}<small>{l.description || ''}</small></div>
                  </td>
                  <td>{l.attachments?.length ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A8574" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 1 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> : '—'}</td>
                  <td className="ar" dir="rtl" style={{ textAlign: 'left' }}>{l.recipient || '—'}</td>
                  <td className="ref num">{l.letterNo}</td><td className="num">{l.date}</td>
                  <td><span className={`pill ${priorityStyle(l.priority)}`}><span className="dot"></span>{priorityLabel(l.priority)}</span></td>
                  <td><span className={`pill ${statusBadge(l.status)}`}><span className="dot"></span>{statusText(l.status)}</span></td>
                  <td><div className="acts">
                    <span className="icobtn" title="View"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></span>
                    <span className="icobtn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>
                    <span className="icobtn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></span>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="fac-ol-pgr">
            <span className="pg"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="15 18 9 12 15 6"/></svg></span>
            {Array.from({ length: pageCount }, (_, i) => i + 1).map(p => (
              <span key={p} className={`pg ${page === p ? 'on' : ''} num`}>{p}</span>
            ))}
            <span className="pg"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg></span>
          </div>
        </div>
      </div>
    </div>
  );
}
