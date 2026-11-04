/*
 * IT Management module host — premium redesign.
 * Assembles the IT datasets (shared `tickets`/`integrations` tables + `it_*`
 * tables), provides ItContext to the views and renders the sectioned
 * sub-navigation. Existing Real data (tickets/assets/projects/integrations/
 * audit_logs) is preserved and reused; no existing functionality is removed.
 */
'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ModuleHeader from '@/components/ui/ModuleHeader';
import ModuleNav from '@/components/ui/ModuleNav';
import {
  LayoutDashboard, Ticket, FolderKanban, MonitorSmartphone, Laptop, ShieldCheck,
  Inbox, CalendarDays, Bell, Wallet, BarChart3, ClipboardList, ListChecks, Settings,
} from 'lucide-react';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import {
  ItContext, makeDataset, VIEW_MAP, VIEWS, downloadCsv,
  uid, today, nowStr,
  ITAlert, ITStatCard, ITPageHeader,
} from './it/shared';
import type { ItDatasets, View, ITNotification } from './it/shared';
import type {
  ITTicket, ITTicketComment, ITWorkLog, ITSLAPolicy, ITSLAEvent, ITProblem,
  ITKbArticle, ITServiceItem, ITChangeRequest, ITApplication, ITIntegration,
  ITRelease, ITLicence, ITVulnerability, ITAccessRequest, ITAccessReview,
  ITBackupRecord, ITCertificate, ITSecurityPolicy, ITRequest, ITEvent,
} from './it/shared';
import DashboardView from './it/DashboardView';
import TicketsView from './it/TicketsView';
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
  const dept = String(user?.dept || '').toLowerCase();
  const role = String(user?.role || '');

  /* Permission flags (UI mirrors server rules; server remains the gate). */
  const isItAdmin = role === 'Super Admin' || role === 'Manager' || role === 'IT Administrator'
    || role === 'System Administrator' || dept === 'it' || dept === 'ict';
  const isSecurityRole = isItAdmin || dept === 'security'
    || role === 'Security Analyst' || role === 'Security Administrator';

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
  const [view, setView] = useState<View>(() => VIEW_MAP[ctx.activeModule as string] || 'dashboard');
  useEffect(() => {
    const mapped = VIEW_MAP[ctx.activeModule as string];
    if (mapped) setView(mapped);
  }, [ctx.activeModule]);

  const unread = notifs.rows.filter(n => !n.read).length;

  const openTicketCount = tickets.rows.filter(t =>
    !['Closed', 'Cancelled', 'Resolved'].includes(t.status) && (!t.assignee || t.status === 'New')
  ).length;

  const pendingRequestsCount = requests.rows.filter(r =>
    ['Submitted', 'Under Review', 'Pending Approval'].includes(r.status)
  ).length;

  const pendingChangesCount = changes.rows.filter(c =>
    ['Submitted', 'Risk Review', 'Pending Approval'].includes(c.status)
  ).length;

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
    audit,
    notify,
    toast,
    exportCsv: <T,>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => {
      downloadCsv(name, rows.map(r => Object.values(map(r))));
    },
  };

  /* Task-based navigation: 9 entries. Related screens live in tabs inside
     each entry instead of repeating as separate sidebar rows. */
  const sections: { title: string; items: { id: string; label: string; badge?: number; view: View }[] }[] = [{title:'IT Operations',items:[{id:"dashboard",label:"Dashboard",view:"dashboard"},
{id:"tickets",label:"Tickets",view:"tickets",badge: openTicketCount || undefined},
{id:"projects",label:"Projects",view:"projects"},
{id:"digital",label:"Digital",view:"digital"},
{id:"assets",label:"Assets",view:"assets"},
{id:"security",label:"Security",view:"security"},
{id:"requests",label:"Requests",view:"requests",badge: pendingRequestsCount || undefined},
{id:"calendar",label:"Calendar",view:"calendar"},
{id:"notifications",label:"Notifications",view:"notifications"},
{id:"budget",label:"My Budget",view:"budget"},
{id:"reports",label:"Reports",view:"reports"},
{id:"mywork",label:"My Work",view:"mywork"},
{id:"responsibilities",label:"Responsibilities",view:"responsibilities"}]},
{title:'System',items:[{id:"system-settings",label:"Settings & Integrations",view:"settings"}]}];

  const navIcons: Record<string, React.ReactNode> = {
    dashboard: <LayoutDashboard size={15} />, tickets: <Ticket size={15} />,
    projects: <FolderKanban size={15} />, digital: <MonitorSmartphone size={15} />,
    assets: <Laptop size={15} />, security: <ShieldCheck size={15} />,
    requests: <Inbox size={15} />, calendar: <CalendarDays size={15} />,
    notifications: <Bell size={15} />, budget: <Wallet size={15} />,
    reports: <BarChart3 size={15} />, mywork: <ClipboardList size={15} />,
    responsibilities: <ListChecks size={15} />, 'system-settings': <Settings size={15} />,
  };

  const navSections = sections.map(s => ({
    label: s.title,
    items: s.items.map(i => ({ id: i.id, label: i.label, icon: navIcons[i.id], count: i.badge })),
  }));

  /* Section entries may share a target view; each keeps a unique id so the
     sidebar can highlight the exact item the user clicked. */
  const [activeNav, setActiveNav] = useState<string>('dashboard');

  const selectNav = (id: string) => {
    const item = sections.flatMap(s => s.items).find(i => i.id === id);
    if (!item) return;
    setActiveNav(id);
    setView(item.view);
  };

  /* Views grouped under one sidebar entry become tabs above the content. */
  const groupTabs: { id: View; label: string }[] | null =
    view === 'mywork' || view === 'responsibilities' || view === 'calendar' || view === 'notifications'
      ? [
          { id: 'mywork', label: 'My Work' },
          { id: 'responsibilities', label: 'Responsibilities' },
          { id: 'calendar', label: 'IT Calendar' },
          { id: 'notifications', label: 'Notifications' },
        ]
      : view === 'assets' || view === 'digital'
      ? [
          { id: 'assets', label: 'Assets & Licences' },
          { id: 'digital', label: 'Digital Applications' },
        ]
      : view === 'reports' || view === 'budget'
      ? [
          { id: 'reports', label: 'Reports' },
          { id: 'budget', label: 'Budget' },
        ]
      : null;

  useEffect(() => {
    const items = sections.flatMap(s => s.items);
    const parentId =
      view === 'responsibilities' || view === 'calendar' || view === 'notifications' ? 'mywork'
      : view === 'digital' ? 'assets'
      : view === 'budget' ? 'reports'
      : null;
    setActiveNav(prev => {
      if (prev === 'system-settings' && view === 'settings') return prev;
      const current = items.find(i => i.id === prev);
      if (current && current.view === view) return prev;
      return items.find(i => i.view === view)?.id
        ?? (parentId ? items.find(i => i.id === parentId)?.id : undefined)
        ?? prev;
    });
  }, [view, activeNav]);

  const renderView = () => {
    switch (view) {
      case 'dashboard': return <DashboardView />;
      case 'tickets': return <TicketsView />;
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
      default: return <DashboardView />;
    }
  };

  return (
    <ItContext.Provider value={icontext}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: '100vh' }}>
        <ModuleHeader moduleId="it" />

        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          <ModuleNav docked sections={navSections} active={activeNav} onChange={selectNav} ariaLabel="IT sections" />

          {/* ═══ MAIN CONTENT ═══ */}
          <main style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', padding: '0 0 28px 20px' }}>
            <div style={{ maxWidth: 976, margin: '0 auto' }}>
              
              {renderView()}
            </div>
          </main>
        </div>

        {toastMsg && (
          <div style={{
            position: 'fixed', bottom: 20, right: 20, zIndex: 1200, padding: '10px 16px',
            background: '#1e293b', color: '#fff', borderRadius: 8, fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', maxWidth: 360,
            cursor: 'pointer',
          }} onClick={() => setToastMsg('')}>{toastMsg}</div>
        )}
      </div>
    </ItContext.Provider>
  );
}
