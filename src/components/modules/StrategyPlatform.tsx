'use client';

import { useEffect, useState, type ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { STRATEGY_MOVED, STRATEGY_OLD_VIEWS, STRATEGY_SIDEBAR_VIEWS, type StrategyPage } from '@/data/strategy-navigation';
import { inDepartment, hasOrganizationAccess } from '@/lib/access-policy';
import { navigateTo } from '@/lib/erp-routes';
import { bringOldStrategyRows } from '@/lib/strategy-import';
import { useModuleView, useRouteSegment } from '@/lib/use-module-view';
import ExcellenceV2 from './strategy/ExcellenceV2';
import GoalsV2 from './strategy/GoalsV2';
import InitiativesV2 from './strategy/InitiativesV2';
import ProcessesV2 from './strategy/ProcessesV2';
import ReportsV2 from './strategy/ReportsV2';
import ReviewsV2 from './strategy/ReviewsV2';
import RisksV2 from './strategy/RisksV2';
import ScorecardV2 from './strategy/ScorecardV2';
import UpdatesV2 from './strategy/UpdatesV2';

/* Strategy: the dashboard and the approved inner pages. Each page brings its own header. */

const PAGES: Record<StrategyPage, ComponentType> = {
  goals: GoalsV2, initiatives: InitiativesV2, 'kpis-strategic': ScorecardV2, 'kpis-enter-readings': UpdatesV2, risks: RisksV2, excellence: ExcellenceV2, processes: ProcessesV2, reviews: ReviewsV2, reports: ReportsV2,
};
type View = 'dashboard' | StrategyPage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  strategy: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['strategy-' + id, id])),
  ...Object.fromEntries(Object.entries(STRATEGY_OLD_VIEWS).map(([old, page]) => ['strategy-' + old, page])),
};

/** `doors`: the only pages a person outside the office may open, because something on them is theirs. */
export default function StrategyPlatform({ doors }: { doors?: string[] }) {
  const { currentUser } = useERP();
  const [asked] = useModuleView<View>('strategy', 'dashboard', VIEWS, undefined, 'dashboard', VIEW_MAP);
  const { segment } = useRouteSegment('strategy');
  const mine = doors && STRATEGY_SIDEBAR_VIEWS.map(item => item.id).filter(id => doors.includes('strategy-' + id));
  const view: View = !mine || mine.includes(asked as StrategyPage) ? asked : mine[0] ?? 'dashboard';
  // Individual evaluation belongs to HR; people without HR see their own on My job.
  const hr = hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'HR', 'Human Resources');
  const elsewhere = segment === 'evaluation' ? (hr ? '/hr/performance' : '/my-job') : STRATEGY_MOVED[segment];
  useEffect(() => { if (elsewhere) navigateTo(elsewhere, true); }, [elsewhere]);
  // What this browser still holds from the old screens moves into the ERP once; the page then loads again to show it.
  const [moved, setMoved] = useState(0);
  const office = !doors;
  useEffect(() => {
    if (!office) return;
    let live = true;
    void bringOldStrategyRows().then(count => { if (live && count) setMoved(count); });
    return () => { live = false; };
  }, [office]);
  if (elsewhere) return null;
  if (view === 'dashboard') return <div className="module-content" key={moved}><ModuleHeader moduleId="strategy" display /><DeptHome id="strategy" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page key={moved} /></div>;
}
