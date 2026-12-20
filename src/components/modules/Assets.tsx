'use client';

/* Assets entry point. The department is eleven pages (Phase 2); each one lives
   in its own file under ./assets. The default route now renders the approved
   design exactly (shadow root); the editable screens stay reachable with
   ?legacy=1. Old URLs are redirected to the page that replaced them, and the
   Adventure door keeps the original workspace. */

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
import AssetsLiveProto from '@/components/proto/AssetsLiveProto';
import DeptHome from '@/components/ui/DeptHome';
import * as pRegister from '@/components/proto/generated/assets-register';
import * as pRequests from '@/components/proto/generated/assets-requests';
import * as pWorkOrders from '@/components/proto/generated/assets-work-orders';
import * as pMaintenance from '@/components/proto/generated/assets-maintenance';
import * as pInspections from '@/components/proto/generated/assets-inspections';
import * as pWarranties from '@/components/proto/generated/assets-warranties';
import * as pStockCount from '@/components/proto/generated/assets-stock-count';
import * as pDisposal from '@/components/proto/generated/assets-disposal';
import * as pApprovals from '@/components/proto/generated/assets-approvals';
import * as pReports from '@/components/proto/generated/assets-reports';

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

  const legacy = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('legacy') === '1';
  const page = (mod: { css: string; html: string }, label: string, view: string, fallback: React.ReactNode) =>
    legacy ? fallback : <AssetsLiveProto view={view} css={mod.css} html={mod.html} label={label} />;

  switch (assetViewFromPath(pathname)) {
    // Dashboard: the shared department design (Home look, 19 Dec 2026); ?legacy=1 keeps the old page.
    case 'dashboard': return legacy ? <AssetsDashboardPage /> : <DeptHome id="assets" />;
    case 'assets': return page(pRegister, 'All Assets', 'register', <AllAssetsPage />);
    case 'requests': return page(pRequests, 'Asset Requests', 'requests', <RequestsPage />);
    case 'work-orders': return page(pWorkOrders, 'Work Orders', 'work-orders', <WorkOrdersPage />);
    case 'maintenance': return page(pMaintenance, 'Maintenance', 'maintenance', <MaintenancePage />);
    case 'inspections': return page(pInspections, 'Inspections', 'inspections', <InspectionsPage />);
    case 'warranties': return page(pWarranties, 'Warranties', 'warranties', <WarrantiesPage />);
    case 'stock-count': return page(pStockCount, 'Stock Count', 'stock-count', <StockCountPage />);
    case 'disposal': return page(pDisposal, 'Disposal', 'disposal', <DisposalPage />);
    case 'approvals': return page(pApprovals, 'Asset Approvals', 'approvals', <ApprovalsPage />);
    case 'reports': return page(pReports, 'Asset Reports', 'reports', <ReportsPage />);
    default: return legacy ? <AssetsDashboardPage /> : <DeptHome id="assets" />;
  }
}
