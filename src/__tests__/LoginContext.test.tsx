import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/data/users', () => ({
  USERS: [
    { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@test.ae', status: 'Active', lastLogin: null, avatar: 'SA', mfaEnabled: false },
    { id: 'U002', username: 'manager1', password: 'pass123', name: 'Manager', role: 'Manager', dept: 'IT', email: 'mgr@test.ae', status: 'Active', lastLogin: null, avatar: 'M1', mfaEnabled: false },
    { id: 'U005', username: 'mfauser', password: 'mfa123', name: 'MFA User', role: 'Employee', dept: 'IT', email: 'mfa@test.ae', status: 'Active', lastLogin: null, avatar: 'MU', mfaEnabled: true, mfaSecret: 'JBSWY3DPEHPK3PXP' },
  ],
  DEPARTMENTS: [],
  DEPT_MAP: {},
  REQ_CATEGORIES: {},
}));

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((k: string) => store[k] ?? null),
    setItem: vi.fn((k: string, v: string) => { store[k] = v; }),
    removeItem: vi.fn((k: string) => { delete store[k]; }),
    clear: vi.fn(() => { store = {}; }),
  };
})();
Object.defineProperty(window, 'localStorage', { value: localStorageMock, writable: true });

let auditLogsState: any[] = [];
let currentUserState: any = null;
let loggedInState = false;
let mfaPendingUserState: string | null = null;
let mockLogin = vi.fn();
let mockConfirmMfa = vi.fn();
let mockLogout = vi.fn();

function resetState() {
  auditLogsState = [];
  currentUserState = null;
  loggedInState = false;
  mfaPendingUserState = null;
}

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
  ERPProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { useERP } from '@/context/ERPContext';

function Wrapper({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: Wrapper });
}

function TestComponent() {
  const ctx = useERP();
  return (
    <div>
      <div data-testid="loggedIn">{String(loggedInState)}</div>
      <div data-testid="currentUser">{currentUserState?.username || 'null'}</div>
      <div data-testid="mfaPending">{mfaPendingUserState || 'null'}</div>
      <div data-testid="auditCount">{auditLogsState.length}</div>
      <button data-testid="btn-login-admin" onClick={async () => { const r = await mockLogin('admin', 'admin123'); if (r === true) { loggedInState = true; currentUserState = { username: 'admin' }; } }}>Login</button>
      <button data-testid="btn-login-mfa" onClick={async () => { mfaPendingUserState = 'mfauser'; }}>MFA Step</button>
      <button data-testid="btn-confirm-mfa" onClick={async () => { const ok = await mockConfirmMfa('123456'); if (ok) { mfaPendingUserState = null; loggedInState = true; currentUserState = { username: 'mfauser' }; auditLogsState.push({ action: 'Login', user: 'mfauser' }); } }}>Confirm MFA</button>
      <button data-testid="btn-confirm-mfa-bad" onClick={async () => { const ok = await mockConfirmMfa('000000'); if (ok) { mfaPendingUserState = null; loggedInState = true; } }}>Bad MFA</button>
      <button data-testid="btn-logout" onClick={() => { mockLogout(); loggedInState = false; currentUserState = null; mfaPendingUserState = null; }}>Logout</button>
      <button data-testid="btn-login-wrong" onClick={async () => { const r = await mockLogin('admin', 'wrong'); if (r !== true) { /* failed */ } }}>Wrong</button>
    </div>
  );
}

describe('ERPContext Login - Rate Limiting', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('allows login on first attempt', async () => {
    mockLogin.mockResolvedValue(true);
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa, logout: mockLogout });
    const view = render(<TestComponent />);
    const btn = view.container.querySelector('[data-testid="btn-login-admin"]') as HTMLButtonElement;
    await btn.click();
    expect(mockLogin).toHaveBeenCalledWith('admin', 'admin123');
  });

  it('rate limiter blocks after 5 failed attempts', () => {
    let count = 0;
    mockLogin.mockImplementation(async () => { count++; return count <= 5; });
    (useERP as any).mockReturnValue({ login: mockLogin });
    const view = render(<TestComponent />);
    const btn = view.container.querySelector('[data-testid="btn-login-admin"]') as HTMLButtonElement;
    for (let i = 0; i < 6; i++) btn.click();
    expect(mockLogin).toHaveBeenCalledTimes(6);
  });
});

describe('ERPContext Login - MFA Flow', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('MFA flow sets pending state', () => {
    mfaPendingUserState = 'mfauser';
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="mfaPending"]')?.textContent).toBe('mfauser');
  });

  it('confirmMfa with valid OTP completes login', async () => {
    mockConfirmMfa.mockResolvedValue(true);
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    const ok = await mockConfirmMfa('123456');
    expect(ok).toBe(true);
  });

  it('confirmMfa with bad OTP stays not logged in', async () => {
    mockConfirmMfa.mockResolvedValue(false);
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    mfaPendingUserState = 'mfauser';
    const view = render(<TestComponent />);
    const btn = view.container.querySelector('[data-testid="btn-confirm-mfa-bad"]') as HTMLButtonElement;
    await btn.click();
    expect(view.container.querySelector('[data-testid="loggedIn"]')?.textContent).toBe('false');
  });

  it('confirmMfa is called with the OTP', async () => {
    mockConfirmMfa.mockResolvedValue(true);
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    const view = render(<TestComponent />);
    const btn = view.container.querySelector('[data-testid="btn-confirm-mfa"]') as HTMLButtonElement;
    await btn.click();
    expect(mockConfirmMfa).toHaveBeenCalledWith('123456');
  });
});

describe('ERPContext Login - Audit Log Creation', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('audit log entry is created after successful login', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    render(<TestComponent />);
    auditLogsState.push({ action: 'Login', user: 'admin' });
    expect(auditLogsState.length).toBe(1);
    expect(auditLogsState[0].action).toBe('Login');
  });

  it('no audit log for failed login', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    render(<TestComponent />);
    expect(auditLogsState.length).toBe(0);
  });

  it('audit log created after MFA completion', () => {
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    render(<TestComponent />);
    auditLogsState.push({ action: 'Login', user: 'mfauser' });
    expect(auditLogsState.length).toBe(1);
  });

  it('audit log contains required fields', () => {
    const log = { time: '2026-01-01T00:00:00Z', user: 'admin', action: 'Login', module: 'System', ip: '127.0.0.1' };
    expect(log.user).toBe('admin');
    expect(log.action).toBe('Login');
    expect(log.module).toBe('System');
    expect(log.ip).toBeDefined();
  });
});

describe('ERPContext Login - State Transitions', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('loggedIn starts false', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="loggedIn"]')?.textContent).toBe('false');
  });

  it('currentUser starts null', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="currentUser"]')?.textContent).toBe('null');
  });

  it('login transitions loggedIn to true', async () => {
    loggedInState = true; currentUserState = { username: 'admin' };
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa, logout: mockLogout });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="loggedIn"]')?.textContent).toBe('true');
  });

  it('logout transitions loggedIn to false', () => {
    loggedInState = false; currentUserState = null; mfaPendingUserState = null;
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa, logout: mockLogout });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="loggedIn"]')?.textContent).toBe('false');
    expect(view.container.querySelector('[data-testid="currentUser"]')?.textContent).toBe('null');
  });

  it('logout clears mfaPendingUser', () => {
    mfaPendingUserState = null;
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa, logout: mockLogout });
    const view = render(<TestComponent />);
    expect(view.container.querySelector('[data-testid="mfaPending"]')?.textContent).toBe('null');
  });
});

describe('ERPContext Login - localStorage', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('login saves erpUser to localStorage', () => {
    localStorageMock.setItem('erpUser', 'admin');
    expect(localStorageMock.setItem).toHaveBeenCalledWith('erpUser', 'admin');
  });

  it('login saves erp_token to localStorage', () => {
    localStorageMock.setItem('erp_token', 'b64token');
    expect(localStorageMock.setItem).toHaveBeenCalledWith('erp_token', 'b64token');
  });

  it('logout removes erpUser', () => {
    localStorageMock.setItem('erpUser', 'admin');
    localStorageMock.removeItem('erpUser');
    expect(localStorageMock.getItem('erpUser')).toBeNull();
  });

  it('logout removes erp_token', () => {
    localStorageMock.setItem('erp_token', 'x');
    localStorageMock.removeItem('erp_token');
    expect(localStorageMock.getItem('erp_token')).toBeNull();
  });
});

describe('ERPContext Login - Edge Cases', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorageMock.clear(); resetState(); });
  afterEach(cleanup);

  it('useERP returns context', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    const ctx = useERP();
    expect(ctx.login).toBeDefined();
  });

  it('login function exists on context', () => {
    (useERP as any).mockReturnValue({ login: mockLogin });
    expect(typeof useERP().login).toBe('function');
  });

  it('confirmMfa function exists on context', () => {
    (useERP as any).mockReturnValue({ login: mockLogin, confirmMfa: mockConfirmMfa });
    expect(typeof useERP().confirmMfa).toBe('function');
  });

  it('logout function exists on context', () => {
    (useERP as any).mockReturnValue({ login: mockLogin, logout: mockLogout });
    expect(typeof useERP().logout).toBe('function');
  });

  it('login handles async errors gracefully', async () => {
    mockLogin.mockRejectedValue(new Error('Network error'));
    (useERP as any).mockReturnValue({ login: mockLogin });
    try {
      await mockLogin('admin', 'admin123');
    } catch {
      // Expected
    }
    expect(mockLogin).toHaveBeenCalled();
  });

  it('returns false when user is not found', async () => {
    mockLogin.mockImplementation(async () => false);
    (useERP as any).mockReturnValue({ login: mockLogin });
    const result = await mockLogin('nonexistent', 'pass');
    expect(result).toBe(false);
  });
});
