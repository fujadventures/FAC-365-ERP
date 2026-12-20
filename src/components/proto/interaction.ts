/**
 * Interaction layer for the prototype pages (shadow DOM): motion that explains
 * state, never decoration. Respects prefers-reduced-motion.
 */
export const interactionCss =
  /* Research §E: productive motion only (≤150 ms), no entrance choreography,
     no looping pulses, no lift on every button. */
  'button,.btn,a.btn{transition:background-color .1s,border-color .1s,color .1s}' +
  ':focus-visible{outline:2px solid #005172!important;outline-offset:2px}' +
  '@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}';

/** Count the headline numbers up once when the page opens. */
export function animateNumbers(root: ShadowRoot | HTMLElement) {
  if (typeof window === 'undefined') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = Array.from(root.querySelectorAll<HTMLElement>('.pn [style*="font-weight:700"]')).filter(e => {
    const fs = parseFloat(getComputedStyle(e).fontSize);
    return fs >= 20 && e.childElementCount === 0 && /\d/.test(e.textContent || '');
  });
  els.forEach(el => {
    const text = el.textContent || '';
    const m = text.match(/-?\d[\d,]*(\.\d+)?/);
    if (!m) return;
    const raw = m[0];
    const target = parseFloat(raw.replace(/,/g, ''));
    if (!isFinite(target) || target === 0) return;
    const decimals = (raw.split('.')[1] || '').length;
    const pre = text.slice(0, m.index), post = text.slice((m.index || 0) + raw.length);
    const fmt = (v: number) => {
      const s = v.toFixed(decimals);
      return raw.includes(',') ? Number(s).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : s;
    };
    const t0 = performance.now(), dur = 800;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + fmt(target * e) + post;
      if (p < 1) requestAnimationFrame(step); else el.textContent = text;
    };
    requestAnimationFrame(step);
  });
}
