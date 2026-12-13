import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, saveDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { rows, num, str, newId, nowIso, today } from '@/lib/finance-store';
import { getAssetQRUrl, generateQRDataURL } from '@/lib/qr';

/* ════════════════════════════════════════════════════════════════════════════════
   ASSET TAGS / QR CODES API
   Generate, print, and manage asset identification labels.
════════════════════════════════════════════════════════════════════════════════ */

interface AssetTag {
  id: string;
  assetId: string;
  tagValue: string;
  qrCodeData: string;
  labelFormat: 'standard' | 'compact' | 'detailed';
  printedAt?: string;
  printedBy?: string;
  isActive: boolean;
}

function sanitizeTag(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.assetId)) return null;
  const allowed = new Set(tableColumns(db, 'asset_tags'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  const tagValue = str(out.tagValue) || `AST-${Date.now().toString(36).toUpperCase()}`;
  out.id = str(out.id) || newId('TAG');
  out.tagValue = tagValue;
  out.qrCodeData = str(out.qrCodeData) || getAssetQRUrl(tagValue);
  out.labelFormat = str(out.labelFormat) || 'standard';
  out.isActive = out.isActive !== undefined ? out.isActive : 1;
  return out;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let list = rows<Record<string, unknown>>(db, 'asset_tags');
  const assetId = searchParams.get('assetId');
  if (assetId) list = list.filter(t => str(t.assetId) === assetId);
  const active = searchParams.get('active');
  if (active !== undefined) list = list.filter(t => num(t.isActive) === (active === 'true' ? 1 : 0));

  // If assetId provided, also return asset info
  if (assetId) {
    const asset = queryAll(db, 'assets').find(a => str(a.id) === assetId);
    if (asset) {
      const tag = list[0] || null;
      return NextResponse.json({
        asset: { id: str(asset.id), name: str(asset.name), assetTag: str(asset.assetTag), category: str(asset.cat), location: str(asset.location), status: str(asset.status) },
        tag
      });
    }
  }

  return NextResponse.json({ items: list, total: list.length });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const user = String((auth.user as { name?: string; username?: string }).name || auth.username || 'unknown');
  const db = await getDb();
  const action = str(body.action || 'generate'); // 'generate' | 'print' | 'bulk-generate'
  const now = nowIso();

  if (action === 'bulk-generate') {
    const assetIds = Array.isArray(body.assetIds) ? body.assetIds as string[] : [];
    const format = str(body.format) || 'standard';
    const results: { assetId: string; tagValue: string; qrCodeData: string }[] = [];
    const errors: { assetId: string; reason: string }[] = [];

    for (const assetId of assetIds) {
      const asset = queryAll(db, 'assets').find(a => str(a.id) === assetId);
      if (!asset) { errors.push({ assetId, reason: 'Asset not found' }); continue; }

      const tagValue = str(asset.assetTag) || `AST-${str(asset.id).slice(-8).toUpperCase()}`;
      const qrCodeData = getAssetQRUrl(tagValue);

      const tag = {
        id: newId('TAG'),
        assetId,
        tagValue,
        qrCodeData,
        labelFormat: format,
        isActive: 1,
        printedAt: '',
        printedBy: '',
      };

      if (!upsert(db, 'asset_tags', tag)) {
        errors.push({ assetId, reason: 'Failed to create tag' });
        continue;
      }
      results.push({ assetId, tagValue, qrCodeData });
    }
    saveDb();
    return NextResponse.json({ success: errors.length === 0, generated: results.length, results, errors });
  }

  if (action === 'print') {
    // Generate printable label HTML
    const assetId = str(body.assetId);
    const format = str(body.format) || 'standard';
    if (!assetId) return NextResponse.json({ error: 'assetId required' }, { status: 400 });

    const asset = queryAll(db, 'assets').find(a => str(a.id) === assetId);
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });

    const tagValue = str(asset.assetTag) || `AST-${str(asset.id).slice(-8).toUpperCase()}`;
    const qrCodeData = getAssetQRUrl(tagValue);
    const qrDataUrl = await generateQRDataURL(qrCodeData, format === 'compact' ? 100 : format === 'detailed' ? 200 : 150);

    let labelHtml = '';
    if (format === 'compact') {
      labelHtml = `<div class="label compact"><img src="${qrDataUrl}" alt="QR"/><div class="tag">${tagValue}</div><div class="name">${str(asset.name)}</div></div>`;
    } else if (format === 'detailed') {
      labelHtml = `<div class="label detailed"><div class="header">FAC Asset</div><img src="${qrDataUrl}" alt="QR"/><div class="tag">${tagValue}</div><div class="name">${str(asset.name)}</div><div class="meta">${str(asset.cat)} · ${str(asset.location)}</div><div class="meta">${str(asset.status)} · ${str(asset.condition)}</div></div>`;
    } else {
      labelHtml = `<div class="label standard"><div class="logo">FAC</div><img src="${qrDataUrl}" alt="QR"/><h3>${str(asset.name)}</h3><div class="tag">${tagValue}</div><div class="meta">${str(asset.cat)} · ${str(asset.location)}</div></div>`;
    }

    // Update printed timestamp
    const existingTag = queryAll(db, 'asset_tags').find(t => str(t.assetId) === assetId);
    if (existingTag) {
      upsert(db, 'asset_tags', { id: str(existingTag.id), printedAt: now, printedBy: user });
    } else {
      upsert(db, 'asset_tags', {
        id: newId('TAG'), assetId, tagValue, qrCodeData,
        labelFormat: format, printedAt: now, printedBy: user, isActive: 1
      });
    }
    saveDb();

    const css = `
      @media print { @page { size: A4; margin: 10mm; } body { margin: 0; padding: 10px; } }
      .label { text-align: center; border: 1px solid #ccc; border-radius: 8px; padding: 16px; page-break-inside: avoid; font-family: system-ui; max-width: 300px; }
      .label.compact { max-width: 200px; padding: 12px; }
      .label.detailed { max-width: 350px; padding: 20px; }
      .label img { width: 120px; height: 120px; display: block; margin: 0 auto 8px; }
      .label.compact img { width: 80px; height: 80px; }
      .label.detailed img { width: 160px; height: 160px; }
      .tag { font-family: monospace; font-weight: 700; color: #005172; font-size: 14px; margin: 8px 0; }
      .label.compact .tag { font-size: 12px; }
      .label.detailed .tag { font-size: 16px; }
      .name { font-weight: 600; font-size: 13px; margin: 4px 0; }
      .meta { font-size: 11px; color: #666; margin: 2px 0; }
      .logo { font-size: 18px; font-weight: 800; color: #005172; margin-bottom: 8px; }
      .header { font-size: 12px; color: #666; margin-bottom: 8px; }
    `;

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Asset Label - ${tagValue}</title><style>${css}</style></head><body><div class="grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;">${labelHtml}</div><script>window.print()</script></body></html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // Single tag generate
  const tag = sanitizeTag(db, (body.tag as Record<string, unknown>) || {});
  if (!tag) return NextResponse.json({ error: 'assetId is required' }, { status: 400 });

  // Verify asset exists
  const asset = queryAll(db, 'assets').find(a => str(a.id) === str(tag.assetId));
  if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });

  if (!upsert(db, 'asset_tags', tag)) {
    return NextResponse.json({ error: 'Failed to create tag' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, tag });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const db = await getDb();
  const id = str(body.id);
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const existing = queryById(db, 'asset_tags', id);
  if (!existing) return NextResponse.json({ error: 'Tag not found' }, { status: 404 });

  const updates: Record<string, unknown> = { ...(body as Record<string, unknown>), updatedAt: nowIso() };
  delete updates.id; delete updates.createdAt;

  const merged = { ...existing, ...updates };
  if (!upsert(db, 'asset_tags', merged)) {
    return NextResponse.json({ error: 'Failed to update tag' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, tag: merged });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const existing = queryById(db, 'asset_tags', id);
  if (!existing) return NextResponse.json({ error: 'Tag not found' }, { status: 404 });

  try { db.run(`DELETE FROM asset_tags WHERE id = ?`, [id]); } catch {}
  saveDb();
  return NextResponse.json({ success: true });
}