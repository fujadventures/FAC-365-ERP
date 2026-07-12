'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { EMPLOYEES } from '@/data/employees';
import type { Asset, AssetRequest, AssetInspection, AssetHistoryEntry } from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import DeptEmployees from '@/components/ui/DeptEmployees';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { sanitizeRichHtml } from '@/lib/crypto';

type View = 'dashboard' | 'climbing' | 'trekking' | 'safety' | 'comms' | 'support' | 'requests' | 'inspections' | 'calendar';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard',           icon: '' },
  { id: 'climbing',  label: 'Climbing Equipment',  icon: '' },
  { id: 'trekking',  label: 'Trekking & Outdoor Gear', icon: '' },
  { id: 'safety',    label: 'Safety Equipment',    icon: '' },
  { id: 'comms',     label: 'Communication & Tracking', icon: '' },
  { id: 'support',   label: 'Support Equipment',   icon: '' },
  { id: 'requests',  label: 'Requests',            icon: '' },
  { id: 'inspections', label: 'Inspections',       icon: '' },
  { id: 'calendar',    label: 'Calendar',          icon: '' },
];

const CAT_MAP: Record<View, { cat: string; subcats: string[] }> = {
  dashboard: { cat: '', subcats: [] },
  climbing: { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
  trekking: { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
  safety: { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
  comms: { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
  support: { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  requests: { cat: '', subcats: [] },
  inspections: { cat: '', subcats: [] },
  calendar: { cat: '', subcats: [] },
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = {
  ITEMS: 'adv_items', REQUESTS: 'adv_requests', INSPECTIONS: 'adv_inspections', HISTORY: 'adv_history',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Available: 'badge-green', 'In Use': 'badge-blue', 'In Maintenance': 'badge-gold', Retired: 'badge-gray', Damaged: 'badge-red',
    New: 'badge-green', Good: 'badge-blue', Worn: 'badge-gold', 'Needs Repair': 'badge-gold',
    REQ_SUB: 'badge-blue', PEND_DEPT: 'badge-gold', DEPT_REJ: 'badge-red',
    PEND_FINAL: 'badge-gold', APPROVED: 'badge-green', FINAL_REJ: 'badge-red',
    ISSUED: 'badge-blue', RETURNED: 'badge-gray',
    Pass: 'badge-green', Fail: 'badge-red', 'Requires Repair': 'badge-gold',
    Valid: 'badge-green', Expired: 'badge-red',
    Low: 'badge-gray', Medium: 'badge-blue', High: 'badge-gold', Urgent: 'badge-red',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const subcatIcon: Record<string, string> = {
  Helmets: '', Harnesses: '', Ropes: '', 'Ropes (Static / Dynamic)': '', Carabiners: '', 'Belay Devices': '', Quickdraws: '', 'Climbing Shoes': '', 'Chalk Bags': '',
  Backpacks: '', Tents: '', 'Sleeping Bags': '', Mats: '', 'Trekking Poles': '', 'Torches/Headlamps': '', 'Torches / Headlamps': '',
  'First Aid Kits': '', 'Safety Locks': '', 'Emergency Ropes': '', 'Rescue Kits': '', 'Reflective Jackets': '',
  'Walkie Talkies': '', 'GPS Devices': '', 'Radio Units': '', 'Emergency Beacons': '',
  'Tool Kits': '', 'Repair Kits': '', 'Batteries/Power Banks': '', 'Batteries / Power Banks': '', 'Water Containers': '',
};

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 22px; color: #1A6B4A; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #1A6B4A; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th { background: #1A6B4A; color: #fff; padding: 8px 10px; text-align: left; }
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
    ${sanitizeRichHtml(bodyHtml)}
    <script>window.print()</script></body></html>`);
  w.document.close();
};

const LOCATIONS = ['Store Room A', 'Store Room B', 'Climbing Gear Room', 'Camping Store', 'First Aid Station', 'Training Centre', 'Vehicle Bay', 'Field'];

const INITIAL_ADV_ITEMS: Asset[] = [];

export default function Adventure() {
  const { currentUser } = useERP();

  const [view, setView] = useState<View>('dashboard');
  const [items, setItems] = useState<Asset[]>(() => {
    const saved = loadPersisted<Asset[]>(LS.ITEMS, []);
    if (!saved || saved.length === 0) return INITIAL_ADV_ITEMS;
    return saved;
  });
  const [requests, setRequests] = useState<AssetRequest[]>(() => {
    const saved = loadPersisted<AssetRequest[]>(LS.REQUESTS, []);
    if (saved && saved.length > 0 && !saved[0].status.startsWith('REQ_') && !saved[0].status.startsWith('PEND_') && !saved[0].status.startsWith('DEPT_') && !saved[0].status.startsWith('FINAL_')) {
      return [];
    }
    return saved || [];
  });
  const [inspections, setInspections] = useState<AssetInspection[]>(() => loadPersisted(LS.INSPECTIONS, []));
  const [history, setHistory] = useState<AssetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, []));

  useEffect(() => { savePersisted(LS.ITEMS, items); }, [items]);
  useEffect(() => { savePersisted(LS.REQUESTS, requests); }, [requests]);
  useEffect(() => { savePersisted(LS.INSPECTIONS, inspections); }, [inspections]);
  useEffect(() => { savePersisted(LS.HISTORY, history); }, [history]);

  const [showForm, setShowForm] = useState<'item' | 'request' | 'inspection' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<Asset | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [reqFilter, setReqFilter] = useState('all');

  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const addHistory = useCallback((action: string, name: string, user: string, details: string, assetId: string) => {
    setHistory(prev => [{ id: `AH-${Date.now()}`, assetId, assetName: name, action, user, date: today(), details }, ...prev]);
  }, []);

  const itemsByCat = useCallback((cat: string) => items.filter(i => i.cat === cat), [items]);

  const totalItems = items.length;
  const filteredItems = searchQuery
    ? items.filter(i => i.name.toLowerCase().includes(searchQuery.toLowerCase()) || i.id.toLowerCase().includes(searchQuery.toLowerCase()) || i.subcat.toLowerCase().includes(searchQuery.toLowerCase()) || (i.supplier && i.supplier.toLowerCase().includes(searchQuery.toLowerCase())))
    : items;
  const availableItems = items.filter(i => i.status === 'Available').length;
  const inUseItems = items.filter(i => i.status === 'In Use').length;
  const damagedItems = items.filter(i => i.condition === 'Damaged' || i.condition === 'Worn').length;

  return (
    <div className="module-content">
      <ModuleHeader moduleId="adventure" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Adventure</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item${view === v.id ? ' active' : ''}`} onClick={() => setView(v.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {v.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {v.id === 'climbing' && <><path d="M2 17l6-10 4 6 3-4 5 8" /></>}
                {v.id === 'trekking' && <><path d="M6 17V9a4 4 0 0 1 4-4h0a4 4 0 0 1 4 4v8" /><path d="M6 17h8M6 13h8" /></>}
                {v.id === 'safety' && <><path d="M10 2l6 3v4c0 4-3 8-6 9-3-1-6-5-6-9V5l6-3z" /></>}
                {v.id === 'comms' && <><path d="M7 2v16M13 2v16M3 7h14M2 12h16" /><circle cx="10" cy="5" r="1" /></>}
                {v.id === 'support' && <><path d="M16 5l-7 7" /><path d="M5 11l4 4" /><circle cx="16" cy="5" r="3" /><circle cx="5" cy="11" r="3" /></>}
                {v.id === 'requests' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /></>}
                {v.id === 'inspections' && <><rect x="5" y="3" width="10" height="14" rx="1" /><path d="M8 3V2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1" /><path d="M7 9l2 2 4-4" /></>}
                {v.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>

          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
            <>
              <DeptEmployees dept="Adventure" />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                <div className="section-header" style={{ margin: 0 }}>
                  <div className="section-title">Adventure Equipment Dashboard</div>
                  <div className="section-sub">Overview of all adventure equipment and inventory</div>
                </div>
                <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('item'); }}>+ Add Equipment</button>
              </div>
              <div className="kpi-grid" style={{ marginBottom: 6 }}>
                {[
                  { icon: '', val: itemsByCat('Climbing').reduce((s, a) => s + a.qty, 0), lbl: 'Climbing Equipment', color: '#1A6B4A' },
                  { icon: '', val: itemsByCat('Trekking & Outdoor').reduce((s, a) => s + a.qty, 0), lbl: 'Trekking & Outdoor Gear', color: '#EA580C' },
                  { icon: '', val: itemsByCat('Safety').reduce((s, a) => s + a.qty, 0), lbl: 'Safety Equipment', color: '#005172' },
                  { icon: '', val: itemsByCat('Communication & Tracking').reduce((s, a) => s + a.qty, 0), lbl: 'Communication & Tracking', color: '#6366F1' },
                  { icon: '', val: itemsByCat('Support').reduce((s, a) => s + a.qty, 0), lbl: 'Support Equipment', color: '#7A3B15' },
                ].map((s, idx) => (
                  <div key={s.lbl} className={`kpi-card k${idx + 1}`} style={{ cursor: 'pointer' }}
                    onClick={() => {
                      const v = s.lbl === 'Climbing Equipment' ? 'climbing' : s.lbl === 'Trekking & Outdoor Gear' ? 'trekking' : s.lbl === 'Safety Equipment' ? 'safety' : s.lbl === 'Communication & Tracking' ? 'comms' : 'support';
                      setView(v as View);
                    }}>
                    <div className="kpi-top">
                      <div className="kpi-icon" style={{ color: s.color }}>{s.icon}</div>
                    </div>
                    <div className="kpi-label">{s.lbl}</div>
                    <div className="kpi-value" style={{ color: s.color }}>{s.val}</div>
                  </div>
                ))}
              </div>

              {/* Quick actions */}
              <div className="panel" style={{ marginBottom: 16 }}>
                <div className="panel-head">
                  <div>
                    <div className="panel-title">Quick Actions</div>
                    <div className="panel-sub">Common equipment management tasks</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('item'); }}> Add Equipment</button>
                  <button className="btn-secondary" onClick={() => { setEditId(null); setShowForm('request'); }}> New Request</button>
                  <button className="btn-secondary" onClick={() => { setEditId(null); setShowForm('inspection'); }}> New Inspection</button>
                </div>
              </div>

              {/* All Equipment — Excel Table View */}
              <div className="panel" style={{ marginBottom: 16 }}>
                <div className="panel-head">
                  <div>
                    <div className="panel-title">All Equipment ({items.length})</div>
                    <div className="panel-sub">Equipment inventory with search</div>
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                    <input className="form-input" style={{ width: 200, fontSize: 11, padding: '4px 8px' }} placeholder="Search equipment..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                  </div>
                  <div style={{ overflow: 'auto' }}>
                    <div style={{ minWidth: 1400 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '65px 1.3fr 100px 110px 120px 45px 65px 65px 85px 100px 100px 100px 85px 80px', gap: 6, padding: '7px 10px', background: 'var(--row-hover)', fontSize: 8, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.3px', borderBottom: '1px solid var(--border)' }}>
                        <div>ID</div>
                        <div>Name</div>
                        <div>Category</div>
                        <div>Subcategory</div>
                        <div>Location</div>
                        <div>Qty</div>
                        <div>Condition</div>
                        <div>Status</div>
                        <div>Purch Date</div>
                        <div>Purch Cost</div>
                        <div>Curr Value</div>
                        <div>Supplier</div>
                        <div>Warranty</div>
                        <div>Safety Cert</div>
                      </div>
                      {filteredItems.map(a => (
                        <div key={a.id} onClick={() => setDetailItem(detailItem?.id === a.id ? null : a)}
                          style={{ display: 'grid', gridTemplateColumns: '65px 1.3fr 100px 110px 120px 45px 65px 65px 85px 100px 100px 100px 85px 80px', gap: 6, padding: '7px 10px', borderBottom: '1px solid var(--border)', fontSize: 9, cursor: 'pointer', alignItems: 'center', transition: 'background .1s', background: detailItem?.id === a.id ? 'var(--row-hover)' : '' }}
                          onMouseEnter={e => { if (detailItem?.id !== a.id) e.currentTarget.style.background = 'var(--row-hover)'; }}
                          onMouseLeave={e => { if (detailItem?.id !== a.id) e.currentTarget.style.background = ''; }}>
                          <div style={{ color: 'var(--muted)', fontSize: 8 }}>{a.id}</div>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
                          <div style={{ fontSize: 8, color: 'var(--text-sub)' }}>{a.cat}</div>
                          <div style={{ fontSize: 8, color: 'var(--text-sub)' }}>{a.subcat}</div>
                          <div style={{ fontSize: 8 }}>{a.location}</div>
                          <div style={{ fontWeight: 600 }}>{a.qty}</div>
                          <div>{statusBadge(a.condition)}</div>
                          <div>{statusBadge(a.status)}</div>
                          <div style={{ color: 'var(--text-sub)', fontSize: 8 }}>{a.purchaseDate || '—'}</div>
                          <div style={{ color: 'var(--text-sub)' }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : '—'}</div>
                          <div style={{ fontWeight: 600 }}>{a.value ? formatCurrency(a.value) : '—'}</div>
                          <div style={{ fontSize: 8 }}>{a.supplier || '—'}</div>
                          <div style={{ fontSize: 8, color: 'var(--text-sub)' }}>{a.warranty || '—'}</div>
                          <div style={{ fontSize: 8, color: a.safetyExpiry && a.safetyExpiry < today() ? '#DC2626' : '#1A6B4A' }}>{a.safetyExpiry || '—'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  {filteredItems.length === 0 && <div className="empty-state">
                    <div className="empty-title">No equipment found</div>
                    <div className="empty-desc">Try adjusting your search or add new equipment</div>
                  </div>}
                </div>
              </div>

              {/* Selected Item Detail */}
              {detailItem && (
                <div className="panel" style={{ marginBottom: 16, borderLeft: `4px solid ${detailItem.condition === 'New' || detailItem.condition === 'Good' ? '#1A6B4A' : detailItem.condition === 'Worn' ? '#EA580C' : '#DC2626'}` }}>
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">{detailItem.name} — Details</div>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn-sm" onClick={() => { setEditId(detailItem.id); setShowForm('item'); }}> Edit</button>
                      <button className="btn-sm" onClick={() => { setShowForm('inspection'); setEditId(detailItem.id); }}> Inspect</button>
                      <button className="btn-sm" onClick={() => setDetailItem(null)}> Close</button>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, fontSize: 11 }}>
                    <div><span style={{ color: 'var(--text-sub)' }}>ID:</span> {detailItem.id}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Category:</span> {detailItem.cat}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Subcategory:</span> {detailItem.subcat}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Location:</span> {detailItem.location}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Qty:</span> {detailItem.qty} {detailItem.unit}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Min Stock:</span> {detailItem.minStock || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Supplier:</span> {detailItem.supplier}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Purchase Date:</span> {detailItem.purchaseDate || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Purchase Cost:</span> {detailItem.purchaseCost ? formatCurrency(detailItem.purchaseCost) : '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Current Value:</span> {detailItem.value ? formatCurrency(detailItem.value) : '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Warranty:</span> {detailItem.warranty || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Condition:</span> {detailItem.condition}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Status:</span> {detailItem.status}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Assigned To:</span> {detailItem.assignedTo || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Assigned Emp:</span> {detailItem.assignedEmp || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Last Maint:</span> {detailItem.lastMaint || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Next Maint:</span> {detailItem.nextMaint || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Maint Interval:</span> {detailItem.maintInterval ? `${detailItem.maintInterval}d` : '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Last Inspected:</span> {detailItem.lastInspected || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Safety Expiry:</span> {detailItem.safetyExpiry || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Safety Cert:</span> {detailItem.safetyCertStatus || '—'}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Usage Count:</span> {detailItem.usageCount || 0}</div>
                    <div><span style={{ color: 'var(--text-sub)' }}>Notes:</span> {detailItem.notes || '—'}</div>
                  </div>
                  {detailItem.files && detailItem.files.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 4 }}>Attachments</div>
                      {detailItem.files.map((f, i) => <div key={i} style={{ fontSize: 10 }}>{f.name}</div>)}
                    </div>
                  )}
                </div>
              )}

              {/* Recent Activity */}
              <div className="panel">
                <div className="panel-head">
                  <div>
                    <div className="panel-title">Recent Activity</div>
                    <div className="panel-sub">Latest equipment activity and history</div>
                  </div>
                </div>
                <div>
                  {history.slice(0, 5).length > 0 ? history.slice(0, 5).map(h => (
                    <div key={h.id} style={{ display: 'flex', gap: 8, padding: '4px 8px', borderRadius: 6, background: 'var(--row-hover)', marginBottom: 3, fontSize: 10 }}>
                      <span>{h.action === 'Purchased' ? '' : h.action === 'Assigned' ? '' : h.action === 'Inspected' ? '' : h.action === 'Used in Trip' ? '' : h.action === 'Returned' ? '' : ''}</span>
                      <div><span style={{ fontWeight: 500 }}>{h.action}: {h.assetName}</span> <span style={{ color: 'var(--muted)' }}>· {h.date} · {h.user}</span></div>
                    </div>
                  )) : <div className="empty-state">
                    <div className="empty-title">No activity yet</div>
                    <div className="empty-desc">Equipment activity will appear here</div>
                  </div>}
                </div>
              </div>
            </>
          )}

          {/* ─── CATEGORY VIEWS (Climbing / Trekking / Safety / Comms / Support) ─── */}
          {(['climbing', 'trekking', 'safety', 'comms', 'support'] as View[]).includes(view) && (
            <>
              {(() => {
                const cfg = CAT_MAP[view];
                const catItems = itemsByCat(cfg.cat);
                const icon = view === 'climbing' ? '' : view === 'trekking' ? '' : view === 'safety' ? '' : view === 'comms' ? '' : '';
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div className="section-label" style={{ margin: 0 }}>{icon} {VIEWS.find(v => v.id === view)?.label} ({catItems.length})</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn-sm" onClick={() => {
                          printContent(`${VIEWS.find(v => v.id === view)?.label} Inventory`,
                            `<table><thead><tr><th>Name</th><th>Subcat</th><th>Qty</th><th>Condition</th><th>Status</th><th>Location</th></tr></thead>
                            <tbody>${catItems.map(a => `<tr><td>${a.name}</td><td>${a.subcat}</td><td>${a.qty}</td><td><span class="badge badge-${a.condition === 'New' || a.condition === 'Good' ? 'green' : a.condition === 'Worn' ? 'gold' : 'red'}">${a.condition}</span></td><td><span class="badge badge-${a.status === 'Available' ? 'green' : a.status === 'In Use' ? 'blue' : 'gold'}">${a.status}</span></td><td>${a.location}</td></tr>`).join('')}</tbody></table>`);
                        }}></button>
                        <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('item'); }}>+ Add Item</button>
                      </div>
                    </div>

                    {/* Subcategory summary */}
                    <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                      {cfg.subcats.map(sc => {
                        const scItems = catItems.filter(a => a.subcat === sc);
                        const total = scItems.reduce((s, a) => s + a.qty, 0);
                        const avail = scItems.filter(a => a.status === 'Available').reduce((s, a) => s + a.qty, 0);
                        return (
                          <div key={sc} className="card-sm" style={{ padding: '6px 10px', minWidth: 100 }}>
                            <div style={{ fontSize: 16 }}>{subcatIcon[sc] || ''}</div>
                            <div style={{ fontSize: 10, fontWeight: 600 }}>{sc}</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#1A6B4A' }}>{total}</div>
                            <div style={{ fontSize: 9, color: 'var(--muted)' }}>{avail} available</div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Items Table */}
                    <div className="card" style={{ padding: 0, overflow: 'auto' }}>
                      <div style={{ minWidth: 1200 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '70px 1.5fr 140px 120px 50px 80px 80px 100px 110px 100px 110px 80px', gap: 8, padding: '8px 12px', background: 'var(--row-hover)', fontSize: 9, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.5px', borderBottom: '1px solid var(--border)' }}>
                          <div>ID</div>
                          <div>Name</div>
                          <div>Subcategory</div>
                          <div>Location</div>
                          <div>Qty</div>
                          <div>Condition</div>
                          <div>Status</div>
                          <div>Purchase Date</div>
                          <div>Purchase Cost</div>
                          <div>Current Value</div>
                          <div>Supplier</div>
                          <div>Safety Cert</div>
                        </div>
                        {catItems.map(a => (
                          <div key={a.id} onClick={() => setDetailItem(detailItem?.id === a.id ? null : a)}
                            style={{ display: 'grid', gridTemplateColumns: '70px 1.5fr 140px 120px 50px 80px 80px 100px 110px 100px 110px 80px', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 10, cursor: 'pointer', alignItems: 'center', transition: 'background .1s', background: detailItem?.id === a.id ? 'var(--row-hover)' : '' }}
                            onMouseEnter={e => { if (detailItem?.id !== a.id) e.currentTarget.style.background = 'var(--row-hover)'; }}
                            onMouseLeave={e => { if (detailItem?.id !== a.id) e.currentTarget.style.background = ''; }}>
                            <div style={{ color: 'var(--muted)', fontSize: 9 }}>{a.id}</div>
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: 11 }}>{a.name}</div>
                              <div style={{ fontSize: 9, color: 'var(--muted)' }}>{a.assignedEmp ? ` ${a.assignedEmp}` : ''}</div>
                            </div>
                            <div style={{ color: 'var(--text-sub)', fontSize: 9 }}>{a.subcat}</div>
                            <div style={{ fontSize: 9 }}>{a.location}</div>
                            <div style={{ fontWeight: 600 }}>{a.qty}</div>
                            <div>{statusBadge(a.condition)}</div>
                            <div>{statusBadge(a.status)}</div>
                            <div style={{ color: 'var(--text-sub)', fontSize: 9 }}>{a.purchaseDate || '—'}</div>
                            <div style={{ color: 'var(--text-sub)' }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : '—'}</div>
                            <div style={{ fontWeight: 600 }}>{a.value ? formatCurrency(a.value) : '—'}</div>
                            <div style={{ fontSize: 9 }}>{a.supplier || '—'}</div>
                            <div style={{ fontSize: 9, color: a.safetyExpiry && a.safetyExpiry < today() ? '#DC2626' : '#1A6B4A' }}>{a.safetyExpiry || '—'}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    {detailItem && (
                      <div className="card" style={{ border: '1px solid var(--border)', borderLeft: `4px solid ${detailItem.condition === 'New' || detailItem.condition === 'Good' ? '#1A6B4A' : detailItem.condition === 'Worn' ? '#EA580C' : '#DC2626'}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{detailItem.name} — Details</div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setEditId(detailItem.id); setShowForm('item'); }}> Edit</button>
                            <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('inspection'); setEditId(detailItem.id); }}> Inspect</button>
                          </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, fontSize: 11 }}>
                          <div><span style={{ color: 'var(--text-sub)' }}>ID:</span> {detailItem.id}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Category:</span> {detailItem.cat}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Subcategory:</span> {detailItem.subcat}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Location:</span> {detailItem.location}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Qty:</span> {detailItem.qty} {detailItem.unit}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Min Stock:</span> {detailItem.minStock || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Supplier:</span> {detailItem.supplier}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Purchase Date:</span> {detailItem.purchaseDate || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Purchase Cost:</span> {detailItem.purchaseCost ? formatCurrency(detailItem.purchaseCost) : '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Current Value:</span> {detailItem.value ? formatCurrency(detailItem.value) : '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Warranty:</span> {detailItem.warranty || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Condition:</span> {detailItem.condition}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Status:</span> {detailItem.status}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Assigned To:</span> {detailItem.assignedTo || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Assigned Emp:</span> {detailItem.assignedEmp || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Last Maint:</span> {detailItem.lastMaint || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Next Maint:</span> {detailItem.nextMaint || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Maint Interval:</span> {detailItem.maintInterval ? `${detailItem.maintInterval}d` : '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Last Inspected:</span> {detailItem.lastInspected || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Safety Expiry:</span> {detailItem.safetyExpiry || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Safety Cert:</span> {detailItem.safetyCertStatus || '—'}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Usage Count:</span> {detailItem.usageCount || 0}</div>
                          <div><span style={{ color: 'var(--text-sub)' }}>Notes:</span> {detailItem.notes || '—'}</div>
                        </div>
                      </div>
                    )}
                    {catItems.length === 0 && (
                      <div className="placeholder"><div className="ph-icon">{icon}</div><div className="ph-title">No equipment in this category</div></div>
                    )}
                  </>
                );
              })()}
            </>
          )}

          {/* ─── REQUESTS ─── */}
          {view === 'requests' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}> Equipment Requests ({requests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('request'); }}>+ New Request</button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'REQ_SUB', 'PEND_DEPT', 'APPROVED', 'ISSUED', 'RETURNED', 'DEPT_REJ', 'FINAL_REJ'].map(f => (
                  <button key={f} className="btn-sm"
                    style={{ background: reqFilter === f ? 'rgba(26,107,74,0.12)' : 'transparent', color: reqFilter === f ? '#1A6B4A' : 'var(--text-sub)' }}
                    onClick={() => setReqFilter(f)}>{f === 'all' ? 'All' : f}</button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).map(r => (
                  <div key={r.id} className="card" style={{ borderLeft: `4px solid ${r.priority === 'Urgent' ? '#DC2626' : r.priority === 'High' ? '#EA580C' : '#1A6B4A'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{r.empName} — {r.assetCat} › {r.assetType} × {r.quantity}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{r.dept} ·  {r.purpose}{r.tripName ? ` ·  ${r.tripName}` : ''} · {statusBadge(r.priority)}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}> {r.requiredDate}{r.returnDate ? ` → ${r.returnDate}` : ''}</div>
                        <div style={{ fontSize: 9, color: 'var(--muted)' }}>{r.deptHead ? `Dept Head: ${r.deptHead}` : ''}{r.finalManager ? ` · Final Mgr: ${r.finalManager}` : ''}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {statusBadge(r.status)}
                        {r.status === 'PEND_DEPT' && isAdmin && (
                          <>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }}
                              onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'APPROVED' } : x)); }}></button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 9 }}
                              onClick={() => setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'DEPT_REJ' } : x))}></button>
                          </>
                        )}
                        {r.status === 'APPROVED' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }}
                            onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'ISSUED', issuedDate: today() } : x)); }}> Issue</button>
                        )}
                        {r.status === 'ISSUED' && (
                          <button className="btn-sm" style={{ fontSize: 9 }}
                            onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'RETURNED', returnedDate: today() } : x)); }}> Return</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).length === 0 && (
                  <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No requests</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── INSPECTIONS ─── */}
          {view === 'inspections' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Inspections ({inspections.length})</div>
                <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('inspection'); }}>+ New Inspection</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>{inspections.filter(i => i.status === 'Pass').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Passed</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#EA580C' }}>{inspections.filter(i => i.status === 'Requires Repair').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Needs Repair</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #DC2626' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#DC2626' }}>{inspections.filter(i => i.status === 'Fail').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Failed</div></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {inspections.map(i => (
                  <div key={i.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{i.assetName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}> {i.inspector} · {i.date} · Condition: {statusBadge(i.condition)}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>{i.findings}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>Action: {i.action} · Next: {i.nextInspection}</div>
                      </div>
                      <div>{statusBadge(i.status)}</div>
                    </div>
                  </div>
                ))}
                {inspections.length === 0 && <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No inspections recorded</div></div>}
              </div>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <CalendarView moduleName="Adventure" lsKey="adv_calendar" eventTypes={[
              { type: 'Equipment Check', color: '#1A6B4A', icon: '' },
              { type: 'Inspection', color: '#EA580C', icon: '' },
              { type: 'Trip', color: '#005172', icon: '' },
              { type: 'Maintenance', color: '#A85622', icon: '' },
              { type: 'Training', color: '#6E6A28', icon: '' },
            ]} />
          )}

        </div>
      </div>

      {/* ─── FORMS ─── */}

      {showForm === 'item' && (
        <EquipmentForm
          editItem={editId ? items.find(a => a.id === editId) || null : null}
          employees={EMPLOYEES}
          onSave={(a) => {
            if (editId) {
              setItems(prev => prev.map(x => x.id === editId ? { ...x, ...a } : x));
              addHistory('Inspected', a.name, currentUser?.name || '', 'Equipment updated', editId);
            } else {
              const id = `AE-${String(items.length + 1).padStart(3, '0')}`;
              setItems(prev => [{ ...a, id, qrData: `https://erp.fujairah.gov.ae/assets/view/${id}`, usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' } as Asset, ...prev]);
              addHistory('Purchased', a.name, currentUser?.name || '', 'Equipment registered', id);
            }
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'request' && (
        <AdvRequestForm
          employees={EMPLOYEES}
          onSave={(r) => {
            const nowStr = now();
            setRequests(prev => [{
              ...r, id: `AR-${String(prev.length + 1).padStart(3, '0')}`,
              status: 'REQ_SUB', deptHeadApproval: null, finalApproval: null,
              submittedBy: currentUser?.name || '', submittedDate: today(), issuedDate: '', returnedDate: '',
              timeline: { createdAt: nowStr, deptReviewedAt: '', finalActionedAt: '' },
              auditLog: [{ action: 'Submitted', user: currentUser?.name || '', date: nowStr, comment: '' }],
            } as AssetRequest, ...prev]);
            setShowForm(null);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {showForm === 'inspection' && (
        <AdvInspectionForm
          items={items}
          editItemId={editId}
          onSave={(i) => {
            setInspections(prev => [{ ...i, id: `AI-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            setItems(prev => prev.map(x => x.id === i.assetId ? { ...x, condition: i.condition, lastInspected: i.date } : x));
            addHistory('Inspected', i.assetName, currentUser?.name || '', `Condition: ${i.condition}`, i.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

    </div>
  );
}

/* ─── FORMS ─── */

function EquipmentForm({ editItem, employees, onSave, onClose }: {
  editItem: Asset | null; employees: { id: string; name: string; dept: string; status: string }[]; onSave: (a: Omit<Asset, 'id' | 'qrData' | 'usageCount' | 'lastInspected' | 'safetyExpiry' | 'safetyCertStatus'>) => void; onClose: () => void;
}) {
  const CATEGORIES = [
    { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
    { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
    { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
    { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
    { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  ];
  const [name, setName] = useState(editItem?.name || '');
  const [cat, setCat] = useState(editItem?.cat || 'Climbing');
  const [subcat, setSubcat] = useState(editItem?.subcat || '');
  const [location, setLocation] = useState(editItem?.location || 'Store Room A');
  const [qty, setQty] = useState(editItem?.qty || 1);
  const [unit, setUnit] = useState(editItem?.unit || 'unit');
  const [status, setStatus] = useState(editItem?.status || 'Available');
  const [condition, setCondition] = useState(editItem?.condition || 'New');
  const [assignedEmp, setAssignedEmp] = useState(editItem?.assignedEmp || '');
  const [supplier, setSupplier] = useState(editItem?.supplier || '');
  const [purchaseDate, setPurchaseDate] = useState(editItem?.purchaseDate || today());
  const [purchaseCost, setPurchaseCost] = useState(editItem?.purchaseCost || 0);
  const [notes, setNotes] = useState(editItem?.notes || '');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const catCfg = CATEGORIES.find(c => c.cat === cat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !cat || !subcat) return;
    onSave({ ...{ name, cat, subcat, dept: 'Adventure', location, qty, unit, minStock: 0, value: purchaseCost, purchaseDate, purchaseCost, supplier, warranty: '', status, condition, assignedTo: '', assignedEmp, maintInterval: 0, lastMaint: '', nextMaint: '', notes, description, image: '' }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editItem ? ' Edit Equipment' : ' Add Equipment'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={cat} onChange={e => { setCat(e.target.value); setSubcat(''); }}>
                {CATEGORIES.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={subcat} onChange={e => setSubcat(e.target.value)} required>
                <option value="">Select</option>
                {(catCfg?.subcats || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Location</label>
              <select className="form-select" value={location} onChange={e => setLocation(e.target.value)}>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Unit</label>
              <select className="form-select" value={unit} onChange={e => setUnit(e.target.value)}>
                <option value="unit">unit</option><option value="set">set</option><option value="pair">pair</option><option value="pack">pack</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="Available">Available</option><option value="In Use">In Use</option><option value="In Maintenance">In Maintenance</option><option value="Damaged">Damaged</option><option value="Retired">Retired</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                <option value="New">New</option><option value="Good">Good</option><option value="Worn">Worn</option><option value="Damaged">Damaged</option><option value="Needs Repair">Needs Repair</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Supplier</label><input className="form-input" value={supplier} onChange={e => setSupplier(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Purchase Date</label><input className="form-input" type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Cost (AED)</label><input className="form-input" type="number" min={0} value={purchaseCost || ''} onChange={e => setPurchaseCost(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Assigned To</label>
              <select className="form-select" value={assignedEmp} onChange={e => setAssignedEmp(e.target.value)}>
                <option value="">—</option>
                {employees.filter(e => e.status === 'Active').map(e => <option key={e.id} value={e.name}>{e.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#1A6B4A" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#1A6B4A" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#1A6B4A" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editItem ? 'Update' : 'Add Equipment'}</button></div>
        </form>
      </div>
    </div>
  );
}

function AdvRequestForm({ employees, onSave, onClose }: {
  employees: { id: string; name: string; dept: string; status: string }[]; onSave: (r: Omit<AssetRequest, 'id' | 'status' | 'deptHeadApproval' | 'finalApproval' | 'submittedBy' | 'submittedDate' | 'issuedDate' | 'returnedDate' | 'timeline' | 'auditLog'>) => void; onClose: () => void;
}) {
  const CATEGORIES = [
    { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
    { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
    { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
    { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
    { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  ];
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [assetCat, setAssetCat] = useState('Climbing');
  const [assetType, setAssetType] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purpose, setPurpose] = useState('');
  const [requiredDate, setRequiredDate] = useState(today());
  const [returnDate, setReturnDate] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [tripName, setTripName] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const emp = employees.find(e => e.id === empId);
  const catCfg = CATEGORIES.find(c => c.cat === assetCat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !assetType || !purpose) return;
    onSave({ ...{ empId, empName: emp?.name || '', dept: emp?.dept || '', assetCat, assetType, quantity, purpose, requiredDate, returnDate, priority, attachment: '', tripName, description }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Equipment Request</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.filter(e => e.status === 'Active').map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={assetCat} onChange={e => { setAssetCat(e.target.value); setAssetType(''); }}>
                {CATEGORIES.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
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
          <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={purpose} onChange={e => setPurpose(e.target.value)} required placeholder="Trip / Training / Office" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Required Date</label><input className="form-input" type="date" value={requiredDate} onChange={e => setRequiredDate(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Return Date</label><input className="form-input" type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Trip Name</label><input className="form-input" value={tripName} onChange={e => setTripName(e.target.value)} placeholder="e.g. Jebel Jais Climb" /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#1A6B4A" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#1A6B4A" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#1A6B4A" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Request</button></div>
        </form>
      </div>
    </div>
  );
}

function AdvInspectionForm({ items, editItemId, onSave, onClose }: {
  items: Asset[]; editItemId: string | null; onSave: (i: Omit<AssetInspection, 'id'>) => void; onClose: () => void;
}) {
  const [assetId, setAssetId] = useState(editItemId || items[0]?.id || '');
  const [inspector, setInspector] = useState('');
  const [date, setDate] = useState(today());
  const [condition, setCondition] = useState('Good');
  const [findings, setFindings] = useState('');
  const [action, setAction] = useState('');
  const [status, setStatus] = useState<'Pass' | 'Fail' | 'Requires Repair'>('Pass');
  const [nextInspection, setNextInspection] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const asset = items.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !inspector) return;
    onSave({ ...{ assetId, assetName: asset?.name || '', inspector, date, condition, findings, action, nextInspection, status, description }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Inspection</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Equipment *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {items.map(a => <option key={a.id} value={a.id}>{a.name} ({a.subcat})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Inspector *</label><input className="form-input" value={inspector} onChange={e => setInspector(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                <option value="New">New</option><option value="Good">Good</option><option value="Worn">Worn</option><option value="Damaged">Damaged</option><option value="Needs Repair">Needs Repair</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="Pass">Pass</option><option value="Fail">Fail</option><option value="Requires Repair">Requires Repair</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Findings</label><textarea className="form-input" rows={2} value={findings} onChange={e => setFindings(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Action</label><input className="form-input" value={action} onChange={e => setAction(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Next Inspection</label><input className="form-input" type="date" value={nextInspection} onChange={e => setNextInspection(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe in detail" /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#1A6B4A" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#1A6B4A" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#1A6B4A" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Save Inspection</button></div>
        </form>
      </div>
    </div>
  );
}
