import { NextRequest, NextResponse } from 'next/server';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { authenticateCsrf } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limiter';

// Manager / Super Admin only. This route previously had NO auth and could be used to
// spam arbitrary recipients. Internal flows (password reset) call sendEmail
// directly in their route, so tightening this is safe.
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin', 'Manager']);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`email-send:${auth.username.toLowerCase()}:${ip}`, 20, 60000)) {
    return NextResponse.json({ error: 'Too many email requests. Try again in 1 minute.' }, { status: 429 });
  }

  if (!isEmailConfigured()) {
    return NextResponse.json({ error: 'SMTP not configured' }, { status: 500 });
  }

  try {
    const body = await req.json();
    const { to, subject, html, cc, bcc } = body;
    const isEmail = (v: unknown) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
    const cleanList = (v: unknown) => Array.isArray(v) ? v.filter(isEmail).slice(0, 20) : [];

    if (!Array.isArray(to) || to.length === 0) {
      return NextResponse.json({ error: 'Recipients required' }, { status: 400 });
    }
    const toList = cleanList(to);
    if (toList.length === 0) {
      return NextResponse.json({ error: 'Valid recipients required' }, { status: 400 });
    }
    if (!subject || typeof subject !== 'string' || subject.trim().length === 0 || subject.length > 200) {
      return NextResponse.json({ error: 'Subject required (max 200 chars)' }, { status: 400 });
    }
    if (!html || typeof html !== 'string' || html.length > 200_000) {
      return NextResponse.json({ error: 'HTML body required (max 200k chars)' }, { status: 400 });
    }

    const result = await sendEmail({ to: toList, subject: subject.trim(), html, cc: cleanList(cc), bcc: cleanList(bcc) });
    if (result.success) {
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}