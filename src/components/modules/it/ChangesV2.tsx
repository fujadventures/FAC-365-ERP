'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { useIt, uid, nowStr, today, nextRef, saveNewItRecord, useItSetting } from './shared';
import type { ITApplication, ITChangeRequest } from './shared';
import { ChangesPanel } from './TicketsView';

/*
 * IT · Changes & Releases in the approved design (08-IT--changes.html).
 * Rows are it_change_requests. Every move goes through the IT workflow, so the
 * server keeps its checks: another officer approves, windows may not overlap on
 * the same system, and nothing but an emergency change is scheduled inside a
 * blackout. Windows are shown as stored ("YYYY-MM-DDTHH:mm"), never converted.
 */

interface Blackout { id: string; from: string; to: string; reason: string }

const STAGE: Record<string, string> = {
  Draft: 'Draft', Submitted: 'Risk check', 'Risk Review': 'Risk check', 'Pending Approval': 'Waiting CAB',
  Scheduled: 'Scheduled', Implementation: 'In progress', Validation: 'In progress',
  Completed: 'Done', Failed: 'Rolled back', Cancelled: 'Cancelled',
};
const TONE: Record<string, Tone> = {
  Draft: 'nu', 'Risk check': 'in', 'Waiting CAB': 'at', Scheduled: 'in', 'In progress': 'in',
  Done: 'ok', 'Rolled back': 'cr', Cancelled: 'nu',
};
const ROLLED = 'Rolled back: ';
const stageOf = (c: ITChangeRequest) => (c.status === 'Closed' ? (String(c.review || '').startsWith(ROLLED) ? 'Rolled back' : 'Done') : STAGE[c.status] || c.status);
const TYPES: Record<string, string> = { Normal: 'Normal Change', Standard: 'Standard Change', Emergency: 'Emergency Change' };
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const DAY = 86_400_000;
/* Wall-clock text is compared as if it were UTC, so no time zone shifts it. */
const wall = (s?: string) => (s ? Date.parse(`${String(s).slice(0, 16).replace(' ', 'T')}:00Z`) : NaN);
const nowWall = () => wall(nowStr());
const dayText = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDay = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const windowText = (c: ITChangeRequest) => {
  if (!c.plannedStart) return '—';
  const s = c.plannedStart.replace(' ', 'T'); const e = String(c.plannedEnd || '').replace(' ', 'T');
  const time = s.slice(11, 16);
  if (!time) return dayText(s);
  return `${dayText(s)} · ${time}${e ? `–${e.slice(0, 10) === s.slice(0, 10) ? e.slice(11, 16) : `${shortDay(e)} ${e.slice(11, 16)}`}` : ''}`;
};

export default function ChangesV2() {
  const it = useIt();
  const ds = it.datasets.changes;
  const rows = ds.rows as ITChangeRequest[];
  const services = (it.datasets.apps.rows as ITApplication[]).filter(a => a.serviceStatus !== 'Retired').map(a => a.name);
  const [blackoutRaw, saveBlackouts] = useItSetting('changeBlackouts', '[]');
  const blackouts = useMemo<Blackout[]>(() => { try { const l = JSON.parse(blackoutRaw); return Array.isArray(l) ? l : []; } catch { return []; } }, [blackoutRaw]);
  const [showBlackouts, setShowBlackouts] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [draft, setDraft] = useState({ from: '', to: '', reason: '' });

  const owners = useMemo(() => [...new Set([...it.technicians.filter(t => t !== 'IT Support'), it.currentUser?.name || ''].filter(Boolean))].sort(), [it.technicians, it.currentUser?.name]);
  const systems = useMemo(() => [...new Set([...services, ...rows.map(r => r.systems).filter(Boolean)])].sort(), [services, rows]);

  /* One or more workflow moves in order; stops at the first refusal. */
  async function move(c: ITChangeRequest, steps: { action: string; review?: string }[], done: string, note?: string) {
    let cur = c;
    for (const s of steps) {
      const patch = await it.workflow({ kind: 'change', id: cur.id, expected: cur.status, action: s.action, ...(s.review ? { review: s.review } : {}) });
      if (!patch) return;
      cur = { ...cur, ...patch } as ITChangeRequest;
      ds.setRows(prev => prev.map(x => (x.id === cur.id ? cur : x)));
    }
    it.audit(done, 'it_change_requests', c.changeNo, note || cur.status);
  }

  async function create(v: Record<string, string>, status: 'Draft' | 'Submitted') {
    const hours = Number(v.duration);
    if (!v.start || !v.time || !Number.isFinite(hours) || hours <= 0 || hours > 72) { it.toast('Set a start date, time and a duration from 0.5 to 72 hours.'); return; }
    const plannedStart = `${v.start}T${v.time}`;
    const plannedEnd = new Date(wall(plannedStart) + hours * 3_600_000).toISOString().slice(0, 16);
    let files = '';
    try { files = (JSON.parse(v.evidence || '[]') as { name: string }[]).map(f => f.name).join(', '); } catch { files = ''; }
    const changeNo = nextRef(rows as unknown as Record<string, unknown>[], 'changeNo', 'CHG-');
    const row: ITChangeRequest = {
      id: `ITCHG-${uid()}`, changeNo, title: v.title.trim(), type: TYPES[v.type] || 'Normal Change', owner: v.owner || it.currentUser?.name || '',
      systems: v.system, justification: '', riskAssessment: v.risk, impactAssessment: '', plannedStart, plannedEnd,
      implementationPlan: v.plan || '', testingPlan: files ? `Test evidence: ${files}` : '', backoutPlan: v.rollback || '',
      status, relatedTickets: [], releaseRef: '', approvals: '', approvedBy: '', approvedDate: '',
      createdBy: it.currentUser?.username || '', createdDate: today(), updatedDate: nowStr(), review: '',
    };
    try { await saveNewItRecord('it_change_requests', row); }
    catch (error) { it.toast(error instanceof Error ? error.message : 'Could not save the change.'); return; }
    ds.setRows(prev => [row, ...prev]);
    it.audit(status === 'Draft' ? 'change saved as draft' : 'change sent to CAB', 'it_change_requests', changeNo, row.title);
    if (status === 'Submitted') it.notify('Change Approvals', `${changeNo} · risk check`, row.title, row.id, 'changes');
  }

  const upcoming = useMemo(() => blackouts.filter(b => b.to >= today()).sort((a, b) => a.from.localeCompare(b.from)), [blackouts]);

  const config = useMemo<PageConfig<ITChangeRequest>>(() => ({
    title: 'Changes & Releases',
    purpose: 'IT · planned changes with risk, rollback plan and what they affect. Changes are blocked during busy dates (events, payroll, month end)',
    titleFirst: true,
    crumb: 'Changes & Releases',
    home: { label: 'IT', href: '/it' },
    icon: 'refresh',
    idOf: c => c.id,
    detailRef: c => c.changeNo,
    detailTitle: c => c.title,
    statusOf: c => c.status,
    stageOf,
    statusTone: TONE,
    searchText: c => [c.title, c.changeNo, c.systems, c.owner, c.riskAssessment, c.type].join(' '),
    listTitle: 'Changes',
    listSub: 'Click a row to open it',
    emptyText: 'No changes yet',
    columns: [
      { key: 'title', label: 'Change' },
      { key: 'changeNo', label: 'Ref', kind: 'ref', value: c => c.changeNo },
      { key: 'systems', label: 'System', value: c => c.systems || '—' },
      { key: 'riskAssessment', label: 'Risk', value: c => c.riskAssessment || '—' },
      { key: 'window', label: 'Window', value: windowText },
      { key: 'owner', label: 'Owner', kind: 'person', value: c => c.owner || '—' },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf },
    ],
    kpis: list => {
      const now = nowWall();
      const year = today().slice(0, 4);
      const q0 = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); })();
      const sched = list.filter(c => c.status === 'Scheduled' && wall(c.plannedStart) >= now && wall(c.plannedStart) <= now + 30 * DAY).sort((a, b) => wall(a.plannedStart) - wall(b.plannedStart));
      const cab = list.filter(c => c.status === 'Pending Approval');
      const oldest = cab.map(c => c.updatedDate || c.createdDate).filter(Boolean).sort()[0];
      const ended = list.filter(c => ['Done', 'Rolled back'].includes(stageOf(c)) && String(c.plannedStart || c.createdDate).startsWith(year));
      const ok = ended.filter(c => stageOf(c) === 'Done').length;
      const rolled = ended.filter(c => stageOf(c) === 'Rolled back');
      const emergency = list.filter(c => c.type === 'Emergency Change' && wall(c.plannedStart || c.createdDate) >= q0);
      return [
        { label: 'Scheduled · 30 days', value: String(sched.length), note: sched[0] ? `Next ${shortDay(sched[0].plannedStart)} ${sched[0].plannedStart.slice(11, 16)}` : 'Nothing scheduled', tone: 'in', icon: 'cal', tab: 'Scheduled' },
        { label: 'Waiting CAB', value: String(cab.length), note: oldest ? `Oldest since ${shortDay(oldest)}` : 'Nothing waiting', tone: cab.length ? 'at' : 'ok', icon: 'users', tab: 'Waiting CAB' },
        { label: `Success rate · ${year}`, value: ended.length ? `${Math.round((ok / ended.length) * 100)}%` : '—', note: ended.length ? `${ok} of ${ended.length}` : 'No finished changes yet', tone: ended.length && ok < ended.length ? 'at' : 'ok', icon: 'check' },
        { label: 'Rolled back', value: String(rolled.length), note: rolled[0] ? rolled[0].title : 'None this year', tone: rolled.length ? 'cr' : 'ok', icon: 'alert', tab: 'Failed' },
        { label: 'Emergency changes', value: String(emergency.length), note: 'This quarter', tone: emergency.length ? 'at' : 'ok', icon: 'flag' },
        { label: 'Blackout dates', value: String(upcoming.length), note: upcoming.length ? upcoming.map(b => b.reason).join(', ').slice(0, 40) : 'None set', tone: 'nu', icon: 'lock' },
      ];
    },
    panels: list => {
      const now = nowWall();
      const items = [
        ...list.filter(c => ['Scheduled', 'Implementation', 'Validation'].includes(c.status) && wall(c.plannedEnd || c.plannedStart) >= now && wall(c.plannedStart) <= now + 30 * DAY)
          .map(c => ({ at: c.plannedStart.slice(0, 10), when: `${shortDay(c.plannedStart)} ${c.plannedStart.slice(11, 16)}`, what: c.title, key: c.id })),
        ...upcoming.filter(b => wall(`${b.from}T00:00`) <= now + 30 * DAY)
          .map(b => ({ at: b.from, when: b.from === b.to ? shortDay(b.from) : `${shortDay(b.from)} – ${shortDay(b.to)}`, what: `Blackout · ${b.reason}`, key: b.id })),
      ].sort((a, b) => a.at.localeCompare(b.at));
      return (
        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="cal" size={19} /></span>
            <div><h3>Change calendar · next 30 days</h3><p>Windows and blackout dates</p></div>
          </header>
          <dl className="dlg rdl">
            {items.length ? items.map(i => (
              <div key={i.key} style={{ display: 'contents' }}><dt>{i.when}</dt><dd>{i.what}</dd></div>
            )) : <><dt>Nothing in the next 30 days</dt><dd>Scheduled windows and blackout dates show here</dd></>}
          </dl>
        </article>
      );
    },
    tabs: [
      { label: 'Waiting CAB', match: c => stageOf(c) === 'Waiting CAB' },
      { label: 'Scheduled', match: c => ['Scheduled', 'In progress'].includes(stageOf(c)) },
      { label: 'Done', match: c => stageOf(c) === 'Done' },
      { label: 'Failed', match: c => stageOf(c) === 'Rolled back' },
    ],
    filters: [
      { key: 'system', label: 'System', value: c => c.systems || '—' },
      { key: 'risk', label: 'Risk', value: c => c.riskAssessment || '—' },
      { key: 'owner', label: 'Owner', value: c => c.owner || '—' },
    ],
    flow: ['Draft', 'Risk check', 'Waiting CAB', 'Scheduled', 'Done'],
    extraButtons: [
      { label: 'Blackout dates', icon: 'lock', run: () => setShowBlackouts(true) },
      ...(it.isItAdmin ? [{ label: 'Full change register', icon: 'list' as const, run: () => setShowRegister(true) }] : []),
    ],
    actions: [
      { label: 'Send to CAB', tone: 'primary', show: c => it.isItAdmin && c.status === 'Draft',
        run: c => move(c, [{ action: 'Submitted' }], 'change sent to CAB') },
      { label: 'Risk checked', tone: 'primary', show: c => it.isItAdmin && ['Submitted', 'Risk Review'].includes(c.status),
        ask: { title: 'Risk check', submit: 'Send to CAB', fields: [{ name: 'note', label: 'What the risk check found', kind: 'textarea', required: true }] },
        run: (c, v) => move(c, [...(c.status === 'Submitted' ? [{ action: 'Risk Review' }] : []), { action: 'Pending Approval' }], 'risk checked', v?.note) },
      { label: 'Approve', tone: 'primary', show: c => it.isItAdmin && c.status === 'Pending Approval',
        run: c => move(c, [{ action: 'Scheduled' }], 'change approved by CAB') },
      { label: 'Reject', tone: 'danger', show: c => it.isItAdmin && ['Submitted', 'Risk Review', 'Pending Approval', 'Scheduled'].includes(c.status),
        ask: { title: 'Reject the change', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (c, v) => move(c, [{ action: 'Cancelled' }], 'change rejected', v?.reason) },
      { label: 'Start', show: c => it.isItAdmin && c.status === 'Scheduled',
        run: c => move(c, [{ action: 'Implementation' }], 'change started') },
      { label: 'Mark done', tone: 'primary', show: c => it.isItAdmin && ['Implementation', 'Validation'].includes(c.status),
        ask: { title: 'Mark done', submit: 'Mark done', fields: [{ name: 'result', label: 'How it was checked', kind: 'textarea', required: true }] },
        run: (c, v) => move(c, [...(c.status === 'Implementation' ? [{ action: 'Validation' }] : []), { action: 'Completed', review: v?.result || '' }], 'change done') },
      { label: 'Roll back', tone: 'danger', show: c => it.isItAdmin && ['Implementation', 'Validation'].includes(c.status),
        ask: { title: 'Roll back', submit: 'Confirm', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (c, v) => move(c, [{ action: 'Failed', review: `${ROLLED}${v?.reason || ''}` }], 'change rolled back') },
      { label: 'Close after review', show: c => it.isItAdmin && ['Completed', 'Failed'].includes(c.status),
        run: c => move(c, [{ action: 'Closed' }], 'change closed') },
    ],
    canEdit: () => false,
    canDelete: () => 'Changes are kept for the audit trail. Reject a change instead.',
    history: c => [
      { title: `Raised by ${c.createdBy || '—'}`, meta: c.createdDate },
      ...(c.approvedBy ? [{ title: `Approved by ${c.approvedBy}`, meta: c.approvedDate }] : []),
      ...(c.review ? [{ title: c.review, meta: c.updatedDate }] : []),
    ],
    more: c => [
      ['Type', c.type || '—'], ['Window', windowText(c)], ['Plan', c.implementationPlan || '—'],
      ['Rollback plan', c.backoutPlan || '—'], ['Testing', c.testingPlan || '—'], ['Result', c.review || '—'],
      ['Register status', c.status],
    ],
    createLabel: 'New change',
    ...(it.isItAdmin ? {
      onCreate: () => {},
      form: {
        title: 'New change',
        sections: [{
          legend: 'Change',
          fields: [
            { name: 'title', label: 'Title', required: true, wide: true },
            systems.length
              ? { name: 'system', label: 'System', kind: 'select' as const, options: systems, required: true }
              : { name: 'system', label: 'System', required: true },
            { name: 'risk', label: 'Risk', kind: 'select' as const, options: ['Low', 'Medium', 'High'], required: true },
            { name: 'type', label: 'Type', kind: 'select' as const, options: ['Normal', 'Standard', 'Emergency'], required: true },
            { name: 'owner', label: 'Owner', kind: 'select' as const, options: owners, required: true },
            { name: 'start', label: 'Start', kind: 'date' as const, required: true },
            { name: 'time', label: 'Start time', kind: 'select' as const, options: TIMES, required: true },
            { name: 'duration', label: 'Duration (hours)', kind: 'number' as const, required: true },
            { name: 'plan', label: 'Plan', kind: 'textarea' as const, required: true, wide: true },
            { name: 'rollback', label: 'Rollback plan', kind: 'textarea' as const, required: true, wide: true },
            { name: 'evidence', label: 'Test evidence', kind: 'file' as const, wide: true },
          ],
        }],
        submit: 'Send to CAB',
        flowNote: 'Draft → Risk check → CAB → Scheduled → Done → Review',
        hint: (v: Record<string, string>) => {
          const hit = v.start && v.type !== 'Emergency' ? upcoming.find(b => v.start >= b.from && v.start <= b.to) : undefined;
          return hit ? <p className="fnote"><Icon name="lock" size={15} />This date is in the blackout &quot;{hit.reason}&quot;. CAB cannot schedule it unless it is an emergency change.</p> : null;
        },
        onSubmit: (v: Record<string, string>) => { void create(v, 'Submitted'); },
        onDraft: (v: Record<string, string>) => { void create(v, 'Draft'); },
      },
    } : {}),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, owners, systems, upcoming]);

  const addBlackout = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.from) || !/^\d{4}-\d{2}-\d{2}$/.test(draft.to) || draft.to < draft.from || !draft.reason.trim()) {
      it.toast('Give a start date, an end date on or after it, and a reason.');
      return;
    }
    const next = [...blackouts, { id: `BO-${uid()}`, from: draft.from, to: draft.to, reason: draft.reason.trim() }].sort((a, b) => a.from.localeCompare(b.from));
    saveBlackouts(JSON.stringify(next));
    it.audit('blackout added', 'it_settings', 'changeBlackouts', `${draft.from} to ${draft.to} · ${draft.reason.trim()}`);
    setDraft({ from: '', to: '', reason: '' });
  };
  const removeBlackout = (b: Blackout) => {
    saveBlackouts(JSON.stringify(blackouts.filter(x => x.id !== b.id)));
    it.audit('blackout removed', 'it_settings', 'changeBlackouts', `${b.from} to ${b.to} · ${b.reason}`);
  };

  return (
    <>
      <ProtoV2 label="Changes & Releases">
        <PageV2 config={config} rows={rows} />
      </ProtoV2>
      {showBlackouts ? createPortal(
        <div className="modal-overlay" onClick={() => setShowBlackouts(false)}>
          <div className="modal" style={{ maxWidth: 620, padding: 18 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>Blackout dates</strong>
              <button type="button" className="btn-sm" onClick={() => setShowBlackouts(false)}>Close</button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-sub)', margin: '0 0 12px' }}>No change is scheduled on these dates unless it is an emergency change. The server checks this when CAB approves.</p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr><th style={{ textAlign: 'left', padding: 6 }}>From</th><th style={{ textAlign: 'left', padding: 6 }}>To</th><th style={{ textAlign: 'left', padding: 6 }}>Reason</th><th /></tr></thead>
              <tbody>
                {blackouts.length ? blackouts.map(b => (
                  <tr key={b.id} style={{ borderTop: '1px solid var(--fac-line)' }}>
                    <td style={{ padding: 6 }}>{dayText(b.from)}</td><td style={{ padding: 6 }}>{dayText(b.to)}</td><td style={{ padding: 6 }}>{b.reason}</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>
                      {it.isItAdmin ? <button type="button" className="btn-sm" onClick={() => removeBlackout(b)}>Remove</button> : null}
                    </td>
                  </tr>
                )) : <tr><td colSpan={4} style={{ padding: 10, color: 'var(--text-sub)' }}>No blackout dates set.</td></tr>}
              </tbody>
            </table>
            {it.isItAdmin ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr auto', gap: 8, marginTop: 14, alignItems: 'end' }}>
                <label style={{ fontSize: 12 }}>From<input type="date" className="form-input" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
                <label style={{ fontSize: 12 }}>To<input type="date" className="form-input" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
                <label style={{ fontSize: 12 }}>Reason<input className="form-input" value={draft.reason} placeholder="Winter Camp, payroll, year end" onChange={e => setDraft({ ...draft, reason: e.target.value })} /></label>
                <button type="button" className="btn-primary btn-sm" onClick={addBlackout}>Add</button>
              </div>
            ) : <p style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 10 }}>Only IT administrators can change blackout dates.</p>}
          </div>
        </div>,
        document.body,
      ) : null}
      {showRegister ? createPortal(
        <div className="modal-overlay" onClick={() => setShowRegister(false)}>
          <div className="modal" style={{ maxWidth: 1100, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>Full change register</strong>
              <button type="button" className="btn-sm" onClick={() => setShowRegister(false)}>Close</button>
            </div>
            <ChangesPanel />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
