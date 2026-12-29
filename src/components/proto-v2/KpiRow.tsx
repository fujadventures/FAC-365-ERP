import type { CSSProperties } from 'react';
import Icon from './icons';
import type { Kpi } from './types';

/** Tiles are narrow: amounts of 100,000 and more show as AED 500K / AED 1.2M (full value on hover). */
export function compactTileValue(value: unknown): string {
  const text = String(value ?? '');
  const m = text.match(/^(AED|USD|EUR)\s?([\d,\u200b]+(?:\.\d+)?)$/);
  if (!m) return text;
  const n = Number(m[2].replace(/[,\u200b]/g, ''));
  if (!Number.isFinite(n) || Math.abs(n) < 100000) return text.replace(/\.00$/, '');
  const short = Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : Math.round(n / 1e3) + 'K';
  return m[1] + ' ' + short;
}

/** The KPI cards of every page: icon, label, figure, note and the coloured dot. */
export default function KpiRow({ kpis, active, onPick }: { kpis: Kpi[]; active?: string; onPick?: (tab: string) => void }) {
  return (
    <section className="row k6row" style={{ '--n': kpis.length, '--kc': kpis.length <= 6 ? kpis.length : Math.ceil(kpis.length / 2) } as CSSProperties} aria-label="Key indicators">
      {kpis.map(kpi => {
        const tone = kpi.tone || 'ok', value = compactTileValue(kpi.value);
        const pick = kpi.tab && onPick ? () => onPick(kpi.tab as string) : undefined;
        return (
          <div key={kpi.label} className={`pn k6${kpi.tab && kpi.tab === active ? ' on' : ''}`} role={onPick ? 'button' : 'group'} tabIndex={onPick ? 0 : undefined} style={onPick ? undefined : { cursor: 'default' }}
            aria-label={`${kpi.label}: ${kpi.value}`} onClick={pick} onKeyDown={e => { if (e.key === 'Enter') pick?.(); }}>
            <div className="k6t"><span className={`li ${tone}`}><Icon name={kpi.icon || 'grid'} /></span><i className={`k6d ${tone}`} /></div>
            <div className="k6l">{kpi.label}</div>
            <div className={`k6v${value.length > 7 ? ' long' : ''}`} title={String(kpi.value)}>{value}</div>
            <div className="yoy" title={typeof kpi.note === 'string' ? kpi.note : undefined}>{kpi.note}</div>
          </div>
        );
      })}
    </section>
  );
}
