'use client';

import { useEffect, type ComponentType } from 'react';
import { useERP } from '@/context/ERPContext';
import type { OrganizationPage } from '@/data/organization-navigation';
import { navigateTo } from '@/lib/erp-routes';
import { useRouteSegment } from '@/lib/use-module-view';
import Requests from './Requests';
import ApprovalsV2 from './organization/ApprovalsV2';
import BudgetV2 from './organization/BudgetV2';
import CatalogueV2 from './organization/CatalogueV2';
import DelegationsV2 from './organization/DelegationsV2';
import DepartmentsV2 from './organization/DepartmentsV2';
import ReportsV2 from './organization/ReportsV2';
import RequestsV2 from './organization/RequestsV2';

/* Organization: the approved company pages. Each page brings its own header. */

const PAGES: Record<OrganizationPage, ComponentType> = {
  'approvals-inbox': ApprovalsV2, delegations: DelegationsV2, 'services-catalogue': CatalogueV2, requests: RequestsV2, 'budget-management': BudgetV2, 'department-status': DepartmentsV2, reports: ReportsV2,
};

/** Requests made before the catalogue, and finance forms, stay in the screen that owns their steps. */
function OwnRequestScreen({ open }: { open: string }) {
  const { requests, setFocusRequestId } = useERP();
  // The screen looks for the request only once, so it is named after the list has it.
  const loaded = Boolean(open) && requests.some(request => request.id === open);
  useEffect(() => { if (loaded) setFocusRequestId(open); }, [loaded, open, setFocusRequestId]);
  return <Requests />;
}

export default function Organization({ page }: { page: OrganizationPage }) {
  const { params } = useRouteSegment(page);
  if (page === 'requests' && params.has('legacy')) return <OwnRequestScreen open={params.get('open') || ''} />;
  if (page === 'requests' && params.has('mine')) return <div className="module-content"><RequestsV2 key="mine" mine /></div>;
  const Page = PAGES[page];
  return <div className="module-content"><Page /></div>;
}

/** An older address whose work now has another page. */
export function MovedTo({ path }: { path: string }) {
  // After this commit: on a fresh page load the app starts to follow address changes only then.
  useEffect(() => { const wait = setTimeout(() => navigateTo(path, true)); return () => clearTimeout(wait); }, [path]);
  return null;
}
