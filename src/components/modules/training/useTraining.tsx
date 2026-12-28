'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import {
  certGood, FINANCE, HEAD, isOnline, LINE, list, MAIN, needsFirst, num, PAYMENT, roleRules, SEATED, seatsTaken, sessionLive, SETTINGS, trainersOf, type Rec, type TrainingSettings,
} from '@/lib/training-rules';
import type { SafetyGap } from '@/lib/training-safety';
import { labelsOf, text } from '../marketing/useMarketing';
import { average, dayText, post, sentence, stampText, todayIso, type Saved } from '../projects/shared';

/*
 * What every Training page shares: the one snapshot from /api/training/pages,
 * saving through /api/training/<area>, names, who may decide, and the drawer's
 * Documents, History and Comments.
 */

export const HOME = { label: 'Training', href: '/training' };

const LISTS = ['invoices', 'payments', 'costs', 'transfers', 'budgets', 'courses', 'files', 'comments', 'history', 'sessions', 'enrollments', 'attendance', 'results', 'trainees', 'trainers', 'certificates', 'materials', 'staffList',
  'fitness', 'rules', 'weather', 'feedback', 'impact', 'reports', 'checks', 'kits', 'suppliers', 'bookings', 'daily', 'injuries', 'refunds'] as const;
export type Settings = TrainingSettings & { address: string; traineesPerTrainer: number };
export type Snapshot = Record<typeof LISTS[number], Rec[]> & { today: string; now: string; staff: boolean; settings: Settings; names: Record<string, string>; ownHead: boolean; financeBudget: number; hoursYear: number; groups: Rec; safety: SafetyGap[] };
const EMPTY = {
  today: todayIso(), now: new Date().toISOString(), staff: false, settings: { ...SETTINGS, address: '', traineesPerTrainer: 0 }, names: {}, ownHead: false, financeBudget: 0, hoursYear: 0, groups: {}, safety: [], ...Object.fromEntries(LISTS.map(key => [key, []])),
} as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/training/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
export const fileLine = (file: Rec) => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` });

/** The address a phone can open, or '' when only this computer knows it. */
export function webBase(saved: unknown): string {
  const own = text(saved).replace(/\/+$/, '');
  if (own) return own;
  const here = typeof window === 'undefined' ? null : window.location;
  return here && !/^(localhost|127\.|\[?::1|0\.0\.0\.0)/.test(here.hostname) ? here.origin : '';
}
export const NO_ADDRESS = 'No phone can open this ERP by its present address. The Training Manager can save the web address in Training settings.';

export type TrainingPageData = ReturnType<typeof useTraining>;

export function useTraining() {
  const { currentUser } = useERP();
  const covering = useCoveringFor(currentUser?.username);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/training/pages');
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
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const covered = covering.flatMap(user => [user.username, user.name]).map(normalizeAccess);
    const covers = (who: unknown) => covered.includes(normalizeAccess(who));
    const seats = [...(currentUser ? [currentUser] : []), ...covering];
    type User = typeof seats[number];
    // The same seats as the server's TRAINING_SEATS.
    const has: Record<string, (user: User) => boolean> = {
      [HEAD]: user => hasOrganizationAccess(user) || (inDepartment(user, 'Training') && normalizeAccess(user.role) === 'manager'),
      [FINANCE]: user => isSystemAdministrator(user) || (inDepartment(user, 'Finance', 'Accounting') && normalizeAccess(user.role) === 'manager'),
      [MAIN]: user => hasOrganizationAccess(user),
    };
    const own = (seat: string) => !!currentUser && has[seat](currentUser);
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';
    const send = async (area: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post('/api/training/' + area, body, message);
      if (result.error) return result;
      await reload().catch(() => undefined);
      // Without words of its own the page says what the server answered.
      return { ...result, message: message || text(result.data?.message) || undefined };
    };
    const decides = (seat: string, ...owners: unknown[]) => seats.some(user => has[seat]?.(user)) && (isSystemAdministrator(currentUser) || !owners.some(who => who && (isMe(who) || covers(who))));

    const find = (rows: Rec[]) => { const map = new Map(rows.map(row => [text(row.id), row])); return (id: unknown) => map.get(text(id)); };
    const courses = labelsOf(data.courses.map(row => ({ ...row, ref: row.code })), row => text(row.name));
    const sessions = labelsOf(data.sessions.map(row => ({ ...row, ref: row.id })), row => `${text(row.code)} · ${dayText(row.startDate, false)}`);
    const employees = labelsOf(data.staffList.map(row => ({ ...row, ref: row.id })), row => text(row.name));
    const outsiders = data.trainees.filter(row => row.status !== 'Inactive');
    // Children often have no ID: the date of birth tells two of the same name apart.
    const mark = (row: Rec) => text(row.idNumber).slice(-6) || text(row.birthDate);
    const guests = labelsOf(outsiders.map(row => ({ ...row, ref: mark(row) })), row => text(row.name));
    const everybody = labelsOf([...data.staffList.map(row => ({ ...row, ref: row.id })), ...outsiders.map(row => ({ ...row, ref: `${text(row.company) || 'outside'} ${mark(row)}`.trim() }))], row => text(row.name));
    const trainers = labelsOf(data.trainers.map(row => ({ ...row, ref: row.kind })), row => text(row.name));
    const course = find(data.courses);
    const session = find(data.sessions);
    const trainer = find(data.trainers);
    const staffMember = find(data.staffList);
    const guest = find(data.trainees);
    const published = data.courses.filter(row => row.status === 'Published');
    const rules = roleRules(data.rules, data.courses);
    const rated = (rows: Rec[]) => rows.length ? average(rows.map(row => num(row.rating))) : 0;

    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), loading, error, reload, isMe, person, me: text(currentUser?.name), staff: data.staff, head: own(HEAD),
      save: send,
      /** Without a Training manager the Main Manager signs in that place. */
      seatName: (seat: unknown) => seat === HEAD && !data.ownHead ? MAIN : text(seat),
      /** Whether this account may decide something waiting for `seat` and made by `owners`. The server checks again. */
      decides,
      /** An enrolment this account can approve or reject now. */
      waitsForMe: (item: Rec) => ['Requested', 'Manager approved'].includes(text(item.status)) && (item.waitingFor === LINE ? !isMe(item.studentName) && (isMe(item.managerUser) || covers(item.managerUser) || own(MAIN)) : item.waitingFor === HEAD && decides(HEAD, item.studentName, item.createdBy)),
      waitsText: (item: Rec) => item.waitingFor === LINE ? text(item.managerName) || 'the manager' : item.waitingFor === PAYMENT ? 'the payment' : item.waitingFor === HEAD ? `the ${data.ownHead ? HEAD : MAIN}` : '',
      courses, sessions, employees, guests, everybody, trainers, course, session, trainer, published, rules,
      staffMember, guest, who: (id: unknown) => staffMember(id) || guest(id),
      emailOf: (id: unknown) => text((staffMember(id) || guest(id))?.email),
      learned: { courses: data.courses, certificates: data.certificates, enrollments: data.enrollments, fitness: data.fitness },
      needText: (row: Rec | undefined) => { const need = text(row?.prerequisites); return !need || need === 'None' ? '—' : text(course(need)?.name) || need; },
      missingFirst: (courseId: unknown, personId: unknown) => { const row = course(courseId); return row ? needsFirst(row, personId, { courses: data.courses, certificates: data.certificates, enrollments: data.enrollments, fitness: data.fitness }, today) : ''; },
      /** Classes a person can still be put into. */
      openClasses: (courseId: unknown, outside = false) => data.sessions.filter(row => row.courseId === courseId && ['Planned', 'Open'].includes(text(row.status)) && text(row.startDate) >= today && (!outside || row.outside === true || row.outside === 1)).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate))),
      teachersOf: (courseId: unknown) => data.trainers.filter(row => row.status !== 'Inactive' && (!list(row.teaches).length || list<string>(row.teaches).includes(text(courseId)))),
      trainerNames: (row: Rec) => trainersOf(row).map(id => text(trainer(id)?.name)).filter(Boolean),
      taken: (id: unknown) => seatsTaken(data.enrollments, id),
      inClass: (id: unknown) => data.enrollments.filter(row => row.batchId === id && SEATED.includes(text(row.status))),
      coming: data.sessions.filter(row => sessionLive(row, today)).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate))),
      ratingOf: (test: (row: Rec) => boolean) => { const rows = data.feedback.filter(test); return { mark: rated(rows), n: rows.length, text: rows.length ? `${rated(rows).toFixed(1)} / 5` : '—' }; },
      goodCerts: (personId: unknown) => data.certificates.filter(row => row.studentId === personId && certGood(row, today)),
      online: (courseId: unknown) => isOnline(course(courseId)),
      filesOf: (...ids: unknown[]) => data.files.filter(file => ids.includes(file.recordId)),
      extras: (idOf: (row: Rec) => string = row => text(row.id)) => ({
        documents: (row: Rec) => data.files.filter(file => file.recordId === idOf(row) || (!!row.consentFile && file.recordId === row.consentFile)).map(fileLine),
        history: (row: Rec) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: Rec) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: Rec, words: string) => send('notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: Rec, files: string) => send('notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser, covering]);
}
