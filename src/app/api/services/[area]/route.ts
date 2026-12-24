import { NextResponse, type NextRequest } from 'next/server';
import { SERVICES_HANDLERS } from '@/lib/services-commands';
import { servicesCommand } from '@/lib/services-server';

/** One change to a Services register: POST { operationId, action, ... } to /api/services/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(SERVICES_HANDLERS, area) ? SERVICES_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return servicesCommand(req, area, run);
}
