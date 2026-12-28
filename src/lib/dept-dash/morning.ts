import { incidentOpen, visitorsOn } from '@/lib/destination-rules';
import { nextDue } from '@/lib/exploration-rules';
import { dayWords, shift, type CentreData, type CentreSource } from './centre';
import { apart, inLine } from './centre-graphs';
import { L, day, isDate, money, str, type L as Words } from './core';
import { SHORT_NAMES } from './names';

/*
 * The morning report of the General Manager: what needs them today, yesterday in
 * figures, every department in a line and the plan of today. Pure. The states and
 * the problems are those of the dashboard, so the two cannot differ. A figure
 * nobody entered is left out; it is never a zero.
 */
export type MorningTone = 'red' | 'amb' | 'grn' | '';
export interface MorningNeed { title: Words; meta: Words; go: string; decide: boolean }
export interface MorningFigure { key: string; value: Words; label: Words; note: Words; tone: MorningTone }
export interface MorningPlan { time: string; title: Words; meta: Words }
export interface Morning {
  today: string; date: Words; summary: Words;
  needs: MorningNeed[]; figures: MorningFigure[];
  /** Seven days up to yesterday; null when no visitor was entered in all of them. */
  visitors: { label: Words; value: number | null }[] | null;
  depts: { name: Words; line: Words; state: 'act' | 'watch' }[];
  /** The other departments, only by name. */
  calm: Words[]; silent: { label: Words; names: Words[] }; plan: MorningPlan[];
}
/** What waits for the reader's own decision, and their own late work. */
export interface OwnWork { approvals: { kind: string; kindAr: string; title: string; from: string; fromAr: string; go: string }[]; late: number; due: number }

const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const dubaiDate = (value: unknown) => { const at = Date.parse(str(value)); return Number.isFinite(at) ? new Date(at + 4 * 36e5).toISOString().slice(0, 10) : ''; };
const clock = (at: number) => new Date(at + 4 * 36e5).toISOString().slice(11, 16);
const same = (text: string) => L(text, text);
const more = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** Daily work of one desk is not in the plan of the centre. */
const ROUTINE = /ticket resolution|document request|content needed|post scheduled|it request due/i;
/** Who asked for leave is not written in an email. */
const PRIVATE = /leave|grievance|payroll|salary|loan|warning|disciplin/i;

function needsOf(centre: CentreData, own: OwnWork): MorningNeed[] {
  const urgent = centre.urgent.map(x => ({ title: x.title, meta: x.meta, go: x.go || '/dashboard', decide: false }));
  const kinds = new Map<string, OwnWork['approvals']>();
  for (const item of own.approvals) kinds.set(item.kind, [...(kinds.get(item.kind) || []), item]);
  const waits = [...kinds].map(([kind, list]): MorningNeed => {
    const [first] = list, from = L(first.from, first.fromAr);
    if (list.length === 1 && !PRIVATE.test(kind)) return { title: same(first.title), meta: L(`${kind} waits for your approval. ${from.en}`, `${first.kindAr} بانتظار اعتمادك. ${inLine(from.ar)}`), go: first.go, decide: true };
    const one = list.every(item => item.from === first.from);
    return { title: L(`${kind}: ${list.length} ${more(list.length, 'waits', 'wait')} for your approval`, `${first.kindAr}: ${list.length} بانتظار اعتمادك`), meta: one ? from : L('Several departments', 'عدة وحدات'), go: list.length === 1 ? first.go : '/approvals-inbox', decide: true };
  });
  const tasks = own.late + own.due;
  const mine: MorningNeed[] = tasks ? [{
    title: L(own.late && own.due ? `Your tasks: ${own.late} late, ${own.due} due today` : own.late ? `Your tasks: ${own.late} late` : `Your tasks: ${own.due} due today`, `مهامك: ${[own.late && `متأخرة ${own.late}`, own.due && `مطلوبة اليوم ${own.due}`].filter(Boolean).join('، ')}`),
    meta: L('My Tasks', 'مهامي'), go: '/my-work', decide: false,
  }] : [];
  return [...urgent, ...waits, ...mine];
}

function figuresOf(src: CentreSource, today: string): MorningFigure[] {
  const { destination: d } = src, before = shift(today, -1), week = shift(before, -7);
  const came = (date: string) => (d.counts.some(c => c.date === date) ? d.sites.reduce((sum, site) => sum + visitorsOn(d.counts, site.id, date).today, 0) : null);
  const list: MorningFigure[] = [];

  const visitors = came(before), last = came(week);
  if (visitors !== null) {
    const change = last ? Math.round(((visitors - last) / last) * 100) : null, w = weekday(before);
    list.push({ key: 'visitors', value: same(visitors.toLocaleString('en-US')), label: L('Visitors', 'الزوار'), tone: change === null || !change ? '' : change > 0 ? 'grn' : 'amb',
      note: change === null ? L('Counted at the gates', 'حسب عد البوابات') : !change ? L(`Same as last ${DAY_EN[w]}`, `مثل ${DAY_AR[w]} الماضي`) : L(`${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last ${DAY_EN[w]}`, `${change > 0 ? 'أكثر' : 'أقل'} بنسبة ${Math.abs(change)}% من ${DAY_AR[w]} الماضي`) });
  }

  const incidents = [
    ...d.incidents.map(i => ({ at: dubaiDate(i.dateTime), open: incidentOpen(i), high: /high|critical/i.test(str(i.severity)), where: str(i.destName) || str(d.sites.find(site => site.id === i.destId)?.name) })),
    ...src.fieldIncidents.map(i => ({ at: dubaiDate(i.at || i.date || i.createdAt), open: i.status !== 'Closed', high: /serious|major|high|critical/i.test(str(i.severity)), where: str(i.kind || i.what).slice(0, 40) })),
  ];
  if (d.sites.length || src.missions.length || incidents.length) {
    const all = incidents.filter(i => i.at === before), high = all.filter(i => i.high), shown = high.length ? high : all, open = shown.filter(i => i.open).length;
    const state = open ? L(shown.length === 1 ? 'still open' : `${open} still open`, shown.length === 1 ? 'ما زال مفتوحًا' : `ما زال مفتوحًا: ${open}`) : L(shown.length === 1 ? 'closed' : 'all closed', shown.length === 1 ? 'أُغلق' : 'أُغلقت كلها');
    const where = shown.length === 1 && shown[0].where;
    list.push({ key: 'incidents', value: same(String(shown.length)), label: high.length ? L(more(high.length, 'Serious incident', 'Serious incidents'), 'حوادث خطيرة') : L(more(all.length, 'Incident', 'Incidents'), 'حوادث'), tone: high.length ? 'red' : open ? 'amb' : '',
      note: !all.length ? L('Nothing was reported', 'لم يُسجل شيء') : where ? L(`${where}, ${state.en}`, `${inLine(where)}، ${state.ar}`) : L(state.en.charAt(0).toUpperCase() + state.en.slice(1), state.ar) });
  }

  // A team that came back yesterday, or that should have and is still out.
  const back = src.teams.filter(t => t.status === 'Back safe' && dubaiDate(t.backAt) === before).length;
  const out = src.teams.filter(t => t.status === 'Out' && dubaiDate(t.startedAt) <= before && !!dubaiDate(t.startedAt)).length;
  const late = src.fieldIncidents.filter(i => i.kind === 'Overdue team' && dubaiDate(i.at || i.date || i.createdAt) === before).length;
  if (back + out) list.push({ key: 'teams', value: L(`${back} of ${back + out}`, `${back} من ${back + out}`), label: L('Teams back safely', 'فرق عادت بسلام'), tone: late ? 'amb' : '',
    note: late ? L(`${late} ${more(late, 'was', 'were')} late to check in`, `تأخر تسجيل ${late}`) : out ? L(`${out} still out`, `ما زال في الميدان ${out}`) : L('No team was late', 'لم يتأخر أي فريق') });

  const moves = src.cash.now === null ? [] : src.rows.moves.filter(m => m.date === before);
  if (moves.length) {
    const [into, spent] = [moves.reduce((sum, m) => sum + m.in, 0), moves.reduce((sum, m) => sum + m.out, 0)];
    list.push({ key: 'money', value: L(`AED ${money(into)}`, `${apart(money(into))} درهم`), label: L('Money in', 'أموال داخلة'), tone: '', note: spent ? L(`AED ${money(spent)} went out`, `خرج ${apart(money(spent))} درهم`) : L('Nothing went out', 'لم يخرج شيء') });
  }
  return list;
}

/** `workday` is the last working day before today: a silent weekend is no news. */
export function morningOf(src: CentreSource, centre: CentreData, own: OwnWork, workday: string): Morning {
  const { today, destination: d } = src, before = shift(today, -1);
  const name = (id: string) => L(...(SHORT_NAMES[id] || [id, id]));
  const needs = needsOf(centre, own), figures = figuresOf(src, today);
  const week = Array.from({ length: 7 }, (_, i) => shift(today, i - 7)).map(date => ({
    label: L(DAY_EN[weekday(date)].slice(0, 3), DAY_AR[weekday(date)].replace(/^ال/, '')),
    value: d.counts.some(c => c.date === date) ? d.sites.reduce((sum, site) => sum + visitorsOn(d.counts, site.id, date).today, 0) : null,
  }));

  const loud = centre.depts.filter(x => x.state === 'act' || x.state === 'watch'), others = centre.depts.filter(x => !loud.includes(x));
  const entered = (x: CentreData['depts'][number]) => !!x.lastAt && dubaiDate(x.lastAt) >= workday;
  const quiet = others.filter(x => x.state === 'quiet' || !entered(x));

  const plan: MorningPlan[] = [
    ...src.meetings.list.filter(m => m.date === today).map(m => ({ time: m.start, title: same(m.title), meta: L([m.mine ? 'Your meeting' : 'Meeting', m.place].filter(Boolean).join(', '), [m.mine ? 'اجتماعك' : 'اجتماع', m.place && inLine(m.place)].filter(Boolean).join('، ')) })),
    ...src.events.filter(e => day(e.startDate) === today).map(e => ({ time: /^\d{2}:\d{2}/.test(str(e.startTime)) ? str(e.startTime).slice(0, 5) : '', title: L(`${str(e.title)} starts`, `${inLine(str(e.title))}: البداية`), meta: name('events') })),
    ...src.teams.filter(t => t.status === 'Out' && Number.isFinite(nextDue(t)) && nextDue(t) >= src.now && new Date(nextDue(t) + 4 * 36e5).toISOString().slice(0, 10) === today)
      .map(t => ({ time: clock(nextDue(t)), title: L(`${str(t.missionName || t.name)}: next check-in`, `${inLine(str(t.missionName || t.name))}: التسجيل التالي`), meta: name('exploration') })),
    ...Object.entries(src.depts).flatMap(([id, data]) => (data?.deadlines || []).filter(x => x.date === today && x.source.en !== 'Meeting' && !ROUTINE.test(x.source.en) && !(id === 'events' && src.events.some(e => str(e.title) === x.title && day(e.startDate) === today)))
      .map(x => ({ time: '', title: x.source.en === 'Leave starts' || !x.title ? x.source : same(x.title), meta: x.source.en === 'Leave starts' || !x.title ? name(id) : L(`${name(id).en}, ${x.source.en.charAt(0).toLowerCase()}${x.source.en.slice(1)}`, `${name(id).ar}، ${inLine(x.source.ar)}`) }))),
  ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));

  // Only what the records say; nothing is called busy or calm.
  const visitors = figures.find(x => x.key === 'visitors'), open = src.destination.incidents.filter(i => incidentOpen(i) && /high|critical/i.test(str(i.severity))).length;
  const parts: Words[] = [
    ...(visitors ? [L(`${visitors.value.en} ${visitors.value.en === '1' ? 'visitor' : 'visitors'} came yesterday.`, `زوار أمس: ${visitors.value.ar}.`)] : d.sites.length ? [L('The visitors of yesterday were not entered.', 'لم يُدخل عدد زوار أمس.')] : []),
    ...(open ? [L(`${open} serious ${more(open, 'incident is', 'incidents are')} open.`, `حوادث خطيرة مفتوحة: ${open}.`)] : []),
    needs.length ? L(`${needs.length} ${more(needs.length, 'matter needs', 'matters need')} you today.`, `أمور تحتاج إليك اليوم: ${needs.length}.`) : L('Nothing waits for you this morning.', 'لا شيء بانتظارك هذا الصباح.'),
  ];
  const year = today.slice(0, 4);
  return {
    today, needs, figures, plan,
    date: L(`${DAY_EN[weekday(today)]} ${dayWords(today).en} ${year}`, `${DAY_AR[weekday(today)]} ${dayWords(today).ar} ${year}`),
    summary: L(parts.map(x => x.en).join(' '), parts.map(x => x.ar).join(' ')),
    visitors: week.some(x => x.value !== null) ? week : null,
    depts: loud.map(x => ({ name: name(x.id), line: x.line, state: x.state as 'act' | 'watch' })),
    calm: others.filter(x => !quiet.includes(x)).map(x => name(x.id)),
    silent: { label: workday === before || !isDate(workday) ? L('No entry yesterday', 'دون إدخال أمس') : L(`No entry since ${dayWords(workday).en}`, `دون إدخال منذ ${dayWords(workday).ar}`), names: quiet.map(x => name(x.id)) },
  };
}

/** The line in the bell. */
export function morningAlert(m: Morning): Words {
  const incidents = m.figures.find(x => x.key === 'incidents' && x.value.en !== '0');
  return L([m.summary.en, incidents && `Yesterday: ${incidents.value.en} ${incidents.label.en.toLowerCase()}.`].filter(Boolean).join(' '), [m.summary.ar, incidents && `أمس، ${incidents.label.ar}: ${incidents.value.ar}.`].filter(Boolean).join(' '));
}
