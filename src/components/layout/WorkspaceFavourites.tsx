'use client';
/* FAC360 — Sidebar personal shortcuts: pinned favourites + recently viewed.
   Backed by the per-user personal-workspace service. Renders NOTHING when the
   user has no favourites or history, so it never adds noise or shifts the
   default navigation. Items are buttons (not links) so they never collide with
   the page-link registry or its tests. */
import { useEffect, useState } from 'react';
import { Star, History } from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import { readWorkspace } from '@/lib/personal-workspace';
import { NAV_ITEMS, findNavItem } from '@/data/constants';
import type { ModuleId } from '@/types';

function labelFor(id: string): string {
  return findNavItem(id)?.label || id;
}

export default function WorkspaceFavourites({ onSelect }: { onSelect: (moduleId: string) => void }) {
  const { currentUser } = useERP();
  const user = currentUser?.username || currentUser?.id || 'anon';
  const [ws, setWs] = useState(() => readWorkspace(user));

  // Re-read when the signed-in user changes.
  useEffect(() => { setWs(readWorkspace(user)); }, [user]);

  // Re-read live whenever favourites/recent change anywhere in the app.
  useEffect(() => {
    const handler = () => setWs(readWorkspace(user));
    window.addEventListener('fac:workspace-change', handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('fac:workspace-change', handler);
      window.removeEventListener('storage', handler);
    };
  }, [user]);

  const favourites = ws.favourites.filter(id => NAV_ITEMS.some(n => n.id === id || n.children?.some(c => c.id === id)));
  const recent = ws.recentlyViewed.filter(r => Boolean(findNavItem(r.module)));

  if (!favourites.length && !recent.length) return null;

  return (
    <div className="rail-personal" aria-label="Favourite and recent pages">
      {favourites.length > 0 && (
        <div className="rail-context-section" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Star size={12} aria-hidden="true" /> Favourites
        </div>
      )}
      {favourites.map(id => (
        <button key={'fav-' + id} type="button" className="rail-page-link" onClick={() => onSelect(id)}>
          <Star size={15} aria-hidden="true" />
          <span>{labelFor(id)}</span>
        </button>
      ))}
      {recent.length > 0 && (
        <div className="rail-context-section" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <History size={12} aria-hidden="true" /> Recently viewed
        </div>
      )}
      {recent.slice(0, 5).map(r => (
        <button key={'recent-' + r.module + r.id} type="button" className="rail-page-link" onClick={() => onSelect(r.module as ModuleId)}>
          <History size={15} aria-hidden="true" />
          <span>{r.title || labelFor(r.module)}</span>
        </button>
      ))}
    </div>
  );
}
