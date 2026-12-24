'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { keepNames } from '@/i18n/sentence-case';
import { apiJson } from '@/lib/api-client';
import {
  ALL_SITES, HEAD, MAIN, num, ofOperator, papersDue, permitRef, permitStage, riskReasons, sameHolder, SETTINGS, violationsNow, type LineMoney, type Rec, type ServiceResult, type ServicesSettings,
} from '@/lib/services-rules';
import { labelsOf, text } from '../marketing/useMarketing';
import type { FormField } from '@/components/proto-v2/types';
import { suggest } from '../assets/parts';
import { dayText, post, sentence, stampText, todayIso, type Saved } from '../projects/shared';

/*
 * What every Services page shares: the one snapshot from /api/services/pages,
 * saving through /api/services/<area>, names, and the drawer's Documents,
 * History and Comments. Who holds which seat comes from the server, because the
 * manager may sit in another department.
 */

export const HOME = { label: 'Services', href: '/services' };

const LISTS = ['officers', 'budgetChanges', 'purchases', 'invoices', 'costs', 'files', 'comments', 'history', 'sites', 'permits', 'operators', 'guides', 'guideHours', 'inspections', 'violations', 'reviews', 'notices', 'rules',
  'requests', 'reminders', 'government', 'feedback', 'meter', 'mystery'] as const;
type Snapshot = Record<typeof LISTS[number], Rec[]> & {
  today: string; now: string; staff: boolean; seats: string[]; covering: { seat: string; who: string[] }[]; ownHead: boolean; names: Record<string, string>; lines: LineMoney[]; financeBudget: number;
  settings: ServicesSettings; webAddress: string; team: string[]; services: ServiceResult[];
};
const EMPTY = { today: todayIso(), now: new Date().toISOString(), staff: false, seats: [], covering: [], ownHead: true, names: {}, lines: [], financeBudget: 0, settings: SETTINGS, webAddress: '', team: [], services: [], ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/services/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
export type ServicesPageData = ReturnType<typeof useServices>;

export function useServices() {
  const { currentUser } = useERP();
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/services/pages');
      if (mine !== turn.current) return;
      keepNames([...(next.operators || []).map(row => text(row.name)), ...(next.permits || []).map(row => text(row.company)), ...(next.guides || []).map(row => text(row.name))]);
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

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
    const grace = data.settings.grace;
    const stage = (permit: Rec) => permitStage(permit, today, grace);
    const operatorOf = (row: Rec) => data.operators.find(operator => ofOperator(row, operator));
    // What was typed before is offered again, because the Destinations list may not hold every place yet.
    const siteNames = [...new Set([ALL_SITES, ...data.sites.map(site => text(site.name)), ...data.permits.flatMap(permit => Array.isArray(permit.sites) ? permit.sites.map(text) : [])])].filter(Boolean);
    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), now: Date.parse(data.now), loading, error, reload, staff: data.staff, head, isMe, person, me: text(currentUser?.name),
      save: (area: string, body: Rec, message?: string) => send('/api/services/' + area, body, message),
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
      people: [...new Set([...data.team, ...data.officers.map(user => text(user.name))])].filter(Boolean),
      grace, stage, operatorOf, siteNames, operators: labelsOf(data.operators, operator => text(operator.name)), guides: labelsOf(data.guides, guide => text(guide.name)),
      permits: labelsOf(data.permits, permit => `${permitRef(permit)} · ${text(permit.company)}`), permitOf: (id: unknown) => data.permits.find(permit => permit.id === id), invoiceOf: (id: unknown) => id ? data.invoices.find(invoice => invoice.id === id) : undefined,
      /** Why this holder should be visited first, from the records of the last year. */
      riskOf: (permit: Rec) => riskReasons({
        stage: stage(permit), inspections: data.inspections.filter(item => sameHolder(item, permit)), violations: data.violations.filter(item => sameHolder(item, permit)), papers: papersDue(operatorOf(permit) || {}, today).length,
      }, today),
      violationsOf: (row: Rec) => violationsNow(data.violations.filter(item => sameHolder(item, row)), today),
      siteField: (more: Partial<FormField> = {}): FormField => data.sites.length
        ? { name: 'sites', label: 'Sites', kind: 'select', options: siteNames, multiple: true, required: true, ...more } : { name: 'sites', label: 'Sites (put a comma between two)', required: true, render: suggest(siteNames), ...more },
      placeField: (more: Partial<FormField> = {}): FormField => ({ name: 'site', label: 'Site', required: true, render: suggest(siteNames.filter(name => name !== ALL_SITES)), ...more }),
      extras: <T,>(idOf: (row: T) => string = row => text((row as Rec).id)) => ({
        documents: (row: T) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
        history: (row: T) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: T) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: T, words: string) => send('/api/services/notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: T, files: string) => send('/api/services/notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser]);
}
