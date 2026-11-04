/*
 * Marketing Management — module shell.
 * Owns the marketing datasets (server-persisted via /api/data with
 * localStorage mirrors under mkt_data_*), the settings record, the shared
 * intent/toast state, and the sub-navigation between the 12 views.
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import {
  View, VIEWS, ICONS, VIEW_GROUPS, GROUPED_VIEW_PARENT, useDataset, useSettings, Ctx,
} from './marketing/shared';
import DashboardView from './marketing/DashboardView';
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
  const [view, setView] = useState<View>(() => VIEW_MAP[activeModule] || 'dashboard');
  const [intent, setIntent] = useState<{ view: View; action: 'create' | 'upload' | 'schedule' | ''; filters: Record<string, string>; nonce: number }>({ view: 'dashboard', action: '', filters: {}, nonce: 0 });
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    const v = VIEW_MAP[activeModule];
    if (v) setView(v);
  }, [activeModule]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const toast = useCallback((msg: string) => setToastMsg(msg), []);

  const go = useCallback((v: View, filters: Record<string, string> = {}, action: 'create' | 'upload' | 'schedule' | '' = '') => {
    setIntent(prev => ({ view: v, action, filters, nonce: prev.nonce + 1 }));
    setView(v);
  }, []);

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

  const navView: View = GROUPED_VIEW_PARENT[view] ?? view;
  const groupTabs = VIEW_GROUPS.find(g => g.tabs.some(t => t.id === view))?.tabs ?? [];

  return (
    <div className="module-content">
      <ModuleHeader moduleId="marketing" />
      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Marketing Module</div>
          {VIEWS.map(v => (
            <div
              key={v.id}
              className={`mn-item ${view === v.id ? 'active' : ''}`}
              onClick={() => setView(v.id)}
              title={v.label}
            >
              <span dangerouslySetInnerHTML={{ __html: v.icon }} />
              <span style={{ flex: 1 }}>{v.label}</span>
              {v.id === 'approvals' && pendingApprovals > 0 && (
                <span style={{
                  background: '#B91C1C', color: '#fff', borderRadius: 10,
                  fontSize: 9.5, fontWeight: 700, padding: '1px 7px',
                }}>{pendingApprovals}</span>
              )}
            </div>
          ))}
        </nav>
        <div style={{ flex: 1, minWidth: 0 }}>
          
          {view === 'dashboard' && <DashboardView m={m} />}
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
      </div>

      {/* Toast banner */}
      {toastMsg && (
        <div style={{
          position: 'fixed', bottom: 22, right: 22, zIndex: 1100,
          background: '#0F172A', color: '#fff', borderRadius: 8,
          padding: '10px 16px', fontSize: 12, fontWeight: 600,
          boxShadow: '0 6px 20px rgba(15,23,42,0.35)', maxWidth: 380,
        }}>{toastMsg}</div>
      )}
    </div>
  );
}

/* Icon re-export keeps the legacy module-nav consumers stable */
export { ICONS };
