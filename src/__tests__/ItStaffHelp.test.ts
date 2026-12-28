import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-help-'));
  return { username: 'mona' };
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, name: state.username, role: 'Employee', dept: 'Services' } });
  return { authenticate, authenticateCsrf: authenticate };
});

import { GET, POST } from '@/app/api/it/guides/route';
import { departmentApiDenial } from '@/lib/access-policy';
import { getDb, queryAll } from '@/lib/db';
import { staffGuides, staffServices } from '@/lib/it-staff-help';

/* What every employee sees of IT: the services with their state, and the guides written for everybody. */
const now = '2031-06-16T06:00:00.000Z';
let db: Database;
const app = (id: string, name: string, more: object = {}) => put('it_applications', { id, name, serviceStatus: 'Live', environment: 'Production', technicalOwner: 'Secret Owner', supplier: 'Secret Supplier', ...more });
const change = (id: string, more: object) => put('it_change_requests', { id, title: 'Secret title', status: 'Scheduled', ...more });
const put = (table: string, row: object) => { const keys = Object.keys(row); db.run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, Object.values(row) as string[]); };
const send = async (body: object, who = 'mona') => { state.username = who; const r = await POST(new NextRequest('http://localhost/api/it/guides', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) })); return { status: r.status, body: await r.json() }; };

beforeEach(async () => {
  db = await getDb();
  for (const table of ['it_applications', 'it_change_requests', 'it_kb_articles', 'admin_audit_logs']) db.run(`DELETE FROM ${table}`);
  put('it_kb_articles', { id: 'K1', title: 'The printer does not print', category: 'Printer', body: 'Turn it off and on', status: 'Approved', audience: 'Everyone', helpful: 3, notHelpful: 1, updatedDate: '2031-06-01' });
  put('it_kb_articles', { id: 'K2', title: 'Server room', body: 'secret', status: 'Approved', audience: 'IT staff' });
  put('it_kb_articles', { id: 'K3', title: 'Not ready', body: 'x', status: 'Draft', audience: 'Everyone' });
  put('it_kb_articles', { id: 'K4', title: 'Too old', body: 'x', status: 'Approved', audience: 'Everyone', reviewDate: '2020-01-01' });
});

describe('is it working now', () => {
  it('shows the worst first, with the note of IT only while something is wrong', () => {
    app('1', 'ERP', { statusNote: 'Fixed' }); app('2', 'Email', { serviceStatus: 'Down', statusNote: 'IT is on it', statusAt: '2031-06-16 05:10' }); app('3', 'Internet', { serviceStatus: 'Degraded' });
    app('4', 'Old one', { serviceStatus: 'Retired' }); app('5', 'Test ERP', { environment: 'Test' }); app('6', 'New one', { serviceStatus: 'Planned' });
    expect(staffServices(db, now)).toEqual([
      { id: '2', name: 'Email', state: 'Down', note: 'IT is on it', since: '2031-06-16T05:10:00.000Z' }, { id: '3', name: 'Internet', state: 'Slow', note: '', since: '' }, { id: '1', name: 'ERP', state: 'Working', note: '', since: '' },
    ]);
  });
  it('tells the time of approved work on a service in the next 14 days, and nothing else about it', () => {
    app('1', 'Shared folders'); app('2', 'ERP');
    change('a', { systems: 'Shared folders', plannedStart: '2031-06-20T18:00', plannedEnd: '2031-06-20T20:00' });
    change('b', { systems: 'ERP', plannedStart: '2031-06-20T18:00', plannedEnd: '2031-06-20T20:00', status: 'Pending Approval' });
    change('c', { systems: 'ERP', plannedStart: '2031-07-20T18:00', plannedEnd: '2031-07-20T20:00' });
    const list = staffServices(db, now);
    expect(list.map(row => [row.name, row.state, row.from, row.to])).toEqual([['Shared folders', 'Planned', '2031-06-20T18:00', '2031-06-20T20:00'], ['ERP', 'Working', undefined, undefined]]);
    expect(JSON.stringify(list)).not.toContain('Secret');
  });
});

describe('guides', () => {
  it('gives only published guides for everybody, without the names of the voters', async () => {
    db.run("UPDATE it_kb_articles SET voters = ? WHERE id = 'K1'", [JSON.stringify(['mona', 'fay'])]);
    const list = staffGuides(db, 'mona', '2031-06-16');
    expect(list).toMatchObject([{ id: 'K1', title: 'The printer does not print', yes: 3, votes: 4, voted: true }]);
    expect(JSON.stringify(list)).not.toContain('fay');
    state.username = 'mona';
    expect((await (await GET(new NextRequest('http://localhost/api/it/guides'))).json()).guides).toHaveLength(1);
  });
  it('takes one answer from each person and counts who opened it', async () => {
    expect((await send({ action: 'open', id: 'K1' })).status).toBe(200);
    expect((await send({ action: 'vote', id: 'K1', solved: true })).status).toBe(200);
    expect((await send({ action: 'vote', id: 'K1', solved: false })).status).toBe(409);
    expect((await send({ action: 'vote', id: 'K1', solved: false }, 'fay')).status).toBe(200);
    const row = queryAll(db, 'it_kb_articles').find(item => item.id === 'K1')!;
    expect([row.helpful, row.notHelpful, row.views, JSON.parse(String(row.voters)), JSON.parse(String(row.viewLog)).length]).toEqual([4, 2, 1, ['mona', 'fay'], 1]);
    expect(queryAll(db, 'admin_audit_logs')).toHaveLength(3);
  });
  it('says no to a guide that is not for everybody and to an unknown action', async () => {
    for (const id of ['K2', 'K3', 'K4', 'nope']) expect((await send({ action: 'vote', id, solved: true })).status, id).toBe(404);
    expect((await send({ action: 'delete', id: 'K1' })).status).toBe(400);
  });
  it('is open to every department, the rest of IT is not', () => {
    const person = { username: 'mona', role: 'Employee', dept: 'Services' };
    expect(departmentApiDenial(person, '/api/it/guides')).toBeNull();
    expect(departmentApiDenial(person, '/api/it')).toBeTruthy();
  });
});
