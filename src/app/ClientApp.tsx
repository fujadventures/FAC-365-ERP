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
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';

function LoginOverlay() {
  const { login, loggedIn } = useERP();
  const [selUser, setSelUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleLogin = () => {
    if (!selUser) { setError('Please select a user'); return; }
    if (!password) { setError('Password is required'); return; }
    const ok = login(selUser, password);
    if (!ok) { setError('Invalid username or password'); return; }
    setError('');
  };

  if (loggedIn) return null;
  return (
    <div className="login-overlay">
      <div className="login-left">
        <div className="login-wrap">
          <div className="login-card">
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
            <div className="login-footer-info" style={{ textAlign: 'center', marginTop: 14, fontSize: 12, color: '#9c9683' }}>
              Employees: <strong>123456</strong> &nbsp;|&nbsp; Admin: <strong>admin123</strong>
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
