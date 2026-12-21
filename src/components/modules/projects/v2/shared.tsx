'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { hasOrganizationAccess, inDepartment, normalizeAccess } from '@/lib/access-policy';
import { computeEvm, type EvmMetrics } from '@/lib/project-evm';
import { projectWorkspaceUrl } from '@/components/projects/ProjectWorkspacePanels';
import type { ProjectWorkspaceData } from '@/lib/project-workspace';
import type { Project, ProjectTask } from '@/types';
import type { Tone } from '@/components/proto-v2/types';

/* Shared data and helpers for the Projects V2 pages (Dec 2026). */

export const HOME = { label: 'Projects', href: '/projects' };

export const dubaiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayText(d?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '—';
}
export const aed = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
export const aedShort = (n: number) => (Math.abs(n) >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : Math.abs(n) >= 1000 ? `AED ${Math.round(n / 1000)}K` : `AED ${Math.round(n)}`);

export function listOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value.trim()) {
    try { const v = JSON.parse(value); if (Array.isArray(v)) return v.map(String); } catch { /* comma list */ }
    return value.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

export const sameName = (a: unknown, b: unknown) => !!a && !!b && normalizeAccess(a) === normalizeAccess(b);
export function isMe(user: { username?: string; name?: string } | null | undefined, who: unknown) {
  return !!user && (sameName(user.username, who) || sameName(user.name, who));
}

export type ProjectRow = Project & Record<string, unknown>;

/** The design's project status words, worked out from the workflow and earned value. */
export function projectStatus(p: ProjectRow, evm: EvmMetrics | undefined, today: string): string {
  const stage = String(p.workflowStage || '');
  if (['completed', 'cancelled', 'rejected'].includes(stage) || ['Completed', 'Closed', 'Cancelled', 'Rejected'].includes(String(p.status))) return 'Closed';
  if (p.status === 'On Hold' || stage === 'on-hold') return 'On hold';
  if (!stage && ['Draft', 'Submitted'].includes(String(p.status))) return 'Draft';
  if (stage === 'draft' || stage === 'returned') return 'Draft';
  if (['dept-manager', 'finance', 'strategic', 'final'].includes(stage) || p.status === 'Pending Approval') return 'In approval';
  if (stage === 'approved' || stage === 'planned' || p.status === 'Planning') return 'Planning';
  if (p.endDate && String(p.endDate).slice(0, 10) < today) return 'Delayed';
  if (evm && evm.bac > 0 && evm.health === 'at-risk') return 'At risk';
  if (['High', 'Critical'].includes(String(p.riskLevel))) return 'At risk';
  return 'On track';
}
export const PROJECT_TONE: Record<string, Tone> = { Draft: 'nu', 'In approval': 'in', Planning: 'nu', 'On track': 'ok', 'At risk': 'at', Delayed: 'cr', Closed: 'nu', 'On hold': 'at' };

export function budgetOf(p: ProjectRow): number {
  return Number(p.approvedBudget || p.budget || p.estimatedBudget || 0) || 0;
}

/** Everything the Projects V2 pages read, plus one helper that posts an action and reloads. */
export function useProjectsV2() {
  const ctx = useERP();
  const user = ctx.currentUser;
  const today = dubaiToday();
  const [workspace, setWorkspace] = useState<ProjectWorkspaceData | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const r = await apiFetch(projectWorkspaceUrl);
      if (r.ok) setWorkspace(await r.json());
    } catch { /* the pages show what they have */ }
  }, []);
  useEffect(() => { if (user) void loadWorkspace(); }, [user?.username, loadWorkspace]); // eslint-disable-line react-hooks/exhaustive-deps

  const projects = useMemo(() => ((ctx.projects || []) as unknown as ProjectRow[]).filter(p => !p.isDeleted), [ctx.projects]);
  const tasks = useMemo(() => ((ctx.projectTasks || []) as unknown as (ProjectTask & Record<string, unknown>)[]).filter(t => !t.isDeleted), [ctx.projectTasks]);
  const evm = useMemo(() => new Map(projects.map(p => [p.id, computeEvm(p, tasks.filter(t => t.projectId === p.id), [], today)])), [projects, tasks, today]);

  const staff = !!user && (hasOrganizationAccess(user) || inDepartment(user, 'Projects', 'Project Management'));

  /** POST JSON; on success reload the shared tables and the workspace; on failure show the server's words. */
  const post = useCallback(async <T = Record<string, unknown>>(url: string, body: unknown, done?: string): Promise<T | null> => {
    try {
      const r = await apiFetch(url, { method: 'POST', body: JSON.stringify(body) });
      const data = await r.json().catch(() => null);
      if (!r.ok || (data && data.ok === false)) {
        setNotice({ text: (data && (data.error || data.message)) || `The server refused the change (${r.status}).`, tone: 'cr' });
        return null;
      }
      setNotice(done ? { text: done, tone: 'ok' } : null);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('fac:refresh'));
      void loadWorkspace();
      return (data ?? {}) as T;
    } catch {
      setNotice({ text: 'Could not reach the server. Nothing was saved.', tone: 'cr' });
      return null;
    }
  }, [loadWorkspace]);

  return { ctx, user, today, projects, tasks, evm, workspace, loadWorkspace, staff, post, notice, setNotice };
}

/** Body for the review route: the guard fields it checks so nobody acts on an out-of-date record. */
export function reviewBody(p: ProjectRow, action: string, extra: Record<string, unknown> = {}) {
  const history = listOf(p.workflowHistory as unknown);
  let length = history.length;
  try { const h = typeof p.workflowHistory === 'string' ? JSON.parse(p.workflowHistory) : p.workflowHistory; if (Array.isArray(h)) length = h.length; } catch { /* keep */ }
  return { projectId: p.id, action, expectedStage: p.workflowStage || 'draft', expectedStatus: p.status || '', expectedHistoryLength: length, ...extra };
}

export const notesFrom = (n: { text: string; tone: Tone } | null) => (n ? [{ text: n.text, tone: n.tone }] : []);
