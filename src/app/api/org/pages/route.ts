import type { NextRequest } from 'next/server';
import { orgRead } from '@/lib/org-server';

export const dynamic = 'force-dynamic';

/** What one Organization page shows (`?page=requests`); `?file=<id>` one stored file. */
export async function GET(req: NextRequest) {
  return orgRead(req);
}
