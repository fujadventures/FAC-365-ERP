'use client';

/**
 * Server-backed dataset for the screens that still own their data in
 * component state (Finance, LPO). Mirrors the HR/Events convention:
 * hydrate from `/api/data` on mount, mirror to localStorage on every change,
 * and push the changed rows back so the Admin Panel and other browsers see them.
 *
 * Removes are tombstoned (`isDeleted = 1`) because `/api/data` DELETE is
 * restricted to Manager/Super Admin, and a hard-deleted row would otherwise
 * come back on the next load.
 */

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

export interface DatasetCodec<T> {
  /** Client record -> server row (headline columns, plus `data` when needed). */
  toRow: (row: T) => Record<string, unknown>;
  /** Server row -> client record. */
  fromRow: (raw: Record<string, unknown>) => T;
  idOf: (row: T) => string;
  /**
   * Tables shared with other datasets (finance_budgets also holds the legacy
   * cross-module budget rows) need to say which server rows this store owns.
   */
  owns?: (raw: Record<string, unknown>) => boolean;
}

type PartialCodec<T> = Partial<DatasetCodec<T>>;

const idOfRow = <T,>(row: T, codec?: PartialCodec<T>): string => {
  if (codec?.idOf) return codec.idOf(row);
  const id = (row as { id?: unknown })?.id;
  return id === undefined || id === null ? '' : String(id);
};

/** Default read: unpack the `data` JSON blob, letting real columns win. */
function defaultFromRow<T>(raw: Record<string, unknown>): T {
  const cols: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'data' || v === null || v === undefined) continue;
    cols[k] = typeof v === 'string' && /^[{[]/.test(v) ? safeParse(v) ?? v : v;
  }
  const blob = typeof raw.data === 'string' ? safeParse<Record<string, unknown>>(raw.data) : null;
  return { ...(blob || {}), ...cols } as T;
}

function safeParse<T>(text: string): T | null {
  try { return JSON.parse(text) as T; } catch { return null; }
}

const readLocal = <T,>(lsKey: string, initial: T[]): T[] => {
  if (typeof window === 'undefined') return initial;
  try {
    const saved = localStorage.getItem(lsKey);
    return saved ? (JSON.parse(saved) as T[]) : initial;
  } catch { return initial; }
};

export function useServerDataset<T>(
  table: string,
  lsKey: string,
  initial: T[],
  codec?: PartialCodec<T>,
) {
  const [rows, setRows] = useState<T[]>(() => readLocal(lsKey, initial));
  const [hydrated, setHydrated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const codecRef = useRef(codec);
  codecRef.current = codec;
  // Rows the server already has, so an unchanged list costs zero requests.
  const knownRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const fromRow = (raw: Record<string, unknown>) =>
      codecRef.current?.fromRow ? codecRef.current.fromRow(raw) : defaultFromRow<T>(raw);

    const load = (attempt = 0): void => {
      apiFetch(`/api/data?table=${encodeURIComponent(table)}`)
        .then(r => {
          if (r.status === 401 && attempt < 3) { setTimeout(() => load(attempt + 1), 1500); return null; }
          return r.ok ? r.json() : null;
        })
        .then((d: unknown) => {
          if (cancelled) return;
          if (Array.isArray(d)) {
            const owns = codecRef.current?.owns ?? (() => true);
            const mine = (d as Record<string, unknown>[]).filter(owns);
            const remote = mine.filter(raw => !raw.isDeleted).map(fromRow);
            const remoteIds = new Set(remote.map(r => idOfRow(r, codecRef.current)));
            const removed = new Set(
              mine.filter(raw => raw.isDeleted).map(raw => String(raw.id)),
            );
            setRows(prev => {
              const kept = prev.filter(p =>
                !remoteIds.has(idOfRow(p, codecRef.current)) && !removed.has(idOfRow(p, codecRef.current)));
              // Only server-confirmed rows count as known: anything this browser
              // has locally still has to be pushed up, first run included.
              knownRef.current = new Map(remote.map(r => [idOfRow(r, codecRef.current), JSON.stringify(r)]));
              return kept.length ? [...remote, ...kept] : remote;
            });
          }
          setHydrated(true);
        })
        .catch(() => { if (!cancelled) setHydrated(true); });
    };
    load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, lsKey]);

  useEffect(() => {
    try { localStorage.setItem(lsKey, JSON.stringify(rows)); } catch { /* quota / SSR */ }
    if (!hydrated) return;

    const toRow = (row: T) => codecRef.current?.toRow
      ? codecRef.current.toRow(row)
      : (row as unknown as Record<string, unknown>);

    const next = new Map<string, string>();
    const changed: Record<string, unknown>[] = [];
    for (const row of rows) {
      const id = idOfRow(row, codecRef.current);
      if (!id) continue;
      const sig = JSON.stringify(row);
      next.set(id, sig);
      if (knownRef.current.get(id) !== sig) changed.push(toRow(row));
    }
    for (const [id, sig] of knownRef.current) {
      if (next.has(id)) continue;
      // Gone from this browser's list: tombstone the server copy.
      const prev = safeParse<Record<string, unknown>>(sig);
      if (prev) changed.push({ ...toRow(prev as unknown as T), isDeleted: 1 });
    }
    const previous = knownRef.current;
    knownRef.current = next;
    if (!changed.length) return;

    apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({ table, data: changed }),
    })
      .then(r => (r.ok ? null : r.text().then(text => `${r.status}: ${text.slice(0, 160)}`)))
      .then(rejection => {
        if (!rejection) { setSyncError(null); return; }
        /* A refused write must stay unsent. Marking it as known would make the
           screen look saved while the server quietly kept the old row. */
        for (const [id, sig] of previous) if (next.get(id) !== sig) next.set(id, sig);
        setSyncError(rejection);
      })
      .catch(() => {
        for (const [id, sig] of previous) if (next.get(id) !== sig) next.set(id, sig);
        setSyncError('Could not reach the data service - the change is still queued locally.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, hydrated, table]);

  const acceptServerRow = (row: T) => {
    const id = idOfRow(row, codecRef.current);
    knownRef.current.set(id, JSON.stringify(row));
    setRows(current => current.some(item => idOfRow(item, codecRef.current) === id)
      ? current.map(item => idOfRow(item, codecRef.current) === id ? row : item)
      : [row, ...current]);
  };

  return { rows, setRows, hydrated, acceptServerRow, syncError };
}
