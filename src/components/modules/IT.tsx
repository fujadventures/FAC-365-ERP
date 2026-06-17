'use client';

import { useERP } from '@/context/ERPContext';
import { TICKETS } from '@/data/it';

const num = (n: number) => n.toLocaleString();

const priorityColor = (p: string) =>
  p === 'High' ? '#C53030' : p === 'Medium' ? '#B8860B' : '#1A6B4A';

const statusColor = (s: string) =>
  s === 'Resolved' ? '#1A6B4A' : s === 'In Progress' ? '#005172' : '#A85622';

const categoryColor = (c: string) => {
  const map: Record<string, string> = {
    Access: '#6366F1', Hardware: '#A85622', Software: '#005172',
    Network: '#C53030', Infrastructure: '#4B471A',
  };
  return map[c] || '#888';
};

const SYSTEM_METRICS = [
  { label: 'CPU', value: 42, color: '#1A6B4A', icon: '🖥️' },
  { label: 'Memory', value: 68, color: '#6E6A28', icon: '💾' },
  { label: 'Storage', value: 71, color: '#A85622', icon: '💿' },
  { label: 'Network', value: 99, color: '#1A6B4A', icon: '🌐' },
];

export default function IT() {
  const openTickets = TICKETS.filter(t => t.status === 'Open').length;
  const inProgress = TICKETS.filter(t => t.status === 'In Progress').length;
  const resolved = TICKETS.filter(t => t.status === 'Resolved').length;
  const systemsUp = 12;

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#2A2510,#4B471A)' }}>
        <div>
          <div className="dept-hero-title">IT &amp; System Administration</div>
          <div className="dept-hero-sub">Helpdesk, Infrastructure &amp; System Health</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{openTickets}</div>
            <div className="dept-hero-stat-lbl">Open Tickets</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{inProgress}</div>
            <div className="dept-hero-stat-lbl">In Progress</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{resolved}</div>
            <div className="dept-hero-stat-lbl">Resolved</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{systemsUp}</div>
            <div className="dept-hero-stat-lbl">Systems Up</div>
          </div>
        </div>
      </div>

      {/* Stat Tiles */}
      <div className="stat-grid-4" style={{ gap: 12, marginBottom: 24 }}>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#A85622' }} />
          <div className="stat-icon">🎫</div>
          <div className="stat-val">{openTickets}</div>
          <div className="stat-lbl">Open Tickets</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#005172' }} />
          <div className="stat-icon">⚙️</div>
          <div className="stat-val">{inProgress}</div>
          <div className="stat-lbl">In Progress</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#1A6B4A' }} />
          <div className="stat-icon">✅</div>
          <div className="stat-val">{resolved}</div>
          <div className="stat-lbl">Resolved</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#6E6A28' }} />
          <div className="stat-icon">⏱</div>
          <div className="stat-val">2.4 hrs</div>
          <div className="stat-lbl">Response Time</div>
        </div>
      </div>

      {/* Ticket List */}
      <div className="section-label" style={{ marginBottom: 12 }}>Support Tickets</div>
      <div className="ticket-list">
        {TICKETS.map(ticket => (
          <div className="ticket-item" key={ticket.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span className="ticket-id">{ticket.id}</span>
                  <span className="badge" style={{ background: categoryColor(ticket.category), color: '#fff', fontSize: 11 }}>{ticket.category}</span>
                  <span className="badge" style={{ background: priorityColor(ticket.priority), color: '#fff', fontSize: 11 }}>{ticket.priority}</span>
                  <span className="badge" style={{ background: statusColor(ticket.status), color: '#fff', fontSize: 11 }}>{ticket.status}</span>
                </div>
                <div className="ticket-title">{ticket.title}</div>
                <div className="ticket-meta">
                  Assignee: {ticket.assignee} · Created: {ticket.created} · Updated: {ticket.updated}
                </div>
              </div>
              {ticket.status !== 'Resolved' && (
                <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff', marginLeft: 12, flexShrink: 0 }}>Resolve</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* System Health */}
      <div className="section-label" style={{ marginTop: 28, marginBottom: 14 }}>System Health</div>
      <div className="charts-row" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        {SYSTEM_METRICS.map(metric => (
          <div className="card" key={metric.label} style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 28, marginBottom: 6 }}>{metric.icon}</div>
            <div style={{ fontWeight: 700, fontSize: 28, color: metric.color }}>{metric.value}%</div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 10 }}>{metric.label}</div>
            <div className="prog-bg">
              <div className="prog-fill" style={{ width: `${metric.value}%`, height: 6, background: metric.color }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
