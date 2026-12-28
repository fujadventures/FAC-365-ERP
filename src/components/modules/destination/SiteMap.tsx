'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { attention, frameOf, LAYERS, mapPins, placeLabels, siteCard, type Layer, type MapInput, type Pin } from '@/lib/site-map';
import { useAsk } from '../events/useEvents';
import { clockText, openMap } from './useDestination';

/*
 * The live map of the sites: layers that switch on and off, to scale, with the
 * box of one site beside it. Everything is drawn here, so no place leaves the ERP.
 */

const NAMES: Record<Layer, string> = { sites: 'Sites', rangers: 'Rangers', incidents: 'Incidents', warnings: 'Warnings', teams: 'Exploration teams' };
const DOT: Record<Layer, string> = { sites: 'var(--moss)', rangers: 'var(--ocean)', incidents: 'var(--crit)', warnings: 'var(--sun)', teams: 'var(--mute)' };
const INK: Record<Pin['tone'], string> = { ok: 'var(--moss)', at: 'var(--sun)', cr: 'var(--crit)', in: 'var(--ocean)', nu: 'var(--mute)' };
const HEIGHT = 480;
const ROW = 34;
const MORE = 4;
const CSS = `
.smap{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
.smap-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
.smap-top small{margin-inline-start:auto;font-size:12px;color:var(--mute)}
.smap-lay{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:4px 13px;border:1px solid var(--line);border-radius:18px;background:#fff;color:var(--mute);font:600 12.5px/1.2 inherit;font-family:inherit;cursor:pointer}
.smap-lay[aria-pressed=true]{border-color:var(--ocean);background:rgba(0,81,114,.1);color:var(--ink)}
.smap-lay i,.smap-pin i{flex:none;width:10px;height:10px;border-radius:50%}
.smap-lay[aria-pressed=false] i{opacity:.4}
.smap-box{position:relative;height:${HEIGHT}px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background-color:rgba(118,112,96,.03)}
.smap-box svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.smap-pin{position:absolute;display:flex;align-items:center;gap:7px;box-sizing:border-box;height:30px;padding:3px 11px;border:1px solid var(--line);border-radius:15px;background:#fff;color:var(--ink);font:12px/1.2 inherit;font-family:inherit;white-space:nowrap;text-align:start}
.smap-pin span{overflow:hidden;text-overflow:ellipsis}
button.smap-pin{cursor:pointer}
button.smap-pin:hover{border-color:var(--ocean)}
.smap-pin.on{border:2px solid var(--ocean)}
.smap-scale{position:absolute;right:10px;bottom:8px;background:#fff;border-radius:8px;padding:2px 9px;font-size:12px;color:var(--mute)}
.smap-card{border:1px solid var(--line);border-radius:14px;padding:16px}
.smap-card h3{margin:0;font-size:15px}
.smap-card header{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
.smap-card dl{margin:0}
.smap-card dl>div{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line);font-size:13px}
.smap-card dt{color:var(--mute);flex:none}
.smap-card dd{margin:0;font-weight:700;text-align:end}
.smap-card dd.cr{color:var(--crit)}
.smap-card dd span{display:block}
.smap-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
@media(max-width:980px){.smap{grid-template-columns:minmax(0,1fr)}.smap-top small{margin-inline-start:0;width:100%}}
`;

export function SiteMap({ input, updated, openSite }: { input: MapInput; updated: string; openSite: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [off, setOff] = useState<Layer[]>([]);
  const [chosen, setChosen] = useState('');
  const { say, node } = useAsk();
  const { pins, missing } = useMemo(() => mapPins(input), [input]);

  useLayoutEffect(() => {
    if (!box.current) return;
    setWidth(box.current.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const selected = input.sites.some(site => site.id === chosen) ? chosen : attention(input);
  const card = siteCard(input, selected);
  const shown = pins.filter(pin => !off.includes(pin.layer));
  const trails = off.includes('teams') ? [] : input.teams.flatMap(team => team.trail ? [team.trail.map(([lat, lng]) => ({ lat, lng }))] : []);
  // The scale stays when a layer is switched off, so the places do not jump.
  const { at, km, gap } = frameOf([...pins, ...input.teams.flatMap(team => (team.trail || []).map(([lat, lng]) => ({ lat, lng })))], width, HEIGHT);

  const groups = new Map<string, Pin[]>();
  for (const pin of shown) { const key = pin.siteId || pin.id; groups.set(key, [...(groups.get(key) || []), pin]); }
  // On a phone the pins carry the name alone; the box under the map has the rest.
  const small = width < 480;
  const rowWidth = (pin: Pin) => Math.min(Math.max(120, width * 0.62), (small ? 46 : 48) + pin.label.length * 7.8 + (small ? 0 : pin.note.length * 6.6));
  const boxes = width ? placeLabels([...groups].map(([id, list]) => ({ id, ...at(list[0]), width: Math.min(width, Math.max(...list.slice(0, MORE).map(rowWidth))), height: Math.min(list.length, MORE + 1) * ROW })), width, HEIGHT - 30) : [];
  const lines = Array.from({ length: Math.ceil(HEIGHT / gap) }, (_, i) => HEIGHT - 24 - i * gap).filter(y => y > 0);

  return (
    <div>
      <style>{CSS}</style>
      <div className="smap-top" role="group" aria-label="Layers of the map">
        {LAYERS.map(layer => {
          const on = !off.includes(layer);
          return <button key={layer} type="button" className="smap-lay" aria-pressed={on} onClick={() => setOff(now => on ? [...now, layer] : now.filter(item => item !== layer))}><i aria-hidden="true" style={{ background: DOT[layer] }} /><span>{NAMES[layer]}</span> <span>{layer === 'sites' ? input.sites.length : pins.filter(pin => pin.layer === layer).length}</span></button>;
        })}
        <small><span>Updated</span> <span>{clockText(updated)}</span> · <span>every minute</span></small>
      </div>
      <div className="smap">
        <div ref={box} className="smap-box" dir="ltr" role="group" aria-label="Map of the sites">
          <svg aria-hidden="true">
            {lines.map(y => <line key={y} x1="0" x2="100%" y1={y} y2={y} stroke="var(--line)" />)}
            {trails.map((trail, i) => <polyline key={i} points={trail.map(at).map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke="var(--mute)" strokeWidth="2.5" strokeDasharray="7 6" />)}
            {boxes.map(item => { const x = item.left > item.x ? item.left : item.left + item.width; return <g key={item.id}><line x1={item.x} y1={item.y} x2={x} y2={item.top + 15} stroke="var(--mute)" /><circle cx={item.x} cy={item.y} r="4" fill="var(--ink)" /></g>; })}
          </svg>
          {boxes.flatMap(item => {
            const list = groups.get(item.id)!;
            const right = item.left < item.x;
            return [...list.slice(0, MORE).map((pin, i) => {
              const look = { ...(right ? { right: width - item.left - item.width } : { left: item.left }), top: item.top + i * ROW, maxWidth: item.width };
              const words = <><i aria-hidden="true" style={{ background: INK[pin.tone] }} /><span>{pin.layer === 'incidents' || pin.layer === 'warnings' ? <b>{pin.label}</b> : <b data-no-translate>{pin.label}</b>}{small ? null : <> · <span>{pin.note}</span></>}</span></>;
              // A team is not a page of this department, so its name is only shown.
              return pin.siteId ? <button key={pin.id} type="button" title={`${pin.label} · ${pin.note}`} className={`smap-pin${pin.layer === 'sites' && pin.siteId === selected ? ' on' : ''}`} aria-pressed={pin.siteId === selected} style={look} onClick={() => setChosen(pin.siteId)}>{words}</button>
                : <div key={pin.id} className="smap-pin" style={look}>{words}</div>;
            }), ...(list.length > MORE ? [<div key={`${item.id}-more`} className="smap-pin" style={{ ...(right ? { right: width - item.left - item.width } : { left: item.left }), top: item.top + MORE * ROW }}>{`${list.length - MORE} more here`}</div>] : [])];
          })}
          {pins.length ? <span className="smap-scale">{`North is up · ${km} km between lines`}</span> : <div className="empty"><b>No site here has coordinates yet.</b><p>Add latitude and longitude with Edit on a site.</p></div>}
        </div>
        {card ? (
          <aside className="smap-card" aria-label="The chosen site">
            <header><h3 data-no-translate>{card.name}</h3><span className={`pill ${{ Open: 'ok', 'Limited access': 'at', Closed: 'cr' }[card.stage]}`}>{card.stage}</span></header>
            <dl>
              <div><dt>Visitors now</dt><dd className={card.room && card.now > card.room ? 'cr' : undefined}>{card.room ? `${card.now} of ${card.room}` : card.now}</dd></div>
              <div><dt>Ranger</dt><dd className={card.rangers.length ? undefined : 'cr'}>{card.rangers.length ? card.rangers.map(name => <span key={name} data-no-translate>{name}</span>) : 'Nobody on site'}</dd></div>
              {card.nearestRanger ? <div><dt>Nearest ranger</dt><dd><b><bdi data-no-translate>{card.nearestRanger.name}</bdi></b>, <b>{`${card.nearestRanger.km} km`}</b></dd></div> : null}
              <div><dt>Incident</dt><dd className={card.incidents.length ? 'cr' : undefined}>{card.incidents.length ? card.incidents.slice(0, 3).map(item => <span key={item}>{item}</span>) : 'None'}</dd></div>
              <div><dt>Warning</dt><dd>{card.warnings.length ? card.warnings.slice(0, 3).map(item => <span key={item}>{item}</span>) : 'None'}</dd></div>
              {card.nearestTeam ? <div><dt>Nearest team</dt><dd><b><bdi data-no-translate>{card.nearestTeam.name}</bdi></b>, <b>{`${card.nearestTeam.km} km`}</b></dd></div> : null}
            </dl>
            <div className="smap-act">
              <button type="button" className="btn btn-primary btn-xs" onClick={() => openSite(card.id)}>Open site</button>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => { const result = openMap(input.sites.find(site => site.id === card.id)); say(result.error || result.message || ''); }}>Real map</button>
            </div>
          </aside>
        ) : null}
      </div>
      <p className="fnote">Places are drawn from the coordinates saved in the ERP. Nothing is sent to an outside map.</p>
      {missing.length ? <p className="fnote"><span>Not on the map, because they have no coordinates:</span> <span data-no-translate>{missing.join(', ')}</span></p> : null}
      {node}
    </div>
  );
}
