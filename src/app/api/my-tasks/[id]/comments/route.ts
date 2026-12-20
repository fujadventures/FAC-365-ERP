/**
 * My Tasks & Daily Work — comments on one task.
 *
 * POST /api/my-tasks/[id]/comments   { text }
 *
 * Only people who can see the task can comment on it.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getTaskById, saveTask } from '@/lib/my-task-store';
import { actorOf, canSeeTask } from '@/lib/my-tasks';
import type { TaskComment } from '@/types/my-tasks';
import { alertTaskComment } from '@/lib/my-task-notify';

const uid = () => `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const { id } = await params;
  const task = await getTaskById(id);
  if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  if (!canSeeTask(task, actor)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body: { text?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const text = String(body.text ?? '').trim();
  if (!text) return NextResponse.json({ error: 'Write a comment first' }, { status: 400 });

  const comment: TaskComment = {
    id: uid(), user: actor.username, userName: actor.name, text, date: new Date().toISOString(),
  };
  task.comments = [...(task.comments ?? []), comment];
  task.updatedAt = comment.date;
  await saveTask(task);
  /* The other side of the task hears about the comment, by email in work hours. */
  void alertTaskComment(task, comment, actor.name);
  return NextResponse.json({ success: true, comment, task }, { status: 201 });
}
