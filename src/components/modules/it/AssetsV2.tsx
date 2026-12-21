'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { canAccessAssets } from '@/lib/access-policy';
import { IT_PATCH_STATES } from '@/lib/it-workflow';
import { useIt, uid, today, formatMoney } from './shared';
import type { ITLicence } from './shared';
import { useItAssets } from './AssetsView';
import type { ItAssetRow } from './AssetsView';

/*
 * IT · Devices & Licences in the approved design (08-IT--assets.html).
 * Devices are the shared `assets` register (IT equipment only); licences are
 * the IT-owned `it_licences` register. IT records patch state and when a
 * device was last seen (there is no network scanner). Owner and status
 * changes (assign, repair, missing, retire) use the Assets team's own
 * actions, so they show only for users with Assets access.
 */

interface Item {
  id: string;
  kind: 'Device' | 'Licence';
  name: string;
  tag: string;
  type: string;
  who: string;
  site: string;
  patch: string;
  renew: string;
  renewDate: string;
  seen: string;
  seenDays: number | null;
  stage: string;
  status: string;
  asset?: ItAssetRow;
  lic?: ITLicence;
}

const DAY = 86_400_000;
const TONE: Record<string, Tone> = {
  'In use': 'ok', 'In stock': 'in', Repair: 'at', Missing: 'cr', Retired: 'nu', Expired: 'cr', 'Over-allocated': 'cr',
};
const TYPE_RULES: [RegExp, string][] = [
  [/laptop|notebook|macbook|محمول/i, 'Laptop'],
  [/server|خادم|خوادم/i, 'Server'],
  [/router|switch|firewall|access point|wi-?fi|شبك|راوتر/i, 'Network'],
  [/printer|scanner|طابع|ماسح/i, 'Printer'],
  [/ipad|tablet|لوحي/i, 'Tablet'],
  [/phone|iphone|هاتف|جوال/i, 'Phone'],
  [/monitor|screen|display|شاشة/i, 'Monitor'],
  [/computer|desktop|\bpc\b|كمبيوتر|حاسب/i, 'Desktop'],
];
const FORM_TYPES = ['Laptop', 'Desktop', 'Phone', 'Tablet', 'Printer', 'Server', 'Network', 'Licence'];
/* Imported registers hold "yes"/"no" in the user column; those are not names. */
const NOT_A_NAME = new Set(['نعم', 'لا', 'yes', 'no', 'y', 'n', '-']);

const dayStart = (d?: string | null) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).getTime() : NaN);
const todayMs = () => dayStart(today());
const monthYear = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const longDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const typeOf = (a: ItAssetRow) => TYPE_RULES.find(([re]) => re.test(`${a.subcat || ''} ${a.name || ''}`))?.[1] || 'Other';
/* Locations read "City-Building-Floor-Room"; the site is the building. */
const siteOf = (loc?: string | null) => {
  const parts = String(loc || '').split('-').map(s => s.trim()).filter(p => p && !/^0+$/.test(p));
  return parts[1] || parts[0] || '';
};
const personOf = (a: ItAssetRow) => [a.custodian, a.assignedEmp, a.assignedTo]
  .map(v => String(v || '').trim()).find(v => v && !NOT_A_NAME.has(v.toLowerCase())) || '';
const deviceStage = (a: ItAssetRow) => {
  const s = String(a.status || '').toLowerCase();
  if (/repair|maint/.test(s)) return 'Repair';
  if (/lost|missing/.test(s)) return 'Missing';
  if (/retir|dispos/.test(s)) return 'Retired';
  if (/available|stock/.test(s)) return 'In stock';
  return 'In use';
};
const seenText = (days: number | null) => (days === null ? '—' : days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`);

function deviceItem(a: ItAssetRow): Item {
  const seenDays = a.lastSeen ? Math.max(0, Math.round((todayMs() - dayStart(a.lastSeen)) / DAY)) : null;
  const warranty = a.warrantyEnd ? `${monthYear(a.warrantyEnd)}${dayStart(a.warrantyEnd) < todayMs() ? ' · expired' : ''}` : '—';
  const patch = !a.patchStatus ? '—' : a.patchStatus === 'Up to date' ? 'Yes' : `Not patched · ${a.patchStatus.toLowerCase()}`;
  const stage = deviceStage(a);
  return {
    id: a.id, kind: 'Device', name: a.name, tag: a.assetTag || a.id, type: typeOf(a),
    who: personOf(a) || siteOf(a.location) || '—', site: siteOf(a.location),
    patch, renew: warranty, renewDate: a.warrantyEnd || '', seen: seenText(seenDays), seenDays,
    stage: stage === 'In use' && seenDays !== null && seenDays > 30 ? 'Missing' : stage,
    status: String(a.status || ''), asset: a,
  };
}

function licenceItem(l: ITLicence): Item {
  const expired = !!l.renewalDate && dayStart(l.renewalDate) < todayMs();
  const over = Number(l.qtyAllocated) > Number(l.qtyPurchased);
  return {
    id: l.id, kind: 'Licence', name: l.name, tag: l.contractRef || l.id, type: 'Licence',
    who: `${Number(l.qtyAllocated) || 0} of ${Number(l.qtyPurchased) || 0} used`, site: '',
    patch: '—', renew: l.renewalDate ? `Renews ${longDate(l.renewalDate)}` : '—', renewDate: l.renewalDate || '',
    seen: '—', seenDays: null, stage: expired ? 'Expired' : over ? 'Over-allocated' : 'In use',
    status: l.complianceStatus || '', lic: l,
  };
}

export default function AssetsV2() {
  const it = useIt();
  const erp = useERP();
  const assetsDs = useItAssets();
  const licDs = it.datasets.licences;
  const canAssets = canAccessAssets(it.currentUser);
  const canDeleteLicence = ['super admin', 'manager'].includes(String(it.currentUser?.role || '').toLowerCase());

  const rows = useMemo<Item[]>(() => [
    ...assetsDs.rows.map(deviceItem),
    ...(licDs.rows as ITLicence[]).map(licenceItem),
  ], [assetsDs.rows, licDs.rows]);

  const people = useMemo(() => [...new Set(erp.employees.map(e => e.name).filter(Boolean))].sort(), [erp.employees]);

  /* IT details go through the IT workflow, which checks nobody changed them meanwhile. */
  async function saveIt(item: Item, fields: Record<string, string>) {
    const a = item.asset;
    if (!a) return;
    const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => String((a as unknown as Record<string, unknown>)[k] ?? '') !== v));
    if (!Object.keys(changed).length) { it.toast('Nothing changed.'); return; }
    const patch = await it.workflow({ kind: 'asset', id: a.id, action: 'Update IT details', fields: changed, previous: a });
    if (patch) assetsDs.setRows(prev => prev.map(r => (r.id === a.id ? { ...r, ...changed } : r)));
  }

  /* Owner and status changes are the Assets team's own actions. */
  async function assetOp(item: Item, body: Record<string, unknown>, done: string) {
    const res = await apiFetch('/api/assets/ops', { method: 'POST', body: JSON.stringify({ id: item.id, ...body }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) as Record<string, unknown> : {};
    if (!res || !res.ok) { it.toast(String(data.error || 'The Assets register did not accept this change.')); return; }
    const next = (data.asset || data) as Record<string, unknown>;
    assetsDs.setRows(prev => prev.map(r => (r.id === item.id ? {
      ...r, status: String(next.status ?? r.status), custodian: (next.custodian as string) ?? r.custodian, location: (next.location as string) ?? r.location,
    } : r)));
    it.audit(done, 'assets', item.tag, String(body.reason || body.custodian || ''));
    it.toast(done);
  }

  function saveLicence(l: ITLicence, patch: Partial<ITLicence>, what: string) {
    const next = { ...l, ...patch };
    next.complianceStatus = Number(next.qtyAllocated) > Number(next.qtyPurchased) ? 'Over-allocated' : 'Compliant';
    licDs.setRows(prev => prev.map(x => (x.id === l.id ? next : x)));
    licDs.pushRow(next);
    it.audit(what, 'it_licences', l.name, `${next.qtyAllocated}/${next.qtyPurchased}`);
  }

  async function createDevice(v: Record<string, string>) {
    let files: { name: string; size: number; data: string }[] = [];
    try { files = JSON.parse(v.invoice || '[]'); } catch { files = []; }
    const asset = {
      id: `AST-${uid()}`, name: v.name.trim(), cat: 'IT Equipment', subcat: v.type, serialNo: v.serial.trim(),
      custodian: v.assignee || '', location: v.site || '', warrantyEnd: v.warranty || '',
      status: v.assignee ? 'Issued' : 'Available', condition: 'Good', createdAt: new Date().toISOString(),
      files: JSON.stringify(files.map(f => ({ name: f.name, size: f.size, data: f.data }))),
    };
    const res = await apiFetch('/api/assets/ops', { method: 'POST', body: JSON.stringify({ action: 'create', asset }) }).catch(() => null);
    if (!res || !res.ok) { it.toast('The Assets register did not accept this device.'); return; }
    assetsDs.setRows(prev => [{ ...asset, dept: '', assetTag: '', manufacturer: '', model: '' } as ItAssetRow, ...prev]);
    it.audit('device added', 'assets', asset.id, asset.name);
    it.toast('Device added');
  }

  function createLicence(v: Record<string, string>) {
    const bought = Math.max(0, Math.round(Number(v.seats) || 0));
    const l: ITLicence = {
      id: `ITLIC-${uid()}`, name: v.name.trim(), licenceType: 'Subscription', qtyPurchased: bought, qtyAllocated: 0,
      vendor: '', contractRef: v.serial.trim(), renewalDate: v.warranty || '', subscriptionCost: 0,
      complianceStatus: 'Compliant', notes: '', createdBy: it.currentUser?.username || '', createdDate: today(),
    };
    licDs.setRows(prev => [l, ...prev]);
    licDs.pushRow(l);
    it.audit('licence registered', 'it_licences', l.name, `${bought} seats`);
  }

  const config = useMemo<PageConfig<Item>>(() => ({
    title: 'Devices & Licences',
    purpose: 'IT · devices found on the network, who has them, patches, warranty, and software licences used vs bought',
    titleFirst: true,
    crumb: 'Devices & Licences',
    home: { label: 'IT', href: '/it' },
    icon: 'monitor',
    idOf: r => r.id,
    detailRef: r => r.tag,
    detailTitle: r => r.name,
    statusOf: r => r.status || r.stage,
    stageOf: r => r.stage,
    statusTone: TONE,
    dateOf: r => r.renewDate || undefined,
    searchText: r => [r.name, r.tag, r.type, r.who, r.asset?.serialNo, r.asset?.model, r.asset?.manufacturer, r.asset?.location, r.lic?.vendor].join(' '),
    listTitle: 'Devices and licences',
    listSub: 'Click a row to open it',
    emptyText: assetsDs.error || 'No devices or licences yet',
    columns: [
      { key: 'name', label: 'Item' },
      { key: 'tag', label: 'Tag', kind: 'ref', value: r => r.tag },
      { key: 'type', label: 'Type', value: r => r.type },
      { key: 'who', label: 'User / site', value: r => r.who },
      { key: 'patch', label: 'Patched', value: r => r.patch },
      { key: 'renew', label: 'Warranty / renewal', value: r => r.renew },
      { key: 'seen', label: 'Seen', value: r => r.seen },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.stage },
    ],
    kpis: list => {
      const devices = list.filter(r => r.kind === 'Device' && r.stage !== 'Retired');
      const seenWeek = devices.filter(r => r.seenDays !== null && r.seenDays <= 7).length;
      const checked = devices.filter(r => r.asset?.patchStatus);
      const upToDate = checked.filter(r => r.asset?.patchStatus === 'Up to date').length;
      const ended = devices.filter(r => r.renewDate && dayStart(r.renewDate) < todayMs()).length;
      const noWarranty = devices.filter(r => !r.renewDate).length;
      const missing = devices.filter(r => r.stage === 'Missing').length;
      const lics = list.filter(r => r.kind === 'Licence').map(r => r.lic as ITLicence);
      const bought = lics.reduce((s, l) => s + (Number(l.qtyPurchased) || 0), 0);
      const used = lics.reduce((s, l) => s + (Number(l.qtyAllocated) || 0), 0);
      const soon = lics.filter(l => l.renewalDate && dayStart(l.renewalDate) >= todayMs() && dayStart(l.renewalDate) <= todayMs() + 90 * DAY);
      const soonCost = soon.reduce((s, l) => s + (Number(l.subscriptionCost) || 0), 0);
      return [
        { label: 'Devices', value: devices.length.toLocaleString('en-GB'), note: seenWeek ? `${seenWeek} seen this week` : 'No network checks recorded yet', tone: 'in', icon: 'monitor', tab: 'All' },
        { label: 'Patched', value: checked.length ? `${Math.round((upToDate / checked.length) * 100)}%` : '—', note: checked.length ? `${checked.length} of ${devices.length} checked · ${checked.length - upToDate} behind` : 'No patch checks recorded yet', tone: checked.length && upToDate < checked.length ? 'at' : 'ok', icon: 'shield', tab: 'Not patched' },
        { label: 'Warranty ended', value: String(ended), note: noWarranty ? `${noWarranty} with no warranty date` : 'All warranty dates recorded', tone: ended ? 'at' : 'ok', icon: 'alert' },
        { label: 'Missing devices', value: String(missing), note: 'Not seen 30+ days', tone: missing ? 'cr' : 'ok', icon: 'search', tab: 'Missing' },
        { label: 'Licences used', value: bought ? `${Math.round((used / bought) * 100)}%` : '—', note: bought ? `${Math.max(0, bought - used)} spare seat${bought - used === 1 ? '' : 's'}` : 'No licences recorded yet', tone: used > bought ? 'cr' : 'ok', icon: 'key', tab: 'Licence' },
        { label: 'Licence renewals · 90 days', value: String(soon.length), note: !soon.length ? 'None due' : soonCost ? formatMoney(soonCost) : 'Cost not recorded', tone: soon.length ? 'at' : 'ok', icon: 'cal' },
      ];
    },
    panels: list => {
      const lics = list.filter(r => r.kind === 'Licence').map(r => r.lic as ITLicence)
        .filter(l => Number(l.qtyPurchased) > 0)
        .sort((a, b) => Number(b.qtyPurchased) - Number(a.qtyPurchased)).slice(0, 6);
      const now = new Date().getUTCFullYear();
      const ages = { 'Under 2 years': 0, '2–4 years': 0, '4–5 years': 0, 'Over 5 years': 0 };
      let unknown = 0;
      list.filter(r => r.kind === 'Device' && r.stage !== 'Retired').forEach(r => {
        const y = Number(String(r.asset?.purchaseDate || r.asset?.purchaseYear || '').slice(0, 4));
        if (!y) { unknown += 1; return; }
        const age = now - y;
        if (age < 2) ages['Under 2 years'] += 1; else if (age < 4) ages['2–4 years'] += 1; else if (age < 5) ages['4–5 years'] += 1; else ages['Over 5 years'] += 1;
      });
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="key" size={19} /></span>
              <div><h3>Licences used vs bought</h3><p>Free seats save money at renewal</p></div>
            </header>
            {lics.length ? lics.map(l => {
              const pct = Math.round((Number(l.qtyAllocated) / Number(l.qtyPurchased)) * 100);
              return (
                <div className="hbar" key={l.id}>
                  <span>{l.name} · {l.qtyAllocated} / {l.qtyPurchased}</span>
                  <div><i className={pct > 100 ? 'cr' : pct >= 90 ? 'at' : 'ok'} style={{ width: `${Math.min(100, Math.max(4, pct))}%` }} /></div>
                  <b>{pct}%</b>
                </div>
              );
            }) : <dl className="dlg rdl"><dt>No licences recorded yet</dt><dd>Add one with Add device, type Licence</dd></dl>}
          </article>
          <BarsPanel title="Devices by age" sub={unknown ? `Count · ${unknown} with no purchase date` : 'Count'} icon="chart"
            items={Object.entries(ages).map(([label, value], i) => ({ label, value, tone: (i === 3 ? 'cr' : i === 2 ? 'at' : 'ok') as Tone }))} />
        </>
      );
    },
    tabs: [
      { label: 'Laptop', match: r => r.type === 'Laptop' },
      { label: 'Server', match: r => r.type === 'Server' },
      { label: 'Network', match: r => r.type === 'Network' },
      { label: 'Licence', match: r => r.kind === 'Licence' },
      { label: 'Not patched', match: r => !!r.asset?.patchStatus && r.asset.patchStatus !== 'Up to date' },
      { label: 'Missing', match: r => r.stage === 'Missing' },
    ],
    filters: [
      { key: 'type', label: 'Type', value: r => r.type },
      { key: 'site', label: 'Site', value: r => r.site },
    ],
    flow: ['Ordered', 'In stock', 'Assigned', 'In use', 'Retired'],
    extraButtons: [
      { label: 'Run network scan', icon: 'search', disabledReason: 'No network scanner is connected. Record each check on the device with Record check.' },
      { label: 'Assign to person', icon: 'user', disabledReason: canAssets ? 'Open a device and choose Assign.' : 'The Assets team assigns devices in the Assets register.' },
    ],
    actions: [
      { label: 'Record check', tone: 'primary', show: r => r.kind === 'Device' && it.isItAdmin,
        ask: {
          title: 'Record a device check', submit: 'Save check', note: 'What IT found on the device today.',
          fields: [
            { name: 'patchStatus', label: 'Updates', kind: 'select', options: [...IT_PATCH_STATES], required: true },
            { name: 'lastSeen', label: 'Seen on the network', kind: 'date', required: true },
          ],
          initial: r => ({ patchStatus: r.asset?.patchStatus || 'Up to date', lastSeen: today() }),
        },
        run: (r, v) => saveIt(r, {
          patchStatus: v?.patchStatus || '', lastSeen: v?.lastSeen || today(),
          ...(v?.patchStatus === 'Up to date' ? { patchedDate: today() } : {}),
        }) },
      { label: 'Update IT details', show: r => r.kind === 'Device' && it.isItAdmin,
        ask: {
          title: 'IT details', submit: 'Save details',
          fields: [
            { name: 'manufacturer', label: 'Manufacturer' },
            { name: 'model', label: 'Model' },
            { name: 'serialNo', label: 'Serial' },
            { name: 'warrantyEnd', label: 'Warranty until', kind: 'date' },
            { name: 'nextMaint', label: 'Next service', kind: 'date' },
          ],
          initial: r => ({
            manufacturer: r.asset?.manufacturer || '', model: r.asset?.model || '', serialNo: r.asset?.serialNo || '',
            warrantyEnd: r.asset?.warrantyEnd || '', nextMaint: r.asset?.nextMaint || '',
          }),
        },
        run: (r, v) => saveIt(r, {
          manufacturer: v?.manufacturer || '', model: v?.model || '', serialNo: v?.serialNo || '',
          warrantyEnd: v?.warrantyEnd || '', nextMaint: v?.nextMaint || '',
        }) },
      { label: 'Assign', show: r => r.kind === 'Device' && canAssets && !['Retired', 'Repair'].includes(r.stage),
        ask: {
          title: 'Assign device', submit: 'Assign',
          fields: [
            { name: 'custodian', label: 'Person', kind: 'select', options: people, required: true },
            { name: 'location', label: 'Site' },
          ],
          initial: r => ({ custodian: personOf(r.asset as ItAssetRow), location: r.asset?.location || '' }),
        },
        run: (r, v) => assetOp(r, { action: 'handover', custodian: v?.custodian || '', location: v?.location || '' }, 'Device assigned') },
      { label: 'Send to repair', show: r => r.kind === 'Device' && canAssets && !['Retired', 'Repair'].includes(r.stage),
        ask: { title: 'Send to repair', submit: 'Send', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => assetOp(r, { action: 'repair', reason: v?.reason || '' }, 'Sent to repair') },
      { label: 'Mark missing', show: r => r.kind === 'Device' && canAssets && !['Retired', 'Missing'].includes(deviceStage(r.asset as ItAssetRow)),
        ask: { title: 'Mark device missing', submit: 'Mark missing', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => assetOp(r, { action: 'status', status: 'Lost', reason: v?.reason || '' }, 'Marked missing') },
      { label: 'Retire', tone: 'danger', show: r => r.kind === 'Device' && canAssets && r.stage !== 'Retired',
        ask: { title: 'Retire device', submit: 'Retire', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => assetOp(r, { action: 'status', status: 'Retired', reason: v?.reason || '' }, 'Device retired') },
      { label: 'Update seats', tone: 'primary', show: r => r.kind === 'Licence' && it.isItAdmin,
        ask: {
          title: 'Seats', submit: 'Save seats',
          fields: [
            { name: 'used', label: 'Used', kind: 'number', required: true },
            { name: 'bought', label: 'Bought', kind: 'number', required: true },
          ],
          initial: r => ({ used: String(r.lic?.qtyAllocated ?? 0), bought: String(r.lic?.qtyPurchased ?? 0) }),
        },
        run: (r, v) => saveLicence(r.lic as ITLicence, { qtyAllocated: Math.max(0, Math.round(Number(v?.used) || 0)), qtyPurchased: Math.max(0, Math.round(Number(v?.bought) || 0)) }, 'licence seats updated') },
      { label: 'Renew', show: r => r.kind === 'Licence' && it.isItAdmin,
        ask: {
          title: 'Renew licence', submit: 'Save renewal',
          fields: [
            { name: 'renewalDate', label: 'Renews on', kind: 'date', required: true },
            { name: 'cost', label: 'Yearly cost', kind: 'money' },
          ],
          initial: r => ({ renewalDate: r.lic?.renewalDate || '', cost: String(r.lic?.subscriptionCost || '') }),
        },
        run: (r, v) => saveLicence(r.lic as ITLicence, { renewalDate: v?.renewalDate || '', subscriptionCost: Number(v?.cost) || 0 }, 'licence renewed') },
    ],
    canEdit: () => false,
    canDelete: r => (r.kind === 'Device' ? 'Devices are retired, not deleted. Use Retire.' : canDeleteLicence ? true : 'Only an administrator can delete a licence.'),
    onDelete: async r => {
      if (r.kind !== 'Licence') return;
      const res = await apiFetch(`/api/data?table=it_licences&id=${encodeURIComponent(r.id)}`, { method: 'DELETE' }).catch(() => null);
      if (!res || !res.ok) { it.toast('The licence could not be deleted.'); return; }
      licDs.setRows(prev => prev.filter(l => l.id !== r.id));
      it.audit('licence deleted', 'it_licences', r.name);
    },
    documents: r => {
      if (!r.asset) return [];
      let files: { name: string; size?: number; data?: string }[] = [];
      try { files = JSON.parse(String((r.asset as unknown as Record<string, unknown>).files || '[]')); } catch { files = []; }
      return files.map(f => ({ name: f.name, meta: f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : 'Attached', href: f.data }));
    },
    more: r => (r.kind === 'Device' ? [
      ['Serial', r.asset?.serialNo || '—'],
      ['Make and model', [r.asset?.manufacturer, r.asset?.model].filter(Boolean).join(' ') || '—'],
      ['Location', r.asset?.location || '—'],
      ['Bought', String(r.asset?.purchaseDate || r.asset?.purchaseYear || '—').slice(0, 10)],
      ['Patched on', r.asset?.patchedDate || '—'],
      ['Next service', r.asset?.nextMaint || '—'],
      ['Register status', r.status || '—'],
      ['Owner and status changes', canAssets ? 'Assign, Send to repair, Mark missing and Retire update the Assets register' : 'Made by the Assets team in the Assets register'],
    ] : [
      ['Seats', `${r.lic?.qtyAllocated ?? 0} used of ${r.lic?.qtyPurchased ?? 0} bought`],
      ['Vendor', r.lic?.vendor || '—'],
      ['Contract', r.lic?.contractRef || '—'],
      ['Yearly cost', r.lic?.subscriptionCost ? formatMoney(Number(r.lic.subscriptionCost)) : '—'],
      ['Compliance', r.lic?.complianceStatus || '—'],
    ]),
    createLabel: 'Add device',
    ...(it.isItAdmin ? {
      onCreate: () => {},
      form: {
        title: 'Add device',
        sections: [{
          legend: 'Device',
          fields: [
            { name: 'name', label: 'Name', required: true },
            { name: 'type', label: 'Type', kind: 'select' as const, options: FORM_TYPES, required: true },
            { name: 'serial', label: 'Serial', required: true },
            { name: 'assignee', label: 'Assigned to', kind: 'select' as const, options: people },
            { name: 'site', label: 'Site' },
            { name: 'warranty', label: 'Warranty until', kind: 'date' as const },
            { name: 'seats', label: 'Seats bought (licence)', kind: 'number' as const },
            { name: 'invoice', label: 'Invoice', kind: 'file' as const, wide: true },
          ],
        }],
        submit: 'Save device',
        flowNote: 'Ordered → In stock → Assigned → In use → Retired',
        hint: (v: Record<string, string>) => {
          if (v.type === 'Licence') return <p className="fnote"><Icon name="info" size={15} />A licence goes to the IT licence register. Serial is the licence key or contract, Warranty until is the renewal date.</p>;
          if (v.type && !canAssets) return <p className="fnote"><Icon name="info" size={15} />Devices are added to the Assets register by the Assets team. You can add licences here.</p>;
          return null;
        },
        onSubmit: (v: Record<string, string>) => {
          if (v.type === 'Licence') { createLicence(v); return; }
          if (!canAssets) { it.toast('Devices are added to the Assets register by the Assets team.'); return; }
          void createDevice(v);
        },
      },
    } : {}),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, people, canAssets, canDeleteLicence, assetsDs.error]);

  return (
    <ProtoV2 label="Devices & Licences">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
