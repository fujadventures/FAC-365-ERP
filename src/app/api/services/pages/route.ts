import type { NextRequest } from 'next/server';
import { servicesRead } from '@/lib/services-server';

export const dynamic = 'force-dynamic';

/** What the Services pages show; `?file=<id>` one stored file. */
export async function GET(req: NextRequest) {
  return servicesRead(req);
}
