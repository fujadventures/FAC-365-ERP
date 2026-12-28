'use client';

import { navigateTo } from '@/lib/erp-routes';
import { useEffect, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { getM365Config, saveM365Config, signInToMicrosoft365, signOutFromMicrosoft365, getSavedAccount, isM365Configured } from '@/lib/microsoft365';
import GlobalSearch from '@/components/ui/GlobalSearch';
import { Button, IconButton } from '@/components/ui/FAC360Buttons';

export function Header() {
  const { darkMode, lang, currentUser, loggedIn, notifications, markNotifRead, toggleDark, toggleLang, logout, setActiveModule, setFocusRequestId } = useERP();
  const [notifOpen, setNotifOpen] = useState(false);
  // The sidebar's Alerts tile opens this same notification list.
  useEffect(() => {
    const open = () => setNotifOpen(true);
    window.addEventListener('erp:open-notifications', open);
    return () => window.removeEventListener('erp:open-notifications', open);
  }, []);
  const [m365Modal, setM365Modal] = useState(false);
  const [m365Cfg, setM365Cfg] = useState(() => getM365Config());
  const [m365Status, setM365Status] = useState<'idle'|'signing'|'signed'|'error'>('idle');
  const m365Account = getSavedAccount();
  const unreadCount = notifications.filter(n => n.user === currentUser?.username && !n.read).length;
  const myNotifs = notifications.filter(n => n.user === currentUser?.username).slice(0, 10);

  return (
    <header className="topbar">
      <GlobalSearch />
      <div className="topbar-spacer"></div>
      <IconButton icon={<svg viewBox="0 0 24 24" fill="none">{darkMode ? <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" stroke="currentColor" strokeWidth="1.8"/> : <><circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8L6 18M18 6l1.8-1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></>}</svg>} label="Toggle theme" onClick={toggleDark} />
      <button type="button" className="lang-select" onClick={toggleLang} aria-label={`Switch language to ${lang === 'en' ? 'Arabic' : 'English'}`}>
        <svg viewBox="0 0 24 24" fill="none" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6"/><path d="M3 12h18M12 3a14 14 0 010 18 14 14 0 010-18z" stroke="currentColor" strokeWidth="1.6"/></svg>
        {lang === 'en' ? 'English' : 'عربي'}
        <svg viewBox="0 0 24 24" fill="none" width="11" height="11" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2"/></svg>
      </button>
      <button type="button" className="icon-btn" aria-label="Microsoft 365 Settings" title="Microsoft 365 Settings" aria-haspopup="dialog" onClick={() => { setM365Cfg(getM365Config()); setM365Modal(true); }} style={{ position: 'relative' }}>
        <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true"><path d="M12 15a3 3 0 100-6 3 3 0 000 6z" stroke="currentColor" strokeWidth="1.8"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="currentColor" strokeWidth="1.8"/></svg>
        {isM365Configured() && <span style={{ position: 'absolute', top: 2, right: 2, width: 8, height: 8, borderRadius: '50%', background: '#126B93' }} aria-hidden="true" />}
      </button>
      <div style={{ position: 'relative' }}>
        <button type="button" className="icon-btn" aria-label={'Notifications' + (unreadCount ? ` (${unreadCount > 99 ? '99+' : unreadCount} unread)` : '')} aria-expanded={notifOpen} title="Notifications" onClick={() => setNotifOpen(p => !p)}>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M13.7 21a2 2 0 01-3.4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          {unreadCount > 0 && <span className="notif-dot" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
        {notifOpen && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setNotifOpen(false)} />
            <div className="notif-panel" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, width: 360, maxHeight: 400, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: '0 8px 32px rgba(0,0,0,0.15)', overflow: 'hidden', display: 'flex', flexDirection: 'column', zIndex: 100 }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Notifications</span>
                {unreadCount > 0 && <span style={{ fontSize: 12, color: 'var(--text-sub)', cursor: 'pointer' }} onClick={() => { notifications.filter(n => n.user === currentUser?.username && !n.read).forEach(n => markNotifRead(n.id)); setNotifOpen(false); }}>Mark all read</span>}
              </div>
              <div style={{ overflow: 'auto', flex: 1 }}>
                {myNotifs.length === 0 ? (
                  <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: 12, color: 'var(--text-sub)' }}>No notifications yet</div>
                ) : myNotifs.map(n => (
                  <div key={n.id} style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', background: n.read ? 'transparent' : 'var(--row-hover)', cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'flex-start' }} onClick={() => { markNotifRead(n.id); if ((n as { module?: string }).module === 'my-job') setActiveModule('my-job' as any); if (n.requestId) { if (n.type === 'letters') { setActiveModule('requests' as any); } else { setActiveModule('requests' as any); } setFocusRequestId(n.requestId); } else if (/^\/(?!\/)/.test(n.link || '')) navigateTo(n.link!); setNotifOpen(false); }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: n.read ? 'transparent' : 'var(--rust)', flexShrink: 0, marginTop: 5 }} />
                    <div style={{ flex: 1, fontSize: 12, lineHeight: 1.4, color: n.read ? 'var(--text-sub)' : 'var(--text-main)' }}>{lang === 'ar' && n.messageAr || n.message}</div>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => { setNotifOpen(false); navigateTo('/notifications'); }} style={{ flexShrink: 0, padding: '12px 16px', border: 0, borderRadius: 0, borderTop: '1px solid var(--border)', background: 'transparent', color: 'var(--text-main)', font: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>All announcements and alerts</button>
            </div>
          </>
        )}
      </div>
      {loggedIn && (
        <Button variant="primary" icon={<svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>} onClick={() => navigateTo('/requests?new=1')}>
          <span className="topbar-word">New Request</span>
        </Button>
      )}
      {loggedIn && currentUser && (
        <div className="topbar-profile">
          <div className="topbar-avatar">{currentUser.name?.charAt(0)?.toUpperCase() || 'U'}</div>
          <div>
            <div className="topbar-name">{currentUser.name}</div>
            {currentUser.role && currentUser.role !== currentUser.name && <div className="topbar-role">{currentUser.role}</div>}
          </div>
        </div>
      )}
      {loggedIn && (
        <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out" style={{ marginInlineStart: 4 }}>
          <svg viewBox="0 0 24 24" fill="none"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      )}
      {m365Modal && <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10000, display: 'flex', justifyContent: 'center', alignItems: 'center' }} onClick={() => setM365Modal(false)}>
        <div style={{ background: '#fff', borderRadius: 10, padding: 24, minWidth: 440, maxWidth: 500 }} onClick={e => e.stopPropagation()}>
          <h3 style={{ margin: '0 0 16px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg viewBox="0 0 24 24" fill="none" width="20" height="20"><rect x="2" y="2" width="9" height="9" rx="1.5" fill="#D24237"/><rect x="13" y="2" width="9" height="9" rx="1.5" fill="#2E80A8"/><rect x="2" y="13" width="9" height="9" rx="1.5" fill="#0B688F"/></svg>
            Microsoft 365
          </h3>
          {m365Account && <div style={{ marginBottom: 16, padding: 12, background: '#f0fdf4', borderRadius: 6, fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Signed in as <strong>{m365Account.username}</strong></span>
            <button style={{ fontSize: 12, color: 'var(--fac-danger)', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => { signOutFromMicrosoft365(); setM365Cfg(getM365Config()); setM365Status('idle'); }}>Sign Out</button>
          </div>}
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>Client ID <span style={{ color: '#999' }}>(Azure AD App Registration)</span></label>
            <input style={{ width: '100%', padding: '6px 10px', border: '1px solid #ddd', borderRadius: 6, fontSize: 14 }} value={m365Cfg.clientId} onChange={e => setM365Cfg(prev => ({ ...prev, clientId: e.target.value }))} placeholder="e.g. 12345678-1234-1234-1234-123456789abc" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>Tenant ID <span style={{ color: '#999' }}>(or 'common' for multi-tenant)</span></label>
            <input style={{ width: '100%', padding: '6px 10px', border: '1px solid #ddd', borderRadius: 6, fontSize: 14 }} value={m365Cfg.tenantId} onChange={e => setM365Cfg(prev => ({ ...prev, tenantId: e.target.value }))} placeholder="common" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={m365Cfg.enabled} onChange={e => setM365Cfg(prev => ({ ...prev, enabled: e.target.checked }))} />
              Enable Microsoft 365 Integration
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
            {m365Cfg.enabled && m365Cfg.clientId && !m365Account && (
              <button style={{ fontSize: 12, color: '#126B93', border: '1px solid #126B93', background: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer' }} onClick={async () => { setM365Status('signing'); const acct = await signInToMicrosoft365(); setM365Status(acct ? 'signed' : 'error'); }}>
                {m365Status === 'signing' ? 'Signing in...' : 'Sign in with Microsoft'}
              </button>
            )}
            <button className="btn-cancel" onClick={() => setM365Modal(false)}>Cancel</button>
            <button className="btn-primary" style={{ background: '#126B93', borderColor: '#126B93' }} onClick={() => { saveM365Config(m365Cfg); setM365Modal(false); }}>Save</button>
          </div>
          {m365Status === 'error' && <div style={{ marginTop: 12, fontSize: 12, color: 'var(--fac-danger)' }}>Sign in failed. Check your Client ID and Tenant ID, then try again.</div>}
        </div>
      </div>}
    </header>
  );
}
