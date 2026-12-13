function icon(paths: string) {
  return `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5">${paths}</svg>`;
}

export const SERVICE_VIEWS = [
  { id: 'dashboard', label: 'Dashboard', icon: '' },
  { id: 'permits', label: 'Permit', icon: icon('<path d="M5 3h4l1 2h7a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>') },
  { id: 'events', label: 'Event Permits', icon: icon('<rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v4m6-4v4m-6 6 2 2 4-4"/>') },
  { id: 'guides', label: 'Guides', icon: icon('<circle cx="10" cy="7" r="3"/><path d="M5 17c0-3 2-6 5-6s5 3 5 6"/>') },
  { id: 'tourism', label: 'Tourism Companies', icon: icon('<path d="M3 17h14M5 17V4h10v13M8 7h1m2 0h1m-4 3h1m2 0h1m-3 7v-4h2v4"/>') },
  { id: 'government', label: 'Gov Requests', icon: icon('<path d="M10 2l8 5H2l8-5z"/><rect x="4" y="7" width="12" height="10" rx="1"/><path d="M7 7v7m6-7v7M10 7v7"/>') },
  { id: 'complaints', label: 'Complaints', icon: icon('<circle cx="10" cy="10" r="7"/><path d="M10 7v3m0 3.5v.01"/>') },
  { id: 'calendar', label: 'Calendar', icon: icon('<rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v4m6-4v4"/>') },
  { id: 'my-budget', label: 'My Budget', icon: icon('<rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/>') },
] as const;

export type ServiceView = (typeof SERVICE_VIEWS)[number]['id'];

export function serviceViewHref(view: ServiceView) {
  return view === 'dashboard' ? '/services' : '/services/' + view;
}

export function serviceViewFromPath(pathname: string): ServiceView {
  const path = pathname.replace(/\/$/, '');
  return SERVICE_VIEWS.find(({ id }) => serviceViewHref(id) === path)?.id ?? 'dashboard';
}
