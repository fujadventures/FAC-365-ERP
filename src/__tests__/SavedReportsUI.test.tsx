import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const erp = vi.hoisted(() => ({ lang: 'en', currentUser: { username: 'sam', name: 'Sam Head', role: 'Manager', dept: 'IT' }, requests: [], setActiveModule: () => {} }));
const pdf = vi.hoisted(() => vi.fn(async (_: { title: string; notes: string[] }) => {}));
vi.mock('@/context/ERPContext', () => ({ useERP: () => erp }));
vi.mock('@/lib/pdf-export', () => ({ exportToPdf: pdf }));
import DeptDashboard from '@/components/ui/DeptDashboard';

const L = (en: string, ar = en) => ({ en, ar });
const page = { dept: 'it', today: '2027-01-04', fiscalYear: 2027, title: L('Information Technology', 'تقنية المعلومات'), subtitle: L('s'), kpis: [], alert: null, decisions: [], panels: [], deadlines: [], note: null, budget: null, period: { key: '2027-01', grain: 'month', name: L('Jan 2027'), running: true, choices: [] } };
const kept = { ...page, today: '2027-01-01', period: { key: '2026-12', grain: 'month', name: L('Dec 2026', 'ديسمبر 2026'), running: false, choices: [] } };
let saved: object[] | undefined;
const show = () => render(<DeptDashboard dept="it" actions={[]} requestDepts={['it']} approvalsGo="approvals-inbox" />);
beforeEach(() => {
  erp.lang = 'en'; pdf.mockClear(); saved = [{ key: '2026-12', name: L('Dec 2026', 'ديسمبر 2026'), madeOn: '2027-01-01' }];
  globalThis.fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('?saved=') ? kept : { ...page, saved }), { status: 200 })) as unknown as typeof fetch;
});
afterEach(cleanup);

describe('Saved monthly reports on a department dashboard', () => {
  it('prints the figures that were kept, not the ones of today', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'PDF: Dec 2026' }));
    await waitFor(() => expect(pdf).toHaveBeenCalledOnce());
    expect(screen.getByText('Made on 1 Jan 2027')).toBeInTheDocument();
    expect(pdf.mock.calls[0][0].title).toBe('Information Technology · Monthly report · Dec 2026');
    expect(pdf.mock.calls[0][0].notes.join(' ')).toContain('the position on 2027-01-01');
  });
  it('says when the first one comes, and shows nothing to people who may not read them', async () => {
    saved = [];
    show();
    expect(await screen.findByText('The first report is made on 1 Feb 2027.')).toBeInTheDocument();
    cleanup(); saved = undefined; show();
    await screen.findByRole('heading', { level: 1, name: 'Information Technology' });
    expect(screen.queryByText('Saved monthly reports')).toBeNull();
  });
  it('speaks Arabic', async () => {
    erp.lang = 'ar'; show();
    expect(await screen.findByText('أُعدّ في 1 يناير 2027')).toBeInTheDocument();
  });
});
