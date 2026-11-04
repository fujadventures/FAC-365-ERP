'use client';

interface ProgressProps {
  label: string;
  value: number;
  color?: string;
  height?: number;
}

export function ProgressBar({ label, value, color, height = 6 }: ProgressProps) {
  const pct = Math.min(value, 100);
  const bg = color || (value >= 90 ? '#C53030' : value >= 70 ? '#13262D' : '#A85622');
  return (
    <div className="prog-row">
      <div className="prog-header">
        <span className="prog-label">{label}</span>
        <span className="prog-val" style={{ color: bg }}>{value}%</span>
      </div>
      <div className="prog-bg">
        <div className="prog-fill" style={{ width: `${pct}%`, height: `${height}px`, background: bg }} />
      </div>
    </div>
  );
}
