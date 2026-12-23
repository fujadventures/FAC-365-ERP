'use client';

import type { ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { EVENT_OLD_VIEWS, type EventPage } from '@/data/event-workspace-navigation';
import { useModuleView, useRouteSegment } from '@/lib/use-module-view';
import { EventFinanceDetail } from './EventFinance';
import AllEventsV2 from './events/AllEventsV2';
import ApprovalsV2 from './events/ApprovalsV2';
import BudgetV2 from './events/BudgetV2';
import RegistrationsV2 from './events/RegistrationsV2';
import ReportsV2 from './events/ReportsV2';
import RequestsV2 from './events/RequestsV2';
import SafetyV2 from './events/SafetyV2';
import SettingsV2 from './events/SettingsV2';
import VendorsV2 from './events/VendorsV2';
import VenuesV2 from './events/VenuesV2';
import WorkspaceV2 from './events/WorkspaceV2';

/* Events: the dashboard and the 11 approved inner pages. Each page brings its own header. */

const PAGES: Record<EventPage, ComponentType> = {
  all: AllEventsV2, workspace: WorkspaceV2, requests: RequestsV2, registrations: RegistrationsV2, venues: VenuesV2, vendors: VendorsV2,
  budget: BudgetV2, safety: SafetyV2, approvals: ApprovalsV2, reports: ReportsV2, settings: SettingsV2,
};
type View = 'dashboard' | EventPage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  events: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['events-' + id, id])),
  ...Object.fromEntries(Object.entries(EVENT_OLD_VIEWS).map(([old, page]) => ['events-' + old, page])),
};

export default function EventManagement() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('events', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  const { params } = useRouteSegment('events');
  if (view === 'dashboard') return <div className="module-content"><ModuleHeader moduleId="events" display /><DeptHome id="events" /></div>;
  // One event's LPOs, cash advances and bills: the same screen Finance works from.
  const event = view === 'budget' && params.get('finance') === '1' ? params.get('event') : '';
  if (event) {
    return (
      <div className="module-content">
        <p style={{ margin: '0 0 12px' }}><a className="btn-sm btn-outline" href="/events/budget">Back to Budget &amp; Sponsors</a></p>
        <EventFinanceDetail key={event} eventId={event} embedded />
      </div>
    );
  }
  const Page = PAGES[view];
  return <div className="module-content"><Page /></div>;
}
