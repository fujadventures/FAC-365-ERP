import { planReportDoors } from '@/lib/it-plan-report-server';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, isSystemAdministrator } from '@/lib/access-policy';
import { assetDoors } from '@/lib/asset-server';
import { explorationDoors } from '@/lib/exploration-server';
import { strategyDoors } from '@/lib/strategy-server';
import { getDb } from '@/lib/db';
import { createDelegation, DelegationError, findProfile, isActiveOn, listDelegations, revokeDelegation } from '@/lib/approval-engine';

export const dynamic = 'force-dynamic';

/** Out of office: who covers whose approvals, between which dates. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const seeAll = isSystemAdministrator(auth.user) || hasOrganizationAccess(auth.user);
  const rows = await listDelegations(seeAll && req.nextUrl.searchParams.get('all') === '1' ? { all: true } : { username: auth.username });
  const me = auth.username.toLowerCase();
  const coveringFor = rows.filter(d => d.delegate.toLowerCase() === me && isActiveOn(d)).map(d => d.delegator);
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

/** Turn on out of office. Staff set their own; administrators may set one for anyone. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, string>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  const admin = isSystemAdministrator(auth.user);
  const delegator = body.delegator && admin ? String(body.delegator) : auth.username;
  try {
    const record = await createDelegation({ delegator, delegate: body.delegate, startDate: body.startDate, endDate: body.endDate, reason: body.reason }, auth.username);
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
    const ok = await revokeDelegation(id, auth.username, isSystemAdministrator(auth.user));
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found.' }, { status: 404 });
  } catch (err) {
    if (err instanceof DelegationError) return NextResponse.json({ error: err.message }, { status: 403 });
    return NextResponse.json({ error: 'Could not end the delegation.' }, { status: 500 });
  }
}
