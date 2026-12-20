'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { SystemUser } from '@/types';

type Covered = Pick<SystemUser, 'username' | 'name' | 'role' | 'dept'>;
const EMPTY: Covered[] = [];

/**
 * The people whose approvals the signed-in user covers today (out of office).
 * The server is the authority; this only decides which screens and buttons to show.
 */
export function useCoveringFor(username?: string | null): SystemUser[] {
  return useCoveringState(username).list;
}

/** Same, plus whether the answer has arrived (so a redirect can wait for it). */
export function useCoveringState(username?: string | null): { list: SystemUser[]; loaded: boolean } {
  const [list, setList] = useState<Covered[]>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!username) { setList(EMPTY); setLoaded(false); return; }
    let live = true;
    // Promise.resolve: a mocked or unavailable client must not break the screen.
    Promise.resolve().then(() => apiFetch('/api/approvals/delegations'))
      .then(r => (r && r.ok ? r.json() : {}) as Promise<{ coveringProfiles?: Covered[] }>)
      .then(d => {
        if (!live) return;
        const next: Covered[] = Array.isArray(d?.coveringProfiles) ? d.coveringProfiles : EMPTY;
        setList(prev => prev.map(p => p.username).join('|') === next.map(p => p.username).join('|') ? prev : (next.length ? next : EMPTY));
        setLoaded(true);
      })
      .catch(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [username]);
  return { list: list as SystemUser[], loaded };
}
