import { NextRequest, NextResponse } from 'next/server';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { authenticateCsrf } from '@/lib/auth';

// Manager / Super Admin only. This route previously had NO auth and could be used to
// spam arbitrary recipients. Internal flows (password reset) call sendEmail
// directly in their route, so tightening this is safe.
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin', 'Manager']);
  if (auth instanceof NextResponse) return auth;

  if (!isEmailConfigured()) {
    return NextResponse.json({ error: 'SMTP not configured' }, { status: 500 });
  }

  try {
    const body = await req.json();
    const { to, subject, html, cc, bcc } = body;

    if (!to || !Array.isArray(to) || to.length === 0) {
      return NextResponse.json({ error: 'Recipients required' }, { status: 400 });
    }
    if (!subject || typeof subject !== 'string') {
      return NextResponse.json({ error: 'Subject required' }, { status: 400 });
    }
    if (!html || typeof html !== 'string') {
      return NextResponse.json({ error: 'HTML body required' }, { status: 400 });
    }

    const result = await sendEmail({ to, subject, html, cc, bcc });
    if (result.success) {
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}