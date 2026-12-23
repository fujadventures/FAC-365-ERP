'use client';

import { useEffect, useRef, useState } from 'react';
import ProtoView from '@/components/proto/ProtoView';
import * as proto from '@/components/proto/generated/hr-employees';
import { apiJson } from '@/lib/api-client';
import type { Employee } from '@/types';

interface Props {
  employees?: Employee[];
  onAdd?: () => void;
  /** Opens the employee's profile. */
  onOpen?: (employee: Employee) => void;
}

export default function HrEmployeesV2({ employees = [], onAdd, onOpen }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  // Only HR may count papers; everyone else sees that the count is not theirs.
  const [papers, setPapers] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    apiJson<{ papers: number }>('/api/hr/employee-profile?summary=1').then(d => { if (live) setPapers(d.papers); }).catch(() => { if (live) setPapers(null); });
    return () => { live = false; };
  }, [employees]);

  useEffect(() => {
    const replaceSample = (text: string) => {
      let out = text;
      out = out.replace(/\b\d{1,3}%/g, '—');
      out = out.replace(/\b\d+\s?(?:d|days|h|hours)\b/g, '—');
      out = out.replace(/\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '—');
      out = out.replace(/\bAED\s?[\d.,]+[KkMm]?\b/g, '—');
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
      if (!root || !root.querySelector('article.pn')) return false;

      // wipe sample tokens first
      walk(root);

      const leaf = (label: string) =>
        [...root.querySelectorAll('div')].find(el => el.children.length === 0 && (el.textContent || '').trim() === label) || null;
      const setTile = (label: string, value: string, note: string) => {
        const labelEl = leaf(label);
        if (!labelEl) return;
        const valueEl = labelEl.nextElementSibling;
        if (valueEl) valueEl.textContent = value;
        const noteEl = valueEl?.nextElementSibling;
        if (noteEl) noteEl.textContent = note;
      };

      const active = employees.filter(e => e.status === 'Active').length;
      const probation = employees.filter(e => e.probationEnd && new Date(e.probationEnd) >= new Date()).length;
      const uae = employees.filter(e => /uae|emirati/i.test(e.nationality || '')).length;
      setTile('Employees', String(employees.length), 'Total records');
      setTile('Active', String(active), 'On the roster');
      setTile('On Probation', String(probation), 'Within probation');
      setTile('Papers Expiring', papers === null ? '—' : String(papers), papers === null ? 'Seen by HR only' : 'Due within 60 days');
      setTile('UAE Nationals', String(uae), 'Emirati staff');

      // wire + Add Employee button
      const addBtn = [...root.querySelectorAll('button')].find(b => (b.textContent || '').trim() === '+ Add Employee');
      if (addBtn) (addBtn as HTMLElement).style.display = onAdd ? '' : 'none';
      if (addBtn && onAdd) {
        (addBtn as HTMLElement).onclick = (e) => { e.preventDefault(); onAdd(); };
      }
      const printBtn = [...root.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Print directory');
      if (printBtn) {
        (printBtn as HTMLElement).onclick = (e) => { e.preventDefault(); window.print(); };
      }

      // Real employees replace the prototype's sample people (audit A3, Dec 2026).
      const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
      const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
      const pill = (st: string) => `<span class="pill ${/active/i.test(st) ? 'ok' : 'at'}">${esc(st || '—')}</span>`;
      const fmtDate = (d: string) => { const t = d ? new Date(d) : null; return t && !isNaN(+t) ? t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; };
      const hue = (n: string) => [...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
      const stamp = employees.map(e => [e.id, e.name, e.dept, e.role, e.status, e.email, e.phone, e.join, e.visa, (e.avatar || '').length].join('|')).join('~');
      const face = (e: Employee) => /^data:image\//.test(e.avatar || '') ? `<img src="${esc(e.avatar)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : esc(initials(e.name));
      const depts = [...new Set(employees.map(e => e.dept).filter(Boolean))].sort();
      const folds = root.querySelector('.folds');
      if (folds && folds.getAttribute('data-real') !== stamp) {
        folds.setAttribute('data-real', stamp);
        folds.innerHTML = employees.length ? employees.map((e, i) => `<article class="fold" data-e="${i}" data-dept="${esc(e.dept)}" data-st="${esc(e.status)}"><div class="ftab" aria-hidden="true"></div><div class="fpro"><span class="fport" style="--h:${hue(e.name)}">${face(e)}</span><strong>${esc(e.name)}</strong><span class="fjob">${esc(e.role || '—')}</span><small>${esc(e.id)}</small></div><div class="fmeta"><span>${esc(e.dept || '—')}</span>${pill(e.status)}</div><div class="fcon"><span>${esc(e.email || '—')}</span><span>${esc(e.phone || '—')}</span></div><div class="facts"><button class="btn btn-secondary btn-xs" data-real-open="${i}">Open profile</button></div></article>`).join('') : '<p class="rnote in"><span>No employees yet. Use Add employee to create the first record.</span></p>';
        const head = folds.closest('article')?.querySelector('header p');
        if (head) head.textContent = `${employees.length} employees`;
        const dsel = folds.closest('article')?.querySelector('select[data-fd]');
        if (dsel) dsel.innerHTML = `<option value="">All departments (${employees.length})</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)} (${employees.filter(e => e.dept === d).length})</option>`).join('');
      }
      const reg = root.querySelector('[data-rt="empreg"]');
      const tbody = reg?.querySelector('tbody');
      if (reg && tbody && tbody.getAttribute('data-real') !== stamp) {
        tbody.setAttribute('data-real', stamp);
        tbody.innerHTML = employees.length ? employees.map((e, i) => `<tr data-real-open="${i}" tabindex="0"><td class="b"><span class="avs">${face(e)}</span>${esc(e.name)}</td><td class="ref">${esc(e.id)}</td><td>${esc(e.dept || '—')}</td><td>${esc(e.role || '—')}</td><td>—</td><td>${esc(fmtDate(e.join))}</td><td>${esc(e.visa || '—')}</td><td data-sc>${pill(e.status)}</td><td class="acts"></td></tr>`).join('') : '<tr><td colspan="9">No employees yet.</td></tr>';
        const p = reg.querySelector('header p'); if (p) p.textContent = `${employees.length} records`;
        const df = reg.querySelector('select[data-rf="Department"]'); if (df) df.innerHTML = '<option value="">All</option>' + depts.map(d => `<option>${esc(d)}</option>`).join('');
        const sf = reg.querySelector('select[data-rf="Status"]'); if (sf) sf.innerHTML = '<option value="">All</option>' + [...new Set(employees.map(e => e.status).filter(Boolean))].map(st => `<option>${esc(st)}</option>`).join('');
      }
      const org = root.querySelector('[data-rpane="emp2:Org chart"] dl');
      if (org) {
        const lead = (d: string) => employees.find(e => e.dept === d && /head|manager|director|chief/i.test(e.role || ''));
        org.innerHTML = depts.length ? depts.map(d => { const l = lead(d); const n = employees.filter(e => e.dept === d).length; return `<dt>${esc(d)}</dt><dd>${l ? esc(l.name) + ' · ' : ''}${n} staff</dd>`; }).join('') : '<dt>No employees</dt><dd>—</dd>';
        const btn = root.querySelector('[data-rpane="emp2:Org chart"] [data-toast]'); btn?.remove();
      }
      const emi = root.querySelector('[data-rpane="emp2:Emiratisation"] article');
      if (emi) {
        const pct = employees.length ? Math.round((uae / employees.length) * 1000) / 10 : 0;
        const hp = emi.querySelector('header p'); if (hp) hp.textContent = `${uae} of ${employees.length} staff are UAE nationals`;
        emi.querySelectorAll('.hbar').forEach((bar, i) => { if (i === 0) { const fill = bar.querySelector('i') as HTMLElement | null; if (fill) fill.style.width = Math.min(100, pct) + '%'; const b = bar.querySelector('b'); if (b) b.textContent = pct + '%'; } else bar.remove(); });
      }
      root.querySelectorAll<HTMLElement>('[data-real-open]').forEach(el => {
        el.style.cursor = 'pointer';
        el.onkeydown = ev => { if (ev.key === 'Enter' && ev.target === el) el.click(); };
        el.onclick = ev => { ev.preventDefault(); const emp = employees[Number(el.dataset.realOpen)]; if (emp && onOpen) onOpen(emp); };
      });

      const foot = root.querySelector('.foot');
      if (foot) foot.textContent = 'FAC 360 Enterprise ERP · Human Resources';

      return true;
    };

    let tries = 0;
    const timer = setInterval(() => {
      if (attempt() || ++tries > 40) clearInterval(timer);
    }, 50);
    attempt();
    return () => clearInterval(timer);
  }, [employees, papers, onAdd, onOpen]);

  return (
    <div ref={wrap}>
      <ProtoView css={(proto as any).css} html={(proto as any).html} label="Employee Management" />
    </div>
  );
}
