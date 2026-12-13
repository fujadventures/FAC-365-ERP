'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { moduleFromLocation, modulePath, navigateTo, subscribeToNavigation } from '@/lib/erp-routes';

const getLocation = () => window.location.pathname + window.location.search;
const getServerLocation = () => '';

export function useModuleView<View extends string>(
  module: string,
  defaultView: View,
  views: readonly { id: View }[],
  alias?: { view: View; slug: string },
  fallbackView = defaultView,
  viewMap?: Record<string, View>,
) {
  const location = useSyncExternalStore(subscribeToNavigation, getLocation, getServerLocation);
  const [localView, setLocalView] = useState(fallbackView);
    const [pathname, search] = location.split('?');
  const [, parent, segment] = pathname.split('/');
  const params = new URLSearchParams(search);
  const activeId = moduleFromLocation({ pathname, search: search ?? '' });
  const activePath = activeId ? modulePath(activeId) : '';
  const [, activeParent, activeSegment] = activePath.split('/');
  const isModuleRoute = parent === module || activeParent === module;
  const slug = segment || params.get('submodule') || activeSegment || (segment === '' ? 'dashboard' : '');
  const routeView = alias && slug === alias.slug
    ? alias.view
    : (slug && viewMap?.[module + '-' + slug]) || views.find(view => view.id === slug)?.id || fallbackView;


  const href = useCallback((view: View) => {
    const path = '/' + module;
    if (view === defaultView) return path;
    if (alias && view === alias.view) return path + '/' + alias.slug;
    const key = viewMap && Object.keys(viewMap).find(id => id.startsWith(module + '-') && viewMap[id] === view);
    return path + '/' + (key ? key.slice(module.length + 1) : view);
  }, [module, defaultView, alias, viewMap]);

    const setView = useCallback((next: View | ((previous: View) => View)) => {
    const view = typeof next === 'function' ? next(isModuleRoute ? routeView : localView) : next;
    if (isModuleRoute && view !== defaultView) navigateTo(href(view));
    else setLocalView(view);


  }, [isModuleRoute, routeView, localView, href]);

    return [isModuleRoute ? routeView : localView, setView, href] as const;
}
export function useRouteSegment(module: string): { segment: string; params: URLSearchParams } {
  const location = useSyncExternalStore(subscribeToNavigation, getLocation, getServerLocation);
  const [pathname, search] = location.split('?');
  const [, , segment] = pathname.split('/');
  return { segment: segment || '', params: new URLSearchParams(search) };
}

