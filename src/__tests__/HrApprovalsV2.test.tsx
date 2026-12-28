import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HrApprovalsV2, { type HrApprovalsProps } from '@/components/modules/hr/HrApprovalsV2';
import type { HRDocRequest, HRServiceRequest, LeaveRequest } from '@/types';

const lv = (id: string, more: Partial<LeaveRequest> = {}): LeaveRequest => ({
  id, empId: `E-${id}`, empName: `Person ${id}`, dept: 'IT', type: 'Annual Leave', from: '2026-10-05', to: '2026-10-06', days: 2, reason: 'Family', status: 'Pending',
  managerApproval: null, hrReview: null, submittedBy: `Person ${id}`, submittedDate: '2026-09-01', ...more,
});
const sv = (id: string, more: Partial<HRServiceRequest> = {}): HRServiceRequest => ({
  id, empId: `E-${id}`, empName: `Person ${id}`, dept: 'Finance', type: 'Salary Certificate', details: 'For the bank', status: 'Pending', requiresManager: true,
  managerApproval: null, hrApproval: null, submittedBy: `Person ${id}`, submittedDate: '2026-09-01', completedDate: '', ...more,
});
const doc = (id: string, more = {}) => ({
  id, reqNo: `R-${id}`, empId: `E-${id}`, empName: `Person ${id}`, dept: 'Events', type: 'Bank Letter', subject: 'Loan', description: '', status: 'Submitted', requiredDate: '', rejectionReason: '',
  hrReview: null, managerApproval: null, submittedBy: `Person ${id}`, submittedDate: '2026-09-01', completedDate: '', ...more,
} as unknown as HRDocRequest);

function page(more: Partial<HrApprovalsProps> = {}) {
  const calls = Object.fromEntries(['onLeaveApprove', 'onLeaveHr', 'onLeaveGm', 'onLeaveReject', 'onSvcManager', 'onSvcHr', 'onSvcComplete', 'onSvcReject', 'onDocReview', 'onDocReject'].map(k => [k, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>;
  render(<HrApprovalsV2 isHRAdmin canReviewLeave canManagerSign={() => true} canGmSign={() => false} own={['E-ME']} {...calls as unknown as Pick<HrApprovalsProps, 'onLeaveApprove' | 'onLeaveHr' | 'onLeaveGm' | 'onLeaveReject' | 'onSvcManager' | 'onSvcHr' | 'onSvcComplete' | 'onSvcReject' | 'onDocReview' | 'onDocReject'>} {...more} />);
  return calls;
}
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const open = (name: string) => { fireEvent.click(screen.getByRole('cell', { name: new RegExp(name) })); return within(screen.getByRole('dialog')); };

describe('HrApprovalsV2', () => {
  it('lists only what the reader can decide, and opens the other tabs', () => {
    page({ leave: [lv('A'), lv('ME', { empId: 'E-ME' }), lv('OLD', { status: 'Approved' })], service: [sv('S1')], docs: [doc('D1')] });
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.queryByText('Person ME')).toBeNull();
    expect(screen.queryByText(/Mohammed Diab/)).toBeNull();
    tab(/^Leave/);
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(open('Person ME').queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('gives each request its own next step', () => {
    const calls = page({ leave: [lv('B', { status: 'Manager Approved' })], service: [sv('S1'), sv('S2', { status: 'Manager Approved' })], docs: [doc('D1')] });
    fireEvent.click(open('Person B').getByRole('button', { name: 'HR Approve' }));
    expect(calls.onLeaveHr.mock.calls[0][0]).toMatchObject({ id: 'B' });
    const first = open('Person S1');
    expect(first.queryByRole('button', { name: 'HR Process' })).toBeNull();
    fireEvent.click(first.getByRole('button', { name: 'Approve' }));
    expect(calls.onSvcManager.mock.calls[0][0]).toMatchObject({ id: 'S1' });
    fireEvent.click(open('Person S2').getByRole('button', { name: 'HR Process' }));
    expect(calls.onSvcHr.mock.calls[0][0]).toMatchObject({ id: 'S2' });
    fireEvent.click(open('Person D1').getByRole('button', { name: 'Move to HR Review' }));
    expect(calls.onDocReview).toHaveBeenCalledTimes(1);
  });

  it('keeps peak season leave for the General Manager', () => {
    const waits = lv('G', { status: 'HR Reviewed', from: '2026-12-20', to: '2026-12-21' });
    page({ leave: [waits] });
    expect(screen.queryByText('Person G')).toBeNull();
    document.body.innerHTML = '';
    const calls = page({ leave: [waits], canGmSign: () => true });
    fireEvent.click(open('Person G').getByRole('button', { name: 'GM Approve' }));
    expect(calls.onLeaveGm).toHaveBeenCalledTimes(1);
  });

  it('asks for the reason of a refusal', () => {
    const calls = page({ leave: [lv('A')] });
    fireEvent.click(open('Person A').getByRole('button', { name: 'Reject' }));
    const ask = within(screen.getByRole('dialog', { name: 'Reject this request' }));
    fireEvent.click(ask.getByRole('button', { name: 'Reject' }));
    expect(calls.onLeaveReject).not.toHaveBeenCalled();
    fireEvent.change(ask.getByLabelText(/Reason/), { target: { value: 'No cover' } });
    fireEvent.click(ask.getByRole('button', { name: 'Reject' }));
    expect(calls.onLeaveReject.mock.calls[0]).toEqual([expect.objectContaining({ id: 'A' }), 'No cover']);
  });

  it('approves everything without a warning in one go, and leaves the rest', () => {
    const calls = page({ leave: [lv('A', { dept: 'Events' }), lv('X'), lv('Y'), lv('Z')], docs: [doc('D1')] });
    fireEvent.click(screen.getByRole('button', { name: 'Approve all without warnings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve 1' }));
    expect(calls.onLeaveApprove.mock.calls.map(c => c[0].id)).toEqual(['A']);
    expect(calls.onDocReview).not.toHaveBeenCalled();
  });

  it('names the people the reader really covers for', () => {
    page({ leave: [lv('A')], coveringFor: ['Omar Hassan'] });
    expect(screen.getByText(/You are covering for Omar Hassan/)).toBeTruthy();
  });
});
