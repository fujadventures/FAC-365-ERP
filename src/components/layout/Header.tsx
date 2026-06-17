'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { NAV_ITEMS } from '@/data/constants';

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

  const nav = NAV_ITEMS.find(n => n.id === activeModule);
  const pendingLPOs = lpoData.filter(l => l.status === 'Manager Approval').length;

  return (
    <div id="header">
      <div className="header-left">
        <button className="btn-icon" onClick={toggleSidebar} title="Toggle sidebar">☰</button>
        {nav && (
          <span className="dept-badge" style={{ background: nav.color }}>
            {nav.icon} {lang === 'ar' ? nav.labelAr : nav.label}
          </span>
        )}
        {loggedIn && activeModule === 'finance' && pettyCashBalance >= 0 && (
          <div
            className="alert-pill"
            onClick={() => setActiveModule('finance')}
            title="Petty Cash"
            style={{ background: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#FFF5F5' : '#F0EED8', borderColor: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#FC8181' : '#9A9640', color: pettyCashBalance < 1000 && pettyCashBalance > 0 ? '#C53030' : '#4B471A' }}
          >
            💵 AED {pettyCashBalance.toLocaleString()}
          </div>
        )}
        {loggedIn && activeModule === 'finance' && pendingLPOs > 0 && (
          <div className="alert-pill" onClick={() => setActiveModule('finance')} title="Pending LPOs">
            📄 {pendingLPOs} LPO{pendingLPOs > 1 ? 's' : ''} pending
          </div>
        )}
      </div>
      <div className="header-right">
        <button className="btn-sm" id="langBtn" onClick={toggleLang}>
          {lang === 'en' ? 'عربي' : 'EN'}
        </button>
        <button className="btn-sm" id="darkBtn" onClick={toggleDark}>
          {darkMode ? '☀️' : '🌙'}
        </button>
        {loggedIn && (
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button className="btn-icon" onClick={() => setNotifOpen(!notifOpen)} style={{ position: 'relative', fontSize: 16 }}>
              🔔{myNotifs.length > 0 && <span style={{ position: 'absolute', top: -2, right: -4, background: '#B83030', color: '#fff', borderRadius: '50%', width: 16, height: 16, fontSize: 9, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{myNotifs.length}</span>}
            </button>
            {notifOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 99998 }} onClick={() => setNotifOpen(false)} />
                <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 8, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,.2)', minWidth: 280, maxHeight: 320, overflowY: 'auto', zIndex: 99999 }}>
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Notifications {myNotifs.length > 0 ? `(${myNotifs.length} new)` : ''}</div>
                  {allMyNotifs.length === 0 ? (
                    <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>No notifications</div>
                  ) : allMyNotifs.map(n => (
                    <div key={n.id} style={{ padding: '8px 14px', cursor: 'pointer', background: n.read ? 'transparent' : 'var(--row-hover)', borderBottom: '1px solid var(--border)', fontSize: 11, color: 'var(--text-main)' }} onClick={() => { markNotifRead(n.id); setActiveModule('requests'); setNotifOpen(false); }}>
                      <div style={{ fontWeight: n.read ? 400 : 700 }}>{n.message}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{n.date}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <button className="btn-primary" onClick={openReqModal} style={{ background: 'linear-gradient(135deg,#0D9488,#005172)' }}>
          📨 New Request
        </button>
        <button className="btn-primary" onClick={openAIModal}>
          🤖 AI Assistant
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
                <div style={{
                  position: 'absolute', right: 0, top: '100%', marginTop: 8,
                  background: 'var(--card)', border: '1px solid var(--card-border)',
                  borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,.2)',
                  minWidth: 200, zIndex: 99999, overflow: 'hidden',
                }}>
                  <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: 12, color: 'var(--text-main)' }}>{currentUser?.name}</strong>
                    <br /><span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{currentUser?.role} — {currentUser?.dept}</span>
                  </div>
                  <div
                    style={{ padding: '10px 16px', fontSize: 12, color: 'var(--text-sub)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
                    onClick={() => { setMenuOpen(false); openProfileModal(); }}
                  >
                    👤 My Profile
                  </div>
                  <div
                    style={{ padding: '10px 16px', fontSize: 12, color: '#B83030', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--border)' }}
                    onClick={() => { setMenuOpen(false); logout(); }}
                  >
                    🚪 Logout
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
