import { IT_DATA_TABLES, IT_SECURITY_TABLES, canReadItSecurity, isItStaff } from './it-workflow';
import {hasOrganizationAccess,isSystemAdministrator,isOrganizationManager,inDepartment,isMarketingManager} from '@/lib/access-policy';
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

  // Money. Reading is open at the table level because a person's own payslip is
  // their own data; hr-access narrows the rows to the requester unless they are
  // payroll staff. Writes and deletes stay with HR/Finance.
  payroll: { read: ALL, write: [...HR, ...FINANCE], delete: SUPER },
  payroll_runs: { read: [...HR, ...FINANCE], write: [...HR, ...FINANCE], delete: SUPER },
  payslips: { read: ALL, write: [...HR, ...FINANCE], delete: SUPER },
  salary_structures: { read: ALL, write: [...HR, ...FINANCE], delete: SUPER },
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

  // finance_budgets / _activities / _petty_cash / _calendar /
  // _petty_reconciliations, lpos and purchase_requests are deliberately not
  // listed: /api/data answers them in its own branch, which recognises every
  // Finance and Accounting account and then filters the rows by department or
  // requester. A blanket accessor here would 403 a screen that already scopes
  // correctly, and would show a requester's own purchase request as an error.

  // Employee master data: everyone may see the directory fields needed by
  // workflows, but only HR/management may change it.
  employees: { read: ALL, write: HR, delete: SUPER },

  // HR workflow records: every account may reach these tables, but hr-access
  // narrows the rows to the person's own and their team's. The blanket read
  // rule here would either lock an employee out of their own leave request or
  // open everyone's, so the row scope is the control.
  leave_requests: { read: ALL, write: ALL, delete: SUPER },
  attendance: { read: ALL, write: ALL, delete: SUPER },
  hr_service_requests: { read: ALL, write: ALL, delete: SUPER },
  hr_doc_requests: { read: ALL, write: ALL, delete: SUPER },
  performance_reviews: { read: ALL, write: HR, delete: SUPER },
  job_postings: { read: HR, write: HR, delete: HR },
  candidates: { read: HR, write: HR, delete: HR },

  // Audit evidence: readable by management, deletable only by a super admin.
  audit_logs: { read: MANAGERS },
  it_audit_log: { read: MANAGERS },
  event_audit_log: { read: MANAGERS },
  destination_audit_log: { read: MANAGERS },
  training_audit_log: { read: MANAGERS },
  // Nothing in the ERP uses this register any more; old rows stay for the administrators.
  attachments: { read: SUPER, write: SUPER, delete: SUPER },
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

/**
 * Tables the Event workspace reads and writes through the generic /api/data
 * bridge. Both the bridge allow-list and the policy below must use this one
 * list: when they drifted, 25 of these tables returned 400 "Invalid table",
 * so every Event sub-screen except the list itself silently kept nothing.
 */
export const EVENT_DATA_TABLES = [
  'events', 'event_requests', 'event_milestones', 'event_expenses', 'event_approvals',
  'event_audit_log', 'event_notifications', 'event_settings', 'event_tasks',
  'event_run_sheets', 'event_attendees', 'event_tickets', 'event_checkins', 'event_vendors',
  'event_contracts', 'event_quotations', 'event_resources', 'event_resource_allocations',
  'event_logistics', 'event_budgets', 'event_purchase_requests', 'event_sponsors',
  'event_sponsorships', 'event_risks', 'event_permits', 'event_incidents',
  'event_safety_checklists', 'event_documents', 'event_feedback', 'event_evaluations',
  'venues', 'venue_bookings',
];

/** Marketing screens whose store is not a campaign or a social post. */
export const MARKETING_DATA_TABLES = [
  'marketing_requests', 'marketing_expenses', 'marketing_budgets', 'marketing_media',
  'marketing_vendors', 'marketing_approvals', 'marketing_activity', 'marketing_settings',
];

/** Marketing registers change only through /api/marketing, which checks the approval, the money and the rights. */
export const MARKETING_READ_ONLY = ['campaigns', 'social_posts', ...MARKETING_DATA_TABLES];

/**
 * Destination Administration registers. Same rule as the Event workspace: the
 * bridge allow-list and the policy below read this one list, because a table
 * missing here is a screen that can never load or save anything.
 */
export const DESTINATION_DATA_TABLES = [
  'destinations', 'destination_zones', 'destination_facilities', 'destination_rangers',
  'destination_assignments', 'destination_assets', 'destination_work_orders', 'work_orders',
  'maintenance_requests', 'maintenance_schedules', 'inspections', 'inspection_schedules',
  'inspection_templates', 'modifications', 'modification_milestones', 'contractor_assignments',
  'inventory_usage', 'destination_budgets', 'destination_costs', 'destination_invoices',
  'destination_documents', 'warnings', 'fines', 'incidents', 'destination_approvals',
  'destination_notifications', 'destination_settings', 'destination_audit_log',
];

/**
 * The registers the Destinations pages own. They change only through
 * /api/destination, which checks the approval, the money and the rights. Work
 * orders and inspection templates of the Assets department stay out of this list.
 */
export const DESTINATION_READ_ONLY = DESTINATION_DATA_TABLES.filter(table => !['work_orders', 'inspection_schedules', 'inspection_templates'].includes(table));

/** Training Management registers (the course catalogue itself stays shared). */
export const TRAINING_DATA_TABLES = [
  'training_courses', 'training_batches', 'training_students', 'training_trainers',
  'training_enrollments', 'training_attendance', 'training_assessments',
  'training_assessment_results', 'training_competencies', 'training_student_competencies',
  'training_classroom_sessions', 'training_practical_sessions', 'training_logbook_entries',
  'training_materials', 'training_certificates', 'training_budgets', 'training_expenses',
  'training_invoices', 'training_payments', 'training_notifications', 'training_settings',
  'training_audit_log',
];
/** Training registers change only through /api/training, which checks the seats, the attendance and the rights. */
export const TRAINING_READ_ONLY = TRAINING_DATA_TABLES;

/**
 * Assets operations registers (Phase 1). Dedicated `/api/assets/*` routes own
 * the business rules; these tables are also available to the generic bridge
 * for internal cross-module reads, scoped to the Assets workspace.
 */
export const ASSET_DATA_TABLES = [
  'asset_kits', 'asset_kit_items', 'asset_bookings', 'asset_meter_readings',
  'maintenance_plans', 'maintenance_plan_assets', 'warranty_claims',
  'asset_stock_counts', 'asset_stock_count_lines', 'asset_disposals',
  'asset_report_schedules', 'asset_providers',
  'asset_transactions', 'asset_transaction_steps', 'asset_audit_log',
  'asset_notifications', 'asset_lifecycle_events',
  'asset_batches', 'asset_qr_codes',
];

/** The registers the Assets pages own. They change only through /api/assets, which checks the approval, the seat and the safety rules. */
export const ASSET_READ_ONLY = [
  ...ASSET_DATA_TABLES, 'assets', 'asset_requests', 'asset_inspections', 'asset_history', 'asset_tags', 'asset_comments',
  'warranties', 'service_contracts', 'work_orders',
];

/** Services (Permits Unit) registers, moved off localStorage on 19 Dec 2026. */
export const SERVICE_DATA_TABLES = [
  'service_event_permits', 'service_guides', 'service_tourism_companies', 'service_gov_requests', 'service_complaints',
];
/** Services registers change only through /api/services, which checks the seats, the payment and the documents. */
export const SERVICES_READ_ONLY = [...SERVICE_DATA_TABLES, 'permits'];

/** Exploration Unit registers, moved off localStorage on 19 Dec 2026. */
export const EXPLORATION_DATA_TABLES = [
  'exploration_missions', 'exploration_sites', 'exploration_petroglyphs', 'exploration_reports',
  'exploration_media', 'exploration_team', 'exploration_warnings', 'exploration_fines',
];
/** Exploration registers change only through /api/exploration, which checks the seats, the safety rules and who may see a find's place. */
export const EXPLORATION_READ_ONLY = EXPLORATION_DATA_TABLES;

/** Strategy registers change only through /api/strategy, which checks the seats, the evidence and who signs what. */
export const STRATEGY_READ_ONLY = ['strategy_goals', 'strategy_initiatives', 'strategy_kpis', 'biz_processes', 'improvements', 'risks', 'innovations', 'op_plans'];

/** Customer Experience pipeline. */
export const CRM_DATA_TABLES = ['crm_leads', 'crm_opportunities', 'crm_quotes', 'customers', 'customer_invoices'];

/**
 * Payroll runs and salary master data. Reading these is deliberately NOT open:
 * the old rule treated a salary structure as visible to everyone, which is not
 * true of pay data.
 */
export const PAYROLL_ADMIN_TABLES = ['payroll_runs', 'salary_structures', 'payslips', 'hr_payroll_control'];

/** A workspace register: readable by its own department, deletable only by an administrator. */
function workspaceDenial(actor: TableActor, table: string, action: DataAction, staff: boolean, auditTable: string, message: string): string | null {
  if (staff && action !== 'delete') return null;
  if (action === 'delete' && table !== auditTable && isSystemAdministrator(actor)) return null;
  return message;
}

/**
 * Every table the generic /api/data bridge will serve. This lives beside the
 * policy above rather than in the route, because the two drifting apart is how
 * whole modules silently lost their data: the bridge answered 400 for tables
 * the policy already described, and the screens showed an empty register.
 */
export const BRIDGE_TABLES = [
  ...IT_DATA_TABLES,
  ...EVENT_DATA_TABLES, ...MARKETING_DATA_TABLES,
  ...DESTINATION_DATA_TABLES, ...TRAINING_DATA_TABLES, ...ASSET_DATA_TABLES, ...CRM_DATA_TABLES, ...PAYROLL_ADMIN_TABLES,
  ...SERVICE_DATA_TABLES, ...EXPLORATION_DATA_TABLES,
  'employees', 'users', 'permits', 'assets', 'asset_requests', 'asset_inspections',
  'asset_history', 'inventory_transactions', 'finance_budgets', 'finance_activities',
  'finance_petty_cash', 'finance_calendar', 'finance_petty_reconciliations',
  'finance_budget_history',
  'lpos', 'purchase_requests', 'leave_requests', 'attendance', 'payroll',
  'performance_reviews', 'job_postings', 'candidates', 'strategy_goals',
  'strategy_initiatives', 'strategy_kpis', 'strategy_notifications', 'audit_logs',
  'projects', 'project_tasks', 'project_costs', 'project_approvals', 'project_activity',
  'project_reviews', 'project_change_requests', 'project_requests', 'project_risks', 'project_milestones', 'project_timesheets', 'courses', 'tickets', 'integrations', 'campaigns',
  'social_posts', 'trails', 'admin_letters', 'admin_meetings', 'admin_documents',
  'admin_action_items', 'admin_record_classes',
  'admin_tasks', 'biz_processes', 'improvements', 'risks', 'innovations',
  'op_plans', 'attachments', 'hr_service_requests', 'hr_doc_requests',
  'leave_balances', 'hr_activities', 'hr_calendar_events',
];

function matches(actor: TableActor, accessors: Accessor[] | undefined): boolean {
  if (!accessors || accessors.length === 0) return true;
  const role = String(actor.role || '').toLowerCase();
  const dept = String(actor.dept || '').toLowerCase();
  const username = String(actor.username || '').toLowerCase();
  return accessors.some(a => {
    if (a === 'all') return true;
    if (a==='role:Manager') return isOrganizationManager(actor);
    if (a==='role:Super Admin') return isSystemAdministrator(actor);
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
  /* A log is evidence: the server writes it, and nobody changes or deletes a line.
     IT screens may add a new line; the route stamps who and when. */
  if (/_audit_log$|^audit_logs$/.test(table) && (action === 'delete' || (action === 'write' && table !== 'it_audit_log'))) return 'The audit record cannot be changed.';
  if(table==='users'&&!isSystemAdministrator(actor))return 'System account administration requires an administrator.';
  if (IT_DATA_TABLES.includes(table)) {
    const allowed = IT_SECURITY_TABLES.includes(table) ? canReadItSecurity(actor) : isItStaff(actor);
    if (!allowed || action === 'delete') return 'IT data access is restricted.';
    return null;
  }
  /* The two workspaces are separate doors now: an event employee reaches the
     event registers, a marketing employee reaches the marketing registers, and
     marketing only touches the event tables because the approval chain names
     it as a signing seat. */
  if (EVENT_DATA_TABLES.includes(table)) {
    const workspaceStaff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'Events', 'Event Management', 'Event')
      /* Marketing is not an event workspace. Its manager is here because the
         event approval chain names the Marketing Manager as a signing seat. */
      || isMarketingManager(actor);
    /* Deleting is limited to a system administrator: a mistyped event or venue
       could previously only be cancelled, never removed. Audit rows stay. */
    return workspaceDenial(actor, table, action, workspaceStaff, 'event_audit_log',
      'Event workspace access is required.');
  }
  if (MARKETING_DATA_TABLES.includes(table)) {
    const marketingStaff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'Marketing', 'Marketing Management');
    return workspaceDenial(actor, table, action, marketingStaff, '',
      'Marketing workspace access is required.');
  }
  if (DESTINATION_DATA_TABLES.includes(table)) {
    const staff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'Destination', 'Destination Admin', 'Rangers');
    return workspaceDenial(actor, table, action, staff, 'destination_audit_log',
      'Destination Administration access is required.');
  }
  if (TRAINING_DATA_TABLES.includes(table)) {
    const staff = hasOrganizationAccess(actor) || inDepartment(actor, 'Training', 'Training Management');
    return workspaceDenial(actor, table, action, staff, 'training_audit_log',
      'Training Management access is required.');
  }
  if (CRM_DATA_TABLES.includes(table)) {
    const staff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'Marketing', 'Marketing Management', 'Customer Experience');
    return workspaceDenial(actor, table, action, staff, '',
      'Customer Experience access is required.');
  }
  if (PAYROLL_ADMIN_TABLES.includes(table)) {
    /* Pay runs and salary structures are pay data: only payroll staff and an
       organisation manager may see them, whatever the screen asks for. */
    const payrollStaff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'HR', 'Human Resources', 'Finance', 'Accounting', 'Payroll');
    if (!payrollStaff) return 'Payroll administration access is required.';
    if (action === 'delete' && !isSystemAdministrator(actor)) return 'Only an administrator may remove payroll records.';
    return null;
  }
  if (['tickets', 'integrations'].includes(table)) return isItStaff(actor) ? null : 'IT access required.';
  /* Assets operations: the workspace is self-contained (Assets, Asset
     Management, Maintenance) plus organisation managers. Deleting is an
     administrator action; every other workspace keeps its own rules. */
  if (ASSET_DATA_TABLES.includes(table)) {
    const staff = hasOrganizationAccess(actor)
      || inDepartment(actor, 'Assets', 'Asset Management', 'Maintenance');
    if (!staff) return 'Assets workspace access is required.';
    if (action === 'delete' && !isSystemAdministrator(actor)) {
      return 'Only an administrator may delete asset records.';
    }
    return null;
  }
  if(hasOrganizationAccess(actor))return null;
  const departmentRules:Record<string,string[]>={
   hr_activities:['HR','Human Resources'],hr_calendar_events:['HR','Human Resources'],
   permits:['Services','Services Portal','Permits'],
   service_event_permits:['Services','Services Portal','Permits'],service_guides:['Services','Services Portal','Permits'],service_tourism_companies:['Services','Services Portal','Permits'],service_gov_requests:['Services','Services Portal','Permits'],service_complaints:['Services','Services Portal','Permits'],exploration_missions:['Exploration','Exploration Office'],exploration_sites:['Exploration','Exploration Office'],exploration_petroglyphs:['Exploration','Exploration Office'],exploration_reports:['Exploration','Exploration Office'],exploration_media:['Exploration','Exploration Office'],exploration_team:['Exploration','Exploration Office'],exploration_warnings:['Exploration','Exploration Office'],exploration_fines:['Exploration','Exploration Office'],assets:['Assets','Asset Management','Maintenance'],asset_requests:['Assets','Asset Management','Maintenance'],asset_inspections:['Assets','Asset Management','Maintenance'],asset_history:['Assets','Asset Management','Maintenance'],inventory_transactions:['Assets','Asset Management','Maintenance'],
   strategy_goals:['Strategy','Strategy & Innovation'],strategy_initiatives:['Strategy','Strategy & Innovation'],strategy_kpis:['Strategy','Strategy & Innovation'],strategy_notifications:['Strategy','Strategy & Innovation'],biz_processes:['Strategy','Strategy & Innovation'],improvements:['Strategy','Strategy & Innovation'],risks:['Strategy','Strategy & Innovation'],innovations:['Strategy','Strategy & Innovation'],op_plans:['Strategy','Strategy & Innovation'],
   projects:['Projects','Project Management'],project_tasks:['Projects','Project Management'],project_costs:['Projects','Project Management'],project_approvals:['Projects','Project Management'],project_activity:['Projects','Project Management'],project_reviews:['Projects','Project Management'],project_change_requests:['Projects','Project Management'],project_requests:['Projects','Project Management'],project_risks:['Projects','Project Management'],project_milestones:['Projects','Project Management'],project_timesheets:['Projects','Project Management'],
   courses:['Training','Training Management'],tickets:['IT'],integrations:['IT'],campaigns:['Marketing','Marketing Management'],social_posts:['Marketing','Marketing Management'],trails:['Exploration','Exploration Office'],admin_letters:['Administration'],admin_action_items:['Administration'],admin_record_classes:['Administration'],admin_meetings:['Administration'],admin_documents:['Administration'],admin_tasks:['Administration'],it_audit_log:['IT'],event_audit_log:['Events'],destination_audit_log:['Destination','Rangers'],training_audit_log:['Training'],
  };
  if(departmentRules[table]&&!inDepartment(actor,...departmentRules[table]))return 'This data belongs to another department.';
  if(departmentRules[table]&&table.endsWith('_audit_log')&&action==='read')return null;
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
