import { describe, expect, it } from 'vitest';
import { healthBreaches, nextRiskRef, occurToIssue, residualScore, reviewOverdue, riskScore, riskTransition } from '@/lib/project-risks';
import { dueBucket, inboxItems } from '@/lib/project-approval-inbox';
import { addWorkingDays, isWorkingDay } from '@/lib/working-days';

describe('risk and issue rules', () => {
  it('scores likelihood × impact with a maximum of 25', () => {
    expect(riskScore('Low', 'High')).toBe(5);
    expect(riskScore('High', 'High')).toBe(25);
    expect(riskScore('Happened', 'Medium')).toBe(15);
    expect(riskScore(undefined, 'High')).toBe(0);
    expect(residualScore({ residualLikelihood: 'Medium', residualImpact: 'Medium' })).toBe(9);
    expect(residualScore({})).toBeNull();
  });

  it('needs a plan and a review date, and keeps closed items closed', () => {
    expect(riskTransition({ status: 'Open', type: 'Risk' }, 'update-plan', { plan: 'Night crew' })).toMatchObject({ ok: false });
    expect(riskTransition({ status: 'Open', type: 'Risk' }, 'update-plan', { plan: 'Night crew', reviewDate: '2026-12-30' })).toEqual({ ok: true, next: 'Watching' });
    expect(riskTransition({ status: 'Closed', type: 'Risk' }, 'escalate', { reason: 'x' })).toMatchObject({ ok: false });
    expect(riskTransition({ status: 'Open', type: 'Issue' }, 'occurred')).toMatchObject({ ok: false });
  });

  it('turns a risk that happened into one linked issue with the real cost and delay', () => {
    const issue = occurToIssue({ id: 'r1', ref: 'RSK-0001', projectId: 'p1', type: 'Risk', title: 'Tide', impact: 'High', status: 'Open' },
      { cost: 12000, days: 6 }, { id: 'i1', ref: 'ISS-0001', who: 'Saif', now: '2026-12-21' });
    expect(issue).toMatchObject({ type: 'Issue', sourceRiskId: 'r1', costImpact: 12000, delayDays: 6, score: 25, status: 'Open' });
  });

  it('flags review dates that passed only on open items', () => {
    expect(reviewOverdue({ reviewDate: '2026-12-01', status: 'Open' }, '2026-12-21')).toBe(true);
    expect(reviewOverdue({ reviewDate: '2026-12-01', status: 'Closed' }, '2026-12-21')).toBe(false);
  });

  it('raises each health breach once', () => {
    const rules = { cpiMin: 0.9, spiMin: 0.9, daysLate: 30 };
    const projects = [{ id: 'p1', cpi: 0.8, spi: 0.95, endDate: '2026-10-01', status: 'In Progress' }, { id: 'p2', cpi: null, spi: null, status: 'Completed' }];
    expect(healthBreaches(projects, rules, '2026-12-21', new Set()).map(b => b.rule)).toEqual(['cpi<0.9', 'late>=30']);
    expect(healthBreaches(projects, rules, '2026-12-21', new Set(['p1|cpi<0.9'])).map(b => b.rule)).toEqual(['late>=30']);
  });

  it('numbers risks and issues separately', () => {
    expect(nextRiskRef(['RSK-0002', 'ISS-0007'], 'Risk')).toBe('RSK-0003');
    expect(nextRiskRef(['RSK-0002', 'ISS-0007'], 'Issue')).toBe('ISS-0008');
  });
});

describe('approval inbox rules', () => {
  it('puts due dates in Overdue / Today / Within 4 days / Later / No due date', () => {
    const t = '2026-12-21';
    expect(dueBucket('2026-12-20', t)).toBe('Overdue');
    expect(dueBucket('2026-12-21T10:00:00Z', t)).toBe('Today');
    expect(dueBucket('2026-12-25', t)).toBe('Within 4 days');
    expect(dueBucket('2026-12-30', t)).toBe('Later');
    expect(dueBucket('', t)).toBe('No due date');
  });

  it('lists projects at an approval stage as waiting for me or with others', () => {
    const items = inboxItems({
      projects: [
        { id: 'p1', name: 'Jetty', workflowStage: 'finance', approverDueDate: '2026-12-20', estimatedBudget: 500 },
        { id: 'p2', name: 'Trail', workflowStage: 'final' },
        { id: 'p3', name: 'Kiosk', workflowStage: 'in-progress' },
      ],
      changes: [], today: '2026-12-21',
      mayAct: p => ({ allowed: p.id === 'p1' }),
    });
    expect(items.map(i => [i.projectId, i.status, i.bucket])).toEqual([['p1', 'Waiting for me', 'Overdue'], ['p2', 'With others', 'No due date']]);
  });
});

describe('UAE working days', () => {
  it('skips Saturday and Sunday and listed holidays', () => {
    expect(isWorkingDay('2026-12-19')).toBe(false); // Saturday
    expect(addWorkingDays('2026-12-18', 1)).toBe('2026-12-21'); // Friday + 1 = Monday
    expect(addWorkingDays('2026-12-01', 1, ['2026-12-02', '2026-12-03'])).toBe('2026-12-04');
    expect(addWorkingDays('2026-12-19', 0)).toBe('2026-12-21');
  });
});

import { checklistProgress, hasFailedLine } from '@/lib/task-checklist';
describe('task checklist', () => {
  it('counts OK and N/A as done and stays null without lines', () => {
    const l = (result: string) => ({ id: result + Math.random(), taskId: 't', item: 'x', result });
    expect(checklistProgress([])).toBeNull();
    expect(checklistProgress([l('OK'), l('N/A'), l('Not OK'), l(''), l('OK')])).toBe(60);
    expect(hasFailedLine([l('OK'), l('Not OK')])).toBe(true);
  });
});

import { DEFAULT_WORKFLOW, projectReviewerActions } from '@/lib/project-workflow';

describe('per-project delegation end', () => {
  const finance = (username: string) => ({ username, name: username, role: 'Manager', dept: 'Finance', roles: ['finance-reviewer'] as never });
  const base = { id: 'p', workflowStage: 'finance', status: 'Pending Approval', dept: 'Projects', submittedBy: 'pm1', pm: 'pm1' };
  it('the gate goes back to the earlier named approver after the until date', () => {
    const p = { ...base, assignedApprover: 'y', delegatedTo: 'y', delegatedFrom: 'x', delegatedUntil: '2020-01-01' };
    expect(projectReviewerActions(p as never, finance('x'), DEFAULT_WORKFLOW)).toContain('Approve');
    expect(projectReviewerActions(p as never, finance('y'), DEFAULT_WORKFLOW)).toEqual([]);
    expect(projectReviewerActions(p as never, finance('z'), DEFAULT_WORKFLOW)).toEqual([]);
  });
  it('with no earlier approver, the stage role decides after the until date', () => {
    const p = { ...base, assignedApprover: 'y', delegatedTo: 'y', delegatedUntil: '2020-01-01' };
    expect(projectReviewerActions(p as never, finance('z'), DEFAULT_WORKFLOW)).toContain('Approve');
  });
  it('the delegate decides while the delegation lasts', () => {
    const p = { ...base, assignedApprover: 'y', delegatedTo: 'y', delegatedFrom: 'x', delegatedUntil: '2999-01-01' };
    expect(projectReviewerActions(p as never, finance('y'), DEFAULT_WORKFLOW)).toContain('Approve');
    expect(projectReviewerActions(p as never, finance('x'), DEFAULT_WORKFLOW)).toEqual([]);
  });
});

describe('inbox decision kinds', () => {
  it('asks mayAct with the closure and change kinds', () => {
    const seen: string[] = [];
    inboxItems({
      projects: [{ id: 'a', workflowStage: 'closure' }, { id: 'b', workflowStage: 'in-progress' }],
      changes: [{ id: 'c1', projectId: 'b', status: 'Pending', requestedBy: 'u' }],
      today: '2026-12-21',
      mayAct: (p, what) => { seen.push(`${p.id}:${what.kind}`); return { allowed: what.kind === 'closure' }; },
    });
    expect(seen).toEqual(['a:closure', 'b:change']);
  });
});
