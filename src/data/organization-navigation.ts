import { iconSvg } from '@/components/proto-v2/icons';

/* Organization (company level): the seven approved pages under the dashboard, in the design's order. Each has its own address. */
export const ORGANIZATION_SIDEBAR_VIEWS = [
  { id: 'approvals-inbox', label: 'My Approvals', icon: iconSvg('inbox') },
  { id: 'delegations', label: 'Delegations', icon: iconSvg('users') },
  { id: 'services-catalogue', label: 'Service Catalogue', icon: iconSvg('grid') },
  { id: 'requests', label: 'Requests', icon: iconSvg('send') },
  { id: 'budget-management', label: 'Budget Control', icon: iconSvg('wallet') },
  { id: 'department-status', label: 'Department Status', icon: iconSvg('layers') },
  { id: 'reports', label: 'Reports', icon: iconSvg('chart') },
] as const;
export type OrganizationPage = typeof ORGANIZATION_SIDEBAR_VIEWS[number]['id'];

/** Department numbers and company reports are for managers; the rest is for everybody. */
export const ORGANIZATION_EVERYBODY = ['approvals-inbox', 'delegations', 'services-catalogue', 'requests'] as const;
export const ORGANIZATION_MANAGERS = ['budget-management', 'department-status', 'reports'] as const;
