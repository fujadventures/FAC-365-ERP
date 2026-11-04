import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ITDataTable } from '@/components/modules/it/shared';

afterEach(cleanup);
describe('Shared IT register presentation', () => {
  it('retains column alignment, custom classes and accessible column headers', () => {
    const { container } = render(<ITDataTable className="finance-register" columns={[{ key: 'amount', label: 'Amount', align: 'right' }]} rows={[{ id: '1', amount: 1250 }]}/>);
    expect(container.querySelector('.finance-register')?.getAttribute('data-sticky-header')).toBe('true');
    expect(screen.getByRole('columnheader').getAttribute('scope')).toBe('col');
    expect(screen.getByRole('cell').style.textAlign).toBe('right');
  });
  it('preserves existing rendered actions without changing record data', () => {
    const open = vi.fn();
    const rows = [{ id: 'T-1', title: 'Support request' }];
    render(<ITDataTable columns={[{ key: 'title', label: 'Work', render: (_, row) => <button onClick={() => open(row.id)}>View record</button> }]} rows={rows}/>);
    fireEvent.click(screen.getByRole('button', { name: 'View record' }));
    expect(open).toHaveBeenCalledWith('T-1');
    expect(rows).toEqual([{ id: 'T-1', title: 'Support request' }]);
  });
  it('keeps the existing empty state', () => {
    render(<ITDataTable columns={[{ key: 'id', label: 'Reference' }]} rows={[]}/>);
    expect(screen.getByText('No records found.')).toBeTruthy();
  });
});
