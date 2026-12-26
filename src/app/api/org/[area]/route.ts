import { NextResponse, type NextRequest } from 'next/server';
import { ORG_HANDLERS } from '@/lib/org-commands';
import { orgCommand } from '@/lib/org-server';

/** One change on an Organization page: POST { operationId, action, ... } to /api/org/<area>. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(ORG_HANDLERS, area) ? ORG_HANDLERS[area] : null;
  if (!run) return NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
  return orgCommand(req, area, run);
}
