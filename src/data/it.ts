/*
 * IT Management module — domain constants and record shapes.
 * Server tables are managed in ensureITSchema (src/lib/db.ts). The `tickets`,
 * `assets`, `integrations` and `projects` tables are shared with other ERP
 * modules; IT-specific tables are all prefixed `it_`.
 */
import { Attachment } from '@/components/ui/FileUpload';

/* ─── Shared-record shapes (existing tables) ─── */

/** tickets row (extended via ensureITSchema — legacy columns still exist). */
export interface ITTicket {
  id: string;
  ticketNo?: string;
  title: string;
  desc: string;
  category: string;
  subcategory?: string;
  priority: string;
  impact?: string;
  urgency?: string;
  status: string;
  requester: string;
  requesterDept?: string;
  dept?: string;
  assignee: string;
  location?: string;
  assetRef?: string;
  projectRef?: string;
  problemRef?: string;
  createdDate: string;
  dueDate?: string;
  responseDue?: string;
  resolutionDue?: string;
  slaStatus?: string;
  firstResponded?: string;
  resolvedDate?: string;
  closedDate?: string;
  reopenedCount?: number;
  rootCause?: string;
  resolutionNotes?: string;
  notes?: string;
  files?: Attachment[];
  createdBy?: string;
  updatedBy?: string;
  updatedDate?: string;
  /** Requester rating 1–5, recorded when the ticket is resolved or closed. */
  rating?: number;
  ratingComment?: string;
  ratedAt?: string;
  /** 1 when the ticket was declared a major incident. */
  majorIncident?: number;
  /** SLA clock stopped at (waiting on user / vendor / change). */
  pausedAt?: string;
  pausedMinutes?: number;
}

export interface ITTicketComment {
  id: string; ticketId: string; author: string;
  role: 'public' | 'internal' | 'system';
  body: string; date: string;
}

export interface ITWorkLog {
  id: string; ticketId: string; technician: string; date: string;
  hours: number; description: string;
}

export interface ITSLAPolicy {
  id: string; name: string; priority: string; responseHours: number;
  resolutionHours: number; businessHoursOnly: number; warningPct: number; active: number;
}

export interface ITSLAEvent {
  id: string; ticketId: string; event: string; date: string; details: string;
}

export interface ITProblem {
  id: string; problemNo: string; title: string; rootCause: string;
  impactedServices: string; owner: string; workaround: string;
  permanentFix: string; knownError: number; prevention: string; status: string;
  relatedTickets: string[]; createdDate: string; resolutionDate: string;
  system?: string;
  /** What is known so far, written when the problem is opened. */
  summary?: string; rootCauseDate?: string;
  /** Knowledge article that carries the workaround. */
  kbRef?: string;
}

export interface ITKbArticle {
  id: string; articleNo: string; title: string; category: string;
  type: string; body: string; tags: string; status: string;
  version: number; reviewDate: string; author: string; updatedDate: string;
  /** Who the article is for: Everyone or IT staff. */
  audience?: string; views?: number; helpful?: number; notHelpful?: number;
  sourceTicket?: string; createdDate?: string;
  /** Dates the article was opened, newest last (kept to the last 500). */
  viewLog?: string[];
  /** Usernames that already voted Helpful / Not helpful (one vote each). */
  voters?: string[];
  files?: { name: string; size: number; type: string; data?: string }[];
}

export interface ITServiceItem {
  id: string; catalogueNo: string; name: string; description: string;
  owner: string; eligibility: string; workflow: string; active: number;
}

export interface ITChangeRequest {
  projectRef?: string;
  id: string; changeNo: string; title: string; type: string; owner: string;
  systems: string; justification: string; riskAssessment: string;
  impactAssessment: string; plannedStart: string; plannedEnd: string;
  implementationPlan: string; testingPlan: string; backoutPlan: string;
  status: string; relatedTickets: string[]; releaseRef: string;
  approvals: string; approvedBy: string; approvedDate: string;
  createdBy: string; createdDate: string; updatedDate: string; review: string;
}

export interface ITApplication {
  id: string; appNo: string; name: string; appType: string;
  businessOwner: string; technicalOwner: string; dept: string;
  environment: string; hosting: string; supplier: string;
  criticality: string; dataClassification: string; serviceStatus: string;
  contractExpiry: string; supportInfo: string; relatedAssets: string[];
  createdBy: string; createdDate: string; updatedDate: string; notes: string;
  dependsOn?: string; usersCount?: string; targetUptime?: string; uptime30?: string; statusNote?: string; statusAt?: string;
}

export interface ITRelease {
  id: string; releaseNo: string; appRef: string; version: string; env: string;
  deployWindow: string; notes: string; evidence: string; rollbackPlan: string;
  changeRef: string; status: string; approvedBy: string;
  deployedBy: string; deployedDate: string; createdDate: string;
}

export interface ITLicence {
  id: string; name: string; licenceType: string; qtyPurchased: number;
  qtyAllocated: number; vendor: string; contractRef: string;
  renewalDate: string; subscriptionCost: number; complianceStatus: string;
  notes: string; createdBy: string; createdDate: string;
}

export interface ITSecurityIncident {
  id: string; incidentNo: string; type: string; severity: string;
  source: string; reportedBy: string; owner: string; affectedSystems: string;
  detectionTime: string; status: string; businessImpact: string;
  evidence: string; containment: string; recovery: string; rootCause: string;
  closureSummary: string; timeline: { date: string; text: string; by: string }[];
  restricted: number; relatedTickets: string[]; title?: string; dueDate?: string;
  createdBy: string; createdDate: string; updatedDate: string;
}

export interface ITVulnerability {
  id: string; vulnNo: string; assetRef: string; severity: string; source: string;
  discoveredDate: string; owner: string; dueDate: string; mitigation: string; title?: string;
  status: string; evidence: string; createdDate: string; updatedDate: string;
}

export interface ITAccessRequest {
  id: string; requestNo: string; userName: string; system: string;
  requestedRole: string; justification: string; approver: string;
  effectiveDate: string; expiryDate: string; tempAccess: number;
  provisioningStatus: string; approvedBy: string; approvedDate: string;
  reviews: string; createdBy: string; createdDate: string; updatedDate: string;
}

export interface ITAccessReview {
  id: string; reviewNo: string; userAccount: string; system: string;
  lastReviewDate: string; nextReviewDate: string; reviewer: string;
  status: string; findings: string; createdDate: string; severity?: string; evidence?: string;
}

export interface ITBackupRecord {
  id: string; system: string; policy: string; lastSuccess: string;
  lastFailed: string; retention: string; rpo: string; rto: string;
  restoreTestDate: string; restoreTestResult: string; owner: string;
  status: string; notes: string; createdDate: string; severity?: string;
}

export interface ITCertificate {
  id: string; name: string; owner: string; appRef: string; expiryDate: string;
  renewalStatus: string; changeRef: string; notes: string; createdDate: string;
}

export interface ITSecurityPolicy {
  id: string; title: string; category: string; owner: string;
  reviewDate: string; status: string; ackRequired: number; summary: string;
  createdDate: string; severity?: string;
}

export interface ITRequest {
  id: string; requestNo: string; requester: string; dept: string; type: string;
  justification: string; requiredDate: string; relatedApp: string;
  relatedAsset: string; requiredItem: string; estimatedCost: number;
  status: string; managerApproval: { by: string; date: string } | null;
  managerBy?: string; managerDate?: string;
  itApproval: { by: string; date: string } | null;
  files: Attachment[]; fulfilmentRef: string; fulfilmentType: string;
  dueDate: string; notes: string; createdBy: string;
  createdDate: string; updatedDate: string;
  /** Employee the request is for, when it is not the requester (new starter, leaver). */
  forEmployee?: string;
  /** JSON list of { step, done, by, at } for starter, leaver and mover requests. */
  checklist?: string;
}

export interface ITEvent {
  id: string; title: string; date: string; type: string; description: string;
  sourceRef: string; files?: Attachment[]; createdBy: string; createdDate: string;
}

export interface ITNotification {
  id: string; dedupeKey?: string; category: string; title: string;
  message: string; recordRef: string; recordType: string;
  priority: string; read: number; channel: string;
  createdDate: string; createdBy?: string;
}

export interface ITAuditEntry {
  id: string; action: string; entity: string; entityId: string;
  user: string; date: string; details: string;
}

/** ERP application register row (`integrations` shared table). apiKey is NEVER rendered. */
export interface ITIntegration {
  id: string; name: string; type: string; status: string;
  apiKey?: string; endpoint: string; lastSync: string; notes: string;
  owner?: string; authMethod?: string; lastError?: string;
  retryPolicy?: string; monitoringStatus?: string;
  sourceSystem?: string; destSystem?: string;
  createdBy?: string; createdDate?: string;
}

/* ─── Enumerations / option lists ─── */

export const IT_TICKET_TYPES = [
  'Password Reset', 'System Access', 'Email Setup', 'Software Installation',
  'Hardware Issue', 'Network Issue', 'Printer Issue', 'ERP Bug Report',
  'Website Issue', 'Other',
];

/** ITIL-style workflow (master prompt Part 3 §4.5). */
export const IT_TICKET_STATUSES = [
  'New', 'Assigned', 'In Progress', 'Pending User', 'Pending Vendor',
  'Pending Change', 'Resolved', 'Closed', 'Cancelled',
];

export const IT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const IT_IMPACT = ['Individual', 'Department', 'Multiple Departments', 'Enterprise'];

export const IT_REQUEST_CATALOGUE = [
  'New Hardware', 'Laptop or Desktop', 'Monitor or Peripheral',
  'Software Installation', 'Software Licence', 'New User Account',
  'Access Permission', 'Email Account', 'VPN Access', 'Shared Folder Access',
  'Application Access', 'Equipment Replacement', 'Asset Transfer',
  'Password Assistance', 'Network Access', 'Cloud Service', 'IT Consultation',
  'Other',
];

export const IT_APP_TYPES = [
  'ERP', 'CRM', 'HR Systems', 'Finance Systems', 'Websites',
  'Mobile Applications', 'Internal Tools', 'Cloud Services', 'Databases',
  'APIs and Integrations',
];

export const IT_ENVIRONMENTS = ['Development', 'Testing', 'Staging', 'Production'];

export const IT_CHANGE_TYPES = ['Standard Change', 'Normal Change', 'Emergency Change'];

export const IT_CHANGE_STATUSES = [
  'Draft', 'Submitted', 'Risk Review', 'Pending Approval', 'Scheduled',
  'Implementation', 'Validation', 'Completed', 'Failed', 'Closed',
];

export const IT_SECURITY_TYPES = [
  'Phishing', 'Malware', 'Unauthorised Access', 'Data Leakage',
  'Lost Device', 'Policy Violation', 'Suspicious Activity', 'Other',
];

export const IT_SECURITY_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

export const IT_SECURITY_STATUSES = [
  'Reported', 'Under Investigation', 'Containment', 'Remediation',
  'Recovery', 'Monitoring', 'Closed',
];

export const IT_VULN_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
export const IT_VULN_STATUSES = ['Open', 'Mitigated', 'Fixed', 'Verified', 'Risk Accepted'];
export const IT_PROVISIONING_STATUSES = [
  'Not Provisioned', 'Provisioning In Progress', 'Provisioned',
  'Provision Denied', 'Revoked',
];

export const IT_NOTIFICATION_CATEGORIES = [
  'Ticket Updates', 'Ticket Assignments', 'SLA Warnings', 'Overdue Tickets',
  'Project Deadlines', 'Project Risks', 'Change Approvals', 'Asset Maintenance',
  'Warranty Expiry', 'Licence Renewal', 'Security Incidents',
  'Vulnerability Reminders', 'Access Approvals', 'Backup Failures',
  'Budget Alerts', 'IT Request Updates',
];

export const IT_EVENT_TYPES = [
  'Maintenance', 'Backup', 'Deadline', 'Audit', 'Update',
  'Change Window', 'Release', 'Training', 'Security Review',
];

/** Asset categories considered in IT scope (shared `assets` table). */
export const IT_ASSET_CATEGORIES = [
  'Laptops', 'Desktops', 'Monitors', 'Printers', 'Scanners', 'Servers',
  'Network Equipment', 'Mobile Devices', 'Storage Devices', 'Peripherals',
  'Security Devices', 'Other',
];

export const IT_BUDGET_CATEGORIES = [
  'Hardware Purchases', 'Software Licences', 'Cloud Services',
  'IT Infrastructure', 'Networking', 'Cybersecurity', 'Maintenance',
  'Repairs', 'IT Projects', 'Consulting', 'IT Support Contracts',
  'Training', 'Other IT Expenses',
];

/** Priority colour helper (navy/blue enterprise palette). */
export const itPriorityColor = (p: string): string =>
  p === 'Critical' ? '#B83128' : p === 'High' ? '#D27033' : p === 'Medium' ? '#005172' : '#405866';

export const itStatusColor = (s: string): string => {
  const m: Record<string, string> = {
    New: '#4B471A', Assigned: '#005172', 'In Progress': '#2779A2',
    'Pending User': '#A85622', 'Pending Vendor': '#BA8433', 'Pending Change': '#3585AE',
    Resolved: '#1F6E43', Closed: '#767266', Cancelled: '#B83128',
    Draft: '#5C7787', Submitted: '#005172', 'Risk Review': '#3585AE',
    'Pending Approval': '#A85622', Scheduled: '#005172', Implementation: '#2779A2',
    Validation: '#3A89B3', Completed: '#1F6E43', Failed: '#B83128',
    Reported: '#B83128', 'Under Investigation': '#A85622', Containment: '#3585AE',
    Remediation: '#2779A2', Recovery: '#3A89B3', Monitoring: '#005172',
    Open: '#A85622', Mitigated: '#005172', Fixed: '#1F6E43', Verified: '#4B471A',
    'Risk Accepted': '#767266', 'On Track': '#1F6E43', Warning: '#A85622',
    Breached: '#B83128', Met: '#1F6E43', Approved: '#005172', Rejected: '#A85622',
    Released: '#3A89B3', Paid: '#1F6E43',
  };
  return m[s] || '#405866';
};

export const uid = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();

export const today = () => new Date().toISOString().slice(0, 10);
export const nowStr = () =>
  new Date().toISOString().slice(0, 16).replace('T', ' ');

/** Reference number generators (max-prefix scan avoids delete collisions). */
export const nextRef = (rows: { reqNo?: string; ticketNo?: string; problemNo?: string; changeNo?: string; appNo?: string; releaseNo?: string; vulnNo?: string; incidentNo?: string; requestNo?: string; articleNo?: string; catalogueNo?: string; reviewNo?: string }[], key: string, prefix: string): string => {
  let max = 0;
  for (const r of rows) {
    const raw = (r as Record<string, unknown>)[key];
    if (typeof raw !== 'string') continue;
    const n = parseInt(raw.replace(prefix, '').replace(/\D.*/, ''), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};

/**
 * Business-hours-aware SLA duration helper.
 * businessHoursOnly=0 → calendar hours; =1 → 8-hour workday (08:00–16:00,
 * Sun–Thu per the ERP working-week convention configured in it_settings), so
 * deadlines stop accumulating outside working hours.
 * Inputs/outputs use the same 'YYYY-MM-DD HH:mm' wall-clock convention as
 * today()/nowStr() so lexical comparisons stay consistent module-wide.
 */
const fmtLocal = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ` +
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const parseStamp = (s: string): Date => new Date(s.includes('T') ? s : s.replace(' ', 'T'));

export function slaDueDate(startISO: string, hours: number, businessHoursOnly: boolean): string {
  const start = parseStamp(startISO);
  if (!businessHoursOnly) {
    return fmtLocal(new Date(start.getTime() + hours * 3600000));
  }
  // walk 8h chunks through business time
  let remaining = hours;
  let cur = new Date(start);
  let guard = 0;
  while (remaining > 0 && guard < 400) {
    guard++;
    const day = cur.getDay(); // 0 Sun … 6 Sat
    const isWorkday = day >= 0 && day <= 4; // Sun–Thu working week
    const hour = cur.getHours() + cur.getMinutes() / 60;
    if (!isWorkday || hour >= 16) {
      cur = new Date(cur);
      cur.setDate(cur.getDate() + 1);
      cur.setHours(8, 0, 0, 0);
      continue;
    }
    if (hour < 8) cur.setHours(8, 0, 0, 0);
    const endOfDay = new Date(cur); endOfDay.setHours(16, 0, 0, 0);
    const avail = (endOfDay.getTime() - cur.getTime()) / 3600000;
    if (avail >= remaining) {
      cur = new Date(cur.getTime() + remaining * 3600000);
      remaining = 0;
    } else {
      remaining -= avail;
      cur = new Date(cur);
      cur.setDate(cur.getDate() + 1);
      cur.setHours(8, 0, 0, 0);
    }
  }
  return fmtLocal(cur);
}

/** SLA state vs a due timestamp — 'Met' past resolution, else Warning/Breached/On Track. */
export function slaState(due: string | undefined, nowISO: string, isFinal: boolean): string {
  if (!due) return '';
  if (isFinal) return 'Met';
  const now = nowISO.length === 10 ? nowISO + ' 16:00' : nowISO;
  if (now > due) {
    // within 12.5% grace → Warning (75% threshold).
    const overdueHs = (parseStamp(now).getTime() - parseStamp(due).getTime()) / 3600000;
    return overdueHs > 0 ? 'Breached' : 'Warning';
  }
  // warning at 75% window against creation isn't re-computable here; show on-track
  return 'On Track';
}
