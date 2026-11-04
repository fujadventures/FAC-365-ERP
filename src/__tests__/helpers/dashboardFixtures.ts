import type { Chart, Metric, Snapshot } from '@/lib/manager-model';
import type { HomeItem, HomeSnapshot } from '@/lib/employee-home-model';

/* Deterministic fixtures for the current dashboard UI.
   They describe the exact server contract both dashboards consume, so the
   tests assert rendering of real payloads instead of removed legacy markup. */

export const MANAGER_VIEWER = {
  username: 'boss',
  name: 'Manager Test',
  role: 'Super Admin',
  dept: 'Finance',
  modules: ['dashboard', 'finance', 'projects', 'hr', 'requests', 'administration', 'strategy', 'services', 'assets'],
  approveModules: ['finance', 'projects', 'hr', 'requests'],
};

const metric = (id: string, label: string, value: number | null, module: string, note: string, unit?: string): Metric => ({ id, label, value, module, note, unit });

export const MANAGER_METRICS: Metric[] = [
  metric('approvals', 'Pending approvals', 4, 'requests', 'Recorded workflow requests'),
  metric('overdue-tasks', 'Overdue tasks', 3, 'projects', 'Open tasks past due'),
  metric('active-projects', 'Active projects', 2, 'projects', 'Recorded active delivery'),
  metric('utilization', 'Budget used', 62.5, 'finance', 'Actual expenditure against budget', '%'),
  metric('employees', 'Total Employees', 42, 'hr', 'Active workforce records'),
  metric('departments', 'Total Departments', 2, 'administration', 'Authorized departments'),
  metric('budget', 'Approved budget', 1_000_000, 'finance', 'Approved database budgets', 'AED'),
  metric('spent', 'Actual expenditure', 625_000, 'finance', 'Recorded spending only', 'AED'),
  metric('overdue-projects', 'Overdue projects', 1, 'projects', 'Projects past their end date'),
  metric('risks', 'Open risks', 2, 'projects', 'Recorded high or critical risks'),
  metric('tasks', 'Open tasks', 9, 'projects', 'Tasks still in progress'),
  metric('kpi', 'KPI achievement', 78.4, 'strategy', 'Recorded targets and actuals', '%'),
  metric('attendance', 'Attendance records', 510, 'hr', 'Attendance rows in period'),
  metric('permits', 'Permit applications', 5, 'services', 'Recorded permit applications'),
  metric('assets', 'Registered assets', 63, 'assets', 'Asset register rows'),
  metric('milestones', 'Upcoming milestones', 2, 'projects', 'Dated milestones in window'),
];

export const MANAGER_DEPARTMENTS = [
  {
    id: 'dept-fin', name: 'Finance', head: 'Sara Employee', module: 'finance',
    employees: 12, active: 2, completed: 4, pending: 3, overdue: 1,
    budget: 600_000, spent: 375_000, utilization: 62.5, achievement: 78.4,
    risks: 1, approvals: 2, score: 78.4, status: 'On Track',
    projects: {}, tasks: {}, severity: {},
  },
  {
    id: 'dept-hr', name: 'Human Resources', head: 'Khalid Staff', module: 'hr',
    employees: 30, active: 0, completed: 1, pending: 6, overdue: 2,
    budget: 400_000, spent: 250_000, utilization: 62.5, achievement: null,
    risks: 1, approvals: 2, score: null, status: 'Needs Attention',
    projects: {}, tasks: {}, severity: {},
  },
];

export const MANAGER_CHARTS: Chart[] = [
  {
    id: 'task-trend', title: 'Task trend', subtitle: 'Recorded task movement',
    kind: 'line', unit: undefined, module: 'projects',
    labels: ['Aug', 'Sep', 'Oct'],
    series: [{ id: 'open', label: 'Open', values: [4, 7, 9] }],
  },
  {
    id: 'budget', title: 'Budget by department', subtitle: 'Approved budgets',
    kind: 'bar', unit: 'AED', module: 'finance',
    labels: ['Finance', 'Human Resources'],
    departments: ['dept-fin', 'dept-hr'],
    series: [{ id: 'budget', label: 'Budget', values: [600_000, 400_000] }],
  },
  {
    id: 'attendance', title: 'Attendance', subtitle: 'Recorded attendance',
    kind: 'bar', unit: undefined, module: 'hr',
    labels: [], series: [], unavailable: 'No recorded attendance for this period',
  },
];

export function managerSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    generatedAt: '2026-10-24T12:00:00Z',
    today: '2026-10-24',
    filters: { period: '2026-10', department: 'all', projectStatus: 'all', taskStatus: 'all', employeeStatus: 'all' },
    rules: { overdueCritical: 5, riskCritical: 1, kpiAttention: 80, approvalDays: 5, dueDays: 30 },
    departments: MANAGER_DEPARTMENTS,
    options: [{ id: 'dept-fin', name: 'Finance' }, { id: 'dept-hr', name: 'Human Resources' }],
    metrics: MANAGER_METRICS,
    charts: MANAGER_CHARTS,
    approvals: [{
      id: 'REQ-9', title: 'Laptop request', module: 'requests', department: 'Finance',
      status: 'Pending', date: '2026-10-20', owner: 'Sara Employee', days: 4,
    }],
    alerts: [{
      id: 'AL-1', title: 'Overdue project: Facility Upgrade', module: 'projects',
      department: 'Finance', status: 'Delayed', date: '2026-10-18', severity: 'Critical',
    }],
    activity: [{
      id: 'AC-1', title: 'Request approved', module: 'requests',
      department: 'Finance', status: 'Approved', date: '2026-10-23', owner: 'Sara Employee',
    }],
    projects: [{
      id: 'PRJ-1', title: 'Facility Upgrade', module: 'projects', department: 'Finance',
      status: 'Delayed', date: '2026-10-01', owner: 'Sara Employee', progress: 46,
    }],
    milestones: [],
    overdueTasks: [{
      id: 'TSK-1', title: 'Close October ledger', module: 'projects', department: 'Finance',
      status: 'In Progress', date: '2026-10-10', owner: 'Khalid Staff',
    }],
    permitActions: [],
    assetsDue: [],
    summaries: {
      finance: { budget: 1_000_000, spent: 625_000, remaining: 375_000, utilization: 62.5, pettyCash: 5_000, overruns: 1 },
      projects: { total: 3, active: 2, completed: 1, delayed: 1, atRisk: 1, tasks: 9, done: 6, overdue: 3, completion: 46 },
      hr: { employees: 42, present: 38, leavePending: 2, attendanceRecorded: 510 },
      permits: { total: 5, pending: 2, rejected: 0, underReview: 1, missingDocuments: 1, processingDays: 3 },
      assets: { total: 63, inService: 55, maintenance: 4, workOrders: 3, overdue: 1, maintenanceCost: 12_000 },
      strategy: { total: 8, onTarget: 5, belowTarget: 3, achievement: 78.4, evidencePending: 2, evidenceApproval: 1 },
    },
    issues: ['Attendance source is partially unavailable for 2 departments.'],
    modules: [...MANAGER_VIEWER.modules],
    currency: 'AED',
    ...overrides,
  };
}

export const EMPLOYEE_VIEWER = {
  id: 'U-EMP1',
  username: 'emp1',
  name: 'Sara Employee',
  role: 'Employee',
  dept: 'Finance',
  email: 'emp@example.com',
};

export const homeItem = (id: string, extra: Partial<HomeItem> = {}): HomeItem => ({
  id,
  source: 'requests',
  module: 'requests',
  title: `Request ${id}`,
  status: 'Pending GM Approval',
  priority: 'High',
  due: '2026-10-25',
  updated: '2026-10-24',
  next: 'Track the current workflow stage',
  owner: 'Administration',
  kind: 'request',
  personal: true,
  ...extra,
});

export function employeeSnapshot(items: HomeItem[] = [], overrides: Partial<HomeSnapshot> = {}): HomeSnapshot {
  return {
    viewerId: EMPLOYEE_VIEWER.id,
    modules: ['requests', 'projects', 'hr'],
    today: '2026-10-25',
    generatedAt: '2026-10-25T08:00:00Z',
    items,
    sources: [
      { name: 'Requests', state: 'available' },
      { name: 'Attendance exceptions', state: 'unavailable' },
    ],
    identityLinked: true,
    ...overrides,
  };
}
