import { describe, expect, it } from 'vitest';
import { helpsOf, mapGoals, mayHelp, rowOf, startHere, strategySvg } from '@/lib/strategy-map';

const g = (id: string, pillar: string, helps: string[] = [], more = {}) => ({ id, title: `Goal ${id}`, level: 'Strategic', status: 'Active', pillar, helps, ...more });
const money = g('M', 'Financial Sustainability');
const visit = g('V', 'Distinctive Visitor Experience', ['M']);
const work = g('W', 'Safety & Compliance', ['V']);
const digital = g('D', 'Digital & Data', ['W']);
const all = [money, visit, work, digital];

describe('the strategy map', () => {
  it('puts each pillar in one of the four rows', () => {
    expect(all.map(rowOf)).toEqual([0, 1, 2, 3]);
    expect([rowOf(g('H', 'Destination & Heritage')), rowOf(g('P', 'People, Governance & Excellence')), rowOf(g('X', 'Something else'))]).toEqual([2, 3, -1]);
  });
  it('holds only strategic goals in force', () => {
    expect(mapGoals([...all, g('1', 'Digital & Data', [], { level: 'Department' }), g('2', 'Digital & Data', [], { status: 'Draft' }), g('3', 'Digital & Data', [], { status: 'Closed' })]).map(x => x.id)).toEqual(['M', 'V', 'W', 'D']);
  });
  it('lets a goal help only a goal in a row above it', () => {
    expect([mayHelp(digital, money), mayHelp(work, visit), mayHelp(money, visit), mayHelp(visit, visit)]).toEqual([true, true, false, false]);
    expect(helpsOf(g('Q', 'Safety & Compliance', ['V', 'D', 'gone', 'V']), all).map(x => x.id)).toEqual(['V']);
  });
  it('names the lowest goal that is behind and everything it holds back', () => {
    const stage = (behind: string[], risk: string[] = []) => (x: Record<string, unknown>) => behind.includes(String(x.id)) ? 'Behind' : risk.includes(String(x.id)) ? 'At risk' : 'On track';
    expect(startHere(all, stage(['V', 'W']))).toMatchObject({ goal: { id: 'W' }, stage: 'Behind', holds: [{ id: 'V' }, { id: 'M' }] });
    expect(startHere(all, stage(['M'], ['D']))).toMatchObject({ goal: { id: 'M' }, holds: [] });
    expect(startHere(all, stage([], ['D']))).toMatchObject({ goal: { id: 'D' }, stage: 'At risk' });
    expect(startHere(all, stage([]))).toBeNull();
  });
  it('draws one page to print, with names made safe', () => {
    const svg = strategySvg([money, { ...visit, title: 'Visitors <b>& more' }], () => ({ stage: 'Behind', note: '54% of the target' }), word => word);
    expect(svg).toContain('Visitors &lt;b&gt;&amp; more');
    expect(svg).not.toContain('<b>');
    expect(svg.match(/marker-end/g)).toHaveLength(1);
    for (const row of ['Money', 'Visitors', 'How we work', 'People and systems']) expect(svg).toContain(row);
  });
});
