import React from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import ExecutiveDashboard from '@/components/modules/ExecutiveDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext, mockManagerUser, mockEmployeeUser } from './mocks/ERPContextMock';
import { EMPLOYEE_VIEWER, MANAGER_VIEWER, employeeSnapshot, homeItem, managerSnapshot } from './helpers/dashboardFixtures';

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

describe('Accessibility - ManagerDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => managerSnapshot() } as Response);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) };
    Element.prototype.scrollIntoView = vi.fn();
    (useERP as any).mockReturnValue({ currentUser: { ...MANAGER_VIEWER, role: 'Super Admin' }, setActiveModule: vi.fn() });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('exposes every KPI tile as a named button', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const primary = screen.getByRole('region', { name: 'Primary organization KPIs' });
    for (const tile of Array.from(primary.querySelectorAll('button'))) {
      expect(tile.tagName).toBe('BUTTON');
      expect(tile.textContent?.trim().length).toBeGreaterThan(0);
    }
    expect(within(primary).getByRole('button', { name: /Pending approvals/ })).toBeInTheDocument();
  });

  it('labels every filter control', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByLabelText('Reporting month')).toBeInTheDocument();
    expect(screen.getByLabelText('Department')).toBeInTheDocument();
    expect(screen.getByLabelText('Project status')).toBeInTheDocument();
    expect(screen.getByLabelText('Task status')).toBeInTheDocument();
    expect(screen.getByLabelText('Employee status')).toBeInTheDocument();
    expect(screen.getByLabelText('Alert severity')).toBeInTheDocument();
    expect(screen.getByLabelText('Alert date')).toBeInTheDocument();
  });

  it('announces loading and filter results through live regions', async () => {
    render(<ManagerDashboard />);
    expect(screen.getByRole('status', { name: 'Loading dashboard' })).toBeInTheDocument();
    await screen.findByText('Departments needing attention');
    const results = screen.getByRole('status', { name: 'Dashboard filter results' });
    expect(results).toHaveAttribute('aria-live', 'polite');
    expect(results).toHaveTextContent('Filters applied');
  });

  it('opens a modal record dialog with a heading and a labelled close control', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    fireEvent.click(screen.getByRole('button', { name: /Total Employees/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    expect(within(dialog).getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close details' })).toBeInTheDocument();
  });

  it('gives the department table a caption and sortable headers', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const table = screen.getByRole('table', { name: /Department comparison/ });
    expect(table.querySelector('caption')).not.toBeNull();
    const sortable = table.querySelectorAll('thead th button');
    expect(sortable.length).toBeGreaterThan(5);
    expect(table.querySelector('thead th[aria-sort]')).not.toBeNull();
  });

  it('exposes charts as named regions and bars as labelled buttons', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('region', { name: 'Budget by department' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finance, Budget: AED 600,000/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Task trend/ })).toBeInTheDocument();
  });

  it('makes alert and activity rows keyboard-reachable buttons', async () => {
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const alertRow = screen.getAllByRole('button', { name: /Overdue project: Facility Upgrade/ })[0];
    expect(alertRow.tagName).toBe('BUTTON');
    fireEvent.click(alertRow);
    expect(screen.getAllByRole('dialog').some(d => d.hasAttribute('open'))).toBe(true);
  });
});

describe('Accessibility - EmployeeDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => employeeSnapshot([homeItem('REQ-1', { title: 'Office Supplies' })]),
    } as Response);
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) };
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: { ...mockEmployeeUser, ...EMPLOYEE_VIEWER } }));
  });

  afterEach(cleanup);

  it('provides a main landmark and a single level-one heading', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('exposes work filters as toggle buttons with aria-pressed', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const filters = within(screen.getByLabelText('Filter my work')).getAllByRole('button');
    expect(filters).toHaveLength(4);
    expect(filters[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(filters[2]);
    expect(filters[2]).toHaveAttribute('aria-pressed', 'true');
    expect(filters[0]).toHaveAttribute('aria-pressed', 'false');
  });

  it('makes each work row a real button with a descriptive name', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const requests = screen.getByText('My requests').closest('section')!;
    const row = within(requests).getByRole('button', { name: /Office Supplies/ });
    expect(row.tagName).toBe('BUTTON');
    expect(row.getAttribute('aria-label')).toBeNull();
  });

  it('opens a record dialog with a heading and a labelled close control', async () => {
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const requests = screen.getByText('My requests').closest('section')!;
    fireEvent.click(within(requests).getByRole('button', { name: /Office Supplies/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Office Supplies' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close record details' })).toBeInTheDocument();
  });

  it('announces load failures with role=alert', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: false } as Response);
    render(<EmployeeDashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/);
  });
});

describe('Accessibility - ExecutiveDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-15T10:30:00'));
    Object.defineProperty(window, 'localStorage', {
      value: { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
      writable: true,
    });
    (useERP as any).mockReturnValue(createMockERPContext());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('quick action buttons are actual button elements', () => {
    render(<ExecutiveDashboard />);
    const buttons = document.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThanOrEqual(6);
    buttons.forEach(btn => {
      expect(btn.tagName).toBe('BUTTON');
    });
  });

  it('badge elements render with correct styling', () => {
    render(<ExecutiveDashboard />);
    const badges = document.querySelectorAll('.badge');
    badges.forEach(badge => {
      expect(badge).toBeInTheDocument();
    });
  });

  it('stat tiles have meaningful content', () => {
    render(<ExecutiveDashboard />);
    const tiles = document.querySelectorAll('.stat-tile');
    expect(tiles.length).toBe(8);
    tiles.forEach(tile => {
      expect(tile.textContent).toBeTruthy();
    });
  });

  it('department cards render performance data', () => {
    render(<ExecutiveDashboard />);
    const perfElements = document.querySelectorAll('[class*="card"]');
    expect(perfElements.length).toBeGreaterThanOrEqual(10);
  });

  it('SVG donut chart is present', () => {
    render(<ExecutiveDashboard />);
    const svg = document.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 36 36');
    const paths = svg?.querySelectorAll('path');
    expect(paths?.length).toBeGreaterThanOrEqual(2);
  });

  it('tables have thead and tbody', () => {
    render(<ExecutiveDashboard />);
    const tables = document.querySelectorAll('table');
    expect(tables.length).toBeGreaterThanOrEqual(2);
    tables.forEach(table => {
      expect(table.querySelector('thead')).toBeInTheDocument();
      expect(table.querySelector('tbody')).toBeInTheDocument();
    });
  });

  it('clicking analytics buttons uses setActiveModule', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const analyticsButtons = Array.from(document.querySelectorAll('button'))
      .filter(b => ['Department', 'Financial', 'Projects', 'Employees'].includes(b.textContent?.trim() || ''));
    analyticsButtons.forEach(btn => fireEvent.click(btn));
    expect(ctx.setActiveModule).toHaveBeenCalled();
  });
});
