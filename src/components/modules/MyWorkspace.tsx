'use client';

import { useRouteSegment } from '@/lib/use-module-view';
import MyTasksDailyWork from './MyTasksDailyWork';
import PlannerV2 from './workspace/PlannerV2';

/* My workspace: the person's own pages. The daily report, the notes and the team list stay in the older screen (?legacy=1). */
export default function MyWorkspace() {
  const { params } = useRouteSegment('planner');
  if (params.has('legacy')) return <MyTasksDailyWork />;
  return <div className="module-content"><PlannerV2 /></div>;
}
