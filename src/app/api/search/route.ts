import { NextRequest, NextResponse } from 'next/server';
import { searchErp } from '@/lib/erp-search';
import { projectRead } from '@/lib/project-records';

/** GET /api/search?q=… What the signed-in person may see, and nothing else. */
export async function GET(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => ({ results: await searchErp(db, { ...user, username, name: String(user.name || '') || username }, req.nextUrl.searchParams.get('q') || '') }));
}
