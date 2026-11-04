'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import styles from './GlobalSearch.module.css';

type Result = { id: string; title: string; module: string; type: string; subtitle?: string };

const MODULE_LABELS: Record<string, string> = {
  hr: 'Human Resources', finance: 'Finance', it: 'IT', projects: 'Projects',
  assets: 'Assets', marketing: 'Marketing', events: 'Events', destination: 'Destination',
  exploration: 'Exploration', training: 'Training', services: 'Services', requests: 'Requests',
  administration: 'Administration', strategy: 'Strategy', accounting: 'Accounting',
  procurement: 'Procurement', crm: 'CRM',
};

export default function GlobalSearch() {
  const { currentUser, setActiveModule } = useERP();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (!query.trim() || query.length < 2) { setResults([]); return; }
    const controller = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (r.ok) {
          const d = await r.json();
          setResults(Array.isArray(d?.results) ? d.results : []);
        } else {
          setResults([]);
        }
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(t); controller.abort(); };
  }, [query]);

  const grouped = useMemo(() => {
    const groups: Record<string, Result[]> = {};
    for (const r of results) {
      (groups[r.module] = groups[r.module] || []).push(r);
    }
    return groups;
  }, [results]);

  if (!open) {
    return (
      <button className={styles.trigger} onClick={() => setOpen(true)} aria-label="Open global search (Ctrl+K)">
        <Search size={15} />
        <span>Search ERP…</span>
        <kbd>Ctrl K</kbd>
      </button>
    );
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Global search">
      <div className={styles.panel} ref={containerRef}>
        <div className={styles.inputRow}>
          <Search size={18} />
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search employees, requests, tickets, projects…" aria-label="Search query" />
          {loading && <LoaderCircle size={16} className={styles.spin} />}
          <button onClick={() => setOpen(false)} aria-label="Close search"><X size={16} /></button>
        </div>
        <div className={styles.results}>
          {query.length < 2 && <p className={styles.hint}>Type at least 2 characters to search across modules.</p>}
          {query.length >= 2 && !loading && results.length === 0 && <p className={styles.hint}>No matching records found.</p>}
          {Object.entries(grouped).map(([mod, items]) => (
            <div key={mod} className={styles.group}>
              <h4>{MODULE_LABELS[mod] || mod}</h4>
              {items.map(r => (
                <button key={r.id} className={styles.result} onClick={() => { setActiveModule(r.module as any); setOpen(false); }}>
                  <div>
                    <strong>{r.title}</strong>
                    {r.subtitle && <small>{r.subtitle}</small>}
                  </div>
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className={styles.footer}>
          <span>↑↓ navigate · Enter open · Esc close</span>
        </div>
      </div>
    </div>
  );
}