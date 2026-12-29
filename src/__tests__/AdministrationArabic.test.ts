import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMINISTRATION_AR, administrationWordAr } from '@/i18n/administration-ar';
import { COMMON_AR, shellAr } from '@/i18n/shell-ar';
import { PAGES_AR } from '@/i18n/pages-ar';
import { ADMINISTRATION_PAGES } from '@/data/administration-navigation';

const at = (path: string) => window.history.pushState({}, '', path);
const known = (word: string) => shellAr(word) || COMMON_AR[word] || PAGES_AR[word] || null;

describe('Arabic on the Administration pages', () => {
  afterEach(() => at('/'));

  it('has a word for every page and tab', () => {
    at('/administration/letters');
    const words = ADMINISTRATION_PAGES.flatMap(page => [page.label, ...page.tabs.map(tab => tab.label)]);
    expect(words.filter(word => !administrationWordAr(word, known))).toEqual([]);
  });
  it('has a word for every sentence written in the pages', () => {
    const desk = 'src/components/modules/administration/desk/';
    const files = [...readdirSync(desk).filter(f => f.endsWith('.tsx')).map(f => desk + f), 'src/components/modules/organization/FromAdministration.tsx'];
    const words = files.flatMap(file => { const code = readFileSync(file, 'utf8').replace(/^import.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); return [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g), ...code.matchAll(/>([A-Z][^<>{}\n]+)</g)].map(m => m[1].replace(/\\'/g, "'")); }).filter(word => /^[A-Z].*[a-z]/.test(word));
    expect(words.length).toBeGreaterThan(900);
    // Not words of the page: keys, a time zone, a product name and the ready sentences of an English letter.
    const kept = ['Asia/Dubai', 'Enter', 'Escape', 'Excel', 'We hope for your kind approval.', 'Thank you for your cooperation.', 'Yours sincerely,', 'Whom it may concern'];
    expect([...new Set(words)].filter(word => !kept.includes(word) && !administrationWordAr(word, known, true))).toEqual([]);
  });
  it('holds only Arabic answers', () => {
    expect(Object.entries(ADMINISTRATION_AR).filter(([, ar]) => !/[\u0600-\u06FF]/.test(ar))).toEqual([]);
  });
  it('keeps the numbers, codes and names of a sentence', () => {
    at('/administration/letters');
    expect(administrationWordAr('3 working days', known)).toBe('3 أيام عمل');
    expect(administrationWordAr('Sent 28 Dec 2026', known)).toBe('أُرسل 28 ديسمبر 2026');
    expect(administrationWordAr('Letter from Fujairah Bank', known)).toBe('رسالة من Fujairah Bank');
    expect(administrationWordAr('FAC-LTR-OUT-2026-00044', known)).toBeNull();
    expect(administrationWordAr('AED 1,500 left', known)).toBe('المتبقي AED 1,500');
    expect(administrationWordAr('64 records, the newest first', known)).toBe('السجلات: 64، الأحدث أولًا');
    expect(administrationWordAr('3 waiting', known)).toBe('3 بالانتظار');
    expect(administrationWordAr('Marketing Mountain', known)).toBeNull();
    expect(administrationWordAr('Monday 28 December', known)).toBe('الاثنين 28 ديسمبر');
    expect(administrationWordAr('Wed 30', known)).toBe('الأربعاء 30');
    expect(administrationWordAr('Majlis · 5 people', known)).toBe('Majlis · \u200fالأشخاص: 5');
    expect(administrationWordAr('Road works near the camp', known)).toBeNull();
  });
  it('says "Left" as what remains only in the budget', () => {
    at('/administration/my-budget');
    expect(administrationWordAr('Left', known)).toBe('المتبقي');
    at('/administration/visitors');
    expect(administrationWordAr('Left', known)).toBe('غادر');
  });
  it('leaves the other departments alone', () => {
    at('/finance/budgets');
    expect(administrationWordAr('Left', known)).toBeNull();
  });
});
