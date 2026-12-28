import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TvScreen from '@/components/ui/TvScreen';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { createMockERPContext, mockSuperAdminUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));
const words = (en: string) => ({ en, ar: `ع ${en}` });
const card = (key: string) => ({ key, label: words(key), value: words('7'), meta: null, color: '#005172' });
const body = { dept: 'it', title: words('IT Unit'), alert: words('1 system is down'), missing: [], pages: [{ cards: [card('First')], panels: [] }, { cards: [card('Second')], panels: [] }] };
const answer = (status: number, data: unknown) => vi.mocked(apiFetch).mockResolvedValue({ ok: status === 200, status, json: async () => data } as Response);
const show = async (lang = 'en') => { vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser, lang }) as never); render(<TvScreen dept="it" />); await act(async () => { await vi.advanceTimersByTimeAsync(10); }); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('the TV page', () => {
  it('turns to the next page after 30 seconds and asks again each minute', async () => {
    answer(200, body);
    await show();
    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 · changes every 30 seconds')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(screen.getByText('Second')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(vi.mocked(apiFetch).mock.calls.length).toBe(2);
  });
  it('keeps the last figures and says how old they are when the server is away', async () => {
    answer(200, body);
    await show();
    vi.mocked(apiFetch).mockRejectedValue(new Error('down'));
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000); });
    expect(screen.getByText('Updated 4 minutes ago')).toHaveClass('old');
    expect(screen.getByText('IT Unit')).toBeInTheDocument();
  });
  it('says why a screen cannot be shown', async () => {
    answer(403, { error: 'This dashboard is restricted to its department.' });
    await show();
    expect(screen.getByText('This dashboard is restricted to its department.')).toBeInTheDocument();
  });
  it('speaks Arabic', async () => {
    answer(200, body);
    await show('ar');
    expect(screen.getByText('ع IT Unit').closest('.tv')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('لا أسماء ولا مبالغ ولا طلبات على هذه الشاشة')).toBeInTheDocument();
  });
});
