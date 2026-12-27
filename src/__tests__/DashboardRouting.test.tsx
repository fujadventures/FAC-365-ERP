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
// Home (approved Dec 2026): personal work for everyone; the overview for managers,
// scoped to the whole centre only for organisation-level access.
vi.mock('@/components/ui/MyWorkHome', () => ({ default: () => <div data-testid="my-work">My work</div> }));
vi.mock('@/components/ui/OverviewBoard', () => ({ default: () => <div data-testid="old-overview">Old overview</div> }));
// The Home dashboard carries "my work" and the overview in one page.
vi.mock('@/components/ui/HomeDashboard', () => ({ default: ({ canSeeCentre }: { canSeeCentre: boolean }) => <div><div data-testid="my-work">My work</div><div data-testid={canSeeCentre ? 'overview-centre' : 'overview-unit'}>Overview</div></div> }));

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

  it('renders the centre overview for a Management-department manager', () => {
    // The organisation command centre is reserved for Management-department
    // managers; a department manager gets their own (employee) dashboard.
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: { ...mockManagerUser, dept: 'Management' },
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('my-work')).toBeInTheDocument();
    expect(screen.getByTestId('overview-centre')).toBeInTheDocument();
    expect(screen.queryByTestId('employee-dash')).toBeNull();
  });

  it('gives a department manager the overview of their own unit, not the whole centre', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockManagerUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('overview-unit')).toBeInTheDocument();
    expect(screen.queryByTestId('overview-centre')).toBeNull();
  });

  it('renders the centre overview for Super Admin role on dashboard', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockSuperAdminUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('overview-centre')).toBeInTheDocument();
  });

  it('gives an employee one Home: My work', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockEmployeeUser,
      activeModule: 'dashboard',
    }));
    render(<ClientApp />);
    expect(screen.getAllByTestId('my-work')).toHaveLength(1);
    expect(screen.queryByTestId('employee-dash')).toBeNull();
    expect(screen.queryByTestId('overview-centre')).toBeNull();
    expect(screen.queryByTestId('overview-unit')).toBeNull();
  });

  it('opens My work on its own address, also for a manager', () => {
    window.history.pushState({}, '', '/my-work');
    for (const currentUser of [mockManagerUser, { ...mockManagerUser, dept: 'Finance' }]) {
      const context = createMockERPContext({ loggedIn: true, currentUser, activeModule: 'dashboard' });
      (useERP as any).mockReturnValue(context);
      render(<ClientApp />);
      expect(screen.getByTestId('my-work')).toBeInTheDocument();
      expect(screen.queryByTestId('overview-unit')).toBeNull();
      expect(context.setActiveModule).not.toHaveBeenCalled();
      cleanup();
    }
    window.history.pushState({}, '', '/');
  });

  it('defaults to dashboard when activeModule is not allowed', () => {
    (useERP as any).mockReturnValue(createMockERPContext({
      loggedIn: true,
      currentUser: mockEmployeeUser,
      activeModule: 'nonexistent-module',
    }));
    render(<ClientApp />);
    expect(screen.getByTestId('my-work')).toBeInTheDocument();
  });

  it('shows a person their own requests on the address of another department, never its dashboard', async () => {
    (useERP as any).mockReturnValue(createMockERPContext({ loggedIn: true, currentUser: { ...mockEmployeeUser, dept: 'Services' }, activeModule: 'events' }));
    render(<ClientApp />);
    expect(await screen.findByText(/· My view/)).toBeInTheDocument();
    expect(screen.queryByTestId('my-work')).toBeNull();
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
    const loginOverlay = container.querySelector('.fac-login');
    expect(loginOverlay).toBeInTheDocument();
    expect(container.querySelector('h1')?.textContent).toMatch(/Sign in/i);
  });
});
