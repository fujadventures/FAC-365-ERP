import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getPublicSettings } from '@/lib/settings-store';

export const dynamic = 'force-dynamic';

/**
 * Read-only, non-sensitive settings for any authenticated user.
 * Lets client modules (e.g. Project Management / Enter Price) read
 * admin-configured categories, VAT rates and budget thresholds.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, settings: await getPublicSettings() });
}
