'use client';

interface StatTileProps {
  icon: string;
  value: string | number;
  label: string;
  color: string;
  stripe?: string;
  onClick?: () => void;
}

export function StatTile({ icon, value, label, color, stripe, onClick }: StatTileProps) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <div className="stat-tile-stripe" style={{ background: stripe || color }} />
      <div className="stat-icon">{icon}</div>
      <div className="stat-val" style={{ color }}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}
