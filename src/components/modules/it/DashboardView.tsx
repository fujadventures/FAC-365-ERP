/*
 * IT executive dashboard — server-computed summary (/api/it?action=summary),
 * charts computed from real record sets (no fabricated figures), operational
 * panels and quick actions. Security figures only appear for authorised roles.
 */
'use client';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  useIt, useItDataset, ITBadge as B, formatMoney, daysUntil, today,
} from './shared';
import type { ITAuditEntry, ITTicket, ITChangeRequest, ITLicence, ITApplication } from './shared';
import { IT_ASSET_CATEGORIES } from '@/data/it';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


/** Simple horizontal bar chart over [label, value, color] rows (tooltips in title). */
function BarRow({ label, value, max, color, onClick }: { label: string; value: number; max: number; color: string; onClick?: () => void }) {
  const pct = max > 0 ? Math.max(0, Math.round((value / max) * 100)) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, cursor: onClick ? 'pointer' : 'default' }} onClick={onClick} title={`${label}: ${value}`}>
      <span style={{ width: 108, fontSize: 10.5, color: 'var(--text-main)', flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 14, background: 'var(--input-bg)', borderRadius: 7, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 7 }} />
      </div>
      <strong style={{ width: 28, fontSize: 11, textAlign: 'right' }}>{value}</strong>
    </div>
  );
}

function Kpi({ label, value, warn, onClick, hint }: { label: string; value: React.ReactNode; warn?: boolean; onClick?: () => void; hint?: string }) {
  return (
    <DashboardMetric data-warning={warn||undefined} className="kpi-card" style={{ textAlign: 'center', cursor: onClick ? 'pointer' : 'default', border: warn ? '2px solid #A32A22' : undefined }}
      onClick={onClick} title={hint}>
      <div data-metric-value className="kpi-value" style={{ fontSize: 19, color: warn ? '#A32A22' : undefined }}>{value}</div>
      <div data-metric-label className="kpi-label" style={{ fontSize: 9.5 }}>{label}</div>
    </DashboardMetric>
  );
}

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: string }) {
  return (
    <DashboardPanel className="card" style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <strong style={{ fontSize: 12 }}>{title}</strong>
        {action && <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{action}</span>}
      </div>
      {children}
    </DashboardPanel>
  );
}

export default function DashboardView(): React.ReactElement {
  const it = useIt();
  const [summary, setSummary] = useState<Record<string, number | string | null>>({});
  const [loadedAt, setLoadedAt] = useState<string>('');
  const [restricted, setRestricted] = useState(false);
  const audit = useItDataset<ITAuditEntry>('it_audit_log', []);

  const reload = () => {
    apiFetch('/api/it?action=summary')
      .then(r => {
        if (r.status === 403) { setRestricted(true); return null; }
        return r.ok ? r.json() : null;
      })
      .then((d: unknown) => {
        if (d && typeof d === 'object') { setSummary(d as Record<string, number | string | null>); setLoadedAt(new Date().toLocaleTimeString()); }
      })
      .catch(() => { /* dashboard shows empty states */ });
  };

  useEffect(() => { reload(); }, [restricted]); // eslint-disable-line react-hooks/exhaustive-deps

  const N = (k: string, fallback = 0): number => {
    const v = summary[k];
    if (v === null || v === undefined) return fallback;
    const n = typeof v === 'number' ? v : parseFloat(String(v));
    return Number.isFinite(n) ? n : fallback;
  };

  /* ─── Charts from real record sets ─── */
  const tickets = it.datasets.tickets.rows;
  const trend = useMemo(() => {
    // ticket creation per day over the last 14 days (real createdDate values)
    const days: string[] = [];
    for (let i = 13; i >= 0; i--) days.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
    return days.map(d => [d.slice(5), tickets.filter(t => (t.createdDate || '').slice(0, 10) === d).length] as const);
  }, [tickets]);

  const projects = useItProjectsSnapshot();
  const assetRows = useItAssetSnapshot();
  const apps = it.datasets.apps.rows as ITApplication[];
  const licences = it.datasets.licences.rows as ITLicence[];
  const changes = it.datasets.changes.rows as ITChangeRequest[];

  /* ─── Budget (same localStorage store the EnterpriseBudgetModule maintains) ─── */
  const budget = useMemo(() => {
    let approved = 0, allocated = 0;
    try {
      const arr = JSON.parse(localStorage.getItem('fin_budgets_v2') || '[]') as { department?: string; amount?: number; approved?: boolean; budget?: number }[];
      (Array.isArray(arr) ? arr : []).filter(b => (b.department || '') === 'IT').forEach(b => {
        allocated += Number(b.amount || b.budget || 0);
        if (b.approved) approved += Number(b.amount || b.budget || 0);
      });
    } catch { /* no budget store → zeros */ }
    return { approved, allocated };
  }, [loadedAt]);

  const openChanges = changes.filter(c => !['Closed', 'Cancelled', 'Completed', 'Failed'].includes(c.status));
  const upcomingChanges = openChanges
    .filter(c => c.plannedStart && (daysUntil(c.plannedStart.slice(0, 10)) || 0) >= -0 && (daysUntil(c.plannedStart.slice(0, 10)) || 0) <= 14)
    .sort((a, b) => (a.plannedStart || '').localeCompare(b.plannedStart || ''));
  const unassigned = tickets.filter(t => !t.assignee && !['Resolved', 'Closed', 'Cancelled'].includes(t.status));
  const critical = tickets.filter(t => t.priority === 'Critical' && !['Resolved', 'Closed', 'Cancelled'].includes(t.status));
  const slaSoon = tickets.filter(t => t.dueDate && !['Resolved', 'Closed', 'Cancelled'].includes(t.status)
    && (daysUntil(t.dueDate.slice(0, 10)) || 99) >= 0 && (daysUntil(t.dueDate.slice(0, 10)) || 99) <= 2);
  const maintDue = assetRows.filter(a => a.nextMaint && (daysUntil(a.nextMaint) || 99) <= 0);
  const warrantySoon = assetRows.filter(a => a.warrantyEnd && (daysUntil(a.warrantyEnd) || 99) >= 0 && (daysUntil(a.warrantyEnd) || 99) <= 60);
  const licenceSoon = licences.filter(l => l.renewalDate && (daysUntil(l.renewalDate) || 99) >= 0 && (daysUntil(l.renewalDate) || 99) <= 30);
  const maxTrend = Math.max(1, ...trend.map(t => t[1]));

  return (
    <DashboardSurface><div>
      {restricted && (
        <div className="badge badge-gold" style={{ display: 'block', padding: 8, marginBottom: 12 }}>
          Security KPIs are restricted to authorised IT/Security personnel. Service desk, project and asset figures remain available.
        </div>
      )}

      <DepartmentKpiDeck department="IT" sources={{tickets,openTickets:tickets.filter(r=>!['Resolved','Closed','Cancelled'].includes(r.status)),priorityTickets:tickets.filter(r=>['High','Critical'].includes(r.priority)&&!['Resolved','Closed','Cancelled'].includes(r.status)),projects:projects.rows,licences,vulnerabilities:it.isSecurityRole&&!restricted?it.datasets.vulns.rows:undefined,accessRequests:it.isSecurityRole&&!restricted?it.datasets.accessReqs.rows:undefined}}/>



      {/* Department chart: service desk volume */}
      {tickets.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <Panel title="Ticket Volume (14 days)">
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 90 }}>
              {trend.map(([d, n]) => (
                <div key={d} title={`${d}: ${n} ticket(s)`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
                  {n > 0 && <div style={{ fontSize: 8, textAlign: 'center', color: '#005172' }}>{n}</div>}
                  <div style={{ height: `${Math.max(3, (n / maxTrend) * 78)}px`, background: n > 0 ? '#005172' : 'var(--input-bg)', borderRadius: 2 }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8.5, color: 'var(--text-sub)', marginTop: 4 }}>
              <span>{trend[0]?.[0]}</span><span>today</span>
            </div>
          </Panel>
        </div>
      )}

      {/* Action lists */}
      {(critical.length > 0 || slaSoon.length > 0 || licenceSoon.length > 0) && (
        <MoreAnalysis>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, marginBottom: 12 }}>
            {critical.length > 0 && (
              <Panel title={`Critical Tickets Requiring Attention (${critical.length})`}>
                {critical.slice(0, 5).map((t: ITTicket) => (
                  <div key={t.id} style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }}>{t.id} · {t.title}</span>
                    <span style={{ color: 'var(--text-sub)', flexShrink: 0 }}>{t.assignee || 'Unassigned'}</span>
                  </div>
                ))}
              </Panel>
            )}
            {slaSoon.length > 0 && (
              <Panel title={`SLA Deadlines Approaching (${slaSoon.length})`} action="≤ 2 days">
                {slaSoon.slice(0, 5).map((t: ITTicket) => (
                  <div key={t.id} style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <span>{t.id}</span><span>due {t.dueDate?.slice(0, 10)}</span>
                  </div>
                ))}
              </Panel>
            )}
            {licenceSoon.length > 0 && (
              <Panel title={`Upcoming Licence Renewals (${licenceSoon.length})`} action="≤ 30 days">
                {licenceSoon.slice(0, 5).map(l => (
                  <div key={l.id} style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <span>{l.name}</span><span>{l.renewalDate} ({daysUntil(l.renewalDate)}d)</span>
                  </div>
                ))}
              </Panel>
            )}
          </div>
        </MoreAnalysis>
      )}

    </div></DashboardSurface>
  );
}

/* ─── Local snapshots for charts (supplement the host datasets) ─── */
export function useItProjectsSnapshot(): { rows: { id: string; name: string; status: string; progress: number; budget: number; spent: number; endDate?: string; riskLevel?: string }[]; util: number } {
  const host = useIt();
  const [rows, setRows] = useState<{ id: string; name: string; status: string; progress: number; budget: number; spent: number; endDate?: string; riskLevel?: string }[]>([]);
  useEffect(() => {
    apiFetch('/api/data?table=projects')
      .then(r => r.ok ? r.json() : [])
      .then((d: unknown) => {
        if (Array.isArray(d)) setRows((d as Record<string, unknown>[]).map(r => ({
          id: String(r.id || ''), name: String(r.name || ''), status: String(r.status || ''),
          progress: Number(r.progress || 0), budget: Number(r.approvedBudget || r.budget || 0),
          spent: Number(r.actualBudget || r.spent || 0), endDate: String(r.endDate || ''),
          riskLevel: String(r.riskLevel || ''),
        })));
      })
      .catch(() => { /* empty state */ });
  }, [host.currentUser?.username]);
  const approved = rows.reduce((s, r) => s + r.budget, 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  return { rows, util: approved > 0 ? Math.round((spent / approved) * 100) : 0 };
}

interface AssetSnap { id: string; name: string; cat: string; status: string; condition: string; nextMaint?: string; warrantyEnd?: string; assignedEmp: string; }
export function useItAssetSnapshot(): AssetSnap[] {
  const host = useIt();
  const [rows, setRows] = useState<AssetSnap[]>([]);
  useEffect(() => {
    apiFetch('/api/data?table=assets')
      .then(r => r.ok ? r.json() : [])
      .then((d: unknown) => {
        if (Array.isArray(d)) {
          setRows((d as Record<string, unknown>[])
            .filter(r => String(r.dept || '') === 'IT')
            .map(r => ({
              id: String(r.id || ''), name: String(r.name || ''), cat: String(r.cat || ''),
              status: String(r.status || ''), condition: String(r.condition || ''),
              nextMaint: r.nextMaint ? String(r.nextMaint) : undefined,
              warrantyEnd: r.warrantyEnd ? String(r.warrantyEnd) : undefined,
              assignedEmp: String(r.assignedEmp || ''),
            })));
        }
      })
      .catch(() => { /* empty state */ });
  }, [host.currentUser?.username]);
  return rows;
}
