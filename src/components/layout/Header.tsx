'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';

export function Header() {
  const { darkMode, lang, currentUser, loggedIn, notifications, markNotifRead, toggleDark, toggleLang, openReqModal, logout, setActiveModule, setFocusRequestId } = useERP();
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter(n => n.user === currentUser?.username && !n.read).length;
  const myNotifs = notifications.filter(n => n.user === currentUser?.username).slice(0, 10);

  return (
    <header className="topbar">
      <div className="search-box">
        <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8"/><path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        <input type="text" placeholder="Search modules, requests, documents..." />
      </div>
      <div className="topbar-spacer"></div>
      <button className="icon-btn" onClick={toggleDark} title="Toggle theme">
        <svg viewBox="0 0 24 24" fill="none">{darkMode ? <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" stroke="currentColor" strokeWidth="1.8"/> : <><circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8L6 18M18 6l1.8-1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></>}</svg>
      </button>
      <div className="lang-select" onClick={toggleLang}>
        <svg viewBox="0 0 24 24" fill="none" width="15" height="15"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6"/><path d="M3 12h18M12 3a14 14 0 010 18 14 14 0 010-18z" stroke="currentColor" strokeWidth="1.6"/></svg>
        {lang === 'en' ? 'English' : 'عربي'}
        <svg viewBox="0 0 24 24" fill="none" width="11" height="11"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2"/></svg>
      </div>
      <div style={{ position: 'relative' }}>
        <button className="icon-btn" title="Notifications" onClick={() => setNotifOpen(p => !p)}>
          <svg viewBox="0 0 24 24" fill="none"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M13.7 21a2 2 0 01-3.4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          {unreadCount > 0 && <span className="notif-dot">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
        {notifOpen && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setNotifOpen(false)} />
            <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, width: 360, maxHeight: 400, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.15)', overflow: 'hidden', display: 'flex', flexDirection: 'column', zIndex: 100 }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Notifications</span>
                {unreadCount > 0 && <span style={{ fontSize: 10, color: 'var(--text-sub)', cursor: 'pointer' }} onClick={() => { notifications.filter(n => n.user === currentUser?.username && !n.read).forEach(n => markNotifRead(n.id)); setNotifOpen(false); }}>Mark all read</span>}
              </div>
              <div style={{ overflow: 'auto', flex: 1 }}>
                {myNotifs.length === 0 ? (
                  <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: 11, color: 'var(--text-sub)' }}>No notifications yet</div>
                ) : myNotifs.map(n => (
                  <div key={n.id} style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', background: n.read ? 'transparent' : 'var(--row-hover)', cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'flex-start' }} onClick={() => { markNotifRead(n.id); if (n.requestId) { if (n.type === 'letters') { setActiveModule('requests' as any); } else { setActiveModule('requests' as any); } setFocusRequestId(n.requestId); } setNotifOpen(false); }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: n.read ? 'transparent' : 'var(--rust)', flexShrink: 0, marginTop: 5 }} />
                    <div style={{ flex: 1, fontSize: 11, lineHeight: 1.4, color: n.read ? 'var(--text-sub)' : 'var(--text-main)' }}>{n.message}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      {loggedIn && (
        <button className="btn-primary" onClick={openReqModal}>
          <svg viewBox="0 0 24 24" fill="none" width="16" height="16"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>
          New Request
        </button>
      )}
      {loggedIn && currentUser && (
        <div className="topbar-profile">
          <div className="topbar-avatar">{currentUser.name?.charAt(0)?.toUpperCase() || 'U'}</div>
          <div>
            <div className="topbar-name">{currentUser.name}</div>
            <div className="topbar-role">{currentUser.role}</div>
          </div>
        </div>
      )}
      {loggedIn && (
        <button className="icon-btn" onClick={logout} title="Logout" style={{ marginLeft: 4 }}>
          <svg viewBox="0 0 24 24" fill="none"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      )}
    </header>
  );
}
