import { ANNOUNCEMENT_CATEGORIES } from '@/lib/hr-relations-types';
import { JOURNEY_FOR, JOURNEY_STARTS, OWN_KINDS, STEP_KINDS, STEP_PAGES } from '@/lib/workspace-rules';
import { readdirSync, readFileSync } from 'fs';
import { afterEach, describe, expect, it } from 'vitest';
import { DASH_AR } from '@/i18n/dashboard-ar';
import { ORG_MENU_AR, ORGANIZATION_AR, orgWordAr } from '@/i18n/organization-ar';
import { PAGES_AR } from '@/i18n/pages-ar';
import { pageWordAr } from '@/i18n/services-ar';
import { COMMON_AR, shellAr } from '@/i18n/shell-ar';
import { ORGANIZATION_SIDEBAR_VIEWS } from '@/data/organization-navigation';
import { APPROVALS, COVERS, ORG_DEPARTMENTS, REPORT_GROUPS, REPORT_TYPES, SCHEDULES, WHO } from '@/lib/org-rules';

const at = (path: string) => window.history.pushState({}, '', path);
/** The words the other dictionaries already had, asked in the same order as on the page. */
const older = (word: string) => shellAr(word) || COMMON_AR[word] || DASH_AR[word] || PAGES_AR[word] || null;
const known = (word: string) => pageWordAr(word, older) ?? older(word);
const missing = (words: string[]) => [...new Set(words)].filter(word => !orgWordAr(word, known));
const PAGES = 'src/components/modules/organization/';

import { CHANGE_FIELDS, LEAVE_TYPES, LETTERS, MARITAL, RELATIONS } from '@/lib/hr-profile-rules';
import { PRIORITIES, questionsOf, STARTERS } from '@/lib/request-form';
import { PERIOD_WORD } from '@/lib/workspace-rules';

describe('Arabic on the Organization pages', () => {
  afterEach(() => at('/'));

  it('has a word for every page, department, service rule and report', () => {
    at('/reports');
    expect(missing([...ORGANIZATION_SIDEBAR_VIEWS.map(v => v.label), ...ORG_DEPARTMENTS.map(d => d.name), ...COVERS, ...WHO, ...APPROVALS, ...REPORT_GROUPS, ...SCHEDULES, ...REPORT_TYPES.flatMap(t => [t.name, t.about])])).toEqual([]);
  });
  it('has a word for every sentence written in the seven pages', () => {
    at('/requests');
    // The cards of Administration on the Approvals page have their words in its own list: AdministrationArabic.test.ts.
    const words = readdirSync(PAGES).filter(file => file !== 'FromAdministration.tsx').flatMap(file => {
      const code = readFileSync(PAGES + file, 'utf8').replace(/^import.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      return [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g), ...code.matchAll(/>([A-Z][^<>{}\n]+)</g)].map(m => m[1]).filter(word => /^[A-Z].*[a-z]/.test(word));
    });
    expect(words.length).toBeGreaterThan(400);
    expect(missing(words)).toEqual([]);
  });
  it('has a word for every question of the New request form', () => {
    at('/requests');
    const questions = Object.keys(STARTERS).flatMap(key => questionsOf({ dept: key.split('|')[0], name: key.split('|')[1], seeded: true, fields: 'Details' }).flatMap(q => [q.name, ...(q.options || [])]));
    expect(missing([...questions, ...PRIORITIES, 'Why is it urgent?', 'or', 'until', 'Search services', 'All departments'])).toEqual([]);
  });
  it('has a word for every sentence of My workspace', () => {
    at('/planner');
    const words = readdirSync('src/components/modules/workspace/').flatMap(file => [...readFileSync('src/components/modules/workspace/' + file, 'utf8').replace(/^import.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m => m[1]))
      .filter(word => /^[A-Z].*[a-z]/.test(word) && !['Daily report', 'New task', 'Due soon', 'On Hold', 'Completed', 'In Progress', 'Content-Disposition', 'Asia/Dubai'].includes(word));
    expect(words.length).toBeGreaterThan(60);
    expect(missing([...words, ...[...readFileSync('src/lib/workspace-server.ts', 'utf8').matchAll(/(?:more|from): '([A-Z][^']+)'/g)].map(m => m[1])])).toEqual([]);
    const shown = [...readFileSync('src/lib/workspace-hr.ts', 'utf8').matchAll(/'([A-Z][^'\n]*[a-z][^'\n]*)'/g)].map(m => m[1]);
    const profile = readFileSync('src/lib/hr-profile.ts', 'utf8');
    const refusals = [...profile.slice(profile.indexOf('/** The person\'s own leave.'), profile.indexOf('/** HR approves or refuses')).matchAll(/refuse\('([^']+)'/g)].map(m => m[1]);
    expect(refusals.length).toBeGreaterThan(15);
    expect(missing([...shown, ...refusals, ...Object.values(CHANGE_FIELDS), ...LEAVE_TYPES, ...LETTERS, ...MARITAL, ...RELATIONS, ...Object.values(PERIOD_WORD)])).toEqual([]);
    expect(orgWordAr('Weekly · Week 53 - 28 Dec 2026 to 03 Jan 2027', known)).toBe('أسبوعي · الأسبوع 53 · من 28 Dec 2026 إلى 03 Jan 2027');
    expect(orgWordAr('Monthly · December 2026', known)).toBe('شهري · ديسمبر 2026');
    expect(orgWordAr('3 days asked, only 2 left.', known)).toBe('الأيام المطلوبة: 3، والمتبقي 2 فقط.');
    const own = ['workspace-records', 'workspace-commands', 'workspace-calendar', 'workspace-updates', 'workspace-journeys'].flatMap(file => [...readFileSync(`src/lib/${file}.ts`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([A-Z][^'\n]*[a-z][^'\n]*)'/g)].map(m => m[1])).filter(word => !/^(INSERT|SELECT|DELETE|Alerts (muted|on again)|Daily email|(Passed|Revoked|Changed|Added|Opened)$)/.test(word));
    expect(missing([...own, ...OWN_KINDS, ...JOURNEY_FOR, ...JOURNEY_STARTS, ...STEP_KINDS, ...STEP_PAGES.map(page => page.label), ...ANNOUNCEMENT_CATEGORIES])).toEqual([]);
    at('/journeys');
    expect(orgWordAr('Open · due 3 Jan 2027 · ticks itself', known)).toBe('مفتوح · الموعد \u20663 Jan 2027\u2069 · تكتمل تلقائيًا');
    at('/calendar');
    expect(orgWordAr('Today · 10:00–11:00', known)).toBe('اليوم · 10:00–11:00');
    expect(orgWordAr('Services alerts are muted', known)).toBe('كُتمت تنبيهات الخدمات');
    expect(orgWordAr('Today · Sunday 27 Dec', known)).toBe('اليوم · الأحد 27 Dec');
    expect(orgWordAr('5 Jan 2027 · 3 days late', known)).toBe('5 Jan 2027 · أيام التأخير: 3');
  });
  it('has a word for every refusal of the server', () => {
    at('/requests');
    const words = ['src/lib/org-commands.ts', 'src/app/api/org/reassign/route.ts', 'src/app/api/approvals/delegations/route.ts'].flatMap(file => [...readFileSync(file, 'utf8').matchAll(/'([A-Z][^'\n]+\.)'/g)].map(m => m[1]));
    expect(words.length).toBeGreaterThan(70);
    expect(missing(words)).toEqual([]);
  });
  it('holds only Arabic answers', () => {
    expect(Object.entries({ ...ORG_MENU_AR, ...ORGANIZATION_AR }).filter(([, ar]) => !/[\u0600-\u06FF]/.test(ar || ''))).toEqual([]);
  });
  it('keeps the numbers, dates and names of a sentence', () => {
    at('/budget-management');
    const say = (text: string) => orgWordAr(text, known);
    expect(say('AED 5,000 is available in this line. This needs Finance and the General Manager.')).toBe('المتاح في هذا البند AED 5,000. يلزم اعتماد المالية والمدير العام.');
    expect(say('This needs Finance.')).toBe('يلزم اعتماد المالية.');
    expect(say('+AED 900 from IT (waiting)')).toBe('+AED 900 من تقنية المعلومات (قيد الانتظار)');
    expect(say('3 days · escalated')).toBe('الأيام: 3 · مُصعَّد');
    expect(say('2 days at Race Maker')).toBe('الأيام: 2 · لدى Race Maker');
    expect(say('1 Jan 2027 to 5 Jan 2027')).toBe('من 1 Jan 2027 إلى 5 Jan 2027');
    expect(say('IT does this. The due date is the day you need it. Approval: Manager → Department head.')).toBe('تتولاها تقنية المعلومات. تاريخ الاستحقاق هو اليوم الذي تحتاجها فيه. الاعتماد: المدير ← رئيس الإدارة.');
    expect(say('Service level: 3 working days.')).toBe('مستوى الخدمة بأيام العمل: 3.');
    expect(say('Only Finance can add its services.')).toBe('لا تُضاف خدمات المالية إلا من قِبل موظفيها.');
    expect(say('Set → Delegate accepts → Active → Ended')).toBe('تسجيل الغياب ← قبول المفوَّض ← ساري ← منتهٍ');
    expect(say('Race Makers · Beach B')).toBeNull();
    expect(say('Race Makers')).toBeNull();
    expect(say('28 Dec 2026 · 09:00–10:00')).toBe('\u206628 Dec 2026 · 09:00–10:00\u2069');
    expect(say('View Team away')).toBe('عرض غياب زميل');
    expect(say('Race Makers: Repeated problems')).toBeNull();
    expect(say('Available: AED 404K')).toBe('المتاح: AED 404K');
    expect(say('Salary certificate')).toBe('شهادة راتب');
    expect(say('Equipment Request (Exploration)')).toBe('طلب معدات (الاستكشاف)');
    expect(say('Approve · Approved (Manager)')).toBe('اعتمد · معتمد (المدير)');
    expect(say('Race Makers (Beach B)')).toBeNull();
    expect(say('Approved · Test Head')).toBe('معتمد · Test Head');
  });
  it('leaves short words alone elsewhere and on the old request screen', () => {
    for (const path of ['/finance/approvals', '/requests?legacy=1&open=R1', '/reports-old']) { at(path); expect(orgWordAr('Watch')).toBeNull(); }
    expect(orgWordAr('Service Catalogue')).toBe('دليل الخدمات');
  });
});
