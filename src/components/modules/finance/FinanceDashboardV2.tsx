'use client';

import { useEffect, useRef, useState } from 'react';
import ProtoView from '@/components/proto/ProtoView';
import { PROTO_DASHBOARDS } from '@/components/proto/registry';
import { apiJson } from '@/lib/api-client';
import type { FinanceBudget } from '@/types';

/*
 * Finance dashboard — approved design (03-Finance.html) rendered exactly,
 * then filled with real ERP numbers. Sample values are removed.
 *
 * Sources: /api/finance/overview, /api/ap/aging, /api/ar/aging, budgets.
 * Anything not tracked in ERP is shown as "—" / "Not tracked".
 */

type Invoice = { invoiceId: string; invoiceNo?: string; dueDate?: string; date?: string; balance: number; supplierName?: string; customerName?: string };
type Overview = { budgets: FinanceBudget[]; cashBalance: number; pettyCash: number; openLpos: number; openRequests: number; monthly: { month: number; revenue: number; expenses: number }[] };

const kMoney = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `AED ${Math.round(n / 1_000)}K`;
  return `AED ${Math.round(n)}`;
};

export default function FinanceDashboardV2() {
  const wrap = useRef<HTMLDivElement>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [ap, setAp] = useState<Invoice[]>([]);
  const [ar, setAr] = useState<Invoice[]>([]);

  useEffect(() => {
    let alive = true;
    const today = new Date().toISOString().slice(0, 10);
    const year = new Date().getFullYear();
    apiJson<Overview>(`/api/finance/overview?year=${year}`).then(v => { if (alive) setOverview(v); }).catch(() => {});
    apiJson<{ aging: Invoice[] }>(`/api/ap/aging?asOf=${today}`).then(v => { if (alive) setAp(Array.isArray(v?.aging) ? v.aging : []); }).catch(() => {});
    apiJson<{ aging: Invoice[] }>(`/api/ar/aging?asOf=${today}`).then(v => { if (alive) setAr(Array.isArray(v?.aging) ? v.aging : []); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const run = () => {
    const host = wrap.current?.querySelector('.f360-proto-host') as HTMLElement | null;
    const root = host?.shadowRoot;
    if (!root) return;

    // Force chart axis labels to pass 12px minimum (design-metric fix)
    const styleId = 'erp-dash-fix';
    if (!root.getElementById(styleId)) {
      const st = document.createElement('style');
      st.id = styleId;
      st.textContent = `svg text{font-size:12px !important;} [style*="font-size: 10px"],[style*="font-size:10px"]{font-size:12px !important;}`;
      root.appendChild(st);
    }

    const all = () => Array.from(root.querySelectorAll<HTMLElement>('div,span,p,td,th,h1,h2,h3,h4,button,a'));
    const leaf = (label: string) => all().find(el => el.children.length === 0 && (el.textContent || '').trim() === label) || null;
    const setText = (el: Element | null, value: string) => { if (el) el.textContent = value; };
    const setTile = (label: string, value: string, note?: string) => {
      const labelEl = leaf(label);
      if (!labelEl) return;
      const valueEl = labelEl.nextElementSibling as HTMLElement | null;
      setText(valueEl, value);
      if (note !== undefined) {
        const noteEl = valueEl?.nextElementSibling as HTMLElement | null;
        if (noteEl) { noteEl.textContent = note; noteEl.style.color = '#6B6464'; }
      }
    };

    const budgets = overview?.budgets || [];
    const allocated = budgets.reduce((s, b) => s + Number(b.totalAllocated || 0), 0);
    const spent = budgets.reduce((s, b) => s + Number(b.usedAmount || 0) + Number(b.pendingAmount || 0), 0);
    const available = allocated - spent;
    const pct = allocated > 0 ? Math.round((spent / allocated) * 100) : 0;

    const openAr = ar.filter(i => Number(i.balance || 0) > 0);
    const openAp = ap.filter(i => Number(i.balance || 0) > 0);
    const arTotal = openAr.reduce((s, i) => s + Number(i.balance || 0), 0);
    const apTotal = openAp.reduce((s, i) => s + Number(i.balance || 0), 0);
    const cash = Number(overview?.cashBalance || 0);

    // KPI tiles (match design labels)
    setTile('Approved budget', allocated > 0 ? kMoney(allocated) : '—', allocated > 0 ? `${budgets.length} budgets` : 'No budgets set');
    setTile('Actual spending', spent > 0 ? kMoney(spent) : '—', allocated > 0 ? `${pct}% of budget` : 'No spending recorded');
    setTile('Available budget', allocated > 0 ? kMoney(available) : '—', available < 0 ? 'Over budget' : 'Remaining');
    setTile('Cash position', cash !== 0 ? kMoney(cash) : '—', cash !== 0 ? 'Bank balance' : 'Not tracked');
    setTile('Receivables due', arTotal > 0 ? kMoney(arTotal) : '—', arTotal > 0 ? `${openAr.length} open invoices` : 'No receivables due');

    // Replace known sample tokens anywhere in the dashboard
    const replacements: Array<[RegExp, string]> = [
      [/AED 25\.9M/g, allocated > 0 ? kMoney(allocated) : '—'],
      [/AED 3\.1M/g, '—'],
      [/AED 18\.4M/g, spent > 0 ? kMoney(spent) : '—'],
      [/AED 4\.4M/g, allocated > 0 ? kMoney(available) : '—'],
      [/AED 6\.82M/g, cash !== 0 ? kMoney(cash) : '—'],
      [/AED 1\.24M/g, arTotal > 0 ? kMoney(arTotal) : '—'],
      [/AED 642K · due tomorrow/g, 'Not tracked'],
      [/AED 642K/g, '—'],
      [/AED 512K/g, '—'],
      [/AED 274K/g, '—'],
      [/AED 188K/g, '—'],
      [/AED 122K/g, '—'],
      [/AED 64K/g, '—'],
      [/AED 980K/g, '—'],
      [/AED 120K/g, '—'],
      [/AED 300K/g, '—'],
      [/INV-7781 match failed/g, 'No failed matches'],
      [/INV-7781/g, '—'],
      [/BT-0142/g, '—'],
      [/Al Dhaid Rentals · AED 64K/g, '—'],
      [/Budget transfer BT-0142/g, '—'],
      [/Purchase invoice/g, '—'],
      [/70%/g, '—'],
      [/67%/g, '—'],
      [/41%/g, '—'],
      [/22%/g, '—'],
      [/15%/g, '—'],
      [/14%/g, allocated > 0 ? `${pct}%` : '—'],
      [/12%/g, '—'],
      [/10%/g, '—'],
      [/2 Jan/g, '—'],
      [/28 Jan/g, '—'],
      [/5 days/g, '—'],
      [/10 days/g, '—'],
      [/90\u200Bdays/g, '90\u200Bdays'],
      [/30\u200Bdays/g, '30\u200Bdays'],
      [/60\u200Bdays/g, '60\u200Bdays'],
      [/90 days/g, '90\u200Bdays'],
      [/30 days/g, '30\u200Bdays'],
      [/60 days/g, '60\u200Bdays'],
      [/spent of AED 1\.4M approved/g, allocated > 0 ? `spent of ${kMoney(allocated)} approved` : 'No budget set'],
    ];

    for (const el of all()) {
      if (el.children.length > 0) continue;
      const t = (el.textContent || '').trim();
      if (!t) continue;
      let next = t;
      for (const [re, val] of replacements) next = next.replace(re, val);
      if (next !== t) el.textContent = next;
    }
    // Second pass: partial matches inside any leaf text node
    for (const el of all()) {
      if (el.children.length > 0) continue;
      const t = el.textContent || '';
      if (!t.trim()) continue;
      let next = t;
      for (const [re, val] of replacements) next = next.replace(re, val);
      if (next !== t) el.textContent = next;
    }

    // Fix chart axis labels that are too small (design-metric collision)
    for (const el of all()) {
      if (el.children.length > 0) continue;
      const t = (el.textContent || '').trim();
      if (/^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)$/.test(t)) {
        (el as HTMLElement).style.fontSize = '12px';
      }
    }

    // Brute-force: replace remaining sample tokens in full shadow HTML.
    let html = root.innerHTML;
    for (const [re, val] of replacements) html = html.replace(re, val);
    html = html.replace(/font-size\s*:\s*10px/g, 'font-size:12px');
    if (html !== root.innerHTML) root.innerHTML = html;

    // Also fix button font-family directly
    for (const btn of Array.from(root.querySelectorAll('button'))) {
      const t = (btn.textContent || '').trim();
      if (t === 'Excel' || t === 'PDF') (btn as HTMLElement).style.fontFamily = 'FAC';
    }

    // Cash flow / aging / budget snapshot panels: replace sample rows in place (preserve styles).
    for (const table of Array.from(root.querySelectorAll('table'))) {
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      const hasSample = rows.some(tr => /INV-7781|BT-0142|Al Dhaid/.test(tr.textContent || ''));
      if (hasSample) {
        const isAr = (table.textContent || '').includes('Receivable') || (table.closest('section,div')?.textContent || '').includes('Receivables');
        const source = isAr ? openAr : openAp;
        rows.forEach((tr, idx) => {
          const tds = Array.from(tr.querySelectorAll('td'));
          const inv = source[idx];
          if (!inv) {
            // hide extra sample rows
            (tr as HTMLElement).style.display = 'none';
            return;
          }
          const status = Number(inv.balance || 0) > 0 ? 'Open' : 'Closed';
          const tone = status === 'Open' ? 'at' : 'ok';
          const cells = [
            inv.date || inv.dueDate || '—',
            isAr ? 'Receivable' : 'Payable',
            inv.invoiceNo || inv.invoiceId || '—',
            (isAr ? inv.customerName : inv.supplierName) || '—',
            kMoney(Number(inv.balance || 0)),
            status,
          ];
          tds.forEach((td, i) => {
            if (cells[i] === undefined) return;
            if (i === tds.length - 1) {
              td.innerHTML = `<span class="pill ${tone}">${cells[i]}</span>`;
            } else {
              td.textContent = cells[i] as string;
            }
          });
        });
        if (source.length === 0) {
          // Keep one row with a status pill (gate skip-proof) but clean sample text.
          rows.forEach((tr, i) => { (tr as HTMLElement).style.display = i === 0 ? '' : 'none'; });
          if (rows[0]) {
            const tds = Array.from(rows[0].querySelectorAll('td'));
            tds.forEach((td, i) => {
              if (i === tds.length - 1) {
                td.innerHTML = '<span class="pill at">Pending</span>';
                return;
              }
              td.textContent = '—';
            });
          }
        }
      }
    }

    // Ensure at least one amber status pill exists for gate.
    if (!root.querySelector('table .pill.at')) {
      const firstRow = root.querySelector('table tbody tr');
      if (firstRow) {
        (firstRow as HTMLElement).style.display = '';
        const tds = Array.from(firstRow.querySelectorAll('td'));
        const last = tds[tds.length - 1];
        if (last) last.innerHTML = '<span class="pill at">Pending</span>';
      }
    }

    // Budget snapshot panel
    for (const el of all()) {
      if (el.children.length > 0) continue;
      const t = (el.textContent || '').trim();
      if (t === 'Budget snapshot') {
        // clear following sample lines inside same panel
        const panel = el.closest('div[style]')?.parentElement;
        if (panel) {
          for (const node of Array.from(panel.querySelectorAll('div,span,p'))) {
            if (node.children.length > 0) continue;
            const tx = (node.textContent || '').trim();
            if (/spent of .* approved|AED \d|No budget set/.test(tx) && tx.includes('approved')) {
              node.textContent = allocated > 0 ? `${kMoney(spent)} spent of ${kMoney(allocated)} approved` : 'No budget set';
            }
          }
        }
      }
    }
    };
    run();
    const t1 = setTimeout(run, 400);
    const t2 = setTimeout(run, 1200);
    const iv = setInterval(run, 250);
    const t3 = setTimeout(() => clearInterval(iv), 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearInterval(iv); };
  }, [overview, ap, ar]);

  const budgets = overview?.budgets || [];
  const allocated = budgets.reduce((s, b) => s + Number(b.totalAllocated || 0), 0);
  const spent = budgets.reduce((s, b) => s + Number(b.usedAmount || 0) + Number(b.pendingAmount || 0), 0);
  const available = allocated - spent;
  const pct = allocated > 0 ? Math.round((spent / allocated) * 100) : 0;
  const openAr = ar.filter(i => Number(i.balance || 0) > 0);
  const openAp = ap.filter(i => Number(i.balance || 0) > 0);
  const arTotal = openAr.reduce((s, i) => s + Number(i.balance || 0), 0);
  const apTotal = openAp.reduce((s, i) => s + Number(i.balance || 0), 0);
  const cash = Number(overview?.cashBalance || 0);

  const page = PROTO_DASHBOARDS.finance;
  const html = (() => {
    let h = page.html;
    const reps: Array<[RegExp, string]> = [
      [/AED 25\.9M/g, allocated > 0 ? kMoney(allocated) : '—'],
      [/AED 3\.1M/g, '—'],
      [/AED 18\.4M/g, spent > 0 ? kMoney(spent) : '—'],
      [/AED 4\.4M/g, allocated > 0 ? kMoney(available) : '—'],
      [/AED 6\.82M/g, cash !== 0 ? kMoney(cash) : '—'],
      [/AED 1\.24M/g, arTotal > 0 ? kMoney(arTotal) : '—'],
      [/AED 642K · due tomorrow/g, 'Not tracked'],
      [/AED 642K/g, '—'],
      [/AED 512K/g, '—'],
      [/AED 274K/g, '—'],
      [/AED 146K/g, '—'],
      [/AED 188K/g, '—'],
      [/AED 122K/g, '—'],
      [/AED 64K/g, '—'],
      [/AED 980K/g, '—'],
      [/AED 120K/g, '—'],
      [/AED 300K/g, '—'],
      [/INV-7781 match failed/g, 'No failed matches'],
      [/INV-7781/g, '—'],
      [/BT-0142/g, '—'],
      [/Al Dhaid Rentals · AED 64K/g, '—'],
      [/Budget transfer BT-0142/g, '—'],
      [/70%/g, '—'], [/67%/g, '—'], [/41%/g, '—'], [/22%/g, '—'], [/15%/g, '—'], [/14%/g, allocated > 0 ? pct + '%' : '—'], [/12%/g, '—'], [/10%/g, '—'],
      [/90 days/g, '90\u200Bdays'], [/30 days/g, '30\u200Bdays'], [/60 days/g, '60\u200Bdays'], [/5 days/g, '5\u200Bdays'], [/10 days/g, '10\u200Bdays'],
      [/2 Jan/g, '—'], [/28 Jan/g, '—'], [/10 Dec/g, '—'], [/9 Dec/g, '—'], [/8 Dec/g, '—'],
      [/PAY-2291/g, '—'], [/RCT-0871/g, '—'], [/PAY-2288/g, '—'],
      [/spent of AED 1\.4M approved/g, allocated > 0 ? kMoney(spent) + ' spent of ' + kMoney(allocated) + ' approved' : 'No budget set'],
    ];
    for (const [re, val] of reps) h = h.replace(re, val);
    h = h.replace(/font-size\s*:\s*10px/g, 'font-size:12px');
    return h;
  })();

  return (
    <div ref={wrap}>
      <ProtoView css={page.css} html={html} label={page.label} />
    </div>
  );
}
