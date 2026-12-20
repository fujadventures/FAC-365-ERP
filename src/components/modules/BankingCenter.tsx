'use client';

/**
 * Banking Center — bank accounts, statement import (JSON or CSV), reconciliation.
 * Backed by /api/bank/* (server DB).
 */
import { PageSummary, type SummaryItem, sum, n0, aedShort } from '@/components/ui/PageSummary';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useCallback, useRef } from 'react';
import { apiJson } from '@/lib/api-client';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { filterByQuery } from '@/lib/search-filter';
import type { TrialBalanceRow } from '@/types';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'accounts' | 'statements' | 'reconcile';

interface BankAccount { id: string; code: string; name: string; bankName: string; accountNumber: string; currency: string; glAccountId: string; openingBalance: number; currentBalance: number }
interface LedgerAccount { id: string; code: string; name: string; type: string; isActive: number; isControlAccount: number }
interface Statement { id: string; bankAccountId: string; statementDate: string; openingBalance: number; closingBalance: number; fileReference: string; status: string; uploadedAt: string }
interface StmtLine { id: string; statementId: string; date: string; description: string; debit: number; credit: number; balance: number; reference: string; reconciled: number; matchedEntryId: string }
interface JournalEntry { id: string; entryNo: string; date: string; description: string; movement: number; alreadyMatched: boolean }
interface Reconciliation { statement: Statement; lines: StmtLine[]; availableEntries: JournalEntry[]; needsLedgerAccount: boolean; summary: { totalLines: number; reconciledLines: number; openAmount: number } }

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
      if (amt > 0) credit = amt; else debit = Math.abs(amt);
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
  const [ledger, setLedger] = useState<LedgerAccount[]>([]);
  const [ledgerBalances, setLedgerBalances] = useState<TrialBalanceRow[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [accForm, setAccForm] = useState<{ id?: string; name: string; bankName: string; accountNumber: string; openingBalance: number; glAccountId: string } | null>(null);
  const [impForm, setImpForm] = useState<{ bankAccountId: string; statementDate: string; openingBalance: string; closingBalance: string; fileReference: string; lines: { date: string; description: string; debit: number; credit: number; balance: number; reference: string }[] } | null>(null);
  const [recon, setRecon] = useState<Reconciliation | null>(null);

  const accName = useCallback((id: string) => accounts.find(a => a.id === id)?.name || id, [accounts]);

  const load = useCallback(async () => {
    try {
      const [a, s, chart, trialBalance] = await Promise.all([
        apiJson<BankAccount[]>('/api/bank/accounts'),
        apiJson<Statement[]>('/api/bank/statements'),
        apiJson<LedgerAccount[]>('/api/accounting?table=chart_of_accounts'),
        apiJson<{ rows: TrialBalanceRow[] }>('/api/accounting?action=trial-balance'),
      ]);
      setAccounts(a || []); setStatements(s || []);
      setLedger(chart.filter(a => a.type === 'Asset' && Number(a.isActive) === 1 && !Number(a.isControlAccount)));
      setLedgerBalances(trialBalance.rows);
    } catch { setMsg('Failed to load banking data'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveAccount() {
    if (!accForm?.name) return setMsg('Account name is required');
    if (!accForm.glAccountId) return setMsg('Select an asset ledger account');
    setBusy(true);
    try {
      await apiJson('/api/bank/accounts', { method: accForm.id ? 'PATCH' : 'POST', body: JSON.stringify(accForm) });
      setMsg(accForm.id ? 'Ledger account linked' : 'Bank account created'); setAccForm(null); load();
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
        openingBalance: prev?.openingBalance || '',
        closingBalance: prev?.closingBalance || '',
        fileReference: file.name,
        lines,
      }));
      setMsg(`Parsed ${lines.length} lines from ${file.name}`);
    } catch { setMsg('Failed to read file'); }
  }

  async function openRecon(statementId: string) {
    try {
      const res = await apiJson<Reconciliation>(`/api/bank/reconcile?statementId=${encodeURIComponent(statementId)}`);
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

  /* One search box on the action line filters the register and its export. */
  const shownAccounts = filterByQuery(accounts, query);
  const shownStatements = filterByQuery(statements, query);

  useFinanceReport(() => {
    if (tab === 'reconcile' && recon) return financeReport('Bank Reconciliation', filterByQuery(recon.lines, query), [
      ['Date', 'date'], ['Reference', 'reference'], ['Description', 'description'],
      ['Debit', 'debit'], ['Credit', 'credit'], ['Balance', 'balance'],
      ['Status', row => row.reconciled ? 'Reconciled' : 'Open'],
    ]);
    if (tab !== 'accounts') return financeReport('Bank Statements', shownStatements, [
      ['Account', row => accounts.find(account => account.id === row.bankAccountId)?.name || row.bankAccountId],
      ['Date', 'statementDate'], ['Opening', 'openingBalance'], ['Closing', 'closingBalance'],
      ['Reference', 'fileReference'], ['Status', 'status'],
    ]);
    return financeReport('Bank Accounts', shownAccounts, [
      ['Code', 'code'], ['Account', 'name'], ['Bank', 'bankName'], ['Currency', 'currency'],
      ['Opening', 'openingBalance'], ['Balance', 'currentBalance'],
    ]);
  });

  return (
    <div>
      <PageActionBar title="Banking">
        <ActionSearch value={query} onChange={setQuery} placeholder="Search accounts, statements…" />
        {tab === 'accounts' && <button className="btn-primary-alt" onClick={() => setAccForm({ name: '', bankName: '', accountNumber: '', openingBalance: 0, glAccountId: '' })}>+ Add Bank Account</button>}
        {tab === 'statements' && <button className="btn-primary-alt" onClick={() => setImpForm({ bankAccountId: accounts[0]?.id || '', statementDate: today(), openingBalance: '', closingBalance: '', fileReference: '', lines: [] })}>+ Import Statement</button>}
      </PageActionBar>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 10, fontSize: 14 }}>{msg}</div>}

      <PageSummary label="Banking summary" items={(() => {
        const bal = sum(accounts, a => n0(a.currentBalance));
        const unlinked = accounts.filter(a => !a.glAccountId);
        const openStmts = statements.filter(st => !/reconciled|closed|complete/i.test(st.status));
        const latest = [...statements].sort((a, b) => String(b.statementDate).localeCompare(String(a.statementDate)))[0];
        return [
          { label: 'Cash at bank', value: aedShort(bal), caption: `${accounts.length} bank accounts`, onClick: () => setTab('accounts') },
          { label: 'Statements to reconcile', value: openStmts.length, caption: `${statements.length} imported in total`, tone: openStmts.length ? 'warn' : 'ok', onClick: () => setTab('reconcile') },
          { label: 'Latest statement', value: latest ? String(latest.statementDate).slice(0, 10) : '—', caption: latest ? `Closing ${aedShort(n0(latest.closingBalance))}` : 'No statement imported yet', onClick: () => setTab('statements') },
          { label: 'Not linked to the ledger', value: unlinked.length, caption: 'Bank accounts without a GL account', tone: unlinked.length ? 'crit' : 'ok', onClick: () => setTab('accounts') },
        ] as SummaryItem[];
      })()} />

      <ModuleSubNav label="Banking screens" tabs={tabs} active={tab}
        onSelect={id => setTab(id as Tab)} />

      {tab === 'accounts' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Bank</th><th>Account #</th><th>Currency</th><th>Ledger balance</th><th>Ledger account</th></tr></thead>
            <tbody>
              {shownAccounts.map(a => {
                const balance = ledgerBalances.find(row => row.accountId === a.glAccountId || row.accountCode === a.glAccountId);
                return <tr key={a.id}><td>{a.code}</td><td>{a.name}</td><td>{a.bankName}</td><td>{a.accountNumber}</td><td>{a.currency}</td><td>{balance ? fc(balance.debit - balance.credit) : '—'}</td>
                  <td>{a.glAccountId ? (ledger.find(l => l.id === a.glAccountId || l.code === a.glAccountId)?.name || a.glAccountId) : <button className="btn-xs btn-ghost" onClick={() => setAccForm({ ...a, glAccountId: '' })}>Link ledger account</button>}</td>
                </tr>
              })}
              {!shownAccounts.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No bank accounts yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'statements' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Account</th><th>Date</th><th>Opening</th><th>Closing</th><th>File</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {shownStatements.map(s => (
                <tr key={s.id}>
                  <td>{accName(s.bankAccountId)}</td><td>{s.statementDate}</td><td>{fc(s.openingBalance)}</td><td>{fc(s.closingBalance)}</td><td>{s.fileReference || '—'}</td><td>{badge(s.status)}</td>
                  <td><button className="btn-xs btn-ghost" onClick={() => { setTab('reconcile'); openRecon(s.id); }}>Reconcile</button></td>
                </tr>
              ))}
              {!shownStatements.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No statements imported yet</td></tr>}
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
            {recon.needsLedgerAccount && <p>Link this bank account to an asset ledger account in Banking → Accounts before matching.</p>}
            <div className="stat-grid-4" style={{ marginBottom: 14 }}>
              <div className="stat-tile"><div className="stat-lbl">Lines</div><div className="stat-val">{recon.summary.totalLines}</div></div>
              <div className="stat-tile"><div className="stat-lbl">Reconciled</div><div className="stat-val">{recon.summary.reconciledLines}</div></div>
              <div className="stat-tile"><div className="stat-lbl">Open Amount</div><div className="stat-val">{fc(recon.summary.openAmount)}</div></div>
              <div className="stat-tile" style={{ display: 'flex', alignItems: 'center' }}>
                <button className="btn-primary-alt" disabled={busy || recon.needsLedgerAccount} onClick={() => reconAction({ action: 'auto_match', statementId: recon.statement.id })}>Auto-Match</button>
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
                            {recon.availableEntries.filter(e => !e.alreadyMatched && e.movement === Math.round((l.credit - l.debit) * 100)).map(e => (
                              <option key={e.id} value={e.id}>{e.entryNo} · {e.date} · {fc(Math.abs(e.movement) / 100)}</option>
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
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>{accForm.id ? `Link ledger account for ${accForm.name}` : 'New Bank Account'}</div>
            {!accForm.id && <>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={accForm.name} onChange={e => setAccForm({ ...accForm, name: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Bank</label><input className="form-input" value={accForm.bankName} onChange={e => setAccForm({ ...accForm, bankName: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Account #</label><input className="form-input" value={accForm.accountNumber} onChange={e => setAccForm({ ...accForm, accountNumber: e.target.value })} /></div>
            </div>
            <div className="form-group"><label className="form-label">Bank opening balance (reference)</label><input type="number" className="form-input" value={accForm.openingBalance} onChange={e => setAccForm({ ...accForm, openingBalance: Number(e.target.value) })} />
              <small>Post the verified ledger opening balance separately using a balanced journal.</small>
            </div>
            </>}
            <div className="form-group"><label className="form-label" htmlFor="bank-gl-account">Ledger account *</label>
              <select id="bank-gl-account" className="form-select" value={accForm.glAccountId} onChange={e => setAccForm({ ...accForm, glAccountId: e.target.value })}>
                <option value="">Select asset account</option>
                {ledger.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setAccForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveAccount}>Save</button></div>
          </div>
        </div>
      )}

      {impForm && (
        <div className="modal-overlay" onClick={() => setImpForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>Import Bank Statement</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Account *</label>
                <select className="form-select" value={impForm.bankAccountId} onChange={e => setImpForm({ ...impForm, bankAccountId: e.target.value })}>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Statement Date</label><input type="date" className="form-input" value={impForm.statementDate} onChange={e => setImpForm({ ...impForm, statementDate: e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label" htmlFor="statement-opening">Statement opening balance</label><input id="statement-opening" type="number" step="0.01" className="form-input" value={impForm.openingBalance} onChange={e => setImpForm({ ...impForm, openingBalance: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="statement-closing">Statement closing balance</label><input id="statement-closing" type="number" step="0.01" className="form-input" value={impForm.closingBalance} onChange={e => setImpForm({ ...impForm, closingBalance: e.target.value })} /></div>
            </div>
            <div className="form-group">
              <label className="form-label">CSV file (date, description, debit for withdrawals, credit for deposits, balance, reference)</label>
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
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions">
              <button className="btn-cancel" onClick={() => setImpForm(null)}>Cancel</button>
              <button className="btn-submit" disabled={busy || !impForm.lines.length} onClick={importStatement}>Import {impForm.lines.length} lines</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
