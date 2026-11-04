import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext } from './mocks/ERPContextMock';
import { EMPLOYEE_VIEWER, MANAGER_METRICS, MANAGER_VIEWER, employeeSnapshot, homeItem, managerSnapshot } from './helpers/dashboardFixtures';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

function asManager(currentUser: unknown = { ...MANAGER_VIEWER, role: 'Super Admin' }) {
  vi.mocked(useERP).mockReturnValue({ currentUser, setActiveModule: vi.fn() } as never);
}

function asEmployee(overrides: Record<string, unknown> = {}) {
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER }, ...overrides }));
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

describe('Edge Cases - ManagerDashboard', () => {
  it('renders without a signed-in user instead of crashing', () => {
    asManager(null);
    render(<ManagerDashboard />);
    expect(screen.getByRole('heading', { level: 1, name: 'Manager Dashboard' })).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('handles an empty department list honestly', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => managerSnapshot({ departments: [], options: [] }),
    } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('No departments in this view.')).toBeInTheDocument();
    expect(screen.getByText('0 departments')).toBeInTheDocument();
    expect(screen.getByText('View all 0')).toBeInTheDocument();
  });

  it('marks unavailable metric values instead of showing a fake zero', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => managerSnapshot({ metrics: MANAGER_METRICS.map(m => ({ ...m, value: null })) }),
    } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getAllByText('Data unavailable').length).toBeGreaterThanOrEqual(16);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(16);
  });

  it('renders missing summary figures as an em dash', async () => {
    const snapshot = managerSnapshot();
    snapshot.summaries = {
      ...snapshot.summaries,
      finance: { budget: null, spent: null, remaining: null, utilization: null, pettyCash: null, overruns: null },
    };
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => snapshot } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('keeps a very long department name inside the comparison table', async () => {
    const longName = 'International Administration, Facilities and Corporate Services Division';
    const snapshot = managerSnapshot();
    snapshot.departments = [{ ...snapshot.departments[0], name: longName }];
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => snapshot } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('cell', { name: longName })).toBeInTheDocument();
  });

  it('shows empty states for approvals, alerts and activity when nothing is recorded', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => managerSnapshot({ approvals: [], alerts: [], activity: [], projects: [], overdueTasks: [], milestones: [], permitActions: [], assetsDue: [] }),
    } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('No manager approvals in this view')).toBeInTheDocument();
    expect(screen.getByText('No matching alerts')).toBeInTheDocument();
    expect(screen.getByText('No visible activity for these filters')).toBeInTheDocument();
    expect(screen.getAllByText('No records in this view').length).toBeGreaterThanOrEqual(3);
  });

  it('renders without charts and without data-source issues', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => managerSnapshot({ charts: [], issues: [] }) } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(document.querySelectorAll('.chart-panel')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Data sources & availability/ }));
    expect(screen.getByText(/No prior-period comparisons are invented/)).toBeInTheDocument();
  });

  it('uses the reporting period label for an all-time view', async () => {
    const snapshot = managerSnapshot();
    snapshot.filters = { ...snapshot.filters, period: 'all' };
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => snapshot } as Response);
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('status', { name: 'Dashboard filter results' })).toHaveTextContent('All time');
  });
});

describe('Edge Cases - EmployeeDashboard', () => {
  it('handles an empty workspace without a false error', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([]) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByText('No matching assigned work in the connected sources.')).toBeInTheDocument();
    expect(screen.getByText('No linked meetings recorded for today.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders a very long employee name without breaking the header', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([]) } as Response);
    asEmployee({ currentUser: { ...EMPLOYEE_VIEWER, name: 'Sara Abdelrahman Mohammed Al-Hashimi Al-Farsi' } });
    render(<EmployeeDashboard />);
    expect(await screen.findByRole('heading', { level: 1, name: /Sara Abdelrahman Mohammed/ })).toBeInTheDocument();
  });

  it('withholds personal reminders when the account is not linked uniquely', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([], { identityLinked: false }) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    fireEvent.click(screen.getByRole('button', { name: 'Connected sources and availability' }));
    expect(screen.getByText(/could not be linked uniquely to an employee record/)).toBeInTheDocument();
  });

  it('keeps closed work out of the open queue', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => employeeSnapshot([
        homeItem('WRK-9', { source: 'project_tasks', module: 'projects', kind: 'work', personal: false, status: 'Completed', title: 'Finished task' }),
      ]),
    } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByRole('button', { name: /Open assigned work/ })).toHaveTextContent('0');
    expect(screen.getByText('No matching assigned work in the connected sources.')).toBeInTheDocument();
  });

  it('shows "No deadline recorded" when a record has no due date', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => employeeSnapshot([homeItem('REQ-2', { due: '', title: 'No deadline request' })]),
    } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getAllByText('No deadline recorded').length).toBeGreaterThan(0);
  });

  it('rejects an invalid server payload instead of rendering partial data', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => ({ viewerId: 1 }) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid response/);
  });

  it('marks restricted sources in the disclosure', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => employeeSnapshot([], { modules: [], sources: [{ name: 'Requests', state: 'restricted' }] }),
    } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    fireEvent.click(screen.getByRole('button', { name: 'Connected sources and availability' }));
    expect(screen.getByText('Requests: restricted')).toBeInTheDocument();
  });
});
