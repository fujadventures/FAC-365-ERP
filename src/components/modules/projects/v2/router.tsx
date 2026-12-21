'use client';

import type { ReactNode } from 'react';
import PortfolioV2 from './PortfolioV2';
import RequestsV2 from './RequestsV2';
import ApprovalsV2 from './ApprovalsV2';
import TasksV2 from './TasksV2';
import RisksV2 from './RisksV2';

/*
 * Projects V2 pages by view id (Dec 2026). Old view ids open their new page:
 * "myprojects" is the Mine tab of Projects & Portfolio, "mytasks" the My tasks
 * tab of Tasks and "board" its Board view. A view not listed here
 * keeps its older screen until its phase is built. `?project=<id>` keeps the
 * older one-project workspace until Phase 3 builds Project Workspace.
 * The key makes a sidebar move between two views of one page open the new tab or view.
 */
export function projectsV2View(view: string, query: string): ReactNode | null {
  const params = new URLSearchParams(query);
  if (params.get('project')) return null;
  switch (view) {
    case 'projects': return <PortfolioV2 key={view + query} initialTab={params.get('tab') || undefined} />;
    case 'myprojects': return <PortfolioV2 key={view + query} initialTab="Mine" />;
    case 'requests': return <RequestsV2 />;
    case 'approvals': return <ApprovalsV2 />;
    case 'tasks': return <TasksV2 key={view + query} initialTab={params.get('tab') || undefined} initialView={params.get('view') || undefined} />;
    case 'mytasks': return <TasksV2 key={view + query} initialTab="My tasks" />;
    case 'board': return <TasksV2 key={view + query} initialView="Board" />;
    case 'risks': return <RisksV2 />;
    default: return null;
  }
}
