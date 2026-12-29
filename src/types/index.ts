export type AccessLevel = 'admin' | 'edit' | 'view' | 'none';

export interface Employee {
  avatar?: string;
  probationEnd?: string;
  jobCode?: string;
  id: string;
  name: string;
  dept: string;
  role: string;
  nationality: string;
  visa: string;
  status: string;
  email: string;
  phone: string;
  join: string;
  tasks: number;
  perf: number;
  color: string;
  access: Record<string, AccessLevel>;
  files?: { name: string; size: number; type: string }[];
  description?: string;
}

export interface Permit {
  id: string;
  company: string;
  type: string;
  cat: string;
  status: string;
  expiry: string;
  revenue: number;
  invoice: string;
  invDate: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  status: string;
  priority: string;
  budget: number;
  spent: number;
  completion: number;
  pm: string;
  dept: string;
  category: string;
  client: string;
  riskLevel: string;
  startDate: string;
  endDate: string;
  team: string[];
  desc: string;
  objectives: string;
  deliverables: string;
  color: string;
  actualBudget: number;
  progress: number;
  phase: string;
  phaseProgress: { planning: number; development: number; testing: number; deployment: number; completion: number };
  /* ── Project governance & workflow (F1–F7) — optional, additive ── */
  currency?: string;
  estimatedBudget?: number;
  approvedBudget?: number;
  budgetBaseline?: number;
  actualFinalCost?: number;
  budgetSetAt?: string;
  baselineLocked?: string | boolean;
  baselineSetAt?: string;
  baselineStartDate?: string;
  baselineEndDate?: string;
  justification?: string;
  scope?: string;
  successCriteria?: string;
  risks?: string;
  strategicAlignment?: string;
  strategicRef?: string;
  fundingSource?: string;
  costType?: string;
  budgetBreakdown?: string;
  kpiTargets?: string;         // JSON: [{ id, name, target, unit }]
  kpiActuals?: string;         // JSON: [{ id, actual }]
  benefitsAchieved?: string;   // JSON: [{ id, actual }]
  workflowStage?: string;
  workflowHistory?: string | ProjectWorkflowStep[];
  currentApprover?: string;
  approverDueDate?: string;
  changeRequestCount?: number;
  pendingApprovalBy?: string;
  submittedBy?: string;
  submittedAt?: string;
  sentBackCount?: number;
  finalDeliverables?: string;
  actualProgress?: number;
  /* Workflow state (F2/F3) */
  assignedApprover?: string;
  delegatedTo?: string;
  delegatedBy?: string;
  delegatedUntil?: string;
  escalatedBy?: string;
  escalationLevel?: string | number;
  escalatedAt?: string;
  escalationReason?: string;
  closureApprovedBy?: string;
  closureApprovedAt?: string;
  reassignmentReason?: string;
  lastReassignedAt?: string;
  returnedReason?: string;
  returnedBy?: string;
  rejectionReason?: string;
  holdReason?: string;
  holdBy?: string;
  cancelledReason?: string;
  pendingBudgetIncrease?: string;
  pendingBudgetIncreaseBy?: string;
  actualStartDate?: string;
  actualEndDate?: string;
  closureNote?: string;
  acceptanceEvidence?: string;
  lessonsLearned?: string;
  sponsorSignOff?: string;
  baselineScope?: string;
  baselineMilestones?: string;
  baselineKpis?: string;
  returnReason?: string;
  projectNumber?: string;
}

export interface ProjectTask {
  id: string;
  assignmentVersion?: number;
  assigneeEmployeeId?: string;
  projectId: string;
  task: string;
  title: string;
  description: string;
  assignee: string;
  dept: string;
  status: string;
  priority: string;
  startDate: string;
  dueDate: string;
  estimatedHrs: number;
  actualHrs: number;
  progress: number;
  phase: string;
  parentTaskId: string;
  isSubtask: boolean;
  dependencies: { taskId: string; type: 'FS' | 'SS' | 'FF' | 'SF' }[];
  attachments: string[];
  comments: { id: string; user: string; text: string; date: string }[];
}

export interface ProjectMilestone {
  id: string;
  projectId: string;
  name: string;
  date: string;
  status: string;
  description: string;
}

export interface Asset {
  id: string;
  name: string;
  cat: string;
  subcat: string;
  dept: string;
  location: string;
  status: string;
  condition: string;
  value: number;
  purchaseDate: string;
  purchaseCost: number;
  supplier: string;
  warranty: string;
  assignedTo: string;
  assignedEmp: string;
  qty: number;
  unit: string;
  minStock: number;
  lastMaint: string;
  nextMaint: string;
  maintInterval: number;
  notes: string;
  image: string;
  qrData?: string;
  usageCount?: number;
  lastInspected?: string;
  safetyExpiry?: string;
  safetyCertStatus?: string;
  /** Excel extra fields */
  invoiceNo?: string;
  expectedLife?: number;
  purchaseYear?: string;
  depreciationRate?: string;
  depreciationExpense?: number;
  assetAccount?: string;
  account?: string;
  netBookValue?: number;
  ageYears?: string;
  createdAt?: string;
  assetTag?: string;
  files?: { name: string; data: string; type: string }[];
}

export interface InventoryTransaction {
  id: string;
  assetId: string;
  type: string;
  qty: number;
  from: string;
  to: string;
  by: string;
  date: string;
  notes: string;
  cost?: number;
}

export interface Supplier {
  name: string;
  cat: string;
  contact: string;
  email: string;
  phone: string;
  status: string;
}

export interface Course {
  id: string;
  name: string;
  type: string;
  instructor: string;
  duration: string;
  capacity: number;
  enrolled: number;
  status: string;
  startDate: string;
  endDate: string;
  price: number;
  revenue: number;
  completion: number;
  location: string;
}

export interface LPO {
  budgetChoice?: import('@/components/modules/RequestBudgetChoice').RequestBudgetChoice;
  id: string;
  supplier: string;
  description: string;
  amount: number;
  status: string;
  date: string;
  dept: string;
  category: string;
  invoiceNo: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  attachments: LPOAttachment[];
  createdBy: string;
  approvedByManager: string;
  approvedByFinance: string;
  managerApproval: 'Pending' | 'Approved' | 'Rejected';
  financeApproval: 'Pending' | 'Approved' | 'Rejected';
  paymentStatus: 'Pending' | 'Processing' | 'Paid';
  closedDate: string;
  files?: { name: string; size: number; type: string }[];
  /**
   * LPO document fields owned by the LPO screen (the single LPO store).
   * Rows created before that screen existed only carry the fields above, so
   * every one of these is optional and derived on read.
   */
  lpoNumber?: string;
  requestId?: string;
  requestTitle?: string;
  docStatus?: 'Draft' | 'Generated' | 'Uploaded';
  vat?: number;
  totalAmount?: number;
  attachmentName?: string;
  attachmentData?: string;
  attachmentType?: string;
  createdByName?: string;
  createdDate?: string;
  generatedBy?: string;
  generatedDate?: string;
  uploadedBy?: string;
  uploadedDate?: string;
  notes?: string;
  requestSubmittedBy?: string;
  lpoSentTo?: string; lpoSentAt?: string; lpoSentBy?: string; sentTo?: string; sentAt?: string; sentBy?: string;
}

export interface BudgetItem {
  dept: string;
  budget: number;
  spent: number;
  color: string;
}

export interface Campaign {
  name: string;
  type: string;
  date: string;
  budget: number;
  spent: number;
  leads: number;
  status: string;
  design: string;
  desc: string;
}

export interface SocialPlatform {
  platform: string;
  followers: number;
  engagement: number;
  posts: number;
  color: string;
}

export interface SocialPost {
  country: string;
  platform: string;
  count: number;
  engagement: number;
  month: number;
  year: number;
}

export interface Trail {
  id: string;
  name: string;
  type: string;
  difficulty: string;
  length: number;
  elevation: number;
  duration: string;
  visitors: number;
  status: string;
  color: string;
  rating: number;
  incidents: number;
}

export interface Ticket {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  assignee: string;
  created: string;
  updated: string;
}

export interface Integration {
  module: string;
  status: string;
  lastSync: string;
  records: number;
  icon: string;
}

export interface HRRequest {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  type: string;
  from: string;
  to: string;
  goOut: string;
  reason: string;
  status: string;
  date: string;
}

export interface SystemUser {
  id: string;
  username: string;
  password: string;
  name: string;
  role: string;
  dept: string;
  email: string;
  status: string;
  lastLogin: string | null;
  avatar: string;
  managerUsername?: string;
  mfaSecret?: string;
  mfaEnabled?: boolean;
}

export interface RequestComment {
  id: string;
  requestId: string;
  user: string;
  userName: string;
  message: string;
  date: string;
}

export interface RequestHistoryEntry {
  action: string;
  user: string;
  userName: string;
  date: string;
  details?: string;
}

export interface ERPRequest {
  id: string;
  title: string;
  description: string;
  category: string;
  targetDept: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: string;
  submittedBy: string;
  submittedName: string;
  submittedDept: string;
  submittedId: string;
  managerName: string;
  managerApproval: 'Pending' | 'Approved' | 'Rejected' | null;
  assignedTo: string | null;
  assignedName: string;
  assignedOfficer: string | null;
  officerName: string;
  deptHeadApproval: 'Pending' | 'Approved' | 'Rejected' | 'Not Required';
  date: string;
  resolvedDate: string | null;
  notes: string;
  type: string;
  attachmentName?: string;
  attachmentData?: string;
  attachmentType?: string;
  attachments?: { name: string; data: string; type: string }[];
  comments: RequestComment[];
  history: RequestHistoryEntry[];
  dueDate?: string;
  progress?: number;
  slaDeadline: string | null;
}

export interface Notification {
  id: string;
  message: string;
  messageAr?: string;
  user: string;
  read: boolean;
  date: string;
  requestId: string;
  type?: string;
  time?: number;
  link?: string;
}

export interface AuditLog {
  time: string;
  user: string;
  action: string;
  module: string;
  ip: string;
}

export interface Fine {
  id: string;
  vehicle: string;
  driver: string;
  amount: number;
  date: string;
  type: string;
  status: string;
  notes: string;
}

export type ModuleId =
  | 'dashboard'
  | 'administration'
  | 'strategy'
  | 'finance'
  | 'hr'
  | 'assets'
  | 'assets-overview'
  | 'assets-register'
  | 'assets-my'
  | 'assets-requests'
  | 'assets-assignments'
  | 'assets-maintenance'
  | 'assets-inspections'
  | 'assets-calendar'
  | 'assets-vendors'
  | 'assets-reports'
  | 'assets-history'
  | 'assets-admin'
  | 'work-orders'
  | 'warranties'
  | 'vendors'
  | 'tags'
  | 'permits'
  | 'calendar'
  | 'notifications'
  | 'journeys'
  | 'maintenance'
  | 'all-assets'
  | 'asset-categories'
  | 'asset-assignments'
  | 'asset-reports'
  | 'asset-settings'
  | 'asset-dashboard'
  | 'marketing'
  | 'marketing-dashboard'
  | 'marketing-campaigns'
  | 'marketing-social'
  | 'marketing-inbox'
  | 'marketing-audiences'
  | 'marketing-leads'
  | 'marketing-requests'
  | 'marketing-gallery'
  | 'marketing-expenses'
  | 'marketing-approvals'
  | 'marketing-reports'
  | 'marketing-vendors'
  | 'marketing-settings'
  | 'events'
  | 'events-dashboard'
  | 'events-all'
  | 'events-workspace'
  | 'events-requests'
  | 'events-registrations'
  | 'events-venues'
  | 'events-vendors'
  | 'events-budget'
  | 'events-safety'
  | 'events-approvals'
  | 'events-reports'
  | 'events-settings'
  | 'it'
  | 'destination'
  | 'rangers'
  | 'destination-dashboard'
  | 'destination-sites'
  | 'destination-rangers'
  | 'destination-incidents'
  | 'destination-fines'
  | 'destination-inspections'
  | 'destination-maintenance'
  | 'destination-facilities'
  | 'destination-budget'
  | 'destination-approvals'
  | 'destination-reports'
  | 'destination-settings'
  | 'exploration'
  | 'exploration-approvals'
  | 'services-my-budget'
  | 'training'
  | 'training-budget'
  | 'projects'
  | 'projects-myprojects'
  | 'projects-mytasks'
  | 'projects-budget'
  | 'projects-approvals'
  | 'projects-audit'
  | 'documents'
  | 'oracle'
  | 'requests'
  | 'adventure'
  | 'services'
  | 'admin'
  | 'employee-grievances'
  | 'hr-announcements'
  | 'employee-strategy'
  | 'designers'
  | 'photographers'
  | 'kpi'
  | 'work-report'
  | 'planner'
  | 'reports'
  | 'procurement'
  | 'accounting'
  | 'finance-requests'
  | 'lpo-system'
  | 'my-budget'
  | 'enterprise-budget'
  | 'client-experience'
  | 'employee-management'
  | 'budget-management'
  | 'device-management'
  | 'help-desk'
  | 'document-management'
  | 'official-letters'
  | 'admin-panel'
  | 'outgoing'
  | 'my-work-reports'
  | 'my-job'
  | 'my-training'
  | 'crm'
  | 'payroll'
  | 'vat'
  | 'notifications-center'
  | 'approvals-inbox'
  | 'delegations'
  | 'services-catalogue'
  | 'department-status'
  /* HRMS sub-navigation */
  | 'hr-dashboard'
  | 'hr-employees'
  | 'hr-documents'
  | 'hr-attendance'
  | 'hr-leave'
  | 'hr-recruitment'
  | 'hr-onboarding'
  | 'hr-performance'
  | 'hr-requests'
  | 'hr-self-service'
  | 'hr-payroll'
  | 'hr-wps'
  | 'hr-approvals'
  | 'hr-calendar'
  | 'hr-executive'
  | 'hr-budget'
  | 'hr-users'
  | 'hr-settings'
  /* IT Management sub-navigation */
  | 'it-dashboard'
  | 'it-tickets'
  | 'it-projects'
  | 'it-digital'
  | 'it-assets'
  | 'it-security'
  | 'it-requests'
  | 'it-calendar'
  | 'it-notifications'
  | 'it-budget'
  | 'it-reports'
  | 'it-settings'
  /* Administration sub-navigation */
  | 'outgoing-letters'
  | 'incoming'
  | 'calendar'
  | 'fac-official'
  | 'approvals';

export interface NavItemChild {
  id: ModuleId;
  label: string;
  labelAr: string;
  icon: string;
  color?: string;
  group?: string;
  children?: NavItemChild[];
}

export interface NavItem extends NavItemChild {
  color: string;
  group: string;
}

export interface SharedFile {
  id: string;
  name: string;
  type: string;
  size: number;
  category: 'excel' | 'pdf' | 'image' | 'other';
  uploadedBy: string;
  uploadedAt: string;
  dataUrl: string;
  parsedData?: Record<string, any>[];
}

export interface PettyCashEntry {
  voucherReference?: string;
  ledgerPosted?: boolean;
  fromVoucher?: boolean;
  ledgerAccountId?: string;
  id?: string;
  type: 'topup' | 'expense';
  amount: number;
  description: string;
  date: string;
  category: string;
  receiptNo: string;
  department?: string;
  files?: { name: string; size: number; type: string; data?: string }[];
  /** Expense approval state. Legacy rows without a value count as Approved. */
  status?: 'Pending Approval' | 'Approved' | 'Rejected';
  /** Float holder named on a replenishment (and the person reimbursed). */
  custodian?: string;
  /** Where the float came from. */
  source?: 'Bank replenishment' | 'Custodian reimbursement';
  submittedBy?: string;
  approvedBy?: string;
  approvedDate?: string;
  rejectionReason?: string;
  /** Fingerprint of the receipt (number/amount/file) used for duplicate checks. */
  receiptHash?: string;
}

/** Month-end physical count signed off against the petty-cash ledger. */
export interface PettyCashReconciliation {
  id?: string;
  /** YYYY-MM */
  month: string;
  countedCash: number;
  systemBalance: number;
  difference: number;
  signedOffBy?: string;
  signedOffDate?: string;
  notes?: string;
}

export interface LPOAttachment {
  name: string;
  size: number;
  category: 'Quotation' | 'Approval' | 'Supporting';
  dataUrl: string;
}

export interface FinanceBudget {
  id: string;
  department: string;
  fiscalYear: number;
  fiscalMonth: number;
  totalAllocated: number;
  usedAmount: number;
  purchasePostingVersion?: number;
  remainingAmount: number;
  pendingAmount: number;
  status: 'Draft' | 'Active' | 'Frozen' | 'Closed' | 'Rejected';
  description: string;
  attachmentName: string;
  attachmentData: string;
  createdBy: string;
  createdAt: string;
  approvedBy: string;
  approvedAt: string;
  files?: { name: string; size: number; type: string }[];
}

export interface BudgetHistoryEntry {
  id: string;
  budgetId: string;
  date: string;
  requestId: string;
  amount: number;
  department: string;
  action: 'Allocation' | 'Deduction' | 'Adjustment' | 'Rollover' | 'Commitment';
  description: string;
  approvedBy: string;
  actualInvoiceId?: string;
  actualInvoiceNo?: string;
  actualAmount?: number;
  actualDate?: string;
  actualBy?: string;
}

export interface FinanceActivity {
  id: string;
  date: string;
  type: 'Budget' | 'LPO' | 'Payment' | 'Invoice' | 'Subscription' | 'Adjustment';
  description: string;
  department: string;
  amount: number;
  user: string;
  details: string;
}

export interface FinanceCalendarEvent {
  description?:string;
  id: string;
  title: string;
  date: string;
  type: 'LPO Deadline' | 'Payment Due' | 'Budget Review' | 'Invoice Submission' | 'Subscription Renewal';
  department: string;
  amount: number;
  status: 'Pending' | 'Completed' | 'Overdue';
}

export interface PurchaseAttachment {
  name: string;
  dataUrl: string;
}

export interface PurchaseRequest {
  id: string;
  facRef?: string;
  itemName: string;
  description: string;
  quantity: number;
  estimatedCost: number;
  totalCost: number;
  department: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Draft' | 'Pending Manager Approval' | 'Approved' | 'Ordered' | 'Received' | 'Rejected';
  requestedBy: string;
  requestedDate: string;
  approvedBy: string;
  approvedDate: string;
  budgetId?: string;
  budgetFiscalYear?: number;
  budgetFiscalMonth?: number;
  attachments: PurchaseAttachment[];
  notes: string;
  files?: { name: string; size: number; type: string }[];
  /** Each delivery, oldest first. Without any, a Received purchase arrived in full (before Dec 2026). */
  receipts?: GoodsReceipt[];
  /* Set on the Purchasing page. */
  hold?: { by: string; at: string; reason: string };
  assignedTo?: string;
  assignedToName?: string;
  supplier?: string;
  lpoNumber?: string;
  deliveryDate?: string;
  paymentTerms?: string;
  quotations?: import('@/lib/purchasing-rules').Quote[];
  singleSourceJustification?: string;
  papers?: { id: string; name: string; by: string; at: string }[];
  comments?: { userName: string; date: string; text: string }[];
  history?: { action: string; userName: string; date: string; details?: string }[];
}

export interface GoodsReceipt {
  id: string; quantity: number; date: string; note: string; by: string; at: string;
  files: { id: string; name: string }[];
  /** How many asset drafts were opened from it. */
  assets: number;
}

export type GoalStatus = 'Not Started' | 'In Progress' | 'Completed' | 'On Hold';

export interface StrategyGoal {
  id: string;
  title: string;
  description: string;
  owner: string;
  ownerDept: string;
  startDate: string;
  endDate: string;
  status: GoalStatus;
  progress: number;
  priority: string;
  createdAt: string;
  updatedAt: string;
  departmentId: string;
  alignment: string;
}

export interface StrategyInitiative {
  id: string;
  goalId: string;
  name: string;
  description: string;
  lead: string;
  department: string;
  budget: number;
  spent: number;
  startDate: string;
  endDate: string;
  status: string;
  progress: number;
  priority: string;
}

export interface StrategyKPI {
  id: string;
  name: string;
  goalId: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  owner: string;
  ownerDept: string;
  frequency: 'Monthly' | 'Quarterly' | 'Annual';
  trend: 'up' | 'down' | 'stable';
  achievementPct: number;
  monthlyValues: number[];
  months: string[];
  year: number;
  createdAt?: string;
  lastReading?: string;
}

export interface StrategyNotification {
  id: string;
  type: string;
  message: string;
  date: string;
  read: boolean;
  goalId?: string;
  kpiId?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  user: string;
  date: string;
  details: string;
  module?: string;
}

export interface DailyWorkEntry {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  designation: string;
  taskTitle: string;
  projectName: string;
  taskDescription: string;
  startDate: string;
  dueDate: string;
  completionDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending' | 'In Progress' | 'Completed' | 'Delayed';
  progress: number;
  hoursWorked: number;
  files: { name: string; size: number; type: string }[];
  comments: string;
  createdAt: string;
}

export interface WorkProjectUpdate {
  id: string;
  empId: string;
  empName: string;
  projectName: string;
  milestone: string;
  progress: number;
  issues: string;
  achievements: string;
  nextPlan: string;
  date: string;
}

export interface WorkReportReview {
  reviewer: string;
  role: 'Manager' | 'Dept Head';
  comments: string;
  rating: number;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Revision';
  date: string;
}

export interface WorkReport {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  designation: string;
  manager: string;
  period: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'half-yearly' | 'annual' | 'custom';
  periodStart: string;
  periodEnd: string;
  entries: string[];
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  delayedTasks: number;
  totalHours: number;
  completionRate: number;
  productivityScore: number;
  overallScore: number;
  aiSummary: string;
  reviews: WorkReportReview[];
  status: 'Draft' | 'Submitted' | 'Manager Review' | 'Dept Head Review' | 'Approved' | 'Rejected';
  createdAt: string;
}

export interface StrategyDashboardStats {
  totalGoals: number;
  inProgress: number;
  completed: number;
  notStarted: number;
  onHold: number;
  totalInitiatives: number;
  initiativesInProgress: number;
  initiativesCompleted: number;
  totalKPIs: number;
  kpisOnTarget: number;
  avgGoalProgress: number;
  totalBudget: number;
  totalSpent: number;
}

export interface AdminAttachment {
  name: string;
  type: string;
  size: number;
  url?: string;
}

export interface AdminComment {
  id: string;
  user: string;
  userName: string;
  text: string;
  date: string;
}

export interface AdminLetter {
  id: string;
  letterNo: string;
  date: string;
  subject: string;
  type: 'Internal' | 'External';
  recipient: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Draft' | 'Pending Manager Approval' | 'Approved' | 'Sent' | 'Received' | 'Archived' | 'Rejected' | 'Returned for Correction' | 'Resubmitted' | 'New' | 'Completed';
  createdBy: string;
  createdByName: string;
  attachments: AdminAttachment[];
  comments: AdminComment[];
  approvalDate?: string;
  approvedBy?: string;
  sentDate?: string;
  direction: 'Outgoing' | 'Incoming';
  senderName?: string;
  senderDept?: string;
  assignTo?: string;
  referenceNo?: string;
  dueDate?: string;
  isConfidential?: boolean;
}

export interface LetterTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  variables: string[];
  createdBy: string;
  createdAt: string;
}

export interface DigitalSignature {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  dataUrl: string;
  signedAt: string;
  ip?: string;
}

export interface LetterAuditEntry {
  id: string;
  letterId: string;
  action: string;
  user: string;
  userName: string;
  date: string;
  details: string;
}

export interface AdvancedLetter extends AdminLetter {
  body: string;
  signatures: DigitalSignature[];
  qrData: string;
  templateId?: string;
  mailMergeData?: Record<string, string>;
  auditTrail: LetterAuditEntry[];
  archivedAt?: string;
  tags: string[];
  cc: string[];
  bcc: string[];
  closing?: string;
  signatoryName?: string;
  signatoryPosition?: string;
  arRef?: string;
  arDate?: string;
  submittedAt?: string;
  rejectionReason?: string;
  revisionComment?: string;
  isConfidential?: boolean;
  requestedBy?: string;
  managerAssignedTo?: string;
  internalName?: string;
  /** Counts the saves; the server refuses a save made on an older copy. */
  rev?: number;
  /** The OUT number an old incoming letter was given by mistake, shown beside its own number. */
  issuedNo?: string;
  /** The random code behind the letter's QR. The server gives it when the letter is signed. */
  checkCode?: string;
  /** Incoming: what the General Manager or the Administration manager asked for. The server writes who and when. */
  instruction?: string;
  instructionBy?: string;
  instructionAt?: string;
  /** Incoming: the department that answers, and the departments that get a copy. */
  respDept?: string;
  copyTo?: string[];
  /** Outgoing: the number of the incoming letter it answers. */
  threadId?: string;
  /** Outgoing: the proof that the letter arrived. */
  delivery?: { method: string; receivedBy: string; date: string; note?: string; by?: string; at?: string };
}

export interface AdminMeeting {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  onlineLink?: string;
  meetingType?: 'Internal' | 'External' | 'Online';
  momType?: 'Internal' | 'Management' | 'Project' | 'Client' | 'Operations' | 'Other';
  refNo?: string;
  project?: string;
  confidential?: boolean;
  organizer: string;
  participants: string[];
  agenda: string;
  attachments: AdminAttachment[];
  status: 'Scheduled' | 'Confirmed' | 'In Progress' | 'Completed' | 'Minutes Pending' | 'Submitted' | 'Closed' | 'Cancelled';
  minutes?: string;
  attendance: { name: string; status: 'Present' | 'Absent' | 'Late' | 'Apologies' }[];
  reminderSent: boolean;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: number;
  notes?: string;
  priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
  recurrence?: 'None' | 'Daily' | 'Weekly' | 'Biweekly' | 'Monthly';
  recurrenceEndDate?: string;
  department?: string;
  createdBy?: string;
  createdAt?: string;
  history?: { action: string; user: string; date: string }[];
  /* ── Minutes of Meeting (structured MoM) — additive optional ── */
  endTime?: string;
  chairperson?: string;
  externalParticipants?: string[];
  agendaItems?: MeetingAgendaItem[];
  mom?: MeetingMinutes;
  /** The committee that meets (an `office_records` id). */
  committeeId?: string;
}

export interface AdminActionItem {
  id: string;
  meetingId: string;
  description: string;
  assignee: string;
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Pending' | 'In Progress' | 'Completed' | 'Overdue' | 'Cancelled';
  completedAt?: string;
  notes?: string;
  remarks?: string;
  startDate?: string;
  progress?: number;
  agendaId?: string;
  agendaRef?: string;
  createdFromMinutes?: boolean;
}

export interface AdminDocument {
  id: string;
  name: string;
  type: string;
  category: string;
  uploadedBy: string;
  uploadDate: string;
  size: number;
  status: string;
  description: string;
  tags: string[];
  attachments?: AdminAttachment[];
}

/** One class in the Administration file plan (Records & Retention). */
export interface AdminRecordClass {
  id: string;
  code: string;
  name: string;
  examples: string;
  keepFor: string;
  /** Archive, Destroy, Review or Keep for ever. */
  keepThen: string;
  itemsDue: number;
  owner: string;
  status: 'Active' | 'Disposal review' | 'On legal hold' | 'Draft' | 'Archived';
  notes?: string;
  certificateNo?: string;
  hold?: { by: string; at: string; reason: string };
  history?: { id: string; action: string; user: string; date: string; details: string }[];
  updatedAt?: string;
}

export interface AdminTask {
  id: string;
  name: string;
  assignee: string;
  priority: string;
  status: string;
  dueDate: string;
  dept: string;
}

export type AdminNotification = {
  id: string;
  type: string;
  message: string;
  date: string;
  read: boolean;
  link?: string;
};

export interface AttendanceRecord {
  id: string;
  empId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  totalHours: number;
  late: boolean;
  early: boolean;
  overtime: number;
  status: 'Present' | 'Late' | 'Absent' | 'Half Day';
}

export interface EmpLeaveBalance {
  annual: { total: number; used: number; pending: number };
  sick: { total: number; used: number; pending: number };
  emergency: { total: number; used: number; pending: number };
  unpaid: { total: number; used: number; pending: number };
}

/**
 * One employee's entitlements as the `leave_balances` table holds them: the
 * buckets are JSON columns, so a row read back can carry them as objects or as
 * the text sql.js stored. `used` and `pending` belong to the leave ledger;
 * `total` is the entitlement HR administration grants.
 */
export interface LeaveBalanceRow {
  id: string;
  empId: string;
  empName?: string;
  dept?: string;
  year?: string;
  annual?: EmpLeaveBalance['annual'] | string | null;
  sick?: EmpLeaveBalance['sick'] | string | null;
  emergency?: EmpLeaveBalance['emergency'] | string | null;
  unpaid?: EmpLeaveBalance['unpaid'] | string | null;
  updatedAt?: string;
}

export interface LeaveRequest {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  type: 'Annual Leave' | 'Sick Leave' | 'Emergency Leave' | 'Unpaid Leave';
  from: string;
  to: string;
  days: number;
  reason: string;
  description?: string;
  status: 'Pending' | 'Manager Approved' | 'HR Reviewed' | 'Approved' | 'Rejected';
  managerApproval: { by: string; date: string; } | null;
  hrReview: { by: string; date: string; } | null;
  /** Only leave in the peak season needs it. The server writes it. */
  gmApproval?: { by: string; date: string; } | null;
  submittedBy: string;
  submittedDate: string;
  files?: { name: string; size: number; type: string }[];
}

export interface HRServiceRequest {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  type: 'Salary Certificate' | 'Experience Letter' | 'Attendance Correction' | 'Data Update' | 'Onboarding' | 'Resignation';
  details: string;
  status: 'Pending' | 'Manager Approved' | 'HR Processing' | 'Completed' | 'Rejected';
  requiresManager: boolean;
  managerApproval: { by: string; date: string; } | null;
  hrApproval: { by: string; date: string; } | null;
  submittedBy: string;
  submittedDate: string;
  completedDate: string;
  files?: { name: string; size: number; type: string }[];
}

export interface JobPosting {
  id: string;
  title: string;
  department: string;
  requiredSkills: string[];
  experience: string;
  type: 'Full-time' | 'Part-time' | 'Contract';
  openings: number;
  salaryRange: string;
  status: 'Open' | 'Closed' | 'On Hold';
  postedBy: string;
  postedDate: string;
  description: string;
  files?: { name: string; size: number; type: string }[];
}

export interface Candidate {
  id: string;
  jobId: string;
  name: string;
  email: string;
  phone: string;
  cvName: string;
  cvData: string;
  interviewDate: string;
  interviewStatus: 'New' | 'Shortlisted' | 'Interviewed' | 'Offer Made' | 'Hired' | 'Rejected';
  feedback: string;
  rating: number;
  appliedDate: string;
  description?: string;
  files?: { name: string; size: number; type: string }[];
}

export interface SalaryStructure {
  id: string;
  empId: string;
  basic: number;
  housing: number;
  transport: number;
  otherAllowances: number;
  deductions: number;
  netSalary: number;
  effectiveFrom: string;
  currency?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MonthlyPayroll {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  month: number;
  year: number;
  basic: number;
  allowances: number;
  overtime: number;
  bonus: number;
  deductions: number;
  netPay: number;
  status: 'Draft' | 'Processed' | 'Paid';
  paymentDate: string;
  slipData: string;
  description?: string;
  files?: { name: string; size: number; type: string }[];
}

export interface PerformanceReview {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  month: number;
  year: number;
  kpiScore: number;
  managerFeedback: string;
  rating: 'Excellent' | 'Good' | 'Average' | 'Needs Improvement';
  targetsAchieved: number;
  targetsTotal: number;
  reviewedBy: string;
  reviewDate: string;
  description?: string;
  files?: { name: string; size: number; type: string }[];
}

export interface HRActivity {
  id: string;
  date: string;
  type: 'Employee' | 'Leave' | 'Payroll' | 'Document' | 'Request' | 'Recruitment' | 'Attendance';
  description: string;
  user: string;
  details: string;
}

export interface HRCalendarEvent {
  id: string;
  title: string;
  date: string;
  /** HR's own calendar offers these plus anything an editor types by hand. */
  type: 'Leave' | 'Birthday' | 'Contract Renewal' | 'Interview' | 'Training' | 'Review' | 'Meeting';
  empId: string;
  empName: string;
  details: string;
}

export interface ApprovalAction {
  by: string;
  date: string;
  comment: string;
}

export interface AssetRequest {
  id: string;
  empId: string;
  empName: string;
  dept: string;
  assetCat: string;
  assetType: string;
  quantity: number;
  purpose: string;
  requiredDate: string;
  returnDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'REQ_SUB' | 'PEND_DEPT' | 'DEPT_REJ' | 'PEND_FINAL' | 'APPROVED' | 'FINAL_REJ' | 'ISSUED' | 'RETURNED';
  /** Department Head who must review first */
  deptHead: string;
  deptHeadApproval: ApprovalAction | null;
  /** Final Approval Manager who gives final sign-off */
  finalManager: string;
  finalApproval: ApprovalAction | null;
  attachment: string;
  tripName: string;
  submittedBy: string;
  submittedDate: string;
  issuedDate: string;
  returnedDate: string;
  /** Timeline tracking */
  timeline: {
    createdAt: string;
    deptReviewedAt: string;
    finalActionedAt: string;
  };
  /** Audit log for workflow actions */
  auditLog: Array<{
    action: string;
    user: string;
    date: string;
    comment: string;
  }>;
}

export interface AssetIssueRecord {
  id: string;
  requestId: string;
  assetId: string;
  assetName: string;
  empName: string;
  tripName: string;
  qty: number;
  issueDate: string;
  returnDate: string;
  returnedDate: string;
  conditionBefore: string;
  conditionAfter: string;
  notes: string;
}

export interface AssetInspection {
  id: string;
  assetId: string;
  assetName: string;
  inspector: string;
  date: string;
  condition: string;
  findings: string;
  action: string;
  nextInspection: string;
  status: 'Pass' | 'Fail' | 'Requires Repair';
}

export interface AssetHistoryEntry {
  id: string;
  assetId: string;
  assetName: string;
  action: string;
  user: string;
  date: string;
  details: string;
}

export type HRReqType =
  | 'Visa Renewal' | 'Visa Cancellation' | 'Emirates ID Renewal' | 'Emirates ID Replacement'
  | 'Passport Update' | 'Passport Renewal' | 'Labour Card Renewal' | 'Medical Test Request'
  | 'Medical Insurance Request' | 'Salary Certificate' | 'No Objection Certificate (NOC)'
  | 'Employment Certificate' | 'Leave Balance Letter' | 'Bank Letter' | 'Experience Certificate'
  | 'Family Visa Request' | 'Dependent Visa Request' | 'Change Personal Information'
  | 'Change Bank Account' | 'Update Emergency Contact' | 'Uniform Request'
  | 'Business Card Request' | 'HR General Request' | 'Other Request';

export type HRReqPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type HRReqStatus = 'Draft' | 'Submitted' | 'HR Review' | 'Manager Approval' | 'Approved' | 'In Progress' | 'Completed' | 'Closed' | 'Rejected';

export interface HRDocRequest {
  id: string;
  reqNo: string;
  empId: string;
  empName: string;
  dept: string;
  designation: string;
  type: HRReqType;
  subject: string;
  description: string;
  priority: HRReqPriority;
  requiredDate: string;
  attachments: { name: string; size: number; type: string; data: string }[];
  remarks: string;
  status: HRReqStatus;
  rejectionReason: string;
  hrReview: { by: string; date: string; comment: string } | null;
  managerApproval: { by: string; date: string; comment: string } | null;
  submittedBy: string;
  submittedDate: string;
  completedDate: string;
  comments: { by: string; date: string; text: string }[];
}

export type DocCategory =
  | 'Identity Documents' | 'Employment Documents' | 'HR Documents'
  | 'Education' | 'Personal Documents' | 'Other Documents';

export interface EmployeeDocument {
  id: string;
  empId: string;
  name: string;
  category: string;
  type: string;
  docNumber: string;
  issueDate: string;
  expiryDate: string;
  uploadedBy: string;
  uploadDate: string;
  fileSize: number;
  version: number;
  status: string;
  notes: string;
  data: string;
  /* Employee file management (private storage) */
  employeeName?: string;
  fileName?: string;
  fileType?: string;
  description?: string;
  uploadedById?: string;
  previousId?: string;
  replacedBy?: string;
  deletedAt?: string;
  hasFile?: boolean;
}


/* ═════════════════════════════════════════════════════════════════════════════════
   NEWER DOMAIN TYPES (reconstructed from usage; shared across modules)
   ═════════════════════════════════════════════════════════════════════════════════ */

/* ─────────────────────────── Payroll (WPS) ─────────────────────────── */

export type WpsPayslipStatus = 'Draft' | 'Released' | 'Paid';

export interface PayrollRun {
  id: string;
  runNo: string;
  frequency: 'Monthly' | 'Weekly' | 'BiWeekly';
  periodStart: string;
  periodEnd: string;
  salaryMonth?: string;
  status: 'Draft' | 'Calculated' | 'Released' | 'Paid' | 'Closed';
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  employeeCount: number;
  currency?: string;
  notes?: string;
  releasedAt?: string;
  paidAt?: string;
  wpsFileRef?: string;
  payDate?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Payslip {
  id: string;
  runId: string;
  empId: string;
  empName: string;
  periodStart: string;
  periodEnd: string;
  basic: number;
  housing: number;
  transport: number;
  otherAllowances: number;
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  currency: string;
  paymentMethod: string;
  status: WpsPayslipStatus;
  bankAccount?: string;
  wageProtectionSystemRef?: string;
  releasedAt?: string;
  paidAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WPSRecord {
  empId: string;
  empName: string;
  ibanOrAccount: string;
  amount: number;
  currency: string;
  salaryMonth: string;
}

/* ─────────────────────────── CRM ─────────────────────────── */

export type LeadStatus = 'New' | 'Contacted' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Closed Won' | 'Closed Lost' | 'Nurturing';
export type OpportunityStage = 'Prospecting' | 'Qualification' | 'Needs Analysis' | 'Proposal' | 'Negotiation' | 'Closed Won' | 'Closed Lost';

export interface Lead {
  id: string;
  leadNo: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  status: LeadStatus;
  owner: string;
  estimatedValue: number;
  probability: number;
  notes: string;
  lastContacted?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Opportunity {
  id: string;
  oppNo: string;
  leadId?: string;
  customerName: string;
  customerCompany?: string;
  contactEmail?: string;
  contactPhone?: string;
  stage: OpportunityStage;
  amount: number;
  probability: number;
  expectedCloseDate: string;
  owner: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteItem {
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface Quote {
  id: string;
  quoteNo: string;
  opportunityId?: string;
  customerName: string;
  customerCompany?: string;
  items: QuoteItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Rejected';
  validUntil: string;
  createdBy: string;
  sentAt?: string;
  createdAt: string;
}

/* ─────────────────────────── VAT (UAE) ─────────────────────────── */

export type VATRate = 0 | 5;
export type VATCode = 'STANDARD' | 'ZERO' | 'EXEMPT' | 'OUTSIDE' | 'RCM' | 'IMPORT' | 'IMPORT_ADJUSTMENT' | 'TOURIST_REFUND';

export interface VATTransaction {
  taxCode?: VATCode;
  emirate?: string;
  recoverablePercent?: number;
  recoverableVAT?: number;
  adjustment?: number;
  sourceTable?: string;
  sourceId?: string;
  invoiceId?: string;
  sourceDate?: string;
  currency?: string;
  reviewRequired?: boolean; metadataVersion?: number;
  issues?: string[];
  evidenceReference?: string;
  partyTRN?: string;

  id: string;
  date: string;
  type: 'Sale' | 'Purchase';
  reference: string;
  customerSupplier: string;
  taxableAmount: number;
  vatRate: VATRate;
  vatAmount: number;
  totalAmount: number;
  journalEntryId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VATReturn {
  id: string;
  periodStart: string;
  periodEnd: string;
  standardRatedSales: number;
  zeroRatedSales: number;
  exemptSales: number;
  totalSales: number;
  standardRatedPurchases: number;
  zeroRatedPurchases: number;
  exemptPurchases: number;
  totalPurchases: number;
  outputVAT: number;
  inputVAT: number;
  netVAT: number;
  status: 'Draft' | 'In Review' | 'Approved' | 'Filed';
  trn?: string;
  summary?: string;
  filedAt?: string;
  filedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/* ─────────────────────────── Accounting ─────────────────────────── */

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
export type AccountUsage = 'Posting' | 'Group';

export interface ChartOfAccount {
  id: string;
  code: string;
  name: string;
  nameAr?: string;
  type: AccountType;
  parentId?: string;
  usageType?: AccountUsage;
  openingBalance: number;
  currency?: string;
  description?: string;
  isActive?: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Operational ledger. Journal entries post here, never to the chart of
 * accounts. Each ledger is linked to one chart-of-accounts classification.
 */
export interface Ledger {
  id: string;
  code: string;
  name: string;
  nameAr?: string;
  type: AccountType;
  chartOfAccountId: string;
  currency?: string;
  description?: string;
  openingBalance: number;
  isActive?: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface JournalLine {
  accountId: string;
  accountCode?: string;
  accountName?: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  voucherKind?: import('@/lib/document-number').FacVoucherKind;
  id: string;
  entryNo?: string;
  date: string;
  reference?: string;
  description?: string;
  lines: JournalLine[];
  totalDebit?: number;
  totalCredit?: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  approvedBy?: string;
  approvedAt?: string;
  postedBy?: string;
  postedAt?: string;
  reversedBy?: string;
  reversedAt?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TrialBalanceRow {
  accountId: string;
  accountCode: string;
  accountName: string;
  type: AccountType;
  debit: number;
  credit: number;
  balance: number;
}

export interface FinancialStatement {
  periodStart: string;
  periodEnd: string;
  currency: string;
  accounts: ChartOfAccount[];
  debits: number;
  credits: number;
  net: number;
}

/* ─────────────────────────── Minutes of Meeting ─────────────────────────── */

export type MomStatus = 'None' | 'Draft' | 'Submitted for Approval' | 'Approved' | 'Returned for Correction' | 'Finalized';

export interface MeetingAgendaItem {
  id?: string;
  no: number;
  topic: string;
  presentedBy: string;
  objective?: string;
  discussion: string;
}

export interface MomHistoryEntry {
  action: string;
  user: string;
  date: string;
  comment?: string;
}

export interface MeetingMinutes {
  status: MomStatus;
  summary: string;
  keyPoints: string;
  issues: string;
  risks: string;
  pending: string;
  comments: string;
  decisions: { id?: string; agendaId?: string; text: string }[];
  history: MomHistoryEntry[];
  recordedBy?: string;
  recordedAt?: string;
  submittedBy?: string;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewComment?: string;
}

/* ─────────────────────────── Project governance & workflow ─────────────────────────── */

export type ProjectRole =
  | 'project-admin' | 'final-approver' | 'dept-manager' | 'finance-reviewer'
  | 'strategic-reviewer' | 'project-manager' | 'project-creator' | 'team-member';

export type StageCondition = 'always' | 'ifFinance' | 'ifStrategic' | 'ifBudgetOverThreshold';

export interface ProjectWorkflowStage {
  id: string;
  name: string;
  order: number;
  approverRole: ProjectRole;
  condition: StageCondition;
  terminal?: boolean;
}

export interface ProjectWorkflowConfig {
  id: string;
  name: string;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
  stages: ProjectWorkflowStage[];
}

export interface ProjectWorkflowStep {
  stage: string;
  stageName: string;
  action: string;
  actor: string;
  actorRole?: string;
  reason?: string;
  comment?: string;
  fromStatus?: string;
  toStatus?: string;
  date: string;
}

export type ProjectApprovalStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Recorded' | 'Cancelled';
export type ProjectPaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid';

export interface ProjectCostLine {
  id: string;
  projectId: string;
  description: string;
  category: string;
  qty: number;
  uom: string;
  unitPrice: number;
  discountPct: number;
  vatPct: number;
  subtotal: number;
  discountAmount: number;
  taxable: number;
  vatAmount: number;
  total: number;
  supplier: string;
  poRef: string;
  invoiceRef: string;
  expenseDate?: string;
  approvalStatus: ProjectApprovalStatus;
  paymentStatus: ProjectPaymentStatus;
  paidAmount?: number;
  notes?: string;
  attachmentRef?: string;
  attachments?: { name: string; size: number; type: string; dataUrl?: string }[];
  enteredBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectApproval {
  id: string;
  projectId: string;
  stage?: string;
  stageName?: string;
  action?: string;
  approver?: string;
  approverRole?: string;
  actor?: string;
  actorRole?: string;
  refType?: string;
  refId?: string;
  decision?: 'Approved' | 'Rejected' | 'Returned' | 'Pending';
  comment?: string;
  notes?: string;
  reason?: string;
  date?: string;
  createdAt?: string;
}

export interface ProjectActivityLog {
  id: string;
  projectId: string;
  user: string;
  action: string;
  details: string;
  date: string;
}

export interface ProjectReview {
  id: string;
  projectId: string;
  stageId: string;
  stageName: string;
  action: string;
  actor: string;
  actorRole?: string;
  reason?: string;
  comment?: string;
  fromStage: string;
  toStage: string;
  fromStatus: string;
  toStatus: string;
  prevValue?: string;
  newValue?: string;
  date: string;
}

export interface ProjectChangeRequest {
  id: string;
  projectId: string;
  type: 'Scope' | 'Schedule' | 'Budget' | 'Milestone' | 'KPI';
  title: string;
  description?: string;
  requestedBy: string;
  requestedAt: string;
  impactScope?: string;
  impactSchedule?: string;
  impactBudget?: string;
  impactRisk?: string;
  proposedStartDate?: string;
  proposedEndDate?: string;
  proposedBudget?: number;
  originalValues?: string;
  newValues?: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
}

export interface ProjectKpi {
  id: string;
  name: string;
  target: number;
  unit: string;
  actual: number;
}
