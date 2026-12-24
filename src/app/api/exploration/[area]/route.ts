import { NextResponse, type NextRequest } from 'next/server';
import { EXPLORATION_HANDLERS } from '@/lib/exploration-commands';
import { explorationCommand } from '@/lib/exploration-server';

/** One change to an Exploration register: POST { operationId, action, ... } to /api/exploration/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(EXPLORATION_HANDLERS, area) ? EXPLORATION_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return explorationCommand(req, area, run);
}
