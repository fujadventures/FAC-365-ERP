import { inDepartment, normalizeAccess } from '@/lib/access-policy';
import type {
  Project,
  ProjectRole,
  ProjectWorkflowStage,
  ProjectWorkflowConfig,
  ProjectWorkflowStep,
  StageCondition,
} from '@/types';

/**
 * Project approval workflow engine (isomorphic — shared by the browser UI and
 * the server guard route). Pure functions only: given a project, an actor and
 * an action, it decides whether the transition is legal and what the next
 * stage/status should be. It never touches the database or the DOM.
 *
 * Lifecycle:
 *   Draft → Submitted → [Dept Manager] → [Finance] → [Strategic] → [Final]
 *         → Approved → Planned → In Progress → Closure Review → Completed
 *   plus Returned for Correction / Resubmitted / Rejected / On Hold / Cancelled.
 */

export const DEFAULT_CURRENCY = 'AED';

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ roles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  'project-creator': 'Project Creator',
  'project-manager': 'Project Manager',
  'dept-manager': 'Department Manager',
  'finance-reviewer': 'Finance Reviewer',
  'strategic-reviewer': 'Strategic Reviewer',
  'final-approver': 'Final Approver',
  'team-member': 'Project Team Member',
  'project-admin': 'Project Administrator',
};

const ALL_ROLES: ProjectRole[] = [
  'project-admin', 'final-approver', 'dept-manager', 'finance-reviewer',
  'strategic-reviewer', 'project-manager', 'project-creator', 'team-member',
];

/**
 * Map an existing ERP user (role + department) onto the PM role set.
 * Reuses the existing ERP roles rather than inventing a parallel account model.
 */
export function projectRolesForUser(user: {
  role?: string; dept?: string; username?: string; name?: string;
} | null | undefined): ProjectRole[] {
  if (!user) return [];
  if (user.role === 'Super Admin') return [...ALL_ROLES];
  const set = new Set<ProjectRole>(['team-member', 'project-creator']);
  if (user.role === 'Manager') { set.add('dept-manager'); set.add('project-manager'); }
  if (inDepartment(user, 'Finance')) set.add('finance-reviewer');
  if (inDepartment(user, 'Strategy', 'Strategy & Innovation')) set.add('strategic-reviewer');
  if (user.dept === 'Projects') { set.add('project-manager'); set.add('dept-manager'); }
  if (user.dept === 'Management') set.add('final-approver');
  return [...set];
}

export function hasProjectRole(roles: ProjectRole[], role: ProjectRole): boolean {
  return roles.includes(role);
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export type WorkflowStageId =
  | 'draft' | 'dept-manager' | 'finance' | 'strategic' | 'final'
  | 'approved' | 'planned' | 'in-progress' | 'closure' | 'completed'
  | 'returned' | 'rejected' | 'on-hold' | 'cancelled';

/** Map a workflow stage id onto the coarse `status` string shown in lists. */
export const STAGE_STATUS: Record<string, string> = {
  draft: 'Draft',
  'dept-manager': 'Pending Approval',
  finance: 'Pending Approval',
  strategic: 'Pending Approval',
  final: 'Pending Approval',
  approved: 'Approved',
  planned: 'Planning',
  'in-progress': 'In Progress',
  closure: 'Closure Review',
  completed: 'Completed',
  returned: 'Returned for Correction',
  rejected: 'Rejected',
  'on-hold': 'On Hold',
  cancelled: 'Cancelled',
};

export const APPROVAL_STAGE_IDS = ['dept-manager', 'finance', 'strategic', 'final'];

/** Human labels for every reachable stage. */
export const STAGE_LABELS: Record<string, string> = {
  draft: 'Draft',
  'dept-manager': 'Department Manager Review',
  finance: 'Finance Review',
  strategic: 'Strategic Alignment Review',
  final: 'Final Authorized Approval',
  approved: 'Approved',
  planned: 'Planned',
  'in-progress': 'In Progress',
  closure: 'Closure Review',
  completed: 'Completed',
  returned: 'Returned for Correction',
  rejected: 'Rejected',
  'on-hold': 'On Hold',
  cancelled: 'Cancelled',
};

export const TERMINAL_STAGE_IDS = ['completed', 'rejected', 'cancelled'];

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ default config â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export const DEFAULT_WORKFLOW: ProjectWorkflowConfig = {
  id: 'default',
  name: 'Standard Project Approval',
  active: true,
  updatedAt: '',
  updatedBy: 'system',
  stages: [
    { id: 'dept-manager', name: 'Department Manager Review', order: 1, approverRole: 'dept-manager', condition: 'always' },
    { id: 'finance', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifFinance' },
    { id: 'strategic', name: 'Strategic Alignment Review', order: 3, approverRole: 'strategic-reviewer', condition: 'ifStrategic' },
    { id: 'final', name: 'Final Authorized Approval', order: 4, approverRole: 'final-approver', condition: 'always' },
  ],
};

export function normalizeConfig(raw: unknown): ProjectWorkflowConfig {
  try {
    const o = raw as Partial<ProjectWorkflowConfig> | null;
    if (!o || !Array.isArray(o.stages) || !o.stages.length) return { ...DEFAULT_WORKFLOW, stages: [...DEFAULT_WORKFLOW.stages] };
    const stages = o.stages
      .filter(s => s && typeof s.id === 'string')
      .map((s, i) => ({
        id: String(s.id),
        name: String(s.name || s.id),
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : i + 1,
        approverRole: (s.approverRole || 'dept-manager') as ProjectWorkflowStage['approverRole'],
        condition: (s.condition || 'always') as StageCondition,
        terminal: Boolean(s.terminal),
      }))
      .sort((a, b) => a.order - b.order);
    return {
      id: String(o.id || 'default'),
      name: String(o.name || 'Project Approval Workflow'),
      active: o.active !== false,
      updatedAt: String(o.updatedAt || ''),
      updatedBy: String(o.updatedBy || 'system'),
      stages,
    };
  } catch {
    return { ...DEFAULT_WORKFLOW, stages: [...DEFAULT_WORKFLOW.stages] };
  }
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ required stage resolution â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function budgetOf(p: Partial<Project>): number {
  return Number(p.estimatedBudget ?? p.budget ?? 0) || 0;
}

export function conditionMet(condition: StageCondition, project: Partial<Project>, threshold: number): boolean {
  const budget = budgetOf(project);
  switch (condition) {
    case 'always': return true;
    case 'ifFinance': return (threshold >= 0 && budget > threshold) || project.dept === 'Finance';
    case 'ifStrategic': return project.dept === 'Strategy' || Boolean(project.strategicRef);
    case 'ifBudgetOverThreshold': return budget > threshold;
    default: return true;
  }
}

/** Ordered list of approval gates that actually apply to this project. */
export function requiredStages(
  config: ProjectWorkflowConfig,
  project: Partial<Project>,
  threshold = 0,
): ProjectWorkflowStage[] {
  return config.stages
    .filter(s => !s.terminal)
    .filter(s => conditionMet(s.condition, project, threshold))
    .sort((a, b) => a.order - b.order);
}

/** First gate that applies (what "Submitted" should move into). */
export function firstStage(project: Partial<Project>, config: ProjectWorkflowConfig, threshold = 0): ProjectWorkflowStage | null {
  return requiredStages(config, project, threshold)[0] || null;
}

function nextStageAfter(stageId: string, project: Partial<Project>, config: ProjectWorkflowConfig, threshold = 0): ProjectWorkflowStage | null {
  const stages = requiredStages(config, project, threshold);
  const idx = stages.findIndex(s => s.id === stageId);
  if (idx === -1) return stages[0] || null;
  return stages[idx + 1] || null;
}

export function stageById(config: ProjectWorkflowConfig, id: string): ProjectWorkflowStage | null {
  return config.stages.find(s => s.id === id) || null;
}

/** Current gate key for a project (defaults to draft when unknown). */
export function currentStageId(project: Partial<Project>): string {
  return project.workflowStage || 'draft';
}

export function statusForStage(stageId: string): string {
  return STAGE_STATUS[stageId] || 'Draft';
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ transitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export type WorkflowAction =
  | 'Submit' | 'Resubmit' | 'Approve' | 'Reject' | 'Return' | 'Request Clarification'
  | 'Hold' | 'Resume' | 'Cancel' | 'Start Planning' | 'Start Execution'
  | 'Submit Closure' | 'Approve Closure' | 'Return Closure'
  | 'Delegate' | 'Reassign' | 'Escalate'
  | 'Submit Budget Increase' | 'Approve Budget Increase' | 'Reject Budget Increase';

export interface Actor {
  name: string;
  role: string;
  dept: string;
  roles: ProjectRole[];
  username?: string;
}

export interface TransitionResult {
  ok: boolean;
  error?: string;
  toStage: string;
  toStatus: string;
  nextApprover?: string;
  patch?: Partial<Project>;
  step?: ProjectWorkflowStep;
}

function fail(error: string, project: Partial<Project>): TransitionResult {
  const id = currentStageId(project);
  return { ok: false, error, toStage: id, toStatus: statusForStage(id) };
}

function step(p: {
  stage: string; stageName: string; action: string; actor: Actor;
  reason?: string; comment?: string; fromStatus?: string; toStatus?: string;
}): ProjectWorkflowStep {
  return {
    stage: p.stage,
    stageName: p.stageName,
    action: p.action,
    actor: p.actor.name,
    actorRole: p.actor.role,
    reason: p.reason || '',
    comment: p.comment || '',
    fromStatus: p.fromStatus,
    toStatus: p.toStatus,
    date: new Date().toISOString(),
  };
}

/**
 * The Finance answer for one project: has the budget been checked against a real
 * Finance bucket, verified, and released so the project may start? Supplied by the
 * caller (the guard route reads the database); never optimistic by default.
 */
export interface ProjectBudgetGate {
  released: boolean;
  /** AED ceiling released by Finance. */
  ceiling: number;
  /** The project's own approved budget, so a short ceiling can be named. */
  requested: number;
  blockers: string[];
}

export const UNRELEASED_BUDGET: ProjectBudgetGate = {
  released: false, ceiling: 0, requested: 0,
  blockers: ['Finance has not checked this project against a Finance budget.'],
};

const MONEY_ACTION = 'Open the project Budget screen so Finance can check it against a real budget, verify it and release the ceiling.';

/** True when the configured workflow routes this project through Finance. */
export function requiresFinanceGate(config: ProjectWorkflowConfig, project: Partial<Project>, threshold = 0): boolean {
  return requiredStages(config, project, threshold).some(stage => stage.id === 'finance');
}

export interface ApplyActionInput {
  project: Partial<Project>;
  action: WorkflowAction;
  actor: Actor;
  config?: ProjectWorkflowConfig;
  threshold?: number;
  reason?: string;
  comment?: string;
  /** F2: target person for Delegate / Reassign, + approval SLA in days. */
  delegateTo?: string;
  slaDays?: number;
  /** F3: amount requested for Submit Budget Increase. */
  amount?: number;
  /** Finance money gate; an absent gate blocks approval and execution. */
  budgetGate?: ProjectBudgetGate;
}

/** F1: the governance fields a project must have before it can be submitted. */
export const SUBMISSION_REQUIRED_FIELDS: { key: keyof Project; label: string }[] = [
  { key: 'objectives', label: 'Project Objectives' },
  { key: 'justification', label: 'Business Justification' },
  { key: 'scope', label: 'Scope' },
  { key: 'successCriteria', label: 'Success Criteria' },
  { key: 'deliverables', label: 'Deliverables' },
  { key: 'risks', label: 'Risks & Mitigation' },
  { key: 'strategicAlignment', label: 'Strategic Alignment' },
];

/** F1: which required fields are still missing (empty list = ready to submit). */
export function submissionReadiness(project: Partial<Project>): string[] {
  const missing: string[] = [];
  for (const f of SUBMISSION_REQUIRED_FIELDS) {
    const value = project[f.key];
    if (value === undefined || value === null || String(value).trim() === '') missing.push(f.label);
  }
  return missing;
}

/** F3: budget/procurement fields Finance must see before approving the budget. */
export const FINANCE_REQUIRED_FIELDS: { key: keyof Project; label: string }[] = [
  { key: 'fundingSource', label: 'Funding Source' },
  { key: 'costType', label: 'Cost Type (Operating/Capital)' },
  { key: 'budgetBreakdown', label: 'Budget Breakdown' },
];

export function financeReadiness(project: Partial<Project>): string[] {
  const missing: string[] = [];
  for (const f of FINANCE_REQUIRED_FIELDS) {
    const value = project[f.key];
    if (value === undefined || value === null || String(value).trim() === '' || String(value).trim() === '[]') missing.push(f.label);
  }
  return missing;
}

/** F7: closure evidence required before the final closure approval. */
export const CLOSURE_REQUIRED_FIELDS: { key: keyof Project; label: string }[] = [
  { key: 'finalDeliverables', label: 'Final Deliverables' },
  { key: 'acceptanceEvidence', label: 'Acceptance Evidence' },
  { key: 'lessonsLearned', label: 'Lessons Learned' },
  { key: 'sponsorSignOff', label: 'Sponsor Sign-off' },
];

export function closureReadiness(project: Partial<Project>): string[] {
  const missing: string[] = [];
  for (const f of CLOSURE_REQUIRED_FIELDS) {
    const value = project[f.key];
    if (value === undefined || value === null || String(value).trim() === '') missing.push(f.label);
  }
  if (project.actualFinalCost === undefined || project.actualFinalCost === null) missing.push('Actual Final Cost');
  return missing;
}

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

/** F2: true when the current approver is past their due date. */
export function isApprovalOverdue(project: Partial<Project>): boolean {
  if (!project.approverDueDate) return false;
  const due = new Date(project.approverDueDate).getTime();
  return Number.isFinite(due) && Date.now() > due;
}

/**
 * Validate + apply a workflow action. Returns the target stage/status and a
 * project patch. The caller persists the patch and records the returned step.
 */
export function applyAction(input: ApplyActionInput): TransitionResult {
  const { action, actor, reason = '', comment = '', delegateTo = '', slaDays = 0, amount = NaN } = input;
  const config = normalizeConfig(input.config || DEFAULT_WORKFLOW);
  const threshold = Number(input.threshold) || 0;
  // Fail closed: a caller that has not read the Finance state gets blockers.
  const moneyGate = input.budgetGate || UNRELEASED_BUDGET;
  const p = input.project;
  const stageId = currentStageId(p);
  const stageName = STAGE_LABELS[stageId] || stageId;
  const isAdmin = actor.roles.includes('project-admin');
  const isManagerish = actor.roles.includes('project-manager') || isAdmin;
  const isOwner = !!p.pm && [actor.username, actor.name].map(normalizeAccess).includes(normalizeAccess(p.pm));
  const fromStatus = statusForStage(stageId);

  // Cannot act on a cancelled/completed project except admin re-open paths.
  if ((stageId === 'cancelled' || stageId === 'completed') && !isAdmin) {
    return fail(`Project is ${STAGE_LABELS[stageId]} and can no longer be changed.`, p);
  }

  const ownSubmission = Boolean(p.submittedBy) && p.submittedBy === actor.name;
  const requiresReason = action === 'Reject' || action === 'Return' || action === 'Cancel' || action === 'Hold'
    || action === 'Escalate' || action === 'Reassign' || action === 'Submit Budget Increase' || action === 'Reject Budget Increase';

  switch (action) {
    case 'Submit':
    case 'Resubmit': {
      if (!(stageId === 'draft' || stageId === 'returned' || stageId === 'rejected')) {
        return fail(`${action} is only allowed from a draft, returned or rejected project.`, p);
      }
      if (!(actor.roles.includes('project-creator') || isManagerish)) {
        return fail('You do not have permission to submit this project.', p);
      }
      // F1: submission preconditions — the full governance record must be complete.
      const missing = submissionReadiness(p);
      if (missing.length) {
        return fail(`Complete the project brief before submission. Missing: ${missing.join(', ')}.`, p);
      }
      const due = slaDays > 0 ? addDays(slaDays) : undefined;
      const gate = firstStage(p, config, threshold);
      if (!gate) {
        // No approval gates configured → straight to Approved (baseline locked).
        return {
          ok: true, toStage: 'approved', toStatus: statusForStage('approved'), nextApprover: undefined,
          patch: {
            workflowStage: 'approved', status: statusForStage('approved'),
            submittedBy: p.submittedBy || actor.name, submittedAt: new Date().toISOString(),
            currentApprover: '', returnedReason: '', ...lockBaseline(p),
          },
          step: step({ stage: 'approved', stageName: STAGE_LABELS.approved, action, actor, reason, comment, fromStatus, toStatus: statusForStage('approved') }),
        };
      }
      return {
        ok: true, toStage: gate.id, toStatus: statusForStage(gate.id), nextApprover: gate.approverRole,
        patch: {
          workflowStage: gate.id, status: statusForStage(gate.id),
          submittedBy: p.submittedBy || actor.name, submittedAt: new Date().toISOString(),
          currentApprover: gate.approverRole, assignedApprover: '', delegatedTo: '',
          approverDueDate: due ?? '', returnedReason: '', escalationLevel: 0,
        },
        step: step({ stage: gate.id, stageName: gate.name, action, actor, reason, comment, fromStatus, toStatus: statusForStage(gate.id) }),
      };
    }

    case 'Approve': {
      const gate = stageById(config, stageId);
      if (!gate || !APPROVAL_STAGE_IDS.includes(stageId)) {
        return fail('There is no approval pending at the current stage.', p);
      }
      const isGateApprover = actor.roles.includes(gate.approverRole as ProjectRole);
      if (!isGateApprover && !isAdmin) {
        return fail(`Only the ${PROJECT_ROLE_LABELS[gate.approverRole as ProjectRole] || gate.approverRole} can approve at this stage.`, p);
      }
      if (ownSubmission && !isAdmin) {
        return fail('Separation of duties: you cannot approve your own submission.', p);
      }
      if (actor.name === (p.pm || '') && !isAdmin && actor.roles.includes('dept-manager')) {
        // A project manager reviewing their own project — blocked unless admin.
        return fail('Separation of duties: the project manager cannot approve their own project.', p);
      }
      // F3: Finance must see a complete budget/procurement record before approving.
      if (stageId === 'finance') {
        const fMissing = financeReadiness(p);
        if (fMissing.length) {
          return fail(`Finance review incomplete. Provide: ${fMissing.join(', ')}.`, p);
        }
        // The budget has to be checked against real Finance funds, verified and
        // released before this stage can say yes.
        if (!moneyGate.released || moneyGate.blockers.length) {
          return fail(`Finance budget check incomplete: ${moneyGate.blockers.join(' ')} ${MONEY_ACTION}`, p);
        }
      }
      const next = nextStageAfter(stageId, p, config, threshold);
      const toStage = next ? next.id : 'approved';
      const toStatus = statusForStage(toStage);
      const due = next && slaDays > 0 ? addDays(slaDays) : undefined;
      return {
        ok: true, toStage, toStatus, nextApprover: next?.approverRole,
        patch: {
          workflowStage: toStage, status: toStatus,
          currentApprover: next?.approverRole || '',
          assignedApprover: next ? '' : p.assignedApprover,
          delegatedTo: '', approverDueDate: due ?? '',
          escalationLevel: next ? 0 : p.escalationLevel,
          ...(toStage === 'approved' ? lockBaseline(p) : {}),
        },
        step: step({ stage: toStage, stageName: next?.name || STAGE_LABELS.approved, action, actor, reason, comment, fromStatus, toStatus }),
      };
    }

    case 'Reject': {
      const gate = stageById(config, stageId);
      const isGateApprover = gate && actor.roles.includes(gate.approverRole as ProjectRole);
      if (!isGateApprover && !isAdmin) return fail('You are not the authorized reviewer for this stage.', p);
      if (!reason.trim()) return fail('A reason is required to reject a project.', p);
      if (ownSubmission && !isAdmin) return fail('Separation of duties: you cannot reject your own submission.', p);
      const toStatus = statusForStage('rejected');
      return {
        ok: true, toStage: 'rejected', toStatus, nextApprover: undefined,
        patch: { workflowStage: 'rejected', status: toStatus, currentApprover: '', rejectionReason: reason },
        step: step({ stage: 'rejected', stageName: STAGE_LABELS.rejected, action, actor, reason, comment, fromStatus, toStatus }),
      };
    }

    case 'Return': {
      const gate = stageById(config, stageId);
      const isGateApprover = gate && actor.roles.includes(gate.approverRole as ProjectRole);
      if (!isGateApprover && !isAdmin) return fail('You are not the authorized reviewer for this stage.', p);
      if (!reason.trim()) return fail('A reason is required to return a project for correction.', p);
      const toStatus = statusForStage('returned');
      return {
        ok: true, toStage: 'returned', toStatus, nextApprover: undefined,
        patch: {
          workflowStage: 'returned', status: toStatus, currentApprover: '',
          returnedReason: reason, returnedBy: actor.name,
          sentBackCount: (Number(p.sentBackCount) || 0) + 1,
        },
        step: step({ stage: 'returned', stageName: STAGE_LABELS.returned, action, actor, reason, comment, fromStatus, toStatus }),
      };
    }

    case 'Request Clarification': {
      const gate = stageById(config, stageId);
      const isGateApprover = gate && actor.roles.includes(gate.approverRole as ProjectRole);
      if (!isGateApprover && !isAdmin) return fail('You are not the authorized reviewer for this stage.', p);
      if (!comment.trim()) return fail('Please enter the clarification you need.', p);
      // Stage does not change — the request is recorded against the current gate.
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: gate?.approverRole,
        patch: {},
        step: step({ stage: stageId, stageName, action, actor, reason, comment, fromStatus, toStatus: fromStatus }),
      };
    }

    case 'Hold': {
      if (!isManagerish) return fail('Only a project manager/administrator can place a project on hold.', p);
      if (!reason.trim()) return fail('A reason is required to place a project on hold.', p);
      return {
        ok: true, toStage: stageId, toStatus: statusForStage('on-hold'), nextApprover: p.currentApprover,
        patch: { status: statusForStage('on-hold'), holdReason: reason, workflowStage: p.workflowStage || stageId, currentApprover: p.currentApprover },
        step: step({ stage: 'on-hold', stageName: STAGE_LABELS['on-hold'], action, actor, reason, comment, fromStatus, toStatus: statusForStage('on-hold') }),
      };
    }

    case 'Resume': {
      if (!isManagerish) return fail('Only a project manager/administrator can resume a project.', p);
      if (p.status !== statusForStage('on-hold')) return fail('Project is not on hold.', p);
      const toStatus = statusForStage(stageId);
      return {
        ok: true, toStage: stageId, toStatus, nextApprover: p.currentApprover,
        patch: { status: toStatus, holdReason: '' },
        step: step({ stage: stageId, stageName, action, actor, comment, fromStatus, toStatus }),
      };
    }

    case 'Cancel': {
      if (!isManagerish) return fail('Only a project manager/administrator can cancel a project.', p);
      if (!reason.trim()) return fail('A reason is required to cancel a project.', p);
      const toStatus = statusForStage('cancelled');
      return {
        ok: true, toStage: 'cancelled', toStatus, nextApprover: undefined,
        patch: { workflowStage: 'cancelled', status: toStatus, cancelledReason: reason, currentApprover: '' },
        step: step({ stage: 'cancelled', stageName: STAGE_LABELS.cancelled, action, actor, reason, comment, fromStatus, toStatus }),
      };
    }

    case 'Start Planning': {
      if (!isManagerish && !isOwner) return fail('Only the project owner or a project manager can start planning.', p);
      if (stageId !== 'approved') return fail('The project must be approved before planning starts.', p);
      if (!p.pm) return fail('Assign a project manager before moving to planning.', p);
      const toStatus = statusForStage('planned');
      return {
        ok: true, toStage: 'planned', toStatus, nextApprover: undefined,
        patch: { workflowStage: 'planned', status: toStatus },
        step: step({ stage: 'planned', stageName: STAGE_LABELS.planned, action, actor, comment, fromStatus, toStatus }),
      };
    }

    case 'Start Execution': {
      if (!isManagerish && !isOwner) return fail('Only the project owner or a project manager can start execution.', p);
      if (stageId !== 'planned') return fail('The project must be planned before execution starts.', p);
      // Only projects Finance actually reviews are held to a released ceiling;
      // a low-budget project skips the finance stage and is not gated on money.
      if (requiresFinanceGate(config, p, threshold) && (!moneyGate.released || moneyGate.blockers.length)) {
        return fail(`The project cannot start: ${moneyGate.blockers.join(' ')} ${MONEY_ACTION}`, p);
      }
      const toStatus = statusForStage('in-progress');
      return {
        ok: true, toStage: 'in-progress', toStatus, nextApprover: undefined,
        patch: { workflowStage: 'in-progress', status: toStatus, actualStartDate: p.actualStartDate || new Date().toISOString().slice(0, 10) },
        step: step({ stage: 'in-progress', stageName: STAGE_LABELS['in-progress'], action, actor, comment, fromStatus, toStatus }),
      };
    }

    case 'Submit Closure': {
      if (!isManagerish && !isOwner) return fail('Only the project owner or a project manager can submit for closure.', p);
      if (stageId !== 'in-progress') return fail('Only an in-progress project can be submitted for closure.', p);
      const toStatus = statusForStage('closure');
      return {
        ok: true, toStage: 'closure', toStatus, nextApprover: 'final-approver',
        patch: { workflowStage: 'closure', status: toStatus, currentApprover: 'final-approver', closureNote: comment },
        step: step({ stage: 'closure', stageName: STAGE_LABELS.closure, action, actor, comment, fromStatus, toStatus }),
      };
    }

    case 'Return Closure': {
      if (!(actor.roles.includes('final-approver') || isAdmin) || stageId !== 'closure') {
        return fail('Only the final approver can return a pending closure.', p);
      }
      if (!reason.trim()) return fail('Enter the reason for returning the closure.', p);
      const toStatus = statusForStage('in-progress');
      return {
        ok: true, toStage: 'in-progress', toStatus,
        patch: { workflowStage: 'in-progress', status: toStatus, actualEndDate: '', currentApprover: '' },
        step: step({ stage: 'closure', stageName: STAGE_LABELS.closure, action, actor, reason, comment, fromStatus, toStatus }),
      };
    }

    case 'Approve Closure': {
      if (!(actor.roles.includes('final-approver') || isAdmin)) return fail('Only the final approver can complete the closure review.', p);
      if (stageId !== 'closure') return fail('There is no closure review pending.', p);
      // F7: closure evidence + sponsor sign-off must be complete.
      const cMissing = closureReadiness(p);
      if (cMissing.length) return fail(`Closure is incomplete. Provide: ${cMissing.join(', ')}.`, p);
      const today = new Date().toISOString().slice(0, 10);
      const toStatus = statusForStage('completed');
      return {
        ok: true, toStage: 'completed', toStatus, nextApprover: undefined,
        patch: {
          workflowStage: 'completed', status: toStatus, completion: 100,
          actualEndDate: p.actualEndDate || today, closureApprovedBy: actor.name,
          closureApprovedAt: new Date().toISOString(), currentApprover: '',
          actualFinalCost: p.actualFinalCost ?? p.actualBudget ?? budgetOf(p),
        },
        step: step({ stage: 'completed', stageName: STAGE_LABELS.completed, action, actor, comment, fromStatus, toStatus }),
      };
    }

    case 'Delegate': {
      // F2: hand the current gate to a named person (e.g. covering leave).
      const gate = stageById(config, stageId);
      const isGateApprover = gate && actor.roles.includes(gate.approverRole as ProjectRole);
      if (!isGateApprover && !isAdmin && !isManagerish) return fail('Only the current approver or a project manager can delegate.', p);
      if (!delegateTo.trim()) return fail('Select the person to delegate approval to.', p);
      const until = comment.trim();
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: gate?.approverRole,
        patch: {
          delegatedTo: delegateTo, delegatedBy: actor.name,
          delegatedUntil: until, assignedApprover: delegateTo,
          /* Remember who held the gate before, so it goes back to them when the delegation ends. */
          delegatedFrom: p.delegatedTo && normalizeAccess(p.assignedApprover) === normalizeAccess(p.delegatedTo) ? (p.delegatedFrom || '') : (p.assignedApprover || ''),
        },
        step: step({ stage: stageId, stageName, action, actor, reason: reason || `Delegated to ${delegateTo}`, comment, fromStatus, toStatus: fromStatus }),
      };
    }

    case 'Reassign': {
      if (!isManagerish && !isAdmin) return fail('Only a project manager/administrator can reassign an approval.', p);
      if (!APPROVAL_STAGE_IDS.includes(stageId)) return fail('There is no approval pending to reassign.', p);
      if (!delegateTo.trim()) return fail('Select the person to reassign this approval to.', p);
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: p.currentApprover,
        patch: {
          assignedApprover: delegateTo, delegatedTo: '', delegatedBy: '',
          reassignmentReason: reason, lastReassignedAt: new Date().toISOString(),
          approverDueDate: slaDays > 0 ? addDays(slaDays) : p.approverDueDate,
        },
        step: step({ stage: stageId, stageName, action, actor, reason, comment, fromStatus, toStatus: fromStatus }),
      };
    }

    case 'Escalate': {
      if (!isManagerish && !isAdmin && !isApprovalOverdue(p)) {
        return fail('Escalation is only available to managers or when the approval is overdue.', p);
      }
      if (!APPROVAL_STAGE_IDS.includes(stageId) && stageId !== 'closure') {
        return fail('There is no pending approval to escalate.', p);
      }
      if (!reason.trim()) return fail('A reason is required to escalate an approval.', p);
      const level = (Number(p.escalationLevel) || 0) + 1;
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: p.currentApprover,
        patch: {
          escalationLevel: level,
          escalatedBy: actor.name, escalatedAt: new Date().toISOString(), escalationReason: reason,
          approverDueDate: slaDays > 0 ? addDays(slaDays) : p.approverDueDate,
        },
        step: step({ stage: stageId, stageName, action, actor, reason, comment, fromStatus, toStatus: fromStatus }),
      };
    }

    case 'Submit Budget Increase': {
      if (!isManagerish && !isAdmin) return fail('Only a project manager/administrator can request a budget increase.', p);
      if (TERMINAL_STAGE_IDS.includes(stageId)) return fail('A completed or cancelled project cannot request a budget increase.', p);
      if (!baselineLocked(p)) return fail('The budget baseline is not yet locked; edit the budget directly.', p);
      const amt = Number(amount) || 0;
      if (amt <= 0) return fail('Enter the additional amount requested.', p);
      if (!reason.trim()) return fail('A justification is required for a budget increase.', p);
      const pending = JSON.stringify({ amount: amt, reason, requestedBy: actor.name, requestedAt: new Date().toISOString(), status: 'Pending' });
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: 'final-approver',
        patch: { pendingBudgetIncrease: pending },
        step: step({ stage: stageId, stageName, action, actor, reason, comment: `+${amt}`, fromStatus, toStatus: fromStatus }),
      };
    }

    case 'Approve Budget Increase':
    case 'Reject Budget Increase': {
      if (!(actor.roles.includes('final-approver') || isAdmin)) return fail('Only the final approver can decide a budget increase.', p);
      const pending = parsePendingIncrease(p.pendingBudgetIncrease);
      if (!pending) return fail('There is no pending budget increase to decide.', p);
      if (action === 'Reject Budget Increase' && !reason.trim()) return fail('A reason is required to reject a budget increase.', p);
      if (action === 'Reject Budget Increase') {
        return {
          ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: p.currentApprover,
          patch: { pendingBudgetIncrease: '' },
          step: step({ stage: stageId, stageName, action, actor, reason, comment: 'rejected', fromStatus, toStatus: fromStatus }),
        };
      }
      const newBudget = budgetOf(p) + (Number(pending.amount) || 0);
      return {
        ok: true, toStage: stageId, toStatus: fromStatus, nextApprover: p.currentApprover,
        patch: {
          budget: newBudget, estimatedBudget: newBudget,
          budgetBaseline: newBudget, pendingBudgetIncrease: '',
          changeRequestCount: (Number(p.changeRequestCount) || 0) + 1,
        },
        step: step({ stage: stageId, stageName, action, actor, reason, comment: `+${pending.amount}`, fromStatus, toStatus: fromStatus }),
      };
    }

    default:
      return fail(`Unknown action: ${action}`, p);
  }
}

/** F4: the immutable baseline snapshot captured at the moment of approval. */
function lockBaseline(p: Partial<Project>): Record<string, unknown> {
  return {
    baselineLocked: 'true',
    budgetBaseline: budgetOf(p),
    approvedBudget: budgetOf(p),
    baselineScope: p.baselineScope || p.scope || '',
    baselineMilestones: p.baselineMilestones || p.baselineMilestones || '',
    baselineKpis: p.baselineKpis || p.kpiTargets || '',
    baselineStartDate: p.baselineStartDate || p.startDate || '',
    baselineEndDate: p.baselineEndDate || p.endDate || '',
    baselineSetAt: new Date().toISOString(),
  };
}

function baselineLocked(p: Partial<Project>): boolean {
  return String(p.baselineLocked).toLowerCase() === 'true' || Number(p.budgetBaseline) > 0;
}

function parsePendingIncrease(raw?: string): { amount: number } | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    if (obj && obj.status === 'Pending') return obj;
  } catch { /* ignore */ }
  return null;
}

/** Whether a project can be edited directly (not mid-approval). */
export function isEditable(stageId: string): boolean {
  return ['draft', 'returned', 'rejected'].includes(stageId);
}

/**
 * The workflow actions a given actor may take on a project right now.
 * Mirrors the guard conditions in `applyAction` so the UI only offers legal
 * actions (the server re-validates regardless).
 */
const DECISION_ACTIONS: WorkflowAction[] = ['Approve', 'Reject', 'Return', 'Request Clarification'];

export function projectReviewerActions(project: Partial<Project>, actor: Actor, config: ProjectWorkflowConfig, crossDepartment = false): WorkflowAction[] {
  const stageId = currentStageId(project);
  if (project.status === 'On Hold' || !APPROVAL_STAGE_IDS.includes(stageId)) return [];
  if (actor.roles.includes('project-admin')) return DECISION_ACTIONS;
  const stage = stageById(config, stageId);
  if (!stage || !actor.roles.includes(stage.approverRole as ProjectRole)) return [];
  const departmentReview = stage.approverRole === 'dept-manager' && normalizeAccess(actor.dept) === normalizeAccess(project.dept);
  if (crossDepartment && !departmentReview && !['finance-reviewer', 'strategic-reviewer'].includes(stage.approverRole)) return [];
  const identities = [actor.username, actor.name].map(normalizeAccess).filter(Boolean);
  /* A per-project delegation ends on its "until" date (Asia/Dubai); after that the stage role decides again. */
  const until = String(project.delegatedUntil || '').slice(0, 10);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const delegateActive = !!project.delegatedTo && !(/^\d{4}-\d{2}-\d{2}$/.test(until) && until < today);
  const reassigned = project.assignedApprover && normalizeAccess(project.assignedApprover) !== normalizeAccess(project.delegatedTo)
    ? project.assignedApprover : (project.delegatedFrom || '');
  const assigned = normalizeAccess(delegateActive ? project.delegatedTo : reassigned);
  if (assigned && !identities.includes(assigned)) return [];
  if (project.submittedBy && identities.includes(normalizeAccess(project.submittedBy))) return [];
  if (stage.approverRole === 'dept-manager' && identities.includes(normalizeAccess(project.pm))) return [];
  return DECISION_ACTIONS;
}

export function availableActions(input: {
  project: Partial<Project>;
  actor: Actor;
  config?: ProjectWorkflowConfig;
  threshold?: number;
}): WorkflowAction[] {
  const config = normalizeConfig(input.config || DEFAULT_WORKFLOW);
  const p = input.project;
  const actor = input.actor;
  const stageId = currentStageId(p);
  const isAdmin = actor.roles.includes('project-admin');
  const isManagerish = actor.roles.includes('project-manager') || isAdmin;
  const isOwner = !!p.pm && [actor.username, actor.name].map(normalizeAccess).includes(normalizeAccess(p.pm));
  const stage = stageById(config, stageId);
  const isGateApprover = Boolean(stage && actor.roles.includes(stage.approverRole as ProjectRole));
  const onHold = p.status === statusForStage('on-hold');
  const out: WorkflowAction[] = [];

  if (stageId === 'draft' || stageId === 'returned' || stageId === 'rejected') {
    if (actor.roles.includes('project-creator') || isManagerish) {
      out.push(stageId === 'draft' ? 'Submit' : 'Resubmit');
    }
  }
  if (APPROVAL_STAGE_IDS.includes(stageId) && !onHold) {
    out.push(...projectReviewerActions(p, actor, config));
    if ((isGateApprover || isManagerish || isAdmin)) out.push('Delegate');
    if (isManagerish || isAdmin || isApprovalOverdue(p)) out.push('Reassign', 'Escalate');
  }
  if (!TERMINAL_STAGE_IDS.includes(stageId)) {
    if (isManagerish) {
      if (!onHold) out.push('Hold', 'Cancel');
      else out.push('Resume', 'Cancel');
    }
    if ((isManagerish || isAdmin) && String(p.baselineLocked).toLowerCase() === 'true') out.push('Submit Budget Increase');
    if (p.pendingBudgetIncrease && (actor.roles.includes('final-approver') || isAdmin)) {
      out.push('Approve Budget Increase', 'Reject Budget Increase');
    }
  }
  if (stageId === 'approved' && (isManagerish || isOwner)) out.push('Start Planning');
  if (stageId === 'planned' && (isManagerish || isOwner)) out.push('Start Execution');
  if (stageId === 'in-progress' && (isManagerish || isOwner)) out.push('Submit Closure');
  if (stageId === 'closure' && (actor.roles.includes('final-approver') || isAdmin)) out.push('Approve Closure', 'Return Closure');
  return out;
}

/** Actions that require the actor to supply a reason. */
export function actionRequiresReason(action: WorkflowAction): boolean {
  return action === 'Reject' || action === 'Return' || action === 'Cancel' || action === 'Hold' || action === 'Return Closure';
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ project number + validation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

const DEPT_CODES: Record<string, string> = {
  Management: 'MGT', Strategy: 'STR', Finance: 'FIN', HR: 'HR', Marketing: 'MKT',
  IT: 'IT', Rangers: 'RNG', Training: 'TRN', Permits: 'PRM', Projects: 'PRJ',
  Destination: 'DST', Exploration: 'EXP', Support: 'SUP',
};

export function deptCode(dept: string): string {
  if (!dept) return 'GEN';
  return DEPT_CODES[dept] || dept.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
}

/** Generate the next unique project number for a department + year. */
export function makeProjectNumber(existing: string[], dept: string, year = new Date().getFullYear()): string {
  const prefix = `PRJ-${deptCode(dept)}-${year}-`;
  let max = 0;
  for (const n of existing) {
    if (typeof n === 'string' && n.startsWith(prefix)) {
      const seq = parseInt(n.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > max) max = seq;
    }
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export function isDuplicateProjectNumber(numbers: string[], candidate: string): boolean {
  const c = (candidate || '').trim().toLowerCase();
  if (!c) return false;
  return numbers.some(n => (n || '').trim().toLowerCase() === c);
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  fieldErrors: Record<string, string>;
}

/** Validate a project at save time. `full` enforces every mandatory field. */
export function validateProject(p: Partial<Project>, opts: { full?: boolean } = {}): ValidationResult {
  const errors: string[] = [];
  const fieldErrors: Record<string, string> = {};
  const req = (field: string, label: string) => {
    const v = (p as Record<string, unknown>)[field];
    if (v == null || String(v).trim() === '') { fieldErrors[field] = `${label} is required`; errors.push(`${label} is required`); }
  };

  req('name', 'Project title');
  req('dept', 'Department');
  req('priority', 'Project priority');
  if (opts.full) {
    req('pm', 'Project manager');
    req('justification', 'Justification');
    req('objectives', 'Objectives');
    req('scope', 'Scope');
    req('deliverables', 'Expected deliverables');
    req('successCriteria', 'Success criteria');
  } else {
    req('objectives', 'Objectives');
  }
  req('startDate', 'Start date');
  req('endDate', 'End date');

  if (p.startDate && p.endDate && p.startDate > p.endDate) {
    fieldErrors.endDate = 'End date must be on or after the start date';
    errors.push('End date must be on or after the start date');
  }
  const budget = budgetOf(p);
  if (budget < 0) { fieldErrors.budget = 'Proposed budget cannot be negative'; errors.push('Proposed budget cannot be negative'); }
  if (!p.currency) { fieldErrors.currency = 'Currency is required'; errors.push('Currency is required'); }

  return { ok: errors.length === 0, errors, fieldErrors };
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ dashboard â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export interface ProjectCounts {
  total: number;
  draft: number;
  awaitingApproval: number;
  active: number;
  completed: number;
  returnedOrRejected: number;
  onHold: number;
  overdue: number;
  pendingForMe: number;
}

/** Permission-aware dashboard roll-up using real records. */
export function computeCounts(
  projects: Partial<Project>[],
  opts: { roles: ProjectRole[]; today: string },
): ProjectCounts {
  const today = opts.today;
  const awaiting = ['dept-manager', 'finance', 'strategic', 'final'];
  let total = 0, draft = 0, awaitingApproval = 0, active = 0, completed = 0, returnedOrRejected = 0, onHold = 0, overdue = 0, pendingForMe = 0;
  for (const p of projects) {
    total += 1;
    const stage = currentStageId(p);
    if (stage === 'draft') draft += 1;
    if (awaiting.includes(stage)) {
      awaitingApproval += 1;
      const gate = stage as string;
      if (opts.roles.includes('project-admin') || opts.roles.includes(gateRoleFor(gate))) pendingForMe += 1;
    }
    if (stage === 'in-progress' || stage === 'planned') active += 1;
    if (stage === 'completed') completed += 1;
    if (stage === 'returned' || stage === 'rejected') returnedOrRejected += 1;
    if (p.status === 'On Hold') onHold += 1;
    if (p.endDate && p.endDate < today && stage !== 'completed' && stage !== 'cancelled') overdue += 1;
  }
  return { total, draft, awaitingApproval, active, completed, returnedOrRejected, onHold, overdue, pendingForMe };
}

function gateRoleFor(stage: string): ProjectRole {
  switch (stage) {
    case 'dept-manager': return 'dept-manager';
    case 'finance': return 'finance-reviewer';
    case 'strategic': return 'strategic-reviewer';
    case 'final': return 'final-approver';
    default: return 'project-admin';
  }
}
