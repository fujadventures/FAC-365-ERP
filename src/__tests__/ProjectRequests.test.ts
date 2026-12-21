import { describe, expect, it } from 'vitest';
import {
  nextRequestRef, rankRequests, requestLocked, requestScore, requestStatusFromProject, requestTransition, waterline, whatIf,
} from '@/lib/project-requests';

describe('project request rules', () => {
  it('scores 4×25 to 100 and clamps out-of-range answers', () => {
    expect(requestScore({ fit: 25, value: 25, risk: 25, urgency: 25 })).toBe(100);
    expect(requestScore({ fit: 40, value: -3, risk: 10, urgency: null })).toBe(35);
  });

  it('ranks open requests by score, then by the earlier submission', () => {
    const ranked = rankRequests([
      { id: 'a', status: 'Scoring', fit: 10, value: 10, risk: 10, urgency: 10, submittedAt: '2026-12-02' },
      { id: 'b', status: 'Scoring', fit: 20, value: 20, risk: 20, urgency: 20, submittedAt: '2026-12-05' },
      { id: 'c', status: 'In approval', fit: 10, value: 10, risk: 10, urgency: 10, submittedAt: '2026-12-01' },
      { id: 'd', status: 'Parked', fit: 25, value: 25, risk: 25, urgency: 25 },
    ]);
    expect(Object.fromEntries(ranked.map(r => [r.id, r.rank]))).toEqual({ a: 3, b: 1, c: 2, d: 0 });
  });

  it('waterline marks rows until the money left is used', () => {
    const rows = [{ id: 'x', rank: 1, estimate: 600 }, { id: 'y', rank: 2, estimate: 500 }, { id: 'z', rank: 3, estimate: 100 }];
    expect(waterline(rows, 1000)).toEqual([
      { id: 'x', cumulative: 600, aboveLine: true },
      { id: 'y', cumulative: 1100, aboveLine: false },
      { id: 'z', cumulative: 1200, aboveLine: false },
    ]);
    expect(whatIf(rows, ['y'], 1000).map(r => r.aboveLine)).toEqual([true, true]);
  });

  it('waterline with no known fund marks none and survives an empty list', () => {
    expect(waterline([{ id: 'x', rank: 1, estimate: 1 }], null)[0].aboveLine).toBe(false);
    expect(waterline([], 500)).toEqual([]);
  });

  it('send needs all four scores and a cost; park and reject need a reason', () => {
    expect(requestTransition({ status: 'Scoring', fit: 1, value: 1, risk: 1, estimate: 10 }, 'send')).toMatchObject({ ok: false });
    expect(requestTransition({ status: 'Scoring', fit: 1, value: 1, risk: 1, urgency: 0, estimate: 10 }, 'send')).toEqual({ ok: true, next: 'In approval' });
    expect(requestTransition({ status: 'Draft' }, 'park')).toMatchObject({ ok: false });
    expect(requestTransition({ status: 'Draft' }, 'park', { reason: 'No fund this year' })).toEqual({ ok: true, next: 'Parked' });
    expect(requestTransition({ status: 'In approval' }, 'reject', { reason: 'x' })).toMatchObject({ ok: false });
  });

  it('locks a request in approval and follows the linked project', () => {
    expect(requestLocked({ status: 'In approval' })).toBe(true);
    expect(requestLocked({ status: 'Scoring' })).toBe(false);
    expect(requestStatusFromProject({ status: 'In approval' }, { workflowStage: 'planned' })).toBe('Approved');
    expect(requestStatusFromProject({ status: 'In approval' }, { workflowStage: 'rejected' })).toBe('Rejected');
    expect(requestStatusFromProject({ status: 'In approval' }, { workflowStage: 'finance' })).toBe('In approval');
  });

  it('numbers requests per year', () => {
    expect(nextRequestRef(['REQ-2026-004', 'REQ-2025-010'], 2026)).toBe('REQ-2026-005');
    expect(nextRequestRef([], 2027)).toBe('REQ-2027-001');
  });
});
