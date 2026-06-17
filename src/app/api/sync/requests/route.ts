import { NextRequest, NextResponse } from 'next/server';
import { requests as store } from '../store';

export async function GET() {
  return NextResponse.json(store);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const existing = store.findIndex((r: any) => r.id === body.id);
    if (existing !== -1) {
      store[existing] = { ...store[existing], ...body };
    } else {
      store.push(body);
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
