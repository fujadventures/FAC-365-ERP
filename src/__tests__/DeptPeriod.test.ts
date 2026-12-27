import { describe, expect, it } from 'vitest';
import type { DeptCtx, DeptKpi, Reader, Row } from '@/lib/dept-dash/core';
import { L } from '@/lib/dept-dash/core';
import { choices, enrich, monthly, periodKey, periodOf, periodWords } from '@/lib/dept-dash/period';
import { deptReport } from '@/lib/dept-dash/report';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { getAllowedModules } from '@/data/constants';
import { rtlParts } from '@/lib/pdf-export';
import { canOpen } from '@/lib/can-open';

const fixture = (tables: Record<string, Row[]>): Reader => (t, fields) => (tables[t] || []).map(r => Object.fromEntries(Object.entries(r).filter(([k]) => fields.includes(k))));
const today = '2026-12-19';
const at = (key = '2026-12', over: Partial<DeptCtx> = {}): DeptCtx => ({ today, fiscalYear: 2026, centre: true, user: { username: 'a', name: 'A', dept: 'Management', role: 'Super Admin' }, period: periodOf(key, today)!, ...over });
const card = (value: number, unit?: string): DeptKpi => ({ key: 'k', label: L('Now', 'الآن'), value, unit, meta: L('m', 'm'), color: '#005172' });
const day = (r: Row) => String(r.d || '');

describe('periods', () => {
  it('knows months, quarters and years, and refuses the future and nonsense', () => {
    expect(periodOf('2026-02', today)).toMatchObject({ from: '2026-02-01', to: '2026-02-28', running: false, grain: 'month' });
    expect(periodOf('2026-Q4', today)).toMatchObject({ from: '2026-10-01', to: '2026-12-31', running: true });
    expect(periodOf('2026', today)!.spans.map(s => s.key)).toEqual(['2024', '2025', '2026']);
    expect(periodOf('2026-01', today)!.spans.map(s => s.key)).toEqual(['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01']);
    expect(periodOf('2026-Q1', today)!.spans[0].key).toBe('2025-Q2');
    for (const bad of ['2027-01', '2027', '2026-13', '2026-Q5', "2026' OR 1", '']) expect(periodOf(bad, today)).toBeNull();
    expect(choices('quarter', today)[0].key).toBe(periodKey('quarter', today));
    expect(choices('month', today)).toHaveLength(12);
  });
  it('counts each column inside its own period', () => {
    const rows = [{ d: '2026-07-31' }, { d: '2026-12-31' }, { d: '2026-06-30' }];
    expect(monthly(rows, at(), day).map(c => c.a)).toEqual([1, 0, 0, 0, 0, 1]);
    expect(monthly(rows, at('2026-Q4'), day).map(c => c.a)).toEqual([0, 1, 1, 1]);
  });
});

describe('comparison on the cards', () => {
  const rows = [{ d: '2026-11-05' }, { d: '2026-11-28' }, { d: '2026-12-02' }, { d: '2026-12-10' }, { d: '2026-12-18' }];
  it('compares a running month with the same days of the month before', () => {
    const [k] = enrich(at(), [card(3)], { k: { better: 'up', flow: { rows, date: day } } });
    expect(k.value).toBe(3);
    expect(k.delta).toMatchObject({ dir: 'up', text: '2', good: true, vs: { en: 'vs same days of Nov' } });
    expect(k.trend!.map(x => x.value)).toEqual([0, 0, 0, 0, 2, 3]);
  });
  it('compares a finished month with the whole month before, and says so', () => {
    const [k] = enrich(at('2026-11'), [card(3)], { k: { better: 'down', label: L('Resolved', 'محلولة'), flow: { rows: [...rows, { d: '2026-10-31' }], date: day } } });
    expect(k).toMatchObject({ value: 2, label: { en: 'Resolved' }, meta: { en: 'Nov 2026' }, delta: { dir: 'up', text: '1', good: false, vs: { en: 'vs Oct' } } });
  });
  it('gives no comparison when nothing was recorded before', () => {
    const [k] = enrich(at(), [card(1)], { k: { flow: { rows: [{ d: '2026-12-02' }], date: day } } });
    expect(k.delta).toBeUndefined();
    expect(k.trend).toBeUndefined();
  });
  it('works out what was open at the end of a past month from the closing dates', () => {
    const jobs = [{ d: '2026-09-01', c: '2026-11-10' }, { d: '2026-10-01', c: '2026-12-05' }, { d: '2026-11-15' }];
    const level = { rows: jobs, from: day, open: (r: Row) => !r.c, to: (r: Row) => String(r.c || '') };
    expect(enrich(at(), [card(1)], { k: { better: 'down', level } })[0].delta).toMatchObject({ dir: 'down', text: '1', good: true });
    expect(enrich(at('2026-10'), [card(1)], { k: { level } })[0]).toMatchObject({ value: 2, meta: { en: 'Open at the end of Oct 2026' } });
  });
  it('does not guess when a closed record has no closing date', () => {
    const level = { rows: [{ d: '2026-09-01', c: '' }], from: day, open: () => false, to: (r: Row) => String(r.c) };
    const [k] = enrich(at('2026-10'), [card(0)], { k: { level } });
    expect(k).toMatchObject({ value: 0, now: true });
    expect(k.trend).toBeUndefined();
  });
  it('turns the bar red only when a limit is passed', () => {
    expect(enrich(at(), [card(1)], { k: { of: { part: 110, whole: 100, limit: true } } })[0].bar).toEqual({ pct: 110.00000000000001, over: true });
    expect(enrich(at(), [card(1)], { k: { of: { part: 0, whole: 0 } } })[0].bar).toBeUndefined();
  });
});

describe('every department, every period', () => {
  const gm = { dept: 'Management', role: 'Super Admin' };
  it('opens a page the ERP knows from every card, and invents nothing in a past period', () => {
    for (const [id, entry] of Object.entries(DEPT_DASHBOARDS)) for (const key of ['2026-12', '2026-10', '2026-Q3', '2025']) {
      const ctx = at(key);
      const d = periodWords(entry.build(fixture({}), ctx), ctx.period!);
      for (const k of d.kpis) { expect(k.go, `${id} ${k.key}`).toBeTruthy(); expect(canOpen(gm, k.go), `${id} ${k.key} ${k.go}`).toBe(true); expect(k.delta).toBeUndefined(); }
      expect(JSON.stringify(d)).not.toMatch(/undefined|NaN/);
      const words = JSON.stringify(d.panels.filter(p => p.kind === 'cols'));
      if (key !== '2026-12') expect(words, `${id} ${key}`).not.toMatch(/last 6 months|آخر 6 أشهر/i);
      if (key.length !== 7 || key.includes('Q')) expect(words, `${id} ${key}`).not.toMatch(/\b(by|per|each) month|حسب الشهر|شهريًا/i);
    }
    expect(getAllowedModules(gm.dept, gm.role)).toContain('finance');
  });
  it('keeps the spaces and dots of an Arabic run on the reading side', () => {
    expect(rtlParts('نوفمبر ')).toEqual(['نوفمبر', ' ']);
    expect(rtlParts('طلب تقنية · ')).toEqual(['طلب تقنية', ' · ']);
    expect(rtlParts(' - ')).toEqual([' - ']);
  });
  it('makes a report that names empty panels once and asks for no signature', () => {
    const ctx = at('2026-11');
    const data = { ...DEPT_DASHBOARDS.it.build(fixture({ tickets: [{ id: 'T1', title: 'Printer', status: 'Resolved', createdDate: '2026-10-02', resolvedDate: '2026-11-03' }] }), ctx), period: { key: '2026-11', grain: 'month' as const, name: ctx.period!.name, running: false, choices: [] } };
    const en = deptReport(data, false, 'Test IT', []);
    expect(en).toMatchObject({ title: 'Information Technology Unit · Monthly report · Nov 2026', filename: 'it-monthly-report-2026-11.pdf', generatedBy: 'Test IT', language: 'en' });
    expect(en.signatures).toBeUndefined();
    expect(en.sections!.map(s => s.title)).toEqual(['Tickets opened and resolved']);
    expect(en.notes!.join(' ')).toMatch(/Nothing recorded for: .*Upcoming deadlines/);
    expect(deptReport(data, true, 'Test IT', []).title).toBe('شعبة تقنية المعلومات · التقرير الشهري · نوفمبر 2026');
  });
});
