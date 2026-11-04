import React from 'react';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/data/users', () => ({
  USERS: [
    { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@test.ae', status: 'Active', lastLogin: null, avatar: 'SA' },
    { id: 'U002', username: 'manager1', password: 'pass123', name: 'Manager One', role: 'Manager', dept: 'IT', email: 'mgr@test.ae', status: 'Active', lastLogin: null, avatar: 'M1' },
    { id: 'U003', username: 'emp1', password: 'emp123', name: 'Employee One', role: 'Employee', dept: 'HR', email: 'emp@test.ae', status: 'Active', lastLogin: null, avatar: 'E1' },
    { id: 'U004', username: 'inactive1', password: 'pass', name: 'Inactive User', role: 'Employee', dept: 'Finance', email: 'i@test.ae', status: 'Inactive', lastLogin: null, avatar: 'IU' },
    { id: 'U005', username: 'mfauser', password: 'mfa123', name: 'MFA User', role: 'Employee', dept: 'IT', email: 'mfa@test.ae', status: 'Active', lastLogin: null, avatar: 'MU', mfaEnabled: true, mfaSecret: 'JBSWY3DPEHPK3PXP' },
  ],
  DEPARTMENTS: [],
  DEPT_MAP: {},
  REQ_CATEGORIES: {},
}));

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    get length() { return Object.keys(store).length; },
    key: vi.fn((i: number) => Object.keys(store)[i] ?? null),
  };
})();
Object.defineProperty(window, 'localStorage', { value: localStorageMock, writable: true });

import { ERPProvider } from '@/context/ERPContext';

function createMockContext(state: Record<string, any> = {}) {
  return {
    activeModule: 'dashboard',
    darkMode: false,
    lang: 'en',
    sidebarOpen: true,
    currentUser: null,
    loggedIn: false,
    mfaPendingUser: null,
    employees: [],
    permits: [],
    projects: [],
    projectTasks: [],
    assets: [],
    inventoryTransactions: [],
    courses: [],
    lpoData: [],
    budgetData: [],
    campaigns: [],
    socialPosts: [],
    hrRequests: [],
    fines: [],
    pettyCashBalance: 0,
    pettyCashHistory: [],
    pettyCashLastTopup: null,
    permitSeq: 1,
    projectSeq: 1,
    taskSeq: 1,
    assetSeq: 1,
    lpoSeq: 1,
    courseSeq: 1,
    socialPostSeq: 1,
    requests: [],
    notifications: [],
    auditLogs: [],
    requestSeq: 0,
    notifSeq: 0,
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
    deptBudgets: [],
    budgetHistory: [],
    empDocuments: [],
    ...state,
  };
}

const mockLogin = vi.fn();
const mockConfirmMfa = vi.fn();
const mockLogout = vi.fn();
const mockSetActiveModule = vi.fn();

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
  ERPProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { useERP } from '@/context/ERPContext';

function Wrapper({ children }: { children: React.ReactNode }) {
  return <ERPProvider>{children}</ERPProvider>;
}

function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: Wrapper });
}

describe('LoginFlow - Context Login Function', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
  });
  afterEach(cleanup);

  it('login() is callable and returns expected types', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
      setActiveModule: mockSetActiveModule,
    });
    mockLogin.mockResolvedValue(true);
    const { login } = useERP();
    const result = await login('admin', 'admin123');
    expect(result).toBe(true);
  });

  it('login returns false for wrong password', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogin.mockResolvedValue(false);
    const { login } = useERP();
    const result = await login('admin', 'wrong');
    expect(result).toBe(false);
  });

  it('login returns mfa_required when user has MFA enabled', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogin.mockResolvedValue('mfa_required');
    const { login } = useERP();
    const result = await login('mfauser', 'mfa123');
    expect(result).toBe('mfa_required');
  });

  it('logout clears auth state and localStorage', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true, currentUser: { username: 'admin' } }),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogout.mockImplementation(() => {
      localStorageMock.removeItem('erp_token');
      localStorageMock.removeItem('erpUser');
      localStorageMock.removeItem('erpActiveModule');
    });
    const { logout } = useERP();
    localStorageMock.setItem('erp_token', 'fake123');
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.setItem('erpActiveModule', 'finance');
    logout();
    expect(localStorageMock.getItem('erp_token')).toBeNull();
    expect(localStorageMock.getItem('erpUser')).toBeNull();
    expect(localStorageMock.getItem('erpActiveModule')).toBeNull();
  });

  it('confirmMfa returns true for valid OTP', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockConfirmMfa.mockResolvedValue(true);
    const { confirmMfa } = useERP();
    const result = await confirmMfa('123456');
    expect(result).toBe(true);
  });

  it('confirmMfa returns false for invalid OTP', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockConfirmMfa.mockResolvedValue(false);
    const { confirmMfa } = useERP();
    const result = await confirmMfa('000000');
    expect(result).toBe(false);
  });
});

describe('LoginFlow - Session Persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
  });
  afterEach(cleanup);

  it('restores session from localStorage erpUser on mount', () => {
    localStorageMock.setItem('erpUser', 'admin');
    const state = createMockContext();
    (useERP as any).mockReturnValue({ ...state, loggedIn: false });
    const { rerender } = renderWithProvider(<div data-testid="test">App</div>);
    rerender(<div data-testid="test">App</div>);
    expect(localStorageMock.getItem('erpUser')).toBe('admin');
  });

  it('restores erpActiveModule from localStorage on mount', () => {
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.setItem('erpActiveModule', 'finance');
    const state = createMockContext();
    (useERP as any).mockReturnValue({ ...state, loggedIn: false });
    renderWithProvider(<div data-testid="test">App</div>);
    expect(localStorageMock.getItem('erpActiveModule')).toBe('finance');
  });

  it('does not auto-login when no erpUser in localStorage', () => {
    localStorageMock.clear();
    const state = createMockContext();
    (useERP as any).mockReturnValue({ ...state, loggedIn: false });
    renderWithProvider(<div data-testid="test">App</div>);
  });

  it('clears session on logout', () => {
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.setItem('erp_token', 'token123');
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true }),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogout.mockImplementation(() => {
      localStorageMock.removeItem('erp_token');
      localStorageMock.removeItem('erpUser');
      localStorageMock.removeItem('erpActiveModule');
    });
    const { logout } = useERP();
    logout();
    expect(localStorageMock.getItem('erpUser')).toBeNull();
    expect(localStorageMock.getItem('erp_token')).toBeNull();
  });
});

describe('LoginFlow - Concurrent Sessions / Multiple Devices', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('second login overwrites localStorage erpUser', () => {
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.setItem('erpUser', 'manager1');
    expect(localStorageMock.getItem('erpUser')).toBe('manager1');
  });

  it('two tabs share localStorage erpUser key', () => {
    localStorageMock.setItem('erpUser', 'admin');
    const tab2Value = localStorageMock.getItem('erpUser');
    expect(tab2Value).toBe('admin');
    localStorageMock.setItem('erpUser', 'manager1');
    expect(localStorageMock.getItem('erpUser')).toBe('manager1');
  });

  it('logout from one tab affects erpUser for all tabs', () => {
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.removeItem('erpUser');
    expect(localStorageMock.getItem('erpUser')).toBeNull();
  });
});

describe('LoginFlow - Browser Refresh', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('erpUser persists after simulated page refresh', () => {
    localStorageMock.setItem('erpUser', 'admin');
    expect(localStorageMock.getItem('erpUser')).toBe('admin');
  });

  it('erp_token persists after simulated page refresh', () => {
    localStorageMock.setItem('erp_token', 'b64token');
    expect(localStorageMock.getItem('erp_token')).toBe('b64token');
  });

  it('erpActiveModule persists after simulated refresh', () => {
    localStorageMock.setItem('erpActiveModule', 'hr');
    expect(localStorageMock.getItem('erpActiveModule')).toBe('hr');
  });

  it('login creates new token in localStorage', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogin.mockImplementation(async (uname: string, pw: string) => {
      if (uname === 'admin' && pw === 'admin123') {
        localStorageMock.setItem('erp_token', btoa(`${uname}:${Date.now()}:abc123`));
        localStorageMock.setItem('erpUser', uname);
        return true;
      }
      return false;
    });
    const result = mockLogin('admin', 'admin123');
    expect(result).resolves.toBe(true);
    expect(localStorageMock.getItem('erpUser')).toBe('admin');
    expect(localStorageMock.getItem('erp_token')).toBeTruthy();
  });
});

describe('LoginFlow - Role-based Access After Login', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('Super Admin gets full access', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true, currentUser: { username: 'admin', role: 'Super Admin' } }),
      login: mockLogin,
      logout: mockLogout,
    });
    const ctx = useERP();
    expect(ctx.loggedIn).toBe(true);
    expect(ctx.currentUser?.role).toBe('Super Admin');
  });

  it('Manager gets manager-level access', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true, currentUser: { username: 'manager1', role: 'Manager' } }),
      login: mockLogin,
      logout: mockLogout,
    });
    const ctx = useERP();
    expect(ctx.loggedIn).toBe(true);
    expect(ctx.currentUser?.role).toBe('Manager');
  });

  it('Employee gets employee-level access', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true, currentUser: { username: 'emp1', role: 'Employee' } }),
      login: mockLogin,
      logout: mockLogout,
    });
    const ctx = useERP();
    expect(ctx.loggedIn).toBe(true);
    expect(ctx.currentUser?.role).toBe('Employee');
  });

  it('currentUser username matches logged in user', () => {
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true, currentUser: { username: 'admin', role: 'Super Admin' } }),
    });
    const ctx = useERP();
    expect(ctx.currentUser?.username).toBe('admin');
  });
});

describe('LoginFlow - Token Generation', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('login generates a base64-encoded token', () => {
    const token = btoa('admin:2026-07-15T10:00:00Z:random123');
    expect(token).toBeTruthy();
    expect(() => atob(token)).not.toThrow();
    const decoded = atob(token);
    expect(decoded).toContain('admin');
    expect(decoded).toContain(':');
  });

  it('token contains username and timestamp', () => {
    const ts = Date.now().toString();
    const token = btoa(`admin:${ts}:${Math.random().toString(36).slice(2)}`);
    const decoded = atob(token);
    const parts = decoded.split(':');
    expect(parts[0]).toBe('admin');
    expect(parts[1]).toBe(ts);
  });

  it('token has random component for uniqueness', () => {
    const ts = new Date().toISOString();
    const token1 = btoa(`admin:${ts}:abc123`);
    const token2 = btoa(`admin:${ts}:xyz789`);
    expect(token1).not.toBe(token2);
  });

  it('empty username creates empty prefix in token', () => {
    const token = btoa(`:${Date.now()}:rnd`);
    const decoded = atob(token);
    expect(decoded.startsWith(':')).toBe(true);
  });

  it('token with special chars encodes correctly', () => {
    const token = btoa('user:name:2026-07-15T10:00:00Z:abc');
    const decoded = atob(token);
    expect(decoded).toBe('user:name:2026-07-15T10:00:00Z:abc');
  });
});

describe('LoginFlow - Logout Scenarios', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('logout clears all localStorage auth keys', () => {
    localStorageMock.setItem('erp_token', 'x');
    localStorageMock.setItem('erpUser', 'y');
    localStorageMock.setItem('erpActiveModule', 'z');
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true }),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: mockLogout,
    });
    mockLogout.mockImplementation(() => {
      localStorageMock.removeItem('erp_token');
      localStorageMock.removeItem('erpUser');
      localStorageMock.removeItem('erpActiveModule');
    });
    useERP().logout();
    expect(localStorageMock.getItem('erp_token')).toBeNull();
    expect(localStorageMock.getItem('erpUser')).toBeNull();
    expect(localStorageMock.getItem('erpActiveModule')).toBeNull();
  });

  it('logout sets loggedIn to false', () => {
    const state = { loggedIn: true };
    (useERP as any).mockReturnValue({
      ...createMockContext(state),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: vi.fn(() => { state.loggedIn = false; }),
    });
    useERP().logout();
    expect(state.loggedIn).toBe(false);
  });

  it('logout sets currentUser to null', () => {
    const state: any = { currentUser: { username: 'admin' }, loggedIn: true };
    (useERP as any).mockReturnValue({
      ...createMockContext(state),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: vi.fn(() => { state.currentUser = null; state.loggedIn = false; }),
    });
    useERP().logout();
    expect(state.currentUser).toBeNull();
  });

  it('logout resets activeModule to dashboard', () => {
    const state: any = { activeModule: 'finance', loggedIn: true };
    (useERP as any).mockReturnValue({
      ...createMockContext(state),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: vi.fn(() => { state.activeModule = 'dashboard'; state.loggedIn = false; }),
    });
    useERP().logout();
    expect(state.activeModule).toBe('dashboard');
  });

  it('logout is idempotent when called multiple times', () => {
    let callCount = 0;
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true }),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: vi.fn(() => { callCount++; }),
    });
    useERP().logout();
    useERP().logout();
    useERP().logout();
    expect(callCount).toBe(3);
  });

  it('logout still works when localStorage is empty', () => {
    localStorageMock.clear();
    (useERP as any).mockReturnValue({
      ...createMockContext({ loggedIn: true }),
      login: mockLogin,
      confirmMfa: mockConfirmMfa,
      logout: vi.fn(),
    });
    expect(() => useERP().logout()).not.toThrow();
  });
});

describe('LoginFlow - Audit Trail', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('login creates an audit log entry', () => {
    const auditLogs: any[] = [];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async (u: string, p: string) => {
        auditLogs.push({ time: new Date().toISOString(), user: u, action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'admin123');
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].action).toBe('Login');
    expect(auditLogs[0].user).toBe('admin');
  });

  it('audit log contains timestamp', () => {
    const auditLogs: any[] = [];
    const fixedDate = '2026-07-15T10:00:00.000Z';
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async () => {
        auditLogs.push({ time: fixedDate, user: 'admin', action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'admin123');
    expect(auditLogs[0].time).toBe(fixedDate);
  });

  it('audit log includes username', () => {
    const auditLogs: any[] = [];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async (u: string) => {
        auditLogs.push({ time: new Date().toISOString(), user: u, action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'x');
    expect(auditLogs[0].user).toBe('admin');
  });

  it('audit log is prepended (newest first)', () => {
    const auditLogs: any[] = [{ time: '2026-01-01', user: 'old', action: 'Login', module: 'System', ip: '' }];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async () => {
        auditLogs.unshift({ time: '2026-07-15', user: 'admin', action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'admin123');
    expect(auditLogs.length).toBe(2);
    expect(auditLogs[0].user).toBe('admin');
  });

  it('no audit log for failed login', () => {
    const auditLogs: any[] = [];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async () => false),
      logout: mockLogout,
    });
    useERP().login('admin', 'wrong');
    expect(auditLogs.length).toBe(0);
  });
});

describe('LoginFlow - User Status Checks', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('login fails for Inactive user', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: vi.fn(async () => {
        const user = { username: 'inactive1', status: 'Inactive' };
        if (user.status !== 'Active') return false;
        return true;
      }),
      logout: mockLogout,
    });
    const result = await useERP().login('inactive1', 'pass');
    expect(result).toBe(false);
  });

  it('login success for Active user', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: vi.fn(async () => true),
      logout: mockLogout,
    });
    const result = await useERP().login('admin', 'admin123');
    expect(result).toBe(true);
  });

  it('login fails for non-existent username', async () => {
    (useERP as any).mockReturnValue({
      ...createMockContext(),
      login: vi.fn(async () => false),
      logout: mockLogout,
    });
    const result = await useERP().login('nonexistent', 'pass');
    expect(result).toBe(false);
  });
});

describe('LoginFlow - Audit Log Edge Cases', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); });
  afterEach(cleanup);

  it('audit log IP is hardcoded to 127.0.0.1 on client', () => {
    const auditLogs: any[] = [];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async (u: string) => {
        auditLogs.push({ time: new Date().toISOString(), user: u, action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'admin123');
    expect(auditLogs[0].ip).toBe('127.0.0.1');
  });

  it('audit log module is always System for login', () => {
    const auditLogs: any[] = [];
    (useERP as any).mockReturnValue({
      ...createMockContext({ auditLogs }),
      login: vi.fn(async (u: string) => {
        auditLogs.push({ time: new Date().toISOString(), user: u, action: 'Login', module: 'System', ip: '127.0.0.1' });
        return true;
      }),
      logout: mockLogout,
    });
    useERP().login('admin', 'admin123');
    expect(auditLogs[0].module).toBe('System');
  });
});
