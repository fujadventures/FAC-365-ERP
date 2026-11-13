import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/*
 * Event money has one home: the Event Finance flow (allocation, LPO, advance,
 * invoice, settlement). event_budgets and event_expenses are the registers the
 * Events screens used to keep beside it, which is how an event ended up with
 * two different financial summaries. They stay readable as history and are
 * closed to writes and deletes.
 */

const mock = vi.hoisted(() => ({
  actor: null as null | { username: string; role: string; dept: string; name: string; email: string },
  data: {} as Record<string, Record<string, unknown>[]>,
}));

vi.mock('@/lib/auth', () => {
  const auth = async () => ({ user: mock.actor, username: mock.actor?.username });
  return { authenticate: auth, authenticateCsrf: auth };
});
vi.mock('@/lib/db', () => ({
  getDb: async () => ({}),
  queryAll: (_db: unknown, table: string) => mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) => (mock.data[table] || []).find(r => String(r.id) === id) || null,
  upsert: () => true,
  saveDb: () => {},
  remove: () => true,
  tableColumns: () => [],
}));
vi.mock('@/app/api/sync/store', () => ({
  getAll: async (table: string) => mock.data[table] || [],
  createOrUpdate: async () => true,
  deleteById: async () => true,
  bumpDataStamp: () => {},
}));
vi.mock('@/lib/event-finance', () => ({ eventBudgetHold: () => 0 }));

import { DELETE, GET, POST } from '@/app/api/data/route';

const post = (table: string, data: unknown) => {
  const req = new NextRequest('http://localhost/api/data', { method: 'POST', headers: { 'content-type': 'application/json' } });
  Object.defineProperty(req, 'json', { value: async () => ({ table, data }) });
  return POST(req as never);
};
const del = (table: string, id: string) =>
  DELETE(new NextRequest(`http://localhost/api/data?table=${table}&id=${id}`, { method: 'DELETE' }) as never);

beforeEach(() => {
  mock.data = { events: [{ id: 'EV-1', title: 'Adventure Connect', approvalStatus: 'Approved', status: 'Planning' }] };
  mock.actor = { username: 'a.alkeilani', role: 'Manager', dept: 'Events', name: 'Abdulbaset Keilani', email: 'a@fac.ae' };
});

describe('event history registers', () => {
  it.each(['event_budgets', 'event_expenses'])('%s refuses a new line', async (table) => {
    const res = await post(table, { id: 'BUD-9', eventId: 'EV-1', planned: 5000 });
    expect(res.status).toBe(409);
    expect(String((await res.json()).error)).toContain('Event Finance');
  });

  it.each(['event_budgets', 'event_expenses'])('%s refuses a delete', async (table) => {
    const res = await del(table, 'BUD-9');
    expect(res.status).toBe(409);
  });

  it('still reads them, so old events keep their record', async () => {
    mock.data.event_expenses = [{ id: 'EXP-1', eventId: 'EV-1', amount: 100 }];
    const res = await GET(new NextRequest('http://localhost/api/data?table=event_expenses') as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(1);
  });
});
