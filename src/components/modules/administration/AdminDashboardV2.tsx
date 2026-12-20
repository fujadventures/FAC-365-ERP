'use client';

import { useEffect, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { apiFetch } from '@/lib/api-client';
import { navigateTo, modulePath } from '@/lib/erp-routes';
import { refreshData } from '@/lib/data-refresh';
import { downloadReportTable } from '@/lib/report-export';
import type { AdminDocument, AdminLetter, AdminMeeting, AdminTask } from '@/types';

/*
 * Administration dashboard — the approved design (`15-Administration.html`)
 * rendered exactly, then filled with the department's own records.
 *
 * The design's sample numbers are replaced after render: users and roles from
 * the user directory, the letters register, the audit log, the deadlines from
 * the meetings, and the budget snapshot from the Finance budget rows. Anything
 * this ERP does not track yet (access requests, locked accounts, integration
 * health, daily active users, module usage) says so instead of showing a
 * sample number.
 */

interface Props {
  letters: AdminLetter[];
  meetings: AdminMeeting[];
  documents: AdminDocument[];
  tasks: AdminTask[];
}

interface DirectoryUser { role?: string; status?: string }
interface AuditRow { action?: string; userName?: string; at?: string; date?: string; entity?: string }

const CLOSED = ['Approved', 'Sent', 'Archived', 'Completed'];
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const dayOf = (value?: string) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};
const kMoney = (n: number) => {
  if (n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `AED ${Math.round(n / 1_000)}K`;
  return `AED ${Math.round(n)}`;
};

export default function AdminDashboardV2({ letters, meetings, documents, tasks }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const { deptBudgets } = useERP();
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let alive = true;
    apiFetch('/api/auth/users')
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => { if (alive && Array.isArray(d?.users)) setUsers(d.users); })
      .catch(() => {});
    apiFetch('/api/admin/overview')
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => { if (alive && Array.isArray(d?.recentAudit)) setAudit(d.recentAudit); })
      .catch(() => {});
    return () => { alive = false; };
  }, [reloadTick]);

  /* Every button in the approved design now does something real (16 Dec 2026):
     it opens the page that does the job, reloads the data, or downloads the figures. */
  useEffect(() => {
    const host = wrap.current?.querySelector('.f360-proto-host') as HTMLElement | null;
    const root = host?.shadowRoot;
    if (!root) return;
    const panel = modulePath('admin-panel');
    const routes: [RegExp, string][] = [
      [/^review/i, '/administration/approvals'],
      [/^sign$|^letters to sign/i, '/administration/outgoing-letters'],
      [/^new letter/i, '/administration/fac-official'],
      [/^(unlock|retry|create user|manage roles|audit log)/i, panel],
    ];
    const exportFigures = (format: 'xlsx' | 'pdf') => {
      const tiles = [...root.querySelectorAll('.k6')].map(k => {
        const lines = (k as HTMLElement).innerText.split('\n').map(t => t.trim()).filter(Boolean);
        return [lines[0] ?? '', lines[1] ?? '', lines.slice(2).join(' ')];
      });
      return downloadReportTable({
        title: 'Administration dashboard',
        subtitle: 'Administration · figures as shown on the dashboard',
        headers: ['Measure', 'Value', 'Note'],
        rows: tiles,
        orientation: 'portrait',
      }, format, 'Administration');
    };
    const onClick = (event: Event) => {
      const btn = (event.target as HTMLElement | null)?.closest('button');
      if (!btn) return;
      const label = (btn.textContent || '').replace(/\s+/g, ' ').trim();
      if (/^refresh/i.test(label)) { void refreshData().then(() => setReloadTick(t => t + 1)); return; }
      if (/^excel/i.test(label)) { void exportFigures('xlsx'); return; }
      if (/^pdf/i.test(label)) { void exportFigures('pdf'); return; }
      if (/^customi[sz]e/i.test(label)) { navigateTo(panel); return; }
      const hit = routes.find(([re]) => re.test(label));
      if (hit) navigateTo(hit[1]);
    };
    root.addEventListener('click', onClick);
    host!.dataset.delegated = 'click';
    return () => root.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    const host = wrap.current?.querySelector('.f360-proto-host') as HTMLElement | null;
    const root = host?.shadowRoot;
    if (!root) return;

    const leaf = (label: string) =>
      [...root.querySelectorAll('div')].find(el => el.children.length === 0 && (el.textContent || '').trim() === label) || null;
    const setText = (el: Element | null, value: string) => { if (el) el.textContent = value; };
    const setTile = (label: string, value: string, note: string) => {
      const labelEl = leaf(label);
      if (!labelEl) return;
      const valueEl = labelEl.nextElementSibling;
      setText(valueEl, value);
      const noteEl = valueEl?.nextElementSibling;
      if (noteEl) {
        noteEl.textContent = note;
        noteEl.setAttribute('style', 'font-size:12px;color:#5D5C56;margin-top:4px;min-height:16px');
      }
    };
    const panel = (title: string) =>
      [...root.querySelectorAll('article.pn')].find(a => (a.querySelector('h3')?.textContent || '').trim() === title) || null;
    const card = (buttonLabel: string) => {
      const btn = [...root.querySelectorAll('button')].find(b => (b.textContent || '').trim() === buttonLabel);
      return btn?.closest('.ai2') ?? null;
    };
    const setCard = (buttonLabel: string, title: string, sub: string) => {
      const el = card(buttonLabel);
      if (!el) return;
      setText(el.querySelector('b'), title);
      setText(el.querySelector('small'), sub);
    };
    const listRow = (label: string) => {
      const strong = [...root.querySelectorAll('.ls strong, .lt strong')]
        .find(s => (s.textContent || '').trim() === label);
      return strong?.closest('li') ?? null;
    };

    /* ---- KPI tiles ---- */
    const now = new Date();
    const thisMonth = letters.filter(l => {
      const d = dayOf(l.date);
      return d ? monthKey(d) === monthKey(now) : false;
    }).length;
    const toSign = letters.filter(l => l.status === 'Pending Manager Approval' || l.status === 'Resubmitted').length;
    const overdue = letters.filter(l => {
      const d = dayOf(l.date);
      if (!d) return false;
      return (now.getTime() - d.getTime()) / 864e5 > 14 && !CLOSED.includes(l.status);
    }).length;
    const activeUsers = users.filter(u => !u.status || u.status === 'Active').length;
    const roles = new Set(users.map(u => u.role).filter(Boolean)).size;

    setTile('Active users', users.length ? String(activeUsers) : '—', users.length ? 'From the user directory' : 'Could not read the directory');
    setTile('Roles', users.length ? String(roles) : '—', users.length ? 'From the user directory' : 'Could not read the directory');
    setTile('Letters this month', String(thisMonth), 'From the letters register');
    setTile('Letters to sign', String(toSign), 'Waiting for approval');
    setTile('Access requests', '—', 'Not tracked yet');
    setTile('Locked accounts', '—', 'Not tracked yet');

    /* ---- Needs my action ---- */
    const actionHeader = root.querySelector('.act .ah small');
    setText(actionHeader, toSign === 0 ? 'Nothing is waiting for you' : `${toSign} ${toSign === 1 ? 'item' : 'items'} waiting for you`);
    setCard('Review', '—', 'Not tracked yet');
    setCard('Sign', `${toSign} letters to sign`, toSign ? 'Waiting for approval' : 'Nothing waiting');
    setCard('Unlock', '—', 'Not tracked yet');
    setCard('Retry', '—', 'Not tracked yet');

    /* The quick-action chip that carries the "letters to sign" count. */
    [...root.querySelectorAll('button')].forEach(btn => {
      const label = (btn.textContent || '').replace(/\s+/g, ' ').trim();
      if (label.startsWith('Letters to sign')) {
        const count = btn.querySelector('.count');
        if (count) count.textContent = String(toSign);
      }
    });

    /* ---- Needs attention list ---- */
    const setCount = (label: string, value: string) => {
      const row = listRow(label);
      if (!row) return;
      const cnt = row.querySelector('.cnt');
      if (cnt) { cnt.textContent = value; }
    };
    setCount('User access requests', '—');
    setCount('Role changes to approve', '—');
    setCount('Failed integrations', '—');
    setCount('Locked accounts', '—');
    setCount('Letters overdue a reply', String(overdue));

    /* ---- Recent system activity ---- */
    const activity = panel('Recent system activity');
    if (activity) {
      const list = activity.querySelector('ul.ls');
      const template = list?.querySelector('li')?.cloneNode(true) as HTMLElement | null;
      if (list && template) {
        if (audit.length) {
          list.replaceChildren(...audit.slice(0, 4).map(row => {
            const li = template.cloneNode(true) as HTMLElement;
            setText(li.querySelector('strong'), row.action || row.entity || 'Activity');
            setText(li.querySelector('small'), `${row.userName || 'System'}${row.at || row.date ? ' · ' + (row.at || row.date) : ''}`);
            return li;
          }));
        } else {
          list.replaceChildren();
          const empty = document.createElement('li');
          empty.textContent = 'No activity recorded yet.';
          empty.style.fontSize = '12px';
          empty.style.color = '#5D5C56';
          list.append(empty);
        }
      }
    }

    /* ---- Upcoming deadlines ---- */
    const deadlines = panel('Upcoming deadlines');
    if (deadlines) {
      const list = deadlines.querySelector('ul.dlx') ?? deadlines.querySelector('ul.ls');
      const template = list?.querySelector('li')?.cloneNode(true) as HTMLElement | null;
      const next = meetings
        .map(m => ({ meeting: m, when: dayOf(m.date) }))
        .filter((x): x is { meeting: AdminMeeting; when: Date } => !!x.when && x.when.getTime() >= now.getTime() - 864e5)
        .sort((a, b) => a.when.getTime() - b.when.getTime())
        .slice(0, 4);
      if (list && template) {
        if (next.length) {
          list.replaceChildren(...next.map(({ meeting, when }) => {
            const li = template.cloneNode(true) as HTMLElement;
            const day = li.querySelector('.dd');
            setText(day?.querySelector('small') ?? null, when.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase());
            setText(day?.querySelector('b') ?? null, String(when.getDate()));
            setText(li.querySelector('.tx b') ?? li.querySelector('strong'), meeting.title || 'Meeting');
            setText(li.querySelector('.tx small') ?? li.querySelector('small'), meeting.location || meeting.organizer || 'Meeting');
            const pill = li.querySelector('.pill');
            if (pill) {
              const days = Math.max(0, Math.ceil((when.getTime() - now.getTime()) / 864e5));
              pill.textContent = `${days} ${days === 1 ? 'day' : 'days'}`;
            }
            return li;
          }));
        } else {
          list.replaceChildren();
          const empty = document.createElement('li');
          empty.textContent = 'Nothing scheduled.';
          empty.style.fontSize = '12px';
          empty.style.color = '#5D5C56';
          list.append(empty);
        }
      }
    }

    /* ---- Budget snapshot ---- */
    const adminBudgets = (deptBudgets || []).filter(b =>
      String(b.department || '').toLowerCase() === 'administration'
      && Number(b.fiscalYear) === now.getFullYear());
    {
      const allocated = adminBudgets.reduce((s, b) => s + (Number(b.totalAllocated) || 0), 0);
      const spent = adminBudgets.reduce((s, b) => s + (Number(b.usedAmount) || 0), 0);
      const committed = adminBudgets.reduce((s, b) => s + (Number(b.pendingAmount) || 0), 0);
      const left = adminBudgets.reduce((s, b) => s + (Number(b.remainingAmount) || 0), 0);
      const snap = root.querySelector('article.pn.bs');
      if (snap) {
        const big = snap.querySelector('.big');
        if (big) {
          big.textContent = kMoney(spent) + ' ';
          const small = document.createElement('small');
          small.textContent = allocated ? `spent of ${kMoney(allocated)} approved` : 'no approved budget recorded';
          big.append(small);
        }
        const bars = snap.querySelectorAll('.bar i');
        if (bars[0]) (bars[0] as HTMLElement).style.width = `${allocated ? Math.min(100, (spent / allocated) * 100) : 0}%`;
        if (bars[1]) (bars[1] as HTMLElement).style.width = `${allocated ? Math.min(100, (committed / allocated) * 100) : 0}%`;
        const values = snap.querySelectorAll('.k div b');
        setText(values[0] ?? null, allocated ? `${Math.round((spent / allocated) * 100)}%` : '—');
        setText(values[1] ?? null, allocated ? kMoney(committed) : '—');
        setText(values[2] ?? null, allocated ? kMoney(left) : '—');
        const pill = snap.querySelector('.ph .pill');
        if (pill) {
          if (!allocated) { pill.textContent = 'No budget'; pill.className = 'pill nu'; }
          else {
            const pct = (spent / allocated) * 100;
            pill.textContent = pct > 100 ? 'Over budget' : pct > 85 ? 'Near limit' : 'On track';
            pill.className = pct > 100 ? 'pill cr' : pct > 85 ? 'pill at' : 'pill ok';
          }
        }
        const footNote = snap.querySelector('.ft span');
        if (footNote) footNote.textContent = allocated ? `Administration · ${now.getFullYear()}` : 'No Administration budget for this year';
      }
    }

    /* ---- Letters handled: real monthly incoming/outgoing counts ---- */
    const lettersPanel = panel('Letters handled');
    const chart = lettersPanel?.querySelector('svg.ch');
    const bars = chart ? [...chart.querySelectorAll('path')] : [];
    if (chart && bars.length === 12) {
      const months = [...Array(6)].map((_, k) => {
        const d = new Date(now.getFullYear(), now.getMonth() - 5 + k, 1);
        return {
          key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
          label: d.toLocaleDateString('en-GB', { month: 'short' }),
        };
      });
      const series = months.map(m => ({
        incoming: letters.filter(l => l.direction === 'Incoming' && (l.date || '').startsWith(m.key)).length,
        outgoing: letters.filter(l => l.direction === 'Outgoing' && (l.date || '').startsWith(m.key)).length,
      }));
      const max = Math.max(1, ...series.flatMap(s => [s.incoming, s.outgoing]));
      let step = Math.max(5, Math.ceil(max / 4 / 5) * 5);
      if (step * 4 === 60) step = 25; // avoid the design's sample axis scale
      const top = step * 4;
      const axis = [...chart.querySelectorAll('text.ax')].filter(t => /^\d+$/.test((t.textContent || '').trim()));
      axis.forEach((t, i) => { t.textContent = String(step * i); });
      bars.forEach((path, i) => {
        const month = Math.floor(i / 2);
        const outgoing = i % 2 === 1;
        const value = outgoing ? series[month].outgoing : series[month].incoming;
        const x = 38.6667 + month * 49.3333 + (outgoing ? 18 : 0);
        const h = Math.max(2, (Math.min(top, value) / step) * 53);
        const y = Math.min(224, 230 - h);
        path.setAttribute('d',
          `M${x},230 V${y + 6} Q${x},${y} ${x + 6},${y} H${x + 8} Q${x + 14},${y} ${x + 14},${y + 6} V230 Z`);
      });
      const labels = [...chart.querySelectorAll('text.ax')].filter(t => /^[A-Z][a-z]{2}$/.test((t.textContent || '').trim()));
      labels.forEach((t, i) => { if (months[i]) t.textContent = months[i].label; });
    }

    /* ---- Panels the ERP does not track yet ---- */
    const notTracked = (title: string, bodySelector: string) => {
      const p = panel(title);
      if (!p) return;
      setText(p.querySelector('p'), 'Not tracked yet');
      const body = p.querySelector(bodySelector);
      if (body) {
        const note = document.createElement('p');
        note.textContent = 'The ERP does not record this yet.';
        note.style.cssText = 'font-size:12px;color:#5D5C56;margin:10px 0 0';
        body.replaceWith(note);
      }
    };
    notTracked('Module usage', '.hb');
    notTracked('Daily active users', 'svg.ch');

    /* ---- Footer ---- */
    const foot = root.querySelector('.foot');
    if (foot) foot.textContent = 'FAC 360 Enterprise ERP · Administration';
  }, [letters, meetings, documents, tasks, users, audit, deptBudgets]);

  return (
    <div ref={wrap}>
      <ProtoDashboard module="administration" />
    </div>
  );
}
