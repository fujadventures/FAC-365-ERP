'use client';

import { useEffect, useRef } from 'react';
import { rhythmCss } from './rhythm';
import { interactionCss } from './interaction';
import { refButtonsCss } from './refButtons';
import { compactCss } from './compact';

/**
 * Renders a prototype page's original markup inside a shadow root, so the
 * design is reproduced exactly and cannot leak into (or be broken by) the
 * app's own stylesheets.
 */
export default function ProtoView({ css, html, label }: { css: string; html: string; label?: string }) {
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
      /* Latin faces first: the Almarai faces below have an Arabic-only
         unicode-range and, declared later, win for Arabic letters. */
      '@font-face{font-family:FuturaCyrillic;font-weight:400;src:url(/fonts/FuturaCyrillicBook.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:500;src:url(/fonts/FuturaCyrillicMedium.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:600;src:url(/fonts/FuturaCyrillicDemi.ttf)}' +
      '@font-face{font-family:FuturaCyrillic;font-weight:700;src:url(/fonts/FuturaCyrillicBold.ttf)}' +
      '@font-face{font-family:FAC;font-style:normal;font-weight:400;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-400-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FAC;font-style:normal;font-weight:400;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-400-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FAC;font-style:normal;font-weight:500;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-400-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FAC;font-style:normal;font-weight:500;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-400-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FAC;font-style:normal;font-weight:600;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-700-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FAC;font-style:normal;font-weight:600;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-700-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FAC;font-style:normal;font-weight:700;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-700-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FAC;font-style:normal;font-weight:700;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-700-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:400;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-400-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:400;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-400-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:500;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-400-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:500;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-400-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:600;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-700-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:600;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-700-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}' +
      '@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:700;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-arabic-700-normal.woff2);unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:FuturaCyrillic;font-style:normal;font-weight:700;font-display:swap;ascent-override:98.2%;descent-override:30%;line-gap-override:0%;src:url(/fonts/almarai-latin-700-normal.woff2);unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}';
    root.innerHTML =
      '<style>' +
      fonts +
      ':host{display:block;background:transparent;color:#27251F;font-family:"Almarai","Segoe UI",system-ui,sans-serif;font-size:14px;line-height:normal;-webkit-font-smoothing:antialiased}' +
      '.pn{background:rgba(255,255,255,.62)!important;-webkit-backdrop-filter:blur(12px) saturate(140%);backdrop-filter:blur(12px) saturate(140%);border-color:rgba(255,255,255,.72)!important}' +
      ':host *{box-sizing:border-box}' +
      css +
      rhythmCss +
      interactionCss +
      /* Direction C skin (Dec 2026): solid white cards, 20px radius, Mountain Green action hero */
      '.pn,.k6,.kc,.card{background:#fff!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border:1px solid #E6E2D6!important;border-radius:20px!important;box-shadow:0 1px 2px rgba(60,54,37,.05)!important}' +
      '.pn.act,.act.pn{background:#4B471A!important;border-color:#4B471A!important;color:#fff!important}' +
      '.pn.act :is(h3,strong,b,small,p,.ah,.ah *){color:#fff!important}' +
      '.pn.act .btn{background:#fff!important;color:#22201A!important;border-color:#fff!important}' +
      'h1{font-weight:800!important;color:#3C3625!important}' +
      refButtonsCss +
      compactCss +
      '</style>' +
      '<div class="app"><main>' + html + '</main></div>';
    /* no count-up: numbers appear as they are (research §E) */
  }, [css, html]);

  return <div ref={host} className="f360-proto-host" role="region" aria-label={label} />;
}
