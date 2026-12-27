import { describe, expect, it } from 'vitest';
import { DEPT_NAMES } from '@/lib/dept-dash/names';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { NAV_ITEMS } from '@/data/constants';
import { officialEn, shellAr } from '@/i18n/shell-ar';

const TODAY = '2026-12-28';
describe('the name at the top of a department dashboard', () => {
  it.each(Object.keys(DEPT_DASHBOARDS))('%s: is the name the sidebar shows, in both languages', dept => {
    const label = NAV_ITEMS.find(m => m.id === dept)!.label;
    const en = officialEn(label) || label;
    const { title, office } = DEPT_NAMES[dept];
    // Marketing and Events share one office: the office stands under the name, so the two pages can be told apart.
    if (office) expect(office.en).toBe('Marketing & Events Office');
    else expect(title).toEqual({ en, ar: shellAr(label) });
    const data = DEPT_DASHBOARDS[dept].build(() => [], { today: TODAY, fiscalYear: 2026, centre: true, user: { username: 'u', name: 'U', dept: 'Management', role: 'Manager' } } as never);
    expect(data.title).toEqual(title);
  });
  it('is different on every page', () => {
    const all = Object.values(DEPT_NAMES).flatMap(n => [n.title.en, n.title.ar]);
    expect(new Set(all).size).toBe(all.length);
  });
});
