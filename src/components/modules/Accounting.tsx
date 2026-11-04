'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import { useState, useMemo } from 'react';
import {DashboardMetricGrid,DashboardStat} from '@/components/ui/DashboardPrimitives';
import {Wallet,FileText,ClipboardCheck,CalendarDays} from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';

interface COAAccount {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  category: string;
  parentId: string | null;
  balance: number;
  active: boolean;
  archived: boolean;
  created: string;
  modified: string;
}

interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description: string;
}

interface JournalEntry {
  id: string;
  date: string;
  reference: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  approvedBy: string;
  approvedAt: string;
  postedBy: string;
  postedAt: string;
  reversedBy: string;
  reversedAt: string;
  createdBy: string;
  createdAt: string;
  attachments: Attachment[];
}

interface FiscalYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'Open' | 'Closed';
  lockedMonths: string[];
  closedAt: string;
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const LS_ACCOUNTS = 'acc_coa_v1';
const LS_JOURNALS = 'acc_journals_v1';
const LS_FISCAL = 'acc_fiscal_v1';

const load = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fallback; } catch { return fallback; }
};
const persist = (key: string, data: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { console.error('Storage error:', e); alert('Storage full. Please export and clear old data.'); }
};

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const DEFAULT_ACCOUNTS: COAAccount[] = [
  { id: 'a1', code: '1000', name: 'Cash & Bank', nameAr: 'النقد والبنوك', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a2', code: '1100', name: 'Accounts Receivable', nameAr: 'حسابات مدينة', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a3', code: '1200', name: 'Inventory', nameAr: 'المخزون', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a4', code: '1300', name: 'Fixed Assets', nameAr: 'الأصول الثابتة', type: 'Asset', category: 'Non-Current Assets', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a5', code: '2000', name: 'Accounts Payable', nameAr: 'حسابات دائنة', type: 'Liability', category: 'Current Liabilities', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a6', code: '2100', name: 'Accrued Expenses', nameAr: 'مصروفات مستحقة', type: 'Liability', category: 'Current Liabilities', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a7', code: '3000', name: 'Retained Earnings', nameAr: 'الأرباح المحتجزة', type: 'Equity', category: 'Equity', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a8', code: '3100', name: 'Owner Capital', nameAr: 'رأس المال', type: 'Equity', category: 'Equity', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a9', code: '4000', name: 'Sales Revenue', nameAr: 'إيرادات المبيعات', type: 'Revenue', category: 'Operating Revenue', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a10', code: '4100', name: 'Service Revenue', nameAr: 'إيرادات الخدمات', type: 'Revenue', category: 'Operating Revenue', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a11', code: '5000', name: 'Salaries & Wages', nameAr: 'الرواتب والأجور', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a12', code: '5100', name: 'Office Supplies', nameAr: 'اللوازم المكتبية', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a13', code: '5200', name: 'Utilities', nameAr: 'المرافق', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a14', code: '5300', name: 'Travel & Transport', nameAr: 'السفر والمواصلات', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
  { id: 'a15', code: '5400', name: 'Depreciation', nameAr: 'الإهلاك', type: 'Expense', category: 'Non-Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: now(), modified: now() },
];

export default function Accounting({ embedded = false }: { embedded?: boolean }) {
  const { currentUser } = useERP();
  const isFin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const [tab, setTab] = useState('coa');
  const [accounts, setAccounts] = useState<COAAccount[]>(() => load(LS_ACCOUNTS, DEFAULT_ACCOUNTS));
  const [journals, setJournals] = useState<JournalEntry[]>(() => load(LS_JOURNALS, []));
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>(() => load(LS_FISCAL, [{
    id: 'fy1', name: `FY ${new Date().getFullYear()}`, startDate: `${new Date().getFullYear()}-01-01`,
    endDate: `${new Date().getFullYear()}-12-31`, status: 'Open', lockedMonths: [], closedAt: '',
  }]));
  const [showForm, setShowForm] = useState<'' | 'account' | 'journal' | 'fiscal' | 'journal-detail'>('');
  const [editId, setEditId] = useState<string | null>(null);
  const [viewJournalId, setViewJournalId] = useState<string | null>(null);
  const [acctFilter, setAcctFilter] = useState('');
  const [acctTypeFilter, setAcctTypeFilter] = useState('');
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null);
  const [ledgerDateFrom, setLedgerDateFrom] = useState(today().slice(0, 8) + '01');
  const [ledgerDateTo, setLedgerDateTo] = useState(today());

  const saveAccts = (d: COAAccount[]) => { setAccounts(d); persist(LS_ACCOUNTS, d); };
  const saveJns = (d: JournalEntry[]) => { setJournals(d); persist(LS_JOURNALS, d); };
  const saveFY = (d: FiscalYear[]) => { setFiscalYears(d); persist(LS_FISCAL, d); };

  const filteredAccts = useMemo(() => {
    let r = accounts;
    if (acctTypeFilter) r = r.filter(a => a.type === acctTypeFilter);
    if (acctFilter) r = r.filter(a => a.code.includes(acctFilter) || a.name.toLowerCase().includes(acctFilter.toLowerCase()));
    return r;
  }, [accounts, acctFilter, acctTypeFilter]);

  const postedJournals = useMemo(() => journals.filter(j => j.status === 'Posted'), [journals]);

  const tabs = [
    { id: 'coa', label: `Chart of Accounts (${accounts.length})` },
    { id: 'journals', label: `Journal Entries (${journals.length})` },
    { id: 'ledger', label: 'General Ledger' },
    { id: 'fiscal', label: 'Fiscal Year' },
  ];

  return (
    <div className={embedded ? '' : 'module-content'}>
      {!embedded && <ModuleHeader moduleId="accounting" />}
      <nav className="module-nav module-tabs">
        {tabs.map(t => (
          <button key={t.id} className={`module-nav-btn${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>
      <div id="module-body">
        <DepartmentKpiDeck department="Accounting" sources={{journals:isFin?journals:undefined,draftJournals:isFin?journals.filter(r=>r.status==='Draft'):undefined,unbalancedDrafts:isFin?journals.filter(r=>r.status==='Draft'&&Math.abs(r.totalDebit-r.totalCredit)>0.005):undefined,fiscalYears:isFin?fiscalYears:undefined,accounts:accounts.map(a=>({...a,status:a.archived?'Archived':a.active?'Active':'Inactive'}))}}/>

        {/* ─── CHART OF ACCOUNTS ─── */}
        {tab === 'coa' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex-between">
              <div className="section-label"> Chart of Accounts</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {isFin && <button className="btn-primary btn-sm" onClick={() => { setEditId(null); setShowForm('account'); }}>+ Add Account</button>}
                <input className="form-input" style={{ width: 160, fontSize: 11 }} placeholder="Search accounts..." value={acctFilter} onChange={e => setAcctFilter(e.target.value)} />
                <select className="form-select" style={{ fontSize: 11, width: 130 }} value={acctTypeFilter} onChange={e => setAcctTypeFilter(e.target.value)}>
                  <option value="">All Types</option>
                  <option value="Asset">Assets</option>
                  <option value="Liability">Liabilities</option>
                  <option value="Equity">Equity</option>
                  <option value="Revenue">Revenue</option>
                  <option value="Expense">Expenses</option>
                </select>
              </div>
            </div>
            <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--row-hover)' }}>
                  <th style={{ padding: 6, textAlign: 'left', width: 80 }}>Code</th>
                  <th style={{ padding: 6, textAlign: 'left' }}>Account Name</th>
                  <th style={{ padding: 6, textAlign: 'left' }}>Type</th>
                  <th style={{ padding: 6, textAlign: 'left' }}>Category</th>
                  <th style={{ padding: 6, textAlign: 'right' }}>Balance</th>
                  <th style={{ padding: 6, textAlign: 'center' }}>Status</th>
                  {isFin && <th style={{ padding: 6, textAlign: 'center' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredAccts.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid var(--border)', opacity: a.archived ? 0.5 : 1 }}>
                    <td style={{ padding: 6, fontWeight: 600 }}>{a.code}</td>
                    <td style={{ padding: 6 }}>
                      <div>{a.name}</div>
                      <div style={{ fontSize: 9, color: 'var(--muted)' }}>{a.nameAr}</div>
                    </td>
                    <td style={{ padding: 6 }}><span className="badge" style={{ fontSize: 9, background: a.type === 'Asset' ? '#DBEAFE' : a.type === 'Liability' ? '#FEF3C7' : a.type === 'Equity' ? '#E0E7FF' : a.type === 'Revenue' ? '#D1FAE5' : '#FEE2E2', color: a.type === 'Asset' ? '#1E40AF' : a.type === 'Liability' ? '#92400E' : a.type === 'Equity' ? '#3730A3' : a.type === 'Revenue' ? '#065F46' : '#991B1B' }}>{a.type}</span></td>
                    <td style={{ padding: 6, color: 'var(--text-sub)' }}>{a.category}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontWeight: 600, color: a.balance < 0 ? '#A32A22' : '#2E6B4F' }}>{fc(a.balance)}</td>
                    <td style={{ padding: 6, textAlign: 'center' }}>{a.archived ? <span className="badge badge-gray" style={{ fontSize: 9 }}>Archived</span> : a.active ? <span className="badge badge-green" style={{ fontSize: 9 }}>Active</span> : <span className="badge badge-red" style={{ fontSize: 9 }}>Inactive</span>}</td>
                    {isFin && <td style={{ padding: 6, textAlign: 'center' }}>
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(a.id); setShowForm('account'); }}>Edit</button>
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', color: '#A32A22' }} onClick={() => { if (confirm(`Archive ${a.name}?`)) saveAccts(accounts.map(x => x.id === a.id ? { ...x, archived: !x.archived } : x)); }}>{a.archived ? 'Restore' : 'Archive'}</button>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ─── JOURNAL ENTRIES ─── */}
        {tab === 'journals' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex-between">
              <div className="section-label"> Journal Entries</div>
              {isFin && <button className="btn-primary btn-sm" onClick={() => { setEditId(null); setShowForm('journal'); }}>+ New Journal</button>}
            </div>
            {journals.length === 0 && <div className="empty-state"><div className="empty-title">No journal entries yet</div></div>}
            {journals.map(j => (
              <div key={j.id} className="card-sm" style={{ fontSize: 11, cursor: 'pointer' }} onClick={() => { setViewJournalId(j.id); setShowForm('journal-detail'); }}>
                <div className="flex-between">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <strong>{j.reference}</strong>
                    <span style={{ color: 'var(--text-sub)' }}>{j.date}</span>
                    {j.status === 'Posted' ? <span className="badge badge-green" style={{ fontSize: 9 }}>Posted</span> : j.status === 'Reversed' ? <span className="badge badge-red" style={{ fontSize: 9 }}>Reversed</span> : <span className="badge badge-gray" style={{ fontSize: 9 }}>Draft</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 12, color: 'var(--text-sub)' }}>
                    <span>{j.lines.length} lines</span>
                    <span>Dr: {fc(j.totalDebit)}</span>
                    <span>Cr: {fc(j.totalCredit)}</span>
                  </div>
                </div>
                <div style={{ marginTop: 4, color: 'var(--muted)' }}>{j.description}</div>
                {isFin && j.status === 'Draft' && (
                  <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                    <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={(e) => { e.stopPropagation(); saveJns(journals.map(x => x.id === j.id ? { ...x, status: 'Posted', postedBy: currentUser?.name || '', postedAt: now() } : x)); }}>Post</button>
                    <button className="btn-sm" onClick={(e) => { e.stopPropagation(); setEditId(j.id); setShowForm('journal'); }}>Edit</button>
                  </div>
                )}
                {isFin && j.status === 'Posted' && (
                  <button className="btn-sm" style={{ color: '#A32A22' }} onClick={(e) => { e.stopPropagation(); if (confirm('Reverse this journal?')) saveJns(journals.map(x => x.id === j.id ? { ...x, status: 'Reversed', reversedBy: currentUser?.name || '', reversedAt: now() } : x)); }}>Reverse</button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ─── GENERAL LEDGER ─── */}
        {tab === 'ledger' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> General Ledger</div>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select className="form-select" style={{ fontSize: 11, width: 220 }} value={ledgerAccountId || ''} onChange={e => setLedgerAccountId(e.target.value || null)}>
                  <option value="">Select Account</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                </select>
                <input type="date" className="form-input" style={{ width: 140, fontSize: 11 }} value={ledgerDateFrom} onChange={e => setLedgerDateFrom(e.target.value)} />
                <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>to</span>
                <input type="date" className="form-input" style={{ width: 140, fontSize: 11 }} value={ledgerDateTo} onChange={e => setLedgerDateTo(e.target.value)} />
                <button className="btn-sm" onClick={() => { setLedgerAccountId(null); setLedgerDateFrom(today().slice(0, 8) + '01'); setLedgerDateTo(today()); }}>Reset</button>
              </div>
              <button className="btn-sm">Export PDF</button>
            </div>
            {ledgerAccountId ? (() => {
              const acct = accounts.find(a => a.id === ledgerAccountId);
              if (!acct) return null;
              const relevant = journals.filter(j => j.status === 'Posted').map(j => ({
                ...j,
                lines: j.lines.filter(l => l.accountId === ledgerAccountId),
              })).filter(j => j.lines.length > 0);
              let running = 0;
              return (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{acct.code} — {acct.name} <span style={{ fontWeight: 400, fontSize: 11, color: 'var(--text-sub)' }}>({acct.type})</span></div>
                  <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
                    <thead><tr style={{ background: 'var(--row-hover)' }}>
                      <th style={{ padding: 6, textAlign: 'left' }}>Date</th>
                      <th style={{ padding: 6, textAlign: 'left' }}>Reference</th>
                      <th style={{ padding: 6, textAlign: 'left' }}>Description</th>
                      <th style={{ padding: 6, textAlign: 'right' }}>Debit</th>
                      <th style={{ padding: 6, textAlign: 'right' }}>Credit</th>
                      <th style={{ padding: 6, textAlign: 'right' }}>Balance</th>
                    </tr></thead>
                    <tbody>
                      {relevant.length === 0 && <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>No transactions for this account</td></tr>}
                      {relevant.map(j => j.lines.map((l, li) => {
                        running += l.debit - l.credit;
                        return (
                          <tr key={`${j.id}-${li}`} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: 6 }}>{j.date}</td>
                            <td style={{ padding: 6, fontWeight: 600 }}>{j.reference}</td>
                            <td style={{ padding: 6 }}>{l.description || j.description}</td>
                            <td style={{ padding: 6, textAlign: 'right' }}>{l.debit ? fc(l.debit) : ''}</td>
                            <td style={{ padding: 6, textAlign: 'right' }}>{l.credit ? fc(l.credit) : ''}</td>
                            <td style={{ padding: 6, textAlign: 'right', fontWeight: 600 }}>{fc(running)}</td>
                          </tr>
                        );
                      }))}
                    </tbody>
                  </table>
                </div>
              );
            })() : (
              <div className="empty-state"><div className="empty-title">Select an account to view ledger</div></div>
            )}
          </div>
        )}

        {/* ─── FISCAL YEAR ─── */}
        {tab === 'fiscal' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex-between">
              <div className="section-label"> Fiscal Year Management</div>
              {isFin && <button className="btn-primary btn-sm" onClick={() => { setEditId(null); setShowForm('fiscal'); }}>+ Create Fiscal Year</button>}
            </div>
            {fiscalYears.map(fy => (
              <div key={fy.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{fy.name}</strong> <span style={{ color: 'var(--text-sub)' }}>({fy.startDate} — {fy.endDate})</span></div>
                  {fy.status === 'Open' ? <span className="badge badge-green" style={{ fontSize: 10 }}>Open</span> : <span className="badge badge-red" style={{ fontSize: 10 }}>Closed</span>}
                </div>
                <div style={{ marginTop: 6, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m, i) => {
                    const locked = fy.lockedMonths.includes(String(i + 1));
                    return (
                      <span key={m} style={{
                        padding: '2px 8px', borderRadius: 4, fontSize: 9, cursor: isFin ? 'pointer' : 'default',
                        background: locked ? '#FEE2E2' : '#D1FAE5', color: locked ? '#991B1B' : '#065F46',
                      }} onClick={() => {
                        if (!isFin) return;
                        const lm = locked ? fy.lockedMonths.filter(x => x !== String(i + 1)) : [...fy.lockedMonths, String(i + 1)];
                        saveFY(fiscalYears.map(f => f.id === fy.id ? { ...f, lockedMonths: lm } : f));
                      }}>
                        {m} {locked ? '🔒' : '✓'}
                      </span>
                    );
                  })}
                </div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                  {isFin && fy.status === 'Open' && (
                    <button className="btn-sm" style={{ color: '#A32A22' }} onClick={() => { if (confirm(`Close fiscal year ${fy.name}?`)) saveFY(fiscalYears.map(f => f.id === fy.id ? { ...f, status: 'Closed', closedAt: today() } : f)); }}>Close Fiscal Year</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      {/* ─── ACCOUNT FORM ─── */}
      {showForm === 'account' && <AccountForm editAcct={editId ? accounts.find(a => a.id === editId) : null} onSave={(a) => {
        if (editId) saveAccts(accounts.map(x => x.id === editId ? a : x));
        else saveAccts([a, ...accounts]);
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── JOURNAL FORM ─── */}
      {showForm === 'journal' && <JournalForm editJ={editId ? journals.find(j => j.id === editId) : null} accounts={accounts} onSave={(j) => {
        if (editId) saveJns(journals.map(x => x.id === editId ? j : x));
        else saveJns([j, ...journals]);
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── JOURNAL DETAIL ─── */}
      {showForm === 'journal-detail' && viewJournalId && (() => {
        const j = journals.find(x => x.id === viewJournalId);
        if (!j) return null;
        return (
          <div className="modal-overlay" onClick={() => { setShowForm(''); setViewJournalId(null); }}>
            <div className="form-window" style={{ width: 700 }} onClick={e => e.stopPropagation()}>
              <div className="form-head"><div className="form-title"> {j.reference}</div><button className="form-close" onClick={() => { setShowForm(''); setViewJournalId(null); }}>✕</button></div>
              <div className="form-body">
                <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="flex-between"><strong>Date:</strong> <span>{j.date}</span></div>
                  <div className="flex-between"><strong>Status:</strong> {j.status === 'Posted' ? <span className="badge badge-green">Posted</span> : j.status === 'Reversed' ? <span className="badge badge-red">Reversed</span> : <span className="badge badge-gray">Draft</span>}</div>
                  <div className="flex-between"><strong>Description:</strong> <span>{j.description}</span></div>
                  <div className="flex-between"><strong>Created by:</strong> <span>{j.createdBy} on {j.createdAt}</span></div>
                  {j.postedBy && <div className="flex-between"><strong>Posted by:</strong> <span>{j.postedBy} on {j.postedAt}</span></div>}
                  {j.reversedBy && <div className="flex-between"><strong>Reversed by:</strong> <span>{j.reversedBy} on {j.reversedAt}</span></div>}
                </div>
                <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse', marginTop: 12 }}>
                  <thead><tr style={{ background: 'var(--row-hover)' }}>
                    <th style={{ padding: 6, textAlign: 'left' }}>Account</th>
                    <th style={{ padding: 6, textAlign: 'left' }}>Description</th>
                    <th style={{ padding: 6, textAlign: 'right' }}>Debit</th>
                    <th style={{ padding: 6, textAlign: 'right' }}>Credit</th>
                  </tr></thead>
                  <tbody>
                    {j.lines.map((l, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: 6 }}><strong>{l.accountCode}</strong> — {l.accountName}</td>
                        <td style={{ padding: 6, color: 'var(--text-sub)' }}>{l.description}</td>
                        <td style={{ padding: 6, textAlign: 'right' }}>{l.debit ? fc(l.debit) : ''}</td>
                        <td style={{ padding: 6, textAlign: 'right' }}>{l.credit ? fc(l.credit) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}>
                      <td style={{ padding: 6 }} colSpan={2}>Totals</td>
                      <td style={{ padding: 6, textAlign: 'right' }}>{fc(j.totalDebit)}</td>
                      <td style={{ padding: 6, textAlign: 'right' }}>{fc(j.totalCredit)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── FISCAL YEAR FORM ─── */}
      {showForm === 'fiscal' && <FiscalYearForm onSave={(fy) => {
        saveFY([fy, ...fiscalYears]);
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}
    </div>
  );
}

/* ─── ACCOUNT FORM ─── */
function AccountForm({ editAcct, onSave, onClose }: { editAcct?: COAAccount | null; onSave: (a: COAAccount) => void; onClose: () => void }) {
  const [code, setCode] = useState(editAcct?.code || '');
  const [name, setName] = useState(editAcct?.name || '');
  const [nameAr, setNameAr] = useState(editAcct?.nameAr || '');
  const [type, setType] = useState<COAAccount['type']>(editAcct?.type || 'Expense');
  const [category, setCategory] = useState(editAcct?.category || '');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editAcct ? 'Edit Account' : 'Add Account'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={e => { e.preventDefault(); if (!code || !name) return; onSave({
          id: editAcct?.id || `acc-${Date.now()}`, code, name, nameAr, type, category, parentId: editAcct?.parentId || null,
          balance: editAcct?.balance || 0, active: editAcct?.active ?? true, archived: editAcct?.archived || false,
          created: editAcct?.created || now(), modified: now(),
        }); }}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Account Code *</label><input className="form-input" value={code} onChange={e => setCode(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={type} onChange={e => setType(e.target.value as any)} required>
                <option value="Asset">Asset</option><option value="Liability">Liability</option><option value="Equity">Equity</option><option value="Revenue">Revenue</option><option value="Expense">Expense</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Account Name (English) *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
          <div className="form-group"><label className="form-label">Account Name (Arabic)</label><input className="form-input" value={nameAr} onChange={e => setNameAr(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Category</label><input className="form-input" placeholder="e.g. Current Assets, Operating Expenses" value={category} onChange={e => setCategory(e.target.value)} /></div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editAcct ? 'Update' : 'Create'} Account</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── JOURNAL FORM ─── */
function JournalForm({ editJ, accounts, onSave, onClose }: { editJ?: JournalEntry | null; accounts: COAAccount[]; onSave: (j: JournalEntry) => void; onClose: () => void }) {
  const { currentUser } = useERP();
  const [date, setDate] = useState(editJ?.date || today());
  const [description, setDescription] = useState(editJ?.description || '');
  const [lines, setLines] = useState<JournalLine[]>(editJ?.lines || [{ accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, description: '' }]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  const totalDr = lines.reduce((s, l) => s + l.debit, 0);
  const totalCr = lines.reduce((s, l) => s + l.credit, 0);
  const balanced = Math.abs(totalDr - totalCr) < 0.01;

  const addLine = () => setLines(prev => [...prev, { accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, description: '' }]);

  const updateLine = (i: number, upd: Partial<JournalLine>) => {
    setLines(prev => prev.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, ...upd };
      if (upd.accountId) {
        const acct = accounts.find(a => a.id === upd.accountId);
        if (acct) { n.accountCode = acct.code; n.accountName = acct.name; }
      }
      return n;
    }));
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 720 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editJ ? 'Edit Journal' : 'New Journal Entry'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={e => { e.preventDefault(); if (!description || lines.some(l => !l.accountId) || !balanced) { alert(!balanced ? 'Debits must equal credits' : 'Fill all fields'); return; }
          onSave({
            id: editJ?.id || `JN-${Date.now()}`, date, reference: editJ?.reference || `JN-${Date.now()}`,
            description, lines, totalDebit: totalDr, totalCredit: totalCr, status: 'Draft',
            approvedBy: '', approvedAt: '', postedBy: '', postedAt: '', reversedBy: '', reversedAt: '',
            createdBy: currentUser?.name || '', createdAt: now(), attachments,
          });
        }}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input type="date" className="form-input" value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Reference</label><input className="form-input" value={editJ?.reference || `JN-${Date.now()}`} disabled style={{ background: 'var(--row-hover)' }} /></div>
          </div>
          <div className="form-group"><label className="form-label">Description *</label><input className="form-input" value={description} onChange={e => setDescription(e.target.value)} required /></div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 8 }}>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Journal Lines (Dr: {fc(totalDr)} / Cr: {fc(totalCr)})</span>
              <button type="button" className="btn-sm" onClick={addLine}>+ Add Line</button>
            </div>
            {!balanced && <div style={{ background: '#FEF3C7', padding: '4px 8px', borderRadius: 4, fontSize: 10, marginBottom: 6, color: '#92400E' }}>Debits and credits must balance (diff: {fc(Math.abs(totalDr - totalCr))})</div>}
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select className="form-select" style={{ width: 200, fontSize: 11 }} value={l.accountId} onChange={e => updateLine(i, { accountId: e.target.value })} required>
                  <option value="">Select account</option>
                  {accounts.filter(a => a.active && !a.archived).map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                </select>
                <input className="form-input" style={{ width: 120, fontSize: 11 }} placeholder="Description" value={l.description} onChange={e => updateLine(i, { description: e.target.value })} />
                <input type="number" min={0} step={0.01} className="form-input" style={{ width: 100, fontSize: 11 }} placeholder="Debit" value={l.debit || ''} onChange={e => updateLine(i, { debit: Number(e.target.value) || 0, credit: 0 })} />
                <input type="number" min={0} step={0.01} className="form-input" style={{ width: 100, fontSize: 11 }} placeholder="Credit" value={l.credit || ''} onChange={e => updateLine(i, { credit: Number(e.target.value) || 0, debit: 0 })} />
                {lines.length > 1 && <button type="button" style={{ background: 'none', border: 'none', color: '#A32A22', cursor: 'pointer' }} onClick={() => setLines(prev => prev.filter((_, j) => j !== i))}>✕</button>}
              </div>
            ))}
          </div>
          <FileUpload files={attachments} setFiles={setAttachments} color="#005172" />
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit" disabled={!balanced}>{editJ ? 'Update' : 'Create'} Journal</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── FISCAL YEAR FORM ─── */
function FiscalYearForm({ onSave, onClose }: { onSave: (fy: FiscalYear) => void; onClose: () => void }) {
  const [name, setName] = useState(`FY ${new Date().getFullYear() + 1}`);
  const [start, setStart] = useState(`${new Date().getFullYear() + 1}-01-01`);
  const [end, setEnd] = useState(`${new Date().getFullYear() + 1}-12-31`);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">Create Fiscal Year</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={e => { e.preventDefault(); if (!name || !start || !end) return; onSave({
          id: `fy-${Date.now()}`, name, startDate: start, endDate: end, status: 'Open', lockedMonths: [], closedAt: '',
        }); }}>
          <div className="form-group"><label className="form-label">Fiscal Year Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Start Date *</label><input type="date" className="form-input" value={start} onChange={e => setStart(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">End Date *</label><input type="date" className="form-input" value={end} onChange={e => setEnd(e.target.value)} required /></div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">Create Fiscal Year</button>
          </div>
        </form>
      </div>
    </div>
  );
}
