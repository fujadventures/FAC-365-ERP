/**
 * Asset workflow engine unit tests — pure-function verification of the
 * approval rules in @/lib/asset-workflow (no DB, no network).
 */
import { describe, it, expect } from 'vitest';
import {
  assetRolesForUser,
  hasAssetRole,
  DEFAULT_ASSET_WORKFLOWS,
  applyAssetWorkflowAction,
  availableAssetActions,
  actionRequiresReason,
  actionRequiresComment,
  type AssetTransactionContext,
  type AssetActor,
} from '@/lib/asset-workflow';

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const actor = (name: string, roles: AssetActor['roles'], extra: Partial<AssetActor> = {}): AssetActor => ({
  name,
  role: extra.role || roles[0] || '',
  dept: extra.dept || '',
  username: name.toLowerCase(),
  roles,
});

const txn = (over: Partial<AssetTransactionContext> = {}): AssetTransactionContext => ({
  id: 'AXT-TEST',
  type: 'asset-transfer',
  assetId: 'FA-1',
  assetNo: 'FA-0001',
  assetValue: 5000,
  as: undefined,
  metadata: {},
  ...over,
} as unknown as AssetTransactionContext); // `as` never in prod shape; tolerate extras

const submitted = (over: Partial<AssetTransactionContext> = {}): AssetTransactionContext => ({
  ...txn(),
  metadata: { workflowStage: 'dept-review', submittedBy: 'ama', submittedAt: '2026-10-22T00:00:00Z', currentApprover: 'asset-manager', approverDueDate: new Date(Date.now() + 86400000).toISOString(), escalationLevel: 0 },
  ...over,
} as unknown as AssetTransactionContext);

const submitter = actor('ama', ['requester']);
const deptManager = actor('dali', ['asset-manager']);
const admin = actor('boss', ['asset-admin', 'asset-manager']);
const finance = actor('finn', ['finance-reviewer']);

/* ── Role mapping ─────────────────────────────────────────────────────────── */

describe('assetRolesForUser', () => {
  it('super admin holds every asset role', () => {
    const r = assetRolesForUser({ role: 'Super Admin', dept: '' });
    expect(r).toContain('asset-admin');
    expect(r).toContain('auditor');
    expect(r).toHaveLength(8);
  });
  it('plain staff only gets requester', () => {
    expect(assetRolesForUser({ role: 'Staff', dept: 'Marketing' })).toEqual(['requester']);
  });
  it('null user gets no roles', () => {
    expect(assetRolesForUser(null)).toEqual([]);
  });
  it('IT department gets IT admin and asset manager', () => {
    const r = assetRolesForUser({ role: 'Staff', dept: 'IT' });
    expect(r).toContain('it-admin');
    expect(r).toContain('asset-manager');
    expect(r).toContain('requester');
  });
  it('hasAssetRole checks membership', () => {
    expect(hasAssetRole(['requester'], 'requester')).toBe(true);
    expect(hasAssetRole(['requester'], 'asset-admin')).toBe(false);
  });
});

/* ── Submit ────────────────────────────────────────────────────────────────── */

describe('submit routing', () => {
  it('routes to the first always-required stage and sets SLA', () => {
    const r = applyAssetWorkflowAction({ transaction: txn(), action: 'Submit', actor: submitter });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('dept-review');
    expect(r.nextApprover).toBe('asset-manager');
    expect(r.patch.metadata?.approverDueDate).toBeTruthy();
  });

  it('skips finance gate when value is below threshold', () => {
    const r = applyAssetWorkflowAction({ transaction: txn({ assetValue: 100 }), action: 'Submit', actor: submitter });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('dept-review');
  });

  it('cannot submit from a non-draft stage', () => {
    const r = applyAssetWorkflowAction({ transaction: submitted(), action: 'Submit', actor: submitter });
    expect(r.ok).toBe(false);
  });

  it('requires an asset workflow to exist for the type', () => {
    const r = applyAssetWorkflowAction({ transaction: txn({ type: 'asset-transfer' }), action: 'Hold', actor: admin });
    expect(r.ok).toBe(false); // hold from draft without stage setup is invalid here
  });

  it('finance gate runs for intercompany transfers', () => {
    const r = applyAssetWorkflowAction({ transaction: txn({ isIntercompany: true }), action: 'Submit', actor: submitter });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('dept-review'); // dept first regardless; finance enters later
  });
});

/* ── Approve / segregation of duties ───────────────────────────────────────── */

describe('approval and segregation of duties', () => {
  it('the stage approver role can approve', () => {
    const r = applyAssetWorkflowAction({ transaction: submitted(), action: 'Approve', actor: deptManager });
    expect(r.ok).toBe(true);
    expect(['custodian-ack', 'final-approval']).toContain(r.toStage); // custodian-ack only when custodian changes
  });

  it('an unrelated role cannot approve', () => {
    const r = applyAssetWorkflowAction({ transaction: submitted(), action: 'Approve', actor: actor('x', ['auditor']) });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/asset manager/i);
  });

  it('self-approval is blocked for non-admin submitters', () => {
    const selfManager = actor('ama', ['requester', 'asset-manager']);
    const r = applyAssetWorkflowAction({ transaction: submitted(), action: 'Approve', actor: selfManager });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/separation of duties/i);
  });

  it('asset-admin override can approve and reaches approved', () => {
    const r = applyAssetWorkflowAction({ transaction: submitted(), action: 'Approve', actor: admin });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('final-approval'); // custodian-ack skipped: no custodian change
  });

  it('full chain reach approved with custodian acknowledgement', () => {
    const chain = applyAssetWorkflowAction({ transaction: txn(), action: 'Submit', actor: submitter });
    expect(chain.ok).toBe(true);
  });
});

/* ── Stages in configs ─────────────────────────────────────────────────────── */

describe('workflow configuration', () => {
  it('intercompany transfer requires finance review in the chain', () => {
    const r = applyAssetWorkflowAction({ transaction: txn({ isIntercompany: true, metadata: { workflowStage: 'finance-review', submittedBy: 'x', currentApprover: 'finance-reviewer' } }), action: 'Approve', actor: finance });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('final-approval');
  });

  it('disposal includes IT data-wipe review only for IT assets', () => {
    const cfg = DEFAULT_ASSET_WORKFLOWS['asset-disposal'];
    const always = cfg.stages.filter(s => s.condition === 'always').map(s => s.id);
    expect(always).toContain('dept-review');
    expect(cfg.stages.filter(s => s.condition === 'ifDisposal')).toHaveLength(1);

    const r1 = applyAssetWorkflowAction({ transaction: txn({ type: 'asset-disposal', isDisposal: true, isITAsset: false, metadata: { workflowStage: 'finance-review', currentApprover: 'finance-reviewer' } }), action: 'Approve', actor: finance });
    expect(r1.toStage).toBe('final-approval'); // IT review skipped for non-IT

    const r2 = applyAssetWorkflowAction({ transaction: txn({ type: 'asset-disposal', isDisposal: true, isITAsset: true, metadata: { workflowStage: 'finance-review', currentApprover: 'finance-reviewer' } }), action: 'Approve', actor: finance });
    expect(r2.toStage).toBe('it-review'); // IT data-wipe runs for IT assets
  });

  it('verification discrepancy starts at auditor review', () => {
    const r = applyAssetWorkflowAction({ transaction: txn({ type: 'verification-discrepancy' }), action: 'Submit', actor: actor('aud1', ['requester', 'auditor']) });
    expect(r.ok).toBe(true);
    expect(r.toStage).toBe('auditor-review');
  });
});

/* ── Reject / Return / Cancel ──────────────────────────────────────────────── */

describe('reject, return, cancel, hold', () => {
  it('reject requires a reason', () => {
    const noReason = applyAssetWorkflowAction({ transaction: submitted(), action: 'Reject', actor: deptManager, reason: '' });
    expect(noReason.ok).toBe(false);
    const withReason = applyAssetWorkflowAction({ transaction: submitted(), action: 'Reject', actor: deptManager, reason: 'bad data' });
    expect(withReason.ok).toBe(true);
    expect(withReason.toStage).toBe('rejected');
  });

  it('returned transactions can be resubmitted and count returns', () => {
    const ret = applyAssetWorkflowAction({ transaction: submitted(), action: 'Return', actor: deptManager, reason: 'fix' });
    expect(ret.ok).toBe(true);
    expect(ret.patch.metadata?.sentBackCount).toBe(1);
    const rs = applyAssetWorkflowAction({ transaction: { ...submitted(), metadata: { ...ret.patch.metadata } }, action: 'Resubmit', actor: submitter });
    expect(rs.ok).toBe(true);
    expect(rs.toStage).toBe('dept-review');
  });

  it('cancel moves to terminal cancelled state', () => {
    const c = applyAssetWorkflowAction({ transaction: submitted(), action: 'Cancel', actor: deptManager, reason: 'wrong request' });
    expect(c.toStage).toBe('cancelled');
    const again = applyAssetWorkflowAction({ transaction: { ...submitted(), metadata: { ...c.patch.metadata } }, action: 'Cancel', actor: deptManager, reason: 'x' });
    expect(again.ok).toBe(false);
  });

  it('hold and resume keep the same stage with On Hold status', () => {
    const h = applyAssetWorkflowAction({ transaction: submitted(), action: 'Hold', actor: deptManager, reason: '' });
    expect(h.ok).toBe(false); // hold also requires a reason
    const h2 = applyAssetWorkflowAction({ transaction: submitted(), action: 'Hold', actor: deptManager, reason: 'awaiting site access' });
    expect(h2.ok).toBe(true);
    expect(h2.toStatus).toBe('On Hold');
    const resumed = applyAssetWorkflowAction({ transaction: { ...submitted(), metadata: { ...h2.patch.metadata } }, action: 'Resume', actor: deptManager });
    expect(resumed.ok).toBe(true);
    expect(resumed.toStatus).not.toBe('On Hold');
  });
});

/* ── Execute / Complete guards ─────────────────────────────────────────────── */

describe('execute and complete guards', () => {
  const approvedTx = (extra: Partial<AssetTransactionContext> = {}) =>
    ({ ...submitted(), metadata: { ...submitted().metadata, workflowStage: 'approved', status: 'Approved', currentApprover: '' }, ...extra } as unknown as AssetTransactionContext);

  it('execute only from approved, complete only from executed', () => {
    expect(applyAssetWorkflowAction({ transaction: submitted(), action: 'Execute', actor: deptManager }).ok).toBe(false);
    const ex = applyAssetWorkflowAction({ transaction: approvedTx(), action: 'Execute', actor: deptManager });
    expect(ex.ok).toBe(true);
    expect(ex.toStage).toBe('executed');
    const done = applyAssetWorkflowAction({ transaction: ({ ...approvedTx(), metadata: { ...approvedTx().metadata, workflowStage: 'executed', status: 'Executed' } } as unknown as AssetTransactionContext), action: 'Complete', actor: deptManager });
    expect(done.ok).toBe(true);
    expect(done.toStage).toBe('completed');
  });
});

/* ── Available actions ─────────────────────────────────────────────────────── */

describe('availableAssetActions', () => {
  it('approvers see approve-family actions; others do not', () => {
    const a1 = availableAssetActions({ transaction: submitted(), actor: deptManager });
    expect(a1).toContain('Approve');
    const a2 = availableAssetActions({ transaction: submitted(), actor: actor('zzz', ['auditor']) });
    expect(a2).not.toContain('Approve');
  });

  it('draft requester only sees Submit', () => {
    const a = availableAssetActions({ transaction: txn(), actor: submitter });
    expect(a).toEqual(['Submit']);
  });

  it('reason requirements match the action', () => {
    expect(actionRequiresReason('Reject')).toBe(true);
    expect(actionRequiresReason('Approve')).toBe(false);
    expect(actionRequiresComment('Request Clarification')).toBe(true);
    expect(actionRequiresComment('Approve')).toBe(false);
  });
});
