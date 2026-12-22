import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HrRequestsV2 from '@/components/modules/hr/HrRequestsV2';

const req = { id: 'SV-1', empId: 'E1', empName: 'Khalid Faris', dept: 'Exploration', type: 'Salary Certificate', details: 'NOC', status: 'Pending', requiresManager: true, managerApproval: null, hrApproval: null, submittedDate: '2026-12-01' };

describe('HrRequestsV2', () => {
  it('renders the title and request rows', () => {
    render(<HrRequestsV2 requests={[req as any]} onNew={() => {}} onApproveManager={() => {}} onHrProcess={() => {}} onComplete={() => {}} onReject={() => {}} canManagerSign={() => true} isHRAdmin={true} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Requests & Letters' })).toBeTruthy();
    expect(screen.getByText('SV-1')).toBeTruthy();
  });

  it('calls onApproveManager when the button is clicked', () => {
    const onApproveManager = vi.fn();
    render(<HrRequestsV2 requests={[req as any]} onNew={() => {}} onApproveManager={onApproveManager} onHrProcess={() => {}} onComplete={() => {}} onReject={() => {}} canManagerSign={() => true} isHRAdmin={true} />);
    fireEvent.click(screen.getByText('Khalid Faris'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve (Manager)' }));
    expect(onApproveManager).toHaveBeenCalled();
  });
});