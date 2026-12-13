import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig } from '@/components/proto-v2/types';

interface Row { id: string; title: string; amount: number; status: string }

const rows: Row[] = [
  { id: 'REQ-1', title: 'Helmets', amount: 18400, status: 'Open' },
  { id: 'REQ-2', title: 'Berth fee', amount: 42000, status: 'Done' },
];

const config: PageConfig<Row> = {
  title: 'Requests',
  purpose: 'Test page',
  crumb: 'Requests',
  icon: 'inbox',
  idOf: row => row.id,
  statusOf: row => row.status,
  statusTone: { Open: 'at', Done: 'ok' },
  columns: [
    { key: 'id', label: 'Ref', kind: 'ref' },
    { key: 'title', label: 'Request' },
    { key: 'amount', label: 'Amount', kind: 'money', value: row => 'AED ' + row.amount.toLocaleString('en-US') },
    { key: 'status', label: 'Status', kind: 'status' },
  ],
  kpis: list => [
    { label: 'Open', value: String(list.filter(r => r.status === 'Open').length), note: 'Not closed', tone: 'at', icon: 'inbox' },
    { label: 'Total', value: String(list.length), note: 'Records', tone: 'ok', icon: 'check' },
  ],
  tabs: [{ label: 'Open', match: row => row.status === 'Open' }],
  actions: [{ label: 'Approve', tone: 'primary', run: () => undefined }],
  history: () => [{ title: 'Submitted', meta: 'Halima · 1 Dec 2026' }],
};

describe('PageV2', () => {
  it('renders the prototype header, KPI tiles, rows and the money format', () => {
    render(<PageV2 config={config} rows={rows} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Requests' })).toBeTruthy();
    expect(screen.getByText('Not closed')).toBeTruthy();
    expect(screen.getByText('AED 18,400')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(3); // header + 2 records
  });

  it('filters by a tab and by the search box', () => {
    render(<PageV2 config={config} rows={rows} />);
    fireEvent.click(screen.getByRole('tab', { name: /Open/ }));
    expect(screen.queryByText('Berth fee')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /All/ }));
    fireEvent.change(screen.getByLabelText('Search Requests'), { target: { value: 'helmets' } });
    expect(screen.getByText('Helmets')).toBeTruthy();
    expect(screen.queryByText('Berth fee')).toBeNull();
  });

  it('opens the drawer with the record details and its history', () => {
    render(<PageV2 config={config} rows={rows} />);
    fireEvent.click(screen.getByText('Helmets'));
    const drawer = screen.getByRole('dialog');
    expect(drawer.textContent).toContain('REQ-1');
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(drawer.textContent).toContain('Halima · 1 Dec 2026');
  });

  it('calls a row action once with the row it was opened on', () => {
    const run = vi.fn();
    render(<PageV2 config={{ ...config, actions: [{ label: 'Approve', tone: 'primary', run }] }} rows={rows} />);
    fireEvent.click(screen.getByText('Berth fee'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toMatchObject({ id: 'REQ-2' });
  });
});
