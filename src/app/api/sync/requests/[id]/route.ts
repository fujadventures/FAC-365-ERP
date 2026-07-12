import { NextRequest, NextResponse } from 'next/server';
import { saveRequest } from '../../store';
import { authenticateCsrf } from '@/lib/auth';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json({ ok: false, error: 'Invalid id' }, { status: 400 });
    }
    const updates = await req.json();
    if (!updates || typeof updates !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    await saveRequest(id, updates);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
