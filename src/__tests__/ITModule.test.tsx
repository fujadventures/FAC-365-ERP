/*
 * IT module — unit tests for pure domain helpers and the sub-navigation
 * contract (sidebar child ids ↔ internal view map).
 */
import { describe, it, expect } from 'vitest';
import { slaDueDate, nextRef, IT_TICKET_TYPES, IT_TICKET_STATUSES, IT_REQUEST_CATALOGUE } from '@/data/it';
import { NAV_ITEMS } from '@/data/constants';
import { VIEW_MAP, VIEWS } from '@/components/modules/it/shared';

describe('IT domain helpers', () => {
  it('nextRef scans the max sequence and pads to 4 digits', () => {
    const rows = [{ id: 'TKT-0001' }, { id: 'TKT-0007' }, { id: 'TKT-0003' }];
    expect(nextRef(rows as unknown as Record<string, unknown>[], 'id', 'TKT-')).toBe('TKT-0008');
  });
  it('nextRef starts at 0001 for an empty queue', () => {
    expect(nextRef([], 'id', 'TKT-')).toBe('TKT-0001');
  });
  it('calendar-hour SLA adds the literal hours', () => {
    const out = slaDueDate('2026-01-04 10:00', 2, false);
    expect(out).toBe('2026-01-04 12:00');
  });
  it('business-hour SLA walks into the next working day after close of business', () => {
    // Local Thu 2026-01-01 15:00 + 4h → 1h available Thu → Fri & Sat are the
    // weekend (work week is Sun–Thu) → Sun 08:00 + remaining 3h = 11:00.
    // Input uses a local datetime (no Z) so the result is timezone-independent.
    const out = slaDueDate('2026-01-01T15:00', 4, true);
    expect(out).toBe('2026-01-04 11:00');
  });
});

describe('IT navigation contract', () => {
  const itItem = NAV_ITEMS.find(n => n.id === 'it');
  it('IT has 12 children matching the master prompt entries', () => {
    const ids = (itItem?.children ?? []).map(c => c.id);
    expect(ids).toEqual([
      'it-dashboard', 'it-tickets', 'it-projects', 'it-digital', 'it-assets',
      'it-security', 'it-requests', 'it-calendar', 'it-notifications', 'it-budget',
      'it-reports', 'it-settings',
    ]);
  });
  it('every IT child id maps onto a module view', () => {
    (itItem?.children ?? []).forEach(c => {
      expect(VIEW_MAP[c.id]).toBeDefined();
    });
  });
  it('every internal view is reachable from the sub-navigation', () => {
    const viewIds = VIEWS.map(v => v.id);
    Object.values(VIEW_MAP).forEach(v => expect(viewIds).toContain(v));
  });
  it('new internal views (mywork, responsibilities) are registered', () => {
    expect(VIEW_MAP['it-mywork']).toBe('mywork');
    expect(VIEW_MAP['it-responsibilities']).toBe('responsibilities');
    expect(VIEWS.map(v => v.id)).toContain('mywork');
    expect(VIEWS.map(v => v.id)).toContain('responsibilities');
  });
});

describe('IT option lists', () => {
  it('ticket workflow statuses match the ITIL-style set', () => {
    expect(IT_TICKET_STATUSES).toEqual([
      'New', 'Assigned', 'In Progress', 'Pending User', 'Pending Vendor',
      'Pending Change', 'Resolved', 'Closed', 'Cancelled',
    ]);
  });
  it('service catalogue includes the master-prompt entries', () => {
    ['New Hardware', 'VPN Access', 'Password Assistance', 'Software Licence'].forEach(c => {
      expect(IT_REQUEST_CATALOGUE).toContain(c);
    });
  });
  it('ticket types stay compatible with the legacy department page', () => {
    ['Password Reset', 'System Access', 'Hardware Issue', 'ERP Bug Report'].forEach(t => {
      expect(IT_TICKET_TYPES).toContain(t);
    });
  });
});
