import { NextResponse, type NextRequest } from 'next/server';
import { STRATEGY_HANDLERS } from '@/lib/strategy-commands';
import { strategyCommand } from '@/lib/strategy-server';

/** One change to a Strategy register: POST { operationId, action, ... } to /api/strategy/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(STRATEGY_HANDLERS, area) ? STRATEGY_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return strategyCommand(req, area, run);
}
