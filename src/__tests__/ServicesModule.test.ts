import { keepNames, sentenceCase } from '@/i18n/sentence-case';
import { describe, expect, it } from 'vitest';
import { VIEW_MAP } from '@/components/modules/Services';
import { getAllowedModules } from '@/data/constants';
import { SERVICES_LEGACY } from '@/data/services-legacy';
import { SERVICE_OLD_VIEWS, SERVICE_SIDEBAR_VIEWS, serviceSidebarSection } from '@/data/services-navigation';
import type { DeptCtx, Row } from '@/lib/dept-dash/core';
import { buildServices } from '@/lib/dept-dash/services';
import { oldRows } from '@/lib/exploration-import';

describe('Services navigation', () => {
  it('has the pages of the approved design, in its order, each with a vector icon', () => {
    expect(SERVICE_SIDEBAR_VIEWS.map(view => view.id)).toEqual(['permits', 'inspections', 'tourism', 'guides', 'fees', 'government', 'complaints', 'performance', 'my-budget']);
    for (const view of SERVICE_SIDEBAR_VIEWS) { expect(view.icon).toContain('<svg'); expect(VIEW_MAP['services-' + view.id]).toBe(view.id); }
    expect(VIEW_MAP.services).toBe('dashboard');
  });
  it('opens the matching new page for every older address', () => {
    for (const [old, page] of Object.entries(SERVICE_OLD_VIEWS)) { expect(VIEW_MAP['services-' + old]).toBe(page); expect(serviceSidebarSection(old)).toBe(page); }
  });
  it('gives Finance the budget page only', () => {
    expect(getAllowedModules('Finance', 'Manager')).toContain('services-my-budget');
    expect(getAllowedModules('Finance', 'Manager')).not.toContain('services');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('services-my-budget');
  });
});

describe('Old browser records', () => {
  it('leaves the untouched samples behind and brings what somebody typed or changed', () => {
    for (const { samples } of SERVICES_LEGACY) {
      expect(oldRows(JSON.stringify(samples), samples)).toEqual([]);
      const own = { id: 'OWN-1', name: 'Typed by hand' };
      expect(oldRows(JSON.stringify([...samples, own]), samples)).toEqual([own]);
    }
  });
});

describe('Services dashboard', () => {
  const ctx = { today: '2026-12-24', fiscalYear: 2026, centre: true, user: { username: 'x', name: 'X', dept: 'Services', role: 'Manager' } } as DeptCtx;
  const run = (tables: Record<string, Row[]>) => buildServices(table => tables[table] || [], ctx);
  it('counts from the registers and says so when they are empty', () => {
    expect(run({}).note).toBeTruthy();
    const data = run({
      permits: [
        { id: 'P1', type: 'Tour operator', company: 'A', status: 'Under review', submittedDate: '2026-12-20' }, { id: 'P2', type: 'Camping', company: 'B', status: 'Applied', submittedDate: '2026-12-21' },
        { id: 'P3', type: 'Diving', company: 'C', status: 'Issued', submittedDate: '2026-02-01', issuedDate: '2026-02-02', expiryDate: '2027-01-15', revenue: 500 }, { id: 'P4', type: 'Diving', company: 'D', status: 'Issued', submittedDate: '2025-02-01', issuedDate: '2025-02-02', expiryDate: '2026-02-01', revenue: 900 },
      ],
      service_complaints: [{ id: 'C1', category: 'Complaint', status: 'New' }, { id: 'C2', category: 'Suggestion', status: 'New' }, { id: 'C3', category: 'Complaint', status: 'Closed' }],
    });
    expect(Object.fromEntries(data.kpis.map(k => [k.key, k.value]))).toMatchObject({ open: 2, waiting: 1, expiring: 1, event: 0, complaints: 1 });
    expect(data.decisions).toHaveLength(1);
  });
});

describe('company names on titles and buttons', () => {
  it('stay as saved, while other words follow the brand rule', () => {
    expect(sentenceCase('Issue Invoice')).toBe('Issue invoice');
    expect(sentenceCase('Navy Land Adventures')).toBe('Navy land adventures');
    keepNames(['Navy Land Adventures', 'North Star']);
    expect(sentenceCase('Navy Land Adventures')).toBeNull();
    expect(sentenceCase('Keep North Star valid')).toBeNull();
  });
});
