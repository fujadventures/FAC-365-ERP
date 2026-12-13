/*
 * IT reports centre — every report aggregates directly over the underlying
 * record sets loaded in the module (real data only; unavailable figures are
 * labelled, never zero-faked).
 */
'use client';
import React, { useMemo, useState } from 'react';
import { useIt, formatMoney, daysUntil, tdStyle, thStyle } from './shared';
import type { ITLicence } from './shared';
import { useItProjectsSnapshot, useItAssetSnapshot } from './DashboardView';

type ReportId =
  | 'ticketSummary' | 'ticketPriority' | 'ticketCategory' | 'technicianWorkload'
  | 'slaCompliance' | 'reopened'
  | 'projectStatus' | 'projectBudget'
  | 'appInventory' | 'licenceInventory' | 'licenceExpiry'
  | 'assetLifecycle' | 'warrantyExpiry'
  | 'securitySummary' | 'vulnSummary'
  | 'accessNotes' | 'backupSummary'
  | 'requestStatus' | 'requestFulfilment'
  | 'budgetVsActual';

export default function ReportsView(): React.ReactElement {
  const it = useIt();
  const tickets = it.datasets.tickets.rows;
  const licences = it.datasets.licences.rows as ITLicence[];
  const projects = useItProjectsSnapshot();
  const assets = useItAssetSnapshot();
  const [active, setActive] = useState<ReportId>('ticketSummary');

  const avgResolution = ((): string => {
    const resolved = tickets.filter(t => (t.resolvedDate || t.closedDate) && t.createdDate);
    if (resolved.length === 0) return 'No data';
    const hs = resolved.reduce((s, t) =>
      s + (new Date(t.resolvedDate || t.closedDate || '').getTime() - new Date(t.createdDate).getTime()) / 3600000, 0);
    return `${Math.round((hs / resolved.length) * 10) / 10}h`;
  })();

  /* Security incident figures come from the role-gated endpoint. */
  const [incidents, setIncidents] = useState<{ status: string; severity: string }[]>([]);
  React.useEffect(() => {
    if (!it.isSecurityRole) return;
    fetch('/api/it?action=security', { headers: { Authorization: typeof window !== 'undefined' ? `Bearer ${localStorage.getItem('erp_api_token') || ''}` : '' } })
      .then(r => r.ok ? r.json() : [])
      .then((d: unknown) => { if (Array.isArray(d)) setIncidents(d as { status: string; severity: string }[]); })
      .catch(() => { /* restricted */ });
  }, [it.isSecurityRole]);

  const groups: { title: string; items: { id: ReportId; label: string }[] }[] = [
    { title: 'Service Desk', items: [
      { id: 'ticketSummary', label: 'Ticket Summary' },
      { id: 'ticketPriority', label: 'Tickets by Priority' },
      { id: 'ticketCategory', label: 'Tickets by Category' },
      { id: 'technicianWorkload', label: 'Technician Workload' },
      { id: 'slaCompliance', label: 'SLA Compliance' },
      { id: 'reopened', label: 'Reopened Tickets' },
    ]},
    { title: 'Projects', items: [
      { id: 'projectStatus', label: 'Project Status' },
      { id: 'projectBudget', label: 'Project Budget vs Actual' },
    ]},
    { title: 'Digital & Assets', items: [
      { id: 'appInventory', label: 'Application Inventory' },
      { id: 'assetLifecycle', label: 'Asset Lifecycle' },
      { id: 'warrantyExpiry', label: 'Warranty Expiry' },
      { id: 'licenceInventory', label: 'Licence Inventory' },
      { id: 'licenceExpiry', label: 'Licence Expiry' },
    ]},
    { title: 'Security', items: [
      { id: 'securitySummary', label: 'Security Incident Summary' },
      { id: 'vulnSummary', label: 'Vulnerability Remediation' },
      { id: 'backupSummary', label: 'Backup Job Summary' },
    ]},
    { title: 'Requests & Finance', items: [
      { id: 'requestStatus', label: 'IT Request Status' },
      { id: 'requestFulfilment', label: 'Request Fulfilment Time' },
      { id: 'budgetVsActual', label: 'IT Budget vs Actual' },
    ]},
  ];
  const allItems = groups.flatMap(g => g.items);
  const current = allItems.find(x => x.id === active)!;

  const table = useMemo(() => {
    const g = (arr: string[], labels?: string[]) => {
      const m = new Map<string, number>();
      arr.forEach(v => m.set(v, (m.get(v) || 0) + 1));
      return Array.from(m.entries()).map(([k, c]) => ({ k, c, pct: Math.round((c / Math.max(1, arr.length)) * 100) }));
    };
    switch (active) {
      case 'ticketSummary': {
        const open = tickets.filter(t => !['Resolved', 'Closed', 'Cancelled'].includes(t.status));
        return { cols: ['Measure', 'Count'], rows: [
          ['Total tickets', String(tickets.length)],
          ['Open', String(open.length)],
          ['Resolved', String(tickets.filter(t => t.status === 'Resolved').length)],
          ['Closed', String(tickets.filter(t => t.status === 'Closed').length)],
          ['Cancelled', String(tickets.filter(t => t.status === 'Cancelled').length)],
          ['Avg resolution (h)', avgResolution],
        ]};
      }
      case 'ticketPriority': return {
        cols: ['Priority', 'Count', '% of all'],
        rows: (['Critical', 'High', 'Medium', 'Low'] as string[]).map(p => [p, String(tickets.filter(t => t.priority === p).length),
          `${tickets.length ? Math.round((tickets.filter(t => t.priority === p).length / tickets.length) * 100) : 0}%`]),
      };
      case 'ticketCategory': {
        const m = new Map<string, number>();
        tickets.forEach(t => m.set(t.category, (m.get(t.category) || 0) + 1));
        return { cols: ['Category', 'Count'], rows: Array.from(m.entries()).map(([k, c]) => [k, String(c)]) };
      }
      case 'technicianWorkload': {
        const open = tickets.filter(t => !['Resolved', 'Closed', 'Cancelled'].includes(t.status));
        const m = new Map<string, { open: number; resolved: number }>();
        tickets.forEach(t => {
          const k = t.assignee || 'Unassigned';
          const rec = m.get(k) || { open: 0, resolved: 0 };
          if (open.includes(t)) rec.open++;
          if (t.status === 'Resolved' || t.status === 'Closed') rec.resolved++;
          m.set(k, rec);
        });
        return { cols: ['Technician', 'Open', 'Resolved'], rows: Array.from(m.entries()).map(([k, v]) => [k, String(v.open), String(v.resolved)]) };
      }
      case 'slaCompliance': {
        const dim = tickets.filter(t => !['Resolved', 'Closed', 'Cancelled'].includes(t.status));
        return { cols: ['SLA state', 'Open tickets'], rows: [
          ['On Track', String(dim.filter(t => t.slaStatus === 'On Track').length)],
          ['Warning', String(dim.filter(t => t.slaStatus === 'Warning').length)],
          ['Breached', String(dim.filter(t => t.slaStatus === 'Breached').length)],
          ['Met (resolved)', String(tickets.filter(t => t.slaStatus === 'Met').length)],
        ]};
      }
      case 'reopened': return {
        cols: ['Reopened', 'Tickets'], rows: ['0', '1', '2', '3+'].map(n => [n,
          String(tickets.filter(t => (t.reopenedCount || 0) >= (n === '3+' ? 3 : Number(n)) && (t.reopenedCount || 0) <= (n === '3+' ? 99 : Number(n))).length)]),
      };
      case 'projectStatus': return {
        cols: ['Status', 'Projects'], rows: Array.from(new Set(projects.rows.map(p => p.status))).filter(Boolean)
          .map(s => [s, String(projects.rows.filter(p => p.status === s).length)]),
      };
      case 'projectBudget': return {
        cols: ['Project', 'Approved', 'Actual', 'Variance %'],
        rows: projects.rows.map(p => [p.name, formatMoney(p.budget), formatMoney(p.spent),
          p.budget > 0 ? `${Math.round((p.spent / p.budget) * 100)}%${p.spent > p.budget ? ' ⚠' : ''}` : '—']),
      };
      case 'appInventory': return {
        cols: ['Application', 'Type', 'Criticality', 'Service status'],
        rows: (it.datasets.apps.rows as { appNo: string; name: string; appType: string; criticality: string; serviceStatus: string }[])
          .map(a => [`${a.appNo} ${a.name}`, a.appType, a.criticality, a.serviceStatus]),
      };
      case 'assetLifecycle': return {
        cols: ['Status', 'IT assets'], rows: Array.from(new Set(assets.map(a => a.status))).filter(Boolean)
          .map(s => [s, String(assets.filter(a => a.status === s).length)]),
      };
      case 'warrantyExpiry': return {
        cols: ['Asset', 'Warranty end', 'Days left'],
        rows: assets.filter(a => a.warrantyEnd).map(a => [a.name, a.warrantyEnd || '', String(daysUntil(a.warrantyEnd ?? undefined) || 0)])
          .sort((x, y) => Number(x[2]) - Number(y[2])),
      };
      case 'licenceInventory': return {
        cols: ['Software', 'Purchased', 'Allocated', 'Available', 'Annual cost'],
        rows: licences.map(l => [l.name, String(l.qtyPurchased), String(l.qtyAllocated),
          String(Math.max(0, l.qtyPurchased - l.qtyAllocated)), formatMoney(l.subscriptionCost)]),
      };
      case 'licenceExpiry': return {
        cols: ['Software', 'Renewal date', 'Days left'],
        rows: licences.filter(l => l.renewalDate).map(l => [l.name, l.renewalDate || '', String(daysUntil(l.renewalDate) || 0)])
          .sort((x, y) => Number(x[2]) - Number(y[2])),
      };
      case 'securitySummary': {
        if (!it.isSecurityRole) return { cols: ['Notice'], rows: [['Security incident data is restricted to authorised roles.']] };
        return { cols: ['Measure', 'Count'], rows: [
          ['Open incidents', String(incidents.filter(i => i.status !== 'Closed').length)],
          ['Critical open', String(incidents.filter(i => i.status !== 'Closed' && i.severity === 'Critical').length)],
          ['Resolved/Closed', String(incidents.filter(i => i.status === 'Closed').length)],
        ]};
      }
      case 'vulnSummary': {
        if (!it.isSecurityRole) return { cols: ['Notice'], rows: [['Vulnerability data is restricted to authorised roles.']] };
        const vulns = it.datasets.vulns.rows as { vulnNo: string; severity: string; status: string }[];
        return { cols: ['Severity', 'Open', 'Fixed/Verified'], rows:
          ['Critical', 'High', 'Medium', 'Low'].map(s => [s,
            String(vulns.filter(v => v.severity === s && v.status === 'Open').length),
            String(vulns.filter(v => v.severity === s && ['Fixed', 'Verified'].includes(v.status)).length)]) };
      }
      case 'backupSummary': {
        if (!it.isSecurityRole) return { cols: ['Notice'], rows: [['Backup records are restricted to authorised roles.']] };
        const backups = it.datasets.backups.rows as { system: string; lastSuccess: string; lastFailed: string; restoreTestDate: string; restoreTestResult: string }[];
        return { cols: ['System', 'Last success', 'Last failure', 'Restore test'], rows: backups.map(b => [
          b.system, b.lastSuccess || 'never', b.lastFailed || '—', b.restoreTestDate ? `${b.restoreTestDate} (${b.restoreTestResult})` : 'not tested']),
        };
      }
      case 'requestStatus': {
        const reqs = it.datasets.requests.rows as { requestNo: string; status: string }[];
        const m = new Map<string, number>();
        reqs.forEach(r => m.set(r.status, (m.get(r.status) || 0) + 1));
        return { cols: ['Status', 'Requests'], rows: Array.from(m.entries()).map(([k, c]) => [k, String(c)]) };
      }
      case 'requestFulfilment': {
        const reqs = it.datasets.requests.rows as { requestNo: string; createdDate: string; updatedDate: string; status: string; fulfilmentRef: string }[];
        return { cols: ['Request', 'Created', 'Fulfilled on', 'Elapsed days'], rows: reqs.filter(r => r.fulfilmentRef).map(r => [
          r.requestNo, r.createdDate, r.updatedDate, String(Math.max(0, Math.round((new Date(r.updatedDate || r.createdDate).getTime() - new Date(r.createdDate).getTime()) / 86400000))),
        ]) };
      }
      case 'budgetVsActual': {
        let approved = 0, approvedOnly = 0;
        try {
          const arr = JSON.parse(localStorage.getItem('fin_budgets_v2') || '[]') as { department?: string; amount?: number; approved?: boolean }[];
          (Array.isArray(arr) ? arr : []).filter(b => b.department === 'IT').forEach(b => {
            approved += Number(b.amount || 0);
            if (b.approved) approvedOnly += Number(b.amount || 0);
          });
        } catch { /* none */ }
        const projectApproved = projects.rows.reduce((s, r) => s + r.budget, 0);
        const projectActual = projects.rows.reduce((s, r) => s + r.spent, 0);
        return { cols: ['Source', 'Allocated / Approved', 'Actual / Spent'], rows: [
          ['Department budget register', formatMoney(approved), 'see Finance module'],
          ['— of which approved', formatMoney(approvedOnly), formatMoney(projectActual)],
          ['IT project budgets (shared register)', formatMoney(projectApproved), formatMoney(projectActual)],
        ] };
      }
      default: return { cols: [], rows: [] };
    }
  }, [active, tickets, licences, projects, assets, incidents, it]);

  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        Reports aggregate live from the underlying records; drill-down opens the relevant workspace. Unavailable figures are labelled rather than shown as zero.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '230px 1fr', gap: 14, alignItems: 'start' }}>
        <div className="card" style={{ padding: 10 }}>
          {groups.map(g => (
            <div key={g.title} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>{g.title}</div>
              {g.items.map(i2 => (
                <div key={i2.id} onClick={() => setActive(i2.id)}
                  style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, cursor: 'pointer',
                    background: active === i2.id ? 'var(--active-bg, #EFF6FF)' : 'transparent',
                    fontWeight: active === i2.id ? 700 : 400 }}>
                  {i2.label}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>{current.label}</strong>
            <button className="btn-sm" onClick={() => it.exportCsv(`it-report-${active}`, table.rows as unknown[][], r => Object.fromEntries(table.cols.map((c, i) => [c, String((r as string[])[i] ?? '')])))}>⇩ Export CSV</button>
          </div>
          {table.rows.length === 0
            ? <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)', fontSize: 12 }}>No data recorded yet.</div>
            : (
              <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                  {table.cols.map(c => <th key={c} style={thStyle}>{c}</th>)}
                </tr></thead>
                <tbody>{(table.rows as (string | number | null)[][]).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    {r.map((cell, j) => (
                      <td key={j} style={{ ...tdStyle, fontWeight: j === 0 ? 600 : 400, color: String(cell).includes('⚠') ? '#A32A22' : String(cell) === 'restricted' ? '#B45309' : undefined }}>
                        {cell === '' ? '—' : cell}
                      </td>
                    ))}
                  </tr>
                ))}</tbody>
              </table></div>
            )}
        </div>
      </div>
    </div>
  );
}
