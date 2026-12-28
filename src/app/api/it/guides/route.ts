import type { NextRequest } from 'next/server';
import { dubaiDay } from '@/lib/dept-dash/daily';
import { guideCommand, staffGuides } from '@/lib/it-staff-help';
import { projectCommand, projectRead } from '@/lib/project-records';

export const dynamic = 'force-dynamic';

/** The guides IT wrote for every employee. */
export async function GET(req: NextRequest) {
  return projectRead(req, (db, reader) => ({ guides: staffGuides(db, reader.username, dubaiDay()) }));
}

/** POST { operationId, action: 'open' | 'vote', id, solved }. */
export async function POST(req: NextRequest) {
  return projectCommand(req, 'it-guides', cmd => guideCommand(cmd, dubaiDay()));
}
