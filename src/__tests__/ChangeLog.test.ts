import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';

const state = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));

import { upsert, remove } from '@/lib/db';
import { beginChangeContext, listChanges, markOnBehalfOf, resetChangeLogCache } from '@/lib/change-log';
import { saveRequest } from '@/app/api/sync/store';

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.db.run(`CREATE TABLE leave_requests (id TEXT PRIMARY KEY, status TEXT, days INTEGER, notes TEXT, paid INTEGER, password TEXT, attachment TEXT, meta TEXT)`);
  state.db.run(`CREATE TABLE requests (id TEXT PRIMARY KEY, data TEXT)`);
  resetChangeLogCache();
});

const changes = () => listChanges(state.db!, {});

describe('field-level change history (B4b)', () => {
  it('records nothing outside a signed-in request', () => {
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Pending' });
    expect(changes()).toHaveLength(0);
  });

  it('records a creation, then only the fields that really changed', () => {
    const who = beginChangeContext(); who.user = 'halima';
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Pending', days: 3, paid: true, meta: { a: 1 } });
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Approved', days: 3, paid: true, meta: { a: 1 } });
    const rows = changes();
    expect(rows.map(r => [r.op, r.field, r.oldValue, r.newValue])).toEqual([
      ['update', 'status', 'Pending', 'Approved'],
      ['create', null, null, null],
    ]);
    expect(rows[0]).toMatchObject({ actor: 'halima', entity: 'leave_requests', recordId: 'L1', onBehalfOf: null });
  });

  it('hides secret values and does not copy files', () => {
    const who = beginChangeContext(); who.user = 'admin';
    upsert(state.db!, 'leave_requests', { id: 'L1', password: 'a', attachment: null });
    upsert(state.db!, 'leave_requests', { id: 'L1', password: 'b', attachment: 'data:application/pdf;base64,AAAA' });
    const byField = Object.fromEntries(changes().filter(r => r.field).map(r => [r.field, [r.oldValue, r.newValue]]));
    expect(byField.password).toEqual(['[hidden]', '[hidden]']);
    expect(byField.attachment).toEqual([null, '[file or long content]']);
  });

  it('records who covered for whom', () => {
    const who = beginChangeContext(); who.user = 'ramy';
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Pending' });
    markOnBehalfOf('halima');
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Approved' });
    expect(changes()[0]).toMatchObject({ actor: 'ramy', onBehalfOf: 'halima', field: 'status' });
  });

  it('records a deletion with what the record held', () => {
    const who = beginChangeContext(); who.user = 'admin';
    upsert(state.db!, 'leave_requests', { id: 'L1', status: 'Pending', password: 'x' });
    remove(state.db!, 'leave_requests', 'L1');
    const del = changes()[0];
    expect(del.op).toBe('delete');
    expect(del.oldValue).toContain('Pending');
    expect(del.oldValue).not.toContain('password');
  });

  it('records request fields but not the history and comment trail', async () => {
    const who = beginChangeContext(); who.user = 'asma';
    await saveRequest('REQ-1', { id: 'REQ-1', status: 'Pending Department Approval', history: [] });
    await saveRequest('REQ-1', { status: 'In Progress', deptHeadApproval: 'Approved', history: [{ action: 'x' }] });
    const fields = changes().filter(r => r.op === 'update').map(r => r.field).sort();
    expect(fields).toEqual(['deptHeadApproval', 'status']);
  });
});
