'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { protoV2Css } from './generated/css';
import { rhythmCss } from '../proto/rhythm';
import { interactionCss } from '../proto/interaction';
import { refButtonsCss } from '../proto/refButtons';
import { compactCss } from '../proto/compact';
import { tableCss } from './tableCss';
import { projectsCss } from './projectsCss';
import { applyProjectsTheme, PROJECTS_FONT_FACES, PROJECTS_FONT_STACK } from './projectsTheme';

/*
 * Renders the rebuilt ERP pages inside a shadow root that carries the approved
 * prototype stylesheet (prototype-v2 assets/base.css + assets/v2.css).
 *
 * Why a shadow root: the app's global CSS has rules that reach into every card
 * and every button, so a rebuilt page that uses the prototype's own class names
 * would be restyled by them. Inside the shadow root the prototype sheet is the
 * only style that applies, so the design cannot drift and nothing leaks out.
 * React still owns the markup and the events (createPortal), so the page keeps
 * real data and real actions.
 */
export default function ProtoV2({ children, label, theme }: { children: ReactNode; label: string; theme?: 'projects' }) {
  const host = useRef<HTMLDivElement>(null);
  const [mount, setMount] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });

    /* `:root` never matches inside a shadow root, so the colour and size
       variables would be undefined and every `var(--moss)`-style colour would
       fall back to nothing. `:host` is the root of this tree, and the custom
       properties inherit from it to every page element. */
    const scoped = protoV2Css.replace(/:root(?=[{,\s])/g, ':host');

    const style = document.createElement('style');
    style.textContent =
      ':host{display:block;background:#fff;color:#27251F;' +
      'font-family:"Almarai","Segoe UI",system-ui,sans-serif;' +
      'font-size:14px;line-height:normal;letter-spacing:normal;font-weight:400;-webkit-font-smoothing:antialiased}' +
      /* The app shell insets the page twice: body padding (16px each side), the
         app main's padding (22/24), and 4px on #content. The design file has
         none of that, so the page is widened back to the design's main box
         (346 → 1440 at 1440px). Without this the content is 82px narrower than
         the design and the toolbar wraps to a second row.
         `:host(.f360-proto-host)` is used because a document-level rule wins
         over a bare `:host` rule. The 16px on the left is blank page padding,
         so a transparent background lets the sidebar keep its edge. */
      ':host(.f360-proto-host){margin-left:-38px;margin-right:-4px;background:transparent}' +
      ':host *{box-sizing:border-box}' +
      scoped +
      /* The app's sidebar ends 16px further right than the design's, so the page
         keeps exactly the design's own 22px gutter after it. The list toolbar is
         then 16px short of the design's width; the search field gives up those
         16px so the design's single-row toolbar still fits. */
      '\n.tb .ts{width:174px}' +
      /* The prototype's overlays are fixed to the viewport. The app draws its
         own top bar above this region, so start the overlay below it instead
         of hiding the drawer title behind that bar. `--f360-top` is measured
         from the host element below. */
      '\n.ov{top:var(--f360-top,0px)}' +
      /* Dashboard design language (approved Dec 2026): solid white panels, 20px radius,
         no glass, pill segmented controls, calm alerts. */
      '\n.pn,.k6,.kc,.card{background:#fff!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border:1px solid #E6E2D6!important;border-radius:20px!important;box-shadow:0 1px 2px rgba(60,54,37,.05)!important}' +
      '\n.k6:hover,.kc:hover,.card:hover{box-shadow:0 10px 24px rgba(60,54,37,.08)!important}' +
      '\n.seg{border-radius:999px!important;background:#F1EFE9!important;box-shadow:none!important}.seg .btn{border-radius:999px!important}' +
      '\n.alert{border-radius:16px!important;background:#F8E4E1!important;border-color:#EBC4BE!important}' +
      '\nh1{font-weight:800!important;color:#3C3625!important}' +
      /* The form window must fit in the space under the app's top bar, so it
         keeps its full card (padding, rounded corners) like the design. */
      '\n.ov:not(.dr){left:var(--f360-left,0px)}' +
      '\n.ov:not(.dr) .mdl{max-height:calc(100vh - var(--f360-top,0px) - 40px)}' +
      rhythmCss +
      interactionCss +
      refButtonsCss +
      /* Real period / year selects inside the design's .sel boxes (16 Dec 2026). */
      '\n.sel select{appearance:none;-webkit-appearance:none;border:0;background:transparent;font:inherit;color:inherit;padding:0 4px;min-width:96px;cursor:pointer;outline:none}' +
      '\n.sel select:disabled{cursor:not-allowed;opacity:.6}' +
      '\n.sel>span:focus-within{border-color:#005172;box-shadow:0 0 0 3px rgba(0,81,114,.15)}' +
      compactCss +
      tableCss + projectsCss +
      '\n.hf .upd{flex-basis:100%;font-size:12px;color:#7a776c;text-align:end;margin-top:-2px}';

    /* Projects pages follow the newer 06-Projects design colours and font (owner, 21 Dec 2026). */
    if (theme === 'projects') {
      style.textContent = applyProjectsTheme(style.textContent || '') +
        `\n:host{font-family:${PROJECTS_FONT_STACK}}\nbody,main,.app{font-family:${PROJECTS_FONT_STACK}}`;
      if (!document.getElementById('f360-projects-fonts')) {
        const faces = document.createElement('style');
        faces.id = 'f360-projects-fonts';
        faces.textContent = PROJECTS_FONT_FACES;
        document.head.appendChild(faces);
      }
    }

    // The app already draws the sidebar, so the page body is the <main> only.
    const shell = document.createElement('div');
    shell.className = 'app';
    const main = document.createElement('main');
    shell.appendChild(main);
    root.replaceChildren(style, shell);

    setMount(main);
  }, [theme]);

  // Keep the overlay top aligned with this page region when the window changes.
  useEffect(() => {
    const setTop = () => {
      const el = host.current;
      if (!el) return;
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      el.style.setProperty('--f360-top', `${top > 0 ? top : 0}px`);
      el.style.setProperty('--f360-left', `${Math.max(0, Math.round(el.getBoundingClientRect().left))}px`);
    };
    const id = requestAnimationFrame(setTop);
    window.addEventListener('resize', setTop);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', setTop); };
  }, []);

  return (
    <div
      ref={host}
      className="f360-proto-host"
      style={{ marginLeft: -22, marginRight: -4, background: 'transparent' }}
      role="region"
      aria-label={label}
    >
      {mount ? createPortal(children, mount) : null}
    </div>
  );
}
