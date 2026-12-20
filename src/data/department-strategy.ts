/**
 * Which official role cards each ERP department answers to, so the strategy
 * strip on a department page can show that department's own KPIs.
 * Titles are the approved titles from the CFA-HR job-description cards.
 */

export interface DepartmentStrategy {
  module: string;
  label: string;
  roles: string[];
}

export const DEPARTMENT_STRATEGY: DepartmentStrategy[] = [
  { module: 'dashboard', label: 'Director', roles: ['مدير المركز'] },
  { module: 'strategy', label: 'Strategy & Performance', roles: ['مدير مكتب التخطيط الاستراتيجي والأداء', 'أخصائي التخطيط الاستراتيجي', 'أخصائي جودة'] },
  { module: 'marketing', label: 'Marketing & Events', roles: ['مدير مكتب التسويق والفعاليات', 'تنفيذي أول تسويق وفعاليات', 'منسق فعاليات وتسويق', 'تنفيذي أول مصمم جرافيكي', 'مصور', 'أخصائي الاتصال الحكومي'] },
  { module: 'events', label: 'Marketing & Events', roles: ['مدير مكتب التسويق والفعاليات', 'تنفيذي أول تسويق وفعاليات', 'منسق فعاليات وتسويق'] },
  { module: 'finance', label: 'Finance', roles: ['رئيس قسم الخدمات المساندة', 'مسؤول شعبة الموارد المالية والإدارية', 'تنفيذي مالي وإداري', 'أخصائي أول مراقب حسابات'] },
  { module: 'hr', label: 'Human Resources', roles: ['مسؤول شعبة الموارد البشرية', 'تنفيذي موارد بشرية'] },
  { module: 'it', label: 'Information Technology', roles: ['مسؤول شعبة تقنية المعلومات', 'أخصائي شبكات وأمن معلومات'] },
  { module: 'assets', label: 'Assets', roles: ['أخصائي أصول', 'رئيس قسم الخدمات المساندة'] },
  { module: 'administration', label: 'Administration', roles: ['منسق مكتب مدير المركز', 'أخصائي أرشيف ووثائق'] },
  { module: 'projects', label: 'Projects', roles: ['رئيس قسم تطوير البنية التحتية', 'مسؤول شعبة إدارة المشاريع', 'تنفيذي أول مشاريع'] },
  { module: 'exploration', label: 'Exploration', roles: ['رئيس قسم تطوير البنية التحتية', 'مسؤول شعبة الاستكشاف', 'مستكشف'] },
  { module: 'destination', label: 'Destination & Site Maintenance', roles: ['رئيس قسم تطوير البنية التحتية', 'مسؤول شعبة صيانة المواقع', 'مشرف صيانة مواقع', 'فني صيانة مواقع'] },
  { module: 'services', label: 'Permits & Services', roles: ['رئيس قسم الرقابة والتنظيم', 'مسؤول شعبة التصاريح', 'تنفيذي أول تصاريح'] },
  { module: 'training', label: 'Technical Training', roles: ['رئيس قسم الرقابة والتنظيم', 'مسؤول شعبة التدريب الفني', 'مدرب فني'] },
];

export function departmentForModule(module: string | null | undefined): DepartmentStrategy | null {
  if (!module) return null;
  return DEPARTMENT_STRATEGY.find(entry => entry.module === module) ?? null;
}

export function rolesForModule(module: string | null | undefined): string[] {
  return departmentForModule(module)?.roles ?? [];
}

export interface StrategyStripKpi {
  name?: unknown;
  owner?: unknown;
  targetValue?: unknown;
  currentValue?: unknown;
  achievementPct?: unknown;
  rag?: unknown;
}

/** The KPIs owned by any of these roles, most urgent first. */
export function kpisForRoles<T extends StrategyStripKpi>(items: T[], roles: string[]): T[] {
  if (!roles.length) return [];
  const wanted = new Set(roles);
  const rank = (kpi: T) => {
    const tone = String(kpi.rag || 'nu');
    if (Number(kpi.targetValue) > 0) return tone === 'cr' ? 0 : tone === 'at' ? 1 : tone === 'ok' ? 2 : 3;
    return 4;
  };
  return items
    .filter(kpi => wanted.has(String(kpi.owner || '')))
    .sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)));
}
