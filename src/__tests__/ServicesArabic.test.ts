import { afterEach, describe, expect, it } from 'vitest';
import { PAGES_AR } from '@/i18n/pages-ar';
import { COMMON_AR, shellAr } from '@/i18n/shell-ar';
import { pageWordAr, SERVICES_AR, TEMPLATE_AR } from '@/i18n/services-ar';
import { SERVICE_SIDEBAR_VIEWS } from '@/data/services-navigation';
import { CHECKLISTS, DOCUMENTS, PERMIT_FLOW, PERMIT_TYPES } from '@/lib/services-rules';

const at = (path: string) => window.history.pushState({}, '', path);
/** The words the frame and the older pages already had. */
const known = (word: string) => shellAr(word) || COMMON_AR[word] || PAGES_AR[word] || null;

describe('Arabic on the Services pages', () => {
  afterEach(() => at('/'));

  it('has a word for every page, permit type, step and document', () => {
    at('/services/permits');
    const words = [...SERVICE_SIDEBAR_VIEWS.map(view => view.label), ...PERMIT_TYPES, ...PERMIT_FLOW, ...Object.values(DOCUMENTS).flat()];
    expect(words.filter(word => !(pageWordAr(word, known) ?? known(word)))).toEqual([]);
  });
  it('has a word for every point of every site check', () => {
    at('/services/inspections');
    const words = Object.entries(CHECKLISTS).flatMap(([name, points]) => [`${name} check`, ...points]);
    expect(words.filter(word => !pageWordAr(word, known))).toEqual([]);
  });
  it('holds only Arabic answers', () => {
    expect(Object.entries({ ...TEMPLATE_AR, ...SERVICES_AR }).filter(([, ar]) => !/[\u0600-\u06FF]/.test(ar))).toEqual([]);
  });
  it('keeps the numbers, dates and names of a sentence', () => {
    at('/services/permits');
    expect(pageWordAr('PRM-2026-001 is waiting for the document check')).toContain('PRM-2026-001');
    expect(pageWordAr('Filming · Drone film')).toBe('تصوير · Drone film');
    expect(pageWordAr('2 holders')).toBe('أصحاب التصاريح: 2');
    expect(pageWordAr('Applied → Issued', known)).toBe('مُقدَّم ← صادر');
    expect(pageWordAr('Event check · Race Makers', known)).toBe('تفتيش فعالية في الموقع · Race Makers');
    expect(pageWordAr('2 violations in 12 months, Failed the last check', known)).toBe('المخالفات في 12 شهرًا: 2، لم ينجح في آخر تفتيش');
    expect(pageWordAr('Permit is shown; Waste is collected', known)).toBe('التصريح معروض؛ النفايات مجموعة');
    expect(pageWordAr('Wadi A, Beach B')).toBeNull();
    expect(pageWordAr('Insurance, Beach B')).toBeNull();
  });
  it('leaves short Services words alone in other departments', () => {
    at('/finance/approvals');
    expect(pageWordAr('Fine')).toBeNull();
    expect(pageWordAr('Free')).toBeNull();
    expect(pageWordAr('Customise')).toBe('تخصيص');
    expect(pageWordAr('Guide Licences')).toBe('رخص المرشدين');
  });
});
