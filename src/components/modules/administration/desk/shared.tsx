'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { DeskFrame, DeskProvider, Nothing, Strip, type DeskButton, type DeskSetup } from '@/components/proto-v2/desk';
import { administrationHref, pageOfView, type AdministrationView } from '@/data/administration-navigation';
import { letterStage, type LetterPerson } from '@/lib/letter-rules';
import { isArabic, NO_MARKS, sheetCss, sheetHtml, type Marks } from '@/lib/letter-sheet';
import { directiveOpen, listOf, minutesOf, RULES, ruleOn, text, timeText, type OfficeRow, type RuleKey } from '@/lib/office-rules';
import type { FormField } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { code128 } from '@/lib/code128';
import { navigateTo } from '@/lib/erp-routes';
import { generateQRDataURL } from '@/lib/qr';
import type { AdminActionItem, AdminDocument, AdminMeeting, AdminRecordClass, AdvancedLetter } from '@/types';
import type { AdminOutgoingUser } from '../AdminOutgoingPage';
import { useOffice, type Office } from './useOffice';

/* What every Administration page shares: its data, the head with the tab bar, and the letter paper. */

export interface AdminData {
  letters: AdvancedLetter[]; setLetters: Dispatch<SetStateAction<AdvancedLetter[]>>; letterError: string | null;
  meetings: AdminMeeting[]; setMeetings: Dispatch<SetStateAction<AdminMeeting[]>>;
  actions: AdminActionItem[]; setActions: Dispatch<SetStateAction<AdminActionItem[]>>;
  documents: AdminDocument[]; setDocuments: Dispatch<SetStateAction<AdminDocument[]>>;
  classes: AdminRecordClass[]; setClasses: Dispatch<SetStateAction<AdminRecordClass[]>>;
  currentUser: AdminOutgoingUser | null; isManager: boolean; isAdmin: boolean; covering: LetterPerson[];
  onMinutes: (id: string) => void; onReport: (title: string) => void;
}
const AdminContext = createContext<AdminData | null>(null);
export const AdminProvider = AdminContext.Provider;
export function useAdmin(): AdminData {
  const data = useContext(AdminContext);
  if (!data) throw new Error('useAdmin needs AdminProvider');
  return data;
}

export const go = (view: AdministrationView, query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString();
  navigateTo(administrationHref(view) + (params ? '?' + params : ''));
};
export const openIn = (view: AdministrationView, id: string) => go(view, { open: id });
export const openLetter = (id: string) => go('write', { letter: id });

const PURPOSE: Partial<Record<AdministrationView, string>> = {
  desk: 'What waits for you today, and what you asked for',
  letters: 'Every letter in one place: received, sent and official, each with its own code',
  meetings: 'Plan the meeting, write the record and follow every action to the end',
  directives: 'What the management asked for, who does it, and what is decided',
  calendar: 'The day of the centre: meetings, visitors, rooms and travel',
  documents: 'Papers, contracts and records, kept for the right time',
  'my-budget': 'What Administration has, what it asked for and what it spent',
};
const PAGE_ICON: Partial<Record<AdministrationView, IconName>> = { desk: 'brief', letters: 'mail', meetings: 'users', directives: 'flag', calendar: 'cal', documents: 'folder', 'my-budget': 'wallet' };

/** The head and the tab bar of the page a view belongs to, with the counts. */
export function useDeskSetup(view: AdministrationView, more: Partial<DeskSetup> = {}): DeskSetup {
  const { letters, meetings, actions, documents, classes } = useAdmin();
  const office = useOffice();
  const page = pageOfView(view)!;
  const live = letters.filter(l => !l.archivedAt);
  const counts: Partial<Record<AdministrationView, number>> = {
    letters: live.length, incoming: live.filter(l => l.direction === 'Incoming').length, 'outgoing-letters': live.filter(l => l.direction === 'Outgoing').length, 'fac-official': live.filter(l => (l.tags ?? []).includes('FAC')).length,
    meetings: meetings.length, actions: actions.filter(a => !['Completed', 'Cancelled'].includes(a.status)).length, committees: office.records.committee.length, rooms: office.records.room.length,
    'my-directives': office.records.directive.filter(d => directiveOpen(d) && [office.me.username, office.me.name].includes(text(d.asker))).length,
    directives: office.records.directive.filter(directiveOpen).length, decisions: office.records.paper.filter(p => p.type !== 'Circular').length, circulars: office.records.paper.filter(p => p.type === 'Circular').length,
    visitors: office.records.visit.filter(v => ['Waiting', 'Confirmed', 'Here now'].includes(text(v.status))).length, 'room-plan': office.records.room.length, travel: office.records.trip.filter(t => ['To answer', 'Accepted'].includes(text(t.status))).length,
    documents: documents.length, contracts: office.records.contract.length, records: classes.length,
  };
  return {
    title: page.label, purpose: PURPOSE[page.id] ?? '', icon: PAGE_ICON[page.id] ?? 'grid', active: view,
    tabs: page.tabs.map(t => ({ id: t.id, label: t.label, icon: t.icon, href: administrationHref(t.id), count: counts[t.id] })), ...more,
  };
}

/** A tab with a list: the list page is inside, the desk pieces go around it. */
export function ListTab({ view, children, ...more }: { view: AdministrationView; children: ReactNode } & Partial<DeskSetup>) {
  return <DeskProvider value={useDeskSetup(view, more)}>{children}</DeskProvider>;
}
/** A tab without a list. */
export function OpenTab({ view, children, ...more }: { view: AdministrationView; children: ReactNode } & Partial<DeskSetup>) {
  const desk = useDeskSetup(view, more);
  return <ProtoV2 label={desk.title}><DeskFrame desk={desk}>{children}</DeskFrame></ProtoV2>;
}

/* ── What the ERP did today ─────────────────────────────────────────────── */

const DONE: Record<RuleKey, { icon: IconName; one: string; many: string; text: string }> = {
  'reply-date': { icon: 'clock', one: 'reply date set', many: 'reply dates set', text: '5 working days, 2 when it is urgent' },
  'letter-remind': { icon: 'bell', one: 'letter reminder', many: 'letter reminders', text: 'At 40, 80 and 100% of the time' },
  'link-reply': { icon: 'share', one: 'reply linked', many: 'replies linked', text: 'To the letter it answers' },
  proof: { icon: 'receipt', one: 'proof asked for', many: 'proofs asked for', text: '3 days after sending' },
  'directive-remind': { icon: 'flag', one: 'directive reminder', many: 'directive reminders', text: 'Before the date and when late' },
  renewal: { icon: 'refresh', one: 'renewal notice', many: 'renewal notices', text: 'To the owner of the contract' },
  'circular-remind': { icon: 'mega', one: 'circular reminder', many: 'circular reminders', text: 'To people who did not read it' },
  'action-remind': { icon: 'checks', one: 'action reminder', many: 'action reminders', text: 'The day before and when late' },
  'document-end': { icon: 'file', one: 'document notice', many: 'document notices', text: '30 and 7 days before the end' },
};
export function AutoStrip({ keys }: { keys: RuleKey[] }) {
  const office = useOffice();
  const done = keys.flatMap(key => {
    const n = Number(office.auto.find(a => a.rule === key && text(a.day) === office.today)?.n || 0);
    return n ? [{ icon: DONE[key].icon, title: `${n} ${n === 1 ? DONE[key].one : DONE[key].many}`, text: DONE[key].text }] : [];
  });
  const ready = keys.filter(key => ruleOn(office.records.rule, key)).map(key => ({ icon: DONE[key].icon, title: RULES.find(r => r.key === key)!.when, text: RULES.find(r => r.key === key)!.does }));
  const on = RULES.filter(r => ruleOn(office.records.rule, r.key)).length;
  return <Strip sub={done.length ? 'It keeps watching all day' : `${on} rules are watching`} items={(done.length ? done : ready).slice(0, 4)} href={administrationHref('codes')} />;
}

/* ── The letter code and the paper ─────────────────────────────────────── */

export function useQr(address: string): string {
  const [image, setImage] = useState('');
  useEffect(() => {
    let live = true;
    setImage('');
    if (address) void generateQRDataURL(address, 220).then(url => { if (live) setImage(url); }).catch(() => undefined);
    return () => { live = false; };
  }, [address]);
  return image;
}
export function Barcode({ code }: { code: string }) {
  const { bars, width } = useMemo(() => code128(code), [code]);
  return <svg className="bar" viewBox={`0 0 ${width} 40`} preserveAspectRatio="none" role="img" aria-label={`Barcode ${code}`}>{bars.map(b => <rect key={b.x} x={b.x} y="0" width={b.w} height="40" fill="#221c0c" />)}</svg>;
}
/** The address the QR of a register card opens, inside the ERP. */
export const codeAddress = (code: string) => (typeof window === 'undefined' ? '' : `${window.location.origin}/administration/letters?code=${encodeURIComponent(code)}`);
export function CodeCard({ code, label = 'Letter code', note, address }: { code: string; label?: string; note?: string; address?: string }) {
  const qr = useQr(address || codeAddress(code));
  return (
    <div className="dk-code" dir="ltr">
      <div><small>{label}</small><b>{code}</b><Barcode code={code} />{note ? <small>{note}</small> : null}</div>
      {qr ? <img src={qr} alt={`QR code of ${code}`} /> : null}
    </div>
  );
}

const markCache = new Map<string, Marks>();
/** Signature, stamp and QR of one letter, from the server. */
export function useMarks(letter: AdvancedLetter | null | undefined): Marks {
  const signed = letter?.signatures?.length ?? 0;
  const key = letter ? `${letter.id}:${letter.rev ?? 0}:${signed}` : '';
  const need = !!letter && (signed > 0 || /\{\{salary/.test(letter.body || ''));
  const [marks, setMarks] = useState<{ key: string; marks: Marks } | null>(null);
  useEffect(() => {
    if (!need || markCache.has(key)) return;
    let live = true;
    apiJson<Marks>('/api/letters/print?id=' + encodeURIComponent(letter!.id)).then(found => { markCache.set(key, found); if (live) setMarks({ key, marks: found }); }).catch(() => undefined);
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, need]);
  return markCache.get(key) ?? (marks?.key === key ? marks.marks : NO_MARKS);
}
export const checkAddress = (marks: Marks) => (marks.code ? `${marks.address || window.location.origin}/verify/letter/${marks.code}` : '');

/** The pages of a letter as they are printed. */
export function useSheet(letter: AdvancedLetter | null | undefined): string {
  const marks = useMarks(letter);
  const office = useOffice();
  const qr = useQr(letter ? checkAddress(marks) : '');
  const signer = office.signer?.name;
  return useMemo(() => (letter ? sheetHtml(letter.signatoryName || letter.signatures?.length ? letter : { ...letter, signatoryName: signer }, marks, qr) : ''), [letter, marks, qr, signer]);
}

/** Shows something 794 px wide at the width it gets. */
export function Scaled({ children, height, label }: { children: ReactNode; height?: number; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(1123);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => { if (box.current) setScale(box.current.clientWidth / 794); if (inner.current) setTall(inner.current.offsetHeight); });
    seen.observe(box.current);
    if (inner.current) seen.observe(inner.current);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={box} className="dk-sheet" aria-label={label} style={{ height: Math.min(tall * scale, height ?? Infinity) || undefined }}>
      <style>{sheetCss}</style>
      <div ref={inner} style={{ width: 794, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute', top: 0, left: 0 }}>{children}</div>
    </div>
  );
}
export function Paper({ letter, height }: { letter: AdvancedLetter; height?: number }) {
  const html = useSheet(letter);
  return <Scaled height={height} label={`Letter ${letter.letterNo}`}><div data-no-translate dangerouslySetInnerHTML={{ __html: html }} /></Scaled>;
}

/* ── Words about a letter ───────────────────────────────────────────────── */

export const kindOf = (l: AdvancedLetter) => (l.direction === 'Incoming' ? 'Incoming' : (l.tags ?? []).includes('FAC') ? 'FAC official' : 'Outgoing');
export const viewOf = (l: AdvancedLetter): AdministrationView => (l.direction === 'Incoming' ? 'incoming' : (l.tags ?? []).includes('FAC') ? 'fac-official' : 'outgoing-letters');
export const languageOf = (l: AdvancedLetter) => (l.tags ?? []).find(t => t.startsWith('lang:'))?.slice(5) || (isArabic(l) ? 'Arabic' : 'English');
export const isSent = (l: AdvancedLetter) => letterStage(l) === 'sent';
export const shortCode = (code: string) => code.replace(/^FAC-(LTR-)?/, '');
export const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
export const nowText = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

/** Draws over the whole page: a card with glass would hold a fixed window inside itself. */
function Top({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<Element | null>(null);
  return <><span hidden ref={mark => { if (mark && !host) setHost((mark.getRootNode() as ParentNode).querySelector?.('.v2g') ?? mark.parentElement); }} />{host ? createPortal(children, host) : null}</>;
}

/** A question answered in a small window over the page, for pages without a list. */
export interface Ask { title: string; note?: string; submit: string; fields: { name: string; label: string; kind?: 'text' | 'date' | 'time' | 'textarea' | 'select' | 'number'; options?: string[]; required?: boolean; value?: string }[]; run: (values: Record<string, string>) => Promise<{ error?: string }> }
export function AskWindow({ ask, close }: { ask: Ask; close: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(ask.fields.map(f => [f.name, f.value ?? ''])));
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    first.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async () => {
    const empty = ask.fields.filter(f => f.required && !values[f.name]?.trim()).map(f => f.name);
    setBad(empty);
    if (empty.length || busy) return;
    setBusy(true);
    const answer = await ask.run(values);
    setBusy(false);
    if (answer.error) setError(answer.error); else close();
  };
  return (
    <Top><div className="ov" role="dialog" aria-modal="true" aria-label={ask.title} onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="mdl dk-ask" ref={first}>
        <h3>{ask.title}</h3>
        {ask.note ? <p>{ask.note}</p> : null}
        {ask.fields.map(f => {
          const props = { id: `ask-${f.name}`, className: 'dk-in', value: values[f.name] ?? '', 'aria-invalid': bad.includes(f.name) || undefined, onChange: (e: { target: { value: string } }) => setValues(v => ({ ...v, [f.name]: e.target.value })) };
          return (
            <label key={f.name} className="dk-f" htmlFor={`ask-${f.name}`}>
              <span>{f.label}{f.required ? ' *' : ''}</span>
              {f.kind === 'textarea' ? <textarea rows={4} {...props} /> : f.kind === 'select' ? <select {...props}><option value="">Choose</option>{(f.options ?? []).map(o => <option key={o}>{o}</option>)}</select> : <input type={f.kind ?? 'text'} {...props} />}
              {bad.includes(f.name) ? <small className="dk-bad">Fill this in</small> : null}
            </label>
          );
        })}
        {error ? <p className="dk-tip cr" role="alert">{error}</p> : null}
        <div className="dk-r"><span className="sp" /><button type="button" className="btn btn-secondary" onClick={close}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{ask.submit}</button></div>
      </div>
    </div></Top>
  );
}
/** A short answer at the bottom of a page without a list. */
export function useSay() {
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), said.bad ? 8000 : 3000); return () => clearTimeout(t); }, [said]);
  return {
    say: (answer: { error?: string; message?: string }) => setSaid({ text: answer.error || answer.message || 'Saved', bad: !!answer.error }),
    toast: said ? <Top><div className={`dk-say${said.bad ? ' cr' : ''}`} role={said.bad ? 'alert' : 'status'}><Icon name={said.bad ? 'alert' : 'check'} size={16} />{said.text}</div></Top> : null,
  };
}
export type { DeskButton };

/* ── Fields and small pieces the registers share ───────────────────────── */

export const timeField = (name: string, label: string, required = true): FormField => ({ name, label, required, render: ({ id, value, onChange }) => <input id={id} type="time" step={900} value={value} onChange={e => onChange(e.target.value)} /> });
/** A code card on top of a drawer. */
export const codeTop = (code: string, note: string, view: AdministrationView, id: string) => <CodeCard code={code} label="Code" note={note} address={typeof window === 'undefined' ? '' : `${window.location.origin}${administrationHref(view)}?open=${encodeURIComponent(id)}`} />;
const HOURS = [8, 9, 10, 11, 12, 13, 14];
/** One day of the rooms: what is taken, and the free hours that open the booking. */
export function RoomDay({ date, onBook }: { date: string; onBook: (room: string, time: string) => void }) {
  const office = useOffice();
  const rooms = office.records.room.filter(r => r.open !== false);
  if (!rooms.length) return <Nothing icon="grid" title="No rooms yet" text="Add the rooms once. After that the ERP shows the free hours and stops double booking." />;
  const used = office.slots.filter(s => s.date === date);
  return (
    <div className="dk-day" role="table" aria-label="Rooms">
      <div className="h" role="row"><span role="columnheader" aria-label="Room" /><div>{HOURS.map(h => <small key={h} role="columnheader">{String(h).padStart(2, '0')}:00</small>)}</div></div>
      {rooms.map(r => { const name = text(r.name), mine = used.filter(s => s.room.toLowerCase() === name.toLowerCase()); return (
        <div key={r.id} role="row"><span role="rowheader"><b>{name}</b><small>{Number(r.seats) ? `${r.seats} seats` : text((r.has as string[] | undefined)?.join(', ')) || 'Room'}</small></span>
          <div>
            {HOURS.map(h => <button key={h} type="button" aria-label={`Book ${name} at ${h}:00`} disabled={mine.some(s => s.from < h * 60 + 60 && s.to > h * 60)} onClick={() => onBook(name, `${String(h).padStart(2, '0')}:00`)} />)}
            {mine.filter(s => s.to > 480 && s.from < 900).map(s => { const a = Math.max(480, s.from), b = Math.min(900, s.to); return <em key={s.id} className={s.kind === 'visit' ? 'at' : s.kind === 'booking' ? 'ok' : ''} style={{ insetInlineStart: `${((a - 480) / 420) * 100}%`, width: `calc(${((b - a) / 420) * 100}% - 3px)` }} title={`${s.title} · ${timeText(s.from)} to ${timeText(s.to)}`}>{s.title}</em>; })}
          </div></div>); })}
    </div>
  );
}
/** The booking window, filled in from a free hour. */
export const bookAsk = (office: Office, say: (a: { error?: string; message?: string }) => void, at: { room?: string; date?: string; time?: string } = {}): Ask => ({
  title: 'Book a room', submit: 'Book', note: 'The ERP refuses a time that is already taken.', fields: [
    { name: 'room', label: 'Room', kind: 'select', required: true, value: at.room, options: office.records.room.filter(r => r.open !== false).map(r => text(r.name)) }, { name: 'title', label: 'What for', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true, value: at.date ?? office.today },
    { name: 'start', label: 'From', kind: 'time', required: true, value: at.time ?? '09:00' }, { name: 'end', label: 'To', kind: 'time', required: true, value: at.time ? timeText(Math.min(1439, (minutesOf(at.time) ?? 540) + 60)) : '10:00' }],
  run: async v => { const r = await office.act('booking.add', v, 'Room booked'); if (!r.error) say(r); return r; },
});
export const roomAsk = (office: Office, say: (a: { error?: string; message?: string }) => void, room?: OfficeRow): Ask => ({
  title: room ? 'Change the room' : 'Add a room', submit: 'Save room', fields: [{ name: 'name', label: 'Name', required: true, value: text(room?.name) }, { name: 'seats', label: 'Seats', kind: 'number', value: text(room?.seats) }, { name: 'has', label: 'What is in it', value: listOf(room?.has).join(', ') }],
  run: async v => { const r = await office.act('room.save', { ...v, ...(room ? { id: room.id } : {}) }, 'Room saved'); if (!r.error) say(r); return r; },
});
