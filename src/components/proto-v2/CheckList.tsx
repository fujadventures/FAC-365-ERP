'use client';

import { useId, type ReactNode } from 'react';
import Icon from './icons';
import type { Tone } from './types';

/*
 * A list of things that must be finished: a bar with how far it is, and one
 * line for each thing with a tick, what is open and where to finish it.
 * Used by the month-end close and by "Ready for the day" of an event.
 */

const COLOUR: Partial<Record<Tone, string>> = { ok: 'var(--moss)', at: 'var(--sun)', cr: 'var(--crit)' };

export function ProgressLine({ before, share, text, tone, label }: { before?: ReactNode; share: number; text: ReactNode; tone: Tone; label: string }) {
  const percent = Math.max(0, Math.min(100, Math.round(share)));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '2px 0 12px', fontSize: 14 }}>
      {before ? <b>{before}</b> : null}
      <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} style={{ flex: 1, height: 9, borderRadius: 9, background: 'var(--line)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${percent}%`, borderRadius: 9, background: COLOUR[tone] || 'var(--ocean)' }} />
      </div>
      <b>{text}</b>
    </div>
  );
}

export interface CheckLine {
  done: boolean; name: string; detail: ReactNode; chip: string; tone: Tone;
  open?: { label: string; run: () => void };
  /** Without it the tick only shows the state. */
  tick?: { checked: boolean; disabled?: string; run: (checked: boolean) => void };
}
export function CheckRow({ done, name, detail, chip, tone, open, tick }: CheckLine) {
  const id = useId();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderTop: '1px solid var(--line)' }}>
      {tick ? (
        <input type="checkbox" checked={tick.checked} disabled={!!tick.disabled} title={tick.disabled} aria-labelledby={`${id}n`} aria-describedby={`${id}d`} onChange={e => tick.run(e.target.checked)}
          style={{ width: 22, height: 22, flex: 'none', margin: 0, accentColor: 'var(--moss)', cursor: tick.disabled ? 'not-allowed' : 'pointer' }} />
      ) : (
        <span aria-hidden="true" style={{ width: 22, height: 22, flex: 'none', borderRadius: 7, display: 'grid', placeItems: 'center', color: '#fff', border: `2px solid ${done ? 'var(--moss)' : 'var(--mute)'}`, background: done ? 'var(--moss)' : 'transparent' }}>
          {done ? <Icon name="check" size={13} /> : null}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0, fontSize: 13, overflowWrap: 'anywhere' }}>
        <b id={`${id}n`}>{name}</b>
        <div id={`${id}d`} style={{ fontSize: 12, color: 'var(--mute)', marginTop: 2 }}>{detail}</div>
      </div>
      {open ? <button type="button" onClick={open.run} aria-label={`${open.label}: ${name}`} style={{ border: 0, background: 'none', padding: '6px 4px', font: 'inherit', fontSize: 12, fontWeight: 700, color: 'var(--ocean)', cursor: 'pointer' }}>{open.label}</button> : null}
      <span className={`pill ${tone}`}>{chip}</span>
    </div>
  );
}
