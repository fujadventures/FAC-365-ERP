'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { downloadReportTable } from '@/lib/report-export';
import { refreshData } from '@/lib/data-refresh';
import { apiFetch } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import type { AdminMeeting, AdvancedLetter } from '@/types';
import type { MyTask } from '@/types/my-tasks';
import { stageOf } from './AdminOutgoingPage';

/*
 * Administration · Admin Calendar, planner version (Dec 2026).
 * Layout from the approved design (15-Administration--calendar.html): head,
 * six tiles, month grid with "Coming up". Added on the owner's request:
 * Week / Day / Agenda views, type filters, a To-do list (the ERP's own task
 * store, /api/my-tasks), automatic to-dos from letters, clash warnings, and
 * click-a-day to plan. Everything shown comes from real records.
 */

type Kind = 'Meeting' | 'Reply due' | 'Decision' | 'Expiring' | 'Task';
interface Item {
  id: string;
  title: string;
  date: string;
  time: string;
  owner: string;
  kind: Kind;
  href?: string;
  meetingId?: string;
  room?: string;
}
interface DocLike { id: string; name: string; validUntil?: string; status?: string }
type View = 'Month' | 'Week' | 'Day' | 'Agenda';

const KINDS: { kind: Kind; tone: string; icon: IconName }[] = [
  { kind: 'Meeting', tone: 'in', icon: 'users' },
  { kind: 'Reply due', tone: 'at', icon: 'mail' },
  { kind: 'Decision', tone: 'cr', icon: 'checks' },
  { kind: 'Expiring', tone: 'nu', icon: 'clock' },
  { kind: 'Task', tone: 'ok', icon: 'check' },
];
const toneOf = (k: Kind) => KINDS.find(x => x.kind === k)?.tone ?? 'nu';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/* UAE working week: the calendar starts on Sunday, as in the design. */
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const nice = (s: string) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
const DONE: MyTask['status'][] = ['Completed', 'Cancelled'];

const css = `
.cvw{display:inline-flex;gap:3px;padding:3px;border-radius:10px;background:#F2F1EA}
.cvw button{all:unset;cursor:pointer;padding:6px 12px;border-radius:8px;font-size:12px;color:#5a5750}
.cvw button.on{background:#fff;color:#005172;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.cvw button:focus-visible,.kf:focus-visible,.cday:focus-visible,.td button:focus-visible{outline:2px solid #005172;outline-offset:1px}
.kfs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.kf{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:9px;border:1px solid #ECE9E1;background:#fff;font-size:12px;color:#3C3625}
.kf i{width:9px;height:9px;border-radius:50%}
.kf.off{opacity:.5;text-decoration:line-through}
.kf b{font-weight:700}
.dot-in{background:#005172}.dot-at{background:#A85622}.dot-cr{background:#8E2A22}.dot-nu{background:#6B6464}.dot-ok{background:#4B6B2A}
.ce.cr{background:rgba(142,42,34,.12);color:#6d1f19}.ce.ok{background:rgba(75,107,42,.14);color:#2f4419}.ce.nu{background:#EFEDE6;color:#3C3625}
.cday{cursor:pointer}.cday.pick{box-shadow:inset 0 0 0 2px #005172}
.cwk{display:grid;grid-template-columns:repeat(7,1fr);border:1px solid var(--line,#ECE9E1);border-radius:14px;overflow:hidden;background:#fff}
.cwk>div{min-height:300px;padding:8px;border-right:1px solid #EFEEE7;display:flex;flex-direction:column;gap:5px}
.cwk>div:last-child{border-right:0}
.cwk h5{margin:0 0 4px;font-size:12px;color:#5D5C56;font-weight:600}
.cwk h5.today{color:#005172}
.ag{list-style:none;margin:0;padding:0}
.ag li{display:grid;grid-template-columns:110px 60px 1fr auto;gap:12px;align-items:center;padding:10px 4px;border-bottom:1px solid rgba(39,37,31,.06);font-size:13px;cursor:pointer}
.ag li:hover{background:#FAF9F5}
.ag .k{font-size:12px;padding:2px 8px;border-radius:999px}
.td{display:flex;flex-direction:column;gap:6px;margin-bottom:16px}
.td h4{margin:0;font-size:16px;display:flex;align-items:center;gap:8px}
.td h6{margin:8px 0 2px;font-size:12px;color:#5D5C56;font-weight:700;text-transform:none}
.td h6.cr{color:#8E2A22}
.tdi{display:flex;align-items:flex-start;gap:8px;padding:7px 8px;border-radius:10px;background:#FAF9F5;font-size:13px}
.tdi input{width:16px;height:16px;margin-top:2px;accent-color:#005172;flex:none;cursor:pointer}
.tdi .tx{flex:1;min-width:0}
.tdi .tx b{display:block;font-weight:600;color:#27251F;overflow-wrap:anywhere}
.tdi .tx small{font-size:12px;color:#5D5C56}
.tdi.auto{background:#FDF3EC}
.tdi a{color:#005172;font-size:12px;font-weight:600;text-decoration:none;white-space:nowrap}
.tda{display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:6px}
.tda input{height:34px;border:1px solid #E2DED3;border-radius:9px;padding:0 10px;font:inherit;font-size:13px;min-width:0}
.tda .row2{grid-column:1/-1;display:flex;gap:6px}
.tda select{height:34px;border:1px solid #E2DED3;border-radius:9px;padding:0 6px;font:inherit;font-size:13px;background:#fff}
.tdm{font-size:12px;color:#5D5C56}
`;

export default function AdminCalendarV2({
  meetings, letters, documents = [], onNewMeeting, onOpenMeeting,
}: {
  meetings: AdminMeeting[];
  letters: AdvancedLetter[];
  documents?: DocLike[];
  onNewMeeting: () => void;
  onOpenMeeting: (id: string) => void;
}) {
  const now = new Date();
  const todayIso = iso(now);
  const [view, setView] = useState<View>('Month');
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const [picked, setPicked] = useState(todayIso);
  const [hidden, setHidden] = useState<Kind[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  /* ── To-do: the ERP's task store ─────────────────────────────── */
  const [tasks, setTasks] = useState<MyTask[]>([]);
  const [taskError, setTaskError] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDue, setNewDue] = useState(todayIso);
  const [newPriority, setNewPriority] = useState<MyTask['priority']>('Medium');
  const loadTasks = useCallback(async () => {
    try {
      const res = await apiFetch('/api/my-tasks?scope=mine');
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json() as { tasks: MyTask[] };
      setTasks(body.tasks ?? []);
      setTaskError('');
    } catch {
      setTaskError('Tasks could not be loaded. Refresh to try again.');
    }
  }, []);
  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const addTask = async () => {
    const title = newTitle.trim();
    if (!title) return;
    const res = await apiFetch('/api/my-tasks', { method: 'POST', body: JSON.stringify({ title, dueDate: newDue, startDate: todayIso, priority: newPriority, dept: 'Administration' }) });
    if (!res.ok) { setNote((await res.json().catch(() => ({}))).error || 'The task could not be saved'); return; }
    setNewTitle('');
    setNote(`Task added for ${nice(newDue)}`);
    void loadTasks();
  };
  const toggleTask = async (t: MyTask) => {
    const status = DONE.includes(t.status) ? 'In Progress' : 'Completed';
    setTasks(list => list.map(x => (x.id === t.id ? { ...x, status } : x)));
    const res = await apiFetch(`/api/my-tasks/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: JSON.stringify({ status, ...(status === 'Completed' ? { progress: 100 } : {}) }) });
    if (!res.ok) { setNote('The task could not be updated'); void loadTasks(); }
  };

  /* ── Items from the real records ─────────────────────────────── */
  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    for (const m of meetings) {
      if (!m.date || m.status === 'Cancelled') continue;
      list.push({ id: `m:${m.id}`, title: m.title, date: m.date.slice(0, 10), time: m.time ? m.time.slice(0, 5) : '', owner: m.organizer || '—', kind: 'Meeting', meetingId: m.id, room: (m.location || '').trim() });
    }
    for (const l of letters) {
      if (l.archivedAt) continue;
      if (l.direction === 'Incoming' && l.dueDate && !['Sent', 'Completed', 'Archived', 'Closed'].includes(String(l.status))) {
        list.push({ id: `r:${l.id}`, title: `Reply due · ${l.subject}`, date: l.dueDate.slice(0, 10), time: '', owner: l.assignTo || '—', kind: 'Reply due', href: '/administration/incoming' });
      }
      /* A letter in review or signature must be decided within 5 working days (2 for High and Urgent). */
      if (l.direction === 'Outgoing' && ['review', 'sign'].includes(stageOf(l))) {
        const from = (l.submittedAt || l.date || '').slice(0, 10);
        if (from) {
          const due = addDays(parse(from), l.priority === 'High' || l.priority === 'Urgent' ? 2 : 5);
          list.push({ id: `d:${l.id}`, title: `Decide · ${l.subject}`, date: iso(due), time: '', owner: l.managerAssignedTo || 'Manager', kind: 'Decision', href: '/administration/outgoing' });
        }
      }
    }
    for (const d of documents) {
      if (!d.validUntil || ['Archived', 'Rejected'].includes(String(d.status))) continue;
      list.push({ id: `x:${d.id}`, title: `Expires · ${d.name}`, date: d.validUntil.slice(0, 10), time: '', owner: '—', kind: 'Expiring', href: '/administration/documents' });
    }
    for (const t of tasks) {
      if (!t.dueDate || t.status === 'Cancelled') continue;
      list.push({ id: `t:${t.id}`, title: `${DONE.includes(t.status) ? '✓ ' : ''}${t.title}`, date: t.dueDate.slice(0, 10), time: '', owner: t.assignedToName || '—', kind: 'Task' });
    }
    return list.sort((a, b) => `${a.date} ${a.time || '99'}`.localeCompare(`${b.date} ${b.time || '99'}`));
  }, [documents, letters, meetings, tasks]);

  const shown = useMemo(() => items.filter(i => !hidden.includes(i.kind)), [items, hidden]);
  const onDay = (date: string) => shown.filter(i => i.date === date);

  /* Two meetings at the same time, or the same room twice at once. */
  const clashes = useMemo(() => {
    const out: string[] = [];
    const ms = items.filter(i => i.kind === 'Meeting' && i.time && i.date >= todayIso);
    for (let a = 0; a < ms.length; a++) {
      for (let b = a + 1; b < ms.length; b++) {
        if (ms[a].date !== ms[b].date || ms[a].time !== ms[b].time) continue;
        const room = ms[a].room && ms[a].room === ms[b].room ? ` in ${ms[a].room}` : '';
        out.push(`${nice(ms[a].date)} ${ms[a].time}${room}: ${ms[a].title} and ${ms[b].title}`);
      }
    }
    return out;
  }, [items, todayIso]);

  /* ── Tiles ───────────────────────────────────────────────────── */
  const in7 = iso(addDays(now, 7));
  const in30 = iso(addDays(now, 30));
  const openTasks = tasks.filter(t => !DONE.includes(t.status));
  const lateTasks = openTasks.filter(t => t.dueDate && t.dueDate < todayIso);
  const replies = items.filter(i => i.kind === 'Reply due');
  const lateReplies = replies.filter(i => i.date < todayIso);
  const decisions = items.filter(i => i.kind === 'Decision');
  const expiring = items.filter(i => i.kind === 'Expiring' && i.date >= todayIso && i.date <= in30);
  const kpis: { label: string; value: string; note: string; tone: string; icon: IconName }[] = [
    { label: 'Today', value: String(items.filter(i => i.date === todayIso).length), note: 'Meetings, deadlines, tasks', tone: 'ok', icon: 'cal' },
    { label: 'This week', value: String(items.filter(i => i.date >= todayIso && i.date <= in7).length), note: 'Next 7 days', tone: 'ok', icon: 'list' },
    { label: 'Replies due', value: String(replies.length), note: lateReplies.length ? `${lateReplies.length} late` : 'None late', tone: lateReplies.length ? 'cr' : 'at', icon: 'mail' },
    { label: 'Decisions due', value: String(decisions.length), note: 'Letters in review or signature', tone: decisions.length ? 'at' : 'ok', icon: 'checks' },
    { label: 'Expiring', value: String(expiring.length), note: 'Documents, next 30 days', tone: expiring.length ? 'at' : 'ok', icon: 'clock' },
    { label: 'My tasks', value: String(openTasks.length), note: lateTasks.length ? `${lateTasks.length} overdue` : 'None overdue', tone: lateTasks.length ? 'cr' : 'ok', icon: 'check' },
  ];

  /* ── Ranges per view ─────────────────────────────────────────── */
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = monthStart.getDay();
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const weekStart = addDays(cursor, -cursor.getDay());
  const range: [string, string] = view === 'Month'
    ? [iso(monthStart), iso(new Date(cursor.getFullYear(), cursor.getMonth(), daysInMonth))]
    : view === 'Week' ? [iso(weekStart), iso(addDays(weekStart, 6))]
      : view === 'Day' ? [iso(cursor), iso(cursor)]
        : [iso(cursor), iso(addDays(cursor, 30))];
  const title = view === 'Month' ? `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`
    : view === 'Week' ? `${nice(range[0])} – ${nice(range[1])} ${weekStart.getFullYear()}`
      : view === 'Day' ? `${WEEK[cursor.getDay()]} ${nice(iso(cursor))} ${cursor.getFullYear()}`
        : `Next 30 days from ${nice(iso(cursor))}`;
  const move = (dir: number) => setCursor(c => view === 'Month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1)
    : addDays(c, dir * (view === 'Week' ? 7 : view === 'Day' ? 1 : 30)));
  const inRange = shown.filter(i => i.date >= range[0] && i.date <= range[1]);

  const openItem = (x: Item) => {
    if (x.meetingId) { onOpenMeeting(x.meetingId); return; }
    if (x.href) window.location.assign(x.href);
  };
  const pickDay = (date: string) => { setPicked(date); setNewDue(date); };

  const exportRange = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: `Admin calendar — ${title}`,
    subtitle: 'Administration · meetings, reply deadlines, decisions, expiring documents and tasks',
    headers: ['Date', 'Time', 'Type', 'Title', 'Owner'],
    rows: inRange.map(i => [i.date, i.time || '—', i.kind, i.title, i.owner]),
    meta: [{ label: 'View', value: `${view} · ${title}` }, { label: 'Items', value: String(inRange.length) }, ...(hidden.length ? [{ label: 'Hidden types', value: hidden.join(', ') }] : [])],
    orientation: 'portrait',
  }, format, 'Administration');

  /* ── To-do groups (tasks + automatic items from letters) ─────── */
  const autoTodos = items.filter(i => (i.kind === 'Reply due' || i.kind === 'Decision') && i.date <= in7);
  const group = (fn: (date: string) => boolean) => openTasks.filter(t => fn(t.dueDate || todayIso));
  const todoGroups: { label: string; tone?: string; list: MyTask[] }[] = [
    { label: 'Overdue', tone: 'cr', list: group(d => d < todayIso) },
    { label: 'Today', list: group(d => d === todayIso) },
    { label: 'Upcoming', list: group(d => d > todayIso).slice(0, 8) },
  ];
  const doneToday = tasks.filter(t => t.status === 'Completed' && (t.completedAt || t.updatedAt || '').slice(0, 10) === todayIso);

  const chip = (x: Item) => (
    <button key={x.id} type="button" className={`ce ${toneOf(x.kind)}`} title={`${x.kind} · ${x.title}${x.time ? ' · ' + x.time : ''}`}
      onClick={e => { e.stopPropagation(); openItem(x); }}>
      {x.title}{x.time ? <small> · {x.time}</small> : null}
    </button>
  );

  return (
    <ProtoV2 label="Admin calendar">
      <style>{css}</style>
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="cal" size={26} sw={1.7} /></span>
          <div>
            <h1>Admin Calendar</h1>
            <p>Administration · meetings, reply deadlines, decisions and your tasks together, so nothing is missed</p>
          </div>
        </div>
        <div className="hf">
          <button className="btn btn-secondary" onClick={() => { setCursor(new Date(now.getFullYear(), now.getMonth(), now.getDate())); pickDay(todayIso); }}><Icon name="cal" />Today</button>
          <button className="btn btn-secondary" disabled={busy} onClick={async () => { setBusy(true); try { await refreshData(); await loadTasks(); } finally { setBusy(false); } }}><Icon name="refresh" />{busy ? 'Refreshing…' : 'Refresh'}</button>
          <div className="btn-group">
            <button className="btn btn-excel" onClick={() => void exportRange('xlsx')}><Icon name="file" size={18} />Excel</button>
            <button className="btn btn-pdf" onClick={() => void exportRange('pdf')}><Icon name="file" size={18} />PDF</button>
          </div>
          <button className="btn btn-primary" onClick={onNewMeeting}><Icon name="plus" />New meeting</button>
        </div>
      </section>

      <div className="crumb2">
        <Icon name="home" size={14} />
        <a href="/administration">Administration</a>
        <Icon name="right" size={13} />
        <b>Admin Calendar</b>
      </div>

      <section className="row k6row" style={{ '--n': kpis.length } as CSSProperties} aria-label="Key indicators">
        {kpis.map(k => (
          <div key={k.label} className="pn k6">
            <div className="k6t">
              <span className={`li ${k.tone}`}><Icon name={k.icon} /></span>
              <i className={`k6d ${k.tone}`} />
            </div>
            <div className="k6l">{k.label}</div>
            <div className="k6v">{k.value}</div>
            <div className="yoy">{k.note}</div>
          </div>
        ))}
      </section>

      {clashes.length ? (
        <p className="rnote at"><Icon name="alert" /><span><b>Clash:</b> {clashes.slice(0, 3).join(' · ')}{clashes.length > 3 ? ` · and ${clashes.length - 3} more` : ''}</span></p>
      ) : (
        <p className="rnote in"><Icon name="info" /><span>Reply dates come from incoming letters, decisions from letters in approval, expiry from documents and to-dos from your tasks. Nothing is typed twice.</span></p>
      )}

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Icon name="cal" size={19} /></span>
          <div><h3>{title}</h3><p>Click an item to open it · click a day to plan a task on it</p></div>
        </header>

        <div className="kfs" role="group" aria-label="Show these types">
          {KINDS.map(k => {
            const off = hidden.includes(k.kind);
            const n = items.filter(i => i.kind === k.kind && i.date >= range[0] && i.date <= range[1]).length;
            return (
              <button key={k.kind} type="button" className={`kf${off ? ' off' : ''}`} aria-pressed={!off}
                onClick={() => setHidden(h => (off ? h.filter(x => x !== k.kind) : [...h, k.kind]))}>
                <i className={`dot-${k.tone}`} />{k.kind}<b>{n}</b>
              </button>
            );
          })}
        </div>

        <div className="calw">
          <div className="calm">
            <div className="calh">
              <button className="btn btn-secondary btn-xs" aria-label="Previous" onClick={() => move(-1)}><Icon name="left" size={15} /></button>
              <b>{title}</b>
              <button className="btn btn-secondary btn-xs" aria-label="Next" onClick={() => move(1)}><Icon name="right" size={15} /></button>
              <span className="sp" />
              <span className="cvw" role="tablist" aria-label="Calendar view">
                {(['Month', 'Week', 'Day', 'Agenda'] as View[]).map(v => (
                  <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v}</button>
                ))}
              </span>
            </div>

            {view === 'Month' ? (
              <div className="cg">
                {WEEK.map(day => <div key={day} className="cdh">{day}</div>)}
                {Array.from({ length: cells }, (_, i) => {
                  const dayNum = i - startOffset + 1;
                  const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
                  const date = inMonth ? iso(new Date(cursor.getFullYear(), cursor.getMonth(), dayNum)) : '';
                  const dayItems = inMonth ? onDay(date) : [];
                  return (
                    <div key={i} className={`cday${inMonth ? '' : ' mute'}${date === todayIso ? ' today' : ''}${date && date === picked ? ' pick' : ''}`}
                      tabIndex={inMonth ? 0 : -1} aria-label={inMonth ? `${nice(date)}: ${dayItems.length} items` : undefined}
                      onClick={() => { if (inMonth) pickDay(date); }}
                      onDoubleClick={() => { if (inMonth) { setCursor(parse(date)); setView('Day'); } }}
                      onKeyDown={e => { if (inMonth && e.key === 'Enter') pickDay(date); }}>
                      {inMonth ? <span>{dayNum}</span> : null}
                      {dayItems.slice(0, 3).map(chip)}
                      {dayItems.length > 3 ? (
                        <button type="button" className="ce nu" onClick={e => { e.stopPropagation(); setCursor(parse(date)); setView('Day'); }}>+{dayItems.length - 3} more</button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : view === 'Week' ? (
              <div className="cwk">
                {Array.from({ length: 7 }, (_, i) => {
                  const d = addDays(weekStart, i);
                  const date = iso(d);
                  return (
                    <div key={date} onClick={() => pickDay(date)} className={date === picked ? 'pick' : undefined}>
                      <h5 className={date === todayIso ? 'today' : undefined}>{WEEK[i]} {d.getDate()}</h5>
                      {onDay(date).map(chip)}
                    </div>
                  );
                })}
              </div>
            ) : (
              <ul className="ag" aria-label={view === 'Day' ? 'Items on this day' : 'Agenda'}>
                {inRange.length === 0 ? (
                  <li style={{ cursor: 'default' }}><span>{view === 'Day' ? nice(iso(cursor)) : ''}</span><span /><span className="tdm">Nothing planned{view === 'Day' ? ' on this day' : ' in the next 30 days'}</span><span /></li>
                ) : inRange.map(x => (
                  <li key={x.id} tabIndex={0} onClick={() => openItem(x)} onKeyDown={e => { if (e.key === 'Enter') openItem(x); }}>
                    <span>{WEEK[parse(x.date).getDay()]} {nice(x.date)}</span>
                    <span>{x.time || '—'}</span>
                    <span><b>{x.title}</b><br /><small className="tdm">{x.owner}{x.room ? ` · ${x.room}` : ''}</small></span>
                    <span className={`k ce ${toneOf(x.kind)}`}>{x.kind}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="calu">
            <section className="td" aria-label="To-do">
              <h4><Icon name="check" size={18} />To-do</h4>
              {taskError ? <p className="tdm">{taskError}</p> : null}
              {todoGroups.map(g => g.list.length ? (
                <div key={g.label}>
                  <h6 className={g.tone}>{g.label} ({g.list.length})</h6>
                  {g.list.map(t => (
                    <label key={t.id} className="tdi">
                      <input type="checkbox" checked={false} onChange={() => void toggleTask(t)} aria-label={`Mark ${t.title} done`} />
                      <span className="tx"><b>{t.title}</b><small>{t.dueDate ? nice(t.dueDate) : 'No date'} · {t.priority}</small></span>
                    </label>
                  ))}
                </div>
              ) : null)}
              {autoTodos.length ? (
                <div>
                  <h6>From letters ({autoTodos.length})</h6>
                  {autoTodos.slice(0, 5).map(x => (
                    <div key={x.id} className="tdi auto">
                      <span className="tx"><b>{x.title}</b><small>{x.date < todayIso ? `Late since ${nice(x.date)}` : `Due ${nice(x.date)}`} · closes itself when the letter is handled</small></span>
                      <a href={x.href}>Open</a>
                    </div>
                  ))}
                </div>
              ) : null}
              {!openTasks.length && !autoTodos.length && !taskError ? <p className="tdm">Nothing to do. Add a task below.</p> : null}
              {doneToday.length ? (
                <div>
                  <h6>Done today ({doneToday.length})</h6>
                  {doneToday.map(t => (
                    <label key={t.id} className="tdi">
                      <input type="checkbox" checked onChange={() => void toggleTask(t)} aria-label={`Mark ${t.title} not done`} />
                      <span className="tx"><b style={{ textDecoration: 'line-through', color: '#5D5C56' }}>{t.title}</b></span>
                    </label>
                  ))}
                </div>
              ) : null}
              <form className="tda" onSubmit={e => { e.preventDefault(); void addTask(); }}>
                <input placeholder={`Add a task for ${picked === todayIso ? 'today' : nice(picked)}`} aria-label="New task" value={newTitle} onChange={e => setNewTitle(e.target.value)} />
                <button type="submit" className="btn btn-primary btn-xs" disabled={!newTitle.trim()}><Icon name="plus" size={15} />Add</button>
                <div className="row2">
                  <input type="date" aria-label="Due date" value={newDue} onChange={e => setNewDue(e.target.value)} />
                  <select aria-label="Priority" value={newPriority} onChange={e => setNewPriority(e.target.value as MyTask['priority'])}>
                    {(['Low', 'Medium', 'High', 'Urgent'] as MyTask['priority'][]).map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </form>
              {note ? <p className="tdm" role="status">{note}</p> : null}
            </section>

            <h4>Coming up</h4>
            <ul className="dlx">
              {shown.filter(i => i.date >= todayIso).length === 0 ? <li><div className="tx"><b>Nothing planned</b><small>Meetings, deadlines and tasks appear here</small></div></li> : shown.filter(i => i.date >= todayIso).slice(0, 6).map(x => (
                <li key={x.id} tabIndex={0} onClick={() => openItem(x)} onKeyDown={e => { if (e.key === 'Enter') openItem(x); }}>
                  <span className="dd"><small>{MONTHS[Number(x.date.slice(5, 7)) - 1]?.slice(0, 3).toUpperCase()}</small><b>{Number(x.date.slice(8, 10))}</b></span>
                  <div className="tx"><b>{x.title}</b><small>{x.kind}{x.time ? ` · ${x.time}` : ''}</small></div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </article>
    </ProtoV2>
  );
}
