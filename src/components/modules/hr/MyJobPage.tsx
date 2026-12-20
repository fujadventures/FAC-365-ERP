'use client';

/* HR → My Job.
   The signed-in employee's approved job card: duties, manager, KPIs and
   competencies. HR can link an employee to their card from here. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Briefcase, FileText, RefreshCw, UserRound } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import type { JobDocument } from '@/lib/job-description-tree';
import KpiScorecard from './KpiScorecard';
import './my-job.css';

type Row = Record<string, unknown>;
const str = (value: unknown) => (value === null || value === undefined ? '' : String(value));

interface MyJobData {
  employee: Row | null;
  card: JobDocument | null;
  manager: JobDocument | null;
  kpis: Row[];
  canLink: boolean;
  employees: { id: string; name: string; dept: string; role: string; jobCode: string; suggested?: string }[];
}

export default function MyJobPage() {
  const [data, setData] = useState<MyJobData | null>(null);
  const [cards, setCards] = useState<JobDocument[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [jobCode, setJobCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAllDuties, setShowAllDuties] = useState(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(current => (current === message ? '' : current)), 4000);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setData(await apiJson<MyJobData>('/api/hr/my-job'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your job.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!data?.canLink || cards.length) return;
    apiJson<{ documents: JobDocument[] }>('/api/hr/job-descriptions')
      .then(payload => setCards(payload.documents || []))
      .catch(() => setCards([]));
  }, [data?.canLink, cards.length]);

  const card = data?.card ?? null;
  const employee = data?.employee ?? null;
  const duties = useMemo(() => (card?.responsibilities ?? []).slice(0, showAllDuties ? undefined : 6), [card, showAllDuties]);
  const competencies = useMemo(() => card
    ? [
      ['Behavioural', card.competencies.behavioral],
      ['Technical', card.competencies.technical],
      ['Leadership', card.competencies.leadership],
    ] as const
    : [], [card]);

  async function link(empId = employeeId, code = jobCode) {
    if (!empId || !code) { notify('Choose an employee and a job card.'); return; }
    setSaving(true);
    try {
      await apiJson('/api/hr/my-job', { method: 'POST', body: JSON.stringify({ action: 'link', employeeId: empId, jobCode: code }) });
      notify('Employee linked to the job card.');
      setEmployeeId('');
      setJobCode('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not link the card.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mjob">
      <section className="mjob-head">
        <div className="mjob-title">
          <span className="mjob-icon" aria-hidden="true"><Briefcase size={24} /></span>
          <div>
            <h1>My Job</h1>
            <p>Human Resources · your approved role card, duties, KPIs and manager</p>
          </div>
        </div>
        <button type="button" className="mjob-btn" disabled={busy} onClick={() => void load()}><RefreshCw size={14} />Refresh</button>
      </section>

      {error && <p className="mjob-note at">{error}</p>}

      {!busy && data && !employee && (
        <article className="mjob-card">
          <h2><UserRound size={18} /> Your account is not in the employee directory</h2>
          <p>Ask HR to add your employee record. Once it exists, your job card can be linked here.</p>
        </article>
      )}

      {employee && !card && (
        <article className="mjob-card">
          <h2><FileText size={18} /> No job card is linked to your record yet</h2>
          <p>{str(employee.name)} · {str(employee.dept) || 'No department'} · {str(employee.role) || 'No role'}</p>
          {data?.canLink
            ? <p>Use the linking panel below to attach one of the 38 approved cards.</p>
            : <p>Ask HR to link your approved job card.</p>}
        </article>
      )}

      {card && (
        <>
          <article className="mjob-card mjob-identity">
            <div>
              <small>{card.code} · {card.unit}{card.section && card.section !== 'لا ينطبق' ? ` · ${card.section}` : ''}</small>
              <h2>{card.title}</h2>
              <p>{card.summary}</p>
            </div>
            <dl>
              <dt>Manager</dt><dd>{card.reportsTo || '—'}</dd>
              <dt>Role family</dt><dd>{card.jobFamily || '—'}</dd>
              <dt>Work</dt><dd>{card.workConditions['طبيعة العمل'] || '—'}</dd>
              {employee && <><dt>My record</dt><dd>{str(employee.name)} · {str(employee.dept) || 'No department'}</dd></>}
            </dl>
          </article>

          {data?.manager && (
            <p className="mjob-note"><BadgeCheck size={15} /> Reports to <b>{data.manager.title}</b> ({data.manager.unit}).</p>
          )}

          <KpiScorecard notify={notify} />

          <section className="mjob-grid">
            <article className="mjob-card">
              <header><h2>Competencies</h2></header>
              {competencies.map(([label, list]) => list.length > 0 && (
                <div key={label} className="mjob-comp-group">
                  <small>{label}</small>
                  {list.map(item => <span key={item.competency} className="mjob-comp">{item.competency}<em>{item.level}</em></span>)}
                </div>
              ))}
            </article>
            <article className="mjob-card">
              <header>
                <h2>My duties ({card.responsibilities.length})</h2>
                {card.responsibilities.length > 6 && <button type="button" className="mjob-btn" onClick={() => setShowAllDuties(value => !value)}>{showAllDuties ? 'Show less' : 'Show all'}</button>}
              </header>
              <ol className="mjob-duties">{duties.map((duty, index) => <li key={index}>{duty}</li>)}</ol>
            </article>
          </section>

        </>
      )}

      {data && !card && (data.employee || data.canLink) && <KpiScorecard notify={notify} />}

      {data?.canLink && (
        <article className="mjob-card">
          <header><h2>Link employees to job cards</h2><span className="mjob-count">{data.employees.filter(entry => !entry.jobCode).length} without a card</span></header>
          <div className="mjob-link">
            <label>Employee
              <select value={employeeId} onChange={event => setEmployeeId(event.target.value)}>
                <option value="">Select…</option>
                {data.employees.map(entry => (
                  <option key={entry.id} value={entry.id}>{entry.name}{entry.jobCode ? ` · ${entry.jobCode}` : ' · no card'}{entry.dept ? ` · ${entry.dept}` : ''}</option>
                ))}
              </select>
            </label>
            <label>Job card
              <select value={jobCode} onChange={event => setJobCode(event.target.value)}>
                <option value="">Select…</option>
                {cards.map(entry => <option key={entry.code} value={entry.code}>{entry.code} · {entry.title}</option>)}
              </select>
            </label>
            <button type="button" className="mjob-btn primary" disabled={saving || !employeeId || !jobCode} onClick={() => void link()}>{saving ? 'Linking…' : 'Link'}</button>
          </div>
          <table className="mjob-table">
            <thead><tr><th>Employee</th><th>Department</th><th>Role</th><th>Job card</th><th>Suggested</th></tr></thead>
            <tbody>
              {data.employees.map(entry => (
                <tr key={entry.id}>
                  <td>{entry.name}</td><td>{entry.dept || '—'}</td><td>{entry.role || '—'}</td><td>{entry.jobCode || '—'}</td>
                  <td>{entry.suggested
                    ? <button type="button" className="mjob-btn" disabled={saving} title={cards.find(c => c.code === entry.suggested)?.title} onClick={() => void link(entry.id, entry.suggested)}>Use {entry.suggested.replace('CFA-HR-JD-', 'JD-')}</button>
                    : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}

      <p className="mjob-foot">My Job · FAC 360 Enterprise ERP · ERP page <code>/hr/my-job</code></p>
      {toast && <div className="mjob-toast" role="status">{toast}</div>}
    </div>
  );
}
