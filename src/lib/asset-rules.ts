/*
 * The rules of the Assets registers, without the database, so the pages, the
 * server and the tests all read the same ones.
 */

export type Row = Record<string, unknown>;
export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
export const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const has = (value: unknown) => text(value) !== '';
export const list = <T = Row,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  try { const found = JSON.parse(text(value) || '[]'); return Array.isArray(found) ? found : []; } catch { return []; }
};
const DAY = 86_400_000;
export const daysFrom = (from: unknown, to: unknown) => Math.round((Date.parse(text(to).slice(0, 10)) - Date.parse(text(from).slice(0, 10))) / DAY);
export const plusDays = (date: string, days: number) => new Date(Date.parse(date.slice(0, 10)) + days * DAY).toISOString().slice(0, 10);
export const plusYears = (date: string, years: number) => `${Number(date.slice(0, 4)) + years}${date.slice(4, 10).replace('-02-29', '-02-28')}`;

/* ── Seats and limits ──────────────────────────────────────────────────── */

export const SUPERVISOR = 'Supervisor';
export const MANAGER = 'Assets manager';
/** A repair above this needs an approval. */
export const REPAIR_LIMIT = 5000;
/** Life-safety gear is checked at least every 12 months, and textile or plastic gear is retired 10 years after it was made. */
export const SAFETY_DAYS = 365;
export const TEXTILE_YEARS = 10;
export const SCAN_DAYS = 90;
export const ENDING_DAYS = 60;
export const MATERIALS = ['Textile or plastic', 'Metal', 'Other'];

/* ── What an asset is ──────────────────────────────────────────────────── */

export const SAFETY = 'Life-safety gear';
export const TOOLS = 'Tools & Equipment';
export const CATEGORIES = [SAFETY, 'Boats', 'Vehicles', 'Generators', 'Radios', 'IT', 'Camping', 'Furniture', TOOLS];
/** The register keeps the government's three words for these; the other screens (IT, Finance) read them. */
const STORED: Record<string, string> = { IT: 'IT Equipment', Furniture: 'Furniture & Fixtures' };
export const storedCategory = (category: string) => STORED[category] || category;
export const CRITICALITY = ['A · life-safety or core', 'B · important', 'C · general'];
export const CONDITIONS = ['New', 'Good', 'Fair', 'Damaged'];
export const RETURN_CONDITIONS = ['Good', 'Fair', 'Damaged', 'Lost'];

export const isSafety = (asset: Row) => num(asset.isLifeSafety) === 1 || /life[\s-]?safety/i.test(`${text(asset.cat)} ${text(asset.subcat)}`);

const BY_NAME: [string, RegExp, RegExp?][] = [
  ['Boats', /قارب|كاياك|kayak|\bboat\b/i, /محرك|trail/i],
  ['Vehicles', /سيار[ةه]|باترول|دراجة نارية|\bpatrol\b|\bcamry\b|\bx.?terra\b|\bjimny\b|\bland ?cruiser\b|\bhilux\b|\bpick.?up\b|\bprado\b|\blexus\b/i],
  ['Generators', /مولد|\bgenerator\b/i],
  ['Radios', /لاسلكي|\bvhf\b|\buhf\b|walkie|inmarsat|\btwo.?way radio/i, /flash/i],
  ['Camping', /خيمة|\btent\b|sleeping bag/i],
];
/** The category shown: what the team chose, else worked out from the name, because the imported sub-category is not reliable. */
export function groupOf(asset: Row): string {
  if (CATEGORIES.includes(text(asset.group))) return text(asset.group);
  if (isSafety(asset)) return SAFETY;
  const name = text(asset.name);
  const cat = text(asset.cat);
  if (!/^IT/i.test(cat)) for (const [group, match, not] of BY_NAME) if (match.test(name) && !not?.test(name)) return group;
  if (/^IT/i.test(cat)) return 'IT';
  if (/furniture/i.test(cat)) return 'Furniture';
  return CATEGORIES.includes(cat) ? cat : TOOLS;
}
/** A kayak is a boat without an engine, a registration or a service. */
export const isMotor = (asset: Row) => groupOf(asset) === 'Vehicles' || (groupOf(asset) === 'Boats' && !/kayak|كاياك/i.test(text(asset.name)));
export const isCooler = (asset: Row) => /مكيف|air.?condition/i.test(text(asset.name)) && !['Boats', 'Vehicles'].includes(groupOf(asset));
export const METERS: Record<string, string> = { Boats: 'engine hours', Generators: 'engine hours', Vehicles: 'km', [SAFETY]: 'uses' };
export const meterOf = (asset: Row) => text(asset.meterType) || METERS[groupOf(asset)] || '';
export const meterNow = (asset: Row) => meterOf(asset) === 'uses' ? num(asset.usageCount) : num(asset.meterValue);

/* ── Where it is: emirate-building-floor-room, in many spellings ───────── */

const UNKNOWN = /^(0+|na|n\/a|.*غير معرفه?|.*غير معرف)$/i;
const SPELLING: [RegExp, string][] = [
  [/^fujairah$/i, 'الفجيرة'], [/^al hail$/i, 'الحيل'], [/^(الارضى|الأرضي|الارضي|\( ?الأراضي ?\)|ground floor)$/i, 'الأرضي'],
  [/^(burj al hilal|الهلالي|م الهلال|مبنى الهلال)$/i, 'مبنى الهلال'], [/^م\.? ?الاعلامي$/, 'م. الاعلامي'],
];
const GROUND = 'Ground floor';
export interface Place { site: string; floor: string; room: string; more?: string }
export function placeOf(location: unknown): Place {
  const raw = text(location).replace('م الهلال-م العهد', 'مبنى الهلال');
  if (!raw) return { site: '', floor: '', room: '' };
  if (raw.includes(' · ')) {
    const [site, ...rest] = raw.split(' · ');
    const floor = rest.find(part => part === GROUND || part.startsWith('Floor ')) || '';
    const known = [floor, rest.find(part => part.startsWith('Room '))];
    const more = rest.filter(part => part && !known.includes(part)).join(' · ');
    return { ...(more ? { more } : {}), site, floor: floor === GROUND ? 'الأرضي' : floor.replace(/^Floor /, ''), room: (rest.find(part => part.startsWith('Room ')) || '').replace(/^Room /, '') };
  }
  const parts = raw.split('-').map(part => { const word = part.trim(); return UNKNOWN.test(word) ? '' : SPELLING.find(([match]) => match.test(word))?.[1] ?? word; });
  if (parts.length < 4) return { site: raw, floor: '', room: '' };
  const [area, block, floor, ...room] = parts;
  const building = /^\d+$/.test(block) ? `Building ${block}` : block;
  // Most buildings stand in Fujairah city, so only another area is named.
  const site = building ? area && area !== 'الفجيرة' ? `${building} (${area})` : building : area;
  const last = room.filter(Boolean).join('-');
  return { site, floor, room: last === floor ? '' : last };
}
export const placeText = (place: Place) => [place.site, place.floor && (place.floor === 'الأرضي' ? GROUND : `Floor ${place.floor}`), place.room && `Room ${place.room}`, place.more].filter(Boolean).join(' · ');
export const siteOf = (asset: Row) => placeOf(asset.location).site;
/** `assignedEmp` holds "نعم" (yes) in the imported register, so it never names anyone. */
export const holderOf = (asset: Row) => [asset.custodian, asset.assignedTo].map(text).find(name => name && name !== 'نعم') || '';

/** A scanner types the whole address of the code; its last part is the tag. */
export function decodeTag(value: string) {
  if (!value.includes('/')) return value;
  const last = value.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() || '';
  try { return decodeURIComponent(last); } catch { return last; }
}

/* ── Status words ──────────────────────────────────────────────────────── */

export const IN_SERVICE = 'In service';
export const STAGES = [IN_SERVICE, 'Issued', 'Under repair', 'Quarantined', 'In storage'];
export const isGone = (asset: Row) => /dispos|retired|written off|\bsold\b|scrap/i.test(text(asset.status));
export const isLost = (asset: Row) => /lost|stolen/i.test(text(asset.status));
export const isQuarantined = (asset: Row) => text(asset.quarantineStatus) === 'quarantined' || text(asset.status) === 'Quarantined';
export function assetStage(asset: Row): string {
  const status = text(asset.status);
  if (isGone(asset)) return 'Disposed';
  if (isLost(asset)) return 'Lost';
  if (isQuarantined(asset)) return 'Quarantined';
  if (/repair|maint|broken|damaged|out of service/i.test(status)) return 'Under repair';
  if (/^(issued|in use|checked out)$/i.test(status)) return 'Issued';
  if (/stor|stock|available/i.test(status)) return 'In storage';
  return IN_SERVICE;
}

const JOB: Record<string, string> = { Draft: 'Open', Scheduled: 'Open', 'On Hold': 'Waiting for parts', 'In Progress': 'In progress', Completed: 'Done', Cancelled: 'Rejected' };
export const FAULT = 'Fault reported';
export const jobStage = (job: Row) => JOB[text(job.status)] || text(job.status) || 'Open';
export const jobOpen = (job: Row) => !['Done', 'Closed', 'Rejected'].includes(jobStage(job));
export const jobDone = (job: Row) => ['Done', 'Closed'].includes(jobStage(job));
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent · life-safety'];
export const priorityOf = (job: Row) => { const word = text(job.priority); return /^(urgent|critical|emergency)/i.test(word) ? PRIORITIES[3] : PRIORITIES.find(p => p.toLowerCase() === word.toLowerCase()) || 'Medium'; };
export const JOB_TYPES = ['Repair', 'Planned maintenance', 'Inspection follow-up'];
export const jobType = (job: Row) => /prevent|planned/i.test(text(job.type)) ? JOB_TYPES[1] : /inspect/i.test(text(job.type)) ? JOB_TYPES[2] : JOB_TYPES[0];
export const jobCost = (job: Row) => num(job.actualCost) || num(job.partsCost) + num(job.laborCost);
/** The parts from stock on a job, and what they cost together. */
export interface UsedPart { moveId: string; partId: string; name: string; unit: string; qty: number; cost: number }
export const partsTotal = (used: UsedPart[]) => Math.round(used.reduce((sum, part) => sum + num(part.qty) * num(part.cost), 0) * 100) / 100;
/** Hours an asset has been out because of a job. A job that never took it out counts nothing. */
export function downtimeOf(job: Row, now: number, since = 0): number {
  if (!has(job.downFrom)) return num(job.downtimeHours);
  const from = Math.max(Date.parse(text(job.downFrom)), since);
  const to = has(job.upAt) ? Date.parse(text(job.upAt)) : jobOpen(job) ? now : from;
  return Math.max(0, Math.round((to - from) / 360_000) / 10);
}

export const requestStage = (request: Row, today: string) => {
  const status = text(request.status);
  if (status === 'Issued' && has(request.returnDate) && text(request.returnDate).slice(0, 10) < today) return 'Overdue';
  return ({ Pending: 'Submitted', 'Manager Approved': 'Approved', Available: 'Ready to collect' } as Record<string, string>)[status] || status || 'Submitted';
};
export const requestOpen = (request: Row) => ['Submitted', 'Pending', 'Approved', 'Manager Approved', 'Ready to collect', 'Issued'].includes(text(request.status));

/* ── The things a request asks for ─────────────────────────────────────── */

export interface RequestItem { assetId: string; name: string; tag?: string; conditionOut?: string; conditionIn?: string; returnedAt?: string; prevStatus?: string; prevHolder?: string; prevEmp?: string; prevCustodian?: string; prevLocation?: string }
export function itemsOf(request: Row): RequestItem[] {
  const items = list<RequestItem>(request.items).filter(item => has(item?.assetId));
  if (has(request.assetId) && !items.some(item => item.assetId === text(request.assetId))) items.push({ assetId: text(request.assetId), name: text(request.assetType) });
  return items;
}
export const itemsOut = (request: Row) => text(request.status) === 'Issued' ? itemsOf(request).filter(item => !item.returnedAt) : [];

/**
 * The booking that already holds an asset on these dates. An item that is late
 * and still out blocks every date, because nobody knows when it comes back.
 */
export function clashOf(requests: Row[], assetId: string, from: string, to: string, today: string, except = ''): Row | undefined {
  return requests.find(request => {
    if (request.id === except || !requestOpen(request)) return false;
    const item = itemsOf(request).find(row => row.assetId === assetId);
    if (!item || item.returnedAt) return false;
    if (requestStage(request, today) === 'Overdue') return true;
    const start = text(request.requiredDate).slice(0, 10);
    const end = text(request.returnDate).slice(0, 10);
    if (text(request.status) === 'Issued' && !end) return true;
    return !!from && !!start && start <= (to || '9999') && from <= (end || '9999');
  });
}

/* ── Safety gear ───────────────────────────────────────────────────────── */

export const limitReached = (asset: Row) => num(asset.useLimit) > 0 && num(asset.usageCount) >= num(asset.useLimit);
/** The last day gear may be used: the date given, or 10 years after it was made when it is textile or plastic. */
export function retireDate(asset: Row): string {
  const given = text(asset.retireBy).slice(0, 10);
  const made = text(asset.madeOn).slice(0, 10);
  const oldest = made && asset.material === MATERIALS[0] ? plusYears(made, TEXTILE_YEARS) : '';
  return [given, oldest].filter(Boolean).sort()[0] || '';
}
export const retired = (asset: Row, today: string) => { const last = retireDate(asset); return !!last && last < today; };
/** When life-safety gear must pass its next check. */
export function checkDue(asset: Row): string {
  if (!isSafety(asset)) return '';
  const base = text(asset.lastInspected).slice(0, 10) || text(asset.madeOn).slice(0, 10) || text(asset.purchaseDate).slice(0, 10);
  return base ? plusDays(base, SAFETY_DAYS) : '';
}
/** Why the gear must be taken out of use now, or ''. */
export function quarantineReason(asset: Row, today: string): string {
  if (!isSafety(asset)) return '';
  if (limitReached(asset)) return `Use limit reached (${num(asset.usageCount)} of ${num(asset.useLimit)}).`;
  if (retired(asset, today)) return `Past its last day of use (${retireDate(asset)}).`;
  const due = checkDue(asset);
  return due && due < today ? `Missed its 12-month check (due ${due}).` : '';
}
/** Reasons this asset cannot be handed out. */
export function issueBlocks(asset: Row, today: string, lateCheck = false): string[] {
  const stage = assetStage(asset);
  const why: string[] = [];
  if (stage === 'Issued') why.push(`${holderOf(asset) || 'Somebody'} has it.`);
  else if (stage === 'Quarantined') why.push(`In quarantine${has(asset.quarantineReason) ? `: ${text(asset.quarantineReason)}` : '.'}`);
  else if (![IN_SERVICE, 'In storage'].includes(stage)) why.push(`${stage}.`);
  if (stage !== 'Quarantined') { const reason = quarantineReason(asset, today); if (reason) why.push(reason); }
  if (limitReached(asset) && !isSafety(asset)) why.push('Use limit reached.');
  if (lateCheck) why.push('Its inspection is late.');
  return why;
}

/* ── Health: five parts of 20 ──────────────────────────────────────────── */

export interface HealthPart { label: string; points: number | null; why: string }
/** `expectedLife` is a year in the imported register, and a number of years on a few newer rows. */
export function lifeEnd(asset: Row): string {
  const value = num(asset.expectedLife);
  if (value > 1900) return `${value}-12-31`;
  return value > 0 && has(asset.purchaseDate) ? plusYears(text(asset.purchaseDate).slice(0, 10), value) : '';
}
export const pastLife = (asset: Row, today: string) => { const end = lifeEnd(asset); return (!!end && end < today) || retired(asset, today); };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function healthParts(asset: Row, today: string, repairs = num(asset.repairsCost), downHours = 0): HealthPart[] {
  const bought = text(asset.purchaseDate).slice(0, 10);
  const end = [lifeEnd(asset), retireDate(asset)].filter(Boolean).sort()[0] || '';
  const span = bought && end ? daysFrom(bought, end) : 0;
  const age = !bought || !end ? null : span <= 0 ? 0 : Math.round(20 * (1 - clamp(daysFrom(bought, today) / span)));
  const condition = text(asset.condition).toLowerCase();
  const state = !condition ? null : /new|excellent/.test(condition) ? 20 : /good/.test(condition) ? 16 : /fair/.test(condition) ? 10 : 0;
  const cost = num(asset.purchaseCost);
  const limit = num(asset.useLimit);
  const checked = text(asset.lastInspected).slice(0, 10);
  const use = limit > 0 ? Math.round(20 * (1 - clamp(num(asset.usageCount) / limit))) : checked ? daysFrom(checked, today) <= SAFETY_DAYS ? 20 : 0 : null;
  return [
    { label: 'Age', points: age, why: age === null ? 'No purchase date or expected life' : `Bought ${bought.slice(0, 4)}, planned until ${end.slice(0, 4)}` },
    { label: 'Condition', points: state, why: text(asset.condition) || 'Not recorded' },
    { label: 'Repair cost', points: cost ? Math.round(20 * (1 - clamp(repairs / cost / 0.6))) : null, why: cost ? `${Math.round(repairs / cost * 100)}% of the price` : 'No purchase cost' },
    { label: 'Downtime', points: Math.round(20 * (1 - clamp(downHours / 24 / 30))), why: `${Math.round(downHours / 24 * 10) / 10} days out in 90 days` },
    { label: limit ? 'Use' : 'Inspection', points: use, why: limit ? `${num(asset.usageCount)} of ${limit} uses` : checked ? `Last checked ${checked}` : 'Never inspected' },
  ];
}
/** The score out of 100 from the parts that are known; null when the register knows too little. */
export function healthScore(parts: HealthPart[]): number | null {
  const known = parts.filter(part => part.points !== null);
  return known.length < 3 ? null : Math.round(known.reduce((sum, part) => sum + (part.points || 0), 0) / known.length * 5);
}
/** Repairs above 60% of the price: buying again is cheaper. */
export const REPLACE_AT = 0.6;
export const replaceNotRepair = (asset: Row, repairs: number) => num(asset.purchaseCost) > 0 && repairs / num(asset.purchaseCost) > REPLACE_AT;

/* ── Maintenance plans ─────────────────────────────────────────────────── */

export const APPLIES = ['One asset', 'All boats', 'All motor boats', 'All vehicles', 'All harnesses', 'All generators', 'All air conditioners'];
export const TRIGGERS = ['Every N days', 'Every N engine hours', 'Every N km', 'Every N uses'];
const UNIT: Record<string, string> = { [TRIGGERS[0]]: 'days', [TRIGGERS[1]]: 'engine hours', [TRIGGERS[2]]: 'km', [TRIGGERS[3]]: 'uses' };
export const triggerOf = (plan: Row) => { const word = text(plan.triggerType).toLowerCase(); return TRIGGERS.find(t => t.toLowerCase() === word) || (/hour/.test(word) ? TRIGGERS[1] : /km/.test(word) ? TRIGGERS[2] : /use/.test(word) ? TRIGGERS[3] : TRIGGERS[0]); };
export const unitOf = (plan: Row) => UNIT[triggerOf(plan)];
/** The assets a plan covers today; a boat bought tomorrow joins "All boats" by itself. */
export function planAssets(plan: Row, assets: Row[]): Row[] {
  const live = assets.filter(asset => !isGone(asset) && !isLost(asset));
  if (plan.appliesTo === 'All harnesses') return live.filter(asset => isSafety(asset) && /harness|حزام/i.test(text(asset.name)));
  if (plan.appliesTo === 'All air conditioners') return live.filter(isCooler);
  if (plan.appliesTo === 'All motor boats') return live.filter(asset => groupOf(asset) === 'Boats' && isMotor(asset));
  const group = ({ 'All boats': 'Boats', 'All vehicles': 'Vehicles', 'All generators': 'Generators' } as Record<string, string>)[text(plan.appliesTo)];
  return group ? live.filter(asset => groupOf(asset) === group) : live.filter(asset => asset.id === plan.assetId);
}
export interface PlanDue { state: 'Overdue' | 'Due soon' | 'On track'; due: string; left: number; next: string }
/** `link` is the plan's own line for this asset: when, and at which reading, it was last done. */
export function planDue(plan: Row, link: Row | undefined, asset: Row, today: string): PlanDue {
  const every = Math.max(1, num(plan.interval));
  const warn = num(plan.warnBefore);
  if (unitOf(plan) === 'days') {
    const next = plusDays(text(link?.lastDone).slice(0, 10) || text(plan.lastDone).slice(0, 10) || text(plan.createdAt).slice(0, 10) || today, every);
    const left = daysFrom(today, next);
    return { state: left < 0 ? 'Overdue' : left <= warn ? 'Due soon' : 'On track', due: next, left, next };
  }
  const next = num(link?.lastMeter) + every;
  const left = next - meterNow(asset);
  return { state: left < 0 ? 'Overdue' : left <= warn ? 'Due soon' : 'On track', due: `${next.toLocaleString('en-US')} ${unitOf(plan)}`, left, next: '' };
}
const ORDER = ['Overdue', 'Due soon', 'On track'];
export const worstDue = (dues: PlanDue[]): PlanDue | undefined => [...dues].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.left - b.left)[0];

/* ── Inspections ───────────────────────────────────────────────────────── */

export interface Checklist { id: string; name: string; days: number; items: string[] }
export const CHECKLISTS: Checklist[] = [
  { id: 'CHK-SAFETY', name: 'Life-safety gear check', days: 365, items: ['Label and serial number can be read', 'Made-on date is inside the maker\'s limit', 'Webbing: no cuts, burns or fluff', 'Stitching: no pulled or cut threads', 'Buckles close and hold', 'Metal parts: no cracks, rust or sharp edges', 'Gates and locks open and close by themselves', 'Attachment points are not worn', 'No contact with chemicals or paint', 'No fall or impact since the last check', 'Clean and dry', 'Stored away from sun and heat'] },
  { id: 'CHK-ROPE', name: 'Rope after a fall', days: 365, items: ['The fall and its height are written down', 'Sheath: no cuts, burns or melted places', 'Core: no soft, hard or flat places by hand', 'No bulge or change in thickness', 'Ends are not damaged', 'Length is as marked', 'No chemicals or dirt inside', 'Uses are below the maker\'s limit'] },
  { id: 'CHK-BOAT', name: 'Boat pre-season', days: 180, items: ['Hull: no cracks or soft places', 'Drain plugs fit', 'Bilge pump works', 'Steering is free', 'Throttle and gear move well', 'Engine starts and cools', 'Engine oil', 'Gear oil', 'Fuel lines and tank: no leak', 'Fuel filter', 'Propeller', 'Anodes', 'Battery and terminals', 'Navigation lights', 'Horn', 'VHF radio call', 'GPS', 'Kill switch', 'Life jackets for every seat', 'Life ring', 'Fire extinguisher in date', 'Flares in date', 'Anchor and rope', 'First aid kit'] },
  { id: 'CHK-VEHICLE', name: 'Vehicle safety', days: 180, items: ['Registration in date', 'Insurance in date', 'Tyres: tread and age', 'Spare tyre', 'Wheel nuts', 'Brakes', 'Parking brake', 'Brake fluid', 'Steering', 'Suspension', 'Engine oil', 'Coolant', 'Belts and hoses', 'Battery', 'Air conditioning', 'Headlights', 'Brake lights', 'Indicators', 'Reverse light', 'Horn', 'Wipers and washer', 'Windscreen', 'Mirrors', 'Seat belts', 'Doors and locks', 'Fire extinguisher in date', 'Warning triangle', 'First aid kit', 'Jack and tools', 'No leak under the vehicle'] },
  { id: 'CHK-GENERATOR', name: 'Generator service', days: 90, items: ['Engine oil', 'Oil filter', 'Air filter', 'Fuel filter', 'Fuel tank: no leak or water', 'Coolant', 'Belts', 'Battery and charger', 'Starts by itself', 'Voltage', 'Frequency', 'Runs under load', 'No strange noise or shake', 'Exhaust', 'Earth cable', 'Cables and plugs', 'Emergency stop', 'Hours written down'] },
  { id: 'CHK-AC', name: 'Air conditioner service', days: 90, items: ['Air filter cleaned or changed', 'Indoor coil clean', 'Outdoor unit clean and free of dust', 'Drain is open: no water inside', 'Air comes out cold', 'Thermostat or remote works', 'Cables and switch: no heat or burn marks', 'Pipe insulation is not torn', 'No oil or gas leak at the joints', 'No strange noise or shake', 'Brackets and screws are tight'] },
];
/** Ready plans to start from. The number of days is a first suggestion: the maker's manual decides. */
export const STARTERS = [
  { name: 'Boat service', appliesTo: 'All motor boats', checklist: 'CHK-BOAT' }, { name: 'Vehicle service', appliesTo: 'All vehicles', checklist: 'CHK-VEHICLE' },
  { name: 'Air conditioner service', appliesTo: 'All air conditioners', checklist: 'CHK-AC' }, { name: 'Generator service', appliesTo: 'All generators', checklist: 'CHK-GENERATOR' },
];
export const NOT_CHECKED = 'Not yet';
/** The built-in checklists with the changes the team made, then the ones it added. */
export const checklistsOf = (records: Row[]): Checklist[] => [
  ...CHECKLISTS.map(base => { const own = records.find(item => item.id === base.id); return own ? { ...base, name: text(own.name), days: num(own.days), items: list<string>(own.items) } : base; }),
  ...records.filter(item => !CHECKLISTS.some(base => base.id === item.id)).map(item => ({ id: text(item.id), name: text(item.name), days: num(item.days), items: list<string>(item.items) })),
];

export interface Answer { item: string; result: 'Pass' | 'Fail' | 'Not used'; note?: string; photo?: boolean }
export interface Outcome { passed: number; checked: number; failed: string[]; ok: boolean }
/** The result the server works out; nobody types "passed". */
export function outcomeOf(answers: Answer[]): Outcome {
  const checked = answers.filter(answer => answer.result !== 'Not used');
  const failed = checked.filter(answer => answer.result === 'Fail').map(answer => answer.item);
  return { passed: checked.length - failed.length, checked: checked.length, failed, ok: checked.length > 0 && !failed.length };
}
export const outcomeText = (o: Outcome) => `${o.passed} / ${o.checked}${o.failed.length ? ` · ${o.failed.length} failed` : ''}`;
export const inspectionStage = (check: Row, today: string) => {
  const status = text(check.status);
  if (/^pass|^complete/i.test(status)) return 'Passed';
  if (/^fail/i.test(status)) return 'Failed';
  if (/^missed/i.test(status)) return 'Missed';
  return text(check.date).slice(0, 10) < today ? 'Overdue' : status === 'In progress' ? 'In progress' : 'Scheduled';
};
export const inspectionWaiting = (check: Row) => ['Scheduled', 'In progress'].includes(text(check.status));

/* ── Cover ─────────────────────────────────────────────────────────────── */

export const COVER_TYPES = ['Warranty', 'Service contract', 'Registration', 'Insurance'];
export const coverType = (cover: Row) => COVER_TYPES.find(type => type === cover.contractType || type === cover.warrantyType) || (cover.table === 'service_contracts' || has(cover.vendorName) ? COVER_TYPES[1] : COVER_TYPES[0]);
/** A licence or an insurance ends like a warranty, but it never pays for a repair. */
export const isPaper = (cover: Row) => COVER_TYPES.indexOf(coverType(cover)) > 1;
export const COVERAGE = ['Parts', 'Parts and labour', 'Full'];
export const coverStage = (cover: Row, today: string) => {
  if (/ended|expired|cancel/i.test(text(cover.status))) return 'Expired';
  const ends = text(cover.endDate).slice(0, 10);
  return !ends ? 'Active' : ends < today ? 'Expired' : daysFrom(today, ends) <= ENDING_DAYS ? 'Ending soon' : 'Active';
};
export const coversAsset = (cover: Row, asset: Row) => cover.assetId === asset.id || list<string>(cover.assetIds).includes(text(asset.id)) || (has(cover.group) && cover.group === groupOf(asset));
export const coverFor = (covers: Row[], asset: Row, today: string) => covers.find(cover => !isPaper(cover) && coversAsset(cover, asset) && coverStage(cover, today) !== 'Expired' && text(cover.startDate).slice(0, 10) <= today);
export const COVERED = 'Covered: claim, do not pay';

/* ── Why things fail ───────────────────────────────────────────────────── */

export const NOT_KNOWN = 'Not known';
export const SYMPTOMS = ['Does not start', 'Stops while in use', 'No power', 'Noise or vibration', 'Leak', 'Too hot', 'Broken or torn', 'Wrong reading or display', 'Other'];
export const CAUSES = ['Normal wear', 'Battery', 'Electrical fault', 'Engine or motor', 'Tyre or wheel', 'Brakes', 'Cooling', 'Missed service', 'Wrong use', 'Accident or hit', 'Water, sand or heat', 'Faulty part', 'Other', NOT_KNOWN];
export const REMEDIES = ['Part replaced', 'Repaired', 'Cleaned', 'Adjusted or set', 'Charged', 'Sent to the provider', 'No fault found', 'Could not be repaired', 'Other'];
export interface FaultCause { group: string; cause: string; symptom: string; remedy: string; count: number; assets: number; most: string; cost: number; hours: number }
const usual = (values: string[]) => { const counts = new Map<string, number>(); values.filter(Boolean).forEach(value => counts.set(value, (counts.get(value) || 0) + 1)); return [...counts].sort((a, b) => b[1] - a[1])[0] || ['', 0] as [string, number]; };
/** Finished repairs of the last 12 months by category and cause, the most frequent first. */
export function faultCauses(assets: Row[], jobs: Row[], now: number): FaultCause[] {
  const byId = new Map(assets.map(asset => [text(asset.id), asset]));
  const groups = new Map<string, { group: string; cause: string; jobs: Row[] }>();
  for (const job of jobs) {
    const asset = byId.get(text(job.assetId));
    if (!asset || jobType(job) !== JOB_TYPES[0] || !jobDone(job) || Date.parse(text(job.doneAt) || text(job.completedDate)) < now - 365 * DAY) continue;
    const [group, cause] = [groupOf(asset), text(job.cause) || NOT_KNOWN];
    const entry = groups.get(`${group}|${cause}`) || { group, cause, jobs: [] };
    entry.jobs.push(job);
    groups.set(`${group}|${cause}`, entry);
  }
  return [...groups.values()].map(({ group, cause, jobs: found }): FaultCause => {
    const [most, times] = usual(found.map(job => text(job.assetId)));
    return { group, cause, symptom: usual(found.map(job => text(job.symptom)))[0], remedy: usual(found.map(job => text(job.remedy)))[0], count: found.length, assets: new Set(found.map(job => job.assetId)).size, most: times > 1 ? `${text(byId.get(most)?.name)} · ${times} times` : '', cost: found.reduce((sum, job) => sum + jobCost(job), 0), hours: found.reduce((sum, job) => sum + downtimeOf(job, now), 0) };
  }).sort((a, b) => b.count - a.count || b.cost - a.cost);
}

/* ── Damage and accidents ──────────────────────────────────────────────── */

export const DAMAGE_KINDS = ['Damage', 'Accident', 'Lost', 'Stolen'];

/* ── What ends soon ────────────────────────────────────────────────────── */

export const EXPIRY_STAGES = [60, 30, 7];
/** The step an end date has reached: 60, 30 or 7 days before it, 0 after it, or null when it is still far. */
export function expiryStage(end: unknown, today: string): number | null {
  const date = text(end).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const left = daysFrom(today, date);
  return left < 0 ? 0 : EXPIRY_STAGES.filter(step => left <= step).pop() ?? null;
}
export const USE_STAGES = [0.8, 0.95];
export interface SafetyWarning { key: string; text: string }
/** Life-safety gear that still may be used but soon may not. Gear past its limit is quarantined instead. */
export function safetyWarnings(asset: Row, today: string): SafetyWarning[] {
  if (!isSafety(asset) || isGone(asset) || isLost(asset) || isQuarantined(asset) || quarantineReason(asset, today)) return [];
  const dates: [string, string, string][] = [['last', retireDate(asset), 'last day of use'], ['check', checkDue(asset), '12-month check due']];
  const share = num(asset.useLimit) > 0 ? num(asset.usageCount) / num(asset.useLimit) : 0;
  const used = USE_STAGES.filter(step => share >= step).pop();
  return [
    ...dates.flatMap(([key, date, words]) => { const stage = expiryStage(date, today); return stage ? [{ key: `${key}:${date}:${stage}`, text: `${words} ${date}` }] : []; }),
    ...(used ? [{ key: `use:${num(asset.useLimit)}:${used}`, text: `${num(asset.usageCount)} of ${num(asset.useLimit)} uses` }] : []),
  ];
}
export const jobLate = (job: Row, today: string) => jobOpen(job) && has(job.dueDate) && text(job.dueDate).slice(0, 10) < today;

/* ── How complete the record of an asset is ────────────────────────────── */

const SERIAL = ['Boats', 'Vehicles', 'Generators', 'Radios', 'IT'];
export interface Completeness { score: number; missing: string[] }
/** The import wrote "Good" on every asset, so a condition counts only after somebody looked. */
export function completeness(asset: Row, photo: boolean, covers: Row[]): Completeness {
  const group = groupOf(asset);
  const paper = (type: string) => covers.some(cover => coverType(cover) === type && coversAsset(cover, asset));
  const checks: [string, boolean][] = [
    ['Photo', photo], ['Condition checked', has(asset.conditionAt) || has(asset.lastInspected)], ['Place', has(siteOf(asset))], ['Holder', has(holderOf(asset)) || assetStage(asset) === 'In storage'], ['Purchase date', has(asset.purchaseDate)], ['Purchase cost', num(asset.purchaseCost) > 0],
    ...((SERIAL.includes(group) && (group !== 'Boats' || isMotor(asset))) || isCooler(asset) ? [['Serial number', has(asset.serialNo)] as [string, boolean]] : []),
    ...(isSafety(asset) ? [['Made-on date', has(asset.madeOn)], ['Use limit or last day', num(asset.useLimit) > 0 || has(retireDate(asset))]] as [string, boolean][] : []),
    ...(isMotor(asset) ? [['Registration', paper(COVER_TYPES[2])], ['Insurance', paper(COVER_TYPES[3])]] as [string, boolean][] : []),
  ];
  return { score: Math.round(checks.filter(([, ok]) => ok).length / checks.length * 100), missing: checks.filter(([, ok]) => !ok).map(([label]) => label) };
}
export const MISSING = ['Photo', 'Condition checked', 'Serial number', 'Place', 'Holder', 'Purchase date', 'Purchase cost', 'Made-on date', 'Use limit or last day', 'Registration', 'Insurance'];

/* ── Custody: the holder says "I have it" ──────────────────────────────── */

export const CUSTODY = ['Confirmed', 'Not with them', 'Waiting for an answer', 'Not asked'];
export const custodyId = (assetId: unknown) => `custody:${text(assetId)}`;
const plain = (value: unknown) => text(value).replace(/\s+/g, ' ').toLowerCase();
/** An answer belongs to the holder who gave it; a new holder is asked again. */
export function custodyOf(asset: Row, record?: Row): string {
  const holder = holderOf(asset);
  if (!holder) return '';
  if (!record || plain(record.holder) !== plain(holder)) return CUSTODY[3];
  return record.answer === 'Yes' ? CUSTODY[0] : record.answer === 'No' ? CUSTODY[1] : CUSTODY[2];
}

/* ── Stock count ───────────────────────────────────────────────────────── */

export const COUNT_TABS = ['Missing', 'Wrong place', 'No tag', 'Found'];
export const TAG_STATES = ['Good', 'Damaged', 'No tag'];
export const countOpen = (count: Row) => text(count.status) === 'Open';
export const lineStage = (line: Row, count: Row | undefined) => text(line.status) === 'Not counted' && count && !countOpen(count) ? 'Missing' : text(line.status) || 'Not counted';

/* ── Disposal ──────────────────────────────────────────────────────────── */

export const DISPOSAL_REASONS = ['Damaged beyond repair', 'Past its life', 'Use limit reached', 'Lost', 'No longer needed'];
export const DISPOSAL_METHODS = ['Scrap', 'Sell', 'Donate', 'Return to supplier'];

/* ── Reports ───────────────────────────────────────────────────────────── */

export const REPORT_FORMATS = ['Excel', 'PDF'];
export const REPORT_SCHEDULES = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'];
export const REPORTS = [
  { name: 'Asset register', shows: 'Every asset with place, holder, value and status', schedule: 'Monthly', format: 'Excel' },
  { name: 'Reliability · MTBF and MTTR', shows: 'Time between failures and time to fix, by category', schedule: 'Monthly', format: 'PDF' },
  { name: 'Life-safety gear status', shows: 'Uses, last day, last check and quarantine', schedule: 'Weekly', format: 'PDF' },
  { name: 'Maintenance on time', shows: 'Planned jobs done by their due date', schedule: 'Monthly', format: 'Excel' },
  { name: 'Care cost and replace list', shows: 'Repairs against the price of each asset', schedule: 'Quarterly', format: 'Excel' },
  { name: 'Stock count result', shows: 'Found, missing, wrong place and no tag', schedule: 'Yearly', format: 'PDF' },
  { name: 'Fault causes and repeats', shows: 'Why repairs were needed, how often and what they cost', schedule: 'Quarterly', format: 'Excel' },
];
const EVERY: Record<string, number> = { Weekly: 7, Monthly: 30, Quarterly: 91, Yearly: 365 };
export const nextRun = (schedule: Row) => plusDays(text(schedule.lastRun).slice(0, 10) || text(schedule.createdAt).slice(0, 10), EVERY[text(schedule.schedule)] || 30);

export interface Reliability { failures: number; between: number | null; fix: number | null }
/** Hours between failures and hours to fix, from repair jobs of the last year. Only assets that failed count: the others would stretch it to centuries. */
export function reliabilityOf(assetIds: Set<string>, jobs: Row[], now: number): Reliability {
  const since = now - 365 * DAY;
  const repairs = jobs.filter(job => assetIds.has(text(job.assetId)) && jobType(job) === 'Repair' && jobStage(job) !== 'Rejected' && Date.parse(text(job.createdAt) || text(job.requestedDate)) >= since);
  const fixed = repairs.filter(job => jobDone(job) && has(job.completedDate));
  const hours = fixed.reduce((sum, job) => sum + Math.max(0, Date.parse(text(job.doneAt) || text(job.completedDate)) - Date.parse(text(job.createdAt) || text(job.requestedDate))) / 3_600_000, 0);
  const down = repairs.reduce((sum, job) => sum + downtimeOf(job, now, since), 0);
  return { failures: repairs.length, between: repairs.length ? Math.round((new Set(repairs.map(job => job.assetId)).size * 365 * 24 - down) / repairs.length) : null, fix: fixed.length ? Math.round(hours / fixed.length * 10) / 10 : null };
}

export interface ReportSource { today: string; now: string; assets: Row[]; jobs: Row[]; lines: Row[]; counts: Row[] }
export function reportTable(name: string, { today, now, assets, jobs, lines, counts }: ReportSource): { headers: string[]; rows: (string | number)[][] } {
  const live = assets.filter(asset => !isGone(asset));
  const tag = (asset: Row) => text(asset.assetTag) || text(asset.id);
  const groups = CATEGORIES.map(group => ({ group, rows: live.filter(asset => groupOf(asset) === group) })).filter(entry => entry.rows.length);
  if (name === REPORTS[1].name) return {
    headers: ['Category', 'Assets', 'Failures in 12 months', 'Hours between failures', 'Hours to fix'],
    rows: groups.map(({ group, rows }) => { const r = reliabilityOf(new Set(rows.map(row => text(row.id))), jobs, Date.parse(now)); return [group, rows.length, r.failures, r.between ?? 'No failure', r.fix ?? 'No repair']; }),
  };
  if (name === REPORTS[2].name) return {
    headers: ['Asset', 'Tag', 'Status', 'Uses', 'Use limit', 'Last day of use', 'Last check', 'Next check', 'Why out of use'],
    rows: live.filter(isSafety).map(asset => [text(asset.name), tag(asset), assetStage(asset), num(asset.usageCount), num(asset.useLimit) || '', retireDate(asset), text(asset.lastInspected).slice(0, 10), checkDue(asset), text(asset.quarantineReason) && isQuarantined(asset) ? text(asset.quarantineReason) : quarantineReason(asset, today)]),
  };
  if (name === REPORTS[3].name) return {
    headers: ['Work order', 'Asset', 'Job', 'Due', 'Done', 'On time'],
    rows: jobs.filter(job => jobType(job) === JOB_TYPES[1] && jobStage(job) !== 'Rejected').map(job => {
      const done = text(job.completedDate).slice(0, 10);
      const due = text(job.dueDate).slice(0, 10);
      return [text(job.woNo), text(job.assetName), text(job.title), due, done, done ? done <= due ? 'Yes' : 'No' : due < today ? 'Late' : 'Not due'];
    }),
  };
  if (name === REPORTS[4].name) return {
    headers: ['Asset', 'Tag', 'Category', 'Price (AED)', 'Repairs (AED)', 'Repairs as % of price', 'Advice'],
    rows: live.filter(asset => num(asset.repairsTotal) > 0).sort((a, b) => num(b.repairsTotal) - num(a.repairsTotal)).map(asset => {
      const cost = num(asset.purchaseCost);
      return [text(asset.name), tag(asset), groupOf(asset), cost, num(asset.repairsTotal), cost ? Math.round(num(asset.repairsTotal) / cost * 100) : 'No price', replaceNotRepair(asset, num(asset.repairsTotal)) ? 'Replace' : 'Repair'];
    }),
  };
  if (name === REPORTS[5].name) {
    const count = [...counts].sort((a, b) => text(b.createdAt).localeCompare(text(a.createdAt)))[0];
    const byId = new Map(assets.map(asset => [asset.id, asset]));
    return { headers: ['Asset', 'Tag', 'Should be at', 'Found at', 'Counted by', 'Result'],
      rows: lines.filter(line => line.countId === count?.id).map(line => { const asset = byId.get(line.assetId) || {}; return [text(asset.name), tag(asset), text(line.expectedAt), text(line.foundAt), text(line.countedBy), lineStage(line, count)]; }) };
  }
  if (name === REPORTS[6].name) return {
    headers: ['Category', 'Cause', 'Usual symptom', 'Usual repair', 'Repairs in 12 months', 'Assets', 'Same asset again', 'Cost (AED)', 'Days out of use'],
    rows: faultCauses(assets, jobs, Date.parse(now)).map(row => [row.group, row.cause, row.symptom, row.remedy, row.count, row.assets, row.most, row.cost, Math.round(row.hours / 2.4) / 10]),
  };
  return { headers: ['Asset', 'Tag', 'Category', 'Place', 'Held by', 'Bought', 'Price (AED)', 'Condition', 'Status'],
    rows: live.map(asset => [text(asset.name), tag(asset), groupOf(asset), placeText(placeOf(asset.location)), holderOf(asset), text(asset.purchaseDate).slice(0, 10), num(asset.purchaseCost), text(asset.condition), assetStage(asset)]) };
}

/* ── Cleaning the imported register ────────────────────────────────────── */

export const CLEANUPS = [
  { key: 'location', label: 'Write every place the same way' },
  { key: 'group', label: 'Save the category worked out from the name' },
  { key: 'assetTag', label: 'Use the government number as the tag' },
  { key: 'assignedEmp', label: 'Remove "نعم" from the employee number' },
];
/** What a cleaning step would change on one asset, or null. Nothing here deletes or guesses. */
export function cleanupOf(asset: Row, key: string): { from: string; to: string | null } | null {
  const from = text(asset[key]);
  if (key === 'location') { const to = placeText(placeOf(asset.location)); return to && to !== from ? { from, to } : null; }
  if (key === 'group') { const to = groupOf(asset); return from ? null : { from, to }; }
  if (key === 'assetTag') return !from && /^\d+$/.test(text(asset.id)) ? { from, to: text(asset.id) } : null;
  if (key === 'assignedEmp') return from === 'نعم' ? { from, to: null } : null;
  return null;
}

/** Look-alike rows: same name, price and purchase day. They are separate things bought together, so they are grouped, never merged. */
export const lookAlikeKey = (asset: Row) => [asset.name, asset.purchaseCost, asset.purchaseDate].map(value => text(value).toLowerCase().replace(/\s+/g, ' ')).join('|');
