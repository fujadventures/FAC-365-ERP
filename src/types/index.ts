export type AccessLevel = 'admin' | 'edit' | 'view' | 'none';

export interface Employee {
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
}

export interface ProjectTask {
  id: string;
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
  | 'permits'
  | 'marketing'
  | 'it'
  | 'destination'
  | 'rangers'
  | 'exploration'
  | 'training'
  | 'projects'
  | 'documents'
  | 'oracle'
  | 'requests'
  | 'adventure'
  | 'services'
  | 'admin'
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
  | 'lpo-system';

export interface NavItem {
  id: ModuleId;
  label: string;
  labelAr: string;
  icon: string;
  color: string;
  group: string;
  children?: { id: ModuleId; label: string; labelAr: string; icon: string }[];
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
  type: 'topup' | 'expense';
  amount: number;
  description: string;
  date: string;
  category: string;
  receiptNo: string;
  department?: string;
  files?: { name: string; size: number; type: string }[];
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
  remainingAmount: number;
  pendingAmount: number;
  status: 'Active' | 'Frozen' | 'Closed';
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
  action: 'Allocation' | 'Deduction' | 'Adjustment' | 'Rollover';
  description: string;
  approvedBy: string;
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
  attachments: PurchaseAttachment[];
  notes: string;
  files?: { name: string; size: number; type: string }[];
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
  status: 'Draft' | 'Pending Manager Approval' | 'Approved' | 'Sent' | 'Archived' | 'Rejected' | 'Returned for Correction' | 'Resubmitted' | 'New' | 'Completed';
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
  requestedBy?: string;
  managerAssignedTo?: string;
  internalName?: string;
}

export interface AdminMeeting {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  onlineLink?: string;
  meetingType?: 'Internal' | 'External' | 'Online';
  organizer: string;
  participants: string[];
  agenda: string;
  attachments: AdminAttachment[];
  status: 'Scheduled' | 'Confirmed' | 'In Progress' | 'Completed' | 'Minutes Pending' | 'Submitted' | 'Closed' | 'Cancelled';
  minutes?: string;
  attendance: { name: string; status: 'Present' | 'Absent' | 'Late' }[];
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
}

export interface AdminActionItem {
  id: string;
  meetingId: string;
  description: string;
  assignee: string;
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Pending' | 'In Progress' | 'Completed' | 'Overdue';
  completedAt?: string;
  notes?: string;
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
  type: 'Leave' | 'Birthday' | 'Contract Renewal' | 'Interview' | 'Training';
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
  category: DocCategory;
  type: string;
  docNumber: string;
  issueDate: string;
  expiryDate: string;
  uploadedBy: string;
  uploadDate: string;
  fileSize: number;
  version: number;
  status: 'Active' | 'Expired' | 'Expiring Soon';
  notes: string;
  data: string;
}
