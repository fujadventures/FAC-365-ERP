import { NextResponse, type NextRequest } from 'next/server';
import { EVENT_HANDLERS } from '@/lib/events-commands';
import { eventsCommand } from '@/lib/events-server';

/** One change to an Events register: POST { operationId, action, ... } to /api/events/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(EVENT_HANDLERS, area) ? EVENT_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return eventsCommand(req, area, run);
}
