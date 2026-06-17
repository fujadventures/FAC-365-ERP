'use client';

import { useERP } from '@/context/ERPContext';
import { TRAILS } from '@/data/destination';

const num = (n: number) => n.toLocaleString();

const difficultyColor = (d: string) =>
  d === 'Hard' ? '#C53030' : d === 'Moderate' || d === 'Intermediate' ? '#A85622' : '#1A6B4A';

const statusColor = (s: string) =>
  s === 'Active' ? '#1A6B4A' : s === 'Seasonal' ? '#6E6A28' : '#888';

export default function Destination() {
  const totalVisitors = TRAILS.reduce((s, t) => s + t.visitors, 0);
  const activeTrails = TRAILS.filter(t => t.status === 'Active').length;
  const totalIncidents = TRAILS.reduce((s, t) => s + t.incidents, 0);

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#4B471A,#2A2510)' }}>
        <div>
          <div className="dept-hero-title">Destination Administration</div>
          <div className="dept-hero-sub">Trail Network, Visitor Experience &amp; Operations</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{TRAILS.length}</div>
            <div className="dept-hero-stat-lbl">Trails</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{num(totalVisitors)}</div>
            <div className="dept-hero-stat-lbl">Total Visitors</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{activeTrails}</div>
            <div className="dept-hero-stat-lbl">Active Trails</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{totalIncidents}</div>
            <div className="dept-hero-stat-lbl">Incidents</div>
          </div>
        </div>
      </div>

      {/* Trail Cards — 2 per row */}
      <div className="section-label" style={{ marginBottom: 14 }}>Trail Network</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {TRAILS.map(trail => (
          <div className="trail-card" key={trail.id}>
            <div className="trail-header" style={{ background: trail.color }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div className="trail-name">{trail.name}</div>
                  <div className="trail-type">{trail.type}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                  <span className="badge" style={{ background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: 11 }}>{trail.id}</span>
                  <span className="badge" style={{ background: difficultyColor(trail.difficulty), color: '#fff', fontSize: 11 }}>{trail.difficulty}</span>
                </div>
              </div>
            </div>
            <div className="trail-body">
              <div className="trail-stats">
                <div className="trail-stat">
                  <div className="trail-stat-val">{trail.length} km</div>
                  <div className="trail-stat-lbl">Length</div>
                </div>
                <div className="trail-stat">
                  <div className="trail-stat-val">{trail.elevation} m</div>
                  <div className="trail-stat-lbl">Elevation</div>
                </div>
                <div className="trail-stat">
                  <div className="trail-stat-val">{num(trail.visitors)}</div>
                  <div className="trail-stat-lbl">Visitors</div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <div style={{ fontSize: 12, color: '#888' }}>
                  ⏱ {trail.duration} · ⭐ {trail.rating} · ⚠️ {trail.incidents} incidents
                </div>
                <span className="badge" style={{ background: statusColor(trail.status), color: '#fff', fontSize: 11 }}>{trail.status}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
