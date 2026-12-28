'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormSection, PageConfig, RowAction, SaveResult, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiFetch, apiJson } from '@/lib/api-client';
import { GRIEVANCE_CATEGORIES, type Announcement, type Grievance, type HrRelationActor, type RelationFile } from '@/lib/hr-relations-types';

type Case = Grievance & { kind: 'case'; canHandle: boolean; files: (RelationFile & { internal?: number })[] };
type Notice = Announcement & { kind: 'notice'; files: RelationFile[]; acknowledgements?: unknown[]; eligibleAccounts: number };
type Row = Case | Notice;
type Saved = { id: string; version: number; status: string };
type Data = { actor: string; staff: boolean; cases: Case[]; notices: Notice[]; people: HrRelationActor[]; handlers: HrRelationActor[]; noticesError: string };

const TONE: Record<string, Tone> = {
  Draft: 'nu', Submitted: 'at', Acknowledged: 'in', Investigating: 'in', 'Awaiting Employee': 'at', 'Resolution Proposed': 'at', Escalated: 'cr', Closed: 'ok', Withdrawn: 'nu',
  'In Review': 'at', Approved: 'in', Published: 'ok', Archived: 'nu',
};
const STAGES = ['Draft', 'Submitted', 'Acknowledged', 'Investigating', 'Resolution Proposed', 'Closed'];
const when = (value?: string) => value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not set';
const isDone = (c: Case) => c.status === 'Closed' || c.status === 'Withdrawn';
/** A person as one choice in a list; the username keeps two people with the same name apart. */
const personLabel = (p: HrRelationActor) => `${p.name} · ${p.dept} (${p.username})`;
const usernameOf = (people: HrRelationActor[], label?: string) => people.find(p => personLabel(p) === label)?.username ?? '';

const post = (action: string, row: { id: string; version: number } | null, data: Record<string, unknown> = {}) =>
  apiJson<Saved>('/api/hr/grievances', { method: 'POST', body: JSON.stringify({ action, id: row?.id, version: row?.version, data }) });

/** The page hands files over as data URLs; the server takes one file at a time. */
function toFile(f: { name: string; data: string }) {
  const [head, body] = f.data.split(',');
  return new File([Uint8Array.from(atob(body), ch => ch.charCodeAt(0))], f.name, { type: head.slice(5).split(';')[0] });
}

/** Runs a save and hands back the server's own words when it is refused. */
const guard = async (work: () => Promise<SaveResult>): Promise<SaveResult> => {
  try { return await work(); } catch (e) { return { error: e instanceof Error ? e.message : 'This could not be saved. Please try again.' }; }
};

const Panel = ({ title, sub, icon, children }: { title: string; sub: string; icon: string; children: React.ReactNode }) => (
  <article className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={icon} /></svg></span><div><h3>{title}</h3><p>{sub}</p></div></header><div style={{ fontSize: 13, color: 'var(--mute)' }}>{children}</div></article>
);

export default function HrRelationsV2({ onAnnouncements }: { onAnnouncements: () => void }) {
  const { currentUser } = useERP();
  const actor = currentUser?.username || '';
  const [payload, setPayload] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    let noticesError = '';
    const [g, a] = await Promise.all([
      apiJson<{ actor: string; staff: boolean; items: Case[]; people?: HrRelationActor[]; handlers?: HrRelationActor[] }>('/api/hr/grievances'),
      // The cases must still open when only the notices fail.
      apiJson<{ items: Notice[] }>('/api/hr/announcements').catch(() => { noticesError = 'HR notices could not be loaded.'; return { items: [] as Notice[] }; }),
    ]);
    if (mine !== turn.current) return;
    setError('');
    setPayload({
      actor: g.actor, staff: g.staff, people: g.people ?? [], handlers: g.handlers ?? [], noticesError,
      cases: g.items.map(c => ({ ...c, kind: 'case' as const })), notices: (a.items ?? []).map(n => ({ ...n, kind: 'notice' as const })),
    });
  }, []);
  useEffect(() => {
    setPayload(null); setError('');
    load().catch(e => setError(e instanceof Error ? e.message : 'Confidential HR cases could not be loaded.'));
    return () => { turn.current++; };
  }, [load, actor, currentUser?.dept, currentUser?.role]);

  // Never show one person's cases to the next person signed in on the same screen.
  const data = payload?.actor === actor ? payload : null;
  const rows = useMemo<Row[]>(() => data ? [...data.cases, ...data.notices].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [], [data]);
  const people = data?.people ?? [];
  const others = people.filter(p => p.username !== actor);
  const nameOf = (username: string) => people.find(p => p.username === username)?.name || username;

  const act = async (row: Case, action: string, values: Record<string, unknown> = {}, message = 'Saved to the HR record.') => guard(async () => {
    await post(action, row, values);
    await load();
    return { message };
  });
  const upload = async (row: Case, json: string, internal: boolean) => guard(async () => {
    const files = JSON.parse(json || '[]') as { name: string; data: string }[];
    let version = row.version;
    try {
      for (const f of files) {
        const form = new FormData();
        form.set('file', toFile(f)); form.set('kind', 'grievances'); form.set('recordId', row.id); form.set('version', String(version)); form.set('internal', String(internal));
        const res = await apiFetch('/api/hr/relations/files', { method: 'POST', body: form });
        if (!res.ok) throw new Error(`${f.name}: ${(await res.json().catch(() => ({}))).error || 'Upload failed.'}`);
        version++; // each stored file is one new version of the case
      }
    } finally { await load(); }
    return { message: internal ? 'File saved. Only HR reviewers can see it.' : 'File saved to the case.' };
  });

  const owns = (r: Row): r is Case => r.kind === 'case' && r.owner === actor;
  const handles = (r: Row): r is Case => r.kind === 'case' && r.canHandle && !isDone(r);
  const step = (label: string, action: string, show: (r: Row) => boolean, message: string): RowAction<Row> =>
    ({ label, tone: 'primary', show, run: r => act(r as Case, action, {}, message) });
  const words = (label: string, action: string, show: (r: Row) => boolean, field: string, message: string, extra: { tone?: RowAction<Row>['tone']; note?: string; key?: string } = {}): RowAction<Row> => ({
    label, tone: extra.tone ?? 'secondary', show,
    ask: { title: label, submit: 'Save', note: extra.note, fields: [{ name: 'text', label: field, kind: 'textarea', required: true, wide: true }] },
    run: (r, v) => act(r as Case, action, { [extra.key ?? 'message']: v?.text }, message),
  });
  const actions: RowAction<Row>[] = [
    step('Submit to HR reviewer', 'submit', r => owns(r) && r.status === 'Draft', 'Sent to an independent HR reviewer.'),
    step('Acknowledge case', 'acknowledge', r => handles(r) && r.status === 'Submitted', 'Case acknowledged.'),
    step('Start investigation', 'investigate', r => handles(r) && ['Acknowledged', 'Awaiting Employee'].includes(r.status), 'Investigation started.'),
    words('Propose resolution', 'resolve', r => handles(r) && r.status === 'Investigating', 'Proposed resolution and next steps', 'Resolution sent to the employee.', { tone: 'primary', key: 'resolution' }),
    words('Record final decision', 'resolve', r => handles(r) && r.status === 'Escalated', 'Final appeal decision and next steps', 'Decision recorded and case closed.', { tone: 'primary', key: 'resolution' }),
    step('Accept resolution', 'accept', r => owns(r) && r.status === 'Resolution Proposed', 'Resolution accepted and case closed.'),
    words('Appeal', 'appeal', r => owns(r) && r.status === 'Resolution Proposed' && !r.appealed, 'Appeal reason', 'Appeal sent to independent management.', { note: 'You can appeal once. Independent management decides.' }),
    words('Request information', 'request-info', r => handles(r) && ['Acknowledged', 'Investigating'].includes(r.status), 'Information needed from the employee', 'Request sent to the employee.'),
    words('Internal note', 'internal-note', handles, 'Note', 'Internal note saved.', { note: 'Only HR reviewers of this case can read it.' }),
    {
      label: 'Reassign or set due date', tone: 'secondary', show: r => handles(r) && r.status !== 'Draft',
      ask: {
        title: 'Reassign or set due date', submit: 'Save', initial: r => ({ due: (r as Case).dueDate || '' }),
        fields: r => [
          { name: 'due', label: 'Review due date', kind: 'date' },
          { name: 'handler', label: 'New independent reviewer', kind: 'select', options: (data?.handlers ?? []).filter(p => ![(r as Case).owner, (r as Case).respondent, (r as Case).handler].includes(p.username)).map(personLabel) },
        ],
      },
      run: (r, v) => guard(async () => {
        const c = r as Case, handler = usernameOf(data?.handlers ?? [], v?.handler), due = v?.due && v.due !== c.dueDate ? v.due : '';
        if (!handler && !due) return { error: 'Choose a new date or a new reviewer.' };
        try {
          // The date goes first: after reassigning, this person may no longer change the case.
          const dated = due ? await post('set-due', c, { dueDate: due }) : c;
          if (handler) await post('assign', dated, { handler });
        } finally { await load(); }
        return { message: 'Saved to the HR record.' };
      }),
    },
    {
      label: 'Add file', tone: 'secondary', show: handles,
      ask: {
        title: 'Add file', submit: 'Add', initial: () => ({ who: 'HR reviewers only' }),
        fields: [{ name: 'files', label: 'PDF, PNG or JPEG', kind: 'file', required: true, wide: true }, { name: 'who', label: 'Who can see it', kind: 'select', options: ['HR reviewers only', 'The employee too'], required: true }],
      },
      run: (r, v) => upload(r as Case, v?.files || '', v?.who !== 'The employee too'),
    },
    words('Withdraw', 'withdraw', r => owns(r) && ['Draft', 'Submitted'].includes(r.status), 'Reason', 'Case withdrawn.', { tone: 'danger' }),
    { label: 'Open in HR Announcements', tone: 'primary', show: r => r.kind === 'notice', run: () => onAnnouncements() },
  ];

  const sections: FormSection[] = [{
    legend: 'Your concern',
    fields: [
      { name: 'title', label: 'Subject', required: true, wide: true },
      { name: 'category', label: 'Category', kind: 'select', options: [...GRIEVANCE_CATEGORIES], required: true },
      { name: 'priority', label: 'Priority', kind: 'select', options: ['Normal', 'Urgent'], required: true },
      { name: 'respondent', label: 'Person involved (optional, never reviews the case)', kind: 'select', options: others.map(personLabel), wide: true },
      { name: 'description', label: 'Details, dates and the support you need', kind: 'textarea', required: true, wide: true },
    ],
  }];
  const body = (v: Record<string, string>) => ({ title: v.title, category: v.category, priority: v.priority, description: v.description, respondent: usernameOf(others, v.respondent) });

  const config: PageConfig<Row> = {
    title: 'Employee Relations',
    purpose: 'Confidential grievances and HR announcements',
    crumb: 'Employee Relations',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'Employee Grievances',
    listSub: 'Click a row to open it',
    emptyText: error || (data ? 'No records.' : 'Loading…'),
    note: error ? <span role="alert">{error}</span> : undefined,
    columns: [
      { key: 'reference', label: 'Reference', kind: 'ref' },
      { key: 'title', label: 'Subject', clamp: true },
      { key: 'category', label: 'Category' },
      { key: 'employee', label: 'Employee', kind: 'person', value: r => r.kind === 'case' ? r.ownerName : r.authorName },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'priority', label: 'Priority' },
      { key: 'updatedAt', label: 'Updated', kind: 'date', value: r => r.updatedAt.slice(0, 10) },
    ],
    statusTone: TONE,
    kpis: rs => {
      const cases = rs.filter((r): r is Case => r.kind === 'case');
      return [
        { label: 'Open', value: String(cases.filter(c => !isDone(c)).length), note: 'Not closed yet', tone: 'at', icon: 'alert' },
        { label: 'Investigating', value: String(cases.filter(c => c.status === 'Investigating').length), note: 'In progress', tone: 'in', icon: 'clock' },
        { label: 'Closed', value: String(cases.filter(isDone).length), note: 'Resolved or withdrawn', tone: 'ok', icon: 'check' },
      ];
    },
    noAllTab: true,
    firstTab: 'Grievances',
    tabs: [
      { label: 'Grievances', match: r => r.kind === 'case' },
      { label: 'Announcements', match: r => r.kind === 'notice' },
      { label: 'Pulse survey', match: () => false },
    ],
    filters: [
      { key: 'status', label: 'Status', value: r => r.status },
      { key: 'category', label: 'Category', value: r => r.category },
      { key: 'mine', label: 'Cases', value: r => r.kind === 'case' && r.owner === actor ? 'My cases' : 'Others' },
    ],
    panels: rs => {
      const cases = rs.filter(r => r.kind === 'case'), notices = rs.filter((r): r is Notice => r.kind === 'notice');
      const read = notices.filter(n => n.status === 'Published' && n.requiresAcknowledgement && n.acknowledgements);
      return [
        <Panel key="g" title="Employee Grievances" sub="Cases" icon="M4 3h16v10H8l-4 4z">{cases.length} record(s)</Panel>,
        <Panel key="a" title="HR Announcements" sub="Read rate · live announcements" icon="M3 7h4l9-4v14l-9-4H3z">
          {data?.noticesError || (read.length
            ? read.slice(0, 5).map(n => <div key={n.id}>{n.title}: {n.acknowledgements!.length} of {n.eligibleAccounts} read</div>)
            : `${notices.filter(n => n.status === 'Published').length} live announcement(s)`)}
        </Panel>,
        <Panel key="p" title="Pulse · score out of 10" sub="Anonymous pulse survey" icon="M8 12h8M12 8v8">Not tracked in the ERP yet</Panel>,
        <Panel key="t" title="Teams to follow up" sub="Low-score teams" icon="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8">Needs the pulse survey</Panel>,
      ];
    },
    flow: r => r.kind === 'notice' ? ['Draft', 'In Review', 'Approved', 'Published', 'Archived']
      : r.status === 'Withdrawn' ? ['Draft', 'Submitted', 'Withdrawn']
        : r.appealed ? [...STAGES.slice(0, 5), 'Escalated', 'Closed'] : STAGES,
    // Waiting for the employee's answer is part of the investigation.
    flowStage: r => r.status === 'Awaiting Employee' ? 'Investigating' : r.status,
    detailTop: r => r.kind === 'case' && !isDone(r) ? <p className="fnote">Comments are shared between the employee and the HR reviewer.{r.canHandle ? ' Use Internal note for HR only. Files dropped here are seen by HR reviewers only.' : ''}</p> : null,
    more: r => r.kind === 'notice' ? [['Notice', r.body], ['Audience', r.audience === 'All Employees' ? 'All employees' : r.departments.join(', ')]] : [
      ['Department', r.dept || '—'],
      ['Details', r.description || '—'],
      ['Person involved', r.respondent ? nameOf(r.respondent) : 'Not specified'],
      ['Assigned reviewer', r.handler ? nameOf(r.handler) : 'Assigned on submission'],
      ['Review due', r.dueDate || 'Not set'],
      ...(r.resolution ? [[r.status === 'Closed' && r.appealed ? 'Management decision' : 'Proposed resolution', r.resolution] as [string, string]] : []),
    ],
    history: r => (r.history ?? []).map(h => ({ title: h.action.replace(/-/g, ' '), meta: `${when(h.date)} · ${h.status}` })),
    documents: r => r.files.map(f => ({ name: f.name, meta: `${Math.ceil(f.size / 1024)} KB${'internal' in f && f.internal ? ' · HR reviewers only' : ''}`, href: `/api/hr/relations/files?id=${encodeURIComponent(f.id)}` })),
    onAttach: (r, files) => r.kind === 'case' && !isDone(r) ? upload(r, files, r.canHandle) : { error: 'Files cannot be added to this record.' },
    comments: r => r.kind === 'case' ? r.messages.map(m => ({ who: m.authorName, when: `${when(m.date)}${m.internal ? ' · Internal HR note' : ''}`, text: m.message })) : [],
    onComment: (r, text) => (r.kind !== 'case' || isDone(r) || r.status === 'Draft'
      ? { error: 'Comments open when the case is submitted and end when it is closed.' }
      : act(r, 'comment', { message: text }, 'Comment posted')) as unknown as void,
    actions,
    edit: {
      title: 'Edit draft', submit: 'Save draft', sections,
      values: r => {
        const c = r as Case, person = others.find(p => p.username === c.respondent);
        return { title: c.title, category: c.category, priority: c.priority, description: c.description, respondent: person ? personLabel(person) : '' };
      },
      onSave: (r, v) => act(r as Case, 'edit', body(v), 'Draft saved.'),
    },
    canEdit: r => owns(r) && r.status === 'Draft',
    form: data ? {
      title: 'Raise a concern', submit: 'Submit', sections,
      onDraft: v => guard(async () => { await post('create', null, body(v)); await load(); return { message: 'Draft saved. Only you can see it.' }; }),
      onSubmit: v => guard(async () => {
        const draft = await post('create', null, body(v));
        // The draft exists now, so a failed send must not leave the form open to create it twice.
        try { await post('submit', draft); } catch (e) { await load(); return { message: `Saved as a draft, not sent: ${e instanceof Error ? e.message : 'try again.'}` }; }
        await load();
        return { message: 'Sent to an independent HR reviewer.' };
      }),
      hint: () => <p className="fnote">This is a named confidential case. Only you and the independent reviewers can open it. You can add files after saving.</p>,
    } : undefined,
    onCreate: data ? () => {} : undefined,
    createLabel: 'Raise a concern',
    createPreset: { category: 'Workplace Conduct', priority: 'Normal' },
    extraButtons: data?.staff ? [{ label: 'Announcement', icon: 'plus', run: onAnnouncements }] : [],
    onRefresh: load,
    idOf: r => r.id,
    detailRef: r => r.reference,
    detailTitle: r => r.title,
    statusOf: r => r.status,
    searchText: r => [r.reference, r.title, r.category, r.status, r.kind === 'case' ? r.ownerName : r.authorName].join(' '),
  };
  return <ProtoV2 label="Employee Relations"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
