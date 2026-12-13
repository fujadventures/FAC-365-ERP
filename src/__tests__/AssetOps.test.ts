import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import path from 'node:path';
import { ensureAssetWorkflowSchema, queryAll, queryById, upsert } from '@/lib/db';
import {
  approveRequest, approveWorkOrder, completeInspection, createMaintenancePlan,
  createRequest, createWorkOrder, decideDisposal, fileWarrantyClaim, issueAsset,
  kpiSnapshot, markInspectionMissed, printTags, quarantineAsset, recordDisposal,
  requestDisposal, returnAsset, runMaintenanceDue, setAssetStatus,
} from '@/lib/asset-ops';

/*
 * Phase 1 server rules. These run against a fresh in-memory sql.js database so
 * every rule is exercised without touching the live ERP data.
 */

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;
const actor = { username: 'tester', name: 'Assets Manager', role: 'Manager', dept: 'Assets' };

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
});

beforeEach(() => {
  db = new SQL.Database();
  db.run(`CREATE TABLE assets (
    id TEXT PRIMARY KEY, name TEXT, cat TEXT, subcat TEXT, location TEXT, status TEXT,
    condition TEXT, purchaseCost REAL, usageCount INTEGER DEFAULT 0, warrantyEnd TEXT, supplier TEXT,
    custodian TEXT, assetTag TEXT, qrData TEXT, warranty TEXT, nextMaint TEXT, lastMaint TEXT,
    value REAL, dept TEXT, qty INTEGER, unit TEXT, minStock INTEGER, maintInterval INTEGER
  );`);
  db.run(`CREATE TABLE asset_requests (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, assetType TEXT, quantity INTEGER,
    purpose TEXT, requiredDate TEXT, returnDate TEXT, priority TEXT, status TEXT, tripName TEXT,
    managerApproval TEXT, assetAdminApproval TEXT
  );`);
  db.run(`CREATE TABLE work_orders (
    id TEXT PRIMARY KEY, woNo TEXT, assetId TEXT, assetTag TEXT, assetName TEXT, type TEXT,
    priority TEXT, status TEXT, title TEXT, description TEXT, requestedBy TEXT, assignedTo TEXT,
    requestedDate TEXT, dueDate TEXT, estimatedCost REAL, downtimeHours REAL, createdAt TEXT, updatedAt TEXT
  );`);
  db.run(`CREATE TABLE warranties (
    id TEXT PRIMARY KEY, assetId TEXT, provider TEXT, startDate TEXT, endDate TEXT, status TEXT
  );`);
  db.run(`CREATE TABLE asset_history (
    id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, action TEXT, user TEXT, date TEXT, details TEXT
  );`);
  db.run(`CREATE TABLE asset_inspections (
    id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, inspector TEXT, date TEXT, condition TEXT,
    findings TEXT, action TEXT, nextInspection TEXT, status TEXT
  );`);
  db.run(`CREATE TABLE asset_tags (
    id TEXT PRIMARY KEY, assetId TEXT, tagValue TEXT, qrCodeData TEXT, labelFormat TEXT,
    printedAt TEXT, printedBy TEXT, isActive INTEGER
  );`);
  ensureAssetWorkflowSchema(db);
});

function addAsset(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const row = {
    id: 'A1', name: 'Harness H-1', cat: 'Life-safety gear', subcat: '', location: 'Wadi',
    status: 'In service', condition: 'Good', purchaseCost: 1000, usageCount: 0,
    useLimit: 300, isLifeSafety: 1, warrantyEnd: '', supplier: 'Petzl', ...overrides,
  };
  expect(upsert(db, 'assets', row)).toBe(true);
  return row;
}

function addRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const row = {
    id: 'R1', empId: 'E1', empName: 'Priya Nair', dept: 'Assets', assetType: 'Kit',
    quantity: 1, purpose: 'Trip', requiredDate: '2026-12-20', returnDate: '2026-12-22',
    priority: 'Medium', status: 'Ready to collect', tripName: 'Wadi hike',
    managerApproval: '', assetAdminApproval: '',
    items: JSON.stringify([{ assetId: 'A1' }]), assetId: 'A1', ...overrides,
  };
  expect(upsert(db, 'asset_requests', row)).toBe(true);
  return row;
}

describe('Assets Phase 1 server rules', () => {
  it('quarantined gear cannot be issued', () => {
    addAsset({ id: 'A1' });
    addRequest({ id: 'R1', assetId: 'A1', items: JSON.stringify([{ assetId: 'A1' }]) });
    quarantineAsset(db, 'A1', 'Fall held', actor);
    expect(() => issueAsset(db, { requestId: 'R1', assetId: 'A1' }, actor)).toThrow(/quarantined/i);
  });

  it('life-safety gear is quarantined when it reaches its use limit on issue', () => {
    addAsset({ id: 'A2', useLimit: 2, usageCount: 1 });
    addRequest({ id: 'R2', assetId: 'A2', items: JSON.stringify([{ assetId: 'A2' }]) });
    const result = issueAsset(db, { requestId: 'R2', assetId: 'A2' }, actor);
    expect(result.asset.quarantineStatus).toBe('quarantined');
    expect(Number(result.asset.usageCount)).toBe(2);
  });

  it('issue updates custodian, location, status, use counter and writes history', () => {
    addAsset({ id: 'A3', useLimit: 300, usageCount: 0 });
    addRequest({ id: 'R3', assetId: 'A3', empName: 'Priya Nair', tripName: 'Wadi hike', items: JSON.stringify([{ assetId: 'A3' }]) });
    const { asset } = issueAsset(db, { requestId: 'R3', assetId: 'A3' }, actor);
    expect(asset.custodian).toBe('Priya Nair');
    expect(asset.location).toBe('Wadi hike');
    expect(asset.status).toBe('Issued');
    expect(Number(asset.usageCount)).toBe(1);
    expect(queryAll(db, 'asset_history').some(h => h.assetId === 'A3' && /issued/i.test(String(h.action)))).toBe(true);
  });

  it('returned damaged gear creates a work order automatically', () => {
    addAsset({ id: 'A4' });
    addRequest({ id: 'R4', assetId: 'A4', status: 'Issued', items: JSON.stringify([{ assetId: 'A4' }]) });
    const result = returnAsset(db, { requestId: 'R4', condition: 'Damaged' }, actor);
    expect(result.workOrderId).toBeTruthy();
    expect(queryAll(db, 'work_orders').some(w => String(w.assetId) === 'A4' && /repair/i.test(String(w.type)))).toBe(true);
    expect((queryById(db, 'assets', 'A4') as Record<string, unknown>).status).toBe('Under repair');
  });

  it('a failed inspection quarantines life-safety gear and opens a work order', () => {
    addAsset({ id: 'A5', isLifeSafety: 1 });
    const result = completeInspection(db, { assetId: 'A5', status: 'Failed', findings: 'Frayed strap' }, actor);
    expect(result.workOrderId).toBeTruthy();
    expect((queryById(db, 'assets', 'A5') as Record<string, unknown>).quarantineStatus).toBe('quarantined');
  });

  it('a missed inspection quarantines life-safety gear', () => {
    addAsset({ id: 'A6', isLifeSafety: 1 });
    markInspectionMissed(db, 'A6', actor);
    expect((queryById(db, 'assets', 'A6') as Record<string, unknown>).quarantineStatus).toBe('quarantined');
  });

  it('maintenance plans that are due create work orders automatically', () => {
    addAsset({ id: 'A7' });
    createMaintenancePlan(db, {
      name: 'Boat engine service', triggerType: 'days', interval: 30,
      nextDue: '2026-12-01', assetIds: ['A7'],
    }, actor);
    const created = runMaintenanceDue(db, actor, '2026-12-13');
    expect(created.length).toBeGreaterThan(0);
    expect(queryAll(db, 'work_orders').some(w => String(w.assetId) === 'A7')).toBe(true);
    const plan = queryAll(db, 'maintenance_plans')[0];
    expect(String(plan.lastDone)).toBe('2026-12-13');
  });

  it('refuses a second approved request that clashes on the same asset and dates', () => {
    addAsset({ id: 'A8' });
    addRequest({ id: 'R8a', assetId: 'A8', items: JSON.stringify([{ assetId: 'A8' }]), requiredDate: '2026-12-20', returnDate: '2026-12-22' });
    addRequest({ id: 'R8b', assetId: 'A8', items: JSON.stringify([{ assetId: 'A8' }]), requiredDate: '2026-12-21', returnDate: '2026-12-23' });
    approveRequest(db, 'R8a', 'supervisor', actor);
    approveRequest(db, 'R8a', 'manager', actor);
    approveRequest(db, 'R8b', 'supervisor', actor);
    expect(() => approveRequest(db, 'R8b', 'manager', actor)).toThrow(/clash/i);
  });

  it('checks the warranty before a repair approval and returns covered', () => {
    addAsset({ id: 'A9' });
    upsert(db, 'warranties', {
      id: 'W1', assetId: 'A9', provider: 'Petzl', startDate: '2026-01-01', endDate: '2027-01-01', status: 'active',
    });
    const wo = createWorkOrder(db, { assetId: 'A9', title: 'Repair strap', type: 'Repair' }, actor);
    const result = approveWorkOrder(db, String(wo.id), actor);
    expect(result.covered).toBe(true);
    expect(result.message).toMatch(/covered/i);
    expect(queryAll(db, 'warranty_claims').some(c => String(c.workOrderId) === String(wo.id))).toBe(true);
  });

  it('keeps the approval chain inside Assets: supervisor then Assets manager', () => {
    addAsset({ id: 'A10' });
    addRequest({ id: 'R10', assetId: 'A10', items: JSON.stringify([{ assetId: 'A10' }]) });
    const supervisor = approveRequest(db, 'R10', 'supervisor', actor);
    expect(supervisor.status).toBe('Approved');
    expect(supervisor.managerApproval).toBeTruthy();
    const manager = approveRequest(db, 'R10', 'manager', actor);
    expect(manager.status).toBe('Ready to collect');
    expect(manager.assetAdminApproval).toBeTruthy();
  });

  it('writes asset_audit_log with who, when, old and new values for every change', () => {
    addAsset({ id: 'A11' });
    setAssetStatus(db, 'A11', 'Under repair', actor, 'Engine noise');
    const audits = queryAll(db, 'asset_audit_log').filter(a => a.entityId === 'A11' && a.field === 'status');
    expect(audits.length).toBeGreaterThan(0);
    expect(String(audits[0].oldValue)).toContain('In service');
    expect(String(audits[0].newValue)).toContain('Under repair');
    expect(String(audits[0].actor)).toBe('tester');
  });

  it('keeps the disposal chain inside Assets and records the disposal', () => {
    addAsset({ id: 'A12', status: 'In service' });
    const disposal = requestDisposal(db, { assetId: 'A12', reason: 'Damaged', method: 'Scrap', photos: ['p'] }, actor);
    const supervisor = decideDisposal(db, String(disposal.id), 'approve', actor);
    expect(supervisor.stage).toBe('assets-manager');
    const manager = decideDisposal(db, String(disposal.id), 'approve', actor);
    expect(manager.status).toBe('Approved');
    const done = recordDisposal(db, String(disposal.id), actor);
    expect(done.status).toBe('Disposed');
    expect((queryById(db, 'assets', 'A12') as Record<string, unknown>).status).toBe('Disposed');
  });

  it('prints tags and records the printed timestamp', () => {
    addAsset({ id: 'A13', assetTag: 'AST-1' });
    const labels = printTags(db, ['A13'], actor);
    expect(labels[0].tag).toBe('AST-1');
    expect(queryAll(db, 'asset_tags').some(t => String(t.assetId) === 'A13' && String(t.printedAt))).toBe(true);
  });

  it('computes KPI numbers from real rows', () => {
    addAsset({ id: 'A14', status: 'In service' });
    addAsset({ id: 'A15', status: 'In storage' });
    const kpis = kpiSnapshot(db);
    expect(Number(kpis.totalAssets)).toBe(2);
    expect(Number(kpis.inService)).toBe(1);
    expect(Number(kpis.inStorage)).toBe(1);
  });
});
