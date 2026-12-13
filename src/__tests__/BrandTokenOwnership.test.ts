import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('legacy stylesheets do not redefine brand tokens owned by tokens.css', () => {
  const files = ['src/styles/global-consistency.css', 'src/components/ui/FAC360Buttons.tsx'];
  for (const f of files) {
    it(`${f} declares no --fac-ink / --fac-green / --fac-sand`, () => {
      const src = read(f);
      expect(src).not.toMatch(/--fac-ink\s*:/);
      expect(src).not.toMatch(/--fac-green\s*:/);
      expect(src).not.toMatch(/--fac-sand\s*:/);
    });
  }
});

describe('dashboard card-like classes avoid the global [class*="card"] chrome', () => {
  it('EnterpriseDashboard module has no class containing "card"', () => {
    const css = read('src/components/ui/EnterpriseDashboard.module.css');
    expect(css).not.toMatch(/\.\w*[cC]ard\w*\s*[{,.:]/);
  });
});
