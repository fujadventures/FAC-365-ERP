import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
    expect(root.querySelector('style')?.textContent).toContain('--ocean:#004D72');
    expect(root.querySelector('main .head h1')?.textContent).toBe('Budget');

    // The light DOM must not carry the page markup; only the host is rendered.
    expect(screen.queryByText('Budget')).toBeNull();
  });
});
