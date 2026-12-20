/* Shared read-only view model over ERPRequest records for the home and the
   overview. It only classifies existing statuses for display; it never
   changes a request or its workflow. */

const DONE = new Set(['Completed', 'Approved', 'Rejected', 'Resolved', 'Closed', 'Cancelled', 'Done', 'Payment Completed']);
const RETURNED = new Set(['Returned for Correction', 'Returned', 'Reopened']);

export type ReqGroup = 'pending' | 'returned' | 'progress' | 'done';

export function reqGroup(r: any): ReqGroup {
  const st = String(r?.status || '');
  if (DONE.has(st)) return 'done';
  if (RETURNED.has(st)) return 'returned';
  if (r?.managerApproval === 'Pending' || /pending|under review|submitted|new/i.test(st)) return 'pending';
  return 'progress';
}

export const STATUS_LABEL: Record<ReqGroup, { ar: string; en: string; cls: string }> = {
  pending: { ar: 'بانتظار الاعتماد', en: 'Waiting for approval', cls: 'amb' },
  returned: { ar: 'معاد للتعديل', en: 'Returned for changes', cls: 'blu' },
  progress: { ar: 'قيد التنفيذ', en: 'In progress', cls: 'gry' },
  done: { ar: 'مكتمل', en: 'Complete', cls: 'grn' },
};

export function lastTouch(r: any): number {
  const h = r?.history || [];
  const d = h.length ? h[h.length - 1].date : r?.date;
  const t = Date.parse(d || '');
  return Number.isFinite(t) ? t : 0;
}

export function isOverdue(r: any, now: Date): boolean {
  if (reqGroup(r) === 'done') return false;
  if (r?.slaDeadline) {
    const t = Date.parse(r.slaDeadline);
    return Number.isFinite(t) && t < now.getTime();
  }
  /* A due date is a whole day: it is overdue only from the next day. */
  if (r?.dueDate) return String(r.dueDate).slice(0, 10) < now.toISOString().slice(0, 10);
  return false;
}

export function holderOf(r: any): string {
  if (r?.managerApproval === 'Pending' && r?.managerName) return r.managerName;
  return r?.assignedName || r?.officerName || r?.targetDept || '—';
}

/** Arabic counted noun: 1, 2, 3–10, 11+. */
export function plural(n: number, lang: 'ar' | 'en', one: string, two: string, few: string, many: string, enOne?: string, enMany?: string): string {
  if (lang === 'en') return `${n} ${n === 1 ? (enOne || '') : (enMany || '')}`.trim();
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function fmtAge(t: number, now: Date, ar: boolean): string {
  if (!t) return '';
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000));
  if (mins < 60) return ar ? (mins <= 1 ? 'الآن' : `منذ ${plural(mins, 'ar', 'دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة')}`) : (mins <= 1 ? 'just now' : `${mins} min ago`);
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return ar ? `منذ ${plural(hrs, 'ar', 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}` : `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return ar ? `منذ ${plural(days, 'ar', 'يوم', 'يومين', 'أيام', 'يومًا')}` : `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function daysBetween(a: number, b: number): number {
  return Math.max(0, (b - a) / 864e5);
}

/* Display names for department and category codes stored on requests.
   Provisional Arabic until the approved term base is issued; unknown
   codes are shown as stored. */
const DEPT_AR: Record<string, string> = { Finance: 'الموارد المالية', HR: 'شعبة الموارد البشرية', IT: 'شعبة تقنية المعلومات', Administration: 'الموارد الإدارية', Marketing: 'مكتب التسويق والفعاليات', Training: 'شعبة التدريب الفني', Strategy: 'مكتب التخطيط الاستراتيجي والأداء', Exploration: 'شعبة الاستكشاف', Projects: 'شعبة إدارة المشاريع', Services: 'شعبة التصاريح', Assets: 'الأصول' };
const CAT_AR: Record<string, string> = { Procurement: 'المشتريات', Leave: 'الإجازات', 'IT Support': 'الدعم التقني', Administration: 'الشؤون الإدارية', Finance: 'المالية', Training: 'التدريب', Design: 'التصميم والمحتوى', LPO: 'أوامر الشراء', Letter: 'المراسلات' };
export function deptName(code: string, ar: boolean): string { return ar ? (DEPT_AR[code] || code) : code; }
export function catName(code: string, ar: boolean): string { return ar ? (CAT_AR[code] || code) : code; }
