import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { checkRateLimit } from '@/lib/rate-limiter';
import { day, guideStage, listOf, pauseReason, permitStage, sitesOf, text, typeOf } from '@/lib/services-rules';
import { operatorRows, servicesSettings } from '@/lib/services-server';

export const dynamic = 'force-dynamic';

/**
 * Public: whether a permit or a guide card is valid now. Only the random code in
 * its QR finds it, and it never shows a phone number, an email or an ID number.
 */
export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  if (!checkRateLimit('permit-check:' + ip, 60)) return NextResponse.json({ error: 'Too many checks. Please wait a minute.' }, { status: 429, headers });
  const code = req.nextUrl.searchParams.get('code') || '';
  if (/^[a-f0-9]{24}$/.test(code)) {
    const db = await getDb();
    const today = dubaiToday();
    const permit = tableRows(db, 'permits').find(row => row.code === code);
    if (permit) return NextResponse.json({ kind: 'permit', number: text(permit.permitNo) || text(permit.facRef), holder: text(permit.company), type: typeOf(permit), sites: sitesOf(permit), expires: day(permit.expiryDate), status: permitStage(permit, today, servicesSettings(db).grace) }, { headers });
    const guide = tableRows(db, 'service_guides').find(row => row.code === code);
    if (guide) return NextResponse.json({ kind: 'guide', number: text(guide.licenceNo), holder: text(guide.name), type: text(operatorRows(db).find(row => row.id === guide.operatorId)?.name) || text(guide.company), sites: listOf(guide.sites).join(', ') || 'Not recorded', expires: day(guide.expiryDate), status: guideStage(guide, today), ...(/first aid|ended/i.test(pauseReason(guide, today)) ? { why: pauseReason(guide, today) } : {}) }, { headers });
  }
  return NextResponse.json({ error: 'This code is not in our register.' }, { status: 404, headers });
}
