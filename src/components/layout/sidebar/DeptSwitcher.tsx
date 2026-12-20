'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Home, Building2 } from 'lucide-react';
import { DEPT_ICONS } from './DepartmentArea';

interface Props {
  /** Id of the department being viewed, or '' on Home / tools. */
  departmentId: string;
  label: string;
  /** The full department grid, shown in the Change panel. */
  grid: ReactNode;
}

/** Organisation users: one card shows where you are; Change opens every
    department in a small panel (design 4B, Dec 2026). The panel closes when
    a department is picked, on Escape, or on a click outside. */
export function DeptSwitcher({ departmentId, label, grid }: Props) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === departmentId;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenFor(null); };
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpenFor(null); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);
  const Icon = DEPT_ICONS[departmentId] ?? (departmentId ? Building2 : Home);
  return (
    <div className="g-dept" ref={box}>
      <button type="button" className="g-dept-card" aria-expanded={open} aria-controls="g-dept-panel"
        aria-label={`${label}. Change department`} onClick={() => setOpenFor(open ? null : departmentId)}>
        <span className="g-dept-icon" aria-hidden="true"><Icon size={18} /></span>
        <span className="g-dept-text"><small>Department</small><strong>{label}</strong></span>
        <span className="g-dept-change" aria-hidden="true">Change<ChevronDown size={15} /></span>
      </button>
      {open && <div id="g-dept-panel" className="g-dept-panel" onClick={e => { if ((e.target as HTMLElement).closest('button')) setOpenFor(null); }}>{grid}</div>}
    </div>
  );
}
