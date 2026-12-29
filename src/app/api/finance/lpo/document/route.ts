import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf } from '@/lib/finance-access';
import { attachLpoDocument, lpoBlocked } from '@/lib/lpo-document';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * POST — Finance uploads the signed purchase order.
 *
 * The document, its requisition and the requester's copy are one write, so a
 * signed LPO can no longer exist on one screen and be missing on another.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateFinanceCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`lpo-document:${auth.username.toLowerCase()}:${ip}`, 20, 60000)) {
    return NextResponse.json({ error: 'Too many upload requests. Try again in 1 minute.' }, { status: 429 });
  }

  let body: { lpoId?: string; file?: { name?: string; data?: string; type?: string } };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const lpoId = String(body.lpoId || '').trim().slice(0, 120);
  const file = body.file && typeof body.file === 'object' ? body.file : {};
  if (!lpoId) return NextResponse.json({ error: 'LPO id is required.' }, { status: 400 });
  const fileName = String(file.name || '').slice(0, 160);
  const fileType = String(file.type || '').slice(0, 120);
  const fileData = String(file.data || '');
  if (fileData.length > 7 * 1024 * 1024) return NextResponse.json({ error: 'The signed LPO is larger than 5 MB.' }, { status: 400 });

  const blocked = await lpoBlocked(lpoId, false);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });

  let result;
  try {
    result = await attachLpoDocument({
      actor: { ...auth.user, username: auth.username },
      lpoId,
      file: { name: fileName, data: fileData, type: fileType },
    });
  } catch (error) {
    /* A failure here leaves the order half-uploaded, so the reason is reported
       rather than swallowed behind a blank 500. */
    console.error('LPO document upload failed', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'The LPO document could not be saved.' }, { status: 500 });
  }

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({
    ok: true,
    lpoNumber: result.lpoNumber,
    financeApproval: result.financeApproval,
    requisition: result.requisition,
  });
}
