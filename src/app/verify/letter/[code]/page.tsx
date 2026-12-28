'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import PublicCard, { Lines } from '@/components/modules/training/PublicCard';
import { dayText } from '@/components/modules/projects/shared';

interface Answer { number: string; date: string; signedBy: string; signedOn: string; sent: boolean }

/** Opened by the QR code on an official letter. No login: it answers only for the random code that was scanned. */
export default function VerifyLetter() {
  const { code } = useParams<{ code: string }>();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    fetch(`/api/letters/verify?code=${encodeURIComponent(code)}`)
      .then(async res => { const body = await res.json(); if (!open) return; if (res.ok) setAnswer(body); else setError(body.error || 'This letter could not be checked.'); })
      .catch(() => { if (open) setError('This letter could not be checked. Please try again.'); });
    return () => { open = false; };
  }, [code]);
  return (
    <PublicCard title="Letter check · التحقق من الخطاب">
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : !answer ? <p className="muted">Checking…</p> : <>
        <p style={{ margin: '0 0 8px' }}><span className="pill ok">Real letter</span></p>
        <p role="status" style={{ margin: '0 0 4px', fontSize: 15 }}><b>Fujairah Adventures Center signed this letter.</b></p>
        <p lang="ar" dir="rtl" style={{ margin: '0 0 14px', fontSize: 15 }}><b>وقّع مركز الفجيرة للمغامرات هذا الخطاب.</b></p>
        <Lines items={[['Letter number · رقم الخطاب', answer.number], ['Date · التاريخ', dayText(answer.date)], ['Signed by · الموقّع', answer.signedBy], ['Signed on · تاريخ التوقيع', dayText(answer.signedOn)]]} />
        <p className="fnote">Compare the number and the date with the paper. If they are different, the paper was changed.</p>
      </>}
    </PublicCard>
  );
}
