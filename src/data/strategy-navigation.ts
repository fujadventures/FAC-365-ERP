/** Strategy & Innovation navigation — mirrors the SMS Advanced workspace:
    a few standalone screens, then grouped sections (analysis, execution,
    measurement, review, evaluation, help). */

export type StrategyNavView =
  | 'my-day' | 'dashboard' | 'organization'
  | 'strategic' | 'goals' | 'unit-goals' | 'linkage'
  | 'initiatives' | 'processes' | 'services'
  | 'kpis' | 'kpis-annual-plan' | 'kpis-strategic' | 'kpis-operational'
  | 'kpis-struggling' | 'kpis-no-readings' | 'kpis-enter-readings' | 'kpis-catalogue'
  | 'risks' | 'corrective-actions'
  | 'requests' | 'reports'
  | 'evaluation' | 'templates';

/** Screens no longer shown in the menu but still reachable by direct URL. */
export type StrategyLegacyView =
  | 'operations' | 'improvement' | 'excellence' | 'digital' | 'innovation'
  | 'maturity' | 'compliance' | 'evidence' | 'calendar' | 'my-budget';

export type StrategyView = StrategyNavView | StrategyLegacyView;

export interface StrategyNavItem {
  id: StrategyNavView;
  label: string;
  children?: StrategyNavItem[];
}

export interface StrategyNavGroup {
  id: string;
  label: string;
  /** Key into the sidebar's Lucide icon map. */
  icon: 'overview' | 'operations' | 'service' | 'people' | 'management';
  items: StrategyNavItem[];
}

/** Default screen when the department is opened. */
export const STRATEGY_DEFAULT_VIEW: StrategyView = 'dashboard';

/** Screens that sit directly under the department, above the sections. */
export const STRATEGY_HOME_ITEMS: StrategyNavItem[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'my-day', label: 'My Day' },
  { id: 'organization', label: 'My Organization' },
];

/** The section headings of the department. */
export const STRATEGY_NAV_GROUPS: StrategyNavGroup[] = [
  {
    id: 'analysis-planning',
    label: 'Strategic analysis and planning',
    icon: 'overview',
    items: [
      { id: 'strategic', label: 'Strategic analysis' },
      { id: 'goals', label: 'Strategic Goals' },
      { id: 'unit-goals', label: 'Unit Goals' },
      { id: 'linkage', label: 'Linkage dashboard' },
    ],
  },
  {
    id: 'execution',
    label: 'Execution',
    icon: 'operations',
    items: [
      { id: 'initiatives', label: 'Initiatives' },
      { id: 'processes', label: 'Processes' },
      { id: 'services', label: 'Services' },
    ],
  },
  {
    id: 'measurement',
    label: 'Measurement and follow-up',
    icon: 'service',
    items: [
      {
        id: 'kpis',
        label: 'KPIs',
        // The catalogue's own tabs (On target, Off target, No reading...) replace the
        // six filter pages that used to sit here; their URLs still open (Dec 2026).
        children: [
          { id: 'kpis-enter-readings', label: 'Enter readings' },
        ],
      },
      { id: 'risks', label: 'Risks' },
      { id: 'corrective-actions', label: 'Corrective actions' },
    ],
  },
  {
    id: 'review-reports',
    label: 'Review, approval and reports',
    icon: 'people',
    items: [
      { id: 'requests', label: 'My Requests' },
      { id: 'reports', label: 'Reports' },
    ],
  },
  {
    id: 'evaluation',
    label: 'Evaluation',
    icon: 'people',
    items: [{ id: 'evaluation', label: 'Individual performance evaluation' }],
  },
  {
    id: 'help',
    label: 'Help and support',
    icon: 'management',
    items: [{ id: 'templates', label: 'Approved templates' }],
  },
];

const flatten = (items: StrategyNavItem[]): StrategyNavItem[] =>
  items.flatMap(item => [item, ...flatten(item.children ?? [])]);

const LEGACY_VIEWS: StrategyLegacyView[] = [
  'operations', 'improvement', 'excellence', 'digital', 'innovation',
  'maturity', 'compliance', 'evidence', 'calendar', 'my-budget',
];

/** KPI filter pages kept routable for old links; the KPIs page tabs show the same lists. */
const KPI_FILTER_VIEWS: { id: StrategyNavView; label: string }[] = [
  { id: 'kpis-annual-plan', label: 'Annual plan view' },
  { id: 'kpis-strategic', label: 'Strategic KPIs' },
  { id: 'kpis-operational', label: 'Operational KPIs' },
  { id: 'kpis-struggling', label: 'Struggling KPIs' },
  { id: 'kpis-no-readings', label: 'KPIs without readings' },
  { id: 'kpis-catalogue', label: 'KPI catalogue' },
];

/** Flat list of every screen — used for routing and view validation. */
export const STRATEGY_VIEWS: { id: StrategyView; label: string }[] = [
  ...flatten([...STRATEGY_HOME_ITEMS, ...STRATEGY_NAV_GROUPS.flatMap(group => group.items)])
    .map(item => ({ id: item.id as StrategyView, label: item.label })),
  ...KPI_FILTER_VIEWS,
  ...LEGACY_VIEWS.map(id => ({ id: id as StrategyView, label: id })),
];

export const strategyViewHref = (view: StrategyView) => '/strategy/' + view;

export const strategyViewLabel = (view: StrategyView) =>
  STRATEGY_VIEWS.find(item => item.id === view)?.label ?? '';

/* Sidebar icons, one per Strategy screen (Lucide shapes as inline SVG, Dec 2026). */
const svg = (inner: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
export const STRATEGY_ICONS: Partial<Record<StrategyNavView, string>> = {
  dashboard: svg('<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>'),
  'my-day': svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
  organization: svg('<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>'),
  strategic: svg('<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.8 5.4-5.4 1.8 1.8-5.4z"/>'),
  goals: svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
  'unit-goals': svg('<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>'),
  linkage: svg('<path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8"/>'),
  initiatives: svg('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>'),
  processes: svg('<rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect width="8" height="8" x="13" y="13" rx="2"/>'),
  services: svg('<path d="M3 20a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1Z"/><path d="M20 16a8 8 0 1 0-16 0M12 4v4M10 4h4"/>'),
  kpis: svg('<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
  'kpis-enter-readings': svg('<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v4M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M18.4 13.6a2 2 0 1 1 2.8 2.8L16 21.6l-3.6.9.9-3.6z"/>'),
  risks: svg('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4M12 16h.01"/>'),
  'corrective-actions': svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'),
  requests: svg('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'),
  reports: svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M8 18v-2M12 18v-4M16 18v-6"/>'),
  evaluation: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>'),
  templates: svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>'),
};
