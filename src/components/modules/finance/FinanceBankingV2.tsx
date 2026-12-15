'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import type { TrialBalanceRow } from '@/types';
import StatementCsvField, { readStatementCsv } from './StatementCsvField';

/*
 * Finance · Banking & Cash — the approved design, running the old Banking
 * workflow (BankingCenter.tsx, still at ?legacy).
 *
 * Accounts: add a bank account linked to an asset ledger account, or link an
 * existing one. Statements: import a CSV statement, auto-match it. Statement
 * lines: match each line to a posted journal with the same movement, or undo
 * a match. Balances come from the ledger, as before. Every rule stays on the
 * server.
 */

interface BankAccount { id: string; code: string; name: string; bankName: string; accountNumber: string; currency: string; glAccountId: string; openingBalance: number; currentBalance: number }
interface LedgerAccount { id: string; code: string; name: string; type: string; isActive: number; isControlAccount: number }
interface Statement { id: string; bankAccountId: string; statementDate: string; openingBalance: number; closingBalance: number; fileReference: string; status: string; uploadedAt: string }
interface StmtLine { id: string; statementId: string; date: string; description: string; debit: number; credit: number; balance: number; reference: string; reconciled: number; matchedEntryId: string }
interface JournalEntry { id: string; entryNo: string; date: string; description: string; movement: number; alreadyMatched: boolean }
interface Reconciliation { statement: Statement; lines: StmtLine[]; availableEntries: JournalEntry[]; needsLedgerAccount: boolean; summary: { totalLines: number; reconciledLines: number; openAmount: number } }

type Acc = { kind: 'account' } & BankAccount;
type Stm = { kind: 'statement' } & Statement;
type Line = { kind: 'line' } & StmtLine;
type Row = Acc | Stm | Line;

const TONE: Record<string, Tone> = {
  'Linked to ledger': 'ok', 'Not linked to ledger': 'at',
  'Statement to reconcile': 'at', 'Statement reconciled': 'ok',
  'Line to match': 'at', 'Line matched': 'ok',
};
const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

export default function FinanceBankingV2() {
  const { currentUser } = useERP();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [ledger, setLedger] = useState<LedgerAccount[]>([]);
  const [balances, setBalances] = useState<TrialBalanceRow[]>([]);
  const [recons, setRecons] = useState<Record<string, Reconciliation>>({});
  const [error, setError] = useState('');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  const load = useCallback(async () => {
    try {
      const [a, s, chart, tb] = await Promise.all([
        apiJson<BankAccount[]>('/api/bank/accounts'),
        apiJson<Statement[]>('/api/bank/statements'),
        apiJson<LedgerAccount[]>('/api/accounting?table=chart_of_accounts').catch(() => []),
        apiJson<{ rows: TrialBalanceRow[] }>('/api/accounting?action=trial-balance').catch(() => ({ rows: [] })),
      ]);
      const stmts = Array.isArray(s) ? s : [];
      const recs = await Promise.all(stmts.map(st => apiJson<Reconciliation>(`/api/bank/reconcile?statementId=${encodeURIComponent(st.id)}`).catch(() => null)));
      setAccounts(Array.isArray(a) ? a : []);
      setStatements(stmts);
      setLedger((Array.isArray(chart) ? chart : []).filter(l => l.type === 'Asset' && Number(l.isActive) === 1 && !Number(l.isControlAccount)).sort((a, b) => String(a.code).localeCompare(String(b.code))));
      setBalances(Array.isArray(tb?.rows) ? tb.rows : []);
      setRecons(Object.fromEntries(recs.filter((r): r is Reconciliation => !!r).map(r => [r.statement.id, r])));
      setError('');
    } catch { setError('Failed to load banking data'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => [
    ...accounts.map(a => ({ kind: 'account' as const, ...a })),
    ...statements.map(s => ({ kind: 'statement' as const, ...s })),
    ...Object.values(recons).flatMap(r => r.lines.map(l => ({ kind: 'line' as const, ...l }))),
  ], [accounts, statements, recons]);

  const config = useMemo<PageConfig<Row>>(() => {
    const accName = (id: string) => accounts.find(a => a.id === id)?.name || id;
    const stmtOf = (id: string) => statements.find(s => s.id === id);
    const ledgerName = (ref: string) => { const l = ledger.find(x => x.id === ref || x.code === ref); return l ? `${l.code} · ${l.name}` : ref; };
    const ledgerLabel = (l: LedgerAccount) => `${l.code} · ${l.name}`;
    const balanceOf = (a: BankAccount) => {
      const b = balances.find(r => r.accountId === a.glAccountId || r.accountCode === a.glAccountId);
      return b ? Number(b.debit) - Number(b.credit) : null;
    };
    const lineAmount = (l: StmtLine) => Number(l.credit) - Number(l.debit);
    const entriesFor = (l: StmtLine) => (recons[l.statementId]?.availableEntries || [])
      .filter(e => !e.alreadyMatched && e.movement === Math.round(lineAmount(l) * 100));
    const entryLabel = (e: JournalEntry) => `${e.entryNo} · ${e.date} · ${money(Math.abs(e.movement) / 100)}`;
    const reconAction = async (body: Record<string, unknown>) => {
      await apiJson('/api/bank/reconcile', { method: 'POST', body: JSON.stringify(body) });
    };

    const stageOf = (r: Row): string => {
      if (r.kind === 'account') return r.glAccountId ? 'Linked to ledger' : 'Not linked to ledger';
      if (r.kind === 'statement') return r.status === 'Reconciled' ? 'Statement reconciled' : 'Statement to reconcile';
      return Number(r.reconciled) ? 'Line matched' : 'Line to match';
    };
    const refOf = (r: Row) => r.kind === 'account' ? r.code : r.kind === 'statement' ? (r.fileReference || `Statement ${r.statementDate}`) : (r.reference || r.date);
    const accountOf = (r: Row) => r.kind === 'account' ? r.name : r.kind === 'statement' ? accName(r.bankAccountId) : accName(stmtOf(r.statementId)?.bankAccountId || '');

    const accountFields = (): FormField[] => [
      { name: 'name', label: 'Account name', kind: 'text', required: true, wide: true },
      { name: 'bankName', label: 'Bank', kind: 'text' },
      { name: 'accountNumber', label: 'Account number', kind: 'text' },
      { name: 'openingBalance', label: 'Bank opening balance (reference)', kind: 'money', value: '0', hint: 'Post the verified ledger opening balance separately with a balanced journal.' },
      { name: 'glAccountId', label: 'Ledger account', kind: 'select', required: true, options: ledger.map(ledgerLabel) },
    ];

    return {
      title: 'Banking & Cash',
      purpose: 'Finance · bank accounts, statements and reconciliation',
      crumb: 'Banking & Cash',
      home: { label: 'Finance', href: '/finance' },
      icon: 'bank',
      idOf: r => r.id,
      refOf,
      detailTitle: r => r.kind === 'line' ? `${accountOf(r)} · ${r.description}` : `${accountOf(r)} · ${refOf(r)}`,
      statusOf: stageOf,
      stageOf,
      statusTone: TONE,
      searchText: r => [accountOf(r), refOf(r), stageOf(r), r.kind === 'line' ? r.description : '', r.kind === 'account' ? `${r.bankName} ${r.accountNumber}` : ''].join(' '),
      emptyText: 'No bank accounts yet',
      listTitle: 'Bank accounts',
      listSub: 'Click an account, statement or statement line to open it',
      allMatch: r => r.kind === 'account',
      start: { tab: 'All' },
      columns: [
        { key: 'account', label: 'Account', value: accountOf },
        { key: 'ref', label: 'Ref', kind: 'ref', value: refOf },
        { key: 'date', label: 'Date', kind: 'date', value: r => r.kind === 'account' ? '—' : r.kind === 'statement' ? r.statementDate : r.date },
        { key: 'detail', label: 'Detail', value: r => r.kind === 'account' ? (r.bankName || '—') : r.kind === 'statement' ? `${recons[r.id]?.summary.reconciledLines ?? 0} of ${recons[r.id]?.summary.totalLines ?? 0} lines matched` : r.description },
        {
          key: 'amount', label: 'Amount', kind: 'money',
          value: r => {
            if (r.kind === 'account') { const b = balanceOf(r); return b === null ? '—' : money(b); }
            if (r.kind === 'statement') return money(r.closingBalance);
            return money(lineAmount(r));
          },
        },
        { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => TONE[stageOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const accs = list.filter((r): r is Acc => r.kind === 'account');
        const total = accs.reduce((s, a) => s + (balanceOf(a) ?? 0), 0);
        const unlinked = accs.filter(a => !a.glAccountId).length;
        const open = list.filter((r): r is Stm => r.kind === 'statement' && r.status !== 'Reconciled');
        const openLines = list.filter((r): r is Line => r.kind === 'line' && !Number(r.reconciled));
        return [
          { label: 'Ledger balance', value: money(total), note: `${accs.length} bank accounts`, tone: 'nu', icon: 'bank', tab: 'All' },
          { label: 'Not linked to ledger', value: String(unlinked), note: 'Link before matching', tone: unlinked ? 'at' : 'ok', icon: 'alert', tab: 'All' },
          { label: 'Statements to reconcile', value: String(open.length), note: 'Imported, not fully matched', tone: open.length ? 'at' : 'ok', icon: 'file', tab: 'Statements' },
          { label: 'Lines to match', value: String(openLines.length), note: money(openLines.reduce((s, l) => s + Math.abs(lineAmount(l)), 0)) + ' open', tone: openLines.length ? 'at' : 'ok', icon: 'check', tab: 'Lines to match' },
        ];
      },
      tabs: [
        { label: 'Statements', match: (r: Row) => r.kind === 'statement' },
        { label: 'Lines to match', match: (r: Row) => r.kind === 'line' && !Number(r.reconciled) },
        { label: 'Matched lines', match: (r: Row) => r.kind === 'line' && !!Number(r.reconciled) },
      ],
      chips: [{ label: 'Account', of: accountOf }],
      dateOf: r => r.kind === 'account' ? undefined : r.kind === 'statement' ? r.statementDate : r.date,
      onRefresh: () => load(),
      note: 'Balances are read from the ledger. Import a bank statement, then match each line to the posted journal with the same amount, or use Auto-match.',
      panels: () => (
        <BarsPanel title="Ledger balance by account" sub="AED thousands" icon="bank"
          items={accounts.length ? accounts.map(a => ({ label: a.name, value: Math.round((balanceOf(a) ?? 0) / 1000), tone: (a.glAccountId ? 'in' : 'at') as Tone })) : [{ label: 'No bank accounts yet', value: 0 }]} />
      ),
      flowFor: r => r.kind === 'statement' ? ['Statement to reconcile', 'Statement reconciled'] : undefined,
      rowNotes: r => {
        if (r.kind === 'account' && !r.glAccountId) return [{ text: 'Link this account to an asset ledger account before matching its statements.', tone: 'at' as Tone }];
        if (r.kind === 'statement' && recons[r.id]?.needsLedgerAccount) return [{ text: 'Link this bank account to an asset ledger account before matching.', tone: 'at' as Tone }];
        if (r.kind === 'line' && !Number(r.reconciled) && !entriesFor(r).length) return [{ text: 'No unused posted journal has the same amount in this bank account yet.', tone: 'nu' as Tone }];
        return [];
      },
      actions: [
        {
          label: 'Link ledger account', tone: 'primary',
          show: r => canAct && r.kind === 'account' && !r.glAccountId,
          title: 'Link this bank account to the ledger',
          fields: () => [{ name: 'glAccountId', label: 'Ledger account', kind: 'select', required: true, wide: true, options: ledger.map(ledgerLabel) }],
          submit: 'Link',
          run: async (r, v) => {
            const l = ledger.find(x => ledgerLabel(x) === v.glAccountId);
            if (!l) throw new Error('Select an asset ledger account.');
            await apiJson('/api/bank/accounts', { method: 'PATCH', body: JSON.stringify({ id: r.id, glAccountId: l.id }) });
            await load();
            return 'Ledger account linked';
          },
        },
        {
          label: 'Auto-match', tone: 'primary',
          show: r => canAct && r.kind === 'statement' && r.status !== 'Reconciled' && !recons[r.id]?.needsLedgerAccount,
          title: 'Auto-match this statement?',
          fields: [],
          run: async r => { await reconAction({ action: 'auto_match', statementId: r.id }); await load(); return 'Auto-match finished'; },
        },
        {
          label: 'Match to journal', tone: 'primary',
          show: r => canAct && r.kind === 'line' && !Number(r.reconciled),
          title: 'Match this statement line to a journal',
          fields: r => r.kind === 'line' ? [{
            name: 'entry', label: 'Posted journal with the same amount', kind: 'select', required: true, wide: true,
            options: entriesFor(r).map(entryLabel), hint: entriesFor(r).length ? undefined : 'No unused posted journal has this amount in this bank account.',
          }] : [],
          submit: 'Match',
          run: async (r, v) => {
            if (r.kind !== 'line') return;
            const e = entriesFor(r).find(x => entryLabel(x) === v.entry);
            if (!e) throw new Error('Select the journal to match.');
            await reconAction({ action: 'match', statementId: r.statementId, lineId: r.id, entryId: e.id });
            await load();
            return 'Line matched';
          },
        },
        {
          label: 'Unmatch', tone: 'secondary',
          show: r => canAct && r.kind === 'line' && !!Number(r.reconciled),
          title: 'Undo this match?',
          fields: [],
          run: async r => { if (r.kind === 'line') { await reconAction({ action: 'unmatch', statementId: r.statementId, lineId: r.id }); await load(); } return 'Match removed'; },
        },
      ],
      toolActions: [
        {
          label: 'Import statement', icon: 'upload', show: canAct && accounts.length > 0,
          title: 'Import a bank statement',
          fields: () => [
            { name: 'bank', label: 'Bank account', kind: 'select', required: true, wide: true, options: accounts.map(a => a.name), value: accounts[0]?.name },
            { name: 'statementDate', label: 'Statement date', kind: 'date', required: true, value: today() },
            { name: 'openingBalance', label: 'Statement opening balance', kind: 'money' },
            { name: 'closingBalance', label: 'Statement closing balance', kind: 'money' },
            { name: 'csv', label: 'Statement file (CSV)', kind: 'custom', required: true, wide: true, render: (value, set, id) => <StatementCsvField id={id} value={value} set={set} /> },
          ],
          submit: 'Import lines',
          run: async v => {
            const bank = accounts.find(a => a.name === v.bank);
            const { fileName, lines } = readStatementCsv(v.csv);
            if (!bank || !lines.length) throw new Error('Account and at least one line are required');
            await apiJson('/api/bank/statements', {
              method: 'POST',
              body: JSON.stringify({ bankAccountId: bank.id, statementDate: v.statementDate, openingBalance: v.openingBalance || '', closingBalance: v.closingBalance || '', fileReference: fileName, lines }),
            });
            await load();
            return `Imported ${lines.length} statement lines`;
          },
        },
        {
          label: 'Add bank account', icon: 'plus', show: canAct,
          title: 'New bank account',
          fields: accountFields,
          submit: 'Save account',
          run: async v => {
            if (!v.name?.trim()) throw new Error('Account name is required');
            const l = ledger.find(x => ledgerLabel(x) === v.glAccountId);
            if (!l) throw new Error('Select an asset ledger account');
            await apiJson('/api/bank/accounts', {
              method: 'POST',
              body: JSON.stringify({ name: v.name.trim(), bankName: v.bankName || '', accountNumber: v.accountNumber || '', openingBalance: Number(v.openingBalance) || 0, glAccountId: l.id }),
            });
            await load();
            return 'Bank account created';
          },
        },
      ],
      more: r => {
        if (r.kind === 'account') return [
          ['Code', r.code], ['Bank', r.bankName || '—'], ['Account number', r.accountNumber || '—'], ['Currency', r.currency || 'AED'],
          ['Opening balance (reference)', money(r.openingBalance)],
          ['Ledger balance', balanceOf(r) === null ? '—' : money(balanceOf(r) as number)],
          ['Ledger account', r.glAccountId ? ledgerName(r.glAccountId) : 'Not linked'],
        ];
        if (r.kind === 'statement') {
          const rc = recons[r.id];
          return [
            ['Bank account', accName(r.bankAccountId)], ['Statement date', r.statementDate], ['File', r.fileReference || '—'],
            ['Opening balance', money(r.openingBalance)], ['Closing balance', money(r.closingBalance)],
            ['Lines', String(rc?.summary.totalLines ?? 0)], ['Matched', String(rc?.summary.reconciledLines ?? 0)],
            ['Open amount', money(rc?.summary.openAmount ?? 0)], ['Status', r.status],
          ];
        }
        const e = recons[r.statementId]?.availableEntries.find(x => x.id === r.matchedEntryId);
        return [
          ['Bank account', accountOf(r)], ['Date', r.date], ['Description', r.description], ['Reference', r.reference || '—'],
          ['Withdrawal', money(r.debit)], ['Deposit', money(r.credit)], ['Balance', money(r.balance)],
          ['Matched journal', Number(r.reconciled) ? (e ? entryLabel(e) : r.matchedEntryId) : '—'],
        ];
      },
    };
  }, [accounts, balances, canAct, ledger, load, recons, statements]);

  return (
    <ProtoV2 label="Finance banking">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
