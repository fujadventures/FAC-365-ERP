'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { itemStage, KINDS, lineOf, num, shiftDays, visitorsBetween, WAITING, workOpen, type Rec } from '@/lib/destination-rules';
import { percent, text } from '../marketing/useMarketing';
import { dayText, iso, money, sum, type Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Facilities & Stock (11-Destinations--facilities.html). */

const TONE: Record<string, Tone> = { Working: 'ok', 'In stock': 'ok', 'Needs repair': 'at', 'Out of order': 'cr', 'Low stock': 'at', 'Out of stock': 'cr' };

export default function FacilitiesV2() {
  const page = useDestination();
  const { data, today, save, sites, supervisor } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const isStock = (i: Rec) => i.type === 'Stock';
    const ordersOf = (i: Rec) => data.orders.filter(o => o.itemId === i.id);
    const coming = (i: Rec) => ordersOf(i).filter(o => o.status === 'Ordered');
    const waiting = (i: Rec) => ordersOf(i).filter(o => o.status === WAITING);
    const job = (i: Rec) => data.works.find(w => w.facilityId === i.id && workOpen(w));
    const level = (i: Rec) => isStock(i) ? (num(i.reorder) ? `${num(i.quantity).toLocaleString('en-US')}, reorder at ${num(i.reorder).toLocaleString('en-US')}` : 'No reorder level') : text(i.condition) || 'Good';
    const next = (i: Rec) => {
      if (isStock(i)) return coming(i).length ? `Order on the way: ${sum(coming(i), o => num(o.quantity))}` : waiting(i).length ? 'Order waiting for approval' : itemStage(i) === 'In stock' ? 'OK' : 'Reorder now';
      const work = job(i);
      return work ? `${text(work.workOrderNo)} · ${text(work.status)}` : text(i.problem) || (iso(i.nextService) ? `Check ${dayText(i.nextService)}` : '—');
    };
    const name = (i: Rec) => `${text(i.facilityNo || i.id)} · ${text(i.name)}, ${page.siteName(i)}`;
    const stock = data.items.filter(isStock);
    const act = (action: string, message: string) => (i: Rec, v?: Values) => save('facilities', { action, id: i.id, ...v }, message);
    const fields: FormField[] = [{ name: 'name', label: 'Item', required: true }, { name: 'kind', label: 'Kind', kind: 'select', options: KINDS, required: true }, { name: 'quantity', label: 'Quantity', kind: 'number', required: true }, { name: 'reorder', label: 'Reorder level (stock)', kind: 'number' }, { name: 'nextCheck', label: 'Next check (facility)', kind: 'date' }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }];
    const order: FormField[] = [{ name: 'quantity', label: 'Quantity', kind: 'number', required: true }, { name: 'cost', label: 'Total cost (AED), empty when it comes from a store', kind: 'money' }, { name: 'supplier', label: 'Supplier', kind: 'select', options: data.suppliers.map(s => text(s.name)) }, { name: 'needBy', label: 'Needed by', kind: 'date' }, { name: 'note', label: 'Note', kind: 'textarea', wide: true }];
    const left = (destId: unknown) => Math.max(0, lineOf(data.lines, 'Visitor supplies', destId)?.free ?? 0);
    const pickOrder = (list: Rec[]): FormField => ({ name: 'order', label: 'Order', kind: 'select', options: list.map(o => `${text(o.id)} · ${num(o.quantity)}`), required: true });
    const orderId = (v?: Values) => (v?.order || '').split(' · ')[0];
    return {
      title: 'Facilities & Stock', purpose: 'Destinations · toilets, shades, signs and supplies at each site', crumb: 'Facilities & Stock', home: HOME, icon: 'layers', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailRef: i => text(i.facilityNo || i.id), detailTitle: i => text(i.name), statusOf: itemStage, statusTone: TONE, dateOf: () => undefined,
      searchText: i => [i.name, i.facilityNo, i.type, i.destName, i.description, i.problem].map(text).join(' '), listTitle: 'Facilities and supplies', emptyText: 'No item yet. Start with Add item.',
      columns: [
        { key: 'name', label: 'Item' }, { key: 'type', label: 'Kind' }, { key: 'site', label: 'Site', value: page.siteName }, { key: 'quantity', label: 'Quantity', kind: 'num', value: i => num(i.quantity).toLocaleString('en-US') }, { key: 'level', label: 'Condition or level', value: level },
        { key: 'next', label: 'Next check or reorder', value: next }, { key: 'status', label: 'Status', kind: 'status', value: itemStage },
      ],
      kpis: list => {
        const fixed = list.filter(i => !isStock(i));
        const ok = fixed.filter(i => itemStage(i) === 'Working').length;
        const broken = fixed.filter(i => itemStage(i) === 'Out of order');
        const low = list.filter(i => ['Low stock', 'Out of stock'].includes(itemStage(i)));
        const onWay = data.orders.filter(o => o.status === 'Ordered');
        const from = shiftDays(today, -29);
        const litres = sum(data.water.filter(w => text(w.date) >= from), w => num(w.litres));
        const people = visitorsBetween(data.counts, from, today);
        const bad = data.ratings.filter(r => r.topic === 'Facilities' && num(r.rating) <= 2 && text(r.date) >= from);
        return [
          { label: 'Facilities working', value: percent(ok, fixed.length), note: fixed.length ? `${ok} of ${fixed.length}` : 'None on the list yet', tone: !fixed.length ? 'nu' : ok === fixed.length ? 'ok' : 'at', icon: 'check', tab: 'Working' },
          { label: 'Out of order', value: String(broken.length), note: broken[0] ? `${text(broken[0].name)}, ${page.siteName(broken[0])}` : 'None', tone: broken.length ? 'cr' : 'ok', icon: 'alert', tab: 'Out of order' },
          { label: 'Low or out of stock', value: String(low.length), note: low.slice(0, 2).map(i => text(i.name)).join(', ') || 'All supplies are fine', tone: low.length ? 'at' : 'ok', icon: 'layers', tab: 'Low stock' },
          { label: 'Orders on the way', value: String(onWay.length), note: onWay[0]?.needBy ? `Next needed ${dayText(onWay.map(o => iso(o.needBy)).filter(Boolean).sort()[0], false)}` : onWay.length ? 'No date given' : 'None', tone: onWay.length ? 'in' : 'nu', icon: 'truck' },
          { label: 'Water used per visitor', value: people && litres ? `${(litres / people).toFixed(1)} L` : '—', note: people && litres ? 'Last 30 days' : 'Needs water use and gate counts', tone: people && litres ? 'in' : 'nu', icon: 'chart' },
          { label: 'Visitor complaints', value: String(bad.length), note: 'About facilities, 30 days', tone: bad.length ? 'at' : 'ok', icon: 'msg' },
        ];
      },
      tabs: ['Working', 'Needs repair', 'Out of order', 'Low stock', 'Out of stock'].map(label => ({ label, match: (i: Rec) => itemStage(i) === label || (label === 'Working' && itemStage(i) === 'In stock') })),
      filters: [{ key: 'kind', label: 'Kind', value: i => text(i.type) }, { key: 'site', label: 'Site', value: page.siteName }],
      flow: ['Working', 'Needs repair', 'Repaired'], flowStage: i => isStock(i) ? '' : itemStage(i) === 'Working' ? 'Working' : 'Needs repair',
      extraButtons: [
        { label: 'Record water use', icon: 'edit', form: { title: 'Record water use', submit: 'Save', sections: [{ legend: 'Water', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, { name: 'litres', label: 'Litres since the last reading', kind: 'number', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }] }], onSubmit: v => save('sites', { action: 'water', id: sites.id(v.site), litres: v.litres, date: v.date }, 'Water use saved') } },
        { label: 'Order supplies', icon: 'cart', ...(stock.length ? {} : { disabledReason: 'Add a stock item first.' }), form: {
          title: 'Order supplies', submit: 'Send for approval', sections: [{ legend: 'Order', fields: [{ name: 'item', label: 'Item', kind: 'select', options: stock.map(name), required: true, wide: true }, ...order] }],
          hint: v => { const item = stock.find(i => name(i) === v.item); return item ? <p className="fnote">{num(item.quantity)} in stock. Visitor supplies has {money(left(item.destId))} left.</p> : null; },
          onSubmit: v => save('facilities', { ...v, action: 'order', itemId: stock.find(i => name(i) === v.item)?.id }),
        } },
      ],
      createLabel: 'Add item', onCreate: () => undefined,
      form: { title: 'Add item', submit: 'Add item', flowNote: 'Working → Needs repair → Repaired', sections: [{ legend: 'Item', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, ...fields] }], onSubmit: v => save('facilities', { ...v, action: 'create', destId: sites.id(v.site) }, 'Item added') },
      edit: { title: 'Edit item', submit: 'Save changes', sections: [{ legend: 'Item', fields }], values: i => ({ name: text(i.name), kind: text(i.type), quantity: text(num(i.quantity)), reorder: num(i.reorder) ? text(i.reorder) : '', nextCheck: iso(i.nextService), notes: text(i.description) }), onSave: (i, v) => save('facilities', { action: 'update', id: i.id, ...v }, 'Item saved') },
      canEdit: i => page.mayChange(i), canDelete: i => supervisor ? !(coming(i).length || waiting(i).length || job(i)) || 'This item has an open order or job.' : false, onDelete: i => save('facilities', { action: 'delete', id: i.id }, 'Item deleted'),
      actions: [
        { label: 'Report problem', tone: 'danger', show: i => !isStock(i), ask: { title: 'Report problem', submit: 'Report problem', initial: () => ({ askWork: 'Yes' }), fields: i => [{ name: 'state', label: 'State', kind: 'select', options: ['Needs repair', 'Out of order'], required: true }, { name: 'problem', label: 'Problem', kind: 'textarea', required: true }, ...(job(i) ? [] : [{ name: 'askWork', label: 'Ask Maintenance to repair it', kind: 'select' as const, options: ['Yes', 'No'] }]), { name: 'files', label: 'Photos', kind: 'file' }] }, run: act('problem', 'Problem reported') },
        { label: 'Mark repaired', tone: 'primary', show: i => !isStock(i) && itemStage(i) !== 'Working', ask: { title: 'Mark repaired', submit: 'Mark repaired', fields: [{ name: 'nextCheck', label: 'Next check', kind: 'date' }] }, run: act('repaired', 'Working again') },
        { label: 'Order more', tone: 'primary', show: i => isStock(i) && !waiting(i).length, ask: { title: 'Order more', submit: 'Send for approval', fields: order }, run: (i, v) => save('facilities', { ...v, action: 'order', itemId: i.id }) },
        { label: 'Receive order', tone: 'primary', show: i => coming(i).length > 0, ask: { title: 'Receive order', submit: 'Add to stock', initial: i => ({ order: coming(i).length === 1 ? `${text(coming(i)[0].id)} · ${num(coming(i)[0].quantity)}` : '', quantity: coming(i).length === 1 ? text(coming(i)[0].quantity) : '' }), fields: i => [pickOrder(coming(i)), { name: 'quantity', label: 'Quantity received', kind: 'number', required: true }] }, run: (_, v) => save('facilities', { action: 'receive', id: orderId(v), quantity: v?.quantity }, 'Added to stock') },
        { label: 'Cancel order', show: i => waiting(i).some(o => page.mayChange(o)), ask: { title: 'Cancel order', submit: 'Cancel order', fields: i => [pickOrder(waiting(i))] }, run: (_, v) => save('facilities', { action: 'order-cancel', id: orderId(v) }, 'Order cancelled') },
        { label: 'Count stock', show: isStock, ask: { title: 'Count stock', submit: 'Save count', initial: i => ({ quantity: text(num(i.quantity)) }), fields: [{ name: 'quantity', label: 'In stock now', kind: 'number', required: true }] }, run: act('stock', 'Stock saved') },
      ],
      ...page.extras(),
      more: i => [
        ['Notes', text(i.description) || '—'], ...(isStock(i) ? [] : [['Problem', text(i.problem) || 'None'], ['Next check', iso(i.nextService) ? dayText(i.nextService) : 'No date']] as [string, string][]),
        ...ordersOf(i).slice(-4).reverse().map((o): [string, string] => [`Order ${text(o.id)}`, [`${num(o.quantity)}`, num(o.cost) ? money(num(o.cost)) : '', text(o.supplier), text(o.status), text(o.finance)].filter(Boolean).join(' · ')]),
      ],
    };
  }, [page, data, today, save, sites, supervisor]);

  return <ProtoV2 label="Facilities and stock"><PageV2 config={config} rows={data.items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
