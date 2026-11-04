'use client';

import { useState, useEffect } from 'react';
import '@/styles/inner-page-kpis.css';
import ERPTableColumnResize from '@/components/ui/ERPTableColumnResize';
import { useERP } from '@/context/ERPContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { AIModal } from '@/components/modals/AIModal';
import { EmployeeModal } from '@/components/modals/EmployeeModal';
import { ProfileModal } from '@/components/modals/ProfileModal';
import RequestFormModal from '@/components/modals/RequestFormModal';
import { getAllowedModules, findNavItem } from '@/data/constants';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import Finance from '@/components/modules/Finance';
import HR from '@/components/modules/HR';
import Marketing from '@/components/modules/Marketing';
import MarketingManagement from '@/components/modules/MarketingManagement';
import EventManagement from '@/components/modules/EventManagement';
import Training from '@/components/modules/Training';
import Assets from '@/components/modules/Assets';
import Projects from '@/components/modules/Projects';
import Administration from '@/components/modules/Administration';
import AdministrationNew from '@/components/modules/AdministrationNew';
import StrategyPlatform from '@/components/modules/StrategyPlatform';
import PlannerView from '@/components/modules/Planner';
import Designers from '@/components/modules/Designers';
import Photographers from '@/components/modules/Photographers';
import KPIModule from '@/components/modules/KPIModule';
import Exploration from '@/components/modules/Exploration';
import Destination from '@/components/modules/Destination';
import IT from '@/components/modules/IT';
import Requests from '@/components/modules/Requests';
import Services from '@/components/modules/Services';
import EmployeeStrategy from '@/components/modules/EmployeeStrategy';
import WorkReport from '@/components/modules/WorkReport';
import MyWorkReports from '@/components/modules/MyWorkReports';
import ReportsPanel from '@/components/modules/ReportsPanel';
import Procurement from '@/components/modules/Procurement';
import Accounting from '@/components/modules/Accounting';
import LPOSystem from '@/components/modules/LPOSystem';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import BudgetPage from '@/components/modules/BudgetPage';
import Documents from '@/components/modules/Documents';
import OfficialLetters from '@/components/modules/OfficialLetters';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import SurveyBuilder from '@/components/modules/SurveyBuilder';
import AdminPanel from '@/components/modules/AdminPanel';
import VATCompliance from '@/components/modules/VATCompliance';
import PayrollWPS from '@/components/modules/PayrollWPS';
import CRMPipeline from '@/components/modules/CRMPipeline';
import { installModalGuard } from '@/lib/modal-guard';

function LoginOverlay() {
  const { login, confirmMfa, loggedIn, erpSettings } = useERP();
  const [selUser, setSelUser] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);

  const handleLogin = async () => {
    if (!selUser) { setError('Please enter your username'); return; }
    if (!password) { setError('Password is required'); return; }
    setError('');
    const result = await login(selUser, password);
    if (result === 'mfa_required') { setMfaRequired(true); return; }
    if (!result) { setError('Invalid username or password'); return; }
  };

  const handleMfa = async () => {
    if (!otp) { setError('Enter the 6-digit code'); return; }
    setError('');
    const ok = await confirmMfa(otp);
    if (!ok) { setError('Invalid code. Try again.'); return; }
  };

  if (loggedIn) return null;
  return (
    <div className="login-overlay">
      <div className="login-left">
        <div className="login-wrap">
          <div className="login-card">
            <div className="login-brand">
              <img
                src="/fac-logo.png"
                alt="Fujairah Adventures Centre"
                className="login-brand-img"
                onError={e => {
                  e.currentTarget.style.display = 'none';
                  const fb = e.currentTarget.parentElement?.querySelector('.login-brand-fallback') as HTMLElement | null;
                  if (fb) fb.style.display = 'flex';
                }}
              />
              <div className="login-brand-fallback"><span>🏔️</span></div>
            </div>
            {!mfaRequired ? (
              <>
                <h2>{erpSettings.loginHeading || 'Welcome Back'}</h2>
                <p className="login-desc">Sign in to your account</p>
                <form onSubmit={e => { e.preventDefault(); handleLogin(); }}>
                  <div className="field">
                    <label>Username</label>
                    <input
                      type="text"
                      placeholder="Enter username"
                      value={selUser}
                      onChange={e => setSelUser(e.target.value)}
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                  </div>
                  <div className="field">
                    <label>Password</label>
                    <input type="password" placeholder="Enter password" value={password} onChange={e => setPassword(e.target.value)} />
                  </div>
                  <div className="login-row">
                    <label className="remember"><input type="checkbox" /> Remember me</label>
                  </div>
                  <button type="submit" className="login-btn-primary">Sign In</button>
                  {error && <div className="login-error-new">{error}</div>}
                </form>
              </>
            ) : (
              <>
                <h2>Two-Factor Authentication</h2>
                <p className="login-desc">Enter the 6-digit code from your authenticator app</p>
                <form onSubmit={e => { e.preventDefault(); handleMfa(); }}>
                  <div className="field">
                    <label>Authentication Code</label>
                    <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center', fontWeight: 700 }} />
                  </div>
                  <button type="submit" className="login-btn-primary">Verify</button>
                  <button type="button" onClick={() => { setMfaRequired(false); setOtp(''); setError(''); }} style={{ marginTop: 8, width: '100%', padding: '10px', background: 'none', border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>Back to Login</button>
                  {error && <div className="login-error-new">{error}</div>}
                </form>
              </>
            )}
            <div className="login-footer-info" style={{ textAlign: 'center', marginTop: 14, fontSize: 12, color: '#9c9683' }}>
              {erpSettings.orgName || 'Fujairah Adventures Centre'} · Authorized Personnel Only
            </div>
          </div>
          <div className="login-foot-strip">
            <img src="/fujaira.png" alt="Fujairah" />
            <div className="sep" />
            <img src="/fac-logo.png" alt="FAC" />
            <div className="sep" />
            <div className="foot-text">{(erpSettings.orgName || 'Fujairah Adventures Centre').split('\n')[0]}<br />Authorized Personnel Only</div>
          </div>
        </div>
      </div>
      <div className="login-right" />
    </div>
  );
}

function ModuleContent() {
  const { activeModule, loggedIn, currentUser } = useERP();
  if (!loggedIn) return null;
  const allowedIds = currentUser ? getAllowedModules(currentUser.dept, currentUser.role) : [];
  const isMgr = currentUser?.role === 'Manager' || currentUser?.role === 'Super Admin';
  const mgrDash = isMgr ? <ManagerDashboard /> : <EmployeeDashboard />;
  if (!allowedIds.includes(activeModule)) return mgrDash;
  switch (activeModule) {
    case 'dashboard': return mgrDash;
    case 'finance': return <Finance />;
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
    case 'hr-self-service': return <HR />;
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
    case 'marketing-calendar': return <MarketingManagement />;
    case 'marketing-requests': return <MarketingManagement />;
    case 'marketing-gallery': return <MarketingManagement />;
    case 'marketing-budget': return <MarketingManagement />;
    case 'marketing-expenses': return <MarketingManagement />;
    case 'marketing-approvals': return <MarketingManagement />;
    case 'marketing-reports': return <MarketingManagement />;
    case 'marketing-vendors': return <MarketingManagement />;
    case 'marketing-settings': return <MarketingManagement />;
    case 'events': return <EventManagement />;
    case 'events-dashboard': return <EventManagement />;
    case 'events-all': return <EventManagement />;
    case 'events-calendar': return <EventManagement />;
    case 'events-requests': return <EventManagement />;
    case 'events-planning': return <EventManagement />;
    case 'events-attendees': return <EventManagement />;
    case 'events-venues': return <EventManagement />;
    case 'events-vendors': return <EventManagement />;
    case 'events-tasks': return <EventManagement />;
    case 'events-budget': return <EventManagement />;
    case 'events-expenses': return <EventManagement />;
    case 'events-documents': return <EventManagement />;
    case 'events-approvals': return <EventManagement />;
    case 'events-reports': return <EventManagement />;
    case 'events-settings': return <EventManagement />;
    case 'events-proposals': return <EventManagement />;
    case 'events-resources': return <EventManagement />;
    case 'events-logistics': return <EventManagement />;
    case 'events-procurement': return <EventManagement />;
    case 'events-sponsorships': return <EventManagement />;
    case 'events-risk': return <EventManagement />;
    case 'events-safety': return <EventManagement />;
    case 'events-permits': return <EventManagement />;
    case 'events-feedback': return <EventManagement />;
    case 'events-notifications': return <EventManagement />;
    case 'events-department-budget': return <EventManagement />;
    case 'training': return <Training />;
    case 'assets': return <Assets />;
    case 'work-orders': return <Assets />;
    case 'calendar': return <Assets />;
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
    case 'projects-approvals': return <Projects />;
    case 'administration': return <AdministrationNew />;
    case 'strategy': return <StrategyPlatform />;
    case 'planner': return <PlannerView />;
    case 'exploration': return <Exploration />;
    case 'destination': return <Destination />;
    case 'destination-dashboard': return <Destination />;
    case 'destination-destinations': return <Destination />;
    case 'destination-rangers': return <Destination />;
    case 'destination-maintenance': return <Destination />;
    case 'destination-modifications': return <Destination />;
    case 'destination-inspections': return <Destination />;
    case 'destination-assets': return <Destination />;
    case 'destination-finance': return <Destination />;
    case 'destination-budget': return <Destination />;
    case 'destination-calendar': return <Destination />;
    case 'destination-documents': return <Destination />;
    case 'destination-warnings': return <Destination />;
    case 'destination-fines': return <Destination />;
    case 'destination-contractors': return <Destination />;
    case 'destination-inventory': return <Destination />;
    case 'destination-incidents': return <Destination />;
    case 'destination-reports': return <Destination />;
    case 'destination-notifications': return <Destination />;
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
    case 'requests': return <Requests />;
    case 'adventure': return <Assets />;
    case 'services': return <Services />;
        case 'employee-strategy': return <EmployeeStrategy />;
    case 'designers': return <Designers />;
    case 'photographers': return <Photographers />;
    case 'kpi': return <KPIModule />;
    case 'work-report': return <WorkReport />;
    case 'my-work-reports': return <MyWorkReports />;
    case 'reports': return <ReportsPanel />;
    case 'procurement': return <Procurement />;
    case 'accounting': return <Accounting />;
    case 'lpo-system': return <LPOSystem />;
    case 'my-budget': return <BudgetPage />;
    case 'budget-management': return <EnterpriseBudgetModule />;
    case 'official-letters': return <OfficialLetters />;
    case 'document-management': return <Documents />;
    case 'client-experience': return <SurveyBuilder />;
    case 'admin-panel': return <AdminPanel />;
    case 'vat': return <VATCompliance />;
    case 'payroll': return <PayrollWPS />;
    case 'crm': return <CRMPipeline />;
    default: return mgrDash;
  }
}

export default function ClientApp() {
  const { loggedIn, activeModule, currentUser } = useERP();
  const compactKpis = activeModule !== 'dashboard' && !!currentUser && getAllowedModules(currentUser.dept, currentUser.role).includes(activeModule);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { installModalGuard(); setMounted(true); }, []);
  if (!mounted) return <div className="app-loading"><div className="app-loading-spinner"><div className="spinner-ring"></div><div className="app-loading-text">Loading...</div></div></div>;
  return (
    <>
      <LoginOverlay />
      {loggedIn && (
        <div id="app">
          <Sidebar />
          <div id="main">
            <Header />
            <div id="content" data-erp-kpi-scope={compactKpis ? 'inner' : undefined}><ERPTableColumnResize /><ModuleContent /></div>
          </div>
          <AIModal />
          <EmployeeModal />
          <RequestFormModal />
          <ProfileModal />
        </div>
      )}
    </>
  );
}
