'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import type { StrategyRows } from '@/lib/strategy-server';
import { FINANCE, GM, goalLive, listOf, measure, num, OWNER, STRATEGY, text, updateRows, WAITING, type Rec } from '@/lib/strategy-rules';
import { labelsOf } from '../marketing/useMarketing';
import { dayText, post, sentence, stampText, todayIso, type Saved, type Values } from '../projects/shared';

/*
 * What every Strategy page shares: the one snapshot from /api/strategy/pages,
 * the figures worked out from it, saving through /api/strategy/<area>, and the
 * drawer's Documents, History and Comments. Who holds which seat comes from the
 * server.
 */

export const HOME = { label: 'Strategy', href: '/strategy' };

type Snapshot = StrategyRows & {
  today: string; now: string; staff: boolean; seats: string[]; covering: { seat: string; who: string[] }[]; names: Record<string, string>; goalNames: Record<string, string>; vision: Rec; oldRows: Record<string, Rec[]>; departments: string[];
  officers: Rec[]; decisions: Rec[]; files: Rec[]; changes: Rec[]; comments: Rec[]; history: Rec[]; schedules: Rec[]; old: Rec[]; projects: Rec[];
};
const LISTS = ['goals', 'initiatives', 'kpis', 'readings', 'updates', 'reminders', 'targets', 'risks', 'actions', 'criteria', 'evidence', 'assessments', 'processes', 'reviews', 'departments', 'officers', 'decisions', 'files', 'changes', 'comments', 'history', 'schedules', 'old', 'projects'];
const EMPTY = { today: todayIso(), now: new Date().toISOString(), staff: false, seats: [], covering: [], names: {}, goalNames: {}, vision: {}, oldRows: {}, auto: {}, ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/strategy/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
/** The filled lines of a drawer. */
export const facts = (list: [string, unknown][]) => list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
export const share = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '—';

export type StrategyPageData = ReturnType<typeof useStrategy>;

export function useStrategy() {
  const { currentUser } = useERP();
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/strategy/pages');
      if (mine !== turn.current) return;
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
    const isMe = (who: unknown) => !!text(who) && me.includes(normalizeAccess(who));
    const admin = isSystemAdministrator(currentUser);
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';
    const { faces, progress } = measure(data, today);
    const live = data.goals.filter(goal => goalLive(goal) && goal.status !== 'Achieved');
    const goalOptions = labelsOf(live, goal => `${text(goal.id)} · ${text(goal.title)}`);

    const save = async (area: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post('/api/strategy/' + area, body, message);
      if (!result.error) await reload().catch(() => undefined);
      // The server's own sentence says more than the page's: who is next, which project was made.
      return result.error ? result : { ...result, message: text(result.data?.message) || message };
    };
    /** Whether this account may decide something waiting for `seat`. The server checks again. */
    const holds = (seat: string, sender: unknown, owner?: unknown) => {
      if (admin) return seat === OWNER || data.seats.includes(seat);
      if (isMe(sender)) return false;
      if (seat === OWNER) return isMe(owner);
      if (data.seats.includes(seat)) return true;
      const cover = data.covering.find(item => item.seat === seat);
      return !!cover && !cover.who.map(normalizeAccess).includes(normalizeAccess(sender));
    };
    /** A record or an open change to it that waits for this account. */
    const changeOf = (id: unknown) => data.changes.find(item => item.refId === id && item.status === WAITING);
    const mayDecide = (item: Rec | undefined, owner?: unknown) => !!item && item.status === WAITING && holds(text(item.waitingFor), item.sentBy, owner) && (admin || !listOf(item.signed).some(isMe) || item.waitingFor === OWNER);
    const decide = (area: string, action: string) => (row: Rec, values?: Values) => save(area, { ...values, action, id: row.id }, sentence(action === 'approve' ? 'approved' : action === 'return' ? 'returned' : 'rejected'));
    return {
      data, today, year: today.slice(0, 4), loading, error, reload, save, admin, staff: data.staff, isMe, person, me: text(currentUser?.name), faces, progress, holds, mayDecide, changeOf,
      isGm: data.seats.includes(GM), mayFinance: data.seats.includes(FINANCE), office: data.seats.includes(STRATEGY),
      updates: updateRows(data, today),
      goals: goalOptions,
      /** A goal by its code, with the name even when this person may not open it. */
      goalName: (id: unknown) => text(id) && data.goalNames[text(id)] ? `${text(id)} · ${data.goalNames[text(id)]}` : '',
      kpis: labelsOf(data.kpis.filter(kpi => kpi.status !== 'retired'), kpi => text(kpi.name)),
      people: [...new Set(data.officers.map(user => text(user.name)))].filter(Boolean).sort((a, b) => a.localeCompare(b)),
      departments: [...new Set([...data.departments, ...data.officers.map(user => text(user.dept))])].filter(Boolean).sort((a, b) => a.localeCompare(b)),
      filesOf: (id: unknown) => data.files.filter(file => file.recordId === id),
      /** Approve, Return and Reject for a page whose rows go through a chain. */
      approvals: <T extends Rec>(area: string, waiting: (row: T) => Rec | undefined, rejects = true) => {
        const show = (row: T) => mayDecide(waiting(row), row.owner || row.lead);
        const reason = (required: boolean) => [{ name: 'reason', label: required ? 'Reason' : 'Note (optional)', kind: 'textarea' as const, required }];
        return [
          { label: 'Approve', tone: 'primary' as const, show, ask: { title: 'Approve', submit: 'Approve', fields: reason(false) }, run: decide(area, 'approve') },
          { label: 'Return', show, ask: { title: 'Return for changes', submit: 'Return', fields: reason(true) }, run: decide(area, 'return') },
          ...(rejects ? [{ label: 'Reject', tone: 'danger' as const, show, ask: { title: 'Reject', submit: 'Reject', fields: reason(true) }, run: decide(area, 'reject') }] : []),
        ];
      },
      /** Who has signed and who is next, for the drawer. */
      trail: (id: unknown): [string, string][] => data.decisions.filter(item => item.refId === id).sort((a, b) => text(a.date).localeCompare(text(b.date))).map(item => [text(item.stage), `${text(item.decision)} by ${text(item.actor)}, ${stampText(item.date)}${item.reason ? `: ${text(item.reason)}` : ''}`]),
      waitsFor: (item: Rec | undefined) => item?.status === WAITING ? `${text(item.waitingFor)}, since ${dayText(item.waitingSince)}` : '',
      extras: <T,>(idOf: (row: T) => string = row => text((row as Rec).id)) => ({
        documents: (row: T) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
        history: (row: T) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: T) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: T, words: string) => save('notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: T, files: string) => save('notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser]);
}
