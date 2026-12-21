import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig } from '@/components/proto-v2/types';

type Row = { id: string; name: string; status: string };
const rows: Row[] = [
  { id: '1', name: 'Jetty', status: 'Open' },
  { id: '2', name: 'Trail', status: 'Closed' },
];

function config(extra: Partial<PageConfig<Row>> = {}): PageConfig<Row> {
  return {
    title: 'Views test', purpose: 'Test', crumb: 'Test', icon: 'grid',
    columns: [{ key: 'name', label: 'Name' }, { key: 'status', label: 'Status', kind: 'status' }],
    kpis: () => [], idOf: r => r.id, statusOf: r => r.status,
    tabs: [{ label: 'Open', match: r => r.status === 'Open' }],
    views: [{ label: 'Table' }, { label: 'Board', render: list => <div>board-view {list.map(r => r.name).join(',')}</div> }],
    ...extra,
  };
}

describe('PageV2 view switch', () => {
  it('renders a seg2 switch with the configured labels and shows the chosen view', () => {
    const { container } = render(<PageV2 config={config()} rows={rows} />);
    const seg = container.querySelector('.seg2') as HTMLElement;
    expect(seg).toBeTruthy();
    expect([...seg.querySelectorAll('span')].map(s => s.textContent)).toEqual(['Table', 'Board']);
    expect(container.querySelector('table.t')).toBeTruthy();

    fireEvent.click(screen.getByText('Board'));
    expect(screen.getByText(/board-view/)).toBeTruthy();
    expect(container.querySelector('table.t')).toBeNull();
  });

  it('gives the view only the rows left after tabs and search', () => {
    render(<PageV2 config={config({ initialTab: 'Open', initialView: 'Board' })} rows={rows} />);
    expect(screen.getByText('board-view Jetty')).toBeTruthy();
  });

  it('shows no switch when a page has no views', () => {
    const { container } = render(<PageV2 config={config({ views: undefined })} rows={rows} />);
    expect(container.querySelector('.seg2')).toBeNull();
  });
});
