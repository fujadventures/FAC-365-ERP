'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { Card, Lines, Nothing, Steps, Tile } from '@/components/proto-v2/desk';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { downloadReportTable } from '@/lib/report-export';
import { letterStage } from '@/lib/letter-rules';
import { contractFace, directiveOpen, freeTimes, hosts, isMe, listOf, minutesOf, text, timeText, TRIP_ITEMS, type OfficeRow } from '@/lib/office-rules';
import type { MyTask } from '@/types/my-tasks';
import { AskWindow, codeTop, go, ListTab, openIn, openLetter, OpenTab, shortCode, timeField, useAdmin, useQr, useSay, type Ask } from './shared';
import { count, documentsOf, dueText, dueTone, historyOf, initials, monday, percent, shift, short, sixMonths, useOffice, weekday, type Office } from './useOffice';

/* The diary, the visitors, and the travel of the managers. */

const HOME = { label: 'Administration', href: '/administration' };
type Kind = 'Meeting' | 'Visitor' | 'Reply due' | 'Decision' | 'Directive' | 'Travel' | 'Expiring' | 'Task';
const KINDS: { kind: Kind; tone: Tone; icon: IconName }[] = [{ kind: 'Meeting', tone: 'in', icon: 'users' }, { kind: 'Visitor', tone: 'ok', icon: 'user' }, { kind: 'Reply due', tone: 'at', icon: 'mail' }, { kind: 'Decision', tone: 'cr', icon: 'edit' }, { kind: 'Directive', tone: 'at', icon: 'flag' }, { kind: 'Travel', tone: 'in', icon: 'globe' }, { kind: 'Expiring', tone: 'cr', icon: 'clock' }, { kind: 'Task', tone: 'ok', icon: 'check' }];
const toneOf = (k: Kind) => KINDS.find(x => x.kind === k)!.tone;
export interface DayItem { id: string; kind: Kind; title: string; date: string; from: number | null; to: number; place: string; who: string[]; wait?: boolean; run: () => void }

/** Everything with a date, from the registers. Nothing is typed twice. */
export function useDiary(tasks: MyTask[] = []): DayItem[] {
  const { meetings, letters, documents } = useAdmin(), office = useOffice();
  return useMemo(() => {
    const out: DayItem[] = [];
    for (const m of meetings) if (m.date && m.status !== 'Cancelled') { const from = minutesOf(m.time); out.push({ id: 'm' + m.id, kind: 'Meeting', title: m.title, date: m.date.slice(0, 10), from, to: minutesOf(m.endTime) ?? (from ?? 0) + 60, place: m.location || '', who: [m.organizer, m.chairperson ?? '', ...(m.participants ?? [])], run: () => openIn('meetings', m.id) }); }
    for (const v of office.records.visit) if (['Waiting', 'Confirmed', 'Here now', 'Finished'].includes(text(v.status))) { const from = minutesOf(v.start); out.push({ id: 'v' + v.id, kind: 'Visitor', title: text(v.guest), date: text(v.date), from, to: minutesOf(v.end) ?? (from ?? 0) + 30, place: text(v.room) || text(v.subject), who: [text(v.host)], wait: text(v.status) === 'Waiting', run: () => openIn('visitors', v.id) }); }
    for (const l of letters) {
      if (l.archivedAt) continue;
      if (l.direction === 'Incoming' && l.dueDate && !['Sent', 'Completed', 'Archived', 'Closed'].includes(text(l.status))) out.push({ id: 'r' + l.id, kind: 'Reply due', title: l.subject, date: l.dueDate.slice(0, 10), from: null, to: 0, place: l.senderName || '', who: [l.assignTo || ''], run: () => openIn('incoming', l.id) });
      if (l.direction !== 'Incoming' && ['review', 'sign'].includes(letterStage(l))) { const day = (l.submittedAt || l.date || '').slice(0, 10); if (day) out.push({ id: 'd' + l.id, kind: 'Decision', title: l.subject, date: shift(day, ['High', 'Urgent'].includes(l.priority) ? 2 : 5), from: null, to: 0, place: 'Letter to sign', who: [office.signer?.username ?? ''], run: () => openLetter(l.id) }); }
    }
    for (const d of office.records.directive) if (directiveOpen(d)) out.push({ id: 'o' + d.id, kind: 'Directive', title: text(d.title), date: text(d.due), from: null, to: 0, place: office.nameOf(d.owner), who: [text(d.owner), text(d.asker)], run: () => openIn('directives', d.id) });
    for (const t of office.records.trip) if (['To answer', 'Accepted'].includes(text(t.status))) for (let day = text(t.from), i = 0; day <= (text(t.until) || text(t.from)) && i < 31; day = shift(day, 1), i++) out.push({ id: `t${t.id}${i}`, kind: 'Travel', title: text(t.title), date: day, from: null, to: 0, place: text(t.place), who: [text(t.person)], wait: text(t.status) === 'To answer', run: () => openIn('travel', t.id) });
    for (const d of documents as { id: string; name: string; validUntil?: string; status?: string }[]) if (d.validUntil && !['Archived', 'Rejected'].includes(text(d.status))) out.push({ id: 'x' + d.id, kind: 'Expiring', title: d.name, date: d.validUntil.slice(0, 10), from: null, to: 0, place: 'Document', who: [], run: () => openIn('documents', d.id) });
    for (const c of office.records.contract) if (text(c.end) && contractFace(c, office.today) !== 'Ended') out.push({ id: 'c' + c.id, kind: 'Expiring', title: text(c.title), date: text(c.end), from: null, to: 0, place: text(c.type), who: [text(c.owner)], run: () => openIn('contracts', c.id) });
    for (const t of tasks) if (t.dueDate && !['Cancelled', 'Completed'].includes(t.status)) out.push({ id: 'k' + t.id, kind: 'Task', title: t.title, date: t.dueDate.slice(0, 10), from: null, to: 0, place: 'My task', who: [office.me.username], run: () => {} });
    return out.sort((a, b) => `${a.date}${String(a.from ?? 9999).padStart(4, '0')}`.localeCompare(`${b.date}${String(b.from ?? 9999).padStart(4, '0')}`));
  }, [meetings, letters, documents, office, tasks]);
}
function useTasks() {
  const [tasks, setTasks] = useState<MyTask[]>([]);
  const load = useCallback(async () => { try { const r = await apiFetch('/api/my-tasks?scope=mine'); if (r.ok) setTasks(((await r.json()) as { tasks?: MyTask[] }).tasks ?? []); } catch { /* the list stays as it was */ } }, []);
  useEffect(() => { void load(); }, [load]);
  return { tasks, load };
}

/** The window that asks for an appointment, with the free times of the host's day. */
export const visitSections = (office: Office): FormSection[] => [{ legend: 'Visitor', fields: [
  { name: 'guest', label: 'Name of the visitor', required: true }, { name: 'company', label: 'Office or company' }, { name: 'phone', label: 'Phone' }, { name: 'people', label: 'How many people', kind: 'number' }, { name: 'subject', label: 'Reason of the visit', required: true, wide: true },
] }, { legend: 'Appointment', fields: [
  ...(office.office ? [{ name: 'host', label: 'With', kind: 'select' as const, options: office.names, required: true }] : []), { name: 'date', label: 'Date', kind: 'date', required: true }, timeField('start', 'Time'), { name: 'minutes', label: 'How long, in minutes', kind: 'select', options: ['15', '30', '45', '60', '90', '120'], required: true },
  { name: 'room', label: 'Room', kind: 'select', options: office.records.room.filter(r => r.open !== false).map(r => text(r.name)) }, { name: 'needs', label: 'To prepare', kind: 'select', multiple: true, options: ['Parking', 'Coffee', 'Screen', 'Interpreter', 'Gift'] },
] }];
const visitBody = (office: Office, v: Record<string, string>) => ({ ...v, host: v.host ? office.userOf(v.host) : office.me.username, needs: listOf(v.needs) });

/* ── Calendar ──────────────────────────────────────────────────────────── */

const FIRST = 8, LAST = 16;
export function CalendarTab() {
  const office = useOffice(), { currentUser } = useAdmin(), { say, toast } = useSay(), { tasks, load } = useTasks();
  const all = useDiary(tasks);
  const [view, setView] = useState<'Week' | 'Month' | 'Agenda'>('Week');
  const [day, setDay] = useState('');
  const [whose, setWhose] = useState('Everything');
  const [hidden, setHidden] = useState<Kind[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [newTask, setNewTask] = useState('');
  const at = day || office.today;
  const mine = (i: DayItem) => i.who.some(w => isMe(currentUser, w)), gm = (i: DayItem) => !!office.signer && i.who.some(w => isMe(office.signer, w));
  const shown = all.filter(i => !hidden.includes(i.kind) && (whose === 'Everything' || (whose === 'Mine' ? mine(i) : gm(i))));
  const on = (d: string) => shown.filter(i => i.date === d);
  const start = monday(at), week = Array.from({ length: 5 }, (_, i) => shift(start, i)), weekend = [shift(start, 5), shift(start, 6)];
  const first = at.slice(0, 8) + '01', grid0 = monday(first), monthDays = Array.from({ length: 42 }, (_, i) => shift(grid0, i)).filter((_, i, list) => i < 35 || list[35].slice(0, 7) === at.slice(0, 7));
  const move = (n: number) => setDay(view === 'Month' ? new Date(Date.UTC(+at.slice(0, 4), +at.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10) : shift(at, n * (view === 'Week' ? 7 : 14)));
  const today = all.filter(i => i.date === office.today), week7 = all.filter(i => i.date >= office.today && i.date <= shift(office.today, 7));
  const replies = all.filter(i => i.kind === 'Reply due'), decisions = all.filter(i => i.kind === 'Decision'), ending = all.filter(i => i.kind === 'Expiring' && i.date >= office.today && i.date <= shift(office.today, 30)), open = tasks.filter(t => !['Completed', 'Cancelled'].includes(t.status));
  const range = view === 'Month' ? monthDays : view === 'Week' ? [...week, ...weekend] : Array.from({ length: 14 }, (_, i) => shift(at, i));
  const rangeItems = shown.filter(i => i.date >= range[0] && i.date <= range[range.length - 1]);
  const title = view === 'Month' ? new Date(at + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : `${short(range[0])} to ${short(view === 'Week' ? week[4] : range[13])}`;
  const save = (format: 'xlsx' | 'pdf') => downloadReportTable({ title: `Calendar, ${title}`, subtitle: 'Administration', headers: ['Date', 'Time', 'Kind', 'Subject', 'Place'], rows: rangeItems.map(i => [i.date, i.from === null ? '—' : timeText(i.from), i.kind, i.title, i.place || '—']), meta: [{ label: 'Items', value: String(rangeItems.length) }], orientation: 'portrait' }, format, 'Administration');
  const ask4 = office.records.visit.filter(v => text(v.status) === 'Waiting' && (hosts(v, office.me) || office.office));
  const timed = [...today].filter(i => i.from !== null);
  const clash = all.filter(i => i.from !== null && i.date >= office.today && ['Meeting', 'Visitor'].includes(i.kind)).flatMap((a, k, list) => list.slice(k + 1).filter(b => b.date === a.date && b.from! < a.to && a.from! < b.to && a.who.some(w => w && b.who.some(x => office.nameOf(x) === office.nameOf(w)))).map(b => ({ a, b, who: office.nameOf(a.who.find(w => w && b.who.some(x => office.nameOf(x) === office.nameOf(w)))) }))).slice(0, 3);
  const full = replies.filter(r => r.date >= office.today).reduce<Record<string, number>>((m, r) => { m[r.date] = (m[r.date] || 0) + 1; return m; }, {}), heavy = Object.entries(full).filter(([, n]) => n >= 3)[0];
  const coming = shown.filter(i => i.date > office.today && ['Travel', 'Expiring', 'Meeting', 'Visitor'].includes(i.kind)).filter((i, k, list) => list.findIndex(x => x.kind === i.kind && x.title === i.title) === k).slice(0, 5);
  const add = async () => { if (!newTask.trim()) return; const r = await apiFetch('/api/my-tasks', { method: 'POST', body: JSON.stringify({ title: newTask.trim(), dueDate: at >= office.today ? at : office.today, startDate: office.today, priority: 'Medium', dept: 'Administration' }) }); if (r.ok) { setNewTask(''); say({ message: 'Task added' }); void load(); } else say({ error: 'The task could not be saved.' }); };
  const finish = async (t: MyTask) => { const r = await apiFetch(`/api/my-tasks/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'Completed', progress: 100 }) }); say(r.ok ? { message: 'Task done' } : { error: 'The task could not be updated.' }); void load(); };
  const chip = (i: DayItem) => <button key={i.id} type="button" className={`dk-ev ${toneOf(i.kind)}${i.wait ? ' wait' : ''}`} style={{ position: 'static', width: '100%', height: 'auto' }} title={`${i.kind} · ${i.title}`} onClick={i.run}><b>{i.title}</b>{i.from !== null ? `${timeText(i.from)} · ` : ''}{i.kind}</button>;
  const untimed = week.map(d => on(d).filter(i => i.from === null)), weekendItems = weekend.flatMap(on);
  return (
    <OpenTab view="calendar" buttons={[{ label: 'Excel', icon: 'file', run: () => void save('xlsx') }, { label: 'PDF', icon: 'file', run: () => void save('pdf') }, { label: 'New appointment', icon: 'user', run: () => go('visitors', { add: '1' }) }, { label: 'New meeting', icon: 'plus', primary: true, run: () => go('meetings', { add: '1' }) }]} kpis={[
      { label: 'Today', value: String(today.length), note: 'Meetings, visits, deadlines', tone: 'ok', icon: 'cal' }, { label: 'This week', value: String(week7.length), note: 'Next 7 days', tone: 'ok', icon: 'list' }, { label: 'Replies due', value: String(replies.length), note: `${replies.filter(i => i.date < office.today).length} late`, tone: replies.some(i => i.date < office.today) ? 'cr' : 'at', icon: 'mail' },
      { label: 'Decisions due', value: String(decisions.length), note: 'Letters to sign', tone: 'at', icon: 'checks' }, { label: 'Expiring', value: String(ending.length), note: 'Papers, next 30 days', tone: ending.length ? 'at' : 'ok', icon: 'clock' }, { label: 'My tasks', value: String(open.length), note: `${open.filter(t => t.dueDate && t.dueDate.slice(0, 10) < office.today).length} overdue`, tone: 'ok', icon: 'check' },
    ]}>
      <div className="dk-g">
        <Card icon="cal" span="s9" title={title} sub="It fills itself from letters, meetings, visitors, travel and papers" side={<div className="dk-r"><button type="button" className="btn btn-secondary btn-xs" aria-label="Before" onClick={() => move(-1)}><Icon name="left" size={15} /></button><button type="button" className="btn btn-secondary btn-xs" onClick={() => setDay('')}>Today</button><button type="button" className="btn btn-secondary btn-xs" aria-label="After" onClick={() => move(1)}><Icon name="right" size={15} /></button></div>}>
          <div className="dk-r"><div className="dk-seg" role="group" aria-label="Whose calendar">{['Everything', ...(office.signer ? ['General Manager'] : []), 'Mine'].map(w => <button key={w} type="button" className={whose === w ? 'on' : ''} aria-pressed={whose === w} onClick={() => setWhose(w)}>{w}</button>)}</div><span className="sp" /><div className="dk-seg" role="group" aria-label="View">{(['Week', 'Month', 'Agenda'] as const).map(v => <button key={v} type="button" className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}</div></div>
          <div className="dk-r">{KINDS.map(k => { const off = hidden.includes(k.kind), n = rangeItems.filter(i => i.kind === k.kind).length; return <button key={k.kind} type="button" aria-pressed={!off} className="dk-ch" style={{ padding: '4px 10px', fontSize: 12, ...(off ? { opacity: .55, textDecoration: 'line-through' } : {}) }} onClick={() => setHidden(h => (off ? h.filter(x => x !== k.kind) : [...h, k.kind]))}><i className={`dk-dot ${k.tone}`} />{k.kind}{n ? ` ${n}` : ''}</button>; })}</div>
          {view === 'Week' ? <>
            <div className="dk-cal" style={{ '--n': 5, '--hh': '66px' } as CSSProperties}>
              <div className="h" />{week.map(d => <button key={d} type="button" className={`h${d === office.today ? ' on' : ''}`} onClick={() => setDay(d)}>{weekday(d)} {Number(d.slice(8))}</button>)}
              {untimed.some(l => l.length) ? <><div className="t all">All day</div>{week.map((d, i) => <div key={d} className="d all">{untimed[i].slice(0, 3).map(chip)}{untimed[i].length > 3 ? <button type="button" className="dk-more" onClick={() => { setDay(d); setView('Agenda'); }}>+{untimed[i].length - 3} more</button> : null}</div>)}</> : null}
              <div className="t">{Array.from({ length: LAST - FIRST }, (_, i) => <span key={i} style={{ top: `calc(var(--hh) * ${i})` }}>{String(FIRST + i).padStart(2, '0')}:00</span>)}</div>
              {week.map(d => { const list = on(d).filter(i => i.from !== null); return <div key={d} className="d" style={{ height: `calc(var(--hh) * ${LAST - FIRST})` }}>
                {list.map(i => { const together = list.filter(x => x.from! < i.to && i.from! < x.to), n = together.length, k = together.indexOf(i), a = Math.max(FIRST * 60, Math.min(LAST * 60 - 30, i.from!)), b = Math.min(LAST * 60, Math.max(a + 30, i.to)); return <button key={i.id} type="button" className={`dk-ev ${toneOf(i.kind)}${i.wait ? ' wait' : ''}${b - a < 45 ? ' s' : ''}`} title={`${timeText(i.from!)} to ${timeText(i.to)} · ${i.title}`} style={{ top: `calc(var(--hh) * ${(a - FIRST * 60) / 60} + 2px)`, height: `calc(var(--hh) * ${(b - a) / 60} - 4px)`, insetInlineStart: `calc(${(k / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` }} onClick={i.run}><b>{i.title}</b><span>{timeText(i.from!)}{i.place ? ` · ${i.place}` : ''}</span></button>; })}
              </div>; })}
            </div>
            {weekendItems.length ? <div className="dk-r"><small>Weekend</small>{weekendItems.slice(0, 5).map(i => <button key={i.id} type="button" className="dk-ch" onClick={i.run}>{weekday(i.date)} · {i.title}</button>)}</div> : null}
          </> : view === 'Month' ? (
            <div className="dk-month">{monthDays.slice(0, 7).map(d => <b key={d}>{weekday(d)}</b>)}{monthDays.map(d => { const list = on(d); return <div key={d} className={`${d.slice(0, 7) === at.slice(0, 7) ? '' : 'off'}${d === office.today ? ' on' : ''}`}><button type="button" className="n" aria-label={`${short(d)}: ${count(list.length, 'item')}`} onClick={() => { setDay(d); setView('Week'); }}>{Number(d.slice(8))}</button>{list.slice(0, 3).map(i => <button key={i.id} type="button" className={`dk-ev ${toneOf(i.kind)}`} title={i.title} onClick={i.run}>{i.from !== null ? timeText(i.from) + ' ' : ''}{i.title}</button>)}{list.length > 3 ? <button type="button" className="dk-more" onClick={() => { setDay(d); setView('Agenda'); }}>+{list.length - 3} more</button> : null}</div>; })}</div>
          ) : rangeItems.length ? <Lines items={rangeItems.slice(0, 60).map(i => ({ key: i.id, icon: KINDS.find(k => k.kind === i.kind)!.icon, tone: toneOf(i.kind), title: i.title, text: `${weekday(i.date)} ${short(i.date)}${i.from !== null ? ` · ${timeText(i.from)}` : ''}${i.place ? ` · ${i.place}` : ''}`, pill: i.kind, pillTone: toneOf(i.kind), run: i.run }))} /> : <Nothing icon="cal" title="Nothing in the next 14 days" text="Choose another day, or plan a meeting." />}
        </Card>
        <div className="dk-col s3">
          <Card icon="user" title="Waiting for a yes" sub="People who ask for time" span="">{ask4.length ? <Lines items={ask4.slice(0, 3).map(v => ({ key: v.id, mark: initials(v.guest), title: text(v.guest), text: `${short(v.date)}, ${text(v.start)} · ${office.nameOf(v.host)}`, run: () => openIn('visitors', v.id), action: 'Yes', primary: true, onAction: () => void office.act('visit.confirm', { id: v.id }, 'Visitor confirmed').then(say) }))} /> : <Nothing icon="check" title="Nobody is waiting" text="Requests for an appointment come here." />}</Card>
          <Card icon="sparkle" title="The ERP sees" span=""><Lines items={[
            ...clash.map((c, i) => ({ key: 'c' + i, icon: 'alert' as const, tone: 'cr' as Tone, title: `${c.who} is in two places`, text: `${short(c.a.date)}, ${timeText(c.a.from!)}: ${c.a.title} and ${c.b.title}`, run: c.b.run })),
            ...(heavy ? [{ key: 'h', icon: 'mail' as const, tone: 'at' as Tone, title: `${heavy[1]} replies on one day`, text: `${short(heavy[0])}. Answer one earlier`, run: () => { setDay(heavy[0]); setView('Agenda'); } }] : []),
            ...(!clash.length && !heavy ? [{ key: 'ok', icon: 'check' as const, tone: 'ok' as Tone, title: 'No clash in the diary', text: timed.length ? `First today at ${timeText(timed[0].from!)}` : 'No fixed time today' }] : []),
            ...(office.away.length ? [{ key: 'a', icon: 'users' as const, tone: 'at' as Tone, title: `${count(office.away.length, 'manager')} away`, text: office.away.map(a => a.name).slice(0, 3).join(', ') }] : []),
          ]} /></Card>
          <Card icon="check" title="To-do" sub="Your own tasks" span="">
            {open.length ? <Lines items={[...open].sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9')).slice(0, 4).map(t => ({ key: t.id, icon: 'check', tone: 'ok', title: t.title, text: dueText(t.dueDate, office.today), action: 'Done', onAction: () => void finish(t) }))} /> : <Nothing icon="check" title="No task" text="Write one below. It gets the day you are looking at." />}
            <form className="dk-r" style={{ flexWrap: 'nowrap', marginTop: 'auto' }} onSubmit={e => { e.preventDefault(); void add(); }}><input className="dk-in" aria-label="New task" placeholder="Add a task" value={newTask} onChange={e => setNewTask(e.target.value)} /><button className="btn btn-primary btn-xs" disabled={!newTask.trim()}>Add</button></form>
          </Card>
          <Card icon="clock" title="Coming up" span="">{coming.length ? <Lines items={coming.map(i => ({ key: i.id, icon: KINDS.find(k => k.kind === i.kind)!.icon, tone: toneOf(i.kind), title: i.title, text: `${short(i.date)} · ${i.kind}`, run: i.run }))} /> : <Nothing icon="cal" title="Nothing planned" text="Travel, meetings and papers that end are shown here." />}</Card>
        </div>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </OpenTab>
  );
}

/* ── Appointments and visitors ─────────────────────────────────────────── */

const VISIT_TONE: Record<string, Tone> = { Waiting: 'at', Confirmed: 'ok', 'Here now': 'in', Finished: 'nu', 'Did not come': 'cr', Declined: 'cr', Cancelled: 'nu' };
const clock = (iso: unknown) => (text(iso) ? new Date(text(iso)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }) : '—');
export function VisitorsTab() {
  const office = useOffice(), { say, toast } = useSay();
  const rows = office.records.visit, face = (v: OfficeRow) => text(v.status);
  const [at, setAt] = useState('');
  const [want, setWant] = useState({ host: '', date: '', minutes: 30 });
  const [ask, setAsk] = useState<Ask | null>(null);
  const today = rows.filter(v => text(v.date) === office.today && ['Confirmed', 'Here now', 'Finished', 'Waiting'].includes(face(v))).sort((a, b) => text(a.start).localeCompare(text(b.start)));
  const next = rows.filter(v => text(v.date) > office.today && ['Waiting', 'Confirmed'].includes(face(v))).sort((a, b) => (text(a.date) + text(a.start)).localeCompare(text(b.date) + text(b.start)));
  const here = rows.filter(v => face(v) === 'Here now'), waiting = rows.filter(v => face(v) === 'Waiting');
  const week = [monday(office.today), shift(monday(office.today), 6)], month = office.today.slice(0, 7);
  const waits = rows.filter(v => text(v.arrivedAt)).map(v => { const n = minutesOf(clock(v.arrivedAt)); return n === null ? null : n - (minutesOf(v.start) ?? n); }).filter((n): n is number => n !== null);
  const late = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  const pass = rows.find(v => v.id === at) ?? here[0] ?? today.find(v => face(v) === 'Confirmed') ?? rows.find(v => face(v) === 'Confirmed');
  const qr = useQr(pass && typeof window !== 'undefined' ? `${window.location.origin}/administration/visitors?open=${pass.id}` : '');
  const host = want.host || office.signer?.username || office.me.username, date = want.date || shift(office.today, 1);
  const diary = useDiary();
  const busy = diary.filter(i => i.date === date && i.from !== null && i.who.some(w => office.nameOf(w) === office.nameOf(host))).map(i => ({ id: i.id, room: 'host', date, from: i.from!, to: i.to, title: i.title, kind: 'visit' as const }));
  const free = freeTimes(busy, 'host', date, want.minutes, 9 * 60, 15 * 60);
  const asked = (time: string): Ask => ({ title: `Appointment with ${office.nameOf(host)}`, note: `${short(date)}, ${time}, ${want.minutes} minutes`, submit: 'Save appointment', fields: [{ name: 'guest', label: 'Name of the visitor', required: true }, { name: 'company', label: 'Office or company' }, { name: 'subject', label: 'Reason of the visit', required: true }, { name: 'people', label: 'How many people', kind: 'number', value: '1' }, { name: 'phone', label: 'Phone' }, { name: 'room', label: 'Room', kind: 'select', options: office.records.room.filter(r => r.open !== false && freeTimes(office.slots, text(r.name), date, want.minutes, 0, 1440).includes(time)).map(r => text(r.name)) }], run: async v => { const r = await office.act('visit.save', { ...v, host, date, start: time, minutes: want.minutes }, host === office.me.username ? 'Appointment saved' : 'Sent to the host for a yes'); if (!r.error) say(r); return r; } });
  const print = () => { if (!pass) return; const w = window.open('', '_blank', 'width=520,height=420'); if (!w) { say({ error: 'Allow the new window, then try again.' }); return; } const safe = (x: unknown) => text(x).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`); w.document.write(`<title>Visitor ${safe(pass.code)}</title><style>body{font:16px Arial,sans-serif;padding:24px}div{border:2px solid #005172;border-radius:16px;padding:20px;display:flex;gap:20px;align-items:center;width:420px}h1{margin:4px 0;font-size:24px}p{margin:4px 0}</style><div><section><p>VISITOR</p><h1>${safe(pass.guest)}</h1><p>${safe(pass.company)}</p><p>${safe(short(pass.date))} · ${safe(pass.start)}${text(pass.room) ? ' · ' + safe(pass.room) : ''}</p><p>${safe(office.nameOf(pass.host))}</p><p><b>${safe(pass.code)}</b></p></section><img width="120" height="120" src="${qr}"></div>`); w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 250); };
  const sections = visitSections(office);
  const config: PageConfig<OfficeRow> = {
    title: 'Visitors', purpose: 'Administration · who comes, to whom, and when', crumb: 'Visitors', home: HOME, icon: 'users', idOf: v => v.id, detailRef: v => v.code, detailTitle: v => text(v.guest), statusOf: face, statusTone: VISIT_TONE, emptyText: 'No visitors yet', listTitle: 'Appointments and visitor log', dateOf: v => text(v.date), searchText: v => [v.code, v.guest, v.company, v.subject, office.nameOf(v.host), v.phone, face(v)].join(' '),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'guest', label: 'Visitor' }, { key: 'company', label: 'Office', value: v => text(v.company) || '—' }, { key: 'subject', label: 'Reason', clamp: true }, { key: 'host', label: 'With', kind: 'person', value: v => office.nameOf(v.host) }, { key: 'date', label: 'Date', kind: 'date' }, { key: 'time', label: 'Time', value: v => text(v.start) }, { key: 'inout', label: 'In and out', value: v => (text(v.arrivedAt) ? `${clock(v.arrivedAt)} · ${clock(v.leftAt)}` : '—') }, { key: 'people', label: 'People', kind: 'num', value: v => String(v.people ?? 1) }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => [
      { label: 'Today', value: String(today.length), note: `${here.length} here, ${today.filter(v => face(v) === 'Finished').length} left`, tone: 'ok', icon: 'cal' }, { label: 'Waiting for approval', value: String(waiting.length), note: 'The host answers', tone: 'at', icon: 'clock', tab: 'Waiting' }, { label: 'In the building', value: String(here.reduce((n, v) => n + (Number(v.people) || 1), 0)), note: 'Visitors now', tone: 'in', icon: 'users', tab: 'Here now' },
      { label: 'This week', value: String(rows.filter(v => text(v.date) >= week[0] && text(v.date) <= week[1] && !['Declined', 'Cancelled'].includes(face(v))).length), note: 'Monday to Sunday', tone: 'ok', icon: 'list' }, { label: 'Arrival', value: late === null ? '—' : late > 0 ? `${late} min late` : late < 0 ? `${-late} min early` : 'On time', note: late === null ? 'Nobody has arrived yet' : 'On average', tone: 'ok', icon: 'chart' }, { label: 'Did not come', value: String(rows.filter(v => face(v) === 'Did not come' && text(v.date).startsWith(month)).length), note: 'This month', tone: 'nu', icon: 'undo' },
    ],
    tabs: ['Waiting', 'Confirmed', 'Here now', 'Finished', 'Did not come', 'Declined'].map(label => ({ label, match: (v: OfficeRow) => face(v) === label })), filters: [{ key: 'host', label: 'With', value: v => office.nameOf(v.host) }, { key: 'org', label: 'Office', value: v => text(v.company) || '—' }],
    flow: ['Waiting', 'Confirmed', 'Here now', 'Finished'], detailTop: v => codeTop(v.code, `${text(v.guest)} · ${short(v.date)}`, 'visitors', v.id), more: v => [['Phone', text(v.phone) || '—'], ['Room', text(v.room) || '—'], ['How long', `${v.minutes} minutes`], ['To prepare', listOf(v.needs).join(', ') || '—'], ['Badge', text(v.badge) || '—'], ['Asked by', text(v.createdByName) || '—']], history: historyOf,
    actions: [
      { label: 'Confirm', tone: 'primary', show: v => face(v) === 'Waiting' && (hosts(v, office.me) || office.office), run: v => office.act('visit.confirm', { id: v.id }, 'Visitor confirmed') }, { label: 'Arrived', tone: 'primary', show: v => face(v) === 'Confirmed' && text(v.date) === office.today && office.office, ask: { title: 'The visitor is here', submit: 'Arrived', note: 'The host is told at once.', fields: [{ name: 'badge', label: 'Badge number' }] }, run: (v, x) => office.act('visit.arrive', { id: v.id, ...x }, 'The host was told') },
      { label: 'Left', tone: 'primary', show: v => face(v) === 'Here now' && office.office, run: v => office.act('visit.leave', { id: v.id }, 'The visitor left') }, { label: 'Show the pass', show: v => ['Confirmed', 'Here now'].includes(face(v)), run: v => { setAt(v.id); return { message: 'The pass is shown on top of the page' }; } }, { label: 'Did not come', show: v => face(v) === 'Confirmed' && text(v.date) <= office.today && office.office, run: v => office.act('visit.missed', { id: v.id }, 'Saved') },
      { label: 'Decline', tone: 'danger', show: v => ['Waiting', 'Confirmed'].includes(face(v)) && (hosts(v, office.me) || office.office), ask: { title: 'Decline the visit', submit: 'Decline', fields: [{ name: 'reason', label: 'Reason', required: true, wide: true }] }, run: (v, x) => office.act('visit.decline', { id: v.id, ...x }, 'Declined') },
    ],
    canEdit: v => ['Waiting', 'Confirmed', 'Declined'].includes(face(v)) && text(v.date) >= office.today && (office.office || hosts(v, office.me)), edit: { title: 'Change the appointment', submit: 'Save', sections, values: v => ({ guest: text(v.guest), company: text(v.company), phone: text(v.phone), people: text(v.people), subject: text(v.subject), host: office.labelOf(v.host), date: text(v.date), start: text(v.start), minutes: text(v.minutes), room: text(v.room), needs: listOf(v.needs).join(', ') }), onSave: (v, x) => office.act('visit.save', { id: v.id, ...visitBody(office, x) }) },
    createLabel: 'New appointment', createPreset: { date: office.today, start: '10:00', minutes: '30', people: '1', ...(office.office && office.signer ? { host: office.labelOf(office.signer.username) } : {}) }, onCreate: () => {}, form: { title: 'New appointment', sections, submit: 'Save appointment', flowNote: 'The host says yes, then reception sees it', onSubmit: x => office.act('visit.save', visitBody(office, x), 'Appointment saved') },
  };
  const panels = (
    <div className="dk-g">
      <Card icon="user" span="s4" title="Ask for time" sub="Free times come from the calendar">
        <div className="dk-2"><label className="dk-f">With<select className="dk-in" value={office.labelOf(host)} disabled={!office.office} onChange={e => setWant({ ...want, host: office.userOf(e.target.value) })}>{office.names.length ? office.names.map(n => <option key={n}>{n}</option>) : <option>{office.nameOf(host)}</option>}</select></label><label className="dk-f">Day<input type="date" className="dk-in" min={office.today} value={date} onChange={e => e.target.value && setWant({ ...want, date: e.target.value })} /></label></div>
        <div className="dk-r"><small>How long</small><div className="dk-seg" role="group" aria-label="How long">{[15, 30, 60].map(n => <button key={n} type="button" className={want.minutes === n ? 'on' : ''} aria-pressed={want.minutes === n} onClick={() => setWant({ ...want, minutes: n })}>{n} min</button>)}</div></div>
        <div className="dk-r">{free.length ? free.slice(0, 10).map(t => <button key={t} type="button" className="dk-ch" onClick={() => setAsk(asked(t))}>{t}</button>) : <small>No free time on this day</small>}</div>
      </Card>
      <Card icon="users" span="s4" title="Reception now" sub="Press Arrived. The host is told">
        {today.length ? <Lines items={today.slice(0, 5).map(v => ({ key: v.id, mark: text(v.start), title: text(v.guest), text: `${count(Number(v.people) || 1, 'person', 'people')} · ${text(v.room) || office.nameOf(v.host)}`, run: () => setAt(v.id), ...(office.office && face(v) === 'Confirmed' ? { action: 'Arrived', primary: true, onAction: () => void office.act('visit.arrive', { id: v.id }, 'The host was told').then(say) } : office.office && face(v) === 'Here now' ? { action: 'Left', onAction: () => void office.act('visit.leave', { id: v.id }, 'The visitor left').then(say) } : { pill: face(v), pillTone: VISIT_TONE[face(v)] }) }))} /> : <Nothing icon="users" title="No visitor today" text="Confirmed visitors of the day stand here for reception." />}
        {today.length < 3 && next.length ? <><small>Coming next</small><Lines items={next.slice(0, 4 - today.length).map(v => ({ key: v.id, mark: initials(v.guest), title: text(v.guest), text: `${short(v.date)}, ${text(v.start)} · ${office.nameOf(v.host)}`, pill: face(v), pillTone: VISIT_TONE[face(v)], run: () => setAt(v.id) }))} /></> : null}
      </Card>
      <Card icon="qr" span="s4" title="Visitor pass" sub="Print it, or show it at the gate" spread>
        {pass ? <><div className="dk-pass"><div><small>Visitor · {shortCode(pass.code)}</small><b>{text(pass.guest)}</b><span>{text(pass.company) || text(pass.subject)}</span><span>{short(pass.date)} · {text(pass.start)}{text(pass.room) ? ` · ${text(pass.room)}` : ''}</span></div>{qr ? <img src={qr} alt="QR code of the pass" /> : null}</div>
          <div className="dk-r">{listOf(pass.needs).map(n => <span key={n} className="pill in">{n}</span>)}<span className={`pill ${VISIT_TONE[face(pass)]}`}>{face(pass)}</span><span className="sp" /><button type="button" className="btn btn-secondary btn-xs" onClick={print}><Icon name="printer" />Print</button></div></> : <Nothing icon="qr" title="No pass yet" text="A confirmed visitor gets a pass with a QR code." />}
      </Card>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="visitors" panels={panels} trend={{ Today: { spark: sixMonths(rows.map(v => v.date), office.today) } }}><ProtoV2 label="Visitors"><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}

/* ── Travel, invitations and gifts ─────────────────────────────────────── */

const TRIP_TONE: Record<string, Tone> = { 'To answer': 'at', Accepted: 'ok', Finished: 'nu', Declined: 'cr' };
const ITEM_ICON: Record<string, string> = { 'Car and driver': 'Who drives, and when', Hotel: 'Booked for every night', Speech: 'Written and read', Cover: 'Who decides meanwhile', Gift: 'Ready to take along', Papers: 'Invitation, programme, contacts' };
export function TravelTab() {
  const office = useOffice(), { say, toast } = useSay();
  const rows = office.records.trip, gifts = office.records.gift, face = (t: OfficeRow) => text(t.status);
  const [at, setAt] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const accepted = rows.filter(t => face(t) === 'Accepted').sort((a, b) => text(a.from).localeCompare(text(b.from))), answer = rows.filter(t => face(t) === 'To answer').sort((a, b) => (text(a.answerBy) || text(a.from)).localeCompare(text(b.answerBy) || text(b.from)));
  const one = rows.find(t => t.id === at) ?? accepted[0] ?? answer[0];
  const items = (one?.items as Record<string, boolean> | undefined) ?? {};
  const clash = (t: OfficeRow) => rows.find(o => o.id !== t.id && ['Accepted', 'To answer'].includes(face(o)) && text(o.person) === text(t.person) && text(o.from) <= (text(t.until) || text(t.from)) && text(t.from) <= (text(o.until) || text(o.from)));
  const may = (t: OfficeRow) => office.office || isMe(office.me, t.person);
  const days = (t: OfficeRow) => (text(t.until) && text(t.until) !== text(t.from) ? `${short(t.from)} to ${short(t.until)}` : short(t.from));
  const reports = rows.filter(t => face(t) === 'Accepted' && (text(t.until) || text(t.from)) < office.today), covered = accepted.filter(t => (t.items as Record<string, boolean> | undefined)?.Cover);
  const year = office.today.slice(0, 4);
  const sections: FormSection[] = [{ legend: 'Invitation or trip', fields: [{ name: 'title', label: 'Event or trip', required: true, wide: true }, { name: 'org', label: 'Who invites' }, { name: 'place', label: 'Place' }, { name: 'person', label: 'Who is invited', kind: 'select', options: office.names, required: true }, { name: 'answerBy', label: 'Answer by', kind: 'date' }, { name: 'from', label: 'First day', kind: 'date', required: true }, { name: 'until', label: 'Last day', kind: 'date' }, { name: 'note', label: 'Details', kind: 'textarea', wide: true }, { name: 'files', label: 'Files', kind: 'file', wide: true }] }];
  const body = (v: Record<string, string>) => ({ ...v, person: office.userOf(v.person), files: pickedFiles(v.files) });
  const giftAsk = (): Ask => ({ title: 'Write a gift down', submit: 'Save gift', note: 'Kept for the yearly report.', fields: [{ name: 'title', label: 'What it is', required: true }, { name: 'way', label: 'Given or received', kind: 'select', options: ['Given', 'Received'], required: true, value: 'Received' }, { name: 'party', label: 'Who with', required: true }, { name: 'value', label: 'Value in AED', kind: 'number' }, { name: 'date', label: 'Date', kind: 'date', value: office.today }, { name: 'place', label: 'Where it is kept' }], run: async v => { const r = await office.act('gift.save', v, 'Gift saved'); if (!r.error) say(r); return r; } });
  const passOn = (t: OfficeRow): Ask => ({ title: 'Send somebody', submit: 'Send', note: text(t.title), fields: [{ name: 'to', label: 'Who goes', kind: 'select', required: true, options: office.names }], run: async v => { const r = await office.act('trip.delegate', { id: t.id, to: office.userOf(v.to) }, 'Passed on'); if (!r.error) say(r); return r; } });
  const config: PageConfig<OfficeRow> = {
    title: 'Travel and invitations', purpose: 'Administration · answer, prepare, report', crumb: 'Travel', home: HOME, icon: 'globe', idOf: t => t.id, detailRef: t => t.code, detailTitle: t => text(t.title), statusOf: face, statusTone: TRIP_TONE, emptyText: 'No invitations yet', listTitle: 'Travel and invitations', dateOf: t => text(t.from), searchText: t => [t.code, t.title, t.org, t.place, office.nameOf(t.person), face(t)].join(' '),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'title', label: 'Event', clamp: true }, { key: 'org', label: 'From', value: t => text(t.org) || '—' }, { key: 'days', label: 'When', value: days }, { key: 'place', label: 'Place', value: t => text(t.place) || '—' }, { key: 'person', label: 'Who goes', kind: 'person', value: t => office.nameOf(t.person) }, { key: 'clash', label: 'Clash', value: t => (['Accepted', 'To answer'].includes(face(t)) && clash(t) ? `With ${shortCode(clash(t)!.code)}` : '—') }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => [
      { label: 'Trips planned', value: String(accepted.filter(t => (text(t.until) || text(t.from)) >= office.today).length), note: accepted[0] ? `Next: ${short(accepted[0].from)}` : 'Nothing planned', tone: 'in', icon: 'globe', tab: 'Accepted' }, { label: 'To answer', value: String(answer.length), note: 'Invitations', tone: 'at', icon: 'mail', tab: 'To answer' }, { label: 'Answer by', value: answer[0] ? short(text(answer[0].answerBy) || text(answer[0].from)) : '—', note: answer[0] ? text(answer[0].title) : 'Nothing waits', tone: answer.length ? 'cr' : 'ok', icon: 'clock' },
      { label: 'Cover chosen', value: accepted.length ? `${covered.length} of ${accepted.length}` : '—', note: 'Accepted trips', tone: 'at', icon: 'users' }, { label: 'Gifts', value: String(gifts.filter(g => text(g.date).startsWith(year)).length), note: 'Given and received this year', tone: 'ok', icon: 'star' }, { label: 'Trip reports', value: String(reports.length), note: 'Still to write', tone: reports.length ? 'at' : 'ok', icon: 'file' },
    ],
    tabs: ['To answer', 'Accepted', 'Finished', 'Declined'].map(label => ({ label, match: (t: OfficeRow) => face(t) === label })), filters: [{ key: 'who', label: 'Who goes', value: t => office.nameOf(t.person) }], flow: ['To answer', 'Accepted', 'Finished'],
    detailTop: t => codeTop(t.code, text(t.title), 'travel', t.id), more: t => [['Days', days(t)], ['Answer by', short(t.answerBy)], ['In place of', text(t.insteadOf) ? office.nameOf(t.insteadOf) : '—'], ['Ready', TRIP_ITEMS.filter(i => (t.items as Record<string, boolean> | undefined)?.[i]).join(', ') || 'Nothing yet'], ['Details', text(t.note) || '—'], ['Report', text(t.report) || '—']], history: historyOf, documents: t => documentsOf(office, t.id),
    actions: [
      { label: 'Accept', tone: 'primary', show: t => face(t) === 'To answer' && may(t), run: t => office.act('trip.accept', { id: t.id }, 'Accepted') }, { label: 'Send somebody', show: t => ['To answer', 'Accepted'].includes(face(t)) && may(t), ask: { title: 'Send somebody', submit: 'Send', fields: [{ name: 'to', label: 'Who goes', kind: 'select', options: office.names, required: true }] }, run: (t, v) => office.act('trip.delegate', { id: t.id, to: office.userOf(v!.to) }, 'Passed on') },
      { label: 'Write the report', tone: 'primary', show: t => face(t) === 'Accepted' && text(t.from) <= office.today && may(t), ask: { title: 'Trip report', submit: 'Finish', fields: [{ name: 'report', label: 'What came out of it', kind: 'textarea', required: true, wide: true }] }, run: (t, v) => office.act('trip.finish', { id: t.id, ...v }, 'Report saved') }, { label: 'Prepare', show: t => face(t) === 'Accepted', run: t => { setAt(t.id); return { message: 'Shown on top of the page' }; } },
      { label: 'Decline', tone: 'danger', show: t => ['To answer', 'Accepted'].includes(face(t)) && may(t), ask: { title: 'Decline', submit: 'Decline', fields: [{ name: 'reason', label: 'Reason', wide: true }] }, run: (t, v) => office.act('trip.decline', { id: t.id, ...v }, 'Declined') },
    ],
    createLabel: 'Add an invitation', createPreset: { from: shift(office.today, 14), ...(office.signer ? { person: office.labelOf(office.signer.username) } : {}) },
    ...(office.office ? { onCreate: () => {}, form: { title: 'Invitation or trip', sections, submit: 'Save', flowNote: 'The person is told and answers', onSubmit: (v: Record<string, string>) => office.act('trip.save', body(v), 'Invitation saved') }, canEdit: (t: OfficeRow) => ['To answer', 'Accepted'].includes(face(t)), edit: { title: 'Change it', submit: 'Save', sections, values: (t: OfficeRow) => ({ title: text(t.title), org: text(t.org), place: text(t.place), person: office.labelOf(t.person), answerBy: text(t.answerBy), from: text(t.from), until: text(t.until), note: text(t.note) }), onSave: (t: OfficeRow, v: Record<string, string>) => office.act('trip.save', { id: t.id, ...body(v) }) } } : {}),
  };
  const step = !one ? 0 : face(one) === 'To answer' ? 1 : face(one) === 'Finished' ? 5 : text(one.from) > office.today ? TRIP_ITEMS.every(i => items[i]) ? 3 : 2 : (text(one.until) || text(one.from)) >= office.today ? 3 : 4;
  const panels = (
    <div className="dk-g">
      <Card icon="globe" span="s8" title={one ? text(one.title) : 'The next trip'} sub={one ? `${days(one)} · ${text(one.place) || text(one.org) || '—'} · ${office.nameOf(one.person)}` : 'From the invitation to the report'} spread>
        {one ? <><Steps items={['Invited', 'Answered', 'Prepared', 'Travel', 'Report'].map((label, i) => ({ label, text: i === 3 ? short(one.from) : i === step ? 'Now' : '', state: i < step ? 'd' as const : i === step ? 'c' as const : '' as const }))} />
          <div className="dk-3">{TRIP_ITEMS.map(i => <Tile key={i} tone={items[i] ? 'ok' : 'at'} title={i} text={ITEM_ICON[i]}>{office.office && face(one) === 'Accepted' ? <button type="button" className={`btn btn-xs ${items[i] ? 'btn-secondary' : 'btn-primary'}`} aria-pressed={!!items[i]} onClick={() => void office.act('trip.ready', { id: one.id, item: i }, items[i] ? 'Not ready' : 'Ready').then(say)}>{items[i] ? 'Ready' : 'Set ready'}</button> : <span className={`pill ${items[i] ? 'ok' : 'at'}`}>{items[i] ? 'Ready' : 'Open'}</span>}</Tile>)}</div>
          <div className="dk-r">{clash(one) ? <span className="pill cr">Same days as {text(clash(one)!.title)}</span> : <span className="pill ok">No clash with another trip</span>}<span className="sp" /><button type="button" className="btn btn-secondary btn-xs" onClick={() => openIn('travel', one.id)}>Open</button></div></> : <Nothing icon="globe" title="No trip planned" text="Add an invitation. After a yes, the car, the hotel, the speech, the cover, the gift and the papers are ticked off here." />}
      </Card>
      <div className="dk-col s4">
        <Card icon="mail" title="Invitations to answer" span="">{answer.length ? <Lines items={answer.slice(0, 3).map(t => ({ key: t.id, icon: clash(t) ? 'alert' : 'cal', tone: clash(t) ? 'cr' as Tone : 'in' as Tone, title: text(t.title), text: `${days(t)} · ${dueText(text(t.answerBy) || t.from, office.today)}`, run: () => setAt(t.id), ...(may(t) ? clash(t) ? { action: 'Send somebody', onAction: () => setAsk(passOn(t)) } : { action: 'Accept', primary: true, onAction: () => void office.act('trip.accept', { id: t.id }, 'Accepted').then(say) } : { pill: 'Waiting', pillTone: dueTone(text(t.answerBy) || t.from, office.today) }) }))} /> : <Nothing icon="check" title="Every invitation is answered" text="New ones come here with their answer date." />}</Card>
        <Card icon="star" title="Gift register" sub="Kept for the yearly report" span="" side={office.office ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => setAsk(giftAsk())}>Add</button> : undefined}>{gifts.length ? <Lines items={gifts.slice(0, 4).map(g => ({ key: g.id, icon: 'star', tone: text(g.way) === 'Given' ? 'at' as Tone : 'in' as Tone, title: `${text(g.way)}: ${text(g.title)}`, text: `${text(g.party)} · ${short(g.date)}${text(g.place) ? ` · ${text(g.place)}` : ''}`, ...(Number(g.value) ? { pill: `AED ${Number(g.value).toLocaleString('en-US')}`, pillTone: 'nu' as Tone } : {}) }))} /> : <Nothing icon="star" title="No gift written down" text="Write down what the centre gives and receives." />}</Card>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="travel" panels={panels} trend={accepted.length ? { 'Cover chosen': { share: percent(covered.length, accepted.length) ?? 0 } } : {}}><ProtoV2 label="Travel"><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}
