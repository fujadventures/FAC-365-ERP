import { NextResponse, type NextRequest } from 'next/server';
import { DESTINATION_HANDLERS } from '@/lib/destination-commands';
import { destinationCommand } from '@/lib/destination-server';

/** One change to a Destinations register: POST { operationId, action, ... } to /api/destination/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(DESTINATION_HANDLERS, area) ? DESTINATION_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return destinationCommand(req, area, run);
}
