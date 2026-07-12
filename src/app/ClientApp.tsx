'use client';

import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS } from '@/data/users';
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
import Training from '@/components/modules/Training';
import Assets from '@/components/modules/Assets';
import Projects from '@/components/modules/Projects';
import Administration from '@/components/modules/Administration';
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
import AdminPanel from '@/components/modules/AdminPanel';
import EmployeeStrategy from '@/components/modules/EmployeeStrategy';
import WorkReport from '@/components/modules/WorkReport';
import Procurement from '@/components/modules/Procurement';
import Accounting from '@/components/modules/Accounting';
import LPOSystem from '@/components/modules/LPOSystem';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';

function LoginOverlay() {
  const { login, confirmMfa, loggedIn } = useERP();
  const [selUser, setSelUser] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);

  const handleLogin = async () => {
    if (!selUser) { setError('Please select a user'); return; }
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
            {!mfaRequired ? (
              <>
                <h2>Welcome Back</h2>
                <p className="login-desc">Sign in to your account</p>
                <form onSubmit={e => { e.preventDefault(); handleLogin(); }}>
                  <div className="field">
                    <label>Username</label>
                    <select value={selUser} onChange={e => setSelUser(e.target.value)}>
                      <option value="">— Select User —</option>
                      {USERS.filter(u => u.status === 'Active').map(u => <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>)}
                    </select>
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
              Fujairah Adventures Centre · Authorized Personnel Only
            </div>
          </div>
          <div className="login-foot-strip">
            <img src="/fujaira.png" alt="Fujairah" />
            <div className="sep" />
            <img src="/fac-logo.png" alt="FAC" />
            <div className="sep" />
            <div className="foot-text">Fujairah Adventures Centre<br />Authorized Personnel Only</div>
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
    case 'marketing': return <Marketing />;
    case 'training': return <Training />;
    case 'assets': return <Assets />;
    case 'projects': return <Projects />;
    case 'administration': return <Administration />;
    case 'strategy': return <StrategyPlatform />;
    case 'planner': return <PlannerView />;
    case 'exploration': return <Exploration />;
    case 'destination': return <Destination />;
    case 'it': return <IT />;
    case 'requests': return <Requests />;
    case 'adventure': return <Assets />;
    case 'services': return <Services />;
    case 'admin': return <AdminPanel />;
    case 'employee-strategy': return <EmployeeStrategy />;
    case 'designers': return <Designers />;
    case 'photographers': return <Photographers />;
    case 'kpi': return <KPIModule />;
    case 'work-report': return <WorkReport />;
    case 'procurement': return <Procurement />;
    case 'accounting': return <Accounting />;
    case 'lpo-system': return <LPOSystem />;
    default: return mgrDash;
  }
}

export default function ClientApp() {
  const { loggedIn } = useERP();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return <div className="app-loading"><div className="app-loading-spinner"><div className="spinner-ring"></div><div className="app-loading-text">Loading...</div></div></div>;
  return (
    <>
      <LoginOverlay />
      {loggedIn && (
        <div id="app">
          <Sidebar />
          <div id="main">
            <Header />
            <div id="content"><ModuleContent /></div>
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
