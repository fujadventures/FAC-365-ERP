import { NextResponse, type NextRequest } from 'next/server';
import { TRAINING_HANDLERS } from '@/lib/training-commands';
import { trainingCommand } from '@/lib/training-server';

/** One change to a Training register: POST { operationId, action, ... } to /api/training/<register>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(TRAINING_HANDLERS, area) ? TRAINING_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return trainingCommand(req, area, run);
}
