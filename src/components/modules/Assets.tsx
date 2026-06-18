'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import {
  INITIAL_ASSETS, INITIAL_INVENTORY_TRANSACTIONS,
  INITIAL_ASSET_REQUESTS, INITIAL_ASSET_HISTORY,
  INITIAL_ASSET_INSPECTIONS, SUPPLIERS, ASSET_CATS,
} from '@/data/assets';
import type {
  Asset, InventoryTransaction, AssetRequest,
  AssetInspection, AssetHistoryEntry,
} from '@/types';

type View = 'dashboard' | 'assets' | 'requests' | 'adventure' | 'adv-equip' | 'inspections' | 'history';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard',   label: 'Dashboard',            icon: '📊' },
  { id: 'assets',      label: 'All Assets',            icon: '🏷️' },
  { id: 'requests',    label: 'Requests',              icon: '📋' },
  { id: 'adventure',   label: 'Adventure Gear',        icon: '🧗' },
  { id: 'adv-equip',   label: 'Adventure Equipment',   icon: '🎒' },
  { id: 'inspections', label: 'Inspections',           icon: '🔍' },
  { id: 'history',     label: 'History',               icon: '📜' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = {
  ASSETS: 'ast_assets', TRANSACTIONS: 'ast_transactions', REQUESTS: 'ast_requests',
  HISTORY: 'ast_history', INSPECTIONS: 'ast_inspections',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const qrUrl = (data: string) => `https://chart.googleapis.com/chart?cht=qr&chs=200x200&chl=${encodeURIComponent(data)}`;

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Active: 'badge-green', Available: 'badge-green', 'In Maintenance': 'badge-gold',
    Retired: 'badge-gray', Lost: 'badge-red', 'On Loan': 'badge-blue',
    Excellent: 'badge-green', Good: 'badge-blue', Fair: 'badge-gold', Poor: 'badge-orange', Damaged: 'badge-red',
    Pending: 'badge-gold', 'Manager Approved': 'badge-blue', 'Asset Admin Review': 'badge-blue',
    Approved: 'badge-green', Issued: 'badge-blue', Rejected: 'badge-red', Returned: 'badge-gray',
    Pass: 'badge-green', Fail: 'badge-red', 'Requires Repair': 'badge-gold',
    Valid: 'badge-green', Expired: 'badge-red',
    Low: 'badge-gray', Medium: 'badge-blue', High: 'badge-gold', Urgent: 'badge-red',
    'Needs Repair': 'badge-gold', Worn: 'badge-gold',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const conditionColor = (c: string) =>
  c === 'Excellent' ? '#1A6B4A' : c === 'Good' ? '#005172' : c === 'Fair' ? '#EA580C' : c === 'Poor' || c === 'Worn' ? '#B83030' : '#DC2626';

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 22px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th { background: #005172; color: #fff; padding: 8px 10px; text-align: left; }
      td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
      tr:nth-child(even) td { background: #f8fafc; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
      .badge-green { background: #dcfce7; color: #166534; }
      .badge-red { background: #fee2e2; color: #b83030; }
      .badge-gold { background: #fef3c7; color: #92400e; }
      .badge-blue { background: #dbeafe; color: #1e40af; }
      .badge-gray { background: #f1f5f9; color: #475569; }
      @media print { body { padding: 20px; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · ${now()}</div></div>
    ${bodyHtml}
    <script>window.print()</script></body></html>`);
  w.document.close();
};

const DEPTS = ['IT', 'Rangers', 'Finance', 'Marketing', 'Management', 'Admin', 'Medical', 'Training', 'Projects', 'Strategy', 'Exploration', 'Destination', 'Support'];
const LOCATIONS = ['IT Lab', 'Vehicle Bay', 'Climbing Gear Room', 'Store Room A', 'Camping Store', 'First Aid Station', 'Admin Office', 'Training Centre', 'Water Sports Shed', 'Workshop'];
const STATUSES = ['Active', 'Available', 'In Maintenance', 'On Loan', 'Retired', 'Lost'];
const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Poor', 'Damaged'];
const UNITS = ['unit', 'set', 'pack', 'system', 'pair', 'box', 'roll'];

export default function Assets() {
  const { currentUser, employees } = useERP();

  const [view, setView] = useState<View>('dashboard');
  const [assets, setAssets] = useState<Asset[]>(() => {
    const saved = loadPersisted<Asset[]>(LS.ASSETS, []);
    if (!saved || saved.length === 0) return INITIAL_ASSETS;
    const adventureCats = ['Adventure - Climbing', 'Adventure - Trekking & Outdoor', 'Adventure - Safety', 'Adventure - Communication', 'Adventure - Support'];
    const hasAdventure = saved.some(a => adventureCats.includes(a.cat));
    if (!hasAdventure) return [...INITIAL_ASSETS.filter(a => adventureCats.includes(a.cat)), ...saved];
    return saved;
  });
  const [transactions, setTransactions] = useState<InventoryTransaction[]>(() => loadPersisted(LS.TRANSACTIONS, INITIAL_INVENTORY_TRANSACTIONS));
  const [requests, setRequests] = useState<AssetRequest[]>(() => loadPersisted(LS.REQUESTS, INITIAL_ASSET_REQUESTS));
  const [history, setHistory] = useState<AssetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, INITIAL_ASSET_HISTORY));
  const [inspections, setInspections] = useState<AssetInspection[]>(() => loadPersisted(LS.INSPECTIONS, INITIAL_ASSET_INSPECTIONS));

  useEffect(() => { savePersisted(LS.ASSETS, assets); }, [assets]);
  useEffect(() => { savePersisted(LS.TRANSACTIONS, transactions); }, [transactions]);
  useEffect(() => { savePersisted(LS.REQUESTS, requests); }, [requests]);
  useEffect(() => { savePersisted(LS.HISTORY, history); }, [history]);
  useEffect(() => { savePersisted(LS.INSPECTIONS, inspections); }, [inspections]);

  const [showForm, setShowForm] = useState<'asset' | 'request' | 'inspection' | 'movement' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null);
  const [catFilter, setCatFilter] = useState('All');
  const [showAdvCat, setShowAdvCat] = useState('');
  const [search, setSearch] = useState('');
  const [reqFilter, setReqFilter] = useState('all');


  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const addActivity = useCallback((action: string, assetName: string, user: string, details: string, assetId: string) => {
    setHistory(prev => [{ id: `AH-${Date.now()}`, assetId, assetName, action, user, date: today(), details }, ...prev]);
  }, []);

  const filteredAssets = useMemo(() => {
    let list = assets;
    if (catFilter !== 'All') list = list.filter(a => a.cat === catFilter);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(a => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || a.assignedTo.toLowerCase().includes(q));
    }
    return list;
  }, [assets, catFilter, search]);

  const totalAssets = assets.length;
  const activeAssets = assets.filter(a => a.status === 'Active' || a.status === 'Available').length;
  const inUseAssets = assets.filter(a => a.status === 'In Use' || a.assignedEmp && a.status === 'Active').length;
  const damagedAssets = assets.filter(a => a.condition === 'Damaged' || a.condition === 'Poor').length;
  const pendingReqs = requests.filter(r => r.status === 'Pending').length;
  const adventureCats = ['Adventure - Climbing', 'Adventure - Trekking & Outdoor', 'Adventure - Safety', 'Adventure - Communication', 'Adventure - Support'];
  const safetyItems = assets.filter(a => adventureCats.includes(a.cat));
  const expiredSafety = safetyItems.filter(a => a.safetyExpiry && a.safetyExpiry < today() && a.safetyCertStatus === 'Valid');

  return (
    <div className="module-content">
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#7A3B15,#5A2A0A)', marginBottom: 20 }}>
        <div className="dept-hero-content">
          <div className="dept-hero-title">🏷️ Asset Management — QR System</div>
          <div className="dept-hero-sub">Track · Request · QR Scan · Safety · Inspections</div>
          <div className="dept-hero-stats">
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{totalAssets}</span><span className="dept-hero-stat-lbl">Total Assets</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{activeAssets}</span><span className="dept-hero-stat-lbl">Available</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{pendingReqs}</span><span className="dept-hero-stat-lbl">Pending Requests</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{safetyItems.length}</span><span className="dept-hero-stat-lbl">Safety Items</span></div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        {/* Sidebar */}
        <div style={{ width: 150, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {VIEWS.map(v => (
              <button key={v.id} onClick={() => setView(v.id)} style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 12px',
                background: view === v.id ? 'rgba(122,59,21,0.12)' : 'transparent',
                color: view === v.id ? '#7A3B15' : 'var(--text-sub)',
                fontWeight: view === v.id ? 700 : 500, fontSize: 11, border: 'none', cursor: 'pointer',
                borderBottom: '1px solid var(--card-border)', textAlign: 'left',
              }}>
                <span>{v.icon}</span><span>{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>

          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📊 Asset Dashboard</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '🏷️', val: totalAssets, lbl: 'Total Assets', color: '#7A3B15' },
                  { icon: '✅', val: activeAssets, lbl: 'Available', color: '#1A6B4A' },
                  { icon: '📋', val: pendingReqs, lbl: 'Pending Requests', color: '#EA580C' },
                  { icon: '🔧', val: damagedAssets, lbl: 'Damaged', color: '#B83030' },
                  { icon: '🧗', val: safetyItems.length, lbl: 'Safety Items', color: '#005172' },
                  { icon: '⚠️', val: expiredSafety.length, lbl: 'Expired Safety', color: '#DC2626' },
                ].map(s => (
                  <div key={s.lbl} className="card-sm" style={{ textAlign: 'center', borderTop: `3px solid ${s.color}` }}>
                    <div style={{ fontSize: 22, marginBottom: 2 }}>{s.icon}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: s.color }}>{s.val}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{s.lbl}</div>
                  </div>
                ))}
              </div>

              {/* Safety Alerts */}
              {expiredSafety.length > 0 && (
                <div className="card" style={{ border: '2px solid #DC2626', marginBottom: 16 }}>
                  <div className="card-title" style={{ color: '#DC2626' }}>⚠️ Safety Alerts</div>
                  {expiredSafety.map(a => (
                    <div key={a.id} style={{ padding: '6px 10px', background: '#fee2e2', borderRadius: 6, marginBottom: 4, fontSize: 12 }}>
                      <strong>{a.name}</strong> — {a.safetyExpiry && `Expired ${a.safetyExpiry}`} · Please inspect and recertify
                    </div>
                  ))}
                </div>
              )}

              {/* Recent Activity */}
              <div className="card">
                <div className="card-title">📜 Recent Activity</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {history.slice(0, 6).map(h => (
                    <div key={h.id} style={{ display: 'flex', gap: 8, padding: '5px 8px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 10 }}>
                      <span style={{ fontSize: 12, flexShrink: 0 }}>
                        {h.action === 'Purchased' ? '🛒' : h.action === 'Assigned' ? '👤' : h.action === 'Inspected' ? '🔍' : h.action === 'Used in Trip' ? '🧗' : h.action === 'Returned' ? '📥' : h.action === 'Repaired' ? '🔧' : '📋'}
                      </span>
                      <div style={{ flex: 1 }}>
                        <div style={{ color: 'var(--text-main)', fontWeight: 500 }}>{h.action}: {h.assetName}</div>
                        <div style={{ color: 'var(--muted)' }}>{h.date} · {h.user}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ─── ALL ASSETS ─── */}
          {view === 'assets' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}>🏷️ All Assets ({assets.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Asset Inventory', `<table><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Status</th><th>Condition</th><th>Location</th><th>Qty</th><th>Value</th><th>Assigned To</th></tr></thead>
                    <tbody>${filteredAssets.map(a => `<tr><td>${a.id}</td><td>${a.name}</td><td>${a.cat}</td><td><span class="badge badge-${a.status === 'Active' ? 'green' : 'gold'}">${a.status}</span></td><td><span class="badge badge-${a.condition === 'Excellent' || a.condition === 'Good' ? 'green' : 'gold'}">${a.condition}</span></td><td>${a.location}</td><td>${a.qty}</td><td>${formatCurrency(a.value)}</td><td>${a.assignedTo}</td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Asset</button>
                </div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...ASSET_CATS.map(c => c.cat)].map(c => (
                  <button key={c} onClick={() => setCatFilter(c)}
                    style={{
                      padding: '5px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `2px solid ${catFilter === c ? '#7A3B15' : 'var(--border)'}`,
                      background: catFilter === c ? 'rgba(122,59,21,0.1)' : 'transparent',
                      color: catFilter === c ? '#7A3B15' : 'var(--text-sub)', cursor: 'pointer', transition: 'all 0.12s',
                    }}>
                    {c === 'All' ? '🏷️ All' : c}
                  </button>
                ))}
                <input className="form-input" style={{ flex: 1, minWidth: 180, fontSize: 11, padding: '6px 10px', borderRadius: 8 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Search name / ID / assigned" />
              </div>

              {/* Cards Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
                {filteredAssets.map(a => {
                  const catIcon = a.cat === 'Vehicles' ? '🚗' : a.cat === 'IT Equipment' ? '💻' : a.cat === 'Office Furniture' ? '🪑' : a.cat === 'Safety' ? '🦺' : a.cat === 'Adventure - Climbing' ? '🧗' : a.cat === 'Adventure - Trekking & Outdoor Gear' ? '🥾' : a.cat === 'Adventure - Support Equipment' ? '🔧' : a.cat === 'Adventure - Safety Equipment' ? '🛡️' : a.cat === 'Adventure - Communication & Tracking' ? '📡' : '📦';
                  const isVehicleWarrantyExpired = a.warranty && a.warranty < today();
                  return (
                    <div key={a.id} className="card" style={{
                      position: 'relative', overflow: 'hidden',
                      borderTop: `3px solid ${isVehicleWarrantyExpired ? '#DC2626' : conditionColor(a.condition)}`,
                      transition: 'transform 0.12s, box-shadow 0.12s',
                    }}>
                      {/* Top row: icon + name + badges */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: 'rgba(122,59,21,0.08)', fontSize: 18, flexShrink: 0,
                        }}>{catIcon}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{a.name}</div>
                          <div style={{ fontSize: 10, color: '#7A3B15', fontWeight: 600, marginTop: 1 }}>{a.cat} · {a.subcat}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end', flexShrink: 0 }}>
                          {statusBadge(a.condition)}
                          <span style={{
                            fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 4,
                            background: a.safetyExpiry && a.safetyExpiry < today() ? 'rgba(220,38,38,0.1)' : a.status === 'Active' || a.status === 'Available' ? 'rgba(26,107,74,0.1)' : 'rgba(234,88,12,0.1)',
                            color: a.safetyExpiry && a.safetyExpiry < today() ? '#DC2626' : a.status === 'Active' || a.status === 'Available' ? '#1A6B4A' : '#EA580C',
                          }}>{a.safetyExpiry && a.safetyExpiry < today() ? '⚠️ Expired' : a.status}</span>
                        </div>
                      </div>

                      {/* Quantity + Location row */}
                      <div style={{ display: 'flex', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6,
                          background: 'rgba(26,107,74,0.08)', fontSize: 18, fontWeight: 700, color: '#1A6B4A',
                        }}>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>Qty</span>
                          <span>{a.qty}</span>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>{a.unit || 'pcs'}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6, background: 'rgba(100,116,139,0.06)', fontSize: 11, color: 'var(--text-sub)' }}>
                          📍 {a.location}
                        </div>
                        {a.assignedEmp && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6, background: 'rgba(37,99,235,0.06)', fontSize: 11, color: 'var(--text-sub)' }}>
                            👤 {a.assignedEmp}
                          </div>
                        )}
                      </div>

                      {/* Detail row */}
                      <div style={{ display: 'flex', gap: 12, fontSize: 10, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
                        <span>🆔 <strong>{a.id}</strong></span>
                        <span>💰 <strong>{formatCurrency(a.value)}</strong></span>
                        {a.safetyExpiry && <span>🧪 Cert: <strong style={{ color: a.safetyExpiry < today() ? '#DC2626' : '#1A6B4A' }}>{a.safetyExpiry}</strong></span>}
                        {a.assignedTo && <span>👤 <strong>{a.assignedTo}</strong></span>}
                      </div>

                      {/* Vehicle warranty alert */}
                      {isVehicleWarrantyExpired && (
                        <div style={{ fontSize: 10, color: '#DC2626', marginTop: 6, fontWeight: 600 }}>⚠️ Warranty expired — review required</div>
                      )}

                      {/* Supplier */}
                      {a.supplier && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>🏭 {a.supplier}</div>}

                      {/* Actions */}
                      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setEditId(a.id); setShowForm('asset'); }}>✏️ Edit</button>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('movement'); setEditId(a.id); }}>📦 Move</button>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('inspection'); setEditId(a.id); }}>🔍 Inspect</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#dcfce7', color: '#1A6B4A' }} onClick={() => {
                          setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x));
                          addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id);
                        }}>📤 Issue</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#fee2e2', color: '#B83030' }} onClick={() => {
                          setAssets(prev => prev.map(x => x.id === a.id ? { ...x, condition: 'Damaged' } : x));
                          addActivity('Repaired', a.name, currentUser?.name || '', 'Damage reported', a.id);
                        }}>⚠️ Damage</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#fef2f2', color: '#991b1b' }} onClick={() => {
                          if (confirm(`Delete asset "${a.name}" (${a.id})?`)) {
                            setAssets(prev => prev.filter(x => x.id !== a.id));
                            addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id);
                          }
                        }}>🗑️ Delete</button>
                      </div>
                    </div>
                  );
                })}
                {filteredAssets.length === 0 && (
                  <div className="placeholder"><div className="ph-icon">🏷️</div><div className="ph-title">No assets found</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── REQUESTS ─── */}
          {view === 'requests' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}>📋 Asset Requests ({requests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Asset Requests', `<table><thead><tr><th>ID</th><th>Employee</th><th>Asset</th><th>Qty</th><th>Purpose</th><th>Status</th></tr></thead>
                    <tbody>${requests.map(r => `<tr><td>${r.id}</td><td>${r.empName}</td><td>${r.assetType}</td><td>${r.quantity}</td><td>${r.purpose}</td><td><span class="badge badge-${r.status === 'Approved' || r.status === 'Issued' ? 'green' : r.status === 'Rejected' ? 'red' : 'gold'}">${r.status}</span></td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('request'); }}>+ New Request</button>
                </div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'Pending', 'Manager Approved', 'Asset Admin Review', 'Approved', 'Issued', 'Returned', 'Rejected'].map(f => {
                  const count = f === 'all' ? requests.length : requests.filter(r => r.status === f).length;
                  return (
                    <button key={f} className="btn-sm"
                      style={{ background: reqFilter === f ? 'var(--burnt-lt)' : 'transparent', color: reqFilter === f ? 'var(--burnt)' : 'var(--text-sub)' }}
                      onClick={() => setReqFilter(f)}>
                      {f === 'all' ? 'All' : f} ({count})
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).map(r => (
                  <div key={r.id} className="card" style={{ borderLeft: `4px solid ${r.priority === 'Urgent' ? '#DC2626' : r.priority === 'High' ? '#EA580C' : r.priority === 'Medium' ? '#7A3B15' : '#6B7280'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{r.empName} — {r.assetCat} › {r.assetType} × {r.quantity}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{r.dept} · 🎯 {r.purpose}{r.tripName ? ` · 🧗 ${r.tripName}` : ''}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>📅 {r.requiredDate}{r.returnDate ? ` → ${r.returnDate}` : ''} · {statusBadge(r.priority)}</div>
                        {r.managerApproval && <div style={{ fontSize: 10, color: 'var(--muted)' }}>✅ Manager: {r.managerApproval.by} ({r.managerApproval.date})</div>}
                        {r.assetAdminApproval && <div style={{ fontSize: 10, color: 'var(--muted)' }}>✅ Asset Admin: {r.assetAdminApproval.by} ({r.assetAdminApproval.date})</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                        {statusBadge(r.status)}
                        {/* Small items auto-approve */}
                        {r.status === 'Pending' && (r.assetCat === 'Hiking & Climbing' && ['Helmets', 'Gloves'].includes(r.assetType) || r.quantity <= 5) && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }} onClick={() => {
                            setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved', managerApproval: { by: currentUser?.name || '', date: today() }, assetAdminApproval: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Assigned', `${r.assetType} × ${r.quantity}`, currentUser?.name || '', `Auto-approved: ${r.purpose}`, r.id);
                          }}>⚡ Auto Approve</button>
                        )}
                        {r.status === 'Pending' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af', fontSize: 9 }} onClick={() => {
                            const isHighValue = r.assetCat === 'Vehicles' || r.quantity > 10;
                            setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: isHighValue ? 'Manager Approved' : 'Approved', managerApproval: isHighValue ? { by: currentUser?.name || '', date: today() } : { by: currentUser?.name || '', date: today() }, assetAdminApproval: isHighValue ? null : { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Assigned', `${r.assetType} request ${isHighValue ? 'manager approved' : 'approved'}`, currentUser?.name || '', r.purpose, r.id);
                          }}>✅ Approve</button>
                        )}
                        {r.status === 'Manager Approved' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#fef3c7', color: '#92400e', fontSize: 9 }} onClick={() => {
                            setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved', assetAdminApproval: { by: currentUser?.name || '', date: today() } } : x));
                            addActivity('Assigned', `${r.assetType} × ${r.quantity} approved by asset admin`, currentUser?.name || '', r.purpose, r.id);
                          }}>📋 Asset Admin Approve</button>
                        )}
                        {r.status === 'Approved' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }} onClick={() => {
                            setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Issued', issuedDate: today() } : x));
                            addActivity('Assigned', `${r.assetType} × ${r.quantity} issued`, currentUser?.name || '', `To: ${r.empName} for ${r.purpose}`, r.id);
                          }}>✅ Issue</button>
                        )}
                        {r.status === 'Issued' && (
                          <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af', fontSize: 9 }} onClick={() => {
                            setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Returned', returnedDate: today() } : x));
                            addActivity('Returned', `${r.assetType} × ${r.quantity} returned`, currentUser?.name || '', `From: ${r.empName}`, r.id);
                          }}>📥 Mark Returned</button>
                        )}
                        {r.status === 'Pending' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 9 }} onClick={() => setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' } : x))}>❌</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── QR CODES ─── */}
          {/* ─── ADVENTURE GEAR ─── */}
          {view === 'adventure' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>🧗 Safety & Climbing Equipment</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    const items = assets.filter(a => adventureCats.includes(a.cat));
                    printContent('Safety Equipment Report', `<table><thead><tr><th>Asset</th><th>Subcat</th><th>Qty</th><th>Condition</th><th>Usage</th><th>Cert Expiry</th><th>Status</th></tr></thead>
                    <tbody>${items.map(a => `<tr><td>${a.name}</td><td>${a.subcat}</td><td>${a.qty}</td><td><span class="badge badge-${a.condition === 'Excellent' || a.condition === 'Good' ? 'green' : a.condition === 'Fair' ? 'gold' : 'red'}">${a.condition}</span></td><td>${a.usageCount || 0}</td><td>${a.safetyExpiry || '—'}</td><td><span class="badge badge-${a.safetyCertStatus === 'Valid' ? 'green' : a.safetyCertStatus === 'Expired' ? 'red' : 'gray'}">${a.safetyCertStatus || 'N/A'}</span></td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                </div>
              </div>

              {/* Equipment Category Buttons */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setShowAdvCat(c === 'All' ? '' : c)}
                    style={{
                      padding: '6px 16px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                      border: `2px solid ${(c === 'All' && !showAdvCat) || showAdvCat === c ? '#7A3B15' : 'var(--border)'}`,
                      background: (c === 'All' && !showAdvCat) || showAdvCat === c ? 'rgba(122,59,21,0.12)' : 'transparent',
                      color: (c === 'All' && !showAdvCat) || showAdvCat === c ? '#7A3B15' : 'var(--text-sub)', cursor: 'pointer', transition: 'all 0.12s',
                    }}>
                    {c === 'All' ? '🏷️ All' : c.replace('Adventure - ', '')}
                  </button>
                ))}
              </div>

              {/* Adventure Items Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
                {assets.filter(a => adventureCats.includes(a.cat)).filter(a => !showAdvCat || a.cat === showAdvCat).map(a => {
                  const usagePct = a.usageCount && a.usageCount > 50 ? Math.min((a.usageCount / 100) * 100, 100) : 0;
                  const catShort = a.cat.replace('Adventure - ', '');
                  const isExpired = a.safetyExpiry && a.safetyExpiry < today();
                  return (
                    <div key={a.id} className="card" style={{
                      position: 'relative', overflow: 'hidden',
                      borderTop: `3px solid ${isExpired ? '#DC2626' : conditionColor(a.condition)}`,
                      transition: 'transform 0.12s, box-shadow 0.12s',
                    }}>
                      {/* Top row: icon + name + badges */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: 'rgba(122,59,21,0.08)', fontSize: 18, flexShrink: 0,
                        }}>
                          {a.subcat?.toLowerCase().includes('helmet') ? '⛑️' :
                           a.subcat?.toLowerCase().includes('harness') ? '🦺' :
                           a.subcat?.toLowerCase().includes('rope') ? '🪢' :
                           a.subcat?.toLowerCase().includes('carabiner') ? '🔗' :
                           a.subcat?.toLowerCase().includes('tent') ? '⛺' :
                           a.subcat?.toLowerCase().includes('sleep') ? '🛌' :
                           a.subcat?.toLowerCase().includes('bag') || a.name?.toLowerCase().includes('pack') ? '🎒' :
                           a.subcat?.toLowerCase().includes('first') ? '🏥' :
                           a.subcat?.toLowerCase().includes('radio') || a.subcat?.toLowerCase().includes('walkie') ? '📻' :
                           a.subcat?.toLowerCase().includes('gps') || a.subcat?.toLowerCase().includes('beacon') ? '📍' :
                           a.subcat?.toLowerCase().includes('power') || a.subcat?.toLowerCase().includes('battery') ? '🔋' :
                           a.subcat?.toLowerCase().includes('tool') || a.subcat?.toLowerCase().includes('repair') ? '🔧' :
                           a.subcat?.toLowerCase().includes('water') ? '💧' :
                           a.subcat?.toLowerCase().includes('belt') || a.subcat?.toLowerCase().includes('rescue') ? '🦺' : '🧗'}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{a.name}</div>
                          <div style={{ fontSize: 10, color: '#7A3B15', fontWeight: 600, marginTop: 1 }}>{catShort} · {a.subcat}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end', flexShrink: 0 }}>
                          {statusBadge(a.condition)}
                          <span style={{
                            fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 4,
                            background: isExpired ? 'rgba(220,38,38,0.1)' : a.safetyCertStatus === 'Valid' ? 'rgba(26,107,74,0.1)' : 'rgba(234,88,12,0.1)',
                            color: isExpired ? '#DC2626' : a.safetyCertStatus === 'Valid' ? '#1A6B4A' : '#EA580C',
                          }}>{isExpired ? '⚠️ Expired' : a.safetyCertStatus || 'N/A'}</span>
                        </div>
                      </div>

                      {/* Quantity + Location row */}
                      <div style={{ display: 'flex', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6,
                          background: 'rgba(26,107,74,0.08)', fontSize: 18, fontWeight: 700, color: '#1A6B4A',
                        }}>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>Qty</span>
                          <span>{a.qty}</span>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>{a.unit || 'pcs'}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6, background: 'rgba(100,116,139,0.06)', fontSize: 11, color: 'var(--text-sub)' }}>
                          📍 {a.location}
                        </div>
                      </div>

                      {/* Detail row */}
                      <div style={{ display: 'flex', gap: 12, fontSize: 10, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
                        <span>👤 ID: <strong>{a.id}</strong></span>
                        <span>🧗 Usage: <strong>{a.usageCount || 0}x</strong></span>
                        <span>🔍 Last: <strong>{a.lastInspected || '—'}</strong></span>
                        {a.safetyExpiry && <span>🧪 Cert: <strong style={{ color: isExpired ? '#DC2626' : '#1A6B4A' }}>{a.safetyExpiry}</strong></span>}
                      </div>

                      {/* Usage bar */}
                      {usagePct > 0 && (
                        <div style={{ marginTop: 8, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${usagePct}%`, background: usagePct > 80 ? '#DC2626' : usagePct > 50 ? '#EA580C' : '#1A6B4A', borderRadius: 2 }} />
                        </div>
                      )}

                      {/* Expired alert */}
                      {isExpired && (
                        <div style={{ fontSize: 10, color: '#DC2626', marginTop: 6, fontWeight: 600 }}>⚠️ Certification expired — schedule inspection</div>
                      )}

                      {/* Supplier */}
                      {a.supplier && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>🏭 {a.supplier}</div>}

                      {/* Actions */}
                      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setEditId(a.id); setShowForm('asset'); }}>✏️ Edit</button>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('inspection'); setEditId(a.id); }}>🔍 Inspect</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#dcfce7', color: '#1A6B4A' }} onClick={() => {
                          setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x));
                          addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id);
                        }}>📤 Issue</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#fef2f2', color: '#991b1b' }} onClick={() => {
                          if (confirm(`Delete "${a.name}" (${a.id})?`)) {
                            setAssets(prev => prev.filter(x => x.id !== a.id));
                            addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id);
                          }
                        }}>🗑️ Delete</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ─── ADVENTURE EQUIPMENT ─── */}
          {view === 'adv-equip' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}>🎒 Adventure Equipment ({assets.filter(a => adventureCats.includes(a.cat)).length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    const items = assets.filter(a => adventureCats.includes(a.cat));
                    printContent('Adventure Equipment Inventory', `<table><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Subcat</th><th>Qty</th><th>Status</th><th>Condition</th><th>Location</th><th>Cert Expiry</th></tr></thead>
                    <tbody>${items.map(a => `<tr><td>${a.id}</td><td>${a.name}</td><td>${a.cat}</td><td>${a.subcat}</td><td>${a.qty}</td><td><span class="badge badge-${a.status === 'Active' || a.status === 'Available' ? 'green' : 'gold'}">${a.status}</span></td><td><span class="badge badge-${a.condition === 'Excellent' || a.condition === 'Good' ? 'green' : a.condition === 'Fair' ? 'gold' : 'red'}">${a.condition}</span></td><td>${a.location}</td><td>${a.safetyExpiry || '—'}</td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Equipment</button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setCatFilter(c)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4, padding: '5px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `2px solid ${catFilter === c ? '#7A3B15' : 'var(--border)'}`,
                      background: catFilter === c ? 'rgba(122,59,21,0.1)' : 'transparent',
                      color: catFilter === c ? '#7A3B15' : 'var(--text-sub)', cursor: 'pointer', transition: 'all 0.12s',
                    }}>
                    {c === 'All' ? '🏷️ All' : c.replace('Adventure - ', '').replace(' &', ',')}
                  </button>
                ))}
                <input className="form-input" style={{ flex: 1, minWidth: 180, fontSize: 11, padding: '6px 10px', borderRadius: 8 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Search name / ID" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
                {assets.filter(a => adventureCats.includes(a.cat) && (catFilter === 'All' || a.cat === catFilter) && (!search || a.name.toLowerCase().includes(search.toLowerCase()) || a.id.toLowerCase().includes(search.toLowerCase()))).map(a => {
                  const usagePct = a.usageCount && a.usageCount > 50 ? Math.min((a.usageCount / 100) * 100, 100) : 0;
                  const catShort = a.cat.replace('Adventure - ', '');
                  const isExpired = a.safetyExpiry && a.safetyExpiry < today();
                  const catIcon = a.subcat?.toLowerCase().includes('helmet') ? '⛑️' :
                    a.subcat?.toLowerCase().includes('harness') ? '🦺' :
                    a.subcat?.toLowerCase().includes('rope') ? '🪢' :
                    a.subcat?.toLowerCase().includes('carabiner') ? '🔗' :
                    a.subcat?.toLowerCase().includes('tent') ? '⛺' :
                    a.subcat?.toLowerCase().includes('sleep') ? '🛌' :
                    a.subcat?.toLowerCase().includes('bag') || a.name?.toLowerCase().includes('pack') ? '🎒' :
                    a.subcat?.toLowerCase().includes('first') ? '🏥' :
                    a.subcat?.toLowerCase().includes('radio') || a.subcat?.toLowerCase().includes('walkie') ? '📻' :
                    a.subcat?.toLowerCase().includes('gps') || a.subcat?.toLowerCase().includes('beacon') ? '📍' :
                    a.subcat?.toLowerCase().includes('power') || a.subcat?.toLowerCase().includes('battery') ? '🔋' :
                    a.subcat?.toLowerCase().includes('tool') || a.subcat?.toLowerCase().includes('repair') ? '🔧' :
                    a.subcat?.toLowerCase().includes('water') ? '💧' :
                    a.subcat?.toLowerCase().includes('belt') || a.subcat?.toLowerCase().includes('rescue') ? '🦺' : '🧗';
                  return (
                    <div key={a.id} className="card" style={{
                      position: 'relative', overflow: 'hidden',
                      borderTop: `3px solid ${isExpired ? '#DC2626' : conditionColor(a.condition)}`,
                      transition: 'transform 0.12s, box-shadow 0.12s',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: 'rgba(122,59,21,0.08)', fontSize: 18, flexShrink: 0,
                        }}>{catIcon}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{a.name}</div>
                          <div style={{ fontSize: 10, color: '#7A3B15', fontWeight: 600, marginTop: 1 }}>{catShort} · {a.subcat}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end', flexShrink: 0 }}>
                          {statusBadge(a.condition)}
                          <span style={{
                            fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 4,
                            background: isExpired ? 'rgba(220,38,38,0.1)' : a.safetyCertStatus === 'Valid' ? 'rgba(26,107,74,0.1)' : 'rgba(234,88,12,0.1)',
                            color: isExpired ? '#DC2626' : a.safetyCertStatus === 'Valid' ? '#1A6B4A' : '#EA580C',
                          }}>{isExpired ? '⚠️ Expired' : a.safetyCertStatus || 'N/A'}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6,
                          background: 'rgba(26,107,74,0.08)', fontSize: 18, fontWeight: 700, color: '#1A6B4A',
                        }}>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>Qty</span>
                          <span>{a.qty}</span>
                          <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-sub)' }}>{a.unit || 'pcs'}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6, background: 'rgba(100,116,139,0.06)', fontSize: 11, color: 'var(--text-sub)' }}>
                          📍 {a.location}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, fontSize: 10, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
                        <span>🆔 <strong>{a.id}</strong></span>
                        <span>🧗 Usage: <strong>{a.usageCount || 0}x</strong></span>
                        <span>🔍 Last: <strong>{a.lastInspected || '—'}</strong></span>
                        {a.safetyExpiry && <span>🧪 Cert: <strong style={{ color: isExpired ? '#DC2626' : '#1A6B4A' }}>{a.safetyExpiry}</strong></span>}
                      </div>
                      {usagePct > 0 && (
                        <div style={{ marginTop: 8, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${usagePct}%`, background: usagePct > 80 ? '#DC2626' : usagePct > 50 ? '#EA580C' : '#1A6B4A', borderRadius: 2 }} />
                        </div>
                      )}
                      {isExpired && (
                        <div style={{ fontSize: 10, color: '#DC2626', marginTop: 6, fontWeight: 600 }}>⚠️ Certification expired — schedule inspection</div>
                      )}
                      {a.supplier && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>🏭 {a.supplier}</div>}
                      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setEditId(a.id); setShowForm('asset'); }}>✏️ Edit</button>
                        <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('inspection'); setEditId(a.id); }}>🔍 Inspect</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#dcfce7', color: '#1A6B4A' }} onClick={() => {
                          setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x));
                          addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id);
                        }}>📤 Issue</button>
                        <button className="btn-sm" style={{ fontSize: 9, background: '#fef2f2', color: '#991b1b' }} onClick={() => {
                          if (confirm(`Delete "${a.name}" (${a.id})?`)) {
                            setAssets(prev => prev.filter(x => x.id !== a.id));
                            addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id);
                          }
                        }}>🗑️ Delete</button>
                      </div>
                    </div>
                  );
                })}
                {assets.filter(a => adventureCats.includes(a.cat)).length === 0 && (
                  <div className="placeholder"><div className="ph-icon">🎒</div><div className="ph-title">No adventure equipment registered</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── INSPECTIONS ─── */}
          {view === 'inspections' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>🔍 Inspections ({inspections.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Inspection Records', `<table><thead><tr><th>Asset</th><th>Inspector</th><th>Date</th><th>Condition</th><th>Status</th><th>Next Inspection</th></tr></thead>
                    <tbody>${inspections.map(i => `<tr><td>${i.assetName}</td><td>${i.inspector}</td><td>${i.date}</td><td>${i.condition}</td><td><span class="badge badge-${i.status === 'Pass' ? 'green' : i.status === 'Fail' ? 'red' : 'gold'}">${i.status}</span></td><td>${i.nextInspection}</td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('inspection'); }}>+ New Inspection</button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>{inspections.filter(i => i.status === 'Pass').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Passed</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#EA580C' }}>{inspections.filter(i => i.status === 'Requires Repair').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Requires Repair</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #DC2626' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#DC2626' }}>{inspections.filter(i => i.status === 'Fail').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Failed</div></div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {inspections.map(i => (
                  <div key={i.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{i.assetName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>🔍 {i.inspector} · 📅 {i.date}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Condition: {statusBadge(i.condition)} · Next: {i.nextInspection}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>Findings: {i.findings}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>Action: {i.action}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {statusBadge(i.status)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── HISTORY ─── */}
          {view === 'history' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📜 Asset History ({history.length})</div>
                <button className="btn-sm" onClick={() => {
                  printContent('Asset History Log', `<table><thead><tr><th>Date</th><th>Asset</th><th>Action</th><th>User</th><th>Details</th></tr></thead>
                  <tbody>${history.map(h => `<tr><td>${h.date}</td><td>${h.assetName}</td><td><span class="badge badge-blue">${h.action}</span></td><td>${h.user}</td><td>${h.details}</td></tr>`).join('')}</tbody></table>`);
                }}>🖨️</button>
              </div>

              {/* Summary */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, fontSize: 11, flexWrap: 'wrap' }}>
                {['Purchased', 'Assigned', 'Inspected', 'Used in Trip', 'Returned', 'Repaired'].map(action => {
                  const count = history.filter(h => h.action === action).length;
                  return count > 0 && (
                    <span key={action} className="card-sm" style={{ padding: '4px 10px', display: 'flex', gap: 4, alignItems: 'center' }}>
                      <span>{action === 'Purchased' ? '🛒' : action === 'Assigned' ? '👤' : action === 'Inspected' ? '🔍' : action === 'Used in Trip' ? '🧗' : action === 'Returned' ? '📥' : '🔧'}</span>
                      <strong>{count}</strong> {action}
                    </span>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {history.map(h => (
                  <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 14 }}>
                        {h.action === 'Purchased' ? '🛒' : h.action === 'Assigned' ? '👤' : h.action === 'Inspected' ? '🔍' : h.action === 'Used in Trip' ? '🧗' : h.action === 'Returned' ? '📥' : h.action === 'Repaired' ? '🔧' : '📋'}
                      </span>
                      <div>
                        <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}</span>
                        <span style={{ color: 'var(--text-sub)', marginLeft: 4 }}>{h.assetName}</span>
                        <span style={{ color: 'var(--muted)', marginLeft: 4 }}>— {h.details}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, color: 'var(--muted)', fontSize: 10 }}>
                      <span>{h.user}</span>
                      <span>{h.date}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

        </div>
      </div>

      {/* ─── FORMS ─── */}

      {showForm === 'asset' && (
        <AssetForm
          editAsset={editId ? assets.find(a => a.id === editId) || null : null}
          employees={employees}
          onSave={(a) => {
            if (editId) {
              setAssets(prev => prev.map(x => x.id === editId ? { ...x, ...a } : x));
              addActivity('Inspected', a.name, currentUser?.name || '', 'Asset updated', editId);
            } else {
              const id = `A-${String(assets.length + 1).padStart(4, '0')}`;
              const qrData = `${id}|${a.name}|${a.cat}|${a.status}|${a.condition}|${a.location}`;
              setAssets(prev => [{ ...a, id, qrData, usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' }, ...prev]);
              addActivity('Purchased', a.name, currentUser?.name || '', 'Asset registered in system', id);
            }
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'request' && (
        <RequestForm
          employees={employees}
          onSave={(r) => {
            setRequests(prev => [{ ...r, id: `AR-${String(prev.length + 1).padStart(3, '0')}`, status: 'Pending', managerApproval: null, assetAdminApproval: null, submittedBy: currentUser?.name || '', submittedDate: today(), issuedDate: '', returnedDate: '' }, ...prev]);
            setShowForm(null);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {showForm === 'inspection' && (
        <InspectionForm
          assets={assets}
          editAssetId={editId}
          onSave={(i) => {
            setInspections(prev => [{ ...i, id: `AI-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            // Update asset condition
            setAssets(prev => prev.map(x => x.id === i.assetId ? { ...x, condition: i.condition, lastInspected: i.date } : x));
            addActivity('Inspected', i.assetName, currentUser?.name || '', `Condition: ${i.condition}. ${i.findings}`, i.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'movement' && (
        <MovementForm
          assets={assets}
          editAssetId={editId}
          onSave={(t) => {
            setTransactions(prev => [{ ...t, id: `TXN-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            addActivity(t.type === 'Check Out' ? 'Assigned' : t.type === 'Check In' ? 'Returned' : t.type === 'Maintenance' ? 'Repaired' : 'Assigned',
              t.notes, currentUser?.name || '', `${t.type}: ${t.from} → ${t.to}`, t.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

    </div>
  );
}

/* ─── FORMS ─── */

function AssetForm({ editAsset, employees, onSave, onClose }: {
  editAsset: Asset | null; employees: { id: string; name: string; dept: string }[]; onSave: (a: Omit<Asset, 'id' | 'qrData' | 'usageCount' | 'lastInspected' | 'safetyExpiry' | 'safetyCertStatus'>) => void; onClose: () => void;
}) {
  const [name, setName] = useState(editAsset?.name || '');
  const [cat, setCat] = useState(editAsset?.cat || 'IT Equipment');
  const [subcat, setSubcat] = useState(editAsset?.subcat || '');
  const [dept, setDept] = useState(editAsset?.dept || 'IT');
  const [location, setLocation] = useState(editAsset?.location || '');
  const [qty, setQty] = useState(editAsset?.qty || 1);
  const [unit, setUnit] = useState(editAsset?.unit || 'unit');
  const [value, setValue] = useState(editAsset?.value || 0);
  const [purchaseCost, setPurchaseCost] = useState(editAsset?.purchaseCost || 0);
  const [purchaseDate, setPurchaseDate] = useState(editAsset?.purchaseDate || today());
  const [supplier, setSupplier] = useState(editAsset?.supplier || '');
  const [warranty, setWarranty] = useState(editAsset?.warranty || '');
  const [status, setStatus] = useState(editAsset?.status || 'Active');
  const [condition, setCondition] = useState(editAsset?.condition || 'Good');
  const [assignedTo, setAssignedTo] = useState(editAsset?.assignedTo || '');
  const [assignedEmp, setAssignedEmp] = useState(editAsset?.assignedEmp || '');
  const [minStock, setMinStock] = useState(editAsset?.minStock || 0);
  const [maintInterval, setMaintInterval] = useState(editAsset?.maintInterval || 0);
  const [lastMaint, setLastMaint] = useState(editAsset?.lastMaint || '');
  const [notes, setNotes] = useState(editAsset?.notes || '');
  const catCfg = ASSET_CATS.find(c => c.cat === cat);
  const subcats = catCfg?.subcats || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !cat || !subcat) return;
    const nextMaint = lastMaint && maintInterval > 0 ? (() => { const d = new Date(lastMaint); d.setDate(d.getDate() + maintInterval); return d.toISOString().slice(0, 10); })() : '';
    onSave({ name, cat, subcat, dept, location, qty, unit, minStock, value, purchaseCost, purchaseDate, supplier, warranty, status, condition, assignedTo, assignedEmp, maintInterval, lastMaint, nextMaint, notes, image: '' });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editAsset ? '✏️ Edit Asset' : '🏷️ Add Asset'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Asset Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={cat} onChange={e => { setCat(e.target.value); setSubcat(''); }}>
                {ASSET_CATS.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Subcategory *</label>
              <select className="form-select" value={subcat} onChange={e => setSubcat(e.target.value)} required>
                <option value="">Select</option>
                {subcats.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Department</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)}>
                {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Location</label>
              <select className="form-select" value={location} onChange={e => setLocation(e.target.value)}>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Unit</label>
              <select className="form-select" value={unit} onChange={e => setUnit(e.target.value)}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Min Stock</label><input className="form-input" type="number" min={0} value={minStock} onChange={e => setMinStock(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Value (AED)</label><input className="form-input" type="number" min={0} value={value || ''} onChange={e => setValue(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Purchase Cost</label><input className="form-input" type="number" min={0} value={purchaseCost || ''} onChange={e => setPurchaseCost(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Purchase Date</label><input className="form-input" type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Supplier</label>
              <select className="form-select" value={supplier} onChange={e => setSupplier(e.target.value)}>
                <option value="">Select</option>
                {SUPPLIERS.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Warranty Until</label><input className="form-input" type="date" value={warranty} onChange={e => setWarranty(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Assigned To</label>
              <select className="form-select" value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
                <option value="">Select</option>
                {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Assigned Employee</label>
            <select className="form-select" value={assignedEmp} onChange={e => setAssignedEmp(e.target.value)}>
              <option value="">Select</option>
              {employees.map(e => <option key={e.id} value={e.name}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Maint Interval (days)</label><input className="form-input" type="number" min={0} value={maintInterval} onChange={e => setMaintInterval(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Last Maintenance</label><input className="form-input" type="date" value={lastMaint} onChange={e => setLastMaint(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editAsset ? 'Update' : 'Add Asset'}</button></div>
        </form>
      </div>
    </div>
  );
}

function RequestForm({ employees, onSave, onClose }: {
  employees: { id: string; name: string; dept: string }[]; onSave: (r: Omit<AssetRequest, 'id' | 'status' | 'managerApproval' | 'assetAdminApproval' | 'submittedBy' | 'submittedDate' | 'issuedDate' | 'returnedDate'>) => void; onClose: () => void;
}) {
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [assetCat, setAssetCat] = useState('Hiking & Climbing');
  const [assetType, setAssetType] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purpose, setPurpose] = useState('');
  const [requiredDate, setRequiredDate] = useState(today());
  const [returnDate, setReturnDate] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [tripName, setTripName] = useState('');
  const emp = employees.find(e => e.id === empId);
  const catCfg = ASSET_CATS.find(c => c.cat === assetCat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !assetType || !purpose) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', assetCat, assetType, quantity, purpose, requiredDate, returnDate, priority, attachment: '', tripName });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">📋 New Asset Request</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={assetCat} onChange={e => { setAssetCat(e.target.value); setAssetType(''); }}>
                {ASSET_CATS.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={assetType} onChange={e => setAssetType(e.target.value)} required>
                <option value="">Select</option>
                {(catCfg?.subcats || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Quantity *</label><input className="form-input" type="number" min={1} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={purpose} onChange={e => setPurpose(e.target.value)} required placeholder="Trip / Office / Training" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Required Date *</label><input className="form-input" type="date" value={requiredDate} onChange={e => setRequiredDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Return Date</label><input className="form-input" type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Trip Name (optional)</label><input className="form-input" value={tripName} onChange={e => setTripName(e.target.value)} placeholder="e.g. Jebel Jais Climb" /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Request</button></div>
        </form>
      </div>
    </div>
  );
}

function InspectionForm({ assets, editAssetId, onSave, onClose }: {
  assets: Asset[]; editAssetId: string | null; onSave: (i: Omit<AssetInspection, 'id'>) => void; onClose: () => void;
}) {
  const [assetId, setAssetId] = useState(editAssetId || assets[0]?.id || '');
  const [inspector, setInspector] = useState('');
  const [date, setDate] = useState(today());
  const [condition, setCondition] = useState('Good');
  const [findings, setFindings] = useState('');
  const [action, setAction] = useState('');
  const [status, setStatus] = useState<'Pass' | 'Fail' | 'Requires Repair'>('Pass');
  const [nextInspection, setNextInspection] = useState('');
  const asset = assets.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !inspector) return;
    onSave({ assetId, assetName: asset?.name || '', inspector, date, condition, findings, action, nextInspection, status });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">🔍 New Inspection</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Asset *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Inspector *</label><input className="form-input" value={inspector} onChange={e => setInspector(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                {['Excellent', 'Good', 'Fair', 'Poor', 'Damaged'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Status *</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="Pass">Pass</option><option value="Fail">Fail</option><option value="Requires Repair">Requires Repair</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Findings</label><textarea className="form-input" rows={2} value={findings} onChange={e => setFindings(e.target.value)} placeholder="Describe what was found" /></div>
          <div className="form-group"><label className="form-label">Action Taken</label><input className="form-input" value={action} onChange={e => setAction(e.target.value)} placeholder="e.g. Return to inventory, Schedule repair" /></div>
          <div className="form-group"><label className="form-label">Next Inspection Date</label><input className="form-input" type="date" value={nextInspection} onChange={e => setNextInspection(e.target.value)} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Save Inspection</button></div>
        </form>
      </div>
    </div>
  );
}

function MovementForm({ assets, editAssetId, onSave, onClose }: {
  assets: Asset[]; editAssetId: string | null; onSave: (t: Omit<InventoryTransaction, 'id'>) => void; onClose: () => void;
}) {
  const [assetId, setAssetId] = useState(editAssetId || assets[0]?.id || '');
  const [type, setType] = useState<'Check Out' | 'Check In' | 'Restock' | 'Transfer' | 'Maintenance'>('Check Out');
  const [qty, setQty] = useState(1);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [by, setBy] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const asset = assets.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !from || !by) return;
    onSave({ assetId, type, qty, from, to, by, date, notes });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">📦 Record Movement</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Asset *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={type} onChange={e => setType(e.target.value as typeof type)}>
                <option value="Check Out">Check Out</option><option value="Check In">Check In</option>
                <option value="Restock">Restock</option><option value="Transfer">Transfer</option><option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">From *</label>
              <select className="form-select" value={from} onChange={e => setFrom(e.target.value)} required>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">To</label>
              <select className="form-select" value={to} onChange={e => setTo(e.target.value)}>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Handled By *</label><input className="form-input" value={by} onChange={e => setBy(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label><input className="form-input" value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Record</button></div>
        </form>
      </div>
    </div>
  );
}
