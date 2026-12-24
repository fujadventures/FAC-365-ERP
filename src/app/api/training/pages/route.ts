import type { NextRequest } from 'next/server';
import { trainingRead } from '@/lib/training-server';

export const dynamic = 'force-dynamic';

/** What the Training pages show; `?view=mine` the learning of the signed-in person, `?file=<id>` one stored file. */
export async function GET(req: NextRequest) {
  return trainingRead(req);
}
