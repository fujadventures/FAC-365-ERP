'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import type { Repeating } from '@/lib/repeating-journals';
import { operationId } from '../projects/shared';
import { dateWords, monthWords } from './MonthEndPanel';

type Item = Repeating & { next: string; total: number };
interface Account { id: string; code: string; name: string }
interface Line { key: number; accountId: string; debit: string; credit: string }
interface Form { id: string; operationId: string; name: string; description: string; day: string; startMonth: string; endMonth: string; lines: Line[] }

const amount = (value: number) => `AED ${value.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sum = (lines: Line[], side: 'debit' | 'credit') => Math.round(lines.reduce((all, line) => all + (Number(line[side]) || 0), 0) * 100) / 100;
let lineNo = 0;
const blank = (): Line => ({ key: ++lineNo, accountId: '', debit: '', credit: '' });

/** The journals that come back every month. The ERP makes a draft on the day; a person looks at it and posts it. */
export default function RepeatingJournals({ onClose }: { onClose: () => void }) {
  const { lang } = useERP();
  const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const [data, setData] = useState<{ list: Item[]; accounts: Account[]; month: string } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [stopping, setStopping] = useState('');
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await apiJson('/api/finance/repeating')); } catch (cause) { setError((cause as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const send = async (body: object) => {
    if (busy) return;
    setBusy(true); setError(''); setSaid('');
    try {
      const { drafts } = await apiJson<{ drafts: number }>('/api/finance/repeating', { method: 'POST', body: JSON.stringify(body) });
      setForm(null); setStopping('');
      setSaid(drafts ? L(`Saved. Drafts ready for you to look at: ${drafts}`, `تم الحفظ. مسودات جاهزة لمراجعتك: ${drafts}`) : L('Saved', 'تم الحفظ'));
      await load();
    } catch (cause) { setError((cause as Error).message); }
    setBusy(false);
  };
  const edit = (item?: Item) => {
    setError(''); setSaid('');
    setForm({
      id: item?.id || '', operationId: operationId(), name: item?.name || '', description: item?.description || '', day: String(item?.dayOfMonth || 1), startMonth: item?.startMonth || data?.month || '', endMonth: item?.endMonth || '',
      lines: item ? item.lines.map(line => ({ key: ++lineNo, accountId: line.accountId, debit: line.debit ? String(line.debit) : '', credit: line.credit ? String(line.credit) : '' })) : [blank(), blank()],
    });
  };
  const set = (patch: Partial<Form>) => setForm(now => now && { ...now, ...patch });
  const setLine = (key: number, patch: Partial<Line>) => setForm(now => now && { ...now, lines: now.lines.map(line => line.key === key ? { ...line, ...patch } : line) });
  const save = () => {
    if (!form) return;
    const used = form.lines.filter(line => line.accountId || line.debit || line.credit);
    void send({ action: 'save', id: form.id || undefined, operationId: form.operationId, name: form.name, description: form.description, day: Number(form.day), startMonth: form.startMonth, endMonth: form.endMonth, lines: used.map(line => ({ accountId: line.accountId, debit: Number(line.debit) || 0, credit: Number(line.credit) || 0 })) });
  };
  const [debit, credit] = form ? [sum(form.lines, 'debit'), sum(form.lines, 'credit')] : [0, 0];
  const title = !form ? L('Repeating journals', 'القيود المتكررة') : form.id ? L('Change repeating journal', 'تعديل قيد متكرر') : L('Add repeating journal', 'إضافة قيد متكرر');

  return (
    <div className="ov" data-no-translate="1" onClick={e => { if (e.target === e.currentTarget && !form) onClose(); }} onKeyDown={e => { if (e.key === 'Escape' && !form) onClose(); }}>
      <form className="mdl" role="dialog" aria-modal="true" aria-label={title} noValidate onSubmit={e => { e.preventDefault(); save(); }}>
        <header><h2>{title}</h2><button type="button" className="xb" aria-label={L('Close', 'إغلاق')} onClick={onClose}><Icon name="x" size={18} /></button></header>
        <div className="mb">
          <p className="fnote" style={{ marginBottom: 14 }}><Icon name="info" size={15} />{L('On its day every month the ERP makes a draft. It never posts it: the Finance manager looks at the draft and posts it.', 'في يومه من كل شهر ينشئ النظام مسودة فقط ولا يرحّلها أبدًا: يراجعها مدير المالية ثم يرحّلها.')}</p>
          {form ? <>
            <div className="fg">
              <div className="ff wide"><label htmlFor="rj-name">{L('Name', 'الاسم')}<em aria-hidden="true">*</em></label><input id="rj-name" autoFocus maxLength={80} value={form.name} onChange={e => set({ name: e.target.value })} /></div>
              <div className="ff wide"><label htmlFor="rj-text">{L('Description on the journal', 'وصف القيد')}</label><input id="rj-text" maxLength={200} value={form.description} onChange={e => set({ description: e.target.value })} /></div>
              <div className="ff"><label htmlFor="rj-day">{L('Day of the month', 'اليوم من الشهر')}</label><input id="rj-day" type="number" min={1} max={31} value={form.day} onChange={e => set({ day: e.target.value })} aria-describedby="rj-dayh" /><small id="rj-dayh" style={{ fontSize: 12, color: 'var(--mute)' }}>{L('A shorter month uses its last day', 'الشهر الأقصر يستخدم آخر يوم فيه')}</small></div>
              <div className="ff"><label htmlFor="rj-from">{L('First month', 'أول شهر')}</label><input id="rj-from" type="month" value={form.startMonth} min={form.id ? undefined : data?.month} onChange={e => set({ startMonth: e.target.value })} /></div>
              <div className="ff"><label htmlFor="rj-to">{L('Last month (empty: no end)', 'آخر شهر (فارغ: بلا نهاية)')}</label><input id="rj-to" type="month" value={form.endMonth} min={form.startMonth} onChange={e => set({ endMonth: e.target.value })} /></div>
            </div>
            <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>{L('Lines', 'البنود')}</h3>
            {form.lines.map((line, i) => (
              <div key={line.key} className="ff" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) 32px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <select aria-label={`${L('Account', 'الحساب')} ${i + 1}`} value={line.accountId} onChange={e => setLine(line.key, { accountId: e.target.value })}>
                  <option value="">{L('Account…', 'الحساب…')}</option>
                  {data?.accounts.map(account => <option key={account.id} value={account.id}>{account.code} {account.name}</option>)}
                </select>
                <input aria-label={`${L('Debit', 'مدين')} ${i + 1}`} placeholder={L('Debit', 'مدين')} type="number" min={0} step="0.01" value={line.debit} onChange={e => setLine(line.key, { debit: e.target.value, ...(e.target.value ? { credit: '' } : {}) })} />
                <input aria-label={`${L('Credit', 'دائن')} ${i + 1}`} placeholder={L('Credit', 'دائن')} type="number" min={0} step="0.01" value={line.credit} onChange={e => setLine(line.key, { credit: e.target.value, ...(e.target.value ? { debit: '' } : {}) })} />
                <button type="button" className="xb" aria-label={`${L('Remove line', 'حذف البند')} ${i + 1}`} disabled={form.lines.length < 3} onClick={() => set({ lines: form.lines.filter(item => item.key !== line.key) })}><Icon name="x" size={15} /></button>
              </div>
            ))}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: 13 }}>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => set({ lines: [...form.lines, blank()] })}><Icon name="plus" size={14} />{L('Add line', 'إضافة بند')}</button>
              <span>{L('Debit', 'مدين')} <b>{amount(debit)}</b> · {L('Credit', 'دائن')} <b>{amount(credit)}</b></span>
              {debit !== credit ? <span className="pill cr">{L('Not balanced', 'غير متوازن')}</span> : debit ? <span className="pill ok">{L('Balanced', 'متوازن')}</span> : null}
            </div>
          </> : !data ? (error ? null : <p className="muted">{L('Loading…', 'جارٍ التحميل…')}</p>)
            : !data.list.length ? <p className="muted">{L('No repeating journal yet. Add the ones you write every month, for example rent or insurance.', 'لا توجد قيود متكررة بعد. أضف ما تكتبه كل شهر، مثل الإيجار أو التأمين.')}</p>
              : data.list.map(item => (
                <div key={item.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '11px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}><b><bdi>{item.name}</bdi></b> · {amount(item.total)}
                    <div style={{ fontSize: 12, color: 'var(--mute)', marginTop: 2 }}>
                      {item.next ? L(`Next draft ${dateWords(item.next, lang, true)}`, `المسودة التالية ${dateWords(item.next, lang, true)}`) : L('No more drafts', 'لا مسودات أخرى')}
                      {item.endMonth ? L(` · until ${monthWords(item.endMonth, lang, true)}`, ` · حتى ${monthWords(item.endMonth, lang, true)}`) : ''}
                    </div>
                  </div>
                  <span className={`pill ${item.next ? 'ok' : 'nu'}`}>{item.next ? L('Active', 'نشط') : item.status === 'Active' ? L('Finished', 'انتهى') : L('Stopped', 'متوقف')}</span>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => edit(item)}>{item.status === 'Active' ? L('Change', 'تعديل') : L('Start again', 'تشغيل من جديد')}</button>
                  {item.status !== 'Active' ? null : stopping === item.id
                    ? <button type="button" className="btn btn-secondary btn-xs" style={{ color: 'var(--crit)' }} disabled={busy} onClick={() => void send({ action: 'stop', id: item.id })}>{L('Yes, stop it', 'نعم، أوقفه')}</button>
                    : <button type="button" className="btn btn-secondary btn-xs" onClick={() => setStopping(item.id)}>{L('Stop', 'إيقاف')}</button>}
                </div>
              ))}
          {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
          {said ? <p className="rnote" role="status"><Icon name="check" /><span>{said}</span></p> : null}
        </div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={() => form ? setForm(null) : onClose()}>{form ? L('Back', 'رجوع') : L('Close', 'إغلاق')}</button>
          {form ? <button type="submit" className="btn btn-primary" disabled={busy || !form.name.trim() || !debit || debit !== credit}>{busy ? L('Saving…', 'جارٍ الحفظ…') : L('Save', 'حفظ')}</button>
            : <button type="button" className="btn btn-primary" disabled={!data} onClick={() => edit()}>{L('Add repeating journal', 'إضافة قيد متكرر')}</button>}
        </footer>
      </form>
    </div>
  );
}
