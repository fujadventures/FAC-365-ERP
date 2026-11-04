import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ResizableTable from '@/components/ui/ResizableTable';
afterEach(cleanup);
describe('Spreadsheet column sizing', () => {
  const columns = [{ id: 'subject', label: 'Subject', width: 360, minWidth: 160 }, { id: 'date', label: 'Date', width: 120 }];
  it('uses explicit column widths and supports keyboard resizing and reset', () => {
    render(<ResizableTable columns={columns}><tbody><tr><td>A ticket</td><td>2026-10-26</td></tr></tbody></ResizableTable>);
    const handle = screen.getByRole('separator', { name: 'Resize Subject column' });
    expect(screen.getByRole('table').style.width).toBe('480px');
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(handle.getAttribute('aria-valuenow')).toBe('370');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(handle.getAttribute('aria-valuenow')).toBe('330');
    fireEvent.doubleClick(handle);
    expect(handle.getAttribute('aria-valuenow')).toBe('360');
  });
  it('enforces minimum widths and leaves record actions working', () => {
    const open = vi.fn();
    render(<ResizableTable columns={columns}><tbody><tr><td><button onClick={open}>Open ticket</button></td><td>2026-10-26</td></tr></tbody></ResizableTable>);
    const handle = screen.getByRole('separator', { name: 'Resize Subject column' });
    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(handle.getAttribute('aria-valuenow')).toBe('160');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(handle.getAttribute('aria-valuenow')).toBe('360');
    fireEvent.click(screen.getByRole('button', { name: 'Open ticket' }));
    expect(open).toHaveBeenCalledOnce();
  });
});
