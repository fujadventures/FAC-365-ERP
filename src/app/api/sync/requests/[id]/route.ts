import { NextRequest, NextResponse } from 'next/server';
import { requests as store } from '../../store';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const updates = await req.json();
    const idx = store.findIndex((r: any) => r.id === id);
    if (idx !== -1) {
      if (updates.comment) {
        store[idx] = {
          ...store[idx],
          comments: [...(store[idx].comments || []), { ...updates.comment, id: 'C' + Date.now() }],
        };
      } else {
        store[idx] = { ...store[idx], ...updates };
      }
    } else {
      store.push({ id, ...updates, comments: [] });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
