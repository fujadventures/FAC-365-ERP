'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import '@/components/modules/finance/finance-prototype.css';
import { useERP } from '@/context/ERPContext';
import { dubaiDate } from '@/lib/department-kpis';
import { arrivedOf, orderedOf, valueOf } from '@/lib/finance-purchase-posting';
import type { PurchaseRequest } from '@/types';

/* What arrived from an order: a part or all of it. The bill that may follow is
   limited to what arrived, and pieces to keep become drafts in the Asset register. */

const MAX_MB = 10;
const amount = (value: number) => value.toLocaleString('en', { maximumFractionDigits: 2 });
const two = (value: number) => Math.round(value * 100) / 100;
type Picked = { name: string; data: string };
export type ReceiptBody = { operationId: string; quantity: number; date: string; note: string; files: string; assets: boolean; last: boolean };

export default function ReceiptDialog({ purchase, onSave, onClose }: {
  purchase: PurchaseRequest; onClose: () => void;
  /** Resolves to an error text, or '' when it is saved. */
  onSave: (receipt: ReceiptBody) => Promise<string>;
}) {
  const { lang } = useERP();
  const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const ordered = orderedOf(purchase), before = arrivedOf(purchase), open = two(ordered - before);
  const today = dubaiDate();
  const [now, setNow] = useState(String(open));
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [file, setFile] = useState<Picked | null>(null);
  const [assets, setAssets] = useState(false);
  const [last, setLast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [operationId] = useState(() => crypto.randomUUID());
  const first = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    first.current?.focus();
    first.current?.select();
    return () => back?.focus?.();
  }, []);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
      if (event.key !== 'Tab' || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>('input, button:not(:disabled)')];
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? stops.at(-1) : stops[0])?.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [busy, onClose]);

  const pieces = now.trim() === '' ? NaN : Number(now);
  const wrong = !Number.isFinite(pieces) || pieces < 0 ? L('Enter how many arrived.', 'أدخل العدد الذي وصل.')
    : pieces > open ? L(`Only ${amount(open)} still have to arrive.`, `المتبقي ${amount(open)} فقط.`)
      : !pieces && !(last && before) ? L('Enter how many arrived.', 'أدخل العدد الذي وصل.') : '';
  const after = wrong ? before : two(before + pieces), left = two(ordered - after);
  const value = `AED ${amount(valueOf(purchase, after))}`;
  const news = left > 0
    ? last ? L(`${amount(after)} of ${amount(ordered)} arrived and the order ends here. Money that is not used goes back to the budget once the bill is posted.`,
      `وصل ${amount(after)} من ${amount(ordered)} وينتهي الطلب هنا. يعود المبلغ غير المستخدم إلى الميزانية بعد ترحيل الفاتورة.`)
      : L(`${amount(after)} of ${amount(ordered)} arrived. Supplier bills can be recorded for up to ${value} before VAT. The rest stays open.`,
        `وصل ${amount(after)} من ${amount(ordered)}. يمكن تسجيل فواتير المورد حتى ${value} قبل الضريبة. ويبقى الباقي مفتوحًا.`)
    : L('Everything arrived. The supplier bill can be recorded now.', 'وصل كل شيء. يمكن تسجيل فاتورة المورد الآن.');

  const pick = (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    if (chosen.size > MAX_MB * 1024 * 1024) { setError(L(`The file is larger than ${MAX_MB} MB.`, `حجم الملف أكبر من ${MAX_MB} ميجابايت.`)); return; }
    const reader = new FileReader();
    reader.onload = () => { setError(''); setFile({ name: chosen.name, data: String(reader.result) }); };
    reader.readAsDataURL(chosen);
  };
  const save = async () => {
    if (busy) return;
    if (wrong) { setError(wrong); first.current?.focus(); return; }
    setBusy(true);
    setError('');
    const failed = await onSave({ operationId, quantity: pieces, date, note: note.trim(), files: JSON.stringify(file ? [file] : []), assets: assets && pieces > 0, last: last && left > 0 });
    if (failed) { setError(failed); setBusy(false); }
  };
  const tick = (id: string, on: boolean, set: (on: boolean) => void, title: string, words: string) => (
    <label className="fip-rcv-tick" htmlFor={id}>
      <input id={id} type="checkbox" checked={on} onChange={event => set(event.target.checked)} />
      <i aria-hidden="true">{on && <Check size={14} strokeWidth={3.2} />}</i>
      <span><b>{title}</b>{words}</span>
    </label>
  );

  // On the body, so the window also covers the sidebar.
  return createPortal(
    <div className="modal-overlay fip-rcv" role="presentation" data-no-translate="1">
      <form ref={box} className="fip-rcv-box" role="dialog" aria-modal="true" aria-labelledby="rcv-title" noValidate onSubmit={event => { event.preventDefault(); void save(); }}>
        <h2 id="rcv-title">{L('Record what arrived', 'سجّل ما وصل')}</h2>
        <p className="fip-rcv-sub"><bdi>{purchase.itemName}</bdi> · <bdi>{purchase.department}</bdi> · <bdi>{purchase.id}</bdi></p>
        <div className="fip-rcv-sum">
          <div>{L('Ordered', 'المطلوب')}<b>{amount(ordered)}</b></div>
          <div>{L('Arrived before', 'وصل سابقًا')}<b>{amount(before)}</b></div>
          <div>{L('Still to come after this', 'المتبقي بعد هذا')}<b>{amount(left)}</b></div>
        </div>
        <div className="fip-rcv-grid">
          <label>{L('Arrived now', 'وصل الآن')}
            <input ref={first} type="number" min={0} max={open} step="any" inputMode="decimal" value={now} aria-describedby="rcv-news" onChange={event => setNow(event.target.value)} /></label>
          <label>{L('Day', 'اليوم')}
            <input type="date" max={today} value={date} required onChange={event => setDate(event.target.value)} /></label>
          <label>{L('Delivery note number', 'رقم إشعار التسليم')}
            <input type="text" maxLength={120} value={note} onChange={event => setNote(event.target.value)} /></label>
          <label>{L('Delivery note or photo', 'إشعار التسليم أو صورة')}
            <span className="fip-rcv-file"><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={event => pick(event.target)} /><span>{file ? <bdi>{file.name}</bdi> : L('Choose a file', 'اختر ملفًا')}</span></span></label>
        </div>
        {tick('rcv-assets', assets, setAssets, L('These are assets to keep', 'هذه أصول للاحتفاظ بها'),
          L(`${wrong ? 0 : amount(pieces)} drafts open in the Asset register with the name, price and day already filled in. The Assets team adds the photo and tag, then registers them.`,
            `تُفتح مسودات (${wrong ? 0 : amount(pieces)}) في سجل الأصول بالاسم والسعر واليوم. يضيف فريق الأصول الصورة والوسم ثم يسجّلها.`))}
        {left > 0 && tick('rcv-last', last, setLast, L('Nothing more will come', 'لن يصل شيء آخر'),
          L('Tick this only if the supplier will not send the rest.', 'اختر هذا فقط إذا لن يرسل المورد الباقي.'))}
        <p id="rcv-news" className="fip-rcv-news" role="status">{wrong || news}</p>
        {error && <p className="fip-rcv-bad" role="alert">{error}</p>}
        <div className="fip-rcv-foot">
          <button type="button" data-modal-close disabled={busy} onClick={onClose}>{L('Cancel', 'إلغاء')}</button>
          <button type="submit" className="main" disabled={busy}>{busy ? L('Saving…', 'جارٍ الحفظ…') : L('Save receipt', 'احفظ الاستلام')}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
