import type { Rec, Status } from '@/lib/it-plan-rules';

/* What the reports page and the server share about the operational plan reports. */

export type ReportStatus = 'Draft' | 'Returned' | 'Waiting approval' | 'Approved' | 'Replaced' | 'Cancelled';
export interface ReportCard {
  id: string; ref: string; period: string; type: string; version: number; status: ReportStatus; words: Rec;
  /** What the results suggest. */ swot: { strengths: string[]; weaknesses: string[] };
  score: number | null; due: number; counts: Partial<Record<Status, number>>;
  /** Below target without a reason: the report cannot be sent. */ unexplained: string[];
  missing: string[]; preparedBy: string; preparedName: string; createdAt: string; sentAt: string; approver: string; approverName: string; decidedAt: string; note: string; updatedAt: string;
  /** A monthly report inside this period was corrected after this one was approved. */ outdated: boolean;
  history: { title: string; meta: string }[];
}
export const PREPARER_TITLE = 'مسؤول شعبة تقنية المعلومات والتحول الرقمي';
export const APPROVER_TITLE = 'رئيس قسم الخدمات المساندة';

export const typeOf = (period: string) => period.length === 4 ? 'Annual' : period[5] === 'Q' ? 'Quarterly' : period[5] === 'H' ? 'Semi-annual' : 'Monthly';
const lang = (ar: boolean) => ar ? 'ar-AE-u-nu-latn' : 'en-GB';
export function periodName(period: string, ar = false): string {
  const year = period.slice(0, 4);
  const type = typeOf(period);
  if (type === 'Annual') return ar ? `عام ${year}` : `Year ${year}`;
  const n = Number(period[6]);
  if (type === 'Quarterly') return ar ? `الربع ${['الأول', 'الثاني', 'الثالث', 'الرابع'][n - 1]} ${year}` : `Quarter ${n}, ${year}`;
  if (type === 'Semi-annual') return ar ? `النصف ${['الأول', 'الثاني'][n - 1]} ${year}` : `Half ${n}, ${year}`;
  return new Date(`${period}-01T00:00:00Z`).toLocaleDateString(lang(ar), { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
/** Every period of a year that has ended before this day, the newest first. */
export function endedPeriods(year: number, today: string): string[] {
  const all = [...Array.from({ length: 12 }, (_, i) => [`${year}-${String(i + 1).padStart(2, '0')}`, i + 1] as const), ...[1, 2, 3, 4].map(n => [`${year}-Q${n}`, n * 3] as const), ...[1, 2].map(n => [`${year}-H${n}`, n * 6] as const), [String(year), 12] as const];
  const now = `${today.slice(0, 7)}`;
  return all.filter(([, end]) => `${year}-${String(end).padStart(2, '0')}` < now).sort((a, b) => b[1] - a[1]).map(([key]) => key);
}
