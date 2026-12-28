import { incidentOpen, num, rangerStage, safeCapacity, shiftActive, siteStage, visitorsOn, warningNow, type Rec, type SiteStage } from '@/lib/destination-rules';

/*
 * What the map of the sites shows. Pure: the rows, the day and the moment come
 * in. A ranger's place is the site of the running shift, not a phone position.
 */

const text = (value: unknown) => String(value ?? '').trim();
export const LAYERS = ['sites', 'rangers', 'incidents', 'warnings', 'teams'] as const;
export type Layer = typeof LAYERS[number];
export interface Place { lat: number; lng: number }
export interface Pin extends Place { id: string; layer: Layer; siteId: string; label: string; note: string; tone: 'ok' | 'at' | 'cr' | 'in' | 'nu' }
/** An exploration team that is out now, as the server gives it to Destinations. */
export interface FieldTeam { id: string; name: string; latitude: number; longitude: number; dueAt: string; stage: string; trail?: [number, number][] }
export interface MapInput { today: string; now: number; sites: Rec[]; shifts: Rec[]; incidents: Rec[]; warnings: Rec[]; counts: Rec[]; teams: FieldTeam[] }

const STAGE_TONE: Record<SiteStage, Pin['tone']> = { Open: 'ok', 'Limited access': 'at', Closed: 'cr' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDay = (date: unknown) => /^\d{4}-\d{2}-\d{2}/.test(text(date)) ? `${Number(text(date).slice(8, 10))} ${MONTHS[Number(text(date).slice(5, 7)) - 1]}` : '';
const dubai = (value: unknown) => { const at = Date.parse(text(value)); return Number.isNaN(at) ? '' : new Date(at + 4 * 3600000).toISOString(); };
/** 09:40 for something of today, 3 Dec for something older. */
export function sinceText(value: unknown, today: string): string {
  const local = dubai(value);
  return local.slice(0, 10) === today ? local.slice(11, 16) : shortDay(local);
}
const placeOf = (site: Rec | undefined): Place | null => num(site?.latitude) && num(site?.longitude) ? { lat: num(site?.latitude), lng: num(site?.longitude) } : null;

const RAD = Math.PI / 180;
export function kmBetween(a: Place, b: Place): number {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lng - a.lng) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const running = (input: MapInput) => input.shifts.filter(shiftActive).filter((shift, index, all) => all.findIndex(other => other.rangerId === shift.rangerId && other.destId === shift.destId) === index);
const until = (warning: Rec) => shortDay(warning.reviewDate) ? `until ${shortDay(warning.reviewDate)}` : 'until reopened';
const teamNote = (team: FieldTeam) => ['SOS', 'Need help'].includes(team.stage) ? team.stage : `check-in ${team.stage === 'Overdue' ? 'late since' : 'due'} ${dubai(team.dueAt).slice(11, 16)}`;

export function mapPins(input: MapInput): { pins: Pin[]; missing: string[] } {
  const { today, now, sites } = input;
  const spots = new Map(sites.map(site => [text(site.id), placeOf(site)]));
  const pins: Pin[] = [];
  const add = (layer: Layer, id: unknown, siteId: unknown, label: string, note: string, tone: Pin['tone']) => {
    const spot = spots.get(text(siteId));
    if (spot) pins.push({ ...spot, id: `${layer}-${text(id)}`, layer, siteId: text(siteId), label, note, tone });
  };
  for (const site of sites) { const stage = siteStage(site.id, input.warnings, today); add('sites', site.id, site.id, text(site.name), `${stage}, ${visitorsOn(input.counts, site.id, today).now} now`, STAGE_TONE[stage]); }
  for (const shift of running(input)) { const stage = rangerStage(shift, false, now); add('rangers', shift.id, shift.destId, text(shift.rangerName), stage.toLowerCase(), stage === 'Missed check-in' ? 'cr' : 'in'); }
  for (const item of input.incidents.filter(incidentOpen)) add('incidents', item.id, item.destId, `${text(item.type)}, ${text(item.severity)}`, `since ${sinceText(item.dateTime, today)}`, 'cr');
  for (const item of input.warnings.filter(warning => warningNow(warning, today))) add('warnings', item.id, item.destId, text(item.type), until(item), 'at');
  for (const team of input.teams) pins.push({ lat: team.latitude, lng: team.longitude, id: `teams-${team.id}`, layer: 'teams', siteId: '', label: team.name, note: teamNote(team), tone: ['Overdue', 'SOS', 'Need help'].includes(team.stage) ? 'cr' : 'nu' });
  return { pins, missing: sites.filter(site => !spots.get(text(site.id))).map(site => text(site.name)) };
}

export interface Near { name: string; km: number }
export interface SiteCard { id: string; name: string; stage: SiteStage; now: number; room: number; rangers: string[]; nearestRanger: Near | null; incidents: string[]; warnings: string[]; nearestTeam: Near | null }
/** Everything the box beside the map says about one site. */
export function siteCard(input: MapInput, id: string): SiteCard | null {
  const site = input.sites.find(row => row.id === id);
  if (!site) return null;
  const here = placeOf(site);
  const near = (list: { name: string; spot: Place | null }[]): Near | null => !here ? null : list.flatMap(item => item.spot ? [{ name: item.name, exact: kmBetween(here, item.spot) }] : [])
    .sort((a, b) => a.exact - b.exact).map(item => ({ name: item.name, km: item.exact < 10 ? Math.round(item.exact * 10) / 10 : Math.round(item.exact) }))[0] || null;
  const shifts = running(input);
  const rangers = shifts.filter(shift => shift.destId === id).map(shift => text(shift.rangerName));
  return {
    id, name: text(site.name), stage: siteStage(id, input.warnings, input.today), now: visitorsOn(input.counts, id, input.today).now, room: safeCapacity(site).people, rangers,
    nearestRanger: rangers.length ? null : near(shifts.map(shift => ({ name: text(shift.rangerName), spot: placeOf(input.sites.find(row => row.id === shift.destId)) }))),
    incidents: input.incidents.filter(item => item.destId === id && incidentOpen(item)).map(item => `${text(item.type)}, ${text(item.severity)} · ${sinceText(item.dateTime, input.today)}`),
    warnings: input.warnings.filter(item => item.destId === id && warningNow(item, input.today)).map(item => `${text(item.type)} ${until(item)}`),
    nearestTeam: near(input.teams.map(team => ({ name: team.name, spot: { lat: team.latitude, lng: team.longitude } }))),
  };
}
/** The site to open the map on: one with an incident, then a closed or limited one, then the first on the map. */
export function attention(input: MapInput): string {
  const placed = input.sites.filter(placeOf);
  const list = placed.length ? placed : input.sites;
  const worst = [...input.incidents.filter(incidentOpen)].sort((a, b) => Number(b.severity === 'High') - Number(a.severity === 'High')).find(item => list.some(site => site.id === item.destId));
  return text(worst?.destId || list.find(site => siteStage(site.id, input.warnings, input.today) !== 'Open')?.id || list[0]?.id);
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
/** Fits the places into a box of pixels with north up and the same scale both ways. `gap` is `km` in pixels. */
export function frameOf(places: Place[], width: number, height: number): { at: (place: Place) => { x: number; y: number }; km: number; gap: number } {
  const lats = places.map(place => place.lat);
  const lngs = places.map(place => place.lng);
  const mid = places.length ? { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 } : { lat: 0, lng: 0 };
  const perLat = 12742 * RAD / 2;
  const perLng = perLat * Math.cos(mid.lat * RAD);
  const tall = places.length ? (Math.max(...lats) - Math.min(...lats)) * perLat : 0;
  const wide = places.length ? (Math.max(...lngs) - Math.min(...lngs)) * perLng : 0;
  const scale = Math.min(Math.max(40, height - 110) / Math.max(tall, 1), Math.max(40, width - Math.min(200, width * 0.35)) / Math.max(wide, 1));
  const km = STEPS.find(step => step * scale >= 45) || STEPS[STEPS.length - 1];
  return { at: place => ({ x: width / 2 + (place.lng - mid.lng) * perLng * scale, y: height / 2 - (place.lat - mid.lat) * perLat * scale }), km, gap: km * scale };
}

export interface LabelBox { id: string; x: number; y: number; width: number; height: number }
/** Puts each box beside its place, and moves it up or down when another one is already there. */
export function placeLabels(boxes: LabelBox[], width: number, height: number): (LabelBox & { left: number; top: number })[] {
  const done: (LabelBox & { left: number; top: number })[] = [];
  const free = (left: number, top: number, box: LabelBox) => done.every(other => left + box.width + 4 <= other.left || other.left + other.width + 4 <= left || top + box.height + 4 <= other.top || other.top + other.height + 4 <= top);
  const clamp = (n: number, max: number) => Math.max(0, Math.min(n, Math.max(0, max)));
  for (const box of [...boxes].sort((a, b) => a.y - b.y || a.x - b.x)) {
    // Beside the place, never over it; only a box that fits on neither side is pushed in from the edge.
    const beside = [box.x + 12, box.x - box.width - 12].filter(left => left >= 0 && left + box.width <= width);
    const sides = beside.length ? beside : [clamp(box.x + 12, width - box.width)];
    const want = clamp(box.y - box.height / 2, height - box.height);
    let spot = { left: sides[0], top: want };
    search: for (let step = 0; step <= height; step += 6) for (const top of [want + step, want - step]) for (const left of sides) {
      if (top >= 0 && top + box.height <= height && free(left, top, box)) { spot = { left, top }; break search; }
    }
    done.push({ ...box, ...spot });
  }
  return done;
}
