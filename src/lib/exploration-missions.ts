import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import {
  canLead, checkOn, day, DISTRESS, FINANCE, hazardWithoutControl, HEAD, isLeader, kitProblem, leadersNeeded, LINES, listOf, MESSAGES, missionDone, missionLive, notCleared, num, OBJECTIVES, overlaps, peopleOf, RISK, RISKS, routeStage, shiftDays, text, WAITING,
} from '@/lib/exploration-rules';
import { aed, DECIDE, decide, done, idOf, isHead, mayChange, members, missionOf, missionsNow, momentField, mustStaff, newId, reasonOf, record, removeFiles, siteOf, unknown, words, countField, yes, type Handler } from '@/lib/exploration-base';
import { alertPeople, alertSeat, closedThere, expRecords, fieldAlerts, linesNow, nextExpNumber, saveExpFiles, saveExpRecord, seatHolders, type ExplorationCommand } from '@/lib/exploration-server';
import { amountField, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, isActor, refuse, type Row } from '@/lib/project-records';

/* Missions from the plan to the debrief, and the teams in the field. */

const TABLE = 'exploration_missions';
const MISSIONS = [TABLE];
const REQUIRED: [string, string][] = [['hazards', 'hazards and controls'], ['riskLevel', 'risk level'], ['emergencyPlan', 'emergency plan'], ['checkEvery', 'check-in time'], ['deviceId', 'satellite device'], ['weatherLimits', 'weather limits']];

function planInput(cmd: ExplorationCommand, draft: boolean): Row {
  const { body, db } = cmd;
  const words1 = textFields(body, {
    title: { label: 'name' }, type: { label: 'objective', options: OBJECTIVES }, riskLevel: { label: 'risk level', options: RISKS }, hazards: { label: 'hazards and controls', limit: 4000 },
    emergencyPlan: { label: 'emergency plan', limit: 4000 }, weatherLimits: { label: 'weather limits', limit: 1000 }, line: { label: 'budget line', options: LINES, optional: true },
  }, draft);
  if (!words1.title) refuse('Enter the name.');
  const bare = !draft && hazardWithoutControl(words1.hazards);
  if (bare) refuse(`Write the control for "${bare}". For example: Loose rock: helmets on all day.`);
  const site = clean(body.siteId, 140) ? siteOf(cmd) : draft ? null : refuse('Choose the route.');
  const people = members(cmd);
  const known = (id: string) => people.find(person => person.id === id) || refuse('Choose people from the Exploration team.');
  const leaderId = clean(body.leaderId, 140);
  if (!leaderId && !draft) refuse('Choose the leader.');
  const memberIds = [...new Set(words(body.memberIds))].filter(id => id !== leaderId);
  if (!memberIds.length && !draft) refuse('Choose the team members.');
  const team = [...(leaderId ? [known(leaderId)] : []), ...memberIds.map(known)];
  const startDate = dateField(body.startDate, 'start date', !draft);
  const endDate = dateField(body.endDate, 'end date', !draft);
  if (startDate && endDate && endDate < startDate) refuse('The end date is before the start date.');
  const kit = expRecords(db, 'kit');
  const deviceId = clean(body.deviceId, 140);
  if (deviceId && kit.find(item => item.id === deviceId)?.kind !== 'Satellite device') refuse('Choose a satellite device from the kit register.');
  if (!deviceId && !draft) refuse('Choose the satellite device.');
  const kitIds = [...new Set(words(body.kitIds))].filter(id => id !== deviceId);
  if (kitIds.some(id => !kit.some(item => item.id === id))) refuse('Choose kit from the register.');
  const budget = amountField(body.budget, 'estimated cost', { optional: true });
  return {
    ...words1, siteId: site?.id || '', targetArea: site?.name || '', leaderId, teamLead: team.find(person => person.id === leaderId)?.name || '', memberIds, teamMembers: team.filter(person => person.id !== leaderId).map(person => person.name).join(', '), people: team.length,
    startDate, endDate, checkEvery: countField(body.checkEvery, 'number of hours between check-ins', { optional: draft, max: 24 }), deviceId, kitIds, budget, line: budget ? words1.line || LINES[0] : '', goals: words1.type,
  };
}

const nameOf = (people: Row[], id: string) => text(people.find(person => person.id === id)?.name) || 'One member';
/** Everything that stops a mission from being approved. `leaving` adds the checks of the morning itself. */
export function missionProblems(cmd: ExplorationCommand, mission: Row, leaving = false): string[] {
  const { db } = cmd;
  const out: string[] = [];
  const people = members(cmd);
  const site = tableRows(db, 'exploration_sites').find(item => item.id === mission.siteId);
  const [from, to] = [day(mission.startDate), day(mission.endDate)];
  if (!site) out.push('The route is no longer in the register.');
  for (const [key, label] of REQUIRED) if (!text(mission[key]) || mission[key] === 0) out.push(`Enter the ${label}.`);
  const others = missionsNow(cmd).filter(item => item.id !== mission.id && missionLive(item) && overlaps(item, mission));
  for (const id of peopleOf(mission)) {
    const person = people.find(item => item.id === id);
    const why = notCleared(person, to);
    if (why) out.push(`${nameOf(people, id)} ${why}.`);
    const away = (person?.leave as { from: string; to: string }[] | undefined)?.find(leave => leave.from <= to && from <= leave.to);
    if (away) out.push(`${nameOf(people, id)} is on leave from ${away.from} to ${away.to}.`);
    const busy = others.find(item => peopleOf(item).includes(id));
    if (busy) out.push(`${nameOf(people, id)} is already on ${busy.id} on these days.`);
  }
  const leader = people.find(person => person.id === mission.leaderId);
  if (!canLead(leader, site?.difficulty)) out.push(`${text(mission.teamLead) || 'The leader'} may not lead a route of grade ${text(site?.difficulty) || 'Easy'}.`);
  const size = peopleOf(mission).length;
  const leaders = peopleOf(mission).filter(id => isLeader(people.find(person => person.id === id))).length;
  if (leaders < leadersNeeded(size)) out.push(`${size} people need ${leadersNeeded(size) === 1 ? '1 leader' : `${leadersNeeded(size)} leaders`} and this team has ${leaders || 'none'}.`);
  if (num(site?.maxGroup) && size > num(site?.maxGroup)) out.push(`${text(site?.name)} takes ${num(site?.maxGroup)} people at most and this team has ${size}.`);
  const kit = expRecords(db, 'kit');
  for (const id of [text(mission.deviceId), ...listOf(mission.kitIds)].filter(Boolean)) {
    const item = kit.find(entry => entry.id === id);
    const why = kitProblem(item, to, leaving ? cmd.today : '');
    if (why) out.push(`${text(item?.name) || id} (${id}) ${why}.`);
    const busy = others.find(other => [text(other.deviceId), ...listOf(other.kitIds)].includes(id));
    if (busy) out.push(`${text(item?.name) || id} (${id}) is already planned for ${busy.id} on these days.`);
    if (leaving && item?.missionId && item.missionId !== mission.id) out.push(`${text(item.name)} (${id}) is still out with ${item.missionId}.`);
  }
  if (leaving && site) {
    const check = checkOn(expRecords(db, 'check'), site.id, cmd.today);
    if (!check) out.push(`Record today's check of ${text(site.name)} on the Route Conditions page first.`);
    if (routeStage(site, expRecords(db, 'warning'), check, cmd.today, closedThere(db, cmd.today).includes(text(site.destId))) === 'Closed') out.push(`${text(site.name)} is closed today.`);
  }
  return out;
}
const mustBeReady = (cmd: ExplorationCommand, mission: Row, leaving = false) => {
  const problems = missionProblems(cmd, mission, leaving);
  if (problems.length) refuse(problems.slice(0, 6).join(' '), 409);
};

export const missions: Handler = cmd => {
  const { action, body, db } = cmd;
  const save = (key: string, patch: Row) => saveRow(db, TABLE, key, { ...patch, updatedDate: cmd.now });
  /** Puts a plan at the first step; the money step comes in only when there is a cost. */
  const send = (key: string, plan: Row) => {
    mustBeReady(cmd, { ...plan, id: key });
    const chain = [RISK, HEAD, ...(num(plan.budget) ? [FINANCE] : [])];
    save(key, { ...plan, status: 'In approval', chain, waitingFor: RISK, waitingSince: cmd.now, signed: [], returnReason: '', sentAt: cmd.now });
    alertSeat(cmd, RISK, 'Mission plan to check', `${key}: ${plan.title}, ${plan.startDate} to ${plan.endDate}`, [plan.teamLead]);
  };
  if (action === 'create' || action === 'draft') {
    mustStaff(cmd);
    const plan = planInput(cmd, action === 'draft');
    if (action === 'create' && text(plan.startDate) < cmd.today) refuse('The start date has passed.');
    const key = nextExpNumber(db, missionsNow(cmd).map(item => item.id), `EXP-${cmd.today.slice(0, 4)}-`);
    save(key, { ...plan, status: 'Planning', progress: 0, actualCost: 0, createdBy: cmd.username, createdDate: cmd.now });
    saveExpFiles(cmd, body.files, key, { gpx: true });
    if (action === 'create') send(key, { ...plan, createdBy: cmd.username });
    return done(key, `${key}: ${plan.title}${action === 'draft' ? ' · draft' : ''}`, MISSIONS, { message: action === 'draft' ? 'Draft saved' : 'Sent for risk review' });
  }
  if (DECIDE.includes(action) && expRecords(db, 'reroute').some(item => item.id === body.id)) return decideReroute(cmd);
  const key = idOf(cmd);
  const mission = missionOf(cmd, key);
  const title = `${key}: ${mission.title}`;
  const status = text(mission.status);
  const leads = () => { if (!isActor(cmd, mission.teamLead) && !isHead(cmd)) refuse('Only the mission leader can do this.', 403); };

  if (DECIDE.includes(action)) {
    if (status !== 'In approval') refuse('This mission is not waiting for a decision.', 409);
    const seat = text(mission.waitingFor);
    const chain = listOf(mission.chain);
    const signed = listOf(mission.signed);
    const owners = [mission.createdBy, mission.teamLead];
    if (action === 'approve' && signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) {
      const free = seatHolders(db, cmd.accounts, seat, [...owners, ...signed]).filter(user => !isSystemAdministrator(user));
      if (free.length) refuse(`You already signed an earlier step. ${free[0].name} can sign this one.`, 403);
    }
    const next = action === 'approve' ? chain[chain.indexOf(seat) + 1] : '';
    if (action === 'approve') {
      mustBeReady(cmd, mission);
      if (seat === FINANCE) {
        const line = linesNow(db, cmd.today).find(item => item.line === mission.line);
        if (!line || line.free < num(mission.budget)) refuse(`The ${mission.line} line has ${aed(Math.max(0, line?.free || 0))} left and this mission costs ${aed(mission.budget)}. Ask for a budget transfer first.`, 409);
      }
    }
    const { decision, reason, text: words2 } = decide(cmd, seat, mission, 'Mission plan', title, owners, { quiet: !!next, amount: num(mission.budget) });
    if (next) {
      save(key, { waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username], [seat === RISK ? 'riskReviewedBy' : 'approvedBy']: cmd.actorName });
      alertSeat(cmd, next, 'Mission plan waiting for you', `${title}, ${mission.startDate} to ${mission.endDate}`, owners);
      return done(key, `${title} · ${seat}: ${words2}`, MISSIONS, { message: `Approved. ${next === FINANCE ? 'Finance' : `The ${next}`} is next.` });
    }
    save(key, decision === 'Approved' ? { status: 'Approved', waitingFor: '', signed: [...signed, cmd.username], approvedAt: cmd.now, ...(seat === HEAD ? { approvedBy: cmd.actorName } : {}) }
      : decision === 'Returned' ? { status: 'Planning', waitingFor: '', returnReason: reason, signed: [] } : { status: 'Cancelled', waitingFor: '', cancelReason: reason, endedAt: cmd.now });
    return done(key, `${title} · ${seat}: ${words2}`, MISSIONS);
  }
  mustStaff(cmd);
  if (action === 'update' || action === 'submit') {
    mayChange(cmd, mission, mission.teamLead);
    if (status !== 'Planning') refuse('Only a plan that is not sent can be changed.', 409);
    const plan = action === 'update' ? planInput(cmd, !yes(body.send)) : mission;
    if (action === 'update') { save(key, plan); saveExpFiles(cmd, body.files, key, { gpx: true }); }
    if (action === 'submit' || yes(body.send)) {
      if (!text(plan.startDate) || !text(plan.endDate) || !listOf(plan.memberIds).length) refuse('Finish the plan with Edit first: dates, team and safety.', 409);
      const bare = hazardWithoutControl(plan.hazards);
      if (bare) refuse(`Write the control for "${bare}" with Edit first.`, 409);
      if (text(plan.startDate) < cmd.today) refuse('The start date has passed. Change it with Edit first.', 409);
      send(key, plan);
      return done(key, `${title} · sent for risk review`, MISSIONS, { message: 'Sent for risk review' });
    }
    return done(key, `${title} changed`, MISSIONS);
  }
  if (action === 'delete') {
    mayChange(cmd, mission);
    if (status !== 'Planning') refuse('Only a plan that was not approved can be deleted. Cancel it instead.', 409);
    db.run(`DELETE FROM ${TABLE} WHERE id = ?`, [key]);
    removeFiles(cmd, key);
    return done(key, `Deleted: ${title}`, MISSIONS);
  }
  if (action === 'cancel') {
    mayChange(cmd, mission, mission.teamLead);
    if (!['Planning', 'In approval', 'Approved'].includes(status)) refuse('This mission can no longer be cancelled.', 409);
    const reason = reasonOf(cmd);
    save(key, { status: 'Cancelled', waitingFor: '', cancelReason: reason, endedAt: cmd.now });
    alertPeople(cmd, [mission.createdBy, mission.teamLead], 'Mission cancelled', `${title}: ${reason}`);
    return done(key, `${title} · cancelled: ${reason}`, MISSIONS);
  }
  if (action === 'kit') {
    if (missionDone(mission) || ['In the field', 'Debrief'].includes(status)) refuse('The kit of this mission can no longer change.', 409);
    const ids = [...new Set(words(body.kitIds))].filter(id => id !== mission.deviceId);
    const kit = expRecords(db, 'kit');
    if (ids.some(id => !kit.some(item => item.id === id))) refuse('Choose kit from the register.');
    const next = { ...mission, kitIds: ids };
    if (status === 'Approved') mustBeReady(cmd, next);
    save(key, { kitIds: ids });
    return done(key, `${title} · kit list: ${ids.length ? ids.join(', ') : 'none'}`, MISSIONS, { message: 'Kit list saved' });
  }
  if (action === 'go') {
    leads();
    if (status !== 'Approved') refuse('Only an approved mission gets a go or no-go.', 409);
    const input = textFields(body, { decision: { label: 'decision', options: ['Go', 'No-go: delay', 'No-go: cancel'] }, weather: { label: 'weather check', limit: 1000 }, reason: { label: 'reason', optional: true, limit: 1000 } });
    const go = { decision: input.decision.split(':')[0], at: cmd.now, date: cmd.today, by: cmd.actorName, weather: input.weather, reason: input.reason };
    if (input.decision === 'Go') {
      if (cmd.today < day(mission.startDate) || cmd.today > day(mission.endDate)) refuse(`Go or no-go is recorded on the day itself, ${day(mission.startDate)}.`, 409);
      mustBeReady(cmd, mission, true);
      save(key, { go });
      return done(key, `${title} · go · ${input.weather}`, MISSIONS, { message: 'Go recorded. The mission can start.' });
    }
    const reason = input.reason || refuse('Enter why it is a no-go.');
    if (input.decision === 'No-go: cancel') save(key, { go, status: 'Cancelled', cancelReason: `No-go: ${reason}`, endedAt: cmd.now });
    else {
      const startDate = dateField(body.newStart, 'new start date', true);
      if (startDate <= day(mission.startDate) || startDate < cmd.today) refuse('The new start date must be later than the old one.');
      const endDate = shiftDays(startDate, Math.round((Date.parse(day(mission.endDate)) - Date.parse(day(mission.startDate))) / 86400000));
      mustBeReady(cmd, { ...mission, startDate, endDate });
      save(key, { go, startDate, endDate, delays: num(mission.delays) + 1 });
    }
    alertSeat(cmd, HEAD, input.decision, `${title}: ${reason}`);
    alertPeople(cmd, [mission.createdBy, mission.teamLead], input.decision, `${title}: ${reason}`);
    return done(key, `${title} · ${input.decision} · ${reason}`, MISSIONS, { message: input.decision === 'No-go: cancel' ? 'No-go recorded. The mission is cancelled.' : 'No-go recorded. The mission has new dates.' });
  }
  if (action === 'start') {
    leads();
    if (status !== 'Approved') refuse('Only an approved mission can start.', 409);
    const go = mission.go as Row | undefined;
    if (go?.decision !== 'Go' || go.date !== cmd.today) refuse('Record go for today first.', 409);
    mustBeReady(cmd, mission, true);
    const officer = cmd.accounts.find(user => user.username === clean(body.dutyOfficer, 140)) || refuse('Choose the duty officer.');
    const everyone = peopleOf(mission);
    const people = members(cmd);
    if (everyone.some(id => [officer.name, officer.username].some(who => normalizeAccess(who) === normalizeAccess(people.find(person => person.id === id)?.name)))) refuse('The duty officer stays at the base, so choose somebody who is not on this team.');
    const scouts = [...new Set(words(body.scoutIds))];
    if (scouts.some(id => !everyone.includes(id) || id === mission.leaderId)) refuse('Scouts are people of this team, without the leader.');
    if (scouts.length && scouts.length >= everyone.length) refuse('Somebody must stay in the main team.');
    if (scouts.length) {
      if (!scouts.some(id => isLeader(people.find(person => person.id === id)))) refuse('The scout team needs a person who may lead.');
      const device = clean(body.scoutDevice, 140) || refuse('Choose a satellite device for the scout team.');
      if (device === mission.deviceId || !listOf(mission.kitIds).includes(device) || expRecords(db, 'kit').find(item => item.id === device)?.kind !== 'Satellite device') refuse('The scout team needs its own satellite device from the kit list of this mission.');
    }
    const kitIds = [text(mission.deviceId), ...listOf(mission.kitIds)].filter(Boolean);
    for (const id of kitIds) saveExpRecord(db, 'kit', id, { missionId: key, issuedAt: cmd.now, issuedTo: mission.teamLead }, cmd.now);
    const group = (name: string, ids: string[], deviceId: string) => saveExpRecord(db, 'team', newId('XTM'), {
      missionId: key, missionName: mission.title, siteId: mission.siteId, name, memberIds: ids, people: ids.length, deviceId, checkEvery: num(mission.checkEvery), dutyOfficer: officer.username, dutyName: officer.name,
      status: 'Out', startedAt: cmd.now, lastAt: cmd.now, lastMessage: '', lastPosition: '',
    }, cmd.now);
    group(scouts.length ? 'Main team' : `${mission.targetArea} team`, everyone.filter(id => !scouts.includes(id)), text(mission.deviceId));
    if (scouts.length) group('Scouts', scouts, clean(body.scoutDevice, 140));
    save(key, { status: 'In the field', progress: 50, startedAt: cmd.now, dutyOfficer: officer.username });
    alertPeople(cmd, [officer.username], 'You are the duty officer', `${title}. The team checks in every ${num(mission.checkEvery) === 1 ? 'hour' : `${num(mission.checkEvery)} hours`}.`);
    return done(key, `${title} · started · duty officer ${officer.name}`, MISSIONS, { message: `Mission started. ${officer.name} is the duty officer.` });
  }
  if (action === 'reroute') {
    if (!['Approved', 'In the field'].includes(status)) refuse('Only an approved or running mission can change its route.', 409);
    leads();
    const site = siteOf(cmd);
    if (site.id === mission.siteId) refuse('This is already the route of the mission.');
    if (expRecords(db, 'reroute').some(item => item.missionId === key && item.status === WAITING)) refuse('A new route is already waiting for approval.', 409);
    const reason = reasonOf(cmd);
    const id = newId('XRR');
    saveExpRecord(db, 'reroute', id, { missionId: key, missionName: mission.title, fromSite: mission.siteId, fromName: mission.targetArea, siteId: site.id, siteName: site.name, reason, status: WAITING, createdBy: cmd.username, waitingSince: cmd.now }, cmd.now);
    alertSeat(cmd, HEAD, 'New route waiting for you', `${title}: ${mission.targetArea} to ${site.name}. ${reason}`);
    return done(key, `${title} · asked for ${site.name}: ${reason}`, MISSIONS, { message: `Sent to the ${HEAD}` });
  }
  if (action === 'close') {
    leads();
    if (status !== 'Debrief') refuse('Only a mission that is back can be closed.', 409);
    const report = tableRows(db, 'exploration_reports').find(item => item.missionId === key && item.status === 'Reviewed');
    if (!report) refuse('The field report must be written and reviewed before the mission closes.', 409);
    const out = expRecords(db, 'kit').filter(item => item.missionId === key && item.status !== 'Retired');
    if (out.length) refuse(`Return the kit first: ${out.map(item => item.id).join(', ')}.`, 409);
    const note = clean(body.note, 4000) || refuse('Write what was agreed in the debrief.');
    const actualCost = num(mission.budget) ? amountField(body.actualCost, 'final cost') : amountField(body.actualCost, 'final cost', { optional: true });
    save(key, { status: 'Completed', progress: 100, debriefNote: note, actualCost, line: mission.line || (actualCost ? LINES[0] : ''), endedAt: cmd.now, closedBy: cmd.actorName });
    return done(key, `${title} · closed with debrief${actualCost ? ` · ${aed(actualCost)}` : ''}`, MISSIONS);
  }
  return unknown();
};

function decideReroute(cmd: ExplorationCommand) {
  const { db } = cmd;
  const ask = record(cmd, 'reroute', idOf(cmd), 'Request');
  if (ask.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const mission = missionOf(cmd, ask.missionId);
  const site = siteOf(cmd, ask.siteId);
  const title = `${mission.id}: ${ask.fromName} to ${site.name}`;
  if (cmd.action === 'approve') {
    if (!['Approved', 'In the field'].includes(text(mission.status))) refuse('This mission is no longer open.', 409);
    const leader = members(cmd).find(person => person.id === mission.leaderId);
    if (!canLead(leader, site.difficulty)) refuse(`${mission.teamLead} may not lead a route of grade ${site.difficulty}.`, 409);
    if (num(site.maxGroup) && peopleOf(mission).length > num(site.maxGroup)) refuse(`${site.name} takes ${num(site.maxGroup)} people at most.`, 409);
    const check = checkOn(expRecords(db, 'check'), site.id, cmd.today);
    if (mission.status === 'In the field' && !check) refuse(`Record today's check of ${site.name} on the Route Conditions page first.`, 409);
    if (routeStage(site, expRecords(db, 'warning'), check, cmd.today, closedThere(db, cmd.today).includes(text(site.destId))) === 'Closed') refuse(`${site.name} is closed.`, 409);
  }
  const { decision, reason, text: words2 } = decide(cmd, HEAD, ask, 'Re-route', title, [ask.createdBy]);
  saveExpRecord(db, 'reroute', text(ask.id), { status: decision, decidedAt: cmd.now, decisionReason: reason }, cmd.now);
  if (decision === 'Approved') {
    // The go of the morning was for the old route.
    saveRow(db, TABLE, text(mission.id), { siteId: site.id, targetArea: site.name, updatedDate: cmd.now, ...(mission.status === 'Approved' ? { go: null } : {}) });
    for (const team of expRecords(db, 'team').filter(item => item.missionId === mission.id && item.status === 'Out')) saveExpRecord(db, 'team', text(team.id), { siteId: site.id }, cmd.now);
  }
  return done(text(mission.id), `${title} · ${words2}`, MISSIONS);
}

/* ── Teams in the field ────────────────────────────────────────────────── */

export const tracking: Handler = cmd => {
  const { action, body, db } = cmd;
  const team = record(cmd, 'team', idOf(cmd), 'Team');
  const key = text(team.id);
  const title = `${team.name}, ${team.missionId}`;
  if (team.status !== 'Out') refuse('This team is already back.', 409);
  if (action === 'check-in') {
    const input = textFields(body, { message: { label: 'message', options: MESSAGES }, position: { label: 'position', optional: true } });
    const at = momentField(cmd, body.date, body.time, 'time');
    if (at < text(team.startedAt).slice(0, 16)) refuse('The team had not left yet at this time.');
    const people = countField(body.people, 'number of people', { min: 0, max: 200 });
    if (people > num(team.people)) refuse(`This team left with ${num(team.people)} people.`);
    // Somebody missing is never an OK.
    const message = people < num(team.people) && !DISTRESS.includes(input.message) ? 'Need help' : input.message;
    const missing = message !== input.message;
    saveExpRecord(db, 'checkin', newId('XCI'), { teamId: key, missionId: team.missionId, at, message, sent: input.message, position: input.position, people, due: new Date(Date.parse(text(team.lastAt)) + num(team.checkEvery) * 3600000).toISOString(), by: cmd.actorName }, cmd.now);
    // An older message that is typed in late does not replace a newer one.
    if (at >= text(team.lastAt)) {
      const patch = { lastAt: at, lastMessage: message, lastPeople: people, ...(input.position ? { lastPosition: input.position } : {}), ...(DISTRESS.includes(message) ? {} : { escalatedAt: '' }) };
      saveExpRecord(db, 'team', key, patch, cmd.now);
      if (DISTRESS.includes(message)) cmd.alerts.push(...fieldAlerts(db, cmd.accounts, Date.parse(cmd.now), [{ ...team, ...patch }]));
    }
    return done(key, `${title} · ${message}${input.position ? ` at ${input.position}` : ''} · ${people} people`, [], { message: missing ? `Saved as Need help: ${num(team.people) - people} of ${num(team.people)} people are missing. The duty officer and the manager are told.` : DISTRESS.includes(message) ? 'Saved. The duty officer and the manager are told.' : 'Check-in saved' });
  }
  if (action === 'escalate') {
    const { step } = textFields(body, { step: { label: 'step', options: ['Manager told', 'Police search and rescue called (999)'] } });
    const note = clean(body.note, 1000);
    saveExpRecord(db, 'team', key, { escalatedAt: cmd.now, escalatedBy: cmd.actorName, escalation: step }, cmd.now);
    alertSeat(cmd, HEAD, step.startsWith('Police') ? 'Search and rescue called' : 'Team needs you', `${title}${team.lastPosition ? `, last at ${team.lastPosition}` : ''}${note ? `. ${note}` : ''}`);
    alertPeople(cmd, [team.dutyOfficer], step, `${title}${note ? `: ${note}` : ''}`);
    return done(key, `${title} · ${step}${note ? ` · ${note}` : ''}`, [], { message: `Recorded: ${step}` });
  }
  if (action === 'back') {
    const at = momentField(cmd, body.date, body.time, 'time');
    if (at < text(team.startedAt).slice(0, 16)) refuse('The team had not left yet at this time.');
    const people = countField(body.people, 'number of people', { min: 0, max: 200 });
    if (people !== num(team.people)) refuse(`${num(team.people)} people left and ${people} came back. Log a check-in with Need help instead.`, 409);
    saveExpRecord(db, 'team', key, { status: 'Back safe', backAt: at, lastAt: at, lastMessage: 'OK', backBy: cmd.actorName }, cmd.now);
    const mission = missionOf(cmd, team.missionId);
    const still = expRecords(db, 'team').some(item => item.missionId === team.missionId && item.status === 'Out');
    if (!still) {
      saveRow(db, TABLE, text(mission.id), { status: 'Debrief', progress: 80, returnedAt: cmd.today, updatedDate: cmd.now });
      alertPeople(cmd, [mission.teamLead, mission.createdBy], 'Field report due in 7 days', `${mission.id}: ${mission.title}. Return the kit and write the field report.`);
    }
    alertPeople(cmd, [team.dutyOfficer], 'Team is back safe', title);
    return done(key, `${title} · back safe · ${people} people`, MISSIONS, { message: still ? 'Back safe. Another team of this mission is still out.' : 'Back safe. The mission is now in debrief.' });
  }
  return unknown();
};
