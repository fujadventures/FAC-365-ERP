import { describe, expect, it } from 'vitest';
import { firstPlanYear, planGroups, replacementPlan, replacementTable } from '@/lib/asset-replacement';
import { SAFETY, type Row } from '@/lib/asset-rules';

/* Every asset here is invented. */
const today = '2026-12-28';
const asset = (id: string, more: Row = {}): Row => ({ id, name: `Asset ${id}`, cat: 'Tools', status: 'Active', condition: 'Good', purchaseDate: '2020-05-01', purchaseCost: 1000, ...more });
const plan = (...rows: Row[]) => replacementPlan(rows, today);
const lines = (...rows: Row[]) => plan(...rows).items.map(({ asset: { id }, year, why, price }) => [id, year, why, price]);

describe('replacement plan', () => {
  it('starts with the year whose budget is made now', () => {
    expect(firstPlanYear('2026-12-28')).toBe(2027);
    expect(firstPlanYear('2027-01-02')).toBe(2027);
    expect(firstPlanYear('2027-08-31')).toBe(2027);
    expect(firstPlanYear('2027-10-01')).toBe(2028);
  });
  it('reads the end of life as a year or as a number of years', () => {
    expect(lines(asset('A', { expectedLife: 2029 }), asset('B', { expectedLife: 8 }))).toEqual([['B', 2028, 'life', 1000], ['A', 2029, 'life', 1000]]);
  });
  it('puts what is already due in the first year, the strongest reason first', () => {
    expect(lines(
      asset('old', { expectedLife: 2022 }), asset('worn', { health: 30, expectedLife: 2030 }), asset('dear', { repairsTotal: 640, expectedLife: 2030 }),
      asset('rope', { group: SAFETY, retireBy: '2027-03-14' }), asset('full', { useLimit: 50, usageCount: 50 }),
    )).toEqual([['full', 2027, 'must', 1000], ['rope', 2027, 'must', 1000], ['dear', 2027, 'cost', 1000], ['worn', 2027, 'worn', 1000], ['old', 2027, 'life', 1000]]);
  });
  it('follows the year and the price the team wrote, but never past the last day of safety gear', () => {
    expect(lines(asset('A', { expectedLife: 2027, replaceYear: 2029, replacePrice: 1500 }))).toEqual([['A', 2029, 'own', 1500]]);
    expect(lines(asset('R', { group: SAFETY, isLifeSafety: 1, retireBy: '2028-03-14', replaceYear: 2030 }))).toEqual([['R', 2028, 'must', 1000]]);
  });
  it('counts what it cannot plan, what comes later and what has no price, and leaves out what is gone', () => {
    const result = plan(asset('no date'), asset('later', { expectedLife: 2040 }), asset('free', { expectedLife: 2027, purchaseCost: 0 }), asset('sold', { expectedLife: 2027, status: 'Disposed' }), asset('draft', { isDraft: true, expectedLife: 2027 }));
    expect(result.unplanned.map(row => row.id)).toEqual(['no date']);
    expect(result.later).toBe(1);
    expect(result.years.map(row => [row.year, row.count, row.cost, row.noPrice])).toEqual([[2027, 1, 0, 1], [2028, 0, 0, 0], [2029, 0, 0, 0], [2030, 0, 0, 0], [2031, 0, 0, 0]]);
  });
  it('shows the same things as one line, and gives Finance every asset', () => {
    const two = plan(asset('A', { name: 'Kayak', expectedLife: 2027 }), asset('B', { name: 'Kayak', expectedLife: 2027 }), asset('C', { name: 'Kayak', expectedLife: 2027, purchaseCost: 5 }));
    expect(planGroups(two.items).map(group => [group.name, group.ids.length, group.total])).toEqual([['Kayak', 2, 2000], ['Kayak', 1, 5]]);
    const table = replacementTable(two);
    expect(table.rows).toHaveLength(3);
    expect(table.summary?.[0]).toEqual({ label: '2027', value: '3 assets · AED 2,005' });
  });
});
