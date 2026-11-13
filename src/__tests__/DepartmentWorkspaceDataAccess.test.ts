import { describe, expect, it } from 'vitest';
import {
  BRIDGE_TABLES,
  CRM_DATA_TABLES,
  DESTINATION_DATA_TABLES,
  EVENT_DATA_TABLES,
  MARKETING_DATA_TABLES,
  PAYROLL_ADMIN_TABLES,
  TRAINING_DATA_TABLES,
  tableAccessDenial,
} from '@/lib/table-access';

/*
 * Destination, Training, Customer Experience and Payroll all talk to the same
 * generic /api/data bridge as Events. The bridge refuses tables it has never
 * heard of with 400 "Invalid table", and a screen that cannot read is a screen
 * that quietly keeps nothing: 21 Destination and Training screens were in that
 * state while their tables sat empty. These tests hold the line that keeps them
 * alive, and the same departmental boundaries that keep them private.
 */

const person = (role: string, dept: string, username = 'someone') => ({ role, dept, username });

describe('department workspace tables reach the bridge', () => {
  it('lists the registers each screen reads', () => {
    for (const table of ['destinations', 'destination_zones', 'destination_budgets', 'fines',
      'warnings', 'incidents', 'modifications', 'destination_settings', 'destination_audit_log']) {
      expect(DESTINATION_DATA_TABLES).toContain(table);
    }
    for (const table of ['training_courses', 'training_students', 'training_enrollments', 'training_settings']) {
      expect(TRAINING_DATA_TABLES).toContain(table);
    }
    for (const table of ['crm_leads', 'crm_opportunities', 'crm_quotes']) {
      expect(CRM_DATA_TABLES).toContain(table);
    }
    for (const table of ['payroll_runs', 'salary_structures', 'payslips']) {
      expect(PAYROLL_ADMIN_TABLES).toContain(table);
    }
  });

  /**
   * The drift that caused the original defect: a table added to the policy but
   * forgotten in the gateway. One list, read by both sides, asserted here.
   */
  it('is the same list the gateway accepts', () => {
    for (const table of [...DESTINATION_DATA_TABLES, ...TRAINING_DATA_TABLES, ...CRM_DATA_TABLES,
      ...PAYROLL_ADMIN_TABLES, ...EVENT_DATA_TABLES, ...MARKETING_DATA_TABLES]) {
      expect(BRIDGE_TABLES, table).toContain(table);
    }
  });
});

describe('department workspace access policy', () => {
  const rangers = person('Employee', 'Rangers', 'mateen.a');
  const destinationAdmin = person('Manager', 'Destination', 'm.bakhsh');
  const trainer = person('Employee', 'Training', 'hitham');
  const marketing = person('Manager', 'Marketing', 'ramy');
  const hr = person('Manager', 'HR', 'halima');
  const itEmployee = person('Employee', 'IT', 'arshed');
  const admin = person('Super Admin', 'Management', 'admin');

  it('lets each workspace run its own register', () => {
    expect(tableAccessDenial(rangers, 'destination_rangers', 'read')).toBeNull();
    expect(tableAccessDenial(destinationAdmin, 'destination_budgets', 'write')).toBeNull();
    expect(tableAccessDenial(trainer, 'training_enrollments', 'write')).toBeNull();
    expect(tableAccessDenial(marketing, 'crm_leads', 'write')).toBeNull();
    expect(tableAccessDenial(hr, 'payroll_runs', 'write')).toBeNull();
  });

  it('keeps an unrelated department out', () => {
    expect(tableAccessDenial(itEmployee, 'destinations', 'read')).toBeTruthy();
    expect(tableAccessDenial(itEmployee, 'training_students', 'read')).toBeTruthy();
    expect(tableAccessDenial(itEmployee, 'crm_leads', 'read')).toBeTruthy();
    expect(tableAccessDenial(itEmployee, 'payroll_runs', 'read')).toBeTruthy();
  });

  it('does not treat pay data as public', () => {
    /* The old rule let every authenticated employee read salary structures and
       payslips through the bridge. */
    expect(tableAccessDenial(itEmployee, 'salary_structures', 'read')).toBeTruthy();
    expect(tableAccessDenial(itEmployee, 'payslips', 'read')).toBeTruthy();
    expect(tableAccessDenial(destinationAdmin, 'payslips', 'read')).toBeTruthy();
  });

  it('reserves deletion for an administrator and never allows audit removal', () => {
    expect(tableAccessDenial(admin, 'fines', 'delete')).toBeNull();
    expect(tableAccessDenial(destinationAdmin, 'fines', 'delete')).toBeTruthy();
    expect(tableAccessDenial(admin, 'destination_audit_log', 'delete')).toBeTruthy();
    expect(tableAccessDenial(admin, 'training_audit_log', 'delete')).toBeTruthy();
    expect(tableAccessDenial(hr, 'payroll_runs', 'delete')).toBeTruthy();
    expect(tableAccessDenial(admin, 'payroll_runs', 'delete')).toBeNull();
  });
});
