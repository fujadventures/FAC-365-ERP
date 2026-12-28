import { randomBytes, randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { oneOf, roomSlots, saveOfficeFiles, type OfficeCommand } from '@/lib/office-server';
import { officeRecords, saveOffice } from '@/lib/office-store';
import {
  clashWith, closesDirective, CONTRACT_TYPES, directiveOpen, headOfOffice, hosts, inOffice, isFor, isManager, isMe, listOf, mayReadPaper, minutesOf, PAPER_TYPES, RENEWAL_STEPS,
  RULES, signsPapers, text, timeText, TRIP_ITEMS, worksOnDirective, type OfficeKind, type OfficeRow,
} from '@/lib/office-rules';
import { clean, dateField, refuse, type CommandResult, type Row } from '@/lib/project-records';

/*
 * Every change on the Administration registers. The rules are in office-rules.ts, so a page
 * shows a button only when the same question answers yes here.
 */

type Run = (cmd: OfficeCommand) => CommandResult;
const need = (value: unknown, words: string, limit = 300) => clean(value, limit) || refuse(words);
const office = (cmd: OfficeCommand) => { if (!inOffice(cmd.me)) refuse('Only Administration can do this.', 403); };
const head = (cmd: OfficeCommand) => { if (!headOfOffice(cmd.me)) refuse('Only the Administration manager or the General Manager can do this.', 403); };
const personOf = (cmd: OfficeCommand, id: unknown) => cmd.accounts.find(p => isMe(p, id));
const person = (cmd: OfficeCommand, id: unknown, words: string): string => personOf(cmd, id)?.username || refuse(words);
const nameOf = (cmd: OfficeCommand, id: unknown) => personOf(cmd, id)?.name || text(id);
const number = (value: unknown, words: string, top = 1e9) => { const n = Number(text(value) || 0); return Number.isFinite(n) && n >= 0 && n <= top ? n : refuse(words); };
const time = (value: unknown, words: string) => { const n = minutesOf(value); return n === null ? refuse(words) : timeText(n); };
const tell = (cmd: OfficeCommand, users: unknown[], title: string, message: string, link: string, key?: string) => {
  const list = users.map(user => personOf(cmd, user)?.username).filter((u): u is string => !!u && u !== cmd.username);
  if (list.length) cmd.alerts.push({ users: list, title, message, link, ...(key ? { dedupeKey: key } : {}) });
};
const links = (path: string, id: string) => `/administration/${path}?open=${encodeURIComponent(id)}`;

/** Saves the record with a line in its own history. */
function put(cmd: OfficeCommand, kind: OfficeKind, row: OfficeRow | null, patch: Row, what: string, note = '', series = ''): CommandResult & { id: string; code: string } {
  const id = row?.id || randomUUID();
  const history = [{ at: cmd.now, by: cmd.actorName, what, note }, ...(Array.isArray(row?.history) ? row.history : [])].slice(0, 80);
  const code = saveOffice(cmd.db, kind, id, { ...patch, ...(row ? {} : { createdBy: cmd.username, createdByName: cmd.actorName }), history }, cmd.now, series);
  const files = cmd.body.files ? saveOfficeFiles(cmd, cmd.body.files, id) : 0;
  return { id, code, target: id, details: [code, what, note, files ? `${files} file(s)` : ''].filter(Boolean).join(' · '), stamps: [], body: { id, code } };
}

/* ── Directives ────────────────────────────────────────────────────────── */

const directive: Record<string, Run> = {
  add(cmd) {
    if (!isManager(cmd.me) && !inOffice(cmd.me)) refuse('Only a manager gives a directive.', 403);
    // The secretary writes it down for the manager who gave it.
    const asker = isManager(cmd.me) && !text(cmd.body.asker) ? cmd.username : person(cmd, cmd.body.asker, 'Choose who gave the directive.');
    if (asker !== cmd.username && !inOffice(cmd.me)) refuse('You can give a directive in your own name only.', 403);
    if (!isManager(personOf(cmd, asker))) refuse('Only a manager gives a directive.', 400);
    const title = need(cmd.body.title, 'Write what must be done.');
    const owner = person(cmd, cmd.body.owner, 'Choose who does it.');
    const due = dateField(cmd.body.due, 'due date', true);
    if (due < cmd.today) refuse('The due date is in the past.');
    const saved = put(cmd, 'directive', null, { title, owner, asker, due, note: clean(cmd.body.note), priority: clean(cmd.body.priority, 20) || 'Medium', status: 'New', progress: 0, from: cmd.today, source: clean(cmd.body.source, 200) }, 'Given', `to ${nameOf(cmd, owner)}`, 'DIR');
    tell(cmd, [owner], 'New directive', `${saved.code} ${title}, due ${due}`, links('directives', saved.id));
    return saved;
  },
  progress(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!worksOnDirective(row, cmd.me)) refuse('Only the person who has this directive reports on it.', 403);
    if (!directiveOpen(row)) refuse('This directive is not open.', 409);
    const progress = Math.min(95, Math.round(number(cmd.body.progress, 'Enter the progress from 0 to 100.', 100)));
    return put(cmd, 'directive', row, { status: 'In progress', progress }, `${progress}% done`, clean(cmd.body.note, 500));
  },
  done(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!worksOnDirective(row, cmd.me)) refuse('Only the person who has this directive reports on it.', 403);
    if (!directiveOpen(row)) refuse('This directive is not open.', 409);
    const note = need(cmd.body.note, 'Write what was done.', 1000);
    const own = isMe(cmd.me, row.asker);
    const saved = put(cmd, 'directive', row, { status: own ? 'Closed' : 'Done', progress: 100, doneAt: cmd.today, result: note, ...(own ? { closedAt: cmd.today } : {}) }, own ? 'Closed' : 'Finished', note);
    tell(cmd, [row.asker], 'Directive finished, please close it', `${row.code} ${text(row.title)}`, links('directives', row.id));
    return saved;
  },
  close(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!closesDirective(row, cmd.me)) refuse('Only the person who gave the directive closes it.', 403);
    if (['Closed', 'Cancelled'].includes(text(row.status))) refuse('This directive is already closed.', 409);
    tell(cmd, [row.owner], 'Directive closed', `${row.code} ${text(row.title)}`, links('directives', row.id));
    return put(cmd, 'directive', row, { status: 'Closed', progress: 100, closedAt: cmd.today }, 'Closed', clean(cmd.body.note, 500));
  },
  reopen(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!closesDirective(row, cmd.me)) refuse('Only the person who gave the directive opens it again.', 403);
    if (directiveOpen(row)) refuse('This directive is open.', 409);
    const reason = need(cmd.body.reason ?? cmd.body.note, 'Write what is still missing.', 500);
    tell(cmd, [row.owner], 'Directive is open again', `${row.code}: ${reason}`, links('directives', row.id));
    return put(cmd, 'directive', row, { status: 'In progress', progress: 80, closedAt: '', doneAt: '' }, 'Opened again', reason);
  },
  extend(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!closesDirective(row, cmd.me)) refuse('Only the person who gave the directive moves its date.', 403);
    if (!directiveOpen(row)) refuse('This directive is not open.', 409);
    const due = dateField(cmd.body.due, 'new due date', true);
    if (due < cmd.today) refuse('The due date is in the past.');
    tell(cmd, [row.owner], 'New date for a directive', `${row.code}: ${due}`, links('directives', row.id));
    return put(cmd, 'directive', row, { due }, 'New date', `${text(row.due)} → ${due}`);
  },
  cancel(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!closesDirective(row, cmd.me)) refuse('Only the person who gave the directive cancels it.', 403);
    if (!directiveOpen(row)) refuse('This directive is not open.', 409);
    const reason = need(cmd.body.reason ?? cmd.body.note, 'Write the reason.', 500);
    tell(cmd, [row.owner], 'Directive cancelled', `${row.code}: ${reason}`, links('directives', row.id));
    return put(cmd, 'directive', row, { status: 'Cancelled' }, 'Cancelled', reason);
  },
  remind(cmd) {
    const row = oneOf(cmd, 'directive', cmd.body.id, 'directive');
    if (!closesDirective(row, cmd.me) && !inOffice(cmd.me)) refuse('Only Administration can do this.', 403);
    if (!directiveOpen(row)) refuse('This directive is not open.', 409);
    tell(cmd, [row.owner], 'Reminder', `${row.code} ${text(row.title)}, due ${text(row.due)}`, links('directives', row.id), `directive-ask:${row.id}:${cmd.today}`);
    return put(cmd, 'directive', row, { remindedAt: cmd.today }, 'Reminded', nameOf(cmd, row.owner));
  },
};

/* ── Decisions and circulars ───────────────────────────────────────────── */

const paperPath = (row: Row) => (text(row.type) === 'Circular' ? 'circulars' : 'decisions');
const paper: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'paper', cmd.body.id, 'paper') : null;
    if (row && text(row.status) !== 'Draft') refuse('A signed paper does not change. Write a new one that replaces it.', 409);
    const type = PAPER_TYPES.find(one => one === cmd.body.type) || (row ? text(row.type) : refuse('Choose circular or decision.'));
    const audience = listOf(cmd.body.audience);
    if (!audience.length) refuse('Choose who it is for.');
    const from = dateField(cmd.body.from, 'start date') || cmd.today, until = dateField(cmd.body.until, 'end date');
    if (until && until < from) refuse('The end date is before the start date.');
    const replaces = text(cmd.body.replaces) ? oneOf(cmd, 'paper', cmd.body.replaces, 'paper').id : '';
    return put(cmd, 'paper', row, {
      type, title: need(cmd.body.title, 'Write the subject.'), body: need(cmd.body.body, 'Write the text.', 20000), audience, from, until, replaces, status: 'Draft',
      ...(text(cmd.body.committeeId) ? { committeeId: oneOf(cmd, 'committee', cmd.body.committeeId, 'committee').id } : {}),
    }, row ? 'Changed' : 'Written', '', row ? '' : type === 'Circular' ? 'CIR' : 'DEC');
  },
  send(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (text(row.status) !== 'Draft') refuse('This paper was already sent for signature.', 409);
    tell(cmd, cmd.accounts.filter(p => signsPapers(p) && p.dept === 'Management').map(p => p.username), 'Waiting for your signature', `${row.code} ${text(row.title)}`, links(paperPath(row), row.id));
    return put(cmd, 'paper', row, { status: 'Signature', returned: '' }, 'Sent for signature');
  },
  sign(cmd) {
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (!signsPapers(cmd.me)) refuse('Only the General Manager signs it.', 403);
    if (text(row.status) !== 'Signature') refuse('This paper does not wait for a signature.', 409);
    if (text(row.replaces)) {
      const old = officeRecords(cmd.db, 'paper').find(one => one.id === row.replaces);
      if (old && text(old.status) === 'In force') put({ ...cmd, body: {} }, 'paper', old, { status: 'Replaced', replacedBy: row.id }, 'Replaced', row.code);
    }
    const people = cmd.accounts.filter(p => isFor(row.audience, p)).map(p => p.username);
    tell(cmd, people, text(row.type) === 'Circular' ? 'New circular, please read it' : 'New decision', `${row.code} ${text(row.title)}`, links(paperPath(row), row.id));
    return put(cmd, 'paper', row, { status: 'In force', signedBy: cmd.username, signedByName: cmd.actorName, signedAt: cmd.now, checkCode: randomBytes(12).toString('hex') }, 'Signed', `${people.length} people told`);
  },
  back(cmd) {
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (!signsPapers(cmd.me)) refuse('Only the General Manager returns it.', 403);
    if (text(row.status) !== 'Signature') refuse('This paper does not wait for a signature.', 409);
    const reason = need(cmd.body.reason, 'Write what must change.', 500);
    tell(cmd, [row.createdBy], 'Returned for correction', `${row.code}: ${reason}`, links(paperPath(row), row.id));
    return put(cmd, 'paper', row, { status: 'Draft', returned: reason }, 'Returned', reason);
  },
  end(cmd) {
    head(cmd);
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (text(row.status) !== 'In force') refuse('This paper is not in force.', 409);
    return put(cmd, 'paper', row, { status: 'Ended', until: cmd.today }, 'Ended', need(cmd.body.reason, 'Write the reason.', 500));
  },
  read(cmd) {
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (!mayReadPaper(row, cmd.me)) refuse('This paper was not found.', 404);
    if (text(row.status) !== 'In force') refuse('This paper is not in force.', 409);
    cmd.db.run('INSERT OR IGNORE INTO office_reads (id, recordId, username, at) VALUES (?,?,?,?)', [`${row.id}:${cmd.username}`, row.id, cmd.username, cmd.now]);
    return { target: row.id, details: `${row.code} · read`, stamps: [], body: { id: row.id } };
  },
  remind(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'paper', cmd.body.id, 'paper');
    if (text(row.status) !== 'In force') refuse('This paper is not in force.', 409);
    const left = unread(cmd, row);
    tell(cmd, left, 'Please read this', `${row.code} ${text(row.title)}`, links(paperPath(row), row.id), `paper-ask:${row.id}:${cmd.today}`);
    return put(cmd, 'paper', row, { remindedAt: cmd.today }, 'Reminded', `${left.length} people`);
  },
};
const unread = (cmd: OfficeCommand, row: OfficeRow) => {
  const read = new Set((cmd.db.exec('SELECT username FROM office_reads WHERE recordId = ?', [row.id])[0]?.values || []).map(([who]) => text(who)));
  return cmd.accounts.filter(p => isFor(row.audience, p) && !read.has(p.username) && p.username !== text(row.signedBy)).map(p => p.username);
};

/* ── Committees and rooms ──────────────────────────────────────────────── */

const committee: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'committee', cmd.body.id, 'committee') : null;
    const chair = person(cmd, cmd.body.chair, 'Choose the chair.');
    const members = [...new Set(listOf(cmd.body.members).map(one => person(cmd, one, `${one} is not in the user accounts.`)))].filter(one => one !== chair);
    if (!members.length) refuse('Choose the members.');
    const from = dateField(cmd.body.from, 'start date') || cmd.today, until = dateField(cmd.body.until, 'end date');
    if (until && until < from) refuse('The end date is before the start date.');
    const saved = put(cmd, 'committee', row, { name: need(cmd.body.name, 'Write the name of the committee.'), purpose: clean(cmd.body.purpose), chair, members, every: clean(cmd.body.every, 60), from, until, quorum: Math.round(number(cmd.body.quorum, 'Enter the quorum as a number.', 100)) || Math.floor((members.length + 1) / 2) + 1, status: 'Active' }, row ? 'Changed' : 'Formed', '', row ? '' : 'COM');
    tell(cmd, [chair, ...members].filter(one => !row || !listOf(row.members).concat(text(row.chair)).includes(one)), 'You are in a committee', `${saved.code} ${text(cmd.body.name)}`, links('committees', saved.id));
    return saved;
  },
  end(cmd) {
    head(cmd);
    const row = oneOf(cmd, 'committee', cmd.body.id, 'committee');
    if (text(row.status) === 'Ended') refuse('This committee has already ended.', 409);
    return put(cmd, 'committee', row, { status: 'Ended', until: cmd.today }, 'Ended', need(cmd.body.reason, 'Write the reason.', 500));
  },
};
const room: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'room', cmd.body.id, 'room') : null;
    const name = need(cmd.body.name, 'Write the name of the room.', 80);
    if (officeRecords(cmd.db, 'room').some(one => one.id !== row?.id && one.archived !== true && text(one.name).toLowerCase() === name.toLowerCase())) refuse('There is already a room with this name.', 409);
    return put(cmd, 'room', row, { name, seats: Math.round(number(cmd.body.seats, 'Enter the seats as a number.', 5000)), has: listOf(cmd.body.has), open: row ? row.open !== false : true }, row ? 'Changed' : 'Added', '', row ? '' : 'ROM');
  },
  switch(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'room', cmd.body.id, 'room');
    const open = row.open === false;
    return put(cmd, 'room', row, { open }, open ? 'Open again' : 'Closed', clean(cmd.body.note, 300));
  },
};
/** Refuses a room that is taken, closed or unknown. */
function freeRoom(cmd: OfficeCommand, name: string, date: string, start: string, end: string, id = '') {
  if (!name) return;
  const known = officeRecords(cmd.db, 'room').find(one => one.archived !== true && text(one.name).toLowerCase() === name.toLowerCase());
  if (known?.open === false) refuse(`${name} is closed.`, 409);
  const clash = clashWith(roomSlots(cmd.db), { id, room: name, date, from: minutesOf(start)!, to: minutesOf(end)! });
  if (clash) refuse(`${name} is taken from ${timeText(clash.from)} to ${timeText(clash.to)}.`, 409);
}
const booking: Record<string, Run> = {
  add(cmd) {
    const date = dateField(cmd.body.date, 'date', true), start = time(cmd.body.start, 'Enter the start time.'), end = time(cmd.body.end, 'Enter the end time.');
    if (date < cmd.today) refuse('This day is in the past.');
    if (end <= start) refuse('The end is before the start.');
    const name = need(cmd.body.room, 'Choose a room.', 80);
    if (!officeRecords(cmd.db, 'room').some(one => one.archived !== true && text(one.name).toLowerCase() === name.toLowerCase())) refuse('Choose a room from the list.');
    freeRoom(cmd, name, date, start, end);
    return put(cmd, 'booking', null, { room: name, date, start, end, title: need(cmd.body.title, 'Write what the room is for.'), status: 'Booked' }, 'Booked', `${name}, ${date} ${start}`, 'BKG');
  },
  cancel(cmd) {
    const row = oneOf(cmd, 'booking', cmd.body.id, 'booking');
    if (!isMe(cmd.me, row.createdBy) && !inOffice(cmd.me)) refuse('Only the person who booked the room or Administration can cancel it.', 403);
    if (text(row.status) === 'Cancelled') refuse('This booking is already cancelled.', 409);
    tell(cmd, [row.createdBy], 'Room booking cancelled', `${text(row.room)}, ${text(row.date)} ${text(row.start)}`, links('rooms', row.id));
    return put(cmd, 'booking', row, { status: 'Cancelled' }, 'Cancelled', clean(cmd.body.reason, 300));
  },
};

/* ── Visitors ──────────────────────────────────────────────────────────── */

const visit: Record<string, Run> = {
  save(cmd) {
    const row = cmd.body.id ? oneOf(cmd, 'visit', cmd.body.id, 'appointment') : null;
    const host = person(cmd, cmd.body.host || cmd.username, 'Choose who meets the visitor.');
    if (!inOffice(cmd.me) && !(host === cmd.username && (!row || hosts(row, cmd.me)))) refuse('You can add your own visitors only.', 403);
    if (row && !['Waiting', 'Confirmed', 'Declined'].includes(text(row.status))) refuse('This visit is over.', 409);
    const date = dateField(cmd.body.date, 'date', true), start = time(cmd.body.start, 'Enter the time.');
    if (date < cmd.today) refuse('This day is in the past.');
    const minutes = Math.round(number(cmd.body.minutes || 30, 'Enter how long it takes.', 600)) || 30;
    const end = timeText(Math.min(1439, minutesOf(start)! + minutes)), name = clean(cmd.body.room, 80);
    freeRoom(cmd, name, date, start, end, row?.id);
    const mine = host === cmd.username;
    const saved = put(cmd, 'visit', row, {
      guest: need(cmd.body.guest, 'Write the name of the visitor.'), company: clean(cmd.body.company, 200), phone: clean(cmd.body.phone, 40), subject: need(cmd.body.subject, 'Write the reason of the visit.'), title: clean(cmd.body.subject, 300),
      host, date, start, minutes, end, room: name, people: Math.max(1, Math.round(number(cmd.body.people || 1, 'Enter how many people come.', 500))), kind: clean(cmd.body.kind, 40) || 'Appointment', needs: listOf(cmd.body.needs), status: mine ? 'Confirmed' : 'Waiting',
    }, row ? 'Changed' : 'Asked', `${date} ${start}`, row ? '' : 'APT');
    if (!mine) tell(cmd, [host], 'A visitor asks for a time', `${text(cmd.body.guest)}, ${date} ${start}`, links('visitors', saved.id));
    return saved;
  },
  confirm(cmd) {
    const row = oneOf(cmd, 'visit', cmd.body.id, 'appointment');
    if (!hosts(row, cmd.me) && !inOffice(cmd.me)) refuse('Only the host or Administration answers.', 403);
    if (text(row.status) !== 'Waiting') refuse('This appointment was already answered.', 409);
    freeRoom(cmd, text(row.room), text(row.date), text(row.start), text(row.end), row.id);
    tell(cmd, [row.host, row.createdBy], 'Visitor confirmed', `${text(row.guest)}, ${text(row.date)} ${text(row.start)}`, links('visitors', row.id));
    return put(cmd, 'visit', row, { status: 'Confirmed' }, 'Confirmed');
  },
  decline(cmd) {
    const row = oneOf(cmd, 'visit', cmd.body.id, 'appointment');
    if (!hosts(row, cmd.me) && !inOffice(cmd.me)) refuse('Only the host or Administration answers.', 403);
    if (!['Waiting', 'Confirmed'].includes(text(row.status))) refuse('This appointment was already answered.', 409);
    const reason = need(cmd.body.reason, 'Write the reason.', 300);
    tell(cmd, [row.host, row.createdBy], 'Visitor declined', `${text(row.guest)}: ${reason}`, links('visitors', row.id));
    return put(cmd, 'visit', row, { status: 'Declined' }, 'Declined', reason);
  },
  arrive(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'visit', cmd.body.id, 'appointment');
    if (text(row.status) !== 'Confirmed') refuse('Only a confirmed visitor is checked in.', 409);
    if (text(row.date) !== cmd.today) refuse('This visit is not today.', 409);
    tell(cmd, [row.host], 'Your visitor is here', `${text(row.guest)}${text(row.company) ? `, ${text(row.company)}` : ''}`, links('visitors', row.id));
    return put(cmd, 'visit', row, { status: 'Here now', arrivedAt: cmd.now, badge: clean(cmd.body.badge, 20) }, 'Arrived');
  },
  leave(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'visit', cmd.body.id, 'appointment');
    if (text(row.status) !== 'Here now') refuse('This visitor is not in the building.', 409);
    return put(cmd, 'visit', row, { status: 'Finished', leftAt: cmd.now }, 'Left');
  },
  missed(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'visit', cmd.body.id, 'appointment');
    if (text(row.status) !== 'Confirmed' || text(row.date) > cmd.today) refuse('This visit is still to come.', 409);
    return put(cmd, 'visit', row, { status: 'Did not come' }, 'Did not come');
  },
};

/* ── Travel, invitations and gifts ─────────────────────────────────────── */

const mine = (cmd: OfficeCommand, row: OfficeRow) => { if (!isMe(cmd.me, row.person) && !inOffice(cmd.me)) refuse('Only the invited person or Administration can do this.', 403); };
const trip: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'trip', cmd.body.id, 'invitation') : null;
    if (row && ['Finished', 'Declined'].includes(text(row.status))) refuse('This invitation is closed.', 409);
    const from = dateField(cmd.body.from, 'first day', true), until = dateField(cmd.body.until, 'last day') || from;
    if (until < from) refuse('The last day is before the first day.');
    const who = person(cmd, cmd.body.person, 'Choose who is invited.');
    const saved = put(cmd, 'trip', row, { title: need(cmd.body.title, 'Write the name of the event or trip.'), org: clean(cmd.body.org, 200), place: clean(cmd.body.place, 200), person: who, from, until, answerBy: dateField(cmd.body.answerBy, 'answer date'), note: clean(cmd.body.note), items: row?.items ?? {}, status: row ? text(row.status) : 'To answer' }, row ? 'Changed' : 'Received', '', row ? '' : 'INV');
    if (!row) tell(cmd, [who], 'New invitation', `${text(cmd.body.title)}, ${from}`, links('travel', saved.id));
    return saved;
  },
  accept(cmd) {
    const row = oneOf(cmd, 'trip', cmd.body.id, 'invitation'); mine(cmd, row);
    if (text(row.status) !== 'To answer') refuse('This invitation was already answered.', 409);
    return put(cmd, 'trip', row, { status: 'Accepted' }, 'Accepted');
  },
  decline(cmd) {
    const row = oneOf(cmd, 'trip', cmd.body.id, 'invitation'); mine(cmd, row);
    if (!['To answer', 'Accepted'].includes(text(row.status))) refuse('This invitation is closed.', 409);
    return put(cmd, 'trip', row, { status: 'Declined' }, 'Declined', clean(cmd.body.reason, 300));
  },
  delegate(cmd) {
    const row = oneOf(cmd, 'trip', cmd.body.id, 'invitation'); mine(cmd, row);
    if (!['To answer', 'Accepted'].includes(text(row.status))) refuse('This invitation is closed.', 409);
    const to = person(cmd, cmd.body.to, 'Choose who goes instead.');
    tell(cmd, [to], 'You go in place of somebody', `${text(row.title)}, ${text(row.from)}`, links('travel', row.id));
    return put(cmd, 'trip', row, { status: 'Accepted', person: to, insteadOf: row.person }, 'Passed on', `to ${nameOf(cmd, to)}`);
  },
  ready(cmd) {
    office(cmd);
    const row = oneOf(cmd, 'trip', cmd.body.id, 'invitation');
    if (text(row.status) !== 'Accepted') refuse('Prepare a trip after it is accepted.', 409);
    const item = TRIP_ITEMS.find(one => one === cmd.body.item) || refuse('Unknown item.');
    const items = { ...(row.items as Record<string, boolean> | undefined) };
    items[item] = !items[item];
    return put(cmd, 'trip', row, { items }, items[item] ? 'Ready' : 'Not ready', item);
  },
  finish(cmd) {
    const row = oneOf(cmd, 'trip', cmd.body.id, 'invitation'); mine(cmd, row);
    if (text(row.status) !== 'Accepted') refuse('This invitation was not accepted.', 409);
    if (text(row.from) > cmd.today) refuse('This trip has not started.', 409);
    return put(cmd, 'trip', row, { status: 'Finished', report: need(cmd.body.report, 'Write what came out of it.', 4000) }, 'Report written');
  },
};
const gift: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'gift', cmd.body.id, 'gift') : null;
    const way = cmd.body.way === 'Given' ? 'Given' : 'Received';
    return put(cmd, 'gift', row, { title: need(cmd.body.title, 'Write what the gift is.'), way, party: need(cmd.body.party, 'Write who gave or received it.'), value: number(cmd.body.value, 'Enter the value as a number.'), date: dateField(cmd.body.date, 'date') || cmd.today, place: clean(cmd.body.place, 200) }, row ? 'Changed' : 'Recorded', '', row ? '' : 'GFT');
  },
};

/* ── Contracts, contacts, disposal ─────────────────────────────────────── */

const contract: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'contract', cmd.body.id, 'contract') : null;
    const from = dateField(cmd.body.from, 'start date', true), end = dateField(cmd.body.end, 'end date');
    if (end && end < from) refuse('The end date is before the start date.');
    return put(cmd, 'contract', row, {
      title: need(cmd.body.title, 'Write the name.'), type: CONTRACT_TYPES.find(one => one === cmd.body.type) || refuse('Choose the type.'), party: need(cmd.body.party, 'Write the other party or the authority.'),
      owner: person(cmd, cmd.body.owner, 'Choose who looks after it.'), from, end, value: number(cmd.body.value, 'Enter the value as a number.'), notice: Math.round(number(cmd.body.notice || 60, 'Enter the notice in days.', 1000)),
      duties: clean(cmd.body.duties, 4000), status: row ? text(row.status) : 'Active', step: row?.step ?? 0,
    }, row ? 'Changed' : 'Added', '', row ? '' : 'CTR');
  },
  renew(cmd) {
    const row = oneOf(cmd, 'contract', cmd.body.id, 'contract');
    if (!inOffice(cmd.me) && !isMe(cmd.me, row.owner)) refuse('Only its owner or Administration can do this.', 403);
    if (text(row.status) === 'Ended') refuse('This contract has ended.', 409);
    const step = text(row.status) === 'Renewal' ? Number(row.step || 0) + 1 : 1;
    if (step < RENEWAL_STEPS.length) return put(cmd, 'contract', row, { status: 'Renewal', step }, `Renewal: ${RENEWAL_STEPS[step - 1]}`, clean(cmd.body.note, 300));
    const end = dateField(cmd.body.end, 'new end date', true);
    if (end <= text(row.end)) refuse('The new end date is after the old one.');
    return put(cmd, 'contract', row, { status: 'Active', step: 0, end }, 'Renewed', `${text(row.end)} → ${end}`);
  },
  end(cmd) {
    head(cmd);
    const row = oneOf(cmd, 'contract', cmd.body.id, 'contract');
    return put(cmd, 'contract', row, { status: 'Ended' }, 'Ended', need(cmd.body.reason, 'Write the reason.', 500));
  },
};
const contact: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'contact', cmd.body.id, 'contact') : null;
    return put(cmd, 'contact', row, { name: need(cmd.body.name, 'Write the name.'), org: need(cmd.body.org, 'Write the organisation.'), job: clean(cmd.body.job, 120), phone: clean(cmd.body.phone, 60), email: clean(cmd.body.email, 160), kind: clean(cmd.body.kind, 60), address: clean(cmd.body.address, 400) }, row ? 'Changed' : 'Added', '', row ? '' : 'CON');
  },
  remove(cmd) {
    office(cmd);
    return put(cmd, 'contact', oneOf(cmd, 'contact', cmd.body.id, 'contact'), { archived: true }, 'Taken off the list');
  },
};
/** Two different people: one asks, a head of Administration agrees. A class on legal hold stays. */
const disposal: Record<string, Run> = {
  ask(cmd) {
    office(cmd);
    const id = need(cmd.body.classId, 'Choose a record class.', 140), held = queryById(cmd.db, 'admin_record_classes', id);
    if (!held || held.isDeleted) refuse('Choose a record class.');
    if (text(held!.status) === 'On legal hold') refuse('This class is on legal hold. Nothing in it may be destroyed.', 409);
    const items = Math.round(number(cmd.body.items, 'Enter how many items.')) || refuse('Enter how many items.');
    const saved = put(cmd, 'disposal', null, { classId: id, title: `${text(held!.code)} ${text(held!.name)}`, items, years: clean(cmd.body.years, 60), way: cmd.body.way === 'Archive' ? 'Archive' : 'Destroy', note: clean(cmd.body.note, 1000), status: 'Waiting' }, 'Asked', '', 'DSP');
    tell(cmd, cmd.accounts.filter(headOfOffice).map(p => p.username), 'Disposal waits for you', `${saved.code} ${text(held!.name)}, ${items} items`, links('records', id));
    return saved;
  },
  approve(cmd) {
    head(cmd);
    const row = oneOf(cmd, 'disposal', cmd.body.id, 'disposal');
    if (text(row.status) !== 'Waiting') refuse('This disposal was already decided.', 409);
    if (isMe(cmd.me, row.createdBy)) refuse('Somebody else must agree to a disposal you asked for.', 403);
    if (text(queryById(cmd.db, 'admin_record_classes', text(row.classId))?.status) === 'On legal hold') refuse('This class is on legal hold. Nothing in it may be destroyed.', 409);
    tell(cmd, [row.createdBy], 'Disposal agreed', row.code, links('records', text(row.classId)));
    return put(cmd, 'disposal', row, { status: 'Agreed', agreedBy: cmd.actorName, agreedAt: cmd.today }, 'Agreed', 'Certificate written');
  },
  refuse(cmd) {
    head(cmd);
    const row = oneOf(cmd, 'disposal', cmd.body.id, 'disposal');
    if (text(row.status) !== 'Waiting') refuse('This disposal was already decided.', 409);
    const reason = need(cmd.body.reason, 'Write the reason.', 500);
    tell(cmd, [row.createdBy], 'Disposal refused', `${row.code}: ${reason}`, links('records', text(row.classId)));
    return put(cmd, 'disposal', row, { status: 'Refused' }, 'Refused', reason);
  },
};

/* ── Rules, saved searches, templates ──────────────────────────────────── */

const rule: Record<string, Run> = {
  set(cmd) {
    head(cmd);
    const key = RULES.find(one => one.key === cmd.body.key)?.key || refuse('Unknown rule.');
    saveOffice(cmd.db, 'rule', `rule:${key}`, { on: cmd.body.on === true, by: cmd.actorName, at: cmd.now }, cmd.now);
    return { target: `rule:${key}`, details: `${key} ${cmd.body.on === true ? 'on' : 'off'}`, stamps: [] };
  },
};
const search: Record<string, Run> = {
  save(cmd) {
    const shared = cmd.body.shared === true || cmd.body.shared === 'Yes';
    return put(cmd, 'search', null, { name: need(cmd.body.name, 'Write a name for this search.', 80), q: need(cmd.body.q, 'Type something to search first.', 200), owner: cmd.username, shared: shared && inOffice(cmd.me) }, 'Saved');
  },
  remove(cmd) {
    const row = oneOf(cmd, 'search', cmd.body.id, 'search');
    if (!isMe(cmd.me, row.owner)) refuse('Only the person who saved it can remove it.', 403);
    return put(cmd, 'search', row, { archived: true }, 'Removed');
  },
};
const template: Record<string, Run> = {
  save(cmd) {
    office(cmd);
    const row = cmd.body.id ? oneOf(cmd, 'template', cmd.body.id, 'template') : null;
    return put(cmd, 'template', row, { name: need(cmd.body.name, 'Write a name for the template.', 120), subject: clean(cmd.body.subject, 300), body: need(cmd.body.body, 'Write the text.', 40000) }, row ? 'Changed' : 'Saved', '', row ? '' : 'TPL');
  },
  remove(cmd) {
    office(cmd);
    return put(cmd, 'template', oneOf(cmd, 'template', cmd.body.id, 'template'), { archived: true }, 'Removed');
  },
};

const HANDLERS: Record<string, Record<string, Run>> = { directive, paper, committee, room, booking, visit, trip, gift, contract, contact, disposal, rule, search, template };
export function runOffice(cmd: OfficeCommand): CommandResult {
  const [area, step] = cmd.action.split('.');
  const run = Object.hasOwn(HANDLERS, area) && Object.hasOwn(HANDLERS[area], step ?? '') ? HANDLERS[area][step] : null;
  return run ? run(cmd) : refuse('Unknown action.');
}
