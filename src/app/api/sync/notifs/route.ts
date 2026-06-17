import { NextRequest, NextResponse } from 'next/server';
import { notifications as store } from '../store';

export async function GET() {
  return NextResponse.json(store);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    store.push(body);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
