import type { NextRequest } from 'next/server';
import { destinationRead } from '@/lib/destination-server';

export const dynamic = 'force-dynamic';

/** Everything the Destinations pages show; `?file=<id>` downloads one stored file. */
export async function GET(req: NextRequest) {
  return destinationRead(req);
}
