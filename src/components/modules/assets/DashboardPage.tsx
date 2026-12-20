'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Activity, ArrowRight, Boxes, HeartPulse, Inbox, QrCode, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { AssetCrumbs, AssetHead, AssetKpis, AssetButton, useToast, type Kpi } from './AssetShell';
import { displayStatus, healthOf, shortMoney, str, type AssetRow } from './types';
import './assets-prototype.css';

type Snap = {
  totalAssets: number; purchaseValue: number; averageHealth: number; safetyReady: number; notScanned90: number; replaceSoon: number;
  below50?: number; lifeSafety?: { total: number; ready: number; quarantined: number }; fleet?: { total: number; available: number };
};

const LINKS: { label: string; href: string; hint: string }[] = [
  { label: 'All Assets', href: '/assets/register', hint: 'The register, health and use' },
  { label: 'Requests', href: '/assets/requests', hint: 'Ask, approve, issue, return' },
  { label: 'Work Orders', href: '/assets/work-orders', hint: 'Repairs and service' },
  { label: 'Maintenance', href: '/assets/maintenance', hint: 'Plans and due runs' },
  { label: 'Inspections', href: '/assets/inspections', hint: 'Checks and findings' },
  { label: 'Warranties', href: '/assets/warranties', hint: 'Cover and claims' },
  { label: 'Stock Count', href: '/assets/stock-count', hint: 'Counted and missing' },
  { label: 'Disposal', href: '/assets/disposal', hint: 'Retire and write off' },
  { label: 'Approvals', href: '/assets/approvals', hint: 'Decisions in Assets' },
  { label: 'Reports', href: '/assets/reports', hint: 'Exports and summaries' },
];

export default function AssetsDashboardPage() {
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [waiting, setWaiting] = useState<AssetRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const toast = useToast();

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [list, snapshot, approvals] = await Promise.all([
        apiJson<{ items: AssetRow[] }>('/api/assets/ops'),
        apiJson<Snap>('/api/assets/kpis'),
        apiJson<{ items: AssetRow[] }>('/api/assets/approvals').catch(() => ({ items: [] })),
      ]);
      setRows(Array.isArray(list.items) ? list.items : []);
      setSnap(snapshot);
      setWaiting(Array.isArray(approvals.items) ? approvals.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the Assets dashboard.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const attention = useMemo(() => rows
    .filter(row => str(row.quarantineStatus) === 'quarantined' || healthOf(row) < 50 || !str(row.lastScannedAt))
    .sort((a, b) => healthOf(a) - healthOf(b))
    .slice(0, 8), [rows]);

  const kpiItems: Kpi[] = snap ? [
    { label: 'Purchase value', value: shortMoney(snap.purchaseValue), foot: `${snap.totalAssets.toLocaleString('en-GB')} assets`, icon: <Boxes size={16} /> },
    { label: 'Average health', value: `${Math.round(snap.averageHealth)} / 100`, foot: `${snap.below50 ?? 0} assets below 50`, icon: <HeartPulse size={16} /> },
    { label: 'Safety gear ready', value: `${snap.safetyReady}%`, foot: `${snap.lifeSafety?.ready ?? 0} of ${snap.lifeSafety?.total ?? 0} · ${snap.lifeSafety?.quarantined ?? 0} quarantined`, icon: <ShieldCheck size={16} /> },
    { label: 'Fleet available', value: `${snap.fleet?.total ? Math.round((snap.fleet.available / snap.fleet.total) * 100) : 100}%`, foot: `${snap.fleet?.available ?? 0} of ${snap.fleet?.total ?? 0} boats and vehicles`, icon: <Truck size={16} /> },
    { label: 'Not scanned in 90 days', value: snap.notScanned90.toLocaleString('en-GB'), foot: 'Check they still exist', icon: <QrCode size={16} />, tone: 'at' },
    { label: 'Replace soon', value: snap.replaceSoon.toLocaleString('en-GB'), foot: 'Health under 40 or past life', icon: <RefreshCw size={16} />, tone: 'cr' },
  ] : [];

  return (
    <div className="assetp">
      <AssetHead
        icon={<Activity size={26} />}
        title="Assets management"
        sub="Asset lifecycle, maintenance and warranties"
        busy={busy}
        onRefresh={() => { void load(); toast.show('Refreshed.'); }}
      />
      <AssetCrumbs current="Dashboard" />

      {error && <p className="rnote at"><Activity size={16} aria-hidden="true" /><span>{error}</span></p>}
      <AssetKpis items={kpiItems} />

      <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>
        <article className="pn">
          <header className="ph">
            <span className="pic"><Inbox size={19} aria-hidden="true" /></span>
            <div><h3>Waiting for a decision</h3><p>Supervisor, then the Assets manager</p></div>
            <div className="pa"><AssetButton size="xs" onClick={() => { window.location.href = '/assets/approvals'; }}>Open approvals</AssetButton></div>
          </header>
          {waiting.length === 0 && <p className="muted">Nothing is waiting. The Assets chain is clear.</p>}
          {waiting.slice(0, 5).map(item => (
            <div className="hbar" key={str(item.id)} style={{ gridTemplateColumns: '1fr auto', margin: '10px 0' }}>
              <span>{str(item.title) || str(item.id)} · {str(item.requestedBy) || 'Assets'}</span>
              <b>{str(item.type) === 'work-order' ? 'Work order' : str(item.type) === 'claim' ? 'Claim' : 'Disposal'}</b>
            </div>
          ))}
        </article>
        <article className="pn">
          <header className="ph">
            <span className="pic"><Boxes size={19} aria-hidden="true" /></span>
            <div><h3>Needs attention</h3><p>Low health, quarantined or never scanned</p></div>
            <div className="pa"><AssetButton size="xs" onClick={() => { window.location.href = '/assets/register'; }}>Open register</AssetButton></div>
          </header>
          {attention.length === 0 && <p className="muted">Every asset looks healthy on the current records.</p>}
          {attention.map(row => (
            <div className="hbar" key={str(row.id)} style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr) auto', margin: '9px 0' }}>
              <span>{str(row.name)}</span>
              <div><i className={healthOf(row) < 40 ? 'cr' : healthOf(row) < 65 ? 'at' : 'ok'} style={{ width: `${healthOf(row)}%` }} /></div>
              <b style={{ whiteSpace: 'nowrap' }}>{displayStatus(row)}</b>
            </div>
          ))}
        </article>
      </section>

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Activity size={19} aria-hidden="true" /></span>
          <div><h3>Where to go</h3><p>Ten working screens behind the register</p></div>
        </header>
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {LINKS.map(link => (
            <a key={link.href} href={link.href} style={{ textDecoration: 'none', color: 'inherit', border: '1px solid var(--line)', borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1 }}>
                <b style={{ display: 'block', fontSize: 14 }}>{link.label}</b>
                <span className="muted" style={{ fontSize: 12 }}>{link.hint}</span>
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          ))}
        </section>
        <p className="foot">Assets dashboard · FAC 360 Enterprise ERP · ERP page <code>/assets</code></p>
      </article>

      <p className="rnote at">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Life-safety gear is quarantined automatically at its use limit, after a fall or impact, or when an inspection is failed or missed. It cannot be issued until it passes again.</span>
      </p>
      {toast.node}
    </div>
  );
}
