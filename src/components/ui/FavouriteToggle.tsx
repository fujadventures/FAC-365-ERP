'use client';
/* FAC360 — Favourite star toggle for a module/page header.
   Pins the current screen into the user's sidebar favourites (see
   WorkspaceFavourites). Uses the per-user personal-workspace service. */
import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import { readWorkspace, toggleFavourite } from '@/lib/personal-workspace';
import type { ModuleId } from '@/types';

export default function FavouriteToggle({ moduleId, label }: { moduleId: ModuleId; label?: string }) {
  const { currentUser } = useERP();
  const user = currentUser?.username || currentUser?.id || 'anon';
  const [fav, setFav] = useState(false);

  useEffect(() => { setFav(readWorkspace(user).favourites.includes(moduleId)); }, [user, moduleId]);

  const toggle = () => { setFav(toggleFavourite(user, moduleId).includes(moduleId)); };

  return (
    <button
      type="button"
      className="icon-btn"
      aria-pressed={fav}
      aria-label={fav ? `Remove ${label || moduleId} from favourites` : `Add ${label || moduleId} to favourites`}
      title={fav ? 'Remove from favourites' : 'Add to favourites'}
      onClick={toggle}
    >
      <Star size={16} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  );
}
