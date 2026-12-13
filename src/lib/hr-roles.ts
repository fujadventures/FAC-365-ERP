import {hasOrganizationAccess} from '@/lib/access-policy';
/**
 * HR capability predicates shared by the server policy and the screens.
 *
 * Roles in this ERP hold job titles ("Senior IT Executive"), so access is
 * derived from the department directory plus the two administrative roles, and
 * being a Manager is deliberately not one of them — a manager leads a team, not
 * the HR function. Keep this file free of server imports so the client can use
 * it too; hr-access.ts enforces the same rules on the network.
 */
export interface RoleHolder {
  role?: string | null;
  dept?: string | null;
}

export const HR_DEPARTMENTS = ['HR', 'Human Resources'];
export const PAYROLL_DEPARTMENTS = ['Finance'];

const norm = (value?: string | null) => String(value || '').trim().toLowerCase();

/** Full HR administration: any employee's record is in scope. */
export function isHrAdmin(user?: RoleHolder | null): boolean {
  if (!user) return false;
  return hasOrganizationAccess(user) || HR_DEPARTMENTS.map(norm).includes(norm(user.dept));
}

/** May see salary money — HR administration and Finance. */
export function isPayrollStaff(user?: RoleHolder | null): boolean {
  if (!user) return false;
  return isHrAdmin(user) || PAYROLL_DEPARTMENTS.map(norm).includes(norm(user.dept));
}

/** Department names HR staff are recognised under, for settings screens. */
export function isHrDepartment(dept?: string | null): boolean {
  return HR_DEPARTMENTS.map(norm).includes(norm(dept));
}
