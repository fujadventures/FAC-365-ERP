'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import { FINANCE, HEAD, MAIN, num, SETTINGS, siteStage, SUPERVISOR, type DestinationSettings, type LineMoney, type Rec } from '@/lib/destination-rules';
import { labelsOf, text } from '../marketing/useMarketing';
import { dayText, post, sentence, stampText, todayIso, type Saved } from '../projects/shared';

/*
 * What every Destinations page shares: the one snapshot from
 * /api/destination/pages, saving through /api/destination/<area>, names, who
 * may decide, the drawer's Documents, History and Comments, and the map.
 */

export const HOME = { label: 'Destinations', href: '/destination' };

const LISTS = ['budgetChanges', 'decisions', 'files', 'comments', 'history', 'sites', 'warnings', 'counts', 'entries', 'ratings', 'water', 'rangers', 'shifts', 'scans', 'observations', 'overtime', 'reopens',
  'inspections', 'checklists', 'incidents', 'alertRules', 'fines', 'works', 'contractors', 'items', 'orders', 'costs', 'suppliers', 'reports', 'fieldTeams'] as const;
type Snapshot = Record<typeof LISTS[number], Rec[]> & { today: string; now: string; settings: DestinationSettings; names: Record<string, string>; ownHead: boolean; lines: LineMoney[]; financeBudget: number };
const EMPTY = { today: todayIso(), now: new Date().toISOString(), settings: SETTINGS, names: {}, ownHead: false, lines: [], financeBudget: 0, ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/destination/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
/** 14:05 in Dubai. */
export const clockText = (value: unknown) => { const at = new Date(text(value)); return Number.isNaN(at.getTime()) ? '—' : at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }); };
export const minutesText = (n: number) => n < 60 ? `${Math.round(n)} min` : `${Math.floor(n / 60)} h${Math.round(n % 60) ? ` ${Math.round(n % 60)} min` : ''}`;
/** Opens the phone app of this computer or mobile. */
export function callPhone(phone: unknown, who: string): Saved {
  const number = text(phone).replace(/[^\d+]/g, '');
  if (!number) return { error: `No phone number is saved for ${who}.` };
  const link = document.createElement('a');
  link.href = `tel:${number}`;
  link.click();
  return { message: `Calling ${who}: ${text(phone)}` };
}

export type DestinationPageData = ReturnType<typeof useDestination>;

/** `every`: load again after so many seconds, for a page that somebody watches. */
export function useDestination(every = 0) {
  const { currentUser, employees } = useERP();
  const covering = useCoveringFor(currentUser?.username);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/destination/pages');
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
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, every * 1000);
    return () => clearInterval(timer);
  }, [every, reload]);

  return useMemo(() => {
    const { today } = data;
    const me = [currentUser?.username, currentUser?.name].map(normalizeAccess).filter(Boolean);
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const seats = [...(currentUser ? [currentUser] : []), ...covering];
    const covered = covering.flatMap(user => [user.username, user.name]).map(normalizeAccess);
    type User = typeof seats[number];
    const inTeam = (user: User) => inDepartment(user, 'Destination', 'Destination Admin', 'Rangers');
    const role = (user: User, ...names: string[]) => names.includes(normalizeAccess(user.role));
    // The same seats as the server's DESTINATION_SEATS.
    const has: Record<string, (user: User) => boolean> = {
      [SUPERVISOR]: user => hasOrganizationAccess(user) || (inTeam(user) && role(user, 'supervisor', 'manager')),
      [HEAD]: user => hasOrganizationAccess(user) || (inDepartment(user, 'Destination', 'Destination Admin') && role(user, 'manager')),
      [FINANCE]: user => isSystemAdministrator(user) || (inDepartment(user, 'Finance', 'Accounting') && role(user, 'manager')),
      [MAIN]: user => hasOrganizationAccess(user),
    };
    const own = (seat: string) => !!currentUser && has[seat](currentUser);
    const supervisor = own(SUPERVISOR);
    const active = (employees || []).filter(e => normalizeAccess(e.status || 'active') === 'active' && e.name);
    const sorted = (list: string[]) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const people = sorted(active.map(e => e.name));
    const team = sorted([...active.filter(e => inDepartment(e, 'Destination', 'Destination Admin', 'Rangers')).map(e => e.name), text(currentUser?.name)]);
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';

    const send = async (path: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post(path, body, message);
      if (!result.error) await reload().catch(() => undefined);
      return result;
    };
    const sites = labelsOf(data.sites.map(site => ({ ...site, ref: site.destNo })), row => text(row.name));
    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), now: Date.parse(data.now), loading, error, reload, supervisor, head: own(HEAD), isMe, person, people, team, me: text(currentUser?.name),
      staff: !!currentUser && (hasOrganizationAccess(currentUser) || inTeam(currentUser)),
      save: (area: string, body: Rec, message?: string) => send('/api/destination/' + area, body, message),
      /** Without a Destinations manager the Main Manager signs in that place. */
      seatName: (seat: unknown) => seat === HEAD && !data.ownHead ? MAIN : text(seat),
      /** Whether this account may decide something waiting for `seat` and made by `owners`. The server checks again. */
      decides: (seat: string, ...owners: unknown[]) => seats.some(user => has[seat]?.(user)) && (isSystemAdministrator(currentUser) || !owners.some(who => who && (isMe(who) || covered.includes(normalizeAccess(who))))),
      mayChange: (row: Rec, ...others: unknown[]) => supervisor || [row.createdBy, ...others].some(isMe),
      sites, siteOf: (id: unknown) => data.sites.find(site => site.id === id), siteName: (row: Rec) => sites.label(row.destId) || text(row.destName) || 'All sites',
      stageOf: (id: unknown) => siteStage(id, data.warnings, today),
      filesOf: (id: unknown) => data.files.filter(file => file.recordId === id),
      extras: (idOf: (row: Rec) => string = row => text(row.id)) => ({
        documents: (row: Rec) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
        history: (row: Rec) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: Rec) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: Rec, words: string) => send('/api/destination/notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: Rec, files: string) => send('/api/destination/notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser, employees, covering]);
}

/* ── Map ───────────────────────────────────────────────────────────────── */

export interface MapPoint { id: string; site?: Rec; label: string; note: string; tone: Tone; open: () => void }
const INK: Partial<Record<Tone, string>> = { ok: 'var(--moss)', at: 'var(--sun)', cr: 'var(--crit)', in: 'var(--ocean)', nu: 'var(--mute)' };

/**
 * The places drawn from their own coordinates, to scale with each other. No
 * outside map is loaded, so nothing about the sites leaves the ERP; a link
 * opens the real map when somebody asks for it.
 */
export function PlaceMap({ points, help = 'Add latitude and longitude with Edit on the Sites page.' }: { points: MapPoint[]; help?: string }) {
  const placed = points.filter(point => num(point.site?.latitude) && num(point.site?.longitude));
  const missing = [...new Set(points.filter(point => !placed.includes(point)).map(point => text(point.site?.name) || point.label))];
  if (!points.length) return <div className="empty"><b>No records match</b><p>Change the search or the filters.</p></div>;
  const groups = new Map<string, MapPoint[]>();
  for (const point of placed) groups.set(text(point.site?.id), [...(groups.get(text(point.site?.id)) || []), point]);
  const lats = placed.map(point => num(point.site?.latitude));
  const lngs = placed.map(point => num(point.site?.longitude));
  const at = (n: number, all: number[]) => { const [low, high] = [Math.min(...all), Math.max(...all)]; return high - low < 1e-6 ? 0.5 : (n - low) / (high - low); };
  return (
    <div>
      {placed.length ? (
        <div role="group" aria-label="Map of the sites" style={{ position: 'relative', height: 460, border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', background: 'repeating-linear-gradient(0deg, transparent 0 57px, var(--line) 57px 58px), repeating-linear-gradient(90deg, transparent 0 95px, var(--line) 95px 96px)' }}>
          {[...groups].map(([id, list]) => {
            const x = 6 + at(num(list[0].site?.longitude), lngs) * 88;
            const y = 90 - at(num(list[0].site?.latitude), lats) * 80;
            return (
              <div key={id} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: `translate(${x > 60 ? '-100%' : '0'}, -14px)`, display: 'grid', gap: 4, justifyItems: x > 60 ? 'end' : 'start', width: 'max-content', maxWidth: '40%' }}>
                {list.slice(0, 5).map(point => (
                  <button key={point.id} type="button" onClick={point.open} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 28, padding: '3px 10px', border: '1px solid var(--line)', borderRadius: 14, background: '#fff', color: 'var(--ink)', font: 'inherit', fontSize: 12, cursor: 'pointer', textAlign: 'start' }}>
                    <i aria-hidden="true" style={{ flex: 'none', width: 11, height: 11, borderRadius: 6, background: INK[point.tone] || 'var(--mute)' }} /><span><b data-no-translate>{point.label}</b> · {point.note}</span>
                  </button>
                ))}
                {list.length > 5 ? <small style={{ fontSize: 12, background: '#fff', padding: '1px 8px', borderRadius: 8 }}>{list.length - 5} more here, in the table</small> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <p className="fnote">{placed.length ? 'North is up. Places are drawn from the coordinates saved on each site.' : 'No site here has coordinates yet.'}{missing.length ? ` Not on the map: ${missing.join(', ')}. ${help}` : ''}</p>
    </div>
  );
}
/** A site on Google Maps, opened only when somebody asks. */
export function openMap(site?: Rec): Saved {
  if (!num(site?.latitude) || !num(site?.longitude)) return { error: 'This site has no coordinates yet. Add them with Edit.' };
  window.open(`https://www.google.com/maps?q=${num(site?.latitude)},${num(site?.longitude)}`, '_blank', 'noopener,noreferrer');
  return { message: 'Map opened in a new tab' };
}
