'use client';

/* Assets: the dashboard and the ten inner pages, built to the approved design (31 Dec 2026):
   cards by default, the full list page behind "Table view". Old addresses are sent to the
   page that replaced them. */

import { useEffect, useSyncExternalStore } from 'react';
import { assetRedirectForPath, assetViewFromPath } from '@/data/asset-navigation';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import AssetsDeskPage from './assets/desk/AssetsDeskPages';

const getPath = () => window.location.pathname;

export default function Assets() {
  const pathname = useSyncExternalStore(subscribeToNavigation, getPath, () => '/assets');
  const redirect = assetRedirectForPath(pathname);
  useEffect(() => { if (redirect) navigateTo(redirect + window.location.search, true); }, [redirect]);
  if (redirect) return null;

  const view = assetViewFromPath(pathname);
  return <div className="module-content"><AssetsDeskPage key={view} page={view} /></div>;
}
