/**
 * One-click report of a department dashboard for the period on screen. Only
 * what the dashboard itself shows; panels without records are named in one
 * line instead of printing empty tables.
 */
import type { exportToPdf } from '@/lib/pdf-export';
import type { DeptData, DeptKpi, L } from './core';

type Options = Parameters<typeof exportToPdf>[0];

export const reportTitle = (grain: 'month' | 'quarter' | 'year'): L => ({
  month: { en: 'Monthly report', ar: 'التقرير الشهري' }, quarter: { en: 'Quarterly report', ar: 'التقرير الربعي' }, year: { en: 'Yearly report', ar: 'التقرير السنوي' },
}[grain]);

/** The change of a card in words: "Up 5 vs Nov". */
export function deltaText(k: DeptKpi, ar: boolean): string {
  if (!k.delta) return k.now ? (ar ? 'وضع اليوم' : 'Today') : '—';
  const { dir, text, vs } = k.delta;
  const word = dir === 'same' ? (ar ? 'بلا تغيير' : 'No change') : dir === 'up' ? (ar ? `زيادة ${text}` : `Up ${text}`) : (ar ? `انخفاض ${text}` : `Down ${text}`);
  return `${word} ${ar ? vs.ar : vs.en}`;
}

export function deptReport(data: DeptData, ar: boolean, by: string, waiting: { title: string; meta: string }[]): Options {
  const tl = (x: string | L | null | undefined) => (!x ? '' : typeof x === 'string' ? x : ar ? x.ar : x.en);
  const t = (en: string, a: string) => (ar ? a : en);
  const value = (k: DeptKpi) => (k.value === null ? '—' : ar && k.unit ? `${k.value} درهم` : `${k.unit ? `${k.unit} ` : ''}${k.value}`);
  const table = (heads: [string, number, ('left' | 'right')?][], rows: string[][]) => ({
    // A column without a single entry is left out.
    columns: heads.map(([header, width, align], i) => ({ header, key: String(i), width, align })).filter(c => rows.some(r => r[Number(c.key)])),
    rows: rows.map(r => Object.fromEntries(r.map((cell, i) => [String(i), cell]))),
  });
  const period = data.period!;
  const sections: NonNullable<Options['sections']> = [];
  const empty: string[] = [];
  const add = (title: L, sub: L | undefined, made: ReturnType<typeof table>) => { if (made.rows.length) sections.push({ title: tl(title), subtitle: tl(sub), ...made }); else empty.push(tl(title)); };
  if (waiting.length) add({ en: 'Waiting for a decision', ar: 'بانتظار القرار' }, undefined, table([[t('Item', 'البند'), 50], [t('Detail', 'التفاصيل'), 50]], waiting.map(w => [w.title, w.meta])));
  for (const p of data.panels) {
    if (p.kind === 'bars') {
      add(p.title, p.sub, table([[t('Item', 'البند'), 50], [t('Detail', 'التفاصيل'), 30], [t('Value', 'القيمة'), 20, 'right']], p.rows.map(r => [tl(r.label), tl(r.note), r.display])));
      if (p.extra?.rows.length) add(p.extra.title, undefined, table([[t('Item', 'البند'), 50], [t('Detail', 'التفاصيل'), 30], [t('Value', 'القيمة'), 20, 'right']], p.extra.rows.map(r => [tl(r.label), tl(r.note), r.display])));
    } else if (p.kind === 'cols') {
      const any = p.cols.some(c => c.a || c.b);
      add(p.title, p.sub, table([[t('Period', 'الفترة'), 40], ...p.legend.map(l => [tl(l), 30, 'right'] as [string, number, 'right'])], any ? p.cols.map(c => [tl(c.label), c.a.toLocaleString('en-US'), ...(p.legend[1] ? [(c.b || 0).toLocaleString('en-US')] : [])]) : []));
    } else if (p.kind === 'list') {
      add(p.title, p.sub, table([[t('Item', 'البند'), 42], [t('Detail', 'التفاصيل'), 38], [t('Status or date', 'الحالة أو التاريخ'), 20]], p.items.map(i => [tl(i.title), tl(i.meta), tl(i.pill)])));
    } else add(p.title, p.sub, table(p.head.map(h => [tl(h), 20]), p.rows));
  }
  add({ en: 'Upcoming deadlines', ar: 'المواعيد القادمة' }, { en: 'Late work and the next 30 days', ar: 'المتأخر والأيام الـ30 القادمة' }, table([[t('Date', 'التاريخ'), 18], [t('Item', 'البند'), 50], [t('Kind', 'النوع'), 32]], data.deadlines.slice(0, 15).map(d => [d.date, d.title, `${tl(d.source)}${d.days < 0 ? t(' · late', ' · متأخر') : ''}`])));
  const b = data.budget;
  const aed = (n: number) => Math.round(n).toLocaleString('en-US');
  if (b && b.status !== 'none') add({ en: 'Budget (AED)', ar: 'الميزانية بالدرهم' }, b.scope, table([[t('Approved', 'المعتمد'), 25, 'right'], [t('Spent', 'المصروف'), 25, 'right'], [t('Committed', 'الملتزم'), 25, 'right'], [t('Available', 'المتاح'), 25, 'right']], [[aed(b.approved), aed(b.spent), aed(b.committed), aed(b.available)]]));
  const name = tl(reportTitle(period.grain));
  return {
    title: `${tl(data.title)} · ${name} · ${tl(period.name)}`,
    subtitle: tl(data.subtitle),
    summary: data.kpis.map(k => ({ label: tl(k.label), value: value(k) })),
    tableTitle: t('Key figures', 'الأرقام الرئيسية'),
    ...table([[t('Figure', 'المؤشر'), 27], [t('Detail', 'التفاصيل'), 33], [t('Change', 'التغيير'), 26], [t('Value', 'القيمة'), 14, 'right']], data.kpis.map(k => [tl(k.label), tl(k.meta), deltaText(k, ar), value(k)])),
    sections,
    notes: [
      ...(period.running ? [t(`${period.name.en} is still running. Its figures are up to ${data.today}.`, `${period.name.ar} لم تنته بعد. الأرقام حتى ${data.today}.`)] : [t(`Figures marked Today, the lists, deadlines and budget show the position on ${data.today}, not at the end of ${period.name.en}.`, `الأرقام المشار إليها بعبارة وضع اليوم والقوائم والمواعيد والميزانية تعرض الوضع في ${data.today} وليس في نهاية ${period.name.ar}.`)]),
      ...(empty.length ? [`${t('Nothing recorded for', 'لا سجلات في')}: ${empty.join(ar ? '، ' : ', ')}.`] : []),
      t('Every figure comes from records in the ERP.', 'كل رقم مأخوذ من السجلات في النظام.'),
    ],
    orientation: 'portrait', generatedBy: by, section: tl(data.title), language: ar ? 'ar' : 'en', multilingual: true, timeZone: 'Asia/Dubai',
    filename: `${data.dept}-${name === reportTitle(period.grain).en ? name.toLowerCase().replace(/ /g, '-') : 'report'}-${period.key}${ar ? '-ar' : ''}.pdf`,
  };
}
