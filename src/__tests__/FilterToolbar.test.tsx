import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FilterToolbar from '@/components/modules/letters/FilterToolbar';
import { EMPTY_FILTERS, type LetterFilters } from '@/lib/letter-filters';

const base: LetterFilters = { ...EMPTY_FILTERS };

function setup(overrides: Partial<Omit<React.ComponentProps<typeof FilterToolbar>, 'filters'>> = {}, filters: LetterFilters = base) {
  const onChange = vi.fn();
  render(
    <FilterToolbar
      filters={filters}
      onChange={onChange}
      departments={['HR', 'Finance']}
      employees={['Sara Khan', 'Omar Zain']}
      resultCount={3}
      totalCount={10}
      {...overrides}
    />,
  );
  return { onChange };
}

describe('FilterToolbar', () => {
  it('renders the search box and primary controls', () => {
    setup();
    expect(screen.getByLabelText('Search letters')).toBeInTheDocument();
    expect(screen.getByLabelText('Date range')).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toBeInTheDocument();
  });

  it('shows the result/total summary', () => {
    setup();
    expect(screen.getByText(/Showing/)).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('reports search text changes upward', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText('Search letters'), { target: { value: 'budget' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ q: 'budget' }));
  });

  it('shows a clear-search button only when there is text, and clears it', () => {
    const { onChange } = setup({}, { ...base, q: 'abc' });
    const clear = screen.getByLabelText('Clear search');
    fireEvent.click(clear);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ q: '' }));
  });

  it('does not show the clear-search button when the search box is empty', () => {
    setup();
    expect(screen.queryByLabelText('Clear search')).not.toBeInTheDocument();
  });

  it('hides the direction control by default and shows it when asked', () => {
    const { unmount } = render(
      <FilterToolbar filters={base} onChange={vi.fn()} departments={[]} employees={[]} resultCount={0} totalCount={0} />,
    );
    expect(screen.queryByLabelText('Letter type')).not.toBeInTheDocument();
    unmount();

    render(
      <FilterToolbar filters={base} onChange={vi.fn()} departments={[]} employees={[]} showDirection resultCount={0} totalCount={0} />,
    );
    expect(screen.getByLabelText('Letter type')).toBeInTheDocument();
  });

  it('reports direction changes', () => {
    const { onChange } = setup({ showDirection: true });
    fireEvent.change(screen.getByLabelText('Letter type'), { target: { value: 'Incoming' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ direction: 'Incoming' }));
  });

  it('reports date preset changes', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText('Date range'), { target: { value: 'today' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ datePreset: 'today' }));
  });

  it('reports status changes', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Approved' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ status: 'Approved' }));
  });

  it('expands to reveal secondary filters', () => {
    setup();
    expect(screen.queryByLabelText('Department')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    expect(screen.getByLabelText('Department')).toBeInTheDocument();
    expect(screen.getByLabelText('Assigned employee')).toBeInTheDocument();
    expect(screen.getByLabelText('Priority')).toBeInTheDocument();
    expect(screen.getByLabelText('Confidentiality')).toBeInTheDocument();
  });

  it('reports department, assignee, priority and confidentiality changes', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'HR' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ dept: 'HR' }));
    fireEvent.change(screen.getByLabelText('Assigned employee'), { target: { value: 'Omar Zain' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ assignTo: 'Omar Zain' }));
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'Urgent' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ priority: 'Urgent' }));
    fireEvent.change(screen.getByLabelText('Confidentiality'), { target: { value: 'yes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ confidential: 'yes' }));
  });

  it('shows custom From/To date inputs only for the custom preset', () => {
    setup({}, { ...base, datePreset: 'custom' });
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    expect(screen.getByLabelText('Date from')).toBeInTheDocument();
    expect(screen.getByLabelText('Date to')).toBeInTheDocument();
  });

  it('reports custom date boundary changes', () => {
    const { onChange } = setup({}, { ...base, datePreset: 'custom' });
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    fireEvent.change(screen.getByLabelText('Date from'), { target: { value: '2026-01-01' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ dateFrom: '2026-01-01' }));
  });

  it('shows the Reset button only when a filter is active, and resets facets', () => {
    const { onChange } = setup({}, { ...base, status: 'Draft' });
    const reset = screen.getByRole('button', { name: /Reset/i });
    fireEvent.click(reset);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ status: '', q: '', priority: '' }));
  });

  it('hides the Reset button when no filter is active', () => {
    setup();
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();
  });

  it('counts active facets in the More filters badge', () => {
    setup({}, { ...base, status: 'Draft', priority: 'High', dept: 'HR' });
    expect(screen.getByRole('button', { name: /More filters \(3\)/i })).toBeInTheDocument();
  });

  it('renders the extended filters when expanded', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    expect(screen.getByLabelText('Letter type field')).toBeInTheDocument();
    expect(screen.getByLabelText('Attachments')).toBeInTheDocument();
    expect(screen.getByLabelText('Signature')).toBeInTheDocument();
    expect(screen.getByLabelText('Due date')).toBeInTheDocument();
    expect(screen.getByLabelText('Overdue')).toBeInTheDocument();
    expect(screen.getByLabelText('Archive state')).toBeInTheDocument();
  });

  it('reports extended facet changes', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    fireEvent.change(screen.getByLabelText('Letter type field'), { target: { value: 'External' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ letterType: 'External' }));
    fireEvent.change(screen.getByLabelText('Attachments'), { target: { value: 'yes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hasAttachment: 'yes' }));
    fireEvent.change(screen.getByLabelText('Signature'), { target: { value: 'yes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ signed: 'yes' }));
    fireEvent.change(screen.getByLabelText('Overdue'), { target: { value: 'yes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ overdue: 'yes' }));
    fireEvent.change(screen.getByLabelText('Archive state'), { target: { value: 'yes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ archived: 'yes' }));
  });

  it('shows the author filter only when authors are supplied', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    expect(screen.queryByLabelText('Created by')).not.toBeInTheDocument();
  });

  it('reports author changes when authors are supplied', () => {
    const { onChange } = setup({ authors: [{ value: 'admin', label: 'Ahmed Ali' }] });
    fireEvent.click(screen.getByRole('button', { name: /More filters/i }));
    fireEvent.change(screen.getByLabelText('Created by'), { target: { value: 'admin' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ createdBy: 'admin' }));
  });

  it('counts the extended facets in the badge', () => {
    setup({}, { ...base, letterType: 'External', hasAttachment: 'yes', overdue: 'yes' });
    expect(screen.getByRole('button', { name: /More filters \(3\)/i })).toBeInTheDocument();
  });

  it('renders caller-provided right-slot controls', () => {
    setup({ rightSlot: <button>Export Excel</button> });
    expect(screen.getByRole('button', { name: 'Export Excel' })).toBeInTheDocument();
  });
});
