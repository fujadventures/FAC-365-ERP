import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HrMyHrV2 from '@/components/modules/hr/HrMyHrV2';

describe('HrMyHrV2', () => {
  it('renders the title, KPIs and request rows', () => {
    render(<HrMyHrV2
      requests={[{ id: 'R1', reqNo: 'RQ-1', type: 'Leave', subject: 'Annual leave', status: 'Pending', submittedDate: '2026-12-01', empId: 'E1' }]}
      payslips={[{ month: 'Nov 2026', netPay: 13950, paymentDate: '2026-11-25', empId: 'E1' }]}
      leaveBalance={{ annual: { total: 30, used: 18, pending: 0 }, sick: { total: 10, used: 2, pending: 0 } }}
      employee={{ name: 'Halima', emiratesId: '784-1234' }}
      onRequestLeave={() => {}} onSalaryCertificate={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'My HR' })).toBeTruthy();
    expect(screen.getByText('Annual Leave Left')).toBeTruthy();
    expect(screen.getByText('RQ-1')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Request leave/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Salary certificate/ })).toBeTruthy();
  });

  it('calls onRequestLeave when the button is clicked', () => {
    const onRequestLeave = vi.fn();
    render(<HrMyHrV2 requests={[]} payslips={[]} leaveBalance={undefined} employee={null} onRequestLeave={onRequestLeave} onSalaryCertificate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Request leave/ }));
    expect(onRequestLeave).toHaveBeenCalled();
  });
});