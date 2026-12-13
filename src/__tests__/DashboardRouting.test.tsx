import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ClientApp from '@/app/ClientApp';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockManagerUser, mockSuperAdminUser, mockEmployeeUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));

vi.mock('@/components/layout/Sidebar', () => ({ Sidebar: () => <div>Sidebar</div> }));
vi.mock('@/components/layout/Header', () => ({ Header: () => <div>Header</div> }));
vi.mock('@/components/modals/AIModal', () => ({ AIModal: () => null }));
vi.mock('@/components/modals/EmployeeModal', () => ({ EmployeeModal: () => null }));
vi.mock('@/components/modals/ProfileModal', () => ({ ProfileModal: () => null }));
vi.mock('@/components/modals/RequestFormModal', () => ({ default: () => null }));
vi.mock('@/components/modules/ManagerDashboard', () => ({ default: () => <div data-testid="manager-dash">Manager Dashboard</div> }));
vi.mock('@/components/proto/ProtoDashboard', () => ({ default: ({ module }: { module: string }) => <div data-testid={module === 'organization' ? 'manager-dash' : `proto-${module}`}>Prototype {module}</div> }));
vi.mock('@/components/modules/EmployeeDashboard', () => ({ default: () => <div data-testid="employee-dash">Employee Dashboard</div> }));

describe('ClientApp - Role-based Dashboard Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });


  it('renders nothing when not logged in', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ loggedIn: false }));
    const { container } = render(<ClientApp />);
    expect(screen.queryByText('Sidebar')).toBeNull();
    expect(screen.queryByText('Header')).toBeNull();
  });

  it('renders ManagerDashboard for Manager role on dashboard', () => {
    // The organisation command centre is reserved for Management-department
    // managers; a department manager gets their own (employee) dashboard.
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: { ...mockManagerUser, dept: 'Management' },
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('manager-dash')).toBeInTheDocument();
    expect(screen.queryByTestId('employee-dash')).toBeNull();
  });

  it('gives a department manager the employee dashboard, not the command centre', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockManagerUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('employee-dash')).toBeInTheDocument();
    expect(screen.queryByTestId('manager-dash')).toBeNull();
  });

  it('renders ManagerDashboard for Super Admin role on dashboard', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockSuperAdminUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('manager-dash')).toBeInTheDocument();
  });

  it('renders EmployeeDashboard for Employee role on dashboard', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockEmployeeUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('employee-dash')).toBeInTheDocument();
    expect(screen.queryByTestId('manager-dash')).toBeNull();
  });

  it('defaults to dashboard when activeModule is not allowed', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockEmployeeUser,
      activeModule: 'nonexistent-module',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('employee-dash')).toBeInTheDocument();
  });

  it('shows sidebar and header when logged in', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ loggedIn: true }));
    render(<ClientApp />);
    expect(screen.getByText('Sidebar')).toBeInTheDocument();
    expect(screen.getByText('Header')).toBeInTheDocument();
  });

  it('shows LoginOverlay when not logged in', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ loggedIn: false }));
    const { container } = render(<ClientApp />);
    const loginOverlay = container.querySelector('.login-overlay');
    expect(loginOverlay).toBeInTheDocument();
    expect(container.querySelector('h2')?.textContent).toMatch(/Welcome/i);
  });
});
