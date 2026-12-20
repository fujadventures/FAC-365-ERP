/**
 * Strategy KPI rules shared by the server and the screens.
 * Pure functions only - the job-description data is read on the server.
 */

export const STRATEGY_PILLARS = [
  { id: 'experience', label: 'Distinctive Visitor Experience' },
  { id: 'destination', label: 'Destination & Heritage' },
  { id: 'safety', label: 'Safety & Compliance' },
  { id: 'finance', label: 'Financial Sustainability' },
  { id: 'people', label: 'People, Governance & Excellence' },
  { id: 'digital', label: 'Digital & Data' },
] as const;

export type StrategyPillar = (typeof STRATEGY_PILLARS)[number]['id'];

export const pillarLabel = (id: string) =>
  STRATEGY_PILLARS.find(pillar => pillar.id === id)?.label ?? id;

/** Stable short hash so the same KPI text always gets the same code. */
export function shortHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash.toString(36).padStart(7, '0').slice(0, 7);
}

/** Same KPI written twice on two cards must collapse to one catalogue record. */
export function normalizeKpiText(text: string): string {
  return String(text || '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.。،,;؛]+$/g, '')
    .trim();
}

export function kpiCode(text: string): string {
  return 'KPI-' + shortHash(normalizeKpiText(text));
}

const KEYWORDS: [StrategyPillar, RegExp][] = [
  ['digital', /تقنية|أنظمة|نظام |شبكات|شبكة|أمن المعلومات|سيبراني|نسخ احتياطي|تراخيص|اشتراكات|الموقع الإلكتروني|تطبيقات|رقمي|التحول الرقمي|قواعد البيانات|البيانات\d|خوادم|دعم فني/i],
  ['safety', /سلامة|حادث|حوادث|اشتراطات|تصاريح|تأمينية|مخالف|مخالفات|تفتيش|مفتش|معايير|الطوارئ|الأزمات|أزمة|إخلاء|مخاطر|الحماية الشخصية/i],
  ['destination', /مسار|مسارات|المواقع|موقع |الاستكشاف|المشاريع|مشروع |الصيانة|البنية التحتية|الجاهزية|بيئي|بيئية|خرائط|إحداثيات|طلعات|طلاة|المقاول|استلام|الميدانية|المرافق|التجهيزات|المعدات/i],
  ['experience', /تسويق|الفعاليات|فعالية|الجمهور|الزوار|المحتوى|الهوية|الرعاية|الإعلام|الاتصال|التصوير|التصاميم|الحملات|الترويج|المشاركين|المهرجان|المعارض|الرضا/i],
  ['finance', /الموازنة|المالية|مشتريات|العقود|المورد|فاتورة|فواتير|الصرف|القبض|البنكي|التسوية|الأصول|الجرد|العهد|إهلاك|التدقيق|الحسابات|السلف|الالتزامات|الإنفاق|التكلفة|الإيرادات/i],
  ['people', /الموارد البشرية|الموظف|الموظفين|الملفات|الحضور|الإجازات|التدريب|التقييم|الأداء|الوظائف|الترقية|النقل|الإقامات|تصاريح عمل|التعيين|الاستقطاب|الشهادات|الكفاءات|الحوكمة|الامتثال|السياسات|الإجراءات|الجودة|التميز|الاستراتيجية|الخطط|المؤشرات|التقارير|الاجتماعات|محاضر|المراسلات|الوثائق|الأرشيف|المتعاملين/i],
];

const UNIT_PILLARS: [RegExp, StrategyPillar][] = [
  [/التسويق/, 'experience'],
  [/التخطيط/, 'people'],
  [/الخدمات المساندة/, 'finance'],
  [/تطوير البنية/, 'destination'],
  [/الرقابة/, 'safety'],
];

/** Which of the six pillars an official KPI serves. */
export function pillarForKpi(text: string, unit = ''): StrategyPillar {
  if (/تصاريح العمل|الإقامات/.test(text)) return 'people';
  for (const [pillar, pattern] of KEYWORDS) if (pattern.test(text)) return pillar;
  for (const [pattern, pillar] of UNIT_PILLARS) if (pattern.test(unit)) return pillar;
  return 'people';
}

/**
 * Achievement of a target. Higher-is-better KPIs reach 100% at the target;
 * lower-is-better ones (violations, response time) reach 100% at it as well.
 */
export function achievementPct(value: number, target: number, direction: 'higher' | 'lower' = 'higher'): number {
  const v = Number(value), t = Number(target);
  if (!Number.isFinite(v) || !Number.isFinite(t) || t <= 0) return 0;
  if (direction === 'lower') {
    if (v <= 0) return 100;
    return Math.min(999, Math.round((t / v) * 100));
  }
  return Math.max(0, Math.min(999, Math.round((v / t) * 100)));
}

export type RagTone = 'ok' | 'at' | 'cr' | 'nu';

/** Green at or above target, amber from 75%, red below, grey without a reading. */
export function ragOf(achievement: number | null | undefined): RagTone {
  if (achievement === null || achievement === undefined || Number.isNaN(Number(achievement))) return 'nu';
  const value = Number(achievement);
  if (value >= 100) return 'ok';
  if (value >= 75) return 'at';
  return 'cr';
}

export const RAG_LABELS: Record<RagTone, string> = { ok: 'On target', at: 'At risk', cr: 'Off target', nu: 'No reading' };

/** A reading period is a month (2026-12) or a day (2026-12-14). */
export function isValidPeriod(period: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(String(period || ''));
}

export const trendOf = (previous: number, next: number): 'up' | 'down' | 'stable' =>
  next > previous ? 'up' : next < previous ? 'down' : 'stable';
