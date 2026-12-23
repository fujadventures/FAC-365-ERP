'use client';

import { useMemo, type CSSProperties } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { bookingOpen, capacityOf, deliverablesOf, eventStage, FUNCTIONS, guestStage, isRunning, lastDay, permitStage, placesTaken, riskStage, TASK_AREAS, taskStage, usedShare, type Rec } from '@/lib/events-rules';
import { useRouteSegment } from '@/lib/use-module-view';
import { labelsOf, REASON, text } from '../marketing/useMarketing';
import { BoardView, dayText, daysBetween, Facts, goto, iso, Panel, plural, short, Steps, TimelineView, type CardFace, type Values } from '../projects/shared';
import { esc, eventDates, fileHref, HOME, htmlTable, PanelButtons, printPage, useAsk, useEvents } from './useEvents';

/* Events · Event Workspace (10-Events--workspace.html): one event at a time, chosen with `?event=`. */

const STAGES = ['To do', 'In progress', 'Blocked', 'Done'];
const TONE: Record<string, Tone> = { 'To do': 'nu', 'In progress': 'in', Blocked: 'cr', Done: 'ok' };
const finished = (m: Rec) => /complete|done/i.test(text(m.status));
const columns = (n: number) => ({ '--c': n, margin: 0 }) as CSSProperties;

export default function WorkspaceV2() {
  const page = useEvents();
  const { data, today, save, person, runs, mayChange, events, moneyOf } = page;
  const { ask, say, node } = useAsk();
  const wanted = useRouteSegment('events').params.get('event');
  const event = useMemo(() => {
    const byDate = [...data.events].filter(e => eventStage(e) !== 'Cancelled').sort((a, b) => iso(a.startDate).localeCompare(iso(b.startDate)));
    const coming = byDate.filter(e => lastDay(e) >= today && eventStage(e) !== 'Completed');
    return data.events.find(e => e.id === wanted) || coming.find(isRunning) || coming[0] || byDate[byDate.length - 1];
  }, [data.events, wanted, today]);
  const all = useMemo(() => data.tasks.filter(t => t.eventId === event?.id), [data.tasks, event]);
  const rows = useMemo(() => [...all].sort((a, b) => (iso(a.dueDate) || '9').localeCompare(iso(b.dueDate) || '9')), [all]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const id = event?.id;
    const of = (list: Rec[]) => list.filter(row => row.eventId === id);
    const tasks = labelsOf(all, t => text(t.title));
    const stage = (t: Rec) => taskStage(t, all, today);
    const mine = !!event && runs(event);
    const open = !!event && !['Completed', 'Cancelled'].includes(eventStage(event));
    const start = iso(event?.startDate);
    const programme = of(data.programme).sort((a, b) => `${iso(a.date)} ${text(a.startTime)}`.localeCompare(`${iso(b.date)} ${text(b.startTime)}`));
    const sheet = of(data.functions);
    const weather = of(data.weather).sort((a, b) => text(b.at).localeCompare(text(a.at)))[0];
    const permits = of(data.permits);
    const who = (t: Rec) => person(t.assignee);
    const whenText = (t: Rec) => text(t.dayTime) ? `${dayText(t.dueDate || start, false)} · ${text(t.dayTime)}` : '—';
    const face = (t: Rec): CardFace => ({ id: text(t.id), title: text(t.title), status: stage(t), tone: TONE[stage(t)], lines: [['Owner', who(t)], ['Due', dayText(t.dueDate)]] });
    const people = page.leads;
    const fields: FormField[] = [
      { name: 'title', label: 'Task', required: true, wide: true }, { name: 'area', label: 'Area', kind: 'select', options: TASK_AREAS, required: true }, { name: 'assignee', label: 'Owner', kind: 'select', options: people, required: true },
      { name: 'dueDate', label: 'Due', kind: 'date', required: true }, { name: 'dayTime', label: 'On the day (time, for example 07:30)' }, { name: 'dependsOn', label: 'Depends on', kind: 'select', options: tasks.all }, { name: 'description', label: 'Notes', kind: 'textarea', wide: true },
    ];
    const body = (v: Values): Rec => ({ ...v, eventId: id, dependsOn: tasks.id(v.dependsOn) });
    const head = event ? `<h1>${esc(event.title)}</h1><p>${esc([event.eventNo, eventDates(event), event.venue, `Lead: ${person(event.eventManager)}`].filter(Boolean).join(' · '))}</p>` : '';
    const printRun = () => {
      const lines = [
        ...programme.map(p => [iso(p.date), text(p.startTime), text(p.endTime), text(p.activity), text(p.location), text(p.responsible), 'Programme']),
        ...all.filter(t => text(t.dayTime)).map(t => [iso(t.dueDate) || start, text(t.dayTime), '', text(t.title), '', who(t), text(t.area)]),
      ].sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
      if (!lines.length) return { error: 'Add the programme, or tasks with a time on the day, first.' };
      printPage(`Run sheet · ${text(event?.title)}`, `${head}<h2>Run sheet</h2>${htmlTable(['Day', 'From', 'To', 'What', 'Place', 'Who', 'Area'], lines.map(([day, ...rest]) => [dayText(day, false), ...rest]))}`);
    };
    const printFunctions = () => {
      if (!sheet.length) return { error: 'Fill in the function sheet first.' };
      printPage(`Function sheet · ${text(event?.title)}`, `${head}<h2>Function sheet</h2>${htmlTable(['For', 'What', 'Who', 'Time'], FUNCTIONS.flatMap(name => sheet.filter(f => f.section === name)).map(f => [f.section, f.details, f.owner, f.time]))}`);
    };
    const eventSave = (action: string, message: string) => (v: Values) => save('events', { action, id, ...v }, message);
    return {
      title: 'Event Workspace', purpose: event ? `Events · ${text(event.title)} · ${eventDates(event)} · ${eventStage(event)}` : 'Events · tasks, programme and day plan of one event', crumb: 'Event Workspace', home: HOME, icon: 'grid', titleFirst: true, onRefresh: page.reload,
      idOf: t => text(t.id), detailRef: () => text(event?.title), detailTitle: t => text(t.title), statusOf: stage, statusTone: TONE, dateOf: t => iso(t.dueDate),
      searchText: t => [t.title, t.area, who(t), t.description].join(' '), listTitle: 'Run sheet and tasks', emptyText: event ? 'No tasks yet. Start with Add task.' : 'No events yet. Create one on All Events.',
      columns: [
        { key: 'title', label: 'Task' }, { key: 'area', label: 'Area', value: t => text(t.area || t.team) || '—' }, { key: 'owner', label: 'Owner', kind: 'person', value: who }, { key: 'dueDate', label: 'Due', kind: 'date', value: t => dayText(t.dueDate) },
        { key: 'dayTime', label: 'When on the day', value: whenText }, { key: 'dependsOn', label: 'Depends on', value: t => tasks.label(t.dependencies) || '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const guests = of(data.attendees);
        const [seats, places] = [placesTaken(guests), event ? capacityOf(event, data.settings) : 0];
        const waiting = guests.filter(g => guestStage(g) === 'Waitlist').length;
        const done = list.filter(t => stage(t) === 'Done').length;
        const blocked = list.filter(t => stage(t) === 'Blocked');
        const money = moneyOf(id);
        const approved = permits.filter(p => permitStage(p) === 'Approved').length;
        const risks = of(data.risks).filter(r => riskStage(r) === 'Open risk');
        const days = start ? daysBetween(today, start) : 0;
        const over = !!event && eventStage(event) === 'Completed';
        return [
          { label: 'Days to go', value: !start ? '—' : over ? 'Done' : days > 0 ? String(days) : lastDay(event!) >= today ? 'Today' : 'Date passed', note: !start ? 'No date yet' : `${days > 0 ? 'Event starts' : 'Started'} ${dayText(start)}`, tone: over ? 'ok' : days > 7 ? 'in' : 'at', icon: 'clock' },
          { label: 'Registered', value: event ? `${seats} / ${places}` : '—', note: `${places ? Math.round(seats / places * 100) : 0}% full${waiting ? ` · ${waiting} on waitlist` : ''}`, tone: seats ? 'ok' : 'nu', icon: 'users' },
          { label: 'Tasks done', value: `${done} / ${list.length}`, note: blocked.length ? `${blocked.length} blocked · ${text(blocked[0].title)}` : list.length ? 'None blocked' : 'No tasks yet', tone: blocked.length ? 'cr' : list.length ? 'ok' : 'nu', icon: 'check', tab: blocked.length ? 'Blocked' : undefined },
          { label: 'Budget used', value: money?.budget ? `${Math.round(usedShare(money) * 100)}%` : '—', note: money?.budget ? `${short(money.spent + money.committed)} of ${short(money.budget)}` : 'No budget yet', tone: !money?.budget ? 'nu' : usedShare(money) > 1 ? 'cr' : 'in', icon: 'wallet' },
          { label: 'Permits', value: permits.length ? `${approved} / ${permits.length}` : '0', note: !permits.length ? 'None recorded' : approved === permits.length ? 'All approved' : `${permits.length - approved} still to get`, tone: !permits.length ? 'nu' : approved === permits.length ? 'ok' : 'cr', icon: 'shield' },
          { label: 'Open risks', value: String(risks.length), note: risks[0] ? text(risks[0].description) : 'No open risk', tone: risks.length ? 'at' : 'ok', icon: 'alert' },
        ];
      },
      tabs: STAGES.map(label => ({ label, match: t => stage(t) === label })),
      filters: [{ key: 'area', label: 'Area', value: t => text(t.area || t.team) }, { key: 'owner', label: 'Owner', value: who }],
      notes: event && (open || weather) ? [{ tone: weather?.decision === 'No-go' ? 'cr' : 'in', text: <>
        {weather ? <><b>Weather check:</b> {text(weather.forecast)} ({text(weather.source)}). <b>{text(weather.decision)}</b>{text(weather.note) ? `, ${text(weather.note)}` : ''} · {text(weather.by)}, {dayText(weather.at)}. </> : <>No weather check yet. Look at the official forecast and record go or no-go before the event. </>}
        {mine && open ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => ask({ title: 'Weather check', submit: 'Save check', note: 'The ERP is not connected to a weather service. Type what the official forecast says.', onSave: eventSave('weather', 'Weather check saved'), fields: [
          { name: 'forecast', label: 'Forecast (wind, rain, heat, sea)', required: true }, { name: 'source', label: 'Source, for example NCM', required: true }, { name: 'decision', label: 'Decision', kind: 'select', options: ['Go', 'No-go'], required: true }, { name: 'note', label: 'Note' }] })}>Record check</button> : null}
      </> }] : undefined,
      panelColumns: 1,
      panels: !event ? undefined : () => {
        const steps = of(data.milestones).sort((a, b) => iso(a.dueDate).localeCompare(iso(b.dueDate)));
        const linked = new Set([text(id), `EVA-${id}`, ...[data.permits, data.purchases, data.risks, data.tasks].flatMap(list => of(list).map(row => text(row.id)))]);
        const files = data.files.filter(f => linked.has(text(f.recordId))).slice(0, 8);
        const older = of(data.documents);
        const day = programme.find(p => iso(p.date) >= today) || programme[0];
        const dayNo = day && start ? daysBetween(start, iso(day.date)) + 1 : 1;
        const duty = new Map<string, string[]>([[person(event.eventManager), ['Lead']]]);
        const add = (name: string, what: string) => { if (name && name !== '—') duty.set(name, [...new Set([...(duty.get(name) || []), what])]); };
        sheet.forEach(f => add(text(f.owner), text(f.section)));
        all.filter(t => text(t.dayTime)).forEach(t => add(who(t), `${text(t.area || t.team)} ${text(t.dayTime)}`));
        programme.forEach(p => add(text(p.responsible), text(p.activity)));
        duty.delete('—');
        const promises = of(data.sponsorships).flatMap(s => deliverablesOf(s).filter(d => !d.done)).length;
        const booked = of(data.bookings).filter(bookingOpen).length;
        return <>
          <div className="rgrid" style={columns(2)}>
            <Panel title="Milestones" sub="From the event template · T-minus days" icon="flag" empty={!steps.length && 'The milestones are created when the event budget is released.'}>
              <Steps items={steps.map(m => ({ key: text(m.id), date: dayText(m.dueDate, false), text: `${text(m.title)}${finished(m) ? ' · done' : ''}`, tone: finished(m) ? 'ok' : iso(m.dueDate) < today ? 'cr' : iso(m.dueDate) === start ? 'in' : 'at' }))} />
              {mine ? <PanelButtons items={[{ label: 'Update a milestone', run: () => ask({ title: 'Update a milestone', submit: 'Change', note: 'An open milestone is marked done. A done one is opened again.', fields: [{ name: 'milestone', label: 'Milestone', kind: 'select', options: labelsOf(steps, m => text(m.title)).all, required: true }], onSave: v => save('events', { action: 'milestone', id, milestoneId: labelsOf(steps, m => text(m.title)).id(v.milestone) }, 'Milestone changed') }) }]} /> : null}
            </Panel>
            <Panel title="Documents" sub="Stored with this event" icon="file" empty={!files.length && !older.length && !page.staff && 'No documents yet.'}>
              {files.length || older.length ? <Facts items={[...files.map((f): [string, React.ReactNode] => [text(f.name), <a key="a" href={fileHref(f.id)} download={text(f.name)}>{dayText(f.uploadedAt)}</a>]), ...older.map((d): [string, React.ReactNode] => [text(d.name) || 'Document', `${text(d.category) || 'Older record'} · ${text(d.approvalStatus) || dayText(d.createdDate)}`])]} /> : <p className="muted">No documents yet.</p>}
              <PanelButtons items={[{ label: 'Add document', run: () => ask({ title: 'Add document', submit: 'Add document', fields: [{ name: 'files', label: 'Files', kind: 'file', required: true }], onSave: v => save('notes', { action: 'attach', recordId: id, files: v.files }, 'Document added') }) }]} />
            </Panel>
          </div>
          <div className="rgrid" style={columns(3)}>
            <Panel title={`Programme · day ${dayNo}`} sub={day ? dayText(day.date) : 'Sessions of the event day'} icon="list">
              {day ? <Facts items={programme.filter(p => iso(p.date) === iso(day.date)).map(p => [`${text(p.startTime)}${text(p.endTime) ? `–${text(p.endTime)}` : ''}`, [p.activity, p.location].map(text).filter(Boolean).join(' · ')])} /> : <p className="muted">No programme yet.</p>}
              {mine && open ? <PanelButtons items={[
                { label: 'Add item', run: () => ask({ title: 'Add to the programme', submit: 'Add', initial: { date: day ? iso(day.date) : start }, fields: [{ name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'startTime', label: 'From (HH:MM)', required: true }, { name: 'endTime', label: 'To (HH:MM)' }, { name: 'activity', label: 'What', required: true }, { name: 'location', label: 'Place' }, { name: 'responsible', label: 'Who', kind: 'select', options: people }], onSave: eventSave('programme', 'Added to the programme') }) },
                ...(programme.length ? [{ label: 'Remove item', run: () => { const list = labelsOf(programme, p => `${dayText(p.date, false)} ${text(p.startTime)} ${text(p.activity)}`); ask({ title: 'Remove from the programme', submit: 'Remove', fields: [{ name: 'item', label: 'Item', kind: 'select', options: list.all, required: true }], onSave: v => save('events', { action: 'programme', id, removeId: list.id(v.item) }, 'Removed') }); } }] : []),
              ]} /> : null}
            </Panel>
            <Panel title="Function sheet" sub="One sheet for catering, set-up, security and media" icon="clip">
              {sheet.length ? <Facts items={FUNCTIONS.flatMap(name => sheet.filter(f => f.section === name)).map(f => [text(f.section), [f.details, f.time, f.owner].map(text).filter(Boolean).join(' · ')])} /> : <p className="muted">Nothing written yet.</p>}
              {mine && open ? <PanelButtons items={[{ label: 'Write a section', run: () => ask({ title: 'Function sheet', submit: 'Save', note: 'Saving a section again replaces it.', fields: [{ name: 'section', label: 'Section', kind: 'select', options: FUNCTIONS, required: true }, { name: 'details', label: 'What is needed', kind: 'textarea', required: true }, { name: 'owner', label: 'Who', kind: 'select', options: people }, { name: 'time', label: 'Ready by (HH:MM)' }], onSave: eventSave('function', 'Function sheet saved') }) }]} /> : null}
            </Panel>
            <Panel title="Team on duty" sub="Who is where on the day" icon="users" empty={!duty.size && 'Choose a lead first.'}>
              <Facts items={[...duty].map(([name, jobs]) => [name, jobs.join(', ')])} />
              {promises || !booked ? <p className="fnote" style={{ marginTop: 10 }}>{[!booked && 'No venue is booked yet', promises && `${plural(promises, 'sponsor promise')} still open`].filter(Boolean).join(' · ')}</p> : null}
            </Panel>
          </div>
        </>;
      },
      views: [
        { label: 'Board', render: (list, openRow) => <BoardView rows={list} open={openRow} stages={STAGES} stageOf={stage} face={face} /> },
        { label: 'Timeline', render: (list, openRow) => <TimelineView legend="Bars run from the day a task was added to its due date. The marker is the event day." rows={list.map(t => {
          const due = iso(t.dueDate);
          const added = iso(t.createdDate);
          return { id: text(t.id), label: text(t.title), sub: who(t), start: added && added < due ? added : due, end: due, tone: TONE[stage(t)], marks: start ? [{ date: start, tone: 'at', title: 'Event day' }] : [], open: () => openRow(t) };
        })} /> },
      ],
      flow: ['To do', 'In progress', 'Done'], flowStage: t => stage(t) === 'Blocked' ? 'In progress' : stage(t),
      extraButtons: [
        { label: 'Switch event', icon: 'refresh', disabledReason: events.all.length ? undefined : 'No events yet', form: { title: 'Switch event', submit: 'Open', sections: [{ legend: 'Event', fields: [{ name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Proposal', 'In approval', 'Approved', 'Live', 'Completed', 'Cancelled']), required: true, wide: true }] }], onSubmit: v => { goto(`/events/workspace?event=${encodeURIComponent(events.id(v.event))}`); } } },
        { label: 'Print run sheet', icon: 'printer', run: printRun, disabledReason: event ? undefined : 'No event chosen' }, { label: 'Print function sheet', icon: 'printer', run: printFunctions, disabledReason: event ? undefined : 'No event chosen' },
      ],
      createLabel: 'Add task', onCreate: open ? () => undefined : undefined,
      form: { title: 'Add task', submit: 'Add task', sections: [{ legend: 'Task', fields }], flowNote: 'To do → In progress → Done', onSubmit: v => save('tasks', { action: 'create', ...body(v) }, 'Task added'), onDraft: v => save('tasks', { action: 'draft', ...body(v) }, 'Saved as draft') },
      edit: { title: 'Edit task', submit: 'Save changes', values: t => ({ title: text(t.title), area: text(t.area || t.team), assignee: text(t.assignee) ? who(t) : '', dueDate: iso(t.dueDate), dayTime: text(t.dayTime), dependsOn: tasks.label(t.dependencies), description: text(t.description) }), onSave: (t, v) => save('tasks', { action: 'update', id: t.id, ...body(v) }, 'Task saved') },
      canEdit: t => open && mayChange(t, t.assignee), canDelete: t => mayChange(t, t.assignee), onDelete: t => save('tasks', { action: 'delete', id: t.id }, 'Task deleted'),
      actions: [
        { label: 'Start', tone: 'primary', show: t => stage(t) === 'To do' && mayChange(t, t.assignee), run: t => save('tasks', { action: 'start', id: t.id }, 'Started') },
        { label: 'Mark done', tone: 'primary', show: t => stage(t) !== 'Done' && mayChange(t, t.assignee), run: t => save('tasks', { action: 'done', id: t.id }, 'Done') },
        { label: 'Mark blocked', show: t => !['Done', 'Blocked'].includes(stage(t)) && mayChange(t, t.assignee), ask: { title: 'What stops this task?', submit: 'Mark blocked', fields: REASON }, run: (t, v) => save('tasks', { action: 'block', id: t.id, reason: v?.reason }, 'Marked as blocked') },
        { label: 'Open again', show: t => ['Done', 'Blocked'].includes(stage(t)) && (stage(t) === 'Done' || text(t.status) === 'Blocked') && mayChange(t, t.assignee), run: t => save('tasks', { action: 'reopen', id: t.id }, 'Open again') },
      ],
      bulkActions: [{ label: 'Mark done', icon: 'check', applies: t => stage(t) !== 'Done' && mayChange(t, t.assignee), run: async list => {
        const failed: string[] = [];
        for (const t of list) { const r = await save('tasks', { action: 'done', id: t.id }); if (r.error) failed.push(r.error); }
        say(failed.length ? `${list.length - failed.length} done. ${failed[0]}` : `${plural(list.length, 'task')} done`);
      } }],
      ...page.extras(),
      more: t => [['Notes', text(t.description) || '—'], ...(stage(t) === 'Blocked' ? [['Blocked by', text(t.blockedReason) || `${tasks.label(t.dependencies)} is late`] as [string, string]] : [])],
    };
  }, [page, event, all, data, today, save, person, runs, mayChange, events, moneyOf, ask, say]);

  return <ProtoV2 label="Event workspace"><PageV2 key={text(event?.id)} config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
