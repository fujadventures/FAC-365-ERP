const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">${paths}</svg>`;

/** The approved Assets sidebar, in order, with Settings last (the twelfth page of the final design) (design-mockups/prototype-v2/07-Assets--register-new.html). */
export const ASSET_VIEWS = [
  { id: 'dashboard', label: 'Dashboard', icon: icon('<path d="m3 11 9-8 9 8M5 9.5V21h14V9.5"/>') },
  { id: 'assets', label: 'Assets & gear', icon: icon('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>') },
  { id: 'requests', label: 'Requests & check-out', icon: icon('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>') },
  { id: 'work-orders', label: 'Work Orders', icon: icon('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>') },
  { id: 'maintenance', label: 'Maintenance', icon: icon('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>') },
  { id: 'inspections', label: 'Inspections', icon: icon('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>') },
  { id: 'warranties', label: 'Warranties', icon: icon('<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>') },
  { id: 'stock-count', label: 'Stock Count', icon: icon('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>') },
  { id: 'disposal', label: 'Disposal', icon: icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>') },
  { id: 'approvals', label: 'Approvals', icon: icon('<path d="m3 12 4 4 8-9M11 16l1 1 9-10"/>') },
  { id: 'reports', label: 'Reports', icon: icon('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>') },
  { id: 'settings', label: 'Settings', icon: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>') },
] as const;

export type AssetView = (typeof ASSET_VIEWS)[number]['id'];

const VIEW_HREFS: Record<AssetView, string> = {
  dashboard: '/assets',
  assets: '/assets/register',
  requests: '/assets/requests',
  'work-orders': '/assets/work-orders',
  maintenance: '/assets/maintenance',
  inspections: '/assets/inspections',
  warranties: '/assets/warranties',
  'stock-count': '/assets/stock-count',
  disposal: '/assets/disposal',
  approvals: '/assets/approvals',
  reports: '/assets/reports',
  settings: '/assets/settings',
};

/** Old URLs that must land on a new page. */
const VIEW_REDIRECTS: Record<string, AssetView> = {
  '/adventure': 'assets',
  '/assets/adventure': 'assets',
  '/assets/adv-equip': 'assets',
  '/assets/history': 'assets',
  '/assets/assets': 'assets',
  '/assets/calendar': 'maintenance',
  '/assets/vendors': 'warranties',
  '/assets/tags': 'stock-count',
  '/assets/advanced': 'reports',
  '/assets/my-budget': 'reports',
};

export function assetViewHref(view: AssetView) {
  return VIEW_HREFS[view];
}

/** Returns the new URL when `pathname` is an old Assets URL, otherwise null. */
export function assetRedirectForPath(pathname: string): string | null {
  const path = pathname.replace(/\/$/, '');
  const view = VIEW_REDIRECTS[path];
  return view ? VIEW_HREFS[view] : null;
}

export function assetViewFromPath(pathname: string, fallback: AssetView = 'dashboard'): AssetView {
  const path = pathname.replace(/\/$/, '').replace(/^\/assets\/dashboard$/, '/assets');
  if (path === '/assets') return 'dashboard';
  if (VIEW_REDIRECTS[path]) return VIEW_REDIRECTS[path];
  const entry = (Object.entries(VIEW_HREFS) as [AssetView, string][]).find(([, href]) => href === path);
  return entry ? entry[0] : fallback;
}
