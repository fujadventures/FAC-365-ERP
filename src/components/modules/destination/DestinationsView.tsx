'use client';
import { PageSummary, type SummaryItem, count, sum, n0, withinDays, isPast, daysBetween, isoToday } from '@/components/ui/PageSummary';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, nowStr, uid, nextRef, DESTINATION_CATEGORIES,
  DESTINATION_TYPES, REGIONS, DESTINATION_STATUSES, CONDITIONS, ACCESS_STATUSES,
  ZONE_TYPES, FACILITY_TYPES, statusColor, conditionColor, daysUntil,
} from './shared';
import type { Destination, FieldDef, Option } from './shared';

const PROFILE_TABS = [
  'Overview', 'Location & Map', 'Zones & Facilities', 'Assets', 'Maintenance History',
  'Maintenance Reports', 'Modifications', 'Inspections', 'Rangers', 'Contractors',
  'Budget & Charges', 'Warnings & Safety', 'Incidents', 'Documents', 'Calendar', 'Audit',
] as const;
type ProfileTab = typeof PROFILE_TABS[number];

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
      <div style={{ fontSize: 12 }}>{value || '—'}</div>
    </div>
  );
}

export default function DestinationsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [region, setRegion] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: Destination } | null>(null);
  const [profile, setProfile] = useState<Destination | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>('Overview');
  const [quick, setQuick] = useState<null | 'zone' | 'facility' | 'asset'>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const live = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const filtered = useMemo(() => live.filter(x =>
    (!q || `${x.name} ${x.destNo} ${x.region} ${x.manager} ${x.address}`.toLowerCase().includes(q.toLowerCase())) &&
    (!category || x.category === category) && (!status || x.status === status) && (!region || x.region === region)
  ).sort((a, b) => String(a.name).localeCompare(String(b.name))), [live, q, category, status, region]);

  const paged = filtered.slice(skip, skip + size);

  const destFields: FieldDef[] = [
    { key: 'name', label: 'Destination name', required: true },
    { key: 'destNo', label: 'Destination code', required: true, placeholder: 'DEST-0001' },
    { key: 'category', label: 'Category', type: 'select', options: DESTINATION_CATEGORIES, required: true },
    { key: 'type', label: 'Destination type', type: 'select', options: DESTINATION_TYPES },
    { key: 'region', label: 'Region', type: 'select', options: REGIONS },
    { key: 'manager', label: 'Destination manager', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'rangerTeam', label: 'Assigned ranger / field team' },
    { key: 'operatingHours', label: 'Operating hours', placeholder: '06:00-18:00' },
    { key: 'status', label: 'Operational status', type: 'select', options: DESTINATION_STATUSES },
    { key: 'condition', label: 'Current condition', type: 'select', options: CONDITIONS },
    { key: 'visitorCapacity', label: 'Visitor capacity', type: 'number' },
    { key: 'publicAccess', label: 'Public access', type: 'select', options: ACCESS_STATUSES },
    { key: 'seasonalAvailability', label: 'Seasonal availability' },
    { key: 'emergencyContact', label: 'Emergency contact' },
    { key: 'address', label: 'Address / location description', span: 2 },
    { key: 'latitude', label: 'Latitude', placeholder: '25.2048' },
    { key: 'longitude', label: 'Longitude', placeholder: '55.2708' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'accessInstructions', label: 'Access instructions', type: 'textarea' },
    { key: 'safetyRequirements', label: 'Safety requirements', type: 'textarea' },
    { key: 'accessibilityInfo', label: 'Accessibility information', type: 'textarea' },
    { key: 'operationalRestrictions', label: 'Operational restrictions', type: 'textarea' },
    { key: 'permits', label: 'Permits' },
    { key: 'insurance', label: 'Insurance information' },
    { key: 'photographs', label: 'Photograph references (comma separated)', type: 'text', span: 2 },
  ];

  const save = (data: Record<string, unknown>) => {
    if (!data.name) { ctx.toast('Destination name is required'); return; }
    const base: Destination = form?.mode === 'edit' && form.row ? form.row : {
      id: `DEST-${uid()}`, destNo: String(data.destNo || nextRef(live, 'destNo', 'DEST-')),
      name: '', category: '', type: '', description: '', region: '', address: '', latitude: '', longitude: '',
      manager: '', rangerTeam: '', operatingHours: '', status: 'Active', visitorCapacity: 0,
      publicAccess: 1, seasonalAvailability: '', accessInstructions: '', safetyRequirements: '',
      accessibilityInfo: '', emergencyContact: '', permits: '', insurance: '', photographs: '',
      condition: 'Good', lastInspection: '', nextMaintenance: '', openRisks: 0,
      operationalRestrictions: '', cumulativeCosts: 0, createdBy: ctx.currentUser?.username || '',
      createdDate: today(), updatedDate: today(), updatedBy: '', softDeleted: 0,
    };
    const row: Destination = {
      ...base, ...data,
      name: String(data.name || ''), destNo: String(data.destNo || base.destNo),
      visitorCapacity: toNum(data.visitorCapacity), publicAccess: Number(data.publicAccess ?? 1),
      updatedDate: today(), updatedBy: ctx.currentUser?.username || '', softDeleted: Number(base.softDeleted || 0),
    } as Destination;
    d.destinations.setRows(prev => form?.mode === 'edit' ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.destinations.pushRow(row);
    ctx.audit(form?.mode === 'edit' ? 'Destination updated' : 'Destination created', 'destinations', row.id, `${row.destNo} ${row.name}`);
    if (!live.some(x => x.id === row.id)) ctx.notify('Maintenance', 'Destination registered', `${row.name} was added to the destination registry.`, row.id, 'destinations');
    ctx.toast(form?.mode === 'edit' ? 'Destination updated.' : 'Destination created.');
    setForm(null);
    if (profile?.id === row.id) setProfile(row);
  };

  const archive = (row: Destination) => {
    if (!confirm(`Archive destination "${row.name}"? The record is retained for audit and can be restored by an administrator.`)) return;
    d.destinations.mutateField(row.id, { softDeleted: 1, updatedDate: today() } as Partial<Destination>);
    ctx.audit('Destination archived', 'destinations', row.id, `${row.destNo} ${row.name}`);
    ctx.toast('Destination archived (soft delete).');
  };

  const openProfile = (row: Destination) => { setProfile(row); setProfileTab('Overview'); };

  /* Quick hierarchy records */
  const saveQuick = (data: Record<string, unknown>) => {
    if (!profile) return;
    if (quick === 'zone') {
      const row = {
        id: `ZONE-${uid()}`, zoneNo: nextRef(d.zones.rows, 'zoneNo', 'ZONE-'), destId: profile.id, destName: profile.name,
        name: String(data.name || ''), type: String(data.type || ''), description: String(data.description || ''),
        capacity: toNum(data.capacity), status: String(data.status || 'Active'), accessInstructions: '', safetyRequirements: '',
        createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
      };
      d.zones.setRows(prev => [row, ...prev]); d.zones.pushRow(row);
      ctx.audit('Zone created', 'destination_zones', row.id, `${profile.name} · ${row.name}`);
    } else if (quick === 'facility') {
      const row = {
        id: `FAC-${uid()}`, facilityNo: nextRef(d.facilities.rows, 'facilityNo', 'FAC-'), destId: profile.id, destName: profile.name,
        zoneId: String(data.zoneId || ''), zoneName: String(data.zoneName || ''), name: String(data.name || ''),
        type: String(data.type || ''), description: String(data.description || ''), condition: String(data.condition || 'Good'),
        status: String(data.status || 'Active'), installedDate: String(data.installedDate || ''), nextService: String(data.nextService || ''),
        responsible: String(data.responsible || ''), createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
      };
      d.facilities.setRows(prev => [row, ...prev]); d.facilities.pushRow(row);
      ctx.audit('Facility created', 'destination_facilities', row.id, `${profile.name} · ${row.name}`);
    } else {
      const row = {
        id: `DA-${uid()}`, assetNo: nextRef(d.assets.rows, 'assetNo', 'AST-'), destId: profile.id, destName: profile.name,
        zoneId: String(data.zoneId || ''), facilityId: String(data.facilityId || ''), erpAssetId: '', name: String(data.name || ''),
        category: String(data.category || ''), subCategory: '', description: String(data.description || ''),
        manufacturer: String(data.manufacturer || ''), model: String(data.model || ''), serialNumber: String(data.serialNumber || ''),
        purchaseDate: String(data.purchaseDate || ''), installationDate: String(data.installationDate || ''),
        warrantyExpiry: String(data.warrantyExpiry || ''), expectedLifeYears: toNum(data.expectedLifeYears),
        condition: String(data.condition || 'Good'), status: String(data.status || 'Active'),
        replacementValue: toNum(data.replacementValue), maintenanceSchedule: '', lastMaintenance: '', nextMaintenance: '',
        responsiblePerson: String(data.responsiblePerson || ''), photographs: '', documents: '',
        createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(), softDeleted: 0,
      };
      d.assets.setRows(prev => [row, ...prev]); d.assets.pushRow(row);
      ctx.audit('Destination asset created', 'destination_assets', row.id, `${profile.name} · ${row.name}`);
    }
    ctx.toast('Record added to the destination hierarchy.');
    setQuick(null);
  };

  const quickFields: FieldDef[] = quick === 'zone' ? [
    { key: 'name', label: 'Zone name', required: true },
    { key: 'type', label: 'Zone type', type: 'select', options: ZONE_TYPES },
    { key: 'capacity', label: 'Capacity', type: 'number' },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Under Maintenance', 'Closed'] },
    { key: 'description', label: 'Description', type: 'textarea' },
  ] : quick === 'facility' ? [
    { key: 'name', label: 'Facility name', required: true },
    { key: 'type', label: 'Facility type', type: 'select', options: FACILITY_TYPES },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: d.zones.rows.filter(z => z.destId === profile?.id).map(z => ({ value: z.id, label: z.name })) },
    { key: 'condition', label: 'Condition', type: 'select', options: CONDITIONS },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Under Maintenance', 'Closed'] },
    { key: 'installedDate', label: 'Installed date', type: 'date' },
    { key: 'nextService', label: 'Next service', type: 'date' },
    { key: 'responsible', label: 'Responsible person', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'description', label: 'Description', type: 'textarea' },
  ] : [
    { key: 'name', label: 'Asset name', required: true },
    { key: 'category', label: 'Asset category' },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: d.zones.rows.filter(z => z.destId === profile?.id).map(z => ({ value: z.id, label: z.name })) },
    { key: 'manufacturer', label: 'Manufacturer' },
    { key: 'model', label: 'Model' },
    { key: 'serialNumber', label: 'Serial number' },
    { key: 'condition', label: 'Condition', type: 'select', options: CONDITIONS },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Under Repair', 'Retired'] },
    { key: 'installationDate', label: 'Installation date', type: 'date' },
    { key: 'warrantyExpiry', label: 'Warranty expiry', type: 'date' },
    { key: 'replacementValue', label: 'Replacement value', type: 'money' },
    { key: 'responsiblePerson', label: 'Responsible person', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'description', label: 'Description', type: 'textarea' },
  ];

  const profileRows = useMemo(() => {
    if (!profile) return null;
    const id = profile.id;
    return {
      zones: d.zones.rows.filter(x => x.destId === id),
      facilities: d.facilities.rows.filter(x => x.destId === id),
      assets: d.assets.rows.filter(x => x.destId === id && !Number(x.softDeleted || 0)),
      requests: d.requests.rows.filter(x => x.destId === id),
      wos: d.workOrders.rows.filter(x => x.destId === id && !Number(x.softDeleted || 0)),
      mods: d.modifications.rows.filter(x => x.destId === id && !Number(x.softDeleted || 0)),
      inspections: d.inspections.rows.filter(x => x.destId === id),
      assignments: d.rangerAssignments.rows.filter(x => x.destId === id),
      contractors: d.contractorAssignments.rows.filter(x => x.destId === id),
      budgets: d.budgets.rows.filter(x => x.destId === id),
      costs: d.costs.rows.filter(x => x.destId === id),
      invoices: d.invoices.rows.filter(x => x.destId === id),
      warnings: d.warnings.rows.filter(x => x.destId === id),
      incidents: d.incidents.rows.filter(x => x.destId === id),
      documents: d.documents.rows.filter(x => x.destId === id),
      schedules: d.schedules.rows.filter(x => x.destId === id),
      audit: d.auditLog.rows.filter(x => x.entityId === id),
    };
  }, [profile, d]);

  const tableHead = (
    <tr>
      {['Code', 'Name', 'Category', 'Region', 'Status', 'Condition', 'Manager', 'Open risks', 'Next maintenance', ''].map(h => (
        <th key={h} style={{ padding: '8px 10px', fontSize: 12, textAlign: 'left', color: 'var(--text-sub)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
      ))}
    </tr>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Destination Registry</h2>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Complete location profiles, operational status, hierarchy and maintenance history.</div>
        </div>
        <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ New Destination</button>
      </div>

      <div style={{ marginTop: 12 }}>
        <PageSummary label="Destinations summary" items={[
          { label: 'Destinations', value: live.length, caption: `${count(live, x => /open|active|operational/i.test(String(x.status)))} open to visitors` },
          { label: 'Closed or restricted', value: count(live, x => /closed|restrict|suspend/i.test(String(x.status))), caption: 'Check restrictions before promoting', tone: count(live, x => /closed|restrict|suspend/i.test(String(x.status))) ? 'warn' : undefined },
          { label: 'Open risks', value: sum(live, x => n0(x.openRisks)), caption: `${count(live, x => n0(x.openRisks) > 0)} destinations with a risk`, tone: sum(live, x => n0(x.openRisks)) ? 'crit' : 'ok' },
          { label: 'Maintenance due', value: count(live, x => withinDays(x.nextMaintenance, 30) || isPast(x.nextMaintenance)), caption: 'Due within 30 days or overdue', tone: count(live, x => isPast(x.nextMaintenance)) ? 'warn' : undefined },
          { label: 'Not inspected in 90 days', value: count(live, x => !x.lastInspection || daysBetween(String(x.lastInspection).slice(0, 10), isoToday()) > 90), caption: 'Plan an inspection' },
        ] as SummaryItem[]} />
      </div>

      <div className="card" style={{ padding: 10, marginTop: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search code, name, region, manager…" style={{ minWidth: 240 }} value={q} onChange={e => { setQ(e.target.value); setPage(0); }} />
          <select className="form-select" value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}>
            <option value="">All categories</option>
            {DESTINATION_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="form-select" value={region} onChange={e => { setRegion(e.target.value); setPage(0); }}>
            <option value="">All regions</option>
            {REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {DESTINATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filtered.length} destination{filtered.length === 1 ? '' : 's'}</span>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>{tableHead}</thead>
            <tbody>
              {paged.map(row => (
                <tr key={row.id} style={{ borderTop: '1px solid var(--border-color, var(--fac-line))', cursor: 'pointer' }} onClick={() => openProfile(row)}>
                  <td style={{ padding: '8px 10px', fontSize: 12, fontWeight: 600 }}>{row.destNo}</td>
                  <td style={{ padding: '8px 10px', fontSize: 12 }}>{row.name}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{row.address}</div></td>
                  <td style={{ padding: '8px 10px', fontSize: 12 }}>{row.category}</td>
                  <td style={{ padding: '8px 10px', fontSize: 12 }}>{row.region}</td>
                  <td style={{ padding: '8px 10px' }}><EvBadge s={row.status} /></td>
                  <td style={{ padding: '8px 10px', fontSize: 12, color: conditionColor(row.condition) }}>{row.condition}</td>
                  <td style={{ padding: '8px 10px', fontSize: 12 }}>{row.manager || '—'}</td>
                  <td style={{ padding: '8px 10px', fontSize: 12, color: toNum(row.openRisks) > 0 ? '#A32A22' : undefined }}>{row.openRisks || 0}</td>
                  <td style={{ padding: '8px 10px', fontSize: 12 }}>{row.nextMaintenance || '—'}</td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    <button className="btn-sm" onClick={() => openProfile(row)}>Profile</button>{' '}
                    <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row })}>Edit</button>{' '}
                    <button className="btn-sm" onClick={() => archive(row)} title="Soft delete">Archive</button>
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={10} msg="No destinations match the filters. Create a destination to begin." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={filtered.length} setPage={setPage} />
      </div>

      {form && (
        <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.name}` : 'New Destination'} fields={destFields}
          initial={form.mode === 'edit' && form.row ? { ...form.row } : { status: 'Active', condition: 'Good', publicAccess: 'Public', destNo: nextRef(live, 'destNo', 'DEST-'), type: 'Mixed' }}
          onSubmit={save} onClose={() => setForm(null)} submitLabel={form.mode === 'edit' ? 'Save changes' : 'Create destination'} width={760} />
      )}

      {profile && profileRows && (
        <Modal title={`${profile.destNo} · ${profile.name}`} onClose={() => setProfile(null)} width={1040}
          footer={<><button className="btn-cancel" onClick={() => setProfile(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: profile }); setProfile(null); }}>Edit destination</button></>}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <EvBadge s={profile.status} />
            <span style={{ fontSize: 12 }}>{profile.category} · {profile.region} · {profile.condition} condition</span>
            {toNum(profile.openRisks) > 0 && <span className="badge badge-red" style={{ fontSize: 12 }}>{profile.openRisks} open risks</span>}
            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-sub)' }}>Last inspection {profile.lastInspection || '—'} · Next maintenance {profile.nextMaintenance || '—'}</span>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid var(--border-color, var(--fac-line))', paddingBottom: 8, marginBottom: 10 }}>
            {PROFILE_TABS.map(t => (
              <button key={t} className="btn-sm" style={{ background: profileTab === t ? 'var(--primary, #126B93)' : undefined, color: profileTab === t ? '#fff' : undefined }} onClick={() => setProfileTab(t)}>{t}</button>
            ))}
          </div>

          {profileTab === 'Overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <Field label="Description" value={profile.description} />
                <Field label="Dest. manager" value={profile.manager} />
                <Field label="Ranger / field team" value={profile.rangerTeam} />
                <Field label="Operating hours" value={profile.operatingHours} />
                <Field label="Seasonal availability" value={profile.seasonalAvailability} />
                <Field label="Visitor capacity" value={profile.visitorCapacity} />
              </div>
              <div>
                <Field label="Public access" value={profile.publicAccess ? 'Public / permitted access' : 'Restricted'} />
                <Field label="Address" value={profile.address} />
                <Field label="Emergency contact" value={profile.emergencyContact} />
                <Field label="Accessibility" value={profile.accessibilityInfo} />
                <Field label="Safety requirements" value={profile.safetyRequirements} />
                <Field label="Operational restrictions" value={profile.operationalRestrictions} />
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
                <Panel title="Maintenance position">
                  <div style={{ fontSize: 12 }}>{profileRows.wos.filter(w => !['Closed', 'Cancelled'].includes(w.status)).length} open work orders</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{profileRows.requests.filter(r => !['Converted', 'Cancelled', 'Rejected'].includes(r.status)).length} open requests</div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>Cumulative {formatMoney(profileRows.costs.reduce((s, c) => s + toNum(c.amount), 0))}</div>
                </Panel>
                <Panel title="Safety position">
                  <div style={{ fontSize: 12 }}>{profileRows.warnings.filter(w => !['Closed', 'Resolved', 'Rejected'].includes(w.status)).length} open warnings</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{profileRows.incidents.filter(i => i.status !== 'Closed').length} unresolved incidents</div>
                </Panel>
                <Panel title="Inspection position">
                  <div style={{ fontSize: 12 }}>{profileRows.inspections.filter(i => ['Fail', 'Needs Attention'].includes(i.result)).length} failed / attention</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{profileRows.inspections.length} inspections recorded</div>
                </Panel>
                <Panel title="Finance position">
                  <div style={{ fontSize: 12 }}>{formatMoney(profileRows.budgets.reduce((s, b) => s + toNum(b.revised || b.planned), 0))} budget</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{formatMoney(profileRows.costs.reduce((s, c) => s + toNum(c.amount), 0))} actual cost</div>
                </Panel>
              </div>
            </div>
          )}

          {profileTab === 'Location & Map' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <Field label="Address" value={profile.address} />
                <Field label="Region" value={profile.region} />
                <Field label="Coordinates" value={profile.latitude && profile.longitude ? `${profile.latitude}, ${profile.longitude}` : '—'} />
                <Field label="Access instructions" value={profile.accessInstructions} />
                <Field label="Permits" value={profile.permits} />
                <Field label="Insurance" value={profile.insurance} />
              </div>
              <div className="card" style={{ minHeight: 230, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 16 }}>
                {profile.latitude && profile.longitude ? (
                  <div>
                    <div style={{ fontSize: 28 }}>📍</div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{profile.latitude}, {profile.longitude}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
                      Stored coordinates. External map tiles are not embedded to keep the ERP offline-capable.
                    </div>
                    <a className="btn-sm" style={{ display: 'inline-block', marginTop: 8 }} href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(profile.latitude)}&mlon=${encodeURIComponent(profile.longitude)}#map=14/${encodeURIComponent(profile.latitude)}/${encodeURIComponent(profile.longitude)}`} target="_blank" rel="noreferrer">Open map</a>
                  </div>
                ) : <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No coordinates stored for this destination. Edit the profile to add latitude and longitude.</div>}
              </div>
            </div>
          )}

          {profileTab === 'Zones & Facilities' && (
            <div>
              <Panel title={`Zones (${profileRows.zones.length})`} action={<button className="btn-sm" onClick={() => setQuick('zone')}>+ Add zone</button>}>
                <table style={{ width: '100%' }}><thead><tr>{['Code', 'Zone', 'Type', 'Capacity', 'Status'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 12, padding: 4 }}>{h}</th>)}</tr></thead>
                  <tbody>{profileRows.zones.map(z => <tr key={z.id}><td style={{ fontSize: 12, padding: 4 }}>{z.zoneNo}</td><td style={{ fontSize: 12, padding: 4 }}>{z.name}</td><td style={{ fontSize: 12, padding: 4 }}>{z.type}</td><td style={{ fontSize: 12, padding: 4 }}>{z.capacity}</td><td style={{ padding: 4 }}><EvBadge s={z.status} /></td></tr>)}
                    {!profileRows.zones.length && <tr><td colSpan={5} style={{ fontSize: 12, color: 'var(--text-sub)', padding: 8 }}>No zones recorded.</td></tr>}</tbody></table>
              </Panel>
              <div style={{ height: 10 }} />
              <Panel title={`Facilities (${profileRows.facilities.length})`} action={<button className="btn-sm" onClick={() => setQuick('facility')}>+ Add facility</button>}>
                <table style={{ width: '100%' }}><thead><tr>{['Code', 'Facility', 'Type', 'Zone', 'Condition', 'Next service'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 12, padding: 4 }}>{h}</th>)}</tr></thead>
                  <tbody>{profileRows.facilities.map(f => <tr key={f.id}><td style={{ fontSize: 12, padding: 4 }}>{f.facilityNo}</td><td style={{ fontSize: 12, padding: 4 }}>{f.name}</td><td style={{ fontSize: 12, padding: 4 }}>{f.type}</td><td style={{ fontSize: 12, padding: 4 }}>{d.zones.rows.find(z => z.id === f.zoneId)?.name || '—'}</td><td style={{ fontSize: 12, padding: 4, color: conditionColor(f.condition) }}>{f.condition}</td><td style={{ fontSize: 12, padding: 4 }}>{f.nextService || '—'}</td></tr>)}
                    {!profileRows.facilities.length && <tr><td colSpan={6} style={{ fontSize: 12, color: 'var(--text-sub)', padding: 8 }}>No facilities recorded.</td></tr>}</tbody></table>
              </Panel>
            </div>
          )}

          {profileTab === 'Assets' && (
            <Panel title={`Destination assets (${profileRows.assets.length})`} action={<button className="btn-sm" onClick={() => setQuick('asset')}>+ Add asset</button>}>
              <table style={{ width: '100%' }}><thead><tr>{['Code', 'Asset', 'Category', 'Condition', 'Status', 'Replacement value'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 12, padding: 4 }}>{h}</th>)}</tr></thead>
                <tbody>{profileRows.assets.map(a => <tr key={a.id}><td style={{ fontSize: 12, padding: 4 }}>{a.assetNo}</td><td style={{ fontSize: 12, padding: 4 }}>{a.name}</td><td style={{ fontSize: 12, padding: 4 }}>{a.category}</td><td style={{ fontSize: 12, padding: 4, color: conditionColor(a.condition) }}>{a.condition}</td><td style={{ padding: 4 }}><EvBadge s={a.status} /></td><td style={{ fontSize: 12, padding: 4 }}>{formatMoney(toNum(a.replacementValue))}</td></tr>)}
                  {!profileRows.assets.length && <tr><td colSpan={6} style={{ fontSize: 12, color: 'var(--text-sub)', padding: 8 }}>No destination assets recorded.</td></tr>}</tbody></table>
            </Panel>
          )}

          {profileTab === 'Maintenance History' && (
            <Panel title="Work order history" action={<button className="btn-sm" onClick={() => ctx.goto('maintenance')}>Open maintenance</button>}>
              <table style={{ width: '100%' }}><thead><tr>{['WO', 'Scope', 'Assigned', 'Scheduled', 'Status', 'Actual cost'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 12, padding: 4 }}>{h}</th>)}</tr></thead>
                <tbody>{profileRows.wos.map(w => <tr key={w.id}><td style={{ fontSize: 12, padding: 4 }}>{w.workOrderNo}</td><td style={{ fontSize: 12, padding: 4 }}>{String(w.scopeOfWork || '').slice(0, 60)}</td><td style={{ fontSize: 12, padding: 4 }}>{w.assignedTo}</td><td style={{ fontSize: 12, padding: 4 }}>{w.scheduledStart || '—'}</td><td style={{ padding: 4 }}><EvBadge s={w.status} /></td><td style={{ fontSize: 12, padding: 4 }}>{formatMoney(toNum(w.actualCost))}</td></tr>)}
                  {!profileRows.wos.length && <tr><td colSpan={6} style={{ fontSize: 12, color: 'var(--text-sub)', padding: 8 }}>No work orders for this destination.</td></tr>}</tbody></table>
            </Panel>
          )}

          {profileTab === 'Maintenance Reports' && (
            <Panel title="Completion reports">
              {profileRows.wos.filter(w => w.completionReport || w.status === 'Closed').length ? profileRows.wos.filter(w => w.completionReport || w.status === 'Closed').map(w => (
                <div key={w.id} style={{ borderBottom: '1px solid var(--border-color, var(--fac-line))', padding: '6px 0' }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{w.workOrderNo} · {w.actualEnd || w.updatedDate}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{w.completionReport || w.technicalNotes || 'No narrative recorded.'}</div>
                  <div style={{ fontSize: 12 }}>Actual {formatMoney(toNum(w.actualCost))} · Approved {formatMoney(toNum(w.approvedCost))}</div>
                </div>
              )) : <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No completed maintenance reports.</div>}
            </Panel>
          )}

          {profileTab === 'Modifications' && (
            <Panel title="Modification projects" action={<button className="btn-sm" onClick={() => ctx.goto('modifications')}>Open module</button>}>
              {profileRows.mods.map(m => <div key={m.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{m.modNo} · {String(m.proposedWork || '').slice(0, 70)} <EvBadge s={m.status} /> <span style={{ color: 'var(--text-sub)' }}>{m.progress || 0}%</span></div>)}
              {!profileRows.mods.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No modification projects.</div>}
            </Panel>
          )}

          {profileTab === 'Inspections' && (
            <Panel title="Inspection history" action={<button className="btn-sm" onClick={() => ctx.goto('inspections')}>Open module</button>}>
              {profileRows.inspections.map(i => <div key={i.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{i.inspectionNo} · {i.inspectionType} · {i.inspectionDate} <EvBadge s={i.result} /></div>)}
              {!profileRows.inspections.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No inspections recorded.</div>}
            </Panel>
          )}

          {profileTab === 'Rangers' && (
            <Panel title="Ranger assignments" action={<button className="btn-sm" onClick={() => ctx.goto('rangers')}>Open module</button>}>
              {profileRows.assignments.map(a => <div key={a.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{a.assignmentNo} · {a.rangerName} · {a.type} · {a.scheduledDate} <EvBadge s={a.status} /></div>)}
              {!profileRows.assignments.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No ranger assignments for this destination.</div>}
            </Panel>
          )}

          {profileTab === 'Contractors' && (
            <Panel title="Contractor assignments" action={<button className="btn-sm" onClick={() => ctx.goto('contractors')}>Open module</button>}>
              {profileRows.contractors.map(a => <div key={a.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{a.assignmentNo} · {a.contractorName} · {a.serviceCategory} · {formatMoney(toNum(a.agreedRate))} <EvBadge s={a.status} /></div>)}
              {!profileRows.contractors.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No contractor assignments.</div>}
            </Panel>
          )}

          {profileTab === 'Budget & Charges' && (
            <div>
              <Panel title="Budget lines" action={<button className="btn-sm" onClick={() => ctx.goto('budget')}>Open budget</button>}>
                {profileRows.budgets.map(b => <div key={b.id} style={{ fontSize: 12, padding: '4px 0', display: 'flex', gap: 8, borderBottom: '1px solid var(--border-color, var(--fac-line))' }}><span style={{ flex: 1 }}>{b.budgetNo} · {b.category}</span><span>{formatMoney(toNum(b.revised || b.planned))}</span><EvBadge s={b.status} /></div>)}
                {!profileRows.budgets.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No budget allocated.</div>}
              </Panel>
              <div style={{ height: 8 }} />
              <Panel title="Costs and invoices" action={<button className="btn-sm" onClick={() => ctx.goto('finance')}>Open finance</button>}>
                {profileRows.costs.map(c => <div key={c.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{c.costNo} · {c.category} · {formatMoney(toNum(c.amount))} <EvBadge s={c.paymentStatus} /></div>)}
                {profileRows.invoices.map(i => <div key={i.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{i.invoiceNo} · {i.vendor} · {formatMoney(toNum(i.amount))} <EvBadge s={i.status} /></div>)}
                {!profileRows.costs.length && !profileRows.invoices.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No charges recorded.</div>}
              </Panel>
            </div>
          )}

          {profileTab === 'Warnings & Safety' && (
            <Panel title="Safety warnings" action={<button className="btn-sm" onClick={() => ctx.goto('warnings')}>Open module</button>}>
              {profileRows.warnings.map(w => <div key={w.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{w.warningNo} · {w.riskDescription} <EvBadge s={w.severity} /> <EvBadge s={w.status} /></div>)}
              {!profileRows.warnings.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No warnings recorded.</div>}
            </Panel>
          )}

          {profileTab === 'Incidents' && (
            <Panel title="Incidents" action={<button className="btn-sm" onClick={() => ctx.goto('incidents')}>Open module</button>}>
              {profileRows.incidents.map(i => <div key={i.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{i.incidentNo} · {i.type} · {i.dateTime} <EvBadge s={i.severity} /> <EvBadge s={i.status} /></div>)}
              {!profileRows.incidents.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No incidents recorded.</div>}
            </Panel>
          )}

          {profileTab === 'Documents' && (
            <Panel title="Documents & photographs" action={<button className="btn-sm" onClick={() => ctx.goto('documents')}>Open module</button>}>
              {profileRows.documents.map(doc => <div key={doc.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{doc.documentNo} · {doc.name} · {doc.category} {doc.expiryDate ? `· expires ${doc.expiryDate}` : ''}</div>)}
              {!profileRows.documents.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No documents linked.</div>}
            </Panel>
          )}

          {profileTab === 'Calendar' && (
            <Panel title="Destination calendar" action={<button className="btn-sm" onClick={() => ctx.goto('calendar')}>Open calendar</button>}>
              {[
                ...profileRows.schedules.map(s => ({ id: s.id, date: s.nextDue, label: `Preventive: ${s.checklist}` })),
                ...profileRows.inspections.map(i => ({ id: i.id, date: i.nextInspectionDate || i.inspectionDate, label: `Inspection: ${i.inspectionType}` })),
                ...profileRows.wos.filter(w => w.scheduledStart).map(w => ({ id: w.id, date: w.scheduledStart, label: `Work order ${w.workOrderNo}` })),
                ...profileRows.mods.map(m => ({ id: m.id, date: m.completionDate || m.projectSchedule?.slice(0, 10) || '', label: `Modification ${m.modNo}` })),
              ].filter(x => x.date).sort((a, b) => String(a.date).localeCompare(String(b.date))).map(x => (
                <div key={x.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>{x.date} · {x.label}</div>
              ))}
            </Panel>
          )}

          {profileTab === 'Audit' && (
            <Panel title="Activity and audit history">
              {profileRows.audit.map(a => <div key={a.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}><strong>{a.action}</strong> · {a.user} · {a.date}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{a.details}</div></div>)}
              {!profileRows.audit.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No audit entries for this destination yet.</div>}
            </Panel>
          )}
        </Modal>
      )}

      {quick && profile && (
        <RecordForm title={quick === 'zone' ? 'Add zone' : quick === 'facility' ? 'Add facility' : 'Add destination asset'}
          fields={quickFields} initial={{ status: 'Active', condition: 'Good' }} onSubmit={saveQuick} onClose={() => setQuick(null)} width={650} />
      )}
    </div>
  );
}
