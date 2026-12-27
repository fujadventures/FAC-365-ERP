import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import FinanceBudgetsV2 from '@/components/modules/finance/FinanceBudgetsV2';
import type { FinanceBudget } from '@/types';

const state = vi.hoisted(() => ({ user: { username: 'fin.one', name: 'Fin One', role: 'Manager', dept: 'Finance' }, calls: [] as { url: string; body: Record<string, unknown> }[], answer: { status: 200, body: { success: true, saved: 1 } as unknown } }));
vi.mock('@/context/ERPContext', () => ({ useERP: () => ({ currentUser: state.user, deptBudgets: [], syncDeptBudgets: () => {}, departments: [{ id: 't', name: 'Training' }, { id: 'e', name: 'Events' }] }) }));
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/api-client', () => ({ apiFetch: async (url: string, init: { body: string }) => { state.calls.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(state.answer.body), { status: state.answer.status }); } }));

const year = new Date().getFullYear();
const line = (more: Partial<FinanceBudget>) => ({ id: 'B1', department: 'Training', fiscalYear: year, totalAllocated: 1000, usedAmount: 0, pendingAmount: 0, remainingAmount: 1000, status: 'Draft', description: 'Gear', createdBy: 'fin.two', ...more }) as FinanceBudget;
const fill = (total: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'New budget' }));
  fireEvent.change(screen.getByLabelText(/Department/), { target: { value: 'Training' } });
  fireEvent.change(screen.getByLabelText(/Year/), { target: { value: String(year) } });
  fireEvent.change(screen.getByLabelText(/Total/), { target: { value: total } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
};

describe('New budget in Finance', () => {
  beforeEach(() => { state.calls = []; state.answer = { status: 200, body: { success: true, saved: 1 } }; state.user.username = 'fin.one'; });
  it('saves a draft that waits for approval, also when a manager makes it', async () => {
    const saved = vi.fn();
    render(<FinanceBudgetsV2 budgets={[]} onSaved={saved} />);
    fill('5000');
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(state.calls[0]).toMatchObject({ url: '/api/data', body: { table: 'finance_budgets', data: { dept: 'Training', fiscalYear: String(year), allocated: 5000, remaining: 5000, spent: 0, status: 'Draft' } } });
    expect(saved.mock.calls[0][0]).toMatchObject({ status: 'Draft', createdBy: 'fin.one', approvedBy: '' });
  });
  it('keeps the form open with the reason when the server refuses', async () => {
    const saved = vi.fn();
    state.answer = { status: 403, body: { error: 'Only Finance staff may change these financial records.' } };
    render(<FinanceBudgetsV2 budgets={[]} onSaved={saved} />);
    fill('5000');
    expect((await screen.findByRole('alert')).textContent).toContain('Only Finance staff');
    expect(saved).not.toHaveBeenCalled();
  });
  it('leaves a line that nobody approved yet out of the year total', () => {
    render(<FinanceBudgetsV2 budgets={[line({ id: 'A', status: 'Active', totalAllocated: 2000 }), line({})]} />);
    const card = screen.getByText(`Budget ${year}`).parentElement!;
    expect(card.textContent?.replace(/\u200b/g, '')).toContain('AED 2,000');
    expect(card.textContent).toContain('1 budgets');
  });
  it('says the size limit of the plan document', () => {
    render(<FinanceBudgetsV2 budgets={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'New budget' }));
    expect(screen.getByText(/up to 2 MB/)).toBeTruthy();
  });
  it('asks for a total above zero before anything is sent', async () => {
    render(<FinanceBudgetsV2 budgets={[]} />);
    fill('0');
    expect((await screen.findByRole('alert')).textContent).toContain('more than 0');
    expect(state.calls).toHaveLength(0);
  });
  it('lets another Finance manager approve it, never the one who made it', async () => {
    const saved = vi.fn();
    state.answer = { status: 200, body: { budget: line({ status: 'Active' }) } };
    const { unmount } = render(<FinanceBudgetsV2 budgets={[line({})]} onSaved={saved} />);
    fireEvent.click(screen.getByText('Gear'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ status: 'Active' })));
    expect(state.calls[0]).toMatchObject({ url: '/api/finance/budgets/approve', body: { id: 'B1', action: 'approve' } });
    unmount();
    state.user.username = 'fin.two';
    render(<FinanceBudgetsV2 budgets={[line({})]} />);
    fireEvent.click(screen.getByText('Gear'));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});
