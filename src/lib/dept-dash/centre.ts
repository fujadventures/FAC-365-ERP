import { incidentOpen, shiftActive, siteStage, visitorsOn, warningNow } from '@/lib/destination-rules';
import { DISTRESS, lateBy, nextDue, teamStage } from '@/lib/exploration-rules';
import { SHOWN, type DestinationRows } from './tv';
import { apart, centreCharts, inLine, deptGraphs, kpiGraphs, type CentreCharts, type Graph, type GraphRows, type KpiGraphs } from './centre-graphs';
import { feedOf, type FeedLine } from './centre-feed';
import { L, day, daysBetween, isDate, money, openAt, pct, str, type DeptData, type DeptKpi, type DeptPanel, type L as Words, type Row } from './core';
import type { Meetings } from './meetings';
import { DEPT_NAMES } from './names';

/*
 * The whole centre on one page, for the General Manager: what is open, who is
 * out, what needs a decision and what every department is doing today. Pure.
 * A figure nobody entered is null, and the page says so; it is never a zero.
 */
export type CentreState = 'act' | 'watch' | 'quiet' | 'ok';
export interface CentreFigure { key: string; label: Words; value: string | null; unit?: string; meta: Words; change?: { text: Words; good: boolean | null }; color: string; go: string }
export interface CentreLine { key: string; tone: 'red' | 'amb' | 'gry'; title: Words; meta: Words; go?: string }
export interface CentreDept {
  id: string; name: Words; state: CentreState; pill: Words; line: Words; go: string;
  figures: { value: string; label: Words }[];
  /** What opens under the line. The number is the whole count; the lists are cut. */
  now: CentreLine[]; late: CentreLine[]; lateCount: number; next: CentreLine[]; waits: CentreLine[]; waitCount: number;
  /** Day and time of the last entry by somebody of the department. */
  last: string | null; lastAt: string | null;
  graph: Graph;
  /** Two more graphs, for the opened card. */
  panels: DeptPanel[];
}
export interface CentreDeadline { key: string; date: string; days: number; title: Words; source: Words; red?: boolean; go?: string }
export interface CentreData { at: string; today: string; headline: Words; urgent: CentreLine[]; figures: CentreFigure[]; week: CentreLine[]; depts: CentreDept[];
  /** The centre in six small figures; null when nobody entered it. */
  chips: { key: string; value: string | null; label: Words }[];
  /** Names from the records on the page; the shell must not change their capitals. */
  names: string[];
  kpis: KpiGraphs; charts: CentreCharts; deadlines: CentreDeadline[]; feed: FeedLine[]; meetings: Meetings;
}

export interface CentreSource {
  today: string; now: number;
  /** null: the department could not be read. */
  depts: Record<string, DeptData | null>;
  destination: DestinationRows;
  missions: Row[]; teams: Row[]; fieldIncidents: Row[];
  events: Row[]; permits: Row[];
  budget: { approved: number; spent: number };
  cash: { now: number | null; before: number; banks: number };
  /** Time of the last entry by department. */
  lastEntry: Record<string, string>;
  rows: GraphRows; log: Row[]; meetings: Meetings;
  /** Read before the gates open: nothing is said about the visitors of today. */
  morning?: boolean;
}

const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const dayWords = (date: string): Words => isDate(date) ? L(`${Number(date.slice(8))} ${MONTH_EN[Number(date.slice(5, 7)) - 1]}`, `${Number(date.slice(8))} ${MONTH_AR[Number(date.slice(5, 7)) - 1]}`) : L(date, date);
const same = (text: unknown): Words => L(str(text), str(text));
const join = (parts: (Words | null | undefined | false)[], by = ' · '): Words => { const list = parts.filter((x): x is Words => !!x && !!x.en); return L(list.map(x => x.en).join(by), list.length > 1 ? list.map(x => inLine(x.ar)).join(by) : list.map(x => x.ar).join(by)); };
const sentence = (parts: (Words | null | undefined | false)[]): Words => { const all = join(parts, '. '); return all.en ? L(`${all.en}.`, `\u200F${all.ar}.`) : all; };
const n = (count: number, one: string, many: string, ar: string): Words => L(`${count} ${count === 1 ? one : many}`, `${ar}: ${count}`);
const dubai = (value: unknown) => { const at = typeof value === 'number' ? value : Date.parse(str(value)); return Number.isFinite(at) ? new Date(at + 4 * 36e5).toISOString() : ''; };
const clock = (value: unknown) => dubai(value).slice(11, 16);
export const shift = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const since = (value: unknown, today: string): Words => { const local = dubai(value); return !local ? L('', '') : local.slice(0, 10) === today ? L(`since ${local.slice(11, 16)}`, `منذ ${local.slice(11, 16)}`) : L(`since ${dayWords(local.slice(0, 10)).en}`, `منذ ${dayWords(local.slice(0, 10)).ar}`); };

/** Working details that are true every day; they stay on the department's own page and do not colour its line here. */
const EVERY_DAY = /within 60 days|not active/i;
/** Said in an alert, these cannot wait until tomorrow. */
const TODAY = /high or critical|late or asking for help|(system is|systems are) down|security incident/i;
/** Days without an entry before a department counts as silent; longer than a weekend. */
export const SILENT_AFTER = 3;
const WEEK = 7;
/** Daily work of one desk: in the line of its department, not among the dates of the centre. */
const ROUTINE = /ticket resolution|document request|content needed|post scheduled|it request due/i;

/** The three cards of each dashboard that say most about today. */
const SHOW: Record<string, string[]> = {
  exploration: ['field', 'late', 'closed'], events: ['upcoming', 'month', 'miles'], marketing: ['active', 'posts', 'requests'], finance: ['payable', 'pr', 'avail'],
  hr: ['present', 'leave', 'vac'], assets: ['wo', 'repair', 'req'], training: ['batches', 'sessions', 'certs'], services: ['issued', 'waiting', 'complaints'],
  projects: ['active', 'late', 'open'], it: ['open', 'today', 'breach'], administration: ['letters', 'sign', 'actions'], strategy: ['on', 'risk', 'behind'],
};
type Get = (key: string) => number;
/** One sentence when nothing is wrong. */
const SAY: Record<string, (k: Get) => Words> = {
  destination: k => n(k('insp'), 'inspection is due', 'inspections are due', 'تفتيش مستحق'),
  exploration: k => n(k('field'), 'mission is out', 'missions are out', 'مهام في الميدان'),
  events: k => n(k('upcoming'), 'event is coming', 'events are coming', 'فعاليات قادمة'),
  marketing: k => n(k('active'), 'campaign is running', 'campaigns are running', 'حملات جارية'),
  finance: k => n(k('pr'), 'purchase request waits', 'purchase requests wait', 'طلبات شراء بالانتظار'),
  hr: k => n(k('leave'), 'person is on leave today', 'people are on leave today', 'في إجازة اليوم'),
  assets: k => n(k('wo'), 'work order is open', 'work orders are open', 'أوامر عمل مفتوحة'),
  training: k => n(k('batches'), 'session is running', 'sessions are running', 'جلسات جارية'),
  services: k => n(k('issued'), 'permit was issued this month', 'permits were issued this month', 'تصاريح صدرت هذا الشهر'),
  projects: k => n(k('active'), 'project is active', 'projects are active', 'مشاريع نشطة'),
  it: k => n(k('open'), 'ticket is open', 'tickets are open', 'تذاكر مفتوحة'),
  administration: k => n(k('letters'), 'letter this month', 'letters this month', 'خطابات هذا الشهر'),
  strategy: k => n(k('on'), 'initiative is on track', 'initiatives are on track', 'مبادرات على المسار'),
};
const PILL: Record<CentreState, Words> = { act: L('Act now', 'تصرّف الآن'), watch: L('Watch', 'متابعة'), quiet: L('No new data', 'لا بيانات جديدة'), ok: L('On track', 'على المسار') };
const RANK: CentreState[] = ['act', 'watch', 'quiet', 'ok'];

const shown = (k?: DeptKpi) => !k || k.value === null ? '—' : `${k.unit ? `${k.unit} ` : ''}${typeof k.value === 'number' ? k.value.toLocaleString('en-US') : k.value}`;
/** The parts of an alert in both languages; when they differ in number, the English stands for both. */
function alertParts(alert: Words | null): Words[] {
  if (!alert) return [];
  const [en, ar] = [alert.en.split(' · '), alert.ar.split(' · ')];
  return en.map((part, i) => L(part, en.length === ar.length ? ar[i] : part)).filter(part => !EVERY_DAY.test(part.en));
}
/** The kind of leave is private: the General Manager sees who and when. */
const titleOf = (title: string, source: Words) => (source.en === 'Leave starts' ? title.split(' · ')[0] : title);
const named = (title: string, source: Words): Words => (titleOf(title, source).trim() ? same(titleOf(title, source)) : source);

export function centreOf(src: CentreSource): CentreData {
  const { today, now, destination: d } = src;
  const siteName = (id: unknown) => str(d.sites.find(site => site.id === id)?.name) || '—';

  // ---- Sites, visitors, rangers
  const stages = d.sites.map(site => ({ site, stage: siteStage(site.id, d.warnings, today) }));
  const closed = stages.filter(x => x.stage === 'Closed').map(x => {
    const ends = d.warnings.filter(w => w.destId === x.site.id && w.accessRestriction === 'Close site' && warningNow(w, today)).map(w => day(w.reviewDate));
    const until = ends.every(isDate) ? ends.sort().at(-1)! : '';
    return { id: str(x.site.id), name: str(x.site.name), until: until >= today ? until : '' };
  });
  const open = d.sites.length - closed.length;
  const counted = d.counts.filter(c => c.date === today);
  const came = d.sites.reduce((sum, site) => sum + visitorsOn(d.counts, site.id, today).today, 0);
  const lastWeek = shift(today, -WEEK);
  const cameBefore = d.counts.filter(c => c.date === lastWeek).length ? d.sites.reduce((sum, site) => sum + visitorsOn(d.counts, site.id, lastWeek).today, 0) : null;
  const active = d.shifts.filter(shiftActive);
  const planned = d.shifts.filter(s => day(s.scheduledDate) === today && !/cancel/i.test(str(s.status)));
  const people = (rows: Row[]) => new Set(rows.map(row => str(row.rangerId))).size;

  // ---- Incidents of the sites and of the expeditions together
  const incidents = [
    ...d.incidents.map(i => ({ id: str(i.id), from: str(i.dateTime), to: day(i.closedAt), closedAt: str(i.closedAt), open: incidentOpen(i), high: /high|critical/i.test(str(i.severity)), title: L(`${str(i.type) || 'Incident'} · ${str(i.destName) || siteName(i.destId)}`, `${str(i.type) || 'حادث'} · ${str(i.destName) || siteName(i.destId)}`), dept: 'destination', auto: false, mission: '', go: openAt('/destination/incidents', i.id) })),
    ...src.fieldIncidents.map(i => ({ id: str(i.id), from: str(i.at || i.date || i.createdAt), to: day(i.closedAt), closedAt: str(i.closedAt), open: i.status !== 'Closed', high: /serious|major|high|critical/i.test(str(i.severity)), title: L(str(i.kind || i.what).slice(0, 60) || 'Incident', str(i.kind || i.what).slice(0, 60) || 'حادث'), dept: 'exploration', auto: i.kind === 'Overdue team', mission: str(i.missionId), go: openAt('/exploration/incidents', i.id) })),
  ];
  const openInc = incidents.filter(i => i.open).sort((a, b) => Number(b.high) - Number(a.high) || a.from.localeCompare(b.from));
  const high = openInc.filter(i => i.high);
  const incBefore = incidents.filter(i => day(i.from) <= lastWeek && (i.open || (!!i.to && i.to > lastWeek))).length;

  // ---- Teams, events, money
  const teams = src.teams.filter(t => t.status === 'Out').sort((a, b) => nextDue(a) - nextDue(b));
  const lateTeam = (t: Row) => ['Overdue', ...DISTRESS].includes(teamStage(t, now));
  const missions = src.missions.filter(m => m.status === 'In the field');
  const outPeople = teams.reduce((sum, t) => sum + (Number(t.people) || 0), 0);
  const ends = (e: Row) => day(e.endDate) || day(e.startDate);
  const events = src.events.filter(e => isDate(day(e.startDate))).sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)));
  const inWeek = events.filter(e => day(e.startDate) <= shift(today, WEEK) && ends(e) >= today);
  const pastWeek = events.filter(e => day(e.startDate) < today && ends(e) >= lastWeek).length;
  const missing = (e: Row) => src.permits.filter(p => p.eventId === e.id && !/approved|granted|issued|cancel/i.test(str(p.approvalStatus)));
  const notReady = inWeek.filter(e => missing(e).length);
  const { approved, spent } = src.budget;
  const used = pct(spent, approved);
  const year = today.slice(0, 4);
  const passed = Math.round(pct(daysBetween(`${year}-01-01`, today) + 1, daysBetween(`${year}-01-01`, `${year}-12-31`) + 1));
  const cashMove = src.cash.now === null ? 0 : src.cash.now - src.cash.before;

  const moved = (diff: number, better: 'up' | 'down', text: string): CentreFigure['change'] => diff === 0
    ? { text: L('Same as a week ago', 'مثل الأسبوع الماضي'), good: null }
    : { text: L(`${diff > 0 ? '▲' : '▼'} ${text} on a week ago`, `${diff > 0 ? '▲' : '▼'} ${text} عن الأسبوع الماضي`), good: (diff > 0) === (better === 'up') };
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const NOT_ENTERED = L('Not entered today', 'لم تُدخل اليوم');
  const figures: CentreFigure[] = [
    { key: 'visitors', label: L('Visitors today', 'الزوار اليوم'), color: '#005172', go: '/destination/sites', value: counted.length ? came.toLocaleString('en-US') : null,
      meta: join([!counted.length && NOT_ENTERED, cameBefore !== null && L(`Last ${DAY_EN[weekday]}, whole day: ${cameBefore.toLocaleString('en-US')}`, `${DAY_AR[weekday]} الماضي، اليوم كاملًا: ${cameBefore.toLocaleString('en-US')}`), counted.length > 0 && cameBefore === null && L('Counted at the gates', 'حسب عد البوابات')]) },
    { key: 'sites', label: L('Sites open', 'مواقع مفتوحة'), color: '#4B471A', go: '/destination/sites', value: d.sites.length ? `${open} of ${d.sites.length}` : null,
      meta: !d.sites.length ? L('No site recorded yet', 'لا مواقع مسجلة بعد') : closed.length ? L(`Closed: ${closed.map(x => x.name).join(', ')}`, `مغلق: ${closed.map(x => x.name).join('، ')}`) : L('No site is closed', 'لا موقع مغلق') },
    { key: 'duty', label: L('Rangers on duty now', 'حراس في الخدمة الآن'), color: '#2F6B3A', go: '/destination/rangers', value: active.length || planned.length ? String(people(active)) : null,
      meta: planned.length ? L(`${people(planned)} planned today`, `المخطط اليوم: ${people(planned)}`) : active.length ? L('No shift planned today', 'لا مناوبة مخططة اليوم') : L('No shift entered for today', 'لم تُدخل مناوبات اليوم') },
    { key: 'missions', label: L('Missions out', 'مهام في الميدان'), color: '#A85622', go: '/exploration/missions', value: src.missions.length ? String(missions.length) : null,
      meta: !src.missions.length ? L('No mission recorded yet', 'لا مهام مسجلة بعد') : teams.length ? join([n(outPeople, 'person out', 'people out', 'في الخارج'), teams.some(lateTeam) ? n(teams.filter(lateTeam).length, 'team late', 'teams late', 'فرق متأخرة') : L(`next check-in ${clock(nextDue(teams[0]))}`, `التسجيل التالي ${clock(nextDue(teams[0]))}`)]) : L('Nobody is out now', 'لا أحد في الميدان الآن') },
    { key: 'incidents', label: L('Open incidents', 'حوادث مفتوحة'), color: '#8E2A22', go: high[0]?.go || '/destination/incidents', value: d.sites.length || src.missions.length || incidents.length ? String(openInc.length) : null,
      meta: !d.sites.length && !src.missions.length && !incidents.length ? L('No site or mission recorded yet', 'لا مواقع أو مهام مسجلة بعد') : high.length ? n(high.length, 'serious', 'serious', 'خطيرة') : L('Sites and expeditions', 'المواقع والمهام'),
      ...(incidents.length ? { change: moved(openInc.length - incBefore, 'down', String(Math.abs(openInc.length - incBefore))) } : {}) },
    { key: 'events', label: L('Events in 7 days', 'فعاليات خلال 7 أيام'), color: '#9A6B0F', go: '/events/all', value: src.events.length ? String(inWeek.length) : null,
      meta: !src.events.length ? L('No event recorded yet', 'لا فعاليات مسجلة بعد') : notReady.length ? n(notReady.length, 'has no permit yet', 'have no permit yet', 'دون تصريح بعد') : L(`${pastWeek} in the last 7 days`, `آخر 7 أيام: ${pastWeek}`) },
    { key: 'budget', label: L('Budget used', 'الميزانية المستخدمة'), color: '#005172', go: '/finance/budget', value: approved > 0 ? `${used > 0 && used < 1 ? '<1' : Math.round(used)}%` : null,
      meta: approved > 0 ? L(`AED ${money(spent)} of ${money(approved)}. ${passed}% of the year has passed`, `${apart(money(spent))} من ${apart(money(approved))} درهم. مضى ${passed}% من السنة`) : L('No approved budget for this year', 'لا ميزانية معتمدة لهذه السنة') },
    { key: 'cash', label: L('Cash in bank', 'النقد في البنك'), color: '#5A5750', go: '/finance', unit: 'AED', value: src.cash.now === null ? null : money(src.cash.now),
      meta: src.cash.now === null ? L('No bank account recorded yet', 'لا حساب بنكي مسجل بعد') : n(src.cash.banks, 'bank account', 'bank accounts', 'حسابات بنكية'),
      ...(src.cash.now === null ? {} : { change: moved(Math.round(cashMove), 'up', `AED ${money(Math.abs(cashMove))}`) }) },
  ];

  // ---- What cannot wait
  const teamLine = (t: Row): CentreLine => {
    const stage = teamStage(t, now), late = lateTeam(t);
    return { key: `team${t.id}`, tone: late ? 'red' : stage === 'Due soon' ? 'amb' : 'gry', go: '/exploration/tracking',
      title: join([same(t.missionName || t.name), Number(t.people) > 0 && n(Number(t.people), 'person', 'people', 'أشخاص')]),
      meta: join([L('Exploration', 'الاستكشاف'), DISTRESS.includes(stage) ? L(stage, stage === 'SOS' ? 'استغاثة' : 'تحتاج مساعدة') : late ? L(`check-in ${lateBy(t, now)} min late`, `تأخر التسجيل ${lateBy(t, now)} دقيقة`) : L(`next check-in ${clock(nextDue(t))}`, `التسجيل التالي ${clock(nextDue(t))}`)]) };
  };
  const incidentLine = (i: typeof incidents[number]): CentreLine => ({ key: `inc${i.id}`, tone: i.high ? 'red' : 'amb', title: i.title, meta: join([i.high ? L('Serious incident', 'حادث خطير') : L('Incident', 'حادث'), since(i.from, today)]), go: i.go });
  const permitLine = (e: Row): CentreLine => ({ key: `permit${e.id}`, tone: 'red', title: L(`${str(e.title)} · permit missing`, `${inLine(str(e.title))} · التصريح ناقص`), meta: join([L('Event', 'فعالية'), dayWords(day(e.startDate))]), go: openAt('/events/all', e.id) });
  // The ERP opens an incident for a late team by itself; the team's own line says more.
  const lateMissions = new Set(teams.filter(lateTeam).map(t => str(t.missionId)));
  const urgent = [...high.filter(i => !(i.auto && lateMissions.has(i.mission))).map(incidentLine), ...teams.filter(lateTeam).map(teamLine), ...notReady.map(permitLine)];

  const { rows } = src;
  const graphs = { today, now, depts: src.depts, destination: d, teams: src.teams, events, permits: src.permits, budget: src.budget, hasBank: src.cash.now !== null, incidents, rows };
  const graphOf = deptGraphs(graphs);
  const atSites = new Map<string, Row[]>();
  for (const s of active) atSites.set(str(s.destId), [...(atSites.get(str(s.destId)) || []), s]);
  /** Rangers at each site now, in the shape of a department graph. */
  const duty: DeptPanel = { kind: 'bars', key: 'duty', title: L('Who is working', 'من يعمل الآن'), sub: L('Rangers on duty, by site', 'الحراس في الخدمة حسب الموقع'), empty: L('No ranger is on duty now.', 'لا حارس في الخدمة الآن.'), go: '/destination/rangers',
    rows: [...atSites].map(([id, list]) => ({ label: same(siteName(id)), value: people(list), display: String(people(list)) })).sort((a, b) => b.value - a.value).slice(0, 6) };
  const panelsOf = (id: string, data: DeptData): DeptPanel[] => {
    if (id === 'destination') return [duty];
    const drawn = data.panels.filter(p => p.kind === 'cols' || p.kind === 'bars');
    return (SHOWN[id] ? drawn.filter(p => SHOWN[id].panels.includes(p.key)) : drawn).slice(0, 2);
  };

  // ---- Every department
  const depts = Object.keys(DEPT_NAMES).map((id): CentreDept => {
    const data = src.depts[id], name = DEPT_NAMES[id].title, lastAt = src.lastEntry[id] || null, last = lastAt && dubai(lastAt).slice(0, 10), go = `/${id}`, graph = graphOf[id];
    if (!data) return { id, name, state: 'quiet', pill: L('Not available', 'غير متاحة'), line: L('The figures could not be read. Try again in a minute.', 'تعذّرت قراءة الأرقام. حاول بعد دقيقة.'), go, figures: [], now: [], late: [], lateCount: 0, next: [], waits: [], waitCount: 0, last, lastAt, graph, panels: [] };
    const kpi = (key: string) => data.kpis.find(k => k.key === key);
    const lineOf = (x: DeptData['deadlines'][number], i: number, late: boolean): CentreLine => ({ key: `${x.date}${i}`, tone: late ? 'red' : 'gry', title: named(x.title, x.source), meta: join([x.source, dayWords(x.date)]), go: x.go });
    const lates = data.deadlines.filter(x => x.days < 0), coming = data.deadlines.filter(x => x.days >= 0);
    const now_: CentreLine[] = [
      ...openInc.filter(i => i.dept === id).slice(0, 3).map(incidentLine),
      ...(id === 'destination' ? closed.map((x): CentreLine => ({ key: `closed${x.id}`, tone: 'amb', title: same(x.name), meta: x.until ? L(`Closed until ${dayWords(x.until).en}`, `مغلق حتى ${dayWords(x.until).ar}`) : L('Closed until it is opened again', 'مغلق حتى إعادة فتحه'), go: '/destination/sites' })) : []),
      ...(id === 'exploration' ? teams.map(teamLine) : []),
      ...(id === 'events' ? inWeek.filter(e => day(e.startDate) <= today).map((e): CentreLine => ({ key: str(e.id), tone: 'gry', title: same(e.title), meta: L('Running now', 'جارية الآن'), go: openAt('/events/all', e.id) })) : []),
      ...coming.filter(x => x.days === 0).map((x, i) => lineOf(x, i, false)),
    ];
    const problems = [
      ...(id === 'destination' ? closed.map(x => x.until ? L(`${x.name} is closed until ${dayWords(x.until).en}`, `${x.name} مغلق حتى ${dayWords(x.until).ar}`) : L(`${x.name} is closed`, `${x.name} مغلق`)) : []),
      ...(id === 'events' ? notReady.map(e => L(`${str(e.title)} on ${dayWords(day(e.startDate)).en} has no permit yet`, `${str(e.title)} في ${dayWords(day(e.startDate)).ar} دون تصريح بعد`)) : []),
      ...alertParts(data.alert),
      ...(data.budget?.status === 'over' ? [L('The budget is overspent', 'تجاوز الصرف الميزانية')] : []),
    ].sort((a, b) => Number(TODAY.test(b.en)) - Number(TODAY.test(a.en)));
    const act = problems.some(p => TODAY.test(p.en)) || high.some(i => i.dept === id) || (id === 'events' && notReady.length > 0);
    // A department whose every card is zero has not started to use the ERP; that is not "on track".
    const empty = graph.kind === 'none' && (!!data.note || (data.kpis.length > 0 && data.kpis.every(k => k.value === null || /^(0%?|—)$/.test(String(k.value)))));
    const silent = !!last && daysBetween(last, today) > SILENT_AFTER;
    const state: CentreState = act ? 'act' : problems.length || lates.length ? 'watch' : empty || silent ? 'quiet' : 'ok';
    const calm = SAY[id]?.(key => Number(str(kpi(key)?.value).replace(/,/g, '')) || 0);
    const visitors = !src.morning && id === 'destination' && d.sites.length > 0 && (counted.length ? n(came, 'visitor today', 'visitors today', 'زوار اليوم') : L('No visitors entered today', 'لم يُدخل عدد الزوار اليوم'));
    const next = coming.find(x => x.days > 0);
    const line = state === 'quiet' && empty ? L('No figures in the ERP yet.', 'لا أرقام في النظام بعد.')
      : state === 'quiet' ? L(`No entry by the department since ${dayWords(last!).en}.`, `لا إدخال من الوحدة منذ ${dayWords(last!).ar}.`)
      : sentence(problems.length ? [...problems.slice(0, 2), visitors] : [lates.length > 0 && n(lates.length, 'date has passed', 'dates have passed', 'مواعيد فائتة'), visitors || calm, !lates.length && next && L(`Next: ${titleOf(next.title, next.source)}, ${dayWords(next.date).en}`, `التالي: ${titleOf(next.title, next.source)}، ${dayWords(next.date).ar}`)]);
    const three = id === 'destination'
      ? [{ value: d.sites.length ? `${open} of ${d.sites.length}` : '—', label: L('Sites open', 'مواقع مفتوحة') }, { value: String(people(active)), label: L('Rangers on duty', 'حراس في الخدمة') }, { value: String(openInc.filter(i => i.dept === id).length), label: L('Open incidents', 'حوادث مفتوحة') }]
      : (SHOW[id] || []).flatMap(key => { const k = kpi(key); return k ? [{ value: shown(k), label: k.label }] : []; });
    return {
      id, name, go, state, last, lastAt, graph, panels: panelsOf(id, data), line, pill: state === 'quiet' && empty ? L('No data yet', 'لا بيانات بعد') : PILL[state], figures: empty && state === 'quiet' ? [] : three,
      now: now_.slice(0, 4), late: lates.slice(0, 3).map((x, i) => lineOf(x, i, true)), lateCount: lates.length, next: coming.filter(x => x.days > 0).slice(0, 3).map((x, i) => lineOf(x, i, false)),
      waits: data.decisions.slice(0, 3).map(x => ({ key: x.key, tone: x.late ? 'red' : 'amb', title: id === 'hr' && x.key.startsWith('lv') ? L('Leave request', 'طلب إجازة') : x.title, meta: same(x.meta), go: x.go })), waitCount: data.decisions.length,
    };
  }).sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state));

  // ---- The next seven days, of every department
  const permitted = new Set(notReady.map(e => `${str(e.title)}|${day(e.startDate)}`));
  const week = [
    ...notReady.map(e => ({ date: day(e.startDate), line: permitLine(e) })),
    ...closed.filter(x => x.until && daysBetween(today, x.until) <= WEEK).map(x => ({ date: x.until, line: { key: `opens${x.id}`, tone: 'gry' as const, title: L(`${x.name}: check the closure`, `${inLine(x.name)}: راجع الإغلاق`), meta: join([L('Destinations', 'الوجهات'), dayWords(x.until)]), go: '/destination/sites' } })),
    ...Object.entries(src.depts).flatMap(([id, data]) => (data?.deadlines || []).filter(x => x.days >= 0 && x.days <= WEEK && !ROUTINE.test(x.source.en) && !permitted.has(`${x.title}|${x.date}`) && !(x.source.en === 'Warning review' && closed.some(c => c.until === x.date)))
      .map((x, i) => ({ date: x.date, line: { key: `${id}${x.date}${i}`, tone: /expire|due|needed/i.test(x.source.en) ? 'amb' as const : 'gry' as const, title: named(x.title, x.source), meta: join([x.source, dayWords(x.date)]), go: x.go } }))),
  ].sort((a, b) => a.date.localeCompare(b.date) || Number(b.line.tone === 'red') - Number(a.line.tone === 'red')).map(x => x.line);

  // ---- The next dates further ahead, for the last card
  const deadlines: CentreDeadline[] = [
    ...notReady.map(e => ({ key: `permit${e.id}`, date: day(e.startDate), days: Math.max(0, daysBetween(today, day(e.startDate))), title: same(e.title), source: L('Event, permit missing', 'فعالية، التصريح ناقص'), red: true, go: openAt('/events/all', e.id) })),
    ...Object.entries(src.depts).flatMap(([id, data]) => (data?.deadlines || []).filter(x => x.days >= 0 && !ROUTINE.test(x.source.en) && !permitted.has(`${x.title}|${x.date}`)).map((x, i) => ({ key: `${id}${x.date}${i}`, date: x.date, days: x.days, title: named(x.title, x.source), source: x.source, go: x.go }))),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);

  // ---- The headline
  const said = [
    d.sites.length > 0 && L(`${open} of ${d.sites.length} ${d.sites.length === 1 ? 'site is' : 'sites are'} open`, `المواقع المفتوحة ${open} من ${d.sites.length}`),
    missions.length > 0 && n(missions.length, 'mission is out', 'missions are out', 'مهام في الميدان'),
    counted.length > 0 && n(came, 'person visited today', 'people visited today', 'زوار اليوم'),
    inWeek.length > 0 && !counted.length && n(inWeek.length, 'event in the next 7 days', 'events in the next 7 days', 'فعاليات خلال 7 أيام'),
  ].filter((x): x is Words => !!x);
  const together = said.length ? L(said.length === 1 ? said[0].en : `${said.slice(0, -1).map(x => x.en).join(', ')} and ${said.at(-1)!.en}`, said.map(x => x.ar).join('، ')) : L('Nothing about sites, missions or visitors is entered yet', 'لم يُدخل شيء عن المواقع أو المهام أو الزوار بعد');
  const value = (key: string) => figures.find(f => f.key === key)?.value ?? null;
  const card = (id: string, key: string) => { const k = src.depts[id]?.kpis.find(x => x.key === key); return k && k.value !== null && k.value !== undefined ? String(k.value) : null; };
  return {
    at: new Date(now).toISOString(), today,
    headline: sentence([together, urgent.length > 0 && L(urgent.length === 1 ? 'One matter cannot wait' : `${urgent.length} matters cannot wait`, `أمور لا تنتظر: ${urgent.length}`)]),
    urgent, figures, week, depts, deadlines, meetings: src.meetings,
    chips: [
      { key: 'visitors', value: value('visitors'), label: L('visitors', 'زائر') }, { key: 'sites', value: d.sites.length ? String(open) : null, label: L('sites open', 'مواقع مفتوحة') }, { key: 'duty', value: value('duty'), label: L('on duty', 'في الخدمة') },
      { key: 'missions', value: value('missions'), label: L('missions out', 'مهام في الميدان') }, { key: 'courses', value: card('training', 'batches'), label: L('courses on', 'دورات جارية') }, { key: 'work', value: card('hr', 'present'), label: L('at work', 'على رأس العمل') },
    ],
    names: [...new Set([...d.sites.map(x => x.name), ...events.map(x => x.title), ...src.teams.map(x => x.missionName || x.name), ...rows.projects.map(x => x.name), ...src.meetings.list.flatMap(x => [x.title, x.place])].map(str).filter(Boolean))],
    kpis: kpiGraphs(graphs), charts: centreCharts(graphs),
    feed: feedOf({ today, siteName, counts: d.counts, incidents, teams: src.teams, log: src.log }),
  };
}
