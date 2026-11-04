'use client';
import React, { useRef, useState } from 'react';
import styles from './ResizableTable.module.css';

export type ResizableColumn = { id: string; label: string; width: number; minWidth?: number; align?: 'left' | 'center' | 'right' };
/** Excel-style widths. Resizing changes presentation only, never record data. */
export default function ResizableTable({ columns, children, ...props }: {
  columns: ResizableColumn[]; children: React.ReactNode;
} & React.TableHTMLAttributes<HTMLTableElement>) {
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const drag = useRef<{ id: string; x: number; width: number; direction: number } | null>(null);
  const width = (c: ResizableColumn) => sizes[c.id] ?? c.width;
  const resize = (c: ResizableColumn, value: number) => setSizes(previous => ({ ...previous, [c.id]: Math.min(900, Math.max(c.minWidth || 80, value)) }));
  return <table {...props} className={`${styles.table} ${props.className || ''}`} data-resizable-table style={{ ...props.style, tableLayout: 'fixed', width: columns.reduce((sum, c) => sum + width(c), 0) }}>
    <colgroup>{columns.map(c => <col key={c.id} style={{ width: width(c) }}/>)}</colgroup>
    <thead><tr>{columns.map(c => <th key={c.id} scope="col" style={{ textAlign: c.align || 'left' }}><span>{c.label}</span><span
      className={styles.handle} role="separator" tabIndex={0} aria-label={`Resize ${c.label} column`} aria-orientation="vertical" aria-valuemin={c.minWidth || 80} aria-valuemax={900} aria-valuenow={width(c)}
      title="Drag to resize · arrow keys adjust · double-click to reset"
      onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); drag.current = { id: c.id, x: e.clientX, width: width(c), direction: getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1 }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
      onPointerMove={e => { const start = drag.current; if (start?.id === c.id) resize(c, start.width + (e.clientX - start.x) * start.direction); }}
      onPointerUp={e => { drag.current = null; if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={() => resize(c, c.width)}
      onKeyDown={e => { if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return; e.preventDefault(); const direction = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1; resize(c, e.key === 'Home' ? c.width : width(c) + (e.key === 'ArrowRight' ? 1 : -1) * direction * (e.shiftKey ? 40 : 10)); }}
    /></th>)}</tr></thead>{children}
  </table>;
}
