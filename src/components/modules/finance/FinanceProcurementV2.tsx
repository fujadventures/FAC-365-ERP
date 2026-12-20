'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Procurement & LPO — the approved design (03-Finance--procurement.html).
 *
 * Rows are the real purchase requests / LPOs in `procurement_v1`. Supplier,
 * delivery date, goods received and the invoice are the record's own fields;
 * the 3-way match is computed from the LPO total and the invoice total, with
 * the design's 2% tolerance. A field the record does not carry shows "—".
 */

interface Line { name: string; qty: number }
interface Quotation { vendor?: string; amount?: number }

interface PR {
  id: string;
  dept: string;
  requesterName: string;
  date: string;
  items: Line[];
  totalEstimated: number;
  requiredDate: string;
  status: string;
  quotations?: Quotation[];
  selectedVendor?: string;
  lpoNumber?: string;
  lpoDate?: string;
  lpoTotal?: number;
  goodsStatus?: string;
  grnRef?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  invoiceAmount?: number;
  paidAmount?: number;
  history?: { action: string; userName: string; date: string }[];
  comments?: { userName: string; date: string; text: string }[];
}

const STAGE: Record<string, string> = {
  Draft: 'Quotations',
  'Quotations Pending': 'Quotations',
  'Manager Approval': 'LPO approval',
  'Finance Review': 'LPO approval',
  'LPO Generated': 'Sent to supplier',
  'Invoice Submitted': 'Invoiced',
  'Invoice Verified': 'Invoiced',
  Paid: 'Paid',
  Rejected: 'On hold',
  Cancelled: 'On hold',
  'On hold': 'On hold',
};

const STAGE_TONE: Record<string, Tone> = {
  Quotations: 'nu', 'LPO approval': 'at', 'Sent to supplier': 'in',
  'Received (GRN)': 'in', Invoiced: 'ok', Paid: 'ok', 'On hold': 'cr',
};

const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const day = (v?: string) => (v ? Date.parse(v.replace(' ', 'T')) || 0 : 0);
const days = (from?: string, to?: string) => {
  const a = day(from), b = day(to);
  return a && b && b > a ? Math.round((b - a) / 864e5) : null;
};
const stageOf = (r: PR): string => {
  if (/received/i.test(r.goodsStatus || '') && STAGE[r.status] !== 'Paid') return 'Received (GRN)';
  return STAGE[r.status] ?? 'LPO approval';
};

export default function FinanceProcurementV2() {
  const { currentUser } = useERP();
  const { rows, setRows, error } = useFinanceWorkflow<PR>('procurement', 'procurement_v1');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance' || currentUser?.dept === 'Procurement';

  const setField = (row: PR, patch: Partial<PR>, action: string) => {
    setRows(list => list.map(r => r.id === row.id
      ? {
        ...r, ...patch,
        history: [{
          action,
          userName: currentUser?.name || currentUser?.username || 'System',
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        }, ...(r.history || [])],
      }
      : r));
  };

  const match = (r: PR) => {
    const lpo = Number(r.lpoTotal || r.totalEstimated || 0);
    const inv = Number(r.invoiceAmount || 0);
    if (!lpo || !inv) return '—';
    const diff = inv - lpo;
    if (Math.abs(diff) <= lpo * 0.02) return 'Matched';
    return diff > 0 ? `Price +${money(diff)}` : `Price ${money(diff)}`;
  };

  const config = useMemo<PageConfig<PR>>(() => ({
    title: 'Procurement & LPO',
    purpose: 'Finance · quotations, LPO, goods received and invoice, checked against each other',
    crumb: 'Procurement & LPO',
    home: { label: 'Finance', href: '/finance' },
    icon: 'cart',
    idOf: r => r.id,
    detailTitle: r => r.lpoNumber || r.id,
    statusOf: r => r.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: r => [r.id, r.lpoNumber, r.selectedVendor, r.dept, r.invoiceNumber].join(' '),
    emptyText: 'No purchase orders yet',
    listTitle: 'Orders',
    listSub: 'Click a row to open it',
    createLabel: 'New LPO',
    onCreate: () => {},
    columns: [
      { key: 'lpo', label: 'LPO', kind: 'ref', value: r => r.lpoNumber || r.id },
      { key: 'order', label: 'Order', value: r => (r.items || []).map(i => i.name).filter(Boolean).join(', ') || r.id },
      { key: 'supplier', label: 'Supplier', kind: 'person', value: r => r.selectedVendor || '—' },
      { key: 'dept', label: 'Department', value: r => r.dept || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => money(Number(r.lpoTotal || r.totalEstimated || 0)) },
      { key: 'delivery', label: 'Delivery', kind: 'date', value: r => r.requiredDate || '—' },
      { key: 'match', label: '3-way match', value: match },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] ?? 'nu' },
    ],
    kpis: list => {
      const open = list.filter(r => ['Quotations', 'LPO approval', 'Sent to supplier', 'Received (GRN)'].includes(stageOf(r)));
      const late = list.filter(r => {
        const due = day(r.requiredDate);
        return due && due < Date.now() && !['Paid', 'Invoiced', 'On hold'].includes(stageOf(r));
      });
      const problems = list.filter(r => match(r).startsWith('Price'));
      const waiting = list.filter(r => stageOf(r) === 'Quotations');
      const delivered = list
        .map(r => days(r.lpoDate || r.date, r.invoiceDate))
        .filter((d): d is number => d !== null);
      const average = delivered.length ? Math.round(delivered.reduce((s, d) => s + d, 0) / delivered.length) : null;
      return [
        {
          label: 'Open LPOs', value: String(open.length),
          note: `${money(open.reduce((s, r) => s + Number(r.lpoTotal || r.totalEstimated || 0), 0))} committed`,
          tone: 'ok', icon: 'cart', tab: 'LPO approval',
        },
        {
          label: 'Late deliveries', value: String(late.length),
          note: late[0] ? `${late[0].lpoNumber || late[0].id} overdue` : 'Nothing late',
          tone: late.length ? 'cr' : 'ok', icon: 'truck',
        },
        { label: 'Match problems', value: String(problems.length), note: problems.length ? 'Price or quantity' : 'All match', tone: problems.length ? 'cr' : 'ok', icon: 'scale' },
        { label: 'Waiting for quotes', value: String(waiting.length), note: 'Quotations stage', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Quotations' },
        { label: 'Saved by quotes', value: '—', note: 'Not calculated from the quotations yet', tone: 'ok', icon: 'coins' },
        { label: 'Order to delivery', value: average === null ? '—' : `${average} days`, note: average === null ? 'No completed orders yet' : 'Average', tone: 'ok', icon: 'truck' },
      ];
    },
    tabs: ['Quotations', 'LPO approval', 'Sent to supplier', 'Received (GRN)', 'On hold']
      .map(label => ({ label, match: (r: PR) => stageOf(r) === label })),
    chips: ['Supplier', 'Department', 'Delivery'],
    panels: list => {
      const bySupplier = new Map<string, number>();
      for (const r of list) {
        const name = r.selectedVendor || 'Supplier not set';
        bySupplier.set(name, (bySupplier.get(name) || 0) + Number(r.lpoTotal || r.totalEstimated || 0));
      }
      const items = [...bySupplier.entries()]
        .map(([label, value]) => ({ label, value: Math.round(value / 1000) }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="scale" size={19} /></span>
              <div><h3>Quotations rule</h3><p>Checked before an LPO can be approved</p></div>
            </header>
            <dl className="dlg rdl">
              <dt>Under AED 5,\u200B000</dt><dd>1 quotation</dd>
              <dt>AED 5,\u200B000 – 10,\u200B000</dt><dd>2 quotations</dd>
              <dt>Above AED 10,\u200B000</dt><dd>3 quotations, or a written reason</dd>
              <dt>Single supplier</dt><dd>GM signs the reason</dd>
            </dl>
          </article>
          <BarsPanel title={`Spend by supplier · ${new Date().getFullYear()}`} sub="AED thousands" icon="chart" items={items} />
        </>
      );
    },
    flow: ['Quotations', 'LPO approval', 'Sent to supplier', 'Received (GRN)', 'Invoiced', 'Paid'],
    actions: [
      {
        label: 'Approve LPO', tone: 'primary',
        show: r => canAct && ['Quotations', 'LPO approval'].includes(stageOf(r)),
        run: r => setField(r, { status: 'LPO Generated', lpoDate: new Date().toISOString().slice(0, 10) }, 'LPO approved'),
      },
      {
        label: 'Record goods received',
        show: r => canAct && stageOf(r) === 'Sent to supplier',
        run: r => setField(r, { goodsStatus: 'Received' }, 'Goods received'),
      },
      {
        label: 'Put on hold',
        show: r => canAct && !['Paid', 'On hold'].includes(stageOf(r)),
        run: r => setField(r, { status: 'On hold' }, 'Put on hold'),
      },
      {
        label: 'Cancel', tone: 'danger',
        show: r => canAct && !['Paid', 'On hold'].includes(stageOf(r)),
        run: r => setField(r, { status: 'Cancelled' }, 'Cancelled'),
      },
    ],
    extraButtons: [
      { label: 'Compare quotations', icon: 'scale', disabledReason: 'Quotation comparison opens from the request once it has more than one quote.' },
      { label: 'Supplier list', icon: 'truck', run: () => { window.location.assign('/finance/suppliers'); } },
    ],
    history: r => (r.history || []).map(h => ({ title: h.action, meta: `${h.userName} · ${h.date}` })),
    documents: r => [],
    comments: r => (r.comments || []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    onComment: (r, text) => setRows(list => list.map(x => x.id === r.id
      ? {
        ...x,
        comments: [...(x.comments || []), {
          userName: currentUser?.name || currentUser?.username || 'System',
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          text,
        }],
      }
      : x)),
    more: r => [
      ['Requested by', r.requesterName || '—'],
      ['Department', r.dept || '—'],
      ['Supplier', r.selectedVendor || '—'],
      ['LPO date', r.lpoDate || '—'],
      ['Invoice', r.invoiceNumber || '—'],
      ['Invoice amount', r.invoiceAmount ? money(Number(r.invoiceAmount)) : '—'],
      ['Goods received', r.goodsStatus || '—'],
      ['GRN', r.grnRef || '—'],
      ['Required by', r.requiredDate || '—'],
    ],
    form: {
      title: 'New LPO',
      sections: [{
        legend: 'LPO',
        fields: [
          { name: 'order', label: 'Approved request', kind: 'text', required: true },
          { name: 'supplier', label: 'Supplier', kind: 'text', required: true },
          { name: 'amount', label: 'Amount incl. VAT (AED)', kind: 'money', required: true },
          { name: 'delivery', label: 'Delivery date', kind: 'date', required: true },
          { name: 'terms', label: 'Payment terms', kind: 'select', options: ['30\u200Bdays', 'On invoice', '50% advance'] },
          { name: 'quotations', label: 'Quotations (all)', kind: 'file', wide: true },
        ],
      }],
      submit: 'Send for approval',
      onSubmit: values => {
        const files = (() => { try { return JSON.parse(values.quotations || '[]') as { name: string; data?: string }[]; } catch { return []; } })();
        setRows(list => [{
          id: 'LPO-' + Math.random().toString(36).slice(2, 7).toUpperCase(),
          dept: currentUser?.dept || '',
          requesterName: currentUser?.name || '',
          date: new Date().toISOString().slice(0, 10),
          items: [{ name: values.order || 'Order', qty: 1 }],
          totalEstimated: Number(values.amount) || 0,
          requiredDate: values.delivery || '',
          status: 'LPO approval',
          selectedVendor: values.supplier || '',
          lpoNumber: '',
          lpoTotal: Number(values.amount) || 0,
          quotations: [],
          goodsStatus: '',
          invoiceNumber: '',
          invoiceAmount: 0,
        }, ...list]);
      },
    },
  }), [canAct, currentUser, rows, setRows]);

  return (
    <ProtoV2 label="Finance procurement">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
