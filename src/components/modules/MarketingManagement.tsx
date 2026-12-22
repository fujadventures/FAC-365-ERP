'use client';

import type { ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { useModuleView } from '@/lib/use-module-view';
import ApprovalsV2 from './marketing/ApprovalsV2';
import AudiencesV2 from './marketing/AudiencesV2';
import CampaignsV2 from './marketing/CampaignsV2';
import ContentV2 from './marketing/ContentV2';
import InboxV2 from './marketing/InboxV2';
import LeadsV2 from './marketing/LeadsV2';
import MediaV2 from './marketing/MediaV2';
import PartnersV2 from './marketing/PartnersV2';
import ReportsV2 from './marketing/ReportsV2';
import RequestsV2 from './marketing/RequestsV2';
import SettingsV2 from './marketing/SettingsV2';
import SpendV2 from './marketing/SpendV2';

/* Marketing: the dashboard and the 12 approved inner pages. Each page brings its own header. */

const PAGES = {
  campaigns: CampaignsV2, social: ContentV2, inbox: InboxV2, audiences: AudiencesV2, leads: LeadsV2, requests: RequestsV2,
  gallery: MediaV2, expenses: SpendV2, vendors: PartnersV2, approvals: ApprovalsV2, reports: ReportsV2, settings: SettingsV2,
} satisfies Record<string, ComponentType>;
type View = 'dashboard' | keyof typeof PAGES;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
const VIEW_MAP: Record<string, View> = {
  marketing: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['marketing-' + id, id])),
  // Older addresses: the calendar is a view of Content & Social, the budget a panel of Spend & Budget.
  'marketing-calendar': 'social', 'marketing-budget': 'expenses',
};

export default function MarketingManagement() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('marketing', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  if (view === 'dashboard') return <div className="module-content"><ModuleHeader moduleId="marketing" display /><DeptHome id="marketing" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page /></div>;
}
