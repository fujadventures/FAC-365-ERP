/*
 * Feedback & evaluation — post-event survey responses (rating + comments) and
 * formal event evaluations that are submitted for approval. Ratings are
 * aggregated live; evaluations are persisted to `event_feedback` /
 * `event_evaluations` and approved through the shared SoD decision helper.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel, BarRow, useDecision,
  thStyle, tdStyle, nextRef, uid, today, nowStr,
} from './shared';
import type { EventFeedback, EventEvaluation } from './shared';

type Tab = 'feedback' | 'evaluations';

const FEEDBACK_TYPES = ['Attendee', 'Staff', 'Vendor', 'Sponsor', 'Speaker', 'Partner'];
const EVALUATION_STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected'];

export default function FeedbackView() {
  const ctx = useEvents();
  const feedback = ctx.datasets.feedback;
  const evaluations = ctx.datasets.evaluations;
  const decide = useDecision();

  const [tab, setTab] = useState<Tab>('feedback');
  const [eventFilter, setEventFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editingFeedback, setEditingFeedback] = useState<Record<string, unknown> | null>(null);
  const [editingEval, setEditingEval] = useState<Record<string, unknown> | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => feedback.rows
    .filter(f => !eventFilter || f.eventId === eventFilter)
    .filter(f => !typeFilter || f.type === typeFilter)
    .filter(f => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [f.feedbackNo, f.respondentName, f.comments, f.eventTitle].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [feedback.rows, eventFilter, typeFilter, search]);

  const evalRows = useMemo(() => evaluations.rows
    .filter(e => !eventFilter || e.eventId === eventFilter)
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [evaluations.rows, eventFilter]);

  const avgRating = rows.length ? rows.reduce((s, f) => s + (Number(f.rating) || 0), 0) / rows.length : 0;
  const positive = rows.filter(f => (Number(f.rating) || 0) >= 4).length;
  const detractors = rows.filter(f => (Number(f.rating) || 0) <= 2).length;
  const promoters = rows.filter(f => (Number(f.rating) || 0) === 5).length;
  const nps = rows.length ? Math.round(((promoters - detractors) / rows.length) * 100) : 0;
  const ratingBuckets = [5, 4, 3, 2, 1].map(r => ({ rating: r, count: rows.filter(f => Number(f.rating) === r).length }));

  const saveFeedback = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingFeedback || {};
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventFeedback = {
      ...(base as unknown as EventFeedback),
      ...(data as unknown as EventFeedback),
      id: isNew ? uid() : String(data.id),
      feedbackNo: String(base.feedbackNo || nextRef(feedback.rows as unknown as Record<string, unknown>[], 'feedbackNo', 'FB-')),
      eventId, eventTitle: eventTitle(eventId),
      rating: Number(data.rating) || 3,
      type: String(data.type || base.type || 'Attendee'),
      respondentName: String(data.respondentName || base.respondentName || 'Anonymous'),
      respondentEmail: String(data.respondentEmail || base.respondentEmail || ''),
      comments: String(data.comments || base.comments || ''),
      surveyResponses: (base.surveyResponses as Record<string, unknown>) || {},
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
    };
    if (isNew) feedback.setRows(prev => [rec, ...prev]); else feedback.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    feedback.pushRow(rec);
    ctx.audit(isNew ? 'Feedback recorded' : 'Feedback updated', 'event_feedback', rec.id, `${rec.feedbackNo} · ${rec.rating}/5`);
    ctx.toast(isNew ? 'Feedback recorded.' : 'Feedback updated.');
    setEditingFeedback(null);
  };

  const saveEvaluation = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingEval || {};
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventEvaluation = {
      ...(base as unknown as EventEvaluation),
      ...(data as unknown as EventEvaluation),
      id: isNew ? uid() : String(data.id),
      evaluationNo: String(base.evaluationNo || nextRef(evaluations.rows as unknown as Record<string, unknown>[], 'evaluationNo', 'EVL-')),
      eventId, eventTitle: eventTitle(eventId),
      attendanceVsRegistration: Number(data.attendanceVsRegistration) || 0,
      plannedVsActualBudget: Number(data.plannedVsActualBudget) || 0,
      objectivesAchieved: Number(data.objectivesAchieved) || 0,
      operationalIssues: String(data.operationalIssues || base.operationalIssues || ''),
      incidents: String(data.incidents || base.incidents || ''),
      lessonsLearned: String(data.lessonsLearned || base.lessonsLearned || ''),
      recommendations: String(data.recommendations || base.recommendations || ''),
      finalReport: String(data.finalReport || base.finalReport || ''),
      status: String(base.status || 'Draft'),
      approvedBy: String(base.approvedBy || ''),
      approvedDate: String(base.approvedDate || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) evaluations.setRows(prev => [rec, ...prev]); else evaluations.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    evaluations.pushRow(rec);
    ctx.audit(isNew ? 'Evaluation created' : 'Evaluation updated', 'event_evaluations', rec.id, rec.evaluationNo);
    ctx.toast(isNew ? 'Evaluation created.' : 'Evaluation updated.');
    setEditingEval(null);
  };

  const submitEvaluation = (e: EventEvaluation) => {
    if (!e.finalReport?.trim()) { ctx.toast('Add the final report summary before submitting.'); return; }
    const patch = { status: 'Submitted', updatedDate: nowStr() };
    evaluations.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
    evaluations.pushRow({ ...e, ...patch });
    ctx.audit('Evaluation submitted', 'event_evaluations', e.id, e.evaluationNo);
    ctx.notify('Feedback', 'Evaluation submitted', `${e.evaluationNo} for ${e.eventTitle} awaits approval.`, e.id, 'event_evaluations', 'High');
    ctx.toast('Evaluation submitted for approval.');
  };

  const decideEvaluation = (e: EventEvaluation, action: 'Approved' | 'Rejected') => {
    const ok = decide({
      table: 'event_evaluations', id: e.id,
      patch: { status: action, approvedDate: today() },
      entity: 'Evaluation', entityId: e.id, eventId: e.eventId, eventTitle: e.eventTitle,
      decision: action, previousStatus: e.status, newStatus: action,
      comments: comments[e.id] || '', submittedBy: e.createdBy,
      apply: () => {
        const patch = action === 'Approved'
          ? { status: 'Approved', approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: nowStr() }
          : { status: 'Rejected', approvedBy: '', approvedDate: '', updatedDate: nowStr() };
        evaluations.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
        ctx.audit(`Evaluation ${action.toLowerCase()}`, 'event_evaluations', e.id, e.evaluationNo);
        if (action === 'Approved') ctx.notify('Feedback', 'Evaluation approved', `${e.evaluationNo} approved for ${e.eventTitle}.`, e.id, 'event_evaluations');
      },
    });
    if (ok) { ctx.toast(`Evaluation ${action.toLowerCase()}.`); setComments(c => ({ ...c, [e.id]: '' })); }
  };

  const Star = ({ n }: { n: number }) => (
    <span style={{ color: '#C2A96B', letterSpacing: 1 }}>{'★'.repeat(Math.max(0, Math.min(5, n)))}{'☆'.repeat(Math.max(0, 5 - n))}</span>
  );

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Feedback & Evaluation</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Post-event feedback, satisfaction analytics and formal evaluation sign-off.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => tab === 'feedback'
              ? ctx.exportCsv('event-feedback', rows, f => ({
                  Ref: f.feedbackNo, Event: f.eventTitle, Type: f.type, Respondent: f.respondentName,
                  Rating: f.rating, Comments: f.comments, Date: f.createdDate,
                }))
              : ctx.exportCsv('event-evaluations', evalRows, e => ({
                  Ref: e.evaluationNo, Event: e.eventTitle, AttendancePct: e.attendanceVsRegistration,
                  BudgetPct: e.plannedVsActualBudget, ObjectivesPct: e.objectivesAchieved,
                  Status: e.status, ApprovedBy: e.approvedBy, Recommendations: e.recommendations,
                }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'feedback'
              ? setEditingFeedback({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', type: 'Attendee', rating: 5, respondentName: '' })
              : setEditingEval({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', status: 'Draft', attendanceVsRegistration: 0, plannedVsActualBudget: 0, objectivesAchieved: 0 })}>
            {tab === 'feedback' ? '+ Record Feedback' : '+ New Evaluation'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['feedback', 'Attendee feedback'], ['evaluations', 'Event evaluations']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Responses" value={rows.length} />
        <Kpi label="Average rating" value={avgRating ? `${avgRating.toFixed(2)} / 5` : '—'} />
        <Kpi label="Positive (4–5★)" value={positive} />
        <Kpi label="Net promoter score" value={rows.length ? `${nps}` : '—'} hint="Promoters (5★) minus detractors (1–2★)" />
        <Kpi label="Evaluations" value={evaluations.rows.length} />
        <Kpi label="Awaiting approval" value={evaluations.rows.filter(e => e.status === 'Submitted').length} warn={evaluations.rows.some(e => e.status === 'Submitted')} onClick={() => ctx.goto('approvals')} />
        <Kpi label="Approved" value={evaluations.rows.filter(e => e.status === 'Approved').length} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        {tab === 'feedback' && (
          <>
            <select className="form-select" style={{ maxWidth: 160 }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              <option value="">All respondent types</option>
              {FEEDBACK_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <input className="form-input" style={{ maxWidth: 230 }} placeholder="Search comments / respondents…" value={search} onChange={e => setSearch(e.target.value)} />
          </>
        )}
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>
          {tab === 'feedback' ? `${rows.length} response(s)` : `${evalRows.length} evaluation(s)`}
        </span>
      </Toolbar>

      {tab === 'feedback' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 280px', gap: 12 }}>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Respondent</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Type</th><th style={thStyle}>Rating</th><th style={thStyle}>Comments</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={7} msg="No feedback recorded yet." />}
                  {rows.map(f => (
                    <tr key={f.id}>
                      <td style={tdStyle}><strong>{f.feedbackNo}</strong></td>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{f.respondentName || 'Anonymous'}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{f.respondentEmail || '—'}</div></td>
                      <td style={tdStyle}>{f.eventTitle || eventTitle(f.eventId)}</td>
                      <td style={tdStyle}>{f.type}</td>
                      <td style={tdStyle}><Star n={Number(f.rating) || 0} /></td>
                      <td style={tdStyle}><span style={{ display: 'inline-block', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={f.comments}>{f.comments || '—'}</span></td>
                      <td style={tdStyle}>
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditingFeedback(f as unknown as Record<string, unknown>)}>Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Panel title="Rating distribution">
            {ratingBuckets.map(b => (
              <BarRow key={b.rating} label={`${b.rating} star`} value={b.count} max={Math.max(1, ...ratingBuckets.map(x => x.count))} color={b.rating >= 4 ? '#1F6E43' : b.rating === 3 ? '#C2A96B' : '#A32A22'} />
            ))}
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
              {rows.length === 0 ? 'No responses to analyse.' : `${Math.round((positive / rows.length) * 100)}% of respondents rated the event 4★ or higher.`}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'evaluations' && (
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Ref</th><th style={thStyle}>Event</th><th style={thStyle}>Attendance vs reg.</th>
                <th style={thStyle}>Budget planned vs actual</th><th style={thStyle}>Objectives</th>
                <th style={thStyle}>Status</th><th style={thStyle}>Decision</th>
              </tr></thead>
              <tbody>
                {evalRows.length === 0 && <EmptyRow colSpan={7} msg="No evaluations recorded yet." />}
                {evalRows.map(e => (
                  <tr key={e.id}>
                    <td style={tdStyle}><strong>{e.evaluationNo}</strong><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{e.createdBy}</div></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{e.eventTitle || eventTitle(e.eventId)}</div><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{e.lessonsLearned ? e.lessonsLearned.slice(0, 80) : '—'}</div></td>
                    <td style={tdStyle}>{Number(e.attendanceVsRegistration) || 0}%</td>
                    <td style={tdStyle}>{Number(e.plannedVsActualBudget) || 0}%</td>
                    <td style={tdStyle}>{Number(e.objectivesAchieved) || 0}%</td>
                    <td style={tdStyle}><EvBadge s={e.status} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center' }}>
                        {e.status === 'Draft' && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => submitEvaluation(e)}>Submit</button>}
                        {e.status === 'Submitted' && ctx.canApprove && <>
                          <input className="form-input" style={{ width: 110, fontSize: 10, padding: '3px 5px' }} placeholder="Comment" value={comments[e.id] || ''} onChange={ev => setComments(c => ({ ...c, [e.id]: ev.target.value }))} />
                          <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => decideEvaluation(e, 'Approved')}>Approve</button>
                          <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => decideEvaluation(e, 'Rejected')}>Reject</button>
                        </>}
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditingEval(e as unknown as Record<string, unknown>)}>View / edit</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={{ marginTop: 10 }}>
        <Panel title="Evaluation workflow">
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)', lineHeight: 1.7 }}>
            Evaluations capture attendance against registration, planned vs actual budget, objective achievement, operational issues,
            incidents, lessons learned and recommendations. Submitting locks the draft into review; approval is server-enforced and
            blocked for the evaluation author (segregation of duties). Each decision is written to the immutable approval trail.
          </div>
        </Panel>
      </div>

      {editingFeedback && (
        <RecordForm title={editingFeedback.id ? 'Edit feedback' : 'Record feedback'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'type', label: 'Respondent type', type: 'select', options: FEEDBACK_TYPES },
          { key: 'rating', label: 'Rating (1–5)', type: 'select', options: ['5', '4', '3', '2', '1'] },
          { key: 'respondentName', label: 'Respondent name', type: 'text' },
          { key: 'respondentEmail', label: 'Respondent email', type: 'email' },
          { key: 'comments', label: 'Comments', type: 'textarea' },
        ]} initial={editingFeedback} onSubmit={saveFeedback} onClose={() => setEditingFeedback(null)} submitLabel={editingFeedback.id ? 'Save feedback' : 'Record feedback'} width={640} />
      )}

      {editingEval && (
        <RecordForm title={editingEval.id ? 'Edit evaluation' : 'New event evaluation'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'attendanceVsRegistration', label: 'Attendance vs registration (%)', type: 'number' },
          { key: 'plannedVsActualBudget', label: 'Planned vs actual budget (%)', type: 'number' },
          { key: 'objectivesAchieved', label: 'Objectives achieved (%)', type: 'number' },
          { key: 'status', label: 'Status', type: 'select', options: EVALUATION_STATUSES },
          { key: 'operationalIssues', label: 'Operational issues', type: 'textarea' },
          { key: 'incidents', label: 'Incidents', type: 'textarea' },
          { key: 'lessonsLearned', label: 'Lessons learned', type: 'textarea' },
          { key: 'recommendations', label: 'Recommendations', type: 'textarea' },
          { key: 'finalReport', label: 'Final report summary', type: 'textarea' },
        ]} initial={editingEval} onSubmit={saveEvaluation} onClose={() => setEditingEval(null)} submitLabel={editingEval.id ? 'Save evaluation' : 'Create evaluation'} width={720} />
      )}
    </div>
  );
}
