import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { adminLetterCodec, toAdvancedLetter } from '@/lib/admin-datasets';
import { aed, countField, DECIDE, decide, done, idOf, isHead, lines, mayChange, members, missionOf, missionsNow, momentField, mustHead, mustStaff, newId, reasonOf, record, removeFiles, removeRecord, row, siteOf, unknown, words, yes, type Handler } from '@/lib/exploration-base';
import { issueDocumentNumber } from '@/lib/document-number';
import { warningOpen } from '@/lib/destination-rules';
import { missions, tracking } from '@/lib/exploration-missions';
import {
  AID_LEVELS, BUDGET_CHAIN, CHARGED, CHECK_RULES, CONDITIONS, day, FIND_TYPES, findPrefix, findPriority, FINANCE, fixesOf, FLOOD, gpsOf, GRADES, HEAD, INCIDENT_KINDS, KIT_KINDS, kitStage, LINES, listOf, missionLive, notCleared, num, peopleOf,
  readGpx, REPORTS, RESURVEY, ROLES, ROPE_LEVELS, ropeEnds, SCHEDULES, SEVERITIES, SITE_TYPES, surveyStage, text, THREATS, type Track, UNPLANNED, WAITING, WARNING_TYPES, warningActive, WEATHER,
} from '@/lib/exploration-rules';
import { alertPeople, alertSeat, DEPARTMENT, equipmentRows, expRecords, financeBudget, hasExpFiles, hasOwnHead, linesNow, nextExpNumber, saveExpFiles, saveExpRecord, seatHolders, tracksOf, type ExplorationCommand } from '@/lib/exploration-server';
import { purchaseCodec } from '@/lib/finance-datasets';
import { amountField, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { cleanMedia } from '@/lib/media-privacy';
import { clean, dateField, isActor, putRow, refuse, type Row } from '@/lib/project-records';
import { dutyState } from '@/lib/training-links';
import type { AdminLetter, PurchaseRequest } from '@/types';

const filesText = (count: number) => (count === 1 ? '1 file' : `${count} files`);

/*
 * Every change an Exploration page can make, one handler for each register. A
 * handler refuses with `refuse(...)`; whatever it wrote is then rolled back.
 */

/* ── Sites and trails ──────────────────────────────────────────────────── */

const SITES = 'exploration_sites';
/** The one track among the dropped files. */
function trackOf(cmd: ExplorationCommand, required: boolean): Track | null {
  const files = tracksOf(cmd.body.gpx);
  if (!files.length) return required ? refuse('Choose the GPX track.') : null;
  if (files.length > 1) refuse('Choose one GPX track.');
  const track = readGpx(files[0].xml);
  return typeof track === 'string' ? refuse(track) : track;
}
const onMap = (track: Track): Row => ({ distance: track.km, gpsLat: track.latitude, gpsLng: track.longitude, track: track.points });
const sites: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const input = () => {
    const words1 = textFields(body, { name: { label: 'name' }, type: { label: 'type', options: SITE_TYPES }, grade: { label: 'grade', options: GRADES }, hazards: { label: 'hazards', limit: 2000 }, resurveyEvery: { label: 're-survey time', options: RESURVEY }, description: { label: 'description', optional: true, limit: 2000 } });
    const { grade, ...rest } = words1;
    return { ...rest, difficulty: grade, maxGroup: countField(body.maxGroup, 'largest group', { optional: true, max: 200 }) };
  };
  const twin = (name: string, key = '') => { if (tableRows(db, SITES).some(site => site.id !== key && normalizeAccess(site.name) === normalizeAccess(name))) refuse('A site or trail with this name already exists.', 409); };
  if (action === 'create') {
    const next = input();
    twin(next.name);
    const track = trackOf(cmd, true)!;
    const key = nextExpNumber(db, tableRows(db, SITES).map(site => site.id), 'RT-');
    saveRow(db, SITES, key, { ...next, ...onMap(track), status: 'New', submittedAt: cmd.today, createdBy: cmd.username, createdDate: cmd.now });
    saveExpFiles(cmd, body.gpx, key, { gpx: true });
    saveExpRecord(db, 'survey', newId('XSV'), { siteId: key, siteName: next.name, date: cmd.today, km: track.km, first: true, by: cmd.actorName }, cmd.now);
    return done(key, `${key}: ${next.name}, ${track.km} km`, [SITES], { message: `Saved. The track is ${track.km} km long.` });
  }
  const site = siteOf(cmd, body.id);
  const key = text(site.id);
  const save = (patch: Row) => saveRow(db, SITES, key, { ...patch, updatedDate: cmd.now });
  if (action === 'update') {
    const next = input();
    twin(next.name, key);
    const track = trackOf(cmd, false);
    save({ ...next, ...(track ? onMap(track) : {}) });
    if (track) saveExpFiles(cmd, body.gpx, key, { gpx: true });
    for (const mission of missionsNow(cmd).filter(item => item.siteId === key && item.targetArea !== next.name)) saveRow(db, 'exploration_missions', text(mission.id), { targetArea: next.name });
    return done(key, `${next.name} changed`, [SITES]);
  }
  if (action === 'delete') {
    mustHead(cmd, 'delete a site or trail');
    const used = missionsNow(cmd).some(item => item.siteId === key) || site.destId || ['check', 'warning', 'incident'].some(kind => expRecords(db, kind).some(item => item.siteId === key));
    if (used) refuse('This route already has records, so it cannot be deleted. Close it instead.', 409);
    db.run(`DELETE FROM ${SITES} WHERE id = ?`, [key]);
    for (const survey of expRecords(db, 'survey').filter(item => item.siteId === key)) removeRecord(cmd, text(survey.id));
    removeFiles(cmd, key);
    return done(key, `Deleted: ${site.name}`, [SITES]);
  }
  if (action === 'plan-survey') {
    if (site.status === 'Closed') refuse('This route is closed.', 409);
    const date = dateField(body.date, 'survey day', true);
    if (date < cmd.today) refuse('The survey day has passed.');
    const person = members(cmd).find(item => item.id === clean(body.memberId, 140)) || refuse('Choose who surveys it.');
    save({ surveyPlanned: date, surveyor: person.name });
    alertPeople(cmd, [person.name], 'Survey planned for you', `${site.name} on ${date}`);
    return done(key, `${site.name} · survey planned for ${date}, ${person.name}`, [SITES], { message: 'Survey planned' });
  }
  if (action === 'survey') {
    const track = trackOf(cmd, true)!;
    const date = dateField(body.date, 'survey day') || cmd.today;
    if (date > cmd.today) refuse('The survey day is in the future.');
    if (day(site.lastSurvey) > date) refuse(`A later survey of ${day(site.lastSurvey)} is already saved.`, 409);
    const hazards = clean(body.hazards, 2000);
    save({ ...onMap(track), lastSurvey: date, surveyedBy: cmd.actorName, surveyPlanned: '', surveyor: '', ...(hazards ? { hazards } : {}), ...(site.status === 'New' ? { status: 'Surveyed' } : {}) });
    saveExpFiles(cmd, body.gpx, key, { gpx: true });
    // The first track of a new route is the same ground, so its kilometres count once.
    const first = expRecords(db, 'survey').find(item => item.siteId === key && (day(item.date) === date || (item.first && day(item.date).slice(0, 4) === date.slice(0, 4))));
    if (first) removeRecord(cmd, text(first.id));
    saveExpRecord(db, 'survey', newId('XSV'), { siteId: key, siteName: site.name, date, km: track.km, by: cmd.actorName }, cmd.now);
    return done(key, `${site.name} · surveyed ${date} · ${track.km} km`, [SITES], { message: `Survey saved. The track is ${track.km} km long.` });
  }
  if (action === 'hand-over') {
    mustHead(cmd, 'hand a route over');
    if (site.destId) refuse('This route is already handed over to Destinations.', 409);
    if (surveyStage(site, expRecords(db, 'check'), cmd.today) !== 'Surveyed') refuse('Only a route with a current survey can be handed over.', 409);
    if (tableRows(db, 'destinations').some(item => !Number(item.softDeleted || 0) && normalizeAccess(item.name) === normalizeAccess(site.name))) refuse('Destinations already has a site with this name.', 409);
    const type = ({ Trail: 'Mountain trail', Peak: 'Mountain trail', Wadi: 'Wadi', Coast: 'Beach' } as Record<string, string>)[text(site.type)] || 'Other';
    const destId = newId('DST');
    saveRow(db, 'destinations', destId, {
      name: site.name, type, region: '', address: '', latitude: site.gpsLat, longitude: site.gpsLng, visitorCapacity: 0, limits: [], gatePoints: [], trailPoints: [], status: 'Open', condition: '', softDeleted: 0,
      notes: `From Exploration (${key}). Grade ${site.difficulty}, ${num(site.distance)} km. Hazards: ${site.hazards}${num(site.maxGroup) ? `. Largest group ${num(site.maxGroup)}` : ''}`, explorationId: key, createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now,
    });
    save({ destId, handedOverAt: cmd.today, handedOverBy: cmd.actorName });
    cmd.alerts.push({ users: destinationPeople(cmd), title: 'New route from Exploration', message: `${site.name}, grade ${site.difficulty}, ${num(site.distance)} km. Add its capacity and hours on the Sites page.` });
    return done(key, `${site.name} · handed over to Destinations`, [SITES, 'destinations'], { message: 'Handed over. Destinations now has it on its Sites page.' });
  }
  if (action === 'close' || action === 'reopen') {
    mustHead(cmd, action === 'close' ? 'close a route' : 'open a route');
    const reason = reasonOf(cmd);
    if (action === 'close') {
      if (site.status === 'Closed') refuse('This route is already closed.', 409);
      const busy = missionsNow(cmd).find(item => item.siteId === key && item.status === 'In the field');
      if (busy) refuse(`${busy.id} is on this route now. Ask for another route first.`, 409);
      save({ status: 'Closed', closedReason: reason, closedAt: cmd.today });
      for (const mission of missionsNow(cmd).filter(item => item.siteId === key && missionLive(item))) alertPeople(cmd, [mission.teamLead, mission.createdBy], 'Your route is closed', `${mission.id}: ${site.name}. ${reason}`);
    } else {
      if (site.status !== 'Closed') refuse('This route is not closed.', 409);
      save({ status: day(site.lastSurvey) ? 'Surveyed' : 'New', closedReason: '', closedAt: '', reopenedReason: reason });
    }
    return done(key, `${site.name} · ${action === 'close' ? 'closed' : 'open again'}: ${reason}`, [SITES]);
  }
  return unknown();
};
const destinationPeople = (cmd: ExplorationCommand) => {
  const there = cmd.accounts.filter(user => !hasOrganizationAccess(user) && ['destination', 'destination admin', 'rangers'].includes(normalizeAccess(user.dept)));
  const heads = there.filter(user => ['manager', 'supervisor'].includes(normalizeAccess(user.role)));
  return (heads.length ? heads : there).map(user => user.username);
};

/* ── Route conditions ──────────────────────────────────────────────────── */

const DEST_TYPE: Record<string, string> = { Heat: 'Heat', Flood: 'Flash flood' };
function shareWarning(cmd: ExplorationCommand, warning: Row): string {
  const site = siteOf(cmd, warning.siteId);
  if (!site.destId) return refuse(`${site.name} is not handed over to Destinations, so there is no site there to warn.`, 409);
  const place = queryById(cmd.db, 'destinations', text(site.destId));
  if (!place || Number(place.softDeleted || 0)) return refuse('Destinations no longer has this site.', 409);
  const key = newId('DWRN');
  // A warning from here never closes a site there; only Destinations does that.
  saveRow(cmd.db, 'warnings', key, {
    destId: site.destId, destName: place.name, type: DEST_TYPE[text(warning.type)] || warning.type, accessRestriction: 'Warning only', riskDescription: warning.message, dateIdentified: cmd.today, reviewDate: warning.until || '',
    severity: warning.type === 'Closure' ? 'High' : 'Medium', status: 'Active', reportedBy: cmd.actorName, linkedRequestId: warning.id, createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now,
  });
  saveExpRecord(cmd.db, 'warning', text(warning.id), { sharedId: key, sharedAt: cmd.now }, cmd.now);
  cmd.alerts.push({ users: destinationPeople(cmd), title: `Warning from Exploration: ${warning.type}`, message: `${site.name}: ${warning.message}` });
  return key;
}
const conditions: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  if (action === 'check') {
    const site = siteOf(cmd);
    const input = textFields(body, { weather: { label: 'weather', options: WEATHER }, flood: { label: 'flood risk', options: FLOOD }, source: { label: 'source' }, note: { label: 'note', optional: true, limit: 1000 } });
    const heatText = String(body.heat ?? '').trim();
    const heat = Number(heatText);
    if (!heatText || !Number.isFinite(heat) || heat < -10 || heat > 60) refuse('Enter the temperature in °C.');
    saveExpRecord(db, 'check', newId('XCH'), { siteId: site.id, siteName: site.name, date: cmd.today, at: cmd.now, ...input, heat, by: cmd.actorName }, cmd.now);
    const stop = input.flood === 'High' || input.weather === 'Storm';
    if (stop) for (const mission of missionsNow(cmd).filter(item => item.siteId === site.id && ['Approved', 'In the field'].includes(text(item.status)) && day(item.startDate) <= cmd.today)) alertPeople(cmd, [mission.teamLead, mission.dutyOfficer], 'Your route is closed today', `${mission.id}, ${site.name}: ${input.weather}, flood risk ${input.flood}`);
    return done(text(site.id), `${site.name} · ${input.weather}, ${heat} °C, flood risk ${input.flood}`, [], { message: stop ? 'Saved. No team may leave for this route today.' : 'Check saved' });
  }
  const input = () => {
    const words1 = textFields(body, { type: { label: 'type', options: WARNING_TYPES }, message: { label: 'message', limit: 500 } });
    const until = dateField(body.until, 'last day');
    if (until && until < cmd.today) refuse('The last day has already passed.');
    return { ...words1, until };
  };
  if (action === 'issue') {
    const site = siteOf(cmd);
    const next = input();
    const key = nextExpNumber(db, expRecords(db, 'warning').map(item => item.id), 'XW-');
    saveExpRecord(db, 'warning', key, { ...next, siteId: site.id, siteName: site.name, status: 'Active', from: cmd.today, createdBy: cmd.username, by: cmd.actorName }, cmd.now);
    if (yes(body.share)) shareWarning(cmd, record(cmd, 'warning', key, 'Warning'));
    for (const mission of missionsNow(cmd).filter(item => item.siteId === site.id && missionLive(item))) alertPeople(cmd, [mission.teamLead, mission.dutyOfficer], `${next.type} warning on your route`, `${mission.id}, ${site.name}: ${next.message}`);
    return done(text(site.id), `${site.name} · ${key} ${next.type}: ${next.message}`, ['warnings'], { message: 'Warning issued' });
  }
  const warning = record(cmd, 'warning', idOf(cmd), 'Warning');
  if (!warningActive(warning, cmd.today)) refuse('This warning has already ended.', 409);
  const key = text(warning.id);
  if (action === 'update') {
    const next = input();
    saveExpRecord(db, 'warning', key, next, cmd.now);
    if (warning.sharedId && queryById(db, 'warnings', text(warning.sharedId))) saveRow(db, 'warnings', text(warning.sharedId), { type: DEST_TYPE[next.type] || next.type, riskDescription: next.message, reviewDate: next.until, updatedDate: cmd.now });
    return done(text(warning.siteId), `${warning.siteName} · ${key} changed: ${next.message}`, ['warnings']);
  }
  if (action === 'share') {
    if (warning.sharedId) refuse('This warning is already shared.', 409);
    shareWarning(cmd, warning);
    return done(text(warning.siteId), `${warning.siteName} · ${key} shared with Destinations`, ['warnings'], { message: 'Shared with Destinations' });
  }
  if (action === 'lift') {
    const reason = reasonOf(cmd);
    if (warning.type === 'Closure') mustHead(cmd, 'lift a closure');
    saveExpRecord(db, 'warning', key, { status: 'Lifted', liftedAt: cmd.now, liftedBy: cmd.actorName, liftReason: reason }, cmd.now);
    const there = warning.sharedId ? queryById(db, 'warnings', text(warning.sharedId)) : null;
    // If Destinations has made it stricter, ending it is their decision.
    if (there && warningOpen(there) && there.accessRestriction === 'Warning only') saveRow(db, 'warnings', text(there.id), { status: 'Closed', endedAt: cmd.today, endedBy: cmd.actorName, resolutionEvidence: reason, updatedDate: cmd.now });
    return done(text(warning.siteId), `${warning.siteName} · ${key} lifted: ${reason}`, ['warnings'], { message: 'Warning lifted' });
  }
  return unknown();
};

/* ── Heritage finds ────────────────────────────────────────────────────── */

const FINDS = 'exploration_petroglyphs';
const heritage: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const threats = () => { const list = words(body.threats); return list.length && list.every(item => THREATS.includes(item)) ? list : refuse('Choose the threats.'); };
  const input = () => ({
    ...textFields(body, { title: { label: 'title' }, type: { label: 'type', options: FIND_TYPES }, place: { label: 'place' }, description: { label: 'description in English', limit: 4000 }, descriptionAr: { label: 'description in Arabic', optional: true, limit: 4000 }, condition: { label: 'condition', options: CONDITIONS } }), threats: threats(),
  });
  /** The place goes to its own record. Nobody writes it into the history. */
  const spot = (key: string, required: boolean) => {
    const value = clean(body.gps, 60);
    if (!value) return required ? refuse('Enter the GPS location.') : undefined;
    const at = gpsOf(value) || refuse('Enter the GPS location as latitude, longitude. For example: 25.12345, 56.12345');
    saveExpRecord(db, 'find-place', key, at, cmd.now);
  };
  // A number like 25.12345 in a text that others read would give the place away.
  const noPlace = (...values: unknown[]) => { if (values.some(value => /\d{1,2}\.\d{3,}\s*°?\s*[NS]?\s*[,;/ ]\s*\d{1,3}\.\d{3,}/i.test(text(value)))) refuse('Write the exact place in GPS location only. Other people can read this text.'); };
  if (action === 'create') {
    const { title, ...next } = input();
    noPlace(title, next.place, next.description, next.descriptionAr);
    const key = nextExpNumber(db, tableRows(db, FINDS).map(find => find.id), findPrefix(next.type));
    saveRow(db, FINDS, key, { ...next, name: title, firstCondition: next.condition, priority: findPriority(next), status: 'Recorded', discoveredAt: cmd.today, researcher: cmd.actorName, createdBy: cmd.username, createdDate: cmd.now });
    spot(key, true);
    if (!saveExpFiles(cmd, body.files, key, { private: true }).length) refuse('Add at least one photo.');
    return done(key, `${key}: ${title}, ${next.condition}`, [FINDS], { message: `Saved as ${key}` });
  }
  if (action === 'action-done') {
    const step = record(cmd, 'protection', idOf(cmd), 'Protection action');
    if (step.doneAt) refuse('This action is already done.', 409);
    const find = row(cmd, FINDS, text(step.findId), 'Find');
    saveExpRecord(db, 'protection', text(step.id), { doneAt: cmd.today, doneBy: cmd.actorName }, cmd.now);
    const left = expRecords(db, 'protection').some(item => item.findId === find.id && !item.doneAt);
    if (!left && find.status === 'Needs protection') saveRow(db, FINDS, text(find.id), { status: 'Verified', updatedDate: cmd.now });
    return done(text(find.id), `${find.id} · protection done: ${step.text}`, [FINDS], { message: 'Marked as done' });
  }
  const find = row(cmd, FINDS, idOf(cmd), 'Find');
  const key = text(find.id);
  const save = (patch: Row) => saveRow(db, FINDS, key, { ...patch, updatedDate: cmd.now });
  if (action === 'update') {
    mayChange(cmd, find);
    const { title, ...next } = input();
    noPlace(title, next.place, next.description, next.descriptionAr);
    if (next.condition !== find.condition && expRecords(db, 'find-check').some(item => item.findId === key)) refuse('Record a condition check to change the condition.', 409);
    if (clean(body.gps, 60) && !cmd.team) refuse('Only the Exploration team can change the GPS location.', 403);
    save({ ...next, name: title, priority: findPriority(next), ...(next.condition !== find.condition ? { firstCondition: next.condition } : {}) });
    spot(key, false);
    saveExpFiles(cmd, body.files, key, { private: true });
    return done(key, `${key}: ${title} changed`, [FINDS]);
  }
  if (action === 'delete') {
    mustHead(cmd, 'delete a find');
    if (find.status !== 'Recorded') refuse('A verified find stays in the register.', 409);
    db.run(`DELETE FROM ${FINDS} WHERE id = ?`, [key]);
    db.run("DELETE FROM exploration_records WHERE id = ? AND kind = 'find-place'", [key]);
    removeFiles(cmd, key);
    return done(key, `Deleted: ${key} ${find.name}`, [FINDS]);
  }
  if (action === 'verify') {
    if (find.status !== 'Recorded') refuse('This find is already verified.', 409);
    if (isActor(cmd, find.createdBy) && !isSystemAdministrator(cmd.user)) refuse('Somebody other than the finder must verify it.', 403);
    const bad = find.condition === 'Damaged';
    save({ status: bad ? 'Needs protection' : 'Verified', verifiedAt: cmd.today, verifiedBy: cmd.actorName });
    return done(key, `${key} · verified`, [FINDS]);
  }
  if (action === 'check') {
    const next = textFields(body, { condition: { label: 'condition', options: CONDITIONS }, note: { label: 'note', optional: true, limit: 2000 } });
    noPlace(next.note);
    const list = threats();
    const before = text(find.condition);
    const worse = CONDITIONS.indexOf(next.condition) > CONDITIONS.indexOf(before);
    const id = newId('XFC');
    saveExpRecord(db, 'find-check', id, { findId: key, date: cmd.today, at: cmd.now, ...next, threats: list, before, worse, by: cmd.actorName }, cmd.now);
    saveExpFiles(cmd, body.files, key, { private: true });
    const need = next.condition === 'Damaged' || worse;
    save({ condition: next.condition, threats: list, priority: findPriority({ condition: next.condition, threats: list }), lastCheck: cmd.today, ...(need ? { status: 'Needs protection' } : {}) });
    if (need) alertSeat(cmd, HEAD, worse ? 'A find got worse' : 'A find needs protection', `${key} ${find.name}: ${before} to ${next.condition}`);
    return done(key, `${key} · checked: ${next.condition}${worse ? `, was ${before}` : ''}`, [FINDS], { message: worse ? 'Saved. It got worse, so it now needs protection.' : 'Check saved' });
  }
  if (action === 'protect') {
    const next = textFields(body, { text: { label: 'protection action', limit: 1000 }, owner: { label: 'person' } });
    noPlace(next.text);
    const due = dateField(body.due, 'due date', true);
    if (due < cmd.today) refuse('The due date has passed.');
    if (find.status === 'Recorded') refuse('Verify the find first.', 409);
    saveExpRecord(db, 'protection', newId('XPR'), { findId: key, ...next, due, by: cmd.actorName }, cmd.now);
    if (find.status !== 'Reported to authority') save({ status: 'Needs protection' });
    alertPeople(cmd, [next.owner], 'Protection action for you', `${key} ${find.name}: ${next.text}, by ${due}`);
    return done(key, `${key} · protection: ${next.text}, ${next.owner}, by ${due}`, [FINDS], { message: 'Protection action added' });
  }
  if (action === 'report') {
    if (find.status === 'Recorded') refuse('Verify the find first.', 409);
    if (find.status === 'Reported to authority') refuse('This find is already reported.', 409);
    const next = textFields(body, { recipient: { label: 'authority' }, message: { label: 'message', limit: 4000 } });
    noPlace(next.message);
    const id = 'LTR-' + randomUUID();
    const letterNo = issueDocumentNumber(db, 'LTR-OUT', cmd.today, 'exploration-letter:' + id);
    const lines1 = [`${key}: ${find.name} (${find.type})`, `Place: ${find.place}`, `Condition: ${find.condition}. Threats: ${listOf(find.threats).join(', ')}. Priority: ${find.priority}.`, text(find.description), next.message, 'The exact location is given to the authority in person by the Exploration team.'];
    const body2 = lines1.map(line => `<p>${line.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/\n/g, '<br>')}</p>`).join('');
    const letter: AdminLetter = {
      id, letterNo, date: cmd.today, subject: `Heritage find ${key}: ${find.name}`, type: 'External', recipient: next.recipient, description: lines1.join('\n'), priority: find.priority === 'High' ? 'High' : 'Medium', status: 'Draft',
      createdBy: cmd.username, createdByName: cmd.actorName, attachments: [], comments: [], direction: 'Outgoing', referenceNo: key, senderDept: DEPARTMENT,
    };
    putRow(db, 'admin_letters', adminLetterCodec.toRow({ ...toAdvancedLetter(letter), body: body2 }) as Row);
    save({ status: 'Reported to authority', reportedAt: cmd.today, reportedTo: next.recipient, letterId: id, letterNo });
    alertPeople(cmd, cmd.accounts.filter(user => normalizeAccess(user.dept) === 'administration').map(user => user.username), 'Letter to an authority to send', `${letterNo}: ${letter.subject}, to ${next.recipient}`);
    return done(key, `${key} · reported to ${next.recipient} · ${letterNo}`, [FINDS, 'admin_letters'], { message: `Letter ${letterNo} is a draft in Administration, Outgoing.` });
  }
  return unknown();
};

/* ── Field reports and media ───────────────────────────────────────────── */

const REPORT = 'exploration_reports';
const MEDIA_NAME = /\.(jpe?g|png|mp4)$/i;
const fieldReports: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const input = (draft: boolean, before: Row = {}) => {
    const mission = missionOf(cmd);
    if (!['In the field', 'Debrief'].includes(text(mission.status)) && mission.id !== before.missionId) refuse('Choose a mission that is in the field or in debrief.', 409);
    const next = textFields(body, { summary: { label: 'summary', limit: 6000 }, findings: { label: 'findings', optional: true, limit: 6000 }, incidents: { label: 'incidents and near misses', optional: true, limit: 4000 }, lessons: { label: 'lessons learned', limit: 4000 } }, draft);
    const old = (Array.isArray(before.lessons) ? before.lessons : []) as Row[];
    return { missionId: mission.id, missionName: mission.title, content: next.summary, hazards: next.incidents, incidents: next.incidents, findings: lines(next.findings), lessons: lines(next.lessons).map(item => old.find(lesson => lesson.text === item) || { id: randomUUID().slice(0, 8), text: item }) };
  };
  const files = (key: string) => saveExpFiles(cmd, body.files, key, { video: true, gpx: true });
  const tell = (key: string, mission: unknown) => alertSeat(cmd, HEAD, 'Field report to review', `${key}: ${mission}`);
  if (action === 'create' || action === 'draft') {
    const next = input(action === 'draft');
    if (tableRows(db, REPORT).some(item => item.missionId === next.missionId && item.createdBy === cmd.username && item.status !== 'Reviewed')) refuse('You already have an open report for this mission. Change that one.', 409);
    const key = nextExpNumber(db, tableRows(db, REPORT).map(item => item.id), `FR-${cmd.today.slice(0, 4)}-`);
    saveRow(db, REPORT, key, { ...next, author: cmd.actorName, date: cmd.today, status: action === 'draft' ? 'Draft' : 'Submitted', submittedAt: action === 'draft' ? '' : cmd.now, createdBy: cmd.username, createdDate: cmd.now });
    files(key);
    if (action === 'create') tell(key, next.missionName);
    return done(key, `${key}: ${next.missionName}${action === 'draft' ? ' · draft' : ''}`, [REPORT], { message: action === 'draft' ? 'Draft saved' : `Sent to the ${HEAD}` });
  }
  const item = row(cmd, REPORT, idOf(cmd), 'Report');
  const key = text(item.id);
  const title = `${key}: ${item.missionName}`;
  const save = (patch: Row) => saveRow(db, REPORT, key, { ...patch, updatedDate: cmd.now });
  if (action === 'update') {
    mayChange(cmd, item);
    if (!['Draft', 'Returned'].includes(text(item.status))) refuse('A report that was sent can no longer be changed.', 409);
    const send = yes(body.send);
    save({ ...input(!send, item), ...(send ? { status: 'Submitted', submittedAt: cmd.now } : {}) });
    files(key);
    if (send) tell(key, item.missionName);
    return done(key, `${title}${send ? ' · sent' : ' changed'}`, [REPORT], { message: send ? `Sent to the ${HEAD}` : 'Saved' });
  }
  if (action === 'delete') {
    mayChange(cmd, item);
    if (item.status !== 'Draft') refuse('Only a draft can be deleted.', 409);
    db.run(`DELETE FROM ${REPORT} WHERE id = ?`, [key]);
    removeFiles(cmd, key);
    return done(key, `Deleted: ${title}`, [REPORT]);
  }
  if (action === 'approve' || action === 'return') {
    if (item.status !== 'Submitted') refuse('This report is not waiting for a review.', 409);
    const { decision, reason, text: words1 } = decide(cmd, HEAD, { ...item, waitingSince: item.submittedAt }, 'Field report', title, [item.createdBy]);
    save({ status: decision === 'Approved' ? 'Reviewed' : 'Returned', reviewNote: reason, reviewedBy: cmd.actorName, reviewedAt: cmd.now });
    return done(key, `${title} · ${decision === 'Approved' ? `Reviewed${reason ? `: ${reason}` : ''}` : words1}`, [REPORT]);
  }
  if (action === 'lesson') {
    const list = (Array.isArray(item.lessons) ? item.lessons : []) as Row[];
    const lesson = list.find(entry => entry.id === clean(body.lessonId, 40)) || refuse('Choose the lesson.');
    if (lesson.actedAt) refuse('This lesson is already acted on.', 409);
    const what = clean(body.what, 1000) || refuse('Write what was changed.');
    save({ lessons: list.map(entry => entry.id === lesson.id ? { ...entry, actedAt: cmd.today, actedBy: cmd.actorName, what } : entry) });
    return done(key, `${title} · lesson acted on: ${lesson.text}. ${what}`, [REPORT], { message: 'Lesson marked as acted on' });
  }
  if (action === 'send-media') {
    if (item.status !== 'Reviewed') refuse('The report must be reviewed before its media leaves the department.', 409);
    const ids = words(body.fileIds);
    if (!ids.length) refuse('Choose the photos or video.');
    const people = clean(body.people, 300);
    const sent = listOf(item.sentFiles);
    for (const id of ids) {
      const file = queryById(db, 'exploration_files', id);
      if (!file || file.recordId !== key || !MEDIA_NAME.test(text(file.name))) return refuse('Choose photos or video of this report.');
      if (sent.includes(id)) refuse(`${file.name} is already in the Marketing library.`, 409);
      const known = tableRows(db, 'marketing_media').flatMap(media => [media.id, media.ref]).map(ref => Number(/^AST-(\d+)$/.exec(text(ref))?.[1] || 0));
      const ref = 'AST-' + String(Math.max(0, ...known) + 1).padStart(4, '0');
      const content = cleanMedia(text(file.name), file.content as Uint8Array);
      saveRow(db, 'marketing_media', ref, { ref, name: `${item.missionName}: ${file.name}`.slice(0, 300), kind: /mp4$/i.test(text(file.name)) ? 'Video' : 'Photo', place: '', tags: 'Exploration', rights: 'Own', people, expiry: '', status: 'Waiting approval', archived: 0, uploadedBy: cmd.actorName, uploadDate: cmd.today, createdBy: cmd.username, usedIn: [], fromReport: key });
      db.run('INSERT INTO marketing_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), ref, file.name as string, content.length, cmd.actorName, cmd.now, content]);
      sent.push(id);
    }
    save({ sentFiles: sent, sentAt: cmd.today });
    const marketing = cmd.accounts.filter(user => normalizeAccess(user.dept) === 'marketing' && normalizeAccess(user.role) === 'manager');
    cmd.alerts.push({ users: marketing.map(user => user.username), title: 'Media from Exploration to approve', message: `${filesText(ids.length)} from ${item.missionName}` });
    return done(key, `${title} · ${filesText(ids.length)} sent to Marketing`, [REPORT, 'marketing_media'], { message: `${filesText(ids.length)} ${ids.length === 1 ? 'is' : 'are'} in the Marketing media library, waiting for approval.` });
  }
  return unknown();
};

/* ── Incidents ─────────────────────────────────────────────────────────── */

const incidents: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const input = () => {
    const next = textFields(body, { what: { label: 'what happened', limit: 4000 }, kind: { label: 'kind', options: INCIDENT_KINDS }, severity: { label: 'severity', options: SEVERITIES }, people: { label: 'people involved', optional: true, limit: 1000 } });
    const at = momentField(cmd, dateField(body.date, 'date', true), clean(body.time, 5) || refuse('Enter the time.'), 'time');
    const where = clean(body.where, 140) || refuse('Choose the mission or route.');
    const mission = missionsNow(cmd).find(item => item.id === where);
    const site = siteOf(cmd, mission ? mission.siteId : where);
    return { ...next, at, missionId: mission?.id || '', siteId: site.id, place: mission ? `${mission.id} · ${mission.title}` : site.name, amount: next.kind === 'Fine' ? amountField(body.amount, 'amount of the fine') : 0 };
  };
  if (action === 'create') {
    const next = input();
    const key = nextExpNumber(db, expRecords(db, 'incident').map(item => item.id), 'INC-');
    saveExpRecord(db, 'incident', key, { ...next, status: 'Reported', actions: [], createdBy: cmd.username, reportedBy: cmd.actorName }, cmd.now);
    saveExpFiles(cmd, body.files, key);
    alertSeat(cmd, HEAD, `${next.severity === 'Minor' ? '' : `${next.severity}: `}${next.kind}`, `${key}, ${next.place}: ${next.what.slice(0, 200)}`);
    return done(key, `${key}: ${next.kind}, ${next.place}`, [], { message: next.kind === 'Near miss' ? 'Thank you. Reporting near misses keeps everybody safe.' : 'Reported' });
  }
  const item = record(cmd, 'incident', idOf(cmd), 'Incident');
  const key = text(item.id);
  const title = `${key}: ${item.kind}, ${item.place}`;
  const save = (patch: Row) => saveExpRecord(db, 'incident', key, patch, cmd.now);
  const fixes = fixesOf(item);
  if (item.status === 'Closed') refuse('This incident is closed.', 409);
  if (action === 'update') {
    mayChange(cmd, item);
    save(input());
    saveExpFiles(cmd, body.files, key);
    return done(key, `${title} changed`);
  }
  if (action === 'delete') {
    mayChange(cmd, item);
    if (item.status !== 'Reported' || item.auto) refuse('An incident that is investigated stays in the register.', 409);
    removeRecord(cmd, key);
    return done(key, `Deleted: ${title}`);
  }
  if (action === 'investigate') {
    if (item.status !== 'Reported') refuse('The investigation has already started.', 409);
    const owner = clean(body.owner, 160) || refuse('Choose who investigates.');
    save({ status: 'Investigating', investigator: owner });
    alertPeople(cmd, [owner], 'Incident for you to investigate', title);
    return done(key, `${title} · investigated by ${owner}`);
  }
  if (action === 'add-action') {
    const rootCause = clean(body.rootCause, 2000) || text(item.rootCause) || refuse('Write the root cause first.');
    const next = textFields(body, { text: { label: 'corrective action', limit: 1000 }, owner: { label: 'person' } });
    const due = dateField(body.due, 'due date', true);
    if (due < cmd.today) refuse('The due date has passed.');
    save({ rootCause, status: 'Actions open', actions: [...fixes, { id: randomUUID().slice(0, 8), ...next, due }], investigator: item.investigator || cmd.actorName });
    alertPeople(cmd, [next.owner], 'Corrective action for you', `${title}: ${next.text}, by ${due}`);
    return done(key, `${title} · action: ${next.text}, ${next.owner}, by ${due}`, [], { message: 'Action added' });
  }
  if (action === 'action-done') {
    const fix = fixes.find(entry => entry.id === clean(body.actionId, 40)) || refuse('Choose the action.');
    if (fix.doneAt) refuse('This action is already done.', 409);
    save({ actions: fixes.map(entry => entry.id === fix.id ? { ...entry, doneAt: cmd.today, doneBy: cmd.actorName, note: clean(body.note, 1000) } : entry) });
    return done(key, `${title} · done: ${fix.text}`, [], { message: 'Action done' });
  }
  if (action === 'close') {
    mustHead(cmd, 'close an incident');
    const rootCause = clean(body.rootCause, 2000) || text(item.rootCause) || refuse('Write the root cause before closing.');
    const open = fixes.filter(fix => !fix.doneAt);
    if (open.length) refuse(`Still open: ${open.map(fix => fix.text).join(', ')}.`, 409);
    if (!fixes.length && item.kind !== 'Fine' && item.kind !== 'Near miss') refuse('Add at least one corrective action first.', 409);
    save({ rootCause, status: 'Closed', closedAt: cmd.now, closedBy: cmd.actorName });
    return done(key, `${title} · closed`);
  }
  return unknown();
};

/* ── Team and guides ───────────────────────────────────────────────────── */

const TEAM = 'exploration_team';
const team: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const all = members(cmd);
  const certificates = (before: Row = {}) => {
    const next = textFields(body, { firstAid: { label: 'first aid level', options: AID_LEVELS }, ropeLevel: { label: 'rope or cave level', options: ROPE_LEVELS, optional: true } });
    const ropeLevel = next.ropeLevel || 'None';
    const aidUntil = next.firstAid === 'None' ? '' : dateField(body.aidUntil, 'certificate expiry', true);
    const ropeUntil = ropeLevel === 'None' ? '' : dateField(body.ropeUntil, 'rope or cave certificate expiry', true);
    const changed = next.firstAid !== before.firstAid || ropeLevel !== (before.ropeLevel || 'None') || aidUntil !== day(before.aidUntil) || ropeUntil !== day(before.ropeUntil);
    return { patch: { firstAid: next.firstAid, ropeLevel, aidUntil, ropeUntil }, changed, needsCopy: next.firstAid !== 'None' || ropeLevel !== 'None' };
  };
  if (action === 'create') {
    const empId = clean(body.empId, 140);
    const person = empId ? queryById(db, 'employees', empId) : null;
    if (empId && !person) refuse('Choose the person.');
    const name = text(person?.name) || clean(body.outsideName, 200) || refuse('Choose the person, or write the name of somebody from outside.');
    const key = empId || newId('XMB');
    if (all.some(item => item.id === key && item.listed) || (!empId && all.some(item => normalizeAccess(item.name) === normalizeAccess(name)))) refuse(`${name} is already in the team.`, 409);
    const { role } = textFields(body, { role: { label: 'role', options: ROLES } });
    const cert = certificates();
    const proof = !!empId && dutyState(db, empId, 'First aid', cmd.today).state === 'valid';
    saveRow(db, TEAM, key, { name, role, ...cert.patch, phone: clean(body.phone, 40), active: 1, removed: 0, clearedAt: '', createdBy: cmd.username, createdDate: cmd.now });
    if (!saveExpFiles(cmd, body.files, key).length && cert.needsCopy && !proof) refuse('Add the certificate copy.');
    alertSeat(cmd, HEAD, 'New team member to clear', `${name}, ${role}`);
    return done(key, `${name}, ${role}`, [TEAM], { message: `Added. The ${HEAD} checks the certificates and clears the person.` });
  }
  const person = all.find(item => item.id === idOf(cmd)) || refuse('Person not found.', 404);
  const key = text(person.id);
  /** A person HR lists but nobody has added gets a card with the first change. */
  const save = (patch: Row) => saveRow(db, TEAM, key, { name: person.name, active: person.active === false ? 0 : 1, ...patch, updatedDate: cmd.now });
  if (action === 'update') {
    if (!isHead(cmd) && !isActor(cmd, person.name)) refuse(`Only the person or the ${HEAD} can change this.`, 403);
    const { role } = textFields(body, { role: { label: 'role', options: ROLES } });
    // A bigger role needs a new clearance.
    save({ role, phone: clean(body.phone, 40), ...(role !== person.role ? { clearedAt: '', canLead: '' } : {}) });
    return done(key, `${person.name} · ${role}`, [TEAM]);
  }
  if (action === 'certificate') {
    if (!isHead(cmd) && !isActor(cmd, person.name)) refuse(`Only the person or the ${HEAD} can change this.`, 403);
    const cert = certificates(person);
    if (!saveExpFiles(cmd, body.files, key).length && cert.changed && cert.needsCopy) refuse('Add the certificate copy.');
    save({ ...cert.patch, clearedAt: '' });
    alertSeat(cmd, HEAD, 'Certificate to check', `${person.name}: ${cert.patch.firstAid}${cert.patch.ropeLevel !== 'None' ? `, ${cert.patch.ropeLevel}` : ''}`);
    return done(key, `${person.name} · certificate: ${cert.patch.firstAid} ${cert.patch.aidUntil}${cert.patch.ropeLevel !== 'None' ? `, ${cert.patch.ropeLevel} ${cert.patch.ropeUntil}` : ''}`, [TEAM], { message: `Saved. The ${HEAD} checks it and clears the person.` });
  }
  if (action === 'clear') {
    mustHead(cmd, 'clear a person for the field');
    if (isActor(cmd, person.name) && !isSystemAdministrator(cmd.user) && seatHolders(db, cmd.accounts, HEAD, [cmd.username]).concat(cmd.accounts.filter(user => hasOrganizationAccess(user))).some(user => user.username !== cmd.username)) refuse('Somebody else must clear you: the Main Manager can do it.', 403);
    if (!person.role) refuse('Set the role with Edit first.', 409);
    const lead = clean(body.canLead, 20);
    if (lead && lead !== 'May not lead' && !GRADES.includes(lead)) refuse('Choose a valid grade.');
    const canLead = GRADES.includes(lead) ? lead : '';
    if (canLead && !['Leader', 'Guide'].includes(text(person.role))) refuse('Only a Leader or a Guide may lead.');
    const why = notCleared({ ...person, clearedAt: cmd.now }, cmd.today);
    if (why) refuse(`${person.name} ${why}.`, 409);
    if (text(person.firstAid) && person.firstAid !== 'None' && person.aidFrom !== 'Training' && !hasExpFiles(db, key)) refuse('There is no certificate copy to check. Add it with Upload certificate.', 409);
    save({ clearedAt: cmd.now, clearedBy: cmd.actorName, canLead });
    alertPeople(cmd, [person.name], 'You are cleared for the field', canLead ? `You may lead routes up to ${canLead}.` : `Role: ${person.role}`);
    return done(key, `${person.name} · cleared${canLead ? ` · may lead up to ${canLead}` : ''}`, [TEAM], { message: `${person.name} is cleared for the field` });
  }
  if (action === 'delete') {
    mustHead(cmd, 'take a person out of the team');
    if (missionsNow(cmd).some(item => missionLive(item) && peopleOf(item).includes(key))) refuse('This person is on an open mission.', 409);
    if (!person.listed && !person.outside) refuse('This person belongs to the Exploration department in HR and stays on the list.', 409);
    save({ removed: 1, clearedAt: '', canLead: '' });
    return done(key, `${person.name} · taken out of the team`, [TEAM]);
  }
  return unknown();
};

/* ── Kit and devices ───────────────────────────────────────────────────── */

const kit: Handler = cmd => {
  const { action, body, db } = cmd;
  if (DECIDE.includes(action)) {
    const ask = record(cmd, 'equipment', idOf(cmd), 'Request');
    const seat = text(ask.waitingFor);
    if (ask.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
    const title = `${ask.name} × ${ask.quantity}`;
    const signed = listOf(ask.signed);
    if (action === 'approve') {
      if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
      if (seat === FINANCE) {
        const line = linesNow(db, cmd.today).find(item => item.line === LINES[1]);
        if (!line || line.free < num(ask.amount)) refuse(`The ${LINES[1]} line has ${aed(Math.max(0, line?.free || 0))} left and this costs ${aed(ask.amount)}. Ask for a budget transfer first.`, 409);
      }
    }
    const next = action === 'approve' && seat === HEAD ? FINANCE : '';
    const { decision, reason, text: words1 } = decide(cmd, seat, ask, 'Equipment', title, [ask.createdBy], { quiet: !!next });
    if (next) {
      saveExpRecord(db, 'equipment', text(ask.id), { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }, cmd.now);
      alertSeat(cmd, next, 'Equipment waiting for you', `Exploration, ${title}: ${aed(ask.amount)}`);
      return done(text(ask.id), `${title} · ${seat}: ${words1}`, [], { message: 'Approved. Finance is next.' });
    }
    let purchaseId = '';
    if (decision === 'Approved') {
      purchaseId = 'PR-' + randomUUID();
      const quantity = num(ask.quantity) || 1;
      const purchase: PurchaseRequest = {
        id: purchaseId, itemName: text(ask.name).slice(0, 300), description: text(ask.reason), quantity, estimatedCost: Math.round(num(ask.amount) / quantity * 100) / 100, totalCost: num(ask.amount), department: DEPARTMENT, priority: 'Medium', status: 'Pending Manager Approval',
        requestedBy: text(ask.requester), requestedDate: cmd.today, approvedBy: '', approvedDate: '', attachments: [], notes: `Exploration equipment ${ask.id}, approved by Finance`,
      };
      putRow(db, 'purchase_requests', purchaseCodec.toRow(purchase) as Row);
    }
    saveExpRecord(db, 'equipment', text(ask.id), { status: decision, waitingFor: '', purchaseId, decidedAt: cmd.now, decisionReason: reason }, cmd.now);
    return done(text(ask.id), `${title} · ${seat}: ${words1}`, ['purchase_requests'], purchaseId ? { message: 'Approved. The purchase request is in Finance.' } : {});
  }
  mustStaff(cmd);
  if (action === 'request') {
    const next = textFields(body, { name: { label: 'item' }, reason: { label: 'reason', limit: 2000 } });
    const amount = amountField(body.amount, 'cost') || refuse('Enter the cost.');
    const quantity = countField(body.quantity, 'quantity', { max: 10000 });
    const own = isHead(cmd);
    const key = nextExpNumber(db, expRecords(db, 'equipment').map(item => item.id), 'XEQ-');
    saveExpRecord(db, 'equipment', key, { ...next, amount, quantity, status: WAITING, waitingFor: own ? FINANCE : HEAD, waitingSince: cmd.now, signed: [], createdBy: cmd.username, requester: cmd.actorName }, cmd.now);
    saveExpFiles(cmd, body.files, key);
    alertSeat(cmd, own ? FINANCE : HEAD, 'Equipment waiting for you', `Exploration, ${next.name} × ${quantity}: ${aed(amount)}`);
    return done(key, `${next.name} × ${quantity}, ${aed(amount)}`, [], { message: `Sent to ${own ? 'Finance' : `the ${HEAD}`}` });
  }
  if (action === 'withdraw') {
    const ask = record(cmd, 'equipment', idOf(cmd), 'Request');
    if (!isActor(cmd, ask.createdBy)) refuse('Only the person who asked can take this back.', 403);
    if (![WAITING, 'Returned'].includes(text(ask.status))) refuse('This request is already decided.', 409);
    saveExpRecord(db, 'equipment', text(ask.id), { status: 'Withdrawn', waitingFor: '' }, cmd.now);
    return done(text(ask.id), `${ask.name} · taken back`);
  }
  const input = () => {
    const next = textFields(body, { name: { label: 'name' }, kind: { label: 'kind', options: KIT_KINDS }, every: { label: 'check time', options: CHECK_RULES }, serial: { label: 'serial number', optional: true, limit: 80 } });
    const bought = dateField(body.bought, 'day bought');
    if (bought > cmd.today) refuse('The day bought is in the future.');
    if (next.kind === 'Rope' && !bought) refuse('A rope needs the day it was bought, because it is retired after 5 years.');
    return { ...next, bought };
  };
  if (action === 'create') {
    const next = input();
    const key = nextExpNumber(db, expRecords(db, 'kit').map(item => item.id), 'EXK-', 2);
    saveExpRecord(db, 'kit', key, { ...next, status: 'In store', createdBy: cmd.username }, cmd.now);
    return done(key, `${key}: ${next.name}`, [], { message: `Added as ${key}. Record its first check to make it ready.` });
  }
  const item = record(cmd, 'kit', idOf(cmd), 'Item');
  const key = text(item.id);
  const title = `${key}: ${item.name}`;
  const save = (patch: Row) => saveExpRecord(db, 'kit', key, patch, cmd.now);
  if (action === 'delete') {
    mustHead(cmd, 'delete an item');
    if (item.missionId || expRecords(db, 'kit-check').some(check => check.kitId === key) || missionsNow(cmd).some(mission => [text(mission.deviceId), ...listOf(mission.kitIds)].includes(key))) refuse('This item has records. Retire it instead.', 409);
    removeRecord(cmd, key);
    return done(key, `Deleted: ${title}`);
  }
  if (item.status === 'Retired') refuse('This item is retired.', 409);
  if (action === 'update') { save(input()); return done(key, `${title} changed`); }
  if (action === 'check') {
    const next = textFields(body, { result: { label: 'result', options: ['Passed', 'Failed'] }, fall: { label: 'big fall', options: ['No', 'Yes'], optional: true }, note: { label: 'note', optional: true, limit: 1000 } });
    const battery = item.kind === 'Satellite device' ? countField(body.battery, 'battery level', { min: 0, max: 100 }) : 0;
    if (next.result === 'Failed' && !next.note) refuse('Write what is wrong.');
    const fall = item.kind === 'Rope' && next.fall === 'Yes';
    const old = !!ropeEnds(item) && ropeEnds(item) <= cmd.today;
    saveExpRecord(db, 'kit-check', newId('XKC'), { kitId: key, name: item.name, date: cmd.today, ...next, battery, by: cmd.actorName }, cmd.now);
    save({ lastCheck: cmd.today, lastResult: next.result, checkedBy: cmd.actorName, ...(item.kind === 'Satellite device' ? { battery } : {}), ...(item.missionId ? {} : { checkedSince: next.result === 'Passed' }), ...(fall || old ? { status: 'Retired', retiredAt: cmd.today, retiredReason: fall ? 'Big fall' : 'Older than 5 years', missionId: '' } : {}) });
    return done(key, `${title} · check ${next.result.toLowerCase()}${next.note ? `: ${next.note}` : ''}${fall || old ? ' · retired' : ''}`, [], { message: fall ? 'Saved. A rope is retired after a big fall.' : old ? 'Saved. This rope is older than 5 years, so it is retired.' : item.kind === 'Satellite device' && battery < CHARGED ? `Saved. Charge it to ${CHARGED}% before the next mission.` : 'Check saved' });
  }
  if (action === 'issue') {
    const mission = missionOf(cmd);
    if (!['Approved', 'In the field'].includes(text(mission.status))) refuse('Choose an approved or running mission.', 409);
    if (kitStage(item, cmd.today) !== 'Ready') refuse(item.missionId ? `This item is out with ${item.missionId}.` : 'Record a passed check first.', 409);
    save({ missionId: mission.id, issuedAt: cmd.now, issuedTo: mission.teamLead });
    if (![text(mission.deviceId), ...listOf(mission.kitIds)].includes(key)) saveRow(db, 'exploration_missions', text(mission.id), { kitIds: [...listOf(mission.kitIds), key], updatedDate: cmd.now });
    return done(key, `${title} · issued to ${mission.id}, ${mission.teamLead}`, ['exploration_missions'], { message: `Issued to ${mission.teamLead}` });
  }
  if (action === 'bring-back') {
    if (!item.missionId) refuse('This item is in the store.', 409);
    const out = expRecords(db, 'team').find(entry => entry.status === 'Out' && entry.deviceId === key);
    if (out) refuse(`${out.name} is still in the field with this device.`, 409);
    const { state } = textFields(body, { state: { label: 'state', options: ['Good', 'Damaged'] } });
    save({ missionId: '', issuedTo: '', returnedAt: cmd.now, checkedSince: false, ...(state === 'Damaged' ? { lastResult: 'Failed' } : {}) });
    return done(key, `${title} · returned from ${item.missionId}, ${state.toLowerCase()}`, [], { message: state === 'Damaged' ? 'Returned. It must pass a check before it goes out again.' : 'Returned' });
  }
  if (action === 'retire') {
    if (item.missionId) refuse('Return the item first.', 409);
    const reason = reasonOf(cmd);
    save({ status: 'Retired', retiredAt: cmd.today, retiredReason: reason });
    return done(key, `${title} · retired: ${reason}`);
  }
  return unknown();
};

/* ── Budget ────────────────────────────────────────────────────────────── */

const budget: Handler = cmd => {
  const { action, body, db } = cmd;
  const year = cmd.today.slice(0, 4);
  const now = () => linesNow(db, cmd.today);
  const planned = () => now().reduce((sum, line) => sum + line.approved, 0);
  const enough = (from: string, amount: number) => {
    const free = from === UNPLANNED ? financeBudget(db, year) - planned() : now().find(line => line.line === from)?.free || 0;
    if (free < amount) refuse(from === UNPLANNED ? `Finance has given Exploration ${aed(financeBudget(db, year))} for ${year} and ${aed(planned())} is already on the lines.` : `${from} has ${aed(Math.max(0, free))} free, so ${aed(amount)} cannot move.`, 409);
  };
  const input = () => {
    const next = textFields(body, { from: { label: 'line the money comes from', options: [UNPLANNED, ...LINES] }, to: { label: 'line the money goes to', options: LINES }, reason: { label: 'reason', limit: 2000 } });
    if (next.from === next.to) refuse('Choose two different lines.');
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const needBy = dateField(body.needBy, 'needed by date');
    enough(next.from, amount);
    return { ...next, amount, needBy };
  };
  const chainFor = () => BUDGET_CHAIN.filter(seat => seat !== HEAD || (hasOwnHead(db, cmd.accounts) && !isHead(cmd)));
  if (action === 'request' || action === 'resend') {
    mustStaff(cmd);
    const old = action === 'resend' ? record(cmd, 'budget-change', idOf(cmd), 'Request') : null;
    if (old && (!isActor(cmd, old.createdBy) || old.status !== 'Returned')) refuse('Only the person who asked can send a returned request again.', 403);
    const next = input();
    const chain = chainFor();
    const key = old ? text(old.id) : nextExpNumber(db, expRecords(db, 'budget-change').map(item => item.id), 'XBT-');
    saveExpRecord(db, 'budget-change', key, { ...next, year, status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], decisionReason: '', createdBy: cmd.username }, cmd.now);
    saveExpFiles(cmd, body.files, key);
    alertSeat(cmd, chain[0], 'Budget transfer waiting for you', `Exploration, ${next.from} to ${next.to}: ${aed(next.amount)}`);
    return done(key, `${next.from} to ${next.to}: ${aed(next.amount)}`, [], { message: `Sent to ${chain[0] === FINANCE ? 'Finance' : `the ${chain[0]}`}` });
  }
  if (action === 'cost') {
    mustHead(cmd, 'record a cost');
    const next = textFields(body, { line: { label: 'budget line', options: LINES }, description: { label: 'what was paid', limit: 500 }, receiptNo: { label: 'receipt number', limit: 80 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today || !date.startsWith(year)) refuse('Choose a day of this year that is not in the future.');
    enough(next.line, amount);
    const key = newId('XCS');
    saveExpRecord(db, 'cost', key, { ...next, amount, date, by: cmd.actorName, createdBy: cmd.username }, cmd.now);
    saveExpFiles(cmd, body.files, key);
    return done(next.line, `${next.line}: ${next.description}, ${aed(amount)}`, [], { message: 'Cost recorded' });
  }
  const change = record(cmd, 'budget-change', idOf(cmd), 'Request');
  const key = text(change.id);
  const title = `${change.from} to ${change.to}`;
  if (action === 'withdraw') {
    if (!isActor(cmd, change.createdBy)) refuse('Only the person who asked can take this back.', 403);
    if (![WAITING, 'Returned'].includes(text(change.status))) refuse('This request is already decided.', 409);
    saveExpRecord(db, 'budget-change', key, { status: 'Withdrawn', waitingFor: '' }, cmd.now);
    return done(key, `${title} · taken back`);
  }
  if (!DECIDE.includes(action)) return unknown();
  if (change.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const seat = text(change.waitingFor);
  const signed = listOf(change.signed);
  if (action === 'approve') {
    if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
    if (text(change.year) !== year) refuse(`This was asked for ${change.year}. Return it instead.`, 409);
    enough(text(change.from), num(change.amount));
  }
  const chain = listOf(change.chain);
  const next = action === 'approve' ? chain[chain.indexOf(seat) + 1] : '';
  const { decision, reason, text: words1 } = decide(cmd, seat, change, 'Budget', title, [change.createdBy], { quiet: !!next });
  if (next) {
    saveExpRecord(db, 'budget-change', key, { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }, cmd.now);
    alertSeat(cmd, next, 'Budget transfer waiting for you', `Exploration, ${title}: ${aed(change.amount)}`);
    return done(key, `${title} · ${seat}: ${words1}`, [], { message: `Approved. ${next === FINANCE ? 'Finance' : `The ${next}`} is next.` });
  }
  saveExpRecord(db, 'budget-change', key, { status: decision === 'Approved' ? 'Applied' : decision, waitingFor: '', decidedAt: cmd.now, decisionReason: reason, signed: [...signed, cmd.username] }, cmd.now);
  if (decision === 'Approved') {
    const move = (line: string, amount: number) => {
      const id = `XLN-${year}-${line}`;
      const have = expRecords(db, 'line').find(item => item.id === id);
      saveExpRecord(db, 'line', id, { line, year, approved: num(have?.approved) + amount }, cmd.now);
    };
    if (change.from !== UNPLANNED) move(text(change.from), -num(change.amount));
    move(text(change.to), num(change.amount));
  }
  return done(key, `${title} · ${seat}: ${words1}`);
};

/* ── Reports, notes and old browser data ───────────────────────────────── */

const analytics: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const input = () => {
    const next = textFields(body, { owner: { label: 'owner' }, schedule: { label: 'schedule', options: SCHEDULES } });
    if (!cmd.accounts.some(user => user.name === next.owner)) refuse('Choose an owner with an ERP account.');
    return next;
  };
  if (action === 'create') {
    const next = { ...textFields(body, { name: { label: 'name', limit: 120 }, report: { label: 'report', options: REPORTS.map(item => item.name) } }), ...input() };
    if ([...REPORTS.map(item => item.name), ...expRecords(db, 'report').map(item => text(item.name))].some(name => normalizeAccess(name) === normalizeAccess(next.name))) refuse('A report with this name already exists.', 409);
    const key = newId('XRP');
    saveExpRecord(db, 'report', key, { ...next, since: cmd.today, createdBy: cmd.username }, cmd.now);
    return done(key, `Report ${next.name}`);
  }
  const key = idOf(cmd);
  const known = REPORTS.some(item => item.name === key);
  if (!known) record(cmd, 'report', key, 'Report');
  if (action === 'run') { saveExpRecord(db, 'report', key, { lastRun: cmd.now, lastRunBy: cmd.actorName }, cmd.now); return done(key, 'Report run'); }
  if (action === 'schedule') { const next = input(); saveExpRecord(db, 'report', key, { ...next, since: cmd.today }, cmd.now); return done(key, `Schedule: ${next.schedule}, ${next.owner}`, [], { message: next.schedule === 'On demand' ? 'Schedule removed' : `${next.owner} gets a reminder: ${next.schedule.toLowerCase()}` }); }
  if (action === 'delete') {
    if (known) refuse('The standard reports stay.', 409);
    mayChange(cmd, record(cmd, 'report', key, 'Report'));
    removeRecord(cmd, key);
    return done(key, 'Report removed');
  }
  return unknown();
};

const NOTE_TABLES = ['exploration_missions', SITES, FINDS, REPORT, TEAM];
const NOTE_KINDS = ['team', 'incident', 'kit', 'equipment', 'budget-change', 'reroute'];
const notes: Handler = cmd => {
  const { db, body } = cmd;
  const recordId = clean(body.recordId, 140) || refuse('Select a record.');
  const isLine = LINES.includes(recordId);
  const signs = [...missionsNow(cmd).filter(item => listOf(item.chain).includes(FINANCE)), ...equipmentRows(db), ...expRecords(db, 'budget-change')].some(item => item.id === recordId);
  const inside = cmd.staff && (isLine || REPORTS.some(item => item.name === recordId) || NOTE_TABLES.some(table => queryById(db, table, recordId)) || NOTE_KINDS.some(kind => expRecords(db, kind).some(item => item.id === recordId)) || members(cmd).some(item => item.id === recordId) || expRecords(db, 'report').some(item => item.id === recordId));
  if (!signs && !inside) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const words1 = clean(body.text, 2000) || refuse('Write a comment.');
    saveExpRecord(db, 'comment', newId('XCOM'), { recordId, text: words1, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added');
  }
  if (cmd.action === 'attach') {
    const find = !!queryById(db, FINDS, recordId);
    const wide = !!queryById(db, REPORT, recordId);
    const count = saveExpFiles(cmd, body.files, recordId, { private: find, video: wide, gpx: !find && (wide || !!queryById(db, SITES, recordId) || !!queryById(db, 'exploration_missions', recordId)) }).length || refuse('Choose a file.');
    return done(recordId, `${filesText(count)} added`);
  }
  return unknown();
};

/** The registers one browser kept before the database did. Rows that are already here are skipped, so a second run adds nothing. */
const importOld: Handler = cmd => {
  mustStaff(cmd);
  if (cmd.action !== 'import') return unknown();
  const { db } = cmd;
  const from = (key: string) => (Array.isArray(cmd.body[key]) ? cmd.body[key] as Row[] : []).filter(item => item && typeof item === 'object' && clean(item.id, 140)).slice(0, 500);
  const pick = (item: Row, keys: string[]) => Object.fromEntries(keys.map(key => [key, item[key]]).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 6000) : typeof value === 'boolean' ? Number(value) : value]));
  let count = 0;
  const put = (table: string, item: Row, patch: Row) => {
    const id = clean(item.id, 140);
    if (queryById(db, table, id)) return;
    saveRow(db, table, id, { ...patch, imported: true, createdBy: cmd.username, createdDate: cmd.now });
    count++;
  };
  const picture = (id: string, value: unknown) => {
    const type = /^data:image\/(png|jpe?g);base64,/.exec(String(value || ''))?.[1];
    if (type && !hasExpFiles(db, id)) saveExpFiles(cmd, JSON.stringify([{ name: `photo.${type}`, data: value }]), id, { private: true });
  };
  for (const item of from('sites')) put(SITES, item, { ...pick(item, ['missionId', 'name', 'type', 'gpsLat', 'gpsLng', 'distance', 'elevation', 'terrain', 'safetyRisk', 'description', 'flora', 'fauna', 'restrictions']), difficulty: GRADES.includes(text(item.difficulty)) ? item.difficulty : 'Hard', hazards: text(item.restrictions) || text(item.terrain) || 'Not recorded', resurveyEvery: RESURVEY[0], status: 'New' });
  for (const item of from('missions')) {
    // Nothing old comes in as approved or in the field: those need today's safety checks.
    const status = ['Completed', 'Cancelled'].includes(text(item.status)) ? text(item.status) : 'Planning';
    const site = tableRows(db, SITES).find(entry => entry.missionId === item.id);
    put('exploration_missions', item, { ...pick(item, ['title', 'type', 'teamLead', 'goals', 'startDate', 'endDate', 'budget', 'actualCost', 'notes', 'findings', 'description']), targetArea: text(site?.name) || text(item.targetArea), siteId: site?.id || '', status, progress: status === 'Completed' ? 100 : 0, teamMembers: listOf(item.teamMembers).join(', ') || text(item.teamMembers) });
  }
  for (const item of from('petroglyphs')) {
    const site = queryById(db, SITES, text(item.siteId));
    const condition = ({ Excellent: 'Good', Good: 'Good', Fair: 'Weathered', Poor: 'Damaged', Critical: 'Damaged' } as Record<string, string>)[text(item.condition)] || 'Weathered';
    put(FINDS, item, { ...pick(item, ['siteId', 'name', 'description', 'eraEstimate', 'significance', 'dimensions', 'material', 'discoveredAt', 'researcher']), type: 'Petroglyph', place: text(site?.name) || 'Not recorded', condition, firstCondition: condition, threats: [], priority: findPriority({ condition }), status: 'Recorded' });
    picture(clean(item.id, 140), item.image);
  }
  for (const item of from('reports')) put(REPORT, item, { ...pick(item, ['missionId', 'author', 'date', 'content', 'hazards', 'weather', 'visibility', 'notes']), missionName: text(queryById(db, 'exploration_missions', text(item.missionId))?.title), incidents: text(item.hazards), findings: [], lessons: [], status: 'Reviewed', reviewNote: 'From the old register' });
  for (const item of from('media')) { put('exploration_media', item, pick(item, ['siteId', 'type', 'caption', 'tags', 'uploadedAt', 'photographer', 'resolution', 'size', 'description'])); if (queryById(db, SITES, text(item.siteId))) picture(clean(item.siteId, 140), item.dataUrl); }
  for (const item of from('team')) {
    const person = db.exec('SELECT id FROM employees WHERE lower(name) = lower(?) LIMIT 1', [text(item.name)])[0]?.values[0]?.[0];
    const id = person ? String(person) : clean(item.id, 140);
    const role = ({ 'Field Lead': 'Leader', 'Safety Officer': 'Medic', Photographer: 'Photographer', Guide: 'Guide' } as Record<string, string>)[text(item.role)] || 'Participant';
    put(TEAM, { ...item, id }, { ...pick(item, ['name', 'expertise', 'phone', 'certs', 'description']), role, active: item.active === false ? 0 : 1, removed: 0, firstAid: 'None', ropeLevel: 'None', clearedAt: '' });
  }
  for (const [key, kind] of [['warnings', 'Warning'], ['fines', 'Fine']]) for (const item of from(key)) {
    const id = `OLD-${clean(item.id, 120)}`;
    if (expRecords(db, 'incident').some(entry => entry.id === id)) continue;
    saveExpRecord(db, 'incident', id, { what: [text(item.title), text(item.reason)].filter(Boolean).join(': ') || kind, kind, severity: 'Minor', people: text(item.person), at: Date.parse(text(item.date)) ? new Date(text(item.date)).toISOString() : cmd.now, place: 'Not recorded', amount: num(item.amount), status: 'Closed', actions: [], rootCause: 'From the old register', reportedBy: text(item.issuedBy), createdBy: cmd.username, imported: true }, cmd.now);
    picture(id, item.file);
    count++;
  }
  return done('import', `${count} old record(s) brought in`, ['exploration_missions', SITES, FINDS, REPORT, TEAM, 'exploration_media'], { count, message: count ? `${count} old records from this browser are now in the ERP.` : 'Nothing new to bring in' });
};

export const EXPLORATION_HANDLERS: Record<string, Handler> = { missions, tracking, sites, conditions, heritage, reports: fieldReports, incidents, team, kit, budget, analytics, notes, import: importOld };
