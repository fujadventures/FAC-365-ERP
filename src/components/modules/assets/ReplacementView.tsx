'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import type { Tone } from '@/components/proto-v2/types';
import { PLAN_YEARS, planGroups, replacementPlan, replacementTable, type PlanGroup, type PlanItem } from '@/lib/asset-replacement';
import { num, text, type Row } from '@/lib/asset-rules';
import { downloadReportTable } from '@/lib/report-export';
import type { Ask } from '../events/useEvents';
import { dayText, type Saved } from '../projects/shared';

const TONE: Record<PlanItem['why'], Tone> = { must: 'cr', cost: 'at', worn: 'at', life: 'nu', own: 'in' };
/** More lines than this are in the Excel file only. */
const SHOWN = 60;
const small = { fontSize: 12, color: 'var(--mute)' } as const;
const link = { border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 700, color: 'var(--ocean)', cursor: 'pointer', textAlign: 'start' } as const;

interface Props {
  rows: Row[]; today: string; staff: boolean; open: (row: Row) => void; ask: (ask: Ask) => void; say: (words: string) => void;
  save: (body: Row) => Promise<Saved>;
}
/** The "Replacement plan" view of All assets: what to buy again in the next five years, and what it will cost. */
export default function ReplacementView({ rows, today, staff, open, ask, say, save }: Props) {
  const { lang } = useERP();
  const ar = lang === 'ar', L = (en: string, a: string) => ar ? a : en;
  const plan = replacementPlan(rows, today);
  /** 0: the assets that are not in the plan. */
  const [picked, setPicked] = useState(plan.years.find(row => row.count)?.year ?? plan.years[0].year);
  const [busy, setBusy] = useState(false);
  const year = picked === 0 && plan.unplanned.length ? 0 : plan.years.find(row => row.year === picked) ? picked : plan.years[0].year;
  const shown = plan.years.find(row => row.year === year), max = Math.max(1, ...plan.years.map(row => row.cost));
  const aed = (n: number) => `${L('AED', 'د.إ')} ${n.toLocaleString('en-US')}`;
  const assets = (n: number) => ar ? `الأصول: ${n}` : `${n} asset${n === 1 ? '' : 's'}`;
  const date = (day: string) => ar ? new Date(`${day}T12:00:00Z`).toLocaleDateString('ar-AE-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : dayText(day);
  const CHIP: Record<PlanItem['why'], string> = { must: L('Must replace', 'يجب استبداله'), cost: L('Costs too much', 'تكلفته عالية'), worn: L('Worn out', 'مستهلك'), life: L('Life ends', 'ينتهي عمره'), own: L('Your year', 'سنة حددتموها') };
  const why = (item: PlanItem) => ({
    must: item.date ? L(`Last day of use ${date(item.date)}`, `آخر يوم للاستخدام ${date(item.date)}`) : L('Use limit reached', 'بلغ حد الاستخدام'), cost: L(`Repairs so far are ${item.figure}% of the price`, `الإصلاحات حتى الآن ${item.figure}% من السعر`),
    worn: L(`Health ${item.figure} of 100`, `الحالة ${item.figure} من 100`), life: L(`Planned life ends ${date(item.date || today)}`, `ينتهي العمر المخطط ${date(item.date || today)}`), own: L('Year written by the Assets team', 'سنة كتبها فريق الأصول'),
  })[item.why];

  const change = (name: string, ids: string[], asset: Row) => ask({
    title: L('Change the plan', 'تغيير الخطة'), submit: L('Save', 'حفظ'),
    note: L(`${name} · ${assets(ids.length)}. Leave a box empty to use the ERP's own figure. Nothing is ordered and no budget changes.`, `${name} · ${assets(ids.length)}. اترك الحقل فارغًا لاستخدام رقم النظام. لا يُطلب شيء ولا تتغير أي ميزانية.`),
    fields: [
      { name: 'year', label: L('Year to replace', 'سنة الاستبدال'), kind: 'select', options: Array.from({ length: PLAN_YEARS + 10 }, (_, i) => String(plan.years[0].year + i)) },
      { name: 'price', label: L('New price for one (AED)', 'السعر الجديد للقطعة (د.إ)'), kind: 'money' },
    ],
    initial: { year: num(asset.replaceYear) ? String(asset.replaceYear) : '', price: num(asset.replacePrice) ? String(asset.replacePrice) : '' },
    onSave: v => save({ action: 'replacement', ids, year: v.year || '', price: v.price || '' }),
  });
  const excel = async () => {
    setBusy(true);
    try { await downloadReportTable(replacementTable(plan), 'xlsx', 'Assets'); say(L('Excel file saved', 'حُفظ ملف Excel')); } catch { say(L('The file could not be made. Try again.', 'تعذّر إنشاء الملف. حاول مرة أخرى.')); }
    setBusy(false);
  };
  const lines: Pick<PlanGroup, 'key' | 'name' | 'ids' | 'asset'>[] = year ? planGroups(plan.items.filter(item => item.year === year))
    : [...plan.unplanned.reduce((all, asset) => { const name = text(asset.name) || text(asset.id), seen = all.get(name); if (seen) seen.ids.push(text(asset.id)); else all.set(name, { key: name, name, ids: [text(asset.id)], asset }); return all; }, new Map<string, Pick<PlanGroup, 'key' | 'name' | 'ids' | 'asset'>>()).values()];
  const noPrice = plan.years.reduce((sum, row) => sum + row.noPrice, 0);

  return (
    <div data-no-translate="1" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: 28, padding: '10px 0 6px' }}>
      <section>
        <h4 style={{ margin: 0, fontSize: 14 }}>{L('What to buy again, by year', 'ما يجب شراؤه من جديد حسب السنة')}</h4>
        <p style={{ ...small, margin: '3px 0 10px' }}>{L('From the age, the last day of use and the repair cost of each asset', 'من عمر كل أصل وآخر يوم لاستخدامه وتكلفة إصلاحه')}</p>
        {plan.years.map(row => {
          const on = row.year === year;
          return (
            <button key={row.year} type="button" aria-pressed={on} onClick={() => setPicked(row.year)}
              style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '11px 12px', font: 'inherit', fontSize: 13, color: 'inherit', cursor: 'pointer', textAlign: 'start', borderRadius: 12, border: `1px solid ${on ? 'var(--line)' : 'transparent'}`, background: on ? 'color-mix(in srgb, var(--line) 40%, #fff)' : 'none' }}>
              <b style={{ width: 38 }}>{row.year}</b>
              <span className="hbar" style={{ flex: 1, display: 'block', margin: 0, padding: 0 }}><span style={{ display: 'block', height: 8, borderRadius: 99, background: 'var(--line)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', borderRadius: 99, width: `${Math.round(row.cost / max * 100)}%`, background: on ? 'var(--sun)' : 'var(--moss)' }} /></span></span>
              <span style={{ ...small, fontSize: 13, whiteSpace: 'nowrap', minWidth: 62, textAlign: 'end' }}>{assets(row.count)}</span>
              <b style={{ minWidth: 88, textAlign: 'end', whiteSpace: 'nowrap' }}>{aed(row.cost)}</b>
            </button>
          );
        })}
        {plan.unplanned.length ? <p className="rnote at"><span><b>{L(`${assets(plan.unplanned.length)} ${plan.unplanned.length === 1 ? 'is' : 'are'} not in the plan`, `خارج الخطة · ${assets(plan.unplanned.length)}`)}</b>{L(' · the register does not say when to replace them. ', ' · السجل لا يذكر متى تُستبدل. ')}
          <button type="button" style={link} aria-pressed={year === 0} onClick={() => setPicked(0)}>{staff ? L('Fill them in', 'أكملها') : L('See them', 'اعرضها')}</button></span></p> : null}
        {noPrice ? <p style={{ ...small, margin: '10px 0 0' }}>{L(`${assets(noPrice)} in the plan ${noPrice === 1 ? 'has' : 'have'} no price yet, so the real cost is higher.`, `أصول في الخطة بلا سعر: ${noPrice}، لذا فالتكلفة الفعلية أعلى.`)}</p> : null}
        {plan.later ? <p style={{ ...small, margin: '10px 0 0' }}>{L(`${assets(plan.later)} ${plan.later === 1 ? 'lasts' : 'last'} longer than ${plan.years[PLAN_YEARS - 1].year}.`, `أصول تدوم بعد ${plan.years[PLAN_YEARS - 1].year}: ${plan.later}`)}</p> : null}
      </section>
      <section aria-live="polite">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 14 }}>{shown ? <>{shown.year} · {assets(shown.count)} · {aed(shown.cost)}</> : <>{L('Not in the plan', 'خارج الخطة')} · {assets(plan.unplanned.length)}</>}</h4>
            <p style={{ ...small, margin: '3px 0 0' }}>{shown ? L('The price is what was paid, until you write a new one', 'السعر هو ما دُفع، حتى تكتب سعرًا جديدًا') : L('Write the year to replace each one', 'اكتب سنة استبدال كل أصل')}</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !plan.items.length} aria-busy={busy} title={plan.items.length ? undefined : L('Nothing is in the plan yet', 'لا شيء في الخطة بعد')} onClick={() => void excel()}>{L('Excel for Finance', 'Excel للمالية')}</button>
        </div>
        {lines.slice(0, SHOWN).map(line => {
          const item = year ? line as PlanGroup : null, name = `${line.name}${line.ids.length > 1 ? L(`, ${line.ids.length} pieces`, `، عدد ${line.ids.length}`) : ''}`;
          return (
            <div key={line.key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 12px', padding: '11px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}>
              <div style={{ flex: '1 1 150px', minWidth: 0 }}><button type="button" style={{ ...link, color: 'inherit', overflowWrap: 'anywhere' }} onClick={() => open(line.asset)}><bdi>{name}</bdi></button><div style={{ ...small, marginTop: 2 }}>{item ? why(item) : num(line.asset.purchaseCost) ? L('No end of life written', 'لم تُكتب نهاية العمر') : L('No end of life and no price written', 'لم تُكتب نهاية العمر ولا السعر')}</div></div>
              {item ? <><span className={`pill ${TONE[item.why]}`}>{CHIP[item.why]}</span><b style={{ minWidth: 84, textAlign: 'end', whiteSpace: 'nowrap' }}>{item.total ? aed(item.total) : L('No price', 'بلا سعر')}</b></> : null}
              {staff ? <button type="button" style={link} aria-label={`${L('Change', 'تغيير')}: ${name}`} onClick={() => change(line.name, line.ids, line.asset)}>{L('Change', 'تغيير')}</button> : null}
            </div>
          );
        })}
        {lines.length > SHOWN ? <p style={{ ...small, margin: '10px 0 0' }}>{year ? L(`${lines.length - SHOWN} more lines are in the Excel file.`, `سطور أخرى في ملف Excel: ${lines.length - SHOWN}`) : L(`${lines.length - SHOWN} more. Use the filters above to find them.`, `المزيد: ${lines.length - SHOWN}. استخدم عوامل التصفية أعلاه.`)}</p> : null}
        {!lines.length ? <p className="muted">{L('Nothing to replace in this year', 'لا شيء للاستبدال في هذه السنة')}</p> : null}
      </section>
    </div>
  );
}
