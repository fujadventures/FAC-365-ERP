'use client';

import { useEffect, useRef } from 'react';

/**
 * Renders a prototype page's original markup inside a shadow root, so the
 * design is reproduced exactly and cannot leak into (or be broken by) the
 * app's own stylesheets.
 */
export default function ProtoView({ css, html, label, onRoot }: {
  css: string;
  html: string;
  label?: string;
  /** Runs after the markup is in place (and again when it changes), so a
   *  dashboard can put live figures into the design's own elements. */
  onRoot?: (root: ShadowRoot) => void | (() => void);
}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    /* The design writes both family names (FAC in some rules, FuturaCyrillic
       in others) and ships its own @font-face with relative URLs. The app
       serves the same font files from /fonts under both names, so every
       computed font-family matches the design and the glyphs still load. */
    const fonts =
      '@font-face{font-family:FAC;font-weight:400;src:url(/fonts/FuturaCyrillicBook.ttf)}' +
      '@font-face{font-family:FAC;font-weight:500;src:url(/fonts/FuturaCyrillicMedium.ttf)}' +
      '@font-face{font-family:FAC;font-weight:600;src:url(/fonts/FuturaCyrillicDemi.ttf)}' +
      '@font-face{font-family:FAC;font-weight:700;src:url(/fonts/FuturaCyrillicBold.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:400;src:url(/fonts/FuturaCyrillicBook.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:500;src:url(/fonts/FuturaCyrillicMedium.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:600;src:url(/fonts/FuturaCyrillicDemi.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:700;src:url(/fonts/FuturaCyrillicBold.ttf)}';
    root.innerHTML =
      '<style>' +
      fonts +
      ':host{display:block;background:#fff;color:#252525;font-family:"FuturaCyrillic","Segoe UI",system-ui,sans-serif;font-size:14px;line-height:normal;-webkit-font-smoothing:antialiased}' +
      ':host *{box-sizing:border-box}' +
      css +
      '</style>' +
      '<div class="app"><main>' + html + '</main></div>';
  }, [css, html]);

  useEffect(() => {
    const root = host.current?.shadowRoot;
    if (!root || !onRoot) return;
    const cleanup = onRoot(root);
    return typeof cleanup === 'function' ? cleanup : undefined;
  }, [css, html, onRoot]);

  return <div ref={host} className="f360-proto-host" role="region" aria-label={label} />;
}
