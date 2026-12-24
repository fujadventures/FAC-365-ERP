'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ClientApp from '@/app/ClientApp';
import PublicCard from '@/components/modules/training/PublicCard';
import { post, type Saved } from '@/components/modules/projects/shared';
import { useERP } from '@/context/ERPContext';

/** Opened by the QR code at the door of a class. It asks for a login first, then marks that person present. */
export default function CheckIn() {
  const { loggedIn, currentUser } = useERP();
  const { code: fromAddress } = useParams<{ code: string }>();
  // Kept from the first render: signing in may change the address bar.
  const [code] = useState(fromAddress);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Saved>({});
  if (!loggedIn) return <ClientApp />;
  const done = !!answer.data;
  return (
    <PublicCard title="Class check-in">
      <p style={{ margin: '0 0 14px', fontSize: 15 }}>{done ? <b role="status">{String(answer.data?.message || 'You are checked in.')}</b> : <>You are signed in as <b>{currentUser?.name}</b>.</>}</p>
      {done ? null : <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => { setBusy(true); void post('/api/training/sessions', { action: 'check-in', code }).then(result => { setAnswer(result); setBusy(false); }); }}>{busy ? 'Checking in…' : 'I am here'}</button>}
      {answer.error ? <p className="rnote cr" role="alert" style={{ marginTop: 12 }}><span>{answer.error}</span></p> : null}
      <p className="fnote" style={{ marginTop: 16 }}><Link href="/my-training" style={{ color: 'var(--ocean)', fontWeight: 700, textDecoration: 'underline' }}>Open My training</Link></p>
    </PublicCard>
  );
}
