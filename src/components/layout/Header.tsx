'use client';

import { useERP } from '@/context/ERPContext';

export function Header() {
  const { darkMode, lang, currentUser, loggedIn, toggleDark, toggleLang, openReqModal, logout } = useERP();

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
      <button className="icon-btn" title="Notifications">
        <svg viewBox="0 0 24 24" fill="none"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M13.7 21a2 2 0 01-3.4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        <span className="notif-dot">3</span>
      </button>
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
