'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { keepNames } from '@/i18n/sentence-case';
import { apiJson } from '@/lib/api-client';
import { ORG_SETTINGS, type OrgSettings, type Rec } from '@/lib/org-rules';
import type { RowAction } from '@/components/proto-v2/types';
import { labelsOf, text } from '../marketing/useMarketing';
import { dayText, operationId, sentence, stampText, todayIso, type Saved, type Values } from '../projects/shared';

/*
 * What every Organization page shares: its own snapshot from /api/org/pages,
 * saving through /api/org/<area>, names, and the drawer's Documents, History
 * and Comments. Who decides what comes from the server.
 */

export const HOME = { label: 'Organization', href: '/' };
export type OrgPageName = 'approvals' | 'delegations' | 'catalogue' | 'requests' | 'budget' | 'departments' | 'reports';
interface Snapshot extends Rec {
  today: string; now: string; org: boolean; hr: boolean; manager: boolean; finance: boolean; dept: string; settings: OrgSettings;
  names: Record<string, string>; people: Rec[]; departments: string[]; files: Rec[]; comments: Rec[]; history: Rec[];
}
const EMPTY: Snapshot = { today: todayIso(), now: new Date().toISOString(), org: false, hr: false, manager: false, finance: false, dept: '', settings: ORG_SETTINGS, names: {}, people: [], departments: [], files: [], comments: [], history: [] };
export const listOf = (value: unknown): Rec[] => Array.isArray(value) ? value as Rec[] : [];
export const fileHref = (id: unknown) => `/api/org/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => Number(size) >= 1048576 ? `${(Number(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(Number(size) / 1024))} KB`;

/** One change on any module's route. A refusal comes back as `error`. */
async function call(url: string, method: string, body: Rec, message?: string): Promise<Saved> {
  try {
    const data = await apiJson<Rec>(url, { method, ...(method === 'DELETE' ? {} : { body: JSON.stringify({ operationId: operationId(), ...body }) }) });
    return { message, data };
  } catch (cause) { return { error: cause instanceof Error ? cause.message : 'This could not be saved. Please try again.' }; }
}

export function useOrganization(page: OrgPageName) {
  const { currentUser } = useERP();
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/org/pages?page=' + page);
      if (mine !== turn.current) return;
      keepNames([...Object.values(next.names || {}), ...(next.departments || [])]);
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, [page]);
  useEffect(() => { void reload(); }, [reload]);

  return useMemo(() => {
    const me = [currentUser?.username, currentUser?.name].map(normalizeAccess).filter(Boolean);
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const person = (who: unknown) => data.names[text(who)] || Object.entries(data.names).find(([user]) => normalizeAccess(user) === normalizeAccess(who))?.[1] || text(who) || '—';
    const send = async (url: string, method: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await call(url, method, body, message);
      if (!result.error) await reload().catch(() => undefined);
      return result.error ? result : { ...result, message: text(result.data?.message) || message };
    };
    return {
      data, today: data.today, year: data.today.slice(0, 4), month: data.today.slice(0, 7), settings: data.settings, org: data.org, manager: data.manager, admin: isSystemAdministrator(currentUser), loading, error, reload, isMe, person,
      username: text(currentUser?.username), send, save: (area: string, body: Rec, message?: string) => send('/api/org/' + area, 'POST', body, message),
      people: labelsOf(data.people, user => text(user.name)), accountOf: (who: unknown) => data.people.find(user => normalizeAccess(user.id) === normalizeAccess(who)),
      /** The approval step a record of this page waits for, and whether it is this account's turn. */
      waitsFor: (id: unknown) => { const step = listOf(data.waiting).find(item => item.id === id); return step && { step: text(step.step), holders: (step.holders as string[]).map(person).join(', '), mine: (step.holders as string[]).some(isMe), since: text(step.since) }; },
      extras: <T,>(area: string | ((row: T) => string), idOf: (row: T) => string = row => text((row as Rec).id)) => {
        const areaOf = (row: T) => typeof area === 'string' ? area : area(row);
        return {
          documents: (row: T) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${person(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
          history: (row: T) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
          comments: (row: T) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.name) || person(item.by), when: stampText(item.date), text: text(item.text) })),
          onComment: (row: T, words: string) => send('/api/org/notes', 'POST', { action: 'comment', area: areaOf(row), id: idOf(row), text: words }, 'Comment posted'),
          onAttach: (row: T, files: string) => send('/api/org/notes', 'POST', { action: 'attach', area: areaOf(row), id: idOf(row), files }, 'Document added'),
        };
      },
    };
  }, [data, loading, error, reload, currentUser]);
}

/** Approve, Return and Reject for the records of a page, shown to the person whose turn it is. */
export function decisionActions<T>(mine: (row: T) => boolean, decide: (row: T, action: string, reason: string) => Promise<Saved>): RowAction<T>[] {
  const no = (label: string, action: string, tone?: 'danger'): RowAction<T> => ({
    label, tone, show: mine, ask: { title: label, submit: label, fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (row: T, v: Values = {}) => decide(row, action, v.reason),
  });
  return [
    { label: 'Approve', tone: 'primary', show: mine, ask: { title: 'Approve', submit: 'Approve', fields: [{ name: 'reason', label: 'Note', kind: 'textarea' }] }, run: (row, v = {}) => decide(row, 'approve', v.reason || '') },
    no('Return', 'return'), no('Reject', 'reject', 'danger'),
  ];
}
/** Only the lines that say something. */
export const facts = (list: [string, unknown][]) => list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
