'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import { checkOn, HEAD, listOf, MAIN, num, routeStage, type LineMoney, type Rec } from '@/lib/exploration-rules';
import { labelsOf, text } from '../marketing/useMarketing';
import { dayText, post, sentence, stampText, todayIso, type Saved } from '../projects/shared';

/*
 * What every Exploration page shares: the one snapshot from
 * /api/exploration/pages, saving through /api/exploration/<area>, names, and the
 * drawer's Documents, History and Comments. Who holds which seat comes from the
 * server, because the manager may sit in another department.
 */

export const HOME = { label: 'Exploration', href: '/exploration' };

const LISTS = ['officers', 'missions', 'equipment', 'budgetChanges', 'costs', 'decisions', 'files', 'comments', 'history', 'teams', 'checkins', 'reroutes', 'sites', 'surveys', 'checks', 'warnings', 'finds', 'findChecks', 'protections',
  'reports', 'incidents', 'fines', 'members', 'kit', 'kitChecks', 'schedules', 'employees', 'courses', 'training'] as const;
type Snapshot = Record<typeof LISTS[number], Rec[]> & {
  today: string; now: string; staff: boolean; places: boolean; seats: string[]; covering: { seat: string; who: string[] }[]; ownHead: boolean; names: Record<string, string>; lines: LineMoney[]; financeBudget: number; closedThere: string[];
};
const EMPTY = { today: todayIso(), now: new Date().toISOString(), staff: false, places: false, seats: [], covering: [], ownHead: true, names: {}, lines: [], financeBudget: 0, closedThere: [], ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/exploration/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
export const isPhoto = (file: Rec) => /\.(jpe?g|png)$/i.test(text(file.name));
export const isMedia = (file: Rec) => /\.(jpe?g|png|mp4)$/i.test(text(file.name));
/** Names for a list where several may be chosen; the answers travel as "a, b", so a name holds no comma. */
export const choices = (rows: Rec[], nameOf: (row: Rec) => string) => {
  const names = labelsOf(rows, row => nameOf(row).replace(/\s*,\s*/g, ' '));
  return { ...names, ids: (value: unknown) => text(value).split(',').map(item => names.id(item)).filter(Boolean).join(', '), labels: (ids: unknown) => (Array.isArray(ids) ? listOf(ids) : [text(ids)]).map(names.label).filter(Boolean).join(', ') };
};

export type ExplorationPageData = ReturnType<typeof useExploration>;

/** `every`: seconds between automatic reloads, for the page that watches teams in the field. */
export function useExploration(every = 0) {
  const { currentUser } = useERP();
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/exploration/pages');
      if (mine !== turn.current) return;
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!every) return;
    const timer = setInterval(() => { void reload(); }, every * 1000);
    return () => clearInterval(timer);
  }, [every, reload]);

  return useMemo(() => {
    const { today } = data;
    const me = [currentUser?.username, currentUser?.name].map(normalizeAccess).filter(Boolean);
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const admin = isSystemAdministrator(currentUser);
    const head = data.seats.includes(HEAD);
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';

    const send = async (path: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post(path, body, message);
      if (!result.error) await reload().catch(() => undefined);
      // The server's own sentence says more than the page's: who is next, how long the track is.
      return result.error ? result : { ...result, message: text(result.data?.message) || message };
    };
    const siteOf = (id: unknown) => data.sites.find(site => site.id === id);
    const memberOf = (id: unknown) => data.members.find(member => member.id === id);
    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), now: Date.parse(data.now), loading, error, reload, staff: data.staff, places: data.places, head, isMe, person, me: text(currentUser?.name),
      save: (area: string, body: Rec, message?: string) => send('/api/exploration/' + area, body, message),
      saveAt: send,
      /** Without a manager of its own the Main Manager signs in that place. */
      seatName: (seat: unknown) => seat === HEAD && !data.ownHead ? MAIN : text(seat),
      /** Whether this account may decide something waiting for `seat` and made by `owners`. The server checks again. */
      decides: (seat: string, ...owners: unknown[]) => {
        if (admin) return data.seats.includes(seat);
        if (owners.some(who => who && isMe(who))) return false;
        if (data.seats.includes(seat)) return true;
        const cover = data.covering.find(item => item.seat === seat);
        return !!cover && !owners.some(who => who && cover.who.map(normalizeAccess).includes(normalizeAccess(who)));
      },
      mayChange: (row: Rec, ...others: unknown[]) => head || [row.createdBy, ...others].some(who => who && isMe(who)),
      /** People to give a task to: the team first, then everybody with an account. */
      people: [...new Set([...data.members.filter(member => member.active !== false).map(member => text(member.name)), ...data.officers.map(user => text(user.name))])].filter(Boolean),
      siteOf, memberOf, missionOf: (id: unknown) => data.missions.find(mission => mission.id === id),
      sites: choices(data.sites, site => text(site.name)), members: choices(data.members, member => text(member.name)), missions: choices(data.missions, mission => `${text(mission.id)} · ${text(mission.title)}`), kit: choices(data.kit, item => `${text(item.name)} · ${text(item.id)}`),
      /** A route as a point of the map. */
      spot: (id: unknown): Rec | undefined => { const site = siteOf(id); return site && { id: site.id, name: site.name, latitude: site.gpsLat, longitude: site.gpsLng }; },
      checkToday: (id: unknown) => checkOn(data.checks, id, today),
      openToday: (site: Rec) => routeStage(site, data.warnings, checkOn(data.checks, site.id, today), today, data.closedThere.includes(text(site.destId))),
      filesOf: (id: unknown) => data.files.filter(file => file.recordId === id),
      extras: <T,>(idOf: (row: T) => string = row => text((row as Rec).id)) => ({
        documents: (row: T) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
        history: (row: T) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: T) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: T, words: string) => send('/api/exploration/notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: T, files: string) => send('/api/exploration/notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser]);
}
