import type { CentreData } from './centre';
import { missing } from './centre-graphs';
import type { L } from './core';

/** The General Manager's page as one table: what is on the screen, with a name for each part. */
export function centreCsv(data: CentreData, ar: boolean): string {
  const t = (en: string, a: string) => (ar ? a : en), tl = (x: L) => (ar ? x.ar : x.en);
  const rows: (string | number)[][] = [[t('Part', 'القسم'), t('Name', 'الاسم'), t('Value', 'القيمة'), t('Note', 'ملاحظة')]];
  const add = (part: string, name: string, value: string | number | null, note = '') => rows.push([part, name, value ?? '', note]);
  const { charts } = data;
  for (const f of data.figures) add(t('Centre figures', 'أرقام المركز'), tl(f.label), f.value === null ? null : [f.unit, f.value].filter(Boolean).join(' '), tl(f.meta));
  for (const d of data.depts) { add(t('Department status', 'حالة الوحدات'), tl(d.name), tl(d.pill), tl(d.line)); for (const f of d.figures) add(tl(d.name), tl(f.label), f.value); }
  if (!missing(charts.visitors)) for (const d of charts.visitors.days) add(t('Visitors by day', 'الزوار حسب اليوم'), d.date, d.value, d.before === null ? '' : t(`Last year: ${d.before}`, `السنة الماضية: ${d.before}`));
  if (!missing(charts.bySite)) for (const p of charts.bySite) add(t('Visitors by site, today', 'الزوار حسب الموقع، اليوم'), tl(p.label), p.value);
  if (!missing(charts.cash)) for (const m of charts.cash) add(t('Money in and out, AED', 'الأموال الداخلة والخارجة، درهم'), tl(m.label), t(`In ${m.in}`, `داخل ${m.in}`), t(`Out ${m.out}`, `خارج ${m.out}`));
  if (!missing(charts.budgets)) for (const b of charts.budgets.rows) add(t('Budget used', 'الميزانية المستخدمة'), tl(b.label), `${b.pct}%`);
  if (!missing(charts.projects)) for (const p of charts.projects.rows) add(t('Projects', 'المشاريع'), p.name, `${p.done}%`, p.late ? t('Behind time', 'متأخر عن الوقت') : '');
  if (!missing(charts.incidents)) for (const m of charts.incidents) add(t('Incidents by month', 'الحوادث حسب الشهر'), tl(m.label), m.high + m.other, t(`Serious: ${m.high}`, `خطيرة: ${m.high}`));
  for (const d of data.deadlines) add(t('Upcoming deadlines', 'المواعيد القادمة'), tl(d.title), d.date, tl(d.source));
  // A text that starts like a formula must stay a text in Excel.
  const cell = (x: string | number) => { const text = String(x); return `"${(typeof x === 'string' && /^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`; };
  return rows.map(row => row.map(cell).join(',')).join('\n');
}
