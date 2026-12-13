import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getPublicSettings, setSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';
import { isHrAdmin } from '@/lib/hr-roles';
import {
  LEAVE_BUCKET_KEYS,
  LEAVE_BUCKET_LABELS,
  LEAVE_POLICY_MAX_DAYS,
  leavePolicyFromSettings,
  leavePolicyToSettings,
  parsePolicyDays,
  type LeavePolicy,
} from '@/lib/leave-policy';

export const dynamic = 'force-dynamic';

/**
 * The leave policy, kept in erp_settings beside the attendance policy.
 *
 * GET  any signed-in account: the four default day counts, plus whether this
 *      account may change them.
 * PUT  HR administration only (lib/hr-roles.ts) — a Manager leads a team, not the
 *      HR function. Only the leave keys are written, so this grants no reach over
 *      the rest of the global settings.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({
    ok: true,
    policy: leavePolicyFromSettings(await getPublicSettings()),
    canEdit: isHrAdmin(auth.user),
  }, { headers: { 'cache-control': 'no-store' } });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!isHrAdmin(auth.user)) {
    return NextResponse.json({ ok: false, error: 'Only HR administration can change the leave policy.' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
  const payload = (body as { policy?: unknown } | null)?.policy;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json({ ok: false, error: 'Send the policy as { policy: { annual, sick, emergency, unpaid } }' }, { status: 400 });
  }
  const raw = payload as Record<string, unknown>;

  const current = leavePolicyFromSettings(await getPublicSettings());
  const next: LeavePolicy = { ...current };
  const changes: string[] = [];
  let provided = 0;
  // Only the four known buckets are read, so a crafted key cannot reach the store.
  for (const k of LEAVE_BUCKET_KEYS) {
    if (raw[k] === undefined) continue;
    provided += 1;
    const days = parsePolicyDays(raw[k]);
    if (days === null) {
      return NextResponse.json({
        ok: false,
        error: `${LEAVE_BUCKET_LABELS[k]} must be between 0 and ${LEAVE_POLICY_MAX_DAYS} days.`,
      }, { status: 400 });
    }
    if (days !== current[k]) changes.push(`${k} ${current[k]} → ${days} days`);
    next[k] = days;
  }
  if (!provided) {
    return NextResponse.json({ ok: false, error: 'No leave policy values provided' }, { status: 400 });
  }
  if (!changes.length) {
    return NextResponse.json({ ok: true, policy: current, canEdit: true });
  }

  if (!await setSettings(leavePolicyToSettings(next), auth.username)) {
    return NextResponse.json({ ok: false, error: 'The policy could not be saved.' }, { status: 500 });
  }
  await writeAudit({
    action: 'hr.policy.update', actor: auth.username, module: 'HR', target: 'leave_policy',
    details: changes.join(', '), ip: req.headers.get('x-forwarded-for') || '',
  });
  return NextResponse.json({ ok: true, policy: next, canEdit: true });
}