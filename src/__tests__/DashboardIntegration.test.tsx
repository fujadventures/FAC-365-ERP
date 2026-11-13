import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext, mockSetActiveModule } from './mocks/ERPContextMock';
import { EMPLOYEE_VIEWER, MANAGER_VIEWER, employeeSnapshot, homeItem, managerSnapshot } from './helpers/dashboardFixtures';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

const navigate = vi.fn();

function asManager() {
  vi.mocked(useERP).mockReturnValue({ currentUser: { ...MANAGER_VIEWER, role: 'Super Admin' }, setActiveModule: navigate } as never);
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

describe('Integration - Cross-Dashboard Data Consistency', () => {
  it('uses one manager snapshot for the hero, the department table and the summaries', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText(MANAGER_VIEWER.name)).toBeInTheDocument();
    expect(screen.getByText('2 departments')).toBeInTheDocument();
    expect(screen.getByText('View all 2')).toBeInTheDocument();
    /* The retired card grid was replaced by the comparison table: one row per
       department the snapshot authorized, and nothing fetched twice. */
    expect(document.querySelectorAll('.comparison-panel tbody tr')).toHaveLength(2);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it('shows the same department count in the toolbar and the summary', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('2 departments')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Dashboard filter results' })).toHaveTextContent('2 departments');
  });

  it('keeps the employee workspace scoped to the signed-in employee', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-1')]) } as Response);
    vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER } }));
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(apiFetch).toHaveBeenCalledWith('/api/dashboard/employee', expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome, Sara Employee' })).toBeInTheDocument();
  });
});

describe('Integration - Context Updates', () => {
  it('re-renders the employee workspace when the signed-in user changes', async () => {
    const first = createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER } });
    vi.mocked(useERP).mockReturnValue(first);
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([]) } as Response);
    const { rerender } = render(<EmployeeDashboard />);
    await screen.findByRole('heading', { level: 1, name: 'Welcome, Sara Employee' });

    const next = createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER, id: 'U-EMP2', name: 'Nora Lead', dept: 'Marketing' } });
    vi.mocked(useERP).mockReturnValue(next);
    rerender(<EmployeeDashboard />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Nora Lead' })).toBeInTheDocument();
    expect(screen.getByText(/Marketing · Assigned work, requests and your next actions/)).toBeInTheDocument();
  });

  it('reloads the manager snapshot when the viewer changes', async () => {
    asManager();
    const { rerender } = render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const before = vi.mocked(apiFetch).mock.calls.length;

    vi.mocked(useERP).mockReturnValue({ currentUser: { ...MANAGER_VIEWER, username: 'other', name: 'Second Manager' }, setActiveModule: navigate } as never);
    rerender(<ManagerDashboard />);
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByText('Second Manager')).toBeInTheDocument();
  });
});

describe('Integration - Module Navigation', () => {
  it('reaches the module behind a record from the dashboard', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');

    /* The approval centre lists what is waiting; deciding still happens in the
       module that owns the request. */
    fireEvent.click(screen.getByRole('button', { name: /^Review/ }));
    let dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    /* The dialog offers the module twice: once for the record, once for the
       dashboard context. Either reaches the same workflow. */
    fireEvent.click(within(dialog).getAllByRole('button', { name: /Open existing module/ })[0]);
    expect(navigate).toHaveBeenLastCalledWith('requests');
    dialog.dispatchEvent(new Event('close'));

    /* The comparison table drills into a department the same way. */
    fireEvent.click(screen.getByRole('button', { name: 'Open Finance department' }));
    dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    const action = within(dialog.querySelector('.dialog-actions') as HTMLElement).getByRole('button', { name: /Open existing module/ });
    fireEvent.click(action);
    expect(navigate).toHaveBeenLastCalledWith('finance');
  });

  it('applies a department chosen in the record dialog to the dashboard filters', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const row = screen.getAllByRole('button', { name: /Finance/ }).find(b => b.classList.contains('manager-department-row'))!;
    fireEvent.click(row);
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply department to dashboard' }));
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('department=dept-fin'));
  });

  it('opens the exact request from the employee workspace', async () => {
    const ctx = createMockERPContext({ currentUser: { ...EMPLOYEE_VIEWER } });
    vi.mocked(useERP).mockReturnValue(ctx);
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([homeItem('REQ-7', { title: 'Travel request' })]) } as Response);
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const requests = screen.getByText('My requests').closest('section')!;
    fireEvent.click(within(requests).getByRole('button', { name: /Travel request/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open this request' }));
    expect(ctx.setFocusRequestId).toHaveBeenCalledWith('REQ-7');
    expect(ctx.setActiveModule).toHaveBeenCalledWith('requests');
  });

  it('sends every advanced filter to the server', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    fireEvent.change(screen.getByLabelText('Project status'), { target: { value: 'Active' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('projectStatus=Active'));
    fireEvent.change(screen.getByLabelText('Task status'), { target: { value: 'Overdue' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('taskStatus=Overdue'));
    fireEvent.change(screen.getByLabelText('Employee status'), { target: { value: 'On Leave' } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[0]).toContain('employeeStatus=On+Leave'));
  });
});
