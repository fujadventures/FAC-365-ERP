/**
 * My Tasks & Daily Work — sticky notes.
 *
 * GET  /api/my-sticky-notes    my notes, plus notes shared with me
 * POST /api/my-sticky-notes    create a note (personal unless shared)
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getAllNotes, saveNote } from '@/lib/my-task-store';
import { actorOf, canSeeNote, STICKY_COLOURS } from '@/lib/my-tasks';
import type { StickyNote } from '@/types/my-tasks';

const uid = () => `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const notes = (await getAllNotes())
    .filter(n => canSeeNote(n, actor))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  return NextResponse.json({ notes });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const text = String(body.text ?? '').trim();
  if (!text) return NextResponse.json({ error: 'Write the note first' }, { status: 400 });

  const colour = STICKY_COLOURS.includes(String(body.colour) as typeof STICKY_COLOURS[number])
    ? String(body.colour) : 'Sand';
  const sharedWith = Array.isArray(body.sharedWith)
    ? (body.sharedWith as string[]).map(u => String(u)).filter(Boolean)
    : [];

  const now = new Date().toISOString();
  const note: StickyNote = {
    id: `N-${uid()}`,
    owner: actor.username,
    ownerName: actor.name,
    text,
    colour,
    pinned: !!body.pinned,
    sharedWith,
    createdAt: now,
    updatedAt: now,
  };
  await saveNote(note);
  return NextResponse.json({ success: true, note }, { status: 201 });
}
