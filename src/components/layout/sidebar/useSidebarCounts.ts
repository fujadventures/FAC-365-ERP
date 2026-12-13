'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

/** Counts for the sidebar tiles. They load after the sidebar is on screen and
    never block it: any failure leaves the count empty (null). */
export function useSidebarCounts(opts: { approvals: boolean }): { approvals: number | null } {
  const [approvals, setApprovals] = useState<number | null>(null);
  useEffect(() => {
    if (!opts.approvals) { setApprovals(null); return; }
    let cancelled = false;
    apiFetch('/api/approvals/inbox')
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => { if (!cancelled) setApprovals(d && typeof d.waitingOnMe === 'number' ? d.waitingOnMe : null); })
      .catch(() => { if (!cancelled) setApprovals(null); });
    return () => { cancelled = true; };
  }, [opts.approvals]);
  return { approvals };
}
