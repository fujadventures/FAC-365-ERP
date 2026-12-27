import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';

const state = vi.hoisted(() => ({ db: null as Database | null }));

vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));

import {
  addActivity, addNotification, listActivity, listNotifications, markNotificationsRead,
} from '@/lib/notification-store';

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
});

describe('notification store (database-backed, Dec 2026)', () => {
  it('keeps notifications in the database and returns them to their recipient', async () => {
    await addNotification({ id: 'N1', user: 'asma', message: 'Your request was approved', read: false, requestId: 'REQ-1', date: '2026-12-16T08:00:00Z' }, 'manager');
    await addNotification({ id: 'N2', user: 'omar', message: 'Not for Asma', read: false, date: '2026-12-16T08:01:00Z' }, 'manager');
    const mine = await listNotifications('asma', false);
    expect(mine.map(n => n.id)).toEqual(['N1']);
    expect(mine[0]).toMatchObject({ message: 'Your request was approved', requestId: 'REQ-1', read: false });
  });

  it('gives organisation-level access the whole list, oldest first', async () => {
    await addNotification({ id: 'N1', user: 'asma', message: 'a', date: '2026-12-16T08:00:00Z' });
    await addNotification({ id: 'N2', user: 'omar', message: 'b', date: '2026-12-16T09:00:00Z' });
    expect((await listNotifications('admin', true)).map(n => n.id)).toEqual(['N1', 'N2']);
  });

  it('stores the same id or dedupe key once', async () => {
    const first = await addNotification({ id: 'N1', user: 'asma', message: 'a' });
    const again = await addNotification({ id: 'N1', user: 'asma', message: 'a' });
    await addNotification({ id: 'N2', user: 'asma', message: 'b', dedupeKey: 'lpo-sent-7' });
    await addNotification({ id: 'N3', user: 'asma', message: 'b', dedupeKey: 'lpo-sent-7' });
    expect(first.duplicate).toBe(false);
    expect(again.duplicate).toBe(true);
    // Both are written in the same moment, so their order says nothing here.
    expect((await listNotifications('asma', false)).map(n => n.id).sort()).toEqual(['N1', 'N2']);
  });

  it('marks only the caller’s own notifications as read', async () => {
    await addNotification({ id: 'N1', user: 'asma', message: 'a' });
    await addNotification({ id: 'N2', user: 'omar', message: 'b' });
    expect(await markNotificationsRead('asma', ['N1', 'N2'])).toBe(1);
    expect((await listNotifications('asma', false))[0].read).toBe(true);
    expect((await listNotifications('omar', false))[0].read).toBe(false);
    expect(await markNotificationsRead('omar', 'all')).toBe(1);
    expect((await listNotifications('omar', false))[0].read).toBe(true);
  });

  it('stamps the activity feed with the signed-in actor, not the browser’s claim', async () => {
    await addActivity({ id: 'A1', action: 'Approved request', user: 'someone-else' }, 'asma', '127.0.0.1');
    const rows = await listActivity();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'Approved request', user: 'asma', ip: '127.0.0.1' });
  });
});
