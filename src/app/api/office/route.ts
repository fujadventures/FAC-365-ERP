import type { NextRequest } from 'next/server';
import { runOffice } from '@/lib/office-commands';
import { officeCommand, officeRead } from '@/lib/office-server';

export const dynamic = 'force-dynamic';

/** The registers of the Administration pages, or one stored file with `?file=`. */
export async function GET(req: NextRequest) {
  return officeRead(req);
}
/** One change: POST { operationId, action: 'directive.add', ... }. */
export async function POST(req: NextRequest) {
  return officeCommand(req, runOffice);
}
