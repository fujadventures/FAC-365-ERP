import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { MANAGER_VIEWER, managerSnapshot } from './helpers/dashboardFixtures';
import { downloadReportTable } from '@/lib/report-export';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/report-export', () => ({ downloadReportTable: vi.fn().mockResolvedValue(undefined) }));

const navigate = vi.fn();

function renderDashboard(overrides: { role?: string; name?: string } = {}) {
  vi.mocked(useERP).mockReturnValue({
    currentUser: { ...MANAGER_VIEWER, role: overrides.role ?? 'Super Admin', name: overrides.name ?? MANAGER_VIEWER.name },
    setActiveModule: navigate,
  } as never);
  return render(<ManagerDashboard />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => managerSnapshot() } as Response);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) };
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:dashboard');
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ManagerDashboard', () => {
  it('renders the organization hero with the signed-in manager name', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('heading', { level: 1, name: 'Manager Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('What needs your attention today.')).toBeInTheDocument();
    expect(screen.getByText(MANAGER_VIEWER.name)).toBeInTheDocument();
  });

  it('reports the live database connection once the snapshot loads', async () => {
    renderDashboard();
    expect(screen.getByText('Updating your workspace')).toBeInTheDocument();
    expect(await screen.findByText('Connected to ERP database')).toBeInTheDocument();
  });

  it('renders the six priority KPI buttons with icons and values', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const region = screen.getByRole('region', { name: 'Primary organization KPIs' });
    const tiles = region.querySelectorAll('button');
    expect(tiles).toHaveLength(6);
    expect(tiles[0]).toHaveTextContent('Departments needing attention');
    expect(tiles[0].querySelector('svg')).not.toBeNull();
    expect(tiles[1]).toHaveTextContent('4');
    expect(tiles[1]).toHaveTextContent('Pending approvals');
  });

  it('renders the recorded indicators of every section it authorizes', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    /* The single KPI wall was replaced by per-section summaries: the same
       numbers, each next to the work it describes. */
    const summaries = document.querySelectorAll('.summary-grid');
    expect(summaries.length).toBeGreaterThan(3);
    expect(screen.getAllByText('Employees').length).toBeGreaterThan(0);
    expect(screen.getAllByText('42').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Approved budget').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Total projects').length).toBeGreaterThan(0);
  });

  it('shows a recorded percentage with its unit, not as a bare number', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    /* 62.5 is a utilization figure: dropping the unit would let it read as a
       dirham amount. */
    expect(screen.getAllByText('Budget used').length).toBeGreaterThan(0);
    expect(screen.getAllByText('62.5%').length).toBeGreaterThan(0);
  });

  it('renders the prioritized department summary and comparison table', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('Department status')).toBeInTheDocument();
    expect(screen.getAllByText('Human Resources').length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: /Department comparison/ })).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('filters the comparison table by department name', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    fireEvent.change(screen.getByLabelText('Search departments'), { target: { value: 'Finance' } });
    expect(screen.getByText('1 departments')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /Department comparison/ });
    expect(within(table).queryByText('Human Resources')).not.toBeInTheDocument();
    expect(within(table).getByText('Finance')).toBeInTheDocument();
  });

  it('sends the selected department and reporting period to the server', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'dept-hr' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('department=dept-hr'));
    fireEvent.change(screen.getByLabelText('Reporting month'), { target: { value: '2026-09' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('period=2026-09'));
  });

  it('resets every filter through one action', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'dept-hr' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('department=dept-hr'));
    fireEvent.click(screen.getByText('Reset filters'));
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('department=all'));
  });

  it('opens the metric record dialog and continues in the existing module', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    fireEvent.click(screen.getByRole('button', { name: /Total Employees/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    expect(within(dialog).getByText(/Active workforce records/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Open existing module/ }));
    expect(navigate).toHaveBeenCalledWith('hr');
  });

  it('lists recorded approvals and links to the request workflow', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const section = screen.getByText('Manager approval center.').closest('section')!;
    expect(within(section).getByText('REQ-9')).toBeInTheDocument();
    expect(within(section).getByText('1 items awaiting review')).toBeInTheDocument();
    fireEvent.click(within(section).getByRole('button', { name: /Review/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    expect(within(dialog.querySelector('.dialog-actions') as HTMLElement).getByRole('button', { name: /Open existing module/ })).toBeInTheDocument();
  });

  it('shows an honest empty state when no approvals are assigned', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => managerSnapshot({ approvals: [] }) } as Response);
    renderDashboard();
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('No manager approvals in this view')).toBeInTheDocument();
  });

  it('shows critical alerts with their recorded department', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const alerts = screen.getByText('Focus on what needs you.').closest('section')!;
    expect(within(alerts).getByText('Overdue project: Facility Upgrade')).toBeInTheDocument();
    expect(within(alerts).getByText(/Finance · 2026-10-18/)).toBeInTheDocument();
  });

  it('renders the activity feed from dated audit records', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('The latest movements.')).toBeInTheDocument();
    expect(screen.getByText('Request approved')).toBeInTheDocument();
  });

  it('renders SVG charts with accessible labels and never plots missing values', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('region', { name: 'Task trend' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Task trend/ })).toBeInTheDocument();
    expect(screen.getByText('No recorded attendance for this period')).toBeInTheDocument();
  });

  it('toggles the data sources disclosure', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const toggle = screen.getByRole('button', { name: /Data sources & availability/ });
    fireEvent.click(toggle);
    expect(screen.getByText(/Attendance source is partially unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/Performance status rules/)).toBeInTheDocument();
  });

  it('downloads the department comparison as Excel and PDF once data loads', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    fireEvent.click(screen.getByRole('button', { name: /Excel/ }));
    await waitFor(() => expect(downloadReportTable).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'FAC 360 · Department comparison' }), 'xlsx', 'Manager Dashboard'));
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }));
    await waitFor(() => expect(downloadReportTable).toHaveBeenCalledWith(
      expect.anything(), 'pdf', 'Manager Dashboard'));
  });

  it('lets permitted administrators change and save performance thresholds', async () => {
    renderDashboard({ role: 'Super Admin' });
    await screen.findByText('Departments needing attention');
    fireEvent.click(screen.getByRole('button', { name: 'Configure performance rules' }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    fireEvent.change(within(dialog).getByLabelText('Critical: overdue task count'), { target: { value: '7' } });
    fireEvent.click(within(dialog).getByText('Save rules'));
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.some(c => (c[1] as RequestInit | undefined)?.method === 'PUT' && JSON.parse(String((c[1] as RequestInit).body)).overdueCritical === 7)).toBe(true));
  });

  it('hides rule configuration from non-administrators', async () => {
    renderDashboard({ role: 'Manager' });
    await screen.findByText('Departments needing attention');
    expect(screen.queryByRole('button', { name: 'Configure performance rules' })).not.toBeInTheDocument();
  });

  it('shows a usable skeleton while loading and an error with retry', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Dashboard data unavailable' }) } as Response);
    renderDashboard();
    expect(screen.getByRole('status', { name: 'Loading dashboard' })).toBeInTheDocument();
    await screen.findByRole('alert');
    expect(screen.getByText('Dashboard data unavailable')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('Departments needing attention');
  });

  it('summarises the applied filters in a polite live region', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const status = screen.getByRole('status', { name: 'Dashboard filter results' });
    expect(status).toHaveTextContent('Filters applied');
    expect(status).toHaveTextContent('2 departments');
  });

  it('refreshes the snapshot from the command bar', async () => {
    renderDashboard();
    await screen.findByText('Departments needing attention');
    const before = vi.mocked(apiFetch).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh dashboard' }));
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.length).toBeGreaterThan(before));
  });
});
