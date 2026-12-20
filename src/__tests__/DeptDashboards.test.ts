import { describe, it, expect } from 'vitest';
import type { DeptCtx, Reader, Row } from '@/lib/dept-dash/core';
import { DEPT_DASHBOARDS, mayReadDept } from '@/lib/dept-dash/registry';

/** A reader over fixture tables; unknown tables read as empty, like a missing table. */
export const fixture = (tables: Record<string, Row[]>): Reader => (t, fields) => (tables[t] || []).map(r => Object.fromEntries(Object.entries(r).filter(([k]) => fields.includes(k))));
export const ctx: DeptCtx = { today: '2026-12-19', fiscalYear: 2026, centre: true, user: { username: 'admin', name: 'Super Admin', dept: 'Management', role: 'Super Admin' } };
const kpi = (d: ReturnType<typeof DEPT_DASHBOARDS.assets.build>, k: string) => d.kpis.find(x => x.key === k)!;

describe('department dashboard access', () => {
  it('lets organisation accounts and the department in, and keeps other departments out', () => {
    expect(mayReadDept({ role: 'Super Admin', dept: 'Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Manager', dept: 'Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Employee', dept: 'Asset Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Employee', dept: 'Exploration' }, 'assets')).toBe(false);
    expect(mayReadDept({ role: 'Manager', dept: 'HR' }, 'assets')).toBe(false);
    expect(mayReadDept({ role: 'Super Admin', dept: 'Management' }, 'nope')).toBe(false);
  });
  it('every registered dashboard builds from empty tables without inventing figures', () => {
    for (const [id, e] of Object.entries(DEPT_DASHBOARDS)) {
      const d = e.build(fixture({}), ctx);
      expect(d.dept).toBe(id);
      expect(d.kpis).toHaveLength(7);
      for (const k of d.kpis) expect(k.value === null || k.value === 0 || k.value === '—' || k.value === '0').toBe(true);
      expect(d.decisions).toEqual([]);
      for (const p of d.panels) expect(p.empty.en.length).toBeGreaterThan(0);
      expect(JSON.stringify(d)).not.toMatch(/undefined|NaN|\{\{/);
    }
  });
});

describe('assets dashboard', () => {
  const tables = {
    assets: [
      { id: 'a1', name: 'Kayak', cat: 'Tools & Equipment', status: 'Active', value: 1000, assignedTo: 'u1', nextMaint: '2026-12-25' },
      { id: 'a2', name: 'Desk', cat: 'Furniture & Fixtures', status: 'Active', value: 500 },
      { id: 'a3', name: 'Laptop', cat: 'IT Equipment', status: 'Under repair', purchaseCost: 3000 },
      { id: 'a4', name: 'Tent', cat: 'Tools & Equipment', status: 'In Storage', value: 200 },
      { id: 'a5', name: 'Old van', cat: 'Vehicles', status: 'Disposed', value: 9999 },
    ],
    work_orders: [
      { id: 'w1', woNo: 'WO-1', title: 'Fix laptop', status: 'Open', priority: 'High', dueDate: '2026-12-15', requestedDate: '2026-12-10' },
      { id: 'w2', woNo: 'WO-2', title: 'Service kayak', status: 'Completed', dueDate: '2026-12-01' },
    ],
    asset_requests: [
      { id: 'r1', empName: 'Ali', dept: 'Events', assetType: 'Tent', status: 'Submitted', submittedDate: '2026-12-12T10:00:00Z' },
      { id: 'r2', empName: 'Sara', dept: 'Events', assetType: 'Kayak', status: 'Returned', submittedDate: '2026-12-01' },
    ],
    asset_audit_log: [{ id: 'l1', action: 'Disposed', assetNo: 'FAC-1', actor: 'admin', createdAt: '2026-12-12T22:05:14Z' }],
  };
  const d = DEPT_DASHBOARDS.assets.build(fixture(tables), ctx);

  it('counts the register without disposed assets', () => {
    expect(kpi(d, 'total').value).toBe(4);
    expect(kpi(d, 'total').meta.en).toBe('AED 5K recorded value');
    expect(kpi(d, 'service').value).toBe(2);
    expect(kpi(d, 'repair').value).toBe(1);
    expect(kpi(d, 'store').value).toBe(1);
    expect(kpi(d, 'util').value).toBe('25%');
  });
  it('shows open and late work orders and waiting requests', () => {
    expect(kpi(d, 'wo').value).toBe(1);
    expect(kpi(d, 'wo').meta.en).toBe('1 past due date');
    expect(kpi(d, 'req').value).toBe(1);
    expect(d.alert?.en).toBe('1 work order past due · 1 asset out of service');
    expect(d.decisions.map(x => x.key)).toEqual(['wow1', 'arr1']);
    expect(d.decisions[0].late).toBe(true);
  });
  it('builds panels and deadlines from the records', () => {
    const cat = d.panels.find(p => p.key === 'cat');
    expect(cat?.kind === 'bars' && cat.rows.map(r => [r.label.en, r.value])).toEqual([['Tools & Equipment', 2], ['Furniture & Fixtures', 1], ['IT Equipment', 1]]);
    const log = d.panels.find(p => p.key === 'log');
    expect(log?.kind === 'table' && log.rows).toEqual([['2026-12-12', 'Disposed', 'FAC-1', 'admin']]);
    expect(d.deadlines.map(x => [x.date, x.source.en])).toEqual([['2026-12-25', 'Maintenance due']]);
  });
});
