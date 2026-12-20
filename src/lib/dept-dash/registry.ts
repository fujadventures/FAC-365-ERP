import { hasOrganizationAccess, inDepartment, type AccessActor } from '@/lib/access-policy';
import type { DeptCtx, DeptData, Reader } from './core';
import { buildAssets } from './assets';
import { buildEvents } from './events';
import { buildHr } from './hr';
import { buildFinance } from './finance';
import { buildAdministration } from './administration';
import { buildProjects } from './projects';
import { buildIt } from './it';
import { buildMarketing } from './marketing';
import { buildServices } from './services';
import { buildDestination, buildExploration } from './field';
import { buildStrategy, buildTraining } from './people-plans';

export interface DeptEntry {
  /** Departments (user.dept values) whose accounts may read this dashboard. */
  aliases: string[];
  /** Every signed-in account may read it (figures are then scoped to the user). */
  open?: boolean;
  build: (read: Reader, ctx: DeptCtx) => DeptData;
  /** Budget departments (canonicalBudgetDept names) whose Finance budget lines are this dashboard's budget. */
  budgetDepts: string[];
}

export const DEPT_DASHBOARDS: Record<string, DeptEntry> = {
  assets: { aliases: ['Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting'], build: buildAssets, budgetDepts: ['Assets'] },
  events: { aliases: ['Events', 'Event Management', 'Event'], build: buildEvents, budgetDepts: ['Events'] },
  hr: { aliases: ['HR', 'Human Resources'], build: buildHr, budgetDepts: ['HR'] },
  finance: { aliases: ['Finance', 'Accounting', 'Procurement'], build: buildFinance, budgetDepts: ['Finance', 'Procurement'] },
  administration: { aliases: ['Administration'], build: buildAdministration, budgetDepts: ['Administration'] },
  projects: { aliases: ['Projects', 'Project Management'], build: buildProjects, budgetDepts: ['Projects'] },
  it: { aliases: ['IT', 'ICT', 'IT & System Admin'], build: buildIt, budgetDepts: ['IT'] },
  marketing: { aliases: ['Marketing', 'Customer Experience', 'Designers', 'Photographers'], build: buildMarketing, budgetDepts: ['Marketing'] },
  services: { aliases: ['Services', 'Permits'], build: buildServices, budgetDepts: ['Services'] },
  destination: { aliases: ['Destination', 'Destination Admin', 'Rangers'], build: buildDestination, budgetDepts: ['Destination', 'Rangers'] },
  exploration: { aliases: ['Exploration'], build: buildExploration, budgetDepts: ['Exploration'] },
  strategy: { aliases: ['Strategy', 'Strategy & Innovation'], build: buildStrategy, budgetDepts: ['Strategy'] },
  training: { aliases: ['Training'], build: buildTraining, budgetDepts: ['Training'] },
};

/** Who may read a department dashboard: organisation accounts, or members of that department. */
export function mayReadDept(user: AccessActor, id: string): boolean {
  const e = DEPT_DASHBOARDS[id];
  if (!e) return false;
  return !!e.open || hasOrganizationAccess(user) || inDepartment(user, ...e.aliases);
}
