'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/Progress';
import { SOCIAL_MEDIA } from '@/data/marketing';

const num = (n: number) => n.toLocaleString();
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const CAMPAIGN_TYPES = ['Event','Digital','Social Media','Print','Outdoor','Partnership'];
const DESIGN_STATUSES = ['Not Started','In Progress','Completed'];

interface CampaignForm {
  name: string;
  type: string;
  date: string;
  budget: string;
  desc: string;
  design: string;
  leads: string;
}

const EMPTY_FORM: CampaignForm = {
  name: '',
  type: 'Event',
  date: '',
  budget: '',
  desc: '',
  design: 'Not Started',
  leads: '0',
};

export default function Marketing() {
  const { campaigns, socialPosts, addCampaign, updateCampaign } = useERP();
  const [modalOpen, setModalOpen] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [form, setForm] = useState<CampaignForm>(EMPTY_FORM);
  const [filterMonth, setFilterMonth] = useState<number>(new Date().getMonth() + 1);
  const [filterYear, setFilterYear] = useState<number>(new Date().getFullYear());

  const totalLeads = campaigns.reduce((s, c) => s + c.leads, 0);
  const totalBudget = campaigns.reduce((s, c) => s + c.budget, 0);
  const totalFollowers = SOCIAL_MEDIA.reduce((s, p) => s + p.followers, 0);

  const designDone = campaigns.length
    ? Math.round((campaigns.filter(c => c.design === 'Completed').length / campaigns.length) * 100)
    : 0;

  const openAdd = () => { setEditIdx(null); setForm(EMPTY_FORM); setModalOpen(true); };
  const openEdit = (idx: number) => {
    const c = campaigns[idx];
    setEditIdx(idx);
    setForm({ name: c.name, type: c.type, date: c.date, budget: String(c.budget), desc: c.desc, design: c.design, leads: String(c.leads) });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: form.name,
      type: form.type,
      date: form.date,
      budget: Number(form.budget),
      spent: 0,
      leads: Number(form.leads),
      status: 'Active',
      design: form.design,
      desc: form.desc,
    };
    if (editIdx !== null) {
      updateCampaign(editIdx, payload);
    } else {
      addCampaign(payload);
    }
    setModalOpen(false);
  };

  const filteredPosts = socialPosts.filter(p => p.month === filterMonth && p.year === filterYear);
  const postCountries = [...new Set(filteredPosts.map(p => p.country))];
  const postPlatforms = [...new Set(filteredPosts.map(p => p.platform))];

  const designBadgeColor = (d: string) =>
    d === 'Completed' ? '#1A6B4A' : d === 'In Progress' ? '#A85622' : '#64748B';

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#6E6A28,#4B471A)' }}>
        <div>
          <div className="dept-hero-title">Marketing &amp; Events</div>
          <div className="dept-hero-sub">Campaign Management &amp; Social Media</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{campaigns.length}</div>
            <div className="dept-hero-stat-lbl">Events</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{num(totalLeads)}</div>
            <div className="dept-hero-stat-lbl">Total Leads</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">AED {num(totalBudget)}</div>
            <div className="dept-hero-stat-lbl">Total Budget</div>
          </div>
        </div>
      </div>

      {/* Stat Tiles */}
      <div className="stat-grid-4" style={{ gap: 12, marginBottom: 20 }}>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#6E6A28' }} />
          <div className="stat-icon">📣</div>
          <div className="stat-val">{campaigns.length}</div>
          <div className="stat-lbl">Events</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#A85622' }} />
          <div className="stat-icon">🎯</div>
          <div className="stat-val">{num(totalLeads)}</div>
          <div className="stat-lbl">Total Leads</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#4B471A' }} />
          <div className="stat-icon">💰</div>
          <div className="stat-val">AED {num(totalBudget)}</div>
          <div className="stat-lbl">Total Budget</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#1A6B4A' }} />
          <div className="stat-icon">🎨</div>
          <div className="stat-val">{designDone}%</div>
          <div className="stat-lbl">Design Completed</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#005172' }} />
          <div className="stat-icon">👥</div>
          <div className="stat-val">{num(totalFollowers)}</div>
          <div className="stat-lbl">Social Followers</div>
        </div>
      </div>

      {/* Campaigns */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div className="section-label">Campaigns &amp; Events</div>
        <button className="btn-primary" onClick={openAdd}>+ Add Event</button>
      </div>

      {campaigns.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '32px', color: '#888' }}>
          No campaigns yet. Add your first event.
        </div>
      )}

      <div className="charts-row-3">
        {campaigns.map((c, idx) => (
          <div className="card" key={idx}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div>
                <div className="card-title" style={{ marginBottom: 2 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: '#888' }}>{c.date} · {c.type}</div>
              </div>
              <span className="badge" style={{ background: designBadgeColor(c.design), color: '#fff', fontSize: 11 }}>{c.design}</span>
            </div>
            <div style={{ marginBottom: 8 }}>
              <ProgressBar label={`Budget: AED ${num(c.budget)}`} value={c.budget > 0 ? Math.min(100, Math.round((c.spent / c.budget) * 100)) : 0} color="#6E6A28" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <span className="badge" style={{ background: '#A85622', color: '#fff' }}>🎯 {c.leads} Leads</span>
              <button className="btn-sm" onClick={() => openEdit(idx)}>Edit</button>
            </div>
            {c.desc && <div style={{ fontSize: 12, color: '#888', marginTop: 8 }}>{c.desc}</div>}
          </div>
        ))}
      </div>

      {/* Social Media */}
      <div className="section-label" style={{ marginTop: 28, marginBottom: 12 }}>Social Media Channels</div>
      <div className="charts-row" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        {SOCIAL_MEDIA.map((sm) => (
          <div className="card" key={sm.platform} style={{ borderTop: `3px solid ${sm.color}` }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>
              {sm.platform === 'Instagram' ? '📸' : sm.platform === 'Facebook' ? '📘' : sm.platform === 'TikTok' ? '🎵' : '▶️'}
            </div>
            <div className="card-title">{sm.platform}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: sm.color, margin: '6px 0' }}>{num(sm.followers)}</div>
            <div style={{ fontSize: 12, color: '#888' }}>Followers</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 12 }}>
              <span>Engagement: <strong>{sm.engagement}%</strong></span>
              <span>Posts: <strong>{sm.posts}</strong></span>
            </div>
          </div>
        ))}
      </div>

      {/* Social Posts Table */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12 }}>
        <div className="section-label">Social Posts by Country &amp; Platform</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="form-select" value={filterMonth} onChange={e => setFilterMonth(Number(e.target.value))} style={{ width: 100 }}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select className="form-select" value={filterYear} onChange={e => setFilterYear(Number(e.target.value))} style={{ width: 90 }}>
            {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr className="table-header">
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Country</th>
              {postPlatforms.map(p => <th key={p} style={{ textAlign: 'center', padding: '8px 12px' }}>{p}</th>)}
              <th style={{ textAlign: 'center', padding: '8px 12px' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {postCountries.length === 0 ? (
              <tr><td colSpan={postPlatforms.length + 2} style={{ textAlign: 'center', padding: 24, color: '#888' }}>No posts for this period</td></tr>
            ) : postCountries.map(country => {
              const rowPosts = filteredPosts.filter(p => p.country === country);
              const total = rowPosts.reduce((s, p) => s + p.count, 0);
              return (
                <tr key={country} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 12px', fontWeight: 500 }}>{country}</td>
                  {postPlatforms.map(platform => {
                    const post = rowPosts.find(p => p.platform === platform);
                    return <td key={platform} style={{ textAlign: 'center', padding: '8px 12px' }}>{post ? post.count : '—'}</td>;
                  })}
                  <td style={{ textAlign: 'center', padding: '8px 12px', fontWeight: 700 }}>{total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{editIdx !== null ? 'Edit Event' : '+ Add Event'}</span>
              <button className="form-close" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label">Event Name</label>
                <input className="form-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                    {CAMPAIGN_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Budget (AED)</label>
                  <input type="number" className="form-input" value={form.budget} onChange={e => setForm(f => ({ ...f, budget: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Leads</label>
                  <input type="number" className="form-input" value={form.leads} onChange={e => setForm(f => ({ ...f, leads: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Design Status</label>
                <select className="form-select" value={form.design} onChange={e => setForm(f => ({ ...f, design: e.target.value }))}>
                  {DESIGN_STATUSES.map(d => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <input className="form-input" value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editIdx !== null ? 'Save Changes' : 'Add Event'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
