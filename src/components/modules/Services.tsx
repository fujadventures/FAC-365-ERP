'use client';

import { useEffect, useState, type ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { SERVICE_OLD_VIEWS, type ServicePage } from '@/data/services-navigation';
import { bringOldServicesRows } from '@/lib/services-import';
import { useModuleView } from '@/lib/use-module-view';
import ComplaintsV2 from './services/ComplaintsV2';
import FeesV2 from './services/FeesV2';
import GovernmentV2 from './services/GovernmentV2';
import GuidesV2 from './services/GuidesV2';
import InspectionsV2 from './services/InspectionsV2';
import MyBudgetV2 from './services/MyBudgetV2';
import OperatorsV2 from './services/OperatorsV2';
import PerformanceV2 from './services/PerformanceV2';
import PermitsV2 from './services/PermitsV2';

/* Services: the dashboard and the approved inner pages. Each page brings its own header. */

const PAGES: Record<ServicePage, ComponentType> = {
  permits: PermitsV2, inspections: InspectionsV2, tourism: OperatorsV2, guides: GuidesV2, fees: FeesV2, government: GovernmentV2, complaints: ComplaintsV2, performance: PerformanceV2, 'my-budget': MyBudgetV2,
};
type View = 'dashboard' | ServicePage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  services: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['services-' + id, id])),
  ...Object.fromEntries(Object.entries(SERVICE_OLD_VIEWS).map(([old, page]) => ['services-' + old, page])),
};

export default function Services() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('services', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  // What this browser still holds from the old screens moves into the ERP once; the page then loads again to show it.
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    let live = true;
    void bringOldServicesRows().then(count => { if (live && count) setMoved(count); });
    return () => { live = false; };
  }, []);
  if (view === 'dashboard') return <div className="module-content" key={moved}><ModuleHeader moduleId="services" display /><DeptHome id="services" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page key={moved} /></div>;
}
