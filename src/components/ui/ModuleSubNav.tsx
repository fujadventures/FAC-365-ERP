'use client';

import { createPortal } from 'react-dom';
import { usePageLineSlot } from '@/components/ui/PageActionBar';

/**
 * The one tab bar a centre shows under the module pill strip: same chip as
 * every other Finance filter, so a screen never paints two navigation bars.
 * On a screen with an action line the chips join it; only a screen without one
 * keeps the strip as its own row.
 */
export function ModuleSubNav({ label, tabs, active, onSelect }: {
  label: string;
  tabs: readonly { id: string; label: string }[];
  active: string;
  onSelect: (id: string) => void;
}) {
  const line = usePageLineSlot('nav');
  const chips = tabs.map(t => (
    <button
      key={t.id}
      type="button"
      className="btn-sm fin-chip"
      aria-pressed={active === t.id}
      onClick={() => onSelect(t.id)}
    >
      {t.label}
    </button>
  ));
  if (line) {
    return createPortal(<span className="pa-chips" role="group" aria-label={label}>{chips}</span>, line.mount);
  }
  return <nav className="fin-filters" role="group" aria-label={label}>{chips}</nav>;
}

export default ModuleSubNav;
