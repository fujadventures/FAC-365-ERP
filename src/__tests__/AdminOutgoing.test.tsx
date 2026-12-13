import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import AdminOutgoingPage from '@/components/modules/administration/AdminOutgoingPage';
import type { AdvancedLetter } from '@/types';

/*
 * Phase 2 smoke/render checks for the rebuilt Outgoing Letters page.
 * The full workflow transitions are exercised through the codec/status layer;
 * these ensure the shared layout renders real rows, opens the drawer and wires
 * New / Edit / Approve to the parent.
 */

const base = {
  type: 'External' as const,
  description: '',
  attachments: [],
  comments: [],
  direction: 'Outgoing' as const,
  body: '',
  signatures: [],
  qrData: '',
  auditTrail: [],
  tags: ['FAC', 'OUTGOING'],
  cc: [],
  bcc: [],
};

const letters: AdvancedLetter[] = [
  {
    ...base,
    id: 'L1',
    letterNo: 'OUT-2026-0001',
    date: '2026-12-10',
    subject: 'Permit request · Wadi Saham',
    recipient: 'Fujairah Municipality',
    priority: 'High',
    status: 'Pending Manager Approval',
    createdBy: 'rashid',
    createdByName: 'Rashid Noor',
  },
  {
    ...base,
    id: 'L2',
    letterNo: 'OUT-2026-0002',
    date: '2026-12-11',
    subject: 'Draft reply · customs',
    recipient: 'Federal Customs Authority',
    priority: 'Medium',
    status: 'Draft',
    createdBy: 'halima',
    createdByName: 'Halima Al-Kindi',
  },
];

const user = { name: 'Halima Al-Kindi', username: 'halima', role: 'Manager', dept: 'Administration' };

describe('AdminOutgoingPage (Phase 2)', () => {
  it('renders real outgoing rows and the shared layout', () => {
    render(
      <AdminOutgoingPage
        letters={letters}
        setLetters={vi.fn()}
        currentUser={user}
        isManager
        isAdmin
        onNew={vi.fn()}
        onEdit={vi.fn()}
      />,
    );
    expect(screen.getByText('Outgoing Letters')).toBeInTheDocument();
    expect(screen.getByText('OUT-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('Permit request · Wadi Saham')).toBeInTheDocument();
    expect(screen.getAllByText('Fujairah Municipality').length).toBeGreaterThan(0);
  });

  it('opens the drawer on a row and shows the workflow actions', () => {
    const { container } = render(
      <AdminOutgoingPage
        letters={letters}
        setLetters={vi.fn()}
        currentUser={user}
        isManager
        isAdmin
        onNew={vi.fn()}
        onEdit={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('Permit request · Wadi Saham'));
    const drawer = container.querySelector('.ol-dr') as HTMLElement;
    expect(drawer?.className).toContain('on');
    expect(within(drawer).getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Return for correction' })).toBeInTheDocument();
  });

  it('wires New letter and Edit letter to the parent', () => {
    const onNew = vi.fn();
    const onEdit = vi.fn();
    render(
      <AdminOutgoingPage
        letters={letters}
        setLetters={vi.fn()}
        currentUser={user}
        isManager
        isAdmin
        onNew={onNew}
        onEdit={onEdit}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ New letter' }));
    expect(onNew).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Permit request · Wadi Saham'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit letter' }));
    expect(onEdit).toHaveBeenCalledWith('L1');
  });

  it('approves a reviewed letter through setLetters', () => {
    const setLetters = vi.fn();
    const { container } = render(
      <AdminOutgoingPage
        letters={letters}
        setLetters={setLetters}
        currentUser={user}
        isManager
        isAdmin
        onNew={vi.fn()}
        onEdit={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('Permit request · Wadi Saham'));
    const drawer = container.querySelector('.ol-dr') as HTMLElement;
    fireEvent.click(within(drawer).getByRole('button', { name: 'Approve' }));
    expect(setLetters).toHaveBeenCalled();
  });
});
