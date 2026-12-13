'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Activity, BarChart3, Boxes, Download, FileSpreadsheet, FileText, HeartPulse, ShieldCheck } from 'lucide-react';
import { apiFetch, apiJson } from '@/lib/api-client';
import { readTableReport } from '@/components/ui/ViewExport';
import { downloadReportTable } from '@/lib/report-export';
import { AssetCrumbs, AssetHead, AssetKpis, AssetButton, useToast, type Kpi } from './AssetShell';
import { displayStatus, healthOf, isLifeSafety, money, num, shortMoney, str, type AssetRow } from './types';
import './assets-prototype.css';

type Snap = {
  totalAssets: number; purchaseValue: number; averageHealth: number; safetyReady: number; notScanned90: number; replaceSoon: number;
  below50?: number; lifeSafety?: { total: number; ready: number; quarantined: number }; fleet?: { total: number; available: number };
};

const FILES: { id: 'excel' | 'pdf' | 'csv'; title: string; sub: string; icon: typeof FileText }[] = [
  { id: 'excel', title: 'Register — Excel', sub: 'Every asset with health, use, service and status', icon: FileSpreadsheet },
  { id: 'pdf', title: 'Register — PDF', sub: 'The same register laid out for review and filing', icon: FileText },
  { id: 'csv', title: 'Register — CSV', sub: 'For a spreadsheet or another system', icon: Download },
];

export default function ReportsPage() {
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const toast = useToast();

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [list, snapshot] = await Promise.all([
        apiJson<{ items: AssetRow[] }>('/api/assets/ops'),
        apiJson<Snap>('/api/assets/kpis'),
      ]);
      setRows(Array.isArray(list.items) ? list.items : []);
      setSnap(snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the reports.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const byCategory = useMemo(() => {
    const groups = new Map<string, AssetRow[]>();
    for (const row of rows) {
      const key = str(row.cat) || 'Uncategorised';
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return [...groups.entries()]
      .map(([category, list]) => ({
        category,
        assets: list.length,
        value: list.reduce((sum, row) => sum + num(row.purchaseCost), 0),
        health: Math.round(list.reduce((sum, row) => sum + healthOf(row), 0) / list.length),
        quarantined: list.filter(row => displayStatus(row) === 'Quarantined').length,
      }))
      .sort((a, b) => b.value - a.value);
  }, [rows]);

  async function downloadFile(format: 'excel' | 'pdf' | 'csv') {
    try {
      const res = await apiFetch(`/api/assets/export?format=${format}`);
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `assets-register.${format === 'excel' ? 'xls' : format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  async function downloadTable(format: 'xlsx' | 'pdf') {
    const report = readTableReport(root.current, 'Assets by category');
    if (!report) { toast.show('There is no table to export yet.'); return; }
    try {
      await downloadReportTable(report, format, 'Assets');
      toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  const kpiItems: Kpi[] = snap ? [
    { label: 'Purchase value', value: shortMoney(snap.purchaseValue), foot: `${snap.totalAssets.toLocaleString('en-GB')} assets`, icon: <Boxes size={16} /> },
    { label: 'Average health', value: `${Math.round(snap.averageHealth)} / 100`, foot: `${snap.below50 ?? 0} assets below 50`, icon: <HeartPulse size={16} /> },
    { label: 'Safety gear ready', value: `${snap.safetyReady}%`, foot: `${snap.lifeSafety?.ready ?? 0} of ${snap.lifeSafety?.total ?? 0} · ${snap.lifeSafety?.quarantined ?? 0} quarantined`, icon: <ShieldCheck size={16} /> },
    { label: 'Replace soon', value: snap.replaceSoon.toLocaleString('en-GB'), foot: 'Health under 40 or past life', icon: <Activity size={16} />, tone: 'cr' },
    { label: 'Categories', value: byCategory.length, foot: 'Register groups', icon: <BarChart3 size={16} /> },
    { label: 'Life-safety assets', value: rows.filter(isLifeSafety).length, foot: 'Tracked with quarantine rules', icon: <ShieldCheck size={16} /> },
  ] : [];

  return (
    <div className="assetp">
      <AssetHead
        icon={<BarChart3 size={26} />}
        title="Reports & Insights"
        sub="Assets · how reliable, available and costly the assets are — and what to repair or replace"
        busy={busy}
        onRefresh={() => { void load(); toast.show('Refreshed.'); }}
        onExcel={() => void downloadTable('xlsx')}
        onPdf={() => void downloadTable('pdf')}
      />
      <AssetCrumbs current="Reports" />

      {error && <p className="rnote at"><Activity size={16} aria-hidden="true" /><span>{error}</span></p>}
      <AssetKpis items={kpiItems} />

      <section className="rgrid" style={{ '--c': 3 } as CSSProperties}>
        {FILES.map(file => (
          <article className="pn" key={file.id} style={{ padding: '16px 18px' }}>
            <header className="ph" style={{ marginBottom: 10 }}>
              <span className="pic"><file.icon size={19} aria-hidden="true" /></span>
              <div><h3 style={{ fontSize: 15 }}>{file.title}</h3><p>{file.sub}</p></div>
            </header>
            <AssetButton size="xs" onClick={() => void downloadFile(file.id)}>Download</AssetButton>
          </article>
        ))}
      </section>

      <article className="pn tp" ref={root}>
        <header className="ph">
          <span className="pic"><Boxes size={19} aria-hidden="true" /></span>
          <div><h3>Register by category</h3><p>Assets, purchase value, average health and quarantined gear</p></div>
          <div className="pa">
            <AssetButton size="xs" icon={<Download size={15} aria-hidden="true" />} onClick={() => void downloadTable('xlsx')}>Export</AssetButton>
          </div>
        </header>

        <div className="tw">
          <table className="t">
            <thead>
              <tr><th scope="col">Category</th><th scope="col">Assets</th><th scope="col">Purchase value</th><th scope="col">Average health</th><th scope="col">Quarantined</th></tr>
            </thead>
            <tbody>
              {byCategory.map(group => (
                <tr key={group.category}>
                  <td>{group.category}</td>
                  <td>{group.assets}</td>
                  <td className="ref">{money(group.value)}</td>
                  <td>{group.health}%</td>
                  <td><span className={`pill ${group.quarantined ? 'cr' : 'ok'}`}>{group.quarantined}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!byCategory.length && <div className="empty"><BarChart3 size={22} aria-hidden="true" /><b>No assets yet</b><span>Register an asset before running a report.</span></div>}

        <p className="foot">Assets reports · FAC 360 Enterprise ERP · ERP page <code>/assets/reports</code></p>
      </article>

      {toast.node}
    </div>
  );
}
