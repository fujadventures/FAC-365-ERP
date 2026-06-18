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
  status: string;
  priority: string;
  budget: number;
  spent: number;
  completion: number;
  pm: string;
  dept: string;
  startDate: string;
  endDate: string;
  team: string[];
  desc: string;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  task?: string;
  title?: string;
  assignee: string;
  status: string;
  priority: string;
  dueDate: string;
  estimatedHrs: number;
  actualHrs: number;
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
  | 'admin';

export interface NavItem {
  id: ModuleId;
  label: string;
  labelAr: string;
  icon: string;
  color: string;
  group: string;
}

export interface PettyCashEntry {
  type: 'topup' | 'expense';
  amount: number;
  description: string;
  date: string;
  category: string;
  receiptNo: string;
  department?: string;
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
  module: string;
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
  status: 'Draft' | 'Pending Manager Approval' | 'Approved' | 'Sent' | 'Archived' | 'Rejected' | 'Returned for Correction' | 'Resubmitted';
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

export interface AdminMeeting {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  organizer: string;
  participants: string[];
  agenda: string;
  attachments: AdminAttachment[];
  status: 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
  minutes?: string;
  attendance: string[];
  reminderSent: boolean;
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
  status: 'Pending' | 'Manager Approved' | 'HR Reviewed' | 'Approved' | 'Rejected';
  managerApproval: { by: string; date: string; } | null;
  hrReview: { by: string; date: string; } | null;
  submittedBy: string;
  submittedDate: string;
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
  status: 'Pending' | 'Manager Approved' | 'Asset Admin Review' | 'Approved' | 'Issued' | 'Rejected' | 'Returned';
  managerApproval: { by: string; date: string } | null;
  assetAdminApproval: { by: string; date: string } | null;
  attachment: string;
  tripName: string;
  submittedBy: string;
  submittedDate: string;
  issuedDate: string;
  returnedDate: string;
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
