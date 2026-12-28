import { randomBytes } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { isGeneralManager } from '@/lib/access-policy';
import { writeAudit } from '@/lib/audit-store';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb, upsert } from '@/lib/db';
import { markOf, type MarkKind } from '@/lib/letter-print';

export const dynamic = 'force-dynamic';

type Person = { role?: string; dept?: string };
/** A signature belongs to its owner alone; the stamp to the General Manager. An administrator gets neither for somebody else. */
const mayUpload = (kind: MarkKind, who: Person) => (kind === 'stamp' ? isGeneralManager(who) : ['manager', 'admin', 'super admin'].includes(String(who.role || '').toLowerCase()));

/** Whether this person's signature, and the stamp, are on file. The pictures themselves are not sent. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const about = (kind: MarkKind) => ({ at: markOf(db, kind, auth.username)?.at || '', may: mayUpload(kind, auth.user) });
  return NextResponse.json({ signature: about('signature'), stamp: about('stamp') }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => ({})) as { kind?: MarkKind; image?: string };
  if (body.kind !== 'signature' && body.kind !== 'stamp') return NextResponse.json({ error: 'Choose the signature or the stamp.' }, { status: 400 });
  if (!mayUpload(body.kind, auth.user)) return NextResponse.json({ error: body.kind === 'stamp' ? 'Only the General Manager can save the stamp.' : 'Only a manager signs letters.' }, { status: 403 });
  const image = String(body.image || '');
  if (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(image)) return NextResponse.json({ error: 'Choose a picture of the signature.' }, { status: 400 });
  if (image.length > 1_500_000) return NextResponse.json({ error: 'This picture is too large. Choose one under 1 MB.' }, { status: 400 });
  const db = await getDb();
  const at = new Date().toISOString();
  if (!upsert(db, 'letter_marks', { id: `MRK-${randomBytes(6).toString('hex')}`, kind: body.kind, owner: auth.username, image, at, by: auth.username })) return NextResponse.json({ error: 'The picture could not be saved.' }, { status: 500 });
  saveDb();
  await writeAudit({ action: body.kind === 'stamp' ? 'Letter stamp saved' : 'Letter signature saved', actor: auth.username, module: 'administration', target: body.kind, details: '' });
  return NextResponse.json({ ok: true, at });
}
