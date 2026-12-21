'use client';

import { Fragment, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { requestActions } from '@/lib/it-workflow';
import { pickTechnician } from '@/lib/it-service-desk';
import { useIt, uid, nowStr, today, nextRef, saveNewItRecord } from './shared';
import type { ITRequest } from './shared';
import { KnowledgePanel } from './TicketsView';

/*
 * IT · Requests & Catalogue in the approved design (08-IT--requests.html).
 * Rows are the real `it_requests` table. Approvals, the fulfilment ticket and
 * the starter / leaver checklist all go through the IT workflow (PATCH /api/it).
 */

const STAGE: Record<string, string> = {
  Submitted: 'Submitted', 'Under Review': 'Under review', 'Pending Approval': 'Waiting approval',
  Approved: 'Approved', Assigned: 'Being done', 'In Progress': 'Being done',
  Fulfilled: 'Done', Closed: 'Closed', Rejected: 'Rejected', Cancelled: 'Cancelled',
};
const TONE: Record<string, Tone> = {
  Submitted: 'nu', 'Under review': 'in', 'Waiting approval': 'at', Approved: 'in', 'Being done': 'in',
  Done: 'ok', Closed: 'ok', Rejected: 'cr', Cancelled: 'cr',
};
const ITEMS = ['ERP access', 'Software licence', 'Hardware', 'VPN', 'Email group', 'New starter', 'Leaver', 'Moves to new job'];
const OPEN = ['Submitted', 'Under Review', 'Pending Approval', 'Approved', 'Assigned', 'In Progress'];
const DOING = ['Approved', 'Assigned', 'In Progress'];

/* What IT does for each people change (the design's "New starter and leaver" panel). */
const CHECKLISTS: Record<string, string[]> = {
  'New starter': ['Laptop', 'Email', 'ERP role', 'Wi-Fi', 'Badge'],
  Leaver: ['Disable account on last day', 'Collect laptop', 'Free licences', 'Remove ERP role'],
  'Moves to new job': ['Remove old ERP role', 'Add new ERP role'],
};

type Step = { step: string; done: boolean; by?: string; at?: string };
const stepsOf = (r: ITRequest): Step[] => {
  /* The loader turns JSON text into arrays; a workflow reply still carries the text. */
  const raw: unknown = r.checklist;
  try { const list = Array.isArray(raw) ? raw : JSON.parse(String(raw || '[]')); if (Array.isArray(list) && list.length) return list as Step[]; } catch { /* fall back */ }
  return (CHECKLISTS[r.type] || []).map(step => ({ step, done: false }));
};
/* IT stamps are UTC: ISO with Z, or "YYYY-MM-DD HH:mm" from nowStr(). */
const parse = (s?: string) => (!s ? NaN : s.includes('T') ? new Date(s).getTime() : new Date(`${s.length <= 10 ? `${s}T00:00` : s.replace(' ', 'T')}Z`).getTime());
const days = (ms: number) => ms / 86_400_000;
const shortDate = (s?: string) => (s ? new Date(parse(s)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function RequestsV2() {
  const it = useIt();
  const erp = useERP();
  const ds = it.datasets.requests;
  const [showCatalogue, setShowCatalogue] = useState(false);
  const user = it.currentUser;
  const me = user?.name || user?.username || '';

  const rows = useMemo(
    () => [...ds.rows].sort((a, b) => String(b.updatedDate || b.createdDate || '').localeCompare(String(a.updatedDate || a.createdDate || ''))),
    [ds.rows],
  );
  const actionsFor = (r: ITRequest) => (user ? requestActions(user, { ...r }) : []);
  const forOf = (r: ITRequest) => r.forEmployee || r.requester || '—';
  const approval = (r: ITRequest) => {
    if (r.status === 'Rejected') return 'Rejected';
    if (['Submitted', 'Under Review'].includes(r.status)) return 'IT review first';
    const mgr = r.managerApproval ? 'Manager approved' : 'Manager waiting';
    const itStep = r.itApproval ? 'IT approved' : r.managerApproval ? 'IT waiting' : 'IT next';
    return `${mgr} → ${itStep}`;
  };
  const catalogue = useMemo(() => {
    const names = new Set(ITEMS);
    it.datasets.catalogue.rows.forEach(item => { if (item.active) names.add(item.name); });
    return [...names];
  }, [it.datasets.catalogue.rows]);

  const advance = async (r: ITRequest, action: string, extra: Record<string, unknown> = {}) => {
    const patch = await it.workflow({ kind: 'request', id: r.id, expected: r.status, action, ...extra });
    if (!patch) return;
    ds.setRows(prev => prev.map(x => (x.id === r.id ? { ...x, ...patch } : x)));
    it.audit(`IT request: ${action}`, 'it_requests', r.requestNo, String(extra.reason || ''));
  };

  /* Every workflow step the server offers this user becomes a drawer button. */
  const step = (label: string, action: string, tone: RowAction<ITRequest>['tone'] = 'secondary', ask?: RowAction<ITRequest>['ask']): RowAction<ITRequest> => ({
    label, tone, ask,
    show: r => actionsFor(r).includes(action),
    run: (r, v) => { void advance(r, action, v ?? {}); },
  });
  const checklistAction = (type: string): RowAction<ITRequest> => ({
    label: `${type === 'Moves to new job' ? 'Mover' : type} checklist`, tone: 'primary',
    show: r => it.isItAdmin && r.type === type && DOING.includes(r.status),
    ask: {
      title: `${type} checklist`, submit: 'Save checklist',
      note: 'Choose Done for each step IT has finished.',
      fields: CHECKLISTS[type].map((s, i) => ({ name: `s${i}`, label: s, kind: 'select' as const, options: ['Done', 'Not yet'], required: true })),
      initial: r => Object.fromEntries(stepsOf(r).map((s, i) => [`s${i}`, s.done ? 'Done' : 'Not yet'])),
    },
    run: async (r, v) => {
      const list = CHECKLISTS[type].map((s, i) => ({ step: s, done: v?.[`s${i}`] === 'Done' }));
      const patch = await it.workflow({ kind: 'request', id: r.id, expected: r.status, action: 'Update checklist', fields: { checklist: list } });
      if (patch) ds.setRows(prev => prev.map(x => (x.id === r.id ? { ...x, ...patch } : x)));
    },
  });

  const config = useMemo<PageConfig<ITRequest>>(() => ({
    title: 'Requests & Catalogue',
    purpose: 'IT · ask for something from the catalogue: access, software, hardware, new starters and leavers. Each item has its own approvals and checklist',
    crumb: 'Requests',
    home: { label: 'IT', href: '/it' },
    icon: 'inbox',
    idOf: r => r.id,
    detailRef: r => r.requestNo,
    detailTitle: r => `${r.requiredItem || r.type} · ${forOf(r)}`,
    statusOf: r => r.status,
    stageOf: r => STAGE[r.status] || r.status,
    statusTone: TONE,
    dateOf: r => r.createdDate,
    searchText: r => [r.requestNo, r.type, r.requiredItem, r.requester, r.forEmployee, r.dept, r.justification].join(' '),
    listTitle: 'Requests',
    listSub: 'Click a row to open it',
    emptyText: 'No requests yet',
    columns: [
      { key: 'request', label: 'Request', value: r => r.requiredItem || `${r.type}${r.forEmployee ? ' · ' + r.forEmployee : ''}` },
      { key: 'for', label: 'For', kind: 'person', value: forOf },
      { key: 'item', label: 'Item', value: r => r.type },
      { key: 'approval', label: 'Approval', value: approval },
      { key: 'due', label: 'Due', value: r => (r.requiredDate ? (r.type === 'Leaver' ? `Last day ${shortDate(r.requiredDate)}` : shortDate(r.requiredDate)) : '—') },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(r => OPEN.includes(r.status));
      const starters = open.filter(r => r.type === 'New starter').length;
      const waiting = list.filter(r => r.status === 'Pending Approval');
      const oldest = waiting.reduce((m, r) => Math.max(m, days(Date.now() - parse(r.updatedDate || r.createdDate))), 0);
      const done = list.filter(r => ['Fulfilled', 'Closed'].includes(r.status));
      const dated = done.filter(r => r.requiredDate);
      const onTime = dated.filter(r => parse(r.updatedDate) <= parse(r.requiredDate) + 86_400_000);
      const month = today().slice(0, 7);
      const leavers = list.filter(r => r.type === 'Leaver' && (r.requiredDate || r.createdDate || '').slice(0, 7) === month);
      const leaversDone = leavers.filter(r => { const s = stepsOf(r); return s.length > 0 && s.every(x => x.done); });
      const counts = new Map<string, number>();
      list.forEach(r => counts.set(r.type, (counts.get(r.type) || 0) + 1));
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      const avg = done.length ? done.reduce((s, r) => s + Math.max(0, days(parse(r.updatedDate) - parse(r.createdDate))), 0) / done.length : NaN;
      return [
        { label: 'Open requests', value: String(open.length), note: `${starters} new starter${starters === 1 ? '' : 's'}`, tone: 'in', icon: 'inbox', tab: 'All' },
        { label: 'Waiting approval', value: String(waiting.length), note: waiting.length ? (() => { const d = Math.max(1, Math.round(oldest)); return `Oldest ${d} day${d === 1 ? '' : 's'}`; })() : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Waiting approval' },
        { label: 'Done on time', value: dated.length ? `${Math.round((onTime.length / dated.length) * 100)}%` : '—', note: dated.length ? `${onTime.length} of ${dated.length} by the needed date` : done.length ? 'No needed-by date on finished requests' : 'No finished requests yet', tone: dated.length && onTime.length / dated.length < 0.9 ? 'at' : 'ok', icon: 'check' },
        { label: 'Leavers this month', value: String(leavers.length), note: leavers.length ? `${leaversDone.length} with all access removed` : 'No leavers this month', tone: leavers.length > leaversDone.length ? 'at' : 'ok', icon: 'user' },
        { label: 'Catalogue items', value: String(catalogue.length), note: top ? `Most asked: ${top[0]}` : 'No requests yet', tone: 'nu', icon: 'list' },
        { label: 'Average time', value: Number.isNaN(avg) ? '—' : `${avg.toFixed(1)} days`, note: 'Asked to done', tone: 'nu', icon: 'history' },
      ];
    },
    panels: list => {
      const since = Date.now() - 90 * 86_400_000;
      const counts = new Map<string, number>();
      list.filter(r => parse(r.createdDate) >= since).forEach(r => counts.set(r.type, (counts.get(r.type) || 0) + 1));
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      const openPeople = (type: string) => list.filter(r => r.type === type && OPEN.includes(r.status)).length;
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="bars" size={19} /></span>
              <div><h3>Most asked from the catalogue</h3><p>Last 90 days</p></div>
            </header>
            <dl className="dlg rdl">
              {top.length ? top.map(([name, n]) => (
                <Fragment key={name}><dt>{name}</dt><dd>{n}</dd></Fragment>
              )) : <><dt>No requests in the last 90 days</dt><dd>Shown here as staff use the catalogue</dd></>}
            </dl>
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="users" size={19} /></span>
              <div><h3>New starter and leaver</h3><p>Started by HR, done by IT</p></div>
            </header>
            <dl className="dlg rdl">
              {Object.entries(CHECKLISTS).map(([type, steps]) => (
                <Fragment key={type}>
                  <dt>{type}{openPeople(type) ? ` · ${openPeople(type)} open` : ''}</dt>
                  <dd>{steps.join(', ')}</dd>
                </Fragment>
              ))}
            </dl>
          </article>
        </>
      );
    },
    tabs: [
      { label: 'Waiting for me', match: r => actionsFor(r).length > 0 },
      { label: 'Waiting approval', match: r => ['Submitted', 'Under Review', 'Pending Approval'].includes(r.status) },
      { label: 'Being done', match: r => DOING.includes(r.status) },
      { label: 'Done', match: r => ['Fulfilled', 'Closed'].includes(r.status) },
      { label: 'Rejected', match: r => ['Rejected', 'Cancelled'].includes(r.status) },
    ],
    filters: [
      { key: 'item', label: 'Item', value: r => r.type },
      { key: 'for', label: 'For', value: forOf },
    ],
    extraButtons: it.isItAdmin ? [{ label: 'Catalogue', icon: 'list', run: () => setShowCatalogue(true) }] : [],
    flow: ['Submitted', 'Under review', 'Waiting approval', 'Being done', 'Done'],
    actions: [
      step('Start review', 'Start review', 'primary'),
      step('Send for approval', 'Send for approval', 'primary'),
      step('Approve as manager', 'Manager approval', 'primary'),
      step('Approve for IT', 'IT approval', 'primary'),
      step('Reject', 'Reject', 'danger', { title: 'Reject request', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }),
      {
        label: 'Start', tone: 'primary',
        show: r => actionsFor(r).includes('Create fulfilment ticket'),
        ask: {
          title: 'Start the work', submit: 'Create ticket',
          note: 'One ticket is opened for this request and assigned to the technician.',
          fields: [{ name: 'assignee', label: 'Technician', kind: 'select', options: it.technicians.filter(t => t !== 'IT Support'), required: true }],
          initial: () => ({ assignee: pickTechnician(it.technicians, it.datasets.tickets.rows) }),
        },
        run: async (r, v) => {
          await advance(r, 'Create fulfilment ticket', { assignee: v?.assignee });
          it.notify('IT Request Updates', 'Request being done', `${r.requestNo} — ${r.type}`, r.requestNo, 'requests');
        },
      },
      ...Object.keys(CHECKLISTS).map(checklistAction),
      {
        label: 'Mark done', tone: 'primary',
        show: r => actionsFor(r).includes('Confirm fulfilment') && ['Resolved', 'Closed'].includes(String(it.datasets.tickets.rows.find(t => t.id === r.fulfilmentRef)?.status)),
        run: r => { void advance(r, 'Confirm fulfilment'); },
      },
      step('Close request', 'Close request'),
      {
        label: 'Cancel request', tone: 'danger',
        show: r => actionsFor(r).includes('Cancel request') && it.datasets.tickets.rows.find(t => t.id === r.fulfilmentRef)?.status === 'Cancelled',
        run: r => { void advance(r, 'Cancel request'); },
      },
      { label: 'Open the ticket', show: r => !!r.fulfilmentRef, run: r => { window.location.assign(`/it/tickets?record=${encodeURIComponent(r.fulfilmentRef)}`); } },
    ],
    canEdit: () => false,
    canDelete: () => 'Requests stay on record. Reject or cancel instead.',
    history: r => {
      const list: { title: string; meta: string }[] = [{ title: `Submitted by ${r.requester}`, meta: r.createdDate }];
      if (r.managerApproval) list.push({ title: `Manager approved · ${r.managerApproval.by}`, meta: r.managerApproval.date });
      if (r.itApproval) list.push({ title: `IT approved · ${r.itApproval.by}`, meta: r.itApproval.date });
      if (r.fulfilmentRef) list.push({ title: `Ticket ${r.fulfilmentRef} opened`, meta: '' });
      stepsOf(r).filter(s => s.done).forEach(s => list.push({ title: `Done: ${s.step}${s.by ? ' · ' + s.by : ''}`, meta: s.at || '' }));
      return list.reverse();
    },
    documents: r => (r.files || []).map(f => ({ name: f.name, meta: f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : 'Attached', href: f.data })),
    more: r => {
      const steps = stepsOf(r);
      return [
        ['Ref', r.requestNo],
        ['Asked by', `${r.requester}${r.dept ? ' · ' + r.dept : ''}`],
        ['For', forOf(r)],
        ['Needed by', shortDate(r.requiredDate)],
        ['Reason', r.justification || '—'],
        ['Approval', approval(r)],
        ['Ticket', r.fulfilmentRef || '—'],
        ...(steps.length ? [['Checklist', steps.map(s => `${s.step}: ${s.done ? 'done' : 'not yet'}`).join(' · ')] as [string, string]] : []),
      ];
    },
    createLabel: 'New request',
    onCreate: () => {},
    form: {
      title: 'New request',
      sections: [{
        legend: 'Request',
        fields: [
          { name: 'item', label: 'Item', kind: 'select', options: catalogue, required: true },
          { name: 'forEmployee', label: 'For employee', kind: 'select', options: [...new Set(erp.employees.map(e => e.name).filter(Boolean))].sort(), required: true },
          { name: 'needed', label: 'Needed by', kind: 'date' },
          { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
        ],
      }],
      submit: 'Send for approval',
      flowNote: 'Submitted → IT review → Manager → IT → Done',
      hint: v => (CHECKLISTS[v.item]
        ? <p className="fnote"><Icon name="checks" size={15} />IT will work through: {CHECKLISTS[v.item].join(', ')}</p>
        : null),
      onSubmit: v => {
        void (async () => {
          const requestNo = nextRef(ds.rows as unknown as Record<string, unknown>[], 'requestNo', 'REQ-');
          const steps = CHECKLISTS[v.item];
          const row: ITRequest = {
            id: `ITRQ-${uid()}`, requestNo, requester: me, dept: user?.dept || 'Other',
            type: v.item, justification: v.reason, requiredDate: v.needed || '', relatedApp: '', relatedAsset: '',
            requiredItem: `${v.item} · ${v.forEmployee}`, estimatedCost: 0, status: 'Submitted',
            managerApproval: null, itApproval: null, files: [], fulfilmentRef: '', fulfilmentType: '',
            dueDate: v.needed || '', notes: '', createdBy: user?.username || '', createdDate: today(), updatedDate: nowStr(),
            forEmployee: v.forEmployee, ...(steps ? { checklist: JSON.stringify(steps.map(s => ({ step: s, done: false }))) } : {}),
          };
          try { await saveNewItRecord('it_requests', row); }
          catch (error) { it.toast(error instanceof Error ? error.message : 'Could not send the request.'); return; }
          ds.setRows(prev => [row, ...prev]);
          it.audit('IT request submitted', 'it_requests', requestNo, v.item);
          it.notify('IT Request Updates', 'Request submitted', `${requestNo} — ${v.item}`, requestNo, 'requests');
        })();
      },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, erp.employees, catalogue, me]);

  return (
    <>
      <ProtoV2 label="Requests">
        <PageV2 config={config} rows={rows} />
      </ProtoV2>
      {showCatalogue ? createPortal(
        <div className="modal-overlay" onClick={() => setShowCatalogue(false)}>
          <div className="modal" style={{ maxWidth: 900, padding: 16, maxHeight: '84vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>Service catalogue</strong>
              <button type="button" className="btn-sm" onClick={() => setShowCatalogue(false)}>Close</button>
            </div>
            <KnowledgePanel catalogueOnly />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
