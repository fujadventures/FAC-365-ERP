import { canAccessDepartmentRequest, requestTransitionDenial } from '@/lib/request-access';
import { isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { actingProfiles } from '@/lib/approval-engine';
import { markOnBehalfOf } from '@/lib/change-log';

type Actor = AccessActor & { username: string };
type Rec = Record<string, unknown>;

const APPROVAL_KEYS = ['deptHeadApproval', 'managerApproval'];

/** True when `next` records an approval decision (approve, reject or final status). */
export function recordsApproval(next: Rec, existing: Rec | null): boolean {
  const approvalSet = APPROVAL_KEYS.some(k => next[k] !== undefined && next[k] !== (existing?.[k] ?? null) && ['Approved', 'Rejected'].includes(String(next[k])));
  const statusSet = next.status !== undefined && next.status !== existing?.status && ['Approved', 'Rejected'].includes(String(next.status));
  return approvalSet || statusSet;
}

export function isRequester(actor: Actor, row: Rec | null): boolean {
  if (!row) return false;
  const ids = [normalizeAccess(actor.username), normalizeAccess(actor.name)].filter(Boolean);
  return ['submittedBy', 'submittedName', 'submittedId'].some(k => ids.includes(normalizeAccess(row[k])));
}

/**
 * The request workflow's permission check, with two rules added (Dec 2026):
 *  1. No self-approval: the requester cannot approve or reject their own request
 *     (only an ERP system administrator is exempt).
 *  2. Delegation: someone covering for an absent approver may take the
 *     decisions that approver could take. The decision records on whose behalf.
 */
export async function requestDecisionCheck(actor: Actor, next: Rec, existing: Rec | null): Promise<{ denial: string | null; onBehalfOf: string | null }> {
  if (existing && recordsApproval(next, existing) && isRequester(actor, existing) && !isSystemAdministrator(actor)) {
    return { denial: 'You cannot approve or reject your own request. It needs another approver.', onBehalfOf: null };
  }
  const own = requestTransitionDenial(actor, next, existing);
  if (!own) return { denial: null, onBehalfOf: null };
  const amount = Number(existing?.estimatedAmount ?? existing?.amount ?? NaN);
  const about = { money: amount > 0, amount: Number.isFinite(amount) ? amount : null };
  for (const p of (await actingProfiles(actor, about)).slice(1)) {
    if (existing && isRequester(p.actor, existing) && recordsApproval(next, existing)) continue; // the absent person's own request stays with someone else
    if (!requestTransitionDenial(p.actor, next, existing)) { markOnBehalfOf(p.onBehalfOf); return { denial: null, onBehalfOf: p.onBehalfOf }; }
  }
  return { denial: own, onBehalfOf: null };
}

/** Request visibility, including requests of people the actor covers for. */
export async function canSeeRequest(actor: Actor, row: Rec): Promise<boolean> {
  if (canAccessDepartmentRequest(actor, row)) return true;
  for (const p of (await actingProfiles(actor)).slice(1)) if (canAccessDepartmentRequest(p.actor, row)) return true;
  return false;
}

/** One lookup of the people the actor covers for, then a fast check per request (for lists). */
export async function requestVisibility(actor: Actor): Promise<(row: Rec) => boolean> {
  const profiles = (await actingProfiles(actor)).map(p => p.actor);
  return row => profiles.some(p => canAccessDepartmentRequest(p, row));
}
