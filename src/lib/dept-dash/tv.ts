import { incidentOpen, inspectionOpen, inspectionStage, num, safeCapacity, shiftActive, siteStage, visitorsOn, warningNow, type Rec } from '@/lib/destination-rules';
import { shortDay, sinceText } from '@/lib/site-map';
import { L, pct, type DeptData, type DeptPanel, type L as Words } from './core';

/*
 * What a TV on the wall may show: figures only. Every card and panel is named
 * here, so something new on a dashboard stays off the wall until it is added.
 * No money, no requests and no list of records, because those carry names.
 */

export interface TvCard { key: string; label: Words; value: Words; meta: Words | null; tone?: 'red' | 'grn'; color: string }
export type TvPanel =
  | { key: string; kind: 'bars'; title: Words; empty: Words; max: number; rows: { label: Words; value: number; display: string; note?: Words; tone?: 'red' | 'amb' | 'grn' }[] }
  | { key: string; kind: 'cols'; title: Words; empty: Words; legend: Words[]; cols: { label: Words; a: number; b?: number }[] }
  | { key: string; kind: 'list'; title: Words; empty: Words; items: { title: Words; meta: Words; color: string }[] };
export interface TvData { dept: string; title: Words; at?: string; alert: Words | null; pages: { cards: TvCard[]; panels: TvPanel[] }[]; /** Names that the dashboard no longer has. */ missing: string[] }

/** The cards and graphs of each department that name no person and no money. */
export const SHOWN: Record<string, { cards: string[]; panels: string[] }> = {
  administration: { cards: ['letters', 'sign', 'meet', 'actions'], panels: ['letters-month', 'letter-status'] },
  assets: { cards: ['total', 'service', 'repair', 'store', 'util', 'wo'], panels: ['status', 'activity', 'count'] },
  destination: { cards: ['wo', 'warn'], panels: ['severity', 'visitors-month'] },
  events: { cards: ['upcoming', 'month', 'miles', 'review'], panels: ['registrations', 'per-month'] },
  exploration: { cards: ['field', 'next', 'late', 'closed', 'routes', 'inc'], panels: ['mis-month', 'kit', 'inc-kind'] },
  hr: { cards: ['emp', 'present', 'leave', 'vac', 'docs', 'reviews'], panels: ['attendance', 'headcount'] },
  it: { cards: ['open', 'breach', 'today', 'resolved', 'assets', 'plan'], panels: ['flow', 'priority', 'equip'] },
  marketing: { cards: ['active', 'posts', 'ending'], panels: ['posts', 'results'] },
  projects: { cards: ['active', 'done', 'late', 'open'], panels: ['progress', 'status'] },
  services: { cards: ['issued', 'expiring', 'event', 'complaints'], panels: ['month', 'type'] },
  strategy: { cards: ['goals', 'on', 'risk', 'behind', 'inits', 'updated', 'perf'], panels: ['goals', 'init-status'] },
  training: { cards: ['courses', 'students', 'completion', 'certs', 'batches', 'sessions'], panels: ['by-course', 'enr-month', 'results'] },
};
/** Money, requests and decisions, in the English words of a figure. */
const PRIVATE = /\bAED\b|budget|revenue|spen[dt]|spending|cost|invoice|payment|request|approval|waiting/i;
const open = (words: Words | undefined | null): Words | null => words && !PRIVATE.test(words.en) ? words : null;

function alertOf(alert: Words | null): Words | null {
  if (!alert) return null;
  const [en, ar] = [alert.en.split(' · '), alert.ar.split(' · ')];
  const keep = en.map((part, index) => PRIVATE.test(part) ? -1 : index).filter(index => index >= 0);
  if (!keep.length) return null;
  // The two languages are written part by part; if they ever differ, the English stands for both.
  return L(keep.map(index => en[index]).join(' · '), en.length === ar.length ? keep.map(index => ar[index]).join(' · ') : keep.map(index => en[index]).join(' · '));
}

function panelOf(panel: DeptPanel): TvPanel | null {
  const { key, title, empty } = panel;
  if (panel.kind === 'cols') return { key, kind: 'cols', title, empty, legend: panel.legend, cols: panel.cols.map(({ label, a, b }) => ({ label, a, ...(b === undefined ? {} : { b }) })) };
  if (panel.kind !== 'bars') return null;
  const rows = panel.rows.slice(0, ROWS).map(({ label, value, display, note, tone }) => ({ label, value, display, ...(open(note) ? { note: note! } : {}), ...(tone ? { tone } : {}) }));
  return { key, kind: 'bars', title, empty, max: panel.max || Math.max(1, ...rows.map(row => row.value)), rows };
}
/** As many lines as a wall screen holds in large type under a red band. */
const ROWS = 4;
const chunk = <T,>(list: T[], size: number): T[][] => list.length ? [list.slice(0, size), ...chunk(list.slice(size), size)] : [];

/** The TV screen of a department, or null when it has none. */
export function tvOf(data: DeptData): TvData | null {
  const shown = SHOWN[data.dept];
  if (!shown) return null;
  const missing: string[] = [];
  const cards = shown.cards.flatMap((key): TvCard[] => {
    const kpi = data.kpis.find(item => item.key === key);
    if (!kpi) { missing.push(key); return []; }
    if (kpi.unit) return [];
    const value = kpi.value === null ? '—' : typeof kpi.value === 'number' ? kpi.value.toLocaleString('en-US') : kpi.value;
    return [{ key, label: kpi.label, value: L(value, value), meta: open(kpi.meta), color: kpi.color, ...(kpi.tone ? { tone: kpi.tone } : {}) }];
  });
  const panels = shown.panels.flatMap((key): TvPanel[] => {
    const panel = data.panels.find(item => item.key === key);
    const made = panel && panelOf(panel);
    if (!made) { missing.push(key); return []; }
    return [made];
  });
  const [byCards, byPanels] = [chunk(cards, 4), chunk(panels, 2)];
  const pages = Array.from({ length: Math.max(byCards.length, byPanels.length) }, (_, i) => ({ cards: byCards[i] || [], panels: byPanels[i] || [] }));
  return { dept: data.dept, title: data.title, alert: alertOf(data.alert), pages, missing };
}

export interface DestinationRows { sites: Rec[]; counts: Rec[]; warnings: Rec[]; incidents: Rec[]; shifts: Rec[]; inspections: Rec[] }
const TYPE_AR: Record<string, string> = { Heat: 'حرارة', 'Flash flood': 'سيول', Capacity: 'ازدحام', Repair: 'صيانة', Wildlife: 'حيوانات برية', Event: 'فعالية' };
const MONTH_AR: Record<string, string> = { Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو', Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
const SEVERITY_AR: Record<string, string> = { Low: 'منخفضة', Medium: 'متوسطة', High: 'عالية' };
const dayAr = (words: string) => words.replace(/[A-Z][a-z]{2}$/, month => MONTH_AR[month] || month);

/** Destinations opens with the sites as they are now; the cards of the dashboard come on the next page. */
export function destinationTv(data: DeptData, rows: DestinationRows, now: number): TvData {
  const base = tvOf(data)!;
  const { today } = data;
  const name = (id: unknown) => String(rows.sites.find(site => site.id === id)?.name ?? '');
  const stages = rows.sites.map(site => siteStage(site.id, rows.warnings, today));
  const [free, limited, closed] = (['Open', 'Limited access', 'Closed'] as const).map(stage => stages.filter(item => item === stage).length);
  const crowd = rows.sites.map(site => ({ site, now: visitorsOn(rows.counts, site.id, today).now, room: safeCapacity(site).people }));
  const people = crowd.reduce((sum, item) => sum + item.now, 0);
  const measured = crowd.filter(item => item.room);
  const room = measured.reduce((sum, item) => sum + item.room, 0);
  const inside = measured.reduce((sum, item) => sum + item.now, 0);
  const share = Math.round(pct(inside, room));
  const openNow = rows.incidents.filter(incidentOpen).sort((a, b) => String(a.dateTime).localeCompare(String(b.dateTime)));
  const high = openNow.filter(item => item.severity === 'High');
  const worst = high[0] || openNow[0];
  const since = (item: Rec) => sinceText(item.dateTime, today);
  const shifts = rows.shifts.filter(shiftActive);
  const rangers = new Set(shifts.map(shift => shift.rangerId)).size;
  const empty = rows.sites.filter(site => !shifts.some(shift => shift.destId === site.id)).length;
  const first = {
    cards: [
      { key: 'sites', label: L('Sites open', 'مواقع مفتوحة'), value: L(`${free} of ${rows.sites.length}`, `${free} من ${rows.sites.length}`), color: '#4B471A',
        meta: L([limited ? `${limited} with limited access` : '', closed ? `${closed} closed` : ''].filter(Boolean).join(' · ') || 'No closure today', [limited ? `بدخول محدود: ${limited}` : '', closed ? `مغلقة: ${closed}` : ''].filter(Boolean).join(' · ') || 'لا إغلاق اليوم') },
      { key: 'now', label: L('Visitors now', 'الزوار الآن'), value: L(people.toLocaleString('en-US'), people.toLocaleString('en-US')), color: '#005172', meta: room ? L(`${share}% of safe capacity`, `${share}% من السعة الآمنة`) : L('No safe capacity set', 'لم تُحدَّد السعة الآمنة') },
      { key: 'inc', label: L('Open incidents', 'حوادث مفتوحة'), value: L(String(openNow.length), String(openNow.length)), color: '#8E2A22', ...(openNow.length ? { tone: 'red' as const } : {}),
        meta: worst ? L(`${worst.severity}, since ${since(worst)}`, `${SEVERITY_AR[String(worst.severity)] || worst.severity}، منذ ${dayAr(since(worst))}`) : L('Nothing open', 'لا شيء مفتوح') },
      { key: 'rangers', label: L('Rangers on duty', 'حراس في الخدمة'), value: L(String(rangers), String(rangers)), color: '#A85622', meta: empty ? L(`${empty} ${empty === 1 ? 'site has' : 'sites have'} nobody`, `مواقع بلا حارس: ${empty}`) : L('Every site has somebody', 'في كل موقع حارس') },
    ] satisfies TvCard[],
    panels: [
      { key: 'capacity', kind: 'bars', title: L('Visitors against safe capacity', 'الزوار مقابل السعة الآمنة'), empty: L('No site has a safe capacity yet.', 'لم تُحدَّد سعة آمنة لأي موقع بعد.'), max: 100,
        rows: measured.sort((a, b) => b.now / b.room - a.now / a.room).slice(0, ROWS).map(item => ({ label: L(String(item.site.name), String(item.site.name)), value: Math.min(100, pct(item.now, item.room)), display: `${item.now} of ${item.room}`, ...(item.now / item.room >= 0.85 ? { tone: 'red' as const } : {}) })) },
      { key: 'today', kind: 'list', title: L('Today', 'اليوم'), empty: L('No warning and no inspection today.', 'لا تحذيرات ولا تفتيش اليوم.'), items: [
        ...rows.warnings.filter(item => warningNow(item, today)).map(item => { const end = shortDay(item.reviewDate); return { title: L(`${item.type}, ${name(item.destId)}`, `${TYPE_AR[String(item.type)] || item.type}، ${name(item.destId)}`), meta: end ? L(`until ${end}`, `حتى ${dayAr(end)}`) : L('until reopened', 'حتى إعادة الفتح'), color: '#A85622' }; }),
        ...rows.inspections.filter(item => inspectionOpen(item) && String(item.inspectionDate).slice(0, 10) <= today && num(rows.sites.findIndex(site => site.id === item.destId)) >= 0)
          .sort((a, b) => String(a.inspectionDate).localeCompare(String(b.inspectionDate))).map(item => { const late = inspectionStage(item, today) === 'Overdue'; return { title: L(`Inspection, ${name(item.destId)}`, `تفتيش، ${name(item.destId)}`), meta: late ? L('overdue', 'متأخر') : L('today', 'اليوم'), color: late ? '#8E2A22' : '#005172' }; }),
      ].slice(0, ROWS) },
    ] satisfies TvPanel[],
  };
  const alert = high.length ? L(`${high.length} high ${high.length === 1 ? 'incident is' : 'incidents are'} open · ${name(high[0].destId)}, since ${since(high[0])}`, `حوادث عالية الخطورة مفتوحة: ${high.length} · ${name(high[0].destId)}، منذ ${dayAr(since(high[0]))}`) : null;
  return { ...base, at: new Date(now).toISOString(), alert, pages: [first, ...base.pages] };
}
