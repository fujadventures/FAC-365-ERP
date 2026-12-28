import type { L } from './core';

/**
 * The name at the top of each department dashboard and of its reports: the
 * official name, the same one the sidebar shows (DeptNames.test.ts compares them).
 */
const OFFICE: L = { en: 'Marketing & Events Office', ar: 'مكتب التسويق والفعاليات' };
export const DEPT_NAMES: Record<string, { title: L; /** Named under the title when two pages belong to one office. */ office?: L }> = {
  assets: { title: { en: 'Asset Management', ar: 'إدارة الأصول' } },
  events: { title: { en: 'Events', ar: 'الفعاليات' }, office: OFFICE },
  hr: { title: { en: 'Human Resources Unit', ar: 'شعبة الموارد البشرية' } },
  finance: { title: { en: 'Financial Resources', ar: 'الموارد المالية' } },
  administration: { title: { en: 'Administrative Resources', ar: 'الموارد الإدارية' } },
  projects: { title: { en: 'Project Management Unit', ar: 'شعبة إدارة المشاريع' } },
  it: { title: { en: 'Information Technology Unit', ar: 'شعبة تقنية المعلومات' } },
  marketing: { title: { en: 'Marketing', ar: 'التسويق' }, office: OFFICE },
  services: { title: { en: 'Permits Unit', ar: 'شعبة التصاريح' } },
  destination: { title: { en: 'Destination Admin', ar: 'إدارة الوجهات' } },
  exploration: { title: { en: 'Exploration Unit', ar: 'شعبة الاستكشاف' } },
  strategy: { title: { en: 'Strategic Planning & Performance Office', ar: 'مكتب التخطيط الاستراتيجي والأداء' } },
  training: { title: { en: 'Technical Training Unit', ar: 'شعبة التدريب الفني' } },
};

/** The short everyday name, for a small card or a line of the morning report. */
export const SHORT_NAMES: Record<string, [string, string]> = {
  destination: ['Destinations', 'الوجهات'], events: ['Events', 'الفعاليات'], exploration: ['Exploration', 'الاستكشاف'], marketing: ['Marketing', 'التسويق'], assets: ['Assets', 'الأصول'],
  finance: ['Finance', 'المالية'], hr: ['People', 'الموظفون'], training: ['Training', 'التدريب'], services: ['Permits', 'التصاريح'], projects: ['Projects', 'المشاريع'],
  it: ['IT', 'التقنية'], administration: ['Admin', 'الإدارية'], strategy: ['Strategy', 'الاستراتيجية'],
};
