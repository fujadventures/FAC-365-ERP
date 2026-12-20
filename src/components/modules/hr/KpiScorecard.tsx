'use client';

/* My Job → KPI scorecard.
   The employee records each quarter's actual against the KPIs of their own
   job card; the manager (or HR / Strategy) sets targets and approves. */

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Gauge, RotateCcw, Send, Target, Users } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { RAG_LABELS } from '@/lib/strategy-kpi-rules';
import type { Scorecard, ScoreLine, ScorecardView } from '@/lib/kpi-scorecard';

const STATUS_LABEL: Record<ScoreLine['status'], string> = {
  open: 'Not submitted', submitted: 'Waiting for review', approved: 'Approved', returned: 'Returned',
};

const fmt = (value: number | null, unit = '') => (value === null ? '—' : `${value}${unit}`);

function Summary({ card }: { card: Scorecard }) {
  const s = card.summary;
  return (
    <div className="mkpi-tiles">
      <div className="mkpi-tile"><small>KPIs on my card</small><b>{s.kpis}</b></div>
      <div className="mkpi-tile"><small>With a target</small><b>{s.withTarget}</b></div>
      <div className="mkpi-tile"><small>Waiting review</small><b>{s.submitted}</b></div>
      <div className="mkpi-tile"><small>Approved</small><b>{s.approved}</b></div>
      <div className={`mkpi-tile score ${s.rag}`}><small>Quarter score</small><b>{fmt(s.score, '%')}</b><small>{RAG_LABELS[s.rag]}</small></div>
    </div>
  );
}

function MyLine({ line, period, onDone, notify }: { line: ScoreLine; period: string; onDone: () => void; notify: (m: string) => void }) {
  const editable = line.status === 'open' || line.status === 'returned';
  const [actual, setActual] = useState(line.actual === null ? '' : String(line.actual));
  const [note, setNote] = useState(line.note);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (actual === '') { notify('Enter the actual first.'); return; }
    setBusy(true);
    try {
      await apiJson('/api/hr/my-kpis', { method: 'POST', body: JSON.stringify({ action: 'submit', period, index: line.index, actual: Number(actual), note }) });
      notify('Sent to your manager for review.');
      onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not submit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`mkpi-line ${line.status}`}>
      <div className="mkpi-text" dir="rtl" lang="ar">{line.text}</div>
      <div className="mkpi-meta">
        <span className="mkpi-chip"><Target size={13} aria-hidden="true" />Target {line.target === null ? 'not set yet' : `${line.target}${line.direction === 'lower' ? ' (lower is better)' : ''}`}</span>
        <span className={`mkpi-status ${line.status}`}>{STATUS_LABEL[line.status]}</span>
        {line.status === 'approved' && <span className={`mkpi-ach ${line.rag}`}>{fmt(line.achievement, '%')} · {RAG_LABELS[line.rag]}</span>}
      </div>
      {line.status === 'returned' && line.reviewNote && <p className="mkpi-review">Manager note: {line.reviewNote}</p>}
      {editable ? (
        <div className="mkpi-form">
          <label>Actual
            <input type="number" min={0} step="any" inputMode="decimal" value={actual} onChange={e => setActual(e.target.value)} />
          </label>
          <label className="grow">Evidence / note
            <input type="text" maxLength={1000} placeholder="What supports this figure (file, report, register)" value={note} onChange={e => setNote(e.target.value)} />
          </label>
          <button type="button" className="mjob-btn primary" disabled={busy} onClick={() => void submit()}><Send size={13} />{busy ? 'Sending…' : 'Submit'}</button>
        </div>
      ) : (
        <p className="mkpi-done">Actual <b>{fmt(line.actual)}</b>{line.note ? ` · ${line.note}` : ''}{line.reviewedBy ? ` · reviewed by ${line.reviewedBy}` : ''}</p>
      )}
    </li>
  );
}

function TeamLine({ card, line, period, onDone, notify }: { card: Scorecard; line: ScoreLine; period: string; onDone: () => void; notify: (m: string) => void }) {
  const [target, setTarget] = useState(line.target === null ? '' : String(line.target));
  const [direction, setDirection] = useState(line.direction);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await apiJson('/api/hr/my-kpis', { method: 'POST', body: JSON.stringify({ ...body, empId: card.employee.id, period, index: line.index }) });
      notify(done);
      onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`mkpi-line ${line.status}`}>
      <div className="mkpi-text" dir="rtl" lang="ar">{line.text}</div>
      <div className="mkpi-meta">
        <span className={`mkpi-status ${line.status}`}>{STATUS_LABEL[line.status]}</span>
        {line.actual !== null && <span className="mkpi-chip">Actual {line.actual}{line.note ? ` · ${line.note}` : ''}</span>}
        {line.status === 'approved' && <span className={`mkpi-ach ${line.rag}`}>{fmt(line.achievement, '%')}</span>}
      </div>
      {line.status !== 'approved' && (
        <div className="mkpi-form">
          <label>Target
            <input type="number" min={0} step="any" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} />
          </label>
          <label>Direction
            <select value={direction} onChange={e => setDirection(e.target.value as ScoreLine['direction'])}>
              <option value="higher">Higher is better</option>
              <option value="lower">Lower is better</option>
            </select>
          </label>
          <button type="button" className="mjob-btn" disabled={busy || !target} onClick={() => void post({ action: 'target', target: Number(target), direction }, 'Target saved.')}><Target size={13} />Save target</button>
        </div>
      )}
      {line.status === 'submitted' && (
        <div className="mkpi-form">
          <label className="grow">Review note
            <input type="text" maxLength={1000} placeholder="Needed when returning" value={note} onChange={e => setNote(e.target.value)} />
          </label>
          <button type="button" className="mjob-btn primary" disabled={busy} onClick={() => void post({ action: 'review', decision: 'approve', note }, 'Approved.')}><Check size={13} />Approve</button>
          <button type="button" className="mjob-btn" disabled={busy} onClick={() => void post({ action: 'review', decision: 'return', note }, 'Returned to the employee.')}><RotateCcw size={13} />Return</button>
        </div>
      )}
    </li>
  );
}

export default function KpiScorecard({ notify }: { notify: (m: string) => void }) {
  const [view, setView] = useState<ScorecardView | null>(null);
  const [period, setPeriod] = useState('');
  const [open, setOpen] = useState<string>('');
  const [error, setError] = useState('');

  const load = useCallback(async (p = period) => {
    setError('');
    try {
      const data = await apiJson<ScorecardView>(`/api/hr/my-kpis${p ? `?period=${encodeURIComponent(p)}` : ''}`);
      setView(data);
      if (!p) setPeriod(data.period);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the scorecard.');
    }
  }, [period]);

  useEffect(() => { void load(); }, [load]);

  const mine = view?.mine ?? null;
  const team = view?.team ?? [];
  const waiting = team.reduce((sum, card) => sum + card.summary.submitted, 0);

  const mineBlock = (
    <>
      <article className="mjob-card mkpi">
        <header>
          <h2><Gauge size={18} aria-hidden="true" /> My KPI scorecard</h2>
          <label className="mkpi-period">Quarter
            <select value={period} onChange={e => { setPeriod(e.target.value); void load(e.target.value); }}>
              {(view?.periods ?? []).map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        </header>
        {error && <p className="mjob-note at">{error}</p>}
        {mine && !mine.card && <p>Your KPIs appear here once HR links your job card.</p>}
        {mine?.card && (
          <>
            <Summary card={mine} />
            <ol className="mkpi-lines">
              {mine.lines.map(line => <MyLine key={`${line.id}-${line.status}`} line={line} period={period} onDone={() => void load()} notify={notify} />)}
            </ol>
          </>
        )}
      </article>

    </>
  );
  const teamBlock = (
    <>
      {team.length > 0 && (
        <article className="mjob-card mkpi">
          <header>
            <h2><Users size={18} aria-hidden="true" /> {view?.overseer ? 'All scorecards' : 'My team'} · {period}</h2>
            <span className="mjob-count">{waiting} waiting for review</span>
          </header>
          <ul className="mkpi-team">
            {team.map(card => {
              const isOpen = open === card.employee.id;
              return (
                <li key={card.employee.id}>
                  <button type="button" className="mkpi-person" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : card.employee.id)}>
                    {isOpen ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
                    <span className="who"><b>{card.employee.name}</b><small>{card.employee.dept} · <span dir="rtl" lang="ar">{card.card?.title}</span></small></span>
                    {card.summary.submitted > 0 && <span className="mkpi-status submitted">{card.summary.submitted} to review</span>}
                    <span className={`mkpi-ach ${card.summary.rag}`}>{fmt(card.summary.score, '%')}</span>
                  </button>
                  {isOpen && (
                    <ol className="mkpi-lines">
                      {card.lines.map(line => <TeamLine key={`${line.id}-${line.status}-${line.target}`} card={card} line={line} period={period} onDone={() => void load()} notify={notify} />)}
                    </ol>
                  )}
                </li>
              );
            })}
          </ul>
        </article>
      )}
    </>
  );
  /* A manager with submissions waiting sees the team first. */
  return waiting > 0 ? <>{teamBlock}{mineBlock}</> : <>{mineBlock}{teamBlock}</>;
}
