import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useERP } from '@/context/ERPContext';
import EnterpriseDashboard from '@/components/ui/EnterpriseDashboard';
import { pickAlert } from '@/lib/dashboard-alert';
import { buildDepartmentMetrics } from '@/lib/department-kpis';
import { createMockERPContext, mockSuperAdminUser, mockEmployeeUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
afterEach(cleanup);

const insight = (o: any) => ({ id: 'x', kind: 'fact', severity: 'info', title: 'T', detail: 'D', source: 's', asOf: '2026-12-11', ...o });
const overdueSources = { tasks: [{ id: 'late', title: 'Late', dueDate: '2020-01-01', status: 'In Progress' }] };
const hrStaff = { ...mockEmployeeUser, dept: 'HR', role: 'Employee' };

function setUser(user: any) {
  const ctx = createMockERPContext({ currentUser: user });
  (useERP as any).mockReturnValue(ctx);
  return ctx;
}

describe('pickAlert', () => {
  it('returns null with no overdue or critical facts', () => {
    expect(pickAlert([insight({ severity: 'warning', title: 'Pending approvals' }), insight({ kind: 'suggestion', severity: 'critical' })], [])).toBeNull();
  });
  it('prefers a critical fact and names the overdue queue', () => {
    const r = pickAlert(
      [insight({ id: 'a', severity: 'warning', title: '2 overdue items', detail: 'w' }), insight({ id: 'b', severity: 'critical', title: 'Big', detail: 'bad' })],
      [{ title: 'Open', value: 3 }, { id: 'D-1', title: 'Overdue tasks', value: 2 }],
    );
    expect(r).toEqual({ text: 'Big — bad', queueTitle: 'Overdue tasks', metricId: 'D-1' });
    expect(pickAlert([insight({ severity: 'warning', title: '1 overdue item', detail: 'd' })], [{ title: 'Overdue tasks', value: 0 }])?.queueTitle).toBeNull();
  });
});

describe('EnterpriseDashboard layout', () => {
  it('shows the alert bar with Review only when openQueue exists', () => {
    setUser(mockSuperAdminUser);
    const metric = buildDepartmentMetrics('Planner', overdueSources).find(m => /overdue/i.test(m.title) && (m.value ?? 0) > 0)!;
    const openQueue = vi.fn(() => true);
    const { unmount } = render(<EnterpriseDashboard department="Planner" sources={overdueSources} openQueue={openQueue} />);
    expect(screen.getByRole('status')).toHaveTextContent(/overdue/i);
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(openQueue).toHaveBeenCalledWith(metric.title);
    unmount();
    render(<EnterpriseDashboard department="Planner" sources={overdueSources} />);
    expect(screen.getByRole('status')).toHaveTextContent(/overdue/i);
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
  });

  it('Review opens the KPI detail dialog when openQueue declines the title', () => {
    setUser(mockSuperAdminUser);
    const openQueue = vi.fn(() => false);
    render(<EnterpriseDashboard department="Planner" sources={overdueSources} openQueue={openQueue} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(openQueue).toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders the work chart once', () => {
    setUser(mockSuperAdminUser);
    render(<EnterpriseDashboard department="Planner" sources={{ ...overdueSources, projects: [{ id: 'p', title: 'P', status: 'Open' }] }} />);
    expect(screen.getAllByLabelText('Planner chart record source')).toHaveLength(1);
    expect(document.querySelectorAll('section[aria-label="Planner work analytics"]')).toHaveLength(1);
    expect(document.querySelectorAll('[aria-label="Planner key indicators"]')).toHaveLength(1);
  });

  it('panels replace the default work chart and insights', () => {
    setUser(mockSuperAdminUser);
    render(<EnterpriseDashboard department="Planner" sources={overdueSources} panels={<p>Custom panels</p>} />);
    expect(screen.getByText('Custom panels')).toBeInTheDocument();
    expect(document.querySelectorAll('section[aria-label="Planner work analytics"]')).toHaveLength(0);
    expect(document.querySelectorAll('section[aria-label="Planner key insights"]')).toHaveLength(0);
  });

  it('hides empty sections', () => {
    setUser(mockSuperAdminUser);
    render(<EnterpriseDashboard department="Planner" sources={{}} />);
    expect(screen.queryByText('Needs my action')).toBeNull();
    expect(screen.queryByText('Quick actions')).toBeNull();
  });

  it('shows pending cards and quick actions', () => {
    setUser(mockSuperAdminUser);
    const onClick = vi.fn();
    render(<EnterpriseDashboard department="Planner" sources={{}} pending={[{ id: '1', title: 'Sign off', refNo: 'R-1', owner: 'Sam', due: '2026-12-20', status: 'Open' }]} quickActions={[{ label: 'New task', onClick }, { label: 'Export', tone: 'ghost' }]} />);
    expect(screen.getByText('Needs my action')).toBeInTheDocument();
    expect(screen.getByText('Sign off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /New task/ }));
    expect(onClick).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Export/ })).toBeInTheDocument();
  });

  it('View all only for approvers', () => {
    const pending = [{ id: '1', title: 'Sign off', status: 'Open' }];
    const ctx = setUser(mockSuperAdminUser);
    const { unmount } = render(<EnterpriseDashboard department="HR" sources={{}} pending={pending} />);
    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('approvals-inbox');
    unmount();
    setUser(hrStaff);
    render(<EnterpriseDashboard department="HR" sources={{}} pending={pending} />);
    expect(screen.queryByRole('button', { name: 'View all' })).toBeNull();
  });

  it('View all respects the sidebar hidden-modules list', () => {
    const store: Record<string, string> = { erp_hidden_modules: JSON.stringify(['approvals-inbox']) };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: () => {}, removeItem: () => {} });
    setUser(mockSuperAdminUser);
    render(<EnterpriseDashboard department="HR" sources={{}} pending={[{ id: '1', title: 'Sign off', status: 'Open' }]} />);
    expect(screen.queryByRole('button', { name: 'View all' })).toBeNull();
    vi.unstubAllGlobals();
  });
});
