import { NextResponse, type NextRequest } from 'next/server';
import { adminLetterCodec } from '@/lib/admin-datasets';
import { getDb, queryAll } from '@/lib/db';
import { letterStage } from '@/lib/letter-rules';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * Public: whether an official letter is real. Only the random code printed in its QR finds it, and the
 * answer never says what the letter is about or who it was sent to.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  if (!checkRateLimit('letter-verify:' + ip, 30)) return NextResponse.json({ error: 'Too many checks. Please wait a minute.' }, { status: 429 });
  const code = req.nextUrl.searchParams.get('code') || '';
  const row = /^[a-f0-9]{24}$/.test(code) ? queryAll(await getDb(), 'admin_letters').find(item => String(item.data || '').includes(code)) : undefined;
  const letter = row ? adminLetterCodec.fromRow(row) : null;
  const signed = letter?.signatures?.[letter.signatures.length - 1];
  if (!letter || letter.checkCode !== code || !signed) return NextResponse.json({ error: 'This letter is not in our register.' }, { status: 404 });
  return NextResponse.json({ number: letter.letterNo, date: letter.date, signedBy: signed.userName, signedOn: signed.signedAt.slice(0, 10), sent: letterStage(letter) === 'sent' }, { headers: { 'Cache-Control': 'no-store' } });
}
