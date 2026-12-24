import { describe, expect, it } from 'vitest';
import { VIEW_MAP } from '@/components/modules/Exploration';
import { getAllowedModules } from '@/data/constants';
import { EXPLORATION_LEGACY } from '@/data/exploration-legacy';
import { EXPLORATION_OLD_VIEWS, EXPLORATION_SIDEBAR_VIEWS, explorationSidebarSection } from '@/data/exploration-navigation';
import { buildExploration } from '@/lib/dept-dash/field';
import type { DeptCtx, Row } from '@/lib/dept-dash/core';
import { oldRows } from '@/lib/exploration-import';

describe('Exploration navigation', () => {
  it('has the pages of the approved design, in its order, each with a vector icon', () => {
    expect(EXPLORATION_SIDEBAR_VIEWS.map(view => view.id)).toEqual(['missions', 'tracking', 'sites', 'petroglyphs', 'reports', 'incidents', 'warnings', 'team', 'kit', 'approvals', 'analytics', 'my-budget']);
    for (const view of EXPLORATION_SIDEBAR_VIEWS) { expect(view.icon).toContain('<svg'); expect(VIEW_MAP['exploration-' + view.id]).toBe(view.id); }
    expect(VIEW_MAP.exploration).toBe('dashboard');
  });
  it('opens the matching new page for every older address', () => {
    for (const [old, page] of Object.entries(EXPLORATION_OLD_VIEWS)) { expect(VIEW_MAP['exploration-' + old]).toBe(page); expect(explorationSidebarSection(old)).toBe(page); }
    expect(explorationSidebarSection('nothing')).toBe('dashboard');
  });
  it('gives Finance the approvals page only', () => {
    expect(getAllowedModules('Finance', 'Manager')).toContain('exploration-approvals');
    expect(getAllowedModules('Finance', 'Manager')).not.toContain('exploration');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('exploration-approvals');
  });
});

describe('Old browser records', () => {
  const samples = EXPLORATION_LEGACY.find(item => item.name === 'missions')!.samples;
  it('leaves the untouched samples behind and brings what somebody typed or changed', () => {
    const changed = { ...samples[1], title: 'Changed by hand' };
    const own = { id: 'MIS-X1', title: 'Typed by hand' };
    expect(oldRows(JSON.stringify([samples[0], changed, own]), samples)).toEqual([changed, own]);
    expect(oldRows(JSON.stringify(samples), samples)).toEqual([]);
  });
  it('survives a broken copy', () => { for (const bad of [null, '', '{', '{"a":1}', '[1,null]']) expect(oldRows(bad, samples)).toEqual([]); });
});

describe('Exploration dashboard', () => {
  const ctx = { today: '2026-12-24', fiscalYear: 2026, centre: true, user: { username: 'x', name: 'X', dept: 'Exploration', role: 'Manager' } } as DeptCtx;
  const run = (tables: Record<string, Row[]>) => buildExploration(table => tables[table] || [], ctx);
  const value = (data: ReturnType<typeof run>, key: string) => data.kpis.find(k => k.key === key)?.value;
  it('counts from the registers and says so when they are empty', () => {
    const empty = run({});
    expect(empty.note).toBeTruthy();
    expect(empty.kpis).toHaveLength(7);
    const old = new Date(Date.now() - 3 * 3600000).toISOString();
    const data = run({
      exploration_missions: [{ id: 'M1', title: 'A', status: 'In the field', startDate: '2026-12-23', endDate: '2026-12-25' }, { id: 'M2', title: 'B', status: 'In approval', startDate: '2026-12-30', endDate: '2026-12-31', data: '{"waitingSince":"2026-12-20T08:00:00Z"}' }],
      exploration_sites: [{ id: 'S1', name: 'Ridge', status: 'Surveyed', distance: 4 }, { id: 'S2', name: 'Cave', status: 'Closed', distance: 1 }],
      exploration_petroglyphs: [{ id: 'F1', name: 'Panel', data: '{"status":"Needs protection","latitude":25.12345}' }],
      exploration_records: [{ id: 'T1', kind: 'team', data: JSON.stringify({ status: 'Out', startedAt: old, checkEvery: 1 }) }, { id: 'I1', kind: 'incident', data: '{"kind":"Near miss","status":"Reported"}' }],
    });
    expect([value(data, 'field'), value(data, 'next'), value(data, 'late'), value(data, 'routes'), value(data, 'closed'), value(data, 'finds'), value(data, 'inc')]).toEqual([1, 1, 1, 2, 1, 1, 1]);
    expect(data.decisions.map(d => d.go)).toEqual(['/exploration/approvals']);
    expect(data.note).toBeNull();
    expect(JSON.stringify(data)).not.toContain('25.12345');
  });
});
