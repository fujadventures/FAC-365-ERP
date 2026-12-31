'use client';

import RegisterV2 from '../RegisterV2';
import RequestsV2 from '../RequestsV2';
import CheckoutDesk from './CheckoutDesk';
import DashboardDesk from './DashboardDesk';
import GearDesk from './GearDesk';
import { DESK_TABS, startOf, TableView, useQuery, type DeskPageId } from './shared';

/* The Dashboard, Assets & Gear and Requests & Check-out pages: cards by default, the full table with "Table view". */
export default function AssetsDeskPage({ page }: { page: DeskPageId }) {
  const query = useQuery();
  const tabs = DESK_TABS[page];
  const tab = tabs.find(t => t.id === query.get('tab'))?.id ?? tabs[0].id;
  if (query.get('view') === 'table' && page !== 'dashboard') {
    const start = startOf(query);
    return <TableView page={page} tab={tab}>{page === 'assets' ? <RegisterV2 start={start} /> : <RequestsV2 start={start} />}</TableView>;
  }
  return page === 'dashboard' ? <DashboardDesk tab={tab} /> : page === 'assets' ? <GearDesk tab={tab} /> : <CheckoutDesk tab={tab} />;
}
