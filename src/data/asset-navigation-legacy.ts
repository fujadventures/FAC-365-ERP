/**
 * The Assets navigation the module shipped with, kept for the Adventure
 * workspace (`/adventure/*`), which still renders the original screens.
 *
 * Phase 2 replaced the department's own sidebar with the approved eleven
 * pages (`asset-navigation.ts`). The Adventure door is not one of them, so it
 * keeps its own views instead of silently losing two screens.
 */
export const LEGACY_ASSET_VIEWS = [
  { id: 'dashboard',   label: 'Dashboard',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'assets',      label: 'All Assets',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5z"/><path d="M10 10 3 6.5"/><path d="M10 10l7-3.5"/><path d="M10 10v7"/></svg>' },
  { id: 'requests',    label: 'Requests',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'adventure',   label: 'Adventure Gear',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M10 2 3 5v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V5l-7-3z"/><path d="m7 10 2 2 4-4"/></svg>' },
  { id: 'adv-equip',   label: 'Adventure Equipment',   icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M14.5 2 8.5 8a4.5 4.5 0 1 0 3 3l6-6a2 2 0 0 0-3-3z"/><path d="M6.5 8.5 7 8"/></svg>' },
  { id: 'inspections', label: 'Inspections',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="2" width="14" height="16" rx="2"/><path d="M7 2v3h6V2"/><path d="m7 10 2 2 4-4"/></svg>' },
  { id: 'history',     label: 'History',               icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 2"/></svg>' },
  { id: 'calendar',    label: 'Calendar',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/></svg>' },
  { id: 'advanced',    label: 'Advanced',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="3"/><path d="M10 1.5v2"/><path d="M10 16.5v2"/><path d="M4.3 4.3l1.4 1.4"/><path d="M14.3 14.3l1.4 1.4"/><path d="M1.5 10h2"/><path d="M16.5 10h2"/><path d="M4.3 15.7l1.4-1.4"/><path d="M14.3 5.7l1.4-1.4"/></svg>' },
  { id: 'my-budget',   label: 'My Budget',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
  { id: 'work-orders', label: 'Work Orders',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>' },
  { id: 'warranties',  label: 'Warranties',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' },
  { id: 'vendors',     label: 'Vendors',               icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M20 7l-8-4-8 4m16 0l-8 4-8-4M3 4v10l8 5 8-5V4l-8 5-8-5z"/></svg>' },
  { id: 'tags',        label: 'Tags',                  icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 3h10a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M9 3v14M11 3v14"/></svg>' },
] as const;

export type LegacyAssetView = (typeof LEGACY_ASSET_VIEWS)[number]['id'];

export function legacyAssetViewHref(view: LegacyAssetView) {
  if (view === 'dashboard') return '/assets';
  return '/assets/' + (view === 'assets' ? 'register' : view);
}

export function legacyAssetViewFromPath(pathname: string, fallback: LegacyAssetView = 'dashboard'): LegacyAssetView {
  const path = pathname.replace(/\/$/, '').replace(/^\/assets\/dashboard$/, '/assets');
  if (path === '/assets') return pathname.startsWith('/assets/dashboard') ? 'dashboard' : fallback;
  return LEGACY_ASSET_VIEWS.find(({ id }) => legacyAssetViewHref(id) === path)?.id ?? fallback;
}
