'use client';

/* Assets: the dashboard and the approved inner pages. The Dashboard, Assets & Gear and
   Requests & Check-out follow the new design (31 Dec 2026); old addresses are sent to the
   page that replaced them. */

import { useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { assetRedirectForPath, assetViewFromPath, type AssetView } from '@/data/asset-navigation';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import ApprovalsV2 from './assets/ApprovalsV2';
import DisposalV2 from './assets/DisposalV2';
import InspectionsV2 from './assets/InspectionsV2';
import MaintenanceV2 from './assets/MaintenanceV2';
import RegisterV2 from './assets/RegisterV2';
import ReportsV2 from './assets/ReportsV2';
import RequestsV2 from './assets/RequestsV2';
import StockCountV2 from './assets/StockCountV2';
import WarrantiesV2 from './assets/WarrantiesV2';
import WorkOrdersV2 from './assets/WorkOrdersV2';
import AssetsDeskPage from './assets/desk/AssetsDeskPages';

const PAGES: Record<Exclude<AssetView, 'dashboard'>, ComponentType> = {
  assets: RegisterV2, requests: RequestsV2, 'work-orders': WorkOrdersV2, maintenance: MaintenanceV2, inspections: InspectionsV2,
  warranties: WarrantiesV2, 'stock-count': StockCountV2, disposal: DisposalV2, approvals: ApprovalsV2, reports: ReportsV2,
};
const getPath = () => window.location.pathname;

export default function Assets() {
  const pathname = useSyncExternalStore(subscribeToNavigation, getPath, () => '/assets');
  const redirect = assetRedirectForPath(pathname);
  useEffect(() => { if (redirect) navigateTo(redirect + window.location.search, true); }, [redirect]);
  if (redirect) return null;

  const view = assetViewFromPath(pathname);
  if (view === 'dashboard' || view === 'assets' || view === 'requests') return <div className="module-content"><AssetsDeskPage key={view} page={view} /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page /></div>;
}
