'use client';

import { useEffect, useId, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { budgetCodec, FIN_TABLES } from '@/lib/finance-datasets';
import type { FinanceBudget } from '@/types';

/** Reference metadata only. This does not create a budget commitment or posting. */
export interface RequestBudgetChoice {
  budgetId: string;
  department: string;
  fiscalYear: number;
  fiscalMonth?: number;
  description: string;
  availableAtSelection: number;
  selectedAt: string;
  selectedBy: string;
}
const money = (n: number) => 'AED ' + n.toLocaleString('en-AE', { maximumFractionDigits: 2 });

/**
 * A budget choice written by another module can arrive as a bare
 * `{ budgetId, department }` - the procurement workflow stores exactly that.
 * This panel is reference only, so it shows the parts that exist instead of
 * assuming the picker's full snapshot came with it. Assuming it used to throw
 * on `undefined.toLocaleString()` and took the whole LPO screen down with it.
 */
const shown = (value: unknown): value is string | number => value !== undefined && value !== null && value !== '';
const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const moneyOr = (value: unknown) => {
  const n = asNumber(value);
  return n === null ? 'Not recorded' : money(n);
};
const textOr = (value: unknown) => (shown(value) ? String(value) : 'Not recorded');

export function BudgetChoiceSummary({ choice, amount }: { choice?: RequestBudgetChoice; amount: number }) {
  const requested = asNumber(amount);
  const available = asNumber(choice?.availableAtSelection);
  return <section className="fin-stack" aria-label="Charge to budget">
    <h4 style={{ margin: 0 }}>Charge to Budget</h4>
    {choice ? <>
      <dl className="fin-kv" style={{ margin: 0 }}>
        <dt>Department</dt><dd style={{ margin: 0 }}>{textOr(choice.department)}</dd>
        <dt>Budget year</dt><dd style={{ margin: 0 }}>{textOr(choice.fiscalYear)}</dd>
        <dt>Budget line</dt><dd style={{ margin: 0 }}>{textOr(choice.description || choice.budgetId)} · {textOr(choice.budgetId)}{shown(choice.fiscalMonth) ? ` · Month ${choice.fiscalMonth}` : ''}</dd>
        <dt>Available at selection</dt><dd style={{ margin: 0 }}>{moneyOr(choice.availableAtSelection)}</dd>
        <dt>Requested amount</dt><dd style={{ margin: 0 }}>{requested === null ? 'Not recorded' : money(requested)}</dd>
        {requested !== null && available !== null && <>
          <dt>Projected balance</dt><dd style={{ margin: 0 }}>{money(available - requested)}</dd>
        </>}
      </dl>
      {shown(choice.selectedBy) && (
        <p className="fin-sub" style={{ margin: 0 }}>
          Selected by {String(choice.selectedBy)}{shown(choice.selectedAt) ? ` on ${String(choice.selectedAt)}` : ''}. Reference only; funds have not been reserved or deducted.
        </p>
      )}
    </> : <p className="fin-sub" style={{ margin: 0 }}>No budget selected for this request.</p>}
  </section>;
}

export default function RequestBudgetPicker({ choice, amount, department, userName, onSave }: {
  choice?: RequestBudgetChoice; amount: number; department: string; userName: string;
  onSave: (choice: RequestBudgetChoice) => void;
}) {
  const id = useId();
  const [budgets, setBudgets] = useState<FinanceBudget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [dept, setDept] = useState(choice?.department || department);
  const [year, setYear] = useState(choice?.fiscalYear || new Date().getFullYear());
  const [budgetId, setBudgetId] = useState(choice?.budgetId || '');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    apiJson<Record<string, unknown>[]>(`/api/data?table=${FIN_TABLES.BUDGETS}`).then(rows => {
      if (!Array.isArray(rows)) throw new Error('Invalid budget response');
      const active = rows.filter(row => !row.isDeleted).map(budgetCodec.fromRow)
        .filter(b => b.status === 'Active' && b.id && b.department && Number.isFinite(b.remainingAmount));
      if (!cancelled) setBudgets(active);
    }).catch(() => { if (!cancelled) setError('Budgets could not be loaded. Retry or ask Finance to check budget access.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt]);

  const departments = [...new Set(budgets.map(b => b.department))].sort();
  const years = [...new Set([year, ...budgets.filter(b => b.department === dept).map(b => b.fiscalYear)])].sort((a, b) => b - a);
  const lines = budgets.filter(b => b.department === dept && b.fiscalYear === year);
  const selected = lines.find(b => b.id === budgetId);

  return <section className="fin-stack" aria-label="Select charge to budget">
    <h4 style={{ margin: 0 }}>Select Budget</h4>
    <p className="fin-sub" style={{ margin: 0 }}>Record the funding source for manager review. This selection does not reserve funds or change the approval workflow.</p>
    {loading ? <p role="status">Loading budgets…</p> : error ? <div role="alert">{error} <button type="button" className="btn-sm btn-outline" onClick={() => setAttempt(n => n + 1)}>Retry</button></div> : <>
      <div className="form-row">
        <div className="form-group"><label className="form-label" htmlFor={id + '-dept'}>Budget department</label>
          <select id={id + '-dept'} className="form-select" value={dept} onChange={e => { setDept(e.target.value); setBudgetId(''); setNotice(''); }}>
            <option value="">Select department</option>
            {dept && !departments.includes(dept) && <option value={dept}>{dept} — no active budget</option>}
            {departments.map(d => <option key={d}>{d}</option>)}
          </select></div>
        <div className="form-group"><label className="form-label" htmlFor={id + '-year'}>Budget year</label>
          <select id={id + '-year'} className="form-select" value={year} onChange={e => { setYear(Number(e.target.value)); setBudgetId(''); setNotice(''); }}>{years.map(y => <option key={y}>{y}</option>)}</select></div>
      </div>
      <div className="form-group"><label className="form-label" htmlFor={id + '-line'}>Budget line</label>
        <select id={id + '-line'} className="form-select" value={selected?.id || ''} onChange={e => { setBudgetId(e.target.value); setNotice(''); }}>
          <option value="">Select budget line</option>
          {lines.map(b => <option key={b.id} value={b.id}>{b.description || b.id} · {b.id}{b.fiscalMonth ? ` · Month ${b.fiscalMonth}` : ''} · {money(b.remainingAmount)} available</option>)}
        </select>
        {!lines.length && <p className="fin-sub">No active budget lines for this department and year.</p>}
      </div>
      {selected && <p>Available: <strong>{money(selected.remainingAmount)}</strong> · Requested: <strong>{money(amount)}</strong> · Projected balance: <strong>{money(selected.remainingAmount - amount)}</strong></p>}
      {selected && selected.remainingAmount < amount && <p role="status">The request exceeds the available budget. Finance should review the funding source; this reference does not authorize spending.</p>}
      <div><button type="button" className="btn-sm btn-secondary" disabled={!selected} onClick={() => {
        if (!selected) return;
        onSave({ budgetId: selected.id, department: selected.department, fiscalYear: selected.fiscalYear, fiscalMonth: selected.fiscalMonth, description: selected.description, availableAtSelection: selected.remainingAmount, selectedAt: new Date().toISOString(), selectedBy: userName });
        setNotice('Budget selection saved. Approval status and budget balances are unchanged.');
      }}>Save Budget Selection</button></div>
      {notice && <p role="status">{notice}</p>}
    </>}
  </section>;
}
