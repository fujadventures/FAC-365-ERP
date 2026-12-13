import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DataTable from '@/components/ui/DataTable';

afterEach(cleanup);

type Row = { id: string; name: string; status: string; amount: number };

const rows: Row[] = [
  { id: '1', name: 'Beta', status: 'Open', amount: 200 },
  { id: '2', name: 'Alpha', status: 'Closed', amount: 100 },
];

describe('Shared DataTable', () => {
  it('sorts by a column and exposes aria-sort', () => {
    render(
      <DataTable
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'amount', label: 'Amount', align: 'right', numeric: true },
        ]}
        rows={rows}
      />,
    );

    const sortButton = screen.getByTitle('Sort by Name');
    fireEvent.click(sortButton);
    expect(screen.getAllByRole('row')[1].textContent).toContain('Alpha');
    expect(screen.getByRole('columnheader', { name: /Name/ }).getAttribute('aria-sort')).toBe('ascending');

    fireEvent.click(sortButton);
    expect(screen.getAllByRole('row')[1].textContent).toContain('Beta');
    expect(screen.getByRole('columnheader', { name: /Name/ }).getAttribute('aria-sort')).toBe('descending');
  });

  it('filters rows from the in-table search box', () => {
    render(<DataTable columns={[{ key: 'name', label: 'Name' }]} rows={rows} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'alp' } });
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Beta')).toBeNull();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
    expect(screen.getByText('No records match “missing”.')).toBeTruthy();
  });

  it('hides and restores columns from the column menu', () => {
    render(
      <DataTable
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'status', label: 'Status' },
          { key: 'amount', label: 'Amount', align: 'right' },
        ]}
        rows={rows}
      />,
    );

    const statusToggle = screen.getByRole('checkbox', { name: 'Status' });
    fireEvent.click(statusToggle);
    expect(screen.queryByRole('columnheader', { name: 'Status' })).toBeNull();

    fireEvent.click(statusToggle);
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeTruthy();
  });

  it('paginates rows and moves between pages', () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ id: String(index + 1), name: `Record ${index + 1}` }));
    render(<DataTable columns={[{ key: 'name', label: 'Name' }]} rows={many} pageSize={10} />);

    expect(screen.getAllByRole('row')).toHaveLength(11);
    expect(screen.getByRole('status').textContent).toContain('Showing 1–10 of 30');

    fireEvent.click(screen.getByLabelText('Next page'));
    expect(screen.getByRole('status').textContent).toContain('Showing 11–20 of 30');
    expect(screen.getByText('Record 11')).toBeTruthy();
  });

  it('selects rows and surfaces bulk actions', () => {
    const bulk = vi.fn((selected: Row[]) => <span>{selected.length} actionable</span>);
    render(<DataTable columns={[{ key: 'name', label: 'Name' }]} rows={rows} selectable bulkActions={bulk} />);

    fireEvent.click(screen.getByLabelText('Select all rows on this page'));
    expect(screen.getByText('2 selected')).toBeTruthy();
    expect(screen.getByText('2 actionable')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Deselect all rows on this page'));
    expect(screen.queryByText('2 selected')).toBeNull();
  });

  it('renders a totals footer and the empty state', () => {
    const { container, rerender } = render(
      <DataTable
        columns={[{ key: 'name', label: 'Name' }, { key: 'amount', label: 'Amount', align: 'right' }]}
        rows={rows}
        totals={{ name: 'Total', amount: '300' }}
      />,
    );
    const footer = container.querySelector('tfoot');
    expect(footer?.textContent).toContain('Total');
    expect(footer?.textContent).toContain('300');

    rerender(<DataTable columns={[{ key: 'name', label: 'Name' }]} rows={[]} emptyMessage="No records found." />);
    expect(screen.getByText('No records found.')).toBeTruthy();
  });

  it('wraps string status cells in a pill and leaves others alone', () => {
    const { container } = render(
      <DataTable
        columns={[{ key: 'status', label: 'Status' }]}
        rows={[{ id: 'a', status: 'Approved' }, { id: 'b', status: 3 }, { id: 'c', status: null }]}
      />,
    );
    const cells = container.querySelectorAll('tbody td');
    expect(cells[0].querySelector('[data-tone="ok"]')).toBeTruthy();
    expect(cells[1].querySelector('[data-tone]')).toBeNull();
    expect(cells[2].querySelector('[data-tone]')).toBeNull();

    const custom = render(
      <DataTable
        columns={[{ key: 'status', label: 'Status', render: (v: unknown) => <b>{String(v)}</b> }]}
        rows={[{ id: 'a', status: 'Approved' }]}
      />,
    );
    expect(custom.container.querySelector('[data-tone]')).toBeNull();
  });
});
