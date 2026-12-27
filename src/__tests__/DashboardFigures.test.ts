import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, upsert } from '@/lib/db';
import { deptData } from '@/lib/dept-dash/monthly';
import { keptFigures } from '@/lib/dept-dash/daily';
import { personDecisions } from '@/lib/dept-dash/decisions';
import { periodOf } from '@/lib/dept-dash/period';
import { paperAlerts } from '@/lib/hr-jobs';
import { missedAlerts } from '@/lib/destination-server';
import { collectWaitingItems } from '@/lib/approval-waiting';
import { cashPosition } from '@/lib/finance-cash';
import type { InboxItem } from '@/lib/approval-inbox';
import type { Account } from '@/lib/exploration-server';

/*
 * The figures managers decide on: money, waiting approvals, and the alerts that
 * nobody has to open a page for. Every record here is invented, in the year 2031.
 */
vi.mock('@/lib/user-store', async load => ({ ...await load<typeof import('@/lib/user-store')>(), getUsers: async () => [
  { username: 'zz.asker', name: 'Zed Asker', role: 'Employee', dept: 'Training', status: 'Active', managerUsername: 'zz.boss' },
  { username: 'zz.lone', name: 'Lone Asker', role: 'Employee', dept: 'Training', status: 'Active' },
  { username: 'zz.boss', name: 'Zed Boss', role: 'Manager', dept: 'Training', status: 'Active' },
] }));

const today = '2031-06-15';
let db: SqlJsDatabase;
const put = (table: string, row: Record<string, unknown>) => { if (!upsert(db, table, row)) throw new Error(table); };
const dash = (dept: string) => deptData(db, dept, { today, fiscalYear: 2031, period: periodOf('2031-06', today)!, centre: true, user: { username: 'admin', name: 'Admin', dept: 'Management', role: 'Super Admin' } });
const card = (dept: string, key: string) => dash(dept).kpis.find(k => k.key === key)!;

beforeAll(async () => {
  db = await getDb();
  for (const table of ['finance_budgets', 'lpos', 'purchase_requests', 'supplier_invoices', 'supplier_payments', 'bank_accounts', 'journal_entries', 'events', 'event_requests', 'event_records', 'event_finance_allocations', 'event_finance_advances', 'event_finance_bills', 'employee_documents']) db.run(`DELETE FROM ${table}`);
});

describe('finance figures', () => {
  beforeAll(() => {
    put('finance_budgets', { id: 'FB1', dept: 'Training', fiscalYear: '2031', allocated: 100000, spent: 10000, remaining: 82000, status: 'Active', data: JSON.stringify({ pendingAmount: 8000 }) });
    put('finance_budgets', { id: 'FB2', dept: 'Training', fiscalYear: '2031', allocated: 50000, spent: 0, remaining: 50000, status: 'Draft', data: '{}' });
    put('lpos', { id: 'LO1', lpoNo: 'L-1', dept: 'Training', amount: 5000, date: '2031-03-01', status: 'Generated', paymentStatus: 'Pending' });
    put('lpos', { id: 'LO2', lpoNo: 'L-2', dept: 'Training', amount: 25000, date: '2029-03-01', status: 'Generated', paymentStatus: 'Pending' });
    put('lpos', { id: 'LO3', lpoNo: 'L-3', dept: 'Training', amount: 2000, date: '2031-04-01', status: 'Generated', paymentStatus: 'Paid' });
    put('purchase_requests', { id: 'PRQ1', item: 'Ropes', dept: 'Training', requester: 'zz.asker', date: '2031-06-01', status: 'Pending Manager Approval', estCost: 900 });
    for (const [id, status, due, amount] of [['SI1', 'Approved', today, 1000], ['SI2', 'Draft', '2031-06-01', 700], ['SI3', 'Partial', '2031-06-10', 300], ['SI4', 'Submitted', '2031-07-01', 50]] as const) put('supplier_invoices', { id, invoiceNo: id, date: '2031-06-01', dueDate: due, totalAmount: amount, paidAmount: 0, status });
    put('supplier_payments', { id: 'SP1', paymentNo: 'PV-1', date: '2031-06-02', amount: 10, status: 'Unallocated' });
    put('supplier_payments', { id: 'SP2', paymentNo: 'PV-2', date: '2031-06-02', amount: 10, status: 'Pending Allocation', approvedBy: 'someone' });
  });
  it('counts only approved budget, and one committed figure on the card and in the snapshot', () => {
    const data = dash('finance');
    const raw = (key: string) => data.kpis.find(k => k.key === key)!.raw;
    expect([raw('budget'), raw('commit'), raw('actual'), raw('avail')]).toEqual([100000, 13000, 12000, 75000]);
    expect(dash('training').budget).toMatchObject({ approved: 100000, committed: 13000, spent: 12000, available: 75000 });
  });
  it('owes only posted bills, and a bill due today is not late', () => {
    expect(card('finance', 'payable')).toMatchObject({ raw: 1300, meta: { en: '2 unpaid · 1 past due' } });
    const aging = dash('finance').panels.find(p => p.key === 'aging')!;
    expect(aging.kind === 'bars' && aging.rows.map(r => [r.label.en, r.value])).toEqual([['Not yet due', 1000], ['1–30 days late', 300]]);
  });
  it('counts what waits for a yes: the purchase, the bill sent in and the payment', () => {
    expect(card('finance', 'pr').value).toBe(3);
  });
  it('takes cash from the posted entries, not from the opening balance of the bank record', () => {
    const [ledger] = db.exec("SELECT id FROM ledgers WHERE code = '1000'")[0]?.values[0] || db.exec("SELECT id FROM chart_of_accounts WHERE code = '1000'")[0].values[0];
    const before = cashPosition(db, today).cash ?? 0;
    put('bank_accounts', { id: 'BK1', code: 'BK1', name: 'Main', glAccountId: String(ledger), openingBalance: 999, currentBalance: 999, isActive: 1 });
    put('bank_accounts', { id: 'BK2', code: 'BK2', name: 'Loose', glAccountId: '', openingBalance: 5, currentBalance: 5, isActive: 1 });
    const entry = (id: string, date: string, status: string, debit: number, credit: number) => put('journal_entries', { id, date, status, reference: id, description: id, lines: JSON.stringify([{ accountId: ledger, debit, credit }]) });
    entry('J1', '2031-05-01', 'Posted', 4000, 0);
    entry('J2', '2031-06-01', 'Posted', 0, 1500);
    entry('J3', '2031-06-02', 'Draft', 7000, 0);
    entry('J4', '2031-12-02', 'Posted', 9000, 0);
    expect(cashPosition(db, today)).toEqual({ cash: before + 2500, banks: 2, unlinked: 1 });
    expect(card('finance', 'cash')).toMatchObject({ raw: before + 2500, meta: { en: '1 bank account is not linked to the ledger' } });
  });
  it('does not compare with a figure kept under the old rules', () => {
    db.run("INSERT INTO dept_daily_figures (date, dept, fiscalYear, figures, updatedAt) VALUES ('2031-05-31', 'finance', 2031, ?, '')", [JSON.stringify({ cash: 999, actual: 5 })]);
    expect(keptFigures(db, 'finance', '2031-05-01', '2031-06-30')[0].figures).not.toHaveProperty('cash');
    expect(card('finance', 'cash').delta).toBeUndefined();
  });
});

describe('event figures', () => {
  beforeAll(() => {
    put('events', { id: 'EVA', title: 'Trail day', status: 'Planning', approvalStatus: 'Approved', startDate: '2031-07-01', endDate: '2031-07-01', budget: 0 });
    put('events', { id: 'EVX', title: 'Called off', status: 'Cancelled', approvalStatus: 'Approved', startDate: '2031-07-02', budget: 0 });
    for (const [event, status] of [['EVA', 'Approved'], ['EVX', 'Approved']]) db.run('INSERT INTO event_finance_allocations (eventId, budgetId, amount, status) VALUES (?, ?, ?, ?)', [event, 'FB1', 2000000, status]);
    const advance = (id: string, eventId: string, status: string) => put('event_finance_advances', { id, eventId, requester: 'x', purpose: id, amount: 100000, status, returned: 0, date: '2031-06-01' });
    advance('AVA', 'EVA', 'Issued'); advance('AVX', 'EVX', 'Issued'); advance('AVV', 'EVA', 'Verified');
    const bill = (id: string, advanceId: string, status: string) => put('event_finance_bills', { id, advanceId, description: id, amount: 40000, status, fileName: 'f', mime: 'x', fileData: 'x', uploadedBy: 'x', uploadedAt: '2031-06-02' });
    bill('BA', 'AVA', 'Approved'); bill('BX', 'AVX', 'Approved');
    put('event_requests', { id: 'RQ1', title: 'Open day', status: 'Submitted' });
  });
  it('leaves the bills of a cancelled event out of spent, on the card and by event', () => {
    expect(card('events', 'budget').raw).toBe(20000);
    expect(card('events', 'spent').raw).toBe(400);
    const bars = dash('events').panels.find(p => p.key === 'budget')!;
    expect(bars.kind === 'bars' && bars.rows.map(r => [r.label.en, r.note?.en])).toEqual([['Trail day', '2.0% spent']]);
  });
  it('counts an advance that waits for the General Manager and a new event request', () => {
    expect(card('events', 'approvals').value).toBe(2);
  });
});

describe('the decisions on a dashboard', () => {
  const item = (more: Partial<InboxItem>): InboxItem => ({ module: 'Procurement', kind: 'Purchase request', id: 'P1', title: 'Ropes', amount: 900, status: 'Awaiting manager approval', submittedBy: 'zz.asker', submittedAt: '2031-06-01', href: '/finance/purchases', preparedByMe: false, ...more });
  const keys = (dept: string, items: InboxItem[]) => personDecisions(dash(dept), items).decisions.map(d => d.title.en);
  it('are the ones in the approval inbox of the reader, never their own request', () => {
    expect(keys('finance', [])).toEqual([]);
    expect(keys('finance', [item({}), item({ id: 'P2', preparedByMe: true })])).toEqual(['Purchase request · Ropes']);
  });
  it('go to the department they belong to', () => {
    const items = [item({ dept: 'Training' }), item({ module: 'Human Resources', kind: 'Leave request', title: 'Annual leave' }), item({ module: 'Event Finance', kind: 'Cash advance', title: 'Fuel' }), item({ module: 'Organization', kind: 'Request', title: 'New card', dept: 'Human Resources' })];
    expect(keys('training', items)).toEqual(['Purchase request · Ropes']);
    expect(keys('hr', items)).toEqual(['Leave request · Annual leave', 'Request · New card']);
    expect(keys('events', items)).toEqual(['Cash advance · Fuel']);
    expect(personDecisions(dash('hr'), items).decisions[0]).toMatchObject({ late: true, title: { ar: 'طلب إجازة · Annual leave' } });
  });
});

describe('alerts that need nobody to open a page', () => {
  const accounts = [{ username: 'hr.head', name: 'Head', role: 'Manager', dept: 'HR', status: 'Active' }, { username: 'zz.asker', name: 'Zed Asker', role: 'Employee', dept: 'Training', status: 'Active', email: 'zed@example.test' }, { username: 'root', name: 'Root', role: 'Super Admin', dept: 'IT', status: 'Active' }] as unknown as Account[];
  it('purchase requests waiting: the line manager, or the department manager', async () => {
    put('purchase_requests', { id: 'PRQ2', item: 'Maps', dept: 'Training', requester: 'Lone Asker', date: '2031-06-02', status: 'Pending Manager Approval' });
    const found = (await collectWaitingItems()).filter(i => i.key.startsWith('purchase:'));
    expect(found.map(i => [i.title, i.holder, i.since]).sort((a, b) => a[2].localeCompare(b[2]))).toEqual([['Purchase request: Ropes', 'zz.boss', '2031-06-01'], ['Purchase request: Maps', 'zz.boss', '2031-06-02']]);
  });
  it('papers that end: the person by paper, HR once for all, and nobody twice for the same stage', () => {
    put('employees', { id: 'EZ1', name: 'Zed Asker', dept: 'Training', status: 'Active', email: 'zed@example.test', nationality: 'Other' });
    put('employees', { id: 'EZ2', name: 'Gone Person', dept: 'Training', status: 'Resigned' });
    db.run('INSERT INTO hr_employee_profiles (empId, data, version) VALUES (?, ?, 1)', ['EZ1', JSON.stringify({ visaNo: 'V1', visaExpiry: '2031-07-10' })]);
    put('employee_documents', { id: 'DOC1', empId: 'EZ1', employeeName: 'Zed Asker', name: 'Driving licence', category: 'Licence', expiryDate: '2031-06-10', status: 'Active' });
    put('employee_documents', { id: 'DOC2', empId: 'EZ2', name: 'Old visa', expiryDate: '2031-06-10', status: 'Active' });
    const alerts = paperAlerts(db, accounts, today);
    expect(alerts.filter(a => a.users.includes('zz.asker')).map(a => a.said.en)).toEqual([expect.stringContaining('Residence visa, 10 Jul 2031'), expect.stringContaining('Driving licence, 10 Jun 2031')]);
    const hr = alerts.filter(a => a.users.includes('hr.head'));
    expect(hr).toHaveLength(1);
    expect(hr[0].users).toEqual(['hr.head']);
    expect(hr[0].said.en).toContain('2 papers');
    expect(hr[0].said.en).toContain('1 already ended');
    expect(paperAlerts(db, accounts, '2031-06-16').map(a => a.dedupeKey)).toEqual(alerts.map(a => a.dedupeKey));
    expect(paperAlerts(db, accounts, '2031-07-04').map(a => a.dedupeKey)).not.toEqual(alerts.map(a => a.dedupeKey));
  });
  it('a ranger who gave no sign: the supervisor, without anybody opening Destinations', () => {
    db.run('DELETE FROM destination_assignments');
    put('destination_assignments', { id: 'SH1', rangerId: 'R1', rangerName: 'Rana', destId: 'D1', destName: 'Wadi One', scheduledDate: today, startTime: '08:00', endTime: '14:00', status: 'On patrol' });
    db.run("UPDATE destination_assignments SET data = ? WHERE id = 'SH1'", [JSON.stringify({ lastSeen: `${today}T05:00:00Z` })]);
    const people = [{ username: 'sup', name: 'Sup', role: 'Supervisor', dept: 'Destination', status: 'Active' }] as unknown as Account[];
    expect(missedAlerts(db, people, Date.parse(`${today}T05:30:00Z`))).toEqual([]);
    expect(missedAlerts(db, people, Date.parse(`${today}T06:00:00Z`))).toEqual([expect.objectContaining({ users: ['sup'], title: 'Missed check-in' })]);
  });
});
