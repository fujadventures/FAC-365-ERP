'use client';

import { useERP } from '@/context/ERPContext';
import { ProgressBar } from '@/components/ui/Progress';

const num = (n: number) => n.toLocaleString();

const EXPLORATION_PROJECTS = [
  { name: 'Northern Hajar Survey', type: 'Geological Survey', lead: 'Abdulrahman Al Awdah', status: 'Active', progress: 65 },
  { name: 'Wadi Discovery — Phase 3', type: 'Trail Mapping', lead: 'Ali Al Dhanhani', status: 'Active', progress: 40 },
  { name: 'East Coast Marine Route', type: 'Marine Exploration', lead: 'Manei Al Sereidi', status: 'Planning', progress: 10 },
  { name: 'Summit Ridge Documentation', type: 'Photography & Documentation', lead: 'Omar Abdulaziz Farouq', status: 'Completed', progress: 100 },
];

const statusColor = (s: string) =>
  s === 'Completed' ? '#1A6B4A' : s === 'Active' ? '#C46A35' : '#6E6A28';

const typeColor = (t: string) => {
  const map: Record<string, string> = {
    'Geological Survey': '#4B471A',
    'Trail Mapping': '#A85622',
    'Marine Exploration': '#005172',
    'Photography & Documentation': '#6366F1',
  };
  return map[t] || '#888';
};

export default function Exploration() {
  const { budgetData } = useERP();
  const explBudget = budgetData.find(b => b.dept === 'Exploration');

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#C46A35,#7A3B15)' }}>
        <div>
          <div className="dept-hero-title">Exploration Office</div>
          <div className="dept-hero-sub">Trail Discovery &amp; Survey</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">9</div>
            <div className="dept-hero-stat-lbl">Trails Discovered</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">360 km</div>
            <div className="dept-hero-stat-lbl">Routes Surveyed</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">12</div>
            <div className="dept-hero-stat-lbl">Survey Reports</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">4</div>
            <div className="dept-hero-stat-lbl">Active Explorers</div>
          </div>
        </div>
      </div>

      {/* Stat Tiles */}
      <div className="stat-grid-4" style={{ gap: 12, marginBottom: 24 }}>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#C46A35' }} />
          <div className="stat-icon">🗺️</div>
          <div className="stat-val">9</div>
          <div className="stat-lbl">Trails Discovered</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#7A3B15' }} />
          <div className="stat-icon">📏</div>
          <div className="stat-val">360 km</div>
          <div className="stat-lbl">Routes Surveyed</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#4B471A' }} />
          <div className="stat-icon">📋</div>
          <div className="stat-val">12</div>
          <div className="stat-lbl">Survey Reports</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#A85622' }} />
          <div className="stat-icon">🔍</div>
          <div className="stat-val">4</div>
          <div className="stat-lbl">Active Explorers</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#6E6A28' }} />
          <div className="stat-icon">💰</div>
          <div className="stat-val">AED {explBudget ? num(explBudget.budget) : '—'}</div>
          <div className="stat-lbl">Budget</div>
        </div>
      </div>

      {/* Exploration Projects */}
      <div className="section-label" style={{ marginBottom: 14 }}>Exploration Projects</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {EXPLORATION_PROJECTS.map(proj => (
          <div className="card-sm" key={proj.name}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 2 }}>{proj.name}</div>
                <div style={{ fontSize: 12, color: '#888' }}>
                  <span className="badge" style={{ background: typeColor(proj.type), color: '#fff', fontSize: 10, marginRight: 6 }}>{proj.type}</span>
                  Lead: {proj.lead}
                </div>
              </div>
              <span className="badge" style={{ background: statusColor(proj.status), color: '#fff', fontSize: 11 }}>{proj.status}</span>
            </div>
            <ProgressBar label="Progress" value={proj.progress} color={statusColor(proj.status)} />
          </div>
        ))}
      </div>
    </div>
  );
}
