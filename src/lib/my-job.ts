import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';
import { str } from '@/lib/finance-store';
import jobDescriptions from '@/data/job-descriptions.json';
import type { JobDocument } from '@/lib/job-description-tree';

/*
 * "My job": connects a signed-in employee to their approved job card
 * (CFA-HR-JD) so duties, KPIs, manager and competencies are theirs, not
 * reference text. The link is stored on the employee record (jobCode).
 */

export interface JobUser {
  username?: string;
  name?: string;
  email?: string;
  role?: string;
  dept?: string;
}

export type Row = Record<string, unknown>;

const norm = (value: unknown) => str(value).trim().toLowerCase();
const documents = jobDescriptions.documents as unknown as JobDocument[];

/** The employee record of the signed-in user: email, then name, then username@. */
export function employeeForUser(employees: Row[], user: JobUser): Row | null {
  const email = norm(user.email);
  const name = norm(user.name);
  const username = norm(user.username);
  return employees.find(employee => email && norm(employee.email) === email)
    ?? employees.find(employee => name && norm(employee.name) === name)
    ?? employees.find(employee => username && norm(employee.email).startsWith(username + '@'))
    ?? null;
}

export function cardOf(employee: Row | null, docs: JobDocument[] = documents): JobDocument | null {
  const code = str(employee?.jobCode);
  return code ? docs.find(doc => doc.code === code) ?? null : null;
}

/** The card of the person this role reports to, when that seat has one. */
export function managerOf(card: JobDocument | null, docs: JobDocument[] = documents): JobDocument | null {
  if (!card) return null;
  return docs.find(doc => doc.title === card.reportsTo) ?? null;
}

export function canLinkJob(user?: JobUser | null): boolean {
  if (!user) return false;
  const role = norm(user.role);
  const dept = norm(user.dept);
  if (['super admin', 'admin'].includes(role)) return true;
  if (role === 'manager' && dept === 'management') return true;
  return ['hr', 'human resources'].includes(dept);
}

export interface MyJob {
  employee: Row | null;
  card: JobDocument | null;
  manager: JobDocument | null;
  kpis: Row[];
}

export function myJobFor(db: SqlJsDatabase, user: JobUser): MyJob {
  const employee = employeeForUser(queryAll(db, 'employees'), user);
  const card = cardOf(employee);
  const manager = managerOf(card);
  const kpis = card
    ? queryAll(db, 'strategy_kpis').filter(kpi => str(kpi.jdRef).split(',').includes(card.code) || str(kpi.owner) === card.title)
    : [];
  return { employee, card, manager, kpis };
}

/** HR links an employee to their card (or clears it with an empty code). */
export function linkEmployee(db: SqlJsDatabase, employeeId: string, jobCode: string, actor: JobUser): Row {
  if (!canLinkJob(actor)) throw new Error('Only HR can link a job card.');
  const employee = queryById(db, 'employees', employeeId);
  if (!employee) throw new Error('Employee not found.');
  const code = str(jobCode).trim();
  if (code && !documents.some(doc => doc.code === code)) throw new Error('Job card not found.');
  const next = { ...employee, jobCode: code };
  if (!upsert(db, 'employees', next)) throw new Error('Employee save failed.');
  return next;
}
