import { beforeEach, describe, it, expect, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/*
 * API policy unit checks for the HR half of the generic /api/data bridge.
 *
 * The database and the sync store are replaced by an in-memory fixture, so
 * these tests never read or write a real employee, salary or leave record.
 */

const ACCOUNTS = [
  { username: 't.arshed', name: 'Test Arshed', role: 'Employee', dept: 'IT', email: 't.arshed@example.test', managerUsername: 't.lead' },
  { username: 't.lead', name: 'Test Lead', role: 'Senior IT Executive', dept: 'IT', email: 't.lead@example.test', managerUsername: null },
  { username: 't.peer', name: 'Test Peer', role: 'Employee', dept: 'IT', email: 't.peer@example.test', managerUsername: 't.lead' },
  { username: 't.hr', name: 'Test HR', role: 'Employee', dept: 'HR', email: 't.hr@example.test', managerUsername: null },
  { username: 't.fin', name: 'Test Finance', role: 'Employee', dept: 'Finance', email: 't.fin@example.test', managerUsername: null },
];

const PEOPLE = [
  { id: 'TE001', name: 'Test Arshed', dept: 'IT', email: 't.arshed@example.test' },
  { id: 'TE002', name: 'Test Lead', dept: 'IT', email: 't.lead@example.test' },
  { id: 'TE003', name: 'Test Peer', dept: 'IT', email: 't.peer@example.test' },
  { id: 'TE004', name: 'Test HR', dept: 'HR', email: 't.hr@example.test' },
  { id: 'TE005', name: 'Test Finance', dept: 'Finance', email: 't.fin@example.test' },
];

const mock = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  data: {} as Record<string, Record<string, unknown>[]>,
  audit: [] as Record<string, unknown>[],
}));

function seed() {
  mock.data = {
    employees: PEOPLE,
    payroll: [
      { id: 'PAY-1', empId: 'TE001', month: '8', status: 'Processed', netPay: 23500 },
      { id: 'PAY-2', empId: 'TE003', month: '8', status: 'Processed', netPay: 18000 },
    ],
    leave_requests: [
      { id: 'LV-1', empId: 'TE001', status: 'Pending', type: 'Annual Leave' },
      { id: 'LV-2', empId: 'TE003', status: 'Pending', type: 'Sick Leave' },
      { id: 'LV-9', empId: 'TE999', status: 'Pending', type: 'Annual Leave' },
    ],
    attendance: [
      { id: 'AT-1', empId: 'TE001', date: '2026-11-02', status: 'Present' },
      { id: 'AT-2', empId: 'TE003', date: '2026-11-02', status: 'Late' },
    ],
    candidates: [{ id: 'CAND-1', name: 'Outside Candidate', email: 'cand@example.test' }],
    hr_doc_requests: [{ id: 'DOC-1', empId: 'TE001', status: 'Submitted' }],
    hr_service_requests: [{ id: 'SR-1', empId: 'TE001', status: 'Completed' }],
    users: [{ username: 't.arshed', role: 'Employee', dept: 'IT', password: 'SHOULD-NEVER-LEAVE-THE-SERVER' }],
  };
}

function put(table: string, row: Record<string, unknown>) {
  const list = mock.data[table] || (mock.data[table] = []);
  const i = list.findIndex(r => String(r.id) === String(row.id));
  if (i >= 0) list[i] = row; else list.push(row);
}

vi.mock('@/lib/auth', () => ({ authenticate: mock.read, authenticateCsrf: mock.write }));

vi.mock('@/lib/db', () => ({
  getDb: async () => ({run:()=>{}}),
  queryAll: (_db: unknown, table: string) =>
    table === 'erp_users' ? ACCOUNTS : mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) =>
    (mock.data[table] || []).find(r => String(r.id) === id) || null,
  upsert: (_db: unknown, table: string, row: Record<string, unknown>) => { put(table, row); return true; },
  saveDb: () => {},
  remove: (_db: unknown, table: string, id: string) => {
    const list = mock.data[table] || [];
    const i = list.findIndex(r => String(r.id) === id);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  },
}));

// Persistence transactions and rollback are exercised with real sql.js in HrRepairIntegration.test.ts.
vi.mock('@/lib/hr-record-store',()=>({
 withHrVersions:(_db:unknown,_table:string,rows:unknown[])=>rows,
 saveHrRecord:(_db:unknown,table:string,row:Record<string,unknown>,_existing:unknown,admin:boolean)=>{
  if(table==='leave_balances'&&!admin)throw new Error('HR administration manages entitlements; request actions update usage automatically.');
  put(table,row);return row;
 }
}));
vi.mock('@/lib/hr-payroll-store',()=>({payrollProjection:()=>[],adoptedPayrollIds:()=>new Set()}));

vi.mock('@/lib/audit-store', () => ({
  writeAudit: async (e: Record<string, unknown>) => { mock.audit.push(e); },
}));

vi.mock('@/app/api/sync/store', () => ({
  getAll: async (table: string) => mock.data[table] || [],
  createOrUpdate: async (table: string, row: Record<string, unknown>) => { put(table, row); return true; },
  deleteById: async (table: string, id: string) => {
    const list = mock.data[table] || [];
    const i = list.findIndex(r => String(r.id) === id);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  },
  bumpDataStamp: () => {},
}));

import { GET, POST, DELETE } from '@/app/api/data/route';

const ACTORS = {
  employee: ACT('t.arshed', 'Employee', 'IT'),
  lead: ACT('t.lead', 'Senior IT Executive', 'IT'),
  hr: ACT('t.hr', 'Employee', 'HR'),
  finance: ACT('t.fin', 'Employee', 'Finance'),
};

function ACT(username: string, role: string, dept: string) {
  const email = `${username}@example.test`;
  return { username, role, dept, name: username, email };
}

function as(actor: keyof typeof ACTORS) {
  const user = ACTORS[actor];
  mock.read.mockResolvedValue({ user, username: user.username });
  mock.write.mockImplementation(async (req: NextRequest) => {
    if (!req.headers.get('x-csrf-token')) {
      return NextResponse.json({ error: 'CSRF token required' }, { status: 403 });
    }
    return { user, username: user.username };
  });
}

const get = (table: string) => GET(new NextRequest(`http://localhost/api/data?table=${table}`));

const post = (table: string, data: unknown, csrf = true) => POST(new NextRequest('http://localhost/api/data', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': 'test-token' } : {}) },
  body: JSON.stringify({ table, data }),
}));

const del = (table: string, id: string) => DELETE(new NextRequest(`http://localhost/api/data?table=${table}&id=${id}`, {
  method: 'DELETE',
  headers: { 'x-csrf-token': 'test-token' },
}));

beforeEach(() => {
  vi.resetAllMocks();
  seed();
  mock.audit.length = 0;
  as('employee');
});

describe('reads are scoped to the requester', () => {
  it('gives an employee only their own payroll and leave', async () => {
    expect((await get('payroll')).status).toBe(200);
    const payroll = await (await get('payroll')).json();
    expect(payroll.map((r: { id: string }) => r.id)).toEqual(['PAY-1']);
    const leaves = await (await get('leave_requests')).json();
    expect(leaves.map((r: { id: string }) => r.id)).toEqual(['LV-1']);
  });

  it('gives a team leader their team\'s attendance but never their salaries', async () => {
    as('lead');
    const attendance = await (await get('attendance')).json();
    expect(attendance.map((r: { id: string }) => r.id)).toEqual(['AT-1', 'AT-2']);
    const payroll = await (await get('payroll')).json();
    expect(payroll).toEqual([]);
  });

  it('gives Finance the payroll register and no other team records', async () => {
    as('finance');
    const payroll = await (await get('payroll')).json();
    expect(payroll.map((r: { id: string }) => r.id)).toEqual(['PAY-1', 'PAY-2']);
    expect(await (await get('leave_requests')).json()).toEqual([]);
  });

  it('hides recruitment files from anyone outside HR', async () => {
    const candidates = await get('candidates');
    expect(candidates.status).toBe(403);
    as('hr');
    expect(await (await get('candidates')).json()).toEqual([{ id: 'CAND-1', name: 'Outside Candidate', email: 'cand@example.test' }]);
  });

  it('withholds credential columns even from a table it will return', async () => {
    // The directory itself is super-admin only…
    expect((await get('users')).status).toBe(403);
    // …and even when it is returned, the password never leaves the server.
    as('hr');
    mock.read.mockResolvedValue({ user: { ...ACTORS.hr, role: 'Super Admin' }, username: 't.hr' });
    const users = JSON.stringify(await (await get('users')).json());
    expect(users).not.toContain('SHOULD-NEVER-LEAVE-THE-SERVER');
  });
});

describe('writes are validated against the workflow', () => {
  it('refuses a mutation without a CSRF token', async () => {
    expect((await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Pending' }, false)).status).toBe(403);
  });

  it('stops an employee finalising their own leave', async () => {
    const res = await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('not by its owner');
    expect(mock.data.leave_requests.find(r => r.id === 'LV-1')!.status).toBe('Pending');
  });

  it('stops an employee finalising even at a legal stage', async () => {
    put('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved' });
    const res = await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('not by its owner');
    expect(mock.data.leave_requests.find(r => r.id === 'LV-1')!.status).toBe('Manager Approved');
  });

  it('stops a team leader approving their own request', async () => {
    as('lead');
    put('leave_requests', { id: 'LV-5', empId: 'TE002', status: 'Pending', type: 'Annual Leave' });
    const res = await post('leave_requests', { id: 'LV-5', empId: 'TE002', status: 'Manager Approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('requester');
    expect(mock.data.leave_requests.find(r => r.id === 'LV-5')!.status).toBe('Pending');
  });

  it('lets the requester\'s leader take the manager stage and persists it', async () => {
    as('lead');
    const res = await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved' });
    expect(res.status).toBe(200);
    expect((await res.json()).saved).toBe(1);
    expect(mock.data.leave_requests.find(r => r.id === 'LV-1')!.status).toBe('Manager Approved');
  });

  it('stops a leader approving a colleague\'s request that is not on their team', async () => {
    as('finance');
    const res = await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('another employee');
  });

  it('stops HR administration skipping the manager stage', async () => {
    as('hr');
    const res = await post('leave_requests', { id: 'LV-2', empId: 'TE003', status: 'Approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('cannot move from Pending to Approved');
  });

  it('completes the flow in order once the manager has approved', async () => {
    as('hr');
    put('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved' });
    const res = await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Approved' });
    expect(res.status).toBe(200);
    expect(mock.data.leave_requests.find(r => r.id === 'LV-1')!.status).toBe('Approved');
  });

  it('accepts the HR Reviewed stage the register already holds', async () => {
    put('leave_requests', { id: 'LV-6', empId: 'TE001', status: 'Manager Approved', type: 'Annual Leave' });
    as('hr');
    expect((await post('leave_requests', { id: 'LV-6', empId: 'TE001', status: 'HR Reviewed' })).status).toBe(200);
    expect((await post('leave_requests', { id: 'LV-6', empId: 'TE001', status: 'Approved' })).status).toBe(200);
    // A leader cannot mark their own team's request as HR reviewed.
    as('lead');
    put('leave_requests', { id: 'LV-7', empId: 'TE001', status: 'Manager Approved', type: 'Sick Leave' });
    const refused = await post('leave_requests', { id: 'LV-7', empId: 'TE001', status: 'HR Reviewed' });
    expect(refused.status).toBe(409);
    expect((await refused.json()).rejected[0].reason).toContain('Only HR administration');
  });

  it('keeps document requests inside the statuses the register defines', async () => {
    as('hr');
    put('hr_doc_requests', { id: 'DOC-2', empId: 'TE001', status: 'Submitted' });
    expect((await post('hr_doc_requests', { id: 'DOC-2', empId: 'TE001', status: 'In Progress' })).status).toBe(200);
    expect((await post('hr_doc_requests', { id: 'DOC-2', empId: 'TE001', status: 'Completed' })).status).toBe(200);
    expect((await post('hr_doc_requests', { id: 'DOC-2', empId: 'TE001', status: 'Closed' })).status).toBe(200);
    expect((await post('hr_doc_requests', { id: 'DOC-2', empId: 'TE001', status: 'Submitted' })).status).toBe(409);
  });

  it('will not let a client create an already-approved request', async () => {
    const res = await post('hr_doc_requests', { id: 'DOC-7', empId: 'TE001', status: 'Completed' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('must start as a submission');
    expect(mock.data.hr_doc_requests.some(r => r.id === 'DOC-7')).toBe(false);
  });

  it('keeps a finished service request read-only for its owner', async () => {
    const res = await post('hr_service_requests', { id: 'SR-1', empId: 'TE001', status: 'Completed', details: 'rewritten' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('read-only');
  });

  it('keeps salary money writable only by HR administration', async () => {
    as('hr');
    expect((await post('payroll', { id: 'PAY-1', empId: 'TE001', month: '9', netPay: 24000 })).status).toBe(200);
    // Finance may read the register but must not re-price it through the bridge.
    as('finance');
    const payrollStaff = await post('payroll', { id: 'PAY-2', empId: 'TE003', month: '9', netPay: 1 });
    expect(payrollStaff.status).toBe(403);
    expect((await payrollStaff.json()).error).toContain('HR administration owns');
    // An ordinary account is stopped one layer earlier, by the table policy.
    const outsider = await (as('lead'), post('payroll', { id: 'PAY-2', empId: 'TE003', month: '9', netPay: 1 }));
    expect(outsider.status).toBe(403);
    expect((await outsider.json()).restricted).toBe(true);
    expect(mock.data.payroll.find(r => r.id === 'PAY-2')!.netPay).toBe(18000);
  });

  it('rejects a record whose employee mapping is missing rather than guessing', async () => {
    const res = await post('attendance', { id: 'AT-7', date: '2026-11-03', status: 'Present' });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('no employee mapping');
  });
});

describe('the approval trail records actor, stage and reason', () => {
  it('writes one entry per real stage change and none for a re-sync', async () => {
    as('lead');
    await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved', managerApproval: { by: 'Test Lead', date: '2026-11-07' } });
    // The screens re-upload the whole dataset; an unchanged stage is not an event.
    await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Manager Approved' });
    as('hr');
    await post('leave_requests', { id: 'LV-1', empId: 'TE001', status: 'Rejected', rejectionReason: 'No cover in the roster' });
    expect(mock.audit.map(e => `${e.action}|${e.actor}|${e.target}|${e.details}`)).toEqual([
      'hr.leave.update|t.lead|leave_requests:LV-1|Pending → Manager Approved',
      'hr.leave.update|t.hr|leave_requests:LV-1|Manager Approved → Rejected — No cover in the roster',
    ]);
  });

  it('records who removed a record and the stage it was in', async () => {
    as('hr');
    mock.read.mockResolvedValue({ user: { ...ACTORS.hr, role: 'Super Admin' }, username: 't.hr' });
    mock.write.mockResolvedValue({ user: { ...ACTORS.hr, role: 'Super Admin' }, username: 't.hr' });
    await del('hr_service_requests', 'SR-1');
    expect(mock.audit.map(e => `${e.action}|${e.actor}|${e.target}|${e.details}`))
      .toEqual(['hr.service request.delete|t.hr|hr_service_requests:SR-1|record removed while in Completed']);
  });

});

describe('deletes require the top of both layers', () => {
  it('refuses an ordinary employee', async () => {
    expect((await del('leave_requests', 'LV-1')).status).toBe(403);
    expect(mock.data.leave_requests.some(r => r.id === 'LV-1')).toBe(true);
  });

  it('refuses HR administration whose account is not a super admin', async () => {
    as('hr');
    expect((await del('leave_requests', 'LV-1')).status).toBe(403);
    expect(mock.data.leave_requests.some(r => r.id === 'LV-1')).toBe(true);
  });

  it('retains leave requests for audit even for a super admin', async () => {
    as('hr');
    mock.read.mockResolvedValue({ user: { ...ACTORS.hr, role: 'Super Admin' }, username: 't.hr' });
    mock.write.mockResolvedValue({ user: { ...ACTORS.hr, role: 'Super Admin' }, username: 't.hr' });
    expect((await del('leave_requests', 'LV-1')).status).toBe(409);
    expect(mock.data.leave_requests.some(r => r.id === 'LV-1')).toBe(true);
  });
});

/* Leave entitlements, the HR activity log and the HR calendar used to live only
   in one browser's localStorage: a second browser saw none of them, and a
   cleared cache lost them for everyone. */
describe('entitlements, the HR log and the calendar are server records', () => {
  const totalOf = (id: string) => (mock.data.leave_balances.find(r => r.id === id)!.annual as { total: number }).total;
  const ids = (rows: { id: string }[]) => rows.map(r => r.id);

  beforeEach(() => {
    put('leave_balances', { id: 'LB-1', empId: 'TE001', annual: { total: 30, used: 2, pending: 0 } });
    put('leave_balances', { id: 'LB-3', empId: 'TE003', annual: { total: 21, used: 0, pending: 1 } });
    put('hr_activities', { id: 'HA-1', type: 'Leave', description: 'Test log', user: 't.hr', details: 'LV-1', date: '2026-11-01 09:00' });
    put('hr_calendar_events', { id: 'HC-1', title: 'Test interview', date: '2026-11-20', type: 'Interview', empId: 'TE001', empName: 'Test Arshed', details: '' });
  });

  it('gives an employee only their own entitlement', async () => {
    expect(ids(await (await get('leave_balances')).json())).toEqual(['LB-1']);
  });

  it('gives a team leader the entitlements of the team they lead', async () => {
    as('lead');
    expect(ids(await (await get('leave_balances')).json())).toEqual(['LB-1', 'LB-3']);
  });

  it('refuses an employee rewriting somebody else\'s entitlement', async () => {
    const res = await post('leave_balances', { id: 'LB-3', empId: 'TE003', annual: { total: 21, used: 0, pending: 0 } });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('another employee');
  });

  it('refuses a manager handing out extra days by raising the total', async () => {
    as('lead');
    const res = await post('leave_balances', { id: 'LB-1', empId: 'TE001', annual: { total: 45, used: 2, pending: 0 } });
    expect(res.status).toBe(409);
    expect((await res.json()).rejected[0].reason).toContain('raise a leave entitlement');
    expect(totalOf('LB-1')).toBe(30);
  });

  it('requires manager usage changes to go through the leave request', async () => {
    as('lead');
    const res = await post('leave_balances', { id: 'LB-1', empId: 'TE001', annual: { total: 30, used: 7, pending: 0 } });
    expect(res.status).toBe(409);
    expect(totalOf('LB-1')).toBe(30);
  });

  it('lets HR administration grant days and records the grant in the audit trail', async () => {
    as('hr');
    const res = await post('leave_balances', { id: 'LB-1', empId: 'TE001', annual: { total: 45, used: 2, pending: 0 } });
    expect(res.status).toBe(200);
    expect(totalOf('LB-1')).toBe(45);
    const entry = mock.audit.find(e => e.target === 'leave_balances:LB-1');
    expect(entry?.actor).toBe('t.hr');
    expect(entry?.details).toContain('annual 30 → 45 days');
  });

  it('keeps HR logs within HR administration', async () => {
    expect((await get('hr_activities')).status).toBe(403);
    expect((await del('hr_activities', 'HA-1')).status).toBe(403);
    expect(mock.data.hr_activities.some(r => r.id === 'HA-1')).toBe(true);
    as('hr');
    expect((await del('hr_activities', 'HA-1')).status).toBe(200);
    expect(mock.data.hr_activities.some(r => r.id === 'HA-1')).toBe(false);
  });

  it('limits HR calendar management to HR administration', async () => {
    const res = await post('hr_calendar_events', {
      id: 'HC-2', title: 'Test renewal', date: '2026-12-01', type: 'Contract Renewal',
      empId: 'TE001', empName: 'Test Arshed', details: '',
    });
    expect(res.status).toBe(403);
    expect(mock.data.hr_calendar_events.some(r => r.id === 'HC-2')).toBe(false);
    expect((await del('hr_calendar_events', 'HC-2')).status).toBe(403);
    as('hr');
    const saved=await post('hr_calendar_events',{id:'HC-2',title:'Test renewal',date:'2026-12-01',type:'Contract Renewal',empId:'TE001'});
    expect(saved.status).toBe(200);
    expect((await del('hr_calendar_events', 'HC-2')).status).toBe(200);
    expect(mock.data.hr_calendar_events.some(r => r.id === 'HC-2')).toBe(false);
  });
});
