'use client';

import { useEffect, useState, type ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { EXPLORATION_OLD_VIEWS, type ExplorationPage } from '@/data/exploration-navigation';
import { bringOldExplorationRows } from '@/lib/exploration-import';
import { useModuleView } from '@/lib/use-module-view';
import AnalyticsV2 from './exploration/AnalyticsV2';
import ApprovalsV2 from './exploration/ApprovalsV2';
import ConditionsV2 from './exploration/ConditionsV2';
import HeritageV2 from './exploration/HeritageV2';
import IncidentsV2 from './exploration/IncidentsV2';
import KitV2 from './exploration/KitV2';
import MissionsV2 from './exploration/MissionsV2';
import MyBudgetV2 from './exploration/MyBudgetV2';
import ReportsV2 from './exploration/ReportsV2';
import SitesV2 from './exploration/SitesV2';
import TeamV2 from './exploration/TeamV2';
import TrackingV2 from './exploration/TrackingV2';

/* Exploration: the dashboard and the approved inner pages. Each page brings its own header. */

const PAGES: Record<ExplorationPage, ComponentType> = {
  missions: MissionsV2, tracking: TrackingV2, sites: SitesV2, petroglyphs: HeritageV2, reports: ReportsV2, incidents: IncidentsV2,
  warnings: ConditionsV2, team: TeamV2, kit: KitV2, approvals: ApprovalsV2, analytics: AnalyticsV2, 'my-budget': MyBudgetV2,
};
type View = 'dashboard' | ExplorationPage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  exploration: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['exploration-' + id, id])),
  ...Object.fromEntries(Object.entries(EXPLORATION_OLD_VIEWS).map(([old, page]) => ['exploration-' + old, page])),
};

export default function Exploration() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('exploration', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  // What this browser still holds from the old screens moves into the ERP once; the page then loads again to show it.
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    let live = true;
    void bringOldExplorationRows().then(count => { if (live && count) setMoved(count); });
    return () => { live = false; };
  }, []);
  if (view === 'dashboard') return <div className="module-content" key={moved}><ModuleHeader moduleId="exploration" display /><DeptHome id="exploration" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page key={moved} /></div>;
}
