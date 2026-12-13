import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll, saveDb, upsert } from '@/lib/db';
import { newId, nowIso, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { writeAssetAudit } from '@/lib/asset-ops';

/**
 * GET /api/assets/activity?entity=asset|request|work-order&id=…
 * The drawer's History and Comments tabs read real rows: asset_history for an
 * asset, asset_audit_log for the workflow records, asset_comments for notes.
 */
const auditEntity = (entity: string) =>
  entity === 'request' ? 'asset_request' : entity === 'work-order' ? 'work_order' : entity;

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const entity = searchParams.get('entity') || 'asset';
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });

  const history = entity === 'asset'
    ? queryAll(db, 'asset_history').filter(entry => str(entry.assetId) === id)
    : [];
  const audit = queryAll(db, 'asset_audit_log')
    .filter(entry => str(entry.entity) === auditEntity(entity) && str(entry.entityId) === id);
  const comments = queryAll(db, 'asset_comments')
    .filter(entry => str(entry.entity) === entity && str(entry.entityId) === id);

  const byDate = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    str(b.date || b.createdAt).localeCompare(str(a.date || a.createdAt));

  return NextResponse.json({
    history: history.sort(byDate),
    audit: audit.sort(byDate),
    comments: comments.sort(byDate),
  });
}

/** POST /api/assets/activity — post a comment on an asset, request or work order. */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const entity = String(body.entity || 'asset');
    const id = String(body.id || '');
    const text = String(body.text || '').trim();
    if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
    if (!text) return NextResponse.json({ error: 'Write a comment first.' }, { status: 400 });
    const db = await getDb();
    const comment = {
      id: newId('ACM'),
      entity,
      entityId: id,
      author: actor.name || actor.username || '',
      text,
      createdAt: nowIso(),
    };
    if (!upsert(db, 'asset_comments', comment)) throw new Error('Comment save failed.');
    writeAssetAudit(db, {
      entity: auditEntity(entity), entityId: id, action: 'Comment added', actor,
    });
    saveDb();
    return NextResponse.json({ success: true, comment }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}
