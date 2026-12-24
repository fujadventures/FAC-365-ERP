import type { NextRequest } from 'next/server';
import { strategyRead } from '@/lib/strategy-server';

export const dynamic = 'force-dynamic';

/** What the Strategy pages show; `?file=<id>` one stored file. */
export async function GET(req: NextRequest) {
  return strategyRead(req);
}
