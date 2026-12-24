'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import PublicCard, { Lines } from '@/components/modules/training/PublicCard';
import { dayText } from '@/components/modules/projects/shared';

interface Answer { kind: 'permit' | 'guide'; number: string; holder: string; type: string; sites: string; expires: string; status: string; why?: string }
const SAYS: Record<string, [string, string]> = {
  Issued: ['ok', 'is valid.'], Licensed: ['ok', 'is valid.'], 'Renewal due': ['ok', 'is valid. It ends soon.'], Expired: ['cr', 'has expired and is not valid.'], Suspended: ['cr', 'is suspended and is not valid.'], Renewed: ['at', 'was replaced by a newer one.'],
};

/** Opened by the QR code on a permit certificate or a guide card. No login: it answers only for the random code that was scanned. */
export default function CheckPermit() {
  const { code } = useParams<{ code: string }>();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    const failed = 'This code could not be checked. Please try again.';
    fetch(`/api/services/verify?code=${encodeURIComponent(code)}`).then(async res => { const body = await res.json(); if (!open) return; if (res.ok) setAnswer(body); else setError(body.error || failed); }).catch(() => { if (open) setError(failed); });
    return () => { open = false; };
  }, [code]);
  const guide = answer?.kind === 'guide';
  const [tone, words] = SAYS[answer?.status || ''] || ['cr', 'is not valid.'];
  return (
    <PublicCard title={guide ? 'Guide licence check' : 'Permit check'}>
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : !answer ? <p className="muted">Checking…</p> : <>
        <p style={{ margin: '0 0 8px' }}><span className={`pill ${tone}`}>{answer.status}</span></p>
        <p role="status" style={{ margin: '0 0 14px', fontSize: 15 }}><b>{guide ? 'This guide licence' : 'This permit'} {words}{answer.why ? ` ${answer.why}.` : ''}</b></p>
        <Lines items={[[guide ? 'Licence number' : 'Permit number', answer.number || '—'], [guide ? 'Guide' : 'Holder', answer.holder], [guide ? 'Company' : 'Type', answer.type || '—'], ['Sites', answer.sites], ['Valid until', answer.expires ? dayText(answer.expires) : '—']]} />
        <p className="fnote">Compare the name with the {guide ? 'person' : 'paper'} in front of you. Fujairah Adventures Centre · Services</p>
      </>}
    </PublicCard>
  );
}
