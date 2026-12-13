import React from 'react';
import { vi } from 'vitest';
import type { Employee, EmployeeDocument, ModuleId, SystemUser, Project, Course, Campaign, FinanceBudget, SharedFile, ERPRequest, Notification } from '@/types';

export const mockSetActiveModule = vi.fn();
export const mockOpenReqModal = vi.fn();

export interface MockUser extends SystemUser {
  mfaSecret?: string;
}

export const mockManagerUser: MockUser = {
  id: 'U-MGR1',
  username: 'manager1',
  name: 'Ahmed Manager',
  role: 'Manager',
  dept: 'Administration',
  email: 'manager@example.com',
  password: 'manager123',
  status: 'Active',
  lastLogin: null,
  avatar: '',
};

export const mockSuperAdminUser: MockUser = {
  id: 'U-ADMIN1',
  username: 'admin1',
  name: 'Super Admin',
  role: 'Super Admin',
  dept: 'Administration',
  email: 'admin@example.com',
  password: 'admin123',
  status: 'Active',
  lastLogin: null,
  avatar: '',
};

export const mockEmployeeUser: MockUser = {
  id: 'U-EMP1',
  username: 'emp1',
  name: 'Sara Employee',
  role: 'Employee',
  dept: 'Finance',
  email: 'emp@example.com',
  password: 'emp123',
  status: 'Active',
  lastLogin: null,
  avatar: '',
};

export const mockEmployees: Employee[] = [
  { id: 'E1', name: 'Ahmed Manager', dept: 'Administration', role: 'Manager', nationality: 'UAE', visa: 'Valid', status: 'Active', email: 'ahmed@example.com', phone: '0501111111', join: '2020-01-15', tasks: 4, perf: 92, color: '#005172', access: undefined as unknown as Record<string, never>, files: [] },
  { id: 'E2', name: 'Sara Employee', dept: 'Finance', role: 'Employee', nationality: 'Jordan', visa: 'Valid', status: 'Active', email: 'sara@example.com', phone: '0502222222', join: '2021-03-01', tasks: 2, perf: 88, color: '', access: undefined as unknown as Record<string, never>, files: [] },
  { id: 'E3', name: 'Khalid Staff', dept: 'HR', role: 'Staff', nationality: 'Egypt', visa: 'Valid', status: 'Active', email: 'khalid@example.com', phone: '0503333333', join: '2019-07-20', tasks: 3, perf: 75, color: '', access: undefined as unknown as Record<string, never>, files: [] },
  { id: 'E4', name: 'Nora Lead', dept: 'Marketing', role: 'Lead', nationality: 'Lebanon', visa: 'Valid', status: 'Active', email: 'nora@example.com', phone: '0504444444', join: '2022-02-10', tasks: 5, perf: 95, color: '#A85622', access: undefined as unknown as Record<string, never>, files: [] },
  { id: 'E5', name: 'Faisal Inactive', dept: 'IT', role: 'Staff', nationality: 'India', visa: 'Expired', status: 'Inactive', email: 'faisal@example.com', phone: '0505555555', join: '2018-11-05', tasks: 0, perf: 0, color: '', access: undefined as unknown as Record<string, never>, files: [] },
];

export const mockRequests = [
  { id: 'REQ-1', title: 'Office Supplies', status: 'Pending', submittedBy: 'emp1', submittedName: 'Sara Employee', submittedDept: 'Finance', category: 'General', date: '2026-07-01', priority: 'High', targetDept: 'Administration', deptHeadApproval: 'Not Required' },
  { id: 'REQ-2', title: 'Laptop Request', status: 'Approved', submittedBy: 'emp1', submittedName: 'Sara Employee', submittedDept: 'Finance', category: 'IT', date: '2026-06-15', priority: 'Medium', targetDept: 'IT', deptHeadApproval: 'Not Required' },
  { id: 'REQ-3', title: 'Event Budget', status: 'Completed', submittedBy: 'manager1', submittedName: 'Ahmed Manager', submittedDept: 'Administration', category: 'Finance', date: '2026-05-20', priority: 'High', targetDept: 'Finance', deptHeadApproval: 'Not Required' },
  { id: 'REQ-4', title: 'New Hire', status: 'Pending', submittedBy: 'emp1', submittedName: 'Sara Employee', submittedDept: 'Finance', category: 'HR', date: '2026-07-10', priority: 'Low', targetDept: 'HR', deptHeadApproval: 'Not Required' },
  { id: 'REQ-5', title: 'Marketing Campaign', status: 'In Progress', submittedBy: 'emp3', submittedName: 'Khalid Staff', submittedDept: 'HR', category: 'Marketing', date: '2026-07-05', priority: 'Medium', targetDept: 'Marketing', deptHeadApproval: 'Not Required' },
  { id: 'REQ-6', title: 'Server Upgrade', status: 'Rejected', submittedBy: 'emp4', submittedName: 'Nora Lead', submittedDept: 'Marketing', category: 'IT', date: '2026-06-01', priority: 'High', targetDept: 'IT', deptHeadApproval: 'Not Required' },
] as ERPRequest[];

export const mockProjects = [
  { id: 'PRJ-1', name: 'Facility Upgrade', status: 'In Progress', dept: 'Admin', completion: 60, budget: 500000, spent: 200000 },
  { id: 'PRJ-2', name: 'Digital Platform', status: 'Completed', dept: 'IT', completion: 100, budget: 300000, spent: 280000 },
  { id: 'PRJ-3', name: 'New HQ', status: 'Delayed', dept: 'Admin', completion: 30, budget: 2000000, spent: 500000 },
] as Project[];

export const mockNotifications = [
  { id: 'N1', type: 'info', message: 'New request submitted', user: 'admin1', read: false, date: '2026-07-10', requestId: '' },
  { id: 'N2', type: 'warning', message: 'Budget limit near', user: 'admin1', read: true, date: '2026-07-09', requestId: '' },
] as Notification[];

export const mockDeptBudgets = [
  { department: 'Finance', totalAllocated: 500000, usedAmount: 250000, remainingAmount: 250000 },
  { department: 'Administration', totalAllocated: 800000, usedAmount: 600000, remainingAmount: 200000 },
] as FinanceBudget[];

export const mockCourses = [
  { id: 'C1', name: 'Safety Training' },
  { id: 'C2', name: 'Leadership Program' },
] as Course[];

export const mockCampaigns = [
  { id: 'CM1', name: 'Summer Campaign' },
  { id: 'CM2', name: 'Winter Campaign' },
] as unknown as Campaign[];

export const mockSharedFiles = [
  { id: 'F1', name: 'report.xlsx', category: 'excel', uploadedBy: 'admin1', type: '', size: 1000, uploadedAt: '2026-07-01' },
  { id: 'F2', name: 'docs.pdf', category: 'pdf', uploadedBy: 'emp1', type: '', size: 2000, uploadedAt: '2026-07-02' },
] as SharedFile[];

export function createMockERPContext(overrides: Record<string, any> = {}) {
  return {
    activeModule: 'dashboard' as ModuleId,
    iframeModule: 'dashboard' as ModuleId,
    darkMode: false,
    lang: 'en' as 'en',
    sidebarOpen: true,
    currentUser: mockManagerUser,
    loggedIn: true,
    employees: mockEmployees.map(e => ({ ...e })),
    permits: [],
    projects: mockProjects,
    projectTasks: [],
    projectCosts: [],
    projectApprovals: [],
    projectActivity: [],
    projectReviews: [],
    projectChangeRequests: [],
    assets: [],
    inventoryTransactions: [],
    courses: mockCourses,
    lpoData: [],
    budgetData: [],
    campaigns: mockCampaigns,
    socialPosts: [],
    hrRequests: [],
    fines: [],
    pettyCashBalance: 0,
    pettyCashHistory: [],
    pettyCashLastTopup: null,
    permitSeq: 0,
    projectSeq: 4,
    taskSeq: 0,
    assetSeq: 0,
    lpoSeq: 0,
    courseSeq: 2,
    socialPostSeq: 0,
    requests: mockRequests,
    notifications: mockNotifications,
    auditLogs: [],
    requestSeq: 6,
    notifSeq: 2,
    mfaPendingUser: null,
    focusRequestId: '',
    aiModalOpen: false,
    empModalOpen: false,
    empModalId: null as string | null,
    empEditModalOpen: false,
    empEditModalId: null as string | null,
    reqModalOpen: false,
    profileModalOpen: false,
    sharedFiles: mockSharedFiles,
    crossModuleData: {},
    deptBudgets: mockDeptBudgets,
    budgetHistory: [],
    empDocuments: [] as EmployeeDocument[],
    erpSettings: { currency: 'AED', timezone: 'Asia/Dubai', language: 'en', dateFormat: 'DD/MM/YYYY', fiscalYear: '2026' },
    departments: [],
    adminModules: [],
    masterData: {},
    setActiveModule: mockSetActiveModule,
    toggleDark: vi.fn(),
    toggleLang: vi.fn(),
    toggleSidebar: vi.fn(),
    login: vi.fn(),
    confirmMfa: vi.fn(),
    logout: vi.fn(),
    setEmployees: vi.fn(),
    addRequest: vi.fn(),
    updateRequest: vi.fn(),
    addComment: vi.fn(),
    addNotification: vi.fn(),
    markNotifRead: vi.fn(),
    markAllNotifRead: vi.fn(),
    addAuditLog: vi.fn(),
    addUser: vi.fn(),
    updateUser: vi.fn(),
    addPermit: vi.fn(),
    updatePermit: vi.fn(),
    deletePermit: vi.fn(),
    addProject: vi.fn(),
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
    refreshProjectTasks: vi.fn(),
    addTask: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
    addCost: vi.fn(),
    updateCost: vi.fn(),
    deleteCost: vi.fn(),
    addApproval: vi.fn(),
    addActivity: vi.fn(),
    addReview: vi.fn(),
    addChangeRequest: vi.fn(),
    updateChangeRequest: vi.fn(),
    addAsset: vi.fn(),
    updateAsset: vi.fn(),
    addTransaction: vi.fn(),
    addLPO: vi.fn(),
    updateLPO: vi.fn(),
    deleteLPO: vi.fn(),
    updateBudget: vi.fn(),
    addPettyCash: vi.fn(),
    updateEmployee: vi.fn(),
    addHRRequest: vi.fn(),
    updateHRRequest: vi.fn(),
    addCampaign: vi.fn(),
    updateCampaign: vi.fn(),
    addSocialPost: vi.fn(),
    addCourse: vi.fn(),
    updateCourse: vi.fn(),
    addFine: vi.fn(),
    updateFine: vi.fn(),
    openAIModal: vi.fn(),
    closeAIModal: vi.fn(),
    openEmpModal: vi.fn(),
    closeEmpModal: vi.fn(),
    openEmpEditModal: vi.fn(),
    closeEmpEditModal: vi.fn(),
    openReqModal: mockOpenReqModal,
    closeReqModal: vi.fn(),
    setFocusRequestId: vi.fn(),
    openProfileModal: vi.fn(),
    closeProfileModal: vi.fn(),
    updateCurrentUser: vi.fn(),
    uploadFile: vi.fn(),
    deleteSharedFile: vi.fn(),
    setCrossModuleData: vi.fn(),
    getCrossModuleData: vi.fn(),
    syncDeptBudgets: vi.fn(),
    syncBudgetHistory: vi.fn(),
    syncEmpDocuments: vi.fn(),
    adminSet: vi.fn(),
    t: vi.fn((key: string, fallback?: string) => fallback || key),
    ...overrides,
  };
}
