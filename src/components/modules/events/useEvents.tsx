'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { FileField } from '@/components/proto-v2/PageV2';
import type { FormField } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { hasOrganizationAccess, inDepartment, isMarketingManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import { eventStage, lastDay, num, SETTINGS, type EventMoney, type EventSettings, type Rec } from '@/lib/events-rules';
import { labelsOf, text } from '../marketing/useMarketing';
import { average, dayText, iso, post, sentence, stampText, todayIso, type Saved, type Values } from '../projects/shared';

/*
 * What every Events page shares: the one snapshot from /api/events/pages,
 * saving through /api/events/<area>, names, who may decide, the drawer's
 * Documents, History and Comments, small windows and printing.
 */

export const HOME = { label: 'Events', href: '/events' };

type Lists = 'requests' | 'files' | 'comments' | 'history' | 'events' | 'purchases' | 'advances' | 'releases' | 'budgetRequests' | 'decisions' | 'approvals' | 'tasks' | 'milestones' | 'programme'
  | 'functions' | 'weather' | 'attendees' | 'ticketTypes' | 'slots' | 'venues' | 'bookings' | 'clashes' | 'vendors' | 'ratings' | 'booths' | 'sponsors' | 'sponsorships' | 'permits' | 'risks'
  | 'incidents' | 'briefings' | 'surveys' | 'feedback' | 'evaluations' | 'reports' | 'documents';
type Snapshot = Record<Lists, Rec[]> & { today: string; settings: EventSettings; names: Record<string, string>; money: EventMoney[] };
const EMPTY = {
  today: todayIso(), settings: SETTINGS, names: {}, money: [],
  ...Object.fromEntries(['requests', 'files', 'comments', 'history', 'events', 'purchases', 'advances', 'releases', 'budgetRequests', 'decisions', 'approvals', 'tasks', 'milestones', 'programme', 'functions', 'weather',
    'attendees', 'ticketTypes', 'slots', 'venues', 'bookings', 'clashes', 'vendors', 'ratings', 'booths', 'sponsors', 'sponsorships', 'permits', 'risks', 'incidents', 'briefings', 'surveys', 'feedback', 'evaluations', 'reports', 'documents'].map(key => [key, []])),
} as unknown as Snapshot;

export const fileHref = (id: unknown) => `/api/events/pages?file=${encodeURIComponent(text(id))}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;

/** 19–21 Dec 2026, or one day. */
export function datesText(from: unknown, to: unknown): string {
  const [a, b] = [iso(from), iso(to) || iso(from)];
  if (!a) return '—';
  if (a === b) return dayText(a);
  return a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${dayText(b)}` : `${dayText(a, a.slice(0, 4) !== b.slice(0, 4))} – ${dayText(b)}`;
}
export const eventDates = (event: Rec) => datesText(event.startDate, event.endDate);
export const stars = (rows: Rec[]) => average(rows.map(row => num(row.rating)).filter(Boolean));

export type EventsPage = ReturnType<typeof useEvents>;

export function useEvents() {
  const { currentUser, employees } = useERP();
  const covering = useCoveringFor(currentUser?.username);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/events/pages');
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
    const seats = [...(currentUser ? [currentUser] : []), ...covering];
    const covered = covering.flatMap(user => [user.username, user.name]).map(normalizeAccess);
    const holds: Record<string, boolean> = {
      // The event itself is signed by the Marketing Manager only; the other records also by the Main Manager.
      Event: seats.some(user => isMarketingManager(user) || isSystemAdministrator(user)),
      'Marketing Manager': seats.some(user => isMarketingManager(user) || hasOrganizationAccess(user)),
      'Finance Manager': seats.some(user => isSystemAdministrator(user) || (inDepartment(user, 'Finance', 'Accounting') && normalizeAccess(user.role) === 'manager')),
      // Event Finance's own steps: an administrator does not stand in for Finance there.
      'Finance desk': seats.some(user => inDepartment(user, 'Finance', 'Accounting') && normalizeAccess(user.role) === 'manager'),
      'Main Manager': seats.some(user => hasOrganizationAccess(user)),
    };
    const manager = !!currentUser && (isMarketingManager(currentUser) || hasOrganizationAccess(currentUser));
    const staff = manager || inDepartment(currentUser, 'Events', 'Event Management', 'Event');
    const active = (employees || []).filter(e => normalizeAccess(e.status || 'active') === 'active' && e.name);
    const sorted = (list: string[]) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const people = sorted(active.map(e => e.name));
    // Whoever is signed in can always be named.
    const team = sorted([...active.filter(e => /event/i.test(text(e.dept))).map(e => e.name), ...(staff ? [text(currentUser?.name)] : [])]);
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';

    const refuse = (cause: unknown): Saved => ({ error: cause instanceof Error ? cause.message : 'This could not be saved. Please try again.' });
    const send = async (path: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post(path, body, message);
      if (!result.error) await reload().catch(refuse);
      return result;
    };
    const events = labelsOf(data.events.map(event => ({ ...event, ref: event.eventNo })), row => text(row.title));
    const eventOf = (id: unknown) => data.events.find(event => event.id === id);
    const coordinates = (event?: Rec) => {
      let more: unknown = [];
      try { more = JSON.parse(text(event?.coordinators) || '[]'); } catch { /* an older single name */ }
      return !!event && [event.eventManager, ...(Array.isArray(more) ? more : [])].some(isMe);
    };
    const runs = (event?: Rec) => manager || coordinates(event) || isMe(event?.createdBy);
    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), loading, error, reload, manager, staff, isMe, runs, coordinates, person, people, me: text(currentUser?.name),
      finance: holds['Finance Manager'],
      /** The event team first, then everyone else. */
      leads: sorted([...team, ...people]).sort((a, b) => Number(team.includes(b)) - Number(team.includes(a))),
      depts: sorted(active.map(e => text(e.dept))), dept: text(currentUser?.dept),
      save: (area: string, body: Rec, message?: string) => send('/api/events/' + area, body, message),
      /** The routes that already sign events (`submit`, `withdraw`, `approve`) and run event money. */
      sign: (action: string, body: Rec, message?: string) => send('/api/events?action=' + action, body, message),
      money: (body: Rec, message?: string) => send('/api/finance/event-finance', body, message),
      /** Whether this account may decide something waiting for `seat` and made by `owners`. The server checks again. */
      decides: (seat: string, ...owners: unknown[]) => !!holds[seat] && (isSystemAdministrator(currentUser) || !owners.some(who => who && (isMe(who) || covered.includes(normalizeAccess(who))))),
      mayChange: (row: Rec, ...others: unknown[]) => [row.createdBy, ...others].some(isMe) || (row.eventId ? runs(eventOf(row.eventId)) : manager),
      events, eventOf,
      eventName: (row: Rec) => events.label(row.eventId) || text(row.eventTitle) || '—',
      /** Events in these stages, for a list to choose from; the nearest first. */
      eventLabels: (stages = ['Proposal', 'In approval', 'Approved', 'Live']) => data.events.filter(event => stages.includes(eventStage(event)))
        .sort((a, b) => Number(lastDay(a) < today) - Number(lastDay(b) < today) || (lastDay(a) < today ? lastDay(b).localeCompare(lastDay(a)) : lastDay(a).localeCompare(lastDay(b)))).map(event => events.label(event.id)),
      moneyOf: (id: unknown) => data.money.find(row => row.eventId === id),
      filesOf: (id: unknown) => data.files.filter(file => file.recordId === id),
      extras: (idOf: (row: Rec) => string = row => text(row.id), area = '') => ({
        documents: (row: Rec) => data.files.filter(file => file.recordId === idOf(row)).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
        history: (row: Rec) => data.history.filter(item => item.recordId === idOf(row)).map(item => ({ title: [sentence(text(item.action)), text(item.details)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}` })),
        comments: (row: Rec) => data.comments.filter(item => item.recordId === idOf(row)).map(item => ({ who: text(item.who), when: stampText(item.date), text: text(item.text) })),
        onComment: (row: Rec, words: string) => send('/api/events/notes', { action: 'comment', area, recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: Rec, files: string) => send('/api/events/notes', { action: 'attach', area, recordId: idOf(row), files }, 'Document added'),
      }),
    };
  }, [data, loading, error, reload, currentUser, employees, covering]);
}

/* ── Windows opened from a panel or a toolbar button ───────────────────── */

export function Window({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={wide ? 'mdl' : 'mdl cfm'} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button type="button" className="xb" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button></header>
        <div className="mb">{children}</div>
        <footer>{footer}<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button></footer>
      </div>
    </div>
  );
}

export interface Ask { title: string; submit: string; note?: string; fields: FormField[]; initial?: Values; onSave: (values: Values) => Promise<Saved> }

function AskWindow({ ask, onClose }: { ask: Ask; onClose: (message?: string) => void }) {
  const [values, setValues] = useState<Values>(ask.initial ?? {});
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (name: string, value: string) => setValues(now => ({ ...now, [name]: value }));
  async function submit() {
    const empty = ask.fields.filter(field => field.required && !text(values[field.name])).map(field => field.name);
    setMissing(empty);
    if (empty.length || busy) return;
    setBusy(true); setError('');
    const result = await ask.onSave(values);
    setBusy(false);
    if (result.error) setError(result.error); else onClose(result.message || 'Saved');
  }
  return (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <form className="mdl cfm" role="dialog" aria-modal="true" aria-label={ask.title} noValidate onSubmit={e => { e.preventDefault(); void submit(); }}>
        <header><h2>{ask.title}</h2><button type="button" className="xb" aria-label="Close" onClick={() => onClose()}><Icon name="x" size={18} /></button></header>
        <div className="mb">
          {ask.note ? <p className="fnote"><Icon name="info" size={15} />{ask.note}</p> : null}
          <div className="fg">{ask.fields.map((field, i) => {
            const id = `w-${field.name}`;
            const value = values[field.name] ?? '';
            const bad = missing.includes(field.name);
            return (
              <div key={field.name} className={`ff wide${bad ? ' bad' : ''}`}>
                <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
                {field.render ? field.render({ id, value, onChange: next => set(field.name, next), values }) : field.kind === 'select' ? <select id={id} autoFocus={!i} value={value} onChange={e => set(field.name, e.target.value)}><option value="">Select…</option>{(field.optionsOf?.(values) ?? field.options ?? []).map(option => <option key={option}>{option}</option>)}</select>
                  : field.kind === 'textarea' ? <textarea id={id} rows={3} value={value} onChange={e => set(field.name, e.target.value)} />
                    : field.kind === 'file' ? <FileField id={id} value={value} onChange={files => set(field.name, files)} onTooBig={names => setError(`${names.join(', ')} is over 10 MB and was not added.`)} />
                      : <input id={id} autoFocus={!i} type={field.kind === 'date' ? 'date' : field.kind === 'number' || field.kind === 'money' ? 'number' : 'text'} value={value} onChange={e => set(field.name, e.target.value)} />}
                <small className="err" hidden={!bad}>This field is required</small>
              </div>
            );
          })}</div>
          {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
        </div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={() => onClose()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : ask.submit}</button>
        </footer>
      </form>
    </div>
  );
}

/** A question window for panels: `ask(...)` opens it, `node` is drawn by the page, `say` shows a short message. */
export function useAsk() {
  const [open, setOpen] = useState<Ask | null>(null);
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  const node = <>
    {open ? <AskWindow key={open.title} ask={open} onClose={message => { setOpen(null); if (message) setToast(message); }} /> : null}
    <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
  </>;
  return { ask: setOpen, say: setToast, node };
}

/** The small buttons under a panel. */
export function PanelButtons({ items }: { items: { label: string; icon?: IconName; run: () => void }[] }) {
  if (!items.length) return null;
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>{items.map(item => <button key={item.label} type="button" className="btn btn-secondary btn-xs" onClick={item.run}><Icon name={item.icon || 'plus'} size={14} />{item.label}</button>)}</div>;
}

/* ── Printing and mail ─────────────────────────────────────────────────── */

export const esc = (value: unknown) => text(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
export const htmlTable = (headers: string[], rows: unknown[][]) =>
  `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** Opens the browser's print window for a page made of `body` (already escaped). */
export function printPage(title: string, body: string) {
  const frame = document.createElement('iframe');
  frame.title = title;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) return;
    page.onafterprint = () => frame.remove();
    page.focus();
    page.print();
  };
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4;margin:14mm} body{font:13px/1.5 Almarai,"Segoe UI",Arial,sans-serif;color:#27251F;margin:0} h1{font-size:20px;margin:0 0 2px;color:#005172} h2{font-size:15px;margin:18px 0 6px} p{margin:0 0 6px}
    table{width:100%;border-collapse:collapse} th,td{border:1px solid #d8d4c8;padding:6px 8px;text-align:left;vertical-align:top;font-size:12px} th{background:#f1efe9}
    .cards{display:grid;grid-template-columns:repeat(2,1fr);gap:12px} .card{border:1px solid #d8d4c8;border-radius:10px;padding:14px;text-align:center;break-inside:avoid} .card img{width:130px;height:130px} .card b{display:block;font-size:17px}
  </style></head><body>${body}</body></html>`;
  document.body.appendChild(frame);
}

/** Opens the user's own mail app. Long lists go to the clipboard, because a mail link has a length limit. */
export async function openMail(to: string[], subject: string, body: string): Promise<Saved> {
  const list = [...new Set(to.filter(Boolean))];
  const long = list.join(',').length > 1500;
  if (long) {
    try { await navigator.clipboard.writeText(list.join('; ')); } catch { return { error: 'The address list is too long for a mail link and could not be copied. Filter to fewer guests.' }; }
  }
  const link = document.createElement('a');
  link.href = `mailto:${list.length === 1 ? encodeURIComponent(list[0]) : ''}?${list.length > 1 && !long ? `bcc=${encodeURIComponent(list.join(','))}&` : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  link.click();
  return { message: long ? `${list.length} addresses copied. Paste them into Bcc in your mail app.` : 'Your mail app is open. Check the message and press Send there.' };
}
