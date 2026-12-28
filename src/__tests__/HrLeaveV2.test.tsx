import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/* Render the page straight into the document (no shadow root) so the queries can see it. */
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HrLeaveV2 from '@/components/modules/hr/HrLeaveV2';
import type { LeaveRequest } from '@/types';

const requests: LeaveRequest[] = [
  {
    id: 'LV-1', empId: 'E1', empName: 'Khalid Faris', dept: 'Exploration', type: 'Annual Leave',
    from: '2026-12-20', to: '2026-12-31', days: 10, reason: 'Family',
    status: 'Pending', managerApproval: null, hrReview: null, submittedBy: 'Khalid Faris', submittedDate: '2026-12-01',
  },
  {
    id: 'LV-2', empId: 'E2', empName: 'Priya Nair', dept: 'Exploration', type: 'Annual Leave',
    from: '2027-01-18', to: '2027-01-22', days: 5, reason: 'Family',
    status: 'Approved', managerApproval: { by: 'Ravi Pillai', date: '2026-12-02' }, hrReview: { by: 'Halima', date: '2026-12-03' },
    submittedBy: 'Priya Nair', submittedDate: '2026-12-01',
  },
];

const balances: Record<string, any> = {
  E1: { annual: { total: 30, used: 5, pending: 10 }, sick: { total: 10, used: 0, pending: 0 }, emergency: { total: 5, used: 0, pending: 0 }, unpaid: { total: 0, used: 0, pending: 0 } },
};

describe('HrLeaveV2', () => {
  it('renders the title, clash rule note and rows', () => {
    render(<HrLeaveV2 requests={requests} balances={balances} isHRAdmin={true} canManagerSign={() => true}
      onApprove={() => {}} onHrReview={() => {}} onReject={() => {}} onNew={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Leave Management' })).toBeTruthy();
    expect(screen.getByText(/Clash rule/)).toBeTruthy();
    expect(screen.getByText('Khalid Faris')).toBeTruthy();
    expect(screen.getByText('Priya Nair')).toBeTruthy();
  });

  it('shows a clash alert KPI and opens the drawer with history', () => {
    render(<HrLeaveV2 requests={requests} balances={balances} isHRAdmin={true} canManagerSign={() => true}
      onApprove={() => {}} onHrReview={() => {}} onReject={() => {}} onNew={() => {}} />);
    // drawer
    fireEvent.click(screen.getByText('Khalid Faris'));
    const drawer = screen.getByRole('dialog');
    expect(drawer.textContent).toContain('LV-1');
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(drawer.textContent).toContain('Request submitted');
  });

  it('calls onApprove with the opened row', () => {
    const onApprove = vi.fn();
    render(<HrLeaveV2 requests={requests} balances={balances} isHRAdmin={true} canManagerSign={() => true}
      onApprove={onApprove} onHrReview={() => {}} onReject={() => {}} onNew={() => {}} />);
    fireEvent.click(screen.getByText('Khalid Faris'));
    const btn = screen.getByRole('button', { name: 'Approve' });
    fireEvent.click(btn);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onApprove.mock.calls[0][0]).toMatchObject({ id: 'LV-1' });
  });

  const page = (rows: LeaveRequest[], more = {}) => render(<HrLeaveV2 requests={rows} balances={balances} isHRAdmin canManagerSign={() => true}
    onApprove={() => {}} onHrReview={() => {}} onReject={() => {}} onNew={() => {}} {...more} />);

  it('warns only when more than two of a team are away on one day', () => {
    const at = (id: string, from: string, to: string): LeaveRequest => ({ ...requests[0], id, empId: id, empName: id, from, to });
    const { unmount } = page([at('A', '2026-12-20', '2026-12-26'), at('B', '2026-12-24', '2026-12-31')]);
    expect(screen.queryByText(/limit 2\)/)).toBeNull();
    unmount();
    page([at('A', '2026-12-20', '2026-12-26'), at('B', '2026-12-24', '2026-12-31'), at('C', '2026-12-25', '2026-12-25')]);
    expect(screen.getAllByText('3 from Exploration away 25 Dec 2026 (limit 2)').length).toBe(3);
  });

  it('draws emergency leave from its own entitlement', () => {
    const now = new Date().getFullYear();
    page([{ ...requests[0], type: 'Emergency Leave', from: `${now}-06-01`, to: `${now}-06-01`, days: 1 }]);
    const row = screen.getByRole('cell', { name: /Khalid Faris/ }).closest('tr')!;
    expect(row.querySelectorAll('td')[6].textContent).toBe('5');
  });

  it('lets HR finish or reject what the manager approved, but nobody their own', () => {
    const rows = [{ ...requests[0], status: 'Manager Approved' as const }];
    const { unmount } = page(rows);
    fireEvent.click(screen.getByText('Khalid Faris'));
    expect(screen.getByRole('button', { name: 'HR Review' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
    unmount();
    page(rows, { ownEmpIds: ['E1'] });
    fireEvent.click(screen.getByText('Khalid Faris'));
    expect(screen.queryByRole('button', { name: 'HR Review' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
  });

  it('leaves the last answer on peak season leave to the General Manager', () => {
    const rows = [{ ...requests[0], status: 'HR Reviewed' as const, hrReview: { by: 'Halima', date: '2026-12-03' } }];
    const { unmount } = page(rows, { onGmApprove: vi.fn() });
    fireEvent.click(screen.getByText('Khalid Faris'));
    expect(screen.queryByRole('button', { name: 'HR Review' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'GM Approve' })).toBeNull();
    unmount();
    const onGmApprove = vi.fn();
    page(rows, { onGmApprove, canGmSign: () => true });
    fireEvent.click(screen.getByText('Khalid Faris'));
    fireEvent.click(screen.getByRole('button', { name: 'GM Approve' }));
    expect(onGmApprove.mock.calls[0][0]).toMatchObject({ id: 'LV-1' });
  });

  it('fills the calendar and the rules tabs', () => {
    const day = new Date(); const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-10`;
    page([{ ...requests[0], from: iso, to: iso, days: 1 }], { policy: { annual: 30, sick: 15, emergency: 6, unpaid: 30 } });
    fireEvent.click(screen.getByRole('tab', { name: 'Team Calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annual Leave · Khalid Faris' }));
    expect(screen.getByRole('dialog').textContent).toContain('LV-1');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('tab', { name: 'UAE Leave Rules' }));
    expect(screen.getByText('6 days a year for a new entitlement')).toBeTruthy();
  });
});
