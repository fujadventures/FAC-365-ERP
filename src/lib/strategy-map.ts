import { goalLive, listOf, pillarIdOf, text, type Rec } from '@/lib/strategy-rules';

/*
 * The strategy map: the strategic goals in force in four rows, read from the
 * bottom up. The arrows explain how one goal helps another. They change no
 * figure, no approval and no link of the goals.
 */

export const MAP_ROWS = ['Money', 'Visitors', 'How we work', 'People and systems'];
const ROW_OF: Record<string, number> = { finance: 0, experience: 1, destination: 2, safety: 2, people: 3, digital: 3 };
/** 0 at the top. -1 for a goal whose pillar is not one of the six. */
export const rowOf = (goal: Rec): number => ROW_OF[pillarIdOf(goal.pillar)] ?? -1;
export const mapGoals = (goals: Rec[]) => goals.filter(goal => goal.level === 'Strategic' && goalLive(goal) && rowOf(goal) >= 0).sort((a, b) => rowOf(a) - rowOf(b) || text(a.id).localeCompare(text(b.id)));
/** Only upwards, so the arrows can never go round in a circle. */
export const mayHelp = (from: Rec, to: Rec) => rowOf(to) >= 0 && rowOf(to) < rowOf(from);
export const helpsOf = (goal: Rec, goals: Rec[]) => [...new Set(listOf(goal.helps))].flatMap(id => mapGoals(goals).filter(to => to.id === id && mayHelp(goal, to)));

function above(goal: Rec, goals: Rec[]): Rec[] {
  const found: Rec[] = [];
  let next = [goal];
  while (next.length) {
    next = next.flatMap(item => helpsOf(item, goals)).filter((item, index, all) => !found.includes(item) && all.indexOf(item) === index);
    found.push(...next);
  }
  return found;
}
export interface Start { goal: Rec; stage: string; holds: Rec[] }
/** The goal to repair first: the lowest one that is behind, then the one that holds back the most. */
export function startHere(goals: Rec[], stageOf: (goal: Rec) => string): Start | null {
  const shown = mapGoals(goals);
  for (const stage of ['Behind', 'At risk']) {
    const list = shown.filter(goal => stageOf(goal) === stage).map(goal => ({ goal, stage, holds: above(goal, goals) }));
    if (list.length) return list.sort((a, b) => rowOf(b.goal) - rowOf(a.goal) || b.holds.length - a.holds.length)[0];
  }
  return null;
}

/* ── The page to print ─────────────────────────────────────────────────── */

const safe = (value: unknown) => text(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`).replace(/&#38;/g, '&amp;').replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;');
export const STAGE_INK: Record<string, string> = { 'On track': '#4B471A', Achieved: '#4B471A', 'At risk': '#A85622', Behind: '#8E2A22' };
const QUIET = '#5D5C56';
/** The whole map as one drawing. `say` gives a word in the language of the page. */
export function strategySvg(goals: Rec[], face: (goal: Rec) => { stage: string; note: string }, say: (word: string) => string): string {
  const shown = mapGoals(goals);
  const rows = MAP_ROWS.map((_, row) => shown.filter(goal => rowOf(goal) === row));
  const [left, card, gap, high] = [150, 196, 18, 96];
  const width = left + Math.max(3, ...rows.map(row => row.length)) * (card + gap) + gap;
  const spot = new Map<unknown, { x: number; y: number }>();
  const tops: number[] = rows.map((_, row) => row * (high + 62));
  rows.forEach((row, index) => { const free = width - left - row.length * card; row.forEach((goal, i) => spot.set(goal.id, { x: left + free / (row.length + 1) * (i + 1) + i * card, y: tops[index] + 14 })); });
  const body: string[] = tops.map((top, row) => `<rect x="${left}" y="${top}" width="${width - left}" height="${high + 28}" rx="12" fill="#f6f5f1"/><text x="0" y="${top + 30}" font-size="15" font-weight="700" fill="#005172">${safe(say(MAP_ROWS[row]))}</text>`);
  for (const goal of shown) for (const to of helpsOf(goal, goals)) {
    const [a, b] = [spot.get(goal.id)!, spot.get(to.id)!];
    const late = face(goal).stage === 'Behind';
    body.push(`<line x1="${a.x + card / 2}" y1="${a.y}" x2="${b.x + card / 2}" y2="${b.y + high + 5}" stroke="${late ? '#8E2A22' : '#86836F'}" stroke-width="2" marker-end="url(#${late ? 'r' : 'g'})"/>`);
  }
  for (const goal of shown) {
    const { x, y } = spot.get(goal.id)!;
    const { stage, note } = face(goal);
    const ink = STAGE_INK[stage] || QUIET;
    body.push(`<rect x="${x}" y="${y}" width="${card}" height="${high}" rx="9" fill="#fff" stroke="#d8d4c8"/><rect x="${x}" y="${y}" width="5" height="${high}" rx="2" fill="${ink}"/>
      <foreignObject x="${x + 13}" y="${y + 8}" width="${card - 21}" height="${high - 12}"><div xmlns="http://www.w3.org/1999/xhtml" dir="auto" style="font:700 13px/1.3 Almarai,Arial,sans-serif;color:#27251F;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${safe(goal.title)}</div><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px/1.4 Almarai,Arial,sans-serif;color:${QUIET};margin-top:4px">${safe(note)} · <span style="color:${ink};font-weight:700">${safe(say(stage))}</span></div></foreignObject>`);
  }
  const head = (id: string, fill: string) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${fill}"/></marker>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${tops[3] + high + 28}" width="100%" font-family="Almarai,Arial,sans-serif"><defs>${head('g', '#86836F')}${head('r', '#8E2A22')}</defs>${body.join('')}</svg>`;
}
