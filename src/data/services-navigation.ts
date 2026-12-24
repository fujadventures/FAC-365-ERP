import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Services menu, in its order. */
export const SERVICE_SIDEBAR_VIEWS = [
  { id: 'permits', label: 'Permits & Licences', icon: iconSvg('file') },
  { id: 'inspections', label: 'Inspections & Violations', icon: iconSvg('check') },
  { id: 'tourism', label: 'Tourism Operators', icon: iconSvg('brief') },
  { id: 'guides', label: 'Guide Licences', icon: iconSvg('user') },
  { id: 'fees', label: 'Fees & Payments', icon: iconSvg('receipt') },
  { id: 'government', label: 'Government Requests', icon: iconSvg('scale') },
  { id: 'complaints', label: 'Complaints & Feedback', icon: iconSvg('msg') },
  { id: 'performance', label: 'Service Performance', icon: iconSvg('chart') },
  { id: 'my-budget', label: 'My Budget', icon: iconSvg('wallet') },
] as const;

export type ServicePage = typeof SERVICE_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const SERVICE_OLD_VIEWS: Record<string, ServicePage> = { events: 'permits', calendar: 'permits', operators: 'tourism' };

export function serviceSidebarSection(view: string): 'dashboard' | ServicePage {
  const page = SERVICE_OLD_VIEWS[view] || view;
  return SERVICE_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
