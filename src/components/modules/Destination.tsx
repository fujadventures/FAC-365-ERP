'use client';

import type { ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { DESTINATION_OLD_VIEWS, type DestinationPage } from '@/data/destination-navigation';
import { useModuleView } from '@/lib/use-module-view';
import ApprovalsV2 from './destination/ApprovalsV2';
import BudgetV2 from './destination/BudgetV2';
import FacilitiesV2 from './destination/FacilitiesV2';
import FinesV2 from './destination/FinesV2';
import IncidentsV2 from './destination/IncidentsV2';
import InspectionsV2 from './destination/InspectionsV2';
import MaintenanceV2 from './destination/MaintenanceV2';
import RangersV2 from './destination/RangersV2';
import ReportsV2 from './destination/ReportsV2';
import SettingsV2 from './destination/SettingsV2';
import SitesV2 from './destination/SitesV2';

/* Destinations: the dashboard and the 11 approved inner pages. Each page brings its own header. */

const PAGES: Record<DestinationPage, ComponentType> = {
  sites: SitesV2, rangers: RangersV2, incidents: IncidentsV2, fines: FinesV2, inspections: InspectionsV2, maintenance: MaintenanceV2,
  facilities: FacilitiesV2, budget: BudgetV2, approvals: ApprovalsV2, reports: ReportsV2, settings: SettingsV2,
};
type View = 'dashboard' | DestinationPage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  destination: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['destination-' + id, id])),
  ...Object.fromEntries(Object.entries(DESTINATION_OLD_VIEWS).map(([old, page]) => ['destination-' + old, page])),
};

export default function Destination() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('destination', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  if (view === 'dashboard') return <div className="module-content"><ModuleHeader moduleId="destination" display /><DeptHome id="destination" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page /></div>;
}
