import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import {
  addReading, canManageStrategy, catalogue, readingsOf, reviewReading, seedKpisFromJobDescriptions,
  setKpiTarget, type StrategyActor,
} from '@/lib/strategy-kpis';

/**
 * GET /api/strategy/kpis - the KPI catalogue with its latest readings and
 * summary, or ?id=KPI for one record's reading history.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (id) {
    const data = catalogue(db).items.find(item => String(item.id) === id);
    if (!data) return NextResponse.json({ error: 'KPI not found' }, { status: 404 });
    return NextResponse.json({ kpi: data, readings: readingsOf(db, id) });
  }
  const { items, summary } = catalogue(db);
  const unit = searchParams.get('unit');
  const pillar = searchParams.get('pillar');
  const rag = searchParams.get('rag');
  const q = (searchParams.get('q') || '').toLowerCase();
  const filtered = items.filter(item => {
    if (unit && String(item.unitName) !== unit) return false;
    if (pillar && String(item.pillar) !== pillar) return false;
    if (rag && rag !== 'all' && item.rag !== rag) return false;
    if (!q) return true;
    return `${item.name} ${item.owner} ${item.unitName} ${item.pillar} ${item.jdRef}`.toLowerCase().includes(q);
  });
  return NextResponse.json({ items: filtered, total: filtered.length, summary, canManage: canManageStrategy(auth.user as StrategyActor) });
}

/**
 * POST /api/strategy/kpis
 * action: seed | target | reading | review
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor: StrategyActor = { username: auth.username, name: auth.user.name, role: auth.user.role, dept: auth.user.dept };
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const action = String(body.action || '');
    let result: unknown;
    if (action === 'seed') {
      if (!canManageStrategy(actor)) return NextResponse.json({ error: 'Only the Strategy office can import the official KPIs.' }, { status: 403 });
      result = seedKpisFromJobDescriptions(db, actor);
    } else if (action === 'target') {
      if (!canManageStrategy(actor)) return NextResponse.json({ error: 'Only the Strategy office sets targets.' }, { status: 403 });
      result = setKpiTarget(db, {
        id: String(body.id || ''),
        targetValue: Number(body.targetValue),
        direction: body.direction ? String(body.direction) : undefined,
        frequency: body.frequency ? String(body.frequency) : undefined,
        owner: body.owner !== undefined ? String(body.owner) : undefined,
        pillar: body.pillar ? String(body.pillar) : undefined,
        unit: body.unit !== undefined ? String(body.unit) : undefined,
      }, actor);
    } else if (action === 'reading') {
      result = addReading(db, {
        kpiId: String(body.id || ''),
        period: String(body.period || ''),
        value: Number(body.value),
        evidence: Array.isArray(body.evidence) ? body.evidence : [],
        note: body.note ? String(body.note) : '',
      }, actor);
    } else if (action === 'review') {
      result = reviewReading(db, String(body.readingId || ''), body.decision === 'return' ? 'return' : 'approve', actor, body.note ? String(body.note) : '');
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    saveDb();
    return NextResponse.json({ success: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request failed.';
    const status = /not found/i.test(message) ? 404
      : /already|only the strategy|cannot/i.test(message) ? 409
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
