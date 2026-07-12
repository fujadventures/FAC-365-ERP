'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

const API = '/api/sync';
const REMOTE_API = 'http://192.168.0.103:4000/api';

let _currentUserDept = '';

const apiFetch = (url: string, init?: RequestInit) =>
  fetch(url, {
    ...init,
    headers: {
      ...init?.headers,
      'Content-Type': 'application/json',
      'X-User-Department': _currentUserDept,
    },
  });

import type {
  Employee, Permit, Project, ProjectTask, Asset, InventoryTransaction,
  Course, LPO, BudgetItem, Campaign, SocialPost, HRRequest, Fine,
  ModuleId, PettyCashEntry, SystemUser, ERPRequest, AuditLog, RequestComment, SharedFile,
  FinanceBudget, BudgetHistoryEntry, EmployeeDocument,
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
  darkMode: boolean;
  lang: 'en' | 'ar';
  sidebarOpen: boolean;
  currentUser: SystemUser | null;
  loggedIn: boolean;
  employees: Employee[];
  permits: Permit[];
  projects: Project[];
  projectTasks: ProjectTask[];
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
  addAuditLog: (entry: Omit<AuditLog, 'time'>) => void;
  // User management
  addUser: (u: Omit<SystemUser, 'id'>) => void;
  updateUser: (username: string, updates: Partial<SystemUser>) => void;
  // Permits
  addPermit: (p: Omit<Permit, 'id'>) => void;
  updatePermit: (id: string, p: Partial<Permit>) => void;
  deletePermit: (id: string) => void;
  // Projects
  addProject: (p: Omit<Project, 'id'>) => void;
  updateProject: (id: string, p: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  addTask: (t: Omit<ProjectTask, 'id'>) => void;
  updateTask: (id: string, t: Partial<ProjectTask>) => void;
  deleteTask: (id: string) => void;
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
  setEmployees: (emps: Employee[]) => void;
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
  // i18n
  t: (key: string, fallback?: string) => string;
}

const ERPContext = createContext<(ERPState & ERPActions) | null>(null);

export function ERPProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ERPState>({
    activeModule: 'dashboard',
    darkMode: false,
    lang: 'en',
    sidebarOpen: true,
    currentUser: null,
    loggedIn: false,
    employees: EMPLOYEES,
    permits: INITIAL_PERMITS,
    projects: INITIAL_PROJECTS,
    projectTasks: INITIAL_PROJECT_TASKS,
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
  });

  // Auto-login from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('erpUser');
    const savedModule = localStorage.getItem('erpActiveModule') as ModuleId | null;
    if (saved) {
      const user = USERS.find(u => u.username === saved);
      if (user) {
        _currentUserDept = user.dept;
        setState(s => ({ ...s, currentUser: user, loggedIn: true, activeModule: savedModule && savedModule !== 'dashboard' ? savedModule : s.activeModule }));
      }
    }
  }, []);

  const setActiveModule = useCallback((id: ModuleId) => {
    setState(s => ({ ...s, activeModule: id }));
    try { localStorage.setItem('erpActiveModule', id); } catch {}
  }, []);

  const toggleDark = useCallback(() => {
    setState(s => {
      const darkMode = !s.darkMode;
      document.body.classList.toggle('dark', darkMode);
      return { ...s, darkMode };
    });
  }, []);

  const toggleLang = useCallback(() => {
    setState(s => ({ ...s, lang: s.lang === 'en' ? 'ar' : 'en' }));
  }, []);

  const toggleSidebar = useCallback(() => {
    setState(s => ({ ...s, sidebarOpen: !s.sidebarOpen }));
  }, []);

  // Auth - Local (static users with SHA-256 hashed passwords)
  const loginAttempts = React.useRef<Map<string, { count: number; lastAttempt: number }>>(new Map());
  const login = useCallback(async (username: string, password: string): Promise<boolean | 'mfa_required'> => {
    const now = Date.now();
    const attempt = loginAttempts.current.get(username) || { count: 0, lastAttempt: 0 };
    if (attempt.count >= 5 && now - attempt.lastAttempt < 300000) return false;
    if (now - attempt.lastAttempt > 300000) {
      attempt.count = 0;
      attempt.lastAttempt = 0;
    }
    const user = USERS.find(u => u.username === username);
    if (!user) return false;
    const valid = user.password === password;
    if (!valid) {
      attempt.count++;
      attempt.lastAttempt = now;
      loginAttempts.current.set(username, attempt);
      return false;
    }
    // Check MFA
    if (user.mfaEnabled) {
      setState(s => ({ ...s, mfaPendingUser: username }));
      return 'mfa_required';
    }
    loginAttempts.current.delete(username);
    doLoginComplete(user, username);
    return true;
  }, []);

  const confirmMfa = useCallback(async (otp: string): Promise<boolean> => {
    const { verifyTOTP } = await import('@/lib/mfa');
    const username = state.mfaPendingUser;
    if (!username) return false;
    const user = USERS.find(u => u.username === username);
    if (!user || !user.mfaSecret) return false;
    if (!await verifyTOTP(user.mfaSecret, otp)) return false;
    setState(s => ({ ...s, mfaPendingUser: null }));
    doLoginComplete(user, username);
    return true;
  }, [state.mfaPendingUser]);

  const doLoginComplete = (user: SystemUser, uname: string) => {
    const ts = new Date().toISOString();
    _currentUserDept = user.dept;
    user.lastLogin = ts;
    const token = typeof btoa !== 'undefined' ? btoa(`${uname}:${ts}:${Math.random().toString(36).slice(2)}`) : '';
    try { localStorage.setItem('erp_token', token); } catch {}
    setState(s => ({
      ...s,
      currentUser: user,
      loggedIn: true,
      auditLogs: [{ time: ts, user: uname, action: 'Login', module: 'System', ip: '127.0.0.1' }, ...s.auditLogs],
    }));
    localStorage.setItem('erpUser', uname);
    if (user.email) {
      import('@/lib/email-templates').then(({ loginAlert }) => {
        fetch('/api/email/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: [user.email], subject: `Login Alert - ${user.name}`,
            html: loginAlert(user.name, uname, ts, user.dept, user.role),
          }),
        }).catch(() => {});
      }).catch(() => {});
    }
  };

  const logout = useCallback(() => {
    _currentUserDept = '';
    localStorage.removeItem('erp_token');
    localStorage.removeItem('erpUser');
    localStorage.removeItem('erpActiveModule');
    setState(s => ({
      ...s, currentUser: null, loggedIn: false, activeModule: 'dashboard',
    }));
  }, []);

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
  }, []);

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
      apiFetch(`${API}/requests`, {
        method: 'POST',
        body: JSON.stringify({ request_id: reqId, ...newReq }),
      }).catch((e: any) => console.error('API POST failed:', e));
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

  // Load notifications from sync API, fall back to localStorage
  useEffect(() => {
    apiFetch(`${API}/notifs`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && data.length) {
          setState(s => ({ ...s, notifications: data }));
          saveLocalNotifs(data);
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
  }, []);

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
    setState(s => {
      const updated = s.notifications.map(x => x.id === id ? { ...x, read: true } : x);
      saveLocalNotifs(updated);
      return { ...s, notifications: updated };
    });
  }, []);

  const markAllNotifRead = useCallback((user: string) => {
    setState(s => {
      const updated = s.notifications.map(x => x.user === user ? { ...x, read: true } : x);
      saveLocalNotifs(updated);
      return { ...s, notifications: updated };
    });
  }, []);

  // Load audit from sync API, fall back to localStorage
  useEffect(() => {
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
  }, []);

  const addAuditLog = useCallback((entry: Omit<AuditLog, 'time'>) => {
    const log = { ...entry, time: new Date().toISOString() } as AuditLog;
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
  const addProject = useCallback((p: Omit<Project, 'id'>) => {
    setState(s => {
      const id = `PRJ-${String(s.projectSeq + 1).padStart(3, '0')}`;
      return { ...s, projects: [{ ...p, id }, ...s.projects], projectSeq: s.projectSeq + 1 };
    });
  }, []);

  const updateProject = useCallback((id: string, p: Partial<Project>) => {
    setState(s => ({ ...s, projects: s.projects.map(x => x.id === id ? { ...x, ...p } : x) }));
  }, []);

  const deleteProject = useCallback((id: string) => {
    setState(s => ({ ...s, projects: s.projects.filter(x => x.id !== id) }));
  }, []);

  const addTask = useCallback((t: Omit<ProjectTask, 'id'>) => {
    setState(s => {
      const id = `TSK-${String(s.taskSeq + 1).padStart(3, '0')}`;
      return { ...s, projectTasks: [...s.projectTasks, { ...t, id }], taskSeq: s.taskSeq + 1 };
    });
  }, []);

  const updateTask = useCallback((id: string, t: Partial<ProjectTask>) => {
    setState(s => ({ ...s, projectTasks: s.projectTasks.map(x => x.id === id ? { ...x, ...t } : x) }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setState(s => ({ ...s, projectTasks: s.projectTasks.filter(x => x.id !== id) }));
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
    setState(s => ({ ...s, lpoData: s.lpoData.filter(x => x.id !== id) }));
  }, []);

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

  const setEmployees = useCallback((emps: Employee[]) => {
    setState(s => ({ ...s, employees: emps }));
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
      addTask, updateTask, deleteTask,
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
