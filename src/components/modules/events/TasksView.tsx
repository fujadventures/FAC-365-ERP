/*
 * Tasks and run sheets. Task progress/overdue tracking per event plus the
 * time-ordered operational run sheet with versioning.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, uid, today, nowStr, daysUntil, EVENT_PRIORITIES,
} from './shared';
import type { EventTask, EventRunSheet } from './shared';

type Tab = 'tasks' | 'runsheets';
const TASK_STATUSES = ['Not Started', 'In Progress', 'Blocked', 'Completed', 'Cancelled'];
const TEAMS = ['Events Team', 'Marketing', 'Operations', 'Finance', 'Procurement', 'Security', 'IT', 'External Vendor'];

export default function TasksView() {
  const ctx = useEvents();
  const tasks = ctx.datasets.tasks;
  const sheets = ctx.datasets.runSheets;

  const [tab, setTab] = useState<Tab>('tasks');
  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editingTask, setEditingTask] = useState<Record<string, unknown> | null>(null);
  const [editingSheet, setEditingSheet] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => tasks.rows
    .filter(t => !eventFilter || t.eventId === eventFilter)
    .filter(t => !statusFilter || t.status === statusFilter)
    .filter(t => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [t.title, t.assignee, t.team].some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || ''))),
  [tasks.rows, eventFilter, statusFilter, search]);

  const sheetRows = useMemo(() => sheets.rows
    .filter(s => !eventFilter || s.eventId === eventFilter)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)),
  [sheets.rows, eventFilter]);

  const open = rows.filter(t => !['Completed', 'Cancelled'].includes(t.status));
  const overdue = open.filter(t => t.dueDate && t.dueDate < today());
  const completed = rows.filter(t => t.status === 'Completed');
  const avgProgress = rows.length ? Math.round(rows.reduce((s, t) => s + (Number(t.progress) || 0), 0) / rows.length) : 0;

  const saveTask = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingTask || {};
    const rec: EventTask = {
      ...(base as unknown as EventTask),
      ...(data as unknown as EventTask),
      id: isNew ? uid() : String(data.id),
      eventId: String(data.eventId || ''),
      progress: Math.max(0, Math.min(100, Number(data.progress) || 0)),
      estimatedHrs: Number(data.estimatedHrs) || 0,
      actualHrs: Number(base.actualHrs) || 0,
      dependencies: Array.isArray(base.dependencies) ? base.dependencies : [],
      attachments: Array.isArray(base.attachments) ? base.attachments : [],
      comments: Array.isArray(base.comments) ? base.comments : [],
      checklist: Array.isArray(base.checklist) ? base.checklist : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
    };
    if (isNew) tasks.setRows(prev => [rec, ...prev]); else tasks.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    tasks.pushRow(rec);
    ctx.audit(isNew ? 'Task created' : 'Task updated', 'event_tasks', rec.id, rec.title);
    if (isNew && rec.assignee) ctx.notify('Tasks', 'Task assigned', `${rec.title} assigned to ${rec.assignee}.`, rec.id, 'event_tasks');
    ctx.toast(isNew ? 'Task created.' : 'Task updated.');
    setEditingTask(null);
  };

  const advanceTask = (t: EventTask, status: string) => {
    const patch: Partial<EventTask> = { status };
    if (status === 'Completed') patch.progress = 100;
    if (status === 'In Progress' && (Number(t.progress) || 0) === 0) patch.progress = 10;
    tasks.setRows(prev => prev.map(x => x.id === t.id ? { ...x, ...patch } : x));
    tasks.pushRow({ ...t, ...patch });
    ctx.audit(`Task ${status.toLowerCase()}`, 'event_tasks', t.id, t.title);
    if (status === 'Completed') ctx.notify('Tasks', 'Task completed', `${t.title} was completed.`, t.id, 'event_tasks');
    ctx.toast(`Task marked ${status.toLowerCase()}.`);
  };

  const removeTask = (t: EventTask) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete tasks.'); return; }
    if (!window.confirm(`Delete task "${t.title}"?`)) return;
    tasks.setRows(prev => prev.filter(x => x.id !== t.id));
    ctx.audit('Task deleted', 'event_tasks', t.id, t.title);
    ctx.toast('Task deleted.');
  };

  const saveSheet = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingSheet || {};
    const rec: EventRunSheet = {
      ...(base as unknown as EventRunSheet),
      ...(data as unknown as EventRunSheet),
      id: isNew ? uid() : String(data.id),
      eventId: String(data.eventId || ''),
      version: isNew ? 1 : (Number(base.version) || 1) + 1,
      updatedBy: ctx.currentUser?.name || '',
      updatedDate: nowStr(),
    };
    if (isNew) sheets.setRows(prev => [...prev, rec]); else sheets.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    sheets.pushRow(rec);
    ctx.audit(isNew ? 'Run sheet activity added' : 'Run sheet activity updated', 'event_run_sheets', rec.id, `${rec.activity} (v${rec.version})`);
    ctx.toast(isNew ? 'Run sheet activity added.' : `Run sheet updated (v${rec.version}).`);
    setEditingSheet(null);
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Tasks & Run Sheets</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Work breakdown, deadlines and the operational run sheet of the event day.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv(tab === 'tasks' ? 'event-tasks' : 'event-run-sheets',
              (tab === 'tasks' ? rows : sheetRows) as unknown as Record<string, unknown>[], (r: Record<string, unknown>): Record<string, string | number> => {
                if (tab === 'tasks') { const t = r as unknown as EventTask; return { Event: eventTitle(t.eventId), Task: t.title, Assignee: t.assignee, Team: t.team, Due: t.dueDate, Status: t.status, Progress: t.progress }; }
                const s = r as unknown as EventRunSheet;
                return { Event: eventTitle(s.eventId), Date: s.date, Start: s.startTime, End: s.endTime, Activity: s.activity, Location: s.location, Responsible: s.responsible, Status: s.status, Version: s.version };
              })}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'tasks'
              ? setEditingTask({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', status: 'Not Started', priority: 'Medium', progress: 0, startDate: today() })
              : setEditingSheet({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', date: today(), status: 'Planned' })}>
            {tab === 'tasks' ? '+ New Task' : '+ New Run Sheet Entry'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['tasks', 'Tasks'], ['runsheets', 'Run sheets']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Tasks" value={rows.length} />
        <Kpi label="Open" value={open.length} />
        <Kpi label="Overdue" value={overdue.length} warn={overdue.length > 0} />
        <Kpi label="Completed" value={completed.length} />
        <Kpi label="Avg. progress" value={`${avgProgress}%`} />
        <Kpi label="Run sheet activities" value={sheetRows.length} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        {tab === 'tasks' && (
          <select className="form-select" style={{ maxWidth: 160 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {TASK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      {tab === 'tasks' && (
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Task</th><th style={thStyle}>Event</th><th style={thStyle}>Assignee</th>
                <th style={thStyle}>Priority</th><th style={thStyle}>Due</th><th style={thStyle}>Progress</th>
                <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
              </tr></thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={8} msg="No tasks yet." />}
                {rows.map(t => {
                  const late = t.dueDate && t.dueDate < today() && !['Completed', 'Cancelled'].includes(t.status);
                  return (
                    <tr key={t.id} style={{ background: late ? 'rgba(184,49,40,0.05)' : undefined }}>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{t.title}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{t.team || '—'}</div></td>
                      <td style={tdStyle}>{eventTitle(t.eventId)}</td>
                      <td style={tdStyle}>{t.assignee || '—'}</td>
                      <td style={tdStyle}><EvBadge s={t.priority || 'Medium'} /></td>
                      <td style={tdStyle}>{t.dueDate || '—'}{late ? <span style={{ color: 'var(--fac-danger)', fontSize: 12 }}> · {daysUntil(t.dueDate)}d</span> : null}</td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <div style={{ width: 52, height: 6, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${Number(t.progress) || 0}%`, height: '100%', background: t.status === 'Completed' ? '#1F6E43' : '#005172' }} />
                          </div>
                          <span style={{ fontSize: 12 }}>{Number(t.progress) || 0}%</span>
                        </div>
                      </td>
                      <td style={tdStyle}><EvBadge s={t.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {t.status !== 'Completed' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => advanceTask(t, 'Completed')}>Done</button>}
                          {t.status === 'Not Started' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => advanceTask(t, 'In Progress')}>Start</button>}
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingTask(t as unknown as Record<string, unknown>)}>Edit</button>
                          {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => removeTask(t)}>Delete</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'runsheets' && (
        <>
          <div className="badge badge-blue" style={{ display: 'block', padding: 8, marginBottom: 8 }}>
            The run sheet is versioned — every edit increments the version and is written to the audit trail.
          </div>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Date</th><th style={thStyle}>Time</th><th style={thStyle}>Activity</th>
                  <th style={thStyle}>Event</th><th style={thStyle}>Location</th><th style={thStyle}>Responsible</th>
                  <th style={thStyle}>Equipment</th><th style={thStyle}>Status</th><th style={thStyle}>v</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {sheetRows.length === 0 && <EmptyRow colSpan={10} msg="No run sheet activities yet." />}
                  {sheetRows.map(s => (
                    <tr key={s.id}>
                      <td style={tdStyle}>{s.date}</td>
                      <td style={tdStyle}>{s.startTime}–{s.endTime}</td>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{s.activity}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.preparationInstructions || ''}</div></td>
                      <td style={tdStyle}>{eventTitle(s.eventId)}</td>
                      <td style={tdStyle}>{s.location || '—'}</td>
                      <td style={tdStyle}>{s.responsible || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.supportingTeam || ''}</div></td>
                      <td style={tdStyle}>{s.requiredEquipment || '—'}</td>
                      <td style={tdStyle}><EvBadge s={s.status} /></td>
                      <td style={tdStyle}>{s.version}</td>
                      <td style={tdStyle}><button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingSheet(s as unknown as Record<string, unknown>)}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <Panel title="Run sheet notes">
              <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                Emergency contact and version history are stored per activity. Use the event selector to filter to a single event before printing.
              </div>
            </Panel>
          </div>
        </>
      )}

      {editingTask && (
        <RecordForm title={editingTask.id ? 'Edit task' : 'New task'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'title', label: 'Task title', type: 'text', required: true, span: 2 },
          { key: 'description', label: 'Description', type: 'textarea' },
          { key: 'assignee', label: 'Assignee', type: 'select', options: ctx.staff },
          { key: 'team', label: 'Team', type: 'select', options: TEAMS },
          { key: 'priority', label: 'Priority', type: 'select', options: EVENT_PRIORITIES },
          { key: 'status', label: 'Status', type: 'select', options: TASK_STATUSES },
          { key: 'startDate', label: 'Start date', type: 'date' },
          { key: 'dueDate', label: 'Due date', type: 'date' },
          { key: 'estimatedHrs', label: 'Estimated hours', type: 'number' },
          { key: 'progress', label: 'Progress (%)', type: 'number' },
        ]} initial={editingTask} onSubmit={saveTask} onClose={() => setEditingTask(null)} submitLabel={editingTask.id ? 'Save task' : 'Create task'} width={680} />
      )}

      {editingSheet && (
        <RecordForm title={editingSheet.id ? `Edit run sheet activity (v${Number(editingSheet.version) || 1} → v${(Number(editingSheet.version) || 1) + 1})` : 'New run sheet activity'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'date', label: 'Date', type: 'date', required: true },
          { key: 'startTime', label: 'Start time', type: 'time' },
          { key: 'endTime', label: 'End time', type: 'time' },
          { key: 'activity', label: 'Activity', type: 'text', required: true, span: 2 },
          { key: 'location', label: 'Location', type: 'text' },
          { key: 'responsible', label: 'Responsible', type: 'select', options: ctx.staff },
          { key: 'supportingTeam', label: 'Supporting team', type: 'text' },
          { key: 'requiredEquipment', label: 'Required equipment', type: 'text' },
          { key: 'preparationInstructions', label: 'Preparation instructions', type: 'textarea' },
          { key: 'status', label: 'Status', type: 'select', options: ['Planned', 'Ready', 'In Progress', 'Completed', 'Cancelled'] },
          { key: 'emergencyContact', label: 'Emergency contact', type: 'text' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]} initial={editingSheet} onSubmit={saveSheet} onClose={() => setEditingSheet(null)} submitLabel={editingSheet.id ? 'Save new version' : 'Add activity'} width={720} />
      )}
    </div>
  );
}
