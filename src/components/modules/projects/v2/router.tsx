'use client';

import type { ReactNode } from 'react';
import PortfolioV2 from './PortfolioV2';
import RequestsV2 from './RequestsV2';

/*
 * Projects V2 pages by view id (Dec 2026). Old view ids open their new page:
 * "myprojects" is the Mine tab of Projects & Portfolio. A view not listed here
 * keeps its older screen until its phase is built. `?project=<id>` keeps the
 * older one-project workspace until Phase 3 builds Project Workspace.
 */
export function projectsV2View(view: string, query: string): ReactNode | null {
  const params = new URLSearchParams(query);
  if (params.get('project')) return null;
  switch (view) {
    case 'projects': return <PortfolioV2 initialTab={params.get('tab') || undefined} />;
    case 'myprojects': return <PortfolioV2 initialTab="Mine" />;
    case 'requests': return <RequestsV2 />;
    default: return null;
  }
}
