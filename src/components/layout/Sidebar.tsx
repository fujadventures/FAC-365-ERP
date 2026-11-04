'use client';

import { useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import type { ModuleId, NavItem } from '@/types';
import { apiFetch } from '@/lib/api-client';

interface NavItemProps {
  item: NavItem;
  level: number;
  activeModule: ModuleId;
  setActiveModule: (id: ModuleId) => void;
  allowedIds: string[];
  hiddenIds: string[];
  registryIds: string[] | null;
}

function NavItemComponent({ item, level, activeModule, setActiveModule, allowedIds, hiddenIds, registryIds }: NavItemProps) {
  const isAllowed = allowedIds.includes(item.id) && !hiddenIds.includes(item.id);
  const isRegistryAllowed = !registryIds || registryIds.includes(item.id);
  if (!isAllowed || !isRegistryAllowed) return null;

  // Main sidebar shows only top-level modules. Submenu items render exclusively
  // in the module's own sub-sidebar, so a parent with children behaves like a
  // leaf item and navigates directly. It stays highlighted while any of its
  // children is the active module.
  const childIds = (item.children ?? []).map(c => c.id);
  const isActive = item.id === activeModule || childIds.includes(String(activeModule) as ModuleId);

  // Leaf item
  return (
    <div key={item.id} style={{ marginLeft: level * 12 }}>
      <div
        className={'nav-item ' + (isActive ? 'active' : '') + (level > 0 ? ' nav-item-child' : '')}
        role="button"
        tabIndex={0}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => setActiveModule(item.id as ModuleId)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveModule(item.id as ModuleId); } }}
        style={{ paddingLeft: 12 + level * 12 }}
      >
        <span dangerouslySetInnerHTML={{ __html: item.icon }} />
        <span className="nav-label">{item.label}</span>
      </div>
    </div>
  );
}

// Shortcut doors for features that also have a full home inside a department.
// Only the duplicate door is hidden here; every feature stays reachable inside
// Finance or Administration, and deep links keep working.
const DUPLICATE_MODULE_IDS = new Set([
  'lpo-system',
  'budget-management',
  'official-letters',
  'document-management',
]);

// Hidden only when the user can open the department that contains them, so
// roles without that department keep their own entry point.
const DEPARTMENT_DUPLICATES: Record<string, string> = {
  kpi: 'strategy',
  'work-report': 'administration',
  'my-work-reports': 'administration',
  procurement: 'finance',
  accounting: 'finance',
};

export function Sidebar() {
  const { activeModule, sidebarOpen, currentUser, setActiveModule, toggleSidebar } = useERP();
  const [registryIds, setRegistryIds] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const load = () => {
      apiFetch('/api/modules')
        .then(r => {
          if (r.status === 401 && attempts < 3) {
            attempts += 1;
            if (!cancelled) setTimeout(load, 1200);
            return null;
          }
          return r.ok ? r.json() : null;
        })
        .then(d => { if (!cancelled && d && d.ok && Array.isArray(d.modules)) setRegistryIds(d.modules.map((m: { id: string }) => m.id)); })
        .catch(() => {});
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const hiddenIds = useMemo(() => {
    try { 
      const v = localStorage.getItem('erp_hidden_modules'); 
      const hidden = v ? (JSON.parse(v) as string[]) : []; 
      return hidden;
    } catch { return []; }
  }, [currentUser]);

  const allowedIds = useMemo(() => {
    if (!currentUser) return [];
    const base = getAllowedModules(currentUser.dept, currentUser.role);
    if (currentUser.role === 'Super Admin' || currentUser.role === 'admin' || currentUser.role === 'Manager') {
      const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.flatMap(c => [c.id, ...(c.children?.map(gc => gc.id) ?? [])]) ?? [])]);
      return [...new Set([...base, ...allIds])];
    }
    return base;
  }, [currentUser]);

  const navItems = useMemo(() => NAV_ITEMS.filter(item => {
    if (DUPLICATE_MODULE_IDS.has(item.id)) return false;
    const containerId = DEPARTMENT_DUPLICATES[item.id];
    return !containerId || !allowedIds.includes(containerId);
  }), [allowedIds]);

  return (
    <aside className="sidebar" id="sidebar">
      <div className="brand" style={{ justifyContent: 'center', padding: 0, height: 60, position: 'relative', overflow: 'visible' }}>
        <button className="sidebar-toggle" onClick={toggleSidebar} title="Collapse sidebar" aria-label="Collapse sidebar" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }}>
          <svg viewBox="0 0 24 24" fill="none" width="14" height="14"><path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      </div>

      <nav className="nav-scroll">
        {navItems.map(item => (
          <NavItemComponent
            key={item.id}
            item={item}
            level={0}
            activeModule={activeModule}
            setActiveModule={setActiveModule}
            allowedIds={allowedIds}
            hiddenIds={hiddenIds}
            registryIds={registryIds}
          />
        )).filter(Boolean)}
        {navItems.every(item => {
          const isAllowed = allowedIds.includes(item.id);
          const isRegistryAllowed = !registryIds || registryIds.includes(item.id);
          return !isAllowed || !isRegistryAllowed || hiddenIds.includes(item.id);
        }) && (
          <div style={{ padding: '18px 12px', fontSize: 12, opacity: 0.7 }}>No modules available</div>
        )}
      </nav>
    </aside>
  );
}

interface NavItemProps {
  item: NavItem;
  level: number;
  activeModule: ModuleId;
  setActiveModule: (id: ModuleId) => void;
  allowedIds: string[];
  hiddenIds: string[];
  registryIds: string[] | null;
}