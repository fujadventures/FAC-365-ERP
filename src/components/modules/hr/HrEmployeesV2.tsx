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
}

export default function HrEmployeesV2({ employees = [], onAdd, onEdit }: Props) {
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

      // open the drawer on row click (design's JS is stripped by the proto extractor)
      const backdrop = root.querySelector('#rdrov') as HTMLElement | null;
      const rows = [...root.querySelectorAll('tbody tr')];
      let selectedIdx = 0;
      rows.forEach((tr, idx) => {
        (tr as HTMLElement).style.cursor = 'pointer';
        (tr as HTMLElement).onclick = () => {
          selectedIdx = idx;
          if (backdrop) backdrop.removeAttribute('hidden');
        };
      });
      const editBtn = [...root.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Edit Employee');
      if (editBtn && onEdit) {
        (editBtn as HTMLElement).onclick = (e) => { e.preventDefault(); if (employees[selectedIdx]) onEdit(employees[selectedIdx]); };
      }
      if (backdrop) {
        backdrop.onclick = (e) => {
          if (e.target === backdrop) backdrop.setAttribute('hidden', '');
        };
      }
      const closeBtn = root.querySelector('.drw .x, .drw [aria-label*="lose"]') as HTMLElement | null;
      if (closeBtn) closeBtn.onclick = () => { if (backdrop) backdrop.setAttribute('hidden', ''); };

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
  }, [employees, onAdd, onEdit]);

  return (
    <div ref={wrap}>
      <ProtoView css={(proto as any).css} html={(proto as any).html} label="Employee Management" />
    </div>
  );
}
