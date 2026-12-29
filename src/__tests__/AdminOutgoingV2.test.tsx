import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdvancedLetter } from '@/types';

/* Render the page straight into the document (no shadow root) so the queries can see it. */
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import AdminOutgoingV2 from '@/components/modules/administration/AdminOutgoingV2';

const letter = (over: Partial<AdvancedLetter>): AdvancedLetter => ({
  id: 'L1', letterNo: 'OUT-1', date: new Date().toISOString().slice(0, 10), subject: 'Site permit', type: 'External',
  recipient: 'Municipality', description: '', priority: 'Medium', status: 'Draft', createdBy: 'rashid', createdByName: 'Rashid Noor',
  attachments: [], comments: [], direction: 'Outgoing', body: '', signatures: [], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [],
  ...over,
} as AdvancedLetter);

function setup(letters: AdvancedLetter[], manager = true, dept = 'Administration') {
  const setLetters = vi.fn();
  const onEdit = vi.fn();
  render(<AdminOutgoingV2 letters={letters} setLetters={setLetters} currentUser={{ name: 'Halima', username: 'halima', role: manager ? 'Manager' : 'Employee', dept }}
    isManager={manager} isAdmin={false} onNew={vi.fn()} onEdit={onEdit} />);
  return { setLetters, onEdit };
}

describe('Administration · Outgoing Letters (approved layout)', () => {
  it('shows only outgoing letters, as the prototype stages', () => {
    setup([
      letter({ id: 'L1', subject: 'Draft one', status: 'Draft' }),
      letter({ id: 'L2', subject: 'In review', status: 'Pending Manager Approval' }),
      letter({ id: 'L3', subject: 'Incoming one', direction: 'Incoming' }),
    ]);
    expect(screen.getByText('Draft one')).toBeTruthy();
    expect(screen.getByText('In review')).toBeTruthy();
    expect(screen.queryByText('Incoming one')).toBeNull();
    expect(screen.getByRole('tab', { name: /Review/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Administration' })).toHaveAttribute('href', '/administration');
  });

  it('the General Manager approves a letter in review and the history is written', () => {
    const { setLetters } = setup([letter({ id: 'L2', subject: 'In review', status: 'Pending Manager Approval' })], true, 'Management');
    fireEvent.click(screen.getByText('In review'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const next = setLetters.mock.calls[0][0]([letter({ id: 'L2', status: 'Pending Manager Approval' })])[0];
    expect(next.status).toBe('Approved');
    expect(next.auditTrail[0].action).toBe('Approved');
  });

  it('staff cannot approve; Edit opens the editor', () => {
    const { onEdit } = setup([letter({ id: 'L2', subject: 'In review', status: 'Pending Manager Approval' })], false);
    fireEvent.click(screen.getByText('In review'));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith('L2');
  });
});
