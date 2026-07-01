'use client';

interface StatTileProps {
  icon: string;
  value: string | number;
  label: string;
  color: string;
  stripe?: string;
  onClick?: () => void;
  trend?: string;
}

export function StatTile({ icon, value, label, color, stripe, onClick, trend }: StatTileProps) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <div className="stat-tile-stripe" style={{ background: stripe || color }} />
      <div className="stat-icon-wrap" style={{ background: color }}>
        <div className="stat-icon">{icon}</div>
      </div>
      <div className="stat-val">{value}</div>
      <div className="stat-lbl">{label}</div>
      {trend && <div className="stat-trend">{trend}</div>}
    </div>
  );
}
