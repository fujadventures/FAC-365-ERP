'use client';

import { useEffect, useRef } from 'react';
import ProtoView from '@/components/proto/ProtoView';
import * as proto from '@/components/proto/generated/hr-approvals';
import { waitsForGm } from '@/lib/leave-policy';
import type { LeaveRequest, HRServiceRequest, HRDocRequest } from '@/types';

type AnyRow = Record<string, any>;

interface Props {
  leave?: LeaveRequest[];
  service?: HRServiceRequest[];
  docs?: HRDocRequest[];
  isHRAdmin?: boolean;
  canManagerSign?: (id: string) => boolean;
  onLeaveApprove?: (r: LeaveRequest) => void;
  onLeaveHr?: (r: LeaveRequest) => void;
  canGmSign?: (id: string) => boolean;
  onLeaveGm?: (r: LeaveRequest) => void;
  onLeaveReject?: (r: LeaveRequest) => void;
  onSvcManager?: (r: HRServiceRequest) => void;
  onSvcHr?: (r: HRServiceRequest) => void;
  onSvcComplete?: (r: HRServiceRequest) => void;
  onSvcReject?: (r: HRServiceRequest) => void;
  onDocReview?: (r: HRDocRequest) => void;
  onDocReject?: (r: HRDocRequest) => void;
}

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const initials = (name: unknown) =>
  String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const tone = (status: unknown) => {
  const s = String(status ?? '');
  if (s === 'Approved' || s === 'Completed') return 'ok';
  if (s === 'Rejected') return 'cr';
  return 'at';
};
const pill = (status: unknown) => `<span class="pill ${tone(status)}">${esc(status)}</span>`;

export default function HrApprovalsV2({
  leave = [], service = [], docs = [], isHRAdmin = false, canManagerSign,
  onLeaveApprove, onLeaveHr, canGmSign, onLeaveGm, onLeaveReject,
  onSvcManager, onSvcHr, onSvcComplete, onSvcReject,
  onDocReview, onDocReject,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const replaceSample = (text: string) => {
      let out = text;
      out = out.replace(/\b\d{1,3}%/g, '—');
      out = out.replace(/\b\d+\s?(?:d|days|h|hours)\b/g, '—');
      out = out.replace(/\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/gi, '—');
      out = out.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '—');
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

      walk(root);

      const leaveQueue: AnyRow[] = leave.filter(r => ['Pending', 'Manager Approved', 'HR Reviewed'].includes(String(r.status)));
      const serviceQueue: AnyRow[] = service.filter(r => ['Pending', 'Manager Approved', 'HR Processing'].includes(String(r.status)));
      const docQueue: AnyRow[] = docs.filter(r => ['Submitted', 'HR Review', 'Manager Approval'].includes(String(r.status)));

      const registry = new Map<string, AnyRow>();

      const btn = (key: string, role: string, label: string, cls: string) =>
        `<button type="button" class="btn btn-xs ${cls}" data-k="${key}" data-r="${role}">${label}</button>`;
      const actsFor = (key: string, kind: 'leave' | 'service' | 'doc', status: string, empId: string, gm = false) => {
        const b: string[] = [];
        if (kind === 'leave') {
          if (status === 'Pending' && canManagerSign?.(empId)) {
            b.push(btn(key, 'lea', 'Approve', 'btn-success'));
            b.push(btn(key, 'ler', 'Reject', 'btn-danger'));
          }
          if (['Manager Approved', 'HR Reviewed'].includes(status) && !gm && isHRAdmin) b.push(btn(key, 'leh', 'HR Approve', 'btn-success'));
          if (gm && canGmSign?.(empId)) b.push(btn(key, 'leg', 'GM Approve', 'btn-success'));
        } else if (kind === 'service') {
          if (status === 'Pending' && canManagerSign?.(empId)) b.push(btn(key, 'svm', 'Approve', 'btn-success'));
          if ((status === 'Pending' || status === 'Manager Approved') && isHRAdmin) b.push(btn(key, 'svh', 'HR Process', 'btn-secondary'));
          if (['Pending', 'Manager Approved', 'HR Processing'].includes(status) && isHRAdmin) b.push(btn(key, 'svc', 'Complete', 'btn-success'));
          if (status === 'Pending') b.push(btn(key, 'svr', 'Reject', 'btn-danger'));
        } else {
          if (isHRAdmin) {
            b.push(btn(key, 'dca', 'Approve', 'btn-success'));
            b.push(btn(key, 'dcr', 'Reject', 'btn-danger'));
          }
        }
        return `<td class="acts">${b.join('')}<button type="button" class="rbtn" aria-label="Open">→</button></td>`;
      };

      const leaveRows = leaveQueue.map(r => {
        const key = `leave:${r.id}`;
        registry.set(key, r);
        return `<tr tabindex="0"><td class="b"><span class="avs">${initials(r.empName)}</span>${esc(r.empName)}</td>` +
          `<td>${esc(r.dept)}</td><td>${esc(r.type)}</td><td>${esc(r.from)}</td><td>${esc(r.to)}</td>` +
          `<td class="r">${esc(r.days)}</td><td data-sc>${pill(r.status)}</td><td data-h>${esc(r.reason)}</td>` +
          actsFor(key, 'leave', String(r.status), String(r.empId), waitsForGm(r)) + '</tr>';
      }).join('');

      const serviceRows = serviceQueue.map(r => {
        const key = `svc:${r.id}`;
        registry.set(key, r);
        return `<tr tabindex="0"><td class="b"><span class="avs">${initials(r.empName)}</span>${esc(r.empName)}</td>` +
          `<td>${esc(r.dept)}</td><td>${esc(r.type)}</td><td>${esc(r.submittedDate)}</td>` +
          `<td data-sc>${pill(r.status)}</td><td data-h>${esc(r.details)}</td>` +
          actsFor(key, 'service', String(r.status), String(r.empId || '')) + '</tr>';
      }).join('');

      const docRows = docQueue.map(r => {
        const key = `doc:${r.id}`;
        registry.set(key, r);
        return `<tr tabindex="0"><td>${esc(r.reqNo)}</td><td class="b"><span class="avs">${initials(r.empName)}</span>${esc(r.empName)}</td>` +
          `<td>${esc(r.dept)}</td><td>${esc(r.subject)}</td><td>${esc(r.type)}</td><td>${esc(r.submittedDate)}</td>` +
          `<td data-sc>${pill(r.status)}</td>` +
          actsFor(key, 'doc', String(r.status), String(r.empId || '')) + '</tr>';
      }).join('');

      const waiting = [
        ...leaveQueue.map(r => ({ key: `leave:${r.id}`, kind: 'Leave', row: r, what: `${r.type} ${r.from}–${r.to}`, k: 'leave' as const, empId: String(r.empId) })),
        ...serviceQueue.map(r => ({ key: `svc:${r.id}`, kind: 'Service', row: r, what: r.type, k: 'service' as const, empId: String(r.empId || '') })),
        ...docQueue.map(r => ({ key: `doc:${r.id}`, kind: 'Document', row: r, what: r.subject, k: 'doc' as const, empId: String(r.empId || '') })),
      ];
      const waitingRows = waiting.map(w => {
        registry.set(w.key, w.row);
        return `<tr tabindex="0"><td class="ref">${esc(w.row.id)}</td><td>${w.kind}</td>` +
          `<td class="b"><span class="avs">${initials(w.row.empName)}</span>${esc(w.row.empName)}</td>` +
          `<td>${esc(w.what)}</td><td>—</td><td>—</td><td data-sc>${pill(w.row.status)}</td>` +
          `<td>${esc(w.row.dept)}</td>` +
          `<td class="acts"><button type="button" class="rbtn" aria-label="Open">→</button></td></tr>`;
      }).join('');

      const tables = [...root.querySelectorAll('table')];
      const setRows = (idx: number, html: string) => {
        const tb = tables[idx]?.querySelector('tbody');
        if (tb) tb.innerHTML = html;
      };
      setRows(0, waitingRows);
      setRows(1, leaveRows);
      setRows(2, serviceRows);
      setRows(3, docRows);

      // row click opens the drawer
      const backdrop = root.querySelector('#rdrov') as HTMLElement | null;
      const rows = [...root.querySelectorAll('tbody tr')];
      rows.forEach(tr => {
        (tr as HTMLElement).style.cursor = 'pointer';
        (tr as HTMLElement).onclick = () => {
          if (backdrop) backdrop.removeAttribute('hidden');
        };
      });

      // action buttons call the real handlers
      const roleHandler: Record<string, ((r: AnyRow) => void) | undefined> = {
        lea: onLeaveApprove as any, leh: onLeaveHr as any, leg: onLeaveGm as any, ler: onLeaveReject as any,
        svm: onSvcManager as any, svh: onSvcHr as any, svc: onSvcComplete as any, svr: onSvcReject as any,
        dca: onDocReview as any, dcr: onDocReject as any,
      };
      root.querySelectorAll('button[data-r]').forEach(b => {
        const el = b as HTMLButtonElement;
        el.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const key = el.getAttribute('data-k') || '';
          const role = el.getAttribute('data-r') || '';
          const fn = roleHandler[role];
          const src = registry.get(key);
          if (fn && src) fn(src);
        };
      });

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
  }, [leave, service, docs, isHRAdmin, canManagerSign, onLeaveApprove, onLeaveHr, canGmSign, onLeaveGm, onLeaveReject, onSvcManager, onSvcHr, onSvcComplete, onSvcReject, onDocReview, onDocReject]);

  return (
    <div ref={wrap}>
      <ProtoView css={(proto as any).css} html={(proto as any).html} label="HR Approvals" />
    </div>
  );
}
