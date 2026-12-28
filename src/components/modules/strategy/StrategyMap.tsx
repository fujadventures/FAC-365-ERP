'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { PAGES_AR } from '@/i18n/pages-ar';
import { helpsOf, MAP_ROWS, mapGoals, mayHelp, rowOf, STAGE_INK, startHere, strategySvg } from '@/lib/strategy-map';
import { listOf, text, type Rec } from '@/lib/strategy-rules';
import type { Tone } from '@/components/proto-v2/types';
import { esc, printPage, Window } from '../events/useEvents';
import type { Saved } from '../projects/shared';

/* The strategy map: four rows of strategic goals, with the arrows the Strategy office draws. */

const CSS = `
.stm-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px}
.stm-top p{margin:0;flex:1 1 320px;font-size:12.5px;color:var(--mute)}
.stm{position:relative;display:grid;gap:26px}
.stm>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}
.stm-row{display:grid;grid-template-columns:140px minmax(0,1fr);align-items:start}
.stm-row h3{margin:16px 0 0;font-size:13.5px;color:var(--ocean)}
.stm-band{display:flex;flex-wrap:wrap;justify-content:space-around;gap:14px;min-height:74px;padding:14px;border-radius:14px;background:rgba(118,112,96,.06)}
.stm-band>p{align-self:center;margin:0;font-size:12.5px;color:var(--mute)}
.stm-goal{position:relative;z-index:2;flex:1 1 190px;max-width:300px;min-width:170px;display:block;padding:11px 13px 11px;border:1px solid var(--line);border-inline-start-width:5px;border-radius:10px;background:#fff;color:var(--ink);font:inherit;text-align:start;cursor:pointer}
.stm-goal:hover{box-shadow:0 2px 10px rgba(39,37,31,.12)}
.stm-goal b{display:block;font-size:13.5px;margin-bottom:8px}
.stm-goal>span{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;font-size:12px;color:var(--mute)}
.stm-goal small{display:none;margin-top:8px;font-size:12px;color:var(--mute)}
.stm-pick{display:grid;gap:4px;border:0;padding:0;margin:12px 0 0}
.stm-pick legend{padding:0;margin-bottom:4px;font-weight:700;font-size:13px}
.stm-pick label{display:flex;align-items:center;gap:9px;min-height:36px;font-size:13px}
.stm-pick input{width:16px;height:16px;accent-color:var(--ocean)}
@media(max-width:760px){.stm>svg{display:none}.stm{gap:14px}.stm-row{grid-template-columns:minmax(0,1fr);gap:6px}.stm-row h3{margin:0}.stm-goal{flex:1 1 100%;max-width:none}.stm-goal small{display:block}}
`;

interface Line { x1: number; y1: number; x2: number; y2: number; late: boolean }
export interface Face { stage: string; done: number | null; kpis: number }

export function StrategyMap({ goals, rows, face, tone, open, staff, save }: { goals: Rec[]; /** The goals after the search and the filters. */ rows: Rec[]; face: (goal: Rec) => Face; tone: Record<string, Tone>; open: (goal: Rec) => void; staff: boolean; save: (body: Rec, message: string) => Promise<Saved> }) {
  const { lang } = useERP();
  const say = (word: string) => lang === 'ar' ? PAGES_AR[word] || word : word;
  const box = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [drawing, setDrawing] = useState(false);
  const shown = mapGoals(rows);
  const all = mapGoals(goals);
  const stage = (goal: Rec) => face(goal).stage;
  const note = (goal: Rec) => { const { done, kpis } = face(goal); return done !== null ? `${done}% ${say('of the target')}` : say(kpis ? 'No reading yet' : 'No KPI yet'); };
  const pairs = shown.flatMap(goal => helpsOf(goal, goals).filter(to => shown.includes(to)).map(to => ({ from: text(goal.id), to: text(to.id), late: stage(goal) === 'Behind' })));
  const shape = JSON.stringify([pairs, shown.map(goal => goal.id)]);

  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const list = JSON.parse(shape)[0] as { from: string; to: string; late: boolean }[];
    const measure = () => {
      const base = root.getBoundingClientRect();
      // The page can be drawn at a zoom; the drawing uses its own pixels.
      const zoom = base.width / (root.offsetWidth || 1) || 1;
      const spot = (id: string) => [...root.querySelectorAll<HTMLElement>('[data-goal]')].find(item => item.dataset.goal === id)?.getBoundingClientRect();
      setLines(list.flatMap(({ from, to, late }) => {
        const [a, b] = [spot(from), spot(to)];
        if (!a || !b) return [];
        // Several arrows into one goal land beside each other, in the order they come from.
        const others = list.filter(item => item.to === to).map(item => ({ from: item.from, x: spot(item.from)?.left ?? 0 })).sort((p, q) => p.x - q.x);
        const place = (others.findIndex(item => item.from === from) + 1) / (others.length + 1);
        return [{ x1: (a.left + a.width / 2 - base.left) / zoom, y1: (a.top - base.top) / zoom, x2: (b.left + b.width * place - base.left) / zoom, y2: (b.bottom - base.top) / zoom + 3, late }];
      }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(root);
    return () => watch.disconnect();
  }, [shape, lang]);

  const start = startHere(goals, stage);
  const print = () => printPage(say('Strategy map'), `<div dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><h1>${esc(say('Strategy map'))}</h1><p>${esc(say(HOW))}</p></div><div dir="ltr">${strategySvg(goals, goal => ({ stage: stage(goal), note: note(goal) }), say)}</div>`);

  return (
    <div>
      <style>{CSS}</style>
      <div className="stm-top">
        <p>{HOW}</p>
        {staff && all.length > 1 ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => setDrawing(true)}>Change the arrows</button> : null}
        <button type="button" className="btn btn-secondary btn-xs" disabled={!all.length} title={all.length ? undefined : 'There is no strategic goal in force yet.'} onClick={print}>Print one page</button>
      </div>
      <div ref={box} className="stm">
        <svg aria-hidden="true">
          <defs>{[['g', 'var(--mute)'], ['r', 'var(--crit)']].map(([id, fill]) => <marker key={id} id={`stm-${id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill={fill} /></marker>)}</defs>
          {lines.map((line, i) => <line key={i} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={line.late ? 'var(--crit)' : 'var(--mute)'} strokeWidth="1.8" markerEnd={`url(#stm-${line.late ? 'r' : 'g'})`} />)}
        </svg>
        {MAP_ROWS.map((label, row) => {
          const list = shown.filter(goal => rowOf(goal) === row);
          return (
            <section key={label} className="stm-row" aria-label={label}>
              <h3>{label}</h3>
              <div className="stm-band">
                {list.length ? list.map(goal => {
                  const to = helpsOf(goal, goals).map(item => text(item.title));
                  return (
                    <button key={text(goal.id)} type="button" data-goal={text(goal.id)} className="stm-goal" style={{ borderInlineStartColor: STAGE_INK[stage(goal)] ? `var(--${{ Behind: 'crit', 'At risk': 'sun' }[stage(goal)] || 'moss'})` : 'var(--mute)' }} onClick={() => open(goal)}>
                      <b data-no-translate dir="auto">{text(goal.title)}</b>
                      <span><span data-no-translate>{note(goal)}</span><span className={`pill ${tone[stage(goal)] || 'nu'}`}>{stage(goal)}</span></span>
                      {to.length ? <small><span>Helps:</span> <span data-no-translate>{to.join(', ')}</span></small> : null}
                    </button>
                  );
                }) : <p>No strategic goal in this row yet.</p>}
              </div>
            </section>
          );
        })}
      </div>
      {start ? <p className={`rnote ${start.stage === 'Behind' ? 'cr' : 'at'}`} style={{ marginTop: 16 }}><span data-no-translate>{startWords(start.goal, start.stage, start.holds, lang === 'ar')}</span></p> : null}
      {drawing ? <Arrows goals={all} save={save} close={() => setDrawing(false)} /> : null}
    </div>
  );
}
const HOW = 'Read it from the bottom up: a goal helps the goals its arrows point to. Red arrows start from a goal that is behind.';

function startWords(goal: Rec, stage: string, holds: Rec[], ar: boolean) {
  const quoted = holds.map(item => ar ? `«${text(item.title)}»` : `"${text(item.title)}"`);
  const list = quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(ar ? '، ' : ', ')}${ar ? ' و' : ' and '}${quoted[quoted.length - 1]}`;
  const state = ar ? (stage === 'Behind' ? 'هذا الهدف متأخر' : 'هذا الهدف معرّض للتأخر') : stage === 'Behind' ? 'it is behind' : 'it is at risk';
  return <><b>{ar ? 'ابدأ من هنا:' : 'Start here:'} {text(goal.title)}</b> · {state}{list ? (ar ? `، ويؤخّر ${list}` : `, and it holds back ${list}`) : ''}.</>;
}

function Arrows({ goals, save, close }: { goals: Rec[]; save: (body: Rec, message: string) => Promise<Saved>; close: () => void }) {
  const from = goals.filter(goal => goals.some(to => mayHelp(goal, to)));
  const [id, setId] = useState(text(from[from.length - 1]?.id));
  const [edited, setEdited] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Saved>({});
  const goal = from.find(item => item.id === id);
  const helps = edited[id] || (goal ? helpsOf(goal, goals).map(item => text(item.id)) : []);
  const changed = !!goal && JSON.stringify([...helps].sort()) !== JSON.stringify([...new Set(listOf(goal.helps).map(text))].sort());
  const submit = async () => {
    setBusy(true);
    setSaid(await save({ action: 'arrows', id, helps }, 'Arrows saved'));
    setBusy(false);
  };
  return (
    <Window title="Change the arrows" onClose={close} footer={goal ? <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save arrows'}</button> : undefined}>
      <p className="fnote">An arrow explains how a goal helps a goal in a row above. It changes no figure and no approval.</p>
      {!goal ? <p>Arrows need goals in two rows. Approve a strategic goal in another row first.</p> : <>
        <div className="fg"><div className="ff wide"><label htmlFor="stm-from">This goal</label>
          <select id="stm-from" value={id} onChange={e => { setId(e.target.value); setSaid({}); }}>{from.map(item => <option key={text(item.id)} value={text(item.id)}>{`${text(item.id)} · ${text(item.title)}`}</option>)}</select></div></div>
        <fieldset className="stm-pick"><legend>Helps these goals</legend>
          {goals.filter(to => mayHelp(goal, to)).map(to => {
            const key = text(to.id);
            return <label key={key}><input type="checkbox" checked={helps.includes(key)} onChange={e => { setSaid({}); setEdited(now => ({ ...now, [id]: e.target.checked ? [...helps, key] : helps.filter(item => item !== key) })); }} /><span data-no-translate>{text(to.title)}</span></label>;
          })}
        </fieldset>
        <p role="status" className={said.error ? 'rnote cr' : 'fnote'} style={{ marginTop: 10 }}>{said.error || said.message || (changed ? 'Not saved yet.' : 'Saved. Choose another goal, or close.')}</p>
      </>}
    </Window>
  );
}
