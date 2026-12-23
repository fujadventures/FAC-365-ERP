import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { canAccessAssets } from '@/lib/access-policy';
import { isAssetsStaff } from '@/lib/asset-server';
import { getDb } from '@/lib/db';

/** Assets department access (kept compatible with the existing asset routes). */
export { canAccessAssets };

export interface AssetAuth {
  user: { name?: string; username?: string; role?: string; dept?: string };
  username: string;
}

/**
 * The registers change through /api/assets/command, which checks the approval,
 * the seat and the safety rules. The older addresses stay readable and refuse
 * writes, so none of those rules can be walked around.
 */
export const moved = () => NextResponse.json({ error: 'Change this record on its Assets page.' }, { status: 409 });

/** The write methods of the older addresses. */
export async function closedWrite(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  return auth instanceof NextResponse ? auth : moved();
}

/** For the few writes that stay outside the command route: a member of the Assets team. */
export async function assetWriter(req: NextRequest): Promise<{ auth: AssetAuth; error?: undefined } | { auth?: undefined; error: NextResponse }> {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return { error: auth };
  const username = String(auth.username || auth.user.username || '');
  return isAssetsStaff(await getDb(), { ...auth.user, username })
    ? { auth: { user: auth.user, username } }
    : { error: NextResponse.json({ error: 'The Assets team changes this register.' }, { status: 403 }) };
}

export async function authenticateRequest(
  req: NextRequest,
): Promise<{ auth: AssetAuth; error?: undefined } | { auth?: undefined; error: NextResponse }> {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return { error: auth };
  if (!canAccessAssets(auth.user)) {
    return { error: NextResponse.json({ error: 'Assets access required.' }, { status: 403 }) };
  }
  return {
    auth: {
      user: auth.user,
      username: String(auth.username || auth.user.username || ''),
    },
  };
}

export function assetActor(auth: AssetAuth) {
  return {
    username: auth.username,
    name: auth.user.name || auth.username,
    role: auth.user.role || '',
    dept: auth.user.dept || '',
  };
}

export function assetError(error: unknown): NextResponse {
  const message = error instanceof Error ? error.message : 'The asset request failed.';
  const status = /not found/i.test(message) ? 404
    : /quarantined|clash|approved disposal|already booked|cannot be issued|only an approved/i.test(message) ? 409
    : 400;
  return NextResponse.json({ error: message }, { status });
}

export function assetIdFrom(req: NextRequest): string {
  return new URL(req.url).searchParams.get('id') || '';
}
