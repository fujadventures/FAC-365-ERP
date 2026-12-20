'use client';

import { useEffect, useRef } from 'react';
import ProtoView from './ProtoView';

/**
 * Generic exact-design page: renders an approved design inside a shadow root and
 * wipes the design's sample figures so the page does not show fake data.
 * The design's own drawer opens when a table row is clicked.
 */
export default function ProtoPage({ css, html, label }: { css: string; html: string; label?: string }) {
  const wrap = useRef<HTMLDivElement>(null);

  // The app's #main sits below the sidebar (z-index 1 vs 2). A design modal is
  // centred and overlaps the sidebar edge, so lift #main while this page shows.
  useEffect(() => {
    const main = wrap.current?.closest('#main') as HTMLElement | null;
    if (!main) return;
    const prev = main.style.zIndex;
    main.style.zIndex = '3';
    return () => { main.style.zIndex = prev; };
  }, []);

  useEffect(() => {
    const replaceSample = (text: string) => {
      let out = text;
      out = out.replace(/\b\d{1,3}%/g, '—');
      out = out.replace(/\b(\d+)\s?(d|days|h|hours)\b/g, '$1\u200B $2');
      out = out.replace(/\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/gi, '—');
      out = out.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '—');
      out = out.replace(/\bAED\s?[\d.,]+[KkMm]?\b/g, (m: string, offset: number) => {
        const before = out.slice(Math.max(0, offset - 25), offset).toLowerCase();
        return /(target|limit|up to|over|above|below|within|last|next|at|and|every|per|for)\s*$/.test(before) ? m : '—';
      });
      out = out.replace(/\b[A-Z]{2,5}-\d{3,}(?:-\d+)?\b/g, '—');
      return out;
    };
    const walk = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as Element).tagName.toLowerCase();
        if (tag === 'style' || tag === 'script') return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const v = node.nodeValue || '';
        const nv = replaceSample(v);
        if (nv !== v) node.nodeValue = nv;
        return;
      }
      node.childNodes.forEach(walk);
    };

    const attempt = () => {
      const host = wrap.current?.querySelector('.f360-proto-host') as HTMLElement | null;
      const root = host?.shadowRoot;
      if (!root || !root.querySelector('main')) return false;

      walk(root);

      // the design's stage strip is built by JS from data-flow; build it here
      root.querySelectorAll('ol.wfs[data-flow]').forEach(ol => {
        if (ol.children.length) return;
        let flow: string[] = [];
        try { flow = JSON.parse(ol.getAttribute('data-flow') || '[]'); } catch { /* ignore */ }
        ol.innerHTML = flow.map((name, i) =>
          `<li class="${i === 0 ? 'cur' : ''}"><i>${i + 1}</i>${String(name).replace(/</g, '&lt;')}</li>`
        ).join('');
      });

      // the design's "New" button opens its form overlay (JS is stripped)
      const formOv = [...root.querySelectorAll('.ov')].find(o => o.querySelector('.mdl')) as HTMLElement | undefined;
      const newBtn = root.querySelector('.tb .btn-primary') as HTMLElement | null;
      if (newBtn && formOv) {
        newBtn.onclick = (e) => { e.preventDefault(); formOv.removeAttribute('hidden'); };
      }
      if (formOv) {
        formOv.querySelectorAll('[data-close]').forEach(b => { (b as HTMLElement).onclick = () => formOv.setAttribute('hidden', ''); });
      }

      // the design's drawer: find it and the element that hides it
      const drawer = root.querySelector('aside.drw') as HTMLElement | null;
      let backdrop: HTMLElement | null = null;
      if (drawer) {
        let p: HTMLElement | null = drawer;
        while (p && !p.hasAttribute('hidden')) p = p.parentElement;
        backdrop = p || drawer.parentElement;
      }
      const rows = [...root.querySelectorAll('tbody tr')];
      rows.forEach(tr => {
        (tr as HTMLElement).style.cursor = 'pointer';
        (tr as HTMLElement).onclick = () => { if (backdrop) backdrop.removeAttribute('hidden'); };
      });
      if (backdrop) {
        backdrop.onclick = (e) => { if (e.target === backdrop) backdrop!.setAttribute('hidden', ''); };
      }
      const closeBtn = root.querySelector('.drw .x, .drw [aria-label*="lose"], .drw [data-close]') as HTMLElement | null;
      if (closeBtn) closeBtn.onclick = () => { if (backdrop) backdrop.setAttribute('hidden', ''); };

      const foot = root.querySelector('.foot');
      if (foot) foot.textContent = 'FAC 360 Enterprise ERP · Assets';

      return true;
    };

    let tries = 0;
    const timer = setInterval(() => {
      if (attempt() || ++tries > 40) clearInterval(timer);
    }, 50);
    attempt();
    return () => clearInterval(timer);
  }, [css, html]);

  return (
    <div ref={wrap}>
      <ProtoView css={css} html={html} label={label} />
    </div>
  );
}
