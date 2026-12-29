'use client';
/**
 * Arabic presentation layer for the ERP frame and common interface words.
 * Display-only: swaps whole-string labels (text, aria-label, title, placeholder)
 * when the language is Arabic and restores the originals when it is English.
 * No data, values, routes or handlers are touched, so workflow is unchanged.
 */
import { useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { shellAr, COMMON_AR, officialEn, britishEn } from '@/i18n/shell-ar';
import { DASH_AR, dashPatternAr } from '@/i18n/dashboard-ar';
import { PAGES_AR } from '@/i18n/pages-ar';
import { pageWordAr } from '@/i18n/services-ar';
import { planWordAr } from '@/i18n/it-plan-ar';
import { orgWordAr } from '@/i18n/organization-ar';
import { administrationWordAr } from '@/i18n/administration-ar';
import { sentenceCase } from '@/i18n/sentence-case';
/* Where BV-01 asks for sentence case: headings, buttons, tabs, links, labels and table heads. */
const SC_SCOPE = 'h1, h2, h3, h4, h5, h6, button, [role="button"], [role="tab"], a, th, label, legend, summary, option, [data-metric-label], .kpi-label, .stat-lbl, .section-label, .nav-label, .rail-context-section, [class*="title" i], [class*="label" i], [class*="head" i]';

const ORIG_TEXT = new WeakMap<Text, string>();
let MODE: 'ar' | 'en' = 'en';
/* English mode: only official unit names, and only in the frame and page headings. */
const EN_SCOPE = '#sidebar, header.topbar, .breadcrumbs, nav[aria-label="Breadcrumb"], h1, h2, h3, [role="dialog"] label, option, title';
const ATTRS = ['aria-label', 'title', 'placeholder'] as const;
const FRAME = '#sidebar, header.topbar, .breadcrumbs, nav[aria-label="Breadcrumb"]';
const SKIP = 'input, textarea, [contenteditable="true"], script, style, code, pre, [data-no-translate]';

/* Pages drawn inside a shadow root (ProtoV2 / ProtoView) are translated too:
   these helpers look across the shadow boundary to the host page. */
function closestX(el: Element | null, sel: string): Element | null {
  let cur: Element | null = el;
  while (cur) {
    const hit = cur.closest(sel);
    if (hit) return hit;
    const root = cur.getRootNode();
    cur = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}
const SHADOWS = new Set<ShadowRoot>();
let OBSERVER: MutationObserver | null = null;
const OBS_OPTS: MutationObserverInit = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title', 'placeholder'] };
function adoptShadows(root: Element | ShadowRoot) {
  root.querySelectorAll('*').forEach(e => {
    const sr = (e as Element).shadowRoot;
    if (sr && !SHADOWS.has(sr)) {
      SHADOWS.add(sr);
      OBSERVER?.observe(sr, OBS_OPTS);
      walkRoot(sr);
    }
  });
}
function walkRoot(sr: ShadowRoot) {
  sr.querySelectorAll('[aria-label], [title], [placeholder]').forEach(swapAttrs);
  const tw = document.createTreeWalker(sr, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = tw.nextNode())) swapNode(n as Text);
  adoptShadows(sr);
}

function translate(text: string, el: Element | null): string | null {
  const t = text.trim();
  if (MODE === 'en') {
    if (el && closestX(el, '#app') == null && closestX(el, '[role="dialog"]') == null) return null;
    const official = el && closestX(el, EN_SCOPE) ? officialEn(t) : null;
    const base = official ?? t;
    const uk = britishEn(base) ?? base;
    const inScope = !!el && (el.closest(SC_SCOPE) != null) && !(el.closest('td') && !el.closest('button, a'));
    const sc = inScope ? sentenceCase(uk) : null;
    const out = sc ?? uk;
    return out === t ? null : out;
  }
  if (!t || /[؀-ۿ]/.test(t)) return null;
  const inFrame = !!(el && closestX(el, FRAME));
  const plan = planWordAr(t);
  if (plan) return plan;
  /* First, because a page's own word is more exact than the common one. */
  const known = (word: string) => shellAr(word) || COMMON_AR[word] || DASH_AR[word] || PAGES_AR[word] || null;
  const office = t === 'Open' ? null : administrationWordAr(t, word => orgWordAr(word) ?? pageWordAr(word, known) ?? known(word));
  if (office) return office;
  /* "Open" is a state on a figure card and a verb on a button. */
  const org = t === 'Open' && el?.closest('button, a, [role="button"]') && !el.closest('.k6') ? null : orgWordAr(t, word => pageWordAr(word, known) ?? known(word));
  if (org) return org;
  const page = pageWordAr(t, known);
  if (page) return page;
  const s = shellAr(t);
  if (s) return s;
  if (t === 'Open') return el?.closest('button, a, [role="button"]') && !el.closest('.dk-k, [role="tab"]') ? 'افتح' : 'مفتوح';
  if (COMMON_AR[t]) return COMMON_AR[t];
  if (DASH_AR[t]) return DASH_AR[t];
  if (PAGES_AR[t]) return PAGES_AR[t];
  const em = t.match(/^(.+?)\s*([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]+)$/u);
  if (em) { const inner = translate(em[1], el); if (inner) return `${inner} ${em[2]}`; }
  let m = t.match(/^Showing (\d+)[–-](\d+) of (\d+)$/); if (m) return `عرض ${m[1]}–${m[2]} من ${m[3]}`;
  m = t.match(/^(.+) \((\d+)\)$/); if (m) { const inner = translate(m[1], el); if (inner) return `${inner} (${m[2]})`; }
  const pat = dashPatternAr(t); if (pat) return pat;
  void inFrame;
  /* What Administration sends to other people is shown on their Approvals page. */
  return window.location.pathname === '/approvals-inbox' ? administrationWordAr(t, known, true) : null;
}

function swapNode(n: Text) {
  const el = n.parentElement;
  if (!el || closestX(el, SKIP)) return;
  /* An <option> without a value attribute submits its text: leave it so filters keep working. */
  const opt = el.closest('option'); if (opt && !opt.hasAttribute('value')) return;
  const cur = n.nodeValue || '';
  const out = translate(cur, el);
  if (out == null) { if (MODE === 'ar') markBidi(el, cur); return; }
  if (!ORIG_TEXT.has(n)) ORIG_TEXT.set(n, cur);
  const lead = cur.match(/^\s*/)?.[0] || '', tail = cur.match(/\s*$/)?.[0] || '';
  n.nodeValue = lead + out + tail;
}

/* Text left in Latin script inside an Arabic page: give its line its own direction
   (so "3 items." keeps the full stop at the end) and keep it aligned to the right. */
function markBidi(el: Element, text: string) {
  if (el.hasAttribute('data-fac-bidi') || !/[A-Za-z]/.test(text) || el.closest('#sidebar, svg, select')) return;
  const ta = getComputedStyle(el).textAlign;
  el.setAttribute('data-fac-bidi', ta === 'start' || ta === 'right' || ta === 'left' || ta === '-webkit-auto' ? 'r' : '');
}

function swapAttrs(el: Element) {
  if (closestX(el, 'script, style, [data-no-translate]')) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const out = translate(v, el);
    if (out == null) continue;
    const key = 'data-en-' + a;
    if (!el.hasAttribute(key)) el.setAttribute(key, v);
    el.setAttribute(a, out);
  }
}

function walk(root: Node) {
  if (root.nodeType === 3) { swapNode(root as Text); return; }
  if (root.nodeType !== 1) return;
  const el = root as Element;
  swapAttrs(el);
  el.querySelectorAll('[aria-label], [title], [placeholder]').forEach(swapAttrs);
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = tw.nextNode())) swapNode(n as Text);
  if (el.shadowRoot) adoptShadows(el.parentElement || el);
  adoptShadows(el);
}

function restoreRoot(root: Node) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = tw.nextNode())) {
    const o = ORIG_TEXT.get(n as Text);
    if (o != null) { (n as Text).nodeValue = o; ORIG_TEXT.delete(n as Text); }
  }
}

function restore() {
  SHADOWS.forEach(sr => {
    restoreRoot(sr);
    sr.querySelectorAll('[data-fac-bidi]').forEach(el => el.removeAttribute('data-fac-bidi'));
    for (const a of ATTRS) sr.querySelectorAll('[data-en-' + a + ']').forEach(el => { el.setAttribute(a, el.getAttribute('data-en-' + a) || ''); el.removeAttribute('data-en-' + a); });
  });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = tw.nextNode())) {
    const o = ORIG_TEXT.get(n as Text);
    if (o != null) { (n as Text).nodeValue = o; ORIG_TEXT.delete(n as Text); }
  }
  document.querySelectorAll('[data-fac-bidi]').forEach(el => el.removeAttribute('data-fac-bidi'));
  for (const a of ATTRS) {
    document.querySelectorAll('[data-en-' + a + ']').forEach(el => {
      el.setAttribute(a, el.getAttribute('data-en-' + a) || '');
      el.removeAttribute('data-en-' + a);
    });
  }
}

export default function ArabicShell() {
  const { lang } = useERP() as any;
  useEffect(() => {
    restore();
    SHADOWS.clear();
    MODE = lang === 'ar' ? 'ar' : 'en';
    const root = document.getElementById('app') || document.body;
    walk(root);
    let queued: Node[] = [];
    let raf = 0;
    const mo = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.type === 'characterData') queued.push(m.target);
        else if (m.type === 'attributes') queued.push(m.target);
        else m.addedNodes.forEach(x => queued.push(x));
      }
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0; const q = queued; queued = [];
        mo.disconnect();
        q.forEach(x => { if (x.isConnected) walk(x); });
        mo.observe(document.body, OBS_OPTS);
        SHADOWS.forEach(sr => { if (sr.host.isConnected) mo.observe(sr, OBS_OPTS); else SHADOWS.delete(sr); });
      });
    });
    OBSERVER = mo;
    mo.observe(document.body, OBS_OPTS);
    SHADOWS.forEach(sr => mo.observe(sr, OBS_OPTS));
    adoptShadows(document.body);
    /* A page may attach its shadow root after it is inserted, which no mutation reports. */
    const poll = window.setInterval(() => adoptShadows(document.body), 1500);
    return () => { mo.disconnect(); OBSERVER = null; window.clearInterval(poll); if (raf) cancelAnimationFrame(raf); };
  }, [lang]);
  return null;
}
