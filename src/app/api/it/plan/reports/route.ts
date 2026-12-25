import type { NextRequest } from 'next/server';
import { reportsCommand, reportsRead } from '@/lib/it-plan-report-server';

export const dynamic = 'force-dynamic';

/** The operational plan reports: the list, `?docx=<id>` (Word), `?evidence=<id>` (zip) or `?pages=<id>` (proofs to draw). */
export async function GET(req: NextRequest) {
  return reportsRead(req);
}

/** One change: POST { operationId, action, ... }. */
export async function POST(req: NextRequest) {
  return reportsCommand(req);
}
