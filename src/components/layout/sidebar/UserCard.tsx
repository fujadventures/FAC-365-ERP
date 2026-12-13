'use client';
import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, LogOut, Moon, Sun, Languages } from 'lucide-react';

interface Props {
  name: string;
  role: string;
  darkMode: boolean;
  lang: string;
  onLogout: () => void;
  onToggleDark: () => void;
  onToggleLang: () => void;
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || 'U';

export function UserCard({ name, role, darkMode, lang, onLogout, onToggleDark, onToggleLang }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);
  const act = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div className="sand-user" ref={ref}>
      <span className="sand-avatar" aria-hidden="true">{initials(name)}</span>
      <div className="sand-user-text"><strong>{name}</strong><small>{role}</small></div>
      <button type="button" className="sand-user-more" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="sand-user-menu" role="menu" aria-label="Account">
          <button type="button" role="menuitem" onClick={act(onToggleDark)}>
            {darkMode ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}{darkMode ? 'Light mode' : 'Dark mode'}
          </button>
          <button type="button" role="menuitem" onClick={act(onToggleLang)}>
            <Languages size={16} aria-hidden="true" />{lang === 'ar' ? 'English' : 'العربية'}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={act(onLogout)}>
            <LogOut size={16} aria-hidden="true" />Sign out
          </button>
        </div>
      )}
    </div>
  );
}
