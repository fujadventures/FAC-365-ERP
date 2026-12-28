import { NextResponse, type NextRequest } from 'next/server';
import { adminLetterCodec } from '@/lib/admin-datasets';
import { findProfile } from '@/lib/approval-engine';
import { authenticate } from '@/lib/auth';
import { getDb, queryById } from '@/lib/db';
import { marksFor, payIn } from '@/lib/letter-print';
import { decidesLetter } from '@/lib/letter-rules';
import { coveredBy, readableLetters } from '@/lib/letter-server';
import { dubaiToday } from '@/lib/marketing-server';
import { tableAccessDenial } from '@/lib/table-access';

export const dynamic = 'force-dynamic';

/** What goes on the paper beside the text: signature, stamp, QR code and, for the approver, the salary figure. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const who = { ...auth.user, username: auth.username };
  const db = await getDb();
  const row = queryById(db, 'admin_letters', req.nextUrl.searchParams.get('id') || '');
  const closed = !!tableAccessDenial({ username: auth.username, role: String(who.role || ''), dept: String(who.dept || '') }, 'admin_letters', 'read');
  if (!row || !(await readableLetters([row], who, closed))?.length) return NextResponse.json({ error: 'You cannot open this letter.' }, { status: 403 });
  const letter = adminLetterCodec.fromRow(row);
  const signed = letter.signatures?.[letter.signatures.length - 1];
  return NextResponse.json({
    ...marksFor(db, letter, signed ? await findProfile(signed.userId) : null),
    code: signed ? letter.checkCode || '' : '',
    address: process.env.NEXT_PUBLIC_APP_URL || '',
    pay: decidesLetter(letter, who, await coveredBy(who)) ? payIn(db, letter.body || '', dubaiToday()) : {},
  }, { headers: { 'Cache-Control': 'no-store' } });
}
