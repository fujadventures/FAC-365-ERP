'use client';

/* Assets entry point. The department is eleven pages (Phase 2); each one lives
   in its own file under ./assets. Old URLs are redirected to the page that
   replaced them, and the Adventure door keeps the original workspace. */

import { useEffect, useSyncExternalStore } from 'react';
import { useERP } from '@/context/ERPContext';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { assetRedirectForPath, assetViewFromPath } from '@/data/asset-navigation';
import AllAssetsPage from './assets/AllAssetsPage';
import ApprovalsPage from './assets/ApprovalsPage';
import AssetsDashboardPage from './assets/DashboardPage';
import DisposalPage from './assets/DisposalPage';
import InspectionsPage from './assets/InspectionsPage';
import MaintenancePage from './assets/MaintenancePage';
import ReportsPage from './assets/ReportsPage';
import RequestsPage from './assets/RequestsPage';
import StockCountPage from './assets/StockCountPage';
import WarrantiesPage from './assets/WarrantiesPage';
import WorkOrdersPage from './assets/WorkOrdersPage';
import AssetsLegacy from './assets/legacy/AssetsLegacy';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';

const getPath = () => window.location.pathname;

export default function Assets() {
  const { activeModule } = useERP();
  const pathname = useSyncExternalStore(subscribeToNavigation, getPath, () => '/assets');
  const redirect = assetRedirectForPath(pathname);

  useEffect(() => {
    if (redirect) navigateTo(redirect, true);
  }, [redirect]);

  if (redirect) return null;
  if (activeModule === 'adventure' || pathname === '/adventure' || pathname.startsWith('/adventure/')) {
    return <AssetsLegacy />;
  }

  switch (assetViewFromPath(pathname)) {
    /* The home shows the approved dashboard design, like every other department. */
    case 'dashboard': return USE_PROTO_DASHBOARD ? <ProtoDashboard module="assets" /> : <AssetsDashboardPage />;
    case 'assets': return <AllAssetsPage />;
    case 'requests': return <RequestsPage />;
    case 'work-orders': return <WorkOrdersPage />;
    case 'maintenance': return <MaintenancePage />;
    case 'inspections': return <InspectionsPage />;
    case 'warranties': return <WarrantiesPage />;
    case 'stock-count': return <StockCountPage />;
    case 'disposal': return <DisposalPage />;
    case 'approvals': return <ApprovalsPage />;
    case 'reports': return <ReportsPage />;
    default: return USE_PROTO_DASHBOARD ? <ProtoDashboard module="assets" /> : <AssetsDashboardPage />;
  }
}
