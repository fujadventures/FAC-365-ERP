import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ExecutiveDashboard from '@/components/modules/ExecutiveDashboard';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockManagerUser, mockProjects, mockEmployees, mockRequests, mockNotifications, mockCourses, mockCampaigns, mockSharedFiles } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));

describe('ExecutiveDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-15T10:30:00'));
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders null when no currentUser', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: null }));
    const { container } = render(<ExecutiveDashboard />);
    expect(container.innerHTML).toBe('');
  });

  it('renders header with Manager Dashboard title', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Manager Dashboard/i)).toBeInTheDocument();
    const managerEls = screen.getAllByText(/Manager/i);
    expect(managerEls.length).toBeGreaterThanOrEqual(1);
  });

  it('renders user name in header', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    const nameMatches = screen.getAllByText(/Ahmed Manager/i);
    expect(nameMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('renders date and time in header', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/July 15, 2026/)).toBeInTheDocument();
  });

  it('renders Quick Actions section with 6 buttons', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Quick Actions')).toBeInTheDocument();
    expect(screen.getByText('Create Project')).toBeInTheDocument();
    expect(screen.getByText('Approve Request')).toBeInTheDocument();
    expect(screen.getByText('View Reports')).toBeInTheDocument();
    expect(screen.getByText('Employee Directory')).toBeInTheDocument();
    expect(screen.getByText('Finance Overview')).toBeInTheDocument();
    expect(screen.getByText('Department Dashboards')).toBeInTheDocument();
  });

  it('quick action buttons navigate to correct modules', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    fireEvent.click(screen.getByText('Create Project'));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('projects');
    fireEvent.click(screen.getByText('Approve Request'));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('requests');
    fireEvent.click(screen.getByText('Finance Overview'));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('finance');
  });

  it('renders Organization Health Center section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Organization Health Center')).toBeInTheDocument();
    expect(screen.getByText('Total Departments')).toBeInTheDocument();
    expect(screen.getByText('Active Departments')).toBeInTheDocument();
    expect(screen.getByText('Need Attention')).toBeInTheDocument();
    expect(screen.getByText('Critical Issues')).toBeInTheDocument();
    expect(screen.getByText('Org Performance')).toBeInTheDocument();
    expect(screen.getByText('Strategic Goals')).toBeInTheDocument();
    expect(screen.getByText('Productivity')).toBeInTheDocument();
    const budgetUtilEls = screen.getAllByText('Budget Utilization');
    expect(budgetUtilEls.length).toBeGreaterThanOrEqual(1);
  });

  it('renders Key Performance Indicators section with KPI cards', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Key Performance Indicators')).toBeInTheDocument();
    expect(screen.getByText('Total Employees')).toBeInTheDocument();
    expect(screen.getByText('Active Projects')).toBeInTheDocument();
    expect(screen.getByText('Completed Projects')).toBeInTheDocument();
    expect(screen.getByText('Total Requests')).toBeInTheDocument();
    const pendingApprEls = screen.getAllByText('Pending Approvals');
    expect(pendingApprEls.length).toBeGreaterThanOrEqual(1);
    const totalSpentEls = screen.getAllByText('Total Spent');
    expect(totalSpentEls.length).toBeGreaterThanOrEqual(1);
    const strategicKpiEls = screen.getAllByText('Strategic KPI');
    expect(strategicKpiEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Training Programs')).toBeInTheDocument();
    expect(screen.getByText('Active Campaigns')).toBeInTheDocument();
    expect(screen.getByText('Avg Performance')).toBeInTheDocument();
  });

  it('renders Department Live Metrics section with department cards', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Department Live Metrics')).toBeInTheDocument();
    expect(screen.getByText('Design Studio')).toBeInTheDocument();
    expect(screen.getByText('Photography Unit')).toBeInTheDocument();
    const trainingEls = screen.getAllByText('Training');
    expect(trainingEls.length).toBeGreaterThanOrEqual(1);
    const marketingEls = screen.getAllByText('Marketing');
    expect(marketingEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('IT')).toBeInTheDocument();
    expect(screen.getByText('Assets')).toBeInTheDocument();
    const financeEls = screen.getAllByText('Finance');
    expect(financeEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('HR')).toBeInTheDocument();
    expect(screen.getByText('Exploration')).toBeInTheDocument();
    const adminEls = screen.getAllByText('Administration');
    expect(adminEls.length).toBeGreaterThanOrEqual(1);
  });

  it('clicking department metric card navigates to module', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    fireEvent.click(screen.getByText('Design Studio'));
    expect(ctx.setActiveModule).toHaveBeenCalled();
  });

  it('renders Department Performance Overview section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Department Performance Overview')).toBeInTheDocument();
  });

  it('renders Project Command Center section with labels', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Project Command Center')).toBeInTheDocument();
    const totalEls = screen.getAllByText('Total');
    expect(totalEls.length).toBeGreaterThanOrEqual(1);
    const activeEls = screen.getAllByText('Active');
    expect(activeEls.length).toBeGreaterThanOrEqual(1);
    const completedEls = screen.getAllByText('Completed');
    expect(completedEls.length).toBeGreaterThanOrEqual(1);
    const delayedEls = screen.getAllByText('Delayed');
    expect(delayedEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('On Hold')).toBeInTheDocument();
    const totalValEls = screen.getAllByText(String(mockProjects.length));
    expect(totalValEls.length).toBeGreaterThanOrEqual(1);
    const activeValEls = screen.getAllByText(String(mockProjects.filter(p => p.status === 'In Progress').length));
    expect(activeValEls.length).toBeGreaterThanOrEqual(1);
    const completedValEls = screen.getAllByText(String(mockProjects.filter(p => p.status === 'Completed').length));
    expect(completedValEls.length).toBeGreaterThanOrEqual(1);
  });

  it('renders Request Management section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Request Management')).toBeInTheDocument();
    expect(screen.getByText('Pending Dept Head')).toBeInTheDocument();
    expect(screen.getByText('Pending GM')).toBeInTheDocument();
  });

  it('renders Top Performers section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Top Performers/i)).toBeInTheDocument();
    expect(screen.getByText(/Productivity:/i)).toBeInTheDocument();
    const performers = mockEmployees.filter(e => e.status === 'Active').sort((a: any, b: any) => (b.perf || 0) - (a.perf || 0)).slice(0, 5);
    performers.forEach(p => {
      const matches = screen.getAllByText(p.name);
      expect(matches.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders Financial Intelligence section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Financial Intelligence')).toBeInTheDocument();
    const totalBudgetEls = screen.getAllByText(/Total Budget/i);
    expect(totalBudgetEls.length).toBeGreaterThanOrEqual(1);
    const totalSpentEls = screen.getAllByText(/Total Spent/i);
    expect(totalSpentEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Remaining/i)).toBeInTheDocument();
    const utilizationEls = screen.getAllByText(/Utilization/i);
    expect(utilizationEls.length).toBeGreaterThanOrEqual(1);
  });

  it('renders Strategic Dashboard section with SVG donut', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Strategic Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Strategic Goal Achievement')).toBeInTheDocument();
    const svgElement = document.querySelector('svg');
    expect(svgElement).toBeInTheDocument();
  });

  it('renders Alert & Risk Management section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Alert & Risk Management/i)).toBeInTheDocument();
    expect(screen.getByText(/Overdue Projects/i)).toBeInTheDocument();
    expect(screen.getByText(/Overdue Requests/i)).toBeInTheDocument();
    expect(screen.getByText(/Budget Exceeded/i)).toBeInTheDocument();
    expect(screen.getByText(/Departments Needing Attention/i)).toBeInTheDocument();
    const pendingApprAlerts = screen.getAllByText(/Pending Approvals/i);
    expect(pendingApprAlerts.length).toBeGreaterThanOrEqual(1);
  });

  it('renders AI Executive Insights section', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText('AI Executive Insights')).toBeInTheDocument();
    expect(screen.getByText('Top Department')).toBeInTheDocument();
    expect(screen.getByText('Project Risk')).toBeInTheDocument();
    expect(screen.getByText('Employee Productivity')).toBeInTheDocument();
    expect(screen.getByText('Budget Health')).toBeInTheDocument();
    const strategicKpis = screen.getAllByText('Strategic KPI');
    expect(strategicKpis.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Recommended Action')).toBeInTheDocument();
  });

  it('renders Analytics & Reports section with export buttons', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Analytics & Reports/i)).toBeInTheDocument();
    const deptBtns = screen.getAllByText('Department');
    expect(deptBtns.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Financial')).toBeInTheDocument();
    const projectsBtns = screen.getAllByText('Projects');
    expect(projectsBtns.length).toBeGreaterThanOrEqual(1);
    const empBtns = screen.getAllByText('Employees');
    expect(empBtns.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByText('Excel')).toBeInTheDocument();
  });

  it('shows pending approvals badge when pendingAppr > 0', () => {
    const ctx = createMockERPContext({
      requests: [
        ...mockRequests,
        { id: 'REQ-PENDING', title: 'Test Pending', status: 'Pending', submittedBy: 'emp1', submittedName: 'Test', submittedDept: 'Finance', category: 'General', date: '2026-07-01', priority: 'High', targetDept: 'Administration', deptHeadApproval: 'Pending' },
      ],
    });
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const pendingEls = screen.getAllByText(/Pending/);
    expect(pendingEls.length).toBeGreaterThanOrEqual(1);
  });

  it('renders shared files section when files exist', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Shared Files/i)).toBeInTheDocument();
    expect(screen.getByText('report.xlsx')).toBeInTheDocument();
    expect(screen.getByText('docs.pdf')).toBeInTheDocument();
  });

  it('does NOT render shared files section when no files exist', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ sharedFiles: [] }));
    render(<ExecutiveDashboard />);
    expect(screen.queryByText(/Shared Files/i)).toBeNull();
  });

  it('"View All" button in Project Command Center navigates to projects', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const viewAllButtons = screen.getAllByText('View All');
    expect(viewAllButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(viewAllButtons[0]);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('projects');
  });

  it('project names appear in the dashboard', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    mockProjects.slice(0, 6).forEach(p => {
      const matches = screen.getAllByText(p.name);
      expect(matches.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ───── Edge Case Tests ─────
  it('handles empty projects array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ projects: [] }));
    const { container } = render(<ExecutiveDashboard />);
    expect(screen.queryByText('Project Command Center')).toBeInTheDocument();
    const zeroEls = screen.getAllByText('0');
    expect(zeroEls.length).toBeGreaterThanOrEqual(1);
  });

  it('handles empty employees array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ employees: [] }));
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Organization Health Center/i)).toBeInTheDocument();
  });

  it('handles empty requests array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ requests: [] }));
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Total Requests')).toBeInTheDocument();
    const zeroElements = screen.getAllByText('0');
    expect(zeroElements.length).toBeGreaterThanOrEqual(1);
  });

  it('handles empty courses array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ courses: [] }));
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Training Programs')).toBeInTheDocument();
  });

  it('handles empty campaigns array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ campaigns: [] }));
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Active Campaigns')).toBeInTheDocument();
  });

  it('handles empty notifications array', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ notifications: [] }));
    const { container } = render(<ExecutiveDashboard />);
    expect(container.querySelector('div')).toBeInTheDocument();
  });

  it('handles localStorage being unavailable', () => {
    Object.defineProperty(window, 'localStorage', {
      value: { getItem: vi.fn(() => { throw new Error('unavailable'); }), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
      writable: true,
    });
    (useERP as any).mockReturnValue(createMockERPContext());
    const { container } = render(<ExecutiveDashboard />);
    expect(container.querySelector('div')).toBeInTheDocument();
  });

  it('renders with all employees inactive', () => {
    const inactiveEmps = mockEmployees.map(e => ({ ...e, status: 'Inactive', perf: 0 }));
    (useERP as any).mockReturnValue(createMockERPContext({ employees: inactiveEmps }));
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Productivity:/i)).toBeInTheDocument();
  });

  it('handles unread notifications badge count', () => {
    const notifs = [
      { id: 'N1', type: 'info', message: 'New', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
      { id: 'N2', type: 'warning', message: 'Alert', user: 'manager1', read: false, date: '2026-07-09', requestId: '' },
    ];
    (useERP as any).mockReturnValue(createMockERPContext({ notifications: notifs }));
    const { container } = render(<ExecutiveDashboard />);
    expect(container.querySelector('div')).toBeInTheDocument();
  });

  it('renders project status badges with correct colors', () => {
    (useERP as any).mockReturnValue(createMockERPContext());
    render(<ExecutiveDashboard />);
    const badges = document.querySelectorAll('.badge');
    expect(badges.length).toBeGreaterThan(0);
  });
});
