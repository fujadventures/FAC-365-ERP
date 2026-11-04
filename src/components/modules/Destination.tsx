/*
 * Destination Administration module host.
 * Single department, 19 functional modules. All records are persisted in the
 * ERP SQLite database through /api/data; approval decisions are enforced on the
 * server (/api/destination?action=approve) with segregation of duties.
 */
'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import {
  DestinationContext, makeDataset, VIEWS, VIEW_MAP, VIEW_GROUPS, GROUPED_VIEW_PARENT, downloadCsv, uid, today, nowStr,
  countPendingApprovals,
} from './destination/shared';
import type { DestinationCtx, DestinationDatasets, View } from './destination/shared';
import type {
  Destination, Zone, Facility, DestinationAsset, MaintenanceRequest, WorkOrder,
  MaintenanceSchedule, Inspection, Modification, ModificationMilestone,
  DestinationBudget, DestinationCost, DestinationInvoice, ContractorAssignment,
  InventoryUsage, Warning, Incident, Fine, DestinationDocument, DestinationApproval,
  DestinationAuditEntry, DestinationNotification, DestinationRanger, RangerAssignment,
  DestinationSettings,
} from './destination/shared';
import DashboardView from './destination/DashboardView';
import DestinationsView from './destination/DestinationsView';
import RangersView from './destination/RangersView';
import MaintenanceView from './destination/MaintenanceView';
import ModificationsView from './destination/ModificationsView';
import InspectionsView from './destination/InspectionsView';
import AssetsView from './destination/AssetsView';
import FinanceView from './destination/FinanceView';
import BudgetView from './destination/BudgetView';
import CalendarView from './destination/CalendarView';
import DocumentsView from './destination/DocumentsView';
import WarningsView from './destination/WarningsView';
import FinesView from './destination/FinesView';
import ContractorsView from './destination/ContractorsView';
import InventoryView from './destination/InventoryView';
import IncidentsView from './destination/IncidentsView';
import ReportsView from './destination/ReportsView';
import NotificationsView from './destination/NotificationsView';
import SettingsView from './destination/SettingsView';

export default function Destination() {
  const ctx = useERP();
  const user = ctx.currentUser;
  const dept = String(user?.dept || '').toLowerCase();
  const role = String(user?.role || '');
  const isDestinationDept = dept.includes('destination');

  /* ── Permissions (UI mirrors the server gate in /api/destination) ── */
  const isDestinationAdmin = role === 'Super Admin' || role === 'Manager'
    || role === 'Destination Administrator' || role === 'Destination Manager'
    || role === 'Regional Manager' || role === 'Department Head' || isDestinationDept;
  const canApprove = isDestinationAdmin
    || ['Maintenance Manager', 'Safety Officer', 'Finance Manager'].includes(role);
  const canFinance = isDestinationAdmin || ['Finance Officer', 'Finance Manager', 'Accountant'].includes(role);
  const canProcurement = isDestinationAdmin || ['Procurement Officer', 'Procurement Manager'].includes(role);
  const canSafety = isDestinationAdmin || ['Safety Officer', 'Field Supervisor', 'Ranger'].includes(role);

  /* ── Datasets ── */
  const destinations = makeDataset<Destination>('destinations');
  const zones = makeDataset<Zone>('destination_zones');
  const facilities = makeDataset<Facility>('destination_facilities');
  const assets = makeDataset<DestinationAsset>('destination_assets');
  const requests = makeDataset<MaintenanceRequest>('maintenance_requests');
  const workOrders = makeDataset<WorkOrder>('destination_work_orders');
  const schedules = makeDataset<MaintenanceSchedule>('maintenance_schedules');
  const inspections = makeDataset<Inspection>('inspections');
  const modifications = makeDataset<Modification>('modifications');
  const milestones = makeDataset<ModificationMilestone>('modification_milestones');
  const budgets = makeDataset<DestinationBudget>('destination_budgets');
  const costs = makeDataset<DestinationCost>('destination_costs');
  const invoices = makeDataset<DestinationInvoice>('destination_invoices');
  const contractorAssignments = makeDataset<ContractorAssignment>('contractor_assignments');
  const inventoryUsage = makeDataset<InventoryUsage>('inventory_usage');
  const warnings = makeDataset<Warning>('warnings');
  const incidents = makeDataset<Incident>('incidents');
  const fines = makeDataset<Fine>('fines');
  const documents = makeDataset<DestinationDocument>('destination_documents');
  const approvals = makeDataset<DestinationApproval>('destination_approvals');
  const auditLog = makeDataset<DestinationAuditEntry>('destination_audit_log');
  const rangers = makeDataset<DestinationRanger>('destination_rangers');
  const rangerAssignments = makeDataset<RangerAssignment>('destination_assignments');
  const settings = makeDataset<DestinationSettings>('destination_settings');
  const notifs = makeDataset<DestinationNotification>('destination_notifications');

  const datasets: DestinationDatasets = useMemo(() => ({
    destinations, zones, facilities, assets, requests, workOrders, schedules, inspections,
    modifications, milestones, budgets, costs, invoices, contractorAssignments,
    inventoryUsage, warnings, incidents, fines, documents, approvals, auditLog,
    rangers, rangerAssignments, settings,
  }), [destinations, zones, facilities, assets, requests, workOrders, schedules, inspections,
    modifications, milestones, budgets, costs, invoices, contractorAssignments,
    inventoryUsage, warnings, incidents, fines, documents, approvals, auditLog,
    rangers, rangerAssignments, settings]);

  /* ── Toast ── */
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 4200);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  /* ── Audit (append-only destination_audit_log) ── */
  const audit = useCallback((action: string, entity: string, entityId: string, details = '') => {
    const row: DestinationAuditEntry = {
      id: `DAUD-${uid()}`, action, entity, entityId, user: user?.name || 'system', date: nowStr(), details,
    };
    auditLog.setRows(prev => [row, ...prev]);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'destination_audit_log', data: row }) })
      .catch(() => { /* next action retries */ });
  }, [auditLog, user?.name]);

  /* ── Notifications (dedupe: category|title|record|day) ── */
  const notify = useCallback((category: string, title: string, message: string, recordRef: string, recordType: string, priority = 'Normal') => {
    const dedupeKey = `${category}|${title}|${recordRef}|${today()}`;
    if (notifs.rows.some(n => (n.dedupeKey || '') === dedupeKey)) return;
    const row: DestinationNotification = {
      id: `DN-${uid()}`, dedupeKey, category, title, message, recordRef, recordType,
      priority, read: 0, channel: 'in-app', createdDate: nowStr(), createdBy: user?.username || '',
    };
    notifs.setRows(prev => [row, ...prev]);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'destination_notifications', data: row }) })
      .catch(() => { /* next action retries */ });
  }, [notifs, user?.username]);

  /* ── Approval decision (server-enforced SoD + immutable trail) ── */
  const recordApproval = useCallback((p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; destId?: string; destName?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string;
    onSuccess?: () => void;
  }) => {
    apiFetch('/api/destination?action=approve', {
      method: 'POST',
      body: JSON.stringify({
        table: p.table, id: p.id, decision: p.decision, comments: p.comments || '',
        previousStatus: p.previousStatus, newStatus: p.newStatus,
        patch: p.patch || {}, destId: p.destId, destName: p.destName,
      }),
    }).then(async r => {
      const d = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) { toast(d.error || 'Approval was rejected by the server'); return; }
      const row: DestinationApproval = {
        id: `DAP-${uid()}`, approvalNo: '', destId: p.destId || '', destName: p.destName || '',
        approver: user?.name || '', approverRole: user?.role || '', decision: p.decision,
        comments: p.comments || '', timestamp: nowStr(), previousStatus: p.previousStatus,
        newStatus: p.newStatus, createdBy: user?.username || '', createdDate: nowStr(),
      };
      approvals.setRows(prev => [row, ...prev]);
      notifs.setRows(prev => [{
        id: `DN-${uid()}`, dedupeKey: `approval|${p.entityId}|${Date.now()}`, category: 'Approvals',
        title: `Approval ${p.decision}: ${p.destName || p.entityId}`,
        message: `${p.entity} ${p.entityId} was ${p.decision.toLowerCase()}.`,
        recordRef: p.entityId, recordType: p.table, priority: p.decision === 'Rejected' ? 'High' : 'Normal',
        read: 0, channel: 'in-app', createdDate: nowStr(), createdBy: user?.username || '',
      }, ...prev]);
      p.onSuccess?.();
      toast(`Record ${p.decision.toLowerCase()}.`);
    }).catch(() => toast('Could not reach the approval service'));
  }, [approvals, notifs, toast, user?.name, user?.role, user?.username]);

  const canDecide = useCallback((submittedBy: string | undefined): boolean => {
    if (!canApprove) return false;
    if (!submittedBy) return true;
    return submittedBy !== (user?.name || '') && submittedBy !== (user?.username || '');
  }, [canApprove, user?.name, user?.username]);

  /* ── Reuse existing registers (employees, assets, suppliers) ── */
  const staff = useMemo(() => {
    const names = new Set<string>();
    (ctx.employees || []).forEach(e => { if (e.name) names.add(e.name); });
    rangers.rows.forEach(r => { if (r.name) names.add(r.name); });
    contractorAssignments.rows.forEach(a => { if (a.contractorName) names.add(a.contractorName); });
    return Array.from(names).sort();
  }, [ctx.employees, rangers.rows, contractorAssignments.rows]);

  const employeeOptions = useMemo(() =>
    (ctx.employees || []).filter(e => e.status !== 'Inactive').map(e => ({
      value: e.name, label: `${e.name}${e.role ? ` — ${e.role}` : ''}`,
    })).sort((a, b) => a.label.localeCompare(b.label)), [ctx.employees]);

  const vendorOptions = useMemo(() => {
    const m = new Map<string, string>();
    (ctx.lpoData || []).forEach(l => { if (l.supplier) m.set(l.supplier, l.supplier); });
    contractorAssignments.rows.forEach(a => { if (a.contractorName) m.set(a.contractorName, a.contractorName); });
    return Array.from(m.values()).sort().map(v => ({ value: v, label: v }));
  }, [ctx.lpoData, contractorAssignments.rows]);

  const assetOptions = useMemo(() => {
    const m = new Map<string, string>();
    (ctx.assets || []).forEach(a => { if (a.name) m.set(a.id, `${a.name}${a.assetTag ? ` (${a.assetTag})` : ''}`); });
    assets.rows.forEach(a => { if (a.name) m.set(a.id, `${a.name}${a.assetNo ? ` (${a.assetNo})` : ''}`); });
    return Array.from(m.entries()).map(([value, label]) => ({ value, label }));
  }, [ctx.assets, assets.rows]);

  const inventoryOptions = useMemo(() =>
    (ctx.assets || []).filter(a => Number(a.qty || 0) > 0).map(a => ({
      value: a.id, label: `${a.name} — ${a.qty} ${a.unit || 'units'} available`,
    })).sort((a, b) => a.label.localeCompare(b.label)), [ctx.assets]);

  const destinationOptions = useMemo(() =>
    destinations.rows.filter(d => !Number(d.softDeleted || 0)).map(d => ({
      value: d.id, label: `${d.destNo || ''} ${d.name}`.trim(),
    })).sort((a, b) => a.label.localeCompare(b.label)), [destinations.rows]);

  /* ── Navigation ── */
  const [view, setView] = useState<View>(() => VIEW_MAP[ctx.activeModule as string] || 'dashboard');
  useEffect(() => {
    const mapped = VIEW_MAP[ctx.activeModule as string];
    if (mapped) setView(mapped);
  }, [ctx.activeModule]);

  const unread = notifs.rows.filter(n => !n.read).length;
  const pendingApprovalRows = countPendingApprovals(datasets);
  const openRequests = requests.rows.filter(r => ['Submitted', 'Review'].includes(r.status)).length;
  const activeWarnings = warnings.rows.filter(w => ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status)).length;
  const failedInspections = inspections.rows.filter(i => ['Fail', 'Needs Attention'].includes(i.result)).length;
  const actionCentre = requests.rows.filter(r => ['Submitted', 'Review'].includes(r.status)).length
    + workOrders.rows.filter(w => ['Submitted', 'Review', 'Quality Inspection', 'Safety Verification', 'Cost Approval'].includes(w.status)).length
    + modifications.rows.filter(m => ['Submitted', 'Technical Review', 'Safety & Environmental Review', 'Budget Approval'].includes(m.status)).length;

  const icontext = useMemo<DestinationCtx>(() => ({
    currentUser: user ? { username: user.username, name: user.name, role: user.role, dept: user.dept } : null,
    isDestinationAdmin,
    canApprove,
    canFinance,
    canProcurement,
    canSafety,
    staff,
    assets: ctx.assets || [],
    employees: ctx.employees || [],
    destinationOptions,
    employeeOptions,
    vendorOptions,
    assetOptions,
    inventoryOptions,
    datasets,
    notifications: notifs.rows,
    setNotifications: notifs.setRows,
    goto: (v: View) => setView(v),
    audit,
    notify,
    canDecide,
    recordApproval,
    toast,
    exportCsv: <T,>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => {
      const mapped = rows.map(r => map(r));
      const headers = mapped.length ? Object.keys(mapped[0]) : [];
      downloadCsv(name, [headers, ...mapped.map(r => headers.map(h => r[h] ?? ''))]);
    },
  }), [user, isDestinationAdmin, canApprove, canFinance, canProcurement, canSafety, staff,
    destinationOptions, employeeOptions, vendorOptions, assetOptions, inventoryOptions, datasets,
    notifs.rows, notifs.setRows, audit, notify, canDecide, recordApproval, toast]);

  const groupTabs = VIEW_GROUPS.find(g => g.tabs.some(t => t.id === view))?.tabs ?? [];
  const navView: View = GROUPED_VIEW_PARENT[view] ?? view;

  return (
    <DestinationContext.Provider value={icontext}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <ModuleHeader moduleId="destination" />

        <div style={{ display: 'flex', flex: 1, gap: 20, minHeight: 0 }}>
          <nav className="module-nav" aria-label="Destination Administration navigation">
            <div className="mn-label">Destination Admin</div>
            {VIEWS.map(v => {
              const badge = v.id === 'dashboard' ? unread
                : v.id === 'maintenance' ? openRequests + actionCentre + modifications.rows.filter(m => ['Submitted', 'Technical Review', 'Safety & Environmental Review', 'Budget Approval'].includes(m.status)).length
                : v.id === 'warnings' ? activeWarnings
                : v.id === 'inspections' ? failedInspections
                : v.id === 'finance' ? pendingApprovalRows
                : v.id === 'destinations' ? destinations.rows.filter(d => d.status === 'Requires Attention').length
                : 0;
              return (
                <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)} title={v.label}>
                  <span dangerouslySetInnerHTML={{ __html: v.icon }} />
                  <span style={{ flex: 1 }}>{v.label}</span>
                  {badge > 0 && (
                    <span className={`badge ${['warnings', 'inspections'].includes(v.id) ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 9, padding: '1px 6px' }}>{badge}</span>
                  )}
                </div>
              );
            })}
          </nav>

          <div style={{ flex: 1, minWidth: 0 }}>
            

            {view === 'dashboard' && <DashboardView />}
            {view === 'destinations' && <DestinationsView />}
            {view === 'rangers' && <RangersView />}
            {view === 'maintenance' && <MaintenanceView />}
            {view === 'modifications' && <ModificationsView />}
            {view === 'inspections' && <InspectionsView />}
            {view === 'assets' && <AssetsView />}
            {view === 'finance' && <FinanceView />}
            {view === 'budget' && <BudgetView />}
            {view === 'calendar' && <CalendarView />}
            {view === 'documents' && <DocumentsView />}
            {view === 'warnings' && <WarningsView />}
            {view === 'fines' && <FinesView />}
            {view === 'contractors' && <ContractorsView />}
            {view === 'inventory' && <InventoryView />}
            {view === 'incidents' && <IncidentsView />}
            {view === 'reports' && <ReportsView />}
            {view === 'notifications' && <NotificationsView />}
            {view === 'settings' && <SettingsView />}
          </div>
        </div>

        {toastMsg && (
          <div role="status" style={{
            position: 'fixed', bottom: 18, right: 18, zIndex: 999, padding: '10px 16px',
            background: '#1e293b', color: '#fff', borderRadius: 8, fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', maxWidth: 420,
          }} onClick={() => setToastMsg('')}>
            {toastMsg}
          </div>
        )}
      </div>
    </DestinationContext.Provider>
  );
}
