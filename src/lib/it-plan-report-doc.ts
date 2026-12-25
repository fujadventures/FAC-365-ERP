import { planWordAr } from '@/i18n/it-plan-ar';
import { KINDS, periodFor, planScore, type Case, type Rec } from '@/lib/it-plan-rules';
import { periodName, typeOf } from '@/lib/it-plan-report';
import type { KeptRecord, KeptRow } from '@/lib/it-plan-server';
import { bullet, heading, para, table, title, WordFile, type Cell, type CellIn } from '@/lib/word-file';

/* The operational plan report as an Arabic Word file: the results first, then the evidence of each KPI in that kind of work's own table. */

export interface Budget { allocated: number; used: number; pending: number }
export interface ReportFile { id: string; proofId: string; name: string; size: number; by: string; at: string; mail?: { subject: string; from: string; date: string } }
export interface Picture { fileId: string; page: number; width: number; height: number; bytes: Uint8Array }
export interface ReportInput {
  ref: string; period: string; version: number; status: string; words: Rec; rows: KeptRow[]; budget: Budget | null;
  /** Monthly reports the longer report takes its figures from. */ sources: string[];
  files: ReportFile[]; pictures: Picture[]; logos: { state: Uint8Array; centre: Uint8Array };
  preparedName: string; sentAt: string; approverName: string; decidedAt: string;
}

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const say = (value: unknown) => { const word = text(value); return planWordAr(word, true) ?? word; };
const [OK, BAD, SOFT, OCEAN, SUN] = ['4B471A', '8E2A22', 'EEF3F5', '005172', 'A85622'];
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
const statusCell = (row: KeptRow) => mid(STATUS[row.result.status], { bold: true, color: row.result.status === 'On target' ? OK : row.result.status === 'Below target' ? BAD : undefined });
function gapOf(row: KeptRow) {
  if (row.result.actual === null) return '—';
  const gap = isCount(row) ? row.result.actual - row.kpi.target : Math.round((row.result.actual - row.kpi.target) * 10000) / 100;
  return `${gap > 0 ? '+' : gap < 0 ? '\u2212' : ''}${Math.abs(gap)}`;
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

function evidence(word: WordFile, row: KeptRow, input: ReportInput): string[] {
  const { kpi, result } = row;
  const kind = KINDS[kpi.kind];
  const records = new Map(row.records.map(record => [record.id, record]));
  const columns = LOG[kpi.kind] || LOG.general;
  const log = kpi.kind === 'licences' && !row.records.length ? REGISTER : columns;
  const out = [
    heading(`${kpi.no}. ${nameOf(row)}`, 2),
    para(`${kpiOf(row)}: ${actualOf(row)}${countedOf(row) ? ` (${countedOf(row)})` : ''}، والمستهدف ${targetOf(row)}. ${STATUS[result.status]}.`, { bold: true, keepNext: true }),
    para(`ما يُحتسب: ${say(kind.counts)}`, { size: 10, after: 60, keepNext: true }),
    para(`المصدر: ${kind.register ? say(kind.register) : 'إدخال بدليل'}، الدليل المطلوب: ${say(kind.proof)}`, { size: 10, keepNext: true }),
    ...result.notes.map(note => para(say(note), { size: 10 })),
  ];
  if (!result.cases.length) return out;
  out.push(table(log.map(([head]) => head), result.cases.map(item => { const record = records.get(item.recordId || ''); return log.map(([, , value], at): CellIn => ({ text: value(item, record?.data || {}, record) || '—', center: at !== 1 })); }), log.map(([, width]) => width), { size: log.length > 7 ? 8 : 9 }));

  const refs = Map.groupBy(row.records, record => record.proofId);
  const files = input.files.filter(file => refs.has(file.proofId));
  const written = row.records.filter(record => text(record.data.proofRef));
  if (!files.length && !written.length) return out;
  const covers = (file: ReportFile) => refRange(refs.get(file.proofId)!.map(record => record.ref));
  out.push(para(PROOFS, { bold: true, color: OCEAN, keepNext: true, before: 80 }));
  out.push(table(['العمل', 'الدليل', 'النوع', 'التفاصيل', 'أُضيف'], [
    ...files.map((file): CellIn[] => [mid(covers(file)), file.name, mid(kindOfFile(file.name)), file.mail ? [file.mail.subject, file.mail.from, file.mail.date].filter(Boolean).join('، ') : `${Math.max(1, Math.round(file.size / 1024))} KB`, mid(stampAr(file.at))]),
    ...written.map((record): CellIn[] => [mid(record.ref), text(record.data.proofRef), mid('مرجع'), 'مرجع مكتوب', mid(stampAr(record.at))]),
  ], [17, 26, 12, 32, 13], { size: 9 }));

  const pages = files.flatMap(file => input.pictures.filter(picture => picture.fileId === file.id).map(picture => ({ file, picture })));
  const shown = pages.slice(0, MAX_PAGES);
  const cell = ({ file, picture }: typeof shown[number], single: boolean): Cell => ({
    inner: word.picture(picture.bytes, 'jpeg', picture, single ? { width: 440, height: 560 } : { width: 300, height: 410 }, `${PROOFS}: ${file.name}`, { center: true, keepNext: true })
      + para(`${covers(file)}، ${file.name}${pages.filter(page => page.file === file).length > 1 ? `، صفحة ${picture.page}` : ''}`, { size: 9, center: true, after: 0 }),
  });
  if (shown.length === 1) out.push(table(null, [[cell(shown[0], true)]], [1]));
  else if (shown.length) out.push(table(null, Array.from({ length: Math.ceil(shown.length / 2) }, (_, i) => [cell(shown[i * 2], false), shown[i * 2 + 1] ? cell(shown[i * 2 + 1], false) : '']), [1, 1]));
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
  const word = new WordFile({ title: `${name}، ${when}`, top: `${name}، ${when}`, mark, foot: 'للاستخدام الداخلي، صفحة' });

  const counted = rows.filter(measured);
  const below = counted.filter(row => row.result.status === 'Below target');
  const missing = rows.filter(row => ['Missing', 'Open'].includes(row.result.status));
  const due = rows.filter(row => row.result.status !== 'Not due' && row.result.status !== 'Nothing due');
  const quiet = rows.filter(row => ['Not due', 'Nothing due'].includes(row.result.status));
  const score = planScore(rows);
  const scoreText = score === null ? '—' : pct(score);
  const incidents = rows.filter(row => row.kpi.kind === 'incidents' && row.result.actual !== null);
  const critical = incidents.reduce((sum, row) => sum + row.result.actual!, 0);

  let number = 0;
  const section = (label: string, newPage = false) => heading(`${++number}. ${label}`, 1, newPage);
  const body: string[] = [
    table(null, [[{ inner: word.picture(input.logos.state, 'png', { width: 1920, height: 1080 }, { width: 210, height: 118 }, 'شعار حكومة الفجيرة', {}) }, { inner: word.picture(input.logos.centre, 'png', { width: 665, height: 208 }, { width: 200, height: 63 }, 'شعار مركز الفجيرة للمغامرات', { end: true }) }]], [1, 1], { plain: true }),
    para('مركز الفجيرة للمغامرات', { size: 14, bold: true, color: SUN, before: 1300, after: 60 }),
    para('قسم الخدمات المساندة، شعبة تقنية المعلومات والتحول الرقمي', { size: 12, after: 480 }),
    title(name), para(when, { size: 18, after: 480 }),
    table(null, ([
      ['رقم التقرير', input.ref], ['فترة القياس', `من ${dateAr(from)} إلى ${dateAr(to)}`], ['الإصدار', `${input.version}.0`], ['تصنيف الوثيقة', 'للاستخدام الداخلي'],
      ['إعداد', [input.preparedName, text(words.preparerTitle)].filter(Boolean).join('، ')], ['اعتماد', [input.approverName, text(words.approverTitle)].filter(Boolean).join('، ') || '—'],
      ['حالة التقرير', status === 'Approved' || status === 'Replaced' ? `معتمد في ${stampAr(input.decidedAt)}` : mark],
      ...(text(words.correction) ? [['سبب الإصدار الجديد', text(words.correction)]] : []),
    ] as [string, string][]).map(([label, value]) => [{ text: label, bold: true, fill: SOFT }, value]), [30, 70], { size: 11 }),

    section('الملخص التنفيذي', true),
    para(`${score === null ? `لا توجد نتيجة محسوبة للخطة التشغيلية خلال ${when} لعدم اكتمال البيانات` : `نتيجة أداء الخطة التشغيلية خلال ${when}: ${scoreText}`}. عدد المؤشرات المستحقة ${due.length}، المحقق منها ${counted.length - below.length}، ودون المستهدف ${below.length}${missing.length ? `، ولم يكتمل إدخال ${missing.length}` : ''}.${incidents.length ? critical ? ` عدد الحوادث الأمنية الحرجة: ${critical}.` : ' ولم تُسجل أي حادثة أمنية حرجة.' : ''}`),
    ...lines(words.summary).map(line => para(line)),
    table(null, [[[scoreText, 'نتيجة الأداء', OCEAN], [`${counted.length - below.length} من ${due.length}`, 'مؤشرات محققة', OK], [String(below.length), 'دون المستهدف', below.length ? BAD : OK], [incidents.length ? String(critical) : '—', 'حوادث حرجة', critical ? BAD : OK]].map(([value, label, color]): Cell => ({ fill: SOFT, inner: para(value, { size: 19, bold: true, color, center: true, before: 80, after: 40 }) + para(label, { size: 10, center: true, after: 80 }) }))], [1, 1, 1, 1]),
    para('تُحسب النتيجة من أوزان المؤشرات المقيسة خلال الفترة ونسبة تحقق كل منها، بحد أقصى 100% للمؤشر الواحد. العمل بلا دليل لا يُحتسب منجزًا.', { size: 10 }),
    ...(type === 'Monthly' ? [] : [para(input.sources.length ? `مصدر الأرقام: التقارير الشهرية ${input.sources.join('، ')}${input.sources.length < Number({ Quarterly: 3, 'Semi-annual': 6, Annual: 12 }[type]) ? '، وسجلات النظام لبقية الأشهر' : ''}.` : 'مصدر الأرقام: سجلات النظام.', { size: 10 })]),

    section('الأداء حسب العملية الرئيسية'),
    table(['م', 'العملية الرئيسية', 'الوزن', 'المؤشرات المقيسة', 'النتيجة', 'الحالة'], [...Map.groupBy(rows, processOf).entries()].map(([process, group], i) => {
      const got = planScore(group);
      const low = group.some(row => row.result.status === 'Below target');
      return [mid(i + 1), process, mid(pct(group[0].kpi.weight)), mid(group.filter(measured).length), mid(got === null ? '—' : pct(got)), got === null ? mid(group.some(row => ['Missing', 'Open'].includes(row.result.status)) ? 'لم يكتمل الإدخال' : 'غير مستحقة') : mid(low ? 'تتطلب متابعة' : 'ضمن المستهدف', { bold: true, color: low ? BAD : OK })];
    }), [6, 38, 10, 14, 13, 19]),

    section('نتائج مؤشرات الأداء'),
    table(['م', 'المؤشر', 'المستهدف', 'الفعلي', 'المحتسب', 'الانحراف', 'الحالة'], due.map(row => [mid(row.kpi.no), kpiOf(row), mid(targetOf(row)), mid(actualOf(row), { bold: true }), mid(countedOf(row) || '—'), mid(gapOf(row)), statusCell(row)]), [5, 31, 13, 11, 14, 11, 15], { size: 9 }),
    para('الانحراف بالنقاط المئوية، وللمؤشرات العددية بالعدد.', { size: 10 }),
    ...(type === 'Monthly' ? [] : [section(type === 'Annual' ? 'النتائج حسب الربع' : 'النتائج حسب الشهر'), trend(due, period)]),
  ];
  if (below.length) body.push(section('المؤشرات دون المستهدف والإجراءات التصحيحية'), table(['م', 'المؤشر', 'السبب', 'الإجراء التصحيحي', 'المسؤول', 'الموعد'], below.map(row => { const why = row.result.reason || {}; return [mid(row.kpi.no), kpiOf(row), text(why.reason) || '—', text(why.action) || '—', text(why.who) || '—', mid(dateAr(why.due) || '—')]; }), [5, 22, 23, 24, 13, 13], { size: 9 }));
  if (missing.length) body.push(section('مؤشرات لم يكتمل إدخال بياناتها'), para('لا تدخل هذه المؤشرات في النتيجة.'), table(['م', 'المؤشر', 'الدليل المطلوب'], missing.map(row => [mid(row.kpi.no), kpiOf(row), say(KINDS[row.kpi.kind].proof)]), [6, 50, 44], { size: 9 }));
  for (const [key, label] of [['work', 'أبرز الأعمال المنجزة'], ['risks', 'المخاطر والدعم المطلوب']] as const) if (lines(words[key]).length) body.push(section(label), ...lines(words[key]).map(line => bullet(line)));
  const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} AED`;
  body.push(section('الموازنة'), input.budget
    ? table(['المعتمد', 'المصروف', 'الملتزم به', 'المتبقي'], [[input.budget.allocated, input.budget.used, input.budget.pending, input.budget.allocated - input.budget.used - input.budget.pending].map(n => mid(money(n)))], [1, 1, 1, 1])
    : para(`لا توجد في النظام موازنة معتمدة لتقنية المعلومات لعام ${period.slice(0, 4)} حتى تاريخ إعداد التقرير.`));
  if (quiet.length) body.push(section('مؤشرات غير مستحقة القياس خلال الفترة'), table(['م', 'المؤشر', 'دورية القياس', 'السبب'], quiet.map(row => [mid(row.kpi.no), kpiOf(row), mid(say(row.kpi.frequency)), row.result.status === 'Nothing due' ? row.result.nothing || 'لا يوجد عمل مستحق' : `القياس القادم ${dateAr(row.result.period.to)}`]), [6, 48, 18, 28], { size: 9 }));
  const actions = below.filter(row => text(row.result.reason?.action)).map(row => `${text(row.result.reason!.action)} (${text(row.result.reason!.who)}، ${dateAr(row.result.reason!.due)})`);
  if (actions.length || lines(words.next).length) body.push(section('خطة الفترة القادمة'), ...[...actions, ...lines(words.next)].map(line => bullet(line)));
  body.push(section('الاعتماد'), table(['الخطوة', 'الاسم', 'الصفة', 'الحالة في النظام', 'التاريخ'], [
    ['إعداد التقرير وأدلته', input.preparedName, text(words.preparerTitle), mid(input.sentAt ? 'أُرسل للاعتماد' : 'مسودة'), mid(stampAr(input.sentAt) || '—')],
    ['اعتماد التقرير وأدلته', input.approverName || '—', text(words.approverTitle) || '—', mid(input.decidedAt && !['Draft', 'Returned'].includes(status) ? 'معتمد إلكترونيًا' : 'بانتظار الاعتماد'), mid(input.decidedAt && !['Draft', 'Returned'].includes(status) ? stampAr(input.decidedAt) : '—')],
  ], [20, 21, 27, 18, 14], { size: 10 }), para('يُعتمد التقرير مع أدلته إلكترونيًا في نظام ERP ولا يتطلب توقيعًا. بعد الاعتماد يُقفل، وأي تصحيح يصدر بإصدار جديد مع بقاء الإصدار السابق.', { size: 10 }));

  const proven = rows.filter(row => row.result.status !== 'Not due' && row.result.cases.length);
  body.push(heading('الجزء الثاني: أدلة الأعمال', 1, true));
  if (type !== 'Monthly' && input.sources.length) body.push(para('أدلة المؤشرات الشهرية موجودة في التقارير الشهرية المذكورة في الملخص. يعرض هذا الجزء أدلة بقية المؤشرات والأشهر.'));
  body.push(para('الملفات الأصلية محفوظة في النظام، ويمكن تنزيلها كاملة مع هذا التقرير في ملف الأدلة، داخل مجلد لكل مؤشر.'));
  if (!proven.length) body.push(para('لا توجد أدلة أخرى لهذه الفترة.'));
  for (const row of proven) body.push(...evidence(word, row, input));
  return word.build(body);
}
