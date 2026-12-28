import { isGone, isSafety, lifeEnd, limitReached, num, replaceNotRepair, retireDate, text, type Row } from '@/lib/asset-rules';
import type { ReportTable } from '@/lib/report-export';

/*
 * What to buy again in the next years, worked out from the register: the last
 * day of use, repairs against the price, health and the planned life. It is a
 * list for the budget talk. Nothing is ordered and no budget is changed.
 */

export const PLAN_YEARS = 5;
/** Health under this is worn out; the register's "Replace soon" uses the same line. */
const WORN = 40;
export type PlanWhy = 'must' | 'cost' | 'worn' | 'life' | 'own';
const ORDER: PlanWhy[] = ['must', 'cost', 'worn', 'life', 'own'];
export interface PlanItem { asset: Row; year: number; why: PlanWhy; /** The day behind `must` and `life`, or ''. */ date: string; /** Repairs in % of the price, or health out of 100. */ figure: number; /** 0 when nobody wrote a price. */ price: number }
export interface Plan { years: { year: number; count: number; cost: number; noPrice: number }[]; items: PlanItem[]; later: number; unplanned: Row[] }

const yearOf = (day: string) => Number(day.slice(0, 4));
/** From October the budget talk is about the next year. */
export const firstPlanYear = (today: string) => yearOf(today) + (Number(today.slice(5, 7)) >= 10 ? 1 : 0);

function reasonOf(asset: Row, today: string): Omit<PlanItem, 'asset' | 'price'> | null {
  const now = yearOf(today), found: Omit<PlanItem, 'asset' | 'price'>[] = [];
  const own = num(asset.replaceYear), stop = retireDate(asset), end = lifeEnd(asset), health = asset.health;
  if (limitReached(asset)) found.push({ year: now, why: 'must', date: '', figure: 0 });
  else if (stop) found.push({ year: yearOf(stop), why: 'must', date: stop, figure: 0 });
  // The team's own year wins, but safety gear is never kept past its last day.
  if (own) { const must = isSafety(asset) ? found.find(item => item.year < own) : undefined; return must || { year: own, why: 'own', date: '', figure: 0 }; }
  if (replaceNotRepair(asset, num(asset.repairsTotal))) found.push({ year: now, why: 'cost', date: '', figure: Math.round(num(asset.repairsTotal) / num(asset.purchaseCost) * 100) });
  if (health !== undefined && health !== null && num(health) < WORN) found.push({ year: now, why: 'worn', date: '', figure: num(health) });
  if (end) found.push({ year: yearOf(end), why: 'life', date: end, figure: 0 });
  return found.sort((a, b) => a.year - b.year || ORDER.indexOf(a.why) - ORDER.indexOf(b.why))[0] || null;
}

export function replacementPlan(assets: Row[], today: string): Plan {
  const first = firstPlanYear(today), last = first + PLAN_YEARS - 1;
  const items: PlanItem[] = [], unplanned: Row[] = [];
  let later = 0;
  for (const asset of assets) {
    if (asset.isDraft || isGone(asset)) continue;
    const reason = reasonOf(asset, today);
    if (!reason) unplanned.push(asset);
    else if (reason.year > last) later += 1;
    // What is already due waits for the first budget that can pay for it.
    else items.push({ ...reason, asset, year: Math.max(first, reason.year), price: num(asset.replacePrice) || num(asset.purchaseCost) });
  }
  items.sort((a, b) => a.year - b.year || ORDER.indexOf(a.why) - ORDER.indexOf(b.why) || b.price - a.price || text(a.asset.name).localeCompare(text(b.asset.name)));
  const years = Array.from({ length: PLAN_YEARS }, (_, i) => {
    const own = items.filter(item => item.year === first + i);
    return { year: first + i, count: own.length, cost: own.reduce((sum, item) => sum + item.price, 0), noPrice: own.filter(item => !item.price).length };
  });
  return { years, items, later, unplanned };
}

export interface PlanGroup extends PlanItem { key: string; name: string; ids: string[]; total: number }
/** The same thing for the same reason and price is one line: "Kayak, 4 pieces". */
export function planGroups(items: PlanItem[]): PlanGroup[] {
  const groups = new Map<string, PlanGroup>();
  for (const item of items) {
    const name = text(item.asset.name) || text(item.asset.id), key = [item.year, item.why, item.date, item.figure, item.price, name].join('|');
    const group = groups.get(key);
    if (group) { group.ids.push(text(item.asset.id)); group.total += item.price; } else groups.set(key, { ...item, key, name, ids: [text(item.asset.id)], total: item.price });
  }
  return [...groups.values()];
}

const WHY: Record<PlanWhy, (item: PlanItem) => string> = {
  must: item => item.date ? `Last day of use ${item.date}` : 'Use limit reached', cost: item => `Repairs so far are ${item.figure}% of the price`, worn: item => `Health ${item.figure} of 100`, life: item => `Planned life ends ${item.date}`, own: () => 'Year set by the Assets team',
};
const aed = (n: number) => `AED ${n.toLocaleString('en-US')}`;
/** Every asset of the plan, for Finance. */
export function replacementTable(plan: Plan): ReportTable {
  return {
    title: 'Asset replacement plan', orientation: 'landscape', headers: ['Year', 'Asset', 'Tag', 'Place', 'Reason', 'Price (AED)', 'Price from'],
    rows: plan.items.map(item => [item.year, text(item.asset.name), text(item.asset.assetTag) || text(item.asset.id), text(item.asset.location), WHY[item.why](item), item.price || null, num(item.asset.replacePrice) ? 'New price' : item.price ? 'What was paid' : 'No price yet']),
    summary: plan.years.map(row => ({ label: String(row.year), value: `${row.count} asset${row.count === 1 ? '' : 's'} · ${aed(row.cost)}${row.noPrice ? ` · ${row.noPrice} without a price` : ''}` })),
    notes: ['A plan for the budget talk. Nothing is ordered.', ...(plan.unplanned.length ? [`${plan.unplanned.length} assets are not in it: the register has no end of life for them.`] : [])],
  };
}
