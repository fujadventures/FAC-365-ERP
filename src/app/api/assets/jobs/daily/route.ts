import { NextRequest, NextResponse } from 'next/server';
import { assetWriter } from '@/lib/asset-api';
import { runAssetJobs } from '@/lib/asset-jobs';

/** Runs the daily Assets checks now. The server also runs them by itself; a second run changes nothing. */
export async function POST(req: NextRequest) {
  const guard = await assetWriter(req);
  if (guard.error) return guard.error;
  try {
    return NextResponse.json({ ok: true, ...await runAssetJobs() });
  } catch (cause) {
    console.error('[assets] daily check failed:', cause);
    return NextResponse.json({ error: 'The daily check could not finish.' }, { status: 500 });
  }
}
