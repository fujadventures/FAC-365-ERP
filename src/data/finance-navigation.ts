export type FinanceView = 'dashboard' | 'budget' | 'lpos' | 'lpo-mgmt' | 'purchases' | 'procurement' | 'pettycash' | 'calendar' | 'activity' | 'finreq'
  | 'event-finance' | 'project-budgets' | 'receivables' | 'payables' | 'banking' | 'fixedassets' | 'statements' | 'accounting' | 'vat';

export const FINANCE_VIEWS: { id: FinanceView; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg>' },
  { id: 'calendar', label: 'Calendar', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="4.5" width="15" height="13" rx="2"/><path d="M2.5 8.5h15M6 2v4M14 2v4"/></svg>' },
  { id: 'activity', label: 'Activity Log', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.5V10l3 2"/></svg>' },
  { id: 'budget', label: 'Budgets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 5.5A1.5 1.5 0 014 4h4.59a1.5 1.5 0 011.06.44l1.35 1.35a1.5 1.5 0 001.06.44H16a1.5 1.5 0 011.5 1.5v8.27A1.5 1.5 0 0116 17.5H4A1.5 1.5 0 012.5 16V5.5z"/></svg>' },
  { id: 'event-finance', label: 'Event Finance', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="4.5" width="15" height="13" rx="2"/><path d="M2.5 8.5h15M6 2v4M14 2v4M6 13h8"/></svg>' },
  { id: 'project-budgets', label: 'Project Budgets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/><path d="M2 20h16"/></svg>' },
  { id: 'fixedassets', label: 'Fixed Assets', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="6" width="14" height="10" rx="1.5"/><path d="M7 6V4.5A1.5 1.5 0 018.5 3h3A1.5 1.5 0 0113 4.5V6"/></svg>' },
  { id: 'lpos', label: 'LPO Documents', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4.5 3A1.5 1.5 0 016 1.5h5.59a1.5 1.5 0 011.06.44l3.41 3.41a1.5 1.5 0 01.44 1.06V17A1.5 1.5 0 0115 18.5H6A1.5 1.5 0 014.5 17V3z"/><path d="M6.5 8.5h7M6.5 11.5h7M6.5 14.5h4"/></svg>' },
  { id: 'lpo-mgmt', label: 'LPO Ledger', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4.5 3A1.5 1.5 0 016 1.5h5.59a1.5 1.5 0 011.06.44l3.41 3.41a1.5 1.5 0 01.44 1.06V17A1.5 1.5 0 0115 18.5H6A1.5 1.5 0 014.5 17V3z"/><path d="M6.5 8.5h7M6.5 11.5h7M6.5 14.5h4"/></svg>' },
  { id: 'purchases', label: 'Purchase Requests', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M6 15l-4-4 4-4M14 15l4-4-4-4M2 11h16"/></svg>' },
  { id: 'finreq', label: 'Finance Requests', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M14 2v6h6"/></svg>' },
  { id: 'procurement', label: 'Procurement', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 2.5h2l1.6 8.2a1.5 1.5 0 001.47 1.2h7.1a1.5 1.5 0 001.46-1.13L17 6H5"/><circle cx="8" cy="16.5" r="1.2"/><circle cx="14.5" cy="16.5" r="1.2"/></svg>' },
  { id: 'pettycash', label: 'Petty Cash', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2 17h16M6 13V7M10 13V4M14 13V9M18 13V5"/></svg>' },
  { id: 'receivables', label: 'Receivables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7"/></svg>' },
  { id: 'payables', label: 'Payables', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 4h12v12H4z"/><path d="M7 8h6M7 12h4"/></svg>' },
  { id: 'banking', label: 'Banking', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 16.5h15"/></svg>' },
  { id: 'statements', label: 'Statements', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 2.5h10v15H5z"/><path d="M8 6.5h4M8 10h4M8 13.5h2"/></svg>' },
  { id: 'vat', label: 'VAT Compliance', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="4" y="2.5" width="12" height="15" rx="1.5"/><path d="M7 6h6M7 10h6M7 14h4"/></svg>' },
  { id: 'accounting', label: 'Accounting', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 3.5h12v13H4z"/><path d="M4 7h12M8 7v9.5M7 7v9.5"/></svg>' },
];

export const FINANCE_VIEW_ALIAS = { view: 'purchases', slug: 'purchase-requests' } as const;

export interface FinanceViewGroup {
  id: string;
  label: string;
  /** Key into the sidebar's Lucide icon map. */
  icon: 'financial' | 'purchasing' | 'accounting' | 'banking' | 'assets' | 'operations';
  views: FinanceView[];
}

/** The sidebar's section headings. Every view except the dashboard belongs to
    exactly one group, so the department never shows the same screen twice. */
export const FINANCE_VIEW_GROUPS: FinanceViewGroup[] = [
  { id: 'financial-management', label: 'Financial Management', icon: 'financial', views: ['budget', 'event-finance', 'project-budgets', 'finreq', 'pettycash'] },
  { id: 'purchasing-procurement', label: 'Purchasing & Procurement', icon: 'purchasing', views: ['purchases', 'procurement', 'lpo-mgmt', 'lpos'] },
  { id: 'accounting-ledger', label: 'Accounting & Ledger', icon: 'accounting', views: ['accounting', 'receivables', 'payables', 'vat'] },
  { id: 'banking-reports', label: 'Banking & Reports', icon: 'banking', views: ['banking', 'statements'] },
  { id: 'asset-management', label: 'Asset Management', icon: 'assets', views: ['fixedassets'] },
  { id: 'operations-audit', label: 'Operations & Audit', icon: 'operations', views: ['calendar', 'activity'] },
];

export const financeViewHref = (view: FinanceView) =>
  '/finance/' + (view === FINANCE_VIEW_ALIAS.view ? FINANCE_VIEW_ALIAS.slug : view);

