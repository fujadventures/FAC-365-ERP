'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { findNavItem } from '@/data/constants';

export function Header() {
  const {
    activeModule, darkMode, lang, currentUser, loggedIn,
    pettyCashBalance, lpoData, notifications, markNotifRead, setActiveModule,
    toggleDark, toggleLang, toggleSidebar, openAIModal, openReqModal, openProfileModal,
    logout,
  } = useERP();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const myNotifs = notifications.filter(n => n.user === currentUser?.username && !n.read);
  const allMyNotifs = notifications.filter(n => n.user === currentUser?.username).slice(0, 10);

  const nav = findNavItem(activeModule);
  const pendingLPOs = lpoData.filter(l => l.status === 'Manager Approval').length;

  return (
    <div id="header">
      <div className="header-left">
        <button className="btn-icon" onClick={toggleSidebar} title="Toggle sidebar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
        {nav && (
          <span className="dept-badge" style={{ background: nav.color }}>
            {lang === 'ar' ? nav.labelAr : nav.label}
          </span>
        )}
        {loggedIn && activeModule === 'finance' && pettyCashBalance >= 0 && (
          <div
            className="alert-pill"
            onClick={() => setActiveModule('finance')}
            title="Petty Cash"
            style={{ background: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#FFF5F5' : '#F0EED8', borderColor: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#FC8181' : '#9A9640', color: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#C53030' : '#4B471A' }}
          >
            AED {pettyCashBalance.toLocaleString()}
          </div>
        )}
        {loggedIn && activeModule === 'finance' && pendingLPOs > 0 && (
          <div className="alert-pill" onClick={() => setActiveModule('finance')} title="Pending LPOs">
            {pendingLPOs} LPO{pendingLPOs > 1 ? 's' : ''} pending
          </div>
        )}
      </div>
      <div className="header-center">
        <div className="search-bar">
          <span className="search-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </span>
          <input type="text" placeholder="Search modules, requests, documents..." />
        </div>
      </div>
      <div className="header-right">
        <button className="btn-sm" id="langBtn" onClick={toggleLang}>
          {lang === 'en' ? 'عربي' : 'EN'}
        </button>
        <button className="btn-sm" id="darkBtn" onClick={toggleDark}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{darkMode ? <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/> : <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>}</svg>
        </button>
        {loggedIn && (
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button className="btn-icon" onClick={() => setNotifOpen(!notifOpen)} style={{ position: 'relative' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              {myNotifs.length > 0 && <span className="notif-badge">{myNotifs.length}</span>}
            </button>
            {notifOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 99998 }} onClick={() => setNotifOpen(false)} />
                <div className="card" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 8, padding: 0, minWidth: 280, maxHeight: 320, overflowY: 'auto', zIndex: 99999, boxShadow: '0 8px 32px rgba(0,0,0,.2)' }}>
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Notifications {myNotifs.length > 0 ? `(${myNotifs.length} new)` : ''}</div>
                  {allMyNotifs.length === 0 ? (
                    <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>No notifications</div>
                  ) : allMyNotifs.map((n, i) => (
                    <div key={`${n.id}-${i}`} style={{ padding: '8px 14px', cursor: 'pointer', background: n.read ? 'transparent' : 'var(--row-hover)', borderBottom: '1px solid var(--border)', fontSize: 11, color: 'var(--text-main)' }} onClick={() => { markNotifRead(n.id); setActiveModule('requests'); setNotifOpen(false); }}>
                      <div style={{ fontWeight: n.read ? 400 : 700 }}>{n.message}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{n.date}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <button className="btn-primary" onClick={openReqModal}>
          New Request
        </button>
        <button className="btn-primary-alt" onClick={openAIModal}>
          AI Assistant
        </button>
        {loggedIn ? (
          <div className="user-dropdown" style={{ position: 'relative' }}>
            <div
              className="avatar"
              style={{ cursor: 'pointer', width: 34, height: 34, fontSize: 12 }}
              onClick={() => setMenuOpen(!menuOpen)}
              title={currentUser ? `${currentUser.name} – ${currentUser.role}` : ''}
            >
              {currentUser?.avatar || '?'}
            </div>
            {menuOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 99998 }} onClick={() => setMenuOpen(false)} />
                <div className="card" style={{
                  position: 'absolute', right: 0, top: '100%', marginTop: 8,
                  padding: 0, minWidth: 200, zIndex: 99999, overflow: 'hidden',
                }}>
                  <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: 12, color: 'var(--text-main)' }}>{currentUser?.name}</strong>
                    <br /><span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{currentUser?.role} — {currentUser?.dept}</span>
                  </div>
                  <div
                    style={{ padding: '10px 16px', fontSize: 12, color: 'var(--text-sub)', cursor: 'pointer' }}
                    onClick={() => { setMenuOpen(false); openProfileModal(); }}
                  >
                    My Profile
                  </div>
                  <div
                    style={{ padding: '10px 16px', fontSize: 12, color: '#B83030', cursor: 'pointer', borderTop: '1px solid var(--border)' }}
                    onClick={() => { setMenuOpen(false); logout(); }}
                  >
                    Logout
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <button className="btn-primary" onClick={() => setActiveModule('dashboard')}>
            Sign In
          </button>
        )}
      </div>
    </div>
  );
}
