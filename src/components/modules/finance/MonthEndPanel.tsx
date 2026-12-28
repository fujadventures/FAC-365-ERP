'use client';

import { useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import { CheckRow, ProgressLine, type CheckLine } from '@/components/proto-v2/CheckList';
import type { Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { closeSteps, type CloseEvidence, type CloseTask } from '@/lib/finance-close';
import { navigateTo } from '@/lib/erp-routes';
import RepeatingJournals from './RepeatingJournals';

export interface CloseView {
  month: string; first: string; last: string; due: string; today: string; periodId: string; status: string; closedAt: string; canClose: boolean;
  checklist: { task: string; checkedBy: string; checkedAt: string }[]; evidence: CloseEvidence;
  locked: { name: string; closedAt: string; closedBy: string } | null;
}
type Lang = string;
export const dateWords = (value: string, lang: Lang, year = false) => {
  const time = Date.parse(value);
  return Number.isNaN(time) ? '—' : new Date(time).toLocaleDateString(lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'Asia/Dubai' });
};
export const monthWords = (month: string, lang: Lang, year = false) => new Date(`${month}-01`).toLocaleDateString(lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });

const PAGE: Record<Exclude<CloseTask, 'journals'>, string> = { invoices: '/finance/payables', assets: '/finance/fixed-assets', bank: '/finance/banking', vat: '/finance/vat' };
const ORDER: CloseTask[] = ['invoices', 'assets', 'bank', 'vat', 'journals'];

/** The month-end close on the General Ledger: five checks, and the close itself. Only the Finance manager ticks and closes. */
export default function MonthEndPanel({ view, error, change, showDrafts, reload }: {
  view: CloseView | null; error: string;
  change: (body: Record<string, unknown>) => Promise<string>;
  showDrafts: () => void; reload: () => void;
}) {
  const { lang } = useERP();
  const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false);
  const [repeating, setRepeating] = useState(false);

  const month = view ? monthWords(view.month, lang) : '';
  const act = async (body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true); setProblem('');
    setProblem(await change(body));
    setBusy(false); setAsking(false);
  };
  const head = (sub: string) => (
    <header className="ph"><span className="pic"><Icon name="cal" size={19} /></span><div>
      <h3>{view ? L(`${month} month-end close`, `إقفال شهر ${month}`) : L('Month-end close', 'إقفال الشهر')}</h3><p>{sub}</p>
    </div></header>
  );
  if (!view) return <article className="pn" data-no-translate="1" style={{ gridColumn: '1 / -1' }}>{head(error || L('Loading…', 'جارٍ التحميل…'))}</article>;

  const e = view.evidence;
  const closed = view.status === 'Closed';
  const steps = closeSteps(view.checklist, e);
  const done = steps.filter(step => step.done).length;
  const late = !closed && view.today > view.due;
  const names: Record<CloseTask, string> = {
    invoices: L('Supplier and customer bills', 'فواتير الموردين والعملاء'), assets: L('Depreciation of assets', 'إهلاك الأصول'), bank: L('Bank statements matched', 'مطابقة كشوف البنك'),
    vat: L('VAT', 'ضريبة القيمة المضافة'), journals: L('Journals', 'القيود'),
  };
  const own = e.journalDrafts - e.repeatingDrafts;
  const waits: Record<CloseTask, string> = {
    invoices: e.supplierInvoices + e.customerInvoices
      ? L(`Still open: ${e.supplierInvoices} from suppliers, ${e.customerInvoices} to customers. Look at them, then tick`, `ما زالت مفتوحة: ${e.supplierInvoices} من الموردين و${e.customerInvoices} للعملاء. راجعها ثم ضع علامة`)
      : L('No open bill. Tick when you have looked', 'لا توجد فاتورة مفتوحة. ضع علامة بعد المراجعة'),
    assets: e.depreciationDrafts ? L('A depreciation run is still a draft', 'ما زال احتساب الإهلاك مسودة')
      : e.depreciationPosted ? L('Depreciation of the month is posted. Tick when you have looked', 'رُحّل إهلاك الشهر. ضع علامة بعد المراجعة') : L('No depreciation is posted for this month yet', 'لم يُرحّل إهلاك لهذا الشهر بعد'),
    bank: e.bank ? L(`${e.bank} bank ${e.bank === 1 ? 'line has' : 'lines have'} no match yet`, `حركات بنكية بلا مطابقة: ${e.bank}`) : L('Every bank line in the ERP has a match. Check that all statements are in', 'كل الحركات البنكية في النظام مطابقة. تأكد من إدخال كل الكشوف'),
    vat: e.vat ? L(`${e.vat} VAT ${e.vat === 1 ? 'entry needs' : 'entries need'} a look`, `قيود ضريبية تحتاج إلى مراجعة: ${e.vat}`) : L('The figures of the period are not reviewed yet', 'لم تُراجع أرقام الفترة بعد'),
    journals: [
      own ? L(`${own} ${own === 1 ? 'draft' : 'drafts'} must be posted or removed.`, `مسودات يجب ترحيلها أو حذفها: ${own}.`) : '',
      e.repeatingDrafts ? L(`${e.repeatingDrafts} repeating ${e.repeatingDrafts === 1 ? 'draft is' : 'drafts are'} ready for you to look at`, `مسودات متكررة جاهزة لمراجعتك: ${e.repeatingDrafts}`) : '',
    ].filter(Boolean).join(' ') || L('No draft is left. Tick when you have looked', 'لا توجد مسودات. ضع علامة بعد المراجعة'),
  };
  const chips: Partial<Record<CloseTask, string>> = {
    bank: L(`${e.bank} to match`, `للمطابقة: ${e.bank}`), assets: L(`${e.depreciationDrafts} ${e.depreciationDrafts === 1 ? 'draft' : 'drafts'}`, `مسودات: ${e.depreciationDrafts}`), journals: L(`${e.journalDrafts} ${e.journalDrafts === 1 ? 'draft' : 'drafts'}`, `مسودات: ${e.journalDrafts}`),
  };
  const lines = ORDER.map((id): CheckLine & { id: CloseTask } => {
    const step = steps.find(item => item.id === id)!;
    const ticked = !!step.checkedAt;
    const tone: Tone = closed || step.done ? 'ok' : id === 'bank' && step.open ? 'cr' : 'at';
    return {
      id, done: closed || step.done, name: names[id], tone, chip: closed || step.done ? L('Done', 'تم') : step.open ? chips[id]! : L('To review', 'للمراجعة'),
      detail: step.done || (closed && ticked) ? <>{L('Checked by', 'راجعها')} <bdi>{step.checkedBy}</bdi> · {dateWords(step.checkedAt, lang)}</> : waits[id],
      open: closed || step.done ? undefined : { label: L('Open', 'فتح'), run: id === 'journals' ? showDrafts : () => navigateTo(id === 'invoices' && !e.supplierInvoices && e.customerInvoices ? '/finance/receivables' : PAGE[id]) },
      tick: {
        checked: closed || step.done, run: checked => void act({ action: 'check', month: view.month, task: id, checked }),
        disabled: closed ? L('This month is closed', 'هذا الشهر مقفل') : !view.canClose ? L('Only the Finance manager can tick this', 'لا يضع العلامة إلا مدير المالية') : busy ? L('Saving…', 'جارٍ الحفظ…') : step.open && !step.done ? L('Finish what is open first', 'أنهِ ما هو مفتوح أولًا') : undefined,
      },
    };
  });
  const left = steps.length - done;
  const word = ['', 'One', 'Two', 'Three', 'Four', 'Five'][left];
  const reason = closed ? '' : left ? L(`${word} ${left === 1 ? 'check is' : 'checks are'} still open`, `المراجعات المتبقية: ${left}`) : !view.canClose ? L('The Finance manager closes the month', 'مدير المالية هو من يقفل الشهر') : '';

  // The windows stand beside the panel, not in it: the panel's blur would keep them inside its own box.
  return <>
    <article className="pn" data-no-translate="1" style={{ gridColumn: '1 / -1' }}>
      {head(closed
        ? L(`Closed on ${dateWords(view.closedAt, lang, true)}. Nothing can be posted in it.`, `أُقفل في ${dateWords(view.closedAt, lang, true)}. لا يمكن الترحيل فيه.`)
        : L(`What must be finished before ${month} is closed · due ${dateWords(view.due, lang, true)}${late ? ' · late' : ''}`, `ما يجب إنجازه قبل إقفال ${month} · الموعد ${dateWords(view.due, lang, true)}${late ? ' · متأخر' : ''}`))}
      <ProgressLine label={L('Month-end checks done', 'مراجعات الإقفال المنجزة')} share={closed ? 100 : done / steps.length * 100} tone={closed || !left ? 'ok' : late ? 'cr' : 'at'} text={closed ? L('Closed', 'مقفل') : L(`${done} of ${steps.length} done`, `أُنجز ${done} من ${steps.length}`)} />
      {lines.map(({ id, ...line }) => <CheckRow key={id} {...line} />)}
      {problem || error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{problem || error}</span></p> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 }}>
        {closed ? null : <button type="button" className="btn btn-primary" disabled={!!left || !view.canClose || busy} onClick={() => setAsking(true)}>{L(`Close ${month}`, `إقفال ${month}`)}</button>}
        <span style={{ fontSize: 12, color: 'var(--mute)' }}>{reason}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-secondary" onClick={() => setRepeating(true)}>{L('Repeating journals', 'القيود المتكررة')}</button>
      </div>
    </article>
      {asking ? (
        <div className="ov" data-no-translate="1" onClick={event => { if (event.target === event.currentTarget) setAsking(false); }} onKeyDown={event => { if (event.key === 'Escape') setAsking(false); }}>
          <div className="mdl cfm" role="dialog" aria-modal="true" aria-label={L(`Close ${month}`, `إقفال ${month}`)}>
            <header><h2>{L(`Close ${monthWords(view.month, lang, true)}?`, `إقفال ${monthWords(view.month, lang, true)}؟`)}</h2></header>
            <div className="mb"><p style={{ margin: 0, fontSize: 14 }}>
              {L('After this nobody can post a journal or a bill with a date in this month.', 'بعد ذلك لا يمكن لأحد ترحيل قيد أو فاتورة بتاريخ في هذا الشهر.')}
              {view.today <= view.last ? ` ${L(`The month is not over yet: it ends on ${dateWords(view.last, lang)}.`, `لم ينتهِ الشهر بعد: ينتهي في ${dateWords(view.last, lang)}.`)}` : ''}
            </p></div>
            <footer>
              <button type="button" className="btn btn-secondary" autoFocus onClick={() => setAsking(false)}>{L('Cancel', 'إلغاء')}</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ action: 'close', periodId: view.periodId })}>{busy ? L('Saving…', 'جارٍ الحفظ…') : L(`Close ${month}`, `إقفال ${month}`)}</button>
            </footer>
          </div>
        </div>
      ) : null}
      {repeating ? <RepeatingJournals onClose={() => { setRepeating(false); reload(); }} /> : null}
  </>;
}
