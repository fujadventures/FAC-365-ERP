import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext } from './mocks/ERPContextMock';
import { EMPLOYEE_VIEWER, MANAGER_VIEWER, employeeSnapshot, homeItem, managerSnapshot } from './helpers/dashboardFixtures';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

function asManager() {
  vi.mocked(useERP).mockReturnValue({ currentUser: { ...MANAGER_VIEWER, role: 'Super Admin' }, setActiveModule: vi.fn() } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => managerSnapshot() } as Response);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) };
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Data Accuracy - ManagerDashboard', () => {
  it('renders the exact KPI values supplied by the server', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const primary = screen.getByRole('region', { name: 'Primary organization KPIs' });
    expect(within(primary).getByText('4')).toBeInTheDocument();
    expect(within(primary).getByText('Pending approvals')).toBeInTheDocument();
    expect(within(primary).getByText('3')).toBeInTheDocument();
    expect(within(primary).getByText('2')).toBeInTheDocument();
    expect(within(primary).getByText('62.5%')).toBeInTheDocument();
  });

  it('matches the department count to the returned department rows', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('2 departments')).toBeInTheDocument();
    expect(screen.getByText('View all 2')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /Department comparison/ });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
  });

  it('uses the payroll workforce summary for the employee metric', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const extra = screen.getByRole('region', { name: 'Additional organization KPIs' });
    expect(within(extra).getByText('Total Employees')).toBeInTheDocument();
    expect(within(extra).getByText('42')).toBeInTheDocument();
    expect(screen.getByText('38')).toBeInTheDocument();
    expect(screen.getByText('Present at snapshot')).toBeInTheDocument();
  });

  it('shows department budgets and spend with the configured currency', async () => {
    const table = () => screen.getByRole('table', { name: /Department comparison/ });
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const row = within(table()).getByRole('row', { name: /Finance/ });
    expect(within(row).getByText('AED 600,000')).toBeInTheDocument();
    expect(within(row).getByText('AED 375,000')).toBeInTheDocument();
    expect(within(row).getByText('62.5%')).toBeInTheDocument();
    expect(within(row).getByText('78.4%')).toBeInTheDocument();
  });

  it('renders a missing department score as unavailable, never as zero', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const row = within(screen.getByRole('table', { name: /Department comparison/ })).getByRole('row', { name: /Human Resources/ });
    expect(within(row).getByText('—')).toBeInTheDocument();
    expect(within(row).queryByText('0%')).not.toBeInTheDocument();
  });

  it('lists only the overdue tasks returned by the server', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const panel = screen.getAllByRole('heading', { level: 3, name: 'Overdue tasks' }).map(h => h.closest('section')!).find(Boolean)!;
    expect(within(panel).getByText('Close October ledger')).toBeInTheDocument();
    expect(within(panel).queryByText('Facility Upgrade')).not.toBeInTheDocument();
  });

  it('reports the approval count from the payload', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('1 items awaiting review')).toBeInTheDocument();
  });
});

describe('Data Accuracy - EmployeeDashboard', () => {
  const items = [
    homeItem('W1', { kind: 'work', source: 'project_tasks', module: 'projects', personal: false, status: 'In Progress', due: '2026-10-20', title: 'Overdue work' }),
    homeItem('W2', { kind: 'work', source: 'project_tasks', module: 'projects', personal: false, status: 'In Progress', due: '2026-10-25', title: 'Due today work' }),
    homeItem('W3', { kind: 'work', source: 'project_tasks', module: 'projects', personal: false, status: 'Correction Required', due: '2026-10-28', title: 'Correction work' }),
    homeItem('R1', { kind: 'request', personal: true, status: 'Pending GM Approval', due: '2026-10-27', title: 'Personal request' }),
    homeItem('C1', { kind: 'schedule', source: 'admin_meetings', module: 'administration', personal: false, due: '2026-10-25', title: 'Today meeting' }),
    homeItem('D1', { kind: 'reminder', source: 'employee_documents', module: 'hr', personal: false, due: '2026-11-01', title: 'Document renewal' }),
  ];

  beforeEach(() => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot(items) } as Response);
    vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER } }) as any);
  });

  it('derives the four work counters from the returned items', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const summary = screen.getByLabelText('Filter my work');
    expect(within(summary).getByRole('button', { name: /Open assigned work/ })).toHaveTextContent('3');
    expect(within(summary).getByRole('button', { name: /Due today/ })).toHaveTextContent('1');
    expect(within(summary).getByRole('button', { name: /Overdue/ })).toHaveTextContent('1');
    expect(within(summary).getByRole('button', { name: /Blocked \/ corrections/ })).toHaveTextContent('1');
  });

  it('counts every personal request exactly once', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const requests = screen.getByText('My requests').closest('section')!;
    expect(within(requests).getByText(/1 submitted records/)).toBeInTheDocument();
    expect(within(requests).getByText('Personal request')).toBeInTheDocument();
  });

  it('shows only meetings dated today in the agenda', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const agenda = screen.getByText('Today’s agenda').closest('section')!;
    expect(within(agenda).getByText('Today meeting')).toBeInTheDocument();
    expect(within(agenda).queryByText('Document renewal')).not.toBeInTheDocument();
  });

  it('does not fabricate a department budget or a progress bar', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.queryByText(/Finance Budget/)).not.toBeInTheDocument();
    expect(document.querySelectorAll('[class*="progress"]').length).toBe(0);
  });

  it('shows the snapshot date and Dubai timezone from the payload', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByText(/2026-10-25 · Asia\/Dubai/)).toBeInTheDocument();
  });

  it('propagates unavailable sources without inventing records', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    fireEvent.click(screen.getByRole('button', { name: 'Connected sources and availability' }));
    expect(screen.getByText('Attendance exceptions: unavailable')).toBeInTheDocument();
  });
});
