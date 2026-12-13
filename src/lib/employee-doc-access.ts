import {hasOrganizationAccess,inDepartment} from '@/lib/access-policy';
/**
 * Server-side scope resolution for employee documents.
 *
 * "Own" and "team" employee ids are derived from the users directory, never
 * from client input, so a manager/employee cannot widen their own access.
 */
import { getDb, queryAll } from '@/lib/db';
import type { DocViewer } from '@/lib/employee-docs';
import { EMPLOYEES } from '@/data/employees';
import { USERS } from '@/data/users';

export interface DocScope {
  ownEmpIds: string[];
  teamEmpIds: string[];
  employees: Record<string, unknown>[];
}

/**
 * The ERP keeps its canonical employee/user records in the app data layer and
 * mirrors them to the database. Some installations run with an empty core
 * table (the UI hydrates from the canonical list), so the directory below is
 * merged with the database state — database rows win when both exist.
 */
function mergeDirectory(
  dbRows: Record<string, unknown>[],
  canonical: readonly { id?: string; username?: string; [k: string]: unknown }[],
  key: 'id' | 'username',
): Record<string, unknown>[] {
  const seen = new Set(dbRows.map(r => String(r[key] ?? '').toLowerCase()));
  const extra = canonical
    .filter(c => !seen.has(String(c[key] ?? '').toLowerCase()))
    .map(c => ({ ...c } as Record<string, unknown>));
  return [...dbRows, ...extra];
}

export async function resolveDocScope(viewer: DocViewer): Promise<DocScope> {
  const db = await getDb();
  const dbUsers = queryAll(db, 'users');
  const dbEmployees = queryAll(db, 'employees');
  const users = mergeDirectory(dbUsers, USERS as unknown as readonly Record<string, unknown>[], 'username');
  const employees = mergeDirectory(dbEmployees, EMPLOYEES as unknown as readonly Record<string, unknown>[], 'id');

  const username = String(viewer.username || '').toLowerCase();
  const me = users.find(u => String(u.username || '').toLowerCase() === username);
  const myEmail = String(me?.email || viewer.email || '').toLowerCase();

  const ownEmpIds = employees
    .filter(e => String(e.email || '').toLowerCase() === myEmail)
    .map(e => String(e.id));

  const teamEmails = new Set(
    users
      .filter(u => String(u.managerUsername || '') === String(viewer.username || '') && (hasOrganizationAccess(viewer)||inDepartment(viewer,String(u.dept||''))))
      .map(u => String(u.email || '').toLowerCase()),
  );
  const teamEmpIds = employees
    .filter(e => teamEmails.has(String(e.email || '').toLowerCase()))
    .map(e => String(e.id));

  return { ownEmpIds, teamEmpIds, employees };
}
