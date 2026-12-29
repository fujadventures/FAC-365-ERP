import { describe, it, expect } from 'vitest';
import type { AdvancedLetter } from '@/types';
import {
  applyLetterFilters, sortLetters, paginate, resolveDateRange, parseLetterDate,
  isFilterActive, activeFilterCount, canViewConfidential, canReviewOfficialLetter, isOverdue,
  EMPTY_FILTERS, DEFAULT_SORT,
  type LetterFilters,
} from '@/lib/letter-filters';

// ─── Test fixtures ───
const mk = (o: Partial<AdvancedLetter> = {}): AdvancedLetter => ({
  id: 'L-1',
  letterNo: 'OUT-2026-001',
  date: '2026-06-15',
  subject: 'Partnership Agreement',
  type: 'External',
  recipient: 'Ministry of Tourism',
  description: 'Partnership discussion',
  priority: 'Medium',
  status: 'Draft',
  createdBy: 'admin',
  createdByName: 'Ahmed Ali',
  attachments: [],
  comments: [],
  direction: 'Outgoing',
  tags: [],
  cc: [],
  bcc: [],
  body: '',
  signatures: [],
  qrData: '',
  auditTrail: [],
  ...o,
});

const LETTERS: AdvancedLetter[] = [
  mk({ id: 'A', letterNo: 'OUT-001', subject: 'Budget Approval', direction: 'Outgoing', date: '2026-06-15', status: 'Draft', priority: 'High', recipient: 'Finance Dept', createdByName: 'Ahmed Ali' }),
  mk({ id: 'B', letterNo: 'OUT-002', subject: 'Training Request', direction: 'Outgoing', date: '2026-06-20', status: 'Approved', priority: 'Low', recipient: 'HR Dept', createdByName: 'Sara Khan', senderDept: 'HR', assignTo: 'Sara Khan' }),
  mk({ id: 'C', letterNo: 'IN-001', subject: 'Permit Renewal', direction: 'Incoming', date: '2026-07-01', status: 'Received', priority: 'Urgent', recipient: 'Operations', senderName: 'Municipality', senderDept: 'Municipality', assignTo: 'Omar Zain' }),
  mk({ id: 'D', letterNo: 'IN-002', subject: 'Complaint Follow-up', direction: 'Incoming', date: '2026-07-10', status: 'Completed', priority: 'Medium', recipient: 'Customer Service', senderName: 'Public', senderDept: 'Public', isConfidential: true, assignTo: 'Omar Zain' }),
  mk({ id: 'E', letterNo: 'OUT-003', subject: 'Vendor Contract', direction: 'Outgoing', date: '2025-12-31', status: 'Sent', priority: 'High', recipient: 'Al Futtaim', createdByName: 'Ahmed Ali', isConfidential: true }),
];

const f = (o: Partial<LetterFilters> = {}): LetterFilters => ({ ...EMPTY_FILTERS, ...o });

// ─── Date parsing ───
describe('parseLetterDate', () => {
  it('parses YYYY-MM-DD as a local calendar day, not UTC', () => {
    const d = parseLetterDate('2026-06-15')!;
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(5); // June
    expect(d.getDate()).toBe(15);
  });

  it('parses datetime strings', () => {
    expect(parseLetterDate('2026-06-15 14:30')).not.toBeNull();
  });

  it('returns null for empty/invalid input', () => {
    expect(parseLetterDate('')).toBeNull();
    expect(parseLetterDate(undefined)).toBeNull();
    expect(parseLetterDate('not-a-date')).toBeNull();
  });
});

// ─── Date range presets and boundaries ───
describe('resolveDateRange — presets and boundaries', () => {
  const ref = new Date(2026, 6, 15); // Wed 15 Jul 2026

  it('Today → single day window', () => {
    const { from, to } = resolveDateRange('today', '', '', ref);
    expect(from!.getDate()).toBe(15);
    expect(to!.getDate()).toBe(15);
  });

  it('This Week → Monday..Sunday containing ref', () => {
    const { from, to } = resolveDateRange('week', '', '', ref);
    expect(from!.getDay()).toBe(1); // Monday
    expect(to!.getDay()).toBe(0);   // Sunday
    expect(from!.getDate()).toBe(13);
    expect(to!.getDate()).toBe(19);
  });

  it('This Month → 1st..last day', () => {
    const { from, to } = resolveDateRange('month', '', '', ref);
    expect(from!.getDate()).toBe(1);
    expect(to!.getDate()).toBe(31); // July has 31 days
  });

  it('This Year → 1 Jan..31 Dec', () => {
    const { from, to } = resolveDateRange('year', '', '', ref);
    expect(from!.getMonth()).toBe(0);
    expect(to!.getMonth()).toBe(11);
    expect(to!.getDate()).toBe(31);
  });

  it('Custom range is inclusive on both ends', () => {
    const { from, to } = resolveDateRange('custom', '2026-06-15', '2026-06-20', ref);
    expect(from!.getDate()).toBe(15);
    expect(to!.getDate()).toBe(20);
  });

  it('Custom range tolerates swapped endpoints', () => {
    const { from, to } = resolveDateRange('custom', '2026-06-20', '2026-06-15', ref);
    expect(from!.getDate()).toBe(15);
    expect(to!.getDate()).toBe(20);
  });

  it('Any date → no bounds', () => {
    const { from, to } = resolveDateRange('any', '', '', ref);
    expect(from).toBeNull();
    expect(to).toBeNull();
  });
});

// ─── Direction filters (Incoming / Outgoing separately) ───
describe('applyLetterFilters — direction', () => {
  it('All returns every non-confidential letter', () => {
    const out = applyLetterFilters(LETTERS, f(), { role: 'User' });
    expect(out.map(l => l.id)).toEqual(['A', 'B', 'C']);
  });

  it('Outgoing returns only outgoing letters', () => {
    const out = applyLetterFilters(LETTERS, f({ direction: 'Outgoing' }), { role: 'User' });
    expect(out.map(l => l.id)).toEqual(['A', 'B']);
  });

  it('Incoming returns only incoming letters', () => {
    const out = applyLetterFilters(LETTERS, f({ direction: 'Incoming' }), { role: 'User' });
    expect(out.map(l => l.id)).toEqual(['C']);
  });
});

// ─── RBAC ───
describe('confidential access control', () => {
  it('canViewConfidential allows manager/admin/super admin only', () => {
    expect(canViewConfidential('Super Admin')).toBe(true);
    expect(canViewConfidential('admin')).toBe(true);
    expect(canViewConfidential('Manager')).toBe(true);
    expect(canViewConfidential('User')).toBe(false);
    expect(canViewConfidential('employee')).toBe(false);
    expect(canViewConfidential(undefined)).toBe(false);
  });

  it('a plain user never receives confidential letters', () => {
    const out = applyLetterFilters(LETTERS, f(), { role: 'User' });
    expect(out.find(l => l.id === 'D')).toBeUndefined();
    expect(out.find(l => l.id === 'E')).toBeUndefined();
  });

  it('a manager receives confidential letters', () => {
    const out = applyLetterFilters(LETTERS, f(), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('confidential facet cannot leak records to a plain user', () => {
    const out = applyLetterFilters(LETTERS, f({ confidential: 'yes' }), { role: 'User' });
    expect(out).toHaveLength(0);
  });

  it('confidential=yes returns only confidential rows for a manager', () => {
    const out = applyLetterFilters(LETTERS, f({ confidential: 'yes' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['D', 'E']);
  });

  it('confidential=no excludes confidential rows', () => {
    const out = applyLetterFilters(LETTERS, f({ confidential: 'no' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['A', 'B', 'C']);
  });
});

// ─── Search ───
describe('applyLetterFilters — search', () => {
  it('matches letter number', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'OUT-002' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['B']);
  });

  it('matches subject case-insensitively', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'budget' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['A']);
  });

  it('matches sender name', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'municipality' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['C']);
  });

  it('matches recipient', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'al futtaim' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['E']);
  });

  it('matches keywords in description', () => {
    const rows = [
      mk({ id: 'K1', description: 'Partnership discussion' }),
      mk({ id: 'K2', description: 'Unrelated content' }),
    ];
    const out = applyLetterFilters(rows, f({ q: 'discussion' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['K1']);
  });

  it('requires ALL whitespace-separated terms to match', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'budget approval' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['A']);
    const none = applyLetterFilters(LETTERS, f({ q: 'budget training' }), { role: 'Manager' });
    expect(none).toHaveLength(0);
  });

  it('trims and ignores whitespace-only search', () => {
    const out = applyLetterFilters(LETTERS, f({ q: '   ' }), { role: 'Manager' });
    expect(out).toHaveLength(5);
  });
});

// ─── Single-facet filters ───
describe('applyLetterFilters — status, priority, dept, assignee', () => {
  it('filters by status', () => {
    expect(applyLetterFilters(LETTERS, f({ status: 'Draft' }), { role: 'Manager' }).map(l => l.id)).toEqual(['A']);
  });

  it('filters by priority', () => {
    expect(applyLetterFilters(LETTERS, f({ priority: 'Urgent' }), { role: 'Manager' }).map(l => l.id)).toEqual(['C']);
  });

  it('filters by department', () => {
    expect(applyLetterFilters(LETTERS, f({ dept: 'HR' }), { role: 'Manager' }).map(l => l.id)).toEqual(['B']);
  });

  it('filters by assigned employee', () => {
    expect(applyLetterFilters(LETTERS, f({ assignTo: 'Omar Zain' }), { role: 'Manager' }).map(l => l.id)).toEqual(['C', 'D']);
  });

  it('returns empty for an unknown status', () => {
    expect(applyLetterFilters(LETTERS, f({ status: 'Nonexistent' }), { role: 'Manager' })).toHaveLength(0);
  });
});

// ─── Extended facets ───
describe('applyLetterFilters — extended facets', () => {
  const now = new Date(2026, 6, 15);

  const RICH: AdvancedLetter[] = [
    mk({ id: 'R1', type: 'Internal', createdBy: 'admin', attachments: [{ id: 'a1', name: 'x.pdf' } as any], signatures: [{ id: 's1' } as any], dueDate: '2026-07-01' }),
    mk({ id: 'R2', type: 'External', createdBy: 'sara', attachments: [], signatures: [], dueDate: '2026-08-01' }),
    mk({ id: 'R3', type: 'External', createdBy: 'sara', attachments: [{ id: 'a2', name: 'y.pdf' } as any], signatures: [], status: 'Completed', dueDate: '2026-01-01' }),
    mk({ id: 'R4', type: 'Internal', createdBy: 'admin', archivedAt: '2026-05-01' }),
  ];

  it('filters by letter type (Internal/External)', () => {
    expect(applyLetterFilters(RICH, f({ letterType: 'External' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R2', 'R3']);
    expect(applyLetterFilters(RICH, f({ letterType: 'Internal' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R1', 'R4']);
  });

  it('filters by author', () => {
    expect(applyLetterFilters(RICH, f({ createdBy: 'sara' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R2', 'R3']);
  });

  it('filters by attachment presence', () => {
    expect(applyLetterFilters(RICH, f({ hasAttachment: 'yes' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R1', 'R3']);
    expect(applyLetterFilters(RICH, f({ hasAttachment: 'no' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R2', 'R4']);
  });

  it('filters by signature presence', () => {
    expect(applyLetterFilters(RICH, f({ signed: 'yes' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R1']);
    expect(applyLetterFilters(RICH, f({ signed: 'no' }), { role: 'Manager' })).toHaveLength(3);
  });

  it('filters by due-date presence', () => {
    expect(applyLetterFilters(RICH, f({ hasDueDate: 'yes' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R1', 'R2', 'R3']);
    expect(applyLetterFilters(RICH, f({ hasDueDate: 'no' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R4']);
  });

  it('filters by archived state', () => {
    expect(applyLetterFilters(RICH, f({ archived: 'yes' }), { role: 'Manager' }).map(l => l.id)).toEqual(['R4']);
    expect(applyLetterFilters(RICH, f({ archived: 'no' }), { role: 'Manager' })).toHaveLength(3);
  });

  it('overdue excludes terminal and archived letters', () => {
    // R1 due 2026-07-01 (past, Draft) → overdue. R2 due 2026-08-01 → future.
    // R3 past due but Completed → not overdue. R4 archived with no due date.
    expect(applyLetterFilters(RICH, f({ overdue: 'yes' }), { role: 'Manager', now }).map(l => l.id)).toEqual(['R1']);
  });

  it('overdue=no returns everything not overdue', () => {
    expect(applyLetterFilters(RICH, f({ overdue: 'no' }), { role: 'Manager', now }).map(l => l.id)).toEqual(['R2', 'R3', 'R4']);
  });

  it('isOverdue ignores letters without a due date', () => {
    expect(isOverdue(mk({ dueDate: undefined }), now)).toBe(false);
  });

  it('isOverdue ignores Sent letters', () => {
    expect(isOverdue(mk({ dueDate: '2026-01-01', status: 'Sent' }), now)).toBe(false);
  });

  it('isOverdue treats the due date itself as not yet overdue', () => {
    expect(isOverdue(mk({ dueDate: '2026-07-15', status: 'Draft' }), now)).toBe(false);
  });
});

// ─── Extended option validation ───
describe('applyLetterFilters — extended facets combined with existing ones', () => {
  it('addresses the shipped fixture set correctly', () => {
    // LETTERS: A/B outgoing, C incoming, D/E confidential.
    expect(applyLetterFilters(LETTERS, f({ letterType: 'External' }), { role: 'Manager' }).map(l => l.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
    // All fixtures share the base `createdBy: 'admin'`; only direction narrows it.
    expect(applyLetterFilters(LETTERS, f({ direction: 'Outgoing', createdBy: 'admin' }), { role: 'Manager' }).map(l => l.id)).toEqual(['A', 'B', 'E']);
  });
});

// ─── Combined filters ───
describe('applyLetterFilters — combinations', () => {
  it('direction + status', () => {
    const out = applyLetterFilters(LETTERS, f({ direction: 'Outgoing', status: 'Approved' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['B']);
  });

  it('search + status + priority', () => {
    const out = applyLetterFilters(LETTERS, f({ q: 'request', status: 'Approved', priority: 'Low' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['B']);
  });

  it('direction + date year + priority', () => {
    const out = applyLetterFilters(LETTERS, f({ direction: 'Incoming', datePreset: 'year', priority: 'Urgent' }), { role: 'Manager', now: new Date(2026, 6, 15) });
    expect(out.map(l => l.id)).toEqual(['C']);
  });

  it('dept + assignee + confidential', () => {
    const out = applyLetterFilters(LETTERS, f({ dept: 'Public', assignTo: 'Omar Zain', confidential: 'yes' }), { role: 'Manager' });
    expect(out.map(l => l.id)).toEqual(['D']);
  });

  it('contradictory filters yield empty', () => {
    const out = applyLetterFilters(LETTERS, f({ direction: 'Incoming', status: 'Draft' }), { role: 'Manager' });
    expect(out).toHaveLength(0);
  });
});

// ─── Date filtering boundaries ───
describe('applyLetterFilters — date boundaries', () => {
  const now = new Date(2026, 6, 15);

  it('custom range includes the boundary dates themselves', () => {
    const out = applyLetterFilters(LETTERS, f({ datePreset: 'custom', dateFrom: '2026-06-15', dateTo: '2026-06-20' }), { role: 'Manager', now });
    expect(out.map(l => l.id)).toEqual(['A', 'B']);
  });

  it('custom range excludes letters one day outside', () => {
    const out = applyLetterFilters(LETTERS, f({ datePreset: 'custom', dateFrom: '2026-06-16', dateTo: '2026-06-19' }), { role: 'Manager', now });
    expect(out).toHaveLength(0);
  });

  it('This Year excludes the previous year', () => {
    const out = applyLetterFilters(LETTERS, f({ datePreset: 'year' }), { role: 'Manager', now });
    expect(out.find(l => l.id === 'E')).toBeUndefined(); // 2025-12-31
  });

  it('This Month keeps only current-month letters', () => {
    const out = applyLetterFilters(LETTERS, f({ datePreset: 'month' }), { role: 'Manager', now });
    expect(out.map(l => l.id)).toEqual(['C', 'D']);
  });

  it('letters with unparseable dates are excluded by a date filter', () => {
    const bad = [mk({ id: 'X', date: 'garbage' })];
    const out = applyLetterFilters(bad, f({ datePreset: 'year' }), { role: 'Manager', now });
    expect(out).toHaveLength(0);
  });
});

// ─── Sorting ───
describe('sortLetters', () => {
  it('sorts by date descending by default', () => {
    const out = sortLetters(LETTERS, { key: 'date', dir: 'desc' });
    expect(out[0].id).toBe('D'); // 2026-07-10
    expect(out[out.length - 1].id).toBe('E'); // 2025-12-31
  });

  it('sorts by date ascending', () => {
    const out = sortLetters(LETTERS, { key: 'date', dir: 'asc' });
    expect(out[0].id).toBe('E');
    expect(out[out.length - 1].id).toBe('D');
  });

  it('sorts priority by severity, not alphabetically', () => {
    const out = sortLetters(LETTERS, { key: 'priority', dir: 'desc' });
    expect(out[0].priority).toBe('Urgent');
    expect(out[out.length - 1].priority).toBe('Low');
  });

  it('sorts by subject alphabetically', () => {
    const out = sortLetters(LETTERS, { key: 'subject', dir: 'asc' });
    expect(out[0].subject).toBe('Budget Approval');
  });

  it('does not mutate the input array', () => {
    const copy = [...LETTERS];
    sortLetters(LETTERS, { key: 'subject', dir: 'asc' });
    expect(LETTERS.map(l => l.id)).toEqual(copy.map(l => l.id));
  });

  it('sorts by sender using direction-aware field', () => {
    const out = sortLetters(LETTERS, { key: 'sender', dir: 'asc' });
    // Sender values: Ahmed Ali (outgoing createdByName), Municipality/Public
    // (incoming senderName), Sara Khan (outgoing). Alphabetically Ahmed is first.
    expect(out[0].createdByName).toBe('Ahmed Ali');
    // And the incoming letters sort by senderName.
    const incoming = sortLetters(LETTERS.filter(l => l.direction === 'Incoming'), { key: 'sender', dir: 'asc' });
    expect(incoming[0].senderName).toBe('Municipality');
  });
});

// ─── Pagination ───
describe('paginate', () => {
  const items = Array.from({ length: 23 }, (_, i) => i + 1);

  it('returns the requested page slice', () => {
    const { rows, total, pageCount } = paginate(items, 1, 10);
    expect(total).toBe(23);
    expect(pageCount).toBe(3);
    expect(rows).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('returns a partial final page', () => {
    const { rows } = paginate(items, 3, 10);
    expect(rows).toEqual([21, 22, 23]);
  });

  it('clamps an out-of-range page to the last page', () => {
    const { rows } = paginate(items, 99, 10);
    expect(rows).toEqual([21, 22, 23]);
  });

  it('clamps page 0 / negative to page 1', () => {
    const { rows } = paginate(items, 0, 10);
    expect(rows[0]).toBe(1);
  });

  it('handles an empty list', () => {
    const { rows, total, pageCount } = paginate([], 1, 10);
    expect(rows).toEqual([]);
    expect(total).toBe(0);
    expect(pageCount).toBe(1);
  });

  it('supports different page sizes', () => {
    expect(paginate(items, 1, 50).pageCount).toBe(1);
    expect(paginate(items, 1, 5).pageCount).toBe(5);
  });
});

// ─── Filter state helpers ───
describe('filter state helpers', () => {
  it('isFilterActive is false for the empty filter set', () => {
    expect(isFilterActive(EMPTY_FILTERS)).toBe(false);
  });

  it('isFilterActive is true when any facet is set', () => {
    expect(isFilterActive(f({ status: 'Draft' }))).toBe(true);
    expect(isFilterActive(f({ q: 'x' }))).toBe(true);
    expect(isFilterActive(f({ direction: 'Incoming' }))).toBe(true);
    expect(isFilterActive(f({ datePreset: 'today' }))).toBe(true);
  });

  it('activeFilterCount counts facets but not free text', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount(f({ q: 'abc' }))).toBe(0);
    expect(activeFilterCount(f({ status: 'Draft', priority: 'High' }))).toBe(2);
  });
});

// ─── Reset restores the full authorised set ───
describe('reset filters — acceptance criterion', () => {
  it('resetting restores every letter the role is allowed to see', () => {
    const restricted = applyLetterFilters(LETTERS, f({ direction: 'Incoming', status: 'Draft' }), { role: 'User' });
    expect(restricted).toHaveLength(0);

    const reset = applyLetterFilters(LETTERS, { ...EMPTY_FILTERS }, { role: 'User' });
    expect(reset.map(l => l.id)).toEqual(['A', 'B', 'C']);
  });

  it('resetting as a manager restores confidential letters too', () => {
    const reset = applyLetterFilters(LETTERS, { ...EMPTY_FILTERS }, { role: 'Manager' });
    expect(reset).toHaveLength(5);
  });
});

// ─── End-to-end pipeline: filter → sort → paginate ───
describe('full pipeline matches the table behaviour', () => {
  it('filters, sorts and paginates consistently', () => {
    const filtered = applyLetterFilters(LETTERS, f({ direction: 'Outgoing' }), { role: 'Manager' });
    const sorted = sortLetters(filtered, { key: 'date', dir: 'desc' });
    const { rows, total } = paginate(sorted, 1, 10);
    expect(total).toBe(3);
    expect(rows.map(l => l.id)).toEqual(['B', 'A', 'E']);
  });

  it('page slicing is stable across pages', () => {
    const sorted = sortLetters(LETTERS, { key: 'date', dir: 'desc' });
    const p1 = paginate(sorted, 1, 2).rows.map(l => l.id);
    const p2 = paginate(sorted, 2, 2).rows.map(l => l.id);
    expect(p1).toEqual(['D', 'C']);
    expect(p2).toEqual(['B', 'A']);
  });
});

describe('official letter approval permissions', () => {
  const pending = mk({ status: 'Pending Manager Approval', createdBy: 'writer', createdByName: 'Writer' });

  it('blocks employees even when the letter has no assigned manager', () => {
    expect(canReviewOfficialLetter(pending, { role: 'Employee', username: 'employee' })).toBe(false);
  });

  it('leaves every decision to the General Manager, whoever the letter was assigned to', () => {
    const assigned = { ...pending, managerAssignedTo: 'reviewer' };
    expect(canReviewOfficialLetter(assigned, { role: 'Manager', dept: 'Administration', username: 'other' })).toBe(false);
    expect(canReviewOfficialLetter(assigned, { role: 'Manager', dept: 'Marketing', username: 'reviewer' })).toBe(false);
    expect(canReviewOfficialLetter(assigned, { role: 'Manager', dept: 'Management', username: 'gm' })).toBe(true);
    expect(canReviewOfficialLetter(assigned, { role: 'Super Admin', username: 'admin' })).toBe(true);
    expect(canReviewOfficialLetter({ ...assigned, createdBy: 'reviewer' }, { role: 'Manager', username: 'reviewer' })).toBe(false);
  });

  it('excludes archived and already decided letters', () => {
    const reviewer = { role: 'Manager' };
    expect(canReviewOfficialLetter({ ...pending, archivedAt: '2026-06-20' }, reviewer)).toBe(false);
    expect(canReviewOfficialLetter({ ...pending, status: 'Approved' }, reviewer)).toBe(false);
  });
});
