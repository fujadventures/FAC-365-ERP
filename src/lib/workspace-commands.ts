import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { isOrganizationManager, type AccessActor } from '@/lib/access-policy';
import { isEmailConfigured } from '@/lib/email';
import { announcementVisible, hrAnnouncements } from '@/lib/hr-relations-store';
import type { HrRelationActor } from '@/lib/hr-relations-types';
import { addNotification } from '@/lib/notification-store';
import { clean, projectCommand, putRow, refuse, type CommandResult, type ProjectCommand } from '@/lib/project-records';
import { resolveSystemUser } from '@/lib/user-auth';
import { alertSettings, entryInput, saveWorkspaceRecord, settingsId, workspaceRecords, type AlertSettings } from '@/lib/workspace-records';
import { JOURNEY_ACTIONS, journeyDesk, type JourneyDesk, type Notice } from '@/lib/workspace-journeys';
import { canMute } from '@/lib/workspace-rules';
import type { Me } from '@/lib/workspace-server';

/* What a person changes in their own workspace. Everything is stored under the signed-in name; no field can name somebody else. */

const done = (target: string, details: string, body?: CommandResult['body']): CommandResult => ({ target, details, stamps: ['workspace_records'], body });
const own = (cmd: ProjectCommand) => workspaceRecords(cmd.db, cmd.username, 'entry').find(row => row.id === clean(cmd.body.id, 60)) || refuse('This entry is not in your calendar.', 404);
const settle = (cmd: ProjectCommand, patch: Partial<AlertSettings>) => saveWorkspaceRecord(cmd.db, cmd.username, 'alerts', settingsId(cmd.username), { ...alertSettings(cmd.db, cmd.username), ...patch }, cmd.now);

type Action = (cmd: ProjectCommand, email: string) => CommandResult;
const ACTIONS: Record<string, Action> = {
  'entry-add': cmd => {
    const id = `CAL-${randomUUID()}`;
    const entry = entryInput(cmd.body);
    saveWorkspaceRecord(cmd.db, cmd.username, 'entry', id, entry, cmd.now);
    // The log says that something changed, not what a private entry is about.
    return done(id, `${entry.from} to ${entry.to}`, { id });
  },
  'entry-edit': cmd => {
    const id = String(own(cmd).id);
    const entry = entryInput(cmd.body);
    saveWorkspaceRecord(cmd.db, cmd.username, 'entry', id, entry, cmd.now);
    return done(id, `${entry.from} to ${entry.to}`, { id });
  },
  'entry-delete': cmd => {
    const entry = own(cmd);
    cmd.db.run('DELETE FROM workspace_records WHERE id = ? AND owner = ?', [String(entry.id), cmd.username]);
    return done(String(entry.id), `${entry.from} to ${entry.to}`);
  },
  mute: cmd => {
    const source = clean(cmd.body.source, 60) || refuse('Choose what to mute.');
    if (!canMute(source)) refuse('Safety notices cannot be muted.', 403);
    settle(cmd, { muted: [...new Set([...alertSettings(cmd.db, cmd.username).muted, source])] });
    return done(source, 'Alerts muted');
  },
  unmute: cmd => {
    const source = clean(cmd.body.source, 60) || refuse('Choose what to unmute.');
    settle(cmd, { muted: alertSettings(cmd.db, cmd.username).muted.filter(name => name !== source) });
    return done(source, 'Alerts on again');
  },
  email: (cmd, email) => {
    const on = cmd.body.on === true;
    if (on && !isEmailConfigured()) refuse('The ERP has no mail server set up yet. Ask IT.', 409);
    if (on && !email) refuse('Your account has no email address. Ask IT to add it.', 409);
    settle(cmd, { email: on });
    return done(cmd.username, on ? 'Daily email on' : 'Daily email off');
  },
  'report-language': cmd => {
    if (!isOrganizationManager(cmd.user as AccessActor)) refuse('The morning report is for the General Manager.', 403);
    const lang = cmd.body.lang === 'ar' ? 'ar' : 'en';
    settle(cmd, { reportLang: lang });
    return done(cmd.username, `Morning report in ${lang === 'ar' ? 'Arabic' : 'English'}`);
  },
  /** Notices that need no confirming. One that does is confirmed in HR's register. */
  'read-notices': cmd => {
    const ids = [...new Set((Array.isArray(cmd.body.ids) ? cmd.body.ids : []).map(String))].slice(0, 500);
    const actor = { ...cmd.user, username: cmd.username } as unknown as HrRelationActor;
    const notices = hrAnnouncements(cmd.db).filter(notice => ids.includes(notice.id) && announcementVisible(actor, notice) && !notice.requiresAcknowledgement);
    if (!notices.length) refuse('Choose a notice that was sent to you.');
    for (const notice of notices) saveWorkspaceRecord(cmd.db, cmd.username, 'notice-read', `read:${cmd.username}:${notice.id}`, { noticeId: notice.id, at: cmd.now }, cmd.now);
    return done(notices.map(notice => notice.reference).join(', ').slice(0, 200), `${notices.length} read`);
  },
};

/** Alerts go out after the change is saved. One that fails is written to the log; the change stays. */
export async function sendNotices(notices: Notice[], by: string) {
  for (const notice of notices) try {
    await addNotification({ user: notice.user, type: 'hr', title: notice.title, message: `${notice.title}: ${notice.message}`.slice(0, 600), ...(notice.link ? { link: notice.link } : {}), ...(notice.key ? { dedupeKey: `${notice.key}:${notice.user}` } : {}) }, by);
  } catch (cause) { console.error('[workspace] an alert was not saved:', cause); }
}

export async function workspaceCommand(req: NextRequest) {
  let email = '';
  let desk: JourneyDesk | undefined;
  let by = '';
  const response = await projectCommand(req, 'my-workspace', cmd => {
    const journey = Object.hasOwn(JOURNEY_ACTIONS, cmd.action);
    if (!journey && !Object.hasOwn(ACTIONS, cmd.action)) refuse('Unknown action.');
    let result: CommandResult;
    if (journey) { const { target, details, body } = JOURNEY_ACTIONS[cmd.action](cmd, desk!, randomUUID()); result = done(target, details, body); } else result = ACTIONS[cmd.action](cmd, email);
    putRow(cmd.db, 'workspace_audit_log', { id: `WAUD-${randomUUID()}`, action: cmd.action, entity: 'my-workspace', entityId: result.target, user: cmd.username, date: cmd.now, details: result.details.slice(0, 500) });
    return result;
  }, async cmd => {
    by = cmd.username;
    if (cmd.action === 'email') email = (await resolveSystemUser(cmd.username))?.email || '';
    if (Object.hasOwn(JOURNEY_ACTIONS, cmd.action)) desk = await journeyDesk(cmd.db, { ...cmd.user, username: cmd.username, name: cmd.actorName } as Me, cmd.body);
  });
  if (response.ok && desk) await sendNotices(desk.notices, by);
  return response;
}
