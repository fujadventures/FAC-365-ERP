import type { Project, ProjectTask } from '@/types';

export interface ProjectMilestoneRecord {
  id: string; name: string; description: string; projectId: string;
  taskIds: string[]; dueDate: string; completedDate: string;
  status: 'Pending' | 'In Progress' | 'Completed';
  progress: number; priority: string; createdBy: string; createdAt: string; version?: number;
}

export interface ProjectTaskUpdate {
  taskId: string; progress: number;
  startedAt?: string; completedAt?: string; blocker?: string; nextStep?: string;
  comments: { id: string; user: string; text: string; date: string }[];
  dailyUpdates: { date: string; text: string }[];
  attachments: string[];
  completionApproved: boolean; returnedForRework: boolean; reworkNote: string;
  timeEntries: { id: string; date: string; hours: number; note: string; user: string }[];
  /** Hours still needed and the expected finish, given with the latest time entry (Projects V2). */
  remainingHours?: number;
  expectedFinish?: string;
}

export interface SharedProjectDocument {
  id: string; projectId: string; name: string; type: string; size: number; uploadedBy: string; uploadedAt: string; hasFile: boolean;
}

export interface ProjectCalendarRecord {
  id: string; title: string; date: string; type: string; description?: string; projectId: string; version: number;
}
export interface ProjectTemplate {
  id: string; name: string; data: Record<string, string>; version: number;
}
export interface ProjectRisk {
  id: string; projectId: string; name: string; owner: string; dueDate: string;
  severity: string; status: string; response: string; version: number;
}
export interface ProjectCapacity { id: string; hours: number; version: number; }

export interface ProjectWorkspaceData {
  ownedProjects?: Project[];
  calendar: ProjectCalendarRecord[];
  templates: ProjectTemplate[];
  risks: ProjectRisk[];
  capacity: ProjectCapacity[];
  milestones: ProjectMilestoneRecord[];
  taskUpdates: ProjectTaskUpdate[];
  documents: SharedProjectDocument[];
  tasks: (Pick<ProjectTask, 'id' | 'projectId' | 'task' | 'title' | 'description' | 'assignee' | 'status' | 'dueDate' | 'progress' | 'actualHrs'> & { projectName: string; canReview?: boolean })[];
}

export function blankTaskUpdate(taskId: string, progress = 0): ProjectTaskUpdate {
  return { taskId, progress, comments: [], dailyUpdates: [], attachments: [],
    completionApproved: false, returnedForRework: false, reworkNote: '', timeEntries: [] };
}

export function parseProjectJson<T>(value: unknown, fallback: T): T {
  if (value == null || value === '') return fallback;
  try { return (typeof value === 'string' ? JSON.parse(value) : value) as T; }
  catch { return fallback; }
}

export function projectMilestoneProgress(milestone: ProjectMilestoneRecord, tasks: Pick<ProjectTask, 'id' | 'status' | 'progress'>[], updates: ProjectTaskUpdate[]) {
  const linked = tasks.filter(task => milestone.taskIds?.includes(task.id));
  if (!linked.length) return milestone;
  const done = linked.every(task => ['Done', 'Completed'].includes(task.status));
  const progress = Math.round(linked.reduce((sum, task) => {
    if (['Done', 'Completed'].includes(task.status)) return sum + 100;
    return sum + Math.min(99, updates.find(update => update.taskId === task.id)?.progress ?? Number(task.progress || 0));
  }, 0) / linked.length);
  return { ...milestone, progress: done ? 100 : Math.min(99, progress), status: done ? 'Completed' as const : progress ? 'In Progress' as const : 'Pending' as const };
}

