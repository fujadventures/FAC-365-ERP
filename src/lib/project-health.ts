import type { Project, ProjectTask } from '@/types';
import { computeEvm, type EvmMetrics } from '@/lib/project-evm';
import { APPROVAL_STAGE_IDS, currentStageId } from '@/lib/project-workflow';

/*
 * The one health rule every Projects page uses. A project is Delayed when its
 * finish date has passed with work left, and At risk when the work is behind the
 * plan, or the cost is above it, by the percent set in Projects · Settings.
 */

export type HealthLabel = 'In approval' | 'Planning' | 'On track' | 'At risk' | 'Delayed' | 'On hold' | 'Closed';

type CostLine = { projectId?: unknown; paid?: unknown };

/** Earned value from this project's tasks and what was really paid on its cost lines. */
export function projectMetrics(project: Partial<Project>, tasks: Partial<ProjectTask>[], costs: CostLine[], today?: string): EvmMetrics {
  return computeEvm(project,
    tasks.filter(task => task.projectId === project.id),
    costs.filter(line => line.projectId === project.id).map(line => ({ total: Number(line.paid) || 0 })), today);
}

/** Share of the planned time that has passed, 0 to 100. */
export const plannedPct = (m: Pick<EvmMetrics, 'elapsedDays' | 'totalDays'>) =>
  m.totalDays > 0 ? Math.min(100, Math.round(m.elapsedDays / m.totalDays * 100)) : 0;

export function projectHealth(project: Partial<Project>, m: EvmMetrics, atRiskPct: number, today: string): HealthLabel {
  const stage = currentStageId(project);
  const status = String(project.status || 'Draft');
  if (['Completed', 'Cancelled', 'Closed'].includes(status)) return 'Closed';
  if (status === 'On Hold') return 'On hold';
  if (APPROVAL_STAGE_IDS.includes(stage) || ['returned', 'rejected'].includes(stage)) return 'In approval';
  // Records older than the approval flow have a status but no stage.
  if (!project.workflowStage ? ['Draft', 'Pending Approval', 'Rejected'].includes(status) : stage === 'draft') return 'In approval';
  if (!project.workflowStage ? ['Approved', 'Planned', 'Planning'].includes(status) : ['approved', 'planned'].includes(stage)) return 'Planning';
  const end = String(project.endDate || '').slice(0, 10);
  if (status === 'Delayed' || (end && end < today && m.progress < 100)) return 'Delayed';
  const limit = atRiskPct > 0 ? atRiskPct : 10;
  if (plannedPct(m) - m.progress >= limit || (m.ac > 0 && m.cpi <= 1 - limit / 100)) return 'At risk';
  return 'On track';
}
