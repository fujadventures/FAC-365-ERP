import React from 'react';
import { render, screen, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { Header } from '@/components/layout/Header';
import { createMockERPContext, mockEmployeeUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/components/ui/GlobalSearch', () => ({ default: () => null }));
vi.mock('@/lib/microsoft365', () => ({
  getM365Config: () => ({ enabled: false, clientId: '' }), saveM365Config: vi.fn(), signInToMicrosoft365: vi.fn(),
  signOutFromMicrosoft365: vi.fn(), getSavedAccount: () => null, isM365Configured: () => false,
}));

afterEach(cleanup);

describe('header listens to the sidebar alerts tile', () => {
  it('header opens notifications on the sidebar event', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: { ...mockEmployeeUser, username: 'nobody' }, notifications: [] }));
    render(<Header />);
    expect(screen.queryByText('No notifications yet')).not.toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event('erp:open-notifications')); });
    expect(screen.getByText('No notifications yet')).toBeInTheDocument();
  });
});
