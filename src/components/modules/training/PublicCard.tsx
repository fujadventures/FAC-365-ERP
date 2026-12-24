'use client';

import type { ReactNode } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';

/** The small page a phone opens from a QR code or a link: logo, one card, nothing of the ERP. */
export default function PublicCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main style={{ minHeight: '100vh', background: '#fff', padding: '24px 24px 40px 28px' }}>
      <ProtoV2 label={title}>
        <div style={{ width: '100%', maxWidth: 520, margin: '0 auto', display: 'grid', gap: 16 }}>
          <img src="/brand/fac-logo.png" alt="Fujairah Adventures" style={{ height: 84, width: 'auto', margin: '0 auto' }} />
          <h1 style={{ fontSize: 22, margin: 0, textAlign: 'center' }}>{title}</h1>
          <section className="pn" style={{ margin: 0 }}>{children}</section>
        </div>
      </ProtoV2>
    </main>
  );
}
export function Lines({ items }: { items: [string, string][] }) {
  return <>{items.map(([label, value]) => <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '10px 0', borderTop: '1px solid var(--line)', fontSize: 14 }}><span style={{ color: 'var(--mute)', flex: 'none' }}>{label}</span><b style={{ textAlign: 'end', fontWeight: 500 }}><bdi>{value}</bdi></b></div>)}</>;
}
