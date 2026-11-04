/**
 * Asset Management Approval Workflow Engine
 * Extends the project-workflow pattern for asset-specific workflows.
 * Pure functions — no DB/DOM access. Server and client safe.
 */

/* ──────────────────────────────────────────────────────────────────────────
   ASSET WORKFLOW ROLES & TRANSACTION TYPES
 ────────────────────────────────────────────────────────────────────────── */

export type AssetRole =
  | 'asset-admin'           // Full control over asset module
  | 'asset-manager'         // Department asset manager
  | 'finance-reviewer'      // Finance approval for financial transactions
  | 'custodian'             // Asset custodian (can acknowledge transfers)
  | 'requester'             // Can submit requests
  | 'it-admin'              // IT-specific approvals
  | 'maintenance-manager'   // Maintenance work order approvals
  | 'auditor';              // Physical verification approvals

export const ASSET_ROLE_LABELS: Record<AssetRole, string> = {
  'asset-admin': 'Asset Administrator',
  'asset-manager': 'Asset Manager',
  'finance-reviewer': 'Finance Reviewer',
  'custodian': 'Custodian',
  'requester': 'Requester',
  'it-admin': 'IT Administrator',
  'maintenance-manager': 'Maintenance Manager',
  'auditor': 'Auditor',
};

export function assetRolesForUser(user: {
  role?: string;
  dept?: string;
  username?: string;
  name?: string;
} | null | undefined): AssetRole[] {
  if (!user) return [];
  if (user.role === 'Super Admin') return [
    'asset-admin', 'asset-manager', 'finance-reviewer', 'custodian',
    'requester', 'it-admin', 'maintenance-manager', 'auditor'
  ];
  const set = new Set<AssetRole>(['requester']);
  if (user.role === 'Manager') { set.add('asset-manager'); set.add('custodian'); }
  if (user.dept === 'Finance') set.add('finance-reviewer');
  if (user.dept === 'IT') { set.add('it-admin'); set.add('asset-manager'); }
  if (user.dept === 'Maintenance' || user.dept === 'Projects') set.add('maintenance-manager');
  if (user.dept === 'Audit' || user.role === 'Super Admin') set.add('auditor');
  return [...set];
}

export function hasAssetRole(roles: AssetRole[], role: AssetRole): boolean {
  return roles.includes(role);
}

/* ──────────────────────────────────────────────────────────────────────────
   TRANSACTION TYPES & STAGES
 ────────────────────────────────────────────────────────────────────────── */

export type AssetTransactionType =
  | 'asset-request'           // New asset request
  | 'asset-purchase'          // Purchase order for asset
  | 'asset-registration'      // Register new asset (exception)
  | 'asset-transfer'          // Transfer location/custodian/department
  | 'asset-assignment'        // Assign to employee
  | 'maintenance-expenditure' // Maintenance work order cost approval
  | 'asset-writeoff'          // Write-off / impairment
  | 'asset-disposal'          // Dispose/retire asset
  | 'financial-adjustment'    // Revaluation, impairment, depreciation adjustment
  | 'verification-discrepancy'; // Physical audit discrepancy resolution

export type AssetStageId =
  | 'draft'
  | 'dept-review'
  | 'finance-review'
  | 'it-review'
  | 'maintenance-review'
  | 'custodian-ack'
  | 'auditor-review'
  | 'final-approval'
  | 'approved'
  | 'executed'
  | 'completed'
  | 'returned'
  | 'rejected'
  | 'cancelled';

export const ASSET_STAGE_LABELS: Record<AssetStageId, string> = {
  'draft': 'Draft',
  'dept-review': 'Department Review',
  'finance-review': 'Finance Review',
  'it-review': 'IT Review',
  'maintenance-review': 'Maintenance Review',
  'custodian-ack': 'Custodian Acknowledgement',
  'auditor-review': 'Auditor Review',
  'final-approval': 'Final Approval',
  'approved': 'Approved',
  'executed': 'Executed',
  'completed': 'Completed',
  'returned': 'Returned for Correction',
  'rejected': 'Rejected',
  'cancelled': 'Cancelled',
};

export const ASSET_STAGE_ORDER: Record<AssetStageId, number> = {
  'draft': 0,
  'dept-review': 1,
  'finance-review': 2,
  'it-review': 3,
  'maintenance-review': 4,
  'custodian-ack': 5,
  'auditor-review': 6,
  'final-approval': 7,
  'approved': 8,
  'executed': 9,
  'completed': 10,
  'returned': 11,
  'rejected': 12,
  'cancelled': 13,
};

/* ──────────────────────────────────────────────────────────────────────────
   WORKFLOW CONFIGURATION
 ────────────────────────────────────────────────────────────────────────── */

export interface AssetWorkflowStage {
  id: AssetStageId;
  name: string;
  order: number;
  approverRole: AssetRole;
  condition: AssetStageCondition;
  requiredFields?: string[];          // Fields that must be present before this stage
  threshold?: number;                 // Value threshold for conditional stages
  slaDays?: number;                   // SLA for this stage
  allowDelegate?: boolean;
  allowReassign?: boolean;
  escalationRole?: AssetRole;
}

export type AssetStageCondition =
  | 'always'
  | 'ifValueOverThreshold'            // Transaction value > threshold
  | 'ifFinancial'                     // Transaction affects financial records
  | 'ifITAsset'                       // Asset is IT equipment
  | 'ifMaintenance'                   // Maintenance-related
  | 'ifIntercompany'                  // Cross-company transfer
  | 'ifHighValue'                     // Value > company threshold
  | 'ifCustodianChange'               // Custodian is changing
  | 'ifDisposal'                      // Disposal transaction
  | 'ifRevaluation';                  // Revaluation/impairment

export interface AssetWorkflowConfig {
  id: string;
  name: string;
  transactionType: AssetTransactionType;
  companyId?: string;                 // Company-specific config
  departmentId?: string;              // Department-specific config
  categoryId?: string;                // Category-specific config
  active: boolean;
  stages: AssetWorkflowStage[];
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

/* ──────────────────────────────────────────────────────────────────────────
   DEFAULT WORKFLOWS BY TRANSACTION TYPE
 ────────────────────────────────────────────────────────────────────────── */

export const DEFAULT_ASSET_WORKFLOWS: Record<AssetTransactionType, AssetWorkflowConfig> = {
  'asset-request': {
    id: 'asset-request-default',
    name: 'Asset Request Approval',
    transactionType: 'asset-request',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 3 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifValueOverThreshold', threshold: 5000, slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 3, approverRole: 'asset-admin', condition: 'always', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-purchase': {
    id: 'asset-purchase-default',
    name: 'Asset Purchase Approval',
    transactionType: 'asset-purchase',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 2 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifValueOverThreshold', threshold: 10000, slaDays: 3 },
      { id: 'it-review', name: 'IT Review', order: 3, approverRole: 'it-admin', condition: 'ifITAsset', slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 4, approverRole: 'asset-admin', condition: 'always', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-registration': {
    id: 'asset-registration-default',
    name: 'Asset Registration Exception',
    transactionType: 'asset-registration',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 2 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifFinancial', slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 3, approverRole: 'asset-admin', condition: 'always', slaDays: 1 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-transfer': {
    id: 'asset-transfer-default',
    name: 'Asset Transfer Approval',
    transactionType: 'asset-transfer',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Current Dept Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 2 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifIntercompany', slaDays: 2 },
      { id: 'custodian-ack', name: 'New Custodian Acknowledgement', order: 3, approverRole: 'custodian', condition: 'ifCustodianChange', slaDays: 5, allowDelegate: true },
      { id: 'final-approval', name: 'Final Approval', order: 4, approverRole: 'asset-admin', condition: 'always', slaDays: 1 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-assignment': {
    id: 'asset-assignment-default',
    name: 'Asset Assignment Approval',
    transactionType: 'asset-assignment',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 1 },
      { id: 'final-approval', name: 'Final Approval', order: 2, approverRole: 'asset-admin', condition: 'ifValueOverThreshold', threshold: 5000, slaDays: 1 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'maintenance-expenditure': {
    id: 'maintenance-expenditure-default',
    name: 'Maintenance Expenditure Approval',
    transactionType: 'maintenance-expenditure',
    active: true,
    stages: [
      { id: 'maintenance-review', name: 'Maintenance Manager Review', order: 1, approverRole: 'maintenance-manager', condition: 'always', slaDays: 2 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifValueOverThreshold', threshold: 10000, slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 3, approverRole: 'asset-admin', condition: 'ifHighValue', threshold: 50000, slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-writeoff': {
    id: 'asset-writeoff-default',
    name: 'Asset Write-off / Impairment Approval',
    transactionType: 'asset-writeoff',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 3 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifFinancial', slaDays: 3 },
      { id: 'final-approval', name: 'Final Approval', order: 3, approverRole: 'asset-admin', condition: 'always', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'asset-disposal': {
    id: 'asset-disposal-default',
    name: 'Asset Disposal Approval',
    transactionType: 'asset-disposal',
    active: true,
    stages: [
      { id: 'dept-review', name: 'Department Manager Review', order: 1, approverRole: 'asset-manager', condition: 'always', slaDays: 3 },
      { id: 'finance-review', name: 'Finance Review', order: 2, approverRole: 'finance-reviewer', condition: 'ifDisposal', slaDays: 3 },
      { id: 'it-review', name: 'IT Review (Data Wipe)', order: 3, approverRole: 'it-admin', condition: 'ifITAsset', slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 4, approverRole: 'asset-admin', condition: 'always', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'financial-adjustment': {
    id: 'financial-adjustment-default',
    name: 'Financial Adjustment Approval',
    transactionType: 'financial-adjustment',
    active: true,
    stages: [
      { id: 'finance-review', name: 'Finance Review', order: 1, approverRole: 'finance-reviewer', condition: 'always', slaDays: 3 },
      { id: 'final-approval', name: 'Final Approval', order: 2, approverRole: 'asset-admin', condition: 'ifRevaluation', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
  'verification-discrepancy': {
    id: 'verification-discrepancy-default',
    name: 'Physical Verification Discrepancy Resolution',
    transactionType: 'verification-discrepancy',
    active: true,
    stages: [
      { id: 'auditor-review', name: 'Auditor Review', order: 1, approverRole: 'auditor', condition: 'always', slaDays: 5 },
      { id: 'dept-review', name: 'Department Manager Review', order: 2, approverRole: 'asset-manager', condition: 'always', slaDays: 3 },
      { id: 'finance-review', name: 'Finance Review', order: 3, approverRole: 'finance-reviewer', condition: 'ifFinancial', slaDays: 2 },
      { id: 'final-approval', name: 'Final Approval', order: 4, approverRole: 'asset-admin', condition: 'always', slaDays: 2 },
    ],
    createdAt: '', updatedAt: '', updatedBy: 'system',
  },
};

/* ──────────────────────────────────────────────────────────────────────────
   TRANSACTION CONTEXT (Input for workflow evaluation)
 ────────────────────────────────────────────────────────────────────────── */

export interface AssetTransactionContext {
  id: string;                         // Transaction ID
  type: AssetTransactionType;
  companyId?: string;
  departmentId?: string;
  categoryId?: string;
  assetId?: string;
  assetValue?: number;                // Transaction value
  assetTag?: string;
  assetName?: string;
  fromLocationId?: string;
  toLocationId?: string;
  fromCustodianId?: string;
  toCustodianId?: string;
  fromDepartmentId?: string;
  toDepartmentId?: string;
  fromCompanyId?: string;
  toCompanyId?: string;
  custodianChange?: boolean;
  isITAsset?: boolean;
  isIntercompany?: boolean;
  isRevaluation?: boolean;
  isDisposal?: boolean;
  financialImpact?: boolean;
  metadata?: Record<string, unknown>;
}

export interface AssetActor {
  name: string;
  role: string;                       // ERP role
  dept: string;
  username?: string;
  roles: AssetRole[];
  companyId?: string;
}

/* ──────────────────────────────────────────────────────────────────────────
   WORKFLOW ACTIONS
 ────────────────────────────────────────────────────────────────────────── */

export type AssetWorkflowAction =
  | 'Submit' | 'Resubmit'
  | 'Approve' | 'Reject' | 'Return' | 'Request Clarification'
  | 'Delegate' | 'Reassign' | 'Escalate'
  | 'Execute' | 'Complete'
  | 'Hold' | 'Resume' | 'Cancel';

/** Internal action value used for failed evaluations in workflow steps. */
export type AssetWorkflowActionType = AssetWorkflowAction | 'Error';

export interface AssetWorkflowInput {
  transaction: AssetTransactionContext;
  action: AssetWorkflowAction;
  actor: AssetActor;
  config?: AssetWorkflowConfig;
  reason?: string;
  comment?: string;
  delegateTo?: string;
  slaDays?: number;
}

export interface AssetWorkflowResult {
  ok: boolean;
  error?: string;
  fromStage: AssetStageId;
  toStage: AssetStageId;
  fromStatus: string;
  toStatus: string;
  nextApprover?: AssetRole;
  nextApproverUser?: string;
  patch: Partial<AssetTransactionContext>;
  step: AssetWorkflowStep;
  requiresReason: boolean;
}

export interface AssetWorkflowStep {
  stage: AssetStageId;
  stageName: string;
  action: AssetWorkflowActionType;
  actor: string;
  actorRole: string;
  reason: string;
  comment: string;
  fromStatus: string;
  toStatus: string;
  date: string;
  delegateTo?: string;
  delegatedBy?: string;
  delegatedUntil?: string;
  reassignmentReason?: string;
  escalationLevel?: number;
}

/* ──────────────────────────────────────────────────────────────────────────
   CORE WORKFLOW FUNCTIONS
 ────────────────────────────────────────────────────────────────────────── */

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function conditionMet(
  condition: AssetStageCondition,
  ctx: AssetTransactionContext,
  threshold: number
): boolean {
  switch (condition) {
    case 'always': return true;
    case 'ifValueOverThreshold': return (ctx.assetValue || 0) > (threshold || 0);
    case 'ifFinancial': return ctx.financialImpact === true;
    case 'ifITAsset': return ctx.isITAsset === true;
    case 'ifMaintenance': return ctx.type === 'maintenance-expenditure';
    case 'ifIntercompany': return ctx.isIntercompany === true;
    case 'ifHighValue': return (ctx.assetValue || 0) > (threshold || 50000);
    case 'ifCustodianChange': return ctx.custodianChange === true;
    case 'ifDisposal': return ctx.isDisposal === true;
    case 'ifRevaluation': return ctx.isRevaluation === true;
    default: return true;
  }
}

function requiredStages(
  config: AssetWorkflowConfig,
  ctx: AssetTransactionContext
): AssetWorkflowStage[] {
  const threshold = config.stages.find(s => s.threshold)?.threshold || 0;
  return config.stages
    .filter(s => conditionMet(s.condition, ctx, threshold))
    .sort((a, b) => a.order - b.order);
}

function firstStage(
  config: AssetWorkflowConfig,
  ctx: AssetTransactionContext
): AssetWorkflowStage | null {
  return requiredStages(config, ctx)[0] || null;
}

function nextStageAfter(
  stageId: AssetStageId,
  config: AssetWorkflowConfig,
  ctx: AssetTransactionContext
): AssetWorkflowStage | null {
  const stages = requiredStages(config, ctx);
  const idx = stages.findIndex(s => s.id === stageId);
  if (idx === -1) return stages[0] || null;
  return stages[idx + 1] || null;
}

function stageById(config: AssetWorkflowConfig, id: AssetStageId): AssetWorkflowStage | null {
  return config.stages.find(s => s.id === id) || null;
}

function statusForStage(stageId: AssetStageId): string {
  return ASSET_STAGE_LABELS[stageId] || stageId;
}

function getCurrentStage(ctx: AssetTransactionContext): AssetStageId {
  return (ctx.metadata?.workflowStage as AssetStageId) || 'draft';
}

function setCurrentStage(ctx: AssetTransactionContext, stage: AssetStageId): AssetTransactionContext {
  return { ...ctx, metadata: { ...ctx.metadata, workflowStage: stage } };
}

function isTerminalStage(stageId: AssetStageId): boolean {
  return ['completed', 'rejected', 'cancelled'].includes(stageId);
}

function isApprovalStage(stageId: AssetStageId): boolean {
  return ['dept-review', 'finance-review', 'it-review', 'maintenance-review', 'final-approval', 'custodian-ack', 'auditor-review'].includes(stageId);
}

function createStep(input: {
  stage: AssetStageId;
  action: AssetWorkflowActionType;
  actor: AssetActor;
  reason: string;
  comment: string;
  fromStatus: string;
  toStatus: string;
  delegateTo?: string;
  delegatedBy?: string;
  delegatedUntil?: string;
  reassignmentReason?: string;
  escalationLevel?: number;
}): AssetWorkflowStep {
  return {
    stage: input.stage,
    stageName: ASSET_STAGE_LABELS[input.stage] || input.stage,
    action: input.action,
    actor: input.actor.name,
    actorRole: input.actor.role,
    reason: input.reason || '',
    comment: input.comment || '',
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    date: new Date().toISOString(),
    delegateTo: input.delegateTo,
    delegatedBy: input.delegatedBy,
    delegatedUntil: input.delegatedUntil,
    reassignmentReason: input.reassignmentReason,
    escalationLevel: input.escalationLevel,
  };
}

function fail(error: string, ctx: AssetTransactionContext, fromStage: AssetStageId): AssetWorkflowResult {
  return {
    ok: false,
    error,
    fromStage,
    toStage: fromStage,
    fromStatus: statusForStage(fromStage),
    toStatus: statusForStage(fromStage),
    patch: {},
    step: createStep({
      stage: fromStage, action: 'Error', actor: { name: 'system', role: '', dept: '', roles: [] },
      reason: '', comment: '', fromStatus: statusForStage(fromStage), toStatus: statusForStage(fromStage),
    }),
    requiresReason: false,
  };
}

/* ──────────────────────────────────────────────────────────────────────────
   MAIN WORKFLOW ENTRY POINT
 ────────────────────────────────────────────────────────────────────────── */

export function applyAssetWorkflowAction(input: AssetWorkflowInput): AssetWorkflowResult {
  const { transaction, action, actor, reason = '', comment = '', delegateTo = '', slaDays = 0 } = input;
  const config = input.config || DEFAULT_ASSET_WORKFLOWS[transaction.type];
  if (!config) return fail(`No workflow configured for transaction type: ${transaction.type}`, transaction, 'draft');

  const stageId = getCurrentStage(transaction);
  const stageName = ASSET_STAGE_LABELS[stageId] || stageId;
  const fromStatus = statusForStage(stageId);
  const isAdmin = actor.roles.includes('asset-admin');
  const isManager = actor.roles.includes('asset-manager') || isAdmin;
  const ownSubmission = transaction.metadata?.submittedBy === actor.name;

  const requiresReason = ['Reject', 'Return', 'Cancel', 'Hold', 'Escalate', 'Reassign'].includes(action);
  if (requiresReason && !reason.trim()) {
    return fail('A reason is required for this action.', transaction, stageId);
  }

  const requiresComment = ['Request Clarification'].includes(action);
  if (requiresComment && !comment.trim()) {
    return fail('A comment is required for this action.', transaction, stageId);
  }

  // Check if actor can act at current stage
  const currentStage = stageById(config, stageId);
  const isGateApprover = currentStage && actor.roles.includes(currentStage.approverRole);
  const isDelegated = transaction.metadata?.delegatedTo === actor.name;

  switch (action) {
    case 'Submit':
    case 'Resubmit': {
      if (!['draft', 'returned', 'rejected'].includes(stageId)) {
        return fail(`${action} only allowed from Draft, Returned, or Rejected.`, transaction, stageId);
      }
      if (!(actor.roles.includes('requester') || isManager)) {
        return fail('You do not have permission to submit.', transaction, stageId);
      }
      const gate = firstStage(config, transaction);
      if (!gate) {
        // No gates -> auto-approve
        return {
          ok: true, fromStage: stageId, toStage: 'approved',
          fromStatus, toStatus: statusForStage('approved'),
          nextApprover: undefined,
          patch: { metadata: { ...transaction.metadata, workflowStage: 'approved', status: 'Approved', submittedBy: actor.name, submittedAt: new Date().toISOString(), currentApprover: '' } },
          step: createStep({ stage: 'approved', action, actor, reason, comment, fromStatus, toStatus: statusForStage('approved') }),
          requiresReason: false,
        };
      }
      const due = gate.slaDays ? addDays(gate.slaDays) : undefined;
      return {
        ok: true, fromStage: stageId, toStage: gate.id,
        fromStatus, toStatus: statusForStage(gate.id),
        nextApprover: gate.approverRole,
        nextApproverUser: undefined,
        patch: { metadata: { ...transaction.metadata, workflowStage: gate.id, status: statusForStage(gate.id), submittedBy: actor.name, submittedAt: new Date().toISOString(), currentApprover: gate.approverRole, assignedApprover: '', delegatedTo: '', approverDueDate: due || '', escalationLevel: 0 } },
        step: createStep({ stage: gate.id, action, actor, reason, comment, fromStatus, toStatus: statusForStage(gate.id) }),
        requiresReason: false,
      };
    }

    case 'Approve': {
      if (!currentStage || !isApprovalStage(stageId)) {
        return fail('No approval pending at current stage.', transaction, stageId);
      }
      if (!(isGateApprover || isDelegated || isAdmin)) {
        return fail(`Only the ${ASSET_ROLE_LABELS[currentStage.approverRole] || currentStage.approverRole} can approve.`, transaction, stageId);
      }
      if (ownSubmission && !isAdmin) {
        return fail('Separation of duties: cannot approve your own submission.', transaction, stageId);
      }
      // Check required fields for this stage
      if (currentStage.requiredFields?.length) {
        const missing = currentStage.requiredFields.filter(f => !transaction.metadata?.[f]);
        if (missing.length) {
          return fail(`Required fields missing: ${missing.join(', ')}.`, transaction, stageId);
        }
      }
      const next = nextStageAfter(stageId, config, transaction);
      const toStage = next ? next.id : 'approved';
      const toStatus = statusForStage(toStage);
      const due = next?.slaDays ? addDays(next.slaDays) : undefined;
      return {
        ok: true, fromStage: stageId, toStage, fromStatus, toStatus,
        nextApprover: next?.approverRole,
        patch: { metadata: { ...transaction.metadata, workflowStage: toStage, status: toStatus, currentApprover: next?.approverRole || '', assignedApprover: next ? '' : transaction.metadata?.assignedApprover, delegatedTo: '', approverDueDate: due || '', escalationLevel: next ? 0 : (Number(transaction.metadata?.escalationLevel) || 0) } },
        step: createStep({ stage: toStage, action, actor, reason, comment, fromStatus, toStatus }),
        requiresReason: false,
      };
    }

    case 'Reject': {
      if (!currentStage || !isApprovalStage(stageId)) {
        return fail('No approval pending to reject.', transaction, stageId);
      }
      if (!(isGateApprover || isAdmin)) return fail('Not authorized to reject.', transaction, stageId);
      if (ownSubmission && !isAdmin) return fail('Cannot reject your own submission.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: 'rejected',
        fromStatus, toStatus: statusForStage('rejected'),
        patch: { metadata: { ...transaction.metadata, workflowStage: 'rejected', status: 'Rejected', currentApprover: '', rejectionReason: reason } },
        step: createStep({ stage: 'rejected', action, actor, reason, comment, fromStatus, toStatus: statusForStage('rejected') }),
        requiresReason: true,
      };
    }

    case 'Return': {
      if (!currentStage || !isApprovalStage(stageId)) {
        return fail('No approval pending to return.', transaction, stageId);
      }
      if (!(isGateApprover || isAdmin)) return fail('Not authorized to return.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: 'returned',
        fromStatus, toStatus: statusForStage('returned'),
        patch: { metadata: { ...transaction.metadata, workflowStage: 'returned', status: 'Returned for Correction', currentApprover: '', returnedReason: reason, returnedBy: actor.name, sentBackCount: (Number(transaction.metadata?.sentBackCount) || 0) + 1 } },
        step: createStep({ stage: 'returned', action, actor, reason, comment, fromStatus, toStatus: statusForStage('returned') }),
        requiresReason: true,
      };
    }

    case 'Request Clarification': {
      if (!currentStage || !isApprovalStage(stageId)) {
        return fail('No approval pending for clarification.', transaction, stageId);
      }
      if (!(isGateApprover || isAdmin)) return fail('Not authorized.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus, toStatus: fromStatus,
        nextApprover: currentStage.approverRole,
        patch: {},
        step: createStep({ stage: stageId, action, actor, reason, comment, fromStatus, toStatus: fromStatus }),
        requiresReason: false,
      };
    }

    case 'Delegate': {
      if (!currentStage || !isApprovalStage(stageId)) return fail('No approval to delegate.', transaction, stageId);
      if (!(isGateApprover || isManager || isAdmin)) return fail('Not authorized to delegate.', transaction, stageId);
      if (!currentStage.allowDelegate && !isAdmin) return fail('Delegation not allowed at this stage.', transaction, stageId);
      if (!delegateTo.trim()) return fail('Select delegate.', transaction, stageId);
      const until = comment.trim();
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus, toStatus: fromStatus,
        nextApprover: currentStage.approverRole,
        patch: { metadata: { ...transaction.metadata, delegatedTo: delegateTo, delegatedBy: actor.name, delegatedUntil: until, assignedApprover: delegateTo } },
        step: createStep({ stage: stageId, action, actor, reason: reason || `Delegated to ${delegateTo}`, comment, fromStatus, toStatus: fromStatus, delegateTo, delegatedBy: actor.name, delegatedUntil: until }),
        requiresReason: false,
      };
    }

    case 'Reassign': {
      if (!isManager && !isAdmin) return fail('Only managers can reassign.', transaction, stageId);
      if (!isApprovalStage(stageId)) return fail('No approval to reassign.', transaction, stageId);
      if (!delegateTo.trim()) return fail('Select reassignee.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus, toStatus: fromStatus,
        nextApprover: currentStage?.approverRole,
        patch: { metadata: { ...transaction.metadata, assignedApprover: delegateTo, delegatedTo: '', delegatedBy: '', reassignmentReason: reason, lastReassignedAt: new Date().toISOString(), approverDueDate: slaDays > 0 ? addDays(slaDays) : transaction.metadata?.approverDueDate } },
        step: createStep({ stage: stageId, action, actor, reason, comment, fromStatus, toStatus: fromStatus, reassignmentReason: reason }),
        requiresReason: true,
      };
    }

    case 'Escalate': {
      if (!isManager && !isAdmin && !(transaction.metadata?.approverDueDate && new Date(transaction.metadata.approverDueDate as string) < new Date())) {
        return fail('Escalation only for managers or overdue approvals.', transaction, stageId);
      }
      if (!isApprovalStage(stageId)) return fail('No approval to escalate.', transaction, stageId);
      const level = (Number(transaction.metadata?.escalationLevel) || 0) + 1;
      const escalationRole = currentStage?.escalationRole || 'asset-admin';
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus, toStatus: fromStatus,
        nextApprover: escalationRole,
        patch: { metadata: { ...transaction.metadata, escalationLevel: level, escalatedBy: actor.name, escalatedAt: new Date().toISOString(), escalationReason: reason, approverDueDate: slaDays > 0 ? addDays(slaDays) : transaction.metadata?.approverDueDate } },
        step: createStep({ stage: stageId, action, actor, reason, comment, fromStatus, toStatus: fromStatus, escalationLevel: level }),
        requiresReason: true,
      };
    }

    case 'Execute': {
      // Move from Approved -> Executed (e.g., create asset, post GL, etc.)
      if (stageId !== 'approved') return fail('Only approved transactions can be executed.', transaction, stageId);
      if (!(isManager || isAdmin)) return fail('Only managers can execute.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: 'executed',
        fromStatus, toStatus: statusForStage('executed'),
        patch: { metadata: { ...transaction.metadata, workflowStage: 'executed', status: 'Executed', executedBy: actor.name, executedAt: new Date().toISOString() } },
        step: createStep({ stage: 'executed', action, actor, reason, comment, fromStatus, toStatus: statusForStage('executed') }),
        requiresReason: false,
      };
    }

    case 'Complete': {
      if (stageId !== 'executed') return fail('Only executed transactions can be completed.', transaction, stageId);
      if (!(isManager || isAdmin)) return fail('Only managers can complete.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: 'completed',
        fromStatus, toStatus: statusForStage('completed'),
        patch: { metadata: { ...transaction.metadata, workflowStage: 'completed', status: 'Completed', completedBy: actor.name, completedAt: new Date().toISOString() } },
        step: createStep({ stage: 'completed', action, actor, reason, comment, fromStatus, toStatus: statusForStage('completed') }),
        requiresReason: false,
      };
    }

    case 'Hold': {
      if (!isManager) return fail('Only managers can place on hold.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus, toStatus: 'On Hold',
        patch: { metadata: { ...transaction.metadata, status: 'On Hold', holdReason: reason } },
        step: createStep({ stage: stageId, action, actor, reason, comment, fromStatus, toStatus: 'On Hold' }),
        requiresReason: true,
      };
    }

    case 'Resume': {
      if (!isManager) return fail('Only managers can resume.', transaction, stageId);
      if (transaction.metadata?.status !== 'On Hold') return fail('Not on hold.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: stageId,
        fromStatus: 'On Hold', toStatus: fromStatus,
        patch: { metadata: { ...transaction.metadata, status: fromStatus, holdReason: '' } },
        step: createStep({ stage: stageId, action, actor, reason, comment, fromStatus: 'On Hold', toStatus: fromStatus }),
        requiresReason: false,
      };
    }

    case 'Cancel': {
      if (!isManager) return fail('Only managers can cancel.', transaction, stageId);
      if (isTerminalStage(stageId)) return fail('Terminal stage cannot be cancelled.', transaction, stageId);
      return {
        ok: true, fromStage: stageId, toStage: 'cancelled',
        fromStatus, toStatus: statusForStage('cancelled'),
        patch: { metadata: { ...transaction.metadata, workflowStage: 'cancelled', status: 'Cancelled', cancelledReason: reason, currentApprover: '' } },
        step: createStep({ stage: 'cancelled', action, actor, reason, comment, fromStatus, toStatus: statusForStage('cancelled') }),
        requiresReason: true,
      };
    }

    default:
      return fail(`Unknown action: ${action}`, transaction, stageId);
  }
}

/* ──────────────────────────────────────────────────────────────────────────
   AVAILABLE ACTIONS FOR UI
 ────────────────────────────────────────────────────────────────────────── */

export function availableAssetActions(input: {
  transaction: AssetTransactionContext;
  actor: AssetActor;
  config?: AssetWorkflowConfig;
}): AssetWorkflowAction[] {
  const config = input.config || DEFAULT_ASSET_WORKFLOWS[input.transaction.type];
  if (!config) return [];

  const transaction = input.transaction;
  const actor = input.actor;
  const stageId = getCurrentStage(transaction);
  const isAdmin = actor.roles.includes('asset-admin');
  const isManager = actor.roles.includes('asset-manager') || isAdmin;
  const currentStage = stageById(config, stageId);
  const isGateApprover = currentStage && actor.roles.includes(currentStage.approverRole);
  const isDelegated = transaction.metadata?.delegatedTo === actor.name;
  const ownSubmission = transaction.metadata?.submittedBy === actor.name;
  const onHold = transaction.metadata?.status === 'On Hold';
  const out: AssetWorkflowAction[] = [];

  if (['draft', 'returned', 'rejected'].includes(stageId)) {
    if (actor.roles.includes('requester') || isManager) {
      out.push(stageId === 'draft' ? 'Submit' : 'Resubmit');
    }
  }

  if (isApprovalStage(stageId) && !onHold) {
    if ((isGateApprover || isDelegated || isAdmin) && !(ownSubmission && !isAdmin)) {
      out.push('Approve', 'Reject', 'Return', 'Request Clarification');
    }
    if ((isGateApprover || isManager || isAdmin) && (currentStage?.allowDelegate || isAdmin)) out.push('Delegate');
    if (isManager || isAdmin) out.push('Reassign', 'Escalate');
  }

  if (!isTerminalStage(stageId)) {
    if (isManager) {
      if (!onHold) out.push('Hold', 'Cancel');
      else out.push('Resume', 'Cancel');
    }
    if (stageId === 'approved' && isManager) out.push('Execute');
    if (stageId === 'executed' && isManager) out.push('Complete');
  }

  return out;
}

export function actionRequiresReason(action: AssetWorkflowAction): boolean {
  return ['Reject', 'Return', 'Cancel', 'Hold', 'Escalate', 'Reassign'].includes(action);
}

export function actionRequiresComment(action: AssetWorkflowAction): boolean {
  return ['Request Clarification'].includes(action);
}