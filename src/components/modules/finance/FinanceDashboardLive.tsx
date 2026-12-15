'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoView from '@/components/proto/ProtoView';
import { PROTO_DASHBOARDS } from '@/components/proto/registry';
import { apiJson } from '@/lib/api-client';
import { closeChecklist } from '@/lib/finance-close';
import {
  attentionItems, bucketShares, budgetTotals, outstandingTotal, receivablesAging, recentMonths, utilisation,
} from '@/lib/finance-dashboard';
import { downloadReportTable } from '@/lib/report-export';
import type { FinanceBudget, FinanceCalendarEvent } from '@/types';

/*
 * Finance & Accounts dashboard — the approved design, unchanged, with FAC's
 * own figures in it (audit X-01). The signed-off prototype markup is drawn
 * exactly as before; once it is in place each tile, list and chart is filled
 * from the same sources the previous live dashboard used (overview, AR/AP
 * aging, periods, approvals inbox, activity, calendar). Nothing on the page
 * shows a sample figure: where FAC has no data yet the tile says so.
 */

type Invoice = { invoiceId: string; invoiceNo: string; dueDate: string; date: string; balance: number; supplierName?: string; customerName?: string };
type Period = { name: string; status: string; periodType: string; startDate: string; endDate: string; checklist?: { task: string; checkedBy?: string; checkedAt?: string }[] };
type Overview = { budgets: FinanceBudget[]; cashBalance: number; pettyCash: number; monthly: { month: number; revenue: number; expenses: number }[] };
type InboxItem = { module: string; kind: string; id: string; title: string; amount: number | null; status: string; href: string; preparedByMe: boolean };
type Activity = { id: string; date: string; type: string; description: string; department: string; amount: number; user: string; details: string };

type Data = {
  overview?: Overview; ar?: Invoice[]; ap?: Invoice[]; periods?: Period[]; inbox?: InboxItem[];
  activity?: Activity[]; calendar?: FinanceCalendarEvent[]; awaitingInvoice?: number; loadedAt?: string;
};

type Props = {
  year: number;
  years: number[];
  setYear: (year: number) => void;
  budgets: FinanceBudget[];
  canViewFinance: boolean;
  pending: number;
  readyToOrder: number;
  today: string;
  links: { budget: string; approvals: string; ordering: string; payables: string; receivables: string; close: string; activity: string; calendar: string; settings: string; approvalsInbox: string };
  onQuickAction?: (key: 'receipt' | 'payment' | 'invoice' | 'budget') => void;
};

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const compact = (n: number) => {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e6) return `AED ${sign}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e3) return `AED ${sign}${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
  return `AED ${sign}${Math.round(a).toLocaleString('en-GB')}`;
};
const clip = (v: string, n: number) => (v.length > n ? v.slice(0, n - 1).trimEnd() + '…' : v);
const whole = (n: number) => Math.round(n).toLocaleString('en-GB');
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMon = (d: string) => { const [, m, day] = String(d).slice(0, 10).split('-'); return m ? `${Number(day)} ${MON[Number(m) - 1]}` : '—'; };
const longDay = (d: string) => { const [, m, day] = String(d).slice(0, 10).split('-'); return m ? `${Number(day)} ${FULL[Number(m) - 1]}` : '—'; };
const days = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10) + 'T00:00:00Z') - Date.parse(from.slice(0, 10) + 'T00:00:00Z')) / 86400000);

const ICON = {
  check: '<svg class="i" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
  clock: '<svg class="i" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  alert: '<svg class="i" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  inbox: '<svg class="i" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/></svg>',
};

function cashChart(months: { month: number; revenue: number; expenses: number }[]) {
  const max = Math.max(1, ...months.flatMap(m => [m.revenue, m.expenses]).map(v => Math.max(0, v)));
  const stepRaw = max / 1000 / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(stepRaw, 0.001))));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= stepRaw) || mag * 10;
  const top = step * 5;
  const y = (k: number) => 240 - (Math.max(0, k) / top) * 222;
  let svg = '<svg class="ch" viewBox="0 0 720 270" role="img" aria-label="Bar chart">';
  for (let i = 0; i <= 5; i += 1) {
    const yy = 240 - i * 44.4;
    svg += `<line x1="46" x2="706" y1="${yy}" y2="${yy}" class="gl${i === 0 ? ' base' : ''}"/><text x="36" y="${yy + 4}" text-anchor="end" class="ax">${(step * i).toLocaleString('en-GB', { maximumFractionDigits: 1 })}</text>`;
  }
  const bar = (x: number, v: number, fill: string) => {
    const t = y(v / 1000);
    if (t >= 239) return '';
    const r = Math.min(6, (240 - t) / 2);
    return `<path d="M${x},240 V${t + r} Q${x},${t} ${x + r},${t} H${x + 22 - r} Q${x + 22},${t} ${x + 22},${t + r} V240 Z" fill="${fill}"/>`;
  };
  const points: [number, number][] = [];
  months.forEach((m, i) => {
    const cx = 101 + i * 110;
    svg += `<text x="${cx}" y="262" text-anchor="middle" class="ax">${MON[m.month - 1]}</text>`;
    svg += bar(cx - 24, m.revenue, '#004D72') + bar(cx + 2, m.expenses, '#A75623');
    points.push([cx, y((m.revenue - m.expenses) / 1000)]);
  });
  if (points.length) {
    const d = points.map(([x, yy], i) => {
      if (!i) return `M${x},${yy}`;
      const [px, py] = points[i - 1];
      const dx = (x - px) / 3;
      return `C${px + dx},${py} ${x - dx},${yy} ${x},${yy}`;
    }).join(' ');
    svg += `<path d="${d}" fill="none" stroke="#4A4A33" stroke-width="2.4" />`;
    svg += points.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="4" fill="#fff" stroke="#4A4A33" stroke-width="2.2"/>`).join('');
    // The design's hover card, on the latest month, with its real figures.
    const last = months[months.length - 1];
    const lx = points[points.length - 1][0];
    const top = y(last.revenue / 1000);
    const tx = lx + 172 > 716 ? lx - 172 : lx + 12;
    const k = (v: number) => `${v < 0 ? '-' : ''}${Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + 'M' : Math.round(Math.abs(v) / 1e3) + 'K'}`;
    const net = last.revenue - last.expenses;
    svg += `<line x1="${lx}" x2="${lx}" y1="${top}" y2="240" class="tipl"/><circle cx="${lx}" cy="${top}" r="6" fill="#004D72" stroke="#fff" stroke-width="3"/>`
      + `<g class="tip"><rect x="${tx}" y="4" width="160" height="86" rx="10"/><text x="${tx + 12}" y="23" class="tt">${FULL[last.month - 1]}</text>`
      + `<rect x="${tx + 12}" y="34" width="3" height="12" rx="1.5" fill="#004D72"/><text x="${tx + 21}" y="44" class="tv">Revenue</text><text x="${tx + 148}" y="44" text-anchor="end" class="tv b">${k(last.revenue)}</text>`
      + `<rect x="${tx + 12}" y="54" width="3" height="12" rx="1.5" fill="#A75623"/><text x="${tx + 21}" y="64" class="tv">Expenses</text><text x="${tx + 148}" y="64" text-anchor="end" class="tv b">${k(last.expenses)}</text>`
      + `<rect x="${tx + 12}" y="74" width="3" height="12" rx="1.5" fill="#4A4A33"/><text x="${tx + 21}" y="84" class="tv">Net</text><text x="${tx + 148}" y="84" text-anchor="end" class="tv b">${net >= 0 ? '+' : ''}${k(net)}</text></g>`;
  }
  return svg + '</svg>';
}

function ring(pct: number) {
  const c = 2 * Math.PI * 32.5;
  const on = (Math.max(0, Math.min(100, pct)) / 100) * c;
  return `<svg class="rg" width="74" height="74" viewBox="0 0 74 74" role="img" aria-label="${pct}%"><circle cx="50%" cy="50%" r="32.5" fill="none" stroke="#EFEDE6" stroke-width="9"/>${on > 0 ? `<circle cx="50%" cy="50%" r="32.5" fill="none" stroke="#004D72" stroke-width="9" stroke-linecap="round" stroke-dasharray="${on} ${c}" transform="rotate(-90 37 37)"/>` : ''}<text x="50%" y="42.6" text-anchor="middle" style="font-size:16px;font-weight:700;fill:#252525">${pct}%</text></svg>`;
}

export default function FinanceDashboardLive(props: Props) {
  const { year, years, setYear, budgets, canViewFinance, pending, readyToOrder, today, links, onQuickAction } = props;
  const page = PROTO_DASHBOARDS.finance;
  const [data, setData] = useState<Data>({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!canViewFinance) return;
    let live = true;
    const get = <T,>(url: string) => apiJson<T>(url).catch(() => undefined);
    void Promise.all([
      get<Overview>('/api/finance/overview?year=' + year),
      get<{ aging: Invoice[] }>('/api/ar/aging?asOf=' + today),
      get<{ aging: Invoice[] }>('/api/ap/aging?asOf=' + today),
      get<Period[]>('/api/finance/periods'),
      get<{ items: InboxItem[] }>('/api/approvals/inbox'),
      get<Activity[]>('/api/finance/activity'),
      get<FinanceCalendarEvent[]>('/api/data?table=finance_calendar'),
      get<{ id: string }[]>('/api/finance/purchase-requests'),
    ]).then(([overview, ar, ap, periods, inbox, activity, calendar, awaiting]) => {
      if (!live) return;
      setData({
        overview, ar: ar?.aging, ap: ap?.aging, periods: Array.isArray(periods) ? periods : undefined,
        inbox: inbox?.items, activity: Array.isArray(activity) ? activity : undefined,
        calendar: Array.isArray(calendar) ? calendar.filter(e => !(e as { isDeleted?: unknown }).isDeleted) : undefined,
        awaitingInvoice: Array.isArray(awaiting) ? awaiting.length : undefined,
        loadedAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      });
    });
    const refresh = () => setTick(t => t + 1);
    window.addEventListener('finance-records-changed', refresh);
    return () => { live = false; window.removeEventListener('finance-records-changed', refresh); };
  }, [year, today, canViewFinance, tick]);

  const view = useMemo(() => {
    const sourceBudgets = data.overview?.budgets ?? budgets;
    const totals = budgetTotals(sourceBudgets);
    const ar = (data.ar ?? []).filter(i => i.balance > 0);
    const ap = (data.ap ?? []).filter(i => i.balance > 0);
    const weekAhead = new Date(Date.parse(today + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
    const twoWeeks = new Date(Date.parse(today + 'T00:00:00Z') + 14 * 86400000).toISOString().slice(0, 10);
    const supplierDue = ap.filter(i => i.dueDate && i.dueDate <= weekAhead);
    const customerOverdue = ar.filter(i => i.dueDate && i.dueDate < today);
    const buckets = receivablesAging(ar, today);
    const finance = sourceBudgets.filter(b => b.department === 'Finance');
    const period = data.periods?.filter(p => p.status === 'Open' && p.periodType === 'Month' && p.startDate <= today)
      .sort((a, b) => a.endDate.localeCompare(b.endDate))[0];
    return {
      totals, ar, ap, buckets, shares: bucketShares(buckets), supplierDue, customerOverdue, twoWeeks,
      receivable: outstandingTotal(ar), months: recentMonths(data.overview?.monthly),
      financeTotals: budgetTotals(finance), hasFinanceBudget: finance.length > 0, period,
      attention: attentionItems({
        pending, readyToOrder, awaitingInvoice: data.awaitingInvoice ?? 0,
        supplierBills: supplierDue.length, customerBills: customerOverdue.length, links,
      }).filter(i => i.count > 0),
      hasBudgets: sourceBudgets.length > 0,
    };
  }, [data, budgets, today, pending, readyToOrder, links]);

  const exportReport = useCallback((format: 'xlsx' | 'pdf') => {
    const t = view.totals;
    void downloadReportTable({
      title: `Finance Overview ${year}`,
      headers: ['Figure', 'Value'],
      rows: [
        ['Approved budget', whole(t.allocated)], ['Open commitments', whole(t.committed)], ['Actual spending', whole(t.spent)],
        ['Available budget', whole(t.available)], ['Cash position', whole(data.overview?.cashBalance ?? 0)], ['Receivables due', whole(view.receivable)],
        ...view.buckets.map(b => [`Receivables ${b.label}`, whole(b.amount)]),
        ...view.months.map(m => [`${MON[m.month - 1]} revenue / expenses`, `${whole(m.revenue)} / ${whole(m.expenses)}`]),
      ],
    }, format, 'Finance');
  }, [view, data, year]);

  const onRoot = useCallback((root: ShadowRoot) => {
    const main = root.querySelector('main');
    if (!main) return;
    const go = (href: string) => { if (href) window.location.assign(href); };
    const set = (el: Element | null | undefined, html: string) => { if (el) el.innerHTML = html; };
    const text = (el: Element | null | undefined, value: string) => { if (el) el.textContent = value; };
    const t = view.totals;
    const loading = canViewFinance && !data.loadedAt;

    /* Header: fiscal year picker over the design's own control; Refresh; Excel; PDF; Customize opens Finance settings. */
    const selects = main.querySelectorAll('section.head label.sel');
    text(selects[0]?.querySelector('span')?.childNodes[1] as Element | undefined, 'This year');
    const yearLabel = selects[1] as HTMLElement | undefined;
    if (yearLabel) {
      const node = yearLabel.querySelector('span')?.childNodes[1];
      if (node) node.textContent = String(year);
      yearLabel.style.position = 'relative';
      yearLabel.querySelector('select')?.remove();
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', 'Fiscal year');
      pick.style.cssText = 'position:absolute;inset:0;opacity:0;cursor:pointer;width:100%';
      years.forEach(y => { const o = document.createElement('option'); o.value = String(y); o.textContent = String(y); o.selected = y === year; pick.appendChild(o); });
      pick.onchange = () => setYear(Number(pick.value));
      yearLabel.appendChild(pick);
    }
    const headButtons = [...main.querySelectorAll('section.head button')] as HTMLButtonElement[];
    headButtons.forEach(b => {
      const label = b.textContent?.trim();
      b.onclick = label === 'Refresh' ? () => setTick(n => n + 1)
        : label === 'Excel' ? () => exportReport('xlsx')
          : label === 'PDF' ? () => exportReport('pdf')
            : label === 'Customize' ? () => go(links.settings) : null;
    });

    /* KPI tiles. */
    const tiles = main.querySelectorAll('section.row')[0]?.querySelectorAll(':scope > .pn') ?? [];
    const kpis: [string, string][] = [
      [view.hasBudgets ? compact(t.allocated) : '—', `Fiscal ${year}`],
      [view.hasBudgets ? compact(t.committed) : '—', `${pending} awaiting approval`],
      [view.hasBudgets ? compact(t.spent) : '—', 'Posted to date'],
      [view.hasBudgets ? compact(t.available) : '—', t.available < 0 ? 'Over budget' : `${utilisation(t)}% of budget used`],
      [data.overview ? compact(data.overview.cashBalance) : '—', 'Posted cash and bank'],
      [data.ar ? compact(view.receivable) : '—', `${view.customerOverdue.length} invoice(s) overdue`],
    ];
    tiles.forEach((tile, i) => {
      const kids = tile.children;
      if (!kpis[i]) return;
      text(kids[2], loading ? '…' : kpis[i][0]);
      text(kids[3], kpis[i][1]);
      (tile as HTMLElement).style.cursor = 'pointer';
      (tile as HTMLElement).onclick = () => go([links.budget, links.approvals, links.budget, links.budget, links.close, links.receivables][i]);
    });

    /* Needs my action: the approvals inbox (waiting on me) first, then the Finance queues with records in them. */
    const act = main.querySelector('.pn.act');
    if (act) {
      const mine = (data.inbox ?? []).filter(i => !i.preparedByMe);
      const items = [
        ...mine.map(i => ({ tone: 'at', title: `${i.kind} · ${i.title}`, detail: `${i.module}${i.amount !== null ? ' · ' + compact(i.amount) : ''} · ${i.status}`, action: 'Open', href: i.href, primary: true })),
        ...view.attention.map(i => ({ tone: i.key === 'customer' || i.key === 'supplier' ? 'cr' : '', title: `${i.title} · ${i.count}`, detail: i.detail, action: i.action, href: i.href, primary: i.key === 'pending' })),
      ];
      const shown = items.slice(0, 4);
      text(act.querySelector('.ah small'), loading ? 'Loading…' : items.length ? `${items.length} item${items.length > 1 ? 's' : ''} waiting for you` : 'Nothing is waiting for you');
      const all = act.querySelector('.ah a.va') as HTMLElement | null;
      if (all) { all.style.cursor = 'pointer'; all.onclick = () => go(links.approvalsInbox); }
      set(act.querySelector('.grid'), shown.length ? shown.map(i => `<div class="ai2"><span class="li ${i.tone}" style="width:32px;height:32px">${i.tone ? ICON.alert : ICON.inbox}</span><div style="grid-column:2/4"><b>${esc(i.title)}</b><small>${esc(i.detail)}</small></div><button data-href="${esc(i.href)}" style="grid-column:2/4;justify-self:start;margin-top:6px" class="btn ${i.primary ? 'btn-primary' : 'btn-secondary'} btn-xs">${esc(i.action)}</button></div>`).join('')
        : `<div class="ai2"><span class="li ok" style="width:32px;height:32px">${ICON.check}</span><div style="grid-column:2/4"><b>${loading ? 'Loading…' : 'All clear'}</b><small>${loading ? '' : 'No approvals or Finance queues need you'}</small></div></div>`);
    }

    /* Quick actions. */
    const qa = [...main.querySelectorAll('section.qa button')] as HTMLButtonElement[];
    const quick: (() => void)[] = [
      () => onQuickAction?.('receipt'), () => onQuickAction?.('payment'), () => onQuickAction?.('invoice'),
      () => onQuickAction?.('budget'), () => go(links.payables),
    ];
    qa.forEach((b, i) => { b.onclick = quick[i] ?? null; });
    const runCount = qa[4]?.querySelector('.count');
    text(runCount, String(view.supplierDue.length));

    /* Cash flow and receivables aging. */
    const rows = main.querySelectorAll('section.row');
    const [flow, aging] = rows[1]?.querySelectorAll(':scope > article.pn') ?? [];
    if (flow) {
      text(flow.querySelector('header p'), `Revenue and expenses posted, AED thousands · ${year}`);
      const legend = flow.querySelectorAll('.lg span');
      if (legend[0]) legend[0].lastChild!.textContent = 'Revenue';
      if (legend[1]) legend[1].lastChild!.textContent = 'Expenses';
      if (legend[2]) legend[2].lastChild!.textContent = 'Net';
      const chart = flow.querySelector('svg.ch');
      if (chart) chart.outerHTML = cashChart(view.months);
    }
    if (aging) {
      text(aging.querySelector('header p'), `${compact(view.receivable)} owed by customers`);
      const bar = aging.querySelector('header + div');
      if (bar) bar.querySelectorAll('i').forEach((seg, i) => { (seg as HTMLElement).style.flex = String(view.buckets[i]?.amount || 0) || '0'; });
      if (bar && !view.receivable) (bar as HTMLElement).style.background = '#EFEDE6';
      aging.querySelectorAll('.mini > div').forEach((line, i) => {
        const b = view.buckets[i];
        if (!b) return;
        text(line.querySelector('strong'), compact(b.amount));
        text(line.querySelectorAll('span')[1], `${view.shares[i]}%`);
      });
      const [remind, customers] = [...aging.querySelectorAll('button')] as HTMLButtonElement[];
      if (remind) remind.onclick = () => go(links.receivables);
      if (customers) customers.onclick = () => go(links.receivables.replace(/\?.*$/, ''));
    }

    /* Month-end close and recent finance activity. */
    const [close, recent] = rows[2]?.querySelectorAll(':scope > article.pn') ?? [];
    if (close) {
      const p = view.period;
      const done = new Set((p?.checklist ?? []).map(c => c.task));
      const count = closeChecklist.filter(c => done.has(c.id)).length;
      const pct = Math.round((count / closeChecklist.length) * 100);
      text(close.querySelector('header p'), p ? `${p.name} · ${count} of ${closeChecklist.length} done` : 'No open month period');
      const box = close.querySelector('header + div');
      if (box) {
        const svg = box.querySelector('svg.rg');
        if (svg) svg.outerHTML = ring(pct);
        const note = box.querySelector(':scope > div');
        set(note, p ? `Close on <strong style="color:#252525">${esc(longDay(p.endDate))}</strong><br>${closeChecklist.length - count} task${closeChecklist.length - count === 1 ? '' : 's'} left`
          : 'Create the month in<br><strong style="color:#252525">Reports &amp; Statements</strong>');
      }
      set(close.querySelector('ul.ls'), closeChecklist.map(c => {
        const hit = p?.checklist?.find(x => x.task === c.id);
        return `<li><span class="li ${hit ? 'ok' : 'at'}">${hit ? ICON.check : ICON.clock}</span><div class="lt"><strong>${esc(c.label)}</strong><small>${hit ? `Done${hit.checkedBy ? ' by ' + esc(hit.checkedBy) : ''}` : p ? `Due ${esc(dayMon(p.endDate))}` : 'Not started'}</small></div></li>`;
      }).join(''));
      (close as HTMLElement).style.cursor = 'pointer';
      (close as HTMLElement).onclick = () => go(links.close);
    }
    if (recent) {
      const list = (data.activity ?? []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
      const all = recent.querySelector('a.va') as HTMLElement | null;
      if (all) { all.style.cursor = 'pointer'; all.onclick = () => go(links.activity); }
      set(recent.querySelector('tbody'), list.length ? list.map(a => {
        const posted = a.id.startsWith('JOURNAL:');
        return `<tr><td>${esc(dayMon(a.date))}</td><td>${esc(a.type)}</td><td>${esc(clip(posted ? a.id.slice(8) : a.description, 22))}</td><td>${esc(clip(a.details || a.department || a.user || '—', 18))}</td><td class="r">${esc(whole(a.amount || 0))}</td><td><span class="pill ${posted ? 'in' : 'nu'}">${posted ? 'Posted' : 'Recorded'}</span></td></tr>`;
      }).join('') : `<tr><td colspan="6">${loading ? 'Loading…' : 'No finance activity recorded yet'}</td></tr>`);
    }

    /* Upcoming deadlines (next 14 days) and the Finance department's own budget. */
    const [deadlines, snap] = rows[3]?.querySelectorAll(':scope > article.pn') ?? [];
    if (deadlines) {
      const items = [
        ...view.ap.filter(i => i.dueDate && i.dueDate <= view.twoWeeks).map(i => ({ date: i.dueDate, title: `Supplier bill ${i.invoiceNo}`, sub: `${i.supplierName || 'Supplier'} · ${compact(i.balance)}` })),
        ...(data.calendar ?? []).filter(e => e.date >= today && e.date <= view.twoWeeks && e.status !== 'Completed').map(e => ({ date: e.date, title: e.title, sub: `${e.type}${e.amount ? ' · ' + compact(e.amount) : ''}` })),
        ...(view.period && view.period.endDate <= view.twoWeeks ? [{ date: view.period.endDate, title: `Month-end close · ${view.period.name}`, sub: 'Checklist and close' }] : []),
      ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
      const all = deadlines.querySelector('a.va') as HTMLElement | null;
      if (all) { all.style.cursor = 'pointer'; all.onclick = () => go(links.calendar); }
      set(deadlines.querySelector('ul.dlx'), items.length ? items.map(d => {
        const n = days(today, d.date);
        const tone = n <= 1 ? 'cr' : n <= 5 ? 'at' : '';
        const when = n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`;
        return `<li><span class="dd ${tone}"><small>${MON[Number(d.date.slice(5, 7)) - 1].toUpperCase()}</small><b>${Number(d.date.slice(8, 10))}</b></span><div class="tx"><b>${esc(d.title)}</b><small>${esc(d.sub)}</small></div><span class="pill ${tone || 'nu'}">${when}</span></li>`;
      }).join('') : `<li><div class="tx"><b>${loading ? 'Loading…' : 'Nothing due in the next 14 days'}</b><small>${loading ? '' : 'Supplier bills, Finance calendar and month-end'}</small></div></li>`);
    }
    if (snap) {
      const f = view.financeTotals;
      const used = f.allocated ? Math.round((f.spent / f.allocated) * 100) : 0;
      const committedPct = f.allocated ? (f.committed / f.allocated) * 100 : 0;
      text(snap.querySelector('header p'), `Finance department · fiscal year ${year}`);
      const pill = snap.querySelector('header .pill');
      if (pill) {
        const over = f.available < 0;
        pill.className = `pill ${!view.hasFinanceBudget ? 'nu' : over ? 'cr' : used >= 90 ? 'at' : 'ok'}`;
        pill.textContent = !view.hasFinanceBudget ? 'No budget' : over ? 'Over budget' : used >= 90 ? 'Near limit' : 'On track';
      }
      set(snap.querySelector('.big'), view.hasFinanceBudget ? `${esc(compact(f.spent))} <small>spent of ${esc(compact(f.allocated))} approved</small>` : `— <small>no Finance budget for ${year}</small>`);
      const segs = snap.querySelectorAll('.bar i');
      if (segs[0]) (segs[0] as HTMLElement).style.width = `${Math.min(100, used)}%`;
      if (segs[1]) (segs[1] as HTMLElement).style.width = `${Math.max(0, Math.min(100 - Math.min(100, used), committedPct))}%`;
      const k = snap.querySelectorAll('.k b');
      text(k[0], `${used}%`); text(k[1], compact(f.committed)); text(k[2], compact(f.available));
      text(snap.querySelector('.ft span'), view.hasFinanceBudget ? `${utilisation(f)}% used or committed` : 'Add it in Budgets');
      const open = snap.querySelector('.ft a.va') as HTMLElement | null;
      if (open) { open.style.cursor = 'pointer'; open.onclick = () => go(links.budget); }
    }

    text(main.querySelector('p.foot'), !canViewFinance ? 'FAC 360 Enterprise ERP' : data.loadedAt ? `Live figures · updated ${data.loadedAt} · FAC 360 Enterprise ERP` : 'Loading live figures · FAC 360 Enterprise ERP');

    const click = (e: Event) => {
      const target = (e.target as HTMLElement).closest('[data-href]') as HTMLElement | null;
      if (target) { e.stopPropagation(); go(target.dataset.href || ''); }
    };
    main.addEventListener('click', click);
    return () => main.removeEventListener('click', click);
  }, [view, data, year, years, setYear, pending, links, onQuickAction, today, exportReport, canViewFinance]);

  return <ProtoView css={page.css} html={page.html} label={page.label} onRoot={onRoot} />;
}
