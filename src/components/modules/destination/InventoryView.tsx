'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, uid, nextRef, pct,
} from './shared';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import type { InventoryUsage, FieldDef } from './shared';

type Tab = 'stock' | 'usage' | 'reorder';

/**
 * Inventory & spare parts.
 * Stock is the existing ERP asset/inventory register — nothing is duplicated.
 * Reservations, issues and returns are tracked in destination inventory_usage
 * with a status, and every movement updates the shared stock quantity and the
 * ERP inventory transaction log.
 */
export default function InventoryView() {
  const ctx = useDestination();
  const erp = useERP();
  const d = ctx.datasets;
  const [tab, setTab] = useState<Tab>('usage');
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState<null | 'reserve' | 'issue'>(null);
  const [returnRow, setReturnRow] = useState<InventoryUsage | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const stock = useMemo(() => (erp.assets || []).filter(a =>
    (!q || `${a.name} ${a.cat || ''} ${a.assetTag || ''} ${a.location || ''}`.toLowerCase().includes(q.toLowerCase()))
  ).sort((a, b) => String(a.name).localeCompare(String(b.name))), [erp.assets, q]);

  const usage = useMemo(() => d.inventoryUsage.rows.filter(u =>
    (!q || `${u.usageNo} ${u.itemName} ${u.destName} ${u.workOrderNo} ${u.category}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || u.destId === destFilter) && (!status || (u.status || 'Issued') === status)
  ).sort((a, b) => String(b.issuedDate || b.createdDate).localeCompare(String(a.issuedDate || a.createdDate))), [d.inventoryUsage.rows, q, destFilter, status]);
  const paged = usage.slice(skip, skip + size);

  const reorder = stock.filter(a => Number(a.qty || 0) <= Number(a.minStock || 0));
  const reserved = usage.filter(u => (u.status || 'Issued') === 'Reserved');
  const issued = usage.filter(u => (u.status || 'Issued') === 'Issued');
  const returned = usage.filter(u => u.status === 'Returned');
  const totalIssuedValue = issued.reduce((s, u) => s + toNum(u.totalCost), 0);

  const workOrderOptions = useMemo(() => d.workOrders.rows.filter(w => !Number(w.softDeleted || 0)).map(w => ({
    value: w.id, label: `${w.workOrderNo} — ${w.destName} · ${w.status}`,
  })), [d.workOrders.rows]);

  const itemOptions = useMemo(() => stock.map(a => ({
    value: a.id, label: `${a.name} — ${Number(a.qty || 0)} ${a.unit || 'units'} in stock`,
  })), [stock]);

  const fields: FieldDef[] = [
    { key: 'itemId', label: 'Item from stock register', type: 'select', optionPairs: itemOptions, required: true },
    { key: 'quantity', label: 'Quantity', type: 'number', required: true },
    { key: 'workOrderId', label: 'Work order', type: 'select', optionPairs: workOrderOptions },
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'unitCost', label: 'Unit cost', type: 'money' },
    { key: 'storageLocation', label: 'Storage location' },
    { key: 'issuedDate', label: 'Reservation / issue date', type: 'date', required: true },
  ];

  const pushTransaction = (assetId: string, type: string, qty: number, workOrderId: string, notes: string) => {
    erp.addTransaction?.({
      assetId, type: type as never, qty, fromLoc: '', toLoc: '', byPerson: ctx.currentUser?.name || '',
      date: today(), notes, workOrderId, referenceType: 'Destination', referenceId: workOrderId,
    } as never);
    apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({
        table: 'inventory_transactions',
        data: { id: `TXN-${uid()}`, assetId, type, qty, fromLoc: '', toLoc: '', byPerson: ctx.currentUser?.name || '', date: today(), notes, workOrderId, referenceType: 'Destination', referenceId: workOrderId },
      }),
    }).catch(() => { /* stock movement still recorded locally */ });
  };

  const adjustStock = (assetId: string, delta: number) => {
    const asset = (erp.assets || []).find(a => a.id === assetId);
    if (!asset) return;
    const nextQty = Math.max(0, Number(asset.qty || 0) + delta);
    erp.updateAsset?.(assetId, { qty: nextQty } as never);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'assets', data: { ...asset, qty: nextQty } }) })
      .catch(() => { /* next ERP sync retries */ });
  };

  const save = (data: Record<string, unknown>) => {
    if (!form) return;
    const asset = stock.find(a => a.id === data.itemId);
    if (!asset) { ctx.toast('Select an item from the stock register.'); return; }
    const qty = toNum(data.quantity);
    if (qty <= 0) { ctx.toast('Quantity must be greater than zero.'); return; }
    const available = Number(asset.qty || 0);
    if (form === 'issue' && qty > available) { ctx.toast(`Only ${available} ${asset.unit || 'units'} available in stock.`); return; }
    const dest = dests.find(x => x.id === data.destId);
    const wo = d.workOrders.rows.find(w => w.id === data.workOrderId);
    const unitCost = toNum(data.unitCost) || (Number(asset.purchaseCost || 0) / Math.max(1, Number(asset.qty || 1))) || (Number(asset.value || 0) / Math.max(1, Number(asset.qty || 1)));
    const row: InventoryUsage = {
      id: `IU-${uid()}`, usageNo: nextRef(d.inventoryUsage.rows, 'usageNo', 'IU-'),
      destId: String(data.destId || ''), destName: dest?.name || '', workOrderId: String(data.workOrderId || ''),
      workOrderNo: wo?.workOrderNo || '', itemId: asset.id, itemName: asset.name,
      category: String(asset.cat || ''), unitOfMeasure: String(asset.unit || 'Unit'),
      quantity: qty, unitCost, totalCost: Math.round(qty * unitCost * 100) / 100,
      storageLocation: String(data.storageLocation || asset.location || ''), issuedBy: ctx.currentUser?.name || '',
      issuedDate: String(data.issuedDate || today()), status: form === 'reserve' ? 'Reserved' : 'Issued',
      returnedQty: 0, createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
    };
    d.inventoryUsage.setRows(prev => [row, ...prev]);
    d.inventoryUsage.pushRow(row);
    if (form === 'issue') {
      adjustStock(asset.id, -qty);
      pushTransaction(asset.id, 'Issue', qty, row.workOrderId, `Issued to ${wo?.workOrderNo || row.destName} (${row.usageNo})`);
    }
    ctx.audit(form === 'reserve' ? 'Stock reserved' : 'Stock issued', 'inventory_usage', row.id, `${row.usageNo} · ${qty} × ${asset.name} · ${formatMoney(row.totalCost)}`);
    if (form === 'issue') ctx.notify('Inventory', `Stock issued ${row.usageNo}`, `${qty} × ${asset.name} issued to ${wo?.workOrderNo || row.destName}.`, row.id, 'inventory_usage');
    ctx.toast(form === 'reserve' ? 'Stock reserved against the work order.' : 'Stock issued and deducted from the register.');
    setForm(null);
  };

  const issueReserved = (u: InventoryUsage) => {
    const asset = (erp.assets || []).find(a => a.id === u.itemId);
    if (!asset) { ctx.toast('The source stock item no longer exists in the ERP register.'); return; }
    if (Number(asset.qty || 0) < toNum(u.quantity)) { ctx.toast(`Insufficient stock: ${asset.qty || 0} available, ${u.quantity} required.`); return; }
    d.inventoryUsage.mutateField(u.id, { status: 'Issued', issuedDate: today(), updatedDate: today() } as Partial<InventoryUsage>);
    adjustStock(u.itemId, -toNum(u.quantity));
    pushTransaction(u.itemId, 'Issue', toNum(u.quantity), u.workOrderId, `Released reservation ${u.usageNo}`);
    ctx.audit('Reserved stock issued', 'inventory_usage', u.id, `${u.usageNo} · ${u.quantity} × ${u.itemName}`);
    ctx.toast('Reservation released and stock deducted.');
  };

  const returnFields: FieldDef[] = [
    { key: 'returnQty', label: 'Quantity returned', type: 'number', required: true },
    { key: 'note', label: 'Return note / condition', type: 'textarea' },
  ];

  const saveReturn = (data: Record<string, unknown>) => {
    if (!returnRow) return;
    const qty = toNum(data.returnQty);
    const remaining = Math.max(0, toNum(returnRow.quantity) - toNum(returnRow.returnedQty));
    if (qty <= 0 || qty > remaining) { ctx.toast(`Return quantity must be between 1 and ${remaining}.`); return; }
    const totalReturned = toNum(returnRow.returnedQty) + qty;
    d.inventoryUsage.mutateField(returnRow.id, {
      returnedQty: totalReturned,
      status: totalReturned >= toNum(returnRow.quantity) ? 'Returned' : 'Issued',
      updatedDate: today(),
    } as Partial<InventoryUsage>);
    adjustStock(returnRow.itemId, qty);
    pushTransaction(returnRow.itemId, 'Return', qty, returnRow.workOrderId, `Return ${returnRow.usageNo}. ${String(data.note || '')}`);
    ctx.audit('Stock returned', 'inventory_usage', returnRow.id, `${returnRow.usageNo} · ${qty} × ${returnRow.itemName} · ${String(data.note || '')}`);
    ctx.toast(`${qty} returned to stock.`);
    setReturnRow(null);
  };

  const consume = (u: InventoryUsage) => {
    d.inventoryUsage.mutateField(u.id, { status: 'Consumed', updatedDate: today() } as Partial<InventoryUsage>);
    ctx.audit('Stock consumed on work order', 'inventory_usage', u.id, `${u.usageNo} · ${u.quantity} × ${u.itemName} · ${formatMoney(toNum(u.totalCost))}`);
    ctx.toast('Usage marked consumed against the work order.');
  };

  const stockPaged = stock.slice(0, 60);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Inventory & Spare Parts</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Reservations, issues, returns and reorder alerts against the shared ERP stock register.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('inventory-usage', usage, u => ({ Usage: u.usageNo, Item: u.itemName, Destination: u.destName, WorkOrder: u.workOrderNo, Qty: toNum(u.quantity), UnitCost: toNum(u.unitCost), Total: toNum(u.totalCost), Status: u.status || 'Issued', Returned: toNum(u.returnedQty) }))}>Export CSV</button>
          <button className="btn-sm" onClick={() => setForm('reserve')}>Reserve</button>
          <button className="btn-submit" onClick={() => setForm('issue')}>Issue Stock</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Stock items" value={stock.length} />
        <Kpi label="Reorder alerts" value={reorder.length} warn={reorder.length > 0} onClick={() => setTab('reorder')} />
        <Kpi label="Reserved" value={reserved.length} onClick={() => { setTab('usage'); setStatus('Reserved'); }} />
        <Kpi label="Issued" value={issued.length} onClick={() => { setTab('usage'); setStatus('Issued'); }} />
        <Kpi label="Returned" value={returned.length} />
        <Kpi label="Issued value" value={formatMoney(totalIssuedValue)} />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {([['usage', 'Usage & Issues'], ['stock', 'Stock Register'], ['reorder', 'Reorder Alerts']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #006B97)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search items or usage…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          {tab === 'usage' && (
            <>
              <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
                <option value="">All destinations</option>
                {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
                <option value="">All statuses</option>
                {['Reserved', 'Issued', 'Returned', 'Consumed'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </>
          )}
        </Toolbar>

        {tab === 'usage' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Usage', 'Item', 'Destination', 'Work order', 'Qty', 'Unit cost', 'Total', 'Returned', 'Issued to', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {paged.map(u => (
                    <tr key={u.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{u.usageNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{u.issuedDate}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{u.itemName}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{u.category}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{u.destName}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{u.workOrderNo || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{toNum(u.quantity)} {u.unitOfMeasure}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(u.unitCost))}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(u.totalCost))}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{toNum(u.returnedQty) || '—'}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{u.issuedBy}</td>
                      <td style={{ padding: 6 }}><EvBadge s={u.status || 'Issued'} /></td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        {u.status === 'Reserved' && <button className="btn-sm" onClick={() => issueReserved(u)}>Issue</button>}{' '}
                        {['Issued', 'Consumed'].includes(u.status || 'Issued') && toNum(u.returnedQty) < toNum(u.quantity) && <button className="btn-sm" onClick={() => setReturnRow(u)}>Return</button>}{' '}
                        {u.status === 'Issued' && toNum(u.returnedQty) >= toNum(u.quantity) && <button className="btn-sm" onClick={() => consume(u)}>Consume</button>}
                      </td>
                    </tr>
                  ))}
                  {!paged.length && <EmptyRow colSpan={11} msg="No stock movements recorded." />}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={size} total={usage.length} setPage={setPage} />
          </>
        )}

        {(tab === 'stock' || tab === 'reorder') && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Item', 'Category', 'Location', 'On hand', 'Minimum', 'Unit', 'Value', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
              <tbody>
                {(tab === 'reorder' ? reorder : stockPaged).map(a => {
                  const qty = Number(a.qty || 0);
                  const min = Number(a.minStock || 0);
                  return (
                    <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{a.name}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{a.assetTag || a.id}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.cat || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.location || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11, color: qty <= min ? '#A32A22' : undefined }}>{qty}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{min}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.unit || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(Number(a.value || 0))}</td>
                      <td style={{ padding: 6 }}><EvBadge s={qty <= 0 ? 'Out of Stock' : qty <= min ? 'Low Stock' : 'In Stock'} /></td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        <button className="btn-sm" onClick={() => { setForm('issue'); }}>Issue</button>{' '}
                        <button className="btn-sm" onClick={() => { setForm('reserve'); }}>Reserve</button>
                      </td>
                    </tr>
                  );
                })}
                {!(tab === 'reorder' ? reorder : stockPaged).length && <EmptyRow colSpan={9} msg={tab === 'reorder' ? 'No items at or below their minimum stock level.' : 'No stock items in the ERP register.'} />}
              </tbody>
            </table>
            {tab === 'reorder' && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>Reorder thresholds come from the shared ERP asset register (quantity on hand vs minimum stock).</div>}
          </div>
        )}
      </div>

      <div style={{ height: 10 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
        <Panel title="Consumption by destination">
          {Array.from(issued.reduce((m, u) => m.set(u.destName || '—', (m.get(u.destName || '—') || 0) + toNum(u.totalCost)), new Map<string, number>()).entries())
            .sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 0' }}>
                <span>{k}</span><strong>{formatMoney(v)}</strong>
              </div>
            ))}
          {!issued.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No issued stock yet.</div>}
        </Panel>
        <Panel title="Most-used spare parts">
          {Array.from(issued.reduce((m, u) => m.set(u.itemName || '—', (m.get(u.itemName || '—') || 0) + toNum(u.totalCost)), new Map<string, number>()).entries())
            .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 0' }}>
                <span>{k}</span><strong>{formatMoney(v)}</strong>
              </div>
            ))}
          {!issued.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No consumption recorded.</div>}
        </Panel>
      </div>

      {form && <RecordForm title={form === 'reserve' ? 'Reserve stock for a work order' : 'Issue stock to a work order'} fields={fields}
        initial={{ destId: destFilter, issuedDate: today() }} onSubmit={save}
        onClose={() => setForm(null)} submitLabel={form === 'reserve' ? 'Reserve stock' : 'Issue stock'} width={700} />}

      {returnRow && <RecordForm title={`Return stock — ${returnRow.itemName}`} fields={returnFields}
        initial={{ returnQty: Math.max(0, toNum(returnRow.quantity) - toNum(returnRow.returnedQty)) }}
        onSubmit={saveReturn} onClose={() => setReturnRow(null)} submitLabel="Record return" />}
    </div>
  );
}
