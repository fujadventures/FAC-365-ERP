import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DecisionDialog, { type Deciding } from '@/components/ui/DecisionDialog';
import { apiJson } from '@/lib/api-client';

vi.mock('@/lib/api-client', async load => ({ ...await load<typeof import('@/lib/api-client')>(), apiJson: vi.fn() }));
const item: Deciding = { title: 'Leave request · Annual', meta: 'Mona', go: '/hr/leave?open=L1', decide: { url: '/api/org/leave', approve: { action: 'approve', id: 'L1' }, back: { action: 'return', id: 'L1' }, reject: { action: 'reject', id: 'L1' } } };
const done = vi.fn(), close = vi.fn(), open = vi.fn();
const show = (more: Partial<Deciding> = {}, ar = false) => render(<DecisionDialog item={{ ...item, ...more }} ar={ar} onClose={close} onDone={done} onOpen={open} />);
const sent = () => { const [url, init] = vi.mocked(apiJson).mock.calls[0]; return [url, init!.method, JSON.parse(String(init!.body))]; };

beforeEach(() => { vi.clearAllMocks(); vi.mocked(apiJson).mockResolvedValue({}); });
afterEach(cleanup);

describe('deciding on the dashboard', () => {
  it('approves through the module that owns the record, once', async () => {
    show();
    const yes = screen.getByRole('button', { name: 'Approve' });
    fireEvent.click(yes); fireEvent.click(yes);
    await waitFor(() => expect(done).toHaveBeenCalledWith('Approved'));
    expect(apiJson).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual(['/api/org/leave', 'POST', { operationId: expect.any(String), action: 'approve', id: 'L1' }]);
  });
  it('asks for a reason before it returns or rejects', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(apiJson).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Write the reason');
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: ' No cover ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith('Returned'));
    expect(sent()[2]).toMatchObject({ action: 'return', reason: 'No cover' });
  });
  it('uses the words and the method of the module', async () => {
    show({ decide: { url: '/api/x', method: 'PATCH', reasonKey: 'comments', approve: { id: 'L1', status: 'Approved' } } });
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Return' })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Fine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent()).toEqual(['/api/x', 'PATCH', { operationId: expect.any(String), id: 'L1', status: 'Approved', comments: 'Fine' }]);
  });
  it('keeps the window open and says why when the server refuses', async () => {
    vi.mocked(apiJson).mockRejectedValue(new Error('Somebody else decided this already.'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Somebody else decided this already.'));
    expect(done).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });
  it('opens the whole record, and speaks Arabic', () => {
    show({}, true);
    fireEvent.click(screen.getByRole('button', { name: 'افتح السجل' }));
    expect(open).toHaveBeenCalledWith('/hr/leave?open=L1');
    expect(screen.getByRole('button', { name: 'اعتماد' })).toBeInTheDocument();
  });
});
