import { planWordAr } from '@/i18n/it-plan-ar';
import { KINDS, markOf, markText, periodFor, planScore, type Case, type Rec } from '@/lib/it-plan-rules';
import { periodName, typeOf } from '@/lib/it-plan-report';
import type { KeptRecord, KeptRow } from '@/lib/it-plan-server';
import { dayOf, hasSwot, swotWords, type Sla } from '@/lib/it-plan-report-sla';
import { bar, bullet, chip, frame, gap, grid, heading, PAGE_WIDTH, para, table, title, together, WordFile, type Cell, type CellIn } from '@/lib/word-file';

/*
 * The operational plan report as an Arabic Word file in the look of the ERP:
 * KPI cards and results first, then the SLA and the SWOT, then one card for each
 * operation with its evidence in that kind of work's own table.
 */

export interface Budget { allocated: number; used: number; pending: number }
export interface ReportFile { id: string; proofId: string; name: string; size: number; by: string; at: string; mail?: { subject: string; from: string; date: string } }
export interface Picture { fileId: string; page: number; width: number; height: number; bytes: Uint8Array }
export interface ReportInput {
  ref: string; period: string; version: number; status: string; words: Rec; rows: KeptRow[]; budget: Budget | null;
  /** Monthly reports the longer report takes its figures from. */ sources: string[];
  /** Finished work, and how much of it has proof. */ proof?: { done: number; proven: number };
  sla?: Sla;
  files: ReportFile[]; pictures: Picture[]; logos: { state: Uint8Array; centre: Uint8Array };
  /** The pictures of public/brand/report, by name. */ icons: Record<string, Uint8Array>; fonts?: { regular: Uint8Array; bold: Uint8Array };
  preparedName: string; sentAt: string; approverName: string; decidedAt: string;
}

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const say = (value: unknown) => { const word = text(value); return planWordAr(word, true) ?? word; };
/* The design tokens: colour, then the light tint behind it. */
const [OK, BAD, OCEAN, SUN, MUTE] = ['4B471A', '8E2A22', '005172', 'A85622', '5D5C56'];
type Tone = 'ocean' | 'sun' | 'moss' | 'crit' | 'mute';
const TONES: Record<Tone, [string, string]> = { ocean: [OCEAN, 'E6EFF3'], sun: [SUN, 'F6E9E0'], moss: [OK, 'EDEDE2'], crit: [BAD, 'F5E4E2'], mute: [MUTE, 'F1F0EB'] };
const label = (value: string, tone: Tone, look = {}): Cell => ({ inner: chip(value, ...TONES[tone], look) });
const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
export const dateAr = (value: unknown) => { const [, y, m, d, time] = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d:\d\d))?/.exec(text(value)) || []; return y ? `${d}/${m}/${y}${time ? ` ${time}` : ''}` : text(value); };
/** A stored moment (UTC) as a day in Dubai. */
const stampAr = (value: string) => value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai' }) : '';
const mid = (value: unknown, more: Cell = {}): Cell => ({ text: value, center: true, ...more });

const isCount = (row: KeptRow) => KINDS[row.kpi.kind]?.mode === 'count';
const isHours = (row: KeptRow) => KINDS[row.kpi.kind]?.mode === 'hours';
const nameOf = (row: KeptRow) => row.kpi.nameAr || row.kpi.name;
const kpiOf = (row: KeptRow) => row.kpi.kpiAr || row.kpi.kpi;
const processOf = (row: KeptRow) => row.kpi.processAr || row.kpi.process;
const targetOf = (row: KeptRow) => isCount(row) ? String(row.kpi.target) : pct(row.kpi.target);
const actualOf = (row: KeptRow) => row.result.actual === null ? '—' : isCount(row) ? String(row.result.actual) : pct(row.result.actual);
const round = (n: number) => String(Math.round(n * 100) / 100);
const countedOf = (row: KeptRow) => row.result.actual === null || isCount(row) ? '' : `${round(row.result.part)} من ${round(row.result.whole)}${isHours(row) ? ' ساعة' : ''}`;
const measured = (row: KeptRow) => ['On target', 'Below target'].includes(row.result.status);
const STATUS: Record<string, string> = { 'On target': 'محقق', 'Below target': 'دون المستهدف', Missing: 'لم يكتمل الإدخال', Open: 'لم يكتمل الإدخال', 'Nothing due': 'لا يوجد مستحق', 'Not due': 'غير مستحق' };
const toneOf = (row: KeptRow): Tone => row.result.status === 'On target' ? 'moss' : row.result.status === 'Below target' ? 'crit' : 'mute';
const statusCell = (row: KeptRow) => label(STATUS[row.result.status], toneOf(row));
function gapOf(row: KeptRow) {
  if (row.result.actual === null) return '—';
  const gap = isCount(row) ? row.result.actual - row.kpi.target : Math.round((row.result.actual - row.kpi.target) * 10000) / 100;
  return `${gap > 0 ? '+' : gap < 0 ? '\u2212' : ''}${Math.abs(gap)}`;
}

/** Hours as the Arabic count words need them. */
function hoursAr(n: number): string {
  if (n < 1) return `${Math.round(n * 60)} دقيقة`;
  return n === 1 ? 'ساعة' : n === 2 ? 'ساعتان' : `${round(n)} ${n >= 3 && n <= 10 ? 'ساعات' : 'ساعة'}`;
}
const icon = (word: WordFile, input: ReportInput, name: string, size: number) => input.icons[name] ? word.picture(input.icons[name], 'png', { width: 144, height: 144 }, { width: size, height: size }, '', { center: true, after: 0 }) : gap(0);

/** The KPI cards of the ERP: an icon, a name, a value and a note, three in a row. */
type KpiCard = [icon: string, tone: Tone, name: string, value: string, note: string];
function kpiCards(word: WordFile, input: ReportInput, list: KpiCard[]): string {
  const [space, width] = [160, Math.floor((PAGE_WIDTH - 320) / 3)];
  const one = ([picture, tone, name, value, note]: KpiCard): Cell => ({ pad: [130, 60, 130, 60], border: frame(TONES[tone][0]), inner: grid([[{ inner: icon(word, input, `${picture}-${tone}`, 40) },
    { inner: para(name, { size: 10, color: MUTE, after: 0, line: 270 }) + para(value, { size: 18, bold: true, after: 0, line: 280 }) + para(note, { size: 9, color: MUTE, after: 0, line: 260 }) }]], [760, width - 960], width - 200, { pad: [0, 60, 0, 60] }) });
  const empty: Cell = { inner: gap(0) };
  return Array.from({ length: Math.ceil(list.length / 3) }, (_, i) => list.slice(i * 3, i * 3 + 3)).map(three => grid([[0, 1, 2].flatMap(at => [...(at ? [empty] : []), three[at] ? one(three[at]) : empty])], [width, space, width, space, width], PAGE_WIDTH, { pad: [0, 0, 0, 0] }) + gap(100)).join('');
}

/* ── The work log of each kind of work ─────────────────────────────────── */

type Column = [head: string, width: number, value: (item: Case, d: Rec, record?: KeptRecord) => unknown];
const REF: Column = ['الرقم', 12, item => item.ref];
const STATE: Column = ['النتيجة', 13, item => say(item.state)];
const PROOF: Column = ['الدليل', 13, item => say(item.proof) || 'بلا دليل'];
const BY: Column = ['سجّله', 13, (_item, _d, record) => record?.by];
const WHAT = (head: string, width = 24): Column => [head, width, (item, d) => text(d.what) || item.title];
const F = (head: string, name: string, width = 13): Column => [head, width, (_item, d) => say(d[name])];
const DATE = (head: string, name: string, width = 15): Column => [head, width, (item, d) => dateAr(d[name] || (name === 'date' && item.title) || (name === 'due' && item.due) || (name === 'done' && item.done) || '')];
const REGISTER: Column[] = [REF, ['العمل', 30, item => item.title], ['تاريخ الاستلام', 13, item => dateAr(item.from)], ['الاستحقاق', 13, item => dateAr(item.due)], ['الإنجاز', 13, item => dateAr(item.done)], STATE];
const outage = (what: string, head: string, name: string): Column[] => [REF, [what, 20, (item, d) => text(d.what) || say(item.title)], DATE('بداية التوقف', 'from', 15), DATE('عودة الخدمة', 'to', 15), F('السبب', 'cause', 18), F(head, name, 14), STATE, PROOF];
const checked = (d: Rec) => { const marks = Object.values((d.checks || {}) as Rec).filter(mark => mark && mark !== 'Not used'); return marks.length ? `${marks.filter(mark => mark === 'OK').length} من ${marks.length} سليم` : ''; };
const LOG: Record<string, Column[]> = {
  tickets: REGISTER, requests: REGISTER, starters: REGISTER, folders: REGISTER, projects: REGISTER,
  incidents: [REF, ['تاريخ المراجعة', 13, (item, d) => dateAr(d.date || item.due)], F('التنبيهات', 'alerts', 10), ['ما الذي وُجد', 34, (item, d) => text(d.summary) || item.title], STATE, BY],
  licences: [REF, WHAT('الترخيص أو الاشتراك'), F('المورد', 'supplier', 15), DATE('تاريخ الانتهاء', 'due'), DATE('تاريخ التجديد', 'done'), DATE('الانتهاء الجديد', 'until'), STATE, PROOF],
  daily: [REF, DATE('اليوم', 'date'), F('الوقت', 'time', 9), ['البنود', 17, (_item, d) => checked(d)], ['الملاحظات', 27, (_item, d) => text(d.found) || (d.checks ? 'لا توجد' : '')], BY, STATE],
  network: outage('الموقع المتأثر', 'رقم بلاغ المزود', 'provider'), servers: outage('الخادم', 'مخطط له', 'planned'), website: outage('الصفحة أو الخدمة', 'تحديث الموقع', 'update'), field: outage('النظام', 'أكد العودة', 'confirmed'),
  maintenance: [REF, WHAT('مهمة الصيانة', 20), F('الموقع أو الجهاز', 'where', 15), DATE('الموعد المخطط', 'due'), DATE('تاريخ التنفيذ', 'done'), F('ما وُجد وما أُصلح', 'found', 20), STATE, PROOF],
  backup: [REF, F('النظام', 'system', 20), DATE('اليوم', 'date'), ['من – إلى', 15, (_item, d) => [d.start, d.end].map(text).filter(Boolean).join(' – ')], STATE, F('عند الفشل: السبب وما تم', 'found', 20), PROOF],
  verify: [REF, ['النظام واليوم', 27, item => item.title.replace(/\d{4}-\d\d-\d\d/, day => dateAr(day))], ['تاريخ الفحص', 13, item => dateAr(item.done)], ['طريقة الفحص', 23, (item, d) => item.done ? say(d.how) : ''], STATE, ['فحصه', 18, item => item.proof || '—']],
  restore: [REF, WHAT('الملف أو البيانات'), F('طلبه', 'person', 15), DATE('تاريخ الطلب', 'asked'), DATE('تاريخ الاسترجاع', 'done'), F('أكد الاكتمال', 'confirmed', 11), STATE, PROOF],
  count: [REF, WHAT('الموقع المجرود'), DATE('تاريخ الجرد', 'date'), F('الأصول', 'all', 10), F('المطابقة', 'good', 10), F('غير المطابقة وما تم', 'found', 24), PROOF],
  purchases: [REF, WHAT('الصنف'), F('رقم الطلب', 'order', 14), DATE('تاريخ الإحالة', 'asked'), DATE('موعد الرد', 'due'), DATE('تاريخ الإنجاز', 'done'), STATE, PROOF],
  survey: [REF, WHAT('الاستبيان'), DATE('تاريخ الإغلاق', 'date'), F('الإجابات', 'answers', 11), F('أعلى درجة', 'top', 11), F('مجموع الدرجات', 'good', 13), PROOF],
  solutions: [REF, WHAT('الحل', 20), DATE('تاريخ الاختبار', 'date'), F('الحالات', 'all', 9), F('الناجحة', 'good', 9), F('القرار', 'decision', 12), F('صاحب القرار', 'person', 15), PROOF],
  adoption: [REF, WHAT('الخدمة'), DATE('التاريخ', 'date'), F('المستهدفون', 'all', 12), F('المستخدمون', 'good', 12), PROOF],
  coordination: [REF, F('الجهة أو المورد', 'party', 16), WHAT('الموضوع', 19), F('رقم الخطاب أو البلاغ', 'order', 13), DATE('موعد المتابعة', 'due'), DATE('تاريخ المتابعة', 'done'), F('الرد', 'found', 19), STATE, PROOF],
  needs: [REF, WHAT('الوحدة'), DATE('تاريخ الطلب', 'asked'), DATE('تاريخ الاستلام', 'done'), F('العدد', 'all', 8), F('أهم الاحتياجات', 'found', 26), PROOF],
  general: [REF, WHAT('العمل'), DATE('الاستحقاق', 'due'), DATE('الإنجاز', 'done'), F('التفاصيل', 'found', 24), STATE, PROOF],
};

const PROOFS = 'الأدلة المرفقة';
const kindOfFile = (name: string) => ({ pdf: 'PDF', eml: 'بريد إلكتروني', msg: 'بريد إلكتروني', jpg: 'صورة', jpeg: 'صورة', png: 'صورة' } as Record<string, string>)[name.split('.').pop()?.toLowerCase() || ''] || 'ملف';
/** E11-001 to E11-030 for a proof that covers many entries. */
export const refRange = (refs: string[]) => refs.length > 2 ? `${refs[0]} – ${refs.at(-1)}` : refs.join('، ');
const MAX_PAGES = 12;

/** The service level behind an operation, where one is agreed. */
function serviceLevel(row: KeptRow, sla?: Sla): string {
  if (isHours(row)) return `مستوى الخدمة: توافر ${targetOf(row)} من ساعات الفترة`;
  if (!['tickets', 'requests'].includes(row.kpi.kind) || !sla?.policies.length) return '';
  return `مستوى الخدمة: زمن الحل ${sla.policies.map(policy => `${say(policy.priority)} ${hoursAr(policy.resolution)}`).join('، ')}`;
}

function evidence(word: WordFile, row: KeptRow, input: ReportInput): string[] {
  const { kpi, result } = row;
  const kind = KINDS[kpi.kind];
  const records = new Map(row.records.map(record => [record.id, record]));
  const columns = LOG[kpi.kind] || LOG.general;
  const log = kpi.kind === 'licences' && !row.records.length ? REGISTER : columns;
  const tone = toneOf(row);
  const line = frame();
  const sides = { left: line!.left, right: line!.right };
  const small = (value: string, color = MUTE, bold = false) => value ? para(value, { size: 9.5, color, bold, after: 0, line: 270 }) : '';
  const stat = (name: string, value: string, color?: string): Cell => ({ pad: [120, 60, 120, 60], border: { ...sides, bottom: line!.bottom }, inner: para(name, { size: 9, color: MUTE, center: true, after: 0, line: 260 }) + para(value, { size: 13, bold: true, center: true, after: 0, line: 270, color }) });
  const proofs = result.cases.filter(item => item.proof).length;
  const level = serviceLevel(row, input.sla);
  const why = result.status === 'Below target' ? result.reason : undefined;
  const whole = PAGE_WIDTH;
  // The card of the operation.
  // One row that cannot split, so the card always stays on one page.
  const out = [gap(200), together(grid([[{ border: { ...line, top: [18, TONES[tone][0]] }, inner:
    grid([[{ fill: TONES.ocean[1], pad: [110, 120, 110, 120], inner: grid([[
      { inner: icon(word, input, kpi.kind, 40) }, { inner: heading(`${kpi.no}. ${nameOf(row)}`, 2) + small(processOf(row)) }, label(STATUS[result.status], tone, { size: 10 }),
    ]], [760, 6300, 2250], whole - 260, { pad: [0, 60, 0, 60] }) }]], [1], whole, { pad: [0, 0, 0, 0] }) + gap(0)
    + grid([[stat('الدرجة من 100', markText(markOf(row)), TONES[tone][0]), stat('الفعلي', actualOf(row)), stat('المستهدف', targetOf(row)), stat(isHours(row) ? 'الساعات' : 'المنجز', countedOf(row).replace(' ساعة', '') || '—'), stat('المثبت بدليل', result.cases.length ? `${proofs} من ${result.cases.length}` : '—')]], [1, 1, 1, 1, 1], whole, { pad: [0, 0, 0, 0] }) + gap(0)
    + grid([[{ pad: [150, 200, 150, 200], inner: (result.actual === null || isCount(row) ? '' : bar(result.actual, whole - 420, TONES[tone][0]) + gap(60))
      + small(level, SUN, true) + small(`المؤشر: ${kpiOf(row)}`) + small(`ما يُحتسب: ${say(kind.counts)}`) + small(`المصدر: ${kind.register ? say(kind.register) : 'إدخال بدليل'}، الدليل المطلوب: ${say(kind.proof)}`)
      + (why ? small(`السبب: ${text(why.reason)}. الإجراء: ${text(why.action)}، ${text(why.who)}، ${dateAr(why.due)}`, BAD) : '') + result.notes.map(note => small(say(note))).join('') }]], [1], whole, { pad: [0, 0, 0, 0] }) }]], [1], whole, { pad: [0, 0, 0, 0] }) + gap(100))];
  if (!result.cases.length) return out;
  const state = (item: Case) => { const value = say(item.state); return label(value, item.ok ? 'moss' : 'crit', { size: 8 }); };
  out.push(table(log.map(([head]) => head), result.cases.map(item => { const record = records.get(item.recordId || ''); return log.map(([head, , value], at): CellIn => head === 'النتيجة' ? state(item) : ({ text: value(item, record?.data || {}, record) || '—', center: at !== 1 })); }), log.map(([, width]) => width), { size: log.length > 7 ? 8 : 9 }));

  const refs = Map.groupBy(row.records, record => record.proofId);
  const files = input.files.filter(file => refs.has(file.proofId));
  const written = row.records.filter(record => text(record.data.proofRef));
  if (!files.length && !written.length) return out;
  const covers = (file: ReportFile) => refRange(refs.get(file.proofId)!.map(record => record.ref));
  out.push(para(PROOFS, { bold: true, color: OCEAN, keepNext: true, after: 80 }));
  out.push(table(['العمل', 'الدليل', 'النوع', 'التفاصيل', 'أُضيف'], [
    ...files.map((file): CellIn[] => [mid(covers(file)), file.name, mid(kindOfFile(file.name)), file.mail ? [file.mail.subject, file.mail.from, file.mail.date].filter(Boolean).join('، ') : `${Math.max(1, Math.round(file.size / 1024))} KB`, mid(stampAr(file.at))]),
    ...written.map((record): CellIn[] => [mid(record.ref), text(record.data.proofRef), mid('مرجع'), 'مرجع مكتوب', mid(stampAr(record.at))]),
  ], [17, 26, 12, 32, 13], { size: 9 }));

  const pages = files.flatMap(file => input.pictures.filter(picture => picture.fileId === file.id).map(picture => ({ file, picture })));
  const shown = pages.slice(0, MAX_PAGES);
  const cell = ({ file, picture }: typeof shown[number], single: boolean): Cell => ({
    border: frame(),
    inner: word.picture(picture.bytes, 'jpeg', picture, single ? { width: 440, height: 560 } : { width: 285, height: 390 }, `${PROOFS}: ${file.name}`, { center: true, keepNext: true })
      + para(`${covers(file)}، ${file.name}${pages.filter(page => page.file === file).length > 1 ? `، صفحة ${picture.page}` : ''}`, { size: 9, center: true, after: 0 }),
  });
  if (shown.length === 1) out.push(grid([[cell(shown[0], true)]], [1]), gap(100));
  else if (shown.length) out.push(grid(Array.from({ length: Math.ceil(shown.length / 2) }, (_, i) => [cell(shown[i * 2], false), shown[i * 2 + 1] ? cell(shown[i * 2 + 1], false) : '']), [1, 1]), gap(100));
  if (pages.length > shown.length) out.push(para(`عدد الصفحات الأخرى في ملف الأدلة: ${pages.length - shown.length}`, { size: 10 }));
  return out;
}

/* ── The report ────────────────────────────────────────────────────────── */

const lines = (value: unknown) => text(value).split(/\n+/).map(line => line.replace(/^[\s•*-]+/, '').trim()).filter(Boolean);

/** Results by month, or by quarter in a report for the whole year. */
function trend(rows: KeptRow[], period: string): string {
  const keys = [...new Set(rows.flatMap(row => (row.parts || []).map(part => part.key)))].sort();
  const yearly = typeOf(period) === 'Annual';
  const groups = yearly ? [1, 2, 3, 4].map(n => ({ name: `الربع ${n}`, keys: keys.filter(key => Math.ceil(Number(key.slice(5)) / 3) === n) })) : keys.map(key => ({ name: periodName(key, true).replace(/\s*\d{4}$/, ''), keys: [key] }));
  const value = (row: KeptRow, wanted: string[]) => {
    const parts = (row.parts || []).filter(part => wanted.includes(part.key) && part.actual !== null);
    if (!parts.length) return '—';
    if (isCount(row)) return String(parts.reduce((sum, part) => sum + part.actual!, 0));
    return pct(parts.reduce((sum, part) => sum + part.part, 0) / parts.reduce((sum, part) => sum + part.whole, 0));
  };
  return table(['م', 'المؤشر', ...groups.map(group => group.name), 'الفترة'], rows.map(row => [mid(row.kpi.no), kpiOf(row), ...groups.map(group => mid(value(row, group.keys))), mid(actualOf(row), { bold: true })]), [6, 40, ...groups.map(() => groups.length > 4 ? 11 : 14), 14], { size: groups.length > 4 ? 8 : 9 });
}

export function buildReport(input: ReportInput): Uint8Array {
  const { period, rows, words, status } = input;
  const type = typeOf(period);
  const name = `التقرير ${({ Monthly: 'الشهري', Quarterly: 'ربع السنوي', 'Semi-annual': 'نصف السنوي', Annual: 'السنوي' })[type]} للخطة التشغيلية لتقنية المعلومات`;
  const when = periodName(period, true);
  const [first, last] = type === 'Annual' ? [`${period}-01`, `${period}-12`] : type === 'Monthly' ? [period, period] : (() => { const at = periodFor(`${period.slice(0, 4)}-${String(Number(period[6]) * (period[5] === 'Q' ? 3 : 6)).padStart(2, '0')}`, type); return [at.from.slice(0, 7), at.to.slice(0, 7)]; })();
  const [from, to] = [`${first}-01`, periodFor(last, 'Monthly').to];
  const mark = ['Draft', 'Returned'].includes(status) ? 'مسودة' : status === 'Waiting approval' ? 'بانتظار الاعتماد' : '';
  const word = new WordFile({ title: `${name}، ${when}`, top: `${name}، ${when}`, mark, foot: 'للاستخدام الداخلي، صفحة', fonts: input.fonts });

  const counted = rows.filter(measured);
  const below = counted.filter(row => row.result.status === 'Below target');
  const missing = rows.filter(row => ['Missing', 'Open'].includes(row.result.status));
  const due = rows.filter(row => row.result.status !== 'Not due' && row.result.status !== 'Nothing due');
  const quiet = rows.filter(row => ['Not due', 'Nothing due'].includes(row.result.status));
  const score = planScore(rows);
  const scoreText = score === null ? '—' : pct(score);
  const incidents = rows.filter(row => row.kpi.kind === 'incidents' && row.result.actual !== null);
  const critical = incidents.reduce((sum, row) => sum + row.result.actual!, 0);

  const proof = input.proof || { done: 0, proven: 0 };
  const sla = input.sla?.tickets || [];
  const inTime = sla.filter(ticket => ticket.ok).length;
  const slaCard: KpiCard = ['Timer', !sla.length ? 'sun' : inTime < sla.length ? 'crit' : 'moss', 'الالتزام بالحل (SLA)', sla.length ? pct(inTime / sla.length) : '—', sla.length ? `${inTime} من ${sla.length}` : 'لا توجد بلاغات مستحقة'];

  let number = 0;
  const section = (name: string, picture: string, { note = '', newPage = false } = {}) => gap(200) + (newPage ? para('', { size: 1, after: 0, line: 20, newPage: true }) : '')
    + together(grid([[{ inner: icon(word, input, picture, 34) }, { inner: heading(`${++number}. ${name}`) + (note ? para(note, { size: 9.5, color: MUTE, after: 0, line: 260 }) : '') }]], [720, PAGE_WIDTH - 720], PAGE_WIDTH, { pad: [40, 40, 40, 40] }) + gap(80));
  const sub = (name: string) => para(name, { size: 12, bold: true, color: OCEAN, before: 60, after: 80, keepNext: true });
  const none: Cell = { inner: gap(0) };
  const half = Math.floor((PAGE_WIDTH - 160) / 2);
  const pair = (a: Cell, b: Cell) => grid([[a, none, b]], [half, 160, half], PAGE_WIDTH, { pad: [0, 0, 0, 0] });
  const info = ([name, value]: [string, string]): Cell => ({ pad: [120, 150, 120, 150], border: frame(), inner: para(name, { size: 9, color: MUTE, after: 0, line: 260 }) + para(value || '—', { size: 11, bold: true, after: 0, line: 270 }) });
  const facts: [string, string][] = [
    ['رقم التقرير', input.ref], ['فترة القياس', `من ${dateAr(from)} إلى ${dateAr(to)}`], ['الإصدار', `${input.version}.0`], ['تصنيف الوثيقة', 'للاستخدام الداخلي'],
    ['إعداد', [input.preparedName, text(words.preparerTitle)].filter(Boolean).join('، ')], ['اعتماد', [input.approverName, text(words.approverTitle)].filter(Boolean).join('، ')],
    ['حالة التقرير', status === 'Approved' || status === 'Replaced' ? `معتمد في ${stampAr(input.decidedAt)}` : mark], ['سبب الإصدار الجديد', text(words.correction) || 'لا ينطبق، هذا الإصدار الأول'],
  ];
  const body: string[] = [
    grid([[{ inner: word.picture(input.logos.state, 'png', { width: 1920, height: 1080 }, { width: 210, height: 118 }, 'شعار حكومة الفجيرة', {}) }, { inner: word.picture(input.logos.centre, 'png', { width: 665, height: 208 }, { width: 200, height: 63 }, 'شعار مركز الفجيرة للمغامرات', { end: true }) }]], [1, 1]),
    gap(700),
    grid([[{ fill: OCEAN, pad: [620, 460, 560, 460], border: { bottom: [48, SUN] }, inner: para('مركز الفجيرة للمغامرات', { size: 14, bold: true, color: 'F0C9AE', after: 40 }) + para('قسم الخدمات المساندة، شعبة تقنية المعلومات والتحول الرقمي', { size: 11, color: 'FFFFFF', after: 320 })
      + title(name, { color: 'FFFFFF' }) + para(when, { size: 18, color: 'FFFFFF', after: 0 }) }]], [1]),
    gap(360),
    ...[0, 2, 4, 6].flatMap(at => [pair(info(facts[at]), info(facts[at + 1])), gap(90)]),

    section('الملخص التنفيذي', 'summary', { note: `أهم نتائج ${when}`, newPage: true }),
    para(`${score === null ? `لا توجد نتيجة محسوبة للخطة التشغيلية خلال ${when} لعدم اكتمال البيانات` : `نتيجة أداء الخطة التشغيلية خلال ${when}: ${scoreText}`}. عدد المؤشرات المستحقة ${due.length}، المحقق منها ${counted.length - below.length}، ودون المستهدف ${below.length}${missing.length ? `، ولم يكتمل إدخال ${missing.length}` : ''}.${incidents.length ? critical ? ` عدد الحوادث الأمنية الحرجة: ${critical}.` : ' ولم تُسجل أي حادثة أمنية حرجة.' : ''}`),
    ...lines(words.summary).map(line => para(line)),
    kpiCards(word, input, [
      ['Gauge', 'ocean', 'نتيجة الأداء', scoreText, `المؤشرات المقيسة: ${counted.length}`], ['CircleCheck', 'moss', 'مؤشرات محققة', `${counted.length - below.length} من ${due.length}`, 'ضمن المستهدف'],
      ['TriangleAlert', below.length ? 'crit' : 'moss', 'دون المستهدف', String(below.length), below.length ? 'مع السبب والإجراء' : 'لا يوجد'], slaCard,
      ['ShieldCheck', critical ? 'crit' : 'moss', 'حوادث أمنية حرجة', incidents.length ? String(critical) : '—', incidents.length ? 'من سجل التنبيهات' : 'لم يُضف السجل'], ['Paperclip', proof.proven < proof.done ? 'crit' : 'ocean', 'أعمال مثبتة بدليل', proof.done ? `${proof.proven} من ${proof.done}` : '—', 'العمل بلا دليل لا يُحتسب'],
    ]),
    para('لكل عملية درجة من 100 بحسب نسبة تحقق مستهدفها، والنتيجة هي متوسط درجات العمليات المقيسة خلال الفترة.', { size: 9.5, color: MUTE }),
    ...(type === 'Monthly' ? [] : [para(input.sources.length ? `مصدر الأرقام: التقارير الشهرية ${input.sources.join('، ')}${input.sources.length < Number({ Quarterly: 3, 'Semi-annual': 6, Annual: 12 }[type]) ? '، وسجلات النظام لبقية الأشهر' : ''}.` : 'مصدر الأرقام: سجلات النظام.', { size: 9.5, color: MUTE })]),
    sub('الأداء حسب العملية الرئيسية'),
    table(['م', 'العملية الرئيسية', 'المقيس', '', 'المتوسط', 'الحالة'], [...Map.groupBy(rows, processOf).entries()].map(([process, group], i) => {
      const got = planScore(group);
      const low = group.some(row => row.result.status === 'Below target');
      return [mid(i + 1), process, mid(`${group.filter(row => markOf(row) !== null).length} من ${group.length}`), { pad: [100, 60, 100, 60], inner: bar(got ?? 0, 2100, low ? SUN : OK) }, mid(got === null ? '—' : pct(got), { bold: true }),
        got === null ? label(group.some(row => ['Missing', 'Open'].includes(row.result.status)) ? 'لم يكتمل الإدخال' : 'غير مستحقة', 'mute') : low ? label('تتطلب متابعة', 'crit') : label('ضمن المستهدف', 'moss')];
    }), [5, 34, 9, 25, 11, 18]),

    section('نتائج مؤشرات الأداء', 'results', { note: 'الانحراف بالنقاط المئوية، وللمؤشرات العددية بالعدد', newPage: true }),
    table(['م', 'المؤشر', 'المستهدف', 'الفعلي', 'المحتسب', 'الانحراف', 'الدرجة من 100', 'الحالة'], due.map(row => [mid(row.kpi.no), kpiOf(row), mid(targetOf(row)), mid(actualOf(row), { bold: true }), mid(countedOf(row) || '—'), mid(gapOf(row)), mid(markText(markOf(row)), { bold: true }), statusCell(row)]), [4, 26, 12, 9, 12, 10, 9, 18]),
    ...(type === 'Monthly' ? [] : [section(type === 'Annual' ? 'النتائج حسب الربع' : 'النتائج حسب الشهر', 'trend'), trend(due, period)]),
  ];

  // Service level.
  const up = rows.filter(row => isHours(row) && row.result.actual !== null);
  const policies = input.sla?.policies || [];
  if (policies.length || up.length) {
    body.push(section('مستوى الخدمة (SLA)', 'sla', { note: `أزمنة الرد والحل من سياسات SLA المسجلة في النظام${policies.some(policy => policy.business) ? '، وتُحسب ضمن أوقات العمل' : ''}`, newPage: true }));
    const answered = sla.filter(ticket => ticket.response !== 'none');
    const quick = answered.filter(ticket => ticket.response === 'met').length;
    body.push(kpiCards(word, input, [['Headset', 'ocean', 'البلاغات والطلبات', String(sla.length), 'المستحقة خلال الفترة'], ['Zap', !answered.length ? 'ocean' : quick < answered.length ? 'crit' : 'moss', 'الالتزام بالرد (SLA)', answered.length ? pct(quick / answered.length) : '—', answered.length < sla.length ? `بلا وقت رد مسجل: ${sla.length - answered.length}` : answered.length ? `${quick} من ${answered.length}` : 'لا توجد بلاغات مستحقة'], slaCard]));
    if (policies.length) body.push(table(['الأولوية', 'زمن الرد', 'زمن الحل', 'العدد', 'رد في الموعد', 'حل في الموعد', 'الالتزام'], [...policies.map(policy => {
      const list = sla.filter(ticket => ticket.priority === policy.priority);
      const [fast, solved, known] = [list.filter(ticket => ticket.response === 'met').length, list.filter(ticket => ticket.ok).length, list.filter(ticket => ticket.response !== 'none').length];
      return [mid(say(policy.priority), { bold: true }), mid(hoursAr(policy.response)), mid(hoursAr(policy.resolution)), mid(list.length), mid(known ? `${fast} من ${known}` : '—'), mid(list.length ? solved : '—'), list.length ? label(pct(solved / list.length), solved < list.length ? 'crit' : 'moss') : mid('—')];
    })], [14, 15, 15, 11, 15, 15, 15]));
    if (up.length) body.push(sub('توافر الأنظمة'), table(['م', 'الخدمة', 'المستهدف', 'الفعلي', '', 'ساعات التوقف'], up.map(row => [mid(row.kpi.no), nameOf(row), mid(targetOf(row)), mid(actualOf(row), { bold: true }), { pad: [100, 60, 100, 60], inner: bar(row.result.actual!, 1900, TONES[toneOf(row)][0]) }, mid(round(row.result.whole - row.result.part))]), [5, 36, 12, 12, 21, 14]));
    const late = sla.filter(ticket => !ticket.ok);
    if (late.length) body.push(sub('أعمال خارج مستوى الخدمة'), table(['الرقم', 'العمل', 'الأولوية', 'الاستحقاق', 'الإنجاز', 'السبب', 'المعالجة'], late.map(ticket => [mid(ticket.ref), ticket.title, mid(say(ticket.priority) || '—'), mid(dateAr(ticket.due)), mid(dateAr(ticket.done) || 'ما زال مفتوحًا'), mid(ticket.cause || '—'), mid(ticket.fix || '—')]), [12, 18, 11, 13, 13, 17, 18], { size: 8.5 }));
  }

  // SWOT.
  if (hasSwot(type === 'Monthly', words)) {
    const swot = swotWords(words, rows);
    const top = (name: string, tone: Tone): Cell => ({ fill: TONES[tone][0], pad: [110, 160, 110, 160], inner: para(name, { size: 12.5, bold: true, color: 'FFFFFF', after: 0 }) });
    const under = (tone: Tone, list: string[]): Cell => ({ fill: TONES[tone][1], top: true, pad: [140, 160, 140, 160], inner: (list.length ? list : ['لم تُدخل بعد']).map(line => bullet(line, { size: 10, after: 70, line: 280 })).join('') });
    const four = (a: [string, Tone, string[]], b: [string, Tone, string[]]) => together(grid([[top(a[0], a[1]), none, top(b[0], b[1])], [under(a[1], a[2]), none, under(b[1], b[2])]], [half, 160, half], PAGE_WIDTH, { pad: [0, 0, 0, 0], heights: [0, -1400] }) + gap(140));
    body.push(section('التحليل الرباعي (SWOT)', 'swot', { note: 'نقاط القوة والضعف من نتائج المؤشرات، والفرص والتهديدات من تقييم الشعبة', newPage: true }),
      four(['نقاط القوة (S)', 'moss', swot.strengths], ['نقاط الضعف (W)', 'crit', swot.weaknesses]), four(['الفرص (O)', 'ocean', swot.opportunities], ['التهديدات (T)', 'sun', swot.threats]));
    if (swot.actions.length) body.push(sub('من التحليل إلى العمل'), table(['م', 'الإجراء', 'المسؤول', 'الموعد'], swot.actions.map((item, i) => [mid(i + 1), item.action, mid(item.who || '—'), mid(dateAr(dayOf(item.due)) || '—')]), [6, 56, 22, 16]));
  }
  if (below.length) body.push(section('المؤشرات دون المستهدف والإجراءات التصحيحية', 'below'), table(['م', 'المؤشر', 'السبب', 'الإجراء التصحيحي', 'المسؤول', 'الموعد'], below.map(row => { const why = row.result.reason || {}; return [mid(row.kpi.no), kpiOf(row), text(why.reason) || '—', text(why.action) || '—', text(why.who) || '—', mid(dateAr(why.due) || '—')]; }), [5, 22, 23, 24, 13, 13]));
  if (missing.length) body.push(section('مؤشرات لم يكتمل إدخال بياناتها', 'missing'), para('لا تدخل هذه المؤشرات في النتيجة.'), table(['م', 'المؤشر', 'الدليل المطلوب'], missing.map(row => [mid(row.kpi.no), kpiOf(row), say(KINDS[row.kpi.kind].proof)]), [6, 50, 44], { size: 9 }));
  for (const [key, name] of [['work', 'أبرز الأعمال المنجزة'], ['risks', 'المخاطر والدعم المطلوب']] as const) if (lines(words[key]).length) body.push(section(name, key), ...lines(words[key]).map(line => bullet(line)));
  const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} AED`;
  body.push(section('الموازنة', 'budget'), input.budget
    ? table(['المعتمد', 'المصروف', 'الملتزم به', 'المتبقي'], [[input.budget.allocated, input.budget.used, input.budget.pending, input.budget.allocated - input.budget.used - input.budget.pending].map(n => mid(money(n)))], [1, 1, 1, 1])
    : para(`لا توجد في النظام موازنة معتمدة لتقنية المعلومات لعام ${period.slice(0, 4)} حتى تاريخ إعداد التقرير.`));
  if (quiet.length) body.push(section('مؤشرات غير مستحقة القياس خلال الفترة', 'quiet'), table(['م', 'المؤشر', 'دورية القياس', 'السبب'], quiet.map(row => [mid(row.kpi.no), kpiOf(row), mid(say(row.kpi.frequency)), row.result.status === 'Nothing due' ? row.result.nothing || 'لا يوجد عمل مستحق' : `القياس القادم ${dateAr(row.result.period.to)}`]), [6, 48, 18, 28], { size: 9 }));
  const actions = below.filter(row => text(row.result.reason?.action)).map(row => `${text(row.result.reason!.action)} (${text(row.result.reason!.who)}، ${dateAr(row.result.reason!.due)})`);
  if (actions.length || lines(words.next).length) body.push(section('خطة الفترة القادمة', 'next'), ...[...actions, ...lines(words.next)].map(line => bullet(line)));
  const approved = !!input.decidedAt && !['Draft', 'Returned', 'Waiting approval'].includes(status);
  const step = (picture: string, tone: Tone, name: string, who: string, role: string, state: string): Cell => ({ pad: [140, 60, 140, 60], border: frame(TONES[tone][0]), inner: grid([[{ inner: icon(word, input, `${picture}-${tone}`, 40) }, { inner: para(name, { size: 9.5, color: MUTE, after: 0 }) + para(who || '—', { size: 13, bold: true, after: 0 }) + (role ? para(role, { size: 9.5, after: 0 }) : '') + para(state, { size: 9.5, color: MUTE, after: 0 }) }]], [760, half - 960], half - 200, { pad: [0, 60, 0, 60] }) });
  body.push(section('الاعتماد', 'approval'), together(pair(
    step('ClipboardCheck', 'ocean', 'إعداد التقرير وأدلته', input.preparedName, text(words.preparerTitle), input.sentAt ? `أُرسل للاعتماد في ${stampAr(input.sentAt)}` : 'مسودة'),
    step('CircleCheck', approved ? 'moss' : 'ocean', 'اعتماد التقرير وأدلته', input.approverName, text(words.approverTitle), approved ? `معتمد إلكترونيًا في ${stampAr(input.decidedAt)}` : 'بانتظار الاعتماد')) + gap(100)),
    para('يُعتمد التقرير مع أدلته إلكترونيًا في نظام ERP ولا يتطلب توقيعًا. بعد الاعتماد يُقفل، وأي تصحيح يصدر بإصدار جديد مع بقاء الإصدار السابق.', { size: 9.5, color: MUTE }));

  const proven = rows.filter(row => row.result.status !== 'Not due' && row.result.cases.length);
  body.push(para('', { size: 1, after: 0, line: 20, newPage: true }), grid([[{ fill: OCEAN, pad: [200, 260, 200, 260], border: { bottom: [24, SUN] }, inner: heading('الجزء الثاني: بطاقات العمليات وأدلتها', 1, { size: 17, color: 'FFFFFF', after: 40 }) + para('بطاقة لكل عملية: النتيجة ومستوى الخدمة وسجل العمل والدليل', { size: 10, color: 'FFFFFF', after: 0 }) }]], [1]), gap(120));
  if (type !== 'Monthly' && input.sources.length) body.push(para('أدلة المؤشرات الشهرية موجودة في التقارير الشهرية المذكورة في الملخص. يعرض هذا الجزء أدلة بقية المؤشرات والأشهر.'));
  body.push(para('الملفات الأصلية محفوظة في النظام، ويمكن تنزيلها كاملة مع هذا التقرير في ملف الأدلة، داخل مجلد لكل مؤشر.'));
  if (!proven.length) body.push(para('لا توجد أدلة أخرى لهذه الفترة.'));
  for (const row of proven) body.push(...evidence(word, row, input));
  return word.build(body);
}
