import { describe, expect, it } from 'vitest';
import { departmentForModule, kpisForRoles, rolesForModule } from '@/data/department-strategy';

/* The mapping that lets each department page show its own official KPIs. */

describe('department strategy mapping', () => {
  it('maps a module to the approved role cards it answers to', () => {
    expect(rolesForModule('hr')).toContain('مسؤول شعبة الموارد البشرية');
    expect(rolesForModule('assets')).toContain('أخصائي أصول');
    expect(rolesForModule('services')).toContain('مسؤول شعبة التصاريح');
    expect(rolesForModule('training')).toContain('مدرب فني');
  });
  it('has no mapping for modules without a department', () => {
    expect(departmentForModule('planner')).toBeNull();
    expect(rolesForModule(null)).toEqual([]);
  });
  it('keeps only the KPIs owned by those roles, most urgent first', () => {
    const items = [
      { name: 'No target', owner: 'أخصائي أصول', targetValue: 0, rag: 'nu' },
      { name: 'On target', owner: 'أخصائي أصول', targetValue: 10, rag: 'ok', achievementPct: 120 },
      { name: 'At risk', owner: 'أخصائي أصول', targetValue: 10, rag: 'at', achievementPct: 80 },
      { name: 'Off target', owner: 'أخصائي أصول', targetValue: 10, rag: 'cr', achievementPct: 20 },
      { name: 'Someone else', owner: 'مصور', targetValue: 10, rag: 'cr' },
    ];
    const roles = rolesForModule('assets');
    const picked = kpisForRoles(items, roles).map(kpi => kpi.name);
    expect(picked).toEqual(['Off target', 'At risk', 'On target', 'No target']);
    expect(picked).not.toContain('Someone else');
  });
  it('returns nothing without roles', () => {
    expect(kpisForRoles([{ name: 'x', owner: 'any' }], [])).toEqual([]);
  });
});
