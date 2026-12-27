'use client';

import { useEffect, useRef, useState } from 'react';
import type { Decision } from '@/lib/approval-inbox';
import { apiJson } from '@/lib/api-client';

/**
 * Approve, return or reject without leaving the dashboard. It sends the owning
 * module's own call, the same one the Approvals Inbox sends, so that module
 * still checks who may decide. A person decides one item at a time.
 */
export interface Deciding { title: string; meta: string; go: string; decide: Decision }
type How = 'approve' | 'back' | 'reject';
const DONE: Record<How, string> = { approve: 'Approved', back: 'Returned', reject: 'Rejected' };
export const RESULT_AR: Record<string, string> = { Approved: 'اعتُمد', Returned: 'أُعيد', Rejected: 'رُفض' };

export default function DecisionDialog({ item, ar, onClose, onDone, onOpen }: { item: Deciding; ar: boolean; onClose: () => void; onDone: (result: string) => void; onOpen: (to: string) => void }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const box = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);
  const operation = useRef(crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const dialog = box.current; if (dialog?.showModal) dialog.showModal(); else dialog?.setAttribute('open', ''); }, []);

  const { decide } = item;
  const send = async (how: How) => {
    if (sending.current) return;
    const words = reason.trim();
    if (how !== 'approve' && !words) { setError(t('Write the reason first.', 'اكتب السبب أولًا.')); field.current?.focus(); return; }
    sending.current = true; setBusy(true); setError('');
    try {
      await apiJson(decide.url, { method: decide.method || 'POST', body: JSON.stringify({ operationId: operation.current, ...decide[how], ...(words ? { [decide.reasonKey || 'reason']: words } : {}) }) });
      onDone(DONE[how]);
    } catch (cause) {
      sending.current = false; setBusy(false);
      setError(cause instanceof Error && cause.message ? cause.message : t('This could not be saved. Please try again.', 'تعذّر الحفظ. حاول مرة أخرى.'));
    }
  };

  return (
    <dialog ref={box} className="h-dlg" aria-labelledby="h-dlg-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
      <h2 id="h-dlg-title">{item.title}</h2>
      {item.meta && <p className="h-mute">{item.meta}</p>}
      <label className="h-fld">{decide.back || decide.reject ? t('Reason (needed to return or reject)', 'السبب (مطلوب للإعادة أو الرفض)') : t('Note (optional)', 'ملاحظة (اختيارية)')}
        <textarea ref={field} rows={3} maxLength={500} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label>
      {error && <p className="h-err" role="alert">{error}</p>}
      <div className="h-dlg-ft">
        <button type="button" className="h-link" disabled={busy} onClick={() => onOpen(item.go)}>{t('Open the record', 'افتح السجل')}</button>
        <span className="h-grow" />
        <button type="button" className="h-btn" disabled={busy} onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
        {decide.reject && <button type="button" className="h-btn h-no" disabled={busy} onClick={() => void send('reject')}>{t('Reject', 'رفض')}</button>}
        {decide.back && <button type="button" className="h-btn" disabled={busy} onClick={() => void send('back')}>{t('Return', 'إعادة')}</button>}
        <button type="button" className="h-btn h-yes" disabled={busy} aria-busy={busy} onClick={() => void send('approve')}>{t('Approve', 'اعتماد')}</button>
      </div>
    </dialog>
  );
}
