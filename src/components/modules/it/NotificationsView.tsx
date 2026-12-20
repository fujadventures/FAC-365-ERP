/*
 * IT notification centre — server-persisted it_notifications with dedupe
 * (dedupeKey UNIQUE), unread badge source for the module sub-nav.
 */
'use client';
import { apiFetch } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import React, { useMemo, useState } from 'react';
import { useIt, IT_NOTIFICATION_CATEGORIES, usePaged, tdStyle, thStyle, ITBadge as B } from './shared';
import type { ITNotification } from './shared';

export default function NotificationsView(): React.ReactElement {
  const it = useIt();
  const rows = it.notifications;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [readState, setReadState] = useState('');
  const pg = usePaged(14);

  const filtered = useMemo(() => rows.filter(n =>
    (!cat || n.category === cat) &&
    (readState === '' || (readState === 'unread' ? n.read === 0 : n.read === 1)) &&
    (!q || `${n.title} ${n.message}`.toLowerCase().includes(q.toLowerCase()))
  ).slice().sort((a, b) => (b.createdDate || '').localeCompare(a.createdDate || '')), [rows, cat, readState, q]);

  const unread = rows.filter(n => n.read === 0).length;

  const markRead = (n: ITNotification) => {
    it.setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, read: 1 } : x));
    apiFetch('/api/data', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: 'it_notifications', data: { ...n, read: 1 } }),
    }).catch(() => { /* ignore */ });
    it.audit('notification marked read', 'it_notifications', n.id, n.title);
  };

  const markAllRead = () => {
    it.setNotifications(prev => prev.map(x => ({ ...x, read: 1 })));
    rows.filter(n => n.read === 0).forEach(n => {
      apiFetch('/api/data', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ table: 'it_notifications', data: { ...n, read: 1 } }),
      }).catch(() => { /* ignore */ });
    });
    it.audit('all notifications marked read', 'it_notifications', `count=${unread}`, '');
  };

  const openRecord = (n: ITNotification) => {
    markRead(n);
    switch (n.recordType) {
      case 'tickets': navigateTo('/it/tickets?record=' + encodeURIComponent(n.recordRef)); break;
      case 'changes': navigateTo('/it/changes?record=' + encodeURIComponent(it.datasets.changes.rows.find(row => row.changeNo === n.recordRef)?.id || n.recordRef)); break;
      case 'security': it.isSecurityRole ? it.goto('security') : it.goto('dashboard'); break;
      case 'access': it.isSecurityRole ? it.goto('security') : it.goto('dashboard'); break;
      case 'requests': navigateTo('/it/requests?record=' + encodeURIComponent(it.datasets.requests.rows.find(row => row.requestNo === n.recordRef)?.id || n.recordRef)); break;
      default: it.goto('dashboard');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: 180, fontSize: 12, padding: '4px 8px' }} placeholder="Search notifications…" value={q} onChange={e => setQ(e.target.value)} />
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={cat} onChange={e => setCat(e.target.value)}>
            <option value="">All Categories</option>{IT_NOTIFICATION_CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={readState} onChange={e => setReadState(e.target.value)}>
            <option value="">All</option><option value="unread">Unread</option><option value="read">Read</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: unread ? '#A85622' : 'var(--text-sub)' }}>{unread} unread</span>
          <button className="btn-sm" onClick={markAllRead} disabled={unread === 0} style={{ opacity: unread === 0 ? 0.5 : 1 }}>Mark All Read</button>
          <button className="btn-sm" onClick={() => it.exportCsv('it-notifications', filtered, n => ({
            Title: n.title, Category: n.category, Message: n.message, Record: n.recordRef,
            Created: n.createdDate, Read: n.read ? 'yes' : 'no',
          }))}>⇩ Export</button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {filtered.slice(pg.skip, pg.skip + pg.size).map(n => (
          <div key={n.id} style={{
            padding: '8px 12px', borderRadius: 10, border: `1px solid ${n.read ? 'var(--border)' : '#B4DFF9'}`,
            background: n.read ? 'transparent' : '#EDF7FE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {!n.read && <span style={{ width: 7, height: 7, borderRadius: 6, background: '#2779A2', display: 'inline-block', flexShrink: 0 }} />}
                <strong style={{ fontSize: 12 }}>{n.title}</strong>
                <B s={n.category} color="badge-gray" />
                {n.priority === 'Critical' && <span className="badge badge-red" style={{ fontSize: 12 }}>critical</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.message}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{n.createdDate}{n.recordRef ? ` · ${n.recordType} ${n.recordRef}` : ''}</div>
            </div>
            <div style={{ flexShrink: 0, display: 'flex', gap: 4 }}>
              {!n.read && <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => markRead(n)}>✓ Read</button>}
              {n.recordRef && <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => openRecord(n)}>Open →</button>}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>
            No notifications. Assignments, SLA warnings, approvals and security updates land here automatically as they happen.
          </div>
        )}
      </div>

      {filtered.length > pg.size && (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', padding: '10px 0' }}>
          <button className="btn-sm" disabled={pg.page === 0} style={{ opacity: pg.page === 0 ? 0.4 : 1 }} onClick={() => pg.setPage(pg.page - 1)}>‹ Prev</button>
          <span style={{ fontSize: 12, alignSelf: 'center', color: 'var(--text-sub)' }}>Page {pg.page + 1} / {Math.ceil(filtered.length / pg.size)}</span>
          <button className="btn-sm" disabled={pg.skip + pg.size >= filtered.length} style={{ opacity: pg.skip + pg.size >= filtered.length ? 0.4 : 1 }} onClick={() => pg.setPage(pg.page + 1)}>Next ›</button>
        </div>
      )}
    </div>
  );
}
