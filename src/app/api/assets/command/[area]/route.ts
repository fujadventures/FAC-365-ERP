import { NextRequest, NextResponse } from 'next/server';
import { ASSET_AREAS } from '@/lib/asset-care-commands';
import { assetCommand } from '@/lib/asset-server';

/** One change to an Assets register: register, requests, work-orders, maintenance, inspections, warranties, stock-count, disposal, approvals, reports, settings, notes, custody, vehicles, parts, damage. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const run = Object.hasOwn(ASSET_AREAS, area) ? ASSET_AREAS[area] : null;
  return run ? assetCommand(req, area, run) : NextResponse.json({ error: 'Unknown register.' }, { status: 404 });
}
