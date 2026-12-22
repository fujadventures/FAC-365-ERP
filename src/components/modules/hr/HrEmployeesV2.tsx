'use client';

import { useEffect, useRef } from 'react';
import ProtoView from '@/components/proto/ProtoView';
import * as proto from '@/components/proto/generated/hr-employees';
import { useERP } from '@/context/ERPContext';
import type { Employee } from '@/types';

interface Props {
  employees?: Employee[];
  onAdd?: () => void;
  onEdit?: (employee: Employee) => void;
  /** Opens the employee's profile; falls back to the edit form when not given. */
  onOpen?: (employee: Employee) => void;
}

export default function HrEmployeesV2({ employees = [], onAdd, onEdit, onOpen }: Props) {
  const wrap = useRef<HTMLDivElement>(null);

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
      // papers expiring: count employee documents expiring within 30 days (best effort)
      setTile('Employees', String(employees.length), 'Total records');
      setTile('Active', String(active), 'On the roster');
      setTile('On Probation', String(probation), 'Within probation');
      setTile('Papers Expiring', '0', 'No papers tracked');
      setTile('UAE Nationals', String(uae), 'Emirati staff');

      // wire + Add Employee button
      const addBtn = [...root.querySelectorAll('button')].find(b => (b.textContent || '').trim() === '+ Add Employee');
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
      // Only image data URLs from the photo upload are shown, so a stored value can never become a script URL.
      const photoOf = (e: Employee) => /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(String(e.avatar || '')) ? String(e.avatar) : '';
      const hue = (n: string) => [...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
      const depts = [...new Set(employees.map(e => e.dept).filter(Boolean))].sort();
      const folds = root.querySelector('.folds');
      if (folds && folds.getAttribute('data-real') !== String(employees.length)) {
        folds.setAttribute('data-real', String(employees.length));
        folds.innerHTML = employees.length ? employees.map((e, i) => `<article class="fold" data-e="${i}" data-dept="${esc(e.dept)}" data-st="${esc(e.status)}"><div class="ftab" aria-hidden="true"></div><div class="fpro"><span class="fport" style="--h:${hue(e.name)}">${photoOf(e) ? `<img src="${photoOf(e)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(initials(e.name))}</span><strong>${esc(e.name)}</strong><span class="fjob">${esc(e.role || '—')}</span><small>${esc(e.id)}</small></div><div class="fmeta"><span>${esc(e.dept || '—')}</span>${pill(e.status)}</div><div class="fcon"><span>${esc(e.email || '—')}</span><span>${esc(e.phone || '—')}</span></div><div class="facts"><button class="btn btn-secondary btn-xs" data-real-edit="${i}">Open employee</button></div></article>`).join('') : '<p class="rnote in"><span>No employees yet. Use Add employee to create the first record.</span></p>';
        const head = folds.closest('article')?.querySelector('header p');
        if (head) head.textContent = `${employees.length} employees`;
        const dsel = folds.closest('article')?.querySelector('select[data-fd]');
        if (dsel) dsel.innerHTML = `<option value="">All departments (${employees.length})</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)} (${employees.filter(e => e.dept === d).length})</option>`).join('');
      }
      const reg = root.querySelector('[data-rt="empreg"]');
      const tbody = reg?.querySelector('tbody');
      if (reg && tbody && tbody.getAttribute('data-real') !== String(employees.length)) {
        tbody.setAttribute('data-real', String(employees.length));
        tbody.innerHTML = employees.length ? employees.map((e, i) => `<tr data-real-edit="${i}" tabindex="0"><td class="b"><span class="avs">${esc(initials(e.name))}</span>${esc(e.name)}</td><td class="ref">${esc(e.id)}</td><td>${esc(e.dept || '—')}</td><td>${esc(e.role || '—')}</td><td>—</td><td>${esc(fmtDate(e.join))}</td><td>${esc(e.visa || '—')}</td><td data-sc>${pill(e.status)}</td><td class="acts"></td></tr>`).join('') : '<tr><td colspan="9">No employees yet.</td></tr>';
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
      root.querySelectorAll<HTMLElement>('[data-real-edit]').forEach(el => {
        el.style.cursor = 'pointer';
        el.onclick = ev => { ev.preventDefault(); const emp = employees[Number(el.dataset.realEdit)]; if (!emp) return; if (onOpen) onOpen(emp); else if (onEdit) onEdit(emp); };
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
  }, [employees, onAdd, onEdit, onOpen]);

  return (
    <div ref={wrap}>
      <ProtoView css={(proto as any).css} html={(proto as any).html} label="Employee Management" />
    </div>
  );
}
