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
  /**
   * For a table whose saves the server checks row by row (letters). The screen takes the server's version of
   * every saved or refused row, and `live` keeps the list fresh; switch it off while somebody types, because
   * new rows redraw the page.
   */
  checked?: { live: boolean },
) {
  const [rows, setRows] = useState<T[]>(() => readLocal(lsKey, initial));
  const [hydrated, setHydrated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const codecRef = useRef(codec);
  codecRef.current = codec;
  // Rows the server already has, so an unchanged list costs zero requests.
  const knownRef = useRef<Map<string, string>>(new Map());
  const isChecked = !!checked;
  const live = !!checked?.live;
  const sendingRef = useRef(0);
  const stampRef = useRef<unknown>(undefined);
  const pausedRef = useRef(false);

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
              // In a checked table a row with a save count came from the server: when it is no longer there, it was removed or closed to this reader.
              const kept = prev.filter(p =>
                !remoteIds.has(idOfRow(p, codecRef.current)) && !removed.has(idOfRow(p, codecRef.current))
                && !(isChecked && (p as { rev?: number }).rev));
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

    if (isChecked) {
      const fromRow = (raw: Record<string, unknown>) => codecRef.current?.fromRow ? codecRef.current.fromRow(raw) : defaultFromRow<T>(raw);
      sendingRef.current += 1;
      const sent = new Map(next);
      apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: changed }) })
        .then(async r => {
          const answer = await r.json().catch(() => null) as { savedRows?: Record<string, unknown>[]; rejected?: { id: unknown; reason: string; row: Record<string, unknown> | null }[]; error?: string } | null;
          if (!answer?.savedRows) throw new Error(answer?.error || 'The change was not saved. Try again.');
          const answered = new Map<string, T | null>();
          for (const raw of answer.savedRows) answered.set(String(raw.id), fromRow(raw));
          const saved = new Set(answered.keys());
          for (const refused of answer.rejected ?? []) answered.set(String(refused.id), refused.row ? fromRow(refused.row) : null);
          setRows(current => {
            const list: T[] = [];
            const placed = new Set<string>();
            for (const row of current) {
              const id = idOfRow(row, codecRef.current);
              placed.add(id);
              if (!answered.has(id)) { list.push(row); continue; }
              const held = answered.get(id);
              if (held) knownRef.current.set(id, JSON.stringify(held)); else { knownRef.current.delete(id); continue; }
              // Changed again while the answer was on its way: keep the newer text on top of the server's count.
              const again = saved.has(id) && sent.get(id) !== JSON.stringify(row);
              list.push(again ? { ...row, rev: (held as { rev?: number }).rev } : held);
            }
            for (const [id, held] of answered) if (held && !placed.has(id)) { knownRef.current.set(id, JSON.stringify(held)); list.unshift(held); }
            return list;
          });
          setSyncError(answer.rejected?.[0]?.reason ?? null);
        })
        .catch((error: unknown) => {
          for (const [id, sig] of previous) if (next.get(id) !== sig) next.set(id, sig);
          for (const row of changed) if (!previous.has(String(row.id))) next.delete(String(row.id));
          setSyncError(error instanceof Error && error.message && !/fetch/i.test(error.message) ? error.message : 'Could not reach the server. The change is kept in this browser and is sent with your next change.');
        })
        .finally(() => { sendingRef.current -= 1; });
      return;
    }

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

  /* Checked tables: look for changes by others when the page opens, when the reader comes back to it, and every 30 seconds. */
  useEffect(() => {
    if (!isChecked || !hydrated) return;
    if (!live) { pausedRef.current = true; return; }
    let stopped = false;
    const look = async (always = false) => {
      if (document.hidden || sendingRef.current) return;
      try {
        const stamps = await apiFetch('/api/sync/stamp').then(r => (r?.ok ? r.json() : null)) as { perTable?: Record<string, number> } | null;
        const stamp = stamps?.perTable?.[table] ?? 0;
        // The page has just loaded its rows; only note where the count stands.
        if (stampRef.current === undefined && !always) { stampRef.current = stamp; return; }
        if (!always && stamp === stampRef.current) return;
        const raw = await apiFetch(`/api/data?table=${encodeURIComponent(table)}`).then(r => (r?.ok ? r.json() : null)) as Record<string, unknown>[] | null;
        if (stopped || sendingRef.current || !Array.isArray(raw)) return;
        stampRef.current = stamp;
        const remote = new Map(raw.map(row => { const item = codecRef.current?.fromRow ? codecRef.current.fromRow(row) : defaultFromRow<T>(row); return [idOfRow(item, codecRef.current), item] as const; }));
        const known = new Map(knownRef.current);
        setRows(current => {
          const unsent = (row: T) => known.get(idOfRow(row, codecRef.current)) !== JSON.stringify(row);
          const list = current.flatMap(row => {
            const id = idOfRow(row, codecRef.current);
            return unsent(row) ? [row] : remote.has(id) ? [remote.get(id)!] : [];
          });
          const here = new Set(list.map(row => idOfRow(row, codecRef.current)));
          const added = [...remote].filter(([id]) => !here.has(id)).map(([, row]) => row);
          const next = [...added, ...list];
          if (JSON.stringify(next) === JSON.stringify(current)) return current;
          knownRef.current = new Map([...remote].map(([id, row]) => [id, current.some(item => idOfRow(item, codecRef.current) === id && unsent(item)) ? known.get(id) ?? '' : JSON.stringify(row)]));
          return next;
        });
      } catch { /* the next look tries again */ }
    };
    void look(pausedRef.current);
    pausedRef.current = false;
    const onFocus = () => { void look(); };
    const timer = setInterval(onFocus, 30_000);
    window.addEventListener('focus', onFocus);
    return () => { stopped = true; clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [isChecked, live, hydrated, table]);

  const acceptServerRow = (row: T) => {
    const id = idOfRow(row, codecRef.current);
    knownRef.current.set(id, JSON.stringify(row));
    setRows(current => current.some(item => idOfRow(item, codecRef.current) === id)
      ? current.map(item => idOfRow(item, codecRef.current) === id ? row : item)
      : [row, ...current]);
  };

  return { rows, setRows, hydrated, acceptServerRow, syncError, clearSyncError: () => setSyncError(null) };
}
