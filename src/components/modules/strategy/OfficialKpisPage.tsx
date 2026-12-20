'use client';

/* A department's official KPIs, opened from its sidebar menu
   (/finance/official-kpis, or /official-kpis for the Director).
   Each approved role card of the department with its KPIs, and the KPI's
   status from the Strategy catalogue when the Strategy office tracks it. */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Target } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { departmentForModule } from '@/data/department-strategy';
import { kpiCode, normalizeKpiText, RAG_LABELS, type RagTone } from '@/lib/strategy-kpi-rules';
import type { JobDocument } from '@/lib/job-description-tree';
import './department-strip.css';

interface CatalogueKpi { code?: string; targetValue?: unknown; currentValue?: unknown; achievementPct?: unknown; rag?: string; unit?: string }

/** The department module a path's official-KPI page belongs to, or null. */
export function officialKpisModule(pathname: string): string | null {
  const path = pathname.replace(/\/$/, '');
  if (path === '/official-kpis') return 'dashboard';
  const match = /^\/([a-z-]+)\/official-kpis$/.exec(path);
  return match && departmentForModule(match[1]) ? match[1] : null;
}

export default function OfficialKpisPage({ moduleId }: { moduleId: string }) {
  const department = departmentForModule(moduleId);
  const [cards, setCards] = useState<JobDocument[]>([]);
  const [catalogue, setCatalogue] = useState<CatalogueKpi[]>([]);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    Promise.all([
      apiJson<{ documents: JobDocument[] }>('/api/hr/job-descriptions').catch(() => ({ documents: [] })),
      apiJson<{ items: CatalogueKpi[] }>('/api/strategy/kpis').catch(() => ({ items: [] })),
    ]).then(([jd, kpis]) => {
      if (cancelled) return;
      setCards(jd.documents || []);
      setCatalogue(Array.isArray(kpis.items) ? kpis.items : []);
    }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [moduleId]);

  const byCode = useMemo(() => new Map(catalogue.map(kpi => [String(kpi.code || ''), kpi])), [catalogue]);
  const roles = useMemo(() => (department?.roles ?? [])
    .map(title => cards.find(card => card.title === title))
    .filter((card): card is JobDocument => !!card), [cards, department]);
  const total = roles.reduce((sum, card) => sum + card.kpis.length, 0);

  if (!department) return null;

  return (
    <div className="okpi">
      <section className="okpi-head">
        <span className="okpi-icon" aria-hidden="true"><Target size={24} /></span>
        <div>
          <h1>Official KPIs · {department.label}</h1>
          <p>From the approved role cards · {roles.length} roles · {total} KPIs</p>
        </div>
        <a className="okpi-link" href="/strategy/kpis-catalogue">Open KPI catalogue <ArrowRight size={13} aria-hidden="true" /></a>
      </section>

      {busy && <p className="okpi-note">Loading…</p>}
      {!busy && roles.length === 0 && <p className="okpi-note">No role card is assigned to this department yet.</p>}

      {roles.map(card => (
        <section key={card.code} className="dept-strip okpi-role">
          <header>
            <b dir="rtl" lang="ar">{card.title}</b>
            <span>{card.code} · {card.kpis.length} KPIs</span>
          </header>
          <div className="dept-strip-row okpi-row">
            {card.kpis.map((text, index) => {
              const kpi = byCode.get(kpiCode(normalizeKpiText(text)));
              const target = Number(kpi?.targetValue) || 0;
              const tone = (kpi?.rag || 'nu') as RagTone;
              return (
                <article key={index} className={`dept-strip-kpi ${tone}`}>
                  <span className={`dot ${tone}`} aria-hidden="true" />
                  <b dir="rtl" lang="ar">{text}</b>
                  <small>
                    {target > 0
                      ? `${Number(kpi?.currentValue) || 0} / ${target}${kpi?.unit === '%' ? '%' : ''} · ${Number(kpi?.achievementPct) || 0}%`
                      : 'No target set'}
                    {' · '}{RAG_LABELS[tone] || 'No reading'}
                  </small>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
