import { beforeAll, describe, expect, it } from 'vitest';
import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb } from '@/lib/db';
import { L, type DeptCtx, type DeptKpi } from '@/lib/dept-dash/core';
import { keepToday, keptFigures } from '@/lib/dept-dash/daily';
import { enrich, periodOf } from '@/lib/dept-dash/period';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';

const kpi = (value: number | string | null, unit?: string): DeptKpi => ({ key: 'k', label: L('K', 'ك'), value, unit, meta: L('now', 'الآن'), color: '#005172' });
const day = (date: string, k: number, fiscalYear = 2026) => ({ date, fiscalYear, figures: { k } });
const ctx = (period: string, today: string, history: DeptCtx['history'], fiscalYear = 2026): DeptCtx => ({ today, fiscalYear, history, centre: true, period: periodOf(period, today)!, user: { username: 'a', name: 'A', dept: 'Management', role: 'Super Admin' } });

describe('cards compared with the kept figures', () => {
  it('uses the last day kept in the period before and names a day that is not its last', () => {
    const kept = [day('2026-10-30', 9), day('2026-11-02', 1), day('2026-11-30', 5), day('2026-12-26', 99)];
    const [k] = enrich(ctx('2026-12', '2026-12-26', kept), [kpi(7)], { k: { better: 'down' } });
    expect(k).toMatchObject({ value: 7, raw: 7, delta: { dir: 'up', text: '2', good: false, vs: { en: 'vs end of Nov' } } });
    expect(k.trend!.map(x => x.value)).toEqual([9, 5, 7]);
    expect(enrich(ctx('2026-12', '2026-12-26', [day('2026-11-20', 5)]), [kpi(7)], { k: {} })[0].delta!.vs.en).toBe('vs 20 Nov');
  });
  it('shows a past period from its kept day, written like the card', () => {
    const kept = [day('2026-11-30', 646000)];
    expect(enrich(ctx('2026-11', '2026-12-26', kept), [kpi('700K', 'AED')], { k: { raw: 700000 } })[0]).toMatchObject({ value: '646K', meta: { en: 'On 30 Nov 2026' } });
    expect(enrich(ctx('2026-11', '2026-12-26', [day('2026-11-30', 62.4)]), [kpi('70%')], { k: { raw: 70 } })[0].value).toBe('62%');
    expect(enrich(ctx('2026-11', '2026-12-26', [day('2026-11-30', -2000)]), [kpi('5K', 'AED')], { k: { raw: 5000 } })[0].value).toBe('−2K');
    expect(enrich(ctx('2026-10', '2026-12-26', kept), [kpi('700K', 'AED')], { k: { raw: 700000 } })[0]).toMatchObject({ value: '700K', now: true });
  });
  it('does not compare a yearly figure across fiscal years, nor a figure of the day', () => {
    const kept = [day('2026-12-31', 900)];
    expect(enrich(ctx('2027-01', '2027-01-10', kept, 2027), [kpi(5)], { k: { yearly: true } })[0].delta).toBeUndefined();
    expect(enrich(ctx('2027-01', '2027-01-10', kept, 2027), [kpi(5)], { k: {} })[0].delta).toBeDefined();
    const [k] = enrich(ctx('2027-01', '2027-01-10', kept, 2027), [kpi(5)], { k: { dayOnly: true } });
    expect(k.raw).toBeUndefined();
    expect(k.delta).toBeUndefined();
  });
});

describe('keeping the figures each day', () => {
  let db: SqlJsDatabase;
  beforeAll(async () => { db = await getDb(); });
  const count = () => Number(db.exec('SELECT COUNT(*) FROM dept_daily_figures')[0].values[0][0]);
  it('writes one row a department a day, renews today only, and leaves earlier days alone', () => {
    const start = count();
    const depts = Object.keys(DEPT_DASHBOARDS).length;
    expect(keepToday(db, '2031-03-01', '2031-03-01T10:00:00Z')).toBe(depts);
    expect(keepToday(db, '2031-03-01', '2031-03-01T11:00:00Z')).toBe(0);
    const first = keptFigures(db, 'hr', '2031-03-01', '2031-03-01')[0];
    db.run("INSERT INTO employees (id, name, dept, status) VALUES ('EMP-DAILY-1', 'Sample Person', 'IT', 'Active')");
    expect(keepToday(db, '2031-03-02', '2031-03-02T10:00:00Z')).toBe(depts);
    expect(keptFigures(db, 'hr', '2031-03-01', '2031-03-01')[0]).toEqual(first);
    expect(keptFigures(db, 'hr', '2031-03-02', '2031-03-02')[0].figures.emp).toBe(first.figures.emp + 1);
    expect(count()).toBe(start + depts * 2);
    expect(first.figures).not.toHaveProperty('present');
  });
});
