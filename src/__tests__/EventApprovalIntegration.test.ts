import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/events/route';

/*
 * The event approval chain. Marketing reviews the event itself; Finance then
 * prepares the budget and the General Manager releases it, both inside Event
 * Finance. Approving here must therefore hand the event on rather than finish
 * it - and must not be doable twice, or by the person who wrote it.
 */

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'marketing', role: 'Manager', dept: 'Marketing' }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  authenticateCsrf: async () => ({
    username: state.username,
    user: { name: state.username, role: state.role, dept: state.dept },
  }),
}));
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

function actor(username: string, role = 'Manager', dept = 'Marketing') {
  Object.assign(state, { username, role, dept });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  actor('marketing');
  state.db = new SQL.Database();
  state.db.run(`
    CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT, createdBy TEXT, eventManager TEXT, owner TEXT, startDate TEXT,
      status TEXT, approvalStatus TEXT, approvalStage TEXT, operationalStatus TEXT, softDeleted INTEGER, updatedDate TEXT);
    INSERT INTO events VALUES ('EV1','Test Event','owner','owner','owner','2026-12-15','Submitted for Approval','Pending Review','','',0,'');
    CREATE TABLE event_requests (id TEXT PRIMARY KEY, status TEXT, decision TEXT, convertedEventId TEXT, title TEXT, requestedBy TEXT, dept TEXT, reviewedBy TEXT, reviewedDate TEXT, comments TEXT);
    CREATE TABLE event_milestones (id TEXT PRIMARY KEY, eventId TEXT, title TEXT, dueDate TEXT, status TEXT, owner TEXT, notes TEXT, createdBy TEXT, createdDate TEXT);
    CREATE TABLE event_approvals (id TEXT PRIMARY KEY, eventId TEXT, eventTitle TEXT, approver TEXT, approverRole TEXT, decision TEXT, comments TEXT, timestamp TEXT, previousStatus TEXT, newStatus TEXT, createdBy TEXT, createdDate TEXT);
    CREATE TABLE event_audit_log (id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT);
    CREATE TABLE event_notifications (id TEXT PRIMARY KEY, dedupeKey TEXT, category TEXT, title TEXT, message TEXT, recordRef TEXT, recordType TEXT, priority TEXT, read INTEGER, channel TEXT, createdDate TEXT, createdBy TEXT, recipient TEXT, recipientRole TEXT);
    CREATE TABLE event_finance_allocations (eventId TEXT PRIMARY KEY, budgetId TEXT, amount INTEGER, status TEXT);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, name TEXT, role TEXT, dept TEXT, status TEXT);
    INSERT INTO erp_users VALUES ('marketing','Marketing Manager','Manager','Marketing','Active');
    INSERT INTO erp_users VALUES ('asma','Asma Ali','Manager','Finance','Active');
    INSERT INTO erp_users VALUES ('owner','Owner','Employee','Events','Active');
  `);
});
afterEach(() => state.db?.close());

function approve(decision = 'Approved', comments = '') {
  return POST(new NextRequest('http://localhost/api/events?action=approve', {
    method: 'POST',
    body: JSON.stringify({ table: 'events', id: 'EV1', decision, comments, patch: { title: 'Ignored', status: 'Completed' } }),
  }));
}

it('hands the event to Finance instead of finishing it', async () => {
  const response = await approve();
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.record).toMatchObject({ approvalStatus: 'Pending Review', approvalStage: 'Finance Review' });
  /* The event stays where it was: not Planning, not title-changed by the
     patch the client sent. */
  const row = state.db!.exec("SELECT status, title FROM events WHERE id = 'EV1'")[0].values[0];
  expect(row).toEqual(['Submitted for Approval', 'Test Event']);
  /* The execution plan belongs to the released budget, not to this yes. */
  expect(state.db!.exec('SELECT COUNT(*) FROM event_milestones')[0].values).toEqual([[0]]);
  expect(state.db!.exec('SELECT COUNT(*) FROM event_approvals')[0].values).toEqual([[1]]);
  const alert = state.db!.exec("SELECT recipient, recipientRole FROM event_notifications")[0].values[0];
  expect(alert).toEqual(['asma', 'Finance Manager']);
});

it('will not approve the same event twice', async () => {
  expect((await approve()).status).toBe(200);
  expect((await approve()).status).toBe(409);
});

it('is Marketing seat, not any manager', async () => {
  actor('halima', 'Manager', 'HR');
  expect((await approve()).status).toBe(403);
  actor('arshed', 'Employee', 'IT');
  expect((await approve()).status).toBe(403);
  actor('admin', 'Super Admin', 'Management');
  expect((await approve()).status).toBe(200);
});

it('the person who wrote the event cannot approve it', async () => {
  actor('owner', 'Manager', 'Marketing');
  expect((await approve()).status).toBe(403);
});

it('a rejection closes the stage and sends the reason back', async () => {
  const response = await approve('Rejected', 'Outside the 2026 calendar');
  expect(response.status).toBe(200);
  expect((await response.json()).record).toMatchObject({ approvalStatus: 'Rejected', status: 'Draft' });
  const row = state.db!.exec('SELECT previousStatus, newStatus, comments FROM event_approvals')[0].values[0];
  expect(row).toEqual(['Pending Review', 'Rejected', 'Outside the 2026 calendar']);
});

/* Taking a submission back before anybody has decided on it. */
function withdraw(username = 'owner', comments = '') {
  actor(username);
  return POST(new NextRequest('http://localhost/api/events?action=withdraw', {
    method: 'POST', body: JSON.stringify({ id: 'EV1', comments }),
  }));
}

it('withdraws a submission that is still awaiting Marketing', async () => {
  state.db!.run("UPDATE events SET approvalStage = 'Marketing Review'");
  expect((await withdraw('someone-else')).status).toBe(403);
  const res = await withdraw('owner', 'Venue not confirmed yet');
  expect(res.status).toBe(200);
  const row = (state.db!.exec("SELECT status, approvalStatus, approvalStage FROM events WHERE id='EV1'")[0].values[0] as string[]);
  expect(row).toEqual(['Draft', 'Not Submitted', '']);
  const audit = state.db!.exec("SELECT details FROM event_audit_log WHERE action = 'events withdrawn'")[0].values[0][0];
  expect(String(audit)).toContain('Venue not confirmed yet');
  const alert = state.db!.exec("SELECT recipient, recipientRole FROM event_notifications WHERE category = 'Approvals' ORDER BY createdDate DESC LIMIT 1")[0].values[0];
  expect(alert).toEqual(['marketing', 'Marketing Manager']);
});

it('will not withdraw an event Marketing has already passed on', async () => {
  expect((await approve()).status).toBe(200);
  const after = await withdraw('owner');
  expect(after.status).toBe(409);
  expect(String((await after.json()).error)).toMatch(/no longer awaiting a submission/i);
});
