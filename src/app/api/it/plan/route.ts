import type { NextRequest } from 'next/server';
import { planCommand, planRead } from '@/lib/it-plan-server';

export const dynamic = 'force-dynamic';

/** The IT operational plan: `?year=2027&month=2027-01`, or one stored proof with `?file=<id>`. */
export async function GET(req: NextRequest) {
  return planRead(req);
}

/** One change: POST { operationId, action, ... }. */
export async function POST(req: NextRequest) {
  return planCommand(req);
}
