import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WORKFLOW,
  applyAction,
  computeCounts,
  deptCode,
  makeProjectNumber,
  isDuplicateProjectNumber,
  normalizeConfig,
  projectRolesForUser,
  requiredStages,
  validateProject,
  type Actor,
} from '@/lib/project-workflow';
import type { Project } from '@/types';

const admin: Actor = { name: 'admin', role: 'Super Admin', dept: 'Management', roles: projectRolesForUser({ role: 'Super Admin', dept: 'Management' }) };
const creator: Actor = { name: 'Alice', role: 'Employee', dept: 'Marketing', roles: projectRolesForUser({ role: 'Employee', dept: 'Marketing' }) };
const deptMgr: Actor = { name: 'Dana', role: 'Manager', dept: 'Marketing', roles: projectRolesForUser({ role: 'Manager', dept: 'Marketing' }) };
const finance: Actor = { name: 'Fay', role: 'Employee', dept: 'Finance', roles: projectRolesForUser({ role: 'Employee', dept: 'Finance' }) };
const finalApprover: Actor = { name: 'Mona', role: 'Employee', dept: 'Management', roles: projectRolesForUser({ role: 'Employee', dept: 'Management' }) };

function baseProject(over: Partial<Project> = {}): Partial<Project> {
  return {
    id: 'PRJ-1', name: 'Test', dept: 'Marketing', category: 'Campaign',
    priority: 'Medium', objectives: 'grow', startDate: '2026-01-01', endDate: '2026-06-30',
    currency: 'AED', estimatedBudget: 100000, status: 'Draft', workflowStage: 'draft',
    // F1: governance fields required before submission
    justification: 'Business need', scope: 'In scope', successCriteria: 'Met targets',
    deliverables: 'Final report', risks: 'Delivery risk', strategicAlignment: 'Alignment statement',
    ...over,
  };
}

/** Finance has checked, verified and released the ceiling for a AED 100,000 project. */
const RELEASED = { released: true, ceiling: 100000, requested: 100000, blockers: [] as string[] };

describe('project roles', () => {
  it('grants all PM roles to Super Admin', () => {
    expect(admin.roles).toContain('project-admin');
    expect(admin.roles).toContain('final-approver');
  });
  it('maps managers to dept-manager + project-manager', () => {
    expect(deptMgr.roles).toContain('dept-manager');
    expect(deptMgr.roles).toContain('project-manager');
  });
  it('maps Finance dept to finance-reviewer', () => {
    expect(finance.roles).toContain('finance-reviewer');
  });
});

describe('workflow transitions', () => {
  it('submit moves a draft to the first required stage', () => {
    const r = applyAction({ project: baseProject(), action: 'Submit', actor: creator, config: DEFAULT_WORKFLOW, threshold: 50000 });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('dept-manager');
    expect(r.patch?.status).toBe('Pending Approval');
  });

  it('department manager approval advances to the next stage', () => {
    const p = baseProject({ workflowStage: 'dept-manager', submittedBy: 'Alice' });
    const r = applyAction({ project: p, action: 'Approve', actor: deptMgr, config: DEFAULT_WORKFLOW, threshold: 50000 });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('finance');
  });

  it('low-budget projects skip the finance stage', () => {
    const low = baseProject({ estimatedBudget: 1000 });
    const stages = requiredStages(DEFAULT_WORKFLOW, low, 50000).map(s => s.id);
    expect(stages).toEqual(['dept-manager', 'final']);
    const withStrategic = requiredStages(DEFAULT_WORKFLOW, baseProject({ estimatedBudget: 1000, dept: 'Strategy' }), 50000).map(s => s.id);
    expect(withStrategic).toEqual(['dept-manager', 'strategic', 'final']);
  });

  it('approving the final stage marks the project Approved', () => {
    const p = baseProject({ workflowStage: 'final', estimatedBudget: 1000 });
    const r = applyAction({ project: p, action: 'Approve', actor: finalApprover, config: DEFAULT_WORKFLOW, threshold: 0 });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('approved');
    expect(r.patch?.status).toBe('Approved');
  });

  it('blocks separation of duties: cannot approve own submission', () => {
    const p = baseProject({ workflowStage: 'dept-manager', submittedBy: 'Dana' });
    const r = applyAction({ project: p, action: 'Approve', actor: deptMgr, config: DEFAULT_WORKFLOW });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/separation of duties/i);
  });

  it('requires a reason to reject', () => {
    const p = baseProject({ workflowStage: 'dept-manager', submittedBy: 'Alice' });
    const r = applyAction({ project: p, action: 'Reject', actor: deptMgr, config: DEFAULT_WORKFLOW, reason: '' });
    expect(r.ok).toBe(false);
  });

  it('returns a project for correction with a reason', () => {
    const p = baseProject({ workflowStage: 'dept-manager', submittedBy: 'Alice' });
    const r = applyAction({ project: p, action: 'Return', actor: deptMgr, config: DEFAULT_WORKFLOW, reason: 'Missing scope' });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('returned');
    expect(r.patch?.sentBackCount).toBe(1);
  });

  it('full lifecycle approval → planning → execution → closure → completed', () => {
    const p1 = applyAction({ project: baseProject({ workflowStage: 'final' }), action: 'Approve', actor: admin, config: DEFAULT_WORKFLOW });
    expect(p1.toStage).toBe('approved');
    const p2 = applyAction({ project: { ...baseProject(), workflowStage: 'approved', pm: 'Dana' }, action: 'Start Planning', actor: admin, config: DEFAULT_WORKFLOW });
    expect(p2.toStage).toBe('planned');
    const p3 = applyAction({
      project: { ...baseProject(), workflowStage: 'planned', pm: 'Dana' }, action: 'Start Execution',
      actor: admin, config: DEFAULT_WORKFLOW, budgetGate: RELEASED,
    });
    expect(p3.toStage).toBe('in-progress');
    const p4 = applyAction({ project: { ...baseProject(), workflowStage: 'in-progress' }, action: 'Submit Closure', actor: admin, config: DEFAULT_WORKFLOW });
    expect(p4.toStage).toBe('closure');
    const p5 = applyAction({ project: { ...baseProject(), workflowStage: 'closure', finalDeliverables: 'fd', acceptanceEvidence: 'ae', lessonsLearned: 'll', sponsorSignOff: 'Sp', actualFinalCost: 95000 }, action: 'Approve Closure', actor: finalApprover, config: DEFAULT_WORKFLOW });
    expect(p5.toStage).toBe('completed');
    expect(p5.patch?.completion).toBe(100);
  });
});

describe('finance money gate', () => {
  it('blocks the Finance stage until the ceiling is released', () => {
    const p = baseProject({
      workflowStage: 'finance', submittedBy: 'Alice', fundingSource: 'Dept OPEX', costType: 'Operating',
      budgetBreakdown: '[{"item":"Works","amount":1000}]',
    });
    const blocked = applyAction({
      project: p, action: 'Approve', actor: finance, config: DEFAULT_WORKFLOW,
      budgetGate: { ...RELEASED, released: false, blockers: ['Finance has not allocated a Finance budget to this project.'] },
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/budget check incomplete/i);
    const allowed = applyAction({ project: p, action: 'Approve', actor: finance, config: DEFAULT_WORKFLOW, budgetGate: RELEASED });
    expect(allowed.ok).toBe(true);
  });

  it('blocks the start when the released ceiling is below the approved budget', () => {
    const r = applyAction({
      project: { ...baseProject(), workflowStage: 'planned', pm: 'Dana' }, action: 'Start Execution', actor: admin,
      config: DEFAULT_WORKFLOW,
      budgetGate: { released: false, ceiling: 40000, requested: 100000, blockers: ['The released ceiling of AED 40,000 is below the approved project budget of AED 100,000.'] },
    });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/below the approved project budget/i);
  });

  it('lets a project that skips the Finance stage start', () => {
    const r = applyAction({
      project: { ...baseProject(), workflowStage: 'planned', pm: 'Dana', estimatedBudget: 1000 },
      action: 'Start Execution', actor: admin, config: DEFAULT_WORKFLOW, threshold: 50000,
    });
    expect(r.toStage).toBe('in-progress');
  });
});

describe('project number + validation', () => {
  it('derives department codes', () => {
    expect(deptCode('Marketing')).toBe('MKT');
    expect(deptCode('')).toBe('GEN');
  });
  it('generates sequential unique project numbers', () => {
    const nums = ['PRJ-MKT-2026-001', 'PRJ-MKT-2026-003'];
    expect(makeProjectNumber(nums, 'Marketing', 2026)).toBe('PRJ-MKT-2026-004');
    expect(makeProjectNumber([], 'Marketing', 2026)).toBe('PRJ-MKT-2026-001');
  });
  it('detects duplicate project numbers', () => {
    expect(isDuplicateProjectNumber(['PRJ-MKT-2026-001'], 'prj-mkt-2026-001')).toBe(true);
    expect(isDuplicateProjectNumber(['PRJ-MKT-2026-001'], 'PRJ-MKT-2026-002')).toBe(false);
  });
  it('flags missing mandatory fields and invalid dates', () => {
    const res = validateProject({ name: 'X', startDate: '2026-05-01', endDate: '2026-04-01' }, { full: true });
    expect(res.ok).toBe(false);
    expect(res.fieldErrors.endDate).toMatch(/on or after/i);
    expect(res.fieldErrors.dept).toBeTruthy();
  });
});

describe('config normalization + counts', () => {
  it('falls back to the default workflow for empty config', () => {
    expect(normalizeConfig(null).stages.length).toBe(4);
  });
  it('computes permission-aware dashboard counts', () => {
    const projects: Partial<Project>[] = [
      { workflowStage: 'draft', status: 'Draft' },
      { workflowStage: 'dept-manager', status: 'Pending Approval' },
      { workflowStage: 'in-progress', status: 'In Progress' },
      { workflowStage: 'completed', status: 'Completed' },
      { workflowStage: 'returned', status: 'Returned for Correction' },
    ];
    const c = computeCounts(projects, { roles: ['project-admin'], today: '2026-01-01' });
    expect(c.total).toBe(5);
    expect(c.draft).toBe(1);
    expect(c.awaitingApproval).toBe(1);
    expect(c.active).toBe(1);
    expect(c.completed).toBe(1);
    expect(c.returnedOrRejected).toBe(1);
    expect(c.pendingForMe).toBe(1);
  });
});
