import type { NextRequest } from 'next/server';
import { marketingRead } from '@/lib/marketing-server';

export const dynamic = 'force-dynamic';

/** Everything the Marketing pages show; `?file=<id>` downloads one stored file. */
export async function GET(req: NextRequest) {
  return marketingRead(req);
}
