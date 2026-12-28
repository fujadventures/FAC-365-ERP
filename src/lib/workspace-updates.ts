import type { Database as SqlJsDatabase } from 'sql.js';
import { isOrganizationManager } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';
import { isEmailConfigured } from '@/lib/email';
import { announcementProjection, announcementVisible, hrAnnouncements } from '@/lib/hr-relations-store';
import type { HrRelationActor } from '@/lib/hr-relations-types';
import { listNotifications } from '@/lib/notification-store';
import { text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import { resolveSystemUser } from '@/lib/user-auth';
import { alertSettings, workspaceRecords } from '@/lib/workspace-records';
import { alertMuted, alertSource, isSafetyAlert, type UpdateKind } from '@/lib/workspace-rules';
import type { Me } from '@/lib/workspace-server';

/*
 * Announcements & Alerts: HR's published notices with their receipts, and the
 * person's own alerts. Neither is copied: a notice is confirmed in HR's register
 * and an alert is read in the bell's list.
 */

export interface UpdateRow {
  id: string; kind: UpdateKind; title: string; titleAr?: string; body: string; from: string; at: string; url: string;
  status: 'Must confirm' | 'Unread' | 'Read' | 'Confirmed' | 'Muted';
  needs: string; notice: boolean; ref: string; by: string; type: string; urgent: boolean; until: string; doneAt: string;
  files: { name: string; size: number; url: string }[];
}
/** Where an alert without its own link is finished. */
const PLACES: Record<string, string> = {
  Assets: '/assets', Approvals: '/approvals-inbox', Destinations: '/destination', Exploration: '/exploration', Organization: '/requests', Services: '/services', Strategy: '/strategy', Training: '/training', Marketing: '/marketing',
  Events: '/events', Projects: '/projects', IT: '/it', HR: '/hr/self-service', Finance: '/finance', Letters: '/official-letters', 'My Tasks': '/planner', 'Work report': '/my-work-reports', Requests: '/requests',
};

export async function updateRows(db: SqlJsDatabase, me: Me): Promise<UpdateRow[]> {
  const { muted } = alertSettings(db, me.username);
  const read = new Map(workspaceRecords(db, me.username, 'notice-read').map(row => [text(row.noticeId), text(row.at)]));
  const actor = me as unknown as HrRelationActor;
  const files = queryAll(db, 'hr_relation_files').filter(file => file.kind === 'announcements');
  const notices = hrAnnouncements(db).filter(notice => announcementVisible(actor, notice)).map((notice): UpdateRow => {
    const { acknowledgedAt, canAcknowledge } = announcementProjection(db, actor, notice);
    const status = canAcknowledge ? 'Must confirm' : acknowledgedAt ? 'Confirmed' : read.has(notice.id) ? 'Read' : 'Unread';
    return {
      id: `notice:${notice.id}`, notice: true, kind: notice.category === 'Safety Notice' ? 'Safety' : 'Announcement', title: notice.title, body: notice.body, from: 'HR', at: [text(notice.publishAt), text(notice.publishedAt)].sort().at(-1) || notice.updatedAt,
      url: '', status, needs: canAcknowledge ? 'Confirm' : '', ref: notice.reference, by: notice.authorName, type: notice.category, urgent: notice.priority === 'Urgent', until: notice.expiresAt, doneAt: acknowledgedAt || read.get(notice.id) || '',
      files: files.filter(file => file.recordId === notice.id).map(file => ({ name: text(file.name), size: Number(file.size) || 0, url: `/api/hr/relations/files?id=${encodeURIComponent(text(file.id))}` })),
    };
  });
  const alerts = (await listNotifications(me.username, false)).map((alert): UpdateRow => {
    const from = alertSource(alert);
    const link = text(alert.link);
    return {
      id: text(alert.id), notice: false, kind: isSafetyAlert(alert) ? 'Safety' : 'Alert', title: text(alert.message) || text(alert.title), ...(alert.messageAr ? { titleAr: text(alert.messageAr) } : {}), body: '', from, at: text(alert.date), url: /^\/(?!\/)/.test(link) ? link : PLACES[from] || '',
      status: alert.read ? 'Read' : alertMuted(alert, muted) ? 'Muted' : 'Unread', needs: '', ref: '', by: '', type: '', urgent: false, until: '', doneAt: text(alert.readAt), files: [],
    };
  });
  // What must be confirmed first, then the newest.
  return [...notices, ...alerts].sort((a, b) => Number(b.status === 'Must confirm') - Number(a.status === 'Must confirm') || b.at.localeCompare(a.at));
}

export async function updatesOf(db: SqlJsDatabase, me: Me): Promise<Row> {
  const settings = alertSettings(db, me.username);
  const items = await updateRows(db, me);
  return {
    items: items as unknown as Row[], muted: settings.muted, email: settings.email,
    // Only the reason leaves the server, never the address.
    emailProblem: !isEmailConfigured() ? 'The ERP has no mail server set up yet. Ask IT.' : !(await resolveSystemUser(me.username))?.email ? 'Your account has no email address. Ask IT to add it.' : '',
    // Only who gets the morning report may choose its language.
    ...(isOrganizationManager(me) ? { reportLang: settings.reportLang } : {}),
    sources: [...new Set(['Morning summary', ...(isOrganizationManager(me) ? ['Morning report'] : []), ...items.filter(row => !row.notice).map(row => row.from), ...settings.muted])].sort(),
  };
}
