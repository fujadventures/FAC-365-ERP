import { NextResponse, type NextRequest } from 'next/server';
import { MARKETING_HANDLERS } from '@/lib/marketing-commands';
import { marketingCommand } from '@/lib/marketing-server';

/** One change to a Marketing register: POST { operationId, action, ... } to /api/marketing/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(MARKETING_HANDLERS, area) ? MARKETING_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return marketingCommand(req, area, run);
}
