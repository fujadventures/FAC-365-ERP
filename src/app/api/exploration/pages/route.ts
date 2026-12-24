import type { NextRequest } from 'next/server';
import { explorationRead } from '@/lib/exploration-server';

export const dynamic = 'force-dynamic';

/** What the Exploration pages show; `?file=<id>` one stored file. */
export async function GET(req: NextRequest) {
  return explorationRead(req);
}
