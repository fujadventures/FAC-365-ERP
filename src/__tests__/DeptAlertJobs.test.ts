import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-alertjobs-'));
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = { tech: { name: 'Ivy One', role: 'Employee', dept: 'IT' }, asker: { name: 'Max One', role: 'Employee', dept: 'Marketing' }, fin: { name: 'Fay Head', role: 'Manager', dept: 'Finance' } };
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => { const authenticate = async () => ({ username: 'tech', user: { username: 'tech', ...PEOPLE.tech } }); return { authenticate, authenticateCsrf: authenticate }; });
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { PATCH } from '@/app/api/it/route';
import { getDb, upsert } from '@/lib/db';
import { runDeptDaily, runDeptWatch } from '@/lib/dept-alert-jobs';
import { listNotifications } from '@/lib/notification-store';

let db: Database;
const bell = async (user: string) => (await listNotifications(user, false)).map(row => String(row.message));
beforeAll(async () => {
  db = await getDb();
  upsert(db, 'supplier_invoices', { id: 'B', invoiceNo: 'S-9', date: '2031-05-01', dueDate: '2031-06-10', status: 'Approved', totalAmount: 100, paidAmount: 0 });
  upsert(db, 'tickets', { id: 'T', title: 'Printer', priority: 'High', status: 'Assigned', assignee: 'Ivy One', requester: 'Max One', createdBy: 'asker', createdDate: '2031-06-01', resolutionDue: '2031-06-16 07:00' });
});

describe('the clock of the department alerts', () => {
  it('waits for a working day and for the morning, and tells once', async () => {
    expect(await runDeptDaily('2031-06-15', 9)).toBe(0); // a Sunday
    expect(await runDeptDaily('2031-06-16', 5)).toBe(0);
    expect(await runDeptDaily('2031-06-16', 9)).toBe(1);
    expect(await runDeptDaily('2031-06-16', 10)).toBe(0);
    expect(await runDeptDaily('2031-06-17', 9)).toBe(0);
    expect(await bell('fin')).toEqual(['Financial Resources: 1 thing to look at, 1 late: Supplier bill past its day: S-9, 10 Jun.']);
  });
  it('looks at tickets at any hour', async () => {
    const at = new Date('2031-06-16T18:00:00Z');
    expect(await runDeptWatch(at)).toBe(1);
    expect(await runDeptWatch(at)).toBe(0);
  });
});
describe('a ticket that moves', () => {
  it('tells the person who asked, once, and changes nothing when the step is refused', async () => {
    const send = (fields: object, expected: string) => PATCH(new NextRequest('http://erp.test/api/it', { method: 'PATCH', body: JSON.stringify({ kind: 'ticket', id: 'T', expected, action: 'Update ticket', fields }) }));
    expect((await send({ status: 'Resolved' }, 'Assigned')).status).not.toBe(200);
    expect(await bell('asker')).toEqual([]);
    expect((await send({ status: 'In Progress' }, 'Assigned')).status).toBe(200);
    expect(await bell('asker')).toEqual(['IT is working on your ticket: T Printer, the work has started.']);
    expect((await send({ notes: 'looked' }, 'In Progress')).status).toBe(200);
    expect(await bell('asker')).toHaveLength(1);
  });
});
