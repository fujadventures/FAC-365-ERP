'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useERP } from '@/context/ERPContext';
import type { SaveResult, Tone } from '@/components/proto-v2/types';
import { keepNames } from '@/i18n/sentence-case';
import { apiJson } from '@/lib/api-client';
import { isMe, text, type OfficeKind, type OfficeRow, type Slot } from '@/lib/office-rules';
import { dayText, operationId, stampText, todayIso } from '../../projects/shared';

/* The one snapshot behind the Administration pages, and the one way to change it. */

export interface OfficePerson { username: string; name: string; role: string; dept: string }
export interface OfficeFile { id: string; recordId: string; name: string; size: number; by: string; at: string }
interface Snapshot {
  me: OfficePerson; today: string; office: boolean; head: boolean; records: Record<OfficeKind, OfficeRow[]>; reads: { recordId: string; username: string; at: string }[]; files: OfficeFile[];
  people: OfficePerson[]; away: { username: string; name: string; until: string; cover: string }[]; series: { series: string; last: number }[]; auto: OfficeRow[]; slots: Slot[];
  signer: { name: string; username: string; signature: boolean; stamp: boolean } | null;
  /** Published documents this person may read. */
  library: { id: string; name: string; folder: string; version: number; day: string; file: boolean }[];
}
const NONE = { directive: [], paper: [], committee: [], room: [], booking: [], visit: [], trip: [], gift: [], contract: [], contact: [], disposal: [], rule: [], search: [], template: [], auto: [] } as Record<OfficeKind, OfficeRow[]>;
// A title, not a common word: it keeps its capitals from the first picture on.
keepNames(['General Manager']);
const EMPTY: Snapshot = { me: { username: '', name: '', role: '', dept: '' }, today: todayIso(), office: false, head: false, records: NONE, reads: [], files: [], people: [], away: [], series: [], auto: [], slots: [], signer: null, library: [] };

function useSnapshot() {
  const { currentUser } = useERP();
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/office');
      if (mine !== turn.current) return;
      keepNames([...(next.people ?? []).map(p => p.name), ...(next.records?.contact ?? []).flatMap(c => [text(c.org), text(c.name)])]);
      setData({ ...EMPTY, ...next, records: { ...NONE, ...next.records } });
      setError('');
    } catch (cause) { if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.'); } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void reload();
    const again = () => { if (!document.hidden) void reload(); };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [reload]);

  return useMemo(() => {
    const twice = (p: OfficePerson) => data.people.filter(o => o.name === p.name).length > 1;
    const labelOf = (p: OfficePerson) => (twice(p) ? `${p.name} (${p.username})` : p.name);
    const find = (who: unknown) => data.people.find(p => isMe(p, who));
    return {
      ...data, loading, error, reload, me: data.me.username ? data.me : { username: text(currentUser?.username), name: text(currentUser?.name), role: text(currentUser?.role), dept: text(currentUser?.dept) },
      nameOf: (who: unknown) => find(who)?.name || text(who) || '—',
      deptOf: (who: unknown) => find(who)?.dept || '',
      /** Names for a list, and the account behind a chosen name. */
      names: data.people.map(labelOf).sort((a, b) => a.localeCompare(b)),
      labelOf: (who: unknown) => { const p = find(who); return p ? labelOf(p) : text(who); },
      userOf: (label: unknown) => data.people.find(p => labelOf(p) === text(label))?.username || text(label),
      /** How a letter or a meeting names a person: the name, or the account when two people share it. */
      handleOf: (label: unknown) => { const p = data.people.find(x => labelOf(x) === text(label)); return p ? (twice(p) ? p.username : p.name) : text(label); },
      act: async (action: string, body: Record<string, unknown>, message?: string): Promise<SaveResult & { id?: string; code?: string }> => {
        try {
          const answer = await apiJson<{ id?: string; code?: string }>('/api/office', { method: 'POST', body: JSON.stringify({ operationId: operationId(), action, ...body }) });
          await reload();
          return { message: message ?? 'Saved', id: answer.id, code: answer.code };
        } catch (cause) { return { error: cause instanceof Error ? cause.message : 'This could not be saved. Please try again.' }; }
      },
      filesOf: (id: string) => data.files.filter(f => f.recordId === id),
    };
  }, [data, loading, error, reload, currentUser]);
}
export type Office = ReturnType<typeof useSnapshot>;
const OfficeContext = createContext<Office | null>(null);
export function OfficeProvider({ children }: { children: ReactNode }) { return <OfficeContext.Provider value={useSnapshot()}>{children}</OfficeContext.Provider>; }
export function useOffice(): Office {
  const office = useContext(OfficeContext);
  if (!office) throw new Error('useOffice needs OfficeProvider');
  return office;
}

/* ── Small words and figures the pages share ───────────────────────────── */

export const initials = (name: unknown) => text(name).split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '—';
export const short = (iso: unknown) => (text(iso) ? dayText(text(iso)) : '—');
export const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const percent = (part: number, all: number) => (all ? Math.round((part / all) * 100) : null);
/** How many fall in each of the last six months. */
export function sixMonths(days: unknown[], today: string): number[] {
  const at = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1));
  const keys = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - 5 + i, 1)).toISOString().slice(0, 7));
  return keys.map(key => days.filter(d => text(d).startsWith(key)).length);
}
export const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
/** The Monday of a week. */
export const monday = (iso: string) => shift(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7));
export const weekday = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
interface Step { at: string; by: string; what: string; note: string }
export const stepsOf = (row: OfficeRow) => (Array.isArray(row.history) ? row.history as Step[] : []);
export const historyOf = (row: OfficeRow) => stepsOf(row).map(h => ({ title: `${h.what} · ${h.by}`, meta: [h.note, stampText(h.at)].filter(Boolean).join(' · ') }));
export const documentsOf = (office: Office, id: string) => office.filesOf(id).map(f => ({ name: f.name, meta: `${f.by} · ${short(f.at)}`, href: `/api/office?file=${encodeURIComponent(f.id)}` }));
export const dueTone = (due: unknown, today: string): Tone => (!text(due) ? 'nu' : text(due) < today ? 'cr' : text(due) <= shift(today, 2) ? 'at' : 'ok');
export function dueText(due: unknown, today: string): string {
  if (!text(due)) return 'No date';
  const n = Math.round((Date.parse(text(due).slice(0, 10)) - Date.parse(today)) / 86400000);
  return n < 0 ? `${count(-n, 'day')} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`;
}
