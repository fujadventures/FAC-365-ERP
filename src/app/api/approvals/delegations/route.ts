import { planReportDoors } from '@/lib/it-plan-report-server';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { assetDoors } from '@/lib/asset-server';
import { explorationDoors } from '@/lib/exploration-server';
import { strategyDoors } from '@/lib/strategy-server';
import { getDb } from '@/lib/db';
import { COVER_LEAVE } from '@/lib/org-rules';
import { acceptDelegation, createDelegation, DelegationError, findProfile, isActiveOn, listDelegations, revokeDelegation } from '@/lib/approval-engine';

export const dynamic = 'force-dynamic';

/** Out of office: who covers whose approvals, between which dates. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const seeAll = isSystemAdministrator(auth.user) || hasOrganizationAccess(auth.user);
  const rows = await listDelegations(seeAll && req.nextUrl.searchParams.get('all') === '1' ? { all: true } : { username: auth.username });
  const me = auth.username.toLowerCase();
  const covered = rows.filter(d => d.delegate.toLowerCase() === me && isActiveOn(d));
  // Covering leave decisions only opens no other screen of the absent person.
  const coveringFor = covered.filter(d => d.covers !== COVER_LEAVE).map(d => d.delegator);
  // Only what the screens need to show the right buttons; the server re-checks every action.
  const coveringProfiles = (await Promise.all(coveringFor.map(findProfile)))
    .filter(Boolean).map(p => ({ username: p!.username, name: String((p as { name?: string }).name || p!.username), role: String(p!.role || ''), dept: String(p!.dept || '') }));
  // Screens a person opens by job title or because something waits for them, not by department.
  const person = { ...auth.user, username: auth.username };
  const doors = await getDb().then(async db => [...await assetDoors(db, person), ...explorationDoors(db, person, coveringFor), ...strategyDoors(db, person), ...planReportDoors(db, person.username || '')]).catch(() => [] as string[]);
  return NextResponse.json({
    doors,
    delegations: rows.map(d => ({ ...d, active: isActiveOn(d) })),
    coveringFor,
    coveringProfiles,
    myActive: rows.find(d => d.delegator.toLowerCase() === me && isActiveOn(d)) || null,
  });
}

/** HR looks after sudden absences, so its manager may also name a delegate for somebody else. */
const setsForOthers = (user: AccessActor) => hasOrganizationAccess(user) || (normalizeAccess(user.role) === 'manager' && inDepartment(user, 'HR', 'Human Resources'));

/** The delegate says yes: { id, action: 'accept' }. */
export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => ({})) as { id?: string; action?: string };
  if (body.action !== 'accept') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, delegation: await acceptDelegation(String(body.id || ''), auth.username) });
  } catch (err) {
    if (err instanceof DelegationError) return NextResponse.json({ error: err.message }, { status: 409 });
    return NextResponse.json({ error: 'Could not accept the delegation.' }, { status: 500 });
  }
}

/** Turn on out of office. Staff set their own; the General Manager, HR and administrators may set one for anyone. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, string> & { limit?: string | number | null };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  const admin = setsForOthers(auth.user);
  const delegator = body.delegator && admin ? String(body.delegator) : auth.username;
  try {
    if (body.replaces) {
      const old = (await listDelegations({ all: true })).find(d => d.id === body.replaces);
      if (!old || normalizeAccess(old.delegator) !== normalizeAccess(delegator)) return NextResponse.json({ error: 'This out-of-office period was not found.' }, { status: 404 });
      if (old.revokedAt) return NextResponse.json({ error: 'This out-of-office period has ended.' }, { status: 409 });
    }
    const record = await createDelegation({
      delegator, delegate: body.delegate, startDate: body.startDate, endDate: body.endDate, reason: body.reason, covers: body.covers, limit: body.limit === '' || body.limit === undefined ? null : Number(body.limit), kind: body.kind, message: body.message, leaveId: body.leaveId, replaces: body.replaces,
    }, auth.username);
    return NextResponse.json({ ok: true, delegation: record });
  } catch (err) {
    if (err instanceof DelegationError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: 'Could not save the out-of-office period.' }, { status: 500 });
  }
}

/** End an out-of-office period early. */
export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id') || '';
  try {
    const ok = await revokeDelegation(id, auth.username, setsForOthers(auth.user));
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found.' }, { status: 404 });
  } catch (err) {
    if (err instanceof DelegationError) return NextResponse.json({ error: err.message }, { status: 403 });
    return NextResponse.json({ error: 'Could not end the delegation.' }, { status: 500 });
  }
}
