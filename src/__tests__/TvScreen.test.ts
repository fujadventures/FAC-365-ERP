import { describe, expect, it } from 'vitest';
import { L, type DeptData } from '@/lib/dept-dash/core';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { destinationTv, tvOf } from '@/lib/dept-dash/tv';
import { TV_DEPTS } from '@/lib/dept-dash/tv-list';
import { ctx, fixture } from './DeptDashboards.test';

const data = (dept: string, more: Partial<DeptData>): DeptData => ({ ...DEPT_DASHBOARDS[dept].build(fixture({}), ctx), ...more });
const words = (value: unknown) => JSON.stringify(value);

describe('the TV screen', () => {
  it('is offered to every department but Finance, whose figures are money', () => {
    expect(Object.keys(DEPT_DASHBOARDS).filter(id => !TV_DEPTS.includes(id))).toEqual(['finance']);
    expect(tvOf(data('finance', {}))).toBeNull();
  });
  it('names only cards and panels that the dashboards have', () => {
    for (const dept of TV_DEPTS) {
      const tv = tvOf(data(dept, {}))!;
      expect(tv.pages.length, dept).toBeGreaterThan(0);
      expect(tv.missing, dept).toEqual([]);
      for (const page of tv.pages) { expect(page.cards.length).toBeLessThanOrEqual(4); expect(page.panels.length).toBeLessThanOrEqual(2); }
    }
  });
  it('never shows money, requests, people or a list of records', () => {
    for (const dept of TV_DEPTS) expect(words(tvOf(data(dept, {}))), dept).not.toMatch(/AED|درهم|budget|revenue|spent|request|approval/i);
    const events = data('events', {});
    const reg = events.panels.find(p => p.key === 'registrations')!;
    if (reg.kind === 'bars') reg.rows = [{ label: L('Trail run', 'Trail run'), value: 80, display: '96', note: L('AED 5K', '5K درهم') }];
    expect(words(tvOf(events))).not.toMatch(/AED|درهم/);
    const assets = data('assets', {});
    assets.kpis[0].meta = L('AED 486K recorded value', '486K درهم');
    expect(words(tvOf(assets))).not.toMatch(/486K/);
  });
  it('drops the parts of the alert about money or requests', () => {
    const tv = tvOf(data('hr', { alert: L('2 documents have expired · 1 leave request waiting over 3 days', 'انتهت وثيقتان · طلب إجازة ينتظر') }))!;
    expect(tv.alert).toEqual(L('2 documents have expired', 'انتهت وثيقتان'));
    expect(tvOf(data('hr', { alert: L('1 leave request waiting', 'طلب') }))!.alert).toBeNull();
  });
});

describe('the TV screen of Destinations', () => {
  const now = Date.parse('2026-12-19T10:51:00+04:00');
  const rows = {
    sites: [{ id: 'W', name: 'Wadi site', visitorCapacity: 200 }, { id: 'R', name: 'Ridge trail', visitorCapacity: 9 }, { id: 'X', name: 'No limit' }],
    counts: [{ destId: 'W', date: ctx.today, in: 36 }, { destId: 'R', date: ctx.today, in: 8 }],
    warnings: [{ destId: 'W', type: 'Flash flood', accessRestriction: 'Limited access', status: 'Active', dateIdentified: ctx.today, reviewDate: '2026-12-20' }],
    incidents: [{ destId: 'W', type: 'Medical', severity: 'High', status: 'Reported', dateTime: '2026-12-19T05:40:00.000Z', description: 'Secret Person fell', people: 'Secret Person' }],
    shifts: [{ destId: 'R', rangerId: 'E1', rangerName: 'Secret Ranger', status: 'On patrol' }],
    inspections: [{ destId: 'R', inspectionDate: ctx.today, status: 'Scheduled', inspectorName: 'Secret Inspector' }, { destId: 'W', inspectionDate: '2026-12-10', status: 'Scheduled' }, { destId: 'W', inspectionDate: ctx.today, status: 'Completed' }],
  };
  const tv = destinationTv(data('destination', {}), rows, now);
  it('counts who is where now', () => {
    expect(tv.pages[0].cards.map(c => [c.label.en, c.value.en, c.meta?.en])).toEqual([
      ['Sites open', '2 of 3', '1 with limited access'], ['Visitors now', '44', '21% of safe capacity'], ['Open incidents', '1', 'High, since 09:40'], ['Rangers on duty', '1', '2 sites have nobody'],
    ]);
    expect(tv.alert?.en).toBe('1 high incident is open · Wadi site, since 09:40');
    const [room, day] = tv.pages[0].panels;
    expect(room.kind === 'bars' && room.rows.map(r => [r.label.en, r.display, r.tone])).toEqual([['Ridge trail', '8 of 9', 'red'], ['Wadi site', '36 of 200', undefined]]);
    expect(day.kind === 'list' && day.items.map(i => [i.title.en, i.meta.en])).toEqual([['Flash flood, Wadi site', 'until 20 Dec'], ['Inspection, Wadi site', 'overdue'], ['Inspection, Ridge trail', 'today']]);
  });
  it('carries no name of a person', () => { expect(words(tv)).not.toMatch(/Secret/); });
});
