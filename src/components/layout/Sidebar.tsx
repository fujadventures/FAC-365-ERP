'use client';

import { useERP } from '@/context/ERPContext';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import type { ModuleId } from '@/types';

export function Sidebar() {
  const { activeModule, sidebarOpen, lang, currentUser, loggedIn, setActiveModule, toggleSidebar } = useERP();
  const collapsed = !sidebarOpen;
  const allowedIds = currentUser ? getAllowedModules(currentUser.dept, currentUser.role) : ['dashboard', 'requests'];
  const visibleItems = NAV_ITEMS.filter(item => {
    if (allowedIds.includes(item.id)) return true;
    if (item.children?.some(c => allowedIds.includes(c.id))) return true;
    return false;
  });

  return (
    <div id="sidebar" className={`${collapsed ? 'collapsed' : 'open'}${sidebarOpen ? ' open' : ''}`}>
      <div className="sidebar-logo">
        <img src="/fac-logo.png" alt="FAC" style={{ height: 28, width: 'auto', filter: 'brightness(0) invert(1)' }} />
        {!collapsed && (
          <div id="logoText">
            <div className="logo-text">Fujairah Adventures</div>
            <div className="logo-sub">{currentUser ? currentUser.dept : 'Centre'}</div>
          </div>
        )}
      </div>

      <nav className="sidebar-nav">
        {visibleItems.map(item => (
          <button
            key={item.id}
            className={`nav-btn ${item.id === activeModule ? 'active' : ''}`}
            style={{ '--dept-color': item.color } as React.CSSProperties}
            onClick={() => setActiveModule(item.id as ModuleId)}
            title={collapsed ? item.label : undefined}
          >
            <span className="nav-label">{lang === 'ar' ? item.labelAr : item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-user">
        <div className="avatar">{loggedIn && currentUser ? currentUser.avatar : '?'}</div>
        <div>
          <div className="user-name">{loggedIn && currentUser ? currentUser.name : 'Not Logged In'}</div>
          <div className="user-role">{loggedIn && currentUser ? currentUser.role : '—'}</div>
        </div>
      </div>
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => toggleSidebar()} />}
    </div>
  );
}
