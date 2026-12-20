import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import path from 'node:path';
import { ensureAssetWorkflowSchema, queryAll, upsert } from '@/lib/db';
import {
  addReading, canManageStrategy, catalogue, readingsOf, reviewReading, seedKpisFromJobDescriptions,
  setKpiTarget,
} from '@/lib/strategy-kpis';
import { achievementPct, isValidPeriod, pillarForKpi, ragOf } from '@/lib/strategy-kpi-rules';

/* Strategy KPI catalogue rules, against a fresh in-memory database. */

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;
const strategy = { username: 'strategy.user', name: 'Strategy Manager', role: 'Manager', dept: 'Strategy' };
const employee = { username: 'emp.user', name: 'Employee', role: 'Employee', dept: 'Assets' };

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
});

beforeEach(() => {
  db = new SQL.Database();
  db.run(`CREATE TABLE strategy_kpis (
    id TEXT PRIMARY KEY, name TEXT, goalId TEXT, targetValue REAL, currentValue REAL,
    unit TEXT, owner TEXT, ownerDept TEXT, frequency TEXT, trend TEXT, achievementPct REAL,
    monthlyValues TEXT, months TEXT, year INTEGER, code TEXT, pillar TEXT, unitName TEXT,
    direction TEXT, source TEXT, jdRef TEXT, description TEXT, status TEXT, lastReading TEXT, updatedAt TEXT
  );`);
  db.run(`CREATE TABLE strategy_kpi_readings (
    id TEXT PRIMARY KEY, kpiId TEXT, period TEXT, value REAL, evidence TEXT, note TEXT,
    enteredBy TEXT, enteredAt TEXT, status TEXT, reviewedBy TEXT, reviewedAt TEXT, reviewNote TEXT
  );`);
});

function addKpi(overrides: Record<string, unknown> = {}) {
  const row = {
    id: 'K1', code: 'KPI-test', name: 'Test KPI', targetValue: 100, currentValue: 0,
    direction: 'higher', achievementPct: 0, pillar: 'people', unitName: 'قسم الخدمات المساندة',
    unit: '%', frequency: 'Quarterly', status: 'active', ...overrides,
  };
  expect(upsert(db, 'strategy_kpis', row)).toBe(true);
  return row;
}

describe('KPI rules', () => {
  it('higher-is-better KPIs reach 100% at the target', () => {
    expect(achievementPct(80, 100, 'higher')).toBe(80);
    expect(achievementPct(100, 100, 'higher')).toBe(100);
    expect(achievementPct(120, 100, 'higher')).toBe(120);
  });
  it('lower-is-better KPIs (violations, response time) invert the ratio', () => {
    expect(achievementPct(20, 10, 'lower')).toBe(50);
    expect(achievementPct(5, 10, 'lower')).toBe(200);
    expect(achievementPct(0, 10, 'lower')).toBe(100);
  });
  it('missing or zero targets never divide by zero', () => {
    expect(achievementPct(10, 0)).toBe(0);
    expect(achievementPct(NaN, 100)).toBe(0);
  });
  it('RAG is green at target, amber from 75 and red below, grey without a reading', () => {
    expect(ragOf(100)).toBe('ok');
    expect(ragOf(90)).toBe('at');
    expect(ragOf(40)).toBe('cr');
    expect(ragOf(null)).toBe('nu');
  });
  it('a reading period is a month or a day', () => {
    expect(isValidPeriod('2026-12')).toBe(true);
    expect(isValidPeriod('2026-12-14')).toBe(true);
    expect(isValidPeriod('12/2026')).toBe(false);
    expect(isValidPeriod('2026-13')).toBe(false);
  });
  it('the official KPI text decides its pillar, with the unit as fallback', () => {
    expect(pillarForKpi('نسبة تنفيذ خطة التفتيش السنوية المعتمدة')).toBe('safety');
    expect(pillarForKpi('نسبة توافر الأنظمة والخدمات الرقمية')).toBe('digital');
    expect(pillarForKpi('نسبة تنفيذ الخطة التسويقية')).toBe('experience');
    expect(pillarForKpi('نسبة دقة سجل الأصول ومطابقته للموجود الفعلي')).toBe('finance');
    expect(pillarForKpi('نسبة معاملات الموارد البشرية المنجزة ضمن المدد النظامية')).toBe('people');
    expect(pillarForKpi('مؤشر عام', 'قسم تطوير البنية التحتية')).toBe('destination');
  });
});

describe('catalogue seeding', () => {
  it('imports the official KPIs and never duplicates them', () => {
    const first = seedKpisFromJobDescriptions(db, strategy);
    expect(first.inserted).toBeGreaterThan(100);
    expect(first.skipped).toBe(0);
    const second = seedKpisFromJobDescriptions(db, strategy);
    expect(second.inserted).toBe(0);
    expect(second.skipped).toBe(first.inserted);
    const rows = queryAll(db, 'strategy_kpis');
    expect(new Set(rows.map(row => row.code)).size).toBe(rows.length);
    expect(rows.every(row => row.pillar && row.unitName && row.jdRef)).toBe(true);
  });
  it('keeps a target that was already set when the import runs again', () => {
    seedKpisFromJobDescriptions(db, strategy);
    const kpi = queryAll(db, 'strategy_kpis')[0];
    setKpiTarget(db, { id: String(kpi.id), targetValue: 90 }, strategy);
    seedKpisFromJobDescriptions(db, strategy);
    const after = queryAll(db, 'strategy_kpis').find(row => row.id === kpi.id);
    expect(Number(after?.targetValue)).toBe(90);
  });
});

describe('targets', () => {
  it('rejects a target of zero or less', () => {
    addKpi();
    expect(() => setKpiTarget(db, { id: 'K1', targetValue: 0 }, strategy)).toThrow(/above zero/);
  });
  it('stores direction, pillar and owner and recomputes achievement', () => {
    addKpi({ currentValue: 20 });
    const next = setKpiTarget(db, { id: 'K1', targetValue: 10, direction: 'lower', pillar: 'safety', owner: 'Omar' }, strategy);
    expect(next.direction).toBe('lower');
    expect(next.pillar).toBe('safety');
    expect(next.owner).toBe('Omar');
    expect(next.achievementPct).toBe(50);
  });
  it('only the Strategy office manages targets', () => {
    expect(canManageStrategy(strategy)).toBe(true);
    expect(canManageStrategy({ ...strategy, dept: 'Management', role: 'Manager' })).toBe(true);
    expect(canManageStrategy({ ...strategy, dept: 'Assets', role: 'Employee' })).toBe(false);
  });
});

describe('readings and review', () => {
  it('a reading needs a target, a valid period and a value', () => {
    addKpi({ targetValue: 0 });
    expect(() => addReading(db, { kpiId: 'K1', period: '2026-12', value: 5 }, employee)).toThrow(/target/);
    upsert(db, 'strategy_kpis', { ...addKpi(), targetValue: 100 });
    expect(() => addReading(db, { kpiId: 'K1', period: '12/2026', value: 5 }, employee)).toThrow(/month/);
    expect(() => addReading(db, { kpiId: 'K1', period: '2026-12', value: -1 }, employee)).toThrow(/zero or more/);
    expect(() => addReading(db, { kpiId: 'K1', period: '2026-12', value: 5 }, employee)).not.toThrow();
  });
  it('an approved reading becomes the KPI value; a returned one does not', () => {
    addKpi();
    const good = addReading(db, { kpiId: 'K1', period: '2026-11', value: 60 }, employee);
    const bad = addReading(db, { kpiId: 'K1', period: '2026-12', value: 10 }, employee);
    const approved = reviewReading(db, String(good.id), 'approve', strategy);
    expect(approved.kpi?.currentValue).toBe(60);
    expect(approved.kpi?.achievementPct).toBe(60);
    expect(approved.kpi?.lastReading).toBe('2026-11');
    const returned = reviewReading(db, String(bad.id), 'return', strategy, 'Check the source');
    expect(returned.kpi).toBeUndefined();
    expect(returned.reading.status).toBe('returned');
    const kpi = queryAll(db, 'strategy_kpis')[0];
    expect(kpi.currentValue).toBe(60);
  });
  it('only the Strategy office reviews and a reading is reviewed once', () => {
    addKpi();
    const reading = addReading(db, { kpiId: 'K1', period: '2026-12', value: 50 }, employee);
    expect(() => reviewReading(db, String(reading.id), 'approve', employee)).toThrow(/Strategy office/);
    reviewReading(db, String(reading.id), 'approve', strategy);
    expect(() => reviewReading(db, String(reading.id), 'return', strategy)).toThrow(/already reviewed/);
  });
  it('tracks the trend against the previous approved reading', () => {
    addKpi();
    const first = addReading(db, { kpiId: 'K1', period: '2026-10', value: 30 }, employee);
    reviewReading(db, String(first.id), 'approve', strategy);
    const second = addReading(db, { kpiId: 'K1', period: '2026-11', value: 70 }, employee);
    const result = reviewReading(db, String(second.id), 'approve', strategy);
    expect(result.kpi?.trend).toBe('up');
  });
  it('the catalogue reports the latest approved reading, pending work and RAG counts', () => {
    addKpi();
    addKpi({ id: 'K2', code: 'KPI-two' });
    const reading = addReading(db, { kpiId: 'K1', period: '2026-12', value: 120 }, employee);
    reviewReading(db, String(reading.id), 'approve', strategy);
    addReading(db, { kpiId: 'K1', period: '2027-01', value: 90 }, employee);
    const { items, summary } = catalogue(db);
    expect(readingsOf(db, 'K1').length).toBe(2);
    const one = items.find(item => item.id === 'K1');
    expect(one?.latestReading?.value).toBe(120);
    expect(one?.pending).toBe(1);
    expect(one?.rag).toBe('ok');
    expect(summary.total).toBe(2);
    expect(summary.pending).toBe(1);
    expect(summary.noReading).toBe(1);
  });
});
