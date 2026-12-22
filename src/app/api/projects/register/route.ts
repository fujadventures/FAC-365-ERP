import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { queryAll } from '@/lib/db';
import { currentStageId, makeProjectNumber } from '@/lib/project-workflow';
import type { Project } from '@/types';
import {
  canRun, clean, dateField, isManager, logActivity, openProject, projectCommand, putRow, refuse, saveFiles, type Row,
} from '@/lib/project-records';

/*
 * New project and Edit on the portfolio page (06-Projects--portfolio.html).
 * A new project starts as a draft; /api/projects/review moves it through the
 * approval chain. Once it has been submitted, its dates, money and case are what
 * the approvers saw, so only a change request can move them.
 */

const CASE = ['objectives', 'justification', 'scope', 'successCriteria', 'deliverables', 'risks'] as const;
const PEOPLE = ['category', 'dept', 'pm', 'sponsor', 'priority'] as const;
const OPEN_STAGES = ['draft', 'returned', 'rejected'];

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-register', cmd => {
    const { db, body, action, username } = cmd;
    const stamps = ['projects', 'project_activity'];

    const brief = (prior: Row = {}): Row => {
      const pick = (key: string, limit = 4000) => body[key] === undefined ? String(prior[key] ?? '') : clean(body[key], limit);
      const startDate = body.startDate === undefined ? String(prior.startDate || '') : dateField(body.startDate, 'start date');
      const endDate = body.endDate === undefined ? String(prior.endDate || '') : dateField(body.endDate, 'end date');
      if (startDate && endDate && endDate < startDate) refuse('The end date must be after the start date.');
      const budget = Number((body.budget === undefined ? prior.estimatedBudget ?? prior.budget : body.budget) || 0);
      if (!Number.isFinite(budget) || budget < 0 || budget > 1e10) refuse('Enter a valid budget.');
      const category = pick('category', 100);
      const fundingSource = pick('fundingSource', 200);
      const goal = pick('strategicGoal', 200) || String(prior.strategicRef || '');
      const moved = budget !== Number(prior.estimatedBudget ?? NaN);
      return {
        ...Object.fromEntries(CASE.map(key => [key, pick(key)])), startDate, endDate, baselineStartDate: startDate, baselineEndDate: endDate,
        budget, estimatedBudget: budget, fundingSource, strategicRef: goal, strategicAlignment: goal,
        costType: String(prior.costType || '') || (fundingSource === 'Capital fund' ? 'Capital' : 'Operating'),
        // Finance needs a breakdown; one line for the whole amount until the manager splits it.
        ...(moved && budget > 0 ? { budgetBreakdown: JSON.stringify([{ id: 'BB-1', category: category || 'Project', amount: budget }]) } : {}),
      };
    };
    const people = (prior: Row = {}): Row => ({
      name: body.name === undefined ? prior.name : clean(body.name, 200) || refuse('Enter the project name.'),
      ...Object.fromEntries(PEOPLE.map(key => [key, body[key] === undefined ? prior[key] ?? '' : clean(body[key], 180)])),
    });

    if (action === 'create') {
      const fields = people();
      const name = clean(fields.name, 200) || refuse('Enter the project name.');
      const dept = String(fields.dept || cmd.user.dept || '');
      if (['it', 'ict'].includes(dept.toLowerCase())) refuse('IT projects are raised in the IT department.');
      const pm = String(fields.pm || cmd.actorName);
      const id = 'PRJ-' + randomUUID();
      const number = makeProjectNumber(queryAll(db, 'projects').map(row => String(row.projectNumber || '')), dept);
      putRow(db, 'projects', {
        id, projectNumber: number, code: number, ...fields, ...brief(), name, dept, pm, lead: pm, priority: fields.priority || 'Medium',
        currency: 'AED', status: 'Draft', workflowStage: 'draft', spent: 0, progress: 0, completion: 0, createdBy: username,
      });
      saveFiles(cmd, body.files, id, id);
      logActivity(cmd, id, 'Created project', name);
      return { target: id, details: `${name} · ${number}`, stamps, body: { id } };
    }

    if (action === 'update') {
      const project = openProject(db, body.id);
      if (!canRun(cmd, project)) refuse('Only the project manager can edit this project.', 403);
      if (body.pm !== undefined && clean(body.pm, 180) !== String(project.pm || '') && !isManager(cmd.user)) refuse('Only a department manager can change the project manager.', 403);
      const draft = OPEN_STAGES.includes(currentStageId(project as unknown as Project));
      const next = brief(project);
      if (!draft && body.dept !== undefined && clean(body.dept, 180).toLowerCase() !== String(project.dept || '').toLowerCase()) {
        refuse('This project has been submitted. Its department decides who approves it, so it cannot change now.', 409);
      }
      if (!draft) {
        const frozen = [...CASE, 'startDate', 'endDate', 'estimatedBudget', 'fundingSource', 'strategicRef'];
        const now: Row = { ...project, estimatedBudget: Number(project.estimatedBudget ?? project.budget ?? 0) };
        if (frozen.some(key => String(next[key] ?? '') !== String(now[key] ?? ''))) {
          refuse('This project has been submitted. Raise a change request to move its case, dates or budget.', 409);
        }
      }
      const fields = people(project);
      putRow(db, 'projects', { id: project.id, ...fields, lead: fields.pm, ...(draft ? next : {}), updatedBy: cmd.actorName });
      saveFiles(cmd, body.files, String(project.id), String(project.id));
      logActivity(cmd, project.id, 'Updated project', String(fields.name));
      return { target: String(project.id), details: String(fields.name), stamps };
    }
    return refuse('Unknown action.');
  });
}
