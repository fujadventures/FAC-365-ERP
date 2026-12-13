import {hasOrganizationAccess,isSystemAdministrator} from '@/lib/access-policy';
/**
 * Employee File Management — shared (isomorphic) document model.
 *
 * Pure functions only: no filesystem, no database, so this module is safe to
 * import from both client components and API routes.
 *
 * The legacy `employee_documents` rows used a 6-entry category list; those
 * values stay readable (see LEGACY_DOC_CATEGORIES) so no historical record is
 * orphaned. New uploads use the 10-category employee-file taxonomy.
 */

export const EMP_DOC_CATEGORIES = [
  'Personal Documents',
  'Employment Contracts and Appointment Letters',
  'HR and Official Documents',
  'Leave and Attendance Records',
  'Salary and Finance Documents',
  'Education, Qualifications and Training',
  'Performance Appraisals and KPIs',
  'Warnings and Disciplinary Records',
  'Medical and Occupational Documents',
  'Other Documents',
] as const;

export type EmpDocCategory = (typeof EMP_DOC_CATEGORIES)[number];

/** Categories used by the pre-existing document register. Read-only support. */
export const LEGACY_DOC_CATEGORIES = [
  'Identity Documents',
  'Employment Documents',
  'HR Documents',
  'Education',
] as const;

/** Everything the API accepts (so legacy rows can be edited without loss). */
export const ALL_DOC_CATEGORIES: string[] = [
  ...EMP_DOC_CATEGORIES,
  ...LEGACY_DOC_CATEGORIES.filter(c => !(EMP_DOC_CATEGORIES as readonly string[]).includes(c)),
];

/**
 * Documents whose contents are only visible to explicitly authorised users.
 * HR admin / Super Admin always see them; nobody else does by default.
 */
export const SENSITIVE_DOC_CATEGORIES: string[] = [
  'Personal Documents',
  'Salary and Finance Documents',
  'Warnings and Disciplinary Records',
  'Medical and Occupational Documents',
];

export function isSensitiveCategory(category: string): boolean {
  return SENSITIVE_DOC_CATEGORIES.includes(category);
}

export const MAX_EMPLOYEE_FILE_BYTES = 10 * 1024 * 1024;

/** Extension -> canonical MIME. Anything outside this list is rejected. */
export const ALLOWED_FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
};

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
}

export function formatFileSize(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/* ───────────────────────────── expiry status ───────────────────────────── */

export type EmployeeDocStatus = 'Valid' | 'Expiring Soon' | 'Expired' | 'No Expiry';

export const EXPIRING_SOON_DAYS = 60;

/** Days until expiry (negative = already expired). null when there is no date. */
export function daysToExpiry(expiryDate: string | null | undefined, todayISO?: string): number | null {
  if (!expiryDate) return null;
  const exp = new Date(`${String(expiryDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(exp.getTime())) return null;
  const base = new Date(`${(todayISO || new Date().toISOString().slice(0, 10))}T00:00:00Z`);
  return Math.round((exp.getTime() - base.getTime()) / 86400000);
}

export function docStatus(expiryDate: string | null | undefined, todayISO?: string): EmployeeDocStatus {
  const n = daysToExpiry(expiryDate, todayISO);
  if (n === null) return 'No Expiry';
  if (n < 0) return 'Expired';
  if (n <= EXPIRING_SOON_DAYS) return 'Expiring Soon';
  return 'Valid';
}

/* ───────────────────────────── access control ───────────────────────────── */

export interface DocViewer {
  username?: string;
  name?: string;
  role?: string;
  dept?: string;
  email?: string;
}

export interface DocSubject {
  empId: string;
  empEmail?: string;
  empDept?: string;
  category: string;
}

const HR_DEPTS = ['HR', 'Human Resources', 'Human Resource'];

/** Super Admin + HR department may create / replace / delete documents. A
 *  department Manager (e.g. Management) is not HR administration: they only
 *  read their own team's non-sensitive files. */
export function canManageEmployeeDocs(viewer: DocViewer | null | undefined): boolean {
  if (!viewer) return false;
  if (isSystemAdministrator(viewer)) return true;
  if (viewer.role === 'HR') return true;
  return !!viewer.dept && HR_DEPTS.includes(viewer.dept);
}

export function isFinanceViewer(viewer: DocViewer | null | undefined): boolean {
  return viewer?.dept === 'Finance' || viewer?.role === 'Finance';
}

/**
 * Read permission for one document.
 *
 *  Super Admin / HR   → everything
 *  Finance            → salary & finance documents only
 *  Manager            → own team's non-sensitive documents
 *  Employee           → own non-sensitive documents
 *
 * `teamEmpIds` is resolved server-side from users.managerUsername, so a
 * manager cannot widen their scope from the client.
 */
export function canViewEmployeeDoc(
  viewer: DocViewer | null | undefined,
  doc: DocSubject,
  opts: { ownEmpIds?: string[]; teamEmpIds?: string[] } = {},
): boolean {
  if (!viewer) return false;
  if (canManageEmployeeDocs(viewer)) return true;

  if (isFinanceViewer(viewer)) {
    return doc.category === 'Salary and Finance Documents';
  }

  const sensitive = isSensitiveCategory(doc.category);
  if (sensitive) return false;

  const own = opts.ownEmpIds || [];
  if (own.includes(doc.empId)) return true;

  if (viewer.role === 'Manager') {
    return (opts.teamEmpIds || []).includes(doc.empId);
  }

  return false;
}

/* ────────────────────────── completeness helpers ───────────────────────── */

/** The three documents every employee file is expected to hold. */
export const REQUIRED_DOC_CATEGORIES: string[] = [
  'Personal Documents',
  'Employment Contracts and Appointment Letters',
  'HR and Official Documents',
];

export interface CompletenessRow {
  empId: string;
  empName: string;
  dept: string;
  requiredPresent: number;
  requiredTotal: number;
  total: number;
  missing: string[];
  pct: number;
}

export function completenessFor(
  emp: { id: string; name: string; dept: string },
  docs: { empId: string; category: string }[],
): CompletenessRow {
  const mine = docs.filter(d => d.empId === emp.id);
  const present = REQUIRED_DOC_CATEGORIES.filter(c => mine.some(d => d.category === c));
  const missing = REQUIRED_DOC_CATEGORIES.filter(c => !present.includes(c));
  const requiredTotal = REQUIRED_DOC_CATEGORIES.length;
  return {
    empId: emp.id,
    empName: emp.name,
    dept: emp.dept,
    requiredPresent: present.length,
    requiredTotal,
    total: mine.length,
    missing,
    pct: Math.round((present.length / requiredTotal) * 100),
  };
}
