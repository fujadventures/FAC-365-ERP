import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

/** Assets department access (kept compatible with the existing asset routes). */
export const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user)
  || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');

export interface AssetAuth {
  user: { name?: string; username?: string; role?: string; dept?: string };
  username: string;
}

export async function authenticateRequest(
  req: NextRequest,
  write = false,
): Promise<{ auth: AssetAuth; error?: undefined } | { auth?: undefined; error: NextResponse }> {
  const auth = write ? await authenticateCsrf(req) : await authenticate(req);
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
