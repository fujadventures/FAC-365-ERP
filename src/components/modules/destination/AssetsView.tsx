'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, uid, nextRef, daysUntil, CONDITIONS, ZONE_TYPES, FACILITY_TYPES,
  statusColor, conditionColor,
} from './shared';
import type { DestinationAsset, Facility, Zone, FieldDef } from './shared';

type Tab = 'assets' | 'facilities' | 'zones';

export default function AssetsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [tab, setTab] = useState<Tab>('assets');
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [condition, setCondition] = useState('');
  const [assetForm, setAssetForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationAsset } | null>(null);
  const [facilityForm, setFacilityForm] = useState<{ mode: 'new' | 'edit'; row?: Facility } | null>(null);
  const [zoneForm, setZoneForm] = useState<{ mode: 'new' | 'edit'; row?: Zone } | null>(null);
  const [detail, setDetail] = useState<DestinationAsset | null>(null);
  const { page, size, skip, setPage } = usePaged(12);
  const { page: fPage, size: fSize, skip: fSkip, setPage: setFPage } = usePaged(12);
  const { page: zPage, size: zSize, skip: zSkip, setPage: setZPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const assets = useMemo(() => d.assets.rows.filter(a => !Number(a.softDeleted || 0) &&
    (!q || `${a.assetNo} ${a.name} ${a.category} ${a.serialNumber} ${a.destName}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || a.destId === destFilter) && (!condition || a.condition === condition)
  ).sort((a, b) => String(a.name).localeCompare(String(b.name))), [d.assets.rows, q, destFilter, condition]);
  const facilities = useMemo(() => d.facilities.rows.filter(f =>
    (!q || `${f.facilityNo} ${f.name} ${f.type} ${f.destName}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || f.destId === destFilter) && (!condition || f.condition === condition)
  ), [d.facilities.rows, q, destFilter, condition]);
  const zones = useMemo(() => d.zones.rows.filter(z =>
    (!q || `${z.zoneNo} ${z.name} ${z.type} ${z.destName}`.toLowerCase().includes(q.toLowerCase())) && (!destFilter || z.destId === destFilter)
  ), [d.zones.rows, q, destFilter]);

  const zonePairs = useMemo(() => d.zones.rows.map(z => ({ value: z.id, label: `${z.destName} — ${z.name}` })), [d.zones.rows]);
  const facilityPairs = useMemo(() => d.facilities.rows.map(f => ({ value: f.id, label: `${f.destName} — ${f.name}` })), [d.facilities.rows]);
  const erpAssetPairs = useMemo(() => (ctx.assets || []).map(a => ({ value: a.id, label: `${a.name}${a.assetTag ? ` (${a.assetTag})` : ''}` })), [ctx.assets]);

  const assetFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: zonePairs },
    { key: 'facilityId', label: 'Facility', type: 'select', optionPairs: facilityPairs },
    { key: 'name', label: 'Asset name', required: true },
    { key: 'category', label: 'Asset category' },
    { key: 'subCategory', label: 'Sub-category' },
    { key: 'erpAssetId', label: 'Link to ERP asset register', type: 'select', optionPairs: erpAssetPairs },
    { key: 'manufacturer', label: 'Manufacturer' },
    { key: 'model', label: 'Model' },
    { key: 'serialNumber', label: 'Serial number' },
    { key: 'purchaseDate', label: 'Purchase date', type: 'date' },
    { key: 'installationDate', label: 'Installation date', type: 'date' },
    { key: 'warrantyExpiry', label: 'Warranty expiry', type: 'date' },
    { key: 'expectedLifeYears', label: 'Expected service life (years)', type: 'number' },
    { key: 'condition', label: 'Current condition', type: 'select', options: CONDITIONS },
    { key: 'status', label: 'Operational status', type: 'select', options: ['Active', 'Inactive', 'Under Repair', 'Under Maintenance', 'In Storage', 'Retired'] },
    { key: 'replacementValue', label: 'Replacement value', type: 'money' },
    { key: 'maintenanceSchedule', label: 'Maintenance schedule' },
    { key: 'lastMaintenance', label: 'Last maintenance', type: 'date' },
    { key: 'nextMaintenance', label: 'Next maintenance', type: 'date' },
    { key: 'responsiblePerson', label: 'Responsible person', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'photographs', label: 'Photograph references', type: 'textarea' },
    { key: 'documents', label: 'Document references', type: 'textarea' },
  ];

  const saveAsset = (data: Record<string, unknown>) => {
    const existing = assetForm?.mode === 'edit' ? assetForm.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const duplicate = d.assets.rows.find(a => a.id !== existing?.id && !Number(a.softDeleted || 0) &&
      ((data.serialNumber && String(data.serialNumber).trim() && a.serialNumber === String(data.serialNumber).trim()) ||
        (data.erpAssetId && String(data.erpAssetId).trim() && a.erpAssetId === String(data.erpAssetId).trim())));
    if (duplicate) { ctx.toast(`Duplicate asset prevented: ${duplicate.assetNo} already links this serial/ERP asset.`); return; }
    const row: DestinationAsset = {
      ...(existing || {} as DestinationAsset),
      id: existing?.id || `DA-${uid()}`, assetNo: existing?.assetNo || nextRef(d.assets.rows, 'assetNo', 'AST-'),
      destId: String(data.destId || ''), destName: dest?.name || '', zoneId: String(data.zoneId || ''),
      facilityId: String(data.facilityId || ''), erpAssetId: String(data.erpAssetId || ''), name: String(data.name || ''),
      category: String(data.category || ''), subCategory: String(data.subCategory || ''), description: String(data.description || ''),
      manufacturer: String(data.manufacturer || ''), model: String(data.model || ''), serialNumber: String(data.serialNumber || ''),
      purchaseDate: String(data.purchaseDate || ''), installationDate: String(data.installationDate || ''),
      warrantyExpiry: String(data.warrantyExpiry || ''), expectedLifeYears: toNum(data.expectedLifeYears),
      condition: String(data.condition || 'Good'), status: String(data.status || 'Active'),
      replacementValue: toNum(data.replacementValue), maintenanceSchedule: String(data.maintenanceSchedule || ''),
      lastMaintenance: String(data.lastMaintenance || ''), nextMaintenance: String(data.nextMaintenance || ''),
      responsiblePerson: String(data.responsiblePerson || ''), photographs: String(data.photographs || ''),
      documents: String(data.documents || ''), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(), softDeleted: 0,
    };
    d.assets.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.assets.pushRow(row);
    ctx.audit(existing ? 'Destination asset updated' : 'Destination asset created', 'destination_assets', row.id, `${row.assetNo} · ${row.name}`);
    ctx.toast(existing ? 'Asset updated.' : 'Asset added to the destination hierarchy.');
    setAssetForm(null);
  };

  const facilityFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: zonePairs },
    { key: 'name', label: 'Facility name', required: true },
    { key: 'type', label: 'Facility type', type: 'select', options: FACILITY_TYPES },
    { key: 'condition', label: 'Condition', type: 'select', options: CONDITIONS },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Under Maintenance', 'Closed'] },
    { key: 'installedDate', label: 'Installed date', type: 'date' },
    { key: 'nextService', label: 'Next service', type: 'date' },
    { key: 'responsible', label: 'Responsible person', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'description', label: 'Description', type: 'textarea' },
  ];

  const saveFacility = (data: Record<string, unknown>) => {
    const existing = facilityForm?.mode === 'edit' ? facilityForm.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const zone = d.zones.rows.find(z => z.id === data.zoneId);
    const row: Facility = {
      ...(existing || {} as Facility),
      id: existing?.id || `FAC-${uid()}`, facilityNo: existing?.facilityNo || nextRef(d.facilities.rows, 'facilityNo', 'FAC-'),
      destId: String(data.destId || ''), destName: dest?.name || '', zoneId: String(data.zoneId || ''), zoneName: zone?.name || '',
      name: String(data.name || ''), type: String(data.type || ''), description: String(data.description || ''),
      condition: String(data.condition || 'Good'), status: String(data.status || 'Active'), installedDate: String(data.installedDate || ''),
      nextService: String(data.nextService || ''), responsible: String(data.responsible || ''),
      createdBy: existing?.createdBy || ctx.currentUser?.username || '', createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.facilities.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.facilities.pushRow(row);
    ctx.audit(existing ? 'Facility updated' : 'Facility created', 'destination_facilities', row.id, `${row.facilityNo} · ${row.name}`);
    ctx.toast('Facility saved.');
    setFacilityForm(null);
  };

  const zoneFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'name', label: 'Zone name', required: true },
    { key: 'type', label: 'Zone type', type: 'select', options: ZONE_TYPES },
    { key: 'capacity', label: 'Capacity', type: 'number' },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Under Maintenance', 'Closed'] },
    { key: 'accessInstructions', label: 'Access instructions', type: 'textarea' },
    { key: 'safetyRequirements', label: 'Safety requirements', type: 'textarea' },
    { key: 'description', label: 'Description', type: 'textarea' },
  ];

  const saveZone = (data: Record<string, unknown>) => {
    const existing = zoneForm?.mode === 'edit' ? zoneForm.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const row: Zone = {
      ...(existing || {} as Zone),
      id: existing?.id || `ZONE-${uid()}`, zoneNo: existing?.zoneNo || nextRef(d.zones.rows, 'zoneNo', 'ZONE-'),
      destId: String(data.destId || ''), destName: dest?.name || '', name: String(data.name || ''),
      type: String(data.type || ''), description: String(data.description || ''), capacity: toNum(data.capacity),
      status: String(data.status || 'Active'), accessInstructions: String(data.accessInstructions || ''),
      safetyRequirements: String(data.safetyRequirements || ''), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.zones.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.zones.pushRow(row);
    ctx.audit(existing ? 'Zone updated' : 'Zone created', 'destination_zones', row.id, `${row.zoneNo} · ${row.name}`);
    ctx.toast('Zone saved.');
    setZoneForm(null);
  };

  const retire = (a: DestinationAsset) => {
    if (!confirm(`Retire asset ${a.name}? The lifecycle history is retained.`)) return;
    d.assets.mutateField(a.id, { status: 'Retired', condition: 'Poor', updatedDate: today() } as Partial<DestinationAsset>);
    ctx.audit('Asset retired', 'destination_assets', a.id, `${a.assetNo} · ${a.name}`);
    ctx.toast('Asset retired.');
  };

  const history = detail ? d.workOrders.rows.filter(w => w.assetId === detail.id) : [];
  const assetPaged = assets.slice(skip, skip + size);
  const facPaged = facilities.slice(fSkip, fSkip + fSize);
  const zonePaged = zones.slice(zSkip, zSkip + zSize);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Assets & Facilities</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Destination hierarchy: Organization → Region → Destination → Zone → Facility → Asset.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-assets', assets, a => ({ Asset: a.assetNo, Name: a.name, Destination: a.destName, Category: a.category, Condition: a.condition, Status: a.status, ReplacementValue: toNum(a.replacementValue), ERPAsset: a.erpAssetId }))}>Export CSV</button>
          {tab === 'assets' && <button className="btn-submit" onClick={() => setAssetForm({ mode: 'new' })}>+ New Asset</button>}
          {tab === 'facilities' && <button className="btn-submit" onClick={() => setFacilityForm({ mode: 'new' })}>+ New Facility</button>}
          {tab === 'zones' && <button className="btn-submit" onClick={() => setZoneForm({ mode: 'new' })}>+ New Zone</button>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Destination assets" value={assets.length} />
        <Kpi label="Poor / critical" value={assets.filter(a => ['Poor', 'Critical'].includes(a.condition)).length} warn />
        <Kpi label="Replacement value" value={formatMoney(assets.reduce((s, a) => s + toNum(a.replacementValue), 0))} />
        <Kpi label="Facilities" value={facilities.length} />
        <Kpi label="Zones" value={zones.length} />
        <Kpi label="ERP register links" value={assets.filter(a => a.erpAssetId).length} />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {([['assets', 'Assets'], ['facilities', 'Facilities'], ['zones', 'Zones']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #006B97)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search…" value={q} onChange={e => { setQ(e.target.value); setPage(0); setFPage(0); setZPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); setFPage(0); setZPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          {tab !== 'zones' && <select className="form-select" value={condition} onChange={e => { setCondition(e.target.value); setPage(0); setFPage(0); }}>
            <option value="">All conditions</option>
            {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>}
        </Toolbar>

        {tab === 'assets' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Asset', 'Destination', 'Category', 'Serial / ERP', 'Installed', 'Warranty', 'Condition', 'Status', 'Value', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {assetPaged.map(a => (
                    <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(a)}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{a.assetNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{a.name}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.destName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.category}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.serialNumber || '—'}{a.erpAssetId ? ' · ERP' : ''}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.installationDate || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11, color: a.warrantyExpiry && (daysUntil(a.warrantyExpiry) ?? 99) < 30 ? '#A32A22' : undefined }}>{a.warrantyExpiry || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11, color: conditionColor(a.condition) }}>{a.condition}</td>
                      <td style={{ padding: 6 }}><EvBadge s={a.status} /></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(a.replacementValue))}</td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                        <button className="btn-sm" onClick={() => setDetail(a)}>History</button>{' '}
                        <button className="btn-sm" onClick={() => setAssetForm({ mode: 'edit', row: a })}>Edit</button>{' '}
                        {a.status !== 'Retired' && <button className="btn-sm" onClick={() => retire(a)}>Retire</button>}
                      </td>
                    </tr>
                  ))}
                  {!assetPaged.length && <EmptyRow colSpan={10} msg="No destination assets match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={size} total={assets.length} setPage={setPage} />
          </>
        )}

        {tab === 'facilities' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Facility', 'Destination', 'Zone', 'Type', 'Condition', 'Next service', 'Responsible', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {facPaged.map(f => (
                    <tr key={f.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{f.facilityNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{f.name}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{f.destName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{f.zoneName || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{f.type}</td>
                      <td style={{ padding: 6, fontSize: 11, color: conditionColor(f.condition) }}>{f.condition}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{f.nextService || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{f.responsible}</td>
                      <td style={{ padding: 6 }}><EvBadge s={f.status} /></td>
                      <td style={{ padding: 6 }}><button className="btn-sm" onClick={() => setFacilityForm({ mode: 'edit', row: f })}>Edit</button></td>
                    </tr>
                  ))}
                  {!facPaged.length && <EmptyRow colSpan={9} msg="No facilities match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={fPage} size={fSize} total={facilities.length} setPage={setFPage} />
          </>
        )}

        {tab === 'zones' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Zone', 'Destination', 'Type', 'Capacity', 'Status', 'Access', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {zonePaged.map(z => (
                    <tr key={z.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{z.zoneNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{z.name}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{z.destName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{z.type}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{z.capacity}</td>
                      <td style={{ padding: 6 }}><EvBadge s={z.status} /></td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{z.accessInstructions}</td>
                      <td style={{ padding: 6 }}><button className="btn-sm" onClick={() => setZoneForm({ mode: 'edit', row: z })}>Edit</button></td>
                    </tr>
                  ))}
                  {!zonePaged.length && <EmptyRow colSpan={7} msg="No zones match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={zPage} size={zSize} total={zones.length} setPage={setZPage} />
          </>
        )}
      </div>

      {assetForm && <RecordForm title={assetForm.mode === 'edit' ? `Edit ${assetForm.row?.name}` : 'New destination asset'} fields={assetFields}
        initial={assetForm.mode === 'edit' && assetForm.row ? { ...assetForm.row } : { condition: 'Good', status: 'Active', destId: destFilter }}
        onSubmit={saveAsset} onClose={() => setAssetForm(null)} width={780} />}

      {facilityForm && <RecordForm title={facilityForm.mode === 'edit' ? `Edit ${facilityForm.row?.name}` : 'New facility'} fields={facilityFields}
        initial={facilityForm.mode === 'edit' && facilityForm.row ? { ...facilityForm.row } : { condition: 'Good', status: 'Active', destId: destFilter }}
        onSubmit={saveFacility} onClose={() => setFacilityForm(null)} width={720} />}

      {zoneForm && <RecordForm title={zoneForm.mode === 'edit' ? `Edit ${zoneForm.row?.name}` : 'New zone'} fields={zoneFields}
        initial={zoneForm.mode === 'edit' && zoneForm.row ? { ...zoneForm.row } : { status: 'Active', destId: destFilter }}
        onSubmit={saveZone} onClose={() => setZoneForm(null)} width={700} />}

      {detail && (
        <Modal title={`${detail.assetNo} · ${detail.name}`} onClose={() => setDetail(null)} width={760}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setAssetForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit asset</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            {[['Destination', detail.destName], ['Category', detail.category], ['Manufacturer / model', `${detail.manufacturer} ${detail.model}`], ['Serial number', detail.serialNumber], ['Installed', detail.installationDate], ['Warranty expiry', detail.warrantyExpiry], ['Expected life', `${detail.expectedLifeYears} years`], ['Condition', detail.condition], ['Status', detail.status], ['Replacement value', formatMoney(toNum(detail.replacementValue))], ['Responsible', detail.responsiblePerson], ['ERP asset link', detail.erpAssetId]].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>
            ))}
          </div>
          <Panel title={`Maintenance history (${history.length})`}>
            <table style={{ width: '100%' }}><thead><tr>{['WO', 'Date', 'Assigned', 'Status', 'Actual cost'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 10, padding: 4 }}>{h}</th>)}</tr></thead>
              <tbody>{history.map(w => <tr key={w.id}><td style={{ fontSize: 11, padding: 4 }}>{w.workOrderNo}</td><td style={{ fontSize: 11, padding: 4 }}>{w.actualEnd || w.scheduledEnd}</td><td style={{ fontSize: 11, padding: 4 }}>{w.assignedTo}</td><td style={{ padding: 4 }}><EvBadge s={w.status} /></td><td style={{ fontSize: 11, padding: 4 }}>{formatMoney(toNum(w.actualCost))}</td></tr>)}
                {!history.length && <tr><td colSpan={5} style={{ fontSize: 10.5, color: 'var(--text-sub)', padding: 8 }}>No maintenance history for this asset.</td></tr>}</tbody></table>
          </Panel>
        </Modal>
      )}
    </div>
  );
}
