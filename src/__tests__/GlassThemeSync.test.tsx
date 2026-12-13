import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { GlassThemeSync } from '@/components/layout/GlassThemeSync';
import { createMockERPContext } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

afterEach(() => { cleanup(); delete document.documentElement.dataset.lgTheme; });

describe('GlassThemeSync', () => {
  it('sets light by default', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ darkMode: false }));
    render(<GlassThemeSync />);
    expect(document.documentElement.dataset.lgTheme).toBe('light');
  });

  it('follows dark mode after load', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ darkMode: false }));
    const { rerender } = render(<GlassThemeSync />);
    (useERP as any).mockReturnValue(createMockERPContext({ darkMode: true }));
    rerender(<GlassThemeSync />);
    expect(document.documentElement.dataset.lgTheme).toBe('dark');
  });
});
