/*
 * Marketing Management module — entity types, constants and helpers.
 * Records live in server tables (see ensureMarketingSchema in lib/db.ts) and
 * mirror to localStorage under the `mkt_data_` prefix, following the ERP's
 * dataset-bridge conventions.
 */
import type { Attachment } from '@/components/ui/FileUpload';

/* ─── Campaigns ─── */
export type CampaignStatus =
  | 'Draft' | 'Pending Approval' | 'Approved' | 'Active'
  | 'Paused' | 'Completed' | 'Cancelled';

export interface CampaignTarget { metric: string; target: number; actual: number; }

export interface HistoryEntry { time: string; user: string; action: string; details?: string; }

export interface CampaignRec {
  id: string;
  name: string;
  desc: string;
  category: string;
  type: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  objective: string;
  audience: string;
  market: string;
  owner: string;
  team: string[];
  channels: string[];
  startDate: string;
  endDate: string;
  plannedBudget: number;
  approvedBudget: number;
  spent: number;
  leads: number;
  status: CampaignStatus;
  targets: CampaignTarget[];
  attachments: Attachment[];
  history: HistoryEntry[];
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
}

/* ─── Social Media ─── */
export type PostStatus =
  | 'Draft' | 'Pending Approval' | 'Approved' | 'Scheduled'
  | 'Publishing' | 'Published' | 'Failed' | 'Rejected' | 'Cancelled';

export interface PostMetrics { reach: number; clicks: number; conversions: number; }

export interface SocialPostRec {
  id: string;
  title: string;
  platform: string;
  account: string;
  campaignId: string;
  campaignName: string;
  content: string;
  hashtags: string;
  attachments: Attachment[];
  cta: string;
  destinationUrl: string;
  owner: string;
  reviewer: string;
  scheduledDate: string;
  scheduledTime: string;
  publishedDate: string;
  status: PostStatus;
  metrics: PostMetrics;
  history: HistoryEntry[];
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/* ─── Marketing Requests ─── */
export type MktRequestStatus =
  | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected'
  | 'Assigned' | 'In Progress' | 'Completed';

export interface RequestComment { author: string; text: string; date: string; }

export interface MktRequestRec {
  id: string;
  title: string;
  type: string;
  requester: string;
  dept: string;
  purpose: string;
  deliverables: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  requiredDate: string;
  estimate: number;
  assignedTo: string;
  status: MktRequestStatus;
  attachments: Attachment[];
  comments: RequestComment[];
  history: HistoryEntry[];
  createdBy: string;
  createdAt: string;
  notes: string;
  updatedAt?: string;
}

/* ─── Expenses ─── */
export type ExpenseStatus =
  | 'Draft' | 'Pending Approval' | 'Approved' | 'Rejected'
  | 'Sent to Finance' | 'Partially Paid' | 'Paid' | 'Cancelled';

export interface MktExpenseRec {
  id: string;
  date: string;
  campaignId: string;
  campaignName: string;
  category: string;
  vendor: string;
  poRef: string;
  invoiceNo: string;
  description: string;
  amount: number;
  taxPct: number;
  total: number;
  currency: string;
  attachments: Attachment[];
  status: ExpenseStatus;
  paymentStatus: string;
  submittedBy: string;
  approver: string;
  decisionReason: string;
  budgetId: string;
  history: HistoryEntry[];
  createdAt: string;
  notes: string;
}

/* ─── Budget ─── */
export type BudgetType = 'New Budget' | 'Additional Budget' | 'Revision' | 'Transfer';
export type BudgetStatus = 'Draft' | 'Pending Approval' | 'Approved' | 'Rejected';

export interface MktBudgetRec {
  id: string;
  year: string;
  period: string;
  category: string;
  campaignId: string;
  campaignName: string;
  requested: number;
  approved: number;
  committed: number;
  spent: number;
  type: BudgetType;
  justification: string;
  requestedBy: string;
  approvedBy: string;
  createdBy?: string;
  status: BudgetStatus;
  attachments: Attachment[];
  history: HistoryEntry[];
  createdAt: string;
  notes: string;
}

/* ─── Media Library ─── */
export interface MediaItem {
  id: string;
  name: string;
  category: string;
  kind: string;
  fileType: string;
  size: number;
  tags: string[];
  campaignId: string;
  campaignName: string;
  platform: string;
  rights: string;
  copyrightInfo: string;
  expiry: string;
  access: 'Public' | 'Internal' | 'Restricted';
  uploadedBy: string;
  uploadDate: string;
  fileData: string;
  archived: boolean;
  notes: string;
}

/* ─── Vendors ─── */
export interface MktVendorRec {
  id: string;
  name: string;
  category: string;
  contactPerson: string;
  email: string;
  phone: string;
  services: string;
  contractStatus: 'Active' | 'Expired' | 'Pending';
  contractExpiry: string;
  notes: string;
  createdAt: string;
}

/* ─── Approvals / Activity ─── */
export type RefType = 'Campaign' | 'Social Post' | 'Marketing Request' | 'Expense' | 'Budget';

export interface MktApprovalRec {
  id: string;
  refType: RefType;
  refId: string;
  refTitle: string;
  requester: string;
  amount: number;
  stage: string;
  decision: 'Approved' | 'Rejected' | 'Returned';
  actor: string;
  reason: string;
  date: string;
}

export interface MktActivityRec {
  id: string;
  refType: string;
  refId: string;
  user: string;
  action: string;
  details: string;
  date: string;
}

/* ─── Module Settings ─── */
export interface MktSettings {
  deptName: string;
  currency: string;
  fiscalYear: string;
  timezone: string;
  dateFormat: string;
  defaultCampaignStatus: CampaignStatus;
  refPrefix: string;
  budgetThresholds: number[];
  notifications: {
    approvalReminders: boolean;
    campaignDeadlines: boolean;
    budgetAlerts: boolean;
    failedPublishing: boolean;
  };
}

export const DEFAULT_SETTINGS: MktSettings = {
  deptName: 'Marketing Department',
  currency: 'AED',
  fiscalYear: String(new Date().getFullYear()),
  timezone: 'Asia/Dubai',
  dateFormat: 'YYYY-MM-DD',
  defaultCampaignStatus: 'Draft',
  refPrefix: 'MC',
  budgetThresholds: [50, 75, 90, 100],
  notifications: { approvalReminders: true, campaignDeadlines: true, budgetAlerts: true, failedPublishing: true },
};

/* ─── Constants ─── */
export const CAMPAIGN_CATEGORIES = ['Product Launch', 'Brand Awareness', 'Promotion', 'Seasonal', 'Lead Generation', 'Engagement', 'Other'];
export const CAMPAIGN_TYPES = ['Digital', 'Social Media', 'Print', 'Outdoor', 'Event', 'Partnership', 'Email', 'Other'];
export const CHANNELS = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube', 'X', 'Google Ads', 'Email', 'Print', 'Outdoor', 'Website'];
export const PRIORITIES: CampaignRec['priority'][] = ['Low', 'Medium', 'High', 'Urgent'];
export const REQUEST_TYPES = ['Advertising', 'Graphic Design', 'Social Media Promotion', 'Video Production', 'Photography', 'Printing', 'Branding', 'Marketing Materials', 'Digital Campaign', 'Other'];
export const EXPENSE_CATEGORIES = ['Digital Advertising', 'Social Media', 'Creative Production', 'Photography and Video', 'Printing', 'Agency Fees', 'Promotions', 'Other'];
export const BUDGET_CATEGORIES = ['Digital Advertising', 'Social Media', 'Creative Production', 'Photography and Video', 'Printing', 'Agency Fees', 'Promotions', 'Other'];
export const VENDOR_CATEGORIES = ['Advertising Agencies', 'Digital Marketing Agencies', 'Printing Suppliers', 'Photography and Video', 'Graphic Design', 'Media Buying', 'Promotional Merchandise', 'Other Marketing Suppliers'];
export const MEDIA_CATEGORIES = ['Images', 'Videos', 'Logos', 'Banners', 'Brochures', 'Advertisements', 'Brand Guidelines', 'Presentations', 'Documents', 'Other'];
export const PLATFORMS = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube', 'X'];
export const CAMPAIGN_STATUSES: CampaignStatus[] = ['Draft', 'Pending Approval', 'Approved', 'Active', 'Paused', 'Completed', 'Cancelled'];
export const POST_STATUSES: PostStatus[] = ['Draft', 'Pending Approval', 'Approved', 'Scheduled', 'Publishing', 'Published', 'Failed', 'Rejected', 'Cancelled'];
export const PAYMENT_STATUSES = ['Not Submitted', 'Pending Approval', 'Sent to Finance', 'Partially Paid', 'Paid', 'Rejected', 'Cancelled'];

/* ─── Helpers ─── */
export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

export const today = () => new Date().toISOString().slice(0, 10);

export const nowStr = () => {
  const d = new Date();
  return d.toISOString().replace('T', ' ').slice(0, 16);
};

export const fmtMoney = (n: number, currency = 'AED') =>
  `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const fmtDate = (s: string) => {
  if (!s) return '—';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const daysBetween = (a: string, b: string) => {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (isNaN(d1) || isNaN(d2)) return null;
  return Math.round((d2 - d1) / 86400000);
};

export const isOverdue = (date: string) => !!date && date < today();

/* Ending within 14 days (campaigns, requests, media expiry, vendor contracts) */
export const isEndingSoon = (date: string, days = 14) => {
  if (!date) return false;
  const diff = daysBetween(today(), date);
  return diff !== null && diff >= 0 && diff <= days;
};

/* CSV export helper used by every listing/report */
export function exportCsv(filename: string, cols: { key: string; label: string }[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = cols.map(c => c.label).join(',');
  const body = rows.map(r => cols.map(c => esc(r[c.key])).join(',')).join('\n');
  const blob = new Blob(["\uFEFF" + head + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^\w.-]+/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* Status color map for custom statuses the shared Badge doesn't cover */
export const statusColor = (s: string): string => {
  const map: Record<string, string> = {
    'Pending Approval': '#B45309', 'Sent to Finance': '#1D4ED8', 'Publishing': '#4338CA',
    'Scheduled': '#1D4ED8', 'Approved': '#15803D', 'Active': '#15803D', 'Published': '#15803D',
    'Paid': '#15803D', 'Completed': '#2563EB', 'Pending': '#B45309', 'Draft': '#64748B',
    'Cancelled': '#64748B', 'Rejected': '#B91C1C', 'Failed': '#B91C1C', 'Partially Paid': '#B45309',
  };
  return map[s] || '#64748B';
};

export const LOGGED_VALID = (role?: string | null) =>
  role === 'Super Admin' || role === 'admin' || role === 'Manager';
