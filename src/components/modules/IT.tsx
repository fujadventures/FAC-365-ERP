/*
 * IT Management module host — premium redesign.
 * Assembles the IT datasets (shared `tickets`/`integrations` tables + `it_*`
 * tables), provides ItContext to the views and renders the sectioned
 * sub-navigation. Existing Real data (tickets/assets/projects/integrations/
 * audit_logs) is preserved and reused; no existing functionality is removed.
 */
'use client';
import DeptHome, { isLegacyView } from '@/components/ui/DeptHome';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useModuleView } from '@/lib/use-module-view';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import {
  ItContext, makeDataset, VIEW_MAP, VIEWS, IT_WORKSPACE_GROUPS, downloadCsv,
  uid, today, nowStr,
  ITAlert, ITStatCard,
} from './it/shared';
import type { ItDatasets, View, ITNotification } from './it/shared';
import type {
  ITTicket, ITTicketComment, ITWorkLog, ITSLAPolicy, ITSLAEvent, ITProblem,
  ITKbArticle, ITServiceItem, ITChangeRequest, ITApplication, ITIntegration,
  ITRelease, ITLicence, ITVulnerability, ITAccessRequest, ITAccessReview,
  ITBackupRecord, ITCertificate, ITSecurityPolicy, ITRequest, ITEvent,
} from './it/shared';
import DashboardView from './it/DashboardView';
import TicketsView, { ChangesPanel } from './it/TicketsView';
import { isItStaff, canReadItSecurity } from '@/lib/it-workflow';
import { navigateTo } from '@/lib/erp-routes';
import ProjectsView from './it/ProjectsView';
import DigitalView from './it/DigitalView';
import AssetsView from './it/AssetsView';
import SecurityView from './it/SecurityView';
import RequestsView from './it/RequestsView';
import ITCalendarView from './it/ITCalendarView';
import NotificationsView from './it/NotificationsView';
import ReportsView from './it/ReportsView';
import SettingsView from './it/SettingsView';
import MyWorkView from './it/MyWorkView';
import ResponsibilitiesView from './it/ResponsibilitiesView';

export default function IT() {
  const ctx = useERP();
  const user = ctx.currentUser;

  /* Permission flags (UI mirrors server rules; server remains the gate). */
  const isItAdmin = isItStaff(user);
  const isSecurityRole = canReadItSecurity(user);

  /* Datasets (each = server-backed rows + push + mutateField). */
  const tickets = makeDataset<ITTicket>('tickets');
  const comments = makeDataset<ITTicketComment>('it_ticket_comments');
  const workLogs = makeDataset<ITWorkLog>('it_work_logs');
  const slaPolicies = makeDataset<ITSLAPolicy>('it_sla_policies');
  const slaEvents = makeDataset<ITSLAEvent>('it_sla_events');
  const problems = makeDataset<ITProblem>('it_problems');
  const kb = makeDataset<ITKbArticle>('it_kb_articles');
  const catalogue = makeDataset<ITServiceItem>('it_service_items');
  const changes = makeDataset<ITChangeRequest>('it_change_requests');
  const apps = makeDataset<ITApplication>('it_applications');
  const integrations = makeDataset<ITIntegration>('integrations');
  const releases = makeDataset<ITRelease>('it_releases');
  const licences = makeDataset<ITLicence>('it_licences');
  const vulns = makeDataset<ITVulnerability>('it_vulnerabilities');
  const accessReqs = makeDataset<ITAccessRequest>('it_access_requests');
  const accessReviews = makeDataset<ITAccessReview>('it_access_reviews');
  const backups = makeDataset<ITBackupRecord>('it_backup_records');
  const certs = makeDataset<ITCertificate>('it_certificates');
  const policies = makeDataset<ITSecurityPolicy>('it_security_policies');
  const requests = makeDataset<ITRequest>('it_requests');
  const events = makeDataset<ITEvent>('it_events');
  const notifs = makeDataset<ITNotification>('it_notifications');

  const datasets: ItDatasets = useMemo(() => ({
    tickets, comments, workLogs, slaPolicies, slaEvents, problems, kb, catalogue,
    changes, apps, integrations, releases, licences, vulns, accessReqs,
    accessReviews, backups, certs, policies, requests, events,
  }), [tickets, comments, workLogs, slaPolicies, slaEvents, problems, kb, catalogue,
    changes, apps, integrations, releases, licences, vulns, accessReqs,
    accessReviews, backups, certs, policies, requests, events]);

  /* Toast. */
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 3500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  /* Audit (append-only it_audit_log). */
  const audit = useCallback((action: string, entity: string, entityId: string, details = '') => {
    apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({
        table: 'it_audit_log',
        data: { id: `ITAUD-${uid()}`, action, entity, entityId, user: user?.name || 'system', date: nowStr(), details },
      }),
    }).catch(() => { /* offline → retry on next action */ });
  }, [user?.name]);

  /* Notifications (dedupe: category|record|day). */
  const notify = useCallback((category: string, title: string, message: string, recordRef: string, recordType: string) => {
    const dedupeKey = `${category}|${title}|${recordRef}|${today()}`;
    const row: ITNotification = {
      id: `ITN-${uid()}`, dedupeKey, category, title, message, recordRef, recordType,
      priority: 'Normal', read: 0, channel: 'in-app', createdDate: nowStr(),
    };
    notifs.setRows(prev => prev.some(n => (n.dedupeKey || '') === dedupeKey && !n.read) ? prev : [row, ...prev]);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_notifications', data: row }) }).catch(() => { /* ignore */ });
  }, [notifs]);

  /* Technicians (IT employees + existing assignees). */
  const technicians = useMemo(() => {
    const names = new Set<string>();
    ctx.employees.filter(e => String(e.dept || '').toLowerCase() === 'it').forEach(e => { if (e.name) names.add(e.name); });
    tickets.rows.forEach(t => { if (t.assignee) names.add(t.assignee); });
    names.add('IT Support');
    return Array.from(names).sort();
  }, [ctx.employees, tickets.rows]);

  /* Navigation state. */
  const [view, setView, viewHref] = useModuleView<View>('it', 'dashboard', VIEWS, undefined, VIEW_MAP[ctx.activeModule] || 'dashboard', VIEW_MAP);

  const workflow = async (body: Record<string, unknown>) => {
    try {
      const response = await apiFetch('/api/it', { method: 'PATCH', body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) { toast(data.error || 'Could not save the IT action.'); return null; }
      if (data.linked) tickets.setRows(rows => rows.some(row => row.id === data.linked.id) ? rows : [data.linked, ...rows]);
      if (data.request) requests.setRows(rows => rows.map(row => row.id === data.request.id ? { ...row, ...data.request } : row));
      if (data.notification) notifs.setRows(rows => [data.notification, ...rows]);
      return data.record;
    } catch {
      toast('Could not reach the IT service.');
      return null;
    }
  };
  const group = IT_WORKSPACE_GROUPS.find(item => item.views.includes(view));
  const icontext = {
    currentUser: user ? { username: user.username, name: user.name, role: user.role, dept: user.dept } : null,
    isItAdmin,
    isSecurityRole,
    technicians,
    datasets,
    notifications: notifs.rows,
    setNotifications: notifs.setRows,
    notifsHydrated: true,
    goto: (v: View) => setView(v),
    workflow,
    audit,
    notify,
    toast,
    exportCsv: <T,>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => {
      downloadCsv(name, rows.map(r => Object.values(map(r))));
    },
  };

  const renderView = () => {
    switch (view) {
      case 'dashboard': return isLegacyView() ? (USE_PROTO_DASHBOARD ? <ProtoDashboard module="it" /> : <DashboardView />) : <DeptHome id="it" />;
      case 'tickets': return <TicketsView />;
      case 'changes': return <ChangesPanel />;
      case 'projects': return <ProjectsView />;
      case 'digital': return <DigitalView />;
      case 'assets': return <AssetsView />;
      case 'security': return <SecurityView />;
      case 'requests': return <RequestsView />;
      case 'calendar': return <ITCalendarView />;
      case 'notifications': return <NotificationsView />;
      case 'budget': return <div style={{ padding: 16 }}><EnterpriseBudgetModule department="IT" /></div>;
      case 'reports': return <ReportsView />;
      case 'settings': return <SettingsView />;
      case 'mywork': return <MyWorkView />;
      case 'responsibilities': return <ResponsibilitiesView />;
      default: return USE_PROTO_DASHBOARD ? <ProtoDashboard module="it" /> : <DashboardView />;
    }
  };

  return (
    <ItContext.Provider value={icontext}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: 'auto' }}>
        <ModuleHeader moduleId="it" title={view === 'dashboard' ? undefined : (VIEWS.find(v => v.id === view)?.label)} />
        {!(view === 'dashboard' && USE_PROTO_DASHBOARD) && (group && group.views.length > 1 || isItAdmin) && (
          <nav className="fac-action-bar" aria-label="IT workspace views" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            {group?.views.filter(item => group.views.length > 1 && !['settings', 'responsibilities'].includes(item) && (item !== 'notifications' || isItAdmin)).map(item => (
              <a key={item} className={view === item ? 'btn-sm btn-primary' : 'btn-sm btn-outline'} aria-current={view === item ? 'page' : undefined} href={viewHref(item)}
                onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigateTo(viewHref(item)); } }}>
                {VIEWS.find(option => option.id === item)?.label}
              </a>
            ))}
            {isItAdmin && <details style={{ marginInlineStart: 'auto' }}>
              <summary>Manage IT</summary>
              <div style={{ display: 'flex', gap: 8 }}>
                <a href={viewHref('settings')}>Settings</a>
                <a href={viewHref('responsibilities')}>Responsibilities</a>
              </div>
            </details>}
          </nav>
        )}

        <div className="fac-workspace-columns" style={{ display: 'flex', flex: 1, minHeight: 0 }}>

          {/* ═══ MAIN CONTENT ═══ */}
          <main style={{ flex: 1, minWidth: 0, minHeight: 0, padding: '0 0 20px', width: '100%' }}>
            <div style={{ width: '100%', minWidth: 0 }}>
              
              {renderView()}
            </div>
          </main>
        </div>

        {toastMsg && (
          <div style={{
            position: 'fixed', bottom: 20, right: 20, zIndex: 1200, padding: '10px 16px',
            background: '#2e2818', color: '#fff', borderRadius: 10, fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', maxWidth: 360,
            cursor: 'pointer',
          }} onClick={() => setToastMsg('')}>{toastMsg}</div>
        )}
      </div>
    </ItContext.Provider>
  );
}
