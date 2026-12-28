import { NextRequest, NextResponse } from 'next/server';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { morningEmail } from '@/lib/morning-email';
import { morningReport } from '@/lib/morning-jobs';
import type { Me } from '@/lib/workspace-server';

/** The morning report as a page, read-only: what the General Manager gets by email, made now. */
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Authorization' };

/** A mailbox has its own letters; the browser has those of the ERP. */
const LETTERS = `<style>${[400, 700].flatMap(weight => [['arabic', 'U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF'], ['latin', 'U+0000-024F,U+2000-206F']].map(([script, range]) => `@font-face{font-family:Almarai;font-weight:${weight};src:url(/fonts/almarai-${script}-${weight}-normal.woff2) format('woff2');unicode-range:${range}}`)).join('')}</style></head>`;

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { user, username } = auth;
  if (!hasOrganizationAccess(user)) return NextResponse.json({ error: 'This report is for the General Manager.' }, { status: 403, headers });
  try {
    const report = await morningReport(await getDb(), { username, name: String(user.name || ''), dept: String(user.dept || ''), role: String(user.role || '') } as Me);
    const page = morningEmail(report, req.nextUrl.searchParams.get('lang') === 'ar' ? 'ar' : 'en', path => path, '/brand/fac-logo-light.png');
    return new NextResponse(page.replace('</head>', LETTERS), { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
  } catch (cause) {
    console.error('[morning] report unavailable', cause instanceof Error ? cause.message : '');
    return NextResponse.json({ error: 'The report could not be made. Please try again.' }, { status: 503, headers });
  }
}
