import { describe, expect, it } from 'vitest';
import {
  EVENT_DATA_TABLES,
  MARKETING_DATA_TABLES,
  tableAccessDenial,
} from '@/lib/table-access';

/*
 * The Events and Marketing screens talk to the generic /api/data bridge. The
 * bridge refuses tables it does not know, so when its allow-list only carried
 * seven of the event tables, Venues, Vendors, Tasks, Budget, Documents and the
 * Marketing registers all failed with 400 and every screen looked empty. These
 * tests hold the policy that keeps those screens alive.
 */

const person = (role: string, dept: string, username = 'someone') => ({ role, dept, username });

describe('event and marketing workspace tables', () => {
  it('carries every table the event sub-screens read', () => {
    for (const table of ['events', 'venues', 'venue_bookings', 'event_tasks', 'event_budgets',
      'event_vendors', 'event_attendees', 'event_documents', 'event_settings']) {
      expect(EVENT_DATA_TABLES).toContain(table);
    }
    for (const table of ['marketing_requests', 'marketing_budgets', 'marketing_expenses', 'marketing_settings']) {
      expect(MARKETING_DATA_TABLES).toContain(table);
    }
  });

  it('lets the workspace staff read and write them', () => {
    const eventsManager = person('Manager', 'Events', 'a.alkeilani');
    const marketingEmployee = person('Employee', 'Marketing', 'ramy');
    expect(tableAccessDenial(eventsManager, 'venues', 'read')).toBeNull();
    expect(tableAccessDenial(eventsManager, 'event_budgets', 'write')).toBeNull();
    expect(tableAccessDenial(marketingEmployee, 'marketing_expenses', 'write')).toBeNull();
  });

  it('keeps another department out', () => {
    const hrEmployee = person('Employee', 'HR', 'halima');
    expect(tableAccessDenial(hrEmployee, 'venues', 'read')).toBeTruthy();
    expect(tableAccessDenial(hrEmployee, 'marketing_budgets', 'read')).toBeTruthy();
  });

  it('keeps the event and marketing registers apart', () => {
    const eventsEmployee = person('Employee', 'Events', 'a.alkeilani');
    const marketingEmployee = person('Employee', 'Marketing', 'ramy');
    /* An event employee never reads the marketing registers, and a marketing
       employee only reaches the event tables through the approval chain. */
    expect(tableAccessDenial(eventsEmployee, 'marketing_budgets', 'read')).toBeTruthy();
    expect(tableAccessDenial(eventsEmployee, 'marketing_expenses', 'write')).toBeTruthy();
    expect(tableAccessDenial(eventsEmployee, 'events', 'write')).toBeNull();
    expect(tableAccessDenial(marketingEmployee, 'marketing_budgets', 'read')).toBeNull();
    expect(tableAccessDenial(marketingEmployee, 'event_budgets', 'read')).toBeTruthy();
    expect(tableAccessDenial(person('Manager', 'Marketing', 'ramy'), 'event_budgets', 'read')).toBeNull();
  });

  it('reserves deletion for a system administrator, except audit rows', () => {
    const admin = person('Super Admin', 'Management', 'admin');
    const eventsManager = person('Manager', 'Events', 'a.alkeilani');
    expect(tableAccessDenial(admin, 'events', 'delete')).toBeNull();
    expect(tableAccessDenial(eventsManager, 'events', 'delete')).toBeTruthy();
    expect(tableAccessDenial(admin, 'event_audit_log', 'delete')).toBeTruthy();
  });
});
