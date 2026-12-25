import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProtoV2 from '@/components/proto-v2/ProtoV2';

describe('ProtoV2', () => {
  it('renders children inside a shadow root that carries the prototype CSS', () => {
    const { container } = render(
      <ProtoV2 label="test page">
        <section className="head">
          <h1>Budget</h1>
        </section>
      </ProtoV2>,
    );

    const host = container.querySelector('.f360-proto-host') as HTMLElement;
    expect(host).toBeTruthy();
    expect(host.shadowRoot).toBeTruthy();

    const root = host.shadowRoot as ShadowRoot;
    expect(root.querySelector('style')?.textContent).toContain('--ocean:#005172');
    expect(root.querySelector('main .head h1')?.textContent).toBe('Budget');

    // The light DOM must not carry the page markup; only the host is rendered.
    expect(screen.queryByText('Budget')).toBeNull();
  });

  describe('beside the sidebar', () => {
    afterEach(() => { document.documentElement.dir = ''; vi.restoreAllMocks(); });
    const sides = (host: HTMLElement) => ['--f360-left', '--f360-right'].map(name => host.style.getPropertyValue(name));

    it('keeps the form window clear of the sidebar, on the left in English and on the right in Arabic', async () => {
      vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1440);
      const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 346, right: 1440, top: 100 } as DOMRect);
      const { container } = render(<ProtoV2 label="test page"><p>Text</p></ProtoV2>);
      const host = container.querySelector('.f360-proto-host') as HTMLElement;
      await vi.waitFor(() => expect(sides(host)).toEqual(['346px', '0px']));

      box.mockReturnValue({ left: 0, right: 1094, top: 100 } as DOMRect);
      document.documentElement.dir = 'rtl';
      await vi.waitFor(() => expect(sides(host)).toEqual(['0px', '346px']));
    });

    it('carries the reading-direction rule for English text on an Arabic page', () => {
      const { container } = render(<ProtoV2 label="test page"><p>Text</p></ProtoV2>);
      expect(container.querySelector('.f360-proto-host')!.shadowRoot!.querySelector('style')!.textContent).toContain('[data-fac-bidi]{unicode-bidi:plaintext}');
    });
  });
});
