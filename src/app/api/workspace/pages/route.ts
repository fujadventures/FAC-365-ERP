import type { NextRequest } from 'next/server';
import { workspaceRead } from '@/lib/workspace-server';

export const dynamic = 'force-dynamic';

/** What one My workspace page shows to the person who is signed in (`?page=planner`). */
export async function GET(req: NextRequest) {
  return workspaceRead(req);
}
