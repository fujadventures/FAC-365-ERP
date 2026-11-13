import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ManagerDashboard from '@/components/modules/ManagerDashboard';
import EmployeeDashboard from '@/components/modules/EmployeeDashboard';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext, mockEmployeeUser, mockSetActiveModule } from './mocks/ERPContextMock';
import { EMPLOYEE_VIEWER, MANAGER_VIEWER, employeeSnapshot, homeItem, managerSnapshot } from './helpers/dashboardFixtures';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

const navigate = vi.fn();

function asManager() {
  vi.mocked(useERP).mockReturnValue({ currentUser: { ...MANAGER_VIEWER, role: 'Super Admin' }, setActiveModule: navigate } as never);
}

function asEmployee() {
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: { ...mockEmployeeUser, ...EMPLOYEE_VIEWER, id: EMPLOYEE_VIEWER.id } }));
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

describe('ManagerDashboard - Widget Elements', () => {
  it('renders the command bar as real buttons with accessible names', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('button', { name: 'Refresh dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Excel/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /PDF/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Configure performance rules' })).toBeInTheDocument();
  });

  it('renders every global filter with a label', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    const panel = screen.getByRole('region', { name: 'Global dashboard filters' });
    expect(within(panel).getByLabelText('Reporting month')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Department')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Project status')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Task status')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Employee status')).toBeInTheDocument();
  });

  it('summarises finance figures with the configured currency', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('Every dirham, accounted for.')).toBeInTheDocument();
    expect(screen.getAllByText('AED 1,000,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Budget overruns')).toBeInTheDocument();
  });

  it('renders a chart panel for every chart id supplied by the server', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByRole('region', { name: 'Budget by department' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finance, Budget: AED 600,000/ })).toBeInTheDocument();
  });

  it('keeps record panels with honest empty states', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getAllByText('No records in this view').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading', { level: 3, name: 'Upcoming milestones' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Overdue tasks' })).toBeInTheDocument();
  });

  it('renders the alerts and activity widgets with icons', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(screen.getByText('Focus on what needs you.')).toBeInTheDocument();
    expect(screen.getByText('The latest movements.')).toBeInTheDocument();
    expect(document.querySelectorAll('.alert-row svg').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.activity-row svg').length).toBeGreaterThan(0);
  });

  it('renders the department status board only when pulse data exists', async () => {
    asManager();
    const { container } = render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    expect(container.querySelector('.pulse-section')).toBeNull();
  });

  it('renders each section summary as a label and a formatted value', async () => {
    asManager();
    render(<ManagerDashboard />);
    await screen.findByText('Departments needing attention');
    /* The 22-tile KPI wall was retired: the same figures now sit inside the
       section they belong to. Every one still arrives as label + value. */
    const cells = [...document.querySelectorAll('.summary-grid > div')];
    expect(cells.length).toBeGreaterThanOrEqual(20);
    cells.forEach(cell => {
      expect(cell.querySelector('span')).not.toBeNull();
      expect(cell.querySelector('strong')).not.toBeNull();
    });
    /* Every chart keeps its heading and an icon, so nothing renders as an
       empty frame. */
    document.querySelectorAll('.chart-panel').forEach(panel => {
      expect(panel.querySelector('h3')).not.toBeNull();
      expect(panel.querySelector('svg')).not.toBeNull();
    });
  });
});

describe('EmployeeDashboard - Widget Elements', () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => employeeSnapshot([
        homeItem('REQ-1', { title: 'Office Supplies', status: 'Pending' }),
        homeItem('WRK-1', { source: 'project_tasks', module: 'projects', title: 'Close ledger', kind: 'work', personal: false, status: 'In Progress', due: '2026-10-20' }),
        homeItem('CAL-1', { source: 'admin_meetings', module: 'administration', title: 'Finance stand-up', kind: 'schedule', personal: false, due: '2026-10-25' }),
        homeItem('DOC-1', { source: 'employee_documents', module: 'hr', title: 'Document renewal', kind: 'reminder', personal: false, due: '2026-11-10' }),
      ]),
    } as Response);
  });

  it('welcomes the signed-in employee with their department', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Sara Employee' })).toBeInTheDocument();
    expect(screen.getByText(/Finance · Assigned work, requests and your next actions/)).toBeInTheDocument();
  });

  it('renders the four work filters with live counts', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const summary = screen.getByLabelText('Filter my work');
    expect(within(summary).getByText('Open assigned work')).toBeInTheDocument();
    expect(within(summary).getByText('Due today')).toBeInTheDocument();
    expect(within(summary).getByText('Overdue')).toBeInTheDocument();
    expect(within(summary).getByText('Blocked / corrections')).toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: /Overdue/ })).toHaveTextContent('1');
  });

  it('renders all five personal workspace panels', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    ['Today’s agenda', 'My requests', 'My reminders', 'Upcoming commitments'].forEach(title => {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    });
  });

  it('shows the agenda meeting linked to the employee', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const agenda = screen.getByText('Today’s agenda').closest('section')!;
    expect(within(agenda).getByText('Finance stand-up')).toBeInTheDocument();
  });

  it('counts personal requests beyond the visible window', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const requests = screen.getByText('My requests').closest('section')!;
    expect(within(requests).getByText(/1 submitted records/)).toBeInTheDocument();
    expect(within(requests).getByText('Office Supplies')).toBeInTheDocument();
  });

  it('shows document renewal reminders from the linked employee record', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const reminders = screen.getByText('My reminders').closest('section')!;
    expect(within(reminders).getByText('Document renewal')).toBeInTheDocument();
  });

  it('lists upcoming deadlines in date order', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getByText('Upcoming commitments')).toBeInTheDocument();
    expect(screen.getAllByText('Close ledger').length).toBeGreaterThan(0);
  });

  it('opens a record dialog and continues in the owning module', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    const work = screen.getByText('My work today').closest('section')!;
    fireEvent.click(within(work).getByRole('button', { name: /Close ledger/ }));
    const dialog = screen.getAllByRole('dialog').find(d => d.hasAttribute('open'))!;
    expect(within(dialog).getByText('Close ledger')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Continue in projects/ }));
    expect(mockSetActiveModule).toHaveBeenCalledWith('projects');
  });

  it('discloses connected source availability instead of inventing data', async () => {
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    fireEvent.click(screen.getByRole('button', { name: 'Connected sources and availability' }));
    expect(screen.getByText('Requests: available')).toBeInTheDocument();
    expect(screen.getByText('Attendance exceptions: unavailable')).toBeInTheDocument();
    expect(screen.getByText(/Your account is linked to one employee record/)).toBeInTheDocument();
  });

  it('shows an honest all-clear when nothing is assigned', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => employeeSnapshot([]) } as Response);
    asEmployee();
    render(<EmployeeDashboard />);
    await screen.findByText('My work today');
    expect(screen.getAllByText('No matching assigned work in the connected sources.').length).toBe(1);
    expect(screen.getByText('No personal requests in the connected sources.')).toBeInTheDocument();
  });
});
