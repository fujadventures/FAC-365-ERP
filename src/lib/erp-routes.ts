import { NAV_ITEMS } from '@/data/constants';
import type { ModuleId, NavItemChild } from '@/types';

const modulePaths = new Map<ModuleId, string>();

function registerRoutes(items: NavItemChild[], parentPath = '', parentId = '') {
  for (const item of items) {
    const prefix = parentId + '-';
    const segment = parentId && item.id.startsWith(prefix) ? item.id.slice(prefix.length) : item.id;
    const path = parentPath + '/' + segment;
    modulePaths.set(item.id, path);
    registerRoutes(item.children ?? [], path, item.id);
  }
}

registerRoutes(NAV_ITEMS);
const modulesByPath = new Map(Array.from(modulePaths, ([id, path]) => [path, id]));

export function modulePath(id: ModuleId) {
  return modulePaths.get(id) ?? '/' + id;
}

export function moduleFromLocation({ pathname, search }: Pick<Location, 'pathname' | 'search'>) {
  const path = pathname.replace(/\/$/, '');
  if (!path) {
    const id = new URLSearchParams(search).get('module') as ModuleId | null;
    return id && modulePaths.has(id) ? id : null;
  }

  if (path === '/adventure') return 'assets'; // an old address; the Assets page sends it on to the register
  const id = path.slice(1) as ModuleId;
  const parentPath = '/' + path.split('/')[1];
  return modulesByPath.get(path) ?? (modulePaths.has(id) ? id : modulesByPath.get(parentPath)) ?? 'dashboard';
}

const NAVIGATION_EVENT = 'erp:navigation';

export function subscribeToNavigation(listener: () => void) {
  window.addEventListener('popstate', listener);
  window.addEventListener(NAVIGATION_EVENT, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(NAVIGATION_EVENT, listener);
  };
}

export function navigateTo(path: string, replace = false) {
  if (window.location.pathname === path && !window.location.search && !window.location.hash) return;
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAVIGATION_EVENT));
}
