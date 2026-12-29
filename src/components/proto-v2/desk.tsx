'use client';

import { createContext, useContext, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { navigateTo } from '@/lib/erp-routes';
import Icon, { type IconName } from './icons';
import type { Kpi, Tone } from './types';

/*
 * The desk layout: one page with a tab bar on top. Around an existing PageV2 page the context
 * gives it the new head, bar, strip, panels and side column; the page itself keeps its rows,
 * filters, drawer and rules. Pages without a list use `DeskFrame` and the same pieces.
 */

export interface DeskTab { id: string; label: string; icon: IconName; href: string; count?: number }
export interface DeskButton { label: string; icon?: IconName; primary?: boolean; run?: () => void; href?: string; disabledReason?: string }
export interface DeskSetup {
  title: string; purpose: string; icon: IconName; tabs: DeskTab[]; active: string;
  buttons?: DeskButton[];
  /** Work the ERP did by itself today. */
  strip?: ReactNode;
  /** Above the list. Replaces the page's own panels. */
  panels?: ReactNode;
  /** Cards about one record, between the panels and the list. */
  aside?: ReactNode;
  /** Small trends and shares for the KPI cards, by label. */
  trend?: Record<string, { spark?: number[]; share?: number }>;
  /** The six cards, when the tab counts something else than its list. */
  kpis?: Kpi[];
}
const DeskContext = createContext<DeskSetup | null>(null);
export const DeskProvider = DeskContext.Provider;
export const useDesk = () => useContext(DeskContext);

/** A link that stays inside the ERP, and still opens in a new window with the usual keys. */
export const inside = (href: string) => (e: MouseEvent) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigateTo(href);
};

/** On a narrow screen the bar scrolls sideways: the open tab is always in sight. */
const showTab = (tab: HTMLElement | null) => {
  const bar = tab?.parentElement;
  if (!tab || !bar || bar.scrollWidth <= bar.clientWidth) return;
  const a = tab.getBoundingClientRect(), b = bar.getBoundingClientRect();
  if (a.left < b.left || a.right > b.right) bar.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
};

export function DeskHead({ desk, extra }: { desk: DeskSetup; extra?: ReactNode }) {
  return (
    <>
      <section className="dk-h">
        <i><Icon name={desk.icon} size={26} sw={1.7} /></i>
        <div><h1>{desk.title}</h1><p>{desk.purpose}</p></div>
        <div className="dk-hb hact">
          {extra}
          {(desk.buttons ?? []).map(b => (
            <button key={b.label} type="button" className={`btn ${b.primary ? 'btn-primary' : 'btn-secondary'}`} disabled={!!b.disabledReason} title={b.disabledReason}
              onClick={() => (b.run ? b.run() : b.href && navigateTo(b.href))}>{b.icon ? <Icon name={b.icon} /> : null}{b.label}</button>
          ))}
        </div>
      </section>
      <nav className="pn dk-bar" aria-label={desk.title}>
        {desk.tabs.map(t => (
          <a key={t.id} ref={t.id === desk.active ? showTab : undefined} href={t.href} aria-current={t.id === desk.active ? 'page' : undefined} onClick={inside(t.href)}>
            <Icon name={t.icon} size={17} />{t.label}{t.count === undefined ? null : <b>{t.count}</b>}
          </a>
        ))}
      </nav>
    </>
  );
}

export function Spark({ values }: { values: number[] }) {
  const top = Math.max(1, ...values);
  return <span className="dk-sp" aria-hidden="true">{values.map((v, i) => <i key={i} style={{ height: `${Math.max(8, Math.round((v / top) * 100))}%` }} />)}</span>;
}
export function Ring({ share, big, tone, children }: { share: number; big?: boolean; tone?: Tone; children?: ReactNode }) {
  const color = { ok: 'var(--moss)', at: 'var(--sun)', cr: 'var(--crit)', in: 'var(--ocean)', nu: '#8b8778' }[tone ?? 'ok'];
  return <span className={`dk-ring${big ? ' b' : ''}`} style={{ '--p': Math.max(0, Math.min(100, share)), '--c': color } as CSSProperties}>{children ?? (big ? <b>{Math.round(share)}%</b> : null)}</span>;
}

export function DeskKpis({ kpis, trend, active, onPick }: { kpis: Kpi[]; trend?: DeskSetup['trend']; active?: string; onPick?: (tab: string) => void }) {
  return (
    <section className="dk-k" aria-label="Key indicators">
      {kpis.map(k => {
        const more = trend?.[k.label];
        const inner = <>
          <span className="dk-kl"><i className={`dk-ic ${k.tone ?? 'ok'}`}><Icon name={k.icon ?? 'grid'} size={17} /></i><span>{k.label}</span></span>
          <span className="dk-kv"><strong className={k.value.length > 9 ? 'l' : undefined} title={k.value}>{k.value}</strong>
            {more?.share !== undefined ? <Ring share={more.share} tone={k.tone} /> : more?.spark?.some(Boolean) ? <Spark values={more.spark} /> : null}</span>
          <small title={k.note}>{k.note}</small>
        </>;
        const cls = `pn dk-kc ${k.tone ?? 'ok'}${k.tab && k.tab === active ? ' on' : ''}`;
        return k.tab && onPick
          ? <button key={k.label} type="button" className={cls} aria-label={`${k.label}: ${k.value}`} onClick={() => onPick(k.tab as string)}>{inner}</button>
          : <div key={k.label} className={cls} role="group" aria-label={`${k.label}: ${k.value}`}>{inner}</div>;
      })}
    </section>
  );
}

/** A tab that is not a list. */
export function DeskFrame({ desk, children }: { desk: DeskSetup; children: ReactNode }) {
  return <div className="v2g"><DeskHead desk={desk} />{desk.kpis ? <DeskKpis kpis={desk.kpis} trend={desk.trend} /> : null}{desk.strip}{children}</div>;
}

export function Card({ icon, title, sub, side, span = 's6', spread, children }: { icon: IconName; title: string; sub?: string; side?: ReactNode; span?: string; /** Spreads the content over the height of the row. */ spread?: boolean; children: ReactNode }) {
  return (
    <section className={`pn dk-c ${span}`}>
      <header><Icon name={icon} size={19} /><div><h3>{title}</h3>{sub ? <p>{sub}</p> : null}</div>{side}</header>
      <div className={`dk-b${spread ? ' sp' : ''}`}>{children}</div>
    </section>
  );
}

/** What stands in a card with nothing in it: what will come here, and the step that brings it. */
export function Nothing({ icon, title, text, action, run }: { icon: IconName; title: string; text: string; action?: string; run?: () => void }) {
  return <div className="dk-e"><i className="dk-ic in"><Icon name={icon} size={17} /></i><div><b>{title}</b><small>{text}</small>{action && run ? <button type="button" className="btn btn-secondary btn-xs" onClick={run}>{action}</button> : null}</div></div>;
}

export interface Line { key: string; icon?: IconName; mark?: string; tone?: Tone; title: string; text?: string; pill?: string; pillTone?: Tone; run?: () => void; action?: string; onAction?: () => void; primary?: boolean }
export function Lines({ items }: { items: Line[] }) {
  return (
    <ul className="dk-l">
      {items.map(it => {
        const words = <><b>{it.title}</b>{it.text ? <small>{it.text}</small> : null}</>;
        return (
          <li key={it.key}>
            <i className={`dk-ic ${it.tone ?? 'in'}`}>{it.icon ? <Icon name={it.icon} size={17} /> : it.mark}</i>
            {it.run ? <button type="button" className="dk-tap" onClick={it.run}>{words}</button> : <div>{words}</div>}
            {it.pill ? <span className={`pill ${it.pillTone ?? it.tone ?? 'nu'}`}>{it.pill}</span> : null}
            {it.action ? <button type="button" className={`btn btn-xs ${it.primary ? 'btn-primary' : 'btn-secondary'}`} onClick={it.onAction}>{it.action}</button> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function Steps({ items }: { items: { label: string; text?: string; state: 'd' | 'c' | '' }[] }) {
  return <ol className="dk-stp">{items.map((s, i) => <li key={s.label} className={s.state} aria-current={s.state === 'c' ? 'step' : undefined}><i>{s.state === 'd' ? <Icon name="check" size={15} /> : i + 1}</i><b>{s.label}</b>{s.text ? <small>{s.text}</small> : null}</li>)}</ol>;
}

export interface BoardCard { key: string; code: string; title: string; text?: string; mark?: string; pill?: string; tone?: Tone; share?: number; run: () => void }
export function Board({ columns, max = 3 }: { columns: { label: string; tone: Tone; cards: BoardCard[]; empty: string }[]; max?: number }) {
  return (
    <div className="dk-bd" style={{ '--n': columns.length } as CSSProperties}>
      {columns.map(c => (
        <div key={c.label} className={`dk-bc ${c.tone}`}>
          <h4><span>{c.label}</span><span>{c.cards.length}</span></h4>
          {c.cards.slice(0, max).map(k => (
            <button key={k.key} type="button" className="dk-bk" onClick={k.run}>
              <small>{k.code}</small><b>{k.title}</b>{k.share !== undefined ? <i className={`dk-pb ${k.tone ?? ''}`}><i style={{ width: `${k.share}%` }} /></i> : null}{k.text ? <small>{k.text}</small> : null}
              <span>{k.mark ? <i className="dk-av" style={{ fontStyle: 'normal' }}>{k.mark}</i> : <i />}{k.pill ? <i className={`pill ${k.tone ?? 'nu'}`} style={{ fontStyle: 'normal' }}>{k.pill}</i> : null}</span>
            </button>
          ))}
          {c.cards.length > max ? <small>+ {c.cards.length - max} more</small> : c.cards.length ? null : <small>{c.empty}</small>}
        </div>
      ))}
    </div>
  );
}

export const Tile = ({ tone = 'ok', title, text, pill, children }: { tone?: Tone; title: string; text?: string; pill?: string; children?: ReactNode }) =>
  <div className={`dk-t ${tone}`}><div><b>{title}</b>{text ? <small>{text}</small> : null}</div>{pill ? <span className={`pill ${tone}`}>{pill}</span> : null}{children}</div>;
export const Bar = ({ label, value, share, tone = 'ok' }: { label: string; value: string; share: number; tone?: Tone }) =>
  <div className="dk-hb1"><span>{label}</span><i className={`dk-pb ${tone}`}><i style={{ width: `${Math.max(2, Math.min(100, share))}%` }} /></i><b>{value}</b></div>;
export const Switch = ({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) =>
  <button type="button" role="switch" aria-checked={on} aria-label={label} className="dk-sw" disabled={disabled} onClick={() => onChange(!on)} />;
export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="dk-kv2">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export interface Done { icon: IconName; title: string; text: string }
export function Strip({ sub, items, href, link = 'Rules' }: { sub: string; items: Done[]; href?: string; link?: string }) {
  return (
    <section className="dk-st" aria-label="Done by the ERP today">
      <div><span><Icon name="cpu" size={20} /></span><div><b>Done by the ERP today</b><small>{sub}</small></div></div>
      {items.map(i => <div key={i.title}><Icon name={i.icon} size={18} /><div><b>{i.title}</b><small>{i.text}</small></div></div>)}
      {href ? <a href={href} onClick={inside(href)}>{link}</a> : null}
    </section>
  );
}
