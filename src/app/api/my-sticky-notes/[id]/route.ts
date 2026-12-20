/**
 * My Tasks & Daily Work — one sticky note.
 *
 * PATCH  /api/my-sticky-notes/[id]   edit, pin, change colour, share, turn into a task
 * DELETE /api/my-sticky-notes/[id]   delete
 *
 * Only the owner can change a note. Other people see it only when shared.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getNoteById, saveNote, deleteNote, saveTask } from '@/lib/my-task-store';
import { actorOf, canSeeNote, emptyExtension, STICKY_COLOURS } from '@/lib/my-tasks';
import type { MyTask, StickyNote } from '@/types/my-tasks';

const uid = () => `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const { id } = await params;
  const note = await getNoteById(id);
  if (!note) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
  if (!canSeeNote(note, actor)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (note.owner !== actor.username) {
    return NextResponse.json({ error: 'Only the owner can change this note' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }

  const now = new Date().toISOString();

  /* Turn the note into a real task, owned by the note's owner. */
  if (body.action === 'to-task') {
    if (note.taskId) return NextResponse.json({ error: 'This note is already a task' }, { status: 400 });
    const title = String(body.title ?? note.text.split('\n')[0]).trim().slice(0, 140);
    if (!title) return NextResponse.json({ error: 'The note is empty' }, { status: 400 });
    const task: MyTask = {
      id: `T-${uid()}`,
      title,
      description: note.text,
      status: 'Not Started',
      priority: 'Medium',
      assignedTo: actor.username,
      assignedToName: actor.name,
      assignedBy: actor.username,
      assignedByName: actor.name,
      dept: actor.dept,
      startDate: now.slice(0, 10),
      dueDate: String(body.dueDate ?? ''),
      progress: 0,
      parentId: '',
      subtasks: [],
      comments: [],
      attachments: [],
      extension: emptyExtension(),
      recurrence: 'None',
      createdBy: actor.username,
      createdByName: actor.name,
      createdAt: now,
      updatedAt: now,
      completedAt: '',
      auditTrail: [{
        id: uid(), action: 'Created', user: actor.username, userName: actor.name,
        date: now, details: `Made from sticky note ${note.id}`,
      }],
    };
    await saveTask(task);
    note.taskId = task.id;
    note.updatedAt = now;
    await saveNote(note);
    return NextResponse.json({ success: true, note, task });
  }

  if (body.text !== undefined) {
    const text = String(body.text).trim();
    if (!text) return NextResponse.json({ error: 'The note cannot be empty' }, { status: 400 });
    note.text = text;
  }
  if (body.colour !== undefined) {
    const colour = String(body.colour);
    if (!STICKY_COLOURS.includes(colour as typeof STICKY_COLOURS[number])) {
      return NextResponse.json({ error: `Unknown note colour: ${colour}` }, { status: 400 });
    }
    note.colour = colour;
  }
  if (body.pinned !== undefined) note.pinned = !!body.pinned;
  if (Array.isArray(body.sharedWith)) {
    note.sharedWith = (body.sharedWith as string[]).map(u => String(u)).filter(Boolean);
  }
  note.updatedAt = now;
  await saveNote(note);
  return NextResponse.json({ success: true, note });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const { id } = await params;
  const note: StickyNote | null = await getNoteById(id);
  if (!note) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
  if (note.owner !== actor.username) {
    return NextResponse.json({ error: 'Only the owner can delete this note' }, { status: 403 });
  }
  await deleteNote(id);
  return NextResponse.json({ success: true });
}
