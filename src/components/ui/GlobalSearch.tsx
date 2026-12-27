'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import { departmentViews } from '@/components/layout/Sidebar';
import { getAllowedModules, NAV_ITEMS } from '@/data/constants';
import { ORGANIZATION_SIDEBAR_VIEWS } from '@/data/organization-navigation';
import { WORKSPACE_SIDEBAR_VIEWS, workspaceModule } from '@/data/workspace-navigation';
import { shellAr } from '@/i18n/shell-ar';
import { apiFetch } from '@/lib/api-client';
import { modulePath, navigateTo } from '@/lib/erp-routes';
import { readHiddenModules } from '@/lib/hidden-modules';
import type { ModuleId } from '@/types';
import styles from './GlobalSearch.module.css';

type Result = { id: string; title: string; module: string; type: string; subtitle?: string; url: string };

/** Every page this person may open, with the group it is under. The menu keeps the same list. */
function pagesOf(user: { dept: string; role: string } | null): Result[] {
  if (!user) return [];
  const hidden = readHiddenModules();
  const allowed = getAllowedModules(user.dept, user.role).filter(id => !hidden.includes(id));
  const page = (title: string, group: string, url: string): Result => ({ id: 'page:' + url, title, module: 'Pages', type: 'page', subtitle: group, url });
  const inside = (links: { label: string; href: string; id: string; children: unknown[] }[], group: string): Result[] => links.filter(link => !hidden.includes(link.id as ModuleId) && link.id !== 'projects-workflow').flatMap(link => [
    ...(link.href ? [page(link.label, group, link.href)] : []), ...inside(link.children as typeof links, group),
  ]);
  const list = [
    ...WORKSPACE_SIDEBAR_VIEWS.filter(view => view.id === 'my-work' || allowed.includes(workspaceModule(view))).map(view => page(view.label, 'My workspace', view.href)),
    ...NAV_ITEMS.filter(item => allowed.includes(item.id) && item.id !== 'hr-announcements').flatMap(item => [
      page(ORGANIZATION_SIDEBAR_VIEWS.find(view => view.id === item.id)?.label ?? item.label, item.group === 'main' ? 'Departments' : 'Tools & Services', modulePath(item.id)), ...inside(departmentViews[item.id] ?? [], item.label),
    ]),
  ];
  return list.filter((one, i) => list.findIndex(other => other.url === one.url) === i);
}

export default function GlobalSearch() {
  const { currentUser, lang } = useERP();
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

  const pages = useMemo(() => pagesOf(currentUser), [currentUser]);
  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    if (wanted.length < 2) return [];
    return [...pages.filter(page => [page.title, shellAr(page.title)].some(name => name?.toLowerCase().includes(wanted))).slice(0, 8), ...results];
  }, [pages, results, query]);
  const [at, setAt] = useState(0);
  useEffect(() => { setAt(0); }, [query]);
  const go = (result: Result) => { navigateTo(result.url); setOpen(false); };
  const press = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && shown[at]) { e.preventDefault(); go(shown[at]); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || !shown.length) return;
    e.preventDefault();
    const next = (at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
    setAt(next);
    document.getElementById('search-result-' + next)?.scrollIntoView?.({ block: 'nearest' });
  };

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
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={press} placeholder="Search pages, my work, requests and records…" aria-label="Search query" role="combobox" aria-expanded={shown.length > 0} aria-controls="search-results" aria-activedescendant={shown.length ? 'search-result-' + at : undefined} />
          {loading && <LoaderCircle size={16} className={styles.spin} />}
          <button onClick={() => setOpen(false)} aria-label="Close search"><X size={16} /></button>
        </div>
        <div className={styles.results} id="search-results" role="listbox" aria-label="Search results">
          {query.trim().length < 2 && <p className={styles.hint}>Type at least 2 letters. You find pages, your own work, and the records you may see.</p>}
          {query.trim().length >= 2 && !loading && shown.length === 0 && <p className={styles.hint}>Nothing found. Try another word or a number.</p>}
          {shown.map((r, i) => (
            <div key={r.id} role="presentation">
              {r.module !== shown[i - 1]?.module && <h4 className={styles.heading}>{r.module}</h4>}
              <button type="button" id={'search-result-' + i} role="option" aria-selected={i === at} className={styles.result + (i === at ? ' ' + styles.current : '')} onMouseEnter={() => setAt(i)} onClick={() => go(r)}>
                <span>
                  <strong data-no-translate={r.type === 'page' ? undefined : true}>{r.title}</strong>
                  {r.subtitle && <small>{r.subtitle}</small>}
                </span>
                <ArrowRight size={14} aria-hidden="true" className={lang === 'ar' ? styles.flip : undefined} />
              </button>
            </div>
          ))}
        </div>
        <div className={styles.footer}>
          <span>Arrow keys move · Enter opens · Esc closes</span>
        </div>
      </div>
    </div>
  );
}