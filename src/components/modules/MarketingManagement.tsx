/*
 * Marketing Management — module shell.
 * Owns the marketing datasets (server-persisted via /api/data with
 * localStorage mirrors under mkt_data_*), the settings record, the shared
 * intent/toast state, and the sub-navigation between the 12 views.
 */
'use client';

import DeptHome, { isLegacyView } from '@/components/ui/DeptHome';
import ContextNavigation from '@/components/ui/ContextNavigation';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import { useModuleView } from '@/lib/use-module-view';

import { useState, useEffect, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import {
  View, VIEWS, ICONS, useDataset, useSettings, Ctx,
} from './marketing/shared';
import DashboardView from './marketing/DashboardView';
import styles from './marketing/MarketingLayout.module.css';
import CampaignsView from './marketing/CampaignsView';
import SocialView from './marketing/SocialView';
import CalendarV from './marketing/CalendarV';
import RequestsView from './marketing/RequestsView';
import GalleryView from './marketing/GalleryView';
import BudgetView from './marketing/BudgetView';
import ExpensesView from './marketing/ExpensesView';
import ApprovalsView from './marketing/ApprovalsView';
import ReportsView from './marketing/ReportsView';
import VendorsView from './marketing/VendorsView';
import SettingsView from './marketing/SettingsView';
import {
  CampaignRec, SocialPostRec, MktRequestRec, MktExpenseRec, MktBudgetRec,
  MediaItem, MktVendorRec, MktApprovalRec, MktActivityRec, uid, today,
} from '@/data/marketing-entities';

const VIEW_MAP: Record<string, View> = {
  marketing: 'dashboard', 'marketing-dashboard': 'dashboard',
  'marketing-campaigns': 'campaigns', 'marketing-social': 'social',
  'marketing-calendar': 'calendar', 'marketing-requests': 'requests',
  'marketing-gallery': 'gallery', 'marketing-budget': 'budget',
  'marketing-expenses': 'expenses', 'marketing-approvals': 'approvals',
  'marketing-reports': 'reports', 'marketing-vendors': 'vendors',
  'marketing-settings': 'settings',
};

export default function MarketingManagement() {
  const erp = useERP();
  const activeModule = erp.activeModule as string;
  const currentUser = erp.currentUser;

  /* ─── Datasets (server tables + mkt_data_* localStorage mirrors) ─── */
  const campaigns = useDataset<CampaignRec>('campaigns', 'mkt_data_campaigns', []);
  const posts = useDataset<SocialPostRec>('social_posts', 'mkt_data_posts', []);
  const requests = useDataset<MktRequestRec>('marketing_requests', 'mkt_data_mkt_requests', []);
  const expenses = useDataset<MktExpenseRec>('marketing_expenses', 'mkt_data_mkt_expenses', []);
  const budgets = useDataset<MktBudgetRec>('marketing_budgets', 'mkt_data_mkt_budgets', []);
  const media = useDataset<MediaItem>('marketing_media', 'mkt_data_mkt_media', []);
  const vendors = useDataset<MktVendorRec>('marketing_vendors', 'mkt_data_mkt_vendors', []);
  const approvals = useDataset<MktApprovalRec>('marketing_approvals', 'mkt_data_mkt_approvals', []);
  const activity = useDataset<MktActivityRec>('marketing_activity', 'mkt_data_mkt_activity', []);
  const { settings, saveSettings } = useSettings();

  /* ─── Navigation state ─── */
  const [view, setView, viewHref] = useModuleView<View>('marketing', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  const [intent, setIntent] = useState<{ view: View; action: 'create' | 'upload' | 'schedule' | ''; filters: Record<string, string>; nonce: number }>({ view: 'dashboard', action: '', filters: {}, nonce: 0 });
  const [toastMsg, setToastMsg] = useState('');


  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const toast = useCallback((msg: string) => setToastMsg(msg), []);

  const go = useCallback((v: View, filters: Record<string, string> = {}, action: 'create' | 'upload' | 'schedule' | '' = '') => {
    setIntent(prev => ({ view: v, action, filters, nonce: prev.nonce + 1 }));
    setView(v);
  }, [setView]);

  /* ─── Shared helpers ─── */
  const me = currentUser?.username || currentUser?.name || 'system';
  const userName = currentUser?.name || currentUser?.username || me;
  const role = (currentUser as { role?: string } | null)?.role;
  const canApprove = role === 'Super Admin' || role === 'admin' || role === 'Manager';

  const notify = useCallback((user: string, msg: string, refId?: string) => {
    if (!user) return;
    try {
      erp.addNotification({
        message: msg,
        user,
        read: false,
        date: today(),
        requestId: refId || '',
        time: Date.now(),
      });
    } catch { /* notifications are best-effort */ }
  }, [erp]);

  const addActivity = useCallback((refType: string, refId: string, action: string, details?: string) => {
    activity.setRows(prev => [{ id: uid(), refType, refId, user: userName, action, details: details || '', date: today() }, ...prev].slice(0, 400));
  }, [activity, userName]);

  const addApproval = useCallback((a: Omit<MktApprovalRec, 'id'>) => {
    approvals.setRows(prev => [{ ...a, id: uid() }, ...prev]);
  }, [approvals]);

  /* ─── Context object handed to every view ─── */
  const m: Ctx = {
    campaigns: campaigns.rows, setCampaigns: campaigns.setRows,
    posts: posts.rows, setPosts: posts.setRows,
    requests: requests.rows, setRequests: requests.setRows,
    expenses: expenses.rows, setExpenses: expenses.setRows,
    budgets: budgets.rows, setBudgets: budgets.setRows,
    media: media.rows, setMedia: media.setRows,
    vendors: vendors.rows, setVendors: vendors.setRows,
    approvalsLog: approvals.rows, setApprovals: approvals.setRows,
    activity: activity.rows, setActivity: activity.setRows,
    settings, saveSettings,
    me, userName, canApprove,
    notify, addActivity, addApproval, toast, intent, go,
  };

  /* Pending approvals badge */
  const pendingApprovals =
    campaigns.rows.filter(c => c.status === 'Pending Approval' && !c.archived).length +
    posts.rows.filter(p => p.status === 'Pending Approval').length +
    requests.rows.filter(r => r.status === 'Under Review').length +
    expenses.rows.filter(e => e.status === 'Pending Approval').length +
    budgets.rows.filter(b => b.status === 'Pending Approval').length;

  const navigation = (
    <ContextNavigation><nav className={'module-nav-grid ' + styles.navigation} aria-label="Marketing screens">
      {VIEWS.map(item => (
        <a key={item.id} className={'mng-item' + (view === item.id ? ' active' : '')}
          href={viewHref(item.id)} aria-current={view === item.id ? 'page' : undefined}
          onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            setView(item.id);
          }}>
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: item.icon }} />
          <span className="mng-label">{item.label}</span>
          {item.id === 'approvals' && pendingApprovals > 0 && (
            <span className="mng-count" aria-label={pendingApprovals + ' pending'}>{pendingApprovals}</span>
          )}
        </a>
      ))}
    </nav></ContextNavigation>
  );

  return (
    <div className="module-content">
      <ModuleHeader
        moduleId="marketing"
        title={view === 'dashboard' ? undefined : (VIEWS.find(v => v.id === view)?.label)}
        display={view === 'dashboard'}
      />
      <div className={styles.workspace}>
        {view !== 'dashboard' && navigation}
        {view === 'dashboard' && (isLegacyView() ? (USE_PROTO_DASHBOARD ? <ProtoDashboard module="marketing" /> : <DashboardView m={m} navigation={navigation} />) : <DeptHome id="marketing" />)}
        {view === 'campaigns' && <CampaignsView m={m} />}
        {view === 'social' && <SocialView m={m} />}
        {view === 'calendar' && <CalendarV m={m} />}
        {view === 'requests' && <RequestsView m={m} />}
        {view === 'gallery' && <GalleryView m={m} />}
        {view === 'budget' && <BudgetView m={m} />}
        {view === 'expenses' && <ExpensesView m={m} />}
        {view === 'approvals' && <ApprovalsView m={m} />}
        {view === 'reports' && <ReportsView m={m} />}
        {view === 'vendors' && <VendorsView m={m} />}
        {view === 'settings' && <SettingsView m={m} />}
      </div>

      {/* Toast banner */}
      {toastMsg && (
        <div style={{
          position: 'fixed', bottom: 22, right: 22, zIndex: 1100,
          background: '#1D1707', color: '#fff', borderRadius: 10,
          padding: '10px 16px', fontSize: 12, fontWeight: 600,
          boxShadow: '0 6px 20px rgba(29,23,7,0.35)', maxWidth: 380,
        }}>{toastMsg}</div>
      )}
    </div>
  );
}

/* Icon re-export keeps the legacy module-nav consumers stable */
export { ICONS };
