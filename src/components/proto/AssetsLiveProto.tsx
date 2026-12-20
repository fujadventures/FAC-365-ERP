'use client';

import { useEffect, useRef } from 'react';
import ProtoView from './ProtoView';
import { loadLive, resolveReason, submitNew, type LiveModel, type LiveRow } from './assets-live';

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const PAGE_SIZE = 12;

/**
 * Exact-design Assets page backed by the real Assets APIs.
 * Shows the design markup in a shadow root, then fills the KPI tiles, the table
 * rows, the drawer and the New form with real records and real handlers.
 */
export default function AssetsLiveProto({ view, css, html, label }: { view: string; css: string; html: string; label?: string }) {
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
    let dead = false;
    let timer = 0;

    const setup = (root: ShadowRoot) => {
      /* 1. wipe the design's sample figures before any real value goes in */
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
      walk(root);

      /* 1b. keep long real values from overflowing the design table */
      const fitStyle = document.createElement('style');
      fitStyle.textContent = 'table,.t{table-layout:fixed!important;width:95%!important;max-width:95%!important}td,th{overflow-wrap:anywhere!important;word-break:break-word!important;white-space:normal!important}';
      root.appendChild(fitStyle);

      /* 2. design parts the stripped script used to build */
      root.querySelectorAll('ol.wfs[data-flow]').forEach(ol => {
        if (ol.children.length) return;
        let flow: string[] = [];
        try { flow = JSON.parse(ol.getAttribute('data-flow') || '[]'); } catch { /* ignore */ }
        ol.innerHTML = flow.map((name, i) =>
          `<li class="${i === 0 ? 'cur' : ''}"><i>${i + 1}</i>${String(name).replace(/</g, '&lt;')}</li>`
        ).join('');
      });
      const foot = root.querySelector('.foot');
      if (foot) foot.textContent = 'FAC 360 Enterprise ERP · Assets';

      /* 3. toast */
      const toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9999;padding:10px 14px;border-radius:10px;background:#004D72;color:#fff;font-size:13px;box-shadow:0 6px 24px rgba(0,0,0,.25);display:none;max-width:340px';
      root.querySelector('.app')?.appendChild(toastEl);
      let toastTimer = 0;
      const toast = (message: string, error = false) => {
        toastEl.textContent = message;
        toastEl.style.background = error ? '#8E2A1F' : '#004D72';
        toastEl.style.display = 'block';
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { toastEl.style.display = 'none'; }, 3200);
      };

      /* 4. overlays and their close buttons */
      const closeAll = () => {
        ['#drov', '#formov', '#rsov'].forEach(sel => root.querySelector(sel)?.setAttribute('hidden', ''));
      };
      root.querySelectorAll('.ov').forEach(ov => {
        (ov as HTMLElement).onclick = (e) => {
          if (e.target !== ov) return;
          if (ov.id === 'rsov') { resolveReason(''); }
          ov.setAttribute('hidden', '');
        };
        ov.querySelectorAll('[data-close]').forEach(b => {
          (b as HTMLElement).onclick = (e) => {
            e.preventDefault();
            if (ov.id === 'rsov') resolveReason('');
            ov.setAttribute('hidden', '');
          };
        });
      });
      // drawer tabs (Details / Documents / History / Comments)
      const dr = root.querySelector('aside.drw') as HTMLElement | null;
      if (dr) {
        dr.querySelectorAll('[data-dt]').forEach(b => {
          (b as HTMLElement).onclick = () => {
            const target = b.getAttribute('data-dt');
            dr.querySelectorAll('[data-dt]').forEach(x => x.classList.toggle('on', x === b));
            dr.querySelectorAll('[data-dp]').forEach(sec => {
              if (sec.getAttribute('data-dp') === target) sec.removeAttribute('hidden');
              else sec.setAttribute('hidden', '');
            });
          };
        });
      }

      /* 5. reason modal confirm */
      const rsForm = root.querySelector('#rsov form') as HTMLFormElement | null;
      if (rsForm) {
        rsForm.onsubmit = (e) => {
          e.preventDefault();
          const ta = root.querySelector('#rsov textarea') as HTMLTextAreaElement | null;
          const value = (ta?.value || '').trim() || 'No reason given';
          root.querySelector('#rsov')?.setAttribute('hidden', '');
          resolveReason(value);
        };
      }

      /* 6. table scaffolding */
      const tbody = root.querySelector('table tbody') as HTMLTableSectionElement | null;
      const templateTr = tbody?.querySelector('tr') as HTMLTableRowElement | null;
      const templateHtml = templateTr ? templateTr.outerHTML : '';
      const hasOpen = templateTr ? !!templateTr.querySelector('td.ra, td .rbtn') : false;
      const tdClasses = templateTr ? [...templateTr.children].map(td => td.className) : [];
      const openTd = hasOpen && templateTr?.lastElementChild ? templateTr.lastElementChild.outerHTML : '';
      const dataCellCount = hasOpen ? Math.max(0, tdClasses.length - 1) : tdClasses.length;
      const pillIndex = templateTr ? [...templateTr.children].findIndex(td => td.querySelector('.pill')) : -1;
      const sampleTab = root.querySelector('.tabs2:not(.dtabs) .on');
      const titleTemplate = (sampleTab?.textContent || '').replace(/\s*\d+\s*$/, '');

      let model: LiveModel = { kpis: {}, rows: [] };
      let activeTab = 'All';
      let page = 0;

      const buildTr = (row: LiveRow, placeholder: boolean) => {
        const tr = document.createElement('tr');
        if (templateTr) {
          tr.className = templateTr.className;
          if (templateTr.hasAttribute('tabindex')) tr.setAttribute('tabindex', '0');
        }
        if (!placeholder) tr.setAttribute('data-st', row.status);
        const cells = row.cells.slice(0, dataCellCount).map(c => {
          if (!c.includes('<') && /^[A-Z0-9][A-Z0-9-]{11,}$/.test(c.trim())) return c.trim().slice(0, 12) + '…';
          return c;
        });
        while (cells.length < dataCellCount) cells.push('—');
        let inner = cells.map((c, i) => `<td${tdClasses[i] ? ` class="${tdClasses[i]}"` : ''}>${c}</td>`).join('');
        if (openTd) inner += openTd;
        tr.innerHTML = inner;
        tr.style.cursor = 'pointer';
        tr.onclick = () => openDrawer(row);
        return tr;
      };

      const placeholderRow = (): LiveRow => ({
        key: '', tab: 'All', search: '', status: 'No records', pill: 'at', title: 'No records yet', ref: '—',
        fields: [['Status', 'No records yet']], actions: {},
        cells: Array.from({ length: dataCellCount }, (_, i) => {
          if (i === 0) return 'No records yet';
          if (i === pillIndex) return '<span class="pill at">No records</span>';
          return '—';
        }),
      });

      const renderRows = () => {
        if (!tbody) return;
        const searchInput = root.querySelector('[data-search]') as HTMLInputElement | null;
        const needle = (searchInput?.value || '').trim().toLowerCase();
        const list = model.rows.filter(r =>
          (activeTab === 'All' || r.tab === activeTab) && (!needle || r.search.toLowerCase().includes(needle))
        );
        const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
        if (page >= pages) page = pages - 1;
        if (page < 0) page = 0;
        const visible = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
        tbody.innerHTML = '';
        if (!visible.length) tbody.appendChild(buildTr(placeholderRow(), true));
        else visible.forEach(row => tbody.appendChild(buildTr(row, false)));

        const pager = root.querySelector('.pg2');
        if (pager) {
          const from = list.length ? page * PAGE_SIZE + 1 : 0;
          const to = page * PAGE_SIZE + visible.length;
          const count = pager.querySelector('[data-count]');
          if (count) count.textContent = `Showing ${from}–${to} of ${list.length}`;
          const numEl = pager.querySelector('b');
          if (numEl) numEl.textContent = String(page + 1);
          const buttons = [...pager.querySelectorAll('button')];
          const prev = buttons[0] as HTMLButtonElement | undefined;
          const next = buttons[1] as HTMLButtonElement | undefined;
          if (prev) {
            prev.disabled = page <= 0;
            prev.onclick = () => { if (page > 0) { page -= 1; renderRows(); } };
          }
          if (next) {
            next.disabled = page >= pages - 1;
            next.onclick = () => { if (page < pages - 1) { page += 1; renderRows(); } };
          }
        }
      };

      const openDrawer = (row: LiveRow) => {
        const ov = root.querySelector('#drov') as HTMLElement | null;
        const drawer = root.querySelector('aside.drw') as HTMLElement | null;
        if (!ov || !drawer) return;
        const dref = drawer.querySelector('[data-dref]');
        if (dref) dref.textContent = row.ref || '—';
        const dh = drawer.querySelector('#drh');
        if (dh) dh.textContent = row.title || '—';
        const dpill = drawer.querySelector('[data-dpill]');
        if (dpill) dpill.innerHTML = `<span class="pill ${row.pill}">${esc(row.status)}</span>`;
        const dl = drawer.querySelector('dl.dlg');
        if (dl) dl.innerHTML = row.fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v || '—')}</dd>`).join('');
        // clear design sample documents / comments / history
        const docs = drawer.querySelector('section[data-dp="f"] .ls');
        if (docs) docs.innerHTML = '<li><div class="lt"><strong>No documents yet</strong><small>Uploaded files appear here</small></div></li>';
        drawer.querySelectorAll('.cm').forEach(el => el.remove());
        const hist = drawer.querySelector('ul.hist');
        if (hist) hist.innerHTML = '';

        // footer actions: only the ones that fit this row's state stay visible
        drawer.querySelectorAll('footer [data-act]').forEach(btn => {
          const el = btn as HTMLButtonElement;
          const act = el.getAttribute('data-act') || '';
          const fn = row.actions[act];
          if (!fn) {
            el.setAttribute('hidden', '');
            el.onclick = null;
            return;
          }
          el.removeAttribute('hidden');
          el.style.display = '';
          el.disabled = false;
          el.onclick = async (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
              el.disabled = true;
              const msg = await fn();
              el.disabled = false;
              if (msg) toast(msg);
              await refresh();
              const fresh = model.rows.find(r => r.key === row.key);
              if (fresh) openDrawer(fresh);
              else ov.setAttribute('hidden', '');
            } catch (err) {
              el.disabled = false;
              toast(err instanceof Error ? err.message : 'Action failed.', true);
            }
          };
        });
        drawer.querySelectorAll('footer [data-edit]').forEach(b => b.setAttribute('hidden', ''));

        // comment post
        const cmi = drawer.querySelector('.cmi');
        if (cmi && row.entity) {
          const btn = cmi.querySelector('button') as HTMLButtonElement | null;
          const ta = cmi.querySelector('textarea') as HTMLTextAreaElement | null;
          if (btn && ta) {
            btn.onclick = async (e) => {
              e.preventDefault();
              const text = ta.value.trim();
              if (!text) return;
              try {
                await import('@/lib/api-client').then(m =>
                  m.apiJson('/api/assets/activity', { method: 'POST', body: JSON.stringify({ entity: row.entity, id: row.key, text }) })
                );
                ta.value = '';
                toast('Comment posted.');
              } catch (err) {
                toast(err instanceof Error ? err.message : 'Could not post the comment.', true);
              }
            };
          }
        }
        // open on the Details tab
        const detailsTab = drawer.querySelector('[data-dt="d"]') as HTMLElement | null;
        if (detailsTab) detailsTab.click();
        ov.removeAttribute('hidden');
      };

      const fillSelect = (id: string, items: { value: string; label: string }[]) => {
        const select = root.querySelector(`#${id}`) as HTMLSelectElement | null;
        if (!select) return; // an empty list clears the design's sample choices too
        const first = select.querySelector('option[value=""]');
        const placeholder = first ? (first.textContent || 'Select…') : '';
        select.innerHTML = (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') +
          items.map(item => `<option value="${esc(item.value)}">${esc(item.label)}</option>`).join('');
      };

      const applyModel = (next: LiveModel) => {
        model = next;
        // KPI tiles
        // The design's sample comments never show; the drawer lists real activity only.
        root.querySelectorAll('.cm').forEach(el => el.remove());
        // Toolbar buttons that only showed a message: Filters (the tabs and search filter) and Export (same as Excel in the page head). Dec 2026.
        root.querySelectorAll('[data-toast="Filters panel"], [data-toast="Exported the rows on screen"]').forEach(el => el.remove());
        // Side panels: real records only. The design's sample figures never show (audit A3, Dec 2026).
        root.querySelectorAll('section.rgrid > article.pn').forEach(panel => {
          const h3 = panel.querySelector('header h3');
          if (!h3) return;
          const title = (h3.textContent || '').replace(/\s·\s(January|February|March|April|May|June|July|August|September|October|November|December)$/, '').trim();
          h3.textContent = title;
          const body = (next.panels || {})[title] || '<p class="rnote in"><span>Nothing recorded yet. This panel fills in from real records.</span></p>';
          [...panel.children].forEach(ch => { if (ch.tagName !== 'HEADER') ch.remove(); });
          panel.insertAdjacentHTML('beforeend', body);
        });
        root.querySelectorAll('.pn.k6').forEach(card => {
          const key = (card.getAttribute('data-kpi') || card.querySelector('.k6l')?.textContent || '').replace(/\u200B/g, '').trim();
          const k = next.kpis[key];
          if (!k) return;
          const v = card.querySelector('.k6v');
          if (v) v.textContent = k.v;
          const y = card.querySelector('.yoy');
          if (y && k.foot !== undefined) y.textContent = k.foot;
        });
        // dashboard stat tiles
        if (view === 'dashboard') {
          root.querySelectorAll('.row .pn').forEach(tile => {
            const labelEl = [...tile.querySelectorAll('div')].find(d => !d.children.length && next.kpis[(d.textContent || '').replace(/\u200B/g, '').trim()]);
            if (!labelEl) return;
            const key = (labelEl.textContent || '').replace(/\u200B/g, '').trim();
            const valueEl = labelEl.nextElementSibling as HTMLElement | null;
            if (valueEl) valueEl.textContent = next.kpis[key].v;
            const yoy = tile.querySelector('.yoy');
            if (yoy && next.kpis[key].foot !== undefined) yoy.textContent = next.kpis[key].foot;
          });
        }
        // tab counts
        root.querySelectorAll('.tabs2:not(.dtabs) [data-tab]').forEach(btn => {
          const key = btn.getAttribute('data-tab') || '';
          if (next.tabs && next.tabs[key] !== undefined) {
            const b = btn.querySelector('b');
            if (b) b.textContent = String(next.tabs[key]);
          }
        });
        // form selects
        if (next.selects) Object.entries(next.selects).forEach(([id, items]) => fillSelect(id, items));
        renderRows();
      };

      const refresh = async () => {
        try {
          const next = await loadLive(view);
          if (dead) return;
          applyModel(next);
        } catch (err) {
          if (!dead) toast(err instanceof Error ? err.message : 'Could not load the Assets records.', true);
        }
      };

      /* 7. tabs, search */
      const tabButtons = [...root.querySelectorAll('.tabs2:not(.dtabs) [data-tab]')] as HTMLElement[];
      tabButtons.forEach(btn => {
        btn.onclick = () => {
          activeTab = btn.getAttribute('data-tab') || 'All';
          tabButtons.forEach(b => {
            b.classList.toggle('on', b === btn);
            b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
          });
          page = 0;
          renderRows();
        };
      });
      const searchInput = root.querySelector('[data-search]') as HTMLInputElement | null;
      if (searchInput) searchInput.oninput = () => { page = 0; renderRows(); };

      /* 8. New form */
      const formOv = root.querySelector('#formov') as HTMLElement | null;
      const form = root.querySelector('#formov form') as HTMLFormElement | null;
      let submitting = false;
      const submitForm = async (draft: boolean) => {
        if (!form || submitting) return;
        const values: Record<string, string> = {};
        form.querySelectorAll('input, select, textarea').forEach(field => {
          const el = field as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
          if (el.id) values[el.id] = el.value;
        });
        submitting = true;
        try {
          const msg = await submitNew(view, values, draft);
          formOv?.setAttribute('hidden', '');
          form.reset();
          toast(msg);
          await refresh();
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Could not save.', true);
        } finally {
          submitting = false;
        }
      };
      if (form) {
        form.addEventListener('submit', (e) => { e.preventDefault(); void submitForm(false); });
        form.querySelectorAll('[data-draft]').forEach(b => {
          (b as HTMLElement).onclick = (e) => { e.preventDefault(); void submitForm(true); };
        });
      }
      const openForm = () => {
        if (!formOv) return;
        const todayStr = new Date().toISOString().slice(0, 10);
        form?.querySelectorAll('input[type="date"]').forEach(d => {
          const input = d as HTMLInputElement;
          if (!input.value) input.value = todayStr;
        });
        formOv.removeAttribute('hidden');
      };
      root.querySelectorAll('.tb .btn-primary, .tb [data-new]').forEach(btn => {
        (btn as HTMLElement).onclick = (e) => { e.preventDefault(); openForm(); };
      });

      /* 9. load the real records */
      void refresh();
    };

    const attempt = () => {
      if (dead) return false;
      const host = wrap.current?.querySelector('.f360-proto-host') as HTMLElement | null;
      const root = host?.shadowRoot;
      if (!root || !root.querySelector('main')) return false;
      // key: re-run when the rendered markup changes (view switch)
      const mark = `${view}:${root.querySelector('table')?.rows.length || 0}`;
      if ((root as any).__assetsLiveMark === mark) return false;
      (root as any).__assetsLiveMark = mark;
      setup(root);
      return true;
    };

    let tries = 0;
    timer = window.setInterval(() => {
      if (attempt() || ++tries > 80) window.clearInterval(timer);
    }, 50);
    attempt();
    return () => { dead = true; window.clearInterval(timer); };
  }, [view, css, html]);

  return (
    <div ref={wrap}>
      <ProtoView css={css} html={html} label={label} />
    </div>
  );
}
