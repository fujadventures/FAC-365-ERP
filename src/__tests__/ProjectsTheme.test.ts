import { describe, expect, it } from 'vitest';
import { applyProjectsTheme, PROJECTS_FONT_FACES } from '@/components/proto-v2/projectsTheme';

describe('Projects design theme', () => {
  it('swaps the shared colours for the 06-Projects design colours', () => {
    const out = applyProjectsTheme(':root{--ocean:#005172;--sun:#a85622}.x{box-shadow:0 0 0 3px rgba(0,81,114,.15)}');
    expect(out).toBe(':root{--ocean:#004D72;--sun:#A75623}.x{box-shadow:0 0 0 3px rgba(0,77,114,.15)}');
  });
  it('switches text to FuturaCyrillic but leaves @font-face rules alone', () => {
    const out = applyProjectsTheme('@font-face{font-family:"Almarai";src:url(a)}body{font-family:"Almarai",sans-serif}');
    expect(out).toBe('@font-face{font-family:"Almarai";src:url(a)}body{font-family:"FuturaCyrillic","Almarai",sans-serif}');
    expect(PROJECTS_FONT_FACES).toContain('/fonts/projects/FuturaCyrillicBook.ttf');
  });
});
