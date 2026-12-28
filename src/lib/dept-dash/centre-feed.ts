import { inLine } from './centre-graphs';
import { L, str, type L as Words, type Row } from './core';
import { DEPT_NAMES } from './names';

/*
 * What happened in the centre today, newest first. Pure. Two sources: records
 * that carry their own hour (visitors, incidents, teams), and the ERP's change
 * log. From the log only the page and the kind of change are said: its details
 * may name a person, a salary or a kind of leave, so they are never sent.
 */
export interface FeedLine { key: string; at: string; dept: string; title: Words; meta: Words; go: string }
export interface FeedSource { today: string; siteName: (id: unknown) => string; counts: Row[]; incidents: { id: string; dept: string; title: Words; from: string; closedAt: string; go: string }[]; teams: Row[]; log: Row[] }

const PREFIX: [RegExp, string][] = [[/^destination/, 'destination'], [/^exploration/, 'exploration'], [/^event/, 'events'], [/^marketing/, 'marketing'], [/^(finance|accounting|procurement)/, 'finance'], [/^(hr|payroll)/, 'hr'], [/^asset/, 'assets'], [/^training/, 'training'], [/^services/, 'services'], [/^project/, 'projects'], [/^it\b/, 'it'], [/^administration/, 'administration'], [/^strategy/, 'strategy']];
const VERBS: [RegExp, Words][] = [
  [/approv|sign$/, L('approved', 'اعتُمد')], [/reject|refus/, L('rejected', 'رُفض')], [/return|send-back|sent-back/, L('sent back', 'أُعيد')], [/submit|request|^ask/, L('sent for approval', 'أُرسل للاعتماد')],
  [/delete|remove|cancel|withdraw|archive|retire|revoke/, L('removed or cancelled', 'أُزيل أو أُلغي')], [/clos|complet|finish|resolv|done|^end$/, L('finished', 'اكتمل')], [/pay|lpo|invoice/, L('payment step saved', 'حُفظت خطوة دفع')],
  [/creat|add|new|hire|book|schedul|upload|attach|import|issue|publish/, L('added', 'أُضيف')],
];
const UPDATED = L('updated', 'حُدّث');
const NOUN_AR: Record<string, string> = { attendance: 'الحضور', leave: 'الإجازات', employee: 'الموظفون', entitlement: 'رصيد الإجازات', sites: 'المواقع', incidents: 'الحوادث', rangers: 'الحراس', missions: 'المهام', permits: 'التصاريح', budget: 'الميزانية', register: 'السجل', milestones: 'المراحل', costs: 'التكاليف', risks: 'المخاطر', tickets: 'التذاكر', sessions: 'الجلسات', certificates: 'الشهادات', campaigns: 'الحملات', requests: 'الطلبات', letters: 'الخطابات', meetings: 'الاجتماعات', maintenance: 'الصيانة' };
/** Work of the system or of an account, not of a department. */
const SKIP = /login|logout|\.sync$|export|download|^view|read$|settings|password|mfa/i;
/** Already said from the record itself. */
const SAID = /^(destination-sites:count|(destination|exploration)-incidents:(create|close)|exploration-tracking:.*)$/;
const GROUP = 30 * 60000;

const plain = (code: string) => code.replace(/[-_.]+/g, ' ').trim();
const big = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const time = (value: unknown) => { const at = Date.parse(str(value)); return Number.isFinite(at) ? new Date(at + 4 * 36e5).toISOString() : ''; };

function logLines(log: Row[]): FeedLine[] {
  const out: (FeedLine & { count: number; first: number })[] = [];
  for (const row of [...log].sort((a, b) => str(b.date).localeCompare(str(a.date)))) {
    const module = str(row.module).toLowerCase(), action = str(row.action).toLowerCase();
    const dept = PREFIX.find(([test]) => test.test(module))?.[1];
    if (!dept || SKIP.test(action) || SKIP.test(module) || SAID.test(`${module}:${action}`)) continue;
    const parts = action.split('.'), verb = parts.at(-1)!;
    // "hr.leave.update" names its subject in the action, "destination-sites" in the module.
    const noun = plain(parts.length > 2 ? parts[1] : parts.length === 2 && parts[0] !== dept ? parts[0] : module.replace(/^[a-z]+[-.]?/, ''));
    const said = VERBS.find(([test]) => test.test(verb))?.[1] || UPDATED, at = Date.parse(str(row.date)), key = `${dept}:${noun}:${said.en}`;
    // The same work done again within half an hour is one line.
    const before = out.find(x => x.key.startsWith(`${key}|`) && x.first - at < GROUP);
    if (before) { before.count++; before.first = at; continue; }
    const name = noun ? (/^kpis?$/.test(noun) ? 'KPIs' : big(noun)) : '';
    out.push({ key: `${key}|${str(row.id)}`, at: str(row.date), dept, count: 1, first: at, meta: DEPT_NAMES[dept].title, go: `/${dept}`,
      title: L(name ? `${name}: ${said.en}` : /^payment/.test(said.en) ? big(said.en) : `Record ${said.en}`, NOUN_AR[noun] ? `${NOUN_AR[noun]}: ${said.ar}` : /^payment/.test(said.en) ? said.ar : `السجلات: ${said.ar}`) });
  }
  return out.map(({ count, first: _first, ...x }) => (count > 1 ? { ...x, title: L(`${x.title.en}, ${count} times`, `${x.title.ar}، ${count} مرات`) } : x));
}

/** Counts of today; a count written now for another day is not something that happens now.
 * Several sites entered together are one line. */
function countLines(counts: Row[], today: string, siteName: FeedSource['siteName']): FeedLine[] {
  const groups: Row[][] = [];
  for (const c of counts.filter(x => x.at && x.date === today && Number(x.in) > 0).sort((a, b) => Date.parse(str(b.at)) - Date.parse(str(a.at)))) {
    const near = groups.at(-1);
    if (near && Date.parse(str(near[0].at)) - Date.parse(str(c.at)) < GROUP) near.push(c); else groups.push([c]);
  }
  return groups.map(list => {
    const sites = [...new Set(list.map(c => str(c.destId)))], came = list.reduce((sum, c) => sum + Number(c.in), 0);
    const where = sites.length === 1 ? L(siteName(sites[0]), siteName(sites[0])) : L(`${sites.length} sites`, `${sites.length} مواقع`);
    return { key: `count${str(list[0].id)}`, at: str(list[0].at), dept: 'destination', title: L(`${came} ${came === 1 ? 'visitor' : 'visitors'} came in, ${where.en}`, `دخل ${came} زائر، ${where.ar}`), meta: DEPT_NAMES.destination.title, go: '/destination/sites' };
  });
}

export function feedOf(src: FeedSource): FeedLine[] {
  const field = DEPT_NAMES.exploration.title;
  const lines: FeedLine[] = [
    ...countLines(src.counts, src.today, src.siteName),
    ...src.incidents.flatMap((i): FeedLine[] => [
      { key: `inc${i.id}`, at: i.from, dept: i.dept, title: L(`Incident: ${i.title.en}`, `حادث: ${i.title.ar}`), meta: DEPT_NAMES[i.dept].title, go: i.go },
      ...(/T/.test(i.closedAt) ? [{ key: `end${i.id}`, at: i.closedAt, dept: i.dept, title: L(`Incident closed: ${i.title.en}`, `أُغلق الحادث: ${i.title.ar}`), meta: DEPT_NAMES[i.dept].title, go: i.go }] : []),
    ]),
    ...src.teams.flatMap((t): FeedLine[] => {
      const name = str(t.missionName || t.name), line = (key: string, at: unknown, en: string, ar: string): FeedLine[] => (at ? [{ key: `${key}${str(t.id)}`, at: str(at), dept: 'exploration', title: L(`${name} ${en}`, `${inLine(name)}: ${ar}`), meta: field, go: '/exploration/tracking' }] : []);
      return [...line('out', t.startedAt, 'went out', 'خرج الفريق'), ...line('back', t.backAt, 'is back safe', 'عاد الفريق بسلام'), ...(t.lastAt && t.lastAt !== t.startedAt && t.lastAt !== t.backAt ? line('in', t.lastAt, 'checked in', 'سجّل الفريق وصوله') : [])];
    }),
    ...logLines(src.log),
  ];
  return lines.filter(x => time(x.at).slice(0, 10) === src.today).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40).map(x => ({ ...x, at: time(x.at).slice(11, 16) }));
}
