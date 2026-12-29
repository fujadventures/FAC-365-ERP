export type FinanceView = 'dashboard' | 'approvals' | 'suppliers' | 'settings' | 'budget' | 'lpos' | 'lpo-mgmt' | 'purchases' | 'procurement' | 'pettycash' | 'calendar' | 'activity' | 'finreq' | 'quotations' | 'goods-received'
  | 'event-finance' | 'project-budgets' | 'receivables' | 'payables' | 'banking' | 'fixedassets' | 'statements' | 'accounting' | 'vat';

export const FINANCE_VIEWS: { id: FinanceView; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg>' },
  { id: 'approvals', label: 'My Approvals', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 10.5l3 3 5-6"/><path d="M13.5 12.5l1.5 1.5 3-4"/></svg>' },
  { id: 'suppliers', label: 'Suppliers', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 6h9v8H2zM11 9h4l3 3v2h-7z"/><circle cx="5" cy="16" r="1.6"/><circle cx="15" cy="16" r="1.6"/></svg>' },
  { id: 'calendar', label: 'Calendar', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="4.5" width="15" height="13" rx="2"/><path d="M2.5 8.5h15M6 2v4M14 2v4"/></svg>' },
  { id: 'activity', label: 'Activity Log', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.5V10l3 2"/></svg>' },
  { id: 'budget', label: 'Budgets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 5.5A1.5 1.5 0 014 4h4.59a1.5 1.5 0 011.06.44l1.35 1.35a1.5 1.5 0 001.06.44H16a1.5 1.5 0 011.5 1.5v8.27A1.5 1.5 0 0116 17.5H4A1.5 1.5 0 012.5 16V5.5z"/></svg>' },
  { id: 'event-finance', label: 'Event Finance', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="4.5" width="15" height="13" rx="2"/><path d="M2.5 8.5h15M6 2v4M14 2v4M6 13h8"/></svg>' },
  { id: 'project-budgets', label: 'Project Budgets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/><path d="M2 20h16"/></svg>' },
  { id: 'fixedassets', label: 'Fixed Assets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="6" width="14" height="10" rx="1.5"/><path d="M7 6V4.5A1.5 1.5 0 018.5 3h3A1.5 1.5 0 0113 4.5V6"/></svg>' },
  { id: 'lpos', label: 'LPO Documents', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4.5 3A1.5 1.5 0 016 1.5h5.59a1.5 1.5 0 011.06.44l3.41 3.41a1.5 1.5 0 01.44 1.06V17A1.5 1.5 0 0115 18.5H6A1.5 1.5 0 014.5 17V3z"/><path d="M6.5 8.5h7M6.5 11.5h7M6.5 14.5h4"/></svg>' },
  { id: 'lpo-mgmt', label: 'LPO Ledger', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4.5 3A1.5 1.5 0 016 1.5h5.59a1.5 1.5 0 011.06.44l3.41 3.41a1.5 1.5 0 01.44 1.06V17A1.5 1.5 0 0115 18.5H6A1.5 1.5 0 014.5 17V3z"/><path d="M6.5 8.5h7M6.5 11.5h7M6.5 14.5h4"/></svg>' },
  { id: 'purchases', label: 'Purchase Requests', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M6 15l-4-4 4-4M14 15l4-4-4-4M2 11h16"/></svg>' },
  { id: 'finreq', label: 'Purchasing', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="16" height="16"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/></svg>' },
  { id: 'quotations', label: 'Quotations', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="16" height="16"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1"/></svg>' },
  { id: 'goods-received', label: 'Goods Received', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 6h9v8H2zM11 9h4l3 3v2h-7z"/><circle cx="5" cy="16" r="1.6"/><circle cx="15" cy="16" r="1.6"/></svg>' },
  { id: 'procurement', label: 'Procurement & LPO', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 2.5h2l1.6 8.2a1.5 1.5 0 001.47 1.2h7.1a1.5 1.5 0 001.46-1.13L17 6H5"/><circle cx="8" cy="16.5" r="1.2"/><circle cx="14.5" cy="16.5" r="1.2"/></svg>' },
  { id: 'pettycash', label: 'Petty Cash', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 17h16M6 13V7M10 13V4M14 13V9M18 13V5"/></svg>' },
  { id: 'receivables', label: 'Receivables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/></svg>' },
  { id: 'payables', label: 'Payables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 4h12v12H4z"/><path d="M7 8h6M7 12h4"/></svg>' },
  { id: 'banking', label: 'Banking & Cash', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 16.5h15"/></svg>' },
  { id: 'statements', label: 'Reports & Statements', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 2.5h10v15H5z"/><path d="M8 6.5h4M8 10h4M8 13.5h2"/></svg>' },
  { id: 'vat', label: 'VAT & Tax', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="4" y="2.5" width="12" height="15" rx="1.5"/><path d="M7 6h6M7 10h6M7 14h4"/></svg>' },
  { id: 'accounting', label: 'General Ledger', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 3.5h12v13H4z"/><path d="M4 7h12M8 7v9.5M7 7v9.5"/></svg>' },
  { id: 'settings', label: 'Settings', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>' },
];

/* Sidebar and URL names that differ from the view id. The id never changes,
   because saved links, reports and tests use it. */
export const FINANCE_VIEW_ALIASES = [
  { view: 'purchases', slug: 'purchase-requests' },
  { view: 'finreq', slug: 'requests' },
] as const;

/** Kept for the callers written before there was more than one alias. */
export const FINANCE_VIEW_ALIAS = FINANCE_VIEW_ALIASES[0];

/** Route table for `useModuleView`, so /finance/requests opens the finreq screen. */
export const FINANCE_VIEW_ROUTES: Record<string, FinanceView> = {
  'finance-purchase-requests': 'purchases',
  'finance-requests': 'finreq',
  'finance-budgets': 'budget',
  'finance-ledger': 'accounting',
  'finance-fixed-assets': 'fixedassets',
  'finance-reports': 'statements',
  'finance-settings': 'settings',
};

export interface FinanceViewGroup {
  id: string;
  label: string;
  /** Key into the sidebar's Lucide icon map. */
  icon: 'financial' | 'purchasing' | 'accounting' | 'banking' | 'assets' | 'operations';
  views: FinanceView[];
}

/** The sidebar's section headings. The approved Finance design is one flat
    list of 15 pages, so there is a single group; the screens the design merged
    away (petty cash, purchase requests, LPO documents/ledger, procurement, project budgets,
    calendar, activity) keep their ids and URLs but are no longer in the menu. */
export const FINANCE_VIEW_GROUPS: FinanceViewGroup[] = [
  {
    id: 'finance-pages',
    label: 'Finance',
    icon: 'financial',
    views: ['approvals', 'finreq', 'payables', 'suppliers', 'receivables', 'banking', 'budget', 'event-finance', 'accounting', 'vat', 'fixedassets', 'statements', 'settings'],
  },
];

/** Purchasing is one menu entry. Its tabs, and the older purchase addresses, light the same row. */
export const PURCHASING_PATHS = ['/finance/quotations', '/finance/lpos', '/finance/goods-received', '/finance/procurement', '/finance/purchase-requests', '/finance/purchases', '/finance/lpo-mgmt'];

/** Old Finance URLs still open their screen and the menu still highlights it. */
export const FINANCE_LEGACY_PATHS: Record<string, string> = {
  '/finance/finreq': '/finance/requests',
};

export const financeViewHref = (view: FinanceView) =>
  '/finance/' + (FINANCE_VIEW_ALIASES.find(alias => alias.view === view)?.slug ?? view);


