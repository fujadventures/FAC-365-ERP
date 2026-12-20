'use client';

import { useEffect, useRef } from 'react';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { useERP } from '@/context/ERPContext';
import {
  attendanceHeatmap, workforceByDepartment, leaveTakenByType,
  onLeaveToday, upcomingDeadlines, teamOnDuty, type HrDocument,
} from '@/lib/hr-dashboard';
import { expiringVisas } from '@/lib/hr-editing';
import type { Employee, AttendanceRecord, LeaveRequest } from '@/types';

interface Props {
  employees?: any[];
  attendance?: any[];
  leaves?: any[];
  serviceRequests?: any[];
  jobs?: any[];
  documents?: any[];
  budgets?: any[];
  actions?: any[];
}

const DubaiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const aed = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `AED ${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e3) return `AED ${Math.round(n / 1e3)}K`;
  return `AED ${Math.round(n).toLocaleString('en-AE')}`;
};
const plural = (n: number, w: string) => `${n.toLocaleString('en-AE')} ${w}${n === 1 ? '' : 's'}`;
const band = (p: number) => (p >= 95 ? 5 : p >= 92 ? 4 : p >= 89 ? 3 : p >= 80 ? 2 : 1);
const shortLeave = (t: string) => t.replace(/\s+Leave$/i, '');
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

export default function HrDashboardV2(props: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const { deptBudgets } = useERP();
  const budgets = (props.budgets && props.budgets.length ? props.budgets : deptBudgets) || [];

  const employees = (props.employees || []) as Employee[];
  const attendance = (props.attendance || []) as AttendanceRecord[];
  const leaves = (props.leaves || []) as LeaveRequest[];
  const serviceRequests = props.serviceRequests || [];
  const jobs = props.jobs || [];
  const documents = (props.documents || []) as HrDocument[];
  const actions = props.actions || [];

  useEffect(() => {
    const replaceSample = (text: string) => {
      let out = text;
      out = out.replace(/\b\d{1,3}%/g, '—');
      out = out.replace(/\b\d+\s?(?:d|days|h|hours)\b/g, '—');
      out = out.replace(/\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '—');
      out = out.replace(/\bAED\s?[\d.,]+[KkMm]?\b/g, '—');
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
      if (!root || !root.querySelector('article.pn')) return false;

      // 1. wipe sample tokens first
      walk(root);

      const today = DubaiToday();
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
        }
      };
      const panel = (title: string) =>
        [...root.querySelectorAll('article.pn')].find(a => (a.querySelector('h3')?.textContent || '').trim() === title) || null;

      // ---- KPI tiles ----
      const active = employees.filter(e => e.status === 'Active');
      const todays = attendance.filter(r => r.date === today);
      const present = todays.filter(r => r.status === 'Present' || r.status === 'Late').length;
      const presentPct = active.length ? Math.round((present / active.length) * 100) : 0;
      const onLeave = onLeaveToday(leaves, today);
      const openJobs = jobs.filter(j => ['Open', 'Active', 'Published'].includes(j.status)).length;
      const leaveWaiting = leaves.filter(l => l.status === 'Pending').length;
      const serviceWaiting = serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved').length;
      const visas30 = expiringVisas(documents.map(d => ({ ...d })), today, 30);

      setTile('Employees', String(employees.length), `${active.length} active`);
      setTile('Present today', todays.length ? `${presentPct}%` : '—', todays.length ? `${present} of ${active.length} checked in` : 'No check-ins yet today');
      setTile('On leave', String(onLeave.length), 'Approved leave today');
      setTile('Open vacancies', String(openJobs), plural(jobs.length, 'posting'));
      setTile('Requests waiting', String(leaveWaiting + serviceWaiting), `${leaveWaiting} leave · ${serviceWaiting} HR`);
      setTile('Visas expiring', String(visas30.length), 'Next 30 days');

      // ---- Attendance by day heatmap ----
      const heat = attendanceHeatmap(attendance, today, 6);
      const heatPanel = panel('Attendance by day');
      if (heatPanel) {
        const cells = [...heatPanel.querySelectorAll('.cell')];
        const flat = heat.weeks.flatMap(w => w.days);
        cells.forEach((cell, idx) => {
          const d = flat[idx];
          if (!d) return;
          cell.textContent = d.pct === null ? '—' : `${d.pct}%`;
          if (d.pct !== null) cell.setAttribute('data-b', String(band(d.pct)));
          else cell.removeAttribute('data-b');
        });
        const rowHeaders = [...heatPanel.querySelectorAll('[role="rowheader"]')];
        rowHeaders.forEach((rh, idx) => {
          if (heat.weeks[idx]) rh.textContent = heat.weeks[idx].label;
        });
      }

      // ---- Workforce donut ----
      const workforce = workforceByDepartment(employees, 4);
      const activeTotal = workforce.reduce((n, r) => n + r.count, 0);
      const wfPanel = panel('Workforce');
      if (wfPanel) {
        const svg = wfPanel.querySelector('svg.dn');
        if (svg) {
          const texts = svg.querySelectorAll('text');
          if (texts[0]) texts[0].textContent = String(activeTotal);
          const C = 2 * Math.PI * 69;
          const segs = [...svg.querySelectorAll('circle')].filter(c => c.getAttribute('stroke') !== '#EFEDE6' && c.getAttribute('fill') === 'none');
          let off = 0;
          const counts = workforce.map(r => r.count);
          const total = counts.reduce((a, b) => a + b, 0) || 1;
          segs.forEach((circle, i) => {
            const cnt = counts[i] || 0;
            const len = (cnt / total) * C;
            circle.setAttribute('strokeDasharray', `${Math.max(0, len - (counts.length > 1 ? 1.2 : 0))} ${C}`);
            circle.setAttribute('strokeDashoffset', String(-off));
            off += len;
          });
        }
        const mini = wfPanel.querySelector('.mini');
        if (mini) {
          const rows = [...mini.querySelectorAll('div')];
          rows.forEach((row, i) => {
            const r = workforce[i];
            if (!r) { (row as HTMLElement).style.display = 'none'; return; }
            (row as HTMLElement).style.display = '';
            const span = row.querySelector('span');
            const strong = row.querySelector('strong');
            if (span) span.textContent = r.label;
            if (strong) strong.textContent = String(r.count);
            const iEl = row.querySelector('i');
            if (iEl) {
              const colors = ['#004D72', '#A75623', '#4A4A33', '#D3D1C5'];
              (iEl as HTMLElement).style.background = colors[i % colors.length];
            }
          });
        }
        const sub = wfPanel.querySelector('.ph p');
        if (sub) sub.textContent = 'By department';
      }

      // ---- Leave taken this year (rings) ----
      const fy = Number(today.slice(0, 4));
      const lt = leaveTakenByType(leaves, `${fy}-06-30`);
      const leaveTotal = lt.reduce((n, r) => n + r.days, 0);
      const ltPanel = panel('Leave taken this year');
      if (ltPanel) {
        const rgcs = [...ltPanel.querySelectorAll('.rgc')];
        rgcs.forEach((rgc, i) => {
          const r = lt[i];
          if (!r) { (rgc as HTMLElement).style.display = 'none'; return; }
          (rgc as HTMLElement).style.display = '';
          const strong = rgc.querySelector('strong');
          const span = rgc.querySelector('span');
          if (strong) strong.textContent = shortLeave(r.type);
          if (span) span.textContent = `${r.days}​ ${r.days === 1 ? 'day' : 'days'}`;
          const svg = rgc.querySelector('svg.rg');
          if (svg) {
            const pct = leaveTotal ? Math.round((r.days / leaveTotal) * 100) : 0;
            const circles = svg.querySelectorAll('circle');
            if (circles[1]) {
              const C = 2 * Math.PI * 20;
              circles[1].setAttribute('strokeDasharray', `${(pct / 100) * C} ${C}`);
            }
            const text = svg.querySelector('text');
            if (text) text.textContent = `${pct}%`;
          }
        });
        const h3 = ltPanel.querySelector('h3');
        if (h3) h3.textContent = fy === Number(today.slice(0, 4)) ? 'Leave taken this year' : `Leave taken in ${fy}`;
      }

      // ---- Leave requests list ----
      const lrPanel = panel('Leave requests');
      if (lrPanel) {
        const list = lrPanel.querySelector('ul.ls');
        const template = list?.querySelector('li')?.cloneNode(true) as HTMLElement | null;
        if (list && template) {
          const sorted = [...leaves].sort((a, b) => Number(b.status === 'Pending') - Number(a.status === 'Pending') || String(b.from).localeCompare(String(a.from)));
          const rows = sorted.slice(0, 4);
          if (rows.length) {
            list.replaceChildren(...rows.map(l => {
              const li = template.cloneNode(true) as HTMLElement;
              const avc = li.querySelector('.avc');
              if (avc) {
                (avc as HTMLElement).style.background = '#004D72';
                avc.textContent = initials(l.empName || '?');
              }
              const strong = li.querySelector('.lt strong, strong');
              if (strong) strong.textContent = l.empName;
              const small = li.querySelector('.lt small, small');
              if (small) small.textContent = [shortLeave(l.type), `${Number(l.days) || 0}​ ${Number(l.days) === 1 ? 'day' : 'days'}`, l.dept].filter(Boolean).join(' · ');
              const pill = li.querySelector('.tg');
              if (pill) pill.textContent = l.status;
              return li;
            }));
          } else {
            list.replaceChildren();
            const empty = document.createElement('li');
            empty.textContent = 'No leave requests.';
            empty.style.fontSize = '12px';
            empty.style.color = '#6B6464';
            list.append(empty);
          }
        }
        const sub = lrPanel.querySelector('.ph p');
        const waiting = leaves.filter(l => l.status === 'Pending').length;
        if (sub) sub.textContent = waiting ? `${waiting} waiting` : 'This month';
      }

      // ---- Upcoming deadlines list ----
      const dlPanel = panel('Upcoming deadlines');
      if (dlPanel) {
        const list = dlPanel.querySelector('ul.dlx') ?? dlPanel.querySelector('ul.ls');
        const template = list?.querySelector('li')?.cloneNode(true) as HTMLElement | null;
        const dls = upcomingDeadlines({ employees, leaves, documents }, today, 14).slice(0, 4);
        if (list && template) {
          if (dls.length) {
            list.replaceChildren(...dls.map(d => {
              const li = template.cloneNode(true) as HTMLElement;
              const dd = li.querySelector('.dd');
              if (dd) {
                const sm = dd.querySelector('small');
                const b = dd.querySelector('b');
                if (sm) sm.textContent = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(d.date.slice(5, 7)) - 1];
                if (b) b.textContent = String(Number(d.date.slice(8, 10)));
              }
              const txB = li.querySelector('.tx b, .tx strong');
              if (txB) txB.textContent = d.title;
              const txS = li.querySelector('.tx small');
              if (txS) txS.textContent = d.who || '—';
              const pill = li.querySelector('.tg, .pill');
              if (pill) pill.textContent = d.daysLeft === 0 ? 'Today' : `${d.daysLeft}​ ${d.daysLeft === 1 ? 'day' : 'days'}`;
              return li;
            }));
          } else {
            list.replaceChildren();
            const empty = document.createElement('li');
            empty.textContent = 'Nothing due in the next 14 days.';
            empty.style.fontSize = '12px';
            empty.style.color = '#6B6464';
            list.append(empty);
          }
        }
      }

      // ---- Budget snapshot ----
      const hrBudgets = budgets.filter(b => {
        const dep = String(b.department || '').toLowerCase();
        return (dep === 'hr' || dep.includes('human resource')) && Number(b.fiscalYear) === fy;
      });
      const allocated = hrBudgets.reduce((s: number, b: any) => s + (Number(b.totalAllocated) || 0), 0);
      const spent = hrBudgets.reduce((s: number, b: any) => s + (Number(b.usedAmount) || 0), 0);
      const committed = hrBudgets.reduce((s: number, b: any) => s + (Number(b.pendingAmount) || 0), 0);
      const left = hrBudgets.reduce((s: number, b: any) => s + (Number(b.remainingAmount) || (Number(b.totalAllocated) - Number(b.usedAmount) - Number(b.pendingAmount)) || 0), 0);
      const snap = root.querySelector('article.pn.bs') as HTMLElement | null;
      if (snap) {
        const big = snap.querySelector('.big');
        if (big) {
          big.textContent = aed(spent) + ' ';
          const small = document.createElement('small');
          small.textContent = allocated ? `spent of ${aed(allocated)} approved` : 'no approved budget recorded';
          big.append(small);
        }
        const bars = snap.querySelectorAll('.bar i');
        if (bars[0]) (bars[0] as HTMLElement).style.width = `${allocated ? Math.min(100, (spent / allocated) * 100) : 0}%`;
        if (bars[1]) (bars[1] as HTMLElement).style.width = `${allocated ? Math.min(100, (committed / allocated) * 100) : 0}%`;
        const values = snap.querySelectorAll('.k div b');
        setText(values[0] ?? null, allocated ? `${Math.round((spent / allocated) * 100)}%` : '—');
        setText(values[1] ?? null, allocated ? aed(committed) : '—');
        setText(values[2] ?? null, allocated ? aed(left) : '—');
        const pill = snap.querySelector('.ph .pill, .ph .tg');
        if (pill) {
          if (!allocated) { pill.textContent = 'No budget'; (pill as HTMLElement).className = 'pill nu'; }
          else {
            const pct = (spent / allocated) * 100;
            pill.textContent = pct > 100 ? 'Over budget' : pct > 85 ? 'Near limit' : 'On track';
            (pill as HTMLElement).className = pct > 100 ? 'pill cr' : pct > 85 ? 'pill at' : 'pill ok';
          }
        }
        const footNote = snap.querySelector('.ft span');
        if (footNote) footNote.textContent = allocated ? `Human Resources · ${fy}` : 'No Human Resources budget for this year';
      }

      // ---- Team on duty today ----
      const duty = teamOnDuty(attendance, leaves, employees, today);
      const dutyPanel = panel('Team on duty today');
      if (dutyPanel) {
        const grps = [...dutyPanel.querySelectorAll('.grp')];
        grps.forEach((grp, i) => {
          const g = duty[i];
          if (!g) { (grp as HTMLElement).style.display = 'none'; return; }
          (grp as HTMLElement).style.display = '';
          const b = grp.querySelector('.gl2 b, .gl b');
          const small = grp.querySelector('.gl2 small, .gl small');
          if (b) { (b as HTMLElement).style.color = { present: '#4A4A33', late: '#A75623', halfDay: '#004D72', onLeave: '#A75623', absent: '#8E2A1F' }[g.key] || '#252525'; b.textContent = String(g.people.length); }
          const labelMap: Record<string, string> = { present: 'In office', late: 'Late', halfDay: 'Half day', onLeave: 'On leave', absent: 'Absent' };
          if (small) small.textContent = labelMap[g.key] || g.label;
          const stack = grp.querySelector('.stack');
          if (stack) {
            const spans = [...stack.querySelectorAll('span')].filter(s => !s.classList.contains('more'));
            spans.forEach(s => (s as HTMLElement).style.display = 'none');
            g.people.slice(0, 5).forEach((p, idx) => {
              const sp = spans[idx];
              if (sp) {
                (sp as HTMLElement).style.display = '';
                (sp as HTMLElement).style.background = '#004D72';
                sp.textContent = p.initials;
                sp.setAttribute('title', p.name);
              }
            });
            const more = stack.querySelector('.more');
            if (more) {
              if (g.people.length > 5) {
                (more as HTMLElement).style.display = '';
                more.textContent = `+${g.people.length - 5}`;
              } else {
                (more as HTMLElement).style.display = 'none';
              }
            }
          }
        });
        const sub = dutyPanel.querySelector('.ph p');
        if (sub) sub.textContent = `All staff · ${active.length}`;
      }

      // ---- Alert (visas expiring within 7 days) ----
      const visas7 = expiringVisas(documents.map(d => ({ ...d })), today, 7).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      const alertEl = root.querySelector('.alert') as HTMLElement | null;
      if (alertEl) {
        if (visas7.length === 0) {
          alertEl.style.display = 'none';
        } else {
          alertEl.style.display = '';
          const strong = alertEl.querySelector('strong');
          const spanT = alertEl.querySelector('.t');
          const first = visas7[0];
          const name = first.empName || first.employeeName || '';
          const days = Math.round((Date.parse(first.expiryDate) - Date.parse(today)) / 86400000);
          const when = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days}​ days`;
          if (strong) strong.textContent = visas7.length === 1 ? `1 visa expires ${when}` : `${visas7.length} visas expire within 7 days`;
          const visaTail = visas7.length > 1 ? ` and ${visas7.length - 1} more` : '';
          const visaPhrase = name ? `${name}${visaTail} — renew before the expiry date` : 'Renew before the expiry date';
          if (spanT) spanT.textContent = `· ${visaPhrase}`;
        }
      }

      // ---- Needs my action ----
      const actionHeader = root.querySelector('.act .ah small');
      if (actionHeader) {
        const n = actions.length;
        (actionHeader as HTMLElement).textContent = `${n} ${n === 1 ? 'item' : 'items'} waiting for you`;
      }
      const actPanel = root.querySelector('.pn.act') as HTMLElement | null;
      if (actPanel) {
        const grid = actPanel.querySelector('.grid') as HTMLElement | null;
        const template = grid?.querySelector('.ai2')?.cloneNode(true) as HTMLElement | null;
        if (grid && template) {
          if (actions.length) {
            actPanel.style.display = '';
            grid.replaceChildren(...actions.slice(0, 4).map(a => {
              const el = template.cloneNode(true) as HTMLElement;
              const li = el.querySelector('.li');
              if (li) li.className = `li ${a.tone}`;
              const b = el.querySelector('b');
              if (b) b.textContent = a.title;
              const sm = el.querySelector('small');
              if (sm) sm.textContent = a.detail;
              const btn = el.querySelector('button');
              if (btn) {
                btn.textContent = a.button;
                btn.className = `hb ${a.primary ? 'hb-p' : 'hb-s'} hb-xs`;
              }
              return el;
            }));
          } else {
            actPanel.style.display = 'none';
          }
        }
      }

      // ---- Footer ----
      const foot = root.querySelector('.foot');
      if (foot) foot.textContent = 'FAC 360 Enterprise ERP · Human Resources';
    };

    let tries = 0;
    const timer = setInterval(() => {
      if (attempt() || ++tries > 40) clearInterval(timer);
    }, 50);
    attempt();
    return () => clearInterval(timer);
  }, [employees, attendance, leaves, serviceRequests, jobs, documents, budgets, actions]);

  return (
    <div ref={wrap}>
      <ProtoDashboard module="hr" />
    </div>
  );
}
