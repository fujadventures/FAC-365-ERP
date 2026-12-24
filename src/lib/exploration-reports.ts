import { certUntil, checkOn, day, debriefDue, dubaiDate, fieldHours, fixesLate, fixesOf, listOf, memberStage, missionDone, missionLive, notCleared, num, peopleOf, resurveyDue, routeStage, surveyStage, text, type Rec } from '@/lib/exploration-rules';

/* The tables behind the Reports list; the page downloads them and the schedule sends them. */

export interface ReportTable { headers: string[]; rows: (string | number)[][] }
const rowsOf = (data: Rec, key: string) => (Array.isArray(data[key]) ? data[key] : []) as Rec[];

export function explorationReport(name: string, data: Rec): ReportTable {
  const today = text(data.today);
  const now = Date.parse(text(data.now));
  const year = today.slice(0, 4);
  const [missions, sites, checks, warnings, finds, incidents, members, teams, lines] = ['missions', 'sites', 'checks', 'warnings', 'finds', 'incidents', 'members', 'teams', 'lines'].map(key => rowsOf(data, key));
  const mine = missions.filter(item => day(item.startDate).startsWith(year));
  if (name === 'Missions summary') return { headers: ['Mission', 'Code', 'Route', 'Leader', 'Start', 'End', 'People', 'Risk', 'Status', 'Estimated cost', 'Final cost'], rows: mine.map(m => [text(m.title), text(m.id), text(m.targetArea), text(m.teamLead), day(m.startDate), day(m.endDate), peopleOf(m).length, text(m.riskLevel), text(m.status), num(m.budget), num(m.actualCost)]) };
  if (name === 'Safety review') return { headers: ['Ref', 'Kind', 'Severity', 'Date', 'Mission or route', 'What happened', 'Root cause', 'Actions done', 'Actions', 'Late', 'Status'], rows: incidents.filter(i => dubaiDate(i.at).startsWith(year)).map(i => [text(i.id), text(i.kind), text(i.severity), dubaiDate(i.at), text(i.place), text(i.what), text(i.rootCause), fixesOf(i).filter(fix => fix.doneAt).length, fixesOf(i).length, fixesLate(i, today).length, text(i.status)]) };
  if (name === 'Routes and sites') return { headers: ['Site or trail', 'Type', 'Grade', 'Km', 'Survey', 'Last survey', 'Re-survey due', 'Today', 'Hazards', 'In Destinations'], rows: sites.map(s => [text(s.name), text(s.type), text(s.difficulty), num(s.distance), surveyStage(s, checks, today), day(s.lastSurvey), resurveyDue(s, checks), routeStage(s, warnings, checkOn(checks, s.id, today), today, listOf(data.closedThere).includes(text(s.destId))), text(s.hazards), s.destId ? 'Yes' : 'No']) };
  // No coordinates here: this file leaves the ERP.
  if (name === 'Heritage condition') return { headers: ['Ref', 'Find', 'Type', 'Place', 'Condition', 'Threats', 'Priority', 'Last check', 'Status'], rows: finds.map(f => [text(f.id), text(f.name), text(f.type), text(f.place), text(f.condition), listOf(f.threats).join(', '), text(f.priority), day(f.lastCheck), text(f.status)]) };
  if (name === 'Team certificates') return { headers: ['Member', 'Role', 'First aid', 'First aid until', 'Rope / cave', 'Rope / cave until', 'First to end', 'May lead up to', 'Status', 'Why not cleared'], rows: members.map(m => [text(m.name), text(m.role), text(m.firstAid), day(m.aidUntil), text(m.ropeLevel), day(m.ropeUntil), certUntil(m), text(m.canLead), memberStage(m, today, false), notCleared(m, today)]) };
  const out = teams.filter(t => dubaiDate(t.startedAt).startsWith(year));
  const count = (kind: string) => incidents.filter(i => i.kind === kind && dubaiDate(i.at).startsWith(year)).length;
  return { headers: ['Measure', year], rows: [
    ['Missions', mine.filter(m => m.status !== 'Planning' && m.status !== 'Cancelled').length], ['Completed', mine.filter(m => m.status === 'Completed').length], ['Still open', mine.filter(missionLive).length], ['Debriefs late', missions.filter(m => m.status === 'Debrief' && !missionDone(m) && debriefDue(m) < today).length],
    ['Person hours in the field', Math.round(out.reduce((sum, t) => sum + fieldHours(t, now) * num(t.people), 0))], ['Injuries', count('Injury')], ['Near misses', count('Near miss')], ['Overdue teams', count('Overdue team')],
    ['Sites and trails', sites.length], ['Finds', finds.length], ['Finds that need protection', finds.filter(f => f.status === 'Needs protection').length],
    ...lines.map((l): [string, number] => [`Budget ${text(l.line)}: approved AED`, num(l.approved)]), ...lines.map((l): [string, number] => [`Budget ${text(l.line)}: spent AED`, num(l.spent)]),
  ] };
}
