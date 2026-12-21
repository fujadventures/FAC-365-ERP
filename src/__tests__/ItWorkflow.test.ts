import initSqlJs from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { queryById } from '@/lib/db';
import { applyItWorkflow } from '@/lib/it-workflow-store';
import { tableAccessDenial } from '@/lib/table-access';

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']>;
const manager = { username: 'manager', name: 'Manager', role: 'Manager', dept: 'Management' };
const tech = { username: 'tech', name: 'Technician', role: 'Employee', dept: 'IT' };
const request = (expected: string, action: string, extra = {}) => ({ kind: 'request', id: 'r1', expected, action, ...extra });

beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => {
  db?.close();
  db = new SQL.Database();
  db.run(`
    CREATE TABLE it_requests (id TEXT PRIMARY KEY, requestNo TEXT, status TEXT, type TEXT, dept TEXT, requester TEXT, createdBy TEXT, managerApproval TEXT, managerBy TEXT, managerDate TEXT, itApproval TEXT, itBy TEXT, fulfilmentRef TEXT, fulfilmentType TEXT, updatedDate TEXT);
    CREATE TABLE tickets (id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT, rootCause TEXT, resolutionNotes TEXT, resolvedDate TEXT, updatedDate TEXT);
    CREATE TABLE it_sla_events (id TEXT PRIMARY KEY, ticketId TEXT, event TEXT, date TEXT, details TEXT);
    CREATE TABLE it_audit_log (id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT);
    CREATE TABLE it_notifications (id TEXT PRIMARY KEY, title TEXT, message TEXT, recordRef TEXT, recordType TEXT, category TEXT, priority TEXT, read INTEGER, channel TEXT, createdDate TEXT, createdBy TEXT);
    CREATE TABLE it_change_requests (id TEXT PRIMARY KEY, status TEXT, createdBy TEXT, plannedStart TEXT, plannedEnd TEXT, systems TEXT, approvedBy TEXT, approvedDate TEXT, updatedDate TEXT, review TEXT);
    CREATE TABLE assets (id TEXT PRIMARY KEY, name TEXT, dept TEXT, cat TEXT, manufacturer TEXT, model TEXT, serialNo TEXT, warrantyEnd TEXT, nextMaint TEXT, patchStatus TEXT, patchedDate TEXT, lastSeen TEXT, assignedTo TEXT);
    CREATE TABLE asset_history (id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, action TEXT, user TEXT, date TEXT, details TEXT);
    INSERT INTO it_requests (id, requestNo, status, type, requester, createdBy, dept) VALUES ('r1','REQ-01','Submitted','Laptop','Requester','requester','IT');
    INSERT INTO assets (id, name, dept, serialNo, assignedTo) VALUES ('a1','Laptop','IT','old','Employee'), ('a2','Printer','Finance','other','Finance'), ('a3','Workstation','Finance','before','Finance');
    UPDATE assets SET cat = 'IT Equipment' WHERE id = 'a3';
    INSERT INTO it_change_requests (id, status, createdBy, plannedStart, plannedEnd, systems) VALUES
      ('c1','Submitted','tech','2026-11-12T09:00','2026-11-12T10:00','ERP'),
      ('c2','Scheduled','manager','2026-11-12T09:30','2026-11-12T11:00','ERP');
  `);
});

describe('IT workflow', () => {
  it('requires approvals, creates one ticket, and confirms fulfilment after resolution', () => {
    expect(() => applyItWorkflow(db, tech, request('Submitted', 'Create fulfilment ticket'))).toThrow();
    applyItWorkflow(db, tech, request('Submitted', 'Start review'));
    applyItWorkflow(db, tech, request('Under Review', 'Send for approval'));
    expect(() => applyItWorkflow(db, tech, request('Pending Approval', 'IT approval'))).toThrow();
    applyItWorkflow(db, manager, request('Pending Approval', 'Manager approval'));
    expect(() => applyItWorkflow(db, manager, request('Pending Approval', 'IT approval'))).toThrow();
    applyItWorkflow(db, tech, request('Pending Approval', 'IT approval'));
    const handoff = request('Approved', 'Create fulfilment ticket', { assignee: tech.name });
    const result = applyItWorkflow(db, tech, handoff);
    const id = String(result.linked?.id);
    expect(() => applyItWorkflow(db, tech, handoff)).toThrow();
    expect(db.exec('SELECT COUNT(*) FROM tickets')[0].values[0][0]).toBe(1);
    expect(() => applyItWorkflow(db, tech, request('Assigned', 'Confirm fulfilment'))).toThrow();
    applyItWorkflow(db, tech, { kind: 'ticket', id, expected: 'Assigned', action: 'Update ticket', fields: { status: 'In Progress' } });
    expect(queryById(db, 'it_requests', 'r1')?.status).toBe('In Progress');
    expect(() => applyItWorkflow(db, tech, { kind: 'ticket', id, expected: 'In Progress', action: 'Update ticket', fields: { status: 'Resolved' } })).toThrow();
    applyItWorkflow(db, tech, { kind: 'ticket', id, expected: 'In Progress', action: 'Update ticket', fields: { status: 'Resolved', rootCause: 'Faulty hardware', resolutionNotes: 'Replaced' } });
    applyItWorkflow(db, tech, request('In Progress', 'Confirm fulfilment'));
    applyItWorkflow(db, tech, request('Fulfilled', 'Close request'));
    expect(queryById(db, 'it_requests', 'r1')?.status).toBe('Closed');
  });

  it('rejects self-approval and conflicting windows and requires a validation result', () => {
    const action = (expected: string, next: string, extra = {}) => ({ kind: 'change', id: 'c1', expected, action: next, ...extra });
    expect(() => applyItWorkflow(db, manager, action('Submitted', 'Scheduled'))).toThrow();
    applyItWorkflow(db, tech, action('Submitted', 'Risk Review'));
    applyItWorkflow(db, tech, action('Risk Review', 'Pending Approval'));
    expect(() => applyItWorkflow(db, tech, action('Pending Approval', 'Scheduled'))).toThrow(/another/i);
    expect(() => applyItWorkflow(db, manager, action('Pending Approval', 'Scheduled'))).toThrow(/overlaps/i);
    applyItWorkflow(db, manager, action('Pending Approval', 'Scheduled', { window: { start: '2026-11-12T11:00', end: '2026-11-12T12:00' } }));
    applyItWorkflow(db, tech, action('Scheduled', 'Implementation'));
    applyItWorkflow(db, tech, action('Implementation', 'Validation'));
    expect(() => applyItWorkflow(db, tech, action('Validation', 'Completed'))).toThrow(/result/i);
    applyItWorkflow(db, tech, action('Validation', 'Completed', { review: 'Verified' }));
    expect(queryById(db, 'it_change_requests', 'c1')).toMatchObject({ status: 'Completed', review: 'Verified' });
  });

  it('limits asset edits to technical fields on IT records and rejects stale writes', () => {
    const update = { kind: 'asset', id: 'a1', action: 'Update IT details', fields: { serialNo: 'new', assignedTo: 'Other' }, previous: { serialNo: 'old' } };
    applyItWorkflow(db, tech, update);
    expect(queryById(db, 'assets', 'a1')).toMatchObject({ serialNo: 'new', assignedTo: 'Employee' });
    expect(() => applyItWorkflow(db, tech, update)).toThrow(/changed/i);
    expect(() => applyItWorkflow(db, tech, { ...update, id: 'a2' })).toThrow(/not found/i);
    applyItWorkflow(db, tech, { ...update, id: 'a3', previous: { serialNo: 'before' } });
    expect(queryById(db, 'assets', 'a3')).toMatchObject({ serialNo: 'new', dept: 'Finance', assignedTo: 'Finance' });
    expect(db.exec('SELECT COUNT(*) FROM asset_history')[0].values[0][0]).toBe(2);
    expect(tableAccessDenial(tech, 'assets', 'write')).toBeTruthy();
    expect(tableAccessDenial({ username: 'finance', role: 'Manager', dept: 'Finance' }, 'it_requests', 'read')).toBeTruthy();
  });

  it('records a device check only with a listed patch state and a real date', () => {
    const check = (fields: Record<string, string>) => ({ kind: 'asset', id: 'a1', action: 'Update IT details', fields, previous: {} });
    expect(() => applyItWorkflow(db, tech, check({ patchStatus: 'Mostly fine' }))).toThrow(/patch state/i);
    expect(() => applyItWorkflow(db, tech, check({ lastSeen: '21/12/2026' }))).toThrow();
    applyItWorkflow(db, tech, check({ patchStatus: 'Updates waiting', lastSeen: '2026-12-21' }));
    expect(queryById(db, 'assets', 'a1')).toMatchObject({ patchStatus: 'Updates waiting', lastSeen: '2026-12-21' });
  });
});

