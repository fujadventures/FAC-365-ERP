'use client';

import type { ReactNode } from 'react';
import InspectionsV2 from '../InspectionsV2';
import MaintenanceV2 from '../MaintenanceV2';
import RegisterV2 from '../RegisterV2';
import RequestsV2 from '../RequestsV2';
import WorkOrdersV2 from '../WorkOrdersV2';
import ApprovalsV2 from '../ApprovalsV2';
import DisposalV2 from '../DisposalV2';
import ReportsV2 from '../ReportsV2';
import StockCountV2 from '../StockCountV2';
import WarrantiesV2 from '../WarrantiesV2';
import { ApprovalsDesk, DisposalDesk } from './DecideDesk';
import ReportsDesk from './ReportsDesk';
import SettingsDesk from './SettingsDesk';
import { StockDesk, WarrantyDesk } from './StoreDesk';
import CheckoutDesk from './CheckoutDesk';
import DashboardDesk from './DashboardDesk';
import GearDesk from './GearDesk';
import InspectionsDesk from './InspectionsDesk';
import MaintenanceDesk from './MaintenanceDesk';
import WorkDesk from './WorkDesk';
import { DESK_TABS, startOf, TableView, useQuery, type DeskPageId } from './shared';

/* The new Assets pages: cards by default, the full table with "Table view". */
export default function AssetsDeskPage({ page }: { page: DeskPageId }) {
  const query = useQuery();
  const tabs = DESK_TABS[page];
  const tab = tabs.find(t => t.id === query.get('tab'))?.id ?? tabs[0].id;
  if (query.get('view') === 'table' && page !== 'dashboard' && page !== 'settings') {
    const start = startOf(query);
    const table: Record<Exclude<DeskPageId, 'dashboard' | 'settings'>, ReactNode> = {
      assets: <RegisterV2 start={start} />, requests: <RequestsV2 start={start} />, 'work-orders': <WorkOrdersV2 start={start} />,
      maintenance: <MaintenanceV2 start={start} />, inspections: <InspectionsV2 start={start} />, warranties: <WarrantiesV2 start={start} />,
      'stock-count': <StockCountV2 start={start} />, disposal: <DisposalV2 start={start} />, approvals: <ApprovalsV2 start={start} />, reports: <ReportsV2 start={start} />,
    };
    return <TableView page={page} tab={tab}>{table[page]}</TableView>;
  }
  switch (page) {
    case 'dashboard': return <DashboardDesk tab={tab} />;
    case 'assets': return <GearDesk tab={tab} />;
    case 'requests': return <CheckoutDesk tab={tab} />;
    case 'work-orders': return <WorkDesk tab={tab} />;
    case 'maintenance': return <MaintenanceDesk tab={tab} />;
    case 'inspections': return <InspectionsDesk tab={tab} />;
    case 'warranties': return <WarrantyDesk tab={tab} />;
    case 'stock-count': return <StockDesk tab={tab} />;
    case 'disposal': return <DisposalDesk tab={tab} />;
    case 'approvals': return <ApprovalsDesk tab={tab} />;
    case 'settings': return <SettingsDesk tab={tab} />;
    default: return <ReportsDesk tab={tab} />;
  }
}
