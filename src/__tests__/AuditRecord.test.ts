import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/data/route';
import { getDb, queryById } from '@/lib/db';
import { tableAccessDenial } from '@/lib/table-access';

const me = vi.hoisted(() => ({ username: 'it.one', user: { name: 'It One', role: 'Employee', dept: 'IT' } }));
vi.mock('@/lib/auth', () => { const authenticate = async () => me; return { authenticate, authenticateCsrf: authenticate }; });
const send = async (table: string, data: unknown) => (await POST(new NextRequest('http://localhost/api/data', { method: 'POST', body: JSON.stringify({ table, data }) }))).status;
const person = (role: string, dept: string) => ({ username: 'x', role, dept });

describe('the audit record', () => {
  beforeAll(async () => { await getDb(); });
  it('is never changed or deleted through the data bridge, not even by an administrator', () => {
    for (const table of ['audit_logs', 'event_audit_log', 'destination_audit_log', 'training_audit_log', 'asset_audit_log']) for (const who of [person('Super Admin', 'IT'), person('Manager', 'Management'), person('Employee', 'Services')]) {
      expect(tableAccessDenial(who, table, 'write'), `${table} write`).toMatch(/audit record|access/i);
      expect(tableAccessDenial(who, table, 'delete'), `${table} delete`).toMatch(/audit record|access/i);
    }
    expect(tableAccessDenial(person('Super Admin', 'IT'), 'it_audit_log', 'delete')).toBeTruthy();
    expect(tableAccessDenial(person('Super Admin', 'IT'), 'audit_logs', 'read')).toBeNull();
  });
  it('takes a new IT line with the real person and time, and never overwrites one', async () => {
    const id = 'ITAUD-T1';
    expect(await send('it_audit_log', { id, action: 'Edit', entity: 'asset', entityId: 'A1', user: 'Somebody Else', date: '2001-01-01 00:00' })).toBe(200);
    const saved = queryById(await getDb(), 'it_audit_log', id)!;
    expect(saved).toMatchObject({ user: 'It One', action: 'Edit' });
    expect(String(saved.date)).not.toContain('2001');
    expect(await send('it_audit_log', { id, action: 'Nothing happened' })).toBe(409);
    expect(queryById(await getDb(), 'it_audit_log', id)!.action).toBe('Edit');
  });
  it('and the registers of Administration belong to Administration', () => {
    for (const table of ['admin_action_items', 'admin_record_classes']) {
      expect(tableAccessDenial(person('Employee', 'Services'), table, 'write')).toMatch(/another department/);
      expect(tableAccessDenial(person('Employee', 'Services'), table, 'read')).toMatch(/another department/);
      expect(tableAccessDenial(person('Employee', 'Administration'), table, 'write')).toBeNull();
    }
    for (const action of ['read', 'write', 'delete'] as const) expect(tableAccessDenial(person('Employee', 'Services'), 'attachments', action)).toBeTruthy();
  });
});
