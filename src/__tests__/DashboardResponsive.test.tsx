import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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

function asEmployee() {
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER } }));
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

describe('Responsive Layout - ManagerDashboard', () => {
  it('uses the organization dashboard root hook', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByTestId('organization-manager-dashboard')).toBeInTheDocument();
  });

  it('keeps one action line: filters, refresh and exports inside the same panel', async () => {
    asManager();
    const { container } = render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const root = screen.getByTestId('organization-manager-dashboard');
    expect(root.querySelector('header.hero')).not.toBeNull();
    expect(root.querySelector('section.filter-panel')).not.toBeNull();
    expect(root.querySelector('section.filter-panel .command-actions')).not.toBeNull();
    expect(root.querySelector('.command-row')).toBeNull();
    expect(container.querySelectorAll('.filter-panel label').length).toBeGreaterThanOrEqual(2);
  });

  it('renders the priority KPI grid with the canonical responsive classes', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const grid = document.querySelector('.metric-grid.manager-priority-kpis');
    expect(grid).not.toBeNull();
    expect(grid!.querySelectorAll(':scope > button.metric').length).toBe(6);
    expect(document.querySelector('.metric-grid.secondary-metrics')!.querySelectorAll(':scope > button.metric').length).toBe(12);
  });

  it('lays out the manager summary in two columns inside the first view', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const firstView = document.querySelector('.manager-first-view');
    expect(firstView).not.toBeNull();
    expect(firstView!.querySelectorAll('.manager-summary-columns .manager-summary-panel').length).toBe(2);
  });

  it('wraps wide tables in a horizontal scroll container', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const table = screen.getByRole('table', { name: /Department comparison/ });
    expect(table.closest('.table-scroll')).not.toBeNull();
  });

  it('renders chart panels in the shared chart grid', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const chart = screen.getByRole('region', { name: 'Budget by department' });
    expect(chart.classList.contains('panel')).toBe(true);
    expect(chart.classList.contains('chart-panel')).toBe(true);
    expect(chart.closest('.chart-grid')).not.toBeNull();
  });

  it('does not render the removed quick-card or kpi-card markup', async () => {
    asManager();
    const { container } = render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(container.querySelector('.cc')).toBeNull();
    expect(container.querySelector('.kpi-card')).toBeNull();
    expect(container.querySelector('.quick-grid')).toBeNull();
    expect(container.querySelector('.foot')).toBeNull();
  });
});

describe('Responsive Layout - EmployeeDashboard', () => {
  it('uses a single main landmark with an aria-busy state', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-1')]) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('aria-busy', 'false');
  });

  it('keeps the header actions and filter row before the panels', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-1')]) } as Response);
    asEmployee();
    const { container } = render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByRole('button', { name: /Refresh/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New request' })).toBeInTheDocument();
    expect(screen.getByLabelText('Filter my work').querySelectorAll('button')).toHaveLength(4);
    expect(container.querySelectorAll('section').length).toBeGreaterThanOrEqual(5);
  });

  it('marks the wide and full-width panels for the responsive grid', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-1')]) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const wide = document.querySelectorAll('[class*="wide"]');
    const full = document.querySelectorAll('[class*="full"]');
    expect(wide.length).toBeGreaterThanOrEqual(2);
    expect(full.length).toBeGreaterThanOrEqual(1);
  });

  it('does not render the retired KPI/quick-card dashboard', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-1')]) } as Response);
    asEmployee();
    const { container } = render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(container.querySelector('.kpi-card')).toBeNull();
    expect(container.querySelector('.q1')).toBeNull();
    expect(container.querySelector('.quick-card')).toBeNull();
    expect(screen.queryByText('Dept. Dashboard')).not.toBeInTheDocument();
  });
});
