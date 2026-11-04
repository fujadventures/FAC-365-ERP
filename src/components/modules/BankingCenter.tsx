'use client';

/**
 * Banking Center — bank accounts, statement import (JSON or CSV), reconciliation.
 * Backed by /api/bank/* (server DB).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { apiJson } from '@/lib/api-client';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'accounts' | 'statements' | 'reconcile';

interface BankAccount { id: string; code: string; name: string; bankName: string; accountNumber: string; currency: string; openingBalance: number; currentBalance: number }
interface Statement { id: string; bankAccountId: string; statementDate: string; openingBalance: number; closingBalance: number; fileReference: string; status: string; uploadedAt: string }
interface StmtLine { id: string; statementId: string; date: string; description: string; debit: number; credit: number; balance: number; reference: string; reconciled: number; matchedEntryId: string }
interface JournalEntry { id: string; entryNo: string; date: string; description: string; totalDebit: number; alreadyMatched: boolean }

const badge = (s: string) => {
  const m: Record<string, string> = { Imported: 'badge-blue', Reconciled: 'badge-green', Partial: 'badge-gold', Active: 'badge-green' };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

/** Parse CSV text into statement lines (date,description,debit,credit,balance,reference). */
function parseCsv(text: string): { lines: { date: string; description: string; debit: number; credit: number; balance: number; reference: string }[]; error?: string } {
  const rows = text.trim().split(/\r?\n/).filter(Boolean);
  if (rows.length < 2) return { lines: [], error: 'CSV needs a header row plus at least one data row' };
  const header = rows[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const idx = (names: string[]) => names.reduce<number>((found, n) => (found >= 0 ? found : header.indexOf(n)), -1);
  const iDate = idx(['date', 'transactiondate', 'value date']);
  const iDesc = idx(['description', 'details', 'narrative', 'particulars']);
  const iDebit = idx(['debit', 'withdrawal', 'dr']);
  const iCredit = idx(['credit', 'deposit', 'cr']);
  const iAmount = idx(['amount']);
  const iBal = idx(['balance', 'runningbalance']);
  const iRef = idx(['reference', 'ref', 'chequeno']);
  if (iDate === -1) return { lines: [], error: 'No "date" column found in header' };

  const lines = rows.slice(1).map(r => {
    // naive comma split (quoted fields with commas are rare in bank CSVs; strip quotes)
    const cells = r.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const date = cells[iDate] || '';
    const description = iDesc >= 0 ? cells[iDesc] : r;
    const numAt = (i: number) => {
      if (i === -1) return 0;
      const v = Number(String(cells[i] || '').replace(/[,\s]/g, ''));
      return Number.isFinite(v) ? v : 0;
    };
    let debit = numAt(iDebit);
    let credit = numAt(iCredit);
    if (!debit && !credit && iAmount >= 0) {
      const amt = numAt(iAmount);
      if (amt > 0) debit = amt; else credit = Math.abs(amt);
    }
    return {
      date: date.slice(0, 10),
      description,
      debit,
      credit,
      balance: numAt(iBal),
      reference: iRef >= 0 ? cells[iRef] : '',
    };
  }).filter(l => l.date);

  if (!lines.length) return { lines: [], error: 'No valid rows parsed (date column empty?)' };
  return { lines };
}

export default function BankingCenter() {
  const [tab, setTab] = useState<Tab>('accounts');
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [accForm, setAccForm] = useState<{ name: string; bankName: string; accountNumber: string; openingBalance: number } | null>(null);
  const [impForm, setImpForm] = useState<{ bankAccountId: string; statementDate: string; fileReference: string; lines: { date: string; description: string; debit: number; credit: number; balance: number; reference: string }[] } | null>(null);
  const [recon, setRecon] = useState<{ statement: Statement; lines: StmtLine[]; availableEntries: JournalEntry[]; summary: { totalLines: number; reconciledLines: number; openAmount: number } } | null>(null);

  const accName = useCallback((id: string) => accounts.find(a => a.id === id)?.name || id, [accounts]);

  const load = useCallback(async () => {
    try {
      const [a, s] = await Promise.all([
        apiJson<BankAccount[]>('/api/bank/accounts'),
        apiJson<Statement[]>('/api/bank/statements'),
      ]);
      setAccounts(a || []); setStatements(s || []);
    } catch { setMsg('Failed to load banking data'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveAccount() {
    if (!accForm?.name) return setMsg('Account name is required');
    setBusy(true);
    try {
      await apiJson('/api/bank/accounts', { method: 'POST', body: JSON.stringify(accForm) });
      setMsg('Bank account created'); setAccForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function importStatement() {
    if (!impForm?.bankAccountId || !impForm.lines.length) return setMsg('Account and at least one line are required');
    setBusy(true);
    try {
      await apiJson('/api/bank/statements', { method: 'POST', body: JSON.stringify(impForm) });
      setMsg(`Imported ${impForm.lines.length} statement lines`); setImpForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function handleCsv(file: File) {
    try {
      const text = await file.text();
      const { lines, error } = parseCsv(text);
      if (error) return setMsg(error);
      setImpForm(prev => ({
        bankAccountId: prev?.bankAccountId || accounts[0]?.id || '',
        statementDate: prev?.statementDate || today(),
        fileReference: file.name,
        lines,
      }));
      setMsg(`Parsed ${lines.length} lines from ${file.name}`);
    } catch { setMsg('Failed to read file'); }
  }

  async function openRecon(statementId: string) {
    try {
      const res = await apiJson<{ statement: Statement; lines: StmtLine[]; availableEntries: JournalEntry[]; summary: { totalLines: number; reconciledLines: number; openAmount: number } }>(`/api/bank/reconcile?statementId=${encodeURIComponent(statementId)}`);
      setRecon(res);
    } catch (e) { setMsg((e as Error).message); }
  }

  async function reconAction(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await apiJson('/api/bank/reconcile', { method: 'POST', body: JSON.stringify(body) });
      if (recon) await openRecon(String(recon.statement.id));
      load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'accounts', label: `Accounts (${accounts.length})` },
    { id: 'statements', label: `Statements (${statements.length})` },
    { id: 'reconcile', label: 'Reconcile' },
  ];

  return (
    <div>
      <div className="card-header">
        <div className="card-title">Banking</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {tab === 'accounts' && <button className="btn-primary-alt" onClick={() => setAccForm({ name: '', bankName: '', accountNumber: '', openingBalance: 0 })}>+ New Account</button>}
          {tab === 'statements' && <button className="btn-primary-alt" onClick={() => setImpForm({ bankAccountId: accounts[0]?.id || '', statementDate: today(), fileReference: '', lines: [] })}>+ Import Statement</button>}
        </div>
      </div>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 8, fontSize: 13 }}>{msg}</div>}

      <nav style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.id} className={`btn-sm ${tab === t.id ? 'btn-primary-alt' : 'btn-ghost'}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      {tab === 'accounts' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Bank</th><th>Account #</th><th>Currency</th><th>Balance</th></tr></thead>
            <tbody>
              {accounts.map(a => (
                <tr key={a.id}><td>{a.code}</td><td>{a.name}</td><td>{a.bankName}</td><td>{a.accountNumber}</td><td>{a.currency}</td><td>{fc(a.currentBalance)}</td></tr>
              ))}
              {!accounts.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No bank accounts yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'statements' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Account</th><th>Date</th><th>Opening</th><th>Closing</th><th>File</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {statements.map(s => (
                <tr key={s.id}>
                  <td>{accName(s.bankAccountId)}</td><td>{s.statementDate}</td><td>{fc(s.openingBalance)}</td><td>{fc(s.closingBalance)}</td><td>{s.fileReference || '—'}</td><td>{badge(s.status)}</td>
                  <td><button className="btn-xs btn-ghost" onClick={() => { setTab('reconcile'); openRecon(s.id); }}>Reconcile</button></td>
                </tr>
              ))}
              {!statements.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No statements imported yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reconcile' && (
        !recon ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            Select a statement to reconcile
            <div style={{ marginTop: 12 }}>
              {statements.map(s => (
                <button key={s.id} className="btn-sm btn-ghost" style={{ marginRight: 6 }} onClick={() => openRecon(s.id)}>{accName(s.bankAccountId)} · {s.statementDate}</button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="stat-grid-4" style={{ marginBottom: 14 }}>
              <div className="stat-tile"><div className="stat-lbl">Lines</div><div className="stat-val">{recon.summary.totalLines}</div></div>
              <div className="stat-tile"><div className="stat-lbl">Reconciled</div><div className="stat-val">{recon.summary.reconciledLines}</div></div>
              <div className="stat-tile"><div className="stat-lbl">Open Amount</div><div className="stat-val">{fc(recon.summary.openAmount)}</div></div>
              <div className="stat-tile" style={{ display: 'flex', alignItems: 'center' }}>
                <button className="btn-primary-alt" disabled={busy} onClick={() => reconAction({ action: 'auto_match', statementId: recon.statement.id })}>Auto-Match</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Status</th><th>Match to journal</th></tr></thead>
                <tbody>
                  {recon.lines.map(l => (
                    <tr key={l.id}>
                      <td>{l.date}</td><td>{l.description}</td><td>{fc(l.debit)}</td><td>{fc(l.credit)}</td>
                      <td>{l.reconciled ? <span className="badge badge-green">Matched</span> : <span className="badge badge-gold">Open</span>}</td>
                      <td>
                        {l.reconciled ? (
                          <button className="btn-xs btn-ghost" disabled={busy} onClick={() => reconAction({ action: 'unmatch', statementId: recon.statement.id, lineId: l.id })}>Unmatch</button>
                        ) : (
                          <select className="form-select" style={{ maxWidth: 260 }} value="" onChange={e => e.target.value && reconAction({ action: 'match', statementId: recon.statement.id, lineId: l.id, entryId: e.target.value })}>
                            <option value="">Select journal…</option>
                            {recon.availableEntries.filter(e => !e.alreadyMatched).map(e => (
                              <option key={e.id} value={e.id}>{e.entryNo} · {e.date} · {fc(e.totalDebit)}</option>
                            ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!recon.lines.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Statement has no lines</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {accForm && (
        <div className="modal-overlay" onClick={() => setAccForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Bank Account</div>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={accForm.name} onChange={e => setAccForm({ ...accForm, name: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Bank</label><input className="form-input" value={accForm.bankName} onChange={e => setAccForm({ ...accForm, bankName: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Account #</label><input className="form-input" value={accForm.accountNumber} onChange={e => setAccForm({ ...accForm, accountNumber: e.target.value })} /></div>
            </div>
            <div className="form-group"><label className="form-label">Opening Balance</label><input type="number" className="form-input" value={accForm.openingBalance} onChange={e => setAccForm({ ...accForm, openingBalance: Number(e.target.value) })} /></div>
            <div className="form-actions"><button className="btn-cancel" onClick={() => setAccForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveAccount}>Save</button></div>
          </div>
        </div>
      )}

      {impForm && (
        <div className="modal-overlay" onClick={() => setImpForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>Import Bank Statement</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Account *</label>
                <select className="form-select" value={impForm.bankAccountId} onChange={e => setImpForm({ ...impForm, bankAccountId: e.target.value })}>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Statement Date</label><input type="date" className="form-input" value={impForm.statementDate} onChange={e => setImpForm({ ...impForm, statementDate: e.target.value })} /></div>
            </div>
            <div className="form-group">
              <label className="form-label">CSV file (columns: date, description, debit, credit, balance, reference)</label>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="form-input" onChange={e => { const f = e.target.files?.[0]; if (f) handleCsv(f); }} />
            </div>
            {impForm.lines.length > 0 && (
              <div className="table-wrap" style={{ maxHeight: 260, overflow: 'auto', marginTop: 10 }}>
                <table>
                  <thead><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead>
                  <tbody>
                    {impForm.lines.slice(0, 50).map((l, i) => (
                      <tr key={i}><td>{l.date}</td><td>{l.description}</td><td>{l.debit ? fc(l.debit) : ''}</td><td>{l.credit ? fc(l.credit) : ''}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="form-actions">
              <button className="btn-cancel" onClick={() => setImpForm(null)}>Cancel</button>
              <button className="btn-submit" disabled={busy || !impForm.lines.length} onClick={importStatement}>Import {impForm.lines.length} lines</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
