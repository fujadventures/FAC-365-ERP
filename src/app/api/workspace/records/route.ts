import type { NextRequest } from 'next/server';
import { workspaceCommand } from '@/lib/workspace-commands';

export const dynamic = 'force-dynamic';

/** One change to the caller's own calendar entries, read marks or alert settings. */
export async function POST(req: NextRequest) {
  return workspaceCommand(req);
}
