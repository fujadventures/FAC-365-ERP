import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig } from '@/components/proto-v2/types';

/* A dashboard link opens one record (?open=) or the empty form (?add=1) on any page made with the template. */
vi.mock('@/context/ERPContext', () => ({ useERP: () => ({ currentUser: { username: 'u', name: 'U', role: 'Manager', dept: 'IT' }, lang: 'en', erpSettings: {}, addNotification: () => {} }) }));
type R = { id: string; title: string };
const kpi = (n: number) => ({ label: 'K' + n, value: '1', note: '', tone: 'ok' as const, icon: 'check' as const });
const config = (more: Partial<PageConfig<R>> = {}): PageConfig<R> => ({
  title: 'Things', purpose: 'p', crumb: 'Things', idOf: r => r.id, detailRef: r => r.id, detailTitle: r => 'Record ' + r.title, statusOf: () => 'Open', statusTone: {}, dateOf: () => '2031-01-01',
  columns: [{ key: 'title', label: 'Title' }], kpis: () => [1, 2, 3, 4, 5, 6].map(kpi), tabs: [], filters: [],
  ...more,
} as PageConfig<R>);
const rows = [{ id: 'done:Work:7', title: 'past' }, { id: 'Work:7', title: 'seven' }, { id: '8', title: 'eight' }];
const at = (query: string, more: Partial<PageConfig<R>> = {}) => { window.history.replaceState(null, '', '/things' + query); return render(<PageV2 config={config(more)} rows={rows} />); };
const form = { title: 'New thing', submit: 'Save thing', sections: [{ legend: 'Thing', fields: [{ name: 'a', label: 'Name' }] }], onSubmit: async () => ({}) };
afterEach(cleanup);

describe('links into a page', () => {
  it('opens the record by its own id', async () => {
    at('?open=8');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Record eight' })).toBeInTheDocument());
    expect(window.location.search).toBe('');
  });
  it('finds a record that an approvals page lists by kind and id', async () => {
    at('?open=7');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Record seven' })).toBeInTheDocument());
  });
  it('waits for rows that arrive after the page', async () => {
    const page = at('?open=late');
    page.rerender(<PageV2 config={config()} rows={[]} />);
    page.rerender(<PageV2 config={config()} rows={[...rows, { id: 'late', title: 'late one' }]} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Record late one' })).toBeInTheDocument());
    expect(window.location.search).toBe('');
  });
  it('opens the empty form once', async () => {
    at('?add=1&year=2031', { form, createLabel: 'New thing', onCreate: () => undefined } as Partial<PageConfig<R>>);
    await waitFor(() => expect(screen.getByRole('button', { name: /Save thing/ })).toBeInTheDocument());
    expect(window.location.search).toBe('?year=2031');
  });
  it('opens no form for a person who may not add', async () => {
    at('?add=1', { form } as Partial<PageConfig<R>>);
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByRole('button', { name: /Save thing/ })).toBeNull();
  });
});
