'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import PublicCard, { Lines } from '@/components/modules/training/PublicCard';
import { dayText } from '@/components/modules/projects/shared';

interface Answer { name: string; course: string; number: string; issued: string; expires: string; signedBy: string; outside: boolean; status: string }
const SAYS: Record<string, [string, string]> = {
  Valid: ['ok', 'This certificate is real and valid.'], 'Expiring soon': ['ok', 'This certificate is real and valid. It ends soon.'], Expired: ['cr', 'This certificate is real, but it has expired.'],
  Renewed: ['at', 'This certificate is real. A newer one has replaced it.'], Revoked: ['cr', 'This certificate was withdrawn and is not valid.'],
};

/** Opened by the QR code on a certificate. No login: it answers only for the random code that was scanned. */
export default function VerifyCertificate() {
  const { code } = useParams<{ code: string }>();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    fetch(`/api/training/verify?code=${encodeURIComponent(code)}`).then(async res => { const body = await res.json(); if (!open) return; if (res.ok) setAnswer(body); else setError(body.error || 'This certificate could not be checked.'); }).catch(() => { if (open) setError('This certificate could not be checked. Please try again.'); });
    return () => { open = false; };
  }, [code]);
  const [tone, words] = SAYS[answer?.status || ''] || ['nu', ''];
  return (
    <PublicCard title="Certificate check">
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : !answer ? <p className="muted">Checking…</p> : <>
        <p style={{ margin: '0 0 8px' }}><span className={`pill ${tone}`}>{answer.status}</span></p>
        <p role="status" style={{ margin: '0 0 14px', fontSize: 15 }}><b>{words}</b></p>
        <Lines items={[['Name', answer.name], ['Course', answer.course], ['Number', answer.number], ['Issued', dayText(answer.issued)], ['Valid until', answer.expires ? dayText(answer.expires) : 'No expiry date'], [answer.outside ? 'Issued by' : 'Signed by', answer.signedBy || '—']]} />
        <p className="fnote">Compare the name and the number with the paper. Fujairah Adventures Centre · Training</p>
      </>}
    </PublicCard>
  );
}
