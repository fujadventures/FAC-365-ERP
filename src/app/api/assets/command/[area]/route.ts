import { NextRequest, NextResponse } from 'next/server';
import { ASSET_HANDLERS } from '@/lib/asset-commands';
import { assetCommand } from '@/lib/asset-server';

/** One change to an Assets register: register, requests, work-orders, maintenance, inspections, warranties, stock-count, disposal, approvals, reports, settings, notes. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(ASSET_HANDLERS, area) ? ASSET_HANDLERS[area] : null;
  return run ? assetCommand(req, area, run) : NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
}
