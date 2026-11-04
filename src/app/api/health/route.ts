import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Process start time, shared across route bundles.
const startedAt: number = (() => {
  const g = globalThis as unknown as { __erpStartedAt?: number };
  return (g.__erpStartedAt ??= Date.now());
})();

/**
 * Liveness + database readiness probe used by the watchdog and by uptime
 * monitoring. Public by design, but deliberately reports no business data or
 * configuration — only whether the process can open and query erp.db.
 */
export async function GET() {
  let dbOk = false;
  let dbError: string | null = null;
  try {
    const { getDb } = await import('@/lib/db');
    const db = await getDb();
    db.exec('SELECT 1');
    dbOk = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : 'unknown database error';
    console.error('[health] database check failed:', dbError);
  }

  return NextResponse.json(
    {
      ok: dbOk,
      db: dbOk ? 'ok' : 'error',
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      time: new Date().toISOString(),
    },
    {
      status: dbOk ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
