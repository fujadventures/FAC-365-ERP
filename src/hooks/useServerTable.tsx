'use client';
/**
 * A register kept in the ERP database through `/api/data`, so every user and
 * every PC sees the same rows. Built for the Services and Exploration screens,
 * which until 19 Dec 2026 kept their registers only in one browser's
 * localStorage.
 *
 * `setRows` works like React's setter: give it the next array or an updater.
 * It compares the result with the previous rows by id and content, saves the
 * rows that changed and deletes the ones that left. A refused save is shown
 * with `ServerTableNotice` and the register is reloaded from the server, so
 * the screen never shows something the database does not hold.
 *
 * Moving old data: when the server register is empty, rows found under the
 * old localStorage key are copied up once, except rows identical to the
 * sample rows the old screen shipped with. Sample rows never reach the
 * database. The localStorage key is left in place as a fallback.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { decodeRows } from '@/data/destination';

/** About 1 MB of text per record: base64 photos above this would bloat erp.db. */
export const MAX_RECORD_CHARS = 1_400_000;

export interface ServerTableOptions<T> {
  /** localStorage key that held this register before it moved to the database. */
  legacyKey?: string;
  /** Sample rows the old screen shipped with. They are never copied up. */
  samples?: readonly T[];
  /** Fixes types after loading (0/1 to boolean, text to number). */
  normalize?: (row: T) => T;
}

export interface ServerTable<T extends { id: string }> {
  rows: T[];
  setRows: (next: T[] | ((prev: T[]) => T[])) => void;
  hydrated: boolean;
  error: string | null;
  clearError: () => void;
  reload: () => void;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function readError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  const msg = (body as Record<string, unknown>).error;
  return typeof msg === 'string' && msg ? msg : fallback;
}

export function useServerTable<T extends { id: string }>(table: string, options: ServerTableOptions<T> = {}): ServerTable<T> {
  const { legacyKey, samples, normalize } = options;
  const [rows, setLocal] = useState<T[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rowsRef = useRef<T[]>([]);
  const optsRef = useRef({ legacyKey, samples, normalize });
  optsRef.current = { legacyKey, samples, normalize };

  const apply = useCallback((next: T[]) => { rowsRef.current = next; setLocal(next); }, []);

  const saveRow = useCallback(async (row: T): Promise<string | null> => {
    const text = JSON.stringify(row);
    if (text.length > MAX_RECORD_CHARS) return 'This record is too large to save. Attach photos or files under 1 MB.';
    try {
      const res = await apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) });
      if (!res.ok) return readError(res, 'The record could not be saved.');
      // The bridge answers 200 with { success: false, saved: 0 } when nothing was written.
      const body = await res.json().catch(() => ({} as Record<string, unknown>)) as { success?: boolean; saved?: number; rejected?: unknown[]; error?: string };
      const refused = body.success === false || body.saved === 0 || (Array.isArray(body.rejected) && body.rejected.length > 0);
      if (refused) return typeof body.error === 'string' && body.error ? body.error : 'The record could not be saved.';
      return null;
    } catch {
      return 'The data service could not be reached. The record was not saved.';
    }
  }, [table]);

  const deleteRow = useCallback(async (id: string): Promise<string | null> => {
    try {
      const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      return res.ok ? null : readError(res, 'The record could not be deleted.');
    } catch {
      return 'The data service could not be reached. Nothing was deleted.';
    }
  }, [table]);

  /** Copies this browser's old localStorage rows up, once, skipping untouched samples. */
  const moveLegacy = useCallback(async (): Promise<T[]> => {
    const { legacyKey: key, samples: seed } = optsRef.current;
    if (!key || typeof window === 'undefined') return [];
    const flag = key + '__moved_to_db';
    let local: T[] = [];
    try {
      if (localStorage.getItem(flag)) return [];
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(parsed)) local = parsed.filter((r): r is T => !!r && typeof r === 'object' && typeof (r as T).id === 'string');
    } catch { return []; }
    const sampleById = new Map((seed || []).map(s => [s.id, s]));
    const own = local.filter(r => !sampleById.has(r.id) || !same(sampleById.get(r.id), r));
    const moved: T[] = [];
    for (const row of own) {
      if (!(await saveRow(row))) moved.push(row);
    }
    if (moved.length === own.length) { try { localStorage.setItem(flag, new Date().toISOString()); } catch { /* private mode */ } }
    return moved;
  }, [saveRow]);

  const load = useCallback(async (attempt = 0): Promise<void> => {
    try {
      const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}`);
      if (res.status === 401 && attempt < 3) { setTimeout(() => { void load(attempt + 1); }, 1500); return; }
      if (!res.ok) { setError(await readError(res, 'This register could not be loaded.')); setHydrated(true); return; }
      const data: unknown = await res.json();
      const fix = optsRef.current.normalize;
      let list = Array.isArray(data) ? decodeRows<T>(data as Record<string, unknown>[]) : [];
      if (fix) list = list.map(fix);
      if (!list.length) {
        const moved = await moveLegacy();
        if (moved.length) list = fix ? moved.map(fix) : moved;
      }
      apply(list);
    } catch {
      setError('The data service could not be reached.');
    }
    setHydrated(true);
  }, [table, apply, moveLegacy]);

  useEffect(() => { void load(); }, [load]);

  const setRows = useCallback((next: T[] | ((prev: T[]) => T[])) => {
    const prev = rowsRef.current;
    const result = typeof next === 'function' ? (next as (p: T[]) => T[])(prev) : next;
    apply(result);
    const before = new Map(prev.map(r => [r.id, r]));
    const ids = new Set(result.map(r => r.id));
    const changed = result.filter(r => !before.has(r.id) || !same(before.get(r.id), r));
    const removed = prev.filter(r => !ids.has(r.id));
    if (!changed.length && !removed.length) return;
    void (async () => {
      let problem: string | null = null;
      for (const row of changed) problem = (await saveRow(row)) || problem;
      for (const row of removed) problem = (await deleteRow(row.id)) || problem;
      if (problem) { setError(problem); await load(); }
    })();
  }, [apply, saveRow, deleteRow, load]);

  return { rows, setRows, hydrated, error, clearError: () => setError(null), reload: () => { void load(); } };
}

/** A visible line when a save, delete or load was refused. */
export function ServerTableNotice({ errors, onClose }: { errors: (string | null)[]; onClose: () => void }) {
  const list = Array.from(new Set(errors.filter((e): e is string => !!e)));
  if (!list.length) return null;
  return (
    <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: '#FBEDEB', border: '1px solid #E7C3BE', color: '#8E2A22', fontSize: 13, lineHeight: 1.5 }}>
      <div style={{ flex: 1 }}>{list.map(e => <div key={e}>{e}</div>)}</div>
      <button type="button" onClick={onClose} style={{ border: 0, background: 'transparent', color: '#8E2A22', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Dismiss</button>
    </div>
  );
}
