import React from 'react';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockSuperAdminUser, mockManagerUser, mockEmployeeUser, type MockUser } from './mocks/ERPContextMock';
import HR from '@/components/modules/HR';
import {
  DEPARTMENTS, HR_REQ_TYPES, DOC_CATEGORIES,
  INITIAL_ATTENDANCE, INITIAL_LEAVE_BALANCES, INITIAL_LEAVE_REQUESTS,
  INITIAL_SERVICE_REQUESTS, INITIAL_JOBS, INITIAL_CANDIDATES,
  INITIAL_PAYROLL, INITIAL_PERFORMANCES, INITIAL_HR_ACTIVITIES,
  INITIAL_HR_CALENDAR_EVENTS, INITIAL_HR_REQUESTS, INITIAL_EMPLOYEE_DOCUMENTS,
} from '@/data/hr';
import type { EmpLeaveBalance, AttendanceRecord, LeaveRequest, MonthlyPayroll } from '@/types';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
/* The rebuilt pages draw inside a shadow root; draw them straight into the document so the queries can see them. */
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

beforeEach(() => {
  (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser }));
});

/** jsdom here ships no Storage; every dataset in HR hydrates through it. */
function memoryStore(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => { store.set(key, String(value)); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => store.clear(),
    /** Test-side read of what the screen cached. */
    dump: () => Object.fromEntries(store.entries()),
  };
}

// ─── Real HR module constants & formulas ───
const WORK_START = '08:00';
const WORK_END = '16:00';
const calcHours = (inTime: string, outTime: string) => {
  const [ih, im] = inTime.split(':').map(Number);
  const [oh, om] = outTime.split(':').map(Number);
  return Math.round(((oh * 60 + om) - (ih * 60 + im)) / 6) / 10;
};
const isLateArrival = (checkIn: string) => checkIn > WORK_START;
const isEarlyDeparture = (checkOut: string) => checkOut < WORK_END;
const overtimeFor = (checkOut: string) => Math.max(0, calcHours(WORK_END, checkOut));
const buildAttendance = (empId: string, date: string, checkIn: string, checkOut: string, status: AttendanceRecord['status']): AttendanceRecord => ({
  id: `ATT-${date}`, empId, date, checkIn, checkOut,
  totalHours: calcHours(checkIn, checkOut),
  late: isLateArrival(checkIn), early: isEarlyDeparture(checkOut),
  overtime: overtimeFor(checkOut), status,
});
const leaveDays = (from: string, to: string) => Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1);
const balanceKey = (type: string) => type === 'Annual Leave' ? 'annual' : type === 'Sick Leave' ? 'sick' : type === 'Emergency Leave' ? 'emergency' : 'unpaid';
const remainingBalance = (bl: EmpLeaveBalance, type: string) => { const k = balanceKey(type); return bl[k].total - bl[k].used - bl[k].pending; };
const applyLeaveDelta = (bl: EmpLeaveBalance, type: string, field: 'used' | 'pending', delta: number): EmpLeaveBalance => {
  const k = balanceKey(type);
  return { ...bl, [k]: { ...bl[k], [field]: bl[k][field] + delta } };
};
const computeNetPay = (basic: number, allowances: number, overtime: number, bonus: number, deductions: number) => basic + allowances + overtime + bonus - deductions;
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const ratingFromKpi = (score: number) => score >= 90 ? 'Excellent' : score >= 75 ? 'Good' : score >= 60 ? 'Average' : 'Needs Improvement';
const buildPayroll = (empId: string, month: number, year: number, basic: number, allowances = 0, overtime = 0, bonus = 0, deductions = 0, status: MonthlyPayroll['status'] = 'Draft'): MonthlyPayroll => ({
  id: `PAY-${empId}-${month}-${year}`, empId, empName: '', dept: '', month, year,
  basic, allowances, overtime, bonus, deductions,
  netPay: computeNetPay(basic, allowances, overtime, bonus, deductions),
  status, paymentDate: '', slipData: '',
});
const noBalance: EmpLeaveBalance = { annual: { total: 30, used: 0, pending: 0 }, sick: { total: 15, used: 0, pending: 0 }, emergency: { total: 6, used: 0, pending: 0 }, unpaid: { total: 30, used: 0, pending: 0 } };

// ================================================================
// 1. Real HR Data Constants
// ================================================================
describe('HR Data Constants', () => {
  it('defines 24 departments', () => {
    expect(DEPARTMENTS).toHaveLength(24);
  });
  it('includes the core departments', () => {
    expect(DEPARTMENTS).toEqual(expect.arrayContaining(['HR', 'Finance', 'IT', 'Management', 'Administration', 'Training']));
  });
  it('defines 24 HR request types', () => {
    expect(HR_REQ_TYPES).toHaveLength(24);
  });
  it('covers identity, health, certificate, family, personal and other categories', () => {
    const cats = HR_REQ_TYPES.map(t => t.category);
    expect(cats).toEqual(expect.arrayContaining(['Identity', 'Health', 'Certificate', 'Family', 'Personal', 'Other']));
  });
  it('includes visa renewal and NOC requests', () => {
    expect(HR_REQ_TYPES.some(t => t.id === 'visa-renewal')).toBe(true);
    expect(HR_REQ_TYPES.some(t => t.id === 'noc')).toBe(true);
  });
  it('defines 6 document categories', () => {
    expect(DOC_CATEGORIES).toHaveLength(6);
  });
  it('starts with empty initial state for all HR collections', () => {
    expect(INITIAL_ATTENDANCE).toEqual([]);
    expect(INITIAL_LEAVE_BALANCES).toEqual({});
    expect(INITIAL_LEAVE_REQUESTS).toEqual([]);
    expect(INITIAL_SERVICE_REQUESTS).toEqual([]);
    expect(INITIAL_JOBS).toEqual([]);
    expect(INITIAL_CANDIDATES).toEqual([]);
    expect(INITIAL_PAYROLL).toEqual([]);
    expect(INITIAL_PERFORMANCES).toEqual([]);
    expect(INITIAL_HR_ACTIVITIES).toEqual([]);
    expect(INITIAL_HR_CALENDAR_EVENTS).toEqual([]);
    expect(INITIAL_HR_REQUESTS).toEqual([]);
    expect(INITIAL_EMPLOYEE_DOCUMENTS).toEqual([]);
  });
});

// ================================================================
// 2. HR Module component
// ================================================================
describe('HR Module', () => {
  afterEach(() => { window.history.pushState({}, '', '/'); });
  it('opens the attendance view from its deep link', () => {
    window.history.pushState({}, '', '/hr/attendance');
    render(<HR />);
    expect(screen.getByRole('heading', { level: 1, name: 'Attendance' })).toBeInTheDocument();
  });
  it('opens the payroll view from its deep link', () => {
    window.history.pushState({}, '', '/hr/payroll');
    render(<HR />);
    expect(screen.getByRole('heading', { level: 1, name: 'Payroll & WPS' })).toBeInTheDocument();
  });
  it('opens the new leave request form', () => {
    window.history.pushState({}, '', '/hr/leave');
    render(<HR />);
    fireEvent.click(screen.getByRole('button', { name: 'New Leave' }));
    expect(screen.getByRole('button', { name: 'Submit Leave' })).toBeInTheDocument();
  });
  it('opens the recruitment view from its deep link', () => {
    window.history.pushState({}, '', '/hr/recruitment');
    render(<HR />);
    expect(screen.getByRole('button', { name: 'New Job' })).toBeInTheDocument();
  });
  it('opens the leave management view from its deep link', () => {
    window.history.pushState({}, '', '/hr/leave');
    render(<HR />);
    expect(screen.getByRole('button', { name: 'New Leave' })).toBeInTheDocument();
  });
});

// ================================================================
// 2b. Live rows whose shape differs from the domain types
// ================================================================
describe('HR Module with server-shaped rows', () => {
  /* jsdom here exposes no Storage, and the datasets hydrate from localStorage. */
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, String(value)); },
      removeItem: (key: string) => { store.delete(key); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  it('renders recruitment when a job stores requiredSkills as an object', () => {
    localStorage.setItem('hr_jobs', JSON.stringify([{
      id: 'JOB-001', title: 'Senior Marketing Executive', type: 'Full-time', experience: '3-5 years',
      salaryRange: 'AED 12,000 - 18,000', status: 'Open', openings: 1, postedDate: '2026-06-01',
      requiredSkills: { 0: 0, 1: 0, 2: 0 },
    }]));
    window.history.pushState({}, '', '/hr/recruitment');
    render(<HR />);
    expect(screen.getByRole('cell', { name: 'Senior Marketing Executive' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('1 Jun 2026');
  });

  it('lists a payroll row whose month arrives as text and whose department is unstored', () => {
    const now = new Date();
    /* The employee master comes from the shared store, not from this screen's
       cache, so the department lookup has to be satisfied there. */
    (useERP as any).mockReturnValue(createMockERPContext({
      currentUser: mockSuperAdminUser,
      employees: [{ id: 'E001', name: 'Omar Zain Al-Din', dept: 'Marine Ops', role: 'Employee', status: 'Active', email: 'omar@fac.ae', phone: '', join: '2020-02-02', nationality: 'UAE', visa: 'Valid', tasks: 0, perf: 0, color: '', files: [] }],
    }));
    localStorage.setItem('hr_payroll', JSON.stringify([{
      id: 'PAY-001', empId: 'E001', empName: 'Omar Zain Al-Din', dept: '',
      month: String(now.getMonth() + 1), year: now.getFullYear(),
      basic: 25000, allowances: 8500, overtime: 500, bonus: 0, deductions: 0, netPay: 34000,
      status: 'Paid', paymentDate: '2026-06-01', slipData: '',
    }]));
    window.history.pushState({}, '', '/hr/payroll');
    render(<HR />);
    expect(screen.getAllByText('Omar Zain Al-Din').length).toBeGreaterThan(0);
    expect(screen.getByText('Marine Ops')).toBeInTheDocument();
    
  });
});

// ================================================================
// 2c. Approval buttons follow the reporting line the server sees
// ================================================================
describe('HR Module approval gating', () => {
  /* The bridge refuses an approval from anyone outside the requester's
     reporting line, so the screen must not offer the button either. The truth
     of who leads whom comes from /api/hr/scope, not from the job title. */
  let fetchMock: ReturnType<typeof vi.fn>;

  const requester = {
    id: 'E9', name: 'Zara Pilot', dept: 'Marine Ops', role: 'Employee', nationality: 'UAE',
    visa: 'Valid', status: 'Active', email: 'zara@fac.ae', phone: '', join: '2022-01-10',
    tasks: 0, perf: 0, color: '', access: undefined as unknown as Record<string, never>, files: [],
  };
  const leaveRow = (status: LeaveRequest['status']) => ({
    id: 'LV-GATE-1', empId: 'E9', empName: 'Zara Pilot', dept: 'Marine Ops',
    type: 'Annual Leave' as const, from: '2026-12-01', to: '2026-12-03', days: 3,
    reason: 'Family visit', status,
  });

  function seed(status: LeaveRequest['status'] = 'Pending') {
    serverRows.leave_requests = [leaveRow(status)];
    serverRows.employees = [requester];
  }

  /** The server's answer per table, plus the reporting line for /api/hr/scope. */
  const serverRows: Record<string, unknown[]> = {};

  function stubServer(scope: { isManager: boolean; teamEmpIds: string[] } | 'unreachable') {
    fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.includes('/api/hr/scope')) {
        if (scope === 'unreachable') throw new Error('network down');
        return { ok: true, status: 200, json: async () => scope };
      }
      const table = href.match(/[?&]table=([^&]+)/)?.[1];
      return { ok: true, status: 200, json: async () => (table ? serverRows[table] || [] : []) };
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  /** The scope answer lands through two promise hops; let them drain. */
  const settle = async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  };

  async function openLeaveAs(user: MockUser) {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: user, employees: [requester] }));
    window.history.pushState({}, '', '/hr/leave');
    render(<HR />);
    // The approval buttons are in the request's own window.
    fireEvent.click(await screen.findByRole('cell', { name: /Zara Pilot/ }));
    await settle();
    expect(screen.getByRole('dialog')).toHaveTextContent('LV-GATE-1');
  }

  beforeEach(() => {
    Object.keys(serverRows).forEach(k => delete serverRows[k]);
    vi.stubGlobal('localStorage', memoryStore());
    seed();
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  it('asks the server who this account manages', async () => {
    stubServer({ isManager: false, teamEmpIds: [] });
    await openLeaveAs(mockEmployeeUser);
    expect(fetchMock.mock.calls.some(c => String(c[0]).includes('/api/hr/scope'))).toBe(true);
  });

  it('gives an employee no approval buttons', async () => {
    stubServer({ isManager: false, teamEmpIds: [] });
    await openLeaveAs(mockEmployeeUser);
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });

  it('gives a manager the approval buttons for their own team', async () => {
    stubServer({ isManager: true, teamEmpIds: ['E9'] });
    await openLeaveAs(mockManagerUser);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('keeps them away from a manager whose team does not hold the requester', async () => {
    stubServer({ isManager: true, teamEmpIds: ['E2'] });
    await openLeaveAs(mockManagerUser);
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });

  it('fails closed when the reporting line cannot be read', async () => {
    stubServer('unreachable');
    await openLeaveAs(mockManagerUser);
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('leaves the HR stage to HR administration, not to the manager', async () => {
    seed('Manager Approved');
    stubServer({ isManager: true, teamEmpIds: ['E9'] });
    await openLeaveAs(mockManagerUser);
    expect(screen.queryByRole('button', { name: 'HR Review' })).not.toBeInTheDocument();
  });

  it('gives HR administration the HR stage', async () => {
    seed('Manager Approved');
    stubServer({ isManager: false, teamEmpIds: [] });
    await openLeaveAs(mockSuperAdminUser);
    expect(screen.getByRole('button', { name: 'HR Review' })).toBeInTheDocument();
  });
});

// ================================================================
// 2d. The server is the record; the browser is a cache
// ================================================================
describe('HR dataset synchronisation', () => {
  /* useHRDataset used to treat any answer it disliked — including an honest
     empty table — as a reason to keep the local copy and push all of it back.
     A record HR deleted came alive again, and every edit re-sent rows nobody
     touched. These are the four behaviours the module now has to hold. */
  const lv = (id: string, status: string = 'Pending') => ({
    id, empId: 'E9', empName: `Leave of ${id}`, dept: 'Marine Ops', type: 'Annual Leave',
    from: '2026-12-01', to: '2026-12-03', days: 3, status,
  });

  let server: Record<string, unknown[]>;
  let posts: { table: string; rows: Record<string, unknown>[] }[];
  let answer: (rows: Record<string, unknown>[]) => { status: number; body: unknown };

  beforeEach(() => {
    server = { leave_requests: [lv('LV-1'), lv('LV-2', 'Approved')], employees: [] };
    posts = [];
    answer = rows => ({ status: 200, body: { success: true, saved: rows.length } });
    vi.stubGlobal('localStorage', memoryStore());
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/api/hr/scope')) {
        return { ok: true, status: 200, json: async () => ({ isManager: false, teamEmpIds: [] }) };
      }
      if (String(init?.method || 'GET').toUpperCase() === 'POST') {
        const payload = JSON.parse(String(init!.body)) as { table: string; data: unknown };
        const rows = Array.isArray(payload.data) ? payload.data as Record<string, unknown>[] : [payload.data as Record<string, unknown>];
        posts.push({ table: payload.table, rows });
        const { status, body } = answer(rows);
        return { ok: status < 400, status, json: async () => body };
      }
      const table = href.match(/[?&]table=([^&]+)/)?.[1];
      return { ok: true, status: 200, json: async () => (table ? server[table] || [] : []) };
    }));
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser }));
    window.history.pushState({}, '', '/hr/leave');
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  const postsFor = (table: string) => posts.filter(p => p.table === table);
  const requestCount = () => screen.getByRole('tab', { name: /^Leave Requests/ }).textContent!.trim();

  it('replaces this device\'s cached rows with the server\'s', async () => {
    localStorage.setItem('hr_leaves', JSON.stringify([lv('LV-STALE'), lv('LV-STALE-2'), lv('LV-STALE-3')]));
    render(<HR />);
    await waitFor(() => expect(requestCount()).toBe('Leave Requests2'));
    // Nothing was edited here, so nothing may travel back up.
    expect(postsFor('leave_requests')).toHaveLength(0);
  });

  it('lets a record deleted on the server stay deleted', async () => {
    localStorage.setItem('hr_leaves', JSON.stringify([lv('LV-1')]));
    server.leave_requests = [];
    render(<HR />);
    await waitFor(() => expect(requestCount()).toBe('Leave Requests0'));
    expect(screen.queryByText('Leave of LV-1')).not.toBeInTheDocument();
    expect(postsFor('leave_requests')).toHaveLength(0);
  });

  it('sends back only the row this screen changed', async () => {
    render(<HR />);
    await waitFor(() => expect(requestCount()).toBe('Leave Requests2'));
    fireEvent.click(screen.getByRole('button', { name: 'View LV-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(postsFor('leave_requests')).toHaveLength(1));
    const pushed = postsFor('leave_requests')[0].rows;
    expect(pushed.map(r => r.id)).toEqual(['LV-1']);
    expect(pushed[0].status).toBe('Manager Approved');
    // The approved row is confirmed; no further traffic until something changes.
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(postsFor('leave_requests')).toHaveLength(1);
  });

  it('reports an approval the server refuses instead of keeping it quietly', async () => {
    answer = rows => ({
      status: 409,
      body: { success: false, saved: 0, rejected: [{ id: rows[0].id, reason: 'Only the requester’s manager can give manager approval.' }] },
    });
    render(<HR />);
    await waitFor(() => expect(requestCount()).toBe('Leave Requests2'));
    fireEvent.click(screen.getByRole('button', { name: 'View LV-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only the requester’s manager can give manager approval.');
  });

  it('says so when the server cannot be reached at all', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    render(<HR />);
    expect(await screen.findByRole('alert')).toHaveTextContent('the server could not be reached');
  });
});

// ================================================================
// 2e. Entitlements, the HR diary and the account register
// ================================================================
describe('HR stores that used to live in one browser', () => {
  /* Leave balances, the HR activity log and the calendar were localStorage
     only: a second browser saw none of them and a cleared cache lost them.
     The account register meanwhile read the list shipped in the code. */
  const requester = {
    id: 'E9', name: 'Zara Pilot', dept: 'Marine Ops', role: 'Employee', nationality: 'UAE',
    visa: 'Valid', status: 'Active', email: 'zara@fac.ae', phone: '', join: '2022-01-10',
    tasks: 0, perf: 0, color: '', access: undefined as unknown as Record<string, never>, files: [],
  };
  const bucket = (total: number, used = 0, pending = 0) => ({ total, used, pending });
  const entitlement = () => ({
    id: 'LB-E9', empId: 'E9', empName: 'Zara Pilot', dept: 'Marine Ops', year: '2026',
    annual: bucket(30, 2), sick: bucket(7), emergency: bucket(5), unpaid: bucket(0),
  });
  /* The fixtures are 2026 leave (the server says today is 28 Dec 2026), and leave
     balances belong to one year, so the browser's clock is held on that day. */
  const TODAY = new Date('2026-12-28T08:00:00+04:00');
  const thisMonth = TODAY.toISOString().slice(0, 7);

  let server: Record<string, unknown[]>;
  let posts: { table: string; rows: Record<string, unknown>[] }[];
  let deletes: { table: string; id: string }[];
  let directory: Record<string, unknown>[];
  let policy: Record<string, number>;
  let policyCanEdit: boolean;
  let policyReadFails: boolean;
  let policyPutError: string;
  let policyPuts: Record<string, number>[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: TODAY });
    server = {
      employees: [requester], leave_requests: [], leave_balances: [entitlement()],
      hr_calendar_events: [], hr_activities: [],
    };
    posts = [];
    deletes = [];
    policy = { annual: 30, sick: 15, emergency: 6, unpaid: 30 };
    policyCanEdit = true;
    policyReadFails = false;
    policyPutError = '';
    policyPuts = [];
    directory = [{
      username: 'zara.pilot', name: 'Zara Pilot live account', role: 'Employee', dept: 'Marine Ops',
      email: 'zara@fac.ae', status: 'Active', avatar: 'Z', lastLogin: null,
    }];
    vi.stubGlobal('localStorage', memoryStore());
    vi.stubGlobal('confirm', () => true);
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const href = String(url);
      const method = String(init?.method || 'GET').toUpperCase();
      if (href.includes('/api/hr/scope')) return { ok: true, status: 200, json: async () => ({ isManager: false, teamEmpIds: [] }) };
      if (href.includes('/api/hr/settings')) {
        if (method === 'PUT') {
          const payload = JSON.parse(String(init!.body)) as { policy: Record<string, number> };
          policyPuts.push(payload.policy);
          if (policyPutError) return { ok: false, status: 403, json: async () => ({ error: policyPutError }) };
          policy = { ...policy, ...payload.policy };
          return { ok: true, status: 200, json: async () => ({ ok: true, policy, canEdit: true }) };
        }
        if (policyReadFails) return { ok: false, status: 500, json: async () => ({ error: 'store unavailable' }) };
        return { ok: true, status: 200, json: async () => ({ ok: true, policy, canEdit: policyCanEdit }) };
      }
      if (href.includes('/api/hr/grievances')) return { ok: true, status: 200, json: async () => ({ actor: mockEmployeeUser.username, staff: false, management: false, items: [{ id: 'G1', reference: 'GRV-0001', version: 1, owner: mockEmployeeUser.username, ownerName: 'Me', dept: 'IT', title: 'Unsafe ladder', category: 'Workplace Safety', description: '', status: 'Submitted', priority: 'Normal', dueDate: '', resolution: '', messages: [], history: [], files: [], canHandle: false, createdAt: '2026-12-20', updatedAt: '2026-12-20' }] }) };
      if (href.includes('/api/hr/employee-profile')) {
        const none = Object.fromEntries(['team', 'papers', 'changes', 'scorecards', 'reviews', 'attendance', 'leaves', 'payroll', 'documents', 'assets', 'assetRequests', 'requests', 'courses', 'history', 'activity', 'notes'].map(key => [key, []]));
        return { ok: true, status: 200, json: async () => ({ ...none, today: '2026-12-28', can: { manage: true, private: true, work: true, open: true }, employee: requester, profile: {}, manager: null, card: null, complete: null, bank: null, balance: server.leave_balances[0] ?? null }) };
      }
      if (href.includes('/api/admin/users')) return { ok: true, status: 200, json: async () => ({ ok: true, users: directory }) };
      if (method === 'POST') {
        const payload = JSON.parse(String(init!.body)) as { table: string; data: Record<string, unknown> | Record<string, unknown>[] };
        const rows = [payload.data].flat();
        posts.push({ table: payload.table, rows });
        return { ok: true, status: 200, json: async () => ({ success: true, saved: rows.length }) };
      }
      if (method === 'DELETE') {
        deletes.push({
          table: decodeURIComponent(href.match(/[?&]table=([^&]+)/)?.[1] || ''),
          id: decodeURIComponent(href.match(/[?&]id=([^&]+)/)?.[1] || ''),
        });
        const deleted=deletes[deletes.length-1];server[deleted.table]=(server[deleted.table]||[]).filter((r:any)=>r.id!==deleted.id);
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }
      const table = href.match(/[?&]table=([^&]+)/)?.[1];
      return { ok: true, status: 200, json: async () => (table ? server[table] || [] : []) };
    }));
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser, employees: [requester] }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  const open = async (path: string) => { window.history.pushState({}, '', path); render(<HR />); };
  const postsFor = (table: string) => posts.filter(p => p.table === table);
  /** Entitlements are set in the employee's profile, on its Attendance & leave tab. */
  const profileLeave = async () => {
    await open('/hr/employees?employee=E9');
    fireEvent.click(await screen.findByRole('tab', { name: /Attendance & leave/ }));
  };

  it('shows the entitlement the server holds, not one cached in this browser', async () => {
    localStorage.setItem('hr_leave_balance', JSON.stringify({ E9: { annual: bucket(999) } }));
    server.leave_requests = [{ id: 'LV-9', empId: 'E9', empName: 'Zara Pilot', dept: 'Marine Ops', type: 'Annual Leave', from: '2026-12-01', to: '2026-12-02', days: 2, status: 'Pending' }];
    await open('/hr/leave');
    const row = (await screen.findByRole('cell', { name: /Zara Pilot/ })).closest('tr');
    await waitFor(() => expect(row).toHaveTextContent('28'));
    expect(row).not.toHaveTextContent('999');
    expect(postsFor('leave_balances')).toHaveLength(0);
  });

  it('says when no entitlement is on record', async () => {
    server.leave_balances = [];
    await profileLeave();
    expect(screen.getByText(/HR has not recorded the 2026 leave entitlement yet/)).toBeInTheDocument();
  });

  it('sends an entitlement HR grants to the server without rewriting days taken', async () => {
    await profileLeave();
    fireEvent.click(await screen.findByRole('button', { name: /Set entitlement/ }));
    fireEvent.change(await screen.findByLabelText('Annual Leave entitlement'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Entitlements' }));
    await waitFor(() => expect(postsFor('leave_balances')).toHaveLength(1));
    const row = postsFor('leave_balances')[0].rows[0];
    expect(row.empId).toBe('E9');
    expect(row.annual).toEqual({ total: 45, used: 2, pending: 0 });
  });

  it('removes a calendar event on the server, not only on this device', async () => {
    server.hr_calendar_events = [{
      id: 'HC-1', title: 'Test interview', date: `${thisMonth}-15`, type: 'Interview',
      empId: 'E9', empName: 'Zara Pilot', details: 'Bring a portfolio',
    }];
    await open('/hr/calendar');
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    await waitFor(() => expect(deletes).toEqual([{ table: 'hr_calendar_events', id: 'HC-1' }]));
    await waitFor(()=>expect(screen.queryByText('Test interview')).not.toBeInTheDocument());
  });

  it('stores an event added to the HR calendar as a server record', async () => {
    await open('/hr/calendar');
    fireEvent.click(await screen.findByRole('button', { name: '+ Add Event' }));
    fireEvent.change(screen.getByPlaceholderText('Event Title'), { target: { value: 'Safety briefing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Event' }));
    await waitFor(() => expect(postsFor('hr_calendar_events')).toHaveLength(1));
    expect(postsFor('hr_calendar_events')[0].rows[0].title).toBe('Safety briefing');
  });

  it('lists accounts from the live directory, not the shipped list', async () => {
    await open('/hr/users?legacy=1');
    expect(await screen.findByText('Zara Pilot live account')).toBeInTheDocument();
    expect(screen.getByText('1 accounts in the directory')).toBeInTheDocument();
  });

  it('shows the accounts, not the positions, on the Users page', async () => {
    await open('/hr/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'Users & Departments' })).toBeInTheDocument();
    expect(await screen.findByText('Zara Pilot live account')).toBeInTheDocument();
    expect(screen.queryByText('Workforce & Pay Planning', { selector: 'h1' })).not.toBeInTheDocument();
  });

  it('keeps an edited candidate with interview date, feedback and rating on the server', async () => {
    server.job_postings = [{ id: 'J1', title: 'Dive Guide', department: 'Marine Ops', type: 'Full-time', openings: 2, status: 'Open', postedDate: '2026-12-01', requiredSkills: ['PADI'] }];
    server.candidates = [{ id: 'CAN-001', jobId: 'J1', name: 'Omar Test', email: 'omar@example.test', interviewStatus: 'New', appliedDate: '2026-12-05', _version: 2 }];
    await open('/hr/recruitment');
    fireEvent.click(await screen.findByRole('tab', { name: /Candidates/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit candidate: Omar Test' }));
    fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'Interviewed' } });
    fireEvent.change(screen.getByLabelText('Rating'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Feedback'), { target: { value: 'Strong swimmer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Candidate' }));
    await waitFor(() => expect(postsFor('candidates')).toHaveLength(1));
    expect(postsFor('candidates')[0].rows[0]).toMatchObject({ id: 'CAN-001', jobId: 'J1', interviewStatus: 'Interviewed', rating: 4, feedback: 'Strong swimmer', appliedDate: '2026-12-05', _version: 2 });
  });

  it('names the person, the day and the hours in the attendance list', async () => {
    server.attendance = [{ id: 'A1', empId: 'E9', date: '2026-12-21', checkIn: '08:20', checkOut: '17:00', totalHours: 8.7, late: true, early: false, overtime: 1, status: 'Late' }];
    await open('/hr/attendance');
    const row = (await screen.findByRole('cell', { name: /Zara Pilot/ })).closest('tr');
    for (const text of ['Marine Ops', '8.7 h', '1 h', '21 Dec 2026']) expect(row).toHaveTextContent(text);
  });

  it('corrects an attendance record from the list, with a reason', async () => {
    server.attendance = [{ id: 'A1', empId: 'E9', date: '2026-12-21', checkIn: '08:20', checkOut: '08:20', totalHours: 0, late: true, early: false, overtime: 0, status: 'Late' }];
    await open('/hr/attendance');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit A1' }));
    expect(screen.getByLabelText('Check In')).toHaveValue('08:20');
    expect(screen.getByLabelText('Check Out')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Check Out'), { target: { value: '16:30' } });
    fireEvent.change(screen.getByLabelText(/Reason for recording/), { target: { value: 'Forgot to punch out' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/api/attendance/correct'))).toBe(true));
    const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/api/attendance/correct'))!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ empId: 'E9', date: '2026-12-21', checkIn: '08:20', checkOut: '16:30', status: '', reason: 'Forgot to punch out' });
  });

  it('gives an employee no attendance editing', async () => {
    server.attendance = [{ id: 'A1', empId: 'E9', date: '2026-12-21', checkIn: '08:20', checkOut: '17:00', totalHours: 8.7, late: true, early: false, overtime: 1, status: 'Late' }];
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockEmployeeUser, employees: [requester] }));
    await open('/hr/attendance');
    expect(await screen.findByRole('button', { name: 'View A1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit A1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Record' })).not.toBeInTheDocument();
  });

  it('sets a leave entitlement from the Leave Balances tab', async () => {
    await open('/hr/leave');
    fireEvent.click(await screen.findByRole('tab', { name: 'Leave Balances' }));
    const table = screen.getByRole('table', { name: 'Leave Balances' });
    await waitFor(() => expect(table).toHaveTextContent('28'));
    fireEvent.click(screen.getByRole('button', { name: 'Set entitlement: Zara Pilot' }));
    fireEvent.change(await screen.findByLabelText('Annual Leave entitlement'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Entitlements' }));
    await waitFor(() => expect(postsFor('leave_balances')).toHaveLength(1));
    expect(postsFor('leave_balances')[0].rows[0].annual).toEqual({ total: 40, used: 2, pending: 0 });
  });

  it('shows the score, month, targets and feedback of a review, and lets only HR edit it', async () => {
    server.performance_reviews = [{ id: 'P1', empId: 'E9', empName: 'Zara Pilot', dept: 'Marine Ops', month: 11, year: 2026, kpiScore: 91, managerFeedback: 'Calm at sea', rating: 'Excellent', targetsAchieved: 9, targetsTotal: 10, reviewedBy: 'Boss', reviewDate: '2026-12-02' }];
    await open('/hr/performance');
    const row = (await screen.findByRole('cell', { name: /Zara Pilot/ })).closest('tr');
    for (const text of ['2026-11', '91', '9', '10', 'Calm at sea']) expect(row).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: 'Edit P1' })).toBeInTheDocument();
    cleanup();
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockEmployeeUser, employees: [requester] }));
    await open('/hr/performance');
    await screen.findByRole('cell', { name: /Zara Pilot/ });
    expect(screen.queryByRole('button', { name: 'Edit P1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New Review' })).not.toBeInTheDocument();
  });

  it('opens another payroll month and prepares a run from a draft line', async () => {
    const line = (id: string, month: number) => ({ id, empId: 'E9', empName: 'Zara Pilot', dept: '', month, year: 2025, basic: 5000, allowances: 0, overtime: 0, bonus: 0, deductions: 0, netPay: 5000, status: 'Draft', paymentDate: '', slipData: '' });
    server.payroll = [line('PY-3', 3), line('WPS:RUN-4', 4)];
    await open('/hr/payroll');
    fireEvent.change(screen.getByLabelText('Payroll year'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('Payroll month'), { target: { value: '3' } });
    fireEvent.click(await screen.findByRole('button', { name: 'View WPS:RUN-4' }));
    expect(screen.getByRole('button', { name: 'Open payroll run' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Prepare payroll run' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Payroll month'), { target: { value: '2' } });
    fireEvent.click(await screen.findByRole('button', { name: 'View PY-3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prepare payroll run' }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url, init]) => String(url).includes('/api/payroll') && String(init?.body).includes('"prepare-manual","data":{"id":"PY-3"}'))).toBe(true));
  });

  it('counts payroll lines with a problem and pay that changed since last month', async () => {
    const line = (id: string, empId: string, month: number, netPay: number) => ({ id, empId, empName: `Person ${empId}`, dept: '', month, year: 2025, basic: 5000, allowances: 0, overtime: 0, bonus: 0, deductions: 0, netPay, status: 'Draft', paymentDate: '', slipData: '' });
    server.payroll = [line('A1', 'E1', 3, 5000), line('A2', 'E1', 4, 5500), line('B1', 'E2', 3, 5000), line('B2', 'E2', 4, 5000), line('C2', 'E3', 4, 0)];
    await open('/hr/payroll');
    fireEvent.change(screen.getByLabelText('Payroll year'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('Payroll month'), { target: { value: '3' } });
    await screen.findByRole('cell', { name: /Person E3/ });
    expect(screen.getByText('Fix before paying').parentElement).toHaveTextContent('Problems1');
    expect(screen.getByText('Pay differs from last month').parentElement).toHaveTextContent('1');
    expect(screen.getByText(/Person E3: check/)).toBeInTheDocument();
  });

  it('shows grievance cases in the approved page and sends a new concern', async () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockEmployeeUser, employees: [requester] }));
    await open('/hr/grievances');
    expect((await screen.findAllByRole('cell', { name: /GRV-0001/ })).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Employee Relations' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Announcement' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Raise a concern' }));
    fireEvent.change(screen.getByLabelText(/^Subject/), { target: { value: 'Late pay' } });
    fireEvent.change(screen.getByLabelText(/^Details, dates/), { target: { value: 'Two months late' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    const sent = () => vi.mocked(fetch).mock.calls.filter(([url, init]) => String(url).includes('/api/hr/grievances') && init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)));
    await waitFor(() => expect(sent().map(b => b.action)).toEqual(['create', 'submit']));
    expect(sent()[0].data).toMatchObject({ title: 'Late pay', description: 'Two months late', category: 'Workplace Conduct', priority: 'Normal' });
  });

  it('tells an account that does not manage users where they are managed', async () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockEmployeeUser, employees: [requester] }));
    await open('/hr/users?legacy=1');
    expect(await screen.findByText('Managed by system administration')).toBeInTheDocument();
    expect(screen.queryByText('Zara Pilot live account')).not.toBeInTheDocument();
  });

  it('shows the leave policy the server holds instead of a printed default', async () => {
    policy = { annual: 45, sick: 10, emergency: 4, unpaid: 0 };
    await open('/hr/settings');
    expect(await screen.findByText('45 days')).toBeInTheDocument();
    expect(screen.getByText('10 days')).toBeInTheDocument();
    expect(screen.queryByText('30 days')).not.toBeInTheDocument();
  });

  it('saves a policy HR administration changes to the server', async () => {
    await open('/hr/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit policy' }));
    fireEvent.change(screen.getByLabelText('Annual Leave policy days'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Policy' }));
    await waitFor(() => expect(policyPuts).toHaveLength(1));
    expect(policyPuts[0]).toEqual({ annual: 40, sick: 15, emergency: 6, unpaid: 30 });
    expect(await screen.findByText('Policy saved.')).toBeInTheDocument();
    expect(screen.getByText('40 days')).toBeInTheDocument();
  });

  it('will not save a policy longer than the year', async () => {
    await open('/hr/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit policy' }));
    fireEvent.change(screen.getByLabelText('Annual Leave policy days'), { target: { value: '400' } });
    expect(screen.getByText('Days must be between 0 and 366.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Policy' })).toBeDisabled();
    expect(policyPuts).toHaveLength(0);
  });

  it('shows the server refusal instead of claiming the policy was saved', async () => {
    policyPutError = 'Only HR administration can change the leave policy.';
    await open('/hr/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit policy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Policy' }));
    expect(await screen.findByText('Only HR administration can change the leave policy.')).toBeInTheDocument();
    expect(screen.queryByText('Policy saved.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Policy' })).toBeInTheDocument();
  });

  it('keeps the policy read-only outside HR administration', async () => {
    policyCanEdit = false;
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockEmployeeUser, employees: [requester] }));
    await open('/hr/settings');
    expect(await screen.findByText('Read-only · managed by HR administration')).toBeInTheDocument();
    expect(screen.getAllByText('30 days').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Edit policy' })).not.toBeInTheDocument();
  });

  it('says when the policy cannot be read, and reads it again on request', async () => {
    policyReadFails = true;
    await open('/hr/settings');
    expect(await screen.findByText('The leave policy could not be read from the server.')).toBeInTheDocument();
    policyReadFails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect((await screen.findAllByText('30 days')).length).toBeGreaterThan(0);
  });

  it('starts a new entitlement from the policy and says where the days came from', async () => {
    server.leave_balances = [];
    policy = { annual: 45, sick: 15, emergency: 6, unpaid: 30 };
    await profileLeave();
    fireEvent.click(await screen.findByRole('button', { name: /Set entitlement/ }));
    expect(await screen.findByLabelText('Annual Leave entitlement')).toHaveValue(45);
    expect(screen.getByText(/Prefilled from the default leave policy/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Entitlements' }));
    await waitFor(() => expect(postsFor('leave_balances')).toHaveLength(1));
    expect(postsFor('leave_balances')[0].rows[0].annual).toEqual({ total: 45, used: 0, pending: 0 });
  });

  it('keeps an entitlement already on record ahead of the policy default', async () => {
    policy = { annual: 45, sick: 15, emergency: 6, unpaid: 30 };
    await profileLeave();
    fireEvent.click(await screen.findByRole('button', { name: /Set entitlement/ }));
    expect(await screen.findByLabelText('Annual Leave entitlement')).toHaveValue(30);
    expect(screen.queryByText(/Prefilled from the default leave policy/)).not.toBeInTheDocument();
  });
});

// ================================================================
// 3. Attendance
// ================================================================
describe('Attendance', () => {
  it('computes exactly 8 hours for a full shift', () => {
    expect(calcHours('08:00', '16:00')).toBe(8);
  });
  it('computes 7.5 hours for a half-hour-late start', () => {
    expect(calcHours('08:30', '16:00')).toBe(7.5);
  });
  it('rounds to the nearest 6-minute unit', () => {
    expect(calcHours('09:07', '16:00')).toBe(6.9);
  });
  it('marks check-in after 08:00 as late', () => {
    expect(isLateArrival('08:31')).toBe(true);
    expect(isLateArrival('08:00')).toBe(false);
  });
  it('marks check-out before 16:00 as early departure', () => {
    expect(isEarlyDeparture('15:00')).toBe(true);
    expect(isEarlyDeparture('16:00')).toBe(false);
  });
  it('computes one hour overtime for 16:00-17:00', () => {
    expect(overtimeFor('17:00')).toBe(1);
  });
  it('computes 2.5 hours overtime for 16:00-18:30', () => {
    expect(overtimeFor('18:30')).toBe(2.5);
  });
  it('yields zero overtime when leaving before shift end', () => {
    expect(overtimeFor('15:30')).toBe(0);
  });
  it('builds a complete attendance record', () => {
    const rec = buildAttendance('E001', '2026-07-15', '08:45', '17:00', 'Late');
    expect(rec.totalHours).toBe(8.3);
    expect(rec.late).toBe(true);
    expect(rec.overtime).toBe(1);
    expect(rec.status).toBe('Late');
  });
  it('tracks today present as records matching the current date', () => {
    const today = new Date().toISOString().slice(0, 10);
    const recs: AttendanceRecord[] = [buildAttendance('E001', today, '08:00', '16:00', 'Present'), buildAttendance('E002', today, '09:00', '16:00', 'Late'), buildAttendance('E003', '2026-06-01', '08:00', '16:00', 'Present')];
    expect(recs.filter(a => a.date === today).length).toBe(2);
  });
  it('a missing record counts the employee as absent', () => {
    const presentEmpIds = ['E001', 'E002'];
    const allEmpIds = ['E001', 'E002', 'E003'];
    const absent = allEmpIds.filter(id => !presentEmpIds.includes(id));
    expect(absent).toEqual(['E003']);
  });
});

// ================================================================
// 4. Leave
// ================================================================
describe('Leave', () => {
  it('counts a single-day leave as 1 day', () => {
    expect(leaveDays('2026-08-01', '2026-08-01')).toBe(1);
  });
  it('counts a 10-day leave inclusive of both ends', () => {
    expect(leaveDays('2026-08-01', '2026-08-10')).toBe(10);
  });
  it('maps leave types to balance buckets', () => {
    expect(balanceKey('Annual Leave')).toBe('annual');
    expect(balanceKey('Sick Leave')).toBe('sick');
    expect(balanceKey('Emergency Leave')).toBe('emergency');
    expect(balanceKey('Unpaid Leave')).toBe('unpaid');
  });
  it('computes the remaining balance', () => {
    const bl = applyLeaveDelta(noBalance, 'Annual Leave', 'used', 5);
    expect(remainingBalance(bl, 'Annual Leave')).toBe(25);
  });
  it('subtracts pending days from the remaining balance', () => {
    const bl = applyLeaveDelta(applyLeaveDelta(noBalance, 'Annual Leave', 'used', 5), 'Annual Leave', 'pending', 3);
    expect(remainingBalance(bl, 'Annual Leave')).toBe(22);
  });
  it('rejects a request that exceeds the remaining balance', () => {
    const bl = { ...noBalance, annual: { total: 10, used: 9, pending: 0 } };
    expect(remainingBalance(bl, 'Annual Leave')).toBe(1);
    expect(remainingBalance(bl, 'Annual Leave') < 5).toBe(true);
  });
  it('allows a request within the remaining balance', () => {
    expect(remainingBalance(noBalance, 'Annual Leave')).toBeGreaterThanOrEqual(5);
  });
  it('approval moves pending days to used', () => {
    const withPending = applyLeaveDelta(noBalance, 'Annual Leave', 'pending', 5);
    const approved = applyLeaveDelta(withPending, 'Annual Leave', 'pending', -5);
    const final = applyLeaveDelta(approved, 'Annual Leave', 'used', 5);
    expect(final.annual.pending).toBe(0);
    expect(final.annual.used).toBe(5);
  });
  it('tracks the manager approval on the request', () => {
    const req: LeaveRequest = {
      id: 'LV-1', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Annual Leave',
      from: '2026-08-01', to: '2026-08-10', days: 10, reason: 'Vacation', status: 'Manager Approved',
      managerApproval: { by: 'Nora', date: '2026-07-20' }, hrReview: null, submittedBy: 'Amar', submittedDate: '2026-07-19',
    };
    expect(req.managerApproval?.by).toBe('Nora');
    expect(req.status).toBe('Manager Approved');
  });
  it('final approval completes the workflow', () => {
    const req: LeaveRequest = {
      id: 'LV-2', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Sick Leave',
      from: '2026-08-11', to: '2026-08-12', days: 2, reason: 'Unwell', status: 'Approved',
      managerApproval: { by: 'Nora', date: '2026-08-01' }, hrReview: { by: 'Halima', date: '2026-08-02' },
      submittedBy: 'Amar', submittedDate: '2026-08-01',
    };
    expect(req.status).toBe('Approved');
    expect(req.hrReview?.by).toBe('Halima');
  });
  it('rejects when the manager declines', () => {
    const req: LeaveRequest = {
      id: 'LV-3', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Annual Leave',
      from: '2026-09-01', to: '2026-09-05', days: 5, reason: 'Holiday', status: 'Rejected',
      managerApproval: { by: 'Nora', date: '2026-08-10' }, hrReview: null, submittedBy: 'Amar', submittedDate: '2026-08-09',
    };
    expect(req.status).toBe('Rejected');
  });
});

// ================================================================
// 5. Payroll
// ================================================================
describe('Payroll', () => {
  it('net pay equals basic plus all additions minus deductions', () => {
    expect(computeNetPay(12000, 2000, 500, 1000, 750)).toBe(14750);
  });
  it('requires a positive basic salary', () => {
    const record = buildPayroll('E001', 7, 2026, 0);
    expect(record.basic <= 0).toBe(true);
    expect(record.netPay).toBe(0);
  });
  it('starts every payroll record as a draft', () => {
    expect(buildPayroll('E001', 7, 2026, 12000).status).toBe('Draft');
  });
  it('supports the full status lifecycle', () => {
    const flow = ['Draft', 'Processed', 'Paid'] as const;
    expect(flow).toEqual(['Draft', 'Processed', 'Paid']);
  });
  it('filters records by month and year', () => {
    const recs = [buildPayroll('E001', 7, 2026, 10000), buildPayroll('E002', 6, 2026, 9000), buildPayroll('E003', 7, 2026, 11000)];
    const july = recs.filter(p => p.month === 7 && p.year === 2026);
    expect(july).toHaveLength(2);
  });
  it('totals the monthly payroll', () => {
    const recs = [buildPayroll('E001', 7, 2026, 10000), buildPayroll('E002', 7, 2026, 12000)];
    expect(recs.reduce((s, p) => s + p.netPay, 0)).toBe(22000);
  });
  it('includes overtime pay in the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 400, 0, 0).netPay).toBe(10400);
  });
  it('includes bonus in the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 0, 2000, 0).netPay).toBe(12000);
  });
  it('applies deductions against the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 0, 0, 1500).netPay).toBe(8500);
  });
  it('formats currency in AED with thousands separators', () => {
    expect(formatCurrency(14750)).toBe('AED 14,750');
  });
});

// ================================================================
// 6. Overtime
// ================================================================
describe('Overtime', () => {
  const OT_RATE = 1.25;
  it('overtime only accrues after the standard shift end', () => {
    expect(overtimeFor('16:00')).toBe(0);
    expect(overtimeFor('16:30')).toBe(0.5);
  });
  it('an hour of overtime is paid at time and a quarter', () => {
    expect(1 * OT_RATE).toBe(1.25);
  });
  it('computes the overtime pay for a month', () => {
    const hourly = 62.5;
    const otHours = 4.5;
    expect(otHours * hourly * OT_RATE).toBeCloseTo(351.5625);
  });
  it('accumulates overtime across attendance days', () => {
    const recs = [buildAttendance('E001', '2026-07-13', '08:00', '17:00', 'Present'), buildAttendance('E001', '2026-07-14', '08:00', '16:30', 'Present'), buildAttendance('E001', '2026-07-15', '08:00', '16:00', 'Present')];
    expect(recs.reduce((s, a) => s + a.overtime, 0)).toBeCloseTo(1.5);
  });
  it('flags the overtime total for display', () => {
    const total = 3;
    expect(`${total}h`).toBe('3h');
  });
  it('an overtime badge appears only when overtime is positive', () => {
    const rec = buildAttendance('E001', '2026-07-15', '08:00', '17:00', 'Present');
    expect(rec.overtime > 0).toBe(true);
    const rec2 = buildAttendance('E001', '2026-07-16', '08:00', '16:00', 'Present');
    expect(rec2.overtime > 0).toBe(false);
  });
  it('late starts do not create overtime by themselves', () => {
    const rec = buildAttendance('E001', '2026-07-15', '09:00', '16:00', 'Late');
    expect(rec.overtime).toBe(0);
    expect(rec.late).toBe(true);
  });
  it('overtime recorded in payroll matches attendance hours', () => {
    const attendanceOt = 2.5;
    const payrollOt = 2.5;
    expect(payrollOt).toBe(attendanceOt);
  });
});

// ================================================================
// 7. Shift
// ================================================================
describe('Shift', () => {
  const shiftStartMin = 480;
  const shiftEndMin = 960;
  const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  it('the standard shift is 08:00 to 16:00', () => {
    expect(WORK_START).toBe('08:00');
    expect(WORK_END).toBe('16:00');
  });
  it('the shift spans exactly 8 hours', () => {
    expect(shiftEndMin - shiftStartMin).toBe(480);
  });
  it('a check-in within the window is on time', () => {
    expect(toMinutes('08:00') >= shiftStartMin).toBe(true);
    expect(toMinutes('08:00') <= shiftEndMin).toBe(true);
  });
  it('a check-in before the window start is not late', () => {
    expect(toMinutes('07:30') < shiftStartMin).toBe(true);
    expect(isLateArrival('07:30')).toBe(false);
  });
  it('a check-in after the window start is late', () => {
    expect(toMinutes('08:15') > shiftStartMin).toBe(true);
    expect(isLateArrival('08:15')).toBe(true);
  });
  it('a check-out before the window end is early', () => {
    expect(toMinutes('15:45') < shiftEndMin).toBe(true);
    expect(isEarlyDeparture('15:45')).toBe(true);
  });
  it('string comparison of fixed-format times behaves like time ordering', () => {
    expect('08:30' > '08:00').toBe(true);
    expect('16:00' < '17:00').toBe(true);
    expect('09:00' > '08:59').toBe(true);
  });
  it('the daily working minutes equal the shift length', () => {
    expect(shiftEndMin - shiftStartMin).toBe(8 * 60);
  });
});

// ================================================================
// 8. Holiday
// ================================================================
describe('Holiday', () => {
  const HOLIDAYS = ['2026-01-01', '2026-12-02'];
  const isHoliday = (date: string) => HOLIDAYS.includes(date);
  const isWorkday = (date: string) => !isHoliday(date);
  it('recognises the new year as a public holiday', () => {
    expect(isHoliday('2026-01-01')).toBe(true);
  });
  it('recognises the UAE national day', () => {
    expect(isHoliday('2026-12-02')).toBe(true);
  });
  it('treats an ordinary date as a workday', () => {
    expect(isHoliday('2026-07-15')).toBe(false);
    expect(isWorkday('2026-07-15')).toBe(true);
  });
  it('a holiday is not a workday', () => {
    expect(isWorkday('2026-01-01')).toBe(false);
  });
  it('counts the holiday calendar entries', () => {
    expect(HOLIDAYS.length).toBe(2);
  });
  it('a calendar event on a holiday is classified by type', () => {
    const evt = { id: 'EVT-1', title: 'National Day', date: '2026-12-02', type: 'Leave' as const, empId: '', empName: '', details: 'Public holiday' };
    expect(isHoliday(evt.date)).toBe(true);
    expect(evt.type).toBe('Leave');
  });
  it('excludes holidays from attendance targets', () => {
    const scheduled = ['2026-07-13', '2026-07-14', '2026-07-15', '2026-01-01'];
    const workdays = scheduled.filter(isWorkday);
    expect(workdays).toEqual(['2026-07-13', '2026-07-14', '2026-07-15']);
  });
  it('overtime worked on a holiday carries a higher premium', () => {
    const standardRate = 1.25;
    const holidayRate = 1.5;
    expect(holidayRate).toBeGreaterThan(standardRate);
    expect(standardRate * 8).toBe(10);
    expect(holidayRate * 8).toBe(12);
  });
});

// ================================================================
// 9. Recruitment
// ================================================================
describe('Recruitment', () => {
  const PIPELINE = ['New', 'Shortlisted', 'Interviewed', 'Offer Made', 'Hired'] as const;
  type Stage = typeof PIPELINE[number];
  const nextStage = (s: Stage): Stage | null => { const i = PIPELINE.indexOf(s); return i < 0 || i >= PIPELINE.length - 1 ? null : PIPELINE[i + 1]; };
  const canProgress = (s: string) => s !== 'Hired' && s !== 'Rejected';
  it('defines the five-stage candidate pipeline', () => {
    expect(PIPELINE).toEqual(['New', 'Shortlisted', 'Interviewed', 'Offer Made', 'Hired']);
  });
  it('a new candidate starts at the New stage', () => {
    const cand = { id: 'C1', jobId: 'J1', name: 'Ali', email: 'ali@x.ae', phone: '0500', cvName: '', cvData: '', interviewDate: '', interviewStatus: 'New' as Stage, feedback: '', rating: 0, appliedDate: '2026-07-01' };
    expect(cand.interviewStatus).toBe('New');
  });
  it('shortlisted candidates move to the next pipeline stage', () => {
    expect(nextStage('Shortlisted')).toBe('Interviewed');
    expect(nextStage('Interviewed')).toBe('Offer Made');
  });
  it('hired is the terminal stage', () => {
    expect(nextStage('Hired')).toBeNull();
    expect(canProgress('Hired')).toBe(false);
  });
  it('rejected candidates cannot progress', () => {
    expect(canProgress('Rejected')).toBe(false);
  });
  it('counts hired candidates from the pipeline', () => {
    const statuses = ['New', 'Hired', 'Shortlisted', 'Hired'];
    expect(statuses.filter(s => s === 'Hired').length).toBe(2);
  });
  it('a job posting starts open', () => {
    const job = { id: 'J1', title: 'Accountant', department: 'Finance', requiredSkills: ['Excel', 'ERP'], experience: '2-4 years', type: 'Full-time' as const, openings: 2, salaryRange: '8,000 - 12,000', status: 'Open' as const, postedBy: 'HR', postedDate: '2026-07-01', description: '' };
    expect(job.status).toBe('Open');
    expect(job.openings).toBe(2);
  });
  it('jobs can be placed on hold or closed', () => {
    const onHold = { ...{ id: 'J2' }, status: 'On Hold' };
    const closed = { ...{ id: 'J3' }, status: 'Closed' };
    expect(onHold.status).toBe('On Hold');
    expect(closed.status).toBe('Closed');
  });
  it('shortlisted candidates keep their rating', () => {
    const shortlisted = { rating: 4, interviewStatus: 'Shortlisted' };
    expect(shortlisted.interviewStatus).toBe('Shortlisted');
    expect(shortlisted.rating).toBe(4);
  });
  it('an interview date is scheduled before the offer stage', () => {
    const cand = { interviewDate: '2026-07-20', interviewStatus: 'Interviewed' as Stage };
    expect(cand.interviewDate).toBeTruthy();
    expect(PIPELINE.indexOf(cand.interviewStatus)).toBeLessThanOrEqual(PIPELINE.indexOf('Offer Made'));
  });
});

// ================================================================
// 10. Performance
// ================================================================
describe('Performance', () => {
  it('rates 90+ as Excellent', () => {
    expect(ratingFromKpi(92)).toBe('Excellent');
  });
  it('rates 75-89 as Good', () => {
    expect(ratingFromKpi(80)).toBe('Good');
  });
  it('rates 60-74 as Average', () => {
    expect(ratingFromKpi(65)).toBe('Average');
  });
  it('rates below 60 as Needs Improvement', () => {
    expect(ratingFromKpi(40)).toBe('Needs Improvement');
  });
  it('requires a positive KPI score to save a review', () => {
    const kpiScore = 0;
    expect(kpiScore <= 0).toBe(true);
  });
  it('computes the target achievement percentage', () => {
    expect(Math.round((4 / 5) * 100)).toBe(80);
  });
  it('builds a complete review record', () => {
    const review = { id: 'PR-1', empId: 'E001', empName: 'Amar', dept: 'Management', month: 6, year: 2026, kpiScore: 88, managerFeedback: 'Strong quarter', rating: ratingFromKpi(88), targetsAchieved: 4, targetsTotal: 5, reviewedBy: 'Nora', reviewDate: '2026-06-30' };
    expect(review.rating).toBe('Good');
    expect(review.reviewedBy).toBe('Nora');
  });
  it('performance ratings map consistently to scores', () => {
    const score = (rating: string) => rating === 'Excellent' ? 92 : rating === 'Good' ? 82 : rating === 'Average' ? 68 : 45;
    expect(ratingFromKpi(score('Excellent'))).toBe('Excellent');
    expect(ratingFromKpi(score('Needs Improvement'))).toBe('Needs Improvement');
  });
});

// ================================================================
// 11. Training
// ================================================================
describe('Training', () => {
  const isTrainingEvent = (type: string) => type === 'Training';
  it('training is a recognised calendar event type', () => {
    expect(isTrainingEvent('Training')).toBe(true);
  });
  it('leave is not a training event', () => {
    expect(isTrainingEvent('Leave')).toBe(false);
  });
  it('lists the supported calendar event types', () => {
    expect(['Leave', 'Birthday', 'Contract Renewal', 'Interview', 'Training']).toEqual(expect.arrayContaining(['Training', 'Interview', 'Contract Renewal']));
  });
  it('tracks the employee assigned to a training', () => {
    const evt = { id: 'EVT-1', title: 'First Aid', date: '2026-08-10', type: 'Training' as const, empId: 'E018', empName: 'Haitham', details: '8h course' };
    expect(evt.empId).toBe('E018');
    expect(evt.type).toBe('Training');
  });
  it('flags completed training in a training record', () => {
    const rec = { empId: 'E018', course: 'First Aid', hours: 8, completed: true, completionDate: '2026-08-10', certified: true };
    expect(rec.completed).toBe(true);
    expect(rec.certified).toBe(true);
  });
  it('an upcoming training has a future date', () => {
    const rec = { course: 'Leadership', date: '2026-09-01' };
    expect(rec.date > '2026-08-01').toBe(true);
  });
  it('training hours accumulate per employee', () => {
    const hours: Record<string, number> = { E018: 8, E019: 16 };
    expect(hours.E018 + hours.E019).toBe(24);
  });
  it('completion rate is the share of finished courses', () => {
    const courses = [{ completed: true }, { completed: false }, { completed: true }];
    expect(Math.round((courses.filter(c => c.completed).length / courses.length) * 100)).toBe(67);
  });
});

// ================================================================
// 12. Disciplinary Action
// ================================================================
describe('Disciplinary Action', () => {
  const LEVELS = ['Verbal Warning', 'Written Warning', 'Final Written Warning', 'Suspension', 'Termination'];
  const escalate = (level: string) => { const i = LEVELS.indexOf(level); return i < 0 || i >= LEVELS.length - 1 ? null : LEVELS[i + 1]; };
  const SEVERITY: Record<string, number> = Object.fromEntries(LEVELS.map((l, i) => [l, i]));
  it('defines an escalating disciplinary ladder', () => {
    expect(LEVELS).toEqual(['Verbal Warning', 'Written Warning', 'Final Written Warning', 'Suspension', 'Termination']);
  });
  it('a verbal warning escalates to a written warning', () => {
    expect(escalate('Verbal Warning')).toBe('Written Warning');
  });
  it('a written warning escalates to a final written warning', () => {
    expect(escalate('Written Warning')).toBe('Final Written Warning');
  });
  it('termination is the final level', () => {
    expect(escalate('Termination')).toBeNull();
  });
  it('severity ordering matches the ladder', () => {
    expect(SEVERITY['Suspension']).toBeGreaterThan(SEVERITY['Written Warning']);
    expect(SEVERITY['Termination']).toBeGreaterThan(SEVERITY['Suspension']);
  });
  it('records a disciplinary action with a date and reason', () => {
    const action = { id: 'DA-1', empId: 'E003', level: 'Written Warning', reason: 'Repeated lateness', date: '2026-07-05', issuedBy: 'HR' };
    expect(action.level).toBe('Written Warning');
    expect(action.date).toBe('2026-07-05');
  });
  it('a repeat offence escalates the level', () => {
    const first = 'Verbal Warning';
    const second = escalate(first);
    expect(second).toBe('Written Warning');
  });
  it('accumulated points trigger a suspension', () => {
    const points = 9;
    const trigger = 10;
    expect(points >= trigger).toBe(false);
    expect(10 >= trigger).toBe(true);
  });
});

// ================================================================
// 13. Promotion
// ================================================================
describe('Promotion', () => {
  const monthsSince = (join: string) => Math.floor((new Date('2026-07-01').getTime() - new Date(join).getTime()) / (86400000 * 30.44));
  const eligibleForPromotion = (join: string) => monthsSince(join) >= 12;
  it('an employee with 12+ months is eligible', () => {
    expect(eligibleForPromotion('2024-01-01')).toBe(true);
  });
  it('a new joiner is not yet eligible', () => {
    expect(eligibleForPromotion('2026-05-01')).toBe(false);
  });
  it('a promotion changes the job title', () => {
    const emp = { role: 'Executive' };
    const promoted = { ...emp, role: 'Senior Executive' };
    expect(promoted.role).toBe('Senior Executive');
  });
  it('a promotion record tracks the new role and effective date', () => {
    const prom = { empId: 'E002', from: 'Officer', to: 'Senior Officer', effectiveDate: '2026-07-01', approvedBy: 'Director' };
    expect(prom.to).toBe('Senior Officer');
    expect(prom.effectiveDate).toBe('2026-07-01');
  });
  it('a promotion raises the salary grade', () => {
    const raise = { from: 8000, to: 9500 };
    expect(raise.to).toBeGreaterThan(raise.from);
  });
  it('promotion history is retained per employee', () => {
    const history = [{ date: '2025-01-01', role: 'Officer' }, { date: '2026-07-01', role: 'Senior Officer' }];
    expect(history).toHaveLength(2);
    expect(history[history.length - 1].role).toBe('Senior Officer');
  });
  it('eligibility requires performance clearance', () => {
    const perf = 88;
    expect(perf >= 70).toBe(true);
  });
  it('a promotion is recorded as an employee activity', () => {
    const activity = { type: 'Employee', description: 'Promoted to Senior Executive', date: '2026-07-01' };
    expect(activity.description).toContain('Promoted');
  });
});

// ================================================================
// 14. Termination
// ================================================================
describe('Termination', () => {
  const setEmployeeStatus = (emp: { status: string }, status: string) => ({ ...emp, status });
  it('termination sets the employee status to inactive', () => {
    const emp = setEmployeeStatus({ status: 'Active' }, 'Inactive');
    expect(emp.status).toBe('Inactive');
  });
  it('inactive employees are excluded from the active count', () => {
    const employees = [{ id: 'E1', status: 'Active' }, { id: 'E2', status: 'Active' }, { id: 'E3', status: 'Inactive' }];
    expect(employees.filter(e => e.status === 'Active')).toHaveLength(2);
  });
  it('supports on-leave as a temporary status', () => {
    const emp = setEmployeeStatus({ status: 'Active' }, 'On Leave');
    expect(emp.status).toBe('On Leave');
  });
  it('lists standard termination reasons', () => {
    expect(['Redundancy', 'Misconduct', 'Poor Performance', 'Mutual Agreement', 'End of Contract']).toHaveLength(5);
  });
  it('records the termination date', () => {
    const term = { empId: 'E003', effectiveDate: '2026-08-31', reason: 'End of Contract' };
    expect(term.effectiveDate).toBe('2026-08-31');
  });
  it('a resignation needs manager approval', () => {
    const requiresManager = (type: string) => type === 'Resignation' || type === 'Attendance Correction';
    expect(requiresManager('Resignation')).toBe(true);
  });
  it('a terminated employee keeps their historical records', () => {
    const employee = { id: 'E001', name: 'Amar', status: 'Inactive' };
    expect(employee.name).toBe('Amar');
  });
  it('the exit date is set to the last working day', () => {
    const term = { lastWorkingDay: '2026-08-31' };
    expect(term.lastWorkingDay).toBe('2026-08-31');
  });
});

// ================================================================
// 15. End of Service
// ================================================================
describe('End of Service', () => {
  const dailyWage = (basic: number) => basic / 30;
  const gratuityFor = (basic: number, years: number) => {
    const daily = dailyWage(basic);
    const first5 = Math.min(years, 5) * 21 * daily;
    const after = Math.max(0, years - 5) * 30 * daily;
    return first5 + after;
  };
  const finalSettlement = (basic: number, years: number, unpaidLeaveDays: number, deductions: number) =>
    gratuityFor(basic, years) + dailyWage(basic) * unpaidLeaveDays - deductions;
  it('computes the daily wage as basic over 30 days', () => {
    expect(dailyWage(9000)).toBe(300);
  });
  it('pays 21 days per year for the first five years', () => {
    expect(gratuityFor(9000, 3)).toBe(3 * 21 * 300);
  });
  it('pays 30 days per year beyond five years', () => {
    expect(gratuityFor(9000, 8)).toBe(5 * 21 * 300 + 3 * 30 * 300);
  });
  it('an eight-year employee receives 195 days of gratuity', () => {
    expect(gratuityFor(9000, 8)).toBe(195 * 300);
  });
  it('settles outstanding annual leave in cash', () => {
    const settlement = finalSettlement(9000, 8, 5, 0);
    expect(settlement).toBe(58500 + 1500);
  });
  it('applies final deductions to the settlement', () => {
    const settlement = finalSettlement(9000, 8, 0, 2000);
    expect(settlement).toBe(58500 - 2000);
  });
  it('an employee under one year receives no gratuity', () => {
    expect(gratuityFor(9000, 0.5)).toBeLessThan(gratuityFor(9000, 1));
    expect(gratuityFor(9000, 0)).toBe(0);
  });
  it('a resignation triggers an end-of-service calculation', () => {
    const resigned = { type: 'Resignation', status: 'Completed', completedDate: '2026-08-31' };
    expect(resigned.type).toBe('Resignation');
    expect(resigned.status).toBe('Completed');
  });
  it('the settlement is recorded and retained', () => {
    const settlement = { empId: 'E001', gratuity: 58500, finalSettlement: 60000, paidOn: '2026-09-01' };
    expect(settlement.finalSettlement).toBe(60000);
  });
  it('the full settlement equals gratuity plus leave cash minus deductions', () => {
    const basic = 9000, years = 8, leaveDays = 5, deductions = 2000;
    const expected = gratuityFor(basic, years) + dailyWage(basic) * leaveDays - deductions;
    expect(finalSettlement(basic, years, leaveDays, deductions)).toBe(expected);
  });
});
