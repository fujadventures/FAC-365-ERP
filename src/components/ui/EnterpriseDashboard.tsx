'use client';
/* FAC360 Enterprise Dashboard Shell — reusable premium department dashboard.
   Wraps a department's real KPI deck + work charts with a consistent structure:
   header subtitle, KPI deck, operational charts, pending actions and quick actions.
   Each department supplies its own sources, quick actions and pending list. */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ClipboardCheck, Lightbulb, Sparkles } from 'lucide-react';
import { GlassPanel } from '@/components/glassyui/glass-panel';
import { GlassButton } from '@/components/glassyui/glass-button';
import { useERP } from '@/context/ERPContext';
import { getAllowedModules } from '@/data/constants';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { readHiddenModules } from '@/lib/hidden-modules';
import { pickAlert } from '@/lib/dashboard-alert';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import DepartmentWorkCharts from '@/components/ui/DepartmentWorkCharts';
import { buildDepartmentMetrics, dubaiDate, type KpiSources } from '@/lib/department-kpis';
import { buildDepartmentInsights } from '@/lib/insights';
import styles from './EnterpriseDashboard.module.css';

export type DashboardAction = { label: string; icon?: React.ReactNode; onClick?: () => void; primary?: boolean; tone?: 'teal' | 'orange' | 'green' | 'red' | 'ghost' };
export type PendingItem = {
  id: string;
  title: string;
  refNo?: string;
  owner?: string;
  submitted?: string;
  due?: string;
  priority?: string;
  status: string;
  onClick?: () => void;
};

export default function EnterpriseDashboard({
  department,
  sources,
  scope,
  description,
  pending,
  quickActions,
  openQueue,
  panels,
  compact = true,
}: {
  department: string;
  sources: KpiSources;
  scope?: string;
  description?: string;
  pending?: PendingItem[];
  quickActions?: DashboardAction[];
  openQueue?: (title: string) => boolean;
  /** Department-specific panels; when given they replace the default work chart and insights. */
  panels?: React.ReactNode;
  /** Prototype tiles: no heading row, a dot on every tile. */
  compact?: boolean;
}) {
  // Derive factual insights from the same real metrics the KPI deck computes.
  // buildDepartmentMetrics is pure, so this adds no data source and never invents figures.
  const metrics = buildDepartmentMetrics(department, sources);
  const sumBy = (re: RegExp) => metrics.filter(m => re.test(m.title)).reduce((s, m) => s + (m.value ?? 0), 0);
  const insights = buildDepartmentInsights({
    department,
    asOf: dubaiDate(),
    overdue: sumBy(/overdue/i),
    pendingApprovals: sumBy(/awaiting approval|awaiting review|pending|to approve/i),
    kpis: metrics.map(m => ({ label: m.title, value: m.value, danger: m.danger })),
  });
  const facts = insights.filter(i => i.kind === 'fact');
  const suggestions = insights.filter(i => i.kind === 'suggestion');
  const alert = pickAlert(insights, metrics);

  // "View all" follows the sidebar rule for the approvals inbox.
  const { currentUser, setActiveModule } = useERP();
  const canApprove = !!currentUser && !readHiddenModules().includes('approvals-inbox') && (
    hasOrganizationAccess(currentUser) ||
    (currentUser.role === 'Manager' && (getAllowedModules(currentUser.dept, currentUser.role) as string[]).includes('approvals-inbox'))
  );
  // Review opens the module's own queue; when the module declines the title, fall back to the matching KPI tile's detail dialog.
  const reviewAlert = (a: NonNullable<typeof alert>) => {
    if (!a.queueTitle || openQueue?.(a.queueTitle)) return;
    if (a.metricId) document.querySelector<HTMLButtonElement>(`[data-department-kpi="${a.metricId}"]`)?.click();
  };
  const toneMap = { teal: 'primary', orange: 'accent', green: 'success', red: 'danger', ghost: 'outline' } as const;
  const leadIndex = quickActions ? Math.max(0, quickActions.findIndex(a => a.primary)) : 0;

  /* Prototype header: the module's own heading (ModuleHeader display mode) gets
     the description as its subtitle and the quick actions as its right-hand
     buttons. Without a heading on the page (tests, embeds) they render inline. */
  const rootRef = useRef<HTMLDivElement>(null);
  const [head, setHead] = useState<{ actions: Element | null; text: Element | null }>({ actions: null, text: null });
  useEffect(() => {
    if (!compact) return;
    const scope = rootRef.current?.closest('#content') ?? rootRef.current?.parentElement?.parentElement ?? null;
    const heading = scope?.querySelector('.fac-module-heading');
    const text = heading?.querySelector('.fac-module-heading__text') ?? null;
    setHead({ actions: heading?.querySelector('.module-head-actions') ?? null, text: text && !text.querySelector('.fac-module-heading__subtitle') ? text : null });
  }, [compact]);
  const headTools = quickActions && quickActions.length > 0 ? (
    <div className={styles.headTools} role="group" aria-label={`${department} quick actions`}>
      {quickActions.map((action, idx) => (
        <button
          type="button"
          key={action.label}
          className={idx === leadIndex ? 'btn btn-primary' : 'btn btn-secondary'}
          onClick={action.onClick}
        >
          {action.icon}
          <span>{action.label}</span>
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div className={styles.root} ref={rootRef} data-compact={compact || undefined}>
      {compact && head.text && description && createPortal(<p className="fac-module-heading__subtitle">{description}</p>, head.text)}
      {compact && headTools && (head.actions ? createPortal(headTools, head.actions) : <div className={styles.headToolsInline}>{headTools}</div>)}
      <div>
        <DepartmentKpiDeck department={department} sources={sources} scope={scope} openQueue={openQueue} showWorkStatus={false} compact={compact} />
      </div>

      {alert && (
        <div role="status" className={styles.protoAlert} data-tone="warning">
          <span className={styles.protoAlertIcon} aria-hidden="true"><AlertTriangle size={19} /></span>
          <span className={styles.protoAlertText}>{alert.text}</span>
          {alert.queueTitle && openQueue && (
            <button type="button" className={styles.protoAlertAction} onClick={() => reviewAlert(alert)}>Review</button>
          )}
        </div>
      )}

      {pending && pending.length > 0 && (
        <section className={styles.actPanel} aria-label={`${department} pending actions`}>
          <div className={styles.actHead}>
            <h3 className={styles.actTitle}>Needs my action</h3>
            <small>{`${pending.length} ${pending.length === 1 ? 'item' : 'items'} waiting for you`}</small>
            {canApprove && (
              <button type="button" className={styles.actViewAll} onClick={() => setActiveModule('approvals-inbox')}>View all</button>
            )}
          </div>
          <div className={styles.actGrid}>
            {pending.map(item => (
              <button
                type="button"
                key={item.id}
                className={styles.actTile}
                onClick={item.onClick}
                disabled={!item.onClick}
              >
                <span className={styles.actIcon} aria-hidden="true"><ClipboardCheck size={16} /></span>
                <span className={styles.actMain}>
                  <strong>{item.title}</strong>
                  <small>{item.refNo}{item.owner ? ` · ${item.owner}` : ''}</small>
                  <span className={styles.actMeta}>
                    {item.due && <span>Due {item.due}</span>}
                    {item.priority && <span className={styles.priority} data-priority={item.priority}>{item.priority}</span>}
                    <span className={styles.status}>{item.status}</span>
                  </span>
                  {item.onClick && <span className={styles.actOpen} aria-hidden="true">Open</span>}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Department panels follow the action row, as in the prototype. */}
      {panels}

      {!panels && <div className={styles.panels}>
        <GlassPanel variant="panel" preset="standard" className={styles.panelBox}>
          <DepartmentWorkCharts department={department} sources={sources} />
        </GlassPanel>

        {!compact && facts.length > 0 && (
          <GlassPanel variant="panel" preset="standard" className={styles.panelBox}>
            <section aria-label={`${department} key insights`}>
              <div className={styles.insightHead}>
                <span className={styles.insightHeadIcon}><Lightbulb size={16} aria-hidden="true" /></span>
                <div>
                  <h3 className={styles.insightHeadTitle}>Key insights</h3>
                  <p className={styles.insightHeadSub}>Derived from this department&apos;s live records</p>
                </div>
              </div>
              <ul className={styles.insights}>
                {facts.map(i => (
                  <li key={i.id} className={styles.insight} data-severity={i.severity}>
                    <span className={styles.insightIcon}><Lightbulb size={14} aria-hidden="true" /></span>
                    <span className={styles.insightBody}>
                      <strong>{i.title}</strong>
                      <small>{i.detail}</small>
                    </span>
                    <span className={styles.insightSource} title={`Source: ${i.source} · ${i.asOf}`}>{i.metric ?? '—'}</span>
                  </li>
                ))}
                {suggestions.map(s => (
                  <li key={s.id} className={styles.insight} data-severity="suggestion">
                    <span className={styles.insightIcon}><Sparkles size={14} aria-hidden="true" /></span>
                    <span className={styles.insightBody}>
                      <strong>{s.title} <span className={styles.suggestionTag}>Suggestion</span></strong>
                      <small>{s.detail}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </GlassPanel>
        )}
      </div>}

      {!compact && quickActions && quickActions.length > 0 && (
        <section className={styles.section} aria-label={`${department} quick actions`}>
          <h3 className={styles.sectionTitle}>Quick actions</h3>
          <div className={styles.quickGrid}>
            {quickActions.map((action, idx) => idx === leadIndex ? (
              <GlassButton key={action.label} variant="primary" className={styles.quickLead} onClick={action.onClick}>
                {action.icon}
                <span>{action.label}</span>
              </GlassButton>
            ) : (
              <button
                type="button"
                key={action.label}
                className={styles.quick}
                data-tone={toneMap[action.tone ?? 'teal']}
                onClick={action.onClick}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {description && (!compact || !head.text) && (
        <p className={styles.deckDesc}>{description}</p>
      )}
    </div>
  );
}
