import initSqlJs from 'sql.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryById } from '@/lib/db';
import { applyItWorkflow } from '@/lib/it-workflow-store';

/* Service desk v2 rules on the IT workflow (Dec 2026): requester rating,
   SLA pause, priority change, ticket → problem link, starter/leaver checklist. */

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']>;
const tech = { username: 'tech', name: 'Technician', role: 'Employee', dept: 'IT' };
const requester = { username: 'sara', name: 'Sara', role: 'Employee', dept: 'Finance' };
const other = { username: 'omar', name: 'Omar', role: 'Employee', dept: 'Finance' };
const ticket = (expected: string, fields: Record<string, unknown>, action = 'Update ticket') => ({ kind: 'ticket', id: 't1', expected, action, fields });

beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => {
  db?.close();
  db = new SQL.Database();
  db.run(`
    CREATE TABLE tickets (id TEXT PRIMARY KEY, title TEXT, status TEXT, priority TEXT, assignee TEXT, requester TEXT, createdBy TEXT,
      rootCause TEXT, resolutionNotes TEXT, resolvedDate TEXT, updatedDate TEXT, firstResponded TEXT, problemRef TEXT,
      dueDate TEXT, responseDue TEXT, resolutionDue TEXT, rating INTEGER, ratingComment TEXT, ratedAt TEXT,
      majorIncident INTEGER, pausedAt TEXT, pausedMinutes INTEGER, closedDate TEXT);
    CREATE TABLE it_requests (id TEXT PRIMARY KEY, requestNo TEXT, status TEXT, type TEXT, dept TEXT, requester TEXT, createdBy TEXT,
      managerApproval TEXT, managerBy TEXT, managerDate TEXT, itApproval TEXT, itBy TEXT, fulfilmentRef TEXT, fulfilmentType TEXT,
      updatedDate TEXT, checklist TEXT, forEmployee TEXT);
    CREATE TABLE it_problems (id TEXT PRIMARY KEY, problemNo TEXT, title TEXT, status TEXT);
    CREATE TABLE it_sla_policies (id TEXT PRIMARY KEY, name TEXT, priority TEXT, responseHours REAL, resolutionHours REAL, businessHoursOnly INTEGER, warningPct REAL, active INTEGER);
    CREATE TABLE it_sla_events (id TEXT PRIMARY KEY, ticketId TEXT, event TEXT, date TEXT, details TEXT);
    CREATE TABLE it_audit_log (id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT);
    CREATE TABLE it_notifications (id TEXT PRIMARY KEY, title TEXT, message TEXT, recordRef TEXT, recordType TEXT, category TEXT, priority TEXT, read INTEGER, channel TEXT, createdDate TEXT, createdBy TEXT);
    INSERT INTO tickets (id, title, status, priority, assignee, requester, createdBy, resolutionDue, dueDate)
      VALUES ('t1','Email will not open','In Progress','Medium','Technician','Sara','sara','2026-12-22 10:00','2026-12-22 10:00');
    INSERT INTO it_problems (id, problemNo, title, status) VALUES ('p1','PRB-0001','Passwords expire','Investigating');
    INSERT INTO it_sla_policies VALUES ('s-crit','Critical','Critical',0.5,4,0,75,1);
    INSERT INTO it_requests (id, requestNo, status, type, requester, createdBy, dept) VALUES ('r1','REQ-0001','Assigned','New starter','Sara','sara','Finance');
  `);
});
afterEach(() => { vi.useRealTimers(); });

describe('Service desk workflow', () => {
  it('pauses the SLA while waiting on the user and moves the due time on by the wait', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T08:00:00Z'));
    applyItWorkflow(db, tech, ticket('In Progress', { status: 'Pending User' }));
    expect(queryById(db, 'tickets', 't1')?.pausedAt).toBeTruthy();
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
    applyItWorkflow(db, tech, ticket('Pending User', { status: 'In Progress' }));
    const row = queryById(db, 'tickets', 't1');
    expect(row?.resolutionDue).toBe('2026-12-22 12:00');
    expect(Number(row?.pausedMinutes)).toBe(120);
    expect(row?.pausedAt).toBeFalsy();
  });

  it('restarts the resolution time on a new priority and rejects unknown ones', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T08:00:00Z'));
    expect(() => applyItWorkflow(db, tech, ticket('In Progress', { priority: 'Urgent' }))).toThrow();
    applyItWorkflow(db, tech, ticket('In Progress', { priority: 'Critical' }));
    const row = queryById(db, 'tickets', 't1');
    expect(row?.priority).toBe('Critical');
    /* Critical: 4 h, round the clock, kept as UTC wall-clock text. */
    expect(row?.resolutionDue).toBe('2026-12-21 12:00');
    expect(row?.responseDue).toBe('2026-12-21 08:30');
  });

  it('links a ticket only to a problem that exists', () => {
    expect(() => applyItWorkflow(db, tech, ticket('In Progress', { problemRef: 'nope' }))).toThrow();
    applyItWorkflow(db, tech, ticket('In Progress', { problemRef: 'p1' }));
    expect(queryById(db, 'tickets', 't1')?.problemRef).toBe('p1');
  });

  it('lets only the requester rate, once, after the ticket is resolved', () => {
    expect(() => applyItWorkflow(db, requester, ticket('In Progress', { rating: 5 }, 'Rate ticket'))).toThrow();
    applyItWorkflow(db, tech, ticket('In Progress', { status: 'Resolved', rootCause: 'Policy', resolutionNotes: 'Reset' }));
    expect(() => applyItWorkflow(db, other, ticket('Resolved', { rating: 5 }, 'Rate ticket'))).toThrow();
    expect(() => applyItWorkflow(db, tech, ticket('Resolved', { rating: 5 }, 'Rate ticket'))).toThrow();
    expect(() => applyItWorkflow(db, requester, ticket('Resolved', { rating: 9 }, 'Rate ticket'))).toThrow();
    applyItWorkflow(db, requester, ticket('Resolved', { rating: 4, ratingComment: 'Quick' }, 'Rate ticket'));
    expect(Number(queryById(db, 'tickets', 't1')?.rating)).toBe(4);
    expect(() => applyItWorkflow(db, requester, ticket('Resolved', { rating: 5 }, 'Rate ticket'))).toThrow();
    /* A technician cannot set the rating through the general update. */
    applyItWorkflow(db, tech, ticket('Resolved', { rating: 1, notes: 'x' }));
    expect(Number(queryById(db, 'tickets', 't1')?.rating)).toBe(4);
  });

  it('saves the starter checklist for IT staff while the request is being done', () => {
    const body = { kind: 'request', id: 'r1', expected: 'Assigned', action: 'Update checklist', fields: { checklist: [{ step: 'Laptop', done: true }, { step: 'Email', done: false }] } };
    expect(() => applyItWorkflow(db, requester, body)).toThrow();
    applyItWorkflow(db, tech, body);
    const list = JSON.parse(String(queryById(db, 'it_requests', 'r1')?.checklist));
    expect(list[0]).toMatchObject({ step: 'Laptop', done: true, by: 'Technician' });
    expect(list[1]).toMatchObject({ step: 'Email', done: false });
    expect(() => applyItWorkflow(db, tech, { ...body, fields: { checklist: 'bad' } })).toThrow();
  });
});
