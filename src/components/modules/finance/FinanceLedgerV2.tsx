'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { closeSteps } from '@/lib/finance-close';
import MonthEndPanel, { dateWords, monthWords, type CloseView } from './MonthEndPanel';

/*
 * Finance · General Ledger — approved design (03-Finance--ledger.html).
 *
 * Real journal entries from the shared ledger. The approved design shows the
 * journal list; voucher entry (Receipts, Payments, Purchase Invoice, Sales
 * Invoice, Journal, Contra) is kept reachable via the drawer "Open in editor"
 * action which opens the existing Accounting entry screen (legacy editor).
 * That preserves real posting/approval logic while the list matches the design.
 */

type JournalStatus = 'Draft' | 'Posted' | 'Reversed';

interface JournalLine {
  accountId?: string; accountCode?: string; accountName?: string;
  debit?: number; credit?: number; description?: string;
}

interface JournalRow {
  id: string;
  entryNo?: string;
  voucherKind?: string;
  date: string;
  reference: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: JournalStatus | string;
  createdBy: string;
  createdAt?: string;
  postedBy?: string;
  postedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  reversedBy?: string;
  reversedAt?: string;
}

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'at',
  'Second check': 'at',
  Posted: 'ok',
  Reversed: 'cr',
};

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function stageOf(j: JournalRow): string {
  if (j.status === 'Reversed') return 'Reversed';
  if (j.status === 'Posted') return 'Posted';
  // Draft that has been submitted for review is shown as "Second check" in the design.
  if (j.status === 'Draft' && (j.approvedBy || j.approvedAt)) return 'Second check';
  return 'Draft';
}

function sourceOf(j: JournalRow): string {
  const k = (j.voucherKind || j.reference || '').toLowerCase();
  if (k.includes('rec')) return 'Receipt';
  if (k.includes('pay')) return 'Payment';
  if (k.includes('pinv') || k.includes('purchase')) return 'Purchase invoice';
  if (k.includes('sinv') || k.includes('sales')) return 'Sales invoice';
  if (k.includes('ctr') || k.includes('contra')) return 'Contra';
  return 'Journal';
}

function waitingOf(j: JournalRow): string {
  if (j.status === 'Posted') return '—';
  if (j.status === 'Reversed') return '—';
  if (j.approvedBy || j.approvedAt) return 'Finance manager';
  return 'Preparer';
}

function byOf(j: JournalRow): string {
  return j.postedBy || j.approvedBy || j.createdBy || '—';
}

export default function FinanceLedgerV2({
  onOpenLegacy,
}: {
  onOpenLegacy?: (voucherKind?: string, editId?: string) => void;
}) {
  const { lang } = useERP();
  const [rows, setRows] = useState<JournalRow[]>([]);
  const [error, setError] = useState('');
  const [close, setClose] = useState<CloseView | null>(null);
  const [closeError, setCloseError] = useState('');
  const [wanted, setWanted] = useState(0);

  const loadClose = useCallback(async () => {
    try { setClose(await apiJson<CloseView>('/api/finance/periods?view=close')); setCloseError(''); } catch (e) { setCloseError((e as Error).message); }
  }, []);
  /** Saves a tick or the close; the answer is what went wrong, or ''. */
  const changeClose = useCallback(async (body: Record<string, unknown>) => {
    let problem = '';
    try { await apiJson('/api/finance/periods', { method: 'POST', body: JSON.stringify(body) }); } catch (e) { problem = (e as Error).message; }
    // A refused close may have made the last repeating drafts, so the journals are read again too.
    window.dispatchEvent(new Event('finance-records-changed'));
    return problem;
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void loadClose();
      apiJson<(Omit<JournalRow, 'lines'> & { lines: string | JournalLine[] })[]>('/api/accounting?table=journal_entries')
        .then(list => {
          if (!alive) return;
          setRows((Array.isArray(list) ? list : []).map(j => ({
            ...j,
            lines: typeof j.lines === 'string' ? (() => { try { return JSON.parse(j.lines as string); } catch { return []; } })() : (j.lines || []),
            totalDebit: Number(j.totalDebit || 0),
            totalCredit: Number(j.totalCredit || 0),
          })));
          setError('');
        })
        .catch(e => { if (alive) setError((e as Error).message); });
    };
    load();
    window.addEventListener('finance-records-changed', load);
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('finance-records-changed', load); window.removeEventListener('focus', load); };
  }, [loadClose]);

  const config = useMemo<PageConfig<JournalRow>>(() => ({
    title: 'General Ledger',
    purpose: 'Finance · accounts, journals and the month-end close',
    crumb: 'General Ledger',
    home: { label: 'Finance', href: '/finance' },
    icon: 'book',
    idOf: j => j.id,
    detailTitle: j => j.reference || j.entryNo || j.id,
    statusOf: stageOf,
    statusTone: STATUS_TONE,
    searchText: j => [j.entryNo, j.reference, j.description, j.createdBy, sourceOf(j), ...(j.lines || []).map(l => `${l.accountCode} ${l.accountName}`)].join(' '),
    emptyText: 'No journal entries yet',
    columns: [
      { key: 'journal', label: 'Journal', kind: 'ref', value: j => j.reference || j.entryNo || j.id },
      { key: 'description', label: 'Description', value: j => j.description || '—' },
      { key: 'date', label: 'Date', kind: 'date', value: j => j.date || '—' },
      { key: 'source', label: 'Source', value: sourceOf },
      { key: 'amount', label: 'Amount', kind: 'money', value: j => money(j.totalDebit || j.totalCredit || 0) },
      { key: 'by', label: 'By', kind: 'person', value: byOf },
      { key: 'waiting', label: 'Waiting', value: waitingOf },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf },
    ],
    kpis: list => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const postedMonth = list.filter(j => j.status === 'Posted' && String(j.date || '').startsWith(month));
      const unbalanced = list.filter(j => Math.abs((j.totalDebit || 0) - (j.totalCredit || 0)) > 0.01);
      const draft = list.filter(j => stageOf(j) === 'Draft' || stageOf(j) === 'Second check');
      const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
      const closed = close?.status === 'Closed';
      const closeDone = close ? closeSteps(close.checklist, close.evidence).filter(step => step.done).length : 0;
      return [
        { label: 'To check', value: String(draft.length), note: draft.length ? 'Draft or second check' : 'Nothing waiting', tone: 'at', icon: 'checks', tab: 'Draft' },
        !close ? { label: L('Month-end close', 'إقفال الشهر'), value: '—', note: closeError || L('Loading…', 'جارٍ التحميل…'), tone: 'nu', icon: 'clock' }
          : { label: L(`${monthWords(close.month, lang)} close`, `إقفال ${monthWords(close.month, lang)}`), value: closed ? L('Closed', 'مقفل') : L(`${closeDone} of 5`, `${closeDone} من 5`), note: closed ? L(`On ${dateWords(close.closedAt, lang)}`, `في ${dateWords(close.closedAt, lang)}`) : L(`Due ${dateWords(close.due, lang)}`, `الموعد ${dateWords(close.due, lang)}`), tone: closed || closeDone === 5 ? 'ok' : close.today > close.due ? 'cr' : 'at', icon: 'clock' },
        { label: 'Posted this month', value: String(postedMonth.length), note: 'Entries posted', tone: 'ok', icon: 'check', tab: 'Posted' },
        { label: 'Unbalanced', value: String(unbalanced.length), note: unbalanced.length ? 'Needs correction' : 'All balanced', tone: unbalanced.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Accounts', value: String(new Set(list.flatMap(j => (j.lines || []).map(l => l.accountCode).filter(Boolean))).size), note: 'Used in journals', tone: 'ok', icon: 'layers' },
        { label: 'Period locked', value: close?.locked?.name || '—', note: close?.locked ? L(`Closed ${dateWords(close.locked.closedAt, lang)}`, `أُقفلت في ${dateWords(close.locked.closedAt, lang)}`) : L('No month closed yet', 'لم يُقفل أي شهر بعد'), tone: close?.locked ? 'ok' : 'nu', icon: 'lock' },
      ];
    },
    tabs: [
      { label: 'Draft', match: j => stageOf(j) === 'Draft' },
      { label: 'Second check', match: j => stageOf(j) === 'Second check' },
      { label: 'Posted', match: j => stageOf(j) === 'Posted' },
      { label: 'Reversed', match: j => stageOf(j) === 'Reversed' },
    ],
    chips: ['Source', 'By'],
    extraButtons: [
      { label: 'Chart of accounts', icon: 'list', run: () => onOpenLegacy?.('chart-of-accounts') },
      { label: 'Trial balance', icon: 'chart', run: () => onOpenLegacy?.('trial-balance') },
      { label: 'New journal', icon: 'plus', run: () => onOpenLegacy?.('journal') },
    ],
    flow: ['Draft', 'Second check', 'Posted'],
    actions: [
      {
        label: 'Open in editor', tone: 'primary',
        run: j => onOpenLegacy?.(j.voucherKind || sourceOf(j).toLowerCase().replace(/\s+/g, '-'), j.id),
      },
    ],
    details: (j: JournalRow) => [
      ['Journal', j.reference || j.entryNo || j.id],
      ['Description', j.description || '—'],
      ['Date', j.date || '—'],
      ['Source', sourceOf(j)],
      ['Amount', money(j.totalDebit || j.totalCredit || 0)],
      ['By', byOf(j)],
      ['Waiting', waitingOf(j)],
      ['Status', stageOf(j)],
    ],
    history: j => [
      j.createdAt ? { title: `Created · ${j.createdBy || '—'}`, meta: j.createdAt } : null,
      j.approvedAt ? { title: `Checked · ${j.approvedBy || '—'}`, meta: j.approvedAt } : null,
      j.postedAt ? { title: `Posted · ${j.postedBy || '—'}`, meta: j.postedAt } : null,
      j.reversedAt ? { title: `Reversed · ${j.reversedBy || '—'}`, meta: j.reversedAt } : null,
    ].filter(Boolean) as { title: string; meta: string }[],
    more: j => (j.lines || []).slice(0, 12).map((l, i) => [`Line ${i + 1}`, `${l.accountCode || ''} ${l.accountName || ''} · Dr ${money(Number(l.debit || 0))} / Cr ${money(Number(l.credit || 0))}`]),
    listTitle: 'Journals',
    comments: () => [],
    panels: () => <MonthEndPanel view={close} error={closeError} change={changeClose} showDrafts={() => setWanted(Date.now())} reload={() => window.dispatchEvent(new Event('finance-records-changed'))} />,
    start: wanted ? { key: String(wanted), tab: 'Draft' } : undefined,
    listSub: 'Click a row to open it',
    createLabel: 'New journal',
    onCreate: () => {},
    // Keep the real entry screens reachable (user requirement): Edit opens the legacy editor.
    onEdit: (j: JournalRow) => onOpenLegacy?.(j.voucherKind || sourceOf(j).toLowerCase().replace(/\s+/g, '-'), j.id),
    form: {
      title: 'New journal',
      submit: 'Save draft',
      sections: [{ legend: 'Journal details', fields: [
        { name: 'journal', label: 'Journal', kind: 'text' as const },
        { name: 'description', label: 'Description', kind: 'text' as const },
        { name: 'date', label: 'Date', kind: 'date' as const },
        { name: 'source', label: 'Source', kind: 'select' as const, options: ['Journal','Receipt','Payment','Purchase invoice','Sales invoice','Contra'] },
        { name: 'amount', label: 'Amount', kind: 'money' as const },
        { name: 'by', label: 'By', kind: 'text' as const },
        { name: 'waiting', label: 'Waiting', kind: 'text' as const },
      ]}],
      onSubmit: (d: Record<string, string>) => onOpenLegacy?.(String(d.source || 'journal').toLowerCase().replace(/\s+/g,'-')),
    },
  }), [onOpenLegacy, close, closeError, changeClose, wanted, lang]);

  return (
    <ProtoV2 label="General Ledger">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
