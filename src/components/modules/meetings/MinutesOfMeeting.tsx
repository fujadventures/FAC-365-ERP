'use client';

/**
 * Minutes of Meeting (MoM) editor — official minutes document for a meeting
 * record. Extends the existing meeting module (no duplicate meetings): all
 * data is held on the AdminMeeting record itself and synced with the existing
 * action-items store on save.
 *
 * Tabs: Overview / Attendees / Agenda / Minutes / Decisions / Actions / History
 * Workflow: Draft → Submitted for Approval → Approved | Returned for
 * Correction → Finalized (rules in @/lib/mom).
 */

import { useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { printContent } from '@/lib/print';
import {
  allowedMomActions, ensureMom, isActionOverdue,
  nextMomRefNo, outstandingActions,
} from '@/lib/mom';
import type {
  AdminActionItem, AdminAttachment, AdminMeeting, MeetingAgendaItem, MeetingMinutes,
} from '@/types';

/* ────────────────────────── small helpers ────────────────────────── */

let seqSeed = Date.now();
const newId = (p: string) => `${p}-${++seqSeed}`;

const nowTs = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const todayStr = () => new Date().toISOString().slice(0, 10);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const MOM_STATUS_BADGE: Record<string, string> = {
  None: 'badge-gray', Draft: 'badge-gray', 'Submitted for Approval': 'badge-gold',
  Approved: 'badge-green', 'Returned for Correction': 'badge-burnt', Finalized: 'badge-blue',
};

const labelize = (v: string) => v;

/* ────────────────────────── component ────────────────────────── */

export default function MinutesOfMeeting({
  meeting, allMeetings, allActionItems, onSave, onClose,
}: {
  meeting: AdminMeeting;
  allMeetings: AdminMeeting[];
  allActionItems: AdminActionItem[];
  /** Full save: writes the meeting record (with structured MoM) and syncs action items. */
  onSave: (meeting: AdminMeeting, actionsForThisMeeting: AdminActionItem[]) => void;
  onClose: () => void;
}) {
  const { currentUser } = useERP();
  const me = currentUser?.name || currentUser?.username || '';
  const role = currentUser?.role;

  /* ── local draft state ── */
  const [draft, setDraft] = useState<AdminMeeting>(() => ({
    ...meeting,
    refNo: meeting.refNo || nextMomRefNo(allMeetings),
    mom: ensureMom(meeting),
    attendance: meeting.attendance?.length ? meeting.attendance : meeting.participants.map(p => ({ name: p, status: 'Present' as const })),
  }));
  const mom = draft.mom!;
  const [actions, setActions] = useState<AdminActionItem[]>(() =>
    allActionItems
      .filter(a => a.meetingId === meeting.id)
      .map(a => ({ ...a })),
  );
  const [files, setFiles] = useState<Attachment[]>([]);
  const [tab, setTab] = useState<'overview' | 'attendees' | 'agenda' | 'minutes' | 'decisions' | 'actions' | 'history'>('overview');
  const [error, setError] = useState('');

  /* dropdown options derived from real records */
  const employeeOptions = useMemo(() => {
    const s = new Set<string>();
    allMeetings.forEach(m => m.participants.forEach(p => { if (p) s.add(p); }));
    draft.participants.forEach(p => { if (p) s.add(p); });
    actions.forEach(a => { if (a.assignee) s.add(a.assignee); });
    return Array.from(s).sort();
  }, [allMeetings, draft.participants, actions]);

  const agendaNumbered = (draft.agendaItems || []).map((it, i) => ({ ...it, id: it.id || `AG-${i + 1}-${it.no}` }));
  const mine = role === 'Super Admin' || role === 'Manager' || role === 'admin';

  /* ── mutations ── */
  const patchMeeting = (patch: Partial<AdminMeeting>) => setDraft(prev => ({ ...prev, ...patch }));
  const patchMom = (patch: Partial<MeetingMinutes>) => setDraft(prev => ({ ...prev, mom: { ...(prev.mom || ensureMom(prev)), ...patch } }));

  const updAction = (id: string, patch: Partial<AdminActionItem>) =>
    setActions(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));

  const addAction = (a?: Partial<AdminActionItem>) =>
    setActions(prev => [{
      id: newId('TMP'),
      meetingId: meeting.id,
      description: '',
      assignee: '',
      dueDate: '',
      priority: 'Medium',
      status: 'Pending',
      ...a,
    } as AdminActionItem, ...prev]);

  const delAction = (id: string) => setActions(prev => prev.filter(a => a.id !== id));

  /* agenda items */
  const addAgendaItem = () => {
    const items = [...agendaNumbered, { id: newId('AG'), no: agendaNumbered.length + 1, topic: '', presentedBy: '', objective: '', discussion: '' }];
    patchMeeting({ agendaItems: items });
  };
  const updAgendaItem = (id: string, patch: Partial<MeetingAgendaItem>) =>
    patchMeeting({ agendaItems: agendaNumbered.map(it => it.id === id ? { ...it, ...patch } : it) });
  const delAgendaItem = (id: string) => {
    const items = agendaNumbered.filter(it => it.id !== id).map((it, i) => ({ ...it, no: i + 1 }));
    patchMeeting({ agendaItems: items });
  };
  const moveAgendaItem = (id: string, dir: -1 | 1) => {
    const idx = agendaNumbered.findIndex(it => it.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= agendaNumbered.length) return;
    const items = [...agendaNumbered];
    [items[idx], items[to]] = [items[to], items[idx]];
    patchMeeting({ agendaItems: items.map((it, i) => ({ ...it, no: i + 1 })) });
  };
  const importAgendaText = () => {
    if (agendaNumbered.length || !(draft.agenda || '').trim()) return;
    const items = (draft.agenda || '').split('\n')
      .map(s => s.replace(/^\s*(\d+[.)]\s*|[-•*]\s*)/, '').trim()).filter(Boolean)
      .map((topic, i) => ({ id: newId('AG'), no: i + 1, topic, presentedBy: '', objective: '', discussion: '' }));
    patchMeeting({ agendaItems: items });
  };

  /* attendees */
  const addAttendee = () =>
    patchMeeting({
      attendance: [...draft.attendance, { name: '', status: 'Present' as const }],
      participants: [...draft.participants, ''],
    });

  const updAttendance = (idx: number, patch: Partial<{ name: string; status: 'Present' | 'Absent' | 'Late' | 'Apologies' }>) =>
    patchMeeting({ attendance: draft.attendance.map((a, i) => i === idx ? { ...a, ...patch } : a) });

  /* ── workflow ── */
  const acts = allowedMomActions(mom, { role, userName: me, chairperson: draft.chairperson });

  const applyTransition = (action: 'save-draft' | 'submit' | 'approve' | 'return' | 'finalize' | 'revise', comment?: string) => {
    try {
      let next = mom;
      if (action === 'save-draft') next = { ...mom, status: mom.status === 'Returned for Correction' ? 'Draft' : (mom.status === 'None' ? 'Draft' : mom.status), recordedBy: me, recordedAt: nowTs(), history: [...mom.history, { action: mom.status === 'Returned for Correction' ? 'Draft Saved (revision)' : 'Draft Saved', user: me, date: nowTs() }] };
      else if (action === 'submit') next = { ...mom, status: 'Submitted for Approval', submittedBy: me, submittedAt: nowTs(), history: [...mom.history, { action: 'Submitted for Approval', user: me, date: nowTs() }] };
      else if (action === 'approve') next = { ...mom, status: 'Approved', reviewedBy: me, reviewedAt: nowTs(), reviewComment: comment || mom.reviewComment, history: [...mom.history, { action: 'Approved', user: me, date: nowTs(), ...(comment ? { comment } : {}) }] };
      else if (action === 'return') {
        if (!comment || !comment.trim()) { setError('A comment is required when returning minutes for correction.'); return; }
        next = { ...mom, status: 'Returned for Correction', reviewedBy: me, reviewedAt: nowTs(), reviewComment: comment, history: [...mom.history, { action: 'Returned for Correction', user: me, date: nowTs(), comment }] };
      }
      else if (action === 'finalize') next = { ...mom, status: 'Finalized', history: [...mom.history, { action: 'Finalized', user: me, date: nowTs() }] };
      else if (action === 'revise') next = { ...mom, status: 'Returned for Correction', history: [...mom.history, { action: 'Revision Opened', user: me, date: nowTs() }] };
      // keep the local editor state in sync with the saved transition
      setDraft(prev => ({ ...prev, mom: next }));
      saveAll({ ...draft, mom: next });
      return true;
    } catch (e) {
      setError(String((e as Error).message || e));
      return false;
    }
  };

  /* ── save / validation ── */
  const validate = (publishing: boolean): string => {
    if (!draft.refNo?.trim()) return 'Meeting reference number is required.';
    if (publishing) {
      if (!mom.summary.trim()) return 'Meeting Summary is required before submitting.';
      if (mom.decisions.some(d => d.text.trim() && !d.agendaId)) return 'Link each decision to an agenda item (or leave the decision empty).';
      for (const a of actions) {
        if (!a.description.trim() || !a.assignee.trim() || !a.dueDate) return 'Every action item needs a description, assignee and due date.';
      }
    }
    return '';
  };

  const saveAll = (meetingDraft: AdminMeeting, publishing = false): boolean => {
    const v = validate(publishing);
    if (v) { setError(v); return false; }
    // Renumber agenda & normalise decisions
    const finalMeeting: AdminMeeting = {
      ...meetingDraft,
      agendaItems: (meetingDraft.agendaItems || []).map((it, i) => ({ ...it, no: i + 1 })),
      // keep the legacy plain agenda in sync for the old views
      agenda: meetingDraft.agenda || (meetingDraft.agendaItems || []).map(it => `${it.no}. ${it.topic}`).join('\n'),
      // persist newly uploaded attachments with the minutes
      attachments: [...(meetingDraft.attachments || []), ...files.map(f => ({ name: f.name, type: f.type, size: f.size, url: '' }))] as AdminMeeting['attachments'],
      history: meetingDraft.history || [],
    };
    // Real ids for new action items
    const existingMax = allActionItems.reduce((mx, a) => { const m = /^AI-0*(\d+)$/.exec(a.id); return m ? Math.max(mx, +m[1]) : mx; }, 0);
    let n = existingMax;
    const realActions = actions.map(a => {
      if (!a.id.startsWith('TMP')) return { ...a, meetingId: meeting.id };
      n += 1;
      return { ...a, id: `AI-${String(n).padStart(3, '0')}`, meetingId: meeting.id };
    });
    onSave(finalMeeting, realActions);
    return true;
  };

  const onSaveClick = (action: 'save-draft') => applyTransition(action);
  const onSubmitClick = () => {
    if (!confirm('Submit these minutes for approval?')) return;
    applyTransition('submit');
  };
  const onApproveClick = () => {
    if (!confirm('Approve these minutes?')) return;
    applyTransition('approve');
  };
  const onReturnClick = () => {
    const c = prompt('Comments for correction (required):') || '';
    if (!c.trim()) return;
    applyTransition('return', c);
  };
  const onFinalizeClick = () => {
    if (!confirm('Finalize these minutes? They become read-only afterwards.')) return;
    applyTransition('finalize');
  };
  const onReviseClick = () => {
    if (!confirm('Open a controlled revision? Minutes will return to "Returned for Correction".')) return;
    applyTransition('revise');
  };

  /* ── print / PDF ── */
  const printMom = () => {
    const att = draft.attendance.length
      ? `<div class="section bump"><h3>Attendance</h3><table><thead><tr><th>#</th><th>Name</th><th>Status</th></tr></thead><tbody>${draft.attendance.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.name)}</td><td><span class="badge badge-${a.status === 'Present' ? 'green' : a.status === 'Late' ? 'gold' : a.status === 'Apologies' ? 'blue' : 'red'}">${a.status}</span></td></tr>`).join('')}</tbody></table></div>`
      : '';
    const ext = draft.externalParticipants?.length
      ? `<div style="font-size:12px;margin-top:-8px;margin-bottom:10px">External participants: ${esc(draft.externalParticipants.join(', '))}</div>` : '';
    const agendaSec = agendaNumbered.length
      ? `<div class="bump"><table><thead><tr><th style="width:34px">#</th><th style="width:190px">Topic</th><th style="width:130px">Presented by</th><th>Discussion / notes</th></tr></thead><tbody>${agendaNumbered.map(it => `<tr><td>${it.no}</td><td>${esc(it.topic || '—')}${it.objective ? `<div style="font-size:12px;color:#666;font-style:italic">Objective: ${esc(it.objective)}</div>` : ''}</td><td>${esc(it.presentedBy || '—')}</td><td>${esc(it.discussion || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : (draft.agenda ? `<div class="bump"><pre style="white-space:pre-wrap;font-size:14px">${esc(draft.agenda)}</pre></div>` : '');
    const secs: [string, string][] = [
      ['Meeting Summary', mom.summary],
      ['Key Points & Observations', mom.keyPoints],
      ['Issues & Challenges', mom.issues],
      ['Risks Identified', mom.risks],
      ['Pending Matters / Next Meeting', mom.pending],
      ['Additional Comments', mom.comments],
    ];
    const decisionsSec = mom.decisions.length
      ? `<div class="section bump"><h3>Decisions Taken</h3><table><thead><tr><th style="width:34px">#</th><th style="width:220px">Agenda item</th><th>Decision</th></tr></thead><tbody>${mom.decisions.map((d, i) => `<tr><td>${i + 1}</td><td>${esc((agendaNumbered.find(it => it.id === d.agendaId) || {}).topic || '—')}</td><td>${esc(d.text || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : '';
    const actionsSec = `<div class="section bump"><h3>Action Items</h3>${actions.length
      ? `<table><thead><tr><th style="width:34px">#</th><th>Action</th><th style="width:120px">Assigned</th><th style="width:60px">Priority</th><th style="width:80px">Due</th><th style="width:80px">Status</th></tr></thead><tbody>${actions.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.description)}${a.remarks ? `<div style="font-size:12px;color:#666">${esc(a.remarks)}</div>` : ''}</td><td>${esc(a.assignee || '—')}</td><td>${esc(a.priority || '—')}</td><td>${esc(a.dueDate || '—')}</td><td>${esc(a.status || '—')}</td></tr>`).join('')}</tbody></table>`
      : '<p style="font-size:12px;color:#666">No action items.</p>'}</div>`;
    const approvals = `<div class="section bump"><h3>Approval</h3><table>
      <tr><td style="width:170px;font-weight:600">Recorded by</td><td>${esc(mom.recordedBy || '—')}${mom.recordedAt ? ` · ${esc(mom.recordedAt)}` : ''}</td></tr>
      <tr><td style="font-weight:600">Submitted by</td><td>${esc(mom.submittedBy || '—')}${mom.submittedAt ? ` · ${esc(mom.submittedAt)}` : ''}</td></tr>
      <tr><td style="font-weight:600">Reviewed by</td><td>${esc(mom.reviewedBy || '—')}${mom.reviewedAt ? ` · ${esc(mom.reviewedAt)}` : ''}</td></tr>
      <tr><td style="font-weight:600">Review comment</td><td>${esc(mom.reviewComment || '—')}</td></tr>
      <tr><td style="font-weight:600">Status</td><td><span class="badge ${MOM_STATUS_BADGE[mom.status] || 'badge-gray'}">${mom.status}</span></td></tr>
    </table></div>`;
    printContent(`Minutes of Meeting — ${draft.refNo || draft.title}`, `
      <div class="meta">
        <span>Ref: ${esc(draft.refNo || '—')}</span>
        <span>Date: ${esc(draft.date)} · ${esc(draft.time || '')}${draft.endTime ? ` - ${esc(draft.endTime)}` : ''}</span>
        <span>${draft.onlineLink ? 'Online: ' + esc(draft.onlineLink) : 'Location: ' + esc(draft.location || '—')}</span>
        <span>Type: ${esc(draft.momType || draft.meetingType || '—')}</span>
        <span>Organizer: ${esc(draft.organizer || '—')}</span>
        <span>Chairperson: ${esc(draft.chairperson || '—')}</span>
        <span>Department: ${esc(draft.department || '—')}${draft.project ? ' · Project: ' + esc(draft.project) : ''}</span>
      </div>
      ${draft.confidential ? '<p class="badge badge-red" style="margin:6px 0 12px">CONFIDENTIAL</p>' : ''}
      ${att}${ext}
      <div class="section bump"><h3>Agenda</h3>${agendaSec}</div>
      ${decisionsSec}
      ${secs.filter(([, v]) => v.trim()).map(([t, v]) => `<div class="section bump"><h3>${t}</h3><div style="font-size:14px;white-space:pre-wrap">${esc(v)}</div></div>`).join('')}
      ${actionsSec}
      ${approvals}
    `);
  };

  /* convenience: outstanding actions from previous meetings (read-only) */
  const outstandingPrev = useMemo(() =>
    outstandingActions(allActionItems.filter(a => a.meetingId !== meeting.id)).slice(0, 30),
    [allActionItems, meeting.id]);

  /* ── derived UI state ── */
  const readOnly = mom.status === 'Finalized' || (!mine && mom.status !== 'Draft' && mom.status !== 'Returned for Correction' && mom.status !== 'None');
  const dis = readOnly ? { disabled: true } : {};
  const inputCls = 'form-input';
  const secTitle = { fontSize: 12, fontWeight: 700, margin: '10px 0 6px', color: 'var(--text-main)' } as const;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 900, maxWidth: '96vw' }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">Minutes of Meeting — {draft.refNo} · {draft.title}</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className={`badge ${MOM_STATUS_BADGE[mom.status] || 'badge-gray'}`} style={{ fontSize: 12 }}>{mom.status}</span>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="form-body">
          {/* quick actions */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <button type="button" className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={printMom}>🖨 Print / PDF</button>
            {(!readOnly && !mom.summary.trim()) && (
              <button type="button" className="btn-sm" title="Fill Key Points / Decisions / Pending from the agenda and attendance"
                onClick={() => patchMom({
                  summary: mom.summary || `Meeting held on ${draft.date} at ${draft.time||'—'}${draft.location ? `, ${draft.location}` : (draft.onlineLink ? ' (online)' : '')}. Chaired by ${draft.chairperson || '—'}. ${draft.attendance.filter(a => a.status === 'Present').length || draft.participants.length} of ${draft.participants.length || draft.attendance.length} participants present.`,
                  keyPoints: mom.keyPoints || agendaNumbered.map(it => `- ${it.topic}`).join('\n'),
                  pending: mom.pending || `Follow-up meeting: date/time to be decided.`,
                })}>✨ Auto-generate draft</button>
            )}
            {error && <span style={{ fontSize: 12, color: 'var(--fac-danger)', fontWeight: 600 }}>⚠ {error}</span>}
          </div>

          {/* tabs */}
          <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', background: 'var(--bg2,#eee)', borderRadius: 10, padding: 3, marginBottom: 12 }}>
            {([
              ['overview', '📋 Overview'], ['attendees', '👥 Attendees'], ['agenda', '🗒 Agenda'],
              ['minutes', '📝 Minutes'], ['decisions', '⚖ Decisions'], ['actions', '🎯 Action Items'], ['history', '🕘 History'],
            ] as [typeof tab, string][]).map(([t, l]) => (
              <button key={t} type="button" onClick={() => setTab(t)}
                style={{ padding: '6px 12px', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontFamily: 'inherit', fontWeight: tab === t ? 700 : 500, background: tab === t ? '#005172' : 'transparent', color: tab === t ? '#fff' : 'var(--text-sub)' }}>
                {l}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Meeting Reference No. (auto)</label>
                  <input className={inputCls} value={draft.refNo || ''} onChange={e => patchMeeting({ refNo: e.target.value })} disabled />
                </div>
                <div className="form-group">
                  <label className="form-label">Title *</label>
                  <input className={inputCls} value={draft.title} onChange={e => patchMeeting({ title: e.target.value })} {...dis} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Meeting Type (MoM document)</label>
                  <select className="form-select" value={draft.momType || mapLegacyType(draft.meetingType)} onChange={e => patchMeeting({ momType: e.target.value as AdminMeeting['momType'] })} {...dis}>
                    {['Internal', 'Management', 'Project', 'Client', 'Operations', 'Other'].map(t => <option key={t} value={t}>{labelize(t)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Confidential</label>
                  <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, paddingTop: 8 }}>
                    <input type="checkbox" checked={!!draft.confidential} onChange={e => patchMeeting({ confidential: e.target.checked })} {...dis} />
                    Hide from non-privileged roles
                  </label>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Meeting Date *</label><input className={inputCls} type="date" value={draft.date} onChange={e => patchMeeting({ date: e.target.value })} {...dis} /></div>
                <div className="form-group" style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}><label className="form-label">Start Time</label><input className={inputCls} type="time" value={draft.time} onChange={e => patchMeeting({ time: e.target.value })} {...dis} /></div>
                  <div style={{ flex: 1 }}><label className="form-label">End Time</label><input className={inputCls} type="time" value={draft.endTime || ''} onChange={e => patchMeeting({ endTime: e.target.value })} {...dis} /></div>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Location / Online Link</label><input className={inputCls} value={draft.onlineLink || draft.location || ''} onChange={e => patchMeeting({ location: e.target.value, onlineLink: /^https?:|^teams\.|^zoom\.|^meet\./i.test(e.target.value) ? e.target.value : '' })} {...dis} /></div>
                <div className="form-group"><label className="form-label">Organizer</label><input className={inputCls} value={draft.organizer} onChange={e => patchMeeting({ organizer: e.target.value })} {...dis} /></div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Chairperson</label>
                  <input className={inputCls} list="mom-employees" value={draft.chairperson || ''} onChange={e => patchMeeting({ chairperson: e.target.value })} {...dis} placeholder="Who chairs the meeting" />
                  <datalist id="mom-employees">{employeeOptions.map(e2 => <option key={e2} value={e2} />)}</datalist>
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <input className={inputCls} value={draft.department || ''} onChange={e => patchMeeting({ department: e.target.value })} {...dis} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Project (optional)</label><input className={inputCls} value={draft.project || ''} onChange={e => patchMeeting({ project: e.target.value })} {...dis} placeholder="Project label" /></div>
                <div className="form-group"><label className="form-label">Status</label><input className={inputCls} value={draft.status} disabled /></div>
              </div>
            </div>
          )}

          {tab === 'attendees' && (
            <div>
              <div className="form-row" style={{ alignItems: 'flex-end' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">External participants (comma-separated)</label>
                  <input className={inputCls} value={(draft.externalParticipants || []).join(', ')} onChange={e => patchMeeting({ externalParticipants: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} {...dis} placeholder="Consultants, guests…" />
                </div>
                <div className="form-group">
                  <button type="button" className="btn-sm" disabled={!!readOnly} onClick={addAttendee}>+ Add attendee</button>
                </div>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr>
                  <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>#</th>
                  <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Participant</th>
                  <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid var(--border)', width: 140 }}>Attendance</th>
                </tr></thead>
                <tbody>
                  {draft.attendance.map((a, i) => (
                    <tr key={i}>
                      <td style={{ padding: '4px 8px', color: 'var(--muted)' }}>{i + 1}</td>
                      <td style={{ padding: '4px 8px' }}>
                        <input className={inputCls} style={{ width: '100%' }} list="mom-employees" value={a.name} onChange={e => updAttendance(i, { name: e.target.value })} />
                      </td>
                      <td style={{ padding: '4px 8px' }}>
                        <select className="form-select" style={{ width: '100%' }} value={a.status} onChange={e => updAttendance(i, { status: e.target.value as typeof a.status })}>
                          {['Present', 'Late', 'Absent', 'Apologies'].map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {draft.attendance.length === 0 && <tr><td colSpan={3} style={{ padding: 10, color: 'var(--muted)', textAlign: 'center' }}>No attendees recorded</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'agenda' && (
            <div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <button type="button" className="btn-sm" disabled={!!readOnly} onClick={addAgendaItem}>+ Add agenda item</button>
                {!agendaNumbered.length && (draft.agenda || '').trim() && (
                  <button type="button" className="btn-sm" onClick={importAgendaText}>⬇ Import from agenda text</button>
                )}
              </div>
              {agendaNumbered.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: 8 }}>No structured agenda items yet — add one above or import the existing agenda text.</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {agendaNumbered.map((it, i) => (
                  <div key={it.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 10, background: 'var(--row-hover)' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <span className="badge badge-blue" style={{ fontSize: 12 }}>{it.no}</span>
                      <input className={inputCls} style={{ flex: 1 }} placeholder={`Topic ${it.no}`} value={it.topic} onChange={e => updAgendaItem(it.id, { topic: e.target.value })} disabled={readOnly} />
                      <input className={inputCls} style={{ width: 160 }} list="mom-employees" placeholder="Presented by" value={it.presentedBy} onChange={e => updAgendaItem(it.id, { presentedBy: e.target.value })} disabled={readOnly} />
                      <button type="button" className="btn-sm" style={{ minWidth: 30 }} onClick={() => moveAgendaItem(it.id, -1)} disabled={i === 0 || readOnly} title="Move up">↑</button>
                      <button type="button" className="btn-sm" style={{ minWidth: 30 }} onClick={() => moveAgendaItem(it.id, 1)} disabled={i === agendaNumbered.length - 1 || readOnly} title="Move down">↓</button>
                      <button type="button" className="btn-sm" style={{ minWidth: 30, color: 'var(--fac-danger)' }} onClick={() => { if (confirm('Delete this agenda item?')) delAgendaItem(it.id); }} disabled={readOnly} title="Delete">✕</button>
                    </div>
                    <input className={inputCls} style={{ width: '100%', marginBottom: 4 }} placeholder="Objective / background" value={it.objective} onChange={e => updAgendaItem(it.id, { objective: e.target.value })} disabled={readOnly} />
                    <textarea className={inputCls} style={{ width: '100%', minHeight: 54 }} placeholder="Discussion notes recorded during the meeting…" value={it.discussion} onChange={e => updAgendaItem(it.id, { discussion: e.target.value })} disabled={readOnly} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'minutes' && (
            <div>
              <div style={secTitle}>1 · Meeting Summary</div>
              <textarea className={inputCls} style={{ width: '100%', minHeight: 80 }} value={mom.summary} onChange={e => patchMom({ summary: e.target.value })} disabled={readOnly} placeholder="Concise summary of the meeting…" />
              <div className="form-row" style={{ marginTop: 8 }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <div style={secTitle}>3 · Key Points & Observations</div>
                  <textarea className={inputCls} style={{ width: '100%', minHeight: 90 }} value={mom.keyPoints} onChange={e => patchMom({ keyPoints: e.target.value })} disabled={readOnly} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <div style={secTitle}>5 · Issues & Challenges</div>
                  <textarea className={inputCls} style={{ width: '100%', minHeight: 90 }} value={mom.issues} onChange={e => patchMom({ issues: e.target.value })} disabled={readOnly} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <div style={secTitle}>6 · Risks Identified</div>
                  <textarea className={inputCls} style={{ width: '100%', minHeight: 80 }} value={mom.risks} onChange={e => patchMom({ risks: e.target.value })} disabled={readOnly} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <div style={secTitle}>7 · Pending Matters / Next Meeting</div>
                  <textarea className={inputCls} style={{ width: '100%', minHeight: 80 }} value={mom.pending} onChange={e => patchMom({ pending: e.target.value })} disabled={readOnly} />
                </div>
              </div>
              <div style={secTitle}>8 · Additional Comments</div>
              <textarea className={inputCls} style={{ width: '100%', minHeight: 60 }} value={mom.comments} onChange={e => patchMom({ comments: e.target.value })} disabled={readOnly} />
              {draft.attachments.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>Meeting attachments ({draft.attachments.length})</div>
                  {draft.attachments.map((a, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', background: 'var(--row-hover)', borderRadius: 6, marginBottom: 3, fontSize: 12 }}>
                      <span>📎 {a.name}</span>
                      {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--fac-primary)', fontWeight: 600, fontSize: 12 }}>Open</a>}
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 8 }}><FileUpload files={files} setFiles={setFiles} /></div>
            </div>
          )}

          {tab === 'decisions' && (
            <div>
              <button type="button" className="btn-sm" disabled={!!readOnly} onClick={() => patchMom({ decisions: [...mom.decisions, { id: newId('DC'), agendaId: agendaNumbered[0]?.id || '', text: '' }] })}>+ Add decision</button>
              {mom.decisions.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: 8, marginTop: 6 }}>No decisions recorded yet.</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                {mom.decisions.map((d, i) => (
                  <div key={d.id} style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginTop: 9, minWidth: 18 }}>{i + 1}.</span>
                    <select className="form-select" style={{ width: 220 }} value={d.agendaId} onChange={e => patchMom({ decisions: mom.decisions.map(x => x.id === d.id ? { ...x, agendaId: e.target.value } : x) })} disabled={readOnly} title="Related agenda item">
                      {agendaNumbered.map(it => <option key={it.id} value={it.id}>{it.no}. {it.topic}</option>)}
                      <option value="">— General —</option>
                    </select>
                    <input className={inputCls} style={{ flex: 1 }} placeholder="Decision taken…" value={d.text} onChange={e => patchMom({ decisions: mom.decisions.map(x => x.id === d.id ? { ...x, text: e.target.value } : x) })} disabled={readOnly} />
                    <button type="button" className="btn-sm" style={{ color: 'var(--fac-danger)' }} onClick={() => patchMom({ decisions: mom.decisions.filter(x => x.id !== d.id) })} disabled={readOnly}>✕</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'actions' && (
            <div>
              {outstandingPrev.length > 0 && (
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '8px 10px', marginBottom: 10, background: 'var(--row-hover)' }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>📌 Outstanding actions from previous meetings ({outstandingPrev.length})</div>
                  {outstandingPrev.map(a => {
                    const m = allMeetings.find(x => x.id === a.meetingId);
                    const od = isActionOverdue(a);
                    return (
                      <div key={a.id} style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', padding: '2px 0' }}>
                        {od && <span className="badge badge-red" style={{ fontSize: 12 }}>Overdue</span>}
                        <span style={{ color: 'var(--text-sub)' }}>{m ? m.refNo || m.title : a.meetingId}</span>
                        <span style={{ flex: 1 }}>{a.description}</span>
                        <span>{a.assignee}</span>
                        <span style={{ color: 'var(--muted)' }}>{a.dueDate}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <button type="button" className="btn-sm" disabled={!!readOnly} onClick={() => addAction()}>+ Add action item</button>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 8 }}>
                <thead><tr>
                  {['#', 'Action', 'Agenda', 'Assigned', 'Priority', 'Start', 'Due', 'Status', 'Progress', 'Remarks', ''].map(h => (
                    <th key={h} style={{ padding: '5px 6px', textAlign: 'left', borderBottom: '1px solid var(--border)', fontSize: 12 }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {actions.map((a, i) => {
                    const od = isActionOverdue(a);
                    return (
                      <tr key={a.id} style={{ background: od ? '#A32A2208' : undefined }}>
                        <td style={{ padding: '4px 6px', color: 'var(--muted)' }}>{i + 1}</td>
                        <td style={{ padding: '4px 6px' }}><input className={inputCls} style={{ width: '100%', minWidth: 150 }} value={a.description} onChange={e => updAction(a.id, { description: e.target.value })} disabled={readOnly} placeholder="Action description" /></td>
                        <td style={{ padding: '4px 6px' }}>
                          <select className="form-select" style={{ width: 110 }} value={a.agendaRef || ''} onChange={e => updAction(a.id, { agendaRef: e.target.value })} disabled={readOnly}>
                            <option value="">—</option>
                            {agendaNumbered.map(it => <option key={it.id} value={it.id}>{it.no}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '4px 6px' }}><input className={inputCls} style={{ width: 110 }} list="mom-employees" value={a.assignee} onChange={e => updAction(a.id, { assignee: e.target.value })} disabled={readOnly} /></td>
                        <td style={{ padding: '4px 6px' }}>
                          <select className="form-select" style={{ width: 86 }} value={a.priority} onChange={e => updAction(a.id, { priority: e.target.value as AdminActionItem['priority'] })} disabled={readOnly}>
                            {['Low', 'Medium', 'High', 'Critical', 'Urgent'].map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '4px 6px' }}><input className={inputCls} style={{ width: 110 }} type="date" value={a.startDate || ''} onChange={e => updAction(a.id, { startDate: e.target.value })} disabled={readOnly} /></td>
                        <td style={{ padding: '4px 6px' }}><input className={inputCls} style={{ width: 110 }} type="date" value={a.dueDate} onChange={e => updAction(a.id, { dueDate: e.target.value })} disabled={readOnly} /></td>
                        <td style={{ padding: '4px 6px' }}>
                          <select className="form-select" style={{ width: 100 }} value={a.status} onChange={e => {
                            const st = e.target.value as AdminActionItem['status'];
                            updAction(a.id, { status: st, completedAt: st === 'Completed' ? (a.completedAt || todayStr()) : a.completedAt });
                          }} disabled={readOnly}>
                            {['Pending', 'In Progress', 'On Hold', 'Completed', 'Cancelled'].map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '4px 6px' }}>
                          <input className={inputCls} style={{ width: 58 }} type="number" min={0} max={100} value={a.progress ?? ''} onChange={e => updAction(a.id, { progress: e.target.value === '' ? undefined : Math.max(0, Math.min(100, +e.target.value)) })} disabled={readOnly} placeholder="%" />
                        </td>
                        <td style={{ padding: '4px 6px' }}><input className={inputCls} style={{ width: 110 }} value={a.remarks || ''} onChange={e => updAction(a.id, { remarks: e.target.value })} disabled={readOnly} /></td>
                        <td style={{ padding: '4px 6px' }}>
                          <button type="button" className="btn-sm" style={{ minWidth: 26, color: 'var(--fac-danger)' }} onClick={() => { if (confirm('Remove this action item?')) delAction(a.id); }} disabled={readOnly}>✕</button>
                        </td>
                      </tr>
                    );
                  })}
                  {actions.length === 0 && <tr><td colSpan={11} style={{ padding: 10, textAlign: 'center', color: 'var(--muted)' }}>No action items for this meeting</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'history' && (
            <div style={{ fontSize: 12 }}>
              {([...(draft.history || []).map(h => ({ ...h, src: 'Meeting', comment: (h as { comment?: string }).comment })), ...mom.history.map(h => ({ ...h, src: 'MoM' }))] as { src: string; action: string; user: string; date: string; comment?: string }[])
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((h, i) => (
                  <div key={i} style={{ padding: '5px 0', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                    <span className="badge badge-gray" style={{ fontSize: 12 }}>{h.src}</span>
                    <strong>{h.action}</strong>
                    <span style={{ color: 'var(--text-sub)' }}>{h.user || '—'}</span>
                    <span style={{ color: 'var(--muted)' }}>{h.date}</span>
                    {h.comment && <span style={{ color: 'var(--fac-accent)' }}>“{h.comment}”</span>}
                  </div>
                ))}
              {(draft.history?.length || 0) + mom.history.length === 0 && <div style={{ color: 'var(--muted)', padding: 8 }}>No history yet.</div>}
            </div>
          )}

          {/* action bar */}
          <div className="form-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn-cancel" onClick={onClose}>Close</button>
            <span style={{ flex: 1 }} />
            {mom.status === 'Submitted for Approval' && mine && !meMatches(draft.chairperson, me) && (
              <span style={{ fontSize: 12, color: 'var(--muted)', alignSelf: 'center' }}>Awaiting chairperson / manager review</span>
            )}
            {acts.includes('save-draft') && <button type="button" className="btn-sm" onClick={() => onSaveClick('save-draft')}>💾 Save Draft</button>}
            {acts.includes('submit') && <button type="button" className="btn-submit" style={{ fontSize: 12 }} onClick={onSubmitClick}>📤 Submit for Approval</button>}
            {acts.includes('approve') && <button type="button" className="btn-submit" style={{ fontSize: 12, background: '#1F6E43' }} onClick={onApproveClick}>✓ Approve</button>}
            {acts.includes('return') && <button type="button" className="btn-sm" style={{ background: '#C46A34', color: '#fff' }} onClick={onReturnClick}>↩ Return for Correction</button>}
            {acts.includes('finalize') && <button type="button" className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={onFinalizeClick}>🔐 Finalize</button>}
            {acts.includes('revise') && <button type="button" className="btn-sm" style={{ background: '#7A3B13', color: '#fff' }} onClick={onReviseClick}>✎ Open Revision</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Maps legacy calendar meetingType to the MoM document type. */
function mapLegacyType(t?: AdminMeeting['meetingType']): 'Internal' | 'Management' | 'Project' | 'Other' {
  if (t === 'External') return 'Management';
  if (t === 'Online') return 'Internal';
  return 'Internal';
}

function meMatches(a?: string, b?: string): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}
