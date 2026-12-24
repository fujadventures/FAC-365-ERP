import { describe, expect, it } from 'vitest';
import { VIEW_MAP } from '@/components/modules/StrategyPlatform';
import { OPS_FRAMEWORK_SEED } from '@/data/ops_framework';
import { STRATEGY_OLD_VIEWS, STRATEGY_SIDEBAR_VIEWS, strategySidebarSection } from '@/data/strategy-navigation';
import { buildStrategy } from '@/lib/dept-dash/people-plans';
import { oldLines } from '@/lib/strategy-import';
import { goalStage, kpiFace, lastWorkingDay, periodLabel, periodOf, reachedPct, riskLevel, shiftPeriod } from '@/lib/strategy-rules';

describe('Strategy navigation', () => {
  it('has the pages of the approved design, in its order, each with a vector icon', () => {
    expect(STRATEGY_SIDEBAR_VIEWS.map(view => view.id)).toEqual(['goals', 'initiatives', 'kpis-strategic', 'kpis-enter-readings', 'risks', 'excellence', 'processes', 'reviews', 'reports']);
    for (const view of STRATEGY_SIDEBAR_VIEWS) { expect(view.icon).toContain('<svg'); expect(VIEW_MAP['strategy-' + view.id]).toBe(view.id); }
  });
  it('opens the matching new page for every older address', () => {
    for (const [old, page] of Object.entries(STRATEGY_OLD_VIEWS)) { expect(VIEW_MAP['strategy-' + old]).toBe(page); expect(strategySidebarSection(old)).toBe(page); }
    expect(strategySidebarSection('nothing')).toBe('dashboard');
  });
});

describe('Figures', () => {
  const kpi = { id: 'K', targetValue: 100, unit: 'Number', frequency: 'Monthly', measure: 'total', direction: 'higher' };
  it('names periods by their last month', () => {
    expect([periodOf('2026-11-03', 'Quarterly'), periodOf('2026-11-03', 'Annual'), shiftPeriod('2026-03', -1, 'Quarterly')]).toEqual(['2026-12', '2026-12', '2025-12']);
    expect(periodLabel('2026-12', 'Quarterly')).toMatch(/Q4/);
    expect(lastWorkingDay('2026-10')).toBe('2026-10-30');
  });
  it('adds up a year, and says nothing without a reading', () => {
    const face = kpiFace(kpi, [{ period: '2026-01', value: 10 }, { period: '2026-02', value: 20 }, { period: '2025-12', value: 900 }], '2026-03-01');
    expect(face.actual).toBe(30);
    expect(kpiFace(kpi, [], '2026-03-01')).toMatchObject({ actual: null, reached: null, status: 'No reading' });
  });
  it('reads a lower-is-better target the right way round', () => expect([reachedPct(5, 10, true), reachedPct(20, 10, true), reachedPct(0, 0, true)]).toEqual([100, 50, 100]));
  it('compares a goal with the time that has passed', () => {
    const goal = { status: 'Active', startDate: '2026-01-01', endDate: '2027-01-01' };
    expect([goalStage(goal, 50, '2026-07-02'), goalStage(goal, 30, '2026-07-02'), goalStage(goal, 5, '2026-07-02'), goalStage(goal, null, '2026-07-02')]).toEqual(['On track', 'At risk', 'Behind', 'Not measured']);
    expect([riskLevel(12), riskLevel(5), riskLevel(4)]).toEqual(['High', 'Medium', 'Low']);
  });
});

describe('Old browser records', () => {
  it('leaves the starting lists behind and brings what somebody typed', () => {
    expect(oldLines('sp_ops_framework', JSON.stringify(OPS_FRAMEWORK_SEED))).toEqual([]);
    expect(oldLines('sp_goals', JSON.stringify([{ id: '1', title: 'Typed goal' }]))).toMatchObject([{ register: 'Goals', title: 'Typed goal' }]);
    expect(oldLines('strat_calendar', JSON.stringify([{ id: '1', title: 'Board day', date: '2026-01-02' }]))).toMatchObject([{ register: 'Calendar', title: 'Board day' }]);
  });
  it('survives a broken copy', () => { for (const bad of [null, '', '{', '[1,null]']) expect(oldLines('sp_goals', bad)).toEqual([]); });
});

describe('Strategy dashboard', () => {
  const empty = { goals: [], initiatives: [], kpis: [], readings: [], updates: [], reminders: [], auto: {}, targets: [], risks: [], actions: [], criteria: [], evidence: [], assessments: [], processes: [], reviews: [], changes: [] };
  const goal = { id: 'SG-01', title: 'Live goal', status: 'Active', level: 'Strategic', startDate: '2026-01-01', endDate: '2026-12-31' };
  const plan = { ...empty,
    changes: [{ id: 'C1', refId: 'SG-01', status: 'Waiting approval', waitingFor: 'Strategy review', sentBy: 'sho' }],
    criteria: [{ key: 'GEM-1:2026', name: 'Vision', status: 'Waiting approval', waitingFor: 'Strategy review', sentBy: 'ram' }],
    processes: [{ id: 'P1', name: 'Permit', status: 'Waiting approval', waitingFor: 'Owner check', owner: 'bai' }],
    reviews: [{ id: 'R1', title: 'Q4', minutesWaiting: true, chair: 'omar', minutesBy: 'sho' }],
    goals: [goal, { ...goal, id: 'UG-01', level: 'Department' }, { ...goal, id: 'SG-02', title: 'Draft goal', status: 'Draft' }, { ...goal, id: 'SG-03', title: 'Waiting goal', status: 'Waiting approval', waitingFor: 'Strategy review', sentBy: 'sho' }],
    initiatives: [{ id: 'INI-1', goalId: 'SG-01', name: 'Slow one', status: 'In progress', done: 5, startDate: '2026-01-01', endDate: '2026-12-31' }],
    risks: [{ id: 'R1', name: 'Heat', status: 'Escalated' }] };
  const build = (username: string, dept: string, centre: boolean) => buildStrategy(() => [], { today: '2026-12-01', fiscalYear: 2026, centre, user: { username, name: '', dept, role: '' }, plan });
  it('counts only what is approved and works its status out', () => {
    const value = Object.fromEntries(build('bai', 'Strategy', false).kpis.map(card => [card.key, card.value]));
    expect(value).toMatchObject({ goals: 1, inits: 1, on: 0, behind: 1, updated: 0, perf: null });
  });
  it('asks each person only for their own decisions, never for what they sent', () => {
    expect(build('bai', 'Strategy', false).decisions.map(item => item.go)).toEqual(['/strategy/goals', '/strategy/goals', '/strategy/excellence', '/strategy/processes']);
    expect(build('sho', 'Strategy', false).decisions.map(item => item.go)).toEqual(['/strategy/excellence']);
    expect(build('omar', 'Management', true).decisions.map(item => item.go)).toEqual(['/strategy/risks', '/strategy/reviews']);
  });
});
