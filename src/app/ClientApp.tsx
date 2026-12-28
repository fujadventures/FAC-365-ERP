'use client';

import { TV_PATH } from '@/lib/dept-dash/tv-list';
import TvScreen from '@/components/ui/TvScreen';
import MyWorkHome from '@/components/ui/MyWorkHome';
import HomeDashboard from '@/components/ui/HomeDashboard';
import { DEPT_HOME } from '@/components/ui/DeptHome';
import { DeptStaff } from '@/components/ui/DeptRoles';
import type { ModuleId } from '@/types';
import ArabicShell from '@/components/layout/ArabicShell';
import NativeTableExports from '@/components/ui/NativeTableExports';

import HrEmployeeRelations from '@/components/modules/hr/HrEmployeeRelations';
import HrRelationsV2 from '@/components/modules/hr/HrRelationsV2';

import {hasOrganizationAccess} from '@/lib/access-policy';



import { useState, useEffect, useSyncExternalStore, type ReactNode } from 'react';

import '@/styles/inner-page-kpis.css';

import ERPTableColumnResize from '@/components/ui/ERPTableColumnResize';

import { useERP } from '@/context/ERPContext';

import { GlassProvider } from '@/components/glassyui/glass-provider';

import { GlassThemeSync } from '@/components/layout/GlassThemeSync';

import { Sidebar } from '@/components/layout/Sidebar';

import { Header } from '@/components/layout/Header';

import { FacButtonStyles } from '@/components/ui/FAC360Buttons';

import { AIModal } from '@/components/modals/AIModal';
import { ApprovalDialogs } from '@/components/approvals/ApprovalDialogs';
import { useCoveringState } from '@/hooks/useCoveringFor';

import { EmployeeModal } from '@/components/modals/EmployeeModal';

import { ProfileModal } from '@/components/modals/ProfileModal';

import RequestFormModal from '@/components/modals/RequestFormModal';

import { getAllowedModules, findNavItem } from '@/data/constants';




import Finance from '@/components/modules/Finance';

import HR from '@/components/modules/HR';

import MarketingManagement from '@/components/modules/MarketingManagement';
import MarketingApprovals from '@/components/modules/marketing/ApprovalsV2';

import EventManagement from '@/components/modules/EventManagement';
import PlanReportsV2 from '@/components/modules/it/PlanReportsV2';
import AssetApprovals from '@/components/modules/assets/ApprovalsV2';
import ScanCard from '@/components/modules/assets/ScanCard';
import DestinationApprovals from '@/components/modules/destination/ApprovalsV2';
import EventApprovals from '@/components/modules/events/ApprovalsV2';
import EventRequests from '@/components/modules/events/RequestsV2';

import Training from '@/components/modules/Training';
import TrainingBudget from '@/components/modules/training/BudgetV2';
import ExplorationApprovals from '@/components/modules/exploration/ApprovalsV2';
import MyTraining from '@/components/modules/training/MyTraining';

import Assets from '@/components/modules/Assets';
import OfficialKpisPage, { officialKpisModule } from '@/components/modules/strategy/OfficialKpisPage';
import { subscribeToNavigation } from '@/lib/erp-routes';
import { useRouteSegment } from '@/lib/use-module-view';
import { MY_WORK, WORKSPACE_OLD_PATHS } from '@/data/workspace-navigation';
import { ORGANIZATION_SIDEBAR_VIEWS } from '@/data/organization-navigation';

import { AssignedProjectApprovals } from '@/components/projects/ProjectWorkflowViews';

import { ProjectFinancePanel, ProjectPersonalTasks } from '@/components/projects/ProjectWorkspacePanels';

import Projects from '@/components/modules/Projects';

import Administration from '@/components/modules/Administration';

import StrategyPlatform from '@/components/modules/StrategyPlatform';

import MyWorkspace, { MyCalendarPage, MyHrPage, MyJourneysPage, MyWorkReportsPage, UpdatesPage } from '@/components/modules/MyWorkspace';

import Designers from '@/components/modules/Designers';

import Photographers from '@/components/modules/Photographers';


import Exploration from '@/components/modules/Exploration';

import Destination from '@/components/modules/Destination';

import IT from '@/components/modules/IT';

import Organization, { MovedTo } from '@/components/modules/Organization';

import Services from '@/components/modules/Services';
import ServicesBudget from '@/components/modules/services/MyBudgetV2';

import EmployeeStrategy from '@/components/modules/EmployeeStrategy';

import WorkReport from '@/components/modules/WorkReport';

import MyJobPage from '@/components/modules/hr/MyJobPage';


import Procurement from '@/components/modules/Procurement';

import Accounting from '@/components/modules/Accounting';

import LPOSystem from '@/components/modules/LPOSystem';


import BudgetPage from '@/components/modules/BudgetPage';

import Documents from '@/components/modules/Documents';




import SurveyBuilder from '@/components/modules/SurveyBuilder';

import AdminPanel from '@/components/modules/AdminPanel';

import VATCompliance from '@/components/modules/VATCompliance';

import PayrollWPS from '@/components/modules/PayrollWPS';

import CRMPipeline from '@/components/modules/CRMPipeline';

import { installModalGuard } from '@/lib/modal-guard';

import { ReportScopeGuard } from '@/components/reports/FinanceReportDownloads';



const LOGIN_TXT = {
  en: {
    title: 'Sign in', desc: 'Use your Centre account to continue.', user: 'User', pass: 'Password', passPh: 'Enter your password',
    show: 'Show password', hide: 'Hide password', remember: 'Remember me', submit: 'Sign in', loading: 'Loading users…', none: 'No users available',
    errUser: 'Select a user.', errPass: 'Enter your password.', errBad: 'The user or password is not correct.',
    mfaTitle: 'Two-step verification', mfaDesc: 'Enter the 6-digit code from your authenticator app.', mfaLabel: 'Verification code', verify: 'Verify', back: 'Back to sign in',
    errOtp: 'Enter the 6-digit code.', errOtpBad: 'The code is not correct. Try again.',
    only: 'Authorised Centre staff only', lang: 'العربية', langLabel: 'Switch to Arabic',
    lineA: 'One place for the Centre\'s work.', lineB: 'Requests, approvals and records for every office, department and unit.',
  },
  ar: {
    title: 'سجّل الدخول', desc: 'استخدم حسابك في المركز للمتابعة.', user: 'المستخدم', pass: 'كلمة المرور', passPh: 'أدخل كلمة المرور',
    show: 'إظهار كلمة المرور', hide: 'إخفاء كلمة المرور', remember: 'تذكّرني', submit: 'سجّل الدخول', loading: 'جارٍ تحميل المستخدمين…', none: 'لا يوجد مستخدمون',
    errUser: 'اختر المستخدم.', errPass: 'أدخل كلمة المرور.', errBad: 'المستخدم أو كلمة المرور غير صحيحة.',
    mfaTitle: 'التحقق بخطوتين', mfaDesc: 'أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.', mfaLabel: 'رمز التحقق', verify: 'تحقّق', back: 'العودة إلى تسجيل الدخول',
    errOtp: 'أدخل الرمز المكوّن من 6 أرقام.', errOtpBad: 'الرمز غير صحيح. حاول مرة أخرى.',
    only: 'للموظفين المصرّح لهم في المركز فقط', lang: 'English', langLabel: 'التبديل إلى الإنجليزية',
    lineA: 'مكان واحد لعمل المركز.', lineB: 'الطلبات والاعتمادات والسجلات لكل مكتب وقسم وشعبة.',
  },
} as const;

function LoginOverlay() {
  const { login, confirmMfa, loggedIn, erpSettings, lang, toggleLang } = useERP() as any;
  const ar = lang === 'ar';
  const T = LOGIN_TXT[ar ? 'ar' : 'en'];
  const [selUser, setSelUser] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<'' | 'errUser' | 'errPass' | 'errBad' | 'errOtp' | 'errOtpBad'>('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [users, setUsers] = useState<{ username: string; name: string; role: string; dept: string }[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);

  // Public sign-in directory for the dropdown (profile fields only).
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/login-users')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled) return;
        const list = Array.isArray(d?.users) ? d.users : [];
        setUsers(list);
        setUsersLoading(false);
        if (list.length) {
          setSelUser(prev => prev || (list.find((u: { username: string }) => u.username === 'admin')?.username || list[0].username));
        }
      })
      .catch(() => { if (!cancelled) setUsersLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const handleLogin = async () => {
    if (!selUser) { setError('errUser'); return; }
    if (!password) { setError('errPass'); return; }
    if (busy) return;
    setError('');
    setBusy(true);
    let result: unknown;
    try { result = await login(selUser, password); } finally { setBusy(false); }
    if (result === 'mfa_required') { setMfaRequired(true); return; }
    if (!result) { setError('errBad'); return; }
  };

  const handleMfa = async () => {
    if (!otp) { setError('errOtp'); return; }
    if (busy) return;
    setError('');
    setBusy(true);
    let ok = false;
    try { ok = await confirmMfa(otp); } finally { setBusy(false); }
    if (!ok) { setError('errOtpBad'); return; }
  };

  if (loggedIn) return null;
  const heading = !ar && erpSettings?.loginHeading ? erpSettings.loginHeading : T.title;

  return (
    <div className="fac-login" dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} data-no-translate>
      <main className="fac-login-side">
        <div className="fac-login-top">
          <img src="/brand/fac-logo.png" alt={ar ? 'مركز الفجيرة للمغامرات' : 'Fujairah Adventures Centre'} className="fac-login-mark" />
          <button type="button" className="fac-login-lang" onClick={toggleLang} aria-label={T.langLabel}>{T.lang}</button>
        </div>

        <section className="fac-login-card" aria-labelledby="fac-login-title">
          {!mfaRequired ? (
            <>
              <h1 id="fac-login-title">{heading}</h1>
              <p className="fac-login-desc">{T.desc}</p>
              <form onSubmit={e => { e.preventDefault(); handleLogin(); }} noValidate>
                <label className="fac-login-field">
                  <span>{T.user}</span>
                  <select value={selUser} onChange={e => setSelUser(e.target.value)} autoComplete="username" aria-label={T.user} disabled={usersLoading}>
                    {usersLoading && <option value="">{T.loading}</option>}
                    {!usersLoading && !users.length && <option value="">{T.none}</option>}
                    {users.map(u => (<option key={u.username} value={u.username}>{u.name}</option>))}
                  </select>
                </label>
                <label className="fac-login-field">
                  <span>{T.pass}</span>
                  <span className="fac-login-pass">
                    <input type={showPass ? 'text' : 'password'} placeholder={T.passPh} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" aria-invalid={error === 'errPass' || error === 'errBad'} />
                    <button type="button" className="fac-login-eye" onClick={() => setShowPass(v => !v)} aria-label={showPass ? T.hide : T.show} aria-pressed={showPass}>
                      {showPass
                        ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7a12.7 12.7 0 01-3.2 4.3M6.1 6.1A12.6 12.6 0 002 12c1 2.5 5 7 10 7a9.6 9.6 0 004.4-1"/></svg>
                        : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z"/><circle cx="12" cy="12" r="3"/></svg>}
                    </button>
                  </span>
                </label>
                <label className="fac-login-remember"><input type="checkbox" /> {T.remember}</label>
                <button type="submit" className="fac-login-submit" disabled={busy} aria-busy={busy}>{T.submit}</button>
                {error && <p className="fac-login-error" role="alert">{T[error]}</p>}
              </form>
            </>
          ) : (
            <>
              <h1 id="fac-login-title">{T.mfaTitle}</h1>
              <p className="fac-login-desc">{T.mfaDesc}</p>
              <form onSubmit={e => { e.preventDefault(); handleMfa(); }} noValidate>
                <label className="fac-login-field">
                  <span>{T.mfaLabel}</span>
                  <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} className="fac-login-otp" dir="ltr" />
                </label>
                <button type="submit" className="fac-login-submit" disabled={busy} aria-busy={busy}>{T.verify}</button>
                <button type="button" className="fac-login-back" onClick={() => { setMfaRequired(false); setOtp(''); setError(''); }}>{T.back}</button>
                {error && <p className="fac-login-error" role="alert">{T[error]}</p>}
              </form>
            </>
          )}
        </section>

        <footer className="fac-login-foot">
          <img src="/fujaira.png" alt={ar ? 'حكومة الفجيرة' : 'Government of Fujairah'} />
          <span>{T.only}</span>
        </footer>
      </main>

      <aside className="fac-login-hero" aria-hidden="true">
        <svg className="fac-login-contours" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice">
          <g fill="none" stroke="#DAD7CB" strokeOpacity=".16" strokeWidth="1.4">
            <path d="M-20 470 C 90 400 160 430 250 360 S 420 250 620 300"/>
            <path d="M-20 500 C 100 430 170 470 270 400 S 440 300 620 340"/>
            <path d="M-20 530 C 110 470 190 505 290 440 S 460 350 620 380"/>
            <path d="M-20 560 C 120 505 210 540 310 480 S 480 400 620 420"/>
            <path d="M-20 440 C 80 370 150 390 235 320 S 400 200 620 260"/>
            <path d="M-20 410 C 70 340 140 350 220 280 S 380 150 620 220"/>
          </g>
        </svg>
        <div className="fac-login-hero-in">
          <img src="/brand/fac-logo-light.png" alt="" className="fac-login-hero-mark" />
          <p className="fac-login-hero-a">{T.lineA}</p>
          <p className="fac-login-hero-b">{T.lineB}</p>
        </div>
      </aside>
    </div>
  );
}



const onFaultPage = () => typeof window !== 'undefined' && window.location.pathname === '/assets/report-fault';

function ModuleContent({ module }: { module: string }) {

  const { activeModule, loggedIn, currentUser, setActiveModule } = useERP();
  // Out of office (B4b): the departments of the people this account covers for open too.
  const { list: coveringFor, loaded: coveringLoaded, doors } = useCoveringState(currentUser?.username);

  // My work and the older addresses share the dashboard's module, so the address decides.
  const { path } = useRouteSegment('');
  const tvPath = path === TV_PATH || path.startsWith(`${TV_PATH}/`);
  const ownAddress = tvPath || path === MY_WORK || Object.hasOwn(WORKSPACE_OLD_PATHS, path);

  const financeManager = currentUser?.role === 'Manager' && currentUser?.dept === 'Finance';



  // Finance managers have a Finance-only workspace. Keep them on /finance even

  // if a stale "dashboard" module was saved from their manager session.

  useEffect(() => {

    // Out of office (B4b): the screens of the people being covered for stay reachable.
    if (loggedIn && financeManager && !coveringLoaded || ownAddress) return;
    const covered = coveringFor.flatMap(u => getAllowedModules(u.dept, u.role));
    const visiting = Object.hasOwn(DEPT_HOME, activeModule) && !getAllowedModules('Finance', 'Manager').includes(activeModule as ModuleId);
    if (loggedIn && financeManager && !visiting && !['finance','planner','journeys','calendar','notifications','my-work-reports','hr-self-service','my-job','employee-grievances','hr-announcements',...ORGANIZATION_SIDEBAR_VIEWS.map(view => view.id),'projects-approvals','projects-budget','projects-mytasks','marketing-approvals','events-approvals','destination-approvals','training-budget','exploration-approvals','services-my-budget','my-training','events-requests', ...(doors.includes('exploration') ? ['exploration'] : []), ...(doors.some(id => id.startsWith('strategy-')) ? ['strategy'] : []), ...(doors.some(id => id.startsWith('assets')) || onFaultPage() ? ['assets'] : []), ...(doors.includes('it-plan-reports') ? ['it', 'it-reports'] : []), ...covered].includes(activeModule)) {

      setActiveModule('finance');

    }

  }, [loggedIn, financeManager, activeModule, setActiveModule, coveringFor, coveringLoaded, doors, ownAddress]);



  if (!loggedIn) return null;
  if (tvPath) return <TvScreen dept={path.split('/')[2] || ''} />;
  if (path === MY_WORK) return <MyWorkHome />;
  if (ownAddress) return <MovedTo path={WORKSPACE_OLD_PATHS[path]} />;

  const allowedIds = currentUser ? [...new Set([getAllowedModules(currentUser.dept, currentUser.role), ...coveringFor.map(u => getAllowedModules(u.dept, u.role)), doors.filter(id => id === 'assets' || id.startsWith('exploration')) as ReturnType<typeof getAllowedModules>].flat())] : [];

  const isFinanceManager = financeManager;

  const isMgr = hasOrganizationAccess(currentUser);

  // Finance managers land on the Finance dashboard, never the organisation

  // command centre (which lists every department).

  const isUnitHead = currentUser?.role === 'Manager';
  /* Home = "My work today" for everyone; heads of unit and organisation-wide
     roles also get the overview computed from real records (no mock figures). */
  const mgrDash = isFinanceManager ? <><MyWorkHome showOverviewLink /><Finance /></> : (isMgr || isUnitHead) ? <HomeDashboard canSeeCentre={isMgr} /> : <MyWorkHome />;

  /* Administration pages live under /administration/<page>. Some page ids
     (incoming, calendar, approvals...) are also registered as their own modules,
     which sent those addresses to the wrong screen (Calendar opened Assets). */
  if (typeof window !== 'undefined' && /^\/administration(\/|$)/.test(window.location.pathname) && allowedIds.includes('administration')) return <Administration />;
  // Anybody in the centre may report a fault on an asset.
  if (onFaultPage()) return <div className="module-content"><ScanCard code={new URLSearchParams(window.location.search).get('tag') || ''} /></div>;
  // A line manager decides an equipment request without owning the Assets workspace.
  if (activeModule === 'assets' && !allowedIds.includes('assets') && doors.includes('assets-approvals')) return <div className="module-content"><AssetApprovals /></div>;
  // An IT plan report may be sent to somebody outside IT for approval.
  if (['it', 'it-reports'].includes(activeModule) && !allowedIds.includes('it') && doors.includes('it-plan-reports')) return <div className="module-content"><PlanReportsV2 /></div>;
  if (activeModule === 'strategy' && !allowedIds.includes('strategy') && doors.some(id => id.startsWith('strategy-'))) return <StrategyPlatform doors={doors} />;

  // Another department's address: what this person asked it for, never its figures.
  if (!allowedIds.includes(activeModule) && Object.hasOwn(DEPT_HOME, activeModule)) return <div className="module-content"><DeptStaff key={activeModule} dept={activeModule} /></div>;
  if (!allowedIds.includes(activeModule)) return mgrDash;

  if (activeModule === 'projects-budget' && !allowedIds.includes('projects')) return <><ProjectFinancePanel standalone /><AssignedProjectApprovals embedded /></>;

  if (activeModule === 'marketing-approvals' && !allowedIds.includes('marketing')) return <div className="module-content"><MarketingApprovals /></div>;

  if (activeModule === 'events-approvals' && !allowedIds.includes('events')) return <div className="module-content"><EventApprovals /></div>;

  if (activeModule === 'destination-approvals' && !allowedIds.includes('destination')) return <div className="module-content"><DestinationApprovals /></div>;

  if (activeModule === 'exploration-approvals' && !allowedIds.includes('exploration')) return <div className="module-content"><ExplorationApprovals /></div>;

  if (activeModule === 'services-my-budget' && !allowedIds.includes('services')) return <div className="module-content"><ServicesBudget /></div>;

  if (activeModule === 'training-budget' && !allowedIds.includes('training')) return <div className="module-content"><TrainingBudget /></div>;

  if (activeModule === 'events-requests' && !allowedIds.includes('events')) return <div className="module-content"><EventRequests /></div>;

  if (activeModule === 'projects-mytasks' && !allowedIds.includes('projects')) return <ProjectPersonalTasks />;

  if (activeModule === 'projects-approvals' && !allowedIds.includes('projects')) return <AssignedProjectApprovals />;

  switch (module) {

    case 'dashboard': return mgrDash;

    case 'finance': return <Finance />;

    case 'employee-grievances': return <HrRelationsV2 onAnnouncements={() => setActiveModule('hr-announcements')} />;

    case 'hr-announcements': return <HrEmployeeRelations kind="announcements" />;

    case 'hr': return <HR />;

    case 'hr-dashboard': return <HR />;

    case 'hr-employees': return <HR />;

    case 'hr-documents': return <HR />;

    case 'hr-attendance': return <HR />;

    case 'hr-leave': return <HR />;

    case 'hr-requests': return <HR />;

    case 'hr-recruitment': return <HR />;

    case 'hr-onboarding': return <HR />;

    case 'hr-performance': return <HR />;

    case 'hr-self-service': return allowedIds.includes('hr') && new URLSearchParams(window.location.search).has('legacy') ? <HR /> : <MyHrPage />;

    case 'hr-payroll': return <HR />;

    case 'hr-wps': return <HR />;

    case 'hr-approvals': return <HR />;

    case 'hr-calendar': return <HR />;

    case 'hr-executive': return <HR />;

    case 'hr-budget': return <HR />;

    case 'hr-users': return <HR />;

    case 'hr-settings': return <HR />;

    case 'marketing': return <MarketingManagement />;

    case 'marketing-dashboard': return <MarketingManagement />;

    case 'marketing-campaigns': return <MarketingManagement />;

    case 'marketing-social': return <MarketingManagement />;

    case 'marketing-inbox': return <MarketingManagement />;

    case 'marketing-audiences': return <MarketingManagement />;

    case 'marketing-leads': return <MarketingManagement />;

    case 'marketing-requests': return <MarketingManagement />;

    case 'marketing-gallery': return <MarketingManagement />;

    case 'marketing-expenses': return <MarketingManagement />;

    case 'marketing-approvals': return <MarketingManagement />;

    case 'marketing-reports': return <MarketingManagement />;

    case 'marketing-vendors': return <MarketingManagement />;

    case 'marketing-settings': return <MarketingManagement />;

    case 'events': return <EventManagement />;

    case 'events-dashboard': return <EventManagement />;

    case 'events-all': return <EventManagement />;

    case 'events-workspace': return <EventManagement />;

    case 'events-requests': return <EventManagement />;

    case 'events-registrations': return <EventManagement />;

    case 'events-venues': return <EventManagement />;

    case 'events-vendors': return <EventManagement />;

    case 'events-budget': return <EventManagement />;

    case 'events-safety': return <EventManagement />;

    case 'events-approvals': return <EventManagement />;

    case 'events-reports': return <EventManagement />;

    case 'events-settings': return <EventManagement />;

    case 'training': case 'training-budget': return <Training />;

    case 'assets': return <Assets />;

    case 'work-orders': return <Assets />;

    case 'journeys': return <MyJourneysPage />;

    case 'calendar': return <MyCalendarPage />;

    case 'notifications': return <UpdatesPage />;

    case 'warranties': return <Assets />;

    case 'vendors': return <Assets />;

    case 'tags': return <Assets />;

    case 'asset-reports': return <Assets />;

    case 'asset-settings': return <Assets />;

    case 'asset-dashboard': return <Assets />;

    case 'all-assets': return <Assets />;

    case 'asset-categories': return <Assets />;

    case 'asset-assignments': return <Assets />;

    case 'maintenance': return <Assets />;

    case 'projects': return <Projects />;

    case 'projects-myprojects': return <Projects />;

    case 'projects-mytasks': return <Projects />;

    case 'projects-budget':

    case 'projects-approvals': return <Projects />;

    case 'administration': return <Administration />;

    case 'strategy': return <StrategyPlatform />;

    case 'planner': return <MyWorkspace />;

    case 'exploration': case 'exploration-approvals': return <Exploration />;

    case 'destination': return <Destination />;

    case 'destination-dashboard': return <Destination />;

    case 'destination-sites': return <Destination />;

    case 'destination-rangers': return <Destination />;

    case 'destination-incidents': return <Destination />;

    case 'destination-fines': return <Destination />;

    case 'destination-inspections': return <Destination />;

    case 'destination-maintenance': return <Destination />;

    case 'destination-facilities': return <Destination />;

    case 'destination-budget': return <Destination />;

    case 'destination-approvals': return <Destination />;

    case 'destination-reports': return <Destination />;

    case 'destination-settings': return <Destination />;

    case 'it': return <IT />;

    case 'it-dashboard': return <IT />;

    case 'it-tickets': return <IT />;

    case 'it-projects': return <IT />;

    case 'it-digital': return <IT />;

    case 'it-assets': return <IT />;

    case 'it-security': return <IT />;

    case 'it-requests': return <IT />;

    case 'it-calendar': return <IT />;

    case 'it-notifications': return <IT />;

    case 'it-budget': return <IT />;

    case 'it-reports': return <IT />;

    case 'it-settings': return <IT />;

    case 'requests': case 'approvals-inbox': case 'delegations': case 'services-catalogue': case 'budget-management': case 'department-status': case 'reports': return <Organization page={module} />;

    case 'adventure': return <Assets />;

    case 'services': case 'services-my-budget': return <Services />;

        case 'employee-strategy': return <ReportScopeGuard section="Strategy"><EmployeeStrategy /></ReportScopeGuard>;

    case 'designers': return <ReportScopeGuard section="Design Studio"><Designers /></ReportScopeGuard>;

    case 'photographers': return <ReportScopeGuard section="Photography"><Photographers /></ReportScopeGuard>;

    case 'kpi': return <MovedTo path={allowedIds.includes('department-status') ? '/department-status' : '/my-job'} />;

    case 'work-report': return <ReportScopeGuard section="Work Reports"><WorkReport /></ReportScopeGuard>;

    case 'my-work-reports': return <MyWorkReportsPage />;

    case 'my-job': return <MyJobPage />;

    case 'my-training': return <div className="module-content"><MyTraining /></div>;

    case 'procurement': return <ReportScopeGuard section="Procurement"><Procurement /></ReportScopeGuard>;

    case 'accounting': return <ReportScopeGuard section="Accounting"><Accounting /></ReportScopeGuard>;

    case 'lpo-system': return <ReportScopeGuard section="Procurement"><LPOSystem /></ReportScopeGuard>;

    case 'my-budget': return <ReportScopeGuard section="Budget"><BudgetPage /></ReportScopeGuard>;

    case 'official-letters': return <MovedTo path="/administration/outgoing" />;

    case 'document-management': return <Documents />;

    case 'client-experience': return <ReportScopeGuard section="Customer Experience"><SurveyBuilder /></ReportScopeGuard>;

    case 'admin-panel': return <ReportScopeGuard section="Administration"><AdminPanel /></ReportScopeGuard>;

    case 'vat': return <ReportScopeGuard section="Finance"><VATCompliance /></ReportScopeGuard>;

    case 'payroll': return <ReportScopeGuard section="HR"><PayrollWPS /></ReportScopeGuard>;

    case 'crm': return <ReportScopeGuard section="Marketing"><CRMPipeline /></ReportScopeGuard>;

    // Doors that duplicate another module's screen still have to land on that

    // screen; without a case they fell through to the dashboard.

    case 'employee-management': return <HR />;

    case 'device-management': return <IT />;

    case 'help-desk': return <IT />;

    default: return mgrDash;

  }

}



export default function ClientApp() {

  const { loggedIn, activeModule, currentUser, darkMode } = useERP();

  const compactKpis = activeModule !== 'dashboard' && !!currentUser && getAllowedModules(currentUser.dept, currentUser.role).includes(activeModule);

  const [mounted, setMounted] = useState(false);

  useEffect(() => { installModalGuard(); setMounted(true); }, []);

  if (!mounted) return <div className="app-loading"><div className="app-loading-spinner"><div className="spinner-ring"></div><div className="app-loading-text">Loading...</div></div></div>;

  return (

    <GlassProvider defaultTheme={darkMode ? 'dark' : 'light'}>

      <GlassThemeSync />

      <LoginOverlay />

      {loggedIn && (

        <div id="app" className="fac-premium">

          <FacButtonStyles />

          <ArabicShell />
          <Sidebar />

          <div id="main">

            <Header />

            <div id="content" data-erp-kpi-scope={compactKpis ? 'inner' : undefined}><ERPTableColumnResize /><OfficialKpisRoute><ModuleContent module={activeModule} /></OfficialKpisRoute><NativeTableExports scope={String(activeModule)} /></div>

          </div>

          <AIModal />

          <ApprovalDialogs />

          <EmployeeModal />

          <RequestFormModal />

          <ProfileModal />

        </div>

      )}

    </GlassProvider>

  );

}

const currentPath = () => (typeof window === 'undefined' ? '/' : window.location.pathname);

/** /<department>/official-kpis shows that department's official KPIs instead of its dashboard. */
function OfficialKpisRoute({ children }: { children: ReactNode }) {
  const pathname = useSyncExternalStore(subscribeToNavigation, currentPath, () => '/');
  const moduleId = officialKpisModule(pathname);
  return moduleId ? <OfficialKpisPage moduleId={moduleId} /> : <>{children}</>;
}
