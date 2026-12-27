'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';

import { moduleFromLocation, modulePath, navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { setApiTokens } from '@/lib/api-client';

const API = '/api/sync';
const REMOTE_API = 'http://192.168.0.103:4000/api';

let _currentUserDept = '';

// Server-side data-store credentials for the ERP SPA. Obtained from
// /api/auth/token after a successful in-app login and persisted so the
// shared store (/api/data) keeps working across reloads.
let _apiToken = '';
let _apiCsrf = '';

const getApiToken = () => {
  if (_apiToken) return _apiToken;
  try { _apiToken = localStorage.getItem('erp_api_token') || ''; } catch {}
  return _apiToken;
};
const getApiCsrf = () => {
  if (_apiCsrf) return _apiCsrf;
  try { _apiCsrf = localStorage.getItem('erp_api_csrf') || ''; } catch {}
  return _apiCsrf;
};

const storeApiAuth = (accessToken: string, csrfToken: string) => {
  _apiToken = accessToken;
  _apiCsrf = csrfToken || '';
  // Keep the shared apiJson client in sync: without this, switching users in
  // the same tab keeps using the previous (now revoked) token.
  setApiTokens(accessToken, csrfToken || '');
  try {
    localStorage.setItem('erp_api_token', accessToken);
    localStorage.setItem('erp_api_csrf', csrfToken || '');
  } catch {}
};

const clearApiAuth = () => {
  _apiToken = '';
  _apiCsrf = '';
  setApiTokens('', '');
  try {
    localStorage.removeItem('erp_api_token');
    localStorage.removeItem('erp_api_csrf');
  } catch {}
};

let _onUnauthorized: (() => void) | null = null;
const setUnauthorizedHandler = (handler: (() => void) | null) => { _onUnauthorized = handler; };

const requestApiToken = async (username: string, password: string, otp?: string): Promise<boolean> => {
  try {
    const res = await fetch('/api/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, ...(otp ? { otp } : {}) }),
    });
    if (!res.ok) return false;
    const d = await res.json();
    if (!d.ok || !d.accessToken) return false;
    storeApiAuth(d.accessToken, d.csrfToken || '');
    return true;
  } catch {
    return false;
  }
};

let _csrfRefresh: Promise<string | null> | null = null;
const refreshCsrfToken = () => {
  if (!_csrfRefresh) {
    _csrfRefresh = fetch('/api/auth/csrf', { headers: { Authorization: `Bearer ${getApiToken()}` } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d && d.ok && d.csrfToken) {
          _apiCsrf = d.csrfToken;
          try { localStorage.setItem('erp_api_csrf', d.csrfToken); } catch {}
          return d.csrfToken as string;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => { _csrfRefresh = null; });
  }
  return _csrfRefresh;
};

const apiFetch = async (url: string, init?: RequestInit) => {
  const token = getApiToken();
  const method = (init?.method || 'GET').toUpperCase();
  const needsCsrf = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (needsCsrf && !getApiCsrf()) await refreshCsrfToken();

  const doFetch = (csrf: string) => fetch(url, {
    ...init,
    headers: {
      ...init?.headers,
      'Content-Type': 'application/json',
      'X-User-Department': _currentUserDept,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(needsCsrf && csrf ? { 'X-CSRF-Token': csrf } : {}),
    },
  } as RequestInit);

  let res = await doFetch(getApiCsrf());

  if (res.status === 401) {
    if (token) {
      clearApiAuth();
      _onUnauthorized?.();
    }
    return res;
  }

  if (res.status === 403 && needsCsrf) {
    const err = await res.clone().json().catch(() => null);
    if (err && typeof err.error === 'string' && /csrf/i.test(err.error)) {
      const fresh = await refreshCsrfToken();
      if (!fresh) {
        clearApiAuth();
        _onUnauthorized?.();
        return res;
      }
      res = await doFetch(fresh);
    }
  }

  return res;
};

export interface BridgeRow { [k: string]: unknown; id?: string }

// Maps ERP state datasets -> server store tables + their localStorage mirrors.
const DATA_BRIDGE: Record<string, { table: string; ls: string; readOnly?: boolean }> = {
  employees: { table: 'employees', ls: 'hr_employees' },
  permits: { table: 'permits', ls: 'svc_permits', readOnly: true },
  projects: { table: 'projects', ls: 'prj_projects' },
  projectTasks: { table: 'project_tasks', ls: 'prj_tasks' },
  projectCosts: { table: 'project_costs', ls: 'prj_costs' },
  projectApprovals: { table: 'project_approvals', ls: 'prj_approvals' },
  projectActivity: { table: 'project_activity', ls: 'prj_activity' },
  projectReviews: { table: 'project_reviews', ls: 'prj_reviews' },
  projectChangeRequests: { table: 'project_change_requests', ls: 'prj_change_requests' },
  assets: { table: 'assets', ls: 'ast_assets', readOnly: true },
  courses: { table: 'courses', ls: 'trn_courses' },
  lpoData: { table: 'lpos', ls: 'fin_lpos_v2' },
  // NOTE: 'fin_budgets_v2' belongs to the Finance module's own FinanceBudget[]
  // store. budgetData (legacy BudgetItem[] shape) keeps its own mirror key so
  // the two systems no longer overwrite each other's localStorage data.
  budgetData: { table: 'finance_budgets', ls: 'erp_budget_data_v1' },
  campaigns: { table: 'campaigns', ls: 'mkt_data_campaigns', readOnly: true }, // changed on the Marketing pages, through /api/marketing
  socialPosts: { table: 'social_posts', ls: 'mkt_data_posts', readOnly: true },
};

// Fields persisted as JSON text (SQLite can only bind primitives). They are
// rehydrated back into objects/arrays when rows are pulled from the server.
const JSON_FIELDS: Record<string, string[]> = {
  employees: ['access', 'files'],
  projects: ['team', 'phaseProgress', 'workflowHistory'],
  projectTasks: ['dependencies', 'comments', 'attachments'],
  campaigns: ['channels', 'team', 'targets', 'attachments', 'history'],
  socialPosts: ['metrics', 'attachments', 'history'],
};

// Client property names that differ from the table column, per bridged dataset.
// The Admin Panel, the manager dashboards and the department pulse all query
// the real columns, so an ERP-authored row has to land in them.
const BRIDGE_COLUMN_ALIAS: Record<string, Record<string, string>> = {
  lpoData: { lpoNumber: 'lpoNo', description: 'desc', createdBy: 'reqBy' },
};

// Datasets whose screens keep more fields than the table has columns. The whole
// record travels in the `data` JSON column, so a pull is lossless.
const BRIDGE_BLOB_KEYS = new Set(['lpoData']);

const parseJsonObject = (text: unknown): Record<string, unknown> | null => {
  if (typeof text !== 'string' || !text.startsWith('{')) return null;
  try { return JSON.parse(text) as Record<string, unknown>; } catch { return null; }
};

/** Client record -> server row: column renames plus the optional `data` blob. */
function encodeBridgeRow(stateKey: string, row: BridgeRow): BridgeRow {
  const alias = BRIDGE_COLUMN_ALIAS[stateKey];
  const out: BridgeRow = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || k === 'data') continue;
    out[alias?.[k] ?? k] = v;
  }
  if (BRIDGE_BLOB_KEYS.has(stateKey)) out.data = JSON.stringify(row);
  return out;
}

function decodeRowForState(stateKey: string, row: Record<string, unknown>): Record<string, unknown> {
  if (!row) return row;
  // Nested values are stored as JSON text (SQLite binds primitives only), so
  // anything that reads back as an object/array is rehydrated here.
  const declared = JSON_FIELDS[stateKey] || [];
  const alias = BRIDGE_COLUMN_ALIAS[stateKey];
  const columnToField: Record<string, string> = {};
  if (alias) for (const [field, col] of Object.entries(alias)) columnToField[col] = field;
  const blob = BRIDGE_BLOB_KEYS.has(stateKey) ? parseJsonObject(row.data) : null;
  const cols: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    // `data` is the transport column, `isDeleted` is a tombstone flag.
    if (k === 'data' || k === 'isDeleted') continue;
    const field = columnToField[k] ?? k;
    const value = typeof v === 'string' && (declared.includes(field) || /^[{[]/.test(v))
      ? (() => { try { return JSON.parse(v); } catch { return v; } })()
      : v;
    // A renamed column only fills the field the record itself did not set.
    if (field !== k && blob?.[field] !== undefined) continue;
    cols[field] = value;
  }
  return blob ? { ...blob, ...cols } : cols;
}

function decodeRowsForState(stateKey: string, rows: unknown): Record<string, unknown>[] {
  if (!Array.isArray(rows)) return [];
  // Tombstones mark rows deleted in another browser; they must not come back.
  return rows
    .filter(r => !(r as Record<string, unknown>)?.isDeleted)
    .map(r => decodeRowForState(stateKey, r as Record<string, unknown>));
}

import type {
  Employee, Permit, Project, ProjectTask, Asset, InventoryTransaction,
  Course, LPO, BudgetItem, Campaign, SocialPost, HRRequest, Fine,
  ModuleId, PettyCashEntry, SystemUser, ERPRequest, AuditLog, RequestComment, SharedFile,
  FinanceBudget, BudgetHistoryEntry, EmployeeDocument,
  ProjectCostLine, ProjectApproval, ProjectActivityLog, ProjectReview, ProjectChangeRequest,
} from '@/types';
import type { Notification as NotificationRecord } from '@/types';
import { t as i18nT } from '@/i18n';
import { hashPassword, verifyPassword } from '@/lib/crypto';
import { triggerEmail } from '@/lib/email-client';
import { USERS } from '@/data/users';
import { EMPLOYEES } from '@/data/employees';
import { INITIAL_PERMITS } from '@/data/permits';
import { INITIAL_PROJECTS, INITIAL_PROJECT_TASKS } from '@/data/projects';
import { INITIAL_ASSETS, INITIAL_INVENTORY_TRANSACTIONS } from '@/data/assets';
import { INITIAL_COURSES } from '@/data/training';
import { INITIAL_LPO_DATA, INITIAL_BUDGET_DATA } from '@/data/finance';
import { INITIAL_CAMPAIGNS, INITIAL_SOCIAL_POSTS } from '@/data/marketing';

interface ERPState {
  activeModule: ModuleId;
  iframeModule: ModuleId;
  darkMode: boolean;
  lang: 'en' | 'ar';
  sidebarOpen: boolean;
  currentUser: SystemUser | null;
  loggedIn: boolean;
  employees: Employee[];
  permits: Permit[];
  projects: Project[];
  projectTasks: ProjectTask[];
  projectCosts: ProjectCostLine[];
  projectApprovals: ProjectApproval[];
  projectActivity: ProjectActivityLog[];
  projectReviews: ProjectReview[];
  projectChangeRequests: ProjectChangeRequest[];
  assets: Asset[];
  inventoryTransactions: InventoryTransaction[];
  courses: Course[];
  lpoData: LPO[];
  budgetData: BudgetItem[];
  campaigns: Campaign[];
  socialPosts: SocialPost[];
  hrRequests: HRRequest[];
  fines: Fine[];
  pettyCashBalance: number;
  pettyCashHistory: PettyCashEntry[];
  pettyCashLastTopup: string | null;
  permitSeq: number;
  projectSeq: number;
  taskSeq: number;
  assetSeq: number;
  lpoSeq: number;
  courseSeq: number;
  socialPostSeq: number;
  requests: ERPRequest[];
  notifications: NotificationRecord[];
  auditLogs: AuditLog[];
  requestSeq: number;
  notifSeq: number;
  mfaPendingUser: string | null;
  focusRequestId: string;
  // Modal states
  aiModalOpen: boolean;
  empModalOpen: boolean;
  empModalId: string | null;
  empEditModalOpen: boolean;
  empEditModalId: string | null;
  reqModalOpen: boolean;
  profileModalOpen: boolean;
  sharedFiles: SharedFile[];
  crossModuleData: Record<string, any>;
  deptBudgets: FinanceBudget[];
  budgetHistory: BudgetHistoryEntry[];
  empDocuments: EmployeeDocument[];
  erpSettings: { currency: string; timezone: string; language: string; dateFormat: string; fiscalYear: string; orgName?: string; appName?: string; loginHeading?: string; maintenanceMode?: boolean };
  departments: { id: string; name: string; nameAr: string; code: string; manager: string; color: string; icon: string; enabled: boolean }[];
  adminModules: { id: string; label: string; labelAr: string; icon: string; color: string; group: string; order: number; accessRoles: string[]; accessDepts: string[] }[];
  masterData: Record<string, { label: string; value: string; enabled: boolean }[]>;
}

interface ERPActions {
  setActiveModule: (id: ModuleId) => void;
  toggleDark: () => void;
  toggleLang: () => void;
  toggleSidebar: () => void;
  // Auth
  login: (username: string, password: string) => Promise<boolean | 'mfa_required'> | boolean | 'mfa_required';
  confirmMfa: (otp: string) => Promise<boolean>;
  logout: () => void;
  // Requests modal
  openReqModal: () => void;
  closeReqModal: () => void;
  focusRequestId: string;
  setFocusRequestId: (id: string) => void;
  addComment: (requestId: string, comment: Omit<RequestComment, 'id'>) => void;
  // Requests
  addRequest: (r: Omit<ERPRequest, 'id'>) => void;
  updateRequest: (id: string, updates: Partial<ERPRequest>) => void;
  addNotification: (n: Omit<NotificationRecord, 'id'>) => void;
  markNotifRead: (id: string) => void;
  markAllNotifRead: (user: string) => void;
  addAuditLog: (entry: Omit<AuditLog, 'time' | 'ip'> & { ip?: string }) => void;
  // User management
  addUser: (u: Omit<SystemUser, 'id'>) => void;
  updateUser: (username: string, updates: Partial<SystemUser>) => void;
  // Permits
  addPermit: (p: Omit<Permit, 'id'>) => void;
  updatePermit: (id: string, p: Partial<Permit>) => void;
  deletePermit: (id: string) => void;
  // Projects
  addProject: (p: Omit<Project, 'id'>) => Project;
  updateProject: (id: string, p: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  refreshProjectTasks: () => Promise<void>;
  addTask: (t: Omit<ProjectTask, 'id'>) => void;
  updateTask: (id: string, t: Partial<ProjectTask>) => void;
  deleteTask: (id: string) => void;
  // Project costing / workflow
  addCost: (c: Omit<ProjectCostLine, 'id'>) => ProjectCostLine;
  updateCost: (id: string, c: Partial<ProjectCostLine>) => void;
  deleteCost: (id: string) => void;
  addApproval: (a: Omit<ProjectApproval, 'id'>) => void;
  addActivity: (a: Omit<ProjectActivityLog, 'id'>) => void;
  addReview: (r: Omit<ProjectReview, 'id'> & { id?: string }) => ProjectReview;
  addChangeRequest: (r: Omit<ProjectChangeRequest, 'id'> & { id?: string }) => ProjectChangeRequest;
  updateChangeRequest: (id: string, r: Partial<ProjectChangeRequest>) => void;
  // Assets
  addAsset: (a: Omit<Asset, 'id'>) => void;
  updateAsset: (id: string, a: Partial<Asset>) => void;
  addTransaction: (t: Omit<InventoryTransaction, 'id'>) => void;
  // Finance
  addLPO: (l: Omit<LPO, 'id'>) => void;
  updateLPO: (id: string, l: Partial<LPO>) => void;
  deleteLPO: (id: string) => void;
  updateBudget: (dept: string, budget: number) => void;
  addPettyCash: (entry: PettyCashEntry) => void;
  // HR
  updateEmployee: (id: string, e: Partial<Employee>) => void;
  setEmployees: (emps: Employee[] | ((prev: Employee[]) => Employee[])) => void;
  addHRRequest: (r: Omit<HRRequest, 'id'>) => void;
  updateHRRequest: (idx: number, status: string) => void;
  // Marketing
  addCampaign: (c: Campaign) => void;
  updateCampaign: (idx: number, c: Partial<Campaign>) => void;
  addSocialPost: (p: SocialPost) => void;
  // Training
  addCourse: (c: Omit<Course, 'id'>) => void;
  updateCourse: (id: string, c: Partial<Course>) => void;
  // Fines
  addFine: (f: Omit<Fine, 'id'>) => void;
  updateFine: (id: string, f: Partial<Fine>) => void;
  // Modals
  openAIModal: () => void;
  closeAIModal: () => void;
  openEmpModal: (id: string) => void;
  closeEmpModal: () => void;
  openEmpEditModal: (id: string) => void;
  closeEmpEditModal: () => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  updateCurrentUser: (updates: Partial<SystemUser>) => void;
  uploadFile: (file: File) => Promise<SharedFile>;
  deleteSharedFile: (id: string) => void;
  setCrossModuleData: (key: string, data: any) => void;
  getCrossModuleData: (key: string) => any;
  syncDeptBudgets: (budgets: FinanceBudget[]) => void;
  syncBudgetHistory: (history: BudgetHistoryEntry[]) => void;
  syncEmpDocuments: (docs: EmployeeDocument[]) => void;
  // Admin data management
  adminSet: (key: string, data: unknown[]) => void;
  // i18n
  t: (key: string, fallback?: string) => string;
}

const ERPContext = createContext<(ERPState & ERPActions) | null>(null);

export function ERPProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ERPState>({
    activeModule: 'dashboard',
    iframeModule: 'dashboard',
    darkMode: false,
    lang: 'en',
    sidebarOpen: true,
    currentUser: null,
    loggedIn: false,
    employees: EMPLOYEES,
    permits: INITIAL_PERMITS,
    projects: INITIAL_PROJECTS,
    projectTasks: INITIAL_PROJECT_TASKS,
    projectCosts: (() => { try { const s = localStorage.getItem('prj_costs'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    projectApprovals: (() => { try { const s = localStorage.getItem('prj_approvals'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    projectActivity: (() => { try { const s = localStorage.getItem('prj_activity'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    projectReviews: (() => { try { const s = localStorage.getItem('prj_reviews'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    projectChangeRequests: (() => { try { const s = localStorage.getItem('prj_change_requests'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    assets: INITIAL_ASSETS,
    inventoryTransactions: INITIAL_INVENTORY_TRANSACTIONS,
    courses: INITIAL_COURSES,
    lpoData: INITIAL_LPO_DATA,
    budgetData: INITIAL_BUDGET_DATA,
    campaigns: INITIAL_CAMPAIGNS,
    socialPosts: INITIAL_SOCIAL_POSTS,
    hrRequests: [],
    fines: [],
    pettyCashBalance: 0,
    pettyCashHistory: [],
    pettyCashLastTopup: null,
    permitSeq: 491,
    projectSeq: 8,
    taskSeq: 16,
    assetSeq: 17,
    lpoSeq: 122,
    courseSeq: 7,
    socialPostSeq: 8,
    requests: [],
    notifications: [],
    auditLogs: [],
    requestSeq: 0,
    notifSeq: 0,
    mfaPendingUser: null,
    focusRequestId: '',
    aiModalOpen: false,
    empModalOpen: false,
    empModalId: null,
    empEditModalOpen: false,
    empEditModalId: null,
    reqModalOpen: false,
    profileModalOpen: false,
    sharedFiles: [],
    crossModuleData: {},
    deptBudgets: (() => { try { const s = localStorage.getItem('fin_budgets_v2'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    budgetHistory: (() => { try { const s = localStorage.getItem('fin_history_v2'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    empDocuments: (() => { try { const s = localStorage.getItem('hr_emp_documents'); return s ? JSON.parse(s) : []; } catch { return []; } })(),
    erpSettings: { currency: 'AED', timezone: 'Asia/Dubai', language: 'en', dateFormat: 'dd/MM/yyyy', fiscalYear: '' },
    departments: [],
    adminModules: [],
    masterData: {},
  });

  // Auto-login from localStorage (+ restore persisted language/direction)
  useEffect(() => {
    try {
      const savedLang = localStorage.getItem('erpLang');
      if (savedLang === 'ar' || savedLang === 'en') {
        document.documentElement.lang = savedLang;
        document.documentElement.dir = savedLang === 'ar' ? 'rtl' : 'ltr';
        setState(s => ({ ...s, lang: savedLang as 'en' | 'ar' }));
      }
    } catch {}
    const saved = localStorage.getItem('erpUser');
    const urlModule = moduleFromLocation(window.location);
    const savedModule = urlModule ?? (localStorage.getItem('erpActiveModule') as ModuleId | null);
    if (saved) {
      let user: SystemUser | null = null;
      try {
        const rawProfile = localStorage.getItem('erpUserData');
        if (rawProfile) {
          const p = JSON.parse(rawProfile);
          if (p && p.username === saved) {
            user = {
              id: String(p.id || p.username),
              username: p.username,
              password: '',
              name: p.name || p.username,
              role: p.role || 'Employee',
              dept: p.dept || '',
              email: p.email || '',
              status: p.status || 'Active',
              lastLogin: p.lastLogin ?? null,
              avatar: p.avatar || '',
              managerUsername: p.managerUsername,
              mfaEnabled: !!p.mfaEnabled,
            };
          }
        }
      } catch {}
      // No client-side credential/profile fallback: a restored session must
      // come from the server-issued profile or it is discarded.
      // Without a server token every API call would silently 401; require a
      // fresh sign-in instead of restoring a session that cannot load data.
      if (user && !getApiToken()) {
        try {
          localStorage.removeItem('erpUser');
          localStorage.removeItem('erpUserData');
          localStorage.removeItem('erp_token');
        } catch {}
        user = null;
      }
      if (user) {
        _currentUserDept = user.dept;
        setState(s => ({ ...s, currentUser: user, loggedIn: true, activeModule: savedModule ?? 'dashboard' }));
        if (!urlModule && savedModule && savedModule !== 'dashboard') {
          navigateTo(modulePath(savedModule), true);
        }
        // Refresh role/department from the directory so panel-side changes
        // apply without forcing a re-login.
        fetch('/api/auth/users')
          .then(r => (r.ok ? r.json() : null))
          .then(d => {
            const fresh = d?.users?.find((u: { username: string }) => u.username === saved);
            if (!fresh) return;
            _currentUserDept = fresh.dept || _currentUserDept;
            setState(s => (s.currentUser && s.currentUser.username === saved
              ? { ...s, currentUser: { ...s.currentUser, name: fresh.name || s.currentUser.name, role: fresh.role || s.currentUser.role, dept: fresh.dept ?? s.currentUser.dept } }
              : s));
          })
          .catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    if (!state.loggedIn) return;
    return subscribeToNavigation(() => {
      const id = moduleFromLocation(window.location) ?? 'dashboard';
      setState(s => s.activeModule === id ? s : { ...s, activeModule: id, iframeModule: id });
      try { localStorage.setItem('erpActiveModule', id); } catch {}
    });
  }, [state.loggedIn]);

  const   setActiveModule = useCallback((id: ModuleId) => {
    navigateTo(modulePath(id));
    setState(s => s.activeModule === id ? s : { ...s, activeModule: id, iframeModule: id });
    try { localStorage.setItem('erpActiveModule', id); } catch {}
  }, []);


  // ─────────────────── Shared server data store bridge ───────────────────
  // Admin Panel edits land in the server store (/api/data) and are pulled
  // here on login + via stamp polling; local ERP edits are pushed up so the
  // Admin Panel sees them too. localStorage stays as cache/fallback.

  const stateRef = useRef(state);
  stateRef.current = state;

  // Content-stable signature per bridge table: row count, sorted ids and a
  // JSON-length proxy. Sorting the ids makes the signature independent of
  // row order, so a server re-pull can no longer look like a local edit and
  // trigger a re-push echo loop (pull → push → stamp bump → pull → …).
  const rowsSignature = (rows: BridgeRow[]): string => {
    if (!Array.isArray(rows)) return '';
    const ids = rows.map(r => String((r as { id?: unknown })?.id ?? '')).sort().join(',');
    let len = 0; try { len = JSON.stringify(rows).length; } catch {}
    return `${rows.length}|${ids}|${len}`;
  };
  const localSigRef = useRef<Record<string, string>>({});

  /* Tables this user may not read. Uploading a local copy of one is refused row by
     row, and hundreds of refusals use up the user's request limit. */
  const refusedTables = useRef(new Set<string>());
  const pushRowsToServer = useCallback(async (stateKey: string, rows: BridgeRow[]) => {
    const table = DATA_BRIDGE[stateKey]?.table;
    if (!table || DATA_BRIDGE[stateKey].readOnly || !rows || !rows.length || !getApiToken()) return;
    // Sequential upserts: a whole-table push can run to hundreds of rows and
    // firing them all in parallel exhausts the browser connection pool
    // (net::ERR_INSUFFICIENT_RESOURCES).
    for (const row of rows) {
      if (refusedTables.current.has(table)) return;
      try {
        const res=await apiFetch('/api/data',{method:'POST',body:JSON.stringify({table,data:encodeBridgeRow(stateKey,row)})});
        const body=await res.json().catch(()=>({}));
        if(!res.ok||body.rejected?.length){if(stateKey==='employees')window.dispatchEvent(new CustomEvent('hr-sync-error',{detail:body.error||'Employee save was refused. Refresh before retrying.'}));throw new Error(body.error||'Save refused');}
        if(stateKey==='employees'&&body.savedRows?.[0])setState(prev=>({...prev,employees:prev.employees.map(e=>e.id===row.id?decodeRowsForState('employees',body.savedRows)[0] as unknown as Employee:e)}));
      } catch {}
    }
  }, []);

  /** Marks a server row as deleted so a pull in another browser cannot resurrect it. */
  const tombstoneRow = useCallback(async (stateKey: string, row: BridgeRow) => {
    const table = DATA_BRIDGE[stateKey]?.table;
    if (!table || !getApiToken()) return;
    try {
      await apiFetch('/api/data', {
        method: 'POST',
        body: JSON.stringify({ table, data: { ...encodeBridgeRow(stateKey, row), isDeleted: 1 } }),
      });
    } catch {}
  }, []);

  const pullTableFromServer = useCallback(async (stateKey: string, table: string) => {
    try {
      const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}`);
      if(!res.ok){if(stateKey==='employees'&&[401,403].includes(res.status)){setState(prev=>({...prev,employees:[]}));try{localStorage.removeItem('hr_employees')}catch{}window.dispatchEvent(new CustomEvent('hr-sync-error',{detail:'Employee access is unavailable. Cached employee data is hidden.'}));}return;}
      const rows = await res.json();
      if (!Array.isArray(rows) || (!rows.length && stateKey !== 'projectTasks')) return;
      const decoded = decodeRowsForState(stateKey, rows) as BridgeRow[];
      // Record the signature before applying so the push effect does not
      // treat freshly pulled rows as local edits and echo them back up.
      localSigRef.current[stateKey] = rowsSignature(decoded);
      setState(prev => ({ ...prev, [stateKey]: decoded } as ERPState));
      const ls = DATA_BRIDGE[stateKey]?.ls;
      if (ls) { try { localStorage.setItem(ls, JSON.stringify(decoded)); } catch {} }
    } catch {}
  }, []);

  // Hydrate the core datasets from the server once on login; seed the server
  // from local data when a table is empty so the Admin Panel sees it.
  useEffect(() => {
    if (!stateRef.current.loggedIn) return;
    let cancelled = false;
    refusedTables.current.clear();
    (async () => {
      const entries = Object.entries(DATA_BRIDGE);
      for (const [key, { table }] of entries) {
        if (cancelled) break;
        try {
          const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}`);
          if(cancelled)continue;if(res.status===403&&(await res.clone().json().catch(()=>null))?.restricted)refusedTables.current.add(table);if(!res.ok){if(key==='employees'&&[401,403].includes(res.status)){setState(prev=>({...prev,employees:[]}));try{localStorage.removeItem('hr_employees')}catch{}}continue;}
          const rows = await res.json();
          if (!Array.isArray(rows) || cancelled) continue;
          if (rows.length) {
            const decoded = decodeRowsForState(key, rows) as BridgeRow[];
            localSigRef.current[key] = rowsSignature(decoded);
            setState(prev => ({ ...prev, [key]: decoded } as ERPState));
            const ls2 = DATA_BRIDGE[key]?.ls;
            if (ls2) { try { localStorage.setItem(ls2, JSON.stringify(decoded)); } catch {} }
          } else {
            const local = (stateRef.current as any)[key];
            if (Array.isArray(local) && local.length) {
              try {
                await pushRowsToServer(key, local as BridgeRow[]);
                // The seed push just synced this table; don't re-push it from
                // the periodic effect.
                localSigRef.current[key] = rowsSignature(local as BridgeRow[]);
              } catch {}
            }
          }
        } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, [stateRef.current.loggedIn, pushRowsToServer]);

  // Poll the revision stamp; re-pull only the tables that changed.
  const lastStampsRef = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!stateRef.current.loggedIn) return;
    const timer = setInterval(async () => {
      try {
        const res = await apiFetch('/api/sync/stamp');
        if (!res.ok) return;
        const d = await res.json();
        const perTable: Record<string, number> = d?.perTable || {};
        const last = lastStampsRef.current;
        const changed = Object.keys(DATA_BRIDGE).filter(k => {
          const t = DATA_BRIDGE[k].table;
          return (perTable[t] || 0) !== (last[t] || 0);
        });
        if (!changed.length) return;
        lastStampsRef.current = { ...perTable };
        for (const k of changed) {
          await pullTableFromServer(k, DATA_BRIDGE[k].table);
        }
      } catch {}
    }, 12000);
    return () => clearInterval(timer);
  }, [pullTableFromServer, stateRef.current.loggedIn]);

  // "Refresh" buttons ask for a real re-pull of every shared table (16 Dec 2026).
  // They dispatch `fac:refresh`; when done, `fac:refreshed` carries the time.
  useEffect(() => {
    if (!stateRef.current.loggedIn) return;
    const onRefresh = async () => {
      for (const k of Object.keys(DATA_BRIDGE)) {
        await pullTableFromServer(k, DATA_BRIDGE[k].table);
      }
      window.dispatchEvent(new CustomEvent('fac:refreshed', { detail: Date.now() }));
    };
    const handler = () => { void onRefresh(); };
    window.addEventListener('fac:refresh', handler);
    return () => window.removeEventListener('fac:refresh', handler);
  }, [pullTableFromServer, stateRef.current.loggedIn]);

  // Push local edits up so Admin Panel sees ERP-side changes. Signatures are
  // content-based (see rowsSignature) and are also recorded on every pull/
  // seed-push, so server-sourced data is never echoed back up.
  useEffect(() => {
    if (!stateRef.current.loggedIn) return;
    let running = false;
    const timer = setInterval(async () => {
      if (running || !getApiToken()) return; // one batch at a time
      running = true;
      try {
        for (const key of Object.keys(DATA_BRIDGE)) {
          const rows = (stateRef.current as any)[key];
          if (!Array.isArray(rows) || !rows.length) continue;
          const sig = rowsSignature(rows as BridgeRow[]);
          if (localSigRef.current[key] === sig) continue;
          localSigRef.current[key] = sig;
          try { await pushRowsToServer(key, rows as BridgeRow[]); } catch {}
        }
      } finally { running = false; }
    }, 20000);
    return () => clearInterval(timer);
  }, [pushRowsToServer, stateRef.current.loggedIn]);

  const toggleDark = useCallback(() => {
    setState(s => {
      const darkMode = !s.darkMode;
      document.body.classList.toggle('dark', darkMode);
      return { ...s, darkMode };
    });
  }, []);

  const toggleLang = useCallback(() => {
    setState(s => {
      const lang = s.lang === 'en' ? 'ar' : 'en';
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
        document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      }
      try { localStorage.setItem('erpLang', lang); } catch {}
      return { ...s, lang };
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    setState(s => ({ ...s, sidebarOpen: !s.sidebarOpen }));
  }, []);

  // Auth - Local (static users with SHA-256 hashed passwords) + admin DB check
  const loginAttempts = React.useRef<Map<string, { count: number; lastAttempt: number }>>(new Map());
  // Credentials held in memory only between password and TOTP verification.
  const pendingAuthRef = useRef<{ username: string; password: string; user: SystemUser } | null>(null);
  const login = useCallback(async (username: string, password: string): Promise<boolean | 'mfa_required'> => {
    const now = Date.now();
    const attempt = loginAttempts.current.get(username) || { count: 0, lastAttempt: 0 };
    if (attempt.count >= 5 && now - attempt.lastAttempt < 300000) return false;
    if (now - attempt.lastAttempt > 300000) {
      attempt.count = 0;
      attempt.lastAttempt = 0;
    }

    // 1) Try the live admin-managed user table (source of truth when reachable).
    //    check-creds internally falls back to the legacy USERS list, so a 401/403
    //    response is authoritative — block and never fall back to stale local data.
    let remoteUser: (SystemUser & { password?: string }) | null = null;
    let remoteRejected = false;
    try {
      const res = await fetch('/api/auth/check-creds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.user) remoteUser = data.user;
        else remoteRejected = true;
      } else {
        remoteRejected = true;
      }
    } catch { /* server unreachable — fall through to local check */ }
    if (remoteRejected) {
      attempt.count++;
      attempt.lastAttempt = now;
      loginAttempts.current.set(username, attempt);
      return false;
    }

    // 2) No client-side password check. Credentials never reach the browser;
    //    if the server rejected (or was unreachable) the login fails closed.
    const user = remoteUser;
    if (!user) {
      attempt.count++;
      attempt.lastAttempt = now;
      loginAttempts.current.set(username, attempt);
      return false;
    }
    if (user.status && user.status !== 'Active') return false;

    // Check MFA
    if (user.mfaEnabled) {
      pendingAuthRef.current = { username, password, user };
      setState(s => ({ ...s, mfaPendingUser: username }));
      return 'mfa_required';
    }
    loginAttempts.current.delete(username);
    // The SPA cannot load data without a server token, so a failed token
    // exchange is a failed login rather than a half-authenticated session.
    if (!await requestApiToken(username, password)) return false;
    doLoginComplete(user, username);
    return true;
  }, []);

  const confirmMfa = useCallback(async (otp: string): Promise<boolean> => {
    const pending = pendingAuthRef.current;
    if (!pending) return false;
    if (!await requestApiToken(pending.username, pending.password, otp)) return false;
    pendingAuthRef.current = null;
    setState(s => ({ ...s, mfaPendingUser: null }));
    doLoginComplete(pending.user, pending.username);
    return true;
  }, []);

  const doLoginComplete = (user: SystemUser, uname: string) => {
    const ts = new Date().toISOString();
    // /api/auth/check-creds returns no id, so sessions must still carry the
    // username as identity to match server-scoped payloads (viewerId).
    const sessionUser = { ...user, id: user.id || uname };
    _currentUserDept = sessionUser.dept;
    sessionUser.lastLogin = ts;
    const token = typeof btoa !== 'undefined' ? btoa(`${uname}:${ts}:${Math.random().toString(36).slice(2)}`) : '';
    try { localStorage.setItem('erp_token', token); } catch {}
    setState(s => ({
      ...s,
      currentUser: sessionUser,
      loggedIn: true,
      activeModule: moduleFromLocation(window.location) ?? 'dashboard',
    iframeModule: moduleFromLocation(window.location) ?? 'dashboard',
      auditLogs: [{ time: ts, user: uname, action: 'Login', module: 'System', ip: '127.0.0.1' }, ...s.auditLogs],
    }));
    localStorage.setItem('erpUser', uname);
    // Persist a safe profile (no password/secret) so a reload restores the
    // real name/role instead of the first static user with that username.
    try {
      localStorage.setItem('erpUserData', JSON.stringify({
        id: sessionUser.id, username: uname, name: sessionUser.name, role: sessionUser.role,
        dept: sessionUser.dept, email: sessionUser.email, status: sessionUser.status,
        avatar: sessionUser.avatar, managerUsername: sessionUser.managerUsername,
        mfaEnabled: !!sessionUser.mfaEnabled, lastLogin: ts,
      }));
    } catch {}
    // Login email alert disabled
  };

  const logout = useCallback(() => {
    _currentUserDept = '';
    // Revoke the server-side token so a copied localStorage value stops
    // working immediately (fire-and-forget; UI clears regardless).
    try {
      const token = getApiToken();
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: 'same-origin',
      }).catch(() => {});
    } catch {}
    clearApiAuth();
    pendingAuthRef.current = null;
    localStorage.removeItem('erp_token');
    localStorage.removeItem('erpUser');
    localStorage.removeItem('erpUserData');
    localStorage.removeItem('erpActiveModule');
    setState(s => ({
      ...s, currentUser: null, loggedIn: false, activeModule: 'dashboard', iframeModule: 'dashboard', mfaPendingUser: null,
    }));
  }, []);

  // A 401 from any API call means the token is gone/expired — drop the session
  // instead of leaving the user in a UI that silently fails to load data.
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Local attachment store (backend doesn't persist attachmentData)
  const ATTACH_KEY = 'erpReqAttach';
  const loadLocalAttachments = (): Record<string, { attachmentData?: string; attachmentName?: string; attachmentType?: string }> => {
    try { return JSON.parse(localStorage.getItem(ATTACH_KEY) || '{}'); } catch { return {}; }
  };
  const saveLocalAttachment = (id: string, data: { attachmentData?: string; attachmentName?: string; attachmentType?: string }) => {
    const all = loadLocalAttachments();
    all[id] = data;
    try { localStorage.setItem(ATTACH_KEY, JSON.stringify(all)); } catch {
      try {
        const entries = Object.entries(all);
        const sorted = entries.sort((a, b) => {
          const aLen = a[1].attachmentData?.length || 0;
          const bLen = b[1].attachmentData?.length || 0;
          return aLen - bLen;
        });
        const kept = Object.fromEntries(sorted.slice(-10));
        localStorage.setItem(ATTACH_KEY, JSON.stringify(kept));
      } catch {}
    }
  };
  const saveLocalAttachmentsBulk = (data: Record<string, { attachmentData?: string; attachmentName?: string; attachmentType?: string }>) => {
    try { localStorage.setItem(ATTACH_KEY, JSON.stringify(data)); } catch {
      try {
        const entries = Object.entries(data);
        const sorted = entries.sort((a, b) => {
          const aLen = a[1].attachmentData?.length || 0;
          const bLen = b[1].attachmentData?.length || 0;
          return aLen - bLen;
        });
        const kept = Object.fromEntries(sorted.slice(-10));
        localStorage.setItem(ATTACH_KEY, JSON.stringify(kept));
      } catch {}
    }
  };

  // Persist requests to localStorage whenever they change
  const REQUESTS_KEY = 'erpRequests';
  const saveLocalRequests = (reqs: ERPRequest[]) => {
    try { localStorage.setItem(REQUESTS_KEY, JSON.stringify(reqs)); } catch {}
  };

  // Load requests from backend, fall back to localStorage
  useEffect(() => {
    // Requests are authenticated data; do not fire before sign-in.
    if (!getApiToken()) return;
    const localAttach = loadLocalAttachments();
    apiFetch(`${API}/requests`)
      .then(r => r.ok ? r.json() : null)
      .then(async (data) => {
        const saved = localStorage.getItem(REQUESTS_KEY);
        const local = saved ? JSON.parse(saved) as ERPRequest[] : [];
        // If backend returned empty but localStorage has data, use localStorage
        if (data && data.length > 0) {
          const merged = (data as ERPRequest[]).map(r => ({ ...r, ...localAttach[r.id] }));
          setState(s => ({ ...s, requests: merged }));
          saveLocalRequests(merged);
        } else if (local.length > 0) {
          const merged = local.map(r => ({ ...r, ...localAttach[r.id] }));
          setState(s => ({ ...s, requests: merged }));
          // Restore data to backend (server may have restarted)
          for (const req of local) {
            await apiFetch(`${API}/requests/${req.id}`, {
              method: 'PUT',
              body: JSON.stringify(req),
            }).catch(() => {});
          }
        }
      })
      .catch(() => {
        // Backend unreachable — load from localStorage
        try {
          const saved = localStorage.getItem(REQUESTS_KEY);
          if (saved) {
            const parsed = JSON.parse(saved) as ERPRequest[];
            const merged = parsed.map(r => ({ ...r, ...localAttach[r.id] }));
            setState(s => ({ ...s, requests: merged }));
          }
        } catch {}
      });
  }, [state.loggedIn]);

  // Requests
  const addHistory = (username: string, name: string, action: string, details?: string) => ({
    action, user: username, userName: name,
    date: new Date().toISOString().slice(0, 16).replace('T', ' '),
    details,
  });

  const addRequest = useCallback(async (r: Omit<ERPRequest, 'id'>) => {
    const reqId = `REQ-${Date.now()}`;
    const newReq = {
      ...r,
      id: reqId,
      history: [addHistory(r.submittedBy, r.submittedName, 'Created', 'Request submitted')],
    } as ERPRequest;

    if (getApiToken()) {
      // Requests are shared data: every department, approver and the requester
      // after a reload read them from the server. Persist before showing the
      // request locally, so a failure is visible and never silently lost.
      const res = await apiFetch(`${API}/requests`, {
        method: 'POST',
        body: JSON.stringify(newReq),
      });
      if (!res.ok) {
        const fail = await res.json().catch(() => null);
        throw new Error((fail && (fail.error || fail.message)) || `The request could not be submitted (${res.status}).`);
      }
    }

    if (r.attachments?.length) {
      saveLocalAttachment(reqId, { attachmentData: r.attachments[0].data, attachmentName: r.attachments[0].name, attachmentType: r.attachments[0].type });
    } else if (r.attachmentData) {
      saveLocalAttachment(reqId, { attachmentData: r.attachmentData, attachmentName: r.attachmentName, attachmentType: r.attachmentType });
    }
    setState(s => {
      const updated = [...s.requests, newReq];
      saveLocalRequests(updated);
      return { ...s, requests: updated };
    });
    setTimeout(() => {
      const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
      import('@/lib/email-templates').then(({ requestSubmitted, managerApprovalRequired }) => {
        const subEmail = USERS.find(u => u.username === newReq.submittedBy)?.email;
        if (subEmail) {
          fetch('/api/email/send', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: [subEmail], subject: `Request Submitted Successfully - ${reqId}`,
              html: requestSubmitted(newReq.submittedName, reqId, newReq.category || '', newReq.submittedDept || '', nowStr, newReq.status),
            }),
          }).catch(() => {});
        }
        if (newReq.targetDept) {
          const mgrEmail = USERS.find(u => u.dept === newReq.targetDept && (u.role === 'Manager' || u.role === 'Super Admin'))?.email;
          if (mgrEmail) {
            fetch('/api/email/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: [mgrEmail], subject: `Approval Required - New Employee Request`,
                html: managerApprovalRequired('Manager', newReq.submittedName, newReq.submittedDept || '', newReq.category || '', reqId, nowStr),
              }),
            }).catch(() => {});
          }
        }
      }).catch(() => {});
    }, 100);
  }, []);

  const updateRequest = useCallback(async (id: string, updates: Partial<ERPRequest>) => {
    const localAttach = loadLocalAttachments();
    const attachData = localAttach[id];
    const currentReq = state.requests.find(x => x.id === id);
    await apiFetch(`${API}/requests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(attachData ? { ...updates, ...attachData } : updates),
    }).catch(() => {});
    setState(s => {
      const req = s.requests.find(x => x.id === id);
      const updated = s.requests.map(x => x.id === id ? { ...x, ...updates } : x);
      saveLocalRequests(updated);
      const newStatus = updates.status;
      if (newStatus === 'Completed' || newStatus === 'Approved' || newStatus === 'Rejected') {
        const crossData = { ...s.crossModuleData };
        crossData[`approval_${id}`] = { requestId: id, status: newStatus, updatedAt: new Date().toISOString(), title: req?.title || '', dept: req?.submittedDept || '' };
        // Sync with projects
        if (req?.category === 'Project' || req?.title?.toLowerCase().includes('project')) {
          const projIdx = s.projects.findIndex(p => p.name === req?.title);
          if (projIdx >= 0 && newStatus === 'Completed') {
            const proj = { ...s.projects[projIdx], status: 'In Progress' as const };
            const projects = [...s.projects];
            projects[projIdx] = proj;
            crossData.projects_sync = { id: proj.id, status: 'In Progress', timestamp: Date.now() };
            return { ...s, requests: updated, crossModuleData: crossData, projects };
          }
        }
        // Sync with budgets
        const reqAny = req as any;
        if (req && reqAny.amount && newStatus === 'Completed') {
          const budgetItem = s.budgetData.find(b => b.dept === req.submittedDept);
          if (budgetItem) {
            const budgetData = s.budgetData.map(b => b.dept === req.submittedDept ? { ...b, spent: (b.spent || 0) + Number(reqAny.amount || 0) } : b);
            crossData.budget_sync = { dept: req.submittedDept, amount: reqAny.amount, timestamp: Date.now() };
            return { ...s, requests: updated, crossModuleData: crossData, budgetData };
          }
        }
        return { ...s, requests: updated, crossModuleData: crossData };
      }
      return { ...s, requests: updated };
    });
    if (updates.status && currentReq) {
      const cmt = (updates as any).comment || (updates.comments?.length ? updates.comments[updates.comments.length - 1] : null);
      const commentStr = cmt ? (typeof cmt === 'object' ? (cmt as any).message || '' : String(cmt)) : '';
      const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setTimeout(() => {
        const subEmail = USERS.find(u => u.username === currentReq.submittedBy)?.email;
        if (!subEmail) return;
        import('@/lib/email-templates').then(({ requestApproved, requestRejected, requestCompleted }) => {
          if (updates.status === 'Approved') {
            fetch('/api/email/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: [subEmail], subject: `Your Request Has Been Approved - ${id}`,
                html: requestApproved(currentReq.submittedName, id, currentReq.category || '', currentReq.managerName || 'System', nowStr),
              }),
            }).catch(() => {});
          } else if (updates.status === 'Rejected') {
            fetch('/api/email/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: [subEmail], subject: `Request Not Approved - ${id}`,
                html: requestRejected(currentReq.submittedName, id, currentReq.category || '', currentReq.managerName || 'System', commentStr),
              }),
            }).catch(() => {});
          } else if (updates.status === 'Completed') {
            fetch('/api/email/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: [subEmail], subject: `Request Completed - ${id}`,
                html: requestCompleted(currentReq.submittedName, id, currentReq.category || '', currentReq.managerName || 'System', nowStr),
              }),
            }).catch(() => {});
          }
        }).catch(() => {});
      }, 100);
    }
  }, []);

  const addComment = useCallback(async (requestId: string, comment: Omit<RequestComment, 'id'>) => {
    await apiFetch(`${API}/requests/${requestId}`, {
      method: 'PUT',
      body: JSON.stringify({ comment }),
    }).catch(() => {});
    setState(s => {
      const updated = s.requests.map(r => r.id === requestId ? { ...r, comments: [...(r.comments || []), { ...comment, id: 'C' + Date.now() } as RequestComment] } : r);
      saveLocalRequests(updated);
      return { ...s, requests: updated };
    });
  }, []);

  const NOTIF_KEY = 'erpNotifs';
  const AUDIT_KEY = 'erpAudit';
  const saveLocalNotifs = (n: NotificationRecord[]) => { try { localStorage.setItem(NOTIF_KEY, JSON.stringify(n)); } catch {} };
  const saveLocalAudit = (a: AuditLog[]) => { try { localStorage.setItem(AUDIT_KEY, JSON.stringify(a)); } catch {} };

  // Muting on Announcements & Alerts changes what the bell shows.
  const [notifTurn, setNotifTurn] = useState(0);
  useEffect(() => {
    const again = () => setNotifTurn(n => n + 1);
    window.addEventListener('erp:reload-notifications', again);
    return () => window.removeEventListener('erp:reload-notifications', again);
  }, []);

  // Load notifications from sync API, fall back to localStorage
  useEffect(() => {
    if (!getApiToken()) return;
    apiFetch(`${API}/notifs`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && data.length) {
          // Newest first, the same order new notifications are added in this session.
          const sorted = data.filter((x: any) => !x.muted).sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
          setState(s => ({ ...s, notifications: sorted }));
          saveLocalNotifs(sorted);
        } else {
          const n = localStorage.getItem(NOTIF_KEY);
          if (n) {
            const parsed = JSON.parse(n);
            setState(s => ({ ...s, notifications: parsed }));
            parsed.forEach((x: any) => apiFetch(`${API}/notifs`, { method: 'POST', body: JSON.stringify(x) }).catch(() => {}));
          }
        }
      })
      .catch(() => {
        try {
          const n = localStorage.getItem(NOTIF_KEY);
          if (n) setState(s => ({ ...s, notifications: JSON.parse(n) }));
        } catch {}
      });
  }, [state.loggedIn, notifTurn]);

  const addNotification = useCallback((n: Omit<NotificationRecord, 'id'>) => {
    const id = `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const notif = { ...n, id } as NotificationRecord;
    apiFetch(`${API}/notifs`, { method: 'POST', body: JSON.stringify(notif) }).catch(() => {});
    setState(s => {
      const updated = [notif, ...s.notifications];
      saveLocalNotifs(updated);
      return { ...s, notifications: updated };
    });
  }, []);

  const markNotifRead = useCallback((id: string) => {
    // Read state is kept on the server too, so it follows the user to other devices.
    apiFetch(`${API}/notifs`, { method: 'PATCH', body: JSON.stringify({ ids: [id] }) }).catch(() => {});
    setState(s => {
      const updated = s.notifications.map(x => x.id === id ? { ...x, read: true } : x);
      saveLocalNotifs(updated);
      return { ...s, notifications: updated };
    });
  }, []);

  const markAllNotifRead = useCallback((user: string) => {
    apiFetch(`${API}/notifs`, { method: 'PATCH', body: JSON.stringify({ all: true }) }).catch(() => {});
    setState(s => {
      const updated = s.notifications.map(x => x.user === user ? { ...x, read: true } : x);
      saveLocalNotifs(updated);
      return { ...s, notifications: updated };
    });
  }, []);

  // Load audit from sync API, fall back to localStorage
  useEffect(() => {
    if (!getApiToken()) return;
    apiFetch(`${API}/audit`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && data.length) {
          setState(s => ({ ...s, auditLogs: data }));
          saveLocalAudit(data);
        } else {
          const a = localStorage.getItem(AUDIT_KEY);
          if (a) {
            const parsed = JSON.parse(a);
            setState(s => ({ ...s, auditLogs: parsed }));
            parsed.forEach((x: any) => apiFetch(`${API}/audit`, { method: 'POST', body: JSON.stringify(x) }).catch(() => {}));
          }
        }
      })
      .catch(() => {
        try {
          const a = localStorage.getItem(AUDIT_KEY);
          if (a) setState(s => ({ ...s, auditLogs: JSON.parse(a) }));
        } catch {}
      });
  }, [state.loggedIn]);

  const addAuditLog = useCallback((entry: Omit<AuditLog, 'time' | 'ip'> & { ip?: string }) => {
    /* The API stamps the real client IP; the browser value is only a fallback. */
    const log = { ...entry, ip: entry.ip ?? '', time: new Date().toISOString() } as AuditLog;
    apiFetch(`${API}/audit`, { method: 'POST', body: JSON.stringify(log) }).catch(() => {});
    setState(s => {
      const updated = [log, ...s.auditLogs];
      saveLocalAudit(updated);
      return { ...s, auditLogs: updated };
    });
  }, []);

  // User management
  const addUser = useCallback((u: Omit<SystemUser, 'id'>) => {
    const id = `U${String(USERS.length + 1).padStart(3, '0')}`;
    USERS.push({ ...u, id } as SystemUser);
    setState(s => ({ ...s }));
  }, []);

  const updateUser = useCallback((username: string, updates: Partial<SystemUser>) => {
    const idx = USERS.findIndex(u => u.username === username);
    if (idx >= 0) {
      USERS[idx] = { ...USERS[idx], ...updates };
    }
    setState(s => ({ ...s }));
  }, []);

  // Permits
  const addPermit = useCallback((p: Omit<Permit, 'id'>) => {
    setState(s => {
      const id = `P-2025-${String(s.permitSeq + 1).padStart(4, '0')}`;
      return { ...s, permits: [{ ...p, id }, ...s.permits], permitSeq: s.permitSeq + 1 };
    });
  }, []);

  const updatePermit = useCallback((id: string, p: Partial<Permit>) => {
    setState(s => ({ ...s, permits: s.permits.map(x => x.id === id ? { ...x, ...p } : x) }));
  }, []);

  const deletePermit = useCallback((id: string) => {
    setState(s => ({ ...s, permits: s.permits.filter(x => x.id !== id) }));
  }, []);

  // Projects
  const addProject = useCallback((p: Omit<Project, 'id'>): Project => {
    const id = `PRJ-${Date.now().toString(36).toUpperCase()}`;
    const created: Project = { ...(p as Project), id };
    setState(s => ({ ...s, projects: [{ ...created }, ...s.projects], projectSeq: s.projectSeq + 1 }));
    return created;
  }, []);

  const updateProject = useCallback((id: string, p: Partial<Project>) => {
    setState(s => ({ ...s, projects: s.projects.map(x => x.id === id ? { ...x, ...p } : x) }));
  }, []);

  const deleteProject = useCallback((id: string) => {
    setState(s => ({ ...s, projects: s.projects.filter(x => x.id !== id) }));
  }, []);

  const addTask = useCallback((t: Omit<ProjectTask, 'id'>) => {
    setState(s => {
      const id = 'TSK-' + crypto.randomUUID();
      return { ...s, projectTasks: [...s.projectTasks, { ...t, id }], taskSeq: s.taskSeq + 1 };
    });
  }, []);

  const updateTask = useCallback((id: string, t: Partial<ProjectTask>) => {
    setState(s => ({ ...s, projectTasks: s.projectTasks.map(x => x.id === id ? { ...x, ...t } : x) }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setState(s => ({ ...s, projectTasks: s.projectTasks.filter(x => x.id !== id) }));
  }, []);

  // Project costing / approval workflow / activity trail
  const addCost = useCallback((c: Omit<ProjectCostLine, 'id'>) => {
    const row = { ...c, id: `PC-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` } as ProjectCostLine;
    setState(s => ({ ...s, projectCosts: [row, ...s.projectCosts] }));
    return row;
  }, []);

  const updateCost = useCallback((id: string, c: Partial<ProjectCostLine>) => {
    setState(s => ({ ...s, projectCosts: s.projectCosts.map(x => x.id === id ? { ...x, ...c } : x) }));
  }, []);

  const deleteCost = useCallback((id: string) => {
    setState(s => ({ ...s, projectCosts: s.projectCosts.filter(x => x.id !== id) }));
  }, []);

  const addApproval = useCallback((a: Omit<ProjectApproval, 'id'>) => {
    setState(s => ({ ...s, projectApprovals: [{ ...a, id: `PA-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }, ...s.projectApprovals] }));
  }, []);

  const addActivity = useCallback((a: Omit<ProjectActivityLog, 'id'>) => {
    setState(s => ({ ...s, projectActivity: [{ ...a, id: `PACT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }, ...s.projectActivity] }));
  }, []);

  const addReview = useCallback((r: Omit<ProjectReview, 'id'> & { id?: string }): ProjectReview => {
    const row: ProjectReview = { ...r, id: r.id || `PRV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
    setState(s => ({ ...s, projectReviews: [row, ...s.projectReviews] }));
    return row;
  }, []);

  const addChangeRequest = useCallback((r: Omit<ProjectChangeRequest, 'id'> & { id?: string }): ProjectChangeRequest => {
    const row: ProjectChangeRequest = { ...r, id: r.id || `PCR-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
    setState(s => ({ ...s, projectChangeRequests: [row, ...s.projectChangeRequests] }));
    return row;
  }, []);

  const updateChangeRequest = useCallback((id: string, updates: Partial<ProjectChangeRequest>) => {
    setState(s => ({ ...s, projectChangeRequests: s.projectChangeRequests.map(x => x.id === id ? { ...x, ...updates } : x) }));
  }, []);

  // Assets
  const addAsset = useCallback((a: Omit<Asset, 'id'>) => {
    setState(s => {
      const id = `A-${String(s.assetSeq + 1).padStart(4, '0')}`;
      return { ...s, assets: [{ ...a, id }, ...s.assets], assetSeq: s.assetSeq + 1 };
    });
  }, []);

  const updateAsset = useCallback((id: string, a: Partial<Asset>) => {
    setState(s => ({ ...s, assets: s.assets.map(x => x.id === id ? { ...x, ...a } : x) }));
  }, []);

  const addTransaction = useCallback((t: Omit<InventoryTransaction, 'id'>) => {
    setState(s => {
      const id = `TXN-${String(s.inventoryTransactions.length + 1).padStart(3, '0')}`;
      return { ...s, inventoryTransactions: [{ ...t, id }, ...s.inventoryTransactions] };
    });
  }, []);

  // Finance
  const addLPO = useCallback((l: Omit<LPO, 'id'>) => {
    setState(s => {
      const id = `LPO-${s.lpoSeq + 1}`;
      return { ...s, lpoData: [{ ...l, id }, ...s.lpoData], lpoSeq: s.lpoSeq + 1 };
    });
  }, []);

  const updateLPO = useCallback((id: string, l: Partial<LPO>) => {
    setState(s => ({ ...s, lpoData: s.lpoData.map(x => x.id === id ? { ...x, ...l } : x) }));
  }, []);

  const deleteLPO = useCallback((id: string) => {
    const all = stateRef.current.lpoData;
    const row = all.find(x => x.id === id);
    const rest = all.filter(x => x.id !== id);
    setState(s => ({ ...s, lpoData: s.lpoData.filter(x => x.id !== id) }));
    try { localStorage.setItem('fin_lpos_v2', JSON.stringify(rest)); } catch {}
    if (row) void tombstoneRow('lpoData', row as unknown as BridgeRow);
  }, [tombstoneRow]);

  const updateBudget = useCallback((dept: string, budget: number) => {
    setState(s => ({ ...s, budgetData: s.budgetData.map(x => x.dept === dept ? { ...x, budget } : x) }));
  }, []);

  const addPettyCash = useCallback((entry: PettyCashEntry) => {
    setState(s => {
      const newBalance = entry.type === 'topup'
        ? s.pettyCashBalance + entry.amount
        : s.pettyCashBalance - entry.amount;
      return {
        ...s,
        pettyCashBalance: Math.max(0, newBalance),
        pettyCashHistory: [entry, ...s.pettyCashHistory],
        pettyCashLastTopup: entry.type === 'topup' ? entry.date : s.pettyCashLastTopup,
      };
    });
  }, []);

  // HR
  const updateEmployee = useCallback((id: string, e: Partial<Employee>) => {
    setState(s => ({ ...s, employees: s.employees.map(x => x.id === id ? { ...x, ...e } : x) }));
  }, []);

  /**
   * The one employee master. HR's register edits it in place, so the setter
   * takes the same updater form React does — a screen that adds an employee
   * while a server pull is in flight must not write over the pulled list.
   */
  const setEmployees = useCallback((emps: Employee[] | ((prev: Employee[]) => Employee[])) => {
    setState(s => ({
      ...s,
      employees: typeof emps === 'function' ? (emps as (prev: Employee[]) => Employee[])(s.employees) : emps,
    }));
  }, []);

  const addHRRequest = useCallback((r: Omit<HRRequest, 'id'>) => {
    setState(s => {
      const id = `REQ-${s.hrRequests.length + 1}`;
      return { ...s, hrRequests: [{ ...r, id }, ...s.hrRequests] };
    });
  }, []);

  const updateHRRequest = useCallback((idx: number, status: string) => {
    setState(s => {
      const hrRequests = [...s.hrRequests];
      if (hrRequests[idx]) hrRequests[idx] = { ...hrRequests[idx], status };
      return { ...s, hrRequests };
    });
  }, []);

  // Marketing
  const addCampaign = useCallback((c: Campaign) => {
    setState(s => ({ ...s, campaigns: [...s.campaigns, c] }));
  }, []);

  const updateCampaign = useCallback((idx: number, c: Partial<Campaign>) => {
    setState(s => {
      const campaigns = [...s.campaigns];
      if (campaigns[idx]) campaigns[idx] = { ...campaigns[idx], ...c };
      return { ...s, campaigns };
    });
  }, []);

  const addSocialPost = useCallback((p: SocialPost) => {
    setState(s => ({ ...s, socialPosts: [...s.socialPosts, p], socialPostSeq: s.socialPostSeq + 1 }));
  }, []);

  // Training
  const addCourse = useCallback((c: Omit<Course, 'id'>) => {
    setState(s => {
      const id = `CRS-${String(s.courseSeq + 1).padStart(3, '0')}`;
      return { ...s, courses: [...s.courses, { ...c, id }], courseSeq: s.courseSeq + 1 };
    });
  }, []);

  const updateCourse = useCallback((id: string, c: Partial<Course>) => {
    setState(s => ({ ...s, courses: s.courses.map(x => x.id === id ? { ...x, ...c } : x) }));
  }, []);

  // Fines
  const addFine = useCallback((f: Omit<Fine, 'id'>) => {
    setState(s => {
      const id = `FIN-${String(s.fines.length + 1).padStart(3, '0')}`;
      return { ...s, fines: [...s.fines, { ...f, id }] };
    });
  }, []);

  const updateFine = useCallback((id: string, f: Partial<Fine>) => {
    setState(s => ({ ...s, fines: s.fines.map(x => x.id === id ? { ...x, ...f } : x) }));
  }, []);

  // Modals
  const openAIModal = useCallback(() => setState(s => ({ ...s, aiModalOpen: true })), []);
  const closeAIModal = useCallback(() => setState(s => ({ ...s, aiModalOpen: false })), []);
  const openEmpModal = useCallback((id: string) => setState(s => ({ ...s, empModalOpen: true, empModalId: id })), []);
  const closeEmpModal = useCallback(() => setState(s => ({ ...s, empModalOpen: false, empModalId: null })), []);
  const openEmpEditModal = useCallback((id: string) => setState(s => ({ ...s, empEditModalOpen: true, empEditModalId: id })), []);
  const closeEmpEditModal = useCallback(() => setState(s => ({ ...s, empEditModalOpen: false, empEditModalId: null })), []);
  const openReqModal = useCallback(() => setState(s => ({ ...s, reqModalOpen: true })), []);
  const closeReqModal = useCallback(() => setState(s => ({ ...s, reqModalOpen: false })), []);
  const setFocusRequestId = useCallback((id: string) => setState(s => ({ ...s, focusRequestId: id })), []);
  const openProfileModal = useCallback(() => setState(s => ({ ...s, profileModalOpen: true })), []);
  const closeProfileModal = useCallback(() => setState(s => ({ ...s, profileModalOpen: false })), []);
  const updateCurrentUser = useCallback((updates: Partial<SystemUser>) => {
    setState(s => {
      if (!s.currentUser) return s;
      Object.assign(s.currentUser, updates);
      const idx = USERS.findIndex(u => u.username === s.currentUser!.username);
      if (idx >= 0) Object.assign(USERS[idx], updates);
      return { ...s, currentUser: { ...s.currentUser } };
    });
  }, []);

  const uploadFile = useCallback(async (file: File): Promise<SharedFile> => {
    const id = `FILE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isExcel = ['xlsx', 'xls', 'csv'].includes(ext);
    const isPdf = ext === 'pdf';
    const isImage = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext);
    const category = isExcel ? 'excel' : isPdf ? 'pdf' : isImage ? 'image' : 'other';
    let parsedData: Record<string, any>[] | undefined;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      if (isImage || isPdf) reader.readAsDataURL(file);
      else reader.readAsDataURL(file);
    });
    if (isExcel) {
      try {
        const XLSX = await import('xlsx');
        const arrayBuf = await file.arrayBuffer();
        const wb = XLSX.read(arrayBuf, { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        parsedData = XLSX.utils.sheet_to_json(firstSheet);
      } catch (e) { console.warn('Excel parse failed:', e); }
    }
    const sf: SharedFile = { id, name: file.name, type: file.type, size: file.size, category, uploadedBy: state.currentUser?.username || 'unknown', uploadedAt: new Date().toISOString(), dataUrl, parsedData };
    setState(s => {
      const updated = [sf, ...s.sharedFiles];
      try { localStorage.setItem('erp_shared_files', JSON.stringify(updated)); } catch {}
      return { ...s, sharedFiles: updated };
    });
    return sf;
  }, [state.currentUser]);

  const deleteSharedFile = useCallback((id: string) => {
    setState(s => {
      const updated = s.sharedFiles.filter(f => f.id !== id);
      try { localStorage.setItem('erp_shared_files', JSON.stringify(updated)); } catch {}
      return { ...s, sharedFiles: updated };
    });
  }, []);

  const setCrossModuleData = useCallback((key: string, data: any) => {
    setState(s => ({ ...s, crossModuleData: { ...s.crossModuleData, [key]: data } }));
  }, []);

  const getCrossModuleData = useCallback((key: string) => {
    return state.crossModuleData[key];
  }, [state.crossModuleData]);

  const syncDeptBudgets = useCallback((budgets: FinanceBudget[]) => {
    setState(s => ({ ...s, deptBudgets: budgets }));
  }, []);

  const syncBudgetHistory = useCallback((history: BudgetHistoryEntry[]) => {
    setState(s => ({ ...s, budgetHistory: history }));
  }, []);

  const syncEmpDocuments = useCallback((docs: EmployeeDocument[]) => {
    setState(s => ({ ...s, empDocuments: docs }));
  }, []);

  const tFn = useCallback((key: string, fallback?: string) => {
    return i18nT(state.lang, key, fallback);
  }, [state.lang]);

  // Generic admin setter: updates a core dataset in state and mirrors to the
  // localStorage keys that modules read so edits survive reloads.
  const adminSet = useCallback((key: string, data: unknown[]) => {
    setState(s => {
      const LS_MAP: Record<string, string> = {
        employees: 'hr_employees',
        assets: 'ast_assets',
        lpoData: 'fin_lpos_v2',
        budgetData: 'erp_budget_data_v1',
        projects: 'prj_projects',
        permits: 'svc_permits',
        courses: 'trn_courses',
        campaigns: 'mkt_data_campaigns',
        socialPosts: 'mkt_data_posts',
      };
      const lsKey = LS_MAP[key];
      if (lsKey) {
        try { localStorage.setItem(lsKey, JSON.stringify(data)); } catch {}
      }
      return { ...s, [key]: data } as ERPState;
    });
    if (DATA_BRIDGE[key]) {
      pushRowsToServer(key, data as BridgeRow[]);
      localSigRef.current[key] = rowsSignature(data as BridgeRow[]);
    }
  }, [pushRowsToServer]);

  // Load shared files from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('erp_shared_files');
      if (saved) setState(s => ({ ...s, sharedFiles: JSON.parse(saved) }));
    } catch {}
  }, []);

  // Sync empDocuments from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('hr_emp_documents');
      if (saved) setState(s => ({ ...s, empDocuments: JSON.parse(saved) }));
    } catch {}
  }, []);

  // Refresh empDocuments when storage changes from another tab
  useEffect(() => {
    const handler = () => {
      try {
        const saved = localStorage.getItem('hr_emp_documents');
        if (saved) setState(s => ({ ...s, empDocuments: JSON.parse(saved) }));
      } catch {}
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  // Expiry alert notifications for employee documents
  const expiryNotified = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    const docs = state.empDocuments;
    if (!docs.length || !state.currentUser) return;
    const daysThresholds = [90, 60, 30, 15, 7];
    const today = new Date();
    docs.forEach(doc => {
      if (!doc.expiryDate || doc.status === 'Expired') return;
      const expiry = new Date(doc.expiryDate);
      const diff = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diff < 0) return; // already expired
      const threshold = daysThresholds.find(t => diff <= t);
      if (threshold !== undefined) {
        const key = `${doc.id}-${threshold}`;
        if (expiryNotified.current.has(key)) return;
        const empName = doc.empId ? state.employees.find(e => e.id === doc.empId)?.name || doc.empId : doc.empId;
        addNotification({
          type: 'warning',
          message: `[${threshold}d] ${doc.name} for ${empName} expires on ${doc.expiryDate} (${diff} days)`,
          user: state.currentUser!.username,
          read: false,
          date: new Date().toISOString(),
          requestId: '',
        });
        expiryNotified.current.add(key);
      }
    });
  }, [state.empDocuments, state.currentUser, state.employees, addNotification]);


  return (
    <ERPContext.Provider value={{
      ...state,
      setActiveModule, toggleDark, toggleLang, toggleSidebar,
      login, confirmMfa, logout,
      addRequest, updateRequest, addComment,
      addNotification, markNotifRead, markAllNotifRead, addAuditLog,
      addUser, updateUser,
      addPermit, updatePermit, deletePermit,
      addProject, updateProject, deleteProject,
      refreshProjectTasks: () => pullTableFromServer('projectTasks', 'project_tasks'),
      addTask, updateTask, deleteTask,
      addCost, updateCost, deleteCost, addApproval, addActivity, addReview,
    addChangeRequest, updateChangeRequest,
      addAsset, updateAsset, addTransaction,
      addLPO, updateLPO, deleteLPO, updateBudget, addPettyCash,
      updateEmployee, setEmployees, addHRRequest, updateHRRequest,
      addCampaign, updateCampaign, addSocialPost,
      addCourse, updateCourse,
      addFine, updateFine,
      openAIModal, closeAIModal,
      openEmpModal, closeEmpModal,
      openEmpEditModal, closeEmpEditModal,
      openReqModal, closeReqModal,
      focusRequestId: state.focusRequestId, setFocusRequestId,
      openProfileModal, closeProfileModal,
      updateCurrentUser,
      uploadFile, deleteSharedFile, setCrossModuleData, getCrossModuleData,
      syncDeptBudgets, syncBudgetHistory, syncEmpDocuments,
      adminSet,
      t: tFn,
    }}>
      {children}
    </ERPContext.Provider>
  );
}

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
