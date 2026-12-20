/**
 * My Tasks & Daily Work — record types.
 *
 * One personal workspace for every employee: tasks (with subtasks, comments,
 * attachments and deadline extensions) and sticky notes. Daily reports are NOT
 * a second store: they are `work_reports` rows with periodType 'daily', so the
 * existing approval chain, history and reminders are reused.
 */

export type MyTaskStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Pending Approval'
  | 'On Hold'
  | 'Completed'
  | 'Overdue'
  | 'Cancelled';

export type MyTaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TaskRecurrence = 'None' | 'Daily' | 'Weekly' | 'Monthly';

export type TaskExtensionStatus = 'None' | 'Pending' | 'Approved' | 'Rejected';

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskComment {
  id: string;
  user: string;
  userName: string;
  text: string;
  date: string;
}

export interface TaskAttachment {
  name: string;
  size: number;
  type: string;
  /** Data URL, as sent by the shared FileUpload component. */
  data?: string;
}

export interface TaskAuditEntry {
  id: string;
  action: string;
  user: string;
  userName: string;
  date: string;
  details: string;
}

export interface TaskExtension {
  status: TaskExtensionStatus;
  /** The due date the employee asked for. */
  requestedDue: string;
  reason: string;
  requestedBy: string;
  requestedByName: string;
  requestedAt: string;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: string;
  comment?: string;
}

export interface MyTask {
  id: string;
  title: string;
  description: string;
  status: MyTaskStatus;
  priority: MyTaskPriority;
  /** Person who must do the task. */
  assignedTo: string;
  assignedToName: string;
  /** Person who gave the task (may be the same as assignedTo). */
  assignedBy: string;
  assignedByName: string;
  /** Department snapshot, so a manager can see their own team only. */
  dept: string;
  startDate: string;
  dueDate: string;
  /** 0–100. */
  progress: number;
  /** Set when this task is a subtask of another task. */
  parentId: string;
  subtasks: TaskSubtask[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  extension: TaskExtension;
  recurrence: TaskRecurrence;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string;
  cancelledReason?: string;
  auditTrail: TaskAuditEntry[];
}

export interface StickyNote {
  id: string;
  owner: string;
  ownerName: string;
  text: string;
  /** One of STICKY_COLOURS. */
  colour: string;
  pinned: boolean;
  /** Usernames the owner shared the note with. Empty = private. */
  sharedWith: string[];
  /** Set when the note was turned into a task. */
  taskId?: string;
  createdAt: string;
  updatedAt: string;
}

/** One reminder that was actually sent, so the same reminder never repeats. */
export interface TaskNotificationRecord {
  id: string;
  /** Unique per user + event, e.g. `task-overdue:T-1:u:ali:2026-12-14`. */
  eventKey: string;
  kind: TaskNotificationKind;
  username: string;
  channel: 'in-app' | 'email';
  taskId?: string;
  reportId?: string;
  createdAt: string;
  data?: string;
}

export type TaskNotificationKind =
  | 'task-assigned'
  | 'task-comment'
  | 'task-due'
  | 'task-overdue'
  | 'extension-requested'
  | 'extension-decided'
  | 'report-missing'
  | 'report-approved'
  | 'report-rejected';

export interface TaskReminder {
  /** Stable key: the same key is never sent twice to the same person. */
  key: string;
  kind: TaskNotificationKind;
  title: string;
  message: string;
  /** Date the reminder is about (YYYY-MM-DD or ISO). */
  due: string;
  taskId?: string;
  reportId?: string;
}
