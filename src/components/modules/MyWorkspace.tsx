'use client';

import { ReportScopeGuard } from '@/components/reports/FinanceReportDownloads';
import { useRouteSegment } from '@/lib/use-module-view';
import MyTasksDailyWork from './MyTasksDailyWork';
import MyWorkReports from './MyWorkReports';
import CalendarV2 from './workspace/CalendarV2';
import JourneysV2 from './workspace/JourneysV2';
import JourneyTemplatesV2 from './workspace/JourneyTemplatesV2';
import MyHrV2 from './workspace/MyHrV2';
import PlannerV2 from './workspace/PlannerV2';
import UpdatesV2 from './workspace/UpdatesV2';
import WorkReportsV2 from './workspace/WorkReportsV2';

/* My workspace: the person's own pages. The daily report, the notes and the team list stay in the older screen (?legacy=1). */
export default function MyWorkspace() {
  const { params } = useRouteSegment('planner');
  if (params.has('legacy')) return <MyTasksDailyWork />;
  return <div className="module-content"><PlannerV2 /></div>;
}

/** Administration and managers check other people's reports in the older screen (?legacy=1). */
export function MyWorkReportsPage() {
  const { params } = useRouteSegment('my-work-reports');
  if (params.has('legacy')) return <ReportScopeGuard section="Work Reports"><MyWorkReports /></ReportScopeGuard>;
  return <div className="module-content"><WorkReportsV2 /></div>;
}

export const MyCalendarPage = () => <div className="module-content"><CalendarV2 /></div>;
export const UpdatesPage = () => <div className="module-content"><UpdatesV2 /></div>;
export const MyHrPage = () => <div className="module-content"><MyHrV2 /></div>;

/** HR writes the journeys on the same address (?templates=1). */
export function MyJourneysPage() {
  const { params } = useRouteSegment('journeys');
  return <div className="module-content">{params.has('templates') ? <JourneyTemplatesV2 /> : <JourneysV2 />}</div>;
}
