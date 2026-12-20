'use client';

/* The official KPIs of a department, shown at the top of its page.
   Reads the Strategy catalogue and keeps only the KPIs owned by that
   department's approved role cards (src/data/department-strategy.ts). */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Target } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { subscribeToNavigation } from '@/lib/erp-routes';
import { departmentForModule, kpisForRoles, type StrategyStripKpi } from '@/data/department-strategy';
import { RAG_LABELS } from '@/lib/strategy-kpi-rules';
import './department-strip.css';

const getPath = () => window.location.pathname.replace(/\/$/, '') || '/';

export default function DepartmentStrategyStrip() {
  const pathname = useSyncExternalStore(subscribeToNavigation, getPath, () => '/');
  const moduleId = useMemo(() => {
    const map: Record<string, string> = {
      '/dashboard': 'dashboard', '/strategy': 'strategy', '/marketing': 'marketing', '/events': 'events',
      '/finance': 'finance', '/hr': 'hr', '/it': 'it', '/assets': 'assets', '/administration': 'administration',
      '/projects': 'projects', '/exploration': 'exploration', '/destination': 'destination',
      '/services': 'services', '/training': 'training',
    };
    return map[pathname] ?? null;
  }, [pathname]);
  const department = departmentForModule(moduleId);
  const [items, setItems] = useState<StrategyStripKpi[]>([]);

  useEffect(() => {
    if (!department) return;
    let cancelled = false;
    apiJson<{ items: StrategyStripKpi[] }>('/api/strategy/kpis')
      .then(data => { if (!cancelled) setItems(Array.isArray(data.items) ? data.items : []); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, [department]);

  const kpis = useMemo(() => kpisForRoles(items, department?.roles ?? []).slice(0, 4), [items, department]);

  if (!department || kpis.length === 0) return null;

  return (
    <section className="dept-strip" aria-label={`Official KPIs for ${department.label}`}>
      <header>
        <Target size={16} aria-hidden="true" />
        <b>Official KPIs · {department.label}</b>
        <span>from the approved role cards</span>
        <a href="/strategy/kpis-catalogue">Open KPI catalogue <ArrowRight size={13} aria-hidden="true" /></a>
      </header>
      <div className="dept-strip-row">
        {kpis.map((kpi, index) => {
          const tone = String(kpi.rag || 'nu');
          const target = Number(kpi.targetValue) || 0;
          return (
            <article key={index} className={`dept-strip-kpi ${tone}`}>
              <span className={`dot ${tone}`} aria-hidden="true" />
              <b>{String(kpi.name || '')}</b>
              <small>
                {target > 0
                  ? `${Number(kpi.currentValue) || 0} / ${target} · ${Number(kpi.achievementPct) || 0}%`
                  : 'No target set'}
                {' · '}{RAG_LABELS[tone as keyof typeof RAG_LABELS] || 'No reading'}
              </small>
            </article>
          );
        })}
      </div>
    </section>
  );
}
