import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { listModules } from '@/lib/module-registry';

export const dynamic = 'force-dynamic';

/**
 * Registry view for the app shell (any authenticated user).
 * Returns only enabled, renderable modules; the sidebar intersects this
 * with the user's role/department allow-list.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const modules = (await listModules())
    .filter(m => m.enabled && !!m.componentKey)
    .map(m => ({
      id: m.id, label: m.label, labelAr: m.labelAr, icon: m.icon,
      color: m.color, group: m.groupName, order: m.orderIdx, componentKey: m.componentKey,
    }));
  return NextResponse.json({ ok: true, modules });
}