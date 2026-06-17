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
import { getAllowedModules } from '@/data/constants';
import Dashboard from '@/components/modules/Dashboard';
import Finance from '@/components/modules/Finance';
import HR from '@/components/modules/HR';
import Marketing from '@/components/modules/Marketing';
import Rangers from '@/components/modules/Rangers';
import Training from '@/components/modules/Training';
import Permits from '@/components/modules/Permits';
import Assets from '@/components/modules/Assets';
import Projects from '@/components/modules/Projects';
import Documents from '@/components/modules/Documents';
import Administration from '@/components/modules/Administration';
import Strategy from '@/components/modules/Strategy';
import Exploration from '@/components/modules/Exploration';
import Destination from '@/components/modules/Destination';
import IT from '@/components/modules/IT';
import Oracle from '@/components/modules/Oracle';
import Requests from '@/components/modules/Requests';
import Adventure from '@/components/modules/Adventure';
import AdminPanel from '@/components/modules/AdminPanel';

function LoginOverlay() {
  const { login, loggedIn } = useERP();
  const [selUser, setSelUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const users = USERS.filter(u => u.status === 'Active');

  const handleLogin = () => {
    if (!selUser) { setError('Please select a user'); return; }
    const ok = login(selUser, password);
    if (!ok) { setError('Invalid username or password'); return; }
    setError('');
  };

  if (loggedIn) return null;
  return (
    <div className="login-overlay">
      <div className="login-card">
        <div className="logo">🏜️</div>
        <h1>Fujairah Adventures Centre</h1>
        <p>Enterprise Resource Planning System</p>
        <select className="login-input" value={selUser} onChange={e => setSelUser(e.target.value)}>
          <option value="">— Select User —</option>
          {users.map(u => <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>)}
        </select>
        <input className="login-input" type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleLogin()} />
        <button className="login-btn" onClick={handleLogin}>Sign In</button>
        {error && <div className="login-error">{error}</div>}
        <div className="login-footer">Password for employees: <strong>123456</strong> &nbsp;|&nbsp; Admin: <strong>admin123</strong></div>
      </div>
    </div>
  );
}

function ModuleContent() {
  const { activeModule, loggedIn, currentUser } = useERP();
  if (!loggedIn) return null;
  const allowedIds = currentUser ? getAllowedModules(currentUser.dept, currentUser.role) : [];
  if (!allowedIds.includes(activeModule)) return <Dashboard />;
  switch (activeModule) {
    case 'dashboard': return <Dashboard />;
    case 'finance': return <Finance />;
    case 'hr': return <HR />;
    case 'marketing': return <Marketing />;
    case 'rangers': return <Rangers />;
    case 'training': return <Training />;
    case 'permits': return <Permits />;
    case 'assets': return <Assets />;
    case 'projects': return <Projects />;
    case 'documents': return <Documents />;
    case 'administration': return <Administration />;
    case 'strategy': return <Strategy />;
    case 'exploration': return <Exploration />;
    case 'destination': return <Destination />;
    case 'it': return <IT />;
    case 'oracle': return <Oracle />;
    case 'requests': return <Requests />;
    case 'adventure': return <Adventure />;
    case 'admin': return <AdminPanel />;
    default: return <Dashboard />;
  }
}

export default function ClientApp() {
  const { loggedIn } = useERP();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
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
