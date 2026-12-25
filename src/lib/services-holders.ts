import { queryById } from '@/lib/db';
import { fineInvoice, writeFine } from '@/lib/destination-fines';
import { OFFENCES } from '@/lib/destination-rules';
import { liveSites } from '@/lib/destination-server';
import { amountField, saveRow, tableRows, textFields, type FieldRule } from '@/lib/marketing-server';
import { clean, dateField, refuse, type Row } from '@/lib/project-records';
import {
  askInvoice, DECIDE, decide, done, idOf, INVOICE_STAMPS, mayChange, mustHead, mustStaff, newCode, newId, openReview, ownRows, permitsOf, placesOf, reasonOf, record, removeRow, reviewIfNeeded, row, sameHolder, unknown, words, type Handler,
} from '@/lib/services-base';
import {
  AID_LEVELS, ANSWERS, answersOf, CHECKLISTS, day, gap, guideStage, HEAD, inspectionStage, LANGUAGES, num, ofOperator, operatorFor, papersDue, permitActive, permitRef, permitStage, plain, RISK_FROM, riskReasons, riskScore, SEVERITIES, shiftMonths, text, TRAINING_HOURS, VAT_CHOICES,
} from '@/lib/services-rules';
import { alertPeople, alertSeat, nextSvcNumber, operatorRows, saveSvcFiles, saveSvcRecord, staffNames, svcRecords, violationRows, type ServicesCommand } from '@/lib/services-server';

/* The people and companies that hold a permit: site checks, violations, operators and guides. */

const PERMITS = 'permits';
const OPERATORS = 'service_tourism_companies';
const GUIDES = 'service_guides';
const personOf = (cmd: ServicesCommand, name: string) => cmd.accounts.some(user => user.name === name) ? name : refuse('Choose a person with an ERP account.');

/* ── Inspections ───────────────────────────────────────────────────────── */

/** Why this permit holder should be visited, from the records of the last year. */
function risk(cmd: ServicesCommand, permit: Row): string[] {
  const operator = operatorFor(permit, operatorRows(cmd.db));
  return riskReasons({
    stage: permitStage(permit, cmd.today, cmd.settings.grace), inspections: svcRecords(cmd.db, 'inspection').filter(item => sameHolder(item, permit)),
    violations: violationRows(cmd.db).filter(item => sameHolder(item, permit)), papers: operator ? papersDue(operator, cmd.today).length : 0,
  }, cmd.today);
}
export const inspections: Handler = cmd => {
  const { action, body, db } = cmd;
  const input = () => {
    const next = textFields(body, { site: { label: 'site' }, inspector: { label: 'inspector' }, checklist: { label: 'checklist', options: Object.keys(CHECKLISTS) } });
    const date = dateField(body.date, 'date', true);
    if (date < cmd.today) refuse('The date has passed.');
    const permit = row(cmd, PERMITS, clean(body.permitId, 140) || refuse('Choose the permit.'), 'Permit');
    if (['Draft', 'Applied', 'Under review', 'Waiting payment', 'Rejected', 'Renewed'].includes(permitStage(permit, cmd.today))) refuse('Only a holder with an issued permit is checked.', 409);
    const reasons = risk(cmd, permit);
    return {
      ...next, inspector: personOf(cmd, next.inspector), siteId: text(liveSites(db).find(site => plain(site.name) === plain(next.site))?.id), date, permitId: permit.id, permitNo: permitRef(permit), holder: permit.company,
      operatorId: permit.operatorId || operatorFor(permit, operatorRows(db))?.id || '', why: reasons, fromRisk: riskScore(reasons) >= RISK_FROM,
    };
  };
  if (action === 'create') {
    mustStaff(cmd);
    const next = input();
    const key = nextSvcNumber(db, svcRecords(db, 'inspection').map(item => item.id), 'INS-');
    saveSvcRecord(db, 'inspection', key, { ...next, status: 'Scheduled', createdBy: cmd.username }, cmd.now);
    alertPeople(cmd, [next.inspector], 'Site check for you', `${key}: ${next.holder}, ${next.site}, ${next.date}`);
    return done(key, `${next.holder}, ${next.site}, ${next.date}, ${next.inspector}`, [], { message: `${key} is planned` });
  }
  if (DECIDE.includes(action)) {
    const review = record(cmd, 'review', idOf(cmd), 'Suspension review');
    if (review.status !== 'Open') refuse('This review is already decided.', 409);
    const permit = row(cmd, PERMITS, text(review.permitId), 'Permit');
    const title = `${permitRef(permit)} ${permit.company}`;
    if (action === 'approve' && !permitActive(permit, cmd.today, cmd.settings.grace)) refuse('This permit is not running now. Reject the review with that reason.', 409);
    // A review the rule opened belongs to nobody, so its manager may decide it.
    const { decision, reason, text: words1 } = decide(cmd, HEAD, 'Suspension review', title, review.manual ? [review.createdBy] : []);
    if (decision === 'Returned') refuse('Approve or reject the suspension.');
    saveSvcRecord(db, 'review', text(review.id), { status: decision === 'Approved' ? 'Suspended' : 'Kept', decidedAt: cmd.now, decidedBy: cmd.actorName, reason }, cmd.now);
    if (decision === 'Approved') saveRow(db, PERMITS, text(permit.id), { status: 'Suspended', suspendReason: reason || text(review.why), suspendedAt: cmd.now, updatedAt: cmd.now });
    alertPeople(cmd, staffNames(cmd.accounts), decision === 'Approved' ? 'Permit suspended' : 'Permit stays valid', title);
    return done(text(permit.id), `${title} · suspension review: ${words1}`, [PERMITS], { message: decision === 'Approved' ? 'The permit is suspended. Its certificate shows it at once.' : 'The permit stays valid' });
  }
  mustStaff(cmd);
  const key = idOf(cmd);
  const item = record(cmd, 'inspection', key, 'Inspection');
  const stage = inspectionStage(item, cmd.today);
  const title = `${key} ${item.holder}`;
  const save = (patch: Row) => saveSvcRecord(db, 'inspection', key, patch, cmd.now);
  if (action === 'update' || action === 'delete') {
    if (stage !== 'Scheduled') refuse('A check with a result stays as it is.', 409);
    mayChange(cmd, item, item.inspector);
    if (action === 'delete') {
      db.run('DELETE FROM services_records WHERE id = ?', [key]);
      db.run('DELETE FROM services_files WHERE recordId = ?', [key]);
      return done(key, `Deleted: ${title}`);
    }
    const next = input();
    save(next);
    if (next.inspector !== item.inspector) alertPeople(cmd, [next.inspector], 'Site check for you', `${title}, ${next.site}, ${next.date}`);
    return done(key, `${title} · changed`, [], { message: 'Site check saved' });
  }
  if (action === 'result') {
    if (stage !== 'Scheduled') refuse('This check already has a result.', 409);
    if (day(item.date) > cmd.today) refuse('This check is planned for a later day. Change the date first.', 409);
    const list = CHECKLISTS[text(item.checklist)] || [];
    const given = answersOf({ answers: Array.isArray(body.answers) ? body.answers : [] });
    const answers = list.map(name => ({ item: name, answer: text(given.find(answer => answer?.item === name)?.answer) }));
    if (answers.some(answer => !ANSWERS.includes(answer.answer))) refuse('Answer every point of the checklist.');
    const failed = answers.some(answer => answer.answer === 'Problem');
    const note = clean(body.note, 2000);
    const followUp = failed ? dateField(body.followUp, 'follow-up date', true) : '';
    if (failed && !note) refuse('Write what was found.');
    if (failed && followUp <= cmd.today) refuse('The follow-up date must be after today.');
    const photos = saveSvcFiles(cmd, body.files, key);
    if (failed && !photos) refuse('Add a photo of the problem.');
    save({ answers, note, result: failed ? 'Failed' : 'Passed', status: failed ? 'Failed' : 'Passed', followUp, doneAt: cmd.now, doneBy: cmd.actorName });
    return done(key, `${title} · ${failed ? `failed, follow-up ${followUp}` : 'passed'}`, [], { message: failed ? 'Failed. Add a warning or a fine if one is needed.' : 'Passed' });
  }
  if (action === 'follow') {
    if (item.status !== 'Failed') refuse('Only a failed check has a follow-up.', 409);
    const next = textFields(body, { fixed: { label: 'result', options: ['Fixed', 'Not fixed'] }, note: { label: 'what you saw', limit: 2000 } });
    const followUp = next.fixed === 'Fixed' ? '' : dateField(body.followUp, 'next follow-up date', true);
    if (followUp && followUp <= cmd.today) refuse('The next follow-up date must be after today.');
    saveSvcFiles(cmd, body.files, key);
    save({ followUps: [...(Array.isArray(item.followUps) ? item.followUps : []), { ...next, date: cmd.today, by: cmd.actorName }], ...(followUp ? { followUp } : { status: 'Closed', closedAt: cmd.now }) });
    return done(key, `${title} · follow-up: ${next.fixed}`, [], { message: followUp ? `Next follow-up on ${followUp}` : 'Closed' });
  }
  const permit = row(cmd, PERMITS, text(item.permitId), 'Permit');
  if (action === 'review') {
    if (!permitActive(permit, cmd.today, cmd.settings.grace)) refuse('This permit is not running now.', 409);
    const why = reasonOf(cmd);
    const id = openReview(cmd, permit, why);
    saveSvcRecord(db, 'review', id, { manual: true, inspectionId: key }, cmd.now);
    return done(key, `${title} · suspension review: ${why}`, [], { message: `The ${HEAD} decides now` });
  }
  if (action === 'warning' || action === 'fine') {
    if (item.result !== 'Failed') refuse('Only a failed check can have a warning or a fine.', 409);
    const { severity } = textFields(body, { severity: { label: 'severity', options: SEVERITIES } });
    const base = { inspectionId: key, permitId: permit.id, holder: permit.company, operatorId: permit.operatorId || item.operatorId || '', severity, date: cmd.today, by: cmd.actorName, status: 'Open', createdBy: cmd.username };
    if (action === 'warning') {
      const reason = reasonOf(cmd);
      saveSvcRecord(db, 'violation', newId('SVL'), { ...base, type: 'Warning', what: reason }, cmd.now);
      const review = reviewIfNeeded(cmd, permit);
      return done(key, `${title} · ${severity.toLowerCase()} warning: ${reason}`, [], { message: review ? 'Warning kept. Two serious violations opened a suspension review.' : 'Warning kept' });
    }
    const input1 = textFields(body, { offence: { label: 'offence', options: OFFENCES }, offender: { label: 'person or company' }, idNo: { label: 'ID or licence number', limit: 80 }, phone: { label: 'phone number', limit: 40 }, note: { label: 'what happened', limit: 2000 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const { id, confirmers } = writeFine(cmd, { site: { destId: text(item.siteId), destName: text(item.site) }, ...input1, amount, files: body.files, more: { source: 'Services', inspectionRef: key, holder: permit.company } });
    saveSvcRecord(db, 'violation', newId('SVL'), { ...base, type: 'Fine', what: input1.offence, fineId: id }, cmd.now);
    if (confirmers.length) alertPeople(cmd, confirmers, 'Fine waiting for you', `${permit.company}: ${input1.offence}, AED ${amount}`);
    const review = reviewIfNeeded(cmd, permit);
    return done(key, `${title} · fine: ${input1.offence}, AED ${amount}`, ['fines', 'destination_records'], { message: `The fine is in Destinations, Fines.${review ? ' Two serious violations opened a suspension review.' : ''}` });
  }
  if (action === 'invoice') {
    const violation = violationRows(db).find(entry => entry.id === clean(body.violationId, 140) && entry.inspectionId === key) || refuse('Fine not found.', 404);
    const fine = queryById(db, 'fines', text(violation.fineId)) ? row(cmd, 'fines', text(violation.fineId), 'Fine') : refuse('Fine not found.', 404);
    if (fine.status !== 'Confirmed') refuse(fine.status === 'Paid' ? 'This fine is already paid.' : 'Destinations must confirm the fine first.', 409);
    if (fineInvoice(db, fine)) refuse('This fine already has an invoice.', 409);
    const { vat } = textFields(body, { vat: { label: 'VAT treatment', options: VAT_CHOICES } });
    const invoiceId = askInvoice(cmd, { for: 'fine', refId: text(fine.id), ref: key, title: `Fine · ${fine.violationCategory}`, payer: text(permit.company), email: text(permit.email), phone: text(permit.mobile), operatorId: text(permit.operatorId), amount: num(fine.amount), vat, before: fine.invoiceId });
    saveRow(db, 'fines', text(fine.id), { invoiceId, updatedDate: cmd.now });
    return done(key, `${title} · invoice asked for the fine`, ['fines', ...INVOICE_STAMPS], { message: 'The draft invoice is in Finance, Receivables.' });
  }
  return unknown();
};

/* ── Operators ─────────────────────────────────────────────────────────── */

const FACE: Record<string, FieldRule> = { name: { label: 'company' }, licenseNo: { label: 'trade licence number', limit: 80 }, contact: { label: 'contact person' }, email: { label: 'email', limit: 160 }, mobile: { label: 'mobile number', limit: 40, optional: true } };
export const operators: Handler = cmd => {
  mustStaff(cmd);
  const { action, body, db } = cmd;
  const stamps = [OPERATORS];
  const papers = () => {
    const [licenseExpiry, insuranceExpiry] = [dateField(body.licenseExpiry, 'licence expiry', true), dateField(body.insuranceExpiry, 'insurance expiry', true)];
    if (licenseExpiry < cmd.today || insuranceExpiry < cmd.today) refuse('The licence and the insurance must be in date.');
    return { licenseExpiry, insuranceExpiry };
  };
  const face = (own = '') => {
    const next = textFields(body, FACE);
    if (!/^\S+@\S+\.\S+$/.test(next.email)) refuse('Enter a valid email.');
    if (operatorRows(db).some(item => item.id !== own && plain(item.name) === plain(next.name))) refuse('This company is already in the register.', 409);
    return next;
  };
  if (action === 'create') {
    const who = face();
    const next = { ...who, ...papers() };
    const key = nextSvcNumber(db, operatorRows(db).map(item => item.id), 'OPR-');
    saveRow(db, OPERATORS, key, { ...next, status: 'Under review', registeredDate: cmd.today, permits: 0, guides: 0, createdBy: cmd.username, createdAt: cmd.now });
    if (!saveSvcFiles(cmd, body.files, key)) refuse('Attach the documents.');
    return done(key, `${who.name} registered`, stamps, { message: `${who.name} is registered. Check the documents next.` });
  }
  const key = idOf(cmd);
  const item = row(cmd, OPERATORS, key, 'Operator');
  const save = (patch: Row) => saveRow(db, OPERATORS, key, { ...patch, updatedAt: cmd.now });
  if (action === 'update') {
    const next = face(key);
    // A permit or guide that was tied by name keeps its operator when the name changes.
    if (plain(next.name) !== plain(item.name)) for (const table of [PERMITS, GUIDES]) for (const owned of ownRows(tableRows(db, table), item)) saveRow(db, table, text(owned.id), { operatorId: key });
    save(next);
    return done(key, `${next.name} · changed`, [...stamps, PERMITS, GUIDES], { message: 'Operator saved' });
  }
  if (action === 'papers') {
    const next = papers();
    if (!saveSvcFiles(cmd, body.files, key)) refuse('Attach the new documents.');
    save({ ...next, papersAt: cmd.now, papersAsked: '' });
    return done(key, `${item.name} · licence until ${next.licenseExpiry}, insurance until ${next.insuranceExpiry}`, stamps, { message: 'Documents saved' });
  }
  if (action === 'check') {
    if (item.status !== 'Under review') refuse('These documents are already checked.', 409);
    if (!day(item.licenseExpiry) || !day(item.insuranceExpiry)) refuse('Add the licence and insurance dates first.', 409);
    save({ status: 'Active', checkedAt: cmd.now, checkedBy: cmd.actorName });
    return done(key, `${item.name} · documents checked`, stamps, { message: `${item.name} is active` });
  }
  if (action === 'request') {
    const note = clean(body.note, 1000) || refuse('Write which documents are needed.');
    save({ papersAsked: cmd.today });
    saveSvcRecord(db, 'paper-request', newId('SPR'), { operatorId: key, note, by: cmd.actorName, date: cmd.today }, cmd.now);
    return done(key, `${item.name} · documents asked: ${note}`, stamps, { message: 'Request kept' });
  }
  if (action === 'block') {
    mustHead(cmd, 'block an operator');
    if (item.status === 'Blocked') refuse('This operator is already blocked.', 409);
    const reason = reasonOf(cmd);
    save({ status: 'Blocked', blockedReason: reason, blockedAt: cmd.now, before: item.status });
    alertPeople(cmd, staffNames(cmd.accounts), 'Operator blocked', `${item.name}: ${reason}`);
    return done(key, `${item.name} · blocked: ${reason}`, stamps, { message: 'Blocked. New permits and renewals are refused.' });
  }
  if (action === 'unblock') {
    mustHead(cmd, 'unblock an operator');
    if (item.status !== 'Blocked') refuse('This operator is not blocked.', 409);
    const reason = reasonOf(cmd);
    save({ status: item.before === 'Under review' ? 'Under review' : 'Active', blockedReason: '' });
    return done(key, `${item.name} · unblocked: ${reason}`, stamps, { message: `${item.name} can apply again` });
  }
  if (action === 'delete') {
    mayChange(cmd, item);
    if (permitsOf(cmd).some(permit => ofOperator(permit, item)) || tableRows(db, GUIDES).some(guide => ofOperator(guide, item))) refuse('This operator has permits or guides, so it stays.', 409);
    removeRow(cmd, OPERATORS, key);
    return done(key, `Deleted: ${item.name}`, stamps);
  }
  return unknown();
};

/* ── Guides ────────────────────────────────────────────────────────────── */

export const guides: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [GUIDES];
  const firstAid = () => {
    const { aidLevel } = textFields(body, { aidLevel: { label: 'first aid level', options: AID_LEVELS } });
    const aidUntil = dateField(body.aidUntil, 'first aid expiry', true);
    return aidUntil < cmd.today ? refuse('The first aid certificate has ended.') : { aidLevel, aidUntil };
  };
  const face = () => {
    const next = textFields(body, { name: { label: 'name' }, company: { label: 'company' }, mobile: { label: 'mobile number', limit: 40, optional: true } });
    const languages = words(body.languages);
    if (!languages.length || languages.some(item => !LANGUAGES.includes(item))) refuse('Choose the languages.');
    return { ...next, languages, operatorId: operatorFor(next, operatorRows(db))?.id || '' };
  };
  const until = () => { const end = dateField(body.expiryDate, 'last day of the licence', true); return end <= cmd.today ? refuse('The last day must be after today.') : end; };
  if (action === 'create') {
    mustStaff(cmd);
    const next = { ...face(), ...firstAid() };
    const key = nextSvcNumber(db, tableRows(db, GUIDES).map(item => item.id), 'GDA-');
    saveRow(db, GUIDES, key, { ...next, status: 'Applied', registeredDate: cmd.today, sentAt: cmd.now, createdBy: cmd.username, createdAt: cmd.now });
    for (const [field, label] of [['aidFile', 'first aid certificate'], ['idFile', 'Emirates ID'], ['photoFile', 'photo']]) if (!saveSvcFiles(cmd, body[field], key)) refuse(`Attach the ${label}.`);
    alertSeat(cmd, HEAD, 'Guide licence waiting for you', `${next.name}, ${next.company}`);
    return done(key, `${next.name}, ${next.company}`, stamps, { message: `${next.name} is waiting for the ${HEAD}` });
  }
  const key = idOf(cmd);
  const guide = row(cmd, GUIDES, key, 'Guide');
  const stage = guideStage(guide, cmd.today);
  const licensed = ['Licensed', 'Approved'].includes(text(guide.status));
  const save = (patch: Row) => saveRow(db, GUIDES, key, { ...patch, updatedAt: cmd.now });
  if (DECIDE.includes(action)) {
    if (stage !== 'Applied') refuse('This guide is not waiting for a decision.', 409);
    if (action !== 'approve') {
      const { decision, reason, text: words1 } = decide(cmd, HEAD, 'Guide licence', text(guide.name), [guide.createdBy]);
      save(decision === 'Returned' ? { returnReason: reason, returnedAt: cmd.now } : { status: 'Rejected', rejectReason: reason });
      return done(key, `${guide.name} · ${words1}`, stamps, { message: `Guide ${decision.toLowerCase()}` });
    }
    if (day(guide.aidUntil) < cmd.today) refuse('A guide needs a first aid certificate that is in date.', 409);
    const operator = operatorFor(guide, operatorRows(db));
    if (operator?.status === 'Blocked') refuse(`${operator.name} is blocked. Unblock it first.`, 409);
    const expiryDate = until();
    decide(cmd, HEAD, 'Guide licence', text(guide.name), [guide.createdBy]);
    const licenceNo = nextSvcNumber(db, tableRows(db, GUIDES).map(item => item.licenceNo), 'GD-');
    save({ status: 'Licensed', licenceNo, licensedAt: cmd.now, licensedBy: cmd.actorName, expiryDate, code: newCode(), returnReason: '' });
    return done(key, `${guide.name} · licensed as ${licenceNo} until ${expiryDate}`, stamps, { message: `${licenceNo} is licensed` });
  }
  if (action === 'suspend' || action === 'lift') {
    mustHead(cmd, action === 'suspend' ? 'suspend a guide' : 'end a suspension');
    if (action === 'suspend' ? !licensed : guide.status !== 'Suspended') refuse(action === 'suspend' ? 'Only a licensed guide can be suspended.' : 'The licence opens again by itself when the papers are in date.', 409);
    const reason = reasonOf(cmd);
    save(action === 'suspend' ? { status: 'Suspended', suspendReason: reason, suspendedAt: cmd.now } : { status: 'Licensed', suspendReason: '' });
    return done(key, `${guide.name} · ${action === 'suspend' ? 'suspended' : 'suspension ended'}: ${reason}`, stamps, { message: action === 'suspend' ? 'Suspended. The guide card shows it at once.' : 'The licence is valid again' });
  }
  mustStaff(cmd);
  if (action === 'update') {
    const next = face();
    save({ ...next, sites: placesOf(body.sites), ...(stage === 'Applied' && guide.returnReason ? { returnReason: '', sentAt: cmd.now } : {}) });
    saveSvcFiles(cmd, body.files, key);
    if (stage === 'Applied' && guide.returnReason) alertSeat(cmd, HEAD, 'Guide licence waiting for you', `${next.name}, corrected`);
    return done(key, `${next.name} · changed`, stamps, { message: 'Guide saved' });
  }
  if (action === 'first-aid') {
    const next = firstAid();
    if (!saveSvcFiles(cmd, body.files, key)) refuse('Attach the new certificate.');
    save(next);
    const now = guideStage({ ...guide, ...next }, cmd.today);
    return done(key, `${guide.name} · first aid ${next.aidLevel} until ${next.aidUntil}`, stamps, { message: stage === 'Suspended' && now !== 'Suspended' ? 'First aid saved. The licence is valid again.' : 'First aid saved' });
  }
  if (action === 'hours') {
    const next = textFields(body, { course: { label: 'training', limit: 200 } });
    const hours = amountField(body.hours, 'number of hours', { max: 200 }) || refuse('Enter the number of hours.');
    const date = dateField(body.date, 'day', true);
    if (date > cmd.today) refuse('The day is in the future.');
    saveSvcRecord(db, 'guide-hours', newId('SGH'), { ...next, hours, date, guideId: key, by: cmd.actorName }, cmd.now);
    return done(key, `${guide.name} · ${hours} training hours: ${next.course}`, [], { message: 'Training hours saved' });
  }
  if (action === 'renew') {
    mustHead(cmd, 'renew a licence');
    if (!licensed) refuse('Only a licensed guide can be renewed.', 409);
    if (day(guide.aidUntil) < cmd.today) refuse('Add a first aid certificate that is in date first.', 409);
    const hours = svcRecords(db, 'guide-hours').filter(item => item.guideId === key && day(item.date) > shiftMonths(cmd.today, -12)).reduce((sum, item) => sum + num(item.hours), 0);
    if (hours < TRAINING_HOURS) refuse(`${guide.name} has ${hours} training hours in 12 months and needs ${TRAINING_HOURS}.`, 409);
    const expiryDate = until();
    if (day(guide.expiryDate) && gap(day(guide.expiryDate), expiryDate) <= 0) refuse('The new last day must be after the present one.');
    save({ status: 'Licensed', expiryDate, renewedAt: cmd.now });
    return done(key, `${guide.name} · renewed until ${expiryDate}`, stamps, { message: `Renewed until ${expiryDate}` });
  }
  if (action === 'card') {
    if (!licensed && guide.status !== 'Suspended') refuse('Only a licensed guide has a card.', 409);
    const code = text(guide.code) || newCode();
    if (!guide.code) save({ code });
    return done(key, `${guide.name} · guide card opened`, stamps, { code, message: 'Guide card ready' });
  }
  if (action === 'delete') {
    if (!['Applied', 'Rejected'].includes(stage)) refuse('A licensed guide stays in the register.', 409);
    mayChange(cmd, guide);
    removeRow(cmd, GUIDES, key);
    return done(key, `Deleted: ${guide.name}`, stamps);
  }
  return unknown();
};
