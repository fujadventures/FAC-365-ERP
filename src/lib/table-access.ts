/**
 * Table-level access policy for the generic `/api/data` bridge.
 *
 * The bridge is used by many modules, so the default stays permissive for
 * normal collaboration tables. Tables that hold money, identity or audit
 * evidence are explicitly restricted. Without this, any authenticated
 * employee could read or overwrite payroll, budgets and the user directory.
 */

export type DataAction = 'read' | 'write' | 'delete';

export interface TableActor {
  username: string;
  role: string;
  dept: string;
}

type Accessor = string; // 'all' | 'role:<Role>' | 'dept:<Dept>' | 'user:<username>'

interface Rule {
  read?: Accessor[];
  write?: Accessor[];
  delete?: Accessor[];
}

const ALL: Accessor[] = ['all'];
const SUPER: Accessor[] = ['role:Super Admin'];
const MANAGERS: Accessor[] = ['role:Super Admin', 'role:Manager'];
const HR: Accessor[] = ['role:Super Admin', 'role:Manager', 'dept:HR'];
const FINANCE: Accessor[] = ['role:Super Admin', 'role:Manager', 'dept:Finance'];

const RESTRICTED: Record<string, Rule> = {
  // Identity / credentials
  users: { read: SUPER, write: SUPER, delete: SUPER },
  employee_documents: { read: HR, write: HR, delete: SUPER },

  // Money
  payroll: { read: [...HR, ...FINANCE], write: [...HR, ...FINANCE], delete: SUPER },
  payroll_runs: { read: [...HR, ...FINANCE], write: [...HR, ...FINANCE], delete: SUPER },
  payslips: { read: [...HR, ...FINANCE], write: [...HR, ...FINANCE], delete: SUPER },
  salary_structures: { read: [...HR, ...FINANCE], write: [...HR, ...FINANCE], delete: SUPER },
  finance_budgets: { read: FINANCE, write: FINANCE, delete: SUPER },
  finance_activities: { read: FINANCE, write: FINANCE, delete: SUPER },
  finance_costs: { read: FINANCE, write: FINANCE, delete: SUPER },
  bank_accounts: { read: FINANCE, write: FINANCE, delete: SUPER },
  bank_statements: { read: FINANCE, write: FINANCE, delete: SUPER },
  bank_reconciliations: { read: FINANCE, write: FINANCE, delete: SUPER },
  vat_returns: { read: FINANCE, write: FINANCE, delete: SUPER },
  ap_invoices: { read: FINANCE, write: FINANCE, delete: SUPER },
  ap_payments: { read: FINANCE, write: FINANCE, delete: SUPER },
  ar_invoices: { read: FINANCE, write: FINANCE, delete: SUPER },
  ar_receipts: { read: FINANCE, write: FINANCE, delete: SUPER },
  ar_credit_notes: { read: FINANCE, write: FINANCE, delete: SUPER },
  fixed_assets: { read: FINANCE, write: FINANCE, delete: SUPER },

  // Employee master data: everyone may see the directory fields needed by
  // workflows, but only HR/management may change it.
  employees: { read: ALL, write: HR, delete: SUPER },

  // Audit evidence: readable by management, deletable only by a super admin.
  // Writes stay open so any module can append its audit entry.
  audit_logs: { read: MANAGERS, write: ALL, delete: SUPER },
  it_audit_log: { read: MANAGERS, write: ALL, delete: SUPER },
  event_audit_log: { read: MANAGERS, write: ALL, delete: SUPER },
  destination_audit_log: { read: MANAGERS, write: ALL, delete: SUPER },
  training_audit_log: { read: MANAGERS, write: ALL, delete: SUPER },
};

/** Columns that must never be accepted or returned by the generic bridge. */
export const SECRET_COLUMNS = [
  'password',
  'passwordhash',
  'password_hash',
  'mfasecret',
  'mfa_secret',
  'totpsecret',
  'resetToken',
  'apikey',
  'api_key',
  'secret',
];

export function isSecretColumn(column: string): boolean {
  return SECRET_COLUMNS.includes(column.toLowerCase());
}

function matches(actor: TableActor, accessors: Accessor[] | undefined): boolean {
  if (!accessors || accessors.length === 0) return true;
  const role = String(actor.role || '').toLowerCase();
  const dept = String(actor.dept || '').toLowerCase();
  const username = String(actor.username || '').toLowerCase();
  return accessors.some(a => {
    if (a === 'all') return true;
    if (a.startsWith('role:')) return role === a.slice(5).toLowerCase();
    if (a.startsWith('dept:')) return dept === a.slice(5).toLowerCase();
    if (a.startsWith('user:')) return username === a.slice(5).toLowerCase();
    return false;
  });
}

/**
 * Returns null when allowed, or a human-readable denial reason.
 * Callers translate a denial into HTTP 403.
 */
export function tableAccessDenial(actor: TableActor, table: string, action: DataAction): string | null {
  const rule = RESTRICTED[table];
  if (!rule) return null;
  if (matches(actor, rule[action])) return null;
  if (action === 'read') return `Your role cannot view ${table}.`;
  if (action === 'delete') return `Your role cannot delete ${table} records.`;
  return `Your role cannot modify ${table}.`;
}

/** Remove credential-like fields from a row before it leaves the server. */
export function stripSecretColumns<T extends Record<string, unknown>>(row: T): T {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (isSecretColumn(key)) continue;
    clean[key] = value;
  }
  return clean as T;
}
