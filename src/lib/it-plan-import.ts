import { guessKind, type Frequency } from '@/lib/it-plan-rules';

/* Reads the operational plan workbook: one sheet in Arabic, one in English, the same layout. Only the cells the ERP needs are taken. */

export interface PlanLine {
  no: number; name: string; nameAr: string; process: string; processAr: string; kpi: string; kpiAr: string; formula: string; formulaAr: string; evidence: string; evidenceAr: string; owner: string;
  lower: boolean; target: number; frequency: Frequency; weight: number; sub: number; kind: string;
}
type Cell = unknown;
export interface Sheet { name: string; rows: Cell[][] }

const say = (value: Cell) => value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim();
const HEADS: Record<string, RegExp> = {
  process: /^(main process|العملية الرئيسية)$/i, name: /^(initiative.*name|اسم المبادرة.*)$/i, sub: /^(relative weight|الوزن النسبي)$/i, owner: /^(project.*owner|مالك .*)$/i,
  evidence: /^(deliverables.*|المخرجات.*)$/i, kpi: /^(performance indicators?|مؤشرات ا[لأ].*)$/i, formula: /^(measurement formula|معادلة القياس)$/i, direction: /^(indicator direction|اتجاه المؤشر)$/i,
  target: /^(target|المستهدف)$/i, weight: /^(main process weight|وزن العملية الرئيسية)$/i, frequency: /^(measurement frequency|دورية القياس)$/i,
};
const NEEDED = ['process', 'name', 'sub', 'kpi', 'target', 'weight', 'frequency'];
const FREQUENCY: [RegExp, Frequency][] = [[/semi|half|نصف/i, 'Semi-annual'], [/quarter|ربع/i, 'Quarterly'], [/month|شهري/i, 'Monthly'], [/deliver|تسليم/i, 'On delivery'], [/annual|year|سنوي/i, 'Annual']];
/** 0.95, "95%" and "0 critical incidents" are all targets. */
const figure = (value: Cell): number => {
  if (typeof value === 'number') return value;
  const words = say(value);
  const n = Number(words.match(/-?\d+(?:\.\d+)?/)?.[0] ?? NaN);
  return words.includes('%') ? n / 100 : n;
};

function readSheet(sheet: Sheet) {
  for (let at = 0; at < Math.min(sheet.rows.length, 20); at++) {
    const heads = (sheet.rows[at] || []).map(say);
    const column = Object.fromEntries(Object.entries(HEADS).map(([key, shape]) => [key, heads.findIndex(head => shape.test(head))]));
    if (NEEDED.some(key => column[key] < 0)) continue;
    const lines = sheet.rows.slice(at + 1).map((cells, i) => ({ row: at + i + 2, no: Number(say(cells?.[0])), get: (key: string) => column[key] < 0 ? '' : cells?.[column[key]] })).filter(line => Number.isInteger(line.no) && line.no > 0 && say(line.get('name')));
    return { name: sheet.name, arabic: /[\u0600-\u06ff]/.test(heads[column.name]), lines };
  }
  return null;
}

export function readPlan(sheets: Sheet[]): { lines: PlanLine[]; problems: string[] } {
  const found = sheets.map(readSheet).filter(sheet => sheet && sheet.lines.length) as NonNullable<ReturnType<typeof readSheet>>[];
  const ar = found.find(sheet => sheet.arabic);
  const en = found.find(sheet => !sheet.arabic);
  const main = en || ar;
  if (!main) return { lines: [], problems: ['The plan was not found in this file. Choose the operational plan workbook, with its heading row.'] };
  const problems: string[] = [];
  const different: number[] = [];
  const lines = main.lines.map((line): PlanLine => {
    const other = (main === en ? ar : undefined)?.lines.find(item => item.no === line.no);
    const both = (key: string): [string, string] => { const own = say(line.get(key)); const arabic = main === ar ? own : say(other?.get(key)); return [own, arabic]; };
    const [name, nameAr] = both('name');
    const [process, processAr] = both('process');
    const [kpi, kpiAr] = both('kpi');
    const [formula, formulaAr] = both('formula');
    const [evidence, evidenceAr] = both('evidence');
    const frequency = FREQUENCY.find(([shape]) => shape.test(say(line.get('frequency'))))?.[1];
    const [target, weight, sub] = [figure(line.get('target')), figure(line.get('weight')), figure(line.get('sub'))];
    if (!frequency) problems.push(`Row ${line.row}: how often it is measured is not clear.`);
    if (![target, weight, sub].every(Number.isFinite)) problems.push(`Row ${line.row}: the target or a weight is not a number.`);
    // The two languages must say the same; the target is where a difference would do harm.
    if (other && ['target', 'weight', 'sub'].some(key => figure(other.get(key)) !== figure(line.get(key)))) different.push(line.no);
    return { no: line.no, name, nameAr, process, processAr, kpi, kpiAr, formula, formulaAr, evidence, evidenceAr, owner: say(line.get('owner')), lower: /▼|lower|أقل/i.test(say(line.get('direction'))), target, frequency: frequency || 'Monthly', weight, sub, kind: guessKind(`${kpi} ${kpiAr}`) };
  });
  if (different.length) problems.push(`The Arabic and English sheets have different targets or weights (numbers ${different.join(', ')}). Make them the same, then choose the file again.`);
  const twice = lines.filter((line, i) => lines.findIndex(item => item.no === line.no) !== i);
  if (twice.length) problems.push(`These numbers are used twice: ${[...new Set(twice.map(line => line.no))].join(', ')}.`);
  return { lines, problems };
}
