'use client';

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { IT_APP_TYPES } from '@/data/it';
import { useIt, uid, nowStr, today, nextRef } from './shared';
import type { ITApplication, ITCertificate, ITIntegration, ITTicket } from './shared';
import { useItAssets } from './AssetsView';
import DigitalView from './DigitalView';
import StaffStatusWindow from './StaffStatusWindow';

/*
 * IT · Services & Status in the approved design (08-IT--services.html).
 * Each row is a service from the applications register (it_applications).
 * Uptime is the figure IT records from the monitoring report; nothing is
 * invented when it has not been recorded. SSL and integration numbers come
 * from the certificates and integrations registers; incidents from tickets
 * that name the service.
 */

interface Row {
  id: string;
  name: string;
  ref: string;
  owner: string;
  uptime: string;
  users: string;
  depends: string;
  lastIncident: string;
  stage: string;
  app: ITApplication;
}

const STAGE: Record<string, string> = { Live: 'Working', Degraded: 'Slow', Down: 'Down', 'Under Maintenance': 'Maintenance', Planned: 'Planned', Retired: 'Retired' };
const TO_STATUS: Record<string, string> = { Working: 'Live', Slow: 'Degraded', Down: 'Down', Maintenance: 'Under Maintenance' };
const TONE: Record<string, Tone> = { Working: 'ok', Slow: 'at', Down: 'cr', Maintenance: 'in', Planned: 'nu', Retired: 'nu' };
const DAY = 86_400_000;
const ms = (d?: string | null) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).getTime() : NaN);
const shortDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const num = (v?: string) => { const n = parseFloat(String(v ?? '').replace('%', '')); return Number.isFinite(n) ? n : NaN; };
const deps = (a: ITApplication) => String(a.dependsOn || '').split(',').map(s => s.trim()).filter(Boolean);

/* Tickets linked to the service: the asset field names it or its ref, or the title names it as a whole word. */
function ticketsFor(a: ITApplication, tickets: ITTicket[]) {
  const n = a.name.trim().toLowerCase();
  if (!n) return [];
  const word = new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i');
  return tickets.filter(t => {
    const asset = String(t.assetRef || '').trim().toLowerCase();
    return asset === n || asset === a.appNo.toLowerCase() || word.test(String(t.title || ''));
  });
}

export default function ServicesV2() {
  const it = useIt();
  const appsDs = it.datasets.apps;
  const apps = appsDs.rows as ITApplication[];
  const tickets = it.datasets.tickets.rows as ITTicket[];
  const certs = it.datasets.certs.rows as ITCertificate[];
  const integrations = it.datasets.integrations.rows as ITIntegration[];
  const devices = useItAssets().rows;
  const [showRegisters, setShowRegisters] = useState(false);
  const [staffView, setStaffView] = useState(false);

  const rows = useMemo<Row[]>(() => apps.filter(a => a.serviceStatus !== 'Retired').map(a => {
    const last = ticketsFor(a, tickets).map(t => t.createdDate).filter(Boolean).sort().pop() || '';
    return {
      id: a.id, name: a.name, ref: a.appNo, owner: a.technicalOwner || a.businessOwner || '—',
      uptime: Number.isNaN(num(a.uptime30)) ? '—' : `${num(a.uptime30)}%`,
      users: a.usersCount ? Number(a.usersCount).toLocaleString('en-US') : '—',
      depends: deps(a).join(', ') || '—', lastIncident: last ? shortDate(last) : '—',
      stage: STAGE[a.serviceStatus] || a.serviceStatus || 'Working', app: a,
    };
  }), [apps, tickets]);

  const owners = useMemo(() => [...new Set([...it.technicians.filter(t => t !== 'IT Support'), it.currentUser?.name || ''].filter(Boolean))].sort(), [it.technicians, it.currentUser?.name]);

  function save(a: ITApplication, patch: Partial<ITApplication>, what: string) {
    const next = { ...a, ...patch, updatedDate: nowStr() };
    appsDs.setRows(p => p.map(r => (r.id === a.id ? next : r)));
    appsDs.pushRow(next);
    it.audit(what, 'it_applications', a.appNo, String(patch.serviceStatus || patch.statusNote || ''));
  }

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Services & Status',
    purpose: 'IT · the services people use, their uptime, what each depends on, SSL expiry and integrations',
    titleFirst: true,
    crumb: 'Services & Status',
    home: { label: 'IT', href: '/it' },
    icon: 'globe',
    idOf: r => r.id,
    detailRef: r => r.ref,
    detailTitle: r => r.name,
    statusOf: r => r.stage,
    statusTone: TONE,
    searchText: r => [r.name, r.ref, r.owner, r.depends, r.app.appType, r.app.supplier].join(' '),
    listTitle: 'Services',
    listSub: 'Click a row to open it',
    emptyText: 'No services yet',
    columns: [
      { key: 'name', label: 'Service' },
      { key: 'owner', label: 'Owner', kind: 'person', value: r => r.owner },
      { key: 'uptime', label: 'Uptime · 30 days', value: r => r.uptime },
      { key: 'users', label: 'Users', value: r => r.users },
      { key: 'depends', label: 'Depends on', value: r => r.depends },
      { key: 'last', label: 'Last incident', value: r => r.lastIncident },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.stage },
    ],
    kpis: list => {
      const slow = list.filter(r => ['Slow', 'Down'].includes(r.stage)).length;
      const ups = list.map(r => num(r.app.uptime30)).filter(n => !Number.isNaN(n));
      const targets = list.map(r => num(r.app.targetUptime)).filter(n => !Number.isNaN(n));
      const avg = ups.length ? ups.reduce((s, n) => s + n, 0) / ups.length : NaN;
      const target = targets.length ? Math.min(...targets) : NaN;
      const since = Date.now() - 30 * DAY;
      const inc = list.flatMap(r => ticketsFor(r.app, tickets)).filter((t, i, a) => a.findIndex(x => x.id === t.id) === i && ms(t.createdDate) >= since);
      const major = inc.filter(t => Number(t.majorIncident) === 1).length;
      const ssl = certs.filter(c => c.expiryDate && ms(c.expiryDate) <= Date.now() + 60 * DAY && c.renewalStatus !== 'Renewed').sort((a, b) => ms(a.expiryDate) - ms(b.expiryDate));
      const errs = integrations.filter(i => i.status === 'Failing' || !!i.lastError);
      return [
        { label: 'Services', value: String(list.length), note: list.length ? (slow ? `${slow} slow or down now` : 'All working') : 'No services yet', tone: slow ? 'at' : 'ok', icon: 'globe' },
        { label: 'Average uptime', value: Number.isNaN(avg) ? '—' : `${avg.toFixed(avg >= 99.95 ? 2 : 1)}%`, note: Number.isNaN(avg) ? 'No uptime recorded yet' : Number.isNaN(target) ? 'No target set' : `Target ${target}%`, tone: Number.isNaN(avg) ? 'nu' : !Number.isNaN(target) && avg < target ? 'at' : 'ok', icon: 'chart' },
        { label: 'Incidents · 30 days', value: String(inc.length), note: inc.length ? `${major} major` : 'None linked to a service', tone: major ? 'cr' : inc.length ? 'at' : 'ok', icon: 'alert' },
        { label: 'SSL expiring · 60 days', value: String(ssl.length), note: ssl[0] ? ssl[0].name : certs.length ? 'None due' : 'No certificates recorded', tone: ssl.length ? 'at' : 'ok', icon: 'lock' },
        { label: 'Integration errors', value: String(errs.length), note: errs[0] ? `${errs[0].name}${errs[0].lastError ? ' · error' : ' failing'}` : integrations.length ? 'All connected' : 'No integrations recorded', tone: errs.length ? 'cr' : 'ok', icon: 'share' },
        { label: 'Monitored items', value: String(devices.length), note: 'IT equipment in the register', tone: 'nu', icon: 'monitor' },
      ];
    },
    panels: list => {
      const withUp = list.filter(r => !Number.isNaN(num(r.app.uptime30))).sort((a, b) => num(b.app.uptime30) - num(a.app.uptime30));
      const count = new Map<string, Row[]>();
      list.forEach(r => deps(r.app).forEach(d => count.set(d, [...(count.get(d) || []), r])));
      const [top, users] = [...count.entries()].sort((a, b) => b[1].length - a[1].length)[0] || ['', []];
      const minTarget = list.map(r => num(r.app.targetUptime)).filter(n => !Number.isNaN(n));
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="chart" size={19} /></span>
              <div><h3>Uptime · 30 days</h3><p>{minTarget.length ? `Target ${Math.min(...minTarget)}%` : 'From the monitoring report IT records'}</p></div>
            </header>
            {withUp.length ? withUp.slice(0, 6).map(r => {
              const u = num(r.app.uptime30); const t = num(r.app.targetUptime);
              const tone = !Number.isNaN(t) && u < t ? (u < t - 0.5 ? 'cr' : 'at') : 'ok';
              const w = Math.max(4, Math.min(100, Math.round((u - 90) * 10)));
              return (
                <div className="hbar" key={r.id}>
                  <span>{`${r.name} · ${u}%`}</span>
                  <div><i className={tone} style={{ width: `${w}%` }} /></div>
                  <b>{`${w}%`}</b>
                </div>
              );
            }) : <dl className="dlg rdl"><dt>No uptime recorded yet</dt><dd>Use Post status update on a service to add it</dd></dl>}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="share" size={19} /></span>
              <div><h3>{top ? `If ${top} stops, these stop too` : 'What each service depends on'}</h3><p>From the services register</p></div>
            </header>
            <dl className="dlg rdl">
              {top ? users.map(r => (
                <div key={r.id} style={{ display: 'contents' }}>
                  <dt>{r.name}</dt>
                  <dd>{r.app.statusNote || `${r.users === '—' ? 'Users' : `${r.users} users`} affected`}</dd>
                </div>
              )) : <><dt>No dependencies recorded</dt><dd>Add them with Update service</dd></>}
            </dl>
          </article>
        </>
      );
    },
    tabs: ['Working', 'Slow', 'Down', 'Maintenance'].map(s => ({ label: s, match: (r: Row) => r.stage === s })),
    filters: [
      { key: 'owner', label: 'Owner', value: r => r.owner },
      { key: 'type', label: 'Type', value: r => r.app.appType || '—' },
    ],
    flow: ['Working', 'Slow', 'Down', 'Maintenance'],
    extraButtons: [
      { label: 'Staff status page', icon: 'globe', run: () => setStaffView(true) },
      ...(it.isItAdmin ? [{ label: 'All registers', icon: 'list' as const, run: () => setShowRegisters(true) }] : []),
    ],
    actions: [
      { label: 'Post status update', tone: 'primary', show: () => it.isItAdmin,
        ask: {
          title: 'Status update', submit: 'Post update', note: 'Every employee can read this status and note on the IT page.',
          fields: [
            { name: 'stage', label: 'Status', kind: 'select', options: ['Working', 'Slow', 'Down', 'Maintenance'], required: true },
            { name: 'note', label: 'What people should know', kind: 'textarea', required: true },
            { name: 'uptime', label: 'Uptime · 30 days % (from the monitoring report)' },
          ],
          initial: r => ({ stage: ['Working', 'Slow', 'Down', 'Maintenance'].includes(r.stage) ? r.stage : 'Working', uptime: r.app.uptime30 || '' }),
        },
        run: (r, v) => {
          const up = num(v?.uptime);
          if (v?.uptime && (Number.isNaN(up) || up < 0 || up > 100)) { it.toast('Uptime must be a number from 0 to 100.'); return; }
          save(r.app, { serviceStatus: TO_STATUS[v?.stage || 'Working'], statusNote: v?.note || '', statusAt: nowStr(), ...(v?.uptime ? { uptime30: String(up) } : {}) }, 'service status posted');
          if (['Slow', 'Down'].includes(v?.stage || '')) it.notify('IT Service Status', `${r.name}: ${v?.stage}`, v?.note || '', r.ref, 'digital');
        } },
      { label: 'Mark maintenance', show: r => it.isItAdmin && r.stage !== 'Maintenance',
        ask: { title: 'Mark maintenance', submit: 'Confirm', note: 'Every employee can read this reason on the IT page.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => save(r.app, { serviceStatus: 'Under Maintenance', statusNote: v?.reason || '', statusAt: nowStr() }, 'service maintenance') },
      { label: 'Update service', show: () => it.isItAdmin,
        ask: {
          title: 'Update service', submit: 'Save',
          fields: [
            { name: 'owner', label: 'Owner', kind: 'select', options: owners, required: true },
            { name: 'depends', label: 'Depends on (comma separated)' },
            { name: 'users', label: 'Users' },
            { name: 'target', label: 'Target uptime %' },
          ],
          initial: r => ({ owner: r.app.technicalOwner || '', depends: r.app.dependsOn || '', users: r.app.usersCount || '', target: r.app.targetUptime || '' }),
        },
        run: (r, v) => save(r.app, { technicalOwner: v?.owner || r.app.technicalOwner, dependsOn: v?.depends || '', usersCount: v?.users ? String(parseInt(v.users, 10) || '') : '', targetUptime: v?.target ? String(num(v.target) || '') : '' }, 'service updated') },
    ],
    canEdit: () => false,
    canDelete: () => 'Retire a service from All registers so its history stays.',
    history: r => [
      ...(r.app.statusAt ? [{ title: `${r.stage}${r.app.statusNote ? ` · ${r.app.statusNote}` : ''}`, meta: r.app.statusAt }] : []),
      ...ticketsFor(r.app, tickets).slice(0, 8).map(t => ({ title: `${t.ticketNo || t.id} · ${t.title}`, meta: `${t.priority} · ${t.status} · ${t.createdDate}` })),
      { title: 'Registered', meta: `${r.app.createdBy || '—'} · ${r.app.createdDate}` },
    ],
    more: r => [
      ['Type', r.app.appType || '—'], ['Hosting', r.app.hosting || '—'], ['Supplier', r.app.supplier || '—'],
      ['Criticality', r.app.criticality || '—'], ['Target uptime', r.app.targetUptime ? `${r.app.targetUptime}%` : '—'],
      ['Latest note', r.app.statusNote || '—'], ['Contract ends', r.app.contractExpiry || '—'],
      ['Certificates', certs.filter(c => c.appRef === r.app.id || c.appRef === r.app.name).map(c => `${c.name} · ${c.expiryDate || '—'}`).join(', ') || '—'],
    ],
    createLabel: 'Add service',
    ...(it.isItAdmin ? {
      onCreate: () => {},
      form: {
        title: 'Add service',
        sections: [{
          legend: 'Service',
          fields: [
            { name: 'name', label: 'Name', required: true, wide: true },
            { name: 'owner', label: 'Owner', kind: 'select' as const, options: owners, required: true },
            { name: 'type', label: 'Type', kind: 'select' as const, options: IT_APP_TYPES, required: true },
            { name: 'depends', label: 'Depends on', required: true, wide: true },
            { name: 'users', label: 'Users', required: true },
            { name: 'target', label: 'Target uptime %', required: true },
          ],
        }],
        submit: 'Save',
        hint: () => <p className="fnote"><Icon name="info" size={15} />Depends on: list servers or other services, separated by commas (for example SRV-04, payment gateway).</p>,
        onSubmit: (v: Record<string, string>) => {
          const t = num(v.target);
          if (Number.isNaN(t) || t <= 0 || t > 100) { it.toast('Target uptime must be a number up to 100.'); return; }
          const appNo = nextRef(apps as unknown as Record<string, unknown>[], 'appNo', 'APP-');
          const row: ITApplication = {
            id: `ITAPP-${uid()}`, appNo, name: v.name.trim(), appType: v.type, businessOwner: '', technicalOwner: v.owner,
            dept: 'IT', environment: 'Production', hosting: '', supplier: '', criticality: 'Medium', dataClassification: 'Internal',
            serviceStatus: 'Live', contractExpiry: '', supportInfo: '', relatedAssets: [], createdBy: it.currentUser?.username || '',
            createdDate: today(), updatedDate: nowStr(), notes: '', dependsOn: v.depends.trim(),
            usersCount: String(parseInt(v.users, 10) || ''), targetUptime: String(t),
          };
          appsDs.setRows(p => [row, ...p]); appsDs.pushRow(row);
          it.audit('service added', 'it_applications', appNo, row.name);
        },
      },
    } : {}),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, tickets, certs, integrations, devices.length, owners]);

  return (
    <>
      <ProtoV2 label="Services & Status">
        <PageV2 config={config} rows={rows} />
        {staffView ? <StaffStatusWindow onClose={() => setStaffView(false)} /> : null}
      </ProtoV2>
      {showRegisters ? createPortal(
        <div className="modal-overlay" onClick={() => setShowRegisters(false)}>
          <div className="modal" style={{ maxWidth: 1100, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>Applications, integrations and releases</strong>
              <button type="button" className="btn-sm" onClick={() => setShowRegisters(false)}>Close</button>
            </div>
            <DigitalView />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
