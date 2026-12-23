import type { NextRequest } from 'next/server';
import { eventsRead } from '@/lib/events-server';

export const dynamic = 'force-dynamic';

/** Everything the Events pages show; `?file=<id>` downloads one stored file. */
export async function GET(req: NextRequest) {
  return eventsRead(req);
}
