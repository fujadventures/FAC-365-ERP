import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

const css = readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8');

function block(start: string): string {
  const i = css.indexOf(start);
  const open = css.indexOf('{', i);
  let depth = 0;
  for (let j = open; j < css.length; j++) {
    if (css[j] === '{') depth++;
    if (css[j] === '}' && --depth === 0) return css.slice(open + 1, j);
  }
  return '';
}
function parse(b: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of b.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const root = parse(block(':root {'));
const dark = parse(block('body.dark {'));

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255]
    .map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('brand tokens', () => {
  it('uses the owner palette', () => {
    expect(root['--fac-primary'].toUpperCase()).toBe('#005172');
    expect(root['--fac-accent'].toUpperCase()).toBe('#A85622'); // Desert Sunset, brand palette confirmed Dec 2026
    expect(root['--fac-green'].toUpperCase()).toBe('#4B471A'); // Mountain Green
    expect(root['--fac-ink'].toUpperCase()).toBe('#3C3625'); // Night Sky
    expect(root['--fac-text-2'].toUpperCase()).toBe('#5A5750');
    expect(root['--fac-canvas'].toUpperCase()).toBe('#DAD7CB'); // Morning Mist
  });
  it('keeps readable status colours', () => {
    expect(root['--fac-success'].toUpperCase()).toBe('#1F6E43');
    expect(root['--fac-danger'].toUpperCase()).toBe('#A32A22');
  });
  it('defines glass and radius tokens in both themes', () => {
    for (const t of [root, dark]) {
      for (const k of ['--fac-glass-bg', '--fac-glass-line', '--fac-glass-shadow']) expect(t[k]).toBeTruthy();
    }
    expect(root['--fac-radius-control']).toBe('10px');
    expect(root['--fac-radius-card']).toBe('14px');
    expect(root['--fac-radius-panel']).toBe('22px');
  });
  it('info follows primary in light', () => {
    expect(root['--fac-info'].toUpperCase()).toBe(root['--fac-primary'].toUpperCase());
  });
  it('text pairs meet 4.5:1 in light', () => {
    for (const k of ['--fac-ink', '--fac-text-2', '--fac-primary', '--fac-accent', '--fac-success', '--fac-warning', '--fac-danger'])
      expect(contrast(root[k], '#FFFFFF'), k).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', root['--fac-primary'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', root['--fac-accent'])).toBeGreaterThanOrEqual(4.5);
  });
  it('text pairs meet 4.5:1 in dark', () => {
    expect(contrast(dark['--fac-ink'], '#252525')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark['--fac-accent'], '#252525')).toBeGreaterThanOrEqual(4.5);
    for (const bg of ['#112329', '#252525']) {
      expect(contrast(dark['--fac-primary'], bg), '--fac-primary on ' + bg).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark['--fac-primary-mid'], bg), '--fac-primary-mid on ' + bg).toBeGreaterThanOrEqual(4.5);
    }
  });
});
