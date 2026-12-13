'use client';
import type { ReactNode } from 'react';
import type { ModuleId } from '@/types';

export interface EveryoneItem {
  id: ModuleId;
  label: string;
  icon: ReactNode;
}

interface Props {
  items: EveryoneItem[];
  selectedModule?: string;
  onOpen: (id: ModuleId) => void;
  /** Rendered under the grid: the All tools row. */
  children?: ReactNode;
}

/** Pages every employee uses, plus the way into all other tools. */
export function EveryoneTiles({ items, selectedModule, onOpen, children }: Props) {
  if (!items.length && !children) return null;
  return (
    <section className="sand-everyone" aria-labelledby="sand-everyone-title">
      <div className="sand-section-head"><span id="sand-everyone-title">Everyone</span></div>
      <div className="sand-everyone-grid">
        {items.map(item => (
          <button key={item.id} type="button" className={'sand-mini' + (selectedModule === item.id ? ' active' : '')}
            aria-label={item.label} title={item.label} onClick={() => onOpen(item.id)}>
            {item.icon}<span>{item.label}</span>
          </button>
        ))}
      </div>
      {children}
    </section>
  );
}
