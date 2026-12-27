'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import type { TaskReminder } from '@/types/my-tasks';
import { operationId, type Rec, type Saved } from '../projects/shared';

/* What the My workspace pages share: the person's own snapshot from /api/workspace/pages, and saving. */

export const HOME = { label: 'My workspace', href: '/my-work' };

export function useWorkspace<T extends object>(page: string, empty: T) {
  const [data, setData] = useState<T>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);
  const base = useRef(empty);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<T>>('/api/workspace/pages?page=' + page);
      if (mine !== turn.current) return;
      setData({ ...base.current, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, [page]);
  useEffect(() => { void reload(); }, [reload]);

  return useMemo(() => ({
    data, loading, error, reload,
    /** One change on the route that owns the record. A refusal comes back as `error`. */
    send: async (url: string, method: string, body: Rec, message?: string): Promise<Saved> => {
      try {
        const saved = await apiJson<Rec>(url, { method, ...(method === 'DELETE' ? {} : { body: JSON.stringify({ operationId: operationId(), ...body }) }) });
        await reload().catch(() => undefined);
        return { message, data: saved };
      } catch (cause) { return { error: cause instanceof Error ? cause.message : 'This could not be saved. Please try again.' }; }
    },
  }), [data, loading, error, reload]);
}

type Reminders = { reminders: TaskReminder[]; alerts?: { key: string; kind: string; message: string }[] };
/** Opening My Tasks sends the reminders of the day; the server logs each one, so none comes twice. */
export function useTaskReminders() {
  const { currentUser, addNotification } = useERP();
  const username = currentUser?.username;
  const add = useRef(addNotification);
  useEffect(() => { add.current = addNotification; });
  useEffect(() => {
    if (!username) return;
    let alive = true;
    apiJson<Reminders>('/api/my-tasks/reminders').then(found => {
      if (!alive) return;
      const tell = (word: string, message: string, requestId: string) => add.current({ message: `[${word}] ${message}`, user: username, read: false, date: new Date().toISOString(), requestId });
      (found.reminders || []).forEach(item => tell(item.kind === 'report-missing' ? 'Daily report' : item.kind === 'task-overdue' ? 'Overdue' : 'Due soon', item.message, item.key));
      (found.alerts || []).forEach(item => tell(item.kind === 'task-assigned' ? 'New task' : item.kind === 'task-comment' ? 'Comment' : 'Daily report', item.message, `alert:${item.key}`));
    }).catch(() => undefined); // The list still opens without them.
    return () => { alive = false; };
  }, [username]);
}
