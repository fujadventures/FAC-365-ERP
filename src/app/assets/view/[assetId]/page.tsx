'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import type { Asset } from '@/types';
import Link from 'next/link';
import QRCodeImage from '@/components/ui/QRCodeImage';
import { getAssetQRUrl, generateQRDataURL } from '@/lib/qr';
import { sanitizeHtml } from '@/lib/crypto';

function isAuthenticated(): boolean {
  if (typeof window === 'undefined') return false;
  return !!localStorage.getItem('erp_token') || !!localStorage.getItem('erpUser');
}

const STATUSES = ['Active', 'In Use', 'Available', 'In Maintenance', 'Damaged', 'Lost', 'Retired'];

function loadAssets(): Asset[] {
  if (typeof window === 'undefined') return [];
  try {
    const d = localStorage.getItem('ast_assets');
    return d ? JSON.parse(d) : [];
  } catch { return []; }
}

function saveAssets(as: Asset[]) {
  try { localStorage.setItem('ast_assets', JSON.stringify(as)); } catch {}
}

function logHistory(assetId: string, action: string) {
  const key = 'ast_history';
  const logs = JSON.parse(localStorage.getItem(key) || '[]');
  logs.unshift({
    id: `H-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    assetId, user: 'QR Scan',
    userName: 'QR Scan',
    action, timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
    notes: '',
  });
  localStorage.setItem(key, JSON.stringify(logs.slice(0, 200)));
}

export default function AssetQRView() {
  const params = useParams();
  const assetId = params?.assetId as string || '';
  const [asset, setAsset] = useState<Asset | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [actionMsg, setActionMsg] = useState('');
  const [noteText, setNoteText] = useState('');
  const [showNote, setShowNote] = useState(false);

  useEffect(() => {
    if (!assetId) return;
    const all = loadAssets();
    const found = all.find(a => a.id === assetId || a.id === `A-${assetId}`);
    if (found) {
      setAsset(found);
      logHistory(assetId, 'QR scanned — Asset details viewed');
      const key = 'ast_history';
      const logs = JSON.parse(localStorage.getItem(key) || '[]').filter((h: any) => h.assetId === assetId);
      setHistory(logs);
    } else {
      setNotFound(true);
    }
  }, [assetId]);

  const updateField = (field: string, value: any) => {
    if (!asset) return;
    const updated = { ...asset, [field]: value };
    setAsset(updated);
    const all = loadAssets();
    const idx = all.findIndex(a => a.id === asset.id);
    if (idx >= 0) { all[idx] = updated; saveAssets(all); }
  };

  const doAction = (action: string) => {
    if (!asset) return;
    if (action === 'Maintenance') {
      updateField('status', 'In Maintenance');
      logHistory(asset.id, `Sent to Maintenance`);
    } else if (action === 'Damaged') {
      updateField('status', 'Damaged');
      logHistory(asset.id, `Marked as Damaged`);
    } else if (action === 'Retired') {
      updateField('status', 'Retired');
      logHistory(asset.id, `Retired`);
    } else if (action === 'Active') {
      updateField('status', 'Active');
      logHistory(asset.id, `Marked as Active`);
    } else if (action === 'In Use') {
      updateField('status', 'In Use');
      logHistory(asset.id, `Checked out — In Use`);
    }
    setActionMsg(`${action} status updated`);
    setTimeout(() => setActionMsg(''), 3000);
    const key = 'ast_history';
    const logs = JSON.parse(localStorage.getItem(key) || '[]').filter((h: any) => h.assetId === asset.id);
    setHistory(logs);
  };

  const addNote = () => {
    if (!asset || !noteText.trim()) return;
    const key = 'ast_history';
    const logs = JSON.parse(localStorage.getItem(key) || '[]');
    logs.unshift({
      id: `H-${Date.now()}`,
      assetId: asset.id,
      user: 'QR Scan',
      userName: 'QR Scan',
      action: `Note added: ${noteText}`,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      notes: noteText,
    });
    localStorage.setItem(key, JSON.stringify(logs.slice(0, 200)));
    setHistory(logs);
    setNoteText('');
    setShowNote(false);
    setActionMsg('Note added');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const statusBadge = (s: string) => {
    const colors: Record<string, string> = {
      Active: '#2E6B4F', 'In Use': '#005172', Available: '#006B97',
      'In Maintenance': '#C46A35', Damaged: '#C53030', Lost: '#6B7280', Retired: '#6B7280',
    };
    return <span style={{ padding: '3px 10px', borderRadius: 6, fontSize: 12, fontWeight: 700, background: colors[s] || '#6B7280', color: '#fff' }}>{s}</span>;
  };

  if (notFound) return (
    <div style={{ maxWidth: 600, margin: '40px auto', padding: 40, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>🔍</div>
      <h1 style={{ fontSize: 22, color: 'var(--fac-danger)', fontWeight: 700, marginBottom: 8 }}>Asset Not Found</h1>
      <p style={{ fontSize: 14, color: '#666', marginBottom: 24 }}>No asset with ID <strong>{assetId}</strong> was found in the system.</p>
      <Link href="/" style={{ padding: '10px 24px', background: 'var(--fac-primary)', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>Return to Dashboard</Link>
    </div>
  );

  if (!asset) return (
    <div style={{ maxWidth: 600, margin: '40px auto', padding: 40, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>⏳</div>
      <h1 style={{ fontSize: 22, color: 'var(--fac-primary)', fontWeight: 700 }}>Loading Asset...</h1>
    </div>
  );

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 24, fontFamily: 'system-ui' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingBottom: 16, borderBottom: '2px solid var(--fac-line)' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0, color: 'var(--fac-text)' }}>{asset.name}</h1>
            {statusBadge(asset.status || 'Active')}
          </div>
          <div style={{ fontSize: 13, color: 'var(--fac-text-sub)' }}>ID: {asset.id} · Category: {asset.cat} · {asset.dept}</div>
        </div>
        <Link href="/" style={{ padding: '8px 16px', background: 'var(--fac-primary)', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 600, fontSize: 13 }}>ERP Dashboard</Link>
      </div>

      {actionMsg && (
        <div style={{ padding: '10px 16px', background: '#D1FAE5', color: '#065F46', borderRadius: 10, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>{actionMsg}</div>
      )}

      {/* Main Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {/* Left: Asset Info */}
        <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', padding: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 16px 0', color: 'var(--fac-text)', paddingBottom: 8, borderBottom: '1px solid var(--fac-line)' }}>Asset Information</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13 }}>
            {[
              ['Asset ID', asset.id], ['Asset Name', asset.name],
              ['Category', asset.cat], ['Subcategory', asset.subcat || '—'],
              ['Department', asset.dept || '—'], ['Location', asset.location || '—'],
              ['Assigned To', asset.assignedTo || '—'], ['Assigned Employee', asset.assignedEmp || '—'],
              ['Status', statusBadge(asset.status || 'Active')],
              ['Condition', asset.condition || '—'],
              ['Purchase Date', asset.purchaseDate || '—'],
              ['Warranty Expiry', asset.warranty || '—'],
              ['Supplier', asset.supplier || '—'],
              ['Purchase Cost', `AED ${(asset.purchaseCost || 0).toLocaleString()}`],
              ['Current Value', `AED ${(asset.value || 0).toLocaleString()}`],
              ['Last Maintenance', asset.lastMaint || '—'],
              ['Next Maintenance', asset.nextMaint || '—'],
              ['Notes', asset.notes || '—'],
            ].map(([label, val]) => (
              <div key={label as string}>
                <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>{label}</div>
                <div style={{ fontWeight: 500, color: 'var(--fac-text)' }}>{val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Actions + QR */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* QR Code */}
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', padding: 20, textAlign: 'center' }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>QR Code</h2>
            <QRCodeImage assetId={asset.id} size={160} style={{ display: 'block', margin: '0 auto' }} />
            <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 8, wordBreak: 'break-all' }}>{getAssetQRUrl(asset.id)}</div>
            <button onClick={async () => {
              const qrDataUrl = await generateQRDataURL(getAssetQRUrl(asset.id), 200);
              const w = window.open('', '_blank');
              if (!w) return;
              w.document.write(`<!DOCTYPE html><html><head><title>QR Label - ${sanitizeHtml(asset.name)}</title><style>body{font-family:system-ui;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;background:#fff}.label{text-align:center;padding:24px;border:1px solid #ccc;border-radius:12px;max-width:300px}img{width:200px;height:200px;display:block;margin:0 auto 12px}h2{margin:0 0 4px;font-size:16px}.id{font-size:12px;color:#666;margin-bottom:4}.dept{font-size:11px;color:#999}</style></head><body><div class="label"><img src="${qrDataUrl}" alt="QR"/><h2>${sanitizeHtml(asset.name)}</h2><div class="id">${sanitizeHtml(asset.id)}</div><div class="dept">${sanitizeHtml(asset.dept || '')}</div><div class="dept">${sanitizeHtml(asset.cat)}</div></div></body></html>`);
              w.document.close(); w.print();
            }} style={{ marginTop: 8, padding: '6px 16px', background: 'var(--fac-primary)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}> Print Label</button>
          </div>

          {/* Quick Actions */}
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', padding: 20 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Asset Actions</h2>
            {!isAuthenticated() ? (
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', padding: '8px 0', fontStyle: 'italic' }}>Sign in to ERP to modify asset status</div>
            ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[
                { label: 'Mark Active', action: 'Active', color: '#2E6B4F' },
                { label: 'Check Out', action: 'In Use', color: '#005172' },
                { label: 'Send Maintenance', action: 'Maintenance', color: '#C46A35' },
                { label: 'Report Damage', action: 'Damaged', color: '#C53030' },
                { label: 'Retire', action: 'Retired', color: '#6B7280' },
              ].map(btn => (
                <button key={btn.action} onClick={() => doAction(btn.action)}
                  style={{ padding: '6px 14px', borderRadius: 10, border: 'none', background: btn.color, color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                  {btn.label}
                </button>
              ))}
            </div>
            )}
            {isAuthenticated() && showNote && (
              <div style={{ marginTop: 10, display: 'flex', gap: 6 }}>
                <input value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Write a note..."
                  style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12 }} />
                <button onClick={addNote} style={{ padding: '6px 14px', borderRadius: 6, background: 'var(--fac-primary)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Save</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Status Quick Select */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', padding: 16, marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fac-text)' }}>Current Status: {asset.status || 'Active'}</span>
          {isAuthenticated() && STATUSES.map(s => (
            <button key={s} onClick={() => doAction(s)}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: asset.status === s ? '#005172' : '#fff', color: asset.status === s ? '#fff' : '#111827', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* History Timeline */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', padding: 20, marginTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: 'var(--fac-text)' }}>Asset History</h2>
          <button onClick={() => setShowHistory(!showHistory)}
            style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, color: 'var(--fac-primary)', fontWeight: 600 }}>
            {showHistory ? 'Hide' : 'Show All'} ({history.length})
          </button>
        </div>
        {history.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 24, color: 'var(--fac-text-mute)', fontSize: 13 }}>No history recorded for this asset yet.</div>
        ) : (
          <div style={{ maxHeight: showHistory ? 400 : 200, overflowY: 'auto' }}>
            {(showHistory ? history : history.slice(0, 10)).map((h: any, i: number) => (
              <div key={h.id || i} style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid #f3f4f6' }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: h.action.includes('scanned') ? '#005172' : h.action.includes('Maintenance') ? '#C46A35' : h.action.includes('Damaged') ? '#C53030' : '#9CA3AF', marginTop: 6, flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, color: 'var(--fac-text)', fontWeight: 500 }}>{h.action}</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>{h.timestamp} · {h.userName || h.user}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{ textAlign: 'center', marginTop: 24, padding: 16, fontSize: 12, color: 'var(--fac-text-mute)', borderTop: '1px solid var(--fac-line)' }}>
        Fujairah Adventures Centre · ERP Asset Management System · QR Code ID: {asset.id}
      </div>
    </div>
  );
}
