import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { inboxFor } from '@/lib/approval-inbox';

export type { InboxItem } from '@/lib/approval-inbox';
export const dynamic = 'force-dynamic';

/** Everything waiting on the signed-in person's decision, and on the people they cover for. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const items = await inboxFor({ username: auth.username, name: auth.user?.name || '', role: auth.user?.role || '', dept: auth.user?.dept || '' });
  return NextResponse.json({ items, total: items.length, waitingOnMe: items.filter(item => !item.preparedByMe).length });
}
