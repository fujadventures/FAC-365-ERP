import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import PageActionBar from '@/components/ui/PageActionBar';

describe('page header look', () => {
  afterEach(cleanup);

  it('title text appears once', () => {
    render(<PageActionBar title="Leave" count={9} />);
    expect(screen.getAllByText('Leave (9)')).toHaveLength(1);
  });

  it('title has a decorative icon', () => {
    const { container } = render(<PageActionBar title="Leave" />);
    const icon = container.querySelector('.page-action-icon');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.page-action-text')?.textContent).toBe('Leave');
  });
});

describe('compact register bar', () => {
  afterEach(cleanup);
  it('keeps the title and the control group in one bar', () => {
    const { container } = render(<PageActionBar title="Assets" compact />);
    const bar = container.querySelector('.page-action-bar.fac-register-action-bar');
    expect(bar?.querySelector('.page-action-title')).not.toBeNull();
    expect(bar?.querySelector('.page-action-group')).not.toBeNull();
  });
});
