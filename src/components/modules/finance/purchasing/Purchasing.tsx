'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Board, Card, DeskProvider, Lines, Nothing, type DeskTab, type Line } from '@/components/proto-v2/desk';
import type { Column, FormField, FormSection, Kpi, PageConfig, RowAction, Tab, Tone } from '@/components/proto-v2/types';
import { dayText, daysBetween, money, plural, post, stampText, type Rec } from '@/components/modules/projects/shared';
import { apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { compareQuotes, flowOf, isClosed, quotesMissing, REQUEST_TYPES, WAY_LABEL, type Purchase, type Stage } from '@/lib/purchasing-rules';
import type { FinanceView } from '@/data/finance-navigation';

/* Everything FAC buys, on one page: asked, quoted, ordered, arrived. */

interface Data { rows: Purchase[]; today: string; finance: boolean; limit: number; suppliers: string[]; officers: { username: string; name: string }[]; budgets: { id: string; label: string }[] }
const EMPTY: Data = { rows: [], today: '', finance: false, limit: 0, suppliers: [], officers: [], budgets: [] };
export type PurchasingView = Extract<FinanceView, 'finreq' | 'quotations' | 'lpos' | 'goods-received'>;
const ADDRESS: Record<PurchasingView, string> = { finreq: '/finance/requests', quotations: '/finance/quotations', lpos: '/finance/lpos', 'goods-received': '/finance/goods-received' };

const TONE: Record<string, Tone> = { New: 'nu', Quotations: 'in', 'With Finance': 'at', 'With the manager': 'at', 'Ready to order': 'in', Ordered: 'in', Arrived: 'ok', 'Bill and payment': 'at', Finished: 'ok', Returned: 'cr', Rejected: 'cr', Cancelled: 'nu', 'On hold': 'nu', Late: 'cr' };
const face = (r: Purchase) => (r.hold ? 'On hold' : r.late ? 'Late' : r.stage);
const open = (r: Purchase) => !isClosed(r.stage);
const left = (r: Purchase) => Math.max(0, Math.round((r.ordered - r.arrived) * 100) / 100);
const isPart = (r: Purchase) => r.stage === 'Ordered' && r.arrived > 0;
const total = (rows: Purchase[]) => money(rows.reduce((sum, r) => sum + (r.lpo?.total || r.amount), 0));
const STEPS = ['approve', 'review', 'forward', 'lpo', 'send'];
const NEXT: Record<string, string> = { approve: 'Approve it', review: 'Start the review', forward: 'Send it to the manager', lpo: 'Make the LPO', send: 'Send it' };
/** Waits for a step of this person. */
const mine = (r: Purchase) => STEPS.find(step => r.can.includes(step));
const show = (r: Purchase, view: PurchasingView = 'finreq') => navigateTo(`${ADDRESS[view]}?open=${encodeURIComponent(r.key)}`);
const fileHref = (r: Purchase, doc: string) => `/api/finance/purchasing?of=${encodeURIComponent(r.key)}&doc=${encodeURIComponent(doc)}`;

const reason: FormField = { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true };
const PRIORITY: FormField = { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], required: true };
const FILES: FormField = { name: 'files', label: 'Files', kind: 'file', wide: true };

/* ── The item lines of a requisition ───────────────────────────────────── */

interface Item { name: string; qty: string; unitPrice: string }
const readItems = (value: string): Item[] => { try { const list = JSON.parse(value); return Array.isArray(list) && list.length ? list : [{ name: '', qty: '1', unitPrice: '' }]; } catch { return [{ name: '', qty: '1', unitPrice: '' }]; } };
function Items({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const items = readItems(value), set = (next: Item[]) => onChange(JSON.stringify(next));
  const cell = (i: number, key: keyof Item, label: string, type = 'text') => <input className="dk-in" id={i || key !== 'name' ? undefined : id} type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} aria-label={`${label}, item ${i + 1}`} value={items[i][key]} onChange={e => set(items.map((item, n) => (n === i ? { ...item, [key]: e.target.value } : item)))} />;
  return (
    <div>
      <table className="dk-tb"><thead><tr><th>Item</th><th>How many</th><th>Price of one, without VAT</th><th aria-label="Remove" /></tr></thead>
        <tbody>{items.map((_, i) => <tr key={i}><td>{cell(i, 'name', 'Item')}</td><td style={{ width: 100 }}>{cell(i, 'qty', 'How many', 'number')}</td><td style={{ width: 150 }}>{cell(i, 'unitPrice', 'Price of one', 'number')}</td><td style={{ width: 40 }}>{items.length > 1 ? <button type="button" className="btn btn-secondary btn-xs" aria-label={`Remove item ${i + 1}`} onClick={() => set(items.filter((_x, n) => n !== i))}><Icon name="x" size={14} /></button> : null}</td></tr>)}</tbody></table>
      <div className="dk-r" style={{ marginTop: 8 }}><button type="button" className="btn btn-secondary btn-xs" onClick={() => set([...items, { name: '', qty: '1', unitPrice: '' }])}>Add an item</button><span className="sp" /><b>{money(items.reduce((sum, i) => sum + (Number(i.qty) || 0) * (Number(i.unitPrice) || 0), 0))}</b></div>
    </div>
  );
}

const fieldsOf = (way: string): FormField[] => way === 'request' ? [
  { name: 'type', label: 'What for', kind: 'select', required: true, options: REQUEST_TYPES.map(t => t.label) }, { name: 'title', label: 'What do you need', required: true }, { name: 'amount', label: 'Amount with VAT', kind: 'money', required: true },
  { name: 'requiredDate', label: 'Needed by', kind: 'date' }, { name: 'supplier', label: 'Supplier, if you know' }, PRIORITY, { name: 'description', label: 'Details', kind: 'textarea', wide: true },
] : way === 'requisition' ? [
  { name: 'title', label: 'Why is it needed', required: true, wide: true }, { name: 'requiredDate', label: 'Needed by', kind: 'date' }, PRIORITY,
  { name: 'items', label: 'Items', required: true, wide: true, render: ({ id, value, onChange }) => <Items id={id} value={value} onChange={onChange} /> },
] : [
  { name: 'title', label: 'What do you need', required: true, wide: true }, { name: 'quantity', label: 'How many', kind: 'number', required: true }, { name: 'price', label: 'Price of one, without VAT', kind: 'money', required: true }, PRIORITY,
  { name: 'description', label: 'Details', kind: 'textarea', wide: true },
];
const sectionsOf = (way: string): FormSection[] => [{ legend: 'What you need', fields: [...fieldsOf(way), FILES] }];
const valuesOf = (r: Purchase): Record<string, string> => ({
  type: REQUEST_TYPES.find(t => t.label === r.type)?.label || 'Other finance request', title: r.title, amount: String(r.amount), requiredDate: r.requiredDate, supplier: r.supplier, priority: r.priority, description: r.note,
  quantity: String(r.items[0]?.qty ?? 1), price: String(r.items[0]?.unitPrice ?? ''), items: JSON.stringify(r.items),
});

function QuoteTable({ row }: { row: Purchase }) {
  return (
    <table className="dk-tb">
      <thead><tr><th>Supplier</th><th className="n">Price with VAT</th><th className="n">More than the lowest</th><th className="n">Delivery</th><th>Warranty</th><th /></tr></thead>
      <tbody>{compareQuotes(row.quotes).map(q => (
        <tr key={q.id}><td><b>{q.vendor}</b></td><td className="n">{money(q.price)}</td><td className="n">{q.more ? money(q.more) : '—'}</td><td className="n">{q.deliveryDays ? plural(q.deliveryDays, 'day') : '—'}</td><td>{q.warranty || '—'}</td>
          <td><span className="dk-r">{q.selected ? <span className="pill ok">Chosen</span> : null}{q.cheapest ? <span className="pill in">Lowest price</span> : null}{q.quickest ? <span className="pill nu">Quickest</span> : null}{q.fileId ? <a href={fileHref(row, q.fileId === 'old' ? `quote-${q.id}` : q.fileId)}>File</a> : null}</span></td></tr>
      ))}</tbody>
    </table>
  );
}

/* ── The page ──────────────────────────────────────────────────────────── */

export default function Purchasing({ view }: { view: PurchasingView }) {
  const [data, setData] = useState<Data>(EMPTY), [loading, setLoading] = useState(true), [error, setError] = useState(''), [pick, setPick] = useState('');
  const load = useCallback(async () => {
    try { setData(await apiJson<Data>('/api/finance/purchasing')); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The purchases could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** The answer is "saved" only after the server said yes. */
  const save = async (path: string, body: Rec, message: string) => {
    const answer = await post(path, body, message);
    // A replay means the server already had it: a refusal still shows its own words.
    await load();
    return { error: answer.error, message: answer.message };
  };
  const act = (r: Purchase, action: string, values: Rec = {}, message = 'Saved') => save('/api/finance/purchasing', { action, key: r.key, version: r.version, ...values }, message);
  const add = (way: string) => (v: Record<string, string>) => save('/api/finance/purchasing', { ...v, action: 'create', way, files: pickedFiles(v.files) }, way === 'requisition' ? 'Requisition saved. Add the quotations next' : way === 'request' ? 'Sent to Finance' : 'Sent to the manager');

  const { rows, finance, today } = data;
  const quoteLabel = (q: Purchase['quotes'][number]) => `${q.vendor} · ${money(q.price)}`;
  const quoteField = (label: string) => (r: Purchase): FormField[] => [{ name: 'quote', label, kind: 'select', required: true, options: compareQuotes(r.quotes).map(quoteLabel) }];
  const quoteId = (r: Purchase, v?: Record<string, string>) => r.quotes.find(q => quoteLabel(q) === v?.quote)?.id;
  const can = (...names: string[]) => (r: Purchase) => names.some(name => r.can.includes(name));

  const actions: RowAction<Purchase>[] = [
    { label: 'Approve', tone: 'primary', show: r => can('approve')(r) && !(r.way === 'requisition' && r.quotes.length), run: r => act(r, 'approve', {}, 'Approved') },
    { label: 'Approve', tone: 'primary', show: r => can('approve')(r) && r.way === 'requisition' && r.quotes.length > 0, ask: { title: 'Approve the requisition', submit: 'Approve', fields: quoteField('Which quotation'), initial: r => { const chosen = r.quotes.find(q => q.selected); return { quote: chosen ? quoteLabel(chosen) : '' }; } }, run: (r, v) => act(r, 'approve', { quoteId: quoteId(r, v) }, 'Approved') },
    { label: 'Start the review', tone: 'primary', show: can('review'), run: r => act(r, 'review', {}, 'Review started') },
    { label: 'Send to the manager', tone: 'primary', show: can('forward'), ask: { title: 'Send to the manager', submit: 'Send', note: 'You checked it. Choose the budget that pays for it.', fields: [{ name: 'budget', label: 'Budget', kind: 'select', required: data.budgets.length > 0, wide: true, options: data.budgets.map(b => b.label) }] }, run: (r, v) => act(r, 'forward', { budgetId: data.budgets.find(b => b.label === v?.budget)?.id }, 'Sent to the manager') },
    { label: 'Send', tone: 'primary', show: r => can('send')(r) && r.way !== 'requisition', run: r => act(r, 'send', {}, 'Sent') },
    { label: 'Send to the manager', tone: 'primary', show: r => can('send')(r) && r.way === 'requisition' && !quotesMissing(r.quotes, r.reason), run: r => act(r, 'send', {}, 'Sent to the manager') },
    { label: 'Make the LPO', tone: 'primary', show: can('lpo'), ask: { title: 'Make the LPO', submit: 'Make the LPO', note: 'The ERP gives the next number. The supplier must be in Suppliers.', fields: [{ name: 'supplier', label: 'Supplier', kind: 'select', required: true, options: data.suppliers }, { name: 'deliveryDate', label: 'Delivery date', kind: 'date', required: true }, { name: 'paymentTerms', label: 'Payment terms' }], initial: r => ({ supplier: data.suppliers.find(s => s.toLowerCase() === r.supplier.toLowerCase()) || '', deliveryDate: r.requiredDate >= today ? r.requiredDate : '' }) }, run: (r, v) => act(r, 'lpo', v, 'LPO made') },
    { label: 'Goods arrived', tone: 'primary', show: can('receive'), ask: { title: 'Goods arrived', submit: 'Save', note: 'Write only what came now. The rest stays open until it comes.', fields: r => [{ name: 'quantity', label: `How many came, ${left(r)} still open`, kind: 'number', required: true }, { name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'note', label: 'Delivery note number' }, { name: 'last', label: 'Nothing more will come', kind: 'select', options: ['No', 'Yes'] }, ...(r.items.length < 2 ? [{ name: 'assets', label: 'Open a draft in the Asset register', kind: 'select' as const, options: ['No', 'Yes'] }] : []), { name: 'files', label: 'Delivery note', kind: 'file', wide: true }], initial: r => ({ quantity: String(left(r)), date: today, last: 'No', assets: 'No' }) }, run: (r, v) => act(r, 'receive', { ...v, files: pickedFiles(v?.files) }, 'Delivery saved') },
    { label: 'Upload the signed LPO', tone: 'secondary', show: can('sign'), ask: { title: 'Upload the signed LPO', submit: 'Upload', fields: [{ name: 'files', label: 'Signed LPO, up to 5 MB', kind: 'file', required: true, wide: true, maxMb: 5 }] }, run: async (r, v) => { const [file] = pickedFiles(v?.files); return file ? save('/api/finance/lpo/document', { lpoId: r.lpo!.id, file: { name: file.name, data: file.data, type: file.data.slice(5).split(';')[0] } }, 'Signed LPO saved') : { error: 'Choose the signed LPO first.' }; } },
    { label: 'Email the LPO', show: can('email'), ask: { title: 'Email the LPO to the supplier', submit: 'Send the email', note: 'The signed LPO goes to the email address in Suppliers. This cannot be taken back.', fields: [{ name: 'sure', label: 'Send it now', kind: 'select', required: true, options: ['Yes'] }] }, run: r => save('/api/finance/lpo/send', { lpoId: r.lpo!.id }, 'LPO sent to the supplier') },
    { label: 'Ordered without an LPO', show: can('order'), run: r => act(r, 'order', {}, 'Marked as ordered') },
    { label: 'Add a quotation', show: can('quote'), ask: { title: 'Add a quotation', submit: 'Add', fields: [{ name: 'vendor', label: 'Supplier', required: true }, { name: 'price', label: 'Full price with VAT', kind: 'money', required: true }, { name: 'deliveryDays', label: 'Delivery, in days', kind: 'number' }, { name: 'warranty', label: 'Warranty' }, { name: 'files', label: 'Quotation', kind: 'file', wide: true }] }, run: (r, v) => act(r, 'quote', { ...v, files: pickedFiles(v?.files) }, 'Quotation added') },
    { label: 'Choose a quotation', show: r => can('quote')(r) && r.quotes.length > 0, ask: { title: 'Choose a quotation', submit: 'Choose', fields: quoteField('Quotation') }, run: (r, v) => act(r, 'quote', { do: 'choose', quoteId: quoteId(r, v) }, 'Quotation chosen') },
    { label: 'Remove a quotation', show: r => can('quote')(r) && r.quotes.length > 0, ask: { title: 'Remove a quotation', submit: 'Remove', fields: quoteField('Quotation') }, run: (r, v) => act(r, 'quote', { do: 'remove', quoteId: quoteId(r, v) }, 'Quotation removed') },
    { label: 'Fewer than 3 quotations', show: r => can('quote')(r) && r.way === 'requisition' && r.quotes.length < 3, ask: { title: 'Why are there fewer than three', submit: 'Save', fields: [{ name: 'why', label: 'Reason', kind: 'textarea', required: true, wide: true }], initial: r => ({ why: r.reason }) }, run: (r, v) => act(r, 'quote', { do: 'why', ...v }, 'Reason saved') },
    { label: 'Ask Finance for quotations', show: can('quotes'), run: r => act(r, 'quotes', {}, 'Finance was told') },
    { label: 'Correct', show: can('edit'), ask: { title: 'Correct it', submit: 'Save', fields: r => fieldsOf(r.way), initial: valuesOf }, run: (r, v) => act(r, 'edit', v, 'Corrected. Press Send when it is ready') },
    { label: 'Assign', show: can('assign'), ask: { title: 'Who does it', submit: 'Assign', fields: [{ name: 'to', label: 'Person in Finance', kind: 'select', required: true, options: data.officers.map(o => o.name) }] }, run: (r, v) => act(r, 'assign', { to: data.officers.find(o => o.name === v?.to)?.username }, 'Assigned') },
    { label: 'Bill and payment', show: r => ['Arrived', 'Bill and payment'].includes(r.stage) && r.way !== 'order' && (finance || r.way === 'request'), run: r => navigateTo(r.way === 'purchase' ? '/finance/payables' : r.way === 'request' ? '/finance/requests?legacy=1' : `/finance/procurement?legacy=1&request=${encodeURIComponent(r.id)}`) },
    { label: 'Official letter', show: r => r.way === 'request' && r.status !== 'Draft' && (finance || r.can.includes('attach')), run: () => navigateTo('/finance/requests?legacy=1') },
    { label: 'Release', tone: 'primary', show: can('release'), run: r => act(r, 'release', {}, 'Released') },
    { label: 'Put on hold', show: can('hold'), ask: { title: 'Put on hold', submit: 'Put on hold', note: 'It stays where it is. Nobody can move it until it is released.', fields: [reason] }, run: (r, v) => act(r, 'hold', v, 'On hold') },
    { label: 'Return', show: can('return'), ask: { title: 'Return it', submit: 'Return', fields: [{ ...reason, label: 'What must be corrected' }] }, run: (r, v) => act(r, 'return', v, 'Returned') },
    { label: 'Reject', tone: 'danger', show: can('reject'), ask: { title: 'Reject it', submit: 'Reject', fields: [reason] }, run: (r, v) => act(r, 'reject', v, 'Rejected') },
    { label: 'Cancel', tone: 'danger', show: can('cancel'), ask: { title: 'Cancel this purchase', submit: 'Cancel the purchase', note: 'It cannot be opened again. An LPO made for it is cancelled too.', fields: r => [reason, ...(r.lpo?.sentAt ? [{ name: 'told', label: 'The supplier was told', kind: 'select' as const, required: true, options: ['Yes'] }] : [])] }, run: (r, v) => act(r, 'cancel', v, 'Cancelled') },
  ];

  /* Links of older pages name the LPO or the requisition in their own way. */
  const start = useMemo(() => {
    if (loading || typeof window === 'undefined') return undefined;
    const query = new URLSearchParams(window.location.search), id = query.get('request') || query.get('open'), queue = query.get('queue');
    const row = id ? rows.find(r => [r.key, r.id, r.number, r.lpo?.id, r.lpo?.number].includes(id)) : undefined;
    const tab = queue === 'pending' ? 'With the manager' : queue === 'approved' ? 'To order' : undefined;
    return row || tab ? { key: `${view}|${id || queue}`, id: row?.key, tab } : undefined;
  // Once for each opening of the page, when the rows are here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, view]);

  const col: Record<string, Column<Purchase>> = {
    number: { key: 'number', label: 'Number', kind: 'ref' }, title: { key: 'title', label: 'What is needed', clamp: true }, way: { key: 'way', label: 'Way', value: r => WAY_LABEL[r.way] }, dept: { key: 'dept', label: 'Department', value: r => r.dept || '—' },
    who: { key: 'requesterName', label: 'Asked by', kind: 'person', value: r => r.requesterName || '—' }, need: { key: 'requiredDate', label: 'Needed by', kind: 'date', value: r => r.requiredDate }, amount: { key: 'amount', label: 'Amount', kind: 'money' },
    assigned: { key: 'assignedToName', label: 'Assigned to', value: r => r.assignedToName || '—' }, supplier: { key: 'supplier', label: 'Supplier', value: r => r.supplier || '—' }, status: { key: 'status', label: 'Status', kind: 'status', value: face, tone: r => TONE[face(r)] },
    lpo: { key: 'lpo', label: 'LPO', kind: 'ref', value: r => r.lpo?.number || '—' }, delivery: { key: 'delivery', label: 'Delivery', kind: 'date', value: r => r.lpo?.deliveryDate || '' },
  };
  const count = (list: Purchase[]) => String(list.length);
  const at = (list: Purchase[], ...stages: Stage[]) => list.filter(r => !r.hold && stages.includes(r.stage));
  const line = (r: Purchase, more: Partial<Line> = {}): Line => ({ key: r.key, icon: 'receipt', title: r.title, text: [r.number, r.dept, r.supplier].filter(Boolean).join(' · '), pill: money(r.lpo?.total || r.amount), pillTone: 'nu', run: () => show(r, view), ...more });
  const quoted = rows.filter(r => r.quotes.length || r.can.includes('quote') || r.stage === 'Quotations'), orders = rows.filter(r => r.lpo), goods = rows.filter(r => ['Ordered', 'Arrived'].includes(r.stage) || r.receipts.length);
  const lateText = (r: Purchase) => plural(daysBetween(r.lpo?.deliveryDate || r.requiredDate, today), 'day') + ' late';

  type View = { list: Purchase[]; listTitle: string; listSub: string; empty: string; columns: Column<Purchase>[]; kpis: Kpi[]; tabs: Tab<Purchase>[]; panels: React.ReactNode };
  const requests = (): View => {
    const ours = rows.filter(r => r.way !== 'order'), wait = ours.filter(mine), split = ours.filter(r => r.split && open(r));
    const care: Line[] = [
      ...ours.filter(r => r.late).map(r => line(r, { icon: 'truck', tone: 'cr', pill: lateText(r), pillTone: 'cr' })),
      ...split.map(r => line(r, { icon: 'alert', tone: 'at', text: r.split, pill: 'May be split', pillTone: 'at' })),
      ...ours.filter(r => r.stage === 'Returned').map(r => line(r, { icon: 'edit', tone: 'cr', pill: 'Returned', pillTone: 'cr' })),
      ...ours.filter(r => r.hold && open(r)).map(r => line(r, { icon: 'lock', text: r.hold!.reason, pill: 'On hold' })),
    ];
    const board: [Stage, string][] = [['With Finance', 'Nothing to check'], ['Quotations', 'No prices to collect'], ['With the manager', 'Nothing to approve'], ['Ready to order', 'Nothing to order'], ['Ordered', 'Nothing on the way'], ['Arrived', 'Nothing arrived yet']];
    return {
      list: ours, listTitle: 'All requests', listSub: 'Finance requests, requisitions and department purchases together', empty: 'No requests yet',
      columns: [col.number, col.title, col.way, col.dept, col.who, col.need, col.amount, ...(finance ? [col.assigned] : []), col.status],
      kpis: [
        { label: 'Open', value: count(ours.filter(open)), note: total(ours.filter(open)), tone: 'at', icon: 'inbox', tab: 'Open' }, { label: 'For you', value: count(wait), note: wait.length ? 'Your step is next' : 'Nothing waits for you', tone: wait.length ? 'cr' : 'ok', icon: 'user', tab: 'For me' },
        { label: 'With the manager', value: count(at(ours, 'With the manager')), note: total(at(ours, 'With the manager')), tone: 'at', icon: 'check', tab: 'With the manager' }, { label: 'To order', value: count(at(ours, 'Ready to order')), note: total(at(ours, 'Ready to order')), tone: 'in', icon: 'tag', tab: 'To order' },
        { label: 'On hold', value: count(ours.filter(r => r.hold && open(r))), note: 'Stopped for now', tone: 'nu', icon: 'lock', tab: 'On hold' }, { label: 'Finished', value: count(at(ours, 'Finished')), note: 'Paid and closed', tone: 'ok', icon: 'checks', tab: 'Closed' },
      ],
      tabs: [{ label: 'Open', match: open }, { label: 'For me', match: r => !!mine(r) }, { label: 'With the manager', match: r => !r.hold && r.stage === 'With the manager' }, { label: 'To order', match: r => !r.hold && r.stage === 'Ready to order' }, { label: 'On hold', match: r => !!r.hold && open(r) }, { label: 'Closed', match: r => !open(r) }],
      panels: (
        <div className="dk-g">
          <Card icon="kanban" span="s12" title="Where everything is" sub="All three ways of buying on one board"><Board max={2} columns={board.map(([stage, empty]) => ({ label: stage, tone: TONE[stage], empty, cards: at(ours, stage).map(r => ({ key: r.key, code: r.number, title: r.title, text: [r.dept, r.assignedToName].filter(Boolean).join(' · '), pill: money(r.amount), tone: r.late ? 'cr' : TONE[stage], run: () => show(r) })) }))} /></Card>
          <Card icon="user" span="s6" title="Waiting for you" sub="Your step is next">{wait.length ? <Lines items={wait.slice(0, 5).map(r => line(r, { text: `${NEXT[mine(r)!]} · ${r.number}` }))} /> : <Nothing icon="check" title="Nothing waits for you" text="When a purchase needs your step, it comes here and you get a notice." />}</Card>
          <Card icon="alert" span="s6" title="Look at these" sub="Late, returned, on hold or perhaps split">{care.length ? <Lines items={care.slice(0, 5)} /> : <Nothing icon="check" title="Nothing needs care" text={finance && !data.limit ? 'To be warned when one purchase is split into small ones, save the manager limit in Finance settings.' : 'Late, returned and stopped purchases come here.'} />}</Card>
        </div>
      ),
    };
  };
  const quotations = (): View => {
    const low = (r: Purchase) => Math.min(...r.quotes.map(q => q.price)), chosen = (r: Purchase) => r.quotes.find(q => q.selected);
    const collecting = quoted.filter(r => ['New', 'Quotations'].includes(r.stage) && r.way === 'requisition'), some = quoted.filter(r => r.quotes.length), ready = collecting.filter(r => !quotesMissing(r.quotes, r.reason));
    const dearer = some.filter(r => chosen(r) && chosen(r)!.price > low(r)), saved = some.filter(chosen).reduce((sum, r) => sum + Math.max(...r.quotes.map(q => q.price)) - chosen(r)!.price, 0);
    const shown = some.find(r => r.key === pick) || some.find(open) || some[0];
    return {
      list: quoted, listTitle: 'Quotations', listSub: 'Prices of the suppliers for each purchase', empty: 'No quotations yet',
      columns: [col.number, col.title, col.dept, { key: 'n', label: 'Quotations', kind: 'num', value: r => String(r.quotes.length) }, { key: 'low', label: 'Lowest', kind: 'money', value: r => (r.quotes.length ? String(low(r)) : '') }, { key: 'chosen', label: 'Chosen', value: r => chosen(r)?.vendor || '—' }, col.status],
      kpis: [
        { label: 'With quotations', value: count(some), note: plural(some.reduce((n, r) => n + r.quotes.length, 0), 'price'), tone: 'in', icon: 'tag' }, { label: 'Collecting', value: count(collecting), note: 'Requisitions before the manager', tone: 'at', icon: 'inbox', tab: 'Collecting' },
        { label: 'Not enough', value: count(collecting.filter(r => r.quotes.length < 3 && !r.reason)), note: 'Fewer than 3, no reason', tone: 'cr', icon: 'alert', tab: 'Not enough' }, { label: 'Ready to send', value: count(ready), note: 'One is chosen', tone: 'ok', icon: 'check' },
        { label: 'Not the lowest', value: count(dearer), note: 'A higher price was chosen', tone: dearer.length ? 'at' : 'ok', icon: 'chart', tab: 'Not the lowest' }, { label: 'Below the highest', value: money(saved), note: 'Chosen against the highest price', tone: 'ok', icon: 'coins' },
      ],
      tabs: [{ label: 'Collecting', match: r => collecting.includes(r) }, { label: 'Not enough', match: r => collecting.includes(r) && r.quotes.length < 3 && !r.reason }, { label: 'Not the lowest', match: r => dearer.includes(r) }],
      panels: (
        <div className="dk-g">
          <Card icon="bars" span="s8" title={shown ? shown.title : 'Compare the prices'} sub={shown ? `${shown.number} · ${shown.dept}` : 'Lowest price first'} side={some.length > 1 ? <select className="dk-in" style={{ width: 220 }} aria-label="Which purchase" value={shown?.key} onChange={e => setPick(e.target.value)}>{some.map(r => <option key={r.key} value={r.key}>{r.number} · {r.title}</option>)}</select> : undefined}>
            {shown ? <><QuoteTable row={shown} />{shown.reason ? <p>Why fewer than three: {shown.reason}</p> : null}</> : <Nothing icon="tag" title="No quotations yet" text="Open a requisition and press Add a quotation. The prices are compared here." />}
          </Card>
          <Card icon="inbox" span="s4" title="Prices to collect" sub="Three, or a written reason">{collecting.length ? <Lines items={collecting.slice(0, 5).map(r => line(r, { text: r.number, pill: `${r.quotes.length} of 3`, pillTone: quotesMissing(r.quotes, r.reason) ? 'at' : 'ok' }))} /> : <Nothing icon="check" title="Nothing to collect" text="A new requisition comes here until its quotations are ready." />}</Card>
        </div>
      ),
    };
  };
  const lpos = (): View => {
    const ready = rows.filter(r => !r.hold && r.stage === 'Ready to order'), live = orders.filter(r => r.stage !== 'Cancelled'), unsigned = live.filter(r => open(r) && !r.lpo!.signed), unsent = live.filter(r => open(r) && r.lpo!.signed && !r.lpo!.sentAt), month = live.filter(r => r.lpo!.date.startsWith(today.slice(0, 7)));
    return {
      list: orders, listTitle: 'All LPOs', listSub: 'Made, signed, sent', empty: 'No LPOs yet',
      columns: [col.lpo, col.supplier, col.title, col.dept, { key: 'made', label: 'Date', kind: 'date', value: r => r.lpo!.date }, { key: 'total', label: 'Amount', kind: 'money', value: r => String(r.lpo!.total) }, { key: 'signed', label: 'Signed', value: r => (r.lpo!.signed ? 'Yes' : 'No') }, { key: 'sent', label: 'Sent', value: r => (r.lpo!.sentAt ? dayText(r.lpo!.sentAt) : 'No') }, col.status],
      kpis: [
        { label: 'LPOs', value: count(live), note: total(live), tone: 'in', icon: 'file' }, { label: 'This month', value: count(month), note: total(month), tone: 'in', icon: 'cal' }, { label: 'To make', value: count(ready), note: total(ready), tone: ready.length ? 'at' : 'ok', icon: 'tag' },
        { label: 'Not signed', value: count(unsigned), note: 'Upload the signed one', tone: unsigned.length ? 'cr' : 'ok', icon: 'edit', tab: 'Not signed' }, { label: 'Not sent', value: count(unsent), note: 'Signed, not emailed', tone: unsent.length ? 'at' : 'ok', icon: 'mail', tab: 'Not sent' }, { label: 'Cancelled', value: count(orders.filter(r => r.stage === 'Cancelled')), note: 'The number is not used again', tone: 'nu', icon: 'x', tab: 'Cancelled' },
      ],
      tabs: [{ label: 'Not signed', match: r => unsigned.includes(r) }, { label: 'Not sent', match: r => unsent.includes(r) }, { label: 'On the way', match: r => r.stage === 'Ordered' }, { label: 'Cancelled', match: r => r.stage === 'Cancelled' }],
      panels: (
        <div className="dk-g">
          <Card icon="tag" span="s6" title="Ready for an LPO" sub="Approved. Finance makes the LPO">{ready.length ? <Lines items={ready.slice(0, 5).map(r => line(r, { run: () => show(r) }))} /> : <Nothing icon="check" title="Nothing to order" text="An approved purchase comes here for its LPO." />}</Card>
          <Card icon="edit" span="s6" title="To sign and send" sub="Upload the signed LPO, then email it">{unsigned.length + unsent.length ? <Lines items={[...unsigned.map(r => line(r, { text: `${r.lpo!.number} · ${r.supplier}`, pill: 'Not signed', pillTone: 'cr' })), ...unsent.map(r => line(r, { text: `${r.lpo!.number} · ${r.supplier}`, pill: 'Not sent', pillTone: 'at' }))].slice(0, 5)} /> : <Nothing icon="check" title="All are signed and sent" text="A new LPO comes here until the supplier has it." />}</Card>
        </div>
      ),
    };
  };
  const received = (): View => {
    const way = goods.filter(r => r.stage === 'Ordered'), late = way.filter(r => r.late), part = way.filter(isPart), week = way.filter(r => { const d = r.lpo?.deliveryDate || ''; return d >= today && daysBetween(today, d) <= 7; }), done = goods.filter(r => r.stage !== 'Ordered'), short = done.filter(r => r.receipts.length && r.arrived < r.ordered);
    return {
      list: goods, listTitle: 'Goods', listSub: 'What was ordered and what came', empty: 'Nothing was ordered yet',
      columns: [col.number, col.title, col.supplier, { key: 'ordered', label: 'Ordered', kind: 'num' }, { key: 'arrived', label: 'Arrived', kind: 'num' }, { key: 'left', label: 'Still open', kind: 'num', value: r => String(r.stage === 'Ordered' ? left(r) : 0) }, col.delivery, { key: 'last', label: 'Last delivery', kind: 'date', value: r => r.receipts.at(-1)?.date || '' }, col.status],
      kpis: [
        { label: 'On the way', value: count(way), note: total(way), tone: 'in', icon: 'truck', tab: 'On the way' }, { label: 'Late', value: count(late), note: 'Past the delivery date', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Late' }, { label: 'This week', value: count(week), note: 'Expected in 7 days', tone: 'at', icon: 'clock' },
        { label: 'Part came', value: count(part), note: 'The rest is open', tone: part.length ? 'at' : 'ok', icon: 'layers', tab: 'Part came' }, { label: 'Arrived', value: count(done), note: 'All that will come', tone: 'ok', icon: 'check', tab: 'Arrived' }, { label: 'Short', value: count(short), note: 'Closed with less', tone: short.length ? 'at' : 'ok', icon: 'chart', tab: 'Short' },
      ],
      tabs: [{ label: 'On the way', match: r => way.includes(r) }, { label: 'Late', match: r => late.includes(r) }, { label: 'Part came', match: r => part.includes(r) }, { label: 'Arrived', match: r => done.includes(r) }, { label: 'Short', match: r => short.includes(r) }],
      panels: (
        <div className="dk-g">
          <Card icon="alert" span="s6" title="Late now" sub="Call the supplier">{late.length ? <Lines items={late.slice(0, 5).map(r => line(r, { icon: 'truck', tone: 'cr', pill: lateText(r), pillTone: 'cr' }))} /> : <Nothing icon="check" title="Nothing is late" text="An order past its delivery date comes here." />}</Card>
          <Card icon="layers" span="s6" title="Part deliveries" sub="Some came, the rest is open">{part.length ? <Lines items={part.slice(0, 5).map(r => line(r, { icon: 'layers', pill: `${r.arrived} of ${r.ordered}`, pillTone: 'at' }))} /> : <Nothing icon="truck" title="No part deliveries" text="Save each delivery with its note. The ERP counts what is still open." />}</Card>
        </div>
      ),
    };
  };
  const now = { finreq: requests, quotations, lpos, 'goods-received': received }[view]();

  const tabs: DeskTab[] = [
    { id: 'finreq', label: 'Requests', icon: 'inbox', href: ADDRESS.finreq, count: rows.filter(r => r.way !== 'order' && open(r)).length }, { id: 'quotations', label: 'Quotations', icon: 'tag', href: ADDRESS.quotations, count: quoted.filter(r => ['New', 'Quotations'].includes(r.stage) && r.way === 'requisition').length },
    { id: 'lpos', label: 'LPO', icon: 'file', href: ADDRESS.lpos, count: orders.filter(r => open(r) && (!r.lpo!.signed || !r.lpo!.sentAt)).length }, { id: 'goods-received', label: 'Goods received', icon: 'truck', href: ADDRESS['goods-received'], count: goods.filter(r => r.stage === 'Ordered').length },
  ];
  const label = tabs.find(t => t.id === view)!.label;
  const config: PageConfig<Purchase> = {
    title: label, purpose: 'Finance · asked, quoted, ordered, arrived', crumb: label, home: { label: 'Finance', href: '/finance' }, icon: 'receipt', idOf: r => r.key, detailRef: r => (view === 'lpos' ? r.lpo?.number || r.number : r.number), detailTitle: r => r.title, statusOf: face, statusTone: TONE,
    listTitle: now.listTitle, listSub: now.listSub, emptyText: now.empty, columns: now.columns, kpis: () => now.kpis, tabs: now.tabs, dateOf: r => (view === 'lpos' ? r.lpo?.date : r.date), start,
    searchText: r => [r.number, r.id, r.title, r.note, r.dept, r.requesterName, r.supplier, r.lpo?.number, r.assignedToName, r.type, face(r), ...r.items.map(i => i.name)].join(' '),
    filters: [{ key: 'way', label: 'Way', value: r => WAY_LABEL[r.way] }, { key: 'dept', label: 'Department', value: r => r.dept || 'No department' }, { key: 'type', label: 'Type', value: r => r.type }, ...(finance ? [{ key: 'to', label: 'Assigned to', value: (r: Purchase) => r.assignedToName || 'Nobody' }] : [])],
    flow: r => flowOf(r.way, REQUEST_TYPES.find(t => t.label === r.type)?.id), flowStage: r => (r.stage === 'Returned' ? 'With Finance' : r.stage),
    detailTop: r => <>
      {r.hold ? <p className="dk-tip" role="status"><b>On hold.</b> {r.hold.reason} · {stampText(r.hold.at)}</p> : null}
      {r.split ? <p className="dk-tip" role="status"><b>This may be one purchase in parts.</b> {r.split}</p> : null}
      {r.items.length > 1 ? <table className="dk-tb"><thead><tr><th>Item</th><th className="n">How many</th><th className="n">Price of one</th><th className="n">Total</th></tr></thead><tbody>{r.items.map((i, n) => <tr key={n}><td>{i.name}</td><td className="n">{i.qty}</td><td className="n">{money(i.unitPrice)}</td><td className="n">{money(i.qty * i.unitPrice)}</td></tr>)}</tbody></table> : null}
      {r.quotes.length ? <QuoteTable row={r} /> : null}
    </>,
    more: r => ([
      ['Way', `${WAY_LABEL[r.way]}, ${r.type}`], ['Asked by', [r.requesterName, r.dept].filter(Boolean).join(' · ')], ['Asked on', r.date ? dayText(r.date) : ''], ['Assigned to', r.assignedToName], ['Details', r.note], ['Budget', r.budget], ['Supplier', r.supplier],
      ['LPO', r.lpo ? `${r.lpo.number} · ${money(r.lpo.total)}` : ''], ['Signed', r.lpo ? (r.lpo.signed ? 'Yes' : 'Not yet') : ''], ['Sent', r.lpo?.sentAt ? `${dayText(r.lpo.sentAt)} · ${r.lpo.sentTo}` : ''], ['Delivery date', r.lpo?.deliveryDate ? dayText(r.lpo.deliveryDate) : ''],
      ['Arrived', r.arrived || r.stage === 'Ordered' ? `${r.arrived} of ${r.ordered}` : ''], ...r.receipts.map((d, i): [string, string] => [`Delivery ${i + 1}`, `${d.quantity} on ${dayText(d.date)}${d.note ? `, note ${d.note}` : ''} · ${d.by}`]), ['Why fewer than 3 quotations', r.reason],
    ] as [string, string][]).filter(([, value]) => value),
    history: r => r.history, documents: r => r.papers.map(p => ({ name: p.name, meta: p.meta, href: fileHref(r, p.doc) })), comments: r => r.comments.map(c => ({ ...c, when: stampText(c.when) })),
    onComment: (r, text) => act(r, 'comment', { text }), onAttach: (r, files) => act(r, 'attach', { files: pickedFiles(files) }, 'File added'), onRefresh: load, actions,
    createLabel: 'New request', createPreset: { type: 'Purchase', priority: 'Medium' }, onCreate: () => {}, form: { title: 'New request', sections: sectionsOf('request'), submit: 'Send to Finance', flowNote: 'Finance checks it, then the manager approves it', onSubmit: add('request') },
    extraButtons: [
      { label: 'New requisition', icon: 'list', preset: { priority: 'Medium' }, form: { title: 'New requisition', sections: sectionsOf('requisition'), submit: 'Save', flowNote: 'Next: three quotations, then the manager', onSubmit: add('requisition') } },
      { label: 'Department purchase', icon: 'brief', preset: { priority: 'Medium', quantity: '1' }, form: { title: 'Department purchase', sections: sectionsOf('purchase'), submit: 'Send to the manager', flowNote: 'The manager approves it from the department budget', onSubmit: add('purchase') } },
    ],
  };
  return (
    <DeskProvider value={{ title: 'Purchasing', purpose: 'Finance · asked, quoted, ordered, arrived', icon: 'receipt', tabs, active: view, panels: now.panels }}>
      <ProtoV2 label={`Purchasing, ${label}`}><PageV2 key={view} config={config} rows={now.list} loading={loading} error={error || undefined} /></ProtoV2>
    </DeskProvider>
  );
}
