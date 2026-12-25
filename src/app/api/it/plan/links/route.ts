import type { NextRequest } from 'next/server';
import { linksCommand, linksRead } from '@/lib/it-plan-links';

export const dynamic = 'force-dynamic';

/** Where results of the operational plan come from by themselves: Zabbix and the backup emails. */
export async function GET(req: NextRequest) {
  return linksRead(req);
}

/** One change: POST { operationId, action: connect | watch | mail | off | read, ... }. */
export async function POST(req: NextRequest) {
  return linksCommand(req);
}
