import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf } from '@/lib/finance-access';
import { attachLpoDocument } from '@/lib/lpo-document';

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

  let body: { lpoId?: string; file?: { name?: string; data?: string; type?: string } };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const lpoId = String(body.lpoId || '');
  const file = body.file || {};
  if (!lpoId) return NextResponse.json({ error: 'LPO id is required.' }, { status: 400 });

  let result;
  try {
    result = await attachLpoDocument({
      actor: { ...auth.user, username: auth.username },
      lpoId,
      file: { name: String(file.name || ''), data: String(file.data || ''), type: String(file.type || '') },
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
