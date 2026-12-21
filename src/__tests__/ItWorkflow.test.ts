import initSqlJs from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { queryById } from '@/lib/db';
import { applyItWorkflow, licenceRenewalReminders } from '@/lib/it-workflow-store';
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
    CREATE TABLE it_licences (id TEXT PRIMARY KEY, name TEXT, renewalDate TEXT, isDeleted INTEGER);
    CREATE TABLE erp_settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE it_notifications (id TEXT PRIMARY KEY, dedupeKey TEXT UNIQUE, title TEXT, message TEXT, recordRef TEXT, recordType TEXT, category TEXT, priority TEXT, read INTEGER, channel TEXT, createdDate TEXT, createdBy TEXT);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, code TEXT, status TEXT, workflowStage TEXT, priority TEXT, budget REAL, approvedBudget REAL, estimatedBudget REAL, spent REAL, actualBudget REAL, completion INTEGER, progress INTEGER, pm TEXT, dept TEXT, category TEXT, client TEXT, riskLevel TEXT, startDate TEXT, endDate TEXT, team TEXT, desc TEXT, objectives TEXT, deliverables TEXT, color TEXT, phase TEXT, createdBy TEXT, createdDate TEXT, lastNote TEXT, isDeleted INTEGER);
    CREATE TABLE it_settings (id TEXT PRIMARY KEY, key TEXT UNIQUE, value TEXT, updatedBy TEXT, updatedDate TEXT);
    CREATE TABLE it_change_requests (id TEXT PRIMARY KEY, status TEXT, type TEXT, createdBy TEXT, plannedStart TEXT, plannedEnd TEXT, systems TEXT, approvedBy TEXT, approvedDate TEXT, updatedDate TEXT, review TEXT);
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

  it('blocks scheduling inside a blackout unless the change is an emergency', () => {
    db.run(`INSERT INTO it_settings (id, key, value) VALUES ('s1', 'changeBlackouts', '[{"id":"b1","from":"2026-12-19","to":"2026-12-21","reason":"Winter Camp"}]')`);
    db.run(`INSERT INTO it_change_requests (id, status, type, createdBy, systems) VALUES ('c3','Pending Approval','Normal Change','tech','Backups'), ('c4','Pending Approval','Emergency Change','tech','CCTV')`);
    const approve = (id: string, start: string, end: string) => applyItWorkflow(db, manager, { kind: 'change', id, expected: 'Pending Approval', action: 'Scheduled', window: { start, end } });
    expect(() => approve('c3', '2026-12-20T20:00', '2026-12-20T22:00')).toThrow(/blackout/i);
    expect(() => approve('c3', '2026-12-21T23:00', '2026-12-22T01:00')).toThrow(/blackout/i);
    approve('c3', '2026-12-22T20:00', '2026-12-22T22:00');
    approve('c4', '2026-12-20T20:00', '2026-12-20T21:00');
    expect(queryById(db, 'it_change_requests', 'c4')?.status).toBe('Scheduled');
  });

  it('adds one licence renewal reminder per licence and renewal date', () => {
    db.run(`INSERT INTO it_licences (id, name, renewalDate) VALUES ('l1','Adobe','2027-01-10'), ('l2','Zoom','2026-12-01'), ('l3','Office','2027-06-01')`);
    const now = new Date('2026-12-21T08:00:00Z');
    const first = licenceRenewalReminders(db, now);
    expect(first.map(n => n.recordRef).sort()).toEqual(['l1', 'l2']);
    expect(first.find(n => n.recordRef === 'l2')).toMatchObject({ priority: 'High' });
    expect(licenceRenewalReminders(db, now)).toHaveLength(0);
    expect(licenceRenewalReminders(db, new Date('2026-12-22T08:00:00Z'))).toHaveLength(0);
  });

  it('lets IT run its own projects but leaves governed ones to Projects', () => {
    const made = applyItWorkflow(db, tech, { kind: 'project', action: 'Create IT project', fields: { name: 'Wi-Fi upgrade', pm: 'Technician', endDate: '2027-02-28', budget: '185000', progress: '10' } });
    const id = String(made.record.id);
    expect(made.record).toMatchObject({ code: 'ITP-001', dept: 'IT', status: 'Planning', progress: 10, budget: 185000, approvedBudget: 0 });
    expect(() => applyItWorkflow(db, tech, { kind: 'project', id, expected: 'Planning', action: 'Set status', fields: { status: 'Planning' } })).toThrow(/already/);
    expect(() => applyItWorkflow(db, manager, { kind: 'project', action: 'Create IT project', fields: { name: 'Again', code: 'ITP-001' } })).toThrow(/code/i);
    expect(() => applyItWorkflow(db, { username: 'fin', role: 'Employee', dept: 'Finance' }, { kind: 'project', id, action: 'Update progress', fields: { progress: 50 } })).toThrow(/IT access/i);
    expect(() => applyItWorkflow(db, tech, { kind: 'project', id, action: 'Update progress', fields: { progress: 140 } })).toThrow(/0 to 100/);
    applyItWorkflow(db, tech, { kind: 'project', id, action: 'Update progress', fields: { progress: 55, note: 'Two sites done' } });
    applyItWorkflow(db, tech, { kind: 'project', id, expected: 'Planning', action: 'Set status', fields: { status: 'In Progress' } });
    expect(queryById(db, 'projects', id)).toMatchObject({ progress: 55, status: 'In Progress', lastNote: 'Two sites done' });
    db.run(`INSERT INTO projects (id, name, code, status, workflowStage, dept) VALUES ('p9','Big','PRJ-9','Draft','draft','IT'), ('p8','Other','PRJ-8','Planning',NULL,'Finance')`);
    expect(() => applyItWorkflow(db, tech, { kind: 'project', id: 'p9', expected: 'Draft', action: 'Set status', fields: { status: 'In Progress' } })).toThrow(/Projects approval/i);
    expect(() => applyItWorkflow(db, tech, { kind: 'project', id: 'p9', action: 'Set risk', fields: { riskLevel: 'High' } })).toThrow(/Projects approval/i);
    db.run(`INSERT INTO erp_settings (key, value) VALUES ('projectApprovalThreshold', '200000')`);
    expect(() => applyItWorkflow(db, tech, { kind: 'project', action: 'Create IT project', fields: { name: 'Data centre move', budget: '900000' } })).toThrow(/approval limit/);
    expect(applyItWorkflow(db, tech, { kind: 'project', action: 'Create IT project', fields: { name: 'Printer swap', budget: '20000' } }).record).toMatchObject({ code: 'ITP-002' });
    expect(() => applyItWorkflow(db, tech, { kind: 'project', id: 'p8', action: 'Update progress', fields: { progress: 5 } })).toThrow(/not found/i);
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

