'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';

/* Finance · Banking & Cash — approved design (03-Finance--banking.html). Real bank data. */

interface BankAccount { id: string; name: string; bankName?: string; currency?: string; glAccountId?: string; currentBalance?: number; }
interface StatementLine { id: string; date: string; description?: string; debit?: number; credit?: number; amount?: number; matched?: boolean; matchRef?: string; status?: string; }
interface Statement { id: string; bankAccountId: string; accountName?: string; periodFrom?: string; periodTo?: string; lines?: StatementLine[]; importedAt?: string; }

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Row = {
  id: string; line: string; description: string; account: string; date: string;
  inAmt: number; outAmt: number; matchedTo: string; status: string;
};

function stageOf(l: StatementLine): string {
  const s = (l.status || '').toLowerCase();
  if (s.includes('suggest')) return 'Suggested match';
  if (l.matched || s.includes('auto')) return s.includes('auto') ? 'Matched automatically' : 'Matched';
  if (s.includes('matched')) return 'Matched';
  return 'Not matched';
}

const STATUS_TONE: Record<string, Tone> = {
  'Suggested match': 'at', 'Not matched': 'cr', 'Matched automatically': 'ok', Matched: 'ok',
};

export default function FinanceBankingV2() {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [acc, st] = await Promise.all([
          apiJson<BankAccount[]>('/api/bank/accounts').catch(() => [] as BankAccount[]),
          apiJson<Statement[]>('/api/bank/statements').catch(() => [] as Statement[]),
        ]);
        if (!alive) return;
        setAccounts(Array.isArray(acc) ? acc : []);
        setStatements(Array.isArray(st) ? st : []);
        setError('');
      } catch (e) { if (alive) setError((e as Error).message); }
    };
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, []);

  const rows = useMemo<Row[]>(() => {
    const accName = (id: string) => accounts.find(a => a.id === id)?.name || id || '—';
    const out: Row[] = [];
    for (const st of statements) {
      for (const l of (st.lines || [])) {
        const credit = Number(l.credit || 0) || (Number(l.amount || 0) > 0 ? Number(l.amount) : 0);
        const debit = Number(l.debit || 0) || (Number(l.amount || 0) < 0 ? Math.abs(Number(l.amount)) : 0);
        out.push({
          id: l.id || `${st.id}-${out.length}`,
          line: l.id || `Line ${out.length + 1}`,
          description: l.description || '—',
          account: st.accountName || accName(st.bankAccountId),
          date: l.date || '—',
          inAmt: credit,
          outAmt: debit,
          matchedTo: l.matchRef || '—',
          status: stageOf(l),
        });
      }
    }
    // if no statement lines, show accounts as summary rows
    if (out.length === 0) {
      for (const a of accounts) {
        out.push({
          id: a.id, line: a.id, description: a.bankName || a.name, account: a.name,
          date: '—', inAmt: 0, outAmt: 0, matchedTo: '—', status: 'Suggested match',
        });
      }
    }
    return out;
  }, [accounts, statements]);

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Banking & Cash',
    purpose: 'Finance · bank accounts, statements and reconciliation',
    crumb: 'Banking & Cash',
    home: { label: 'Finance', href: '/finance' },
    icon: 'bank',
    idOf: r => r.id,
    detailTitle: r => r.line,
    statusOf: r => r.status,
    statusTone: STATUS_TONE,
    searchText: r => [r.line, r.description, r.account, r.matchedTo, r.status].join(' '),
    emptyText: 'No bank lines yet',
    columns: [
      { key: 'line', label: 'Line', kind: 'ref', value: r => r.line },
      { key: 'description', label: 'Description', value: r => r.description },
      { key: 'account', label: 'Account', value: r => r.account },
      { key: 'date', label: 'Date', kind: 'date', value: r => r.date },
      { key: 'in', label: 'In', kind: 'money', value: r => r.inAmt ? money(r.inAmt) : '—' },
      { key: 'out', label: 'Out', kind: 'money', value: r => r.outAmt ? money(r.outAmt) : '—' },
      { key: 'matched', label: 'Matched to', value: r => r.matchedTo },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.status },
    ],
    kpis: list => {
      const toMatch = list.filter(r => r.status === 'Not matched' || r.status === 'Suggested match');
      const auto = list.filter(r => r.status === 'Matched automatically');
      const cash = accounts.reduce((s, a) => s + Number(a.currentBalance || 0), 0);
      return [
        { label: 'Cash in bank', value: money(cash), note: `${accounts.length} accounts`, tone: 'ok', icon: 'bank' },
        { label: 'Lines to match', value: String(toMatch.length), note: toMatch.length ? 'Needs review' : 'All matched', tone: toMatch.length ? 'at' : 'ok', icon: 'checks', tab: 'Not matched' },
        { label: 'Matched automatically', value: String(auto.length), note: 'Auto-matched lines', tone: 'ok', icon: 'check', tab: 'Matched automatically' },
        { label: 'Petty cash', value: '—', note: 'Not tracked', tone: 'nu', icon: 'coins' },
        { label: 'Lowest week ahead', value: '—', note: 'Not tracked', tone: 'nu', icon: 'chart' },
        { label: 'Count overdue', value: '—', note: 'Not tracked', tone: 'nu', icon: 'clock' },
      ];
    },
    tabs: [
      { label: 'Suggested match', match: r => r.status === 'Suggested match' },
      { label: 'Not matched', match: r => r.status === 'Not matched' },
      { label: 'Matched automatically', match: r => r.status === 'Matched automatically' },
      { label: 'Matched', match: r => r.status === 'Matched' },
    ],
    chips: ['Account', 'Date', 'Status'],
    extraButtons: [
      { label: 'Count petty cash', icon: 'coins', run: () => {} },
      { label: 'Import bank statement', icon: 'upload', run: () => {} },
    ],
    flow: ['Imported', 'Not matched', 'Suggested match', 'Matched'],
    details: (r: any) => [
      ['Line', r.line], ['Description', r.description], ['Account', r.account], ['Date', r.date],
      ['In', r.inAmt ? money(r.inAmt) : '—'], ['Out', r.outAmt ? money(r.outAmt) : '—'],
      ['Matched to', r.matchedTo], ['Status', r.status],
    ],
    listTitle: 'Bank and cash lines',
    comments: () => [],
    panels: () => (
      <>
        <BarsPanel title="Cash forecast — next 13 weeks" sub="Projected cash position" icon="chart" items={[]} />
        <BarsPanel title="Accounts" sub="Bank accounts" icon="bank" items={accounts.map(a => ({ label: a.name, value: Math.max(0, Math.round(Number(a.currentBalance || 0))), tone: 'ok' as const }))} />
      </>
    ),
    listSub: 'Click a row to open it',
    createLabel: 'Add line',
    onCreate: () => {},
    form: {
      title: 'New bank line',
      submit: 'Save',
      sections: [{ legend: 'Bank line', fields: [
        { name: 'line', label: 'Line', kind: 'text' as const },
        { name: 'description', label: 'Description', kind: 'text' as const },
        { name: 'account', label: 'Account', kind: 'text' as const },
        { name: 'date', label: 'Date', kind: 'date' as const },
        { name: 'in', label: 'In', kind: 'money' as const },
        { name: 'out', label: 'Out', kind: 'money' as const },
        { name: 'matchedTo', label: 'Matched to', kind: 'text' as const },
      ]}],
      onSubmit: () => {},
    },
  }), [accounts, statements]);

  return (
    <ProtoV2 label="Banking &amp; Cash">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
