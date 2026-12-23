'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ClientApp from '@/app/ClientApp';
import ScanCard from '@/components/modules/assets/ScanCard';
import { useERP } from '@/context/ERPContext';

/** The address inside every printed QR code. It asks for a login first, then shows the asset. */
export default function AssetQRView() {
  const { loggedIn } = useERP();
  const { assetId } = useParams<{ assetId: string }>();
  // Kept from the first render: signing in may change the address bar.
  const [code] = useState(() => { try { return decodeURIComponent(assetId); } catch { return assetId; } });
  if (!loggedIn) return <ClientApp />;
  return (
    <main style={{ minHeight: '100vh', background: '#fff', padding: '20px 20px 40px 38px' }}>
      <p style={{ maxWidth: 620, margin: '0 auto 16px' }}><Link href="/">Open the ERP</Link></p>
      <ScanCard code={code} />
    </main>
  );
}
