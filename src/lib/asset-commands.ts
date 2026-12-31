import { queryAll, queryById } from '@/lib/db';
import { normalizeAccess } from '@/lib/access-policy';
import {
  APPLIES, CAUSES, DAMAGE_KINDS, jobType, NOT_KNOWN, partsTotal, REMEDIES, SYMPTOMS, assetStage, coverType, CUSTODY, custodyId, custodyOf, isPaper, NOT_CHECKED, CATEGORIES, checklistsOf, CLEANUPS, cleanupOf, clashOf, CONDITIONS, COVER_TYPES, COVERAGE, COVERED, coverFor, CRITICALITY, countOpen, DISPOSAL_METHODS, DISPOSAL_REASONS, FAULT, groupOf, holderOf, inspectionWaiting, isGone, isQuarantined,
  isSafety, issueBlocks, itemsOf, itemsOut, JOB_TYPES, jobOpen, jobStage, list, MATERIALS, retireDate, MANAGER, METERS, meterNow, meterOf, num, outcomeOf, outcomeText, placeOf, placeText, planAssets, planDue, plusDays, PRIORITIES, quarantineReason, REPAIR_LIMIT, REPORT_FORMATS,
  REPORT_SCHEDULES, REPORTS, requestStage, RETURN_CONDITIONS, SAFETY, siteOf, storedCategory, SUPERVISOR, TAG_STATES, text, TRIGGERS, triggerOf, type Answer, type RequestItem, type Row,
} from '@/lib/asset-rules';
import {
  assetSettings, custodyAnswers, employeeOf, alertStage, alertTeam, alertUsers, approvalRows, askApproval, assetRecords, changeAsset, findAsset, jobRows, logAsset, logStep, nextAssetRef, saveApproval, saveAssetFiles, saveAssetRecord, SETTINGS_ID, waitingApproval, type AssetCommand,
} from '@/lib/asset-server';
import { openDamage, openTripOf, putBackPart, saveReading, usePart } from '@/lib/asset-care';
import { qrAddress, saveQr } from '@/lib/asset-qr';
import { aed, assetOf, countField, done, idOf, log, mustManage, newId, oneOf, reasonOf, row, staffName, tagOf, unknown, yes, type Handler } from '@/lib/asset-command-kit';
import { assetsHeldBy, holderPerson, holds, knownNames } from '@/lib/asset-holders';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields, unpack } from '@/lib/marketing-server';
import { clean, dateField, isActor, putRow, refuse, type CommandResult } from '@/lib/project-records';

/*
 * Every change an Assets page can make, one handler per register. A handler
 * refuses with `refuse(...)`; whatever it wrote is then rolled back.
 */

/** A name in the three columns that say who holds an asset, so every screen agrees. */
export const heldBy = (cmd: Pick<AssetCommand, 'db'>, name: string) => ({ custodian: name || null, assignedTo: name || null, assignedEmp: name ? text(queryAll(cmd.db, 'employees').find(person => normalizeAccess(person.name) === normalizeAccess(name))?.id) || null : null });

/* ── Work orders, used by several registers ────────────────────────────── */

const coversOf = (cmd: AssetCommand) => [...tableRows(cmd.db, 'warranties'), ...tableRows(cmd.db, 'service_contracts').map((cover): Row => ({ ...cover, provider: cover.vendorName }))];

/** Takes an asset out of use for a job. Safety gear goes to quarantine, everything else to repair. */
function takeOut(cmd: AssetCommand, asset: Row, why: string, quarantine = isSafety(asset)) {
  if (isQuarantined(asset)) return;
  if (quarantine) quarantineNow(cmd, asset, why);
  else if (assetStage(asset) !== 'Under repair') changeAsset(cmd, asset, { status: 'Under repair' }, 'Out of service', why);
}
export function quarantineNow(cmd: AssetCommand, asset: Row, why: string) {
  if (isQuarantined(asset)) return;
  changeAsset(cmd, asset, { status: 'Quarantined', quarantineStatus: 'quarantined', quarantineReason: why.slice(0, 300), quarantinedAt: cmd.now, quarantinedBy: cmd.actorName }, 'Quarantined', why);
  alertTeam(cmd, 'Asset in quarantine', `${text(asset.name)} (${tagOf(asset)}): ${why}`, `ast-quarantine:${asset.id}:${cmd.today}`);
}

interface NewJob { asset: Row; title: string; description?: string; type?: string; priority?: string; status?: string; assignedTo?: string; estimatedCost?: number; out?: boolean; dueDate?: string; source: string; extra?: Row }
export function openJob(cmd: AssetCommand, job: NewJob): Row {
  const fault = job.status === FAULT;
  const refs = queryAll(cmd.db, 'work_orders').flatMap(item => [item.woNo, unpack(item).ref]);
  const id = newId('WO');
  const cover = coverFor(coversOf(cmd), job.asset, cmd.today);
  const value: Row = {
    id, ref: nextAssetRef(cmd.db, refs, fault ? 'FR-' : 'WO-'), assetId: job.asset.id, assetTag: job.asset.assetTag || null, assetName: job.asset.name, type: job.type || JOB_TYPES[0], priority: job.priority || 'Medium', status: job.status || (job.assignedTo ? 'Assigned' : 'Open'),
    title: job.title.slice(0, 300), description: job.description || '', requestedBy: cmd.username, requestedDate: cmd.today, dueDate: job.dueDate || plusDays(cmd.today, 3), assignedTo: job.assignedTo || '', estimatedCost: job.estimatedCost || 0, source: job.source, createdAt: cmd.now, updatedAt: cmd.now,
    ...(cover ? { coverId: cover.id, coverText: `${COVERED} · ${text(cover.provider)}` } : {}), ...(job.out ? { downFrom: cmd.now, prevStatus: ['Under repair', 'Quarantined'].includes(assetStage(job.asset)) ? 'Active' : text(job.asset.status) || 'Active' } : {}), ...job.extra,
  };
  saveRow(cmd.db, 'work_orders', id, value);
  if (job.out) takeOut(cmd, job.asset, job.title);
  log(cmd, 'work_order', id, value.ref, fault ? FAULT : 'Raised', job.title);
  if (num(value.estimatedCost) > REPAIR_LIMIT) approveRepair(cmd, value, job.asset);
  if (job.assignedTo) alertUsers(cmd, [job.assignedTo], 'Work order for you', `${value.ref} · ${job.title} · ${text(job.asset.name)}`);
  return value;
}
const approveRepair = (cmd: AssetCommand, job: Row, asset: Row) =>
  askApproval(cmd, { type: 'Repair', recordId: text(job.id), ref: text(job.ref) || text(job.woNo), title: `${text(job.title)} · ${text(asset.name)}`, asset, value: num(job.estimatedCost), safety: isSafety(asset) });

/** Puts the asset back in use when no other open job keeps it out. Quarantine is only lifted by a passed inspection. */
function bringBack(cmd: AssetCommand, job: Row, condition = '') {
  const asset = findAsset(cmd.db, job.assetId);
  if (!asset || isGone(asset)) return;
  const patch: Row = condition ? { condition } : {};
  const others = jobRows(cmd.db).some(other => other.id !== job.id && other.assetId === asset.id && jobOpen(other) && other.downFrom && !other.upAt);
  if (!others && assetStage(asset) === 'Under repair') patch.status = text(job.prevStatus) || 'Active';
  if (Object.keys(patch).length) changeAsset(cmd, asset, patch, 'Repair finished', text(job.title));
}

const workOrders: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'report') {
    const asset = assetOf(cmd, body.tag || body.assetId);
    const problem = clean(body.problem, 1000) || refuse('Say what is wrong.');
    const unsafe = yes(body.unsafe);
    if (list(body.photos).length > 3) refuse('Add up to 3 photos.');
    const job = openJob(cmd, { asset, title: problem.split('\n')[0].slice(0, 120), description: problem, status: FAULT, priority: unsafe ? isSafety(asset) ? PRIORITIES[3] : 'High' : 'Medium', out: unsafe, source: 'fault report', extra: { unsafe } });
    saveAssetFiles(cmd, body.photos, text(job.id));
    alertTeam(cmd, unsafe ? 'Unsafe: fault reported' : 'Fault reported', `${text(asset.name)} (${tagOf(asset)}): ${text(job.title)}`);
    return done(text(job.id), `${job.ref} · ${text(asset.name)}`, ['work_orders'], { ref: job.ref });
  }
  if (cmd.action === 'raise') {
    const asset = assetOf(cmd);
    const title = clean(body.problem, 1000) || refuse('Describe the problem.');
    const job = openJob(cmd, { asset, title: title.split('\n')[0].slice(0, 160), description: title, type: oneOf(body.type, JOB_TYPES, 'type'), priority: oneOf(body.priority, PRIORITIES, 'priority'), assignedTo: staffName(cmd, body.assignedTo) || refuse('Choose who does the job.'), estimatedCost: amountField(body.estimatedCost, 'estimated cost', { optional: true }), out: yes(body.out), source: 'manual' });
    saveAssetFiles(cmd, body.photos, text(job.id));
    return done(text(job.id), `${job.ref} · ${text(asset.name)}`, ['work_orders'], { ref: job.ref, covered: job.coverText || '' });
  }
  const job = row(cmd, 'work_orders', idOf(cmd), 'Work order');
  const ref = text(job.ref) || text(job.woNo);
  const stage = jobStage(job);
  const approval = approvalRows(cmd.db).filter(item => item.recordId === job.id).pop();
  const held = () => num(job.estimatedCost) > REPAIR_LIMIT && approval?.status !== 'Approved';
  const allowed = approval?.status === 'Approved' ? Math.max(REPAIR_LIMIT, num(approval.transactionValue)) : REPAIR_LIMIT;
  const save = (patch: Row, action: string, reason = '') => {
    saveRow(cmd.db, 'work_orders', text(job.id), { ...patch, updatedAt: cmd.now });
    log(cmd, 'work_order', text(job.id), ref, action, reason);
    return done(text(job.id), `${ref} · ${action}`, ['work_orders']);
  };
  if (!jobOpen(job) && cmd.action !== 'close') refuse('This job is finished.', 409);
  if (['assign', 'start', 'parts', 'done'].includes(cmd.action) && held()) refuse(`This repair is above ${aed(REPAIR_LIMIT)} and is not approved yet.`, 409);
  if (stage === FAULT && !['accept', 'reject'].includes(cmd.action)) refuse('Accept the fault first.', 409);
  if (cmd.action === 'accept') {
    if (stage !== FAULT) refuse('This fault is already accepted.', 409);
    const cost = amountField(body.estimatedCost, 'estimated cost', { optional: true });
    const who = staffName(cmd, body.assignedTo);
    if (cost > REPAIR_LIMIT) approveRepair(cmd, { ...job, estimatedCost: cost }, assetOf(cmd, job.assetId));
    if (who) alertUsers(cmd, [who], 'Work order for you', `${ref} · ${text(job.title)} · ${text(job.assetName)}`);
    alertUsers(cmd, [job.requestedBy], 'Your fault report is accepted', `${ref} · ${text(job.assetName)}`);
    return save({ status: who && cost <= REPAIR_LIMIT ? 'Assigned' : 'Open', assignedTo: who, estimatedCost: cost, priority: oneOf(body.priority || job.priority, PRIORITIES, 'priority'), acceptedAt: cmd.now }, 'Fault accepted');
  }
  if (cmd.action === 'reject') {
    const reason = reasonOf(cmd);
    if (stage !== FAULT) refuse('Only a fault report can be rejected.', 409);
    const result = save({ status: 'Cancelled', upAt: job.downFrom ? cmd.now : null, resolution: reason }, 'Fault rejected', reason);
    bringBack(cmd, job);
    alertUsers(cmd, [job.requestedBy], 'Your fault report was closed', `${ref}: ${reason}`);
    return result;
  }
  if (cmd.action === 'edit') {
    const cost = amountField(body.estimatedCost, 'estimated cost', { optional: true });
    const title = clean(body.problem, 1000) || refuse('Describe the problem.');
    // A repair already approved for less must be asked for again.
    if (cost > REPAIR_LIMIT && (!approval || (approval.status !== 'Waiting' && cost > num(approval.transactionValue)) || ['Rejected', 'Returned'].includes(text(approval.status)))) approveRepair(cmd, { ...job, title: title.split('\n')[0], estimatedCost: cost }, assetOf(cmd, job.assetId));
    else if (approval?.status === 'Waiting') saveApproval(cmd, text(approval.id), cost > REPAIR_LIMIT ? { transactionValue: cost } : { status: 'Returned', stage: '', closedNote: 'The cost is now below the limit.' });
    saveAssetFiles(cmd, body.photos, text(job.id));
    return save({ title: title.split('\n')[0].slice(0, 160), description: title, type: oneOf(body.type, JOB_TYPES, 'type'), priority: oneOf(body.priority, PRIORITIES, 'priority'), assignedTo: staffName(cmd, body.assignedTo), estimatedCost: cost }, 'Edited');
  }
  if (cmd.action === 'assign') {
    const who = staffName(cmd, body.assignedTo) || refuse('Choose who does the job.');
    alertUsers(cmd, [who], 'Work order for you', `${ref} · ${text(job.title)} · ${text(job.assetName)}`);
    return save({ assignedTo: who, status: ['Open', 'Assigned'].includes(stage) ? 'Assigned' : job.status }, 'Assigned', who);
  }
  if (cmd.action === 'start') return save({ status: 'In Progress', startedDate: text(job.startedDate) || cmd.today }, 'Started');
  if (cmd.action === 'parts') return save({ status: 'Waiting for parts', partsNote: clean(body.part, 300) || refuse('Say which part.'), partsDue: dateField(body.due, 'expected date') }, 'Waiting for parts', clean(body.part, 300));
  if (cmd.action === 'use-part' || cmd.action === 'put-back') {
    if (held()) refuse(`This repair is above ${aed(REPAIR_LIMIT)} and is not approved yet.`, 409);
    const { used, words } = cmd.action === 'use-part' ? usePart(cmd, job) : putBackPart(cmd, job);
    const partsCost = partsTotal(used);
    if (cmd.action === 'use-part' && partsCost > allowed) refuse(`The parts would cost ${aed(partsCost)}, more than is allowed without an approval. Edit the estimate first.`, 409);
    const result = save({ partsUsed: used, partsCost }, cmd.action === 'use-part' ? 'Part used' : 'Part put back', words);
    return { ...result, stamps: [...result.stamps, 'asset_records'] };
  }
  if (cmd.action === 'done') {
    // Parts from stock are already on the job, so only the other costs are typed.
    const cost = Math.round((partsTotal(list(job.partsUsed)) + amountField(body.cost, 'cost', { optional: true })) * 100) / 100;
    const repair = jobType(job) === JOB_TYPES[0];
    const pick = (value: unknown, options: string[], label: string) => !repair || !clean(value, 120) ? '' : oneOf(value, options, label);
    const fault = repair ? { symptom: pick(body.symptom, SYMPTOMS, 'symptom'), cause: pick(body.cause, CAUSES, 'cause') || NOT_KNOWN, remedy: pick(body.remedy, REMEDIES, 'remedy') } : {};
    if (cost > REPAIR_LIMIT && !(approval?.status === 'Approved' && num(approval.transactionValue) >= cost)) refuse(`The cost is above ${aed(REPAIR_LIMIT)}${approval ? ' and above what was approved' : ''}. Edit the estimate first so it can be approved.`, 409);
    const resolution = clean(body.resolution, 2000) || refuse('Say what was done.');
    const condition = body.condition ? oneOf(body.condition, CONDITIONS, 'condition') : '';
    saveAssetFiles(cmd, body.photos, text(job.id));
    const closed: Row = { ...job, upAt: job.downFrom ? cmd.now : null };
    const result = save({ status: 'Completed', completedDate: cmd.today, doneAt: cmd.now, actualCost: cost, resolution, ...fault, upAt: closed.upAt, downtimeHours: job.downFrom ? Math.round((Date.parse(cmd.now) - Date.parse(text(job.downFrom))) / 360_000) / 10 : num(job.downtimeHours) }, 'Marked done', resolution);
    bringBack(cmd, closed, condition);
    finishPlanJob(cmd, job);
    alertUsers(cmd, [job.requestedBy], 'Your job is done', `${ref} · ${text(job.assetName)}`);
    return result;
  }
  if (cmd.action === 'close') { if (stage !== 'Done') refuse('Mark the job done first.', 409); return save({ status: 'Closed', closedAt: cmd.now }, 'Closed'); }
  return unknown();
};

/* ── Register ──────────────────────────────────────────────────────────── */

export const PREFIX: Record<string, string> = { [SAFETY]: 'LS-', Boats: 'BT-', Vehicles: 'VH-', Generators: 'GN-', Radios: 'RD-', IT: 'IT-', Camping: 'CP-', Furniture: 'FN-' };
const nextTag = (cmd: AssetCommand, category: string) => nextAssetRef(cmd.db, queryAll(cmd.db, 'assets').map(asset => asset.assetTag), PREFIX[category] || 'TL-');
const SERVICE: Record<string, [string, number, number]> = { '90 days': [TRIGGERS[0], 90, 14], '250 engine hours': [TRIGGERS[1], 250, 25], '10,000 km': [TRIGGERS[2], 10000, 500], '50 uses': [TRIGGERS[3], 50, 5] };

function assetFields(cmd: AssetCommand, body: Row, before?: Row): Row {
  const category = oneOf(body.category, CATEGORIES, 'category');
  const values = textFields(body, {
    name: { label: 'asset name' }, criticality: { label: 'criticality', options: CRITICALITY }, location: { label: 'location' }, custodian: { label: 'custodian', optional: true }, serialNo: { label: 'serial number', optional: true, limit: 120 }, notes: { label: 'notes', optional: true, limit: 2000 },
    condition: { label: 'condition', options: CONDITIONS, optional: true }, material: { label: 'material', options: MATERIALS, optional: true }, serviceEvery: { label: 'service interval', options: Object.keys(SERVICE), optional: true },
  });
  const tag = clean(body.assetTag, 60);
  if (tag && queryAll(cmd.db, 'assets').some(asset => asset.id !== before?.id && [asset.assetTag, asset.id].some(value => normalizeAccess(value) === normalizeAccess(tag)))) refuse(`Another asset already has the tag ${tag}.`, 409);
  const parent = clean(body.parentAssetId, 140);
  if (parent && (parent === before?.id || !queryById(cmd.db, 'assets', parent))) refuse('Choose another parent asset.');
  const bought = dateField(body.purchaseDate, 'purchase date', !before);
  if (bought > cmd.today) refuse('The purchase date is in the future.');
  const made = dateField(body.madeOn, 'made-on date');
  if (made > cmd.today) refuse('The made-on date is in the future.');
  const place = placeText(placeOf(values.location));
  return {
    name: values.name, group: category, criticality: values.criticality, material: values.material, serviceEvery: values.serviceEvery, serialNo: values.serialNo || null, notes: values.notes,
    // The government's word stays when the category still means the same thing.
    cat: before && groupOf(before) === category ? before.cat : storedCategory(category), isLifeSafety: category === SAFETY ? 1 : 0, meterType: METERS[category] || null,
    ...(before && placeText(placeOf(before.location)) === place ? {} : { location: place }), ...(before && holderOf(before) === values.custodian ? {} : heldBy(cmd, values.custodian)), ...(values.condition ? { condition: values.condition } : {}),
    assetTag: tag || before?.assetTag || (before ? null : nextTag(cmd, category)), parentAssetId: parent || null, useLimit: countField(body.useLimit, 'use limit', { optional: true }) || null, retireBy: dateField(body.retireBy, 'retire-by date') || null, madeOn: made, warrantyEnd: dateField(body.warrantyEnd, 'warranty date') || null,
    purchaseDate: bought || null, purchaseCost: amountField(body.purchaseCost, 'purchase cost', { optional: !!before }),
  };
}
/** "Service every" on an asset is a maintenance plan of its own. */
function servicePlan(cmd: AssetCommand, asset: Row, every: string) {
  const plan = tableRows(cmd.db, 'maintenance_plans').find(item => item.fromAsset === true && item.assetId === asset.id);
  if (!every) { if (plan && plan.status !== 'Paused') saveRow(cmd.db, 'maintenance_plans', text(plan.id), { status: 'Paused', updatedAt: cmd.now }); return; }
  const [trigger, interval, warn] = SERVICE[every];
  if (plan && triggerOf(plan) === trigger && num(plan.interval) === interval) { if (plan.status === 'Paused') saveRow(cmd.db, 'maintenance_plans', text(plan.id), { status: 'Active' }); return; }
  const id = text(plan?.id) || newId('MPL');
  saveRow(cmd.db, 'maintenance_plans', id, { ref: plan?.ref || planRef(cmd), name: `Service · ${text(asset.name)}`, appliesTo: APPLIES[0], assetId: asset.id, fromAsset: true, triggerType: trigger, interval, warnBefore: warn, checklist: ['Service as the maker asks'], status: 'Active', createdBy: cmd.username, createdAt: plan?.createdAt || cmd.now, updatedAt: cmd.now });
  syncLinks(cmd, unpack(queryById(cmd.db, 'maintenance_plans', id)!));
}

/** A vehicle that is out on a trip cannot be handed out or disposed of before the trip is ended. */
const notOnTrip = (cmd: AssetCommand, asset: Row) => { const trip = openTripOf(cmd.db, asset.id); if (trip) refuse(`${text(asset.name)} is out with ${text(trip.driver)}. End the trip in the vehicle log first.`, 409); };
function giveOut(cmd: AssetCommand, request: Row, items: RequestItem[], person: string, until: string) {
  for (const item of items) {
    const asset = assetOf(cmd, item.assetId);
    notOnTrip(cmd, asset);
    const late = tableRows(cmd.db, 'asset_inspections').some(check => check.assetId === asset.id && inspectionWaiting(check) && text(check.date).slice(0, 10) < cmd.today);
    const why = issueBlocks(asset, cmd.today, late);
    if (why.length) refuse(`${text(asset.name)} cannot be issued. ${why.join(' ')}`, 409);
    const clash = clashOf(tableRows(cmd.db, 'asset_requests'), text(asset.id), cmd.today, until, cmd.today, text(request.id));
    if (clash) refuse(`${text(asset.name)} is booked for ${text(clash.tripName) || text(clash.empName)} (${text(clash.ref) || text(clash.facRef)}).`, 409);
    Object.assign(item, { name: text(asset.name), tag: tagOf(asset), prevStatus: text(asset.status), prevHolder: text(asset.assignedTo), prevCustodian: text(asset.custodian), prevEmp: text(asset.assignedEmp), prevLocation: text(asset.location) });
    changeAsset(cmd, asset, { status: 'Issued', ...heldBy(cmd, person), usageCount: num(asset.usageCount) + 1, lastScannedAt: cmd.now, outTo: text(request.tripName) }, 'Issued', `To ${person} for ${text(request.tripName)}${item.conditionOut ? ` · ${item.conditionOut}` : ''}`);
  }
}
/** Takes one item back: the earlier place and holder return, a damaged one gets a job, a lost one leaves service. */
function takeBack(cmd: AssetCommand, asset: Row, condition: string, item: Partial<RequestItem>, note: string, from: string): Row | null {
  const damaged = condition === 'Damaged';
  const holder = { custodian: item.prevCustodian || null, assignedTo: item.prevHolder || null, assignedEmp: item.prevEmp || null };
  const status = condition === 'Lost' ? 'Lost' : /stor|stock|available/i.test(text(item.prevStatus)) ? item.prevStatus : 'Active';
  // Quarantine set while it was out stays until it passes a check.
  changeAsset(cmd, asset, { ...(isQuarantined(asset) ? {} : { status }), ...(condition === 'Lost' ? {} : { condition }), ...holder, ...(item.prevLocation ? { location: item.prevLocation } : {}), outTo: '', lastScannedAt: cmd.now }, 'Returned', `By ${from} · ${condition}${note ? ` · ${note}` : ''}`);
  if (condition === 'Lost') alertTeam(cmd, 'Asset lost', `${text(asset.name)} (${tagOf(asset)}) did not come back from ${from}.`);
  const job = damaged ? openJob(cmd, { asset, title: `Returned damaged${note ? `: ${note}` : ''}`, priority: isSafety(asset) ? PRIORITIES[3] : 'High', out: true, source: 'return' }) : null;
  if (damaged || condition === 'Lost') openDamage(cmd, { asset, job, kind: damaged ? DAMAGE_KINDS[0] : DAMAGE_KINDS[2], what: note || (damaged ? 'Came back damaged' : 'Did not come back'), person: from });
  return job;
}
const signatureOf = (cmd: AssetCommand) => {
  const data = text(cmd.body.signature);
  return data.startsWith('data:image/png;base64,') && data.length < 400_000 ? [{ name: 'Signature.png', data }] : refuse('The person who takes it must sign.');
};
const requestRef = (cmd: AssetCommand) => nextAssetRef(cmd.db, tableRows(cmd.db, 'asset_requests').map(item => item.ref), 'REQ-');

const register: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'draft') {
    const id = clean(body.id, 140) || newId('ADR');
    if (body.id && !assetRecords(cmd.db, 'asset-draft').some(item => item.id === id)) refuse('Draft not found.', 404);
    const values = Object.fromEntries(['name', 'category', 'criticality', 'parentAssetId', 'location', 'custodian', 'assetTag', 'material', 'madeOn', 'condition', 'useLimit', 'retireBy', 'serviceEvery', 'warrantyEnd', 'purchaseDate', 'purchaseCost', 'serialNo', 'notes'].map(key => [key, clean(String(body[key] ?? ''), 2000)]));
    if (!values.name) refuse('Enter the asset name.');
    saveAssetRecord(cmd.db, 'asset-draft', id, { ...values, createdBy: cmd.username }, cmd.now);
    saveAssetFiles(cmd, body.photos, id);
    return done(id, `Draft: ${values.name}`, ['asset_records']);
  }
  if (cmd.action === 'delete-draft') {
    const id = idOf(cmd);
    const draft = assetRecords(cmd.db, 'asset-draft').find(item => item.id === id) || refuse('Draft not found.', 404);
    cmd.db.run('DELETE FROM asset_records WHERE id = ?', [id]);
    cmd.db.run('DELETE FROM asset_files WHERE recordId = ?', [id]);
    return done(id, `Draft removed: ${draft.name}`, ['asset_records']);
  }
  if (cmd.action === 'create') {
    const draftId = clean(body.id, 140);
    const fields = assetFields(cmd, body);
    const id = newId('AST');
    const draftFiles = draftId ? num(cmd.db.exec('SELECT COUNT(*) FROM asset_files WHERE recordId = ?', [draftId])[0]?.values[0]?.[0]) : 0;
    if (!saveAssetFiles(cmd, body.photos, id).length && !draftFiles) refuse('Add a photo of the asset.');
    saveRow(cmd.db, 'assets', id, { ...fields, dept: 'Asset Management', status: body.stored === 'yes' ? 'In storage' : 'Active', condition: fields.condition || 'New', conditionAt: cmd.now, value: fields.purchaseCost, usageCount: 0, meterValue: 0, qty: 1, unit: 'pcs', createdAt: cmd.now, updatedAt: cmd.now });
    if (draftId) { cmd.db.run('UPDATE asset_files SET recordId = ? WHERE recordId = ?', [id, draftId]); cmd.db.run("DELETE FROM asset_records WHERE id = ? AND kind = 'asset-draft'", [draftId]); }
    const asset = findAsset(cmd.db, id)!;
    changeAsset(cmd, asset, { qrData: tagOf(asset) }, 'Registered', text(asset.name));
    // Its own QR code, made now, so the tag can be printed and scanned at once.
    saveQr(cmd, asset, qrAddress(assetSettings(cmd.db).address, body.address));
    servicePlan(cmd, asset, text(fields.serviceEvery));
    return done(id, `${text(asset.name)} (${tagOf(asset)})`, [], { tag: tagOf(asset) });
  }
  if (cmd.action === 'import') return importAssets(cmd);
  if (cmd.action === 'cleanup') return cleanup(cmd);
  if (cmd.action === 'tags') {
    const ids = list<string>(body.ids).slice(0, 500);
    if (!ids.length) refuse('Choose the assets.');
    for (const id of ids) {
      const asset = row(cmd, 'assets', String(id), 'Asset');
      const tag = tagOf(asset);
      const old = queryAll(cmd.db, 'asset_tags').find(item => item.assetId === asset.id);
      putRow(cmd.db, 'asset_tags', { ...old, id: old?.id || newId('TAG'), assetId: asset.id, tagValue: tag, qrCodeData: clean(body.address, 300), labelFormat: 'QR', printedAt: cmd.now, printedBy: cmd.actorName, isActive: 1 });
      saveRow(cmd.db, 'assets', text(asset.id), { tagPrintedAt: cmd.now });
    }
    return done('tags', `${ids.length} tag(s) printed`, ['asset_tags']);
  }
  if (cmd.action === 'replacement') {
    const ids = [...new Set(list<string>(body.ids).map(String))].slice(0, 500), thisYear = Number(cmd.today.slice(0, 4));
    if (!ids.length) refuse('Choose the assets.');
    const year = countField(body.year, 'year', { optional: true }), price = amountField(body.price, 'price', { optional: true });
    if (year && (year < thisYear || year > thisYear + 20)) refuse(`Choose a year from ${thisYear} to ${thisYear + 20}.`);
    for (const id of ids) {
      const asset = row(cmd, 'assets', id, 'Asset'), stop = retireDate(asset);
      if (year && isSafety(asset) && stop && year > Number(stop.slice(0, 4))) refuse(`${text(asset.name)} is safety gear. Its last day of use is ${stop}.`, 409);
      changeAsset(cmd, asset, { replaceYear: year || null, replacePrice: price || null }, 'Replacement plan');
    }
    return done(ids[0], `Replacement plan · ${ids.length} asset(s)${year ? ` · ${year}` : ''}${price ? ` · ${aed(price)}` : ''}`, []);
  }
  const asset = assetOf(cmd, body.id);
  const id = text(asset.id);
  const finish = (what: string, more: Row = {}) => done(id, `${text(asset.name)} · ${what}`, [], more);
  if (cmd.action === 'edit') {
    const fields = assetFields(cmd, body, asset);
    if ('location' in fields && siteOf(asset) && siteOf(fields) !== siteOf(asset) && !cmd.manager) refuse('Use "Move to another place" to change the site, so the Assets manager can approve it.', 409);
    if (assetStage(asset) === 'Issued' && 'custodian' in fields) refuse('This asset is handed out. Take it back before changing the custodian.', 409);
    saveAssetFiles(cmd, body.photos, id);
    changeAsset(cmd, asset, fields, 'Edited');
    servicePlan(cmd, asset, text(fields.serviceEvery));
    return finish('edited');
  }
  if (cmd.action === 'issue') {
    const person = clean(body.person, 160) || refuse('Choose who takes it.');
    const until = dateField(body.returnDate, 'return date', true);
    if (until < cmd.today) refuse('The return date has passed.');
    const requestId = newId('AR');
    const request: Row = { id: requestId, ref: requestRef(cmd), tripName: clean(body.purpose, 200) || refuse('Say what it is for.') };
    const items: RequestItem[] = [{ assetId: id, name: text(asset.name), conditionOut: oneOf(body.condition || 'Good', CONDITIONS, 'condition') }];
    giveOut(cmd, request, items, person, until);
    const employee = queryAll(cmd.db, 'employees').find(item => item.name === person);
    saveRow(cmd.db, 'asset_requests', requestId, { ...request, empId: employee?.id || '', empName: person, dept: employee?.dept || '', assetType: asset.name, purpose: request.tripName, requiredDate: cmd.today, returnDate: until, status: 'Issued', submittedBy: cmd.username, submittedDate: cmd.today, issuedBy: cmd.actorName, issuedAt: cmd.now, issuedDate: cmd.today, items: JSON.stringify(items), direct: true });
    saveAssetFiles(cmd, signatureOf(cmd), requestId);
    log(cmd, 'asset_request', requestId, request.ref, 'Issued', `${text(asset.name)} to ${person}`);
    alertUsers(cmd, [person], 'Asset handed to you', `${text(asset.name)} · return by ${until}`);
    return finish(`issued to ${person}`, { ref: request.ref });
  }
  if (cmd.action === 'return') {
    const request = tableRows(cmd.db, 'asset_requests').find(item => itemsOut(item).some(out => out.assetId === id));
    if (request) { cmd.body.items = [{ assetId: id, condition: body.condition, note: body.note }]; return returnItems(cmd, request); }
    if (assetStage(asset) !== 'Issued') refuse('This asset is not handed out.', 409);
    const condition = oneOf(body.condition, RETURN_CONDITIONS, 'condition');
    if (condition === 'Damaged' && !list(body.photos).length) refuse('Add a photo of the damage.');
    const job = takeBack(cmd, asset, condition, {}, clean(body.note, 500), holderOf(asset) || 'the holder');
    saveAssetFiles(cmd, body.photos, text(job?.id) || id);
    return finish(`returned · ${condition}`, { job: job?.ref || '' });
  }
  if (cmd.action === 'quarantine') { if (isQuarantined(asset)) refuse('It is already in quarantine.', 409); quarantineNow(cmd, asset, reasonOf(cmd)); return finish('quarantined'); }
  if (cmd.action === 'repair') {
    if (assetStage(asset) === 'Issued') refuse('Take the asset back first.', 409);
    const job = openJob(cmd, { asset, title: clean(body.problem, 300) || refuse('Describe the problem.'), priority: oneOf(body.priority || 'High', PRIORITIES, 'priority'), assignedTo: staffName(cmd, body.assignedTo), estimatedCost: amountField(body.estimatedCost, 'estimated cost', { optional: true }), out: true, source: 'register' });
    return finish('sent to repair', { ref: job.ref, covered: job.coverText || '' });
  }
  if (cmd.action === 'move') {
    const place = placeText(placeOf(clean(body.location, 200) || refuse('Choose the new place.')));
    const custodian = clean(body.custodian, 160);
    const reason = reasonOf(cmd);
    if (assetStage(asset) === 'Issued') refuse('Take the asset back first.', 409);
    if (place === placeText(placeOf(asset.location))) refuse('It is already there.');
    if (waitingTransfer(cmd, id)) refuse('A move of this asset already waits for approval.', 409);
    const patch = { location: place, ...(custodian ? heldBy(cmd, custodian) : {}) };
    if (siteOf(patch) === siteOf(asset) || !siteOf(asset)) { changeAsset(cmd, asset, patch, 'Moved', reason); return finish(`moved to ${place}`); }
    const ref = nextAssetRef(cmd.db, approvalRows(cmd.db).map(item => item.recordRef), 'TR-');
    log(cmd, 'asset_transfer', id, ref, 'Transfer requested', `${placeText(placeOf(asset.location))} to ${place}. ${reason}`);
    askApproval(cmd, { type: 'Transfer', recordId: id, ref, title: `${text(asset.name)} to ${place}`, asset, value: num(asset.purchaseCost), safety: isSafety(asset), extra: { patch, from: placeText(placeOf(asset.location)), to: place, reason } });
    return finish('transfer sent for approval', { ref, waiting: true });
  }
  if (cmd.action === 'meter') {
    const unit = meterOf(asset) || refuse('This asset has no meter.');
    if (unit === 'uses') refuse('Uses are counted each time it is issued.');
    const value = saveReading(cmd, asset, body.value, clean(body.note, 300));
    return finish(`${value} ${unit}`);
  }
  if (cmd.action === 'fill') {
    // Only what was typed is written, so an empty box never clears a value.
    const serialNo = clean(body.serialNo, 120);
    const twin = serialNo && queryAll(cmd.db, 'assets').find(other => other.id !== id && normalizeAccess(other.serialNo) === normalizeAccess(serialNo));
    if (twin) refuse(`${text(twin.name)} (${tagOf(twin)}) already has the serial number ${serialNo}.`, 409);
    const madeOn = dateField(body.madeOn, 'made-on date');
    if (madeOn > cmd.today) refuse('The made-on date is in the future.');
    const limit = countField(body.useLimit, 'use limit', { optional: true });
    const patch: Row = { ...(serialNo ? { serialNo } : {}), ...(body.condition ? { condition: oneOf(body.condition, CONDITIONS, 'condition') } : {}), ...(isSafety(asset) && madeOn ? { madeOn } : {}), ...(isSafety(asset) && limit ? { useLimit: limit } : {}) };
    const files = saveAssetFiles(cmd, body.photos, id);
    if (!files.length && !Object.keys(patch).length) refuse('Add a photo or fill in one line.');
    changeAsset(cmd, asset, { ...patch, lastScannedAt: cmd.now }, 'Details filled in');
    return finish('details filled in');
  }
  if (cmd.action === 'found') {
    if (!/lost/i.test(assetStage(asset))) refuse('This asset is not marked as lost.', 409);
    changeAsset(cmd, asset, { status: 'Active', lastScannedAt: cmd.now }, 'Found again', reasonOf(cmd));
    return finish('found again');
  }
  return unknown();
};
const waitingTransfer = (cmd: AssetCommand, assetId: string) => approvalRows(cmd.db).some(item => item.type === 'Transfer' && item.recordId === assetId && item.status === 'Waiting');

function importAssets(cmd: AssetCommand): CommandResult {
  const rows = list<Row>(cmd.body.rows);
  if (!rows.length) refuse('The file has no rows.');
  if (rows.length > 1000) refuse('Import up to 1,000 rows at a time.');
  const tags = new Set(queryAll(cmd.db, 'assets').flatMap(asset => [asset.assetTag, asset.id]).map(normalizeAccess).filter(Boolean));
  rows.forEach((item, index) => {
    const at = `Row ${index + 2}`;
    const name = clean(String(item.name ?? ''), 300) || refuse(`${at}: the name is empty.`);
    const category = CATEGORIES.find(value => normalizeAccess(value) === normalizeAccess(item.category)) || refuse(`${at}: the category must be one of ${CATEGORIES.join(', ')}.`);
    const tag = clean(String(item.tag ?? ''), 60) || nextTag(cmd, category);
    if (tags.has(normalizeAccess(tag))) refuse(`${at}: the tag ${tag} is already used.`, 409);
    tags.add(normalizeAccess(tag));
    const date = clean(String(item.purchaseDate ?? ''), 10);
    const id = newId('AST');
    const values: Row = {
      name, group: category, cat: storedCategory(category), isLifeSafety: category === SAFETY ? 1 : 0, meterType: METERS[category] || null, assetTag: tag, location: placeText(placeOf(clean(String(item.location ?? ''), 200) || refuse(`${at}: the location is empty.`))), ...heldBy(cmd, clean(String(item.custodian ?? ''), 160)),
      purchaseDate: date ? /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : refuse(`${at}: write the purchase date as 2026-01-31.`) : null, purchaseCost: String(item.purchaseCost ?? '').trim() ? num(item.purchaseCost) || refuse(`${at}: the cost is not a number.`) : 0, serialNo: clean(String(item.serialNo ?? ''), 120) || null,
      dept: 'Asset Management', status: 'Active', condition: 'Good', criticality: CRITICALITY[2], qty: 1, unit: 'pcs', usageCount: 0, createdAt: cmd.now, updatedAt: cmd.now,
    };
    saveRow(cmd.db, 'assets', id, { ...values, value: values.purchaseCost });
    logAsset(cmd, { entity: 'asset', id, ref: tag, action: 'Imported', reason: name });
  });
  return done('import', `${rows.length} asset(s) imported`, [], { count: rows.length });
}

function cleanup(cmd: AssetCommand): CommandResult {
  mustManage(cmd, 'clean the register');
  const steps = list<string>(cmd.body.steps).filter(key => CLEANUPS.some(step => step.key === key));
  if (!steps.length) refuse('Choose what to clean.');
  const group = newId('CLEAN');
  const tags = new Set(queryAll(cmd.db, 'assets').map(asset => normalizeAccess(asset.assetTag)).filter(Boolean));
  let count = 0;
  for (const asset of tableRows(cmd.db, 'assets')) {
    const patch: Row = {};
    for (const key of steps) {
      const change = cleanupOf(asset, key);
      if (!change || (key === 'assetTag' && tags.has(normalizeAccess(change.to)))) continue;
      patch[key] = change.to;
      logAsset(cmd, { entity: 'asset', id: text(asset.id), ref: asset.assetTag, action: 'Register cleaned', field: key, from: change.from, to: change.to, group });
    }
    if (!Object.keys(patch).length) continue;
    saveRow(cmd.db, 'assets', text(asset.id), { ...patch, updatedAt: cmd.now });
    count++;
  }
  if (!count) refuse('There is nothing left to clean.', 409);
  return done(group, `${count} asset(s) cleaned: ${steps.join(', ')}`, [], { count });
}

/* ── Requests ──────────────────────────────────────────────────────────── */

const kitAssets = (cmd: AssetCommand, kitId: string) => queryAll(cmd.db, 'asset_kit_items').filter(item => item.kitId === kitId).map(item => text(item.assetId));
function chosenItems(cmd: AssetCommand, from: string, to: string, except: string): RequestItem[] {
  const kitId = clean(cmd.body.kitId, 140);
  if (kitId) row(cmd, 'asset_kits', kitId, 'Kit');
  const ids = [...new Set([...(kitId ? kitAssets(cmd, kitId) : []), ...list<string>(cmd.body.assetIds)])].slice(0, 100);
  const others = tableRows(cmd.db, 'asset_requests');
  return ids.map(assetId => {
    const asset = assetOf(cmd, assetId);
    // Being out today does not matter for later dates; the clash check covers it.
    const why = issueBlocks(assetStage(asset) === 'Issued' ? { ...asset, status: 'Active' } : asset, cmd.today);
    if (why.length) refuse(`${text(asset.name)} cannot be booked. ${why.join(' ')}`, 409);
    const clash = clashOf(others, text(asset.id), from, to, cmd.today, except);
    if (clash) refuse(`${text(asset.name)} is already booked for ${text(clash.tripName) || text(clash.empName)}, ${text(clash.requiredDate).slice(0, 10)} to ${text(clash.returnDate).slice(0, 10) || 'no date'}.`, 409);
    return { assetId: text(asset.id), name: text(asset.name), tag: tagOf(asset) };
  });
}
function bookItems(cmd: AssetCommand, request: Row, items: RequestItem[]) {
  cmd.db.run("UPDATE asset_bookings SET status = 'Released' WHERE requestId = ? AND status = 'Approved'", [text(request.id)]);
  for (const item of items) putRow(cmd.db, 'asset_bookings', { id: newId('ABK'), assetId: item.assetId, requestId: request.id, fromDate: text(request.requiredDate).slice(0, 10), toDate: text(request.returnDate).slice(0, 10), status: 'Approved', createdBy: cmd.username, createdAt: cmd.now });
}
const releaseBookings = (cmd: AssetCommand, requestId: string) => cmd.db.run("UPDATE asset_bookings SET status = 'Released' WHERE requestId = ? AND status = 'Approved'", [requestId]);

function returnItems(cmd: AssetCommand, request: Row): CommandResult {
  const back = list<Row>(cmd.body.items);
  const items = itemsOf(request);
  const out = itemsOut(request);
  if (!back.length) refuse('Choose what came back.');
  const photos = list(cmd.body.photos);
  if (back.some(item => item.condition === 'Damaged') && !photos.length) refuse('Add a photo of the damage.');
  const jobs: string[] = [];
  let place = '';
  for (const entry of back) {
    const item = out.find(one => one.assetId === entry.assetId) || refuse('That item is not out on this request.', 409);
    const condition = oneOf(entry.condition, RETURN_CONDITIONS, 'condition');
    const job = takeBack(cmd, row(cmd, 'assets', item.assetId, 'Asset'), condition, item, clean(entry.note, 500), text(request.empName));
    if (job) { jobs.push(text(job.ref)); place ||= text(job.id); }
    Object.assign(items.find(one => one.assetId === item.assetId)!, { conditionIn: condition, returnedAt: cmd.now });
  }
  const left = items.filter(item => !item.returnedAt).length;
  const worst = RETURN_CONDITIONS.filter(word => items.some(item => item.conditionIn === word)).pop() || '';
  const late = text(request.returnDate).slice(0, 10) && text(request.returnDate).slice(0, 10) < cmd.today;
  saveRow(cmd.db, 'asset_requests', text(request.id), { items: JSON.stringify(items), ...(left ? {} : { status: 'Returned', returnedAt: cmd.now, returnedDate: cmd.today, returnedCondition: worst, conditionIn: worst, onTime: !late }) });
  if (!left) releaseBookings(cmd, text(request.id));
  if (photos.length) saveAssetFiles(cmd, cmd.body.photos, place || text(request.id));
  const ref = text(request.ref) || text(request.facRef);
  log(cmd, 'asset_request', text(request.id), ref, left ? 'Part returned' : 'Returned', back.map(item => text(item.condition)).join(', '));
  return done(text(request.id), `${ref} · ${back.length} item(s) back`, ['asset_requests', 'work_orders'], { left, jobs });
}

const requests: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'save-kit') {
    const id = clean(body.id, 140) || newId('KIT');
    if (body.id) row(cmd, 'asset_kits', id, 'Kit');
    const name = clean(body.name, 160) || refuse('Enter the kit name.');
    const ids = [...new Set(list<string>(body.assetIds))];
    if (!ids.length) refuse('Choose what is in the kit.');
    ids.forEach(item => assetOf(cmd, item));
    saveRow(cmd.db, 'asset_kits', id, { name, description: clean(body.description, 500), status: 'Active', createdBy: cmd.username, updatedAt: cmd.now, ...(body.id ? {} : { createdAt: cmd.now }) });
    cmd.db.run('DELETE FROM asset_kit_items WHERE kitId = ?', [id]);
    for (const assetId of ids) putRow(cmd.db, 'asset_kit_items', { id: newId('KIT-I'), kitId: id, assetId, qty: 1 });
    log(cmd, 'asset_kit', id, null, body.id ? 'Kit changed' : 'Kit made', name);
    return done(id, `Kit ${name}`, ['asset_kits']);
  }
  if (cmd.action === 'save') {
    const before = body.id ? row(cmd, 'asset_requests', idOf(cmd), 'Request') : null;
    if (before && !['Submitted', 'Pending', 'Sent back'].includes(text(before.status))) refuse('This request can no longer be changed.', 409);
    const from = dateField(body.requiredDate, 'date it is needed', true);
    const to = dateField(body.returnDate, 'return date', true);
    if (to < from) refuse('The return date is before the start date.');
    if (!before && from < cmd.today) refuse('The date it is needed has passed.');
    const id = text(before?.id) || newId('AR');
    const items = chosenItems(cmd, from, to, id);
    if (!items.length && !before) refuse('Choose a kit or at least one item.');
    const employee = queryAll(cmd.db, 'employees').find(item => item.name === clean(body.empName, 160)) || (before ? undefined : refuse('Choose who it is for.'));
    const values: Row = {
      ref: before?.ref || requestRef(cmd), tripName: clean(body.tripName, 200) || refuse('Enter the trip or event.'), kitId: clean(body.kitId, 140), items: JSON.stringify(items), assetId: items[0]?.assetId || null, assetType: items.length === 1 ? items[0].name : `${items.length} items`, quantity: items.length,
      requiredDate: from, returnDate: to, people: countField(body.people, 'number of people', { optional: true }) || null, purpose: clean(body.purpose, 1000), clashStatus: 'ok', status: 'Submitted',
      ...(employee ? { empId: employee.id, empName: employee.name, dept: employee.dept } : {}), ...(before ? {} : { submittedBy: cmd.username, submittedDate: cmd.today }),
    };
    saveRow(cmd.db, 'asset_requests', id, values);
    const request = { ...before, ...values, id };
    log(cmd, 'asset_request', id, values.ref, before ? 'Changed' : 'Submitted', text(values.tripName));
    if (!waitingApproval(cmd.db, id)) askForRequest(cmd, request);
    return done(id, `${values.ref} · ${values.tripName}`, ['asset_requests'], { ref: values.ref });
  }
  const request = row(cmd, 'asset_requests', idOf(cmd), 'Request');
  const id = text(request.id);
  const ref = text(request.ref) || text(request.facRef) || id;
  if (cmd.action === 'choose') {
    // A request that came from HR says what is needed in words; the team picks the assets.
    if (text(request.status) !== 'Approved' && text(request.status) !== 'Manager Approved') refuse('Approve the request first.', 409);
    const from = dateField(body.requiredDate || text(request.requiredDate).slice(0, 10), 'date it is needed', true);
    const to = dateField(body.returnDate, 'return date', true);
    if (to < from) refuse('The return date is before the start date.');
    const items = chosenItems(cmd, from, to, id);
    if (!items.length) refuse('Choose at least one item.');
    const next = { items: JSON.stringify(items), assetId: items[0].assetId, requiredDate: from, returnDate: to, status: 'Ready to collect', ref: request.ref || requestRef(cmd), tripName: request.tripName || request.purpose };
    saveRow(cmd.db, 'asset_requests', id, next);
    bookItems(cmd, { ...request, ...next }, items);
    log(cmd, 'asset_request', id, next.ref, 'Items chosen', items.map(item => item.name).join(', '));
    alertUsers(cmd, [request.empName, request.submittedBy], 'Ready to collect', `${next.ref} · ${items.length} item(s)`);
    return done(id, `${next.ref} · ${items.length} item(s) chosen`, ['asset_requests']);
  }
  if (cmd.action === 'issue') {
    if (text(request.status) !== 'Ready to collect') refuse('Only an approved request can be issued.', 409);
    const picked = list<Row>(body.items);
    const items = itemsOf(request).filter(item => picked.some(one => one.assetId === item.assetId)).map(item => ({ ...item, conditionOut: oneOf(picked.find(one => one.assetId === item.assetId)?.condition, CONDITIONS, 'condition') }));
    if (!items.length) refuse('Scan or tick what is handed over.');
    const signature = signatureOf(cmd);
    const left = itemsOf(request).filter(item => !items.some(one => one.assetId === item.assetId)).map(item => item.name);
    giveOut(cmd, request, items, text(request.empName), text(request.returnDate).slice(0, 10));
    saveRow(cmd.db, 'asset_requests', id, { status: 'Issued', items: JSON.stringify(items), assetId: items[0].assetId, issuedBy: cmd.actorName, issuedAt: cmd.now, issuedDate: cmd.today, notTaken: left.join(', ') });
    bookItems(cmd, request, items);
    saveAssetFiles(cmd, signature, id);
    saveAssetFiles(cmd, body.photos, id);
    log(cmd, 'asset_request', id, ref, 'Issued', `${items.length} item(s)${left.length ? `; not taken: ${left.join(', ')}` : ''}`);
    alertUsers(cmd, [request.empName, request.submittedBy], 'Equipment handed over', `${ref} · return by ${text(request.returnDate).slice(0, 10)}`);
    return done(id, `${ref} · issued`, ['asset_requests']);
  }
  if (cmd.action === 'return') { if (!itemsOut(request).length) refuse('Nothing is out on this request.', 409); return returnItems(cmd, request); }
  if (cmd.action === 'extend') {
    if (!itemsOut(request).length) refuse('Nothing is out on this request.', 409);
    const to = dateField(body.returnDate, 'new return date', true);
    if (to < cmd.today) refuse('The return date has passed.');
    for (const item of itemsOut(request)) { const clash = clashOf(tableRows(cmd.db, 'asset_requests'), item.assetId, cmd.today, to, cmd.today, id); if (clash) refuse(`${item.name} is booked for ${text(clash.tripName) || text(clash.empName)} in that time.`, 409); }
    saveRow(cmd.db, 'asset_requests', id, { returnDate: to });
    cmd.db.run("UPDATE asset_bookings SET toDate = ? WHERE requestId = ? AND status = 'Approved'", [to, id]);
    log(cmd, 'asset_request', id, ref, 'Return date moved', `${text(request.returnDate).slice(0, 10)} to ${to}`);
    return done(id, `${ref} · until ${to}`, ['asset_requests']);
  }
  if (cmd.action === 'remind') {
    if (requestStage(request, cmd.today) !== 'Overdue') refuse('This request is not late.', 409);
    alertUsers(cmd, [request.empName, request.submittedBy], 'Please return the equipment', `${ref} · was due ${text(request.returnDate).slice(0, 10)}`);
    if (!cmd.alerts.length) refuse(`${text(request.empName)} has no ERP login. Call them instead.`, 409);
    return done(id, `${ref} · reminder sent`, []);
  }
  if (cmd.action === 'cancel') {
    if (!['Submitted', 'Pending', 'Sent back', 'Approved', 'Manager Approved', 'Ready to collect'].includes(text(request.status))) refuse('This request can no longer be cancelled.', 409);
    const reason = reasonOf(cmd);
    const waiting = waitingApproval(cmd.db, id);
    if (waiting) saveApproval(cmd, text(waiting.id), { status: 'Returned', stage: '', closedNote: 'The request was cancelled.' });
    saveRow(cmd.db, 'asset_requests', id, { status: 'Cancelled', cancelReason: reason });
    releaseBookings(cmd, id);
    log(cmd, 'asset_request', id, ref, 'Cancelled', reason);
    return done(id, `${ref} · cancelled`, ['asset_requests']);
  }
  return unknown();
};
/** Opens the approval of an equipment request; the person it is for decides whose line manager is asked. */
export function askForRequest(cmd: AssetCommand, request: Row) {
  const items = itemsOf(request);
  const assets = items.map(item => findAsset(cmd.db, item.assetId)).filter((asset): asset is Row => !!asset);
  return askApproval(cmd, {
    type: 'Request', recordId: text(request.id), ref: text(request.ref) || text(request.facRef) || text(request.id), title: `${text(request.tripName) || text(request.assetType) || text(request.purpose)} · ${text(request.empName)}`, asset: assets.length === 1 ? assets[0] : undefined,
    value: assets.reduce((sum, asset) => sum + num(asset.purchaseCost), 0), by: text(request.submittedBy) || text(request.empName), person: text(request.empId) || text(request.empName), safety: assets.some(isSafety), extra: { empName: request.empName },
  });
}

/* ── Maintenance ───────────────────────────────────────────────────────── */

const planRef = (cmd: AssetCommand) => nextAssetRef(cmd.db, tableRows(cmd.db, 'maintenance_plans').map(plan => plan.ref), 'PM-');
/** Keeps one line per asset of a plan. A new asset starts from today's reading, so it is not overdue at once. */
export function syncLinks(cmd: Pick<AssetCommand, 'db' | 'today'>, plan: Row, assets = tableRows(cmd.db, 'assets')): Row[] {
  const links = queryAll(cmd.db, 'maintenance_plan_assets').filter(link => link.planId === plan.id);
  return planAssets(plan, assets).map(asset => {
    const found = links.find(link => link.assetId === asset.id);
    if (found) return found;
    const link: Row = { id: newId('MPA'), planId: plan.id, assetId: asset.id, lastDone: text(plan.lastDone).slice(0, 10) || cmd.today, lastMeter: meterNow(asset), openWorkOrderId: null };
    putRow(cmd.db, 'maintenance_plan_assets', link);
    return link;
  });
}
const planJobOpen = (cmd: AssetCommand, link: Row) => { const job = link.openWorkOrderId ? queryById(cmd.db, 'work_orders', text(link.openWorkOrderId)) : null; return !!job && jobOpen(job); };
function planJob(cmd: AssetCommand, plan: Row, link: Row, asset: Row, auto: boolean): Row {
  const due = planDue(plan, link, asset, cmd.today);
  const job = openJob(cmd, {
    asset, title: text(plan.name), description: list<string>(plan.checklist).join('\n'), type: JOB_TYPES[1], priority: due.state === 'Overdue' ? 'High' : 'Medium', assignedTo: text(plan.assignedTo), dueDate: due.next && due.next > cmd.today ? due.next : cmd.today, source: auto ? 'maintenance plan' : 'maintenance plan, by hand', extra: { planId: plan.id, linkId: link.id, auto },
  });
  putRow(cmd.db, 'maintenance_plan_assets', { ...link, openWorkOrderId: job.id });
  return job;
}
/** Makes the work orders of every plan that is due. Safe to run again: an asset whose last job is open is left alone. */
export function runPlans(cmd: AssetCommand, only?: Row): Row[] {
  const assets = tableRows(cmd.db, 'assets');
  const made: Row[] = [];
  for (const plan of only ? [only] : tableRows(cmd.db, 'maintenance_plans').filter(item => item.status !== 'Paused')) {
    for (const link of syncLinks(cmd, plan, assets)) {
      const asset = assets.find(item => item.id === link.assetId);
      if (!asset || planJobOpen(cmd, link) || planDue(plan, link, asset, cmd.today).state === 'On track') continue;
      made.push(planJob(cmd, plan, link, asset, true));
    }
  }
  return made;
}
function finishPlanJob(cmd: AssetCommand, job: Row) {
  const link = job.linkId ? queryById(cmd.db, 'maintenance_plan_assets', text(job.linkId)) : null;
  const asset = link && findAsset(cmd.db, link.assetId);
  if (!link || !asset) return;
  putRow(cmd.db, 'maintenance_plan_assets', { ...link, lastDone: cmd.today, lastMeter: meterNow(asset), openWorkOrderId: null });
  saveRow(cmd.db, 'maintenance_plans', text(link.planId), { lastDone: cmd.today, updatedAt: cmd.now });
  changeAsset(cmd, asset, { lastMaint: cmd.today }, 'Serviced', text(job.title));
}

const maintenance: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'run') { const made = runPlans(cmd); return done('plans', `${made.length} work order(s) made`, ['work_orders', 'maintenance_plans'], { count: made.length }); }
  if (cmd.action === 'save') {
    const before = body.id ? row(cmd, 'maintenance_plans', idOf(cmd), 'Plan') : null;
    const appliesTo = oneOf(body.appliesTo, APPLIES, 'assets');
    const asset = appliesTo === APPLIES[0] ? assetOf(cmd) : null;
    const trigger = oneOf(body.trigger, TRIGGERS, 'trigger');
    const plan: Row = {
      ref: before?.ref || planRef(cmd), name: clean(body.name, 200) || refuse('Enter the plan name.'), appliesTo, assetId: asset?.id || '', triggerType: trigger, interval: countField(body.interval, 'interval'), warnBefore: countField(body.warnBefore, 'warning', { optional: true, min: 0 }),
      makerChecked: body.checked === NOT_CHECKED ? NOT_CHECKED : text(body.checked) || text(before?.makerChecked), checklist: clean(body.checklist, 4000).split('\n').map(line => line.trim()).filter(Boolean), assignedTo: staffName(cmd, body.assignedTo), status: body.checked === NOT_CHECKED ? 'Paused' : before?.status || 'Active', updatedAt: cmd.now, ...(before ? {} : { createdBy: cmd.username, createdAt: cmd.now }),
    };
    if (!(plan.checklist as string[]).length) refuse('Write at least one line in the checklist.');
    if (num(plan.warnBefore) >= num(plan.interval)) refuse('The warning must be shorter than the interval.');
    const same = tableRows(cmd.db, 'maintenance_plans').find(item => item.id !== before?.id && normalizeAccess(item.name) === normalizeAccess(plan.name) && item.appliesTo === appliesTo && text(item.assetId) === plan.assetId);
    if (same) refuse(`${text(same.ref)} · ${text(same.name)} already covers the same assets. Edit that plan.`, 409);
    const unit = trigger === TRIGGERS[0] ? '' : trigger.replace('Every N ', '');
    if (asset && unit && meterOf(asset) !== unit) refuse(`${text(asset.name)} is measured in ${meterOf(asset) || 'days only'}.`);
    const lastDone = dateField(body.lastDone, 'last done date');
    if (lastDone > cmd.today) refuse('The last done date is in the future.');
    const id = text(before?.id) || newId('MPL');
    saveRow(cmd.db, 'maintenance_plans', id, { ...plan, ...(lastDone ? { lastDone } : {}) });
    const saved = row(cmd, 'maintenance_plans', id, 'Plan');
    const links = syncLinks(cmd, saved);
    if (!links.length) refuse(`There is no asset in "${appliesTo}" yet.`);
    if (lastDone && lastDone !== text(before?.lastDone).slice(0, 10)) for (const link of links) putRow(cmd.db, 'maintenance_plan_assets', { ...link, lastDone });
    log(cmd, 'maintenance_plan', id, plan.ref, before ? 'Edited' : 'Planned', text(plan.name));
    return done(id, `${plan.ref} · ${plan.name}`, ['maintenance_plans'], { ref: plan.ref });
  }
  const plan = row(cmd, 'maintenance_plans', idOf(cmd), 'Plan');
  const id = text(plan.id);
  if (cmd.action === 'pause' || cmd.action === 'resume') {
    if (cmd.action === 'resume' && plan.makerChecked === NOT_CHECKED && !clean(body.reason, 300)) refuse('Write which maker’s manual you checked.');
    saveRow(cmd.db, 'maintenance_plans', id, { status: cmd.action === 'pause' ? 'Paused' : 'Active', ...(cmd.action === 'resume' && plan.makerChecked === NOT_CHECKED ? { makerChecked: 'Yes' } : {}), updatedAt: cmd.now });
    log(cmd, 'maintenance_plan', id, plan.ref, cmd.action === 'pause' ? 'Paused' : 'Resumed', clean(body.reason, 300));
    return done(id, `${plan.ref || id} · ${cmd.action}d`, ['maintenance_plans']);
  }
  if (cmd.action === 'make') {
    if (plan.status === 'Paused') refuse('Resume the plan first.', 409);
    const assets = tableRows(cmd.db, 'assets');
    const links = syncLinks(cmd, plan, assets).filter(link => !body.assetId || link.assetId === body.assetId);
    const free = links.filter(link => !planJobOpen(cmd, link));
    if (!free.length) refuse('A work order of this plan is already open.', 409);
    for (const link of free) planJob(cmd, plan, link, assets.find(item => item.id === link.assetId)!, false);
    return done(id, `${plan.ref || id} · ${free.length} work order(s) made`, ['work_orders', 'maintenance_plans'], { count: free.length });
  }
  return unknown();
};

/* ── Inspections ───────────────────────────────────────────────────────── */

const inspectionRef = (cmd: AssetCommand) => nextAssetRef(cmd.db, tableRows(cmd.db, 'asset_inspections').map(item => item.ref), 'INS-');
const inspections: Handler = cmd => {
  const { body } = cmd;
  const checklists = checklistsOf(assetRecords(cmd.db, 'checklist'));
  if (cmd.action === 'save-checklist') {
    const id = clean(body.id, 140) || newId('CHK');
    if (body.id && !checklists.some(item => item.id === id)) refuse('Checklist not found.', 404);
    const name = clean(body.name, 160) || refuse('Enter the checklist name.');
    const items = [...new Set(clean(body.items, 8000).split('\n').map(line => line.trim()).filter(Boolean))];
    if (!items.length || items.length > 60) refuse('Write 1 to 60 lines.');
    saveAssetRecord(cmd.db, 'checklist', id, { name, items, days: countField(body.days, 'number of days', { max: 3650 }) }, cmd.now);
    log(cmd, 'checklist', id, null, 'Checklist saved', name);
    return done(id, `Checklist ${name}`, ['asset_records']);
  }
  if (cmd.action === 'schedule') {
    const asset = assetOf(cmd);
    const checklist = checklists.find(item => item.id === body.checklistId) || refuse('Choose the checklist.');
    const date = dateField(body.date, 'date', true);
    if (date < cmd.today) refuse('The date has passed.');
    if (tableRows(cmd.db, 'asset_inspections').some(item => item.assetId === asset.id && item.checklistId === checklist.id && inspectionWaiting(item) && item.id !== body.id)) refuse('This check is already planned for this asset.', 409);
    const before = body.id ? row(cmd, 'asset_inspections', idOf(cmd), 'Inspection') : null;
    if (before && !inspectionWaiting(before)) refuse('This inspection is finished.', 409);
    const id = text(before?.id) || newId('INS');
    const ref = before?.ref || inspectionRef(cmd);
    const inspector = staffName(cmd, body.inspector) || refuse('Choose the inspector.');
    saveRow(cmd.db, 'asset_inspections', id, { ref, assetId: asset.id, assetName: asset.name, checklistId: checklist.id, templateId: checklist.id, checklist: checklist.name, inspector, date, status: text(before?.status) || 'Scheduled', findings: clean(body.findings, 2000) });
    log(cmd, 'asset_inspection', id, ref, before ? 'Changed' : 'Scheduled', `${checklist.name} on ${date}`);
    if (!before) alertUsers(cmd, [inspector], 'Inspection for you', `${text(asset.name)} · ${checklist.name} · ${date}`);
    return done(id, `${ref} · ${text(asset.name)}`, ['asset_inspections'], { ref });
  }
  const check = row(cmd, 'asset_inspections', idOf(cmd), 'Inspection');
  const id = text(check.id);
  const ref = text(check.ref) || id;
  if (!inspectionWaiting(check)) refuse('This inspection is finished.', 409);
  if (cmd.action === 'start') { saveRow(cmd.db, 'asset_inspections', id, { status: 'In progress', startedAt: text(check.startedAt) || cmd.now }); return done(id, `${ref} · started`, ['asset_inspections']); }
  if (cmd.action === 'cancel') { const reason = reasonOf(cmd); saveRow(cmd.db, 'asset_inspections', id, { status: 'Cancelled', findings: reason }); log(cmd, 'asset_inspection', id, ref, 'Cancelled', reason); return done(id, `${ref} · cancelled`, ['asset_inspections']); }
  if (cmd.action === 'finish') {
    const asset = assetOf(cmd, check.assetId);
    const checklist = checklists.find(item => item.id === (check.checklistId || check.templateId)) || refuse('Its checklist no longer exists.', 409);
    const given = list<Row>(body.answers);
    const answers = checklist.items.map((item): Answer => {
      const answer = given.find(one => one.item === item) || refuse(`Answer every line. "${item}" is open.`);
      const result = oneOf(answer.result, ['Pass', 'Fail', 'Not used'], 'result') as Answer['result'];
      const files = saveAssetFiles(cmd, answer.photo, id);
      if (result === 'Fail' && !files.length) refuse(`Add a photo of "${item}".`);
      return { item, result, note: clean(answer.note, 500), photo: files.length > 0 };
    });
    saveAssetFiles(cmd, body.photos, id);
    if (!cmd.db.exec('SELECT 1 FROM asset_files WHERE recordId = ? LIMIT 1', [id]).length) refuse('Add at least one photo of the asset.');
    const outcome = outcomeOf(answers);
    if (!outcome.checked) refuse('At least one line must be checked.');
    const next = plusDays(cmd.today, checklist.days || 365);
    saveRow(cmd.db, 'asset_inspections', id, { status: outcome.ok ? 'Passed' : 'Failed', date: cmd.today, planned: text(check.date).slice(0, 10), items: JSON.stringify(answers), score: Math.round(outcome.passed / outcome.checked * 100), result: outcomeText(outcome), nextInspection: outcome.ok ? next : null, findings: clean(body.findings, 2000) || check.findings, finishedAt: cmd.now, startedAt: check.startedAt || cmd.now, doneBy: cmd.actorName });
    log(cmd, 'asset_inspection', id, ref, outcome.ok ? 'Passed' : 'Failed', outcomeText(outcome));
    if (!outcome.ok) {
      const what = `Failed ${checklist.name}: ${outcome.failed.join(', ')}`;
      quarantineNow(cmd, asset, what);
      const job = openJob(cmd, { asset, title: what.slice(0, 160), description: answers.filter(a => a.result === 'Fail').map(a => `${a.item}${a.note ? `: ${a.note}` : ''}`).join('\n'), type: JOB_TYPES[2], priority: isSafety(asset) ? PRIORITIES[3] : 'High', out: true, source: 'inspection', extra: { inspectionId: id } });
      return done(id, `${ref} · failed · ${job.ref}`, ['asset_inspections', 'work_orders'], { ok: false, result: outcomeText(outcome), job: job.ref });
    }
    // Only a pass lifts quarantine, and never past the use limit or the last day of use.
    const reason = quarantineReason({ ...asset, lastInspected: cmd.today }, cmd.today);
    const lift = isQuarantined(asset) && !reason;
    const out = lift && tableRows(cmd.db, 'asset_requests').some(request => itemsOut(request).some(item => item.assetId === asset.id));
    changeAsset(cmd, asset, { lastInspected: cmd.today, lastScannedAt: cmd.now, ...(lift ? { status: out ? 'Issued' : 'Active', quarantineStatus: '', quarantineReason: '', quarantinedAt: '' } : reason && isQuarantined(asset) ? { quarantineReason: reason } : {}) }, 'Inspection passed', checklist.name);
    const nextId = newId('INS');
    saveRow(cmd.db, 'asset_inspections', nextId, { ref: inspectionRef(cmd), assetId: asset.id, assetName: asset.name, checklistId: checklist.id, templateId: checklist.id, checklist: checklist.name, inspector: check.inspector, date: next, status: 'Scheduled', repeated: true });
    return done(id, `${ref} · passed`, ['asset_inspections'], { ok: true, result: outcomeText(outcome), next, kept: isQuarantined(asset) ? reason : '' });
  }
  return unknown();
};

/* ── Warranties and contracts ──────────────────────────────────────────── */

const claimOpen = (claim: Row) => ['Filed', 'Open', 'Submitted'].includes(text(claim.status));
const warranties: Handler = cmd => {
  const { body } = cmd;
  const find = (id: string): [string, Row] => { const table = queryById(cmd.db, 'warranties', id) ? 'warranties' : 'service_contracts'; return [table, row(cmd, table, id, 'Record')]; };
  if (cmd.action === 'save') {
    const type = oneOf(body.type, COVER_TYPES, 'type');
    const table = type === COVER_TYPES[0] ? 'warranties' : 'service_contracts';
    const before = body.id ? find(idOf(cmd)) : null;
    if (before && before[0] !== table) refuse('The type cannot change. Let this one end and add a new one.');
    const paper = isPaper({ contractType: type });
    const group = CATEGORIES.includes(clean(body.group, 60)) ? clean(body.group, 60) : '';
    if (type === COVER_TYPES[2] && group) refuse('A registration belongs to one asset. Choose the asset.');
    if (before && coverType(before[1]) !== type) refuse('The type cannot change. Let this one end and add a new one.');
    const asset = group ? null : assetOf(cmd);
    const provider = clean(body.provider, 200) || refuse('Enter the provider.');
    const from = dateField(body.startDate, 'start date', true);
    const to = dateField(body.endDate, 'end date', true);
    if (to <= from) refuse('The end date must be after the start date.');
    const id = text(before?.[1].id) || newId(table === 'warranties' ? 'WAR' : 'SVC');
    const ref = before?.[1].ref || nextAssetRef(cmd.db, tableRows(cmd.db, table).map(item => item.ref), table === 'warranties' ? 'WR-' : 'SC-');
    const common = { ref, group, assetId: asset?.id || '', startDate: from, endDate: to, cost: amountField(body.cost, 'cost', { optional: true }), currency: 'AED', status: 'Active', coverage: paper ? '' : oneOf(body.coverage, COVERAGE, 'coverage'), responseHours: countField(body.responseHours, 'response time', { optional: true }) || null, updatedAt: cmd.now, ...(before ? {} : { createdAt: cmd.now, createdBy: cmd.username }) };
    saveRow(cmd.db, table, id, table === 'warranties' ? { ...common, assetTag: asset?.assetTag || null, assetName: asset?.name || group, provider, warrantyType: type, coverageDetails: common.coverage } : { ...common, name: `${group || text(asset?.name)} · ${provider}`, vendorName: provider, contractType: type, assetIds: asset ? JSON.stringify([asset.id]) : null });
    if (!saveAssetFiles(cmd, body.certificate, id).length && !before) refuse('Attach the certificate or contract.');
    if (asset && table === 'warranties') changeAsset(cmd, asset, { warrantyEnd: to }, 'Warranty saved', provider);
    log(cmd, 'warranty', id, ref, before ? 'Edited' : 'Added', provider);
    return done(id, `${ref} · ${provider}`, [table], { ref });
  }
  if (cmd.action === 'claim-result') {
    const claim = row(cmd, 'warranty_claims', idOf(cmd), 'Claim');
    if (!claimOpen(claim)) refuse('This claim is already answered.', 409);
    const accepted = oneOf(body.result, ['Accepted', 'Refused'], 'answer') === 'Accepted';
    const saved = accepted ? amountField(body.savedAmount, 'amount saved') : 0;
    saveRow(cmd.db, 'warranty_claims', text(claim.id), { status: accepted ? 'Accepted' : 'Refused', savedAmount: saved, decidedAt: cmd.now, answer: clean(body.note, 1000) });
    log(cmd, 'warranty_claim', text(claim.id), claim.ref, accepted ? 'Accepted' : 'Refused', accepted ? `${aed(saved)} saved` : clean(body.note, 300));
    return done(text(claim.id), `${claim.ref || claim.id} · ${accepted ? 'accepted' : 'refused'}`, ['warranty_claims']);
  }
  const [table, cover] = find(idOf(cmd));
  const id = text(cover.id);
  if (cmd.action === 'renew') {
    const to = dateField(body.endDate, 'new end date', true);
    if (to <= text(cover.endDate).slice(0, 10)) refuse('The new end date must be later than the old one.');
    saveRow(cmd.db, table, id, { endDate: to, status: 'Active', updatedAt: cmd.now, ...(text(body.cost) ? { cost: amountField(body.cost, 'cost') } : {}) });
    saveAssetFiles(cmd, body.certificate, id);
    log(cmd, 'warranty', id, cover.ref, 'Renewed', `${text(cover.endDate).slice(0, 10)} to ${to}`);
    return done(id, `${cover.ref || id} · renewed to ${to}`, [table]);
  }
  if (cmd.action === 'end') { const reason = reasonOf(cmd); saveRow(cmd.db, table, id, { status: 'Ended', endedAt: cmd.today, updatedAt: cmd.now }); log(cmd, 'warranty', id, cover.ref, 'Ended', reason); return done(id, `${cover.ref || id} · ended`, [table]); }
  if (cmd.action === 'claim') {
    if (isPaper(cover)) refuse('A registration or an insurance record does not take repair claims.', 409);
    const asset = assetOf(cmd, body.assetId || cover.assetId);
    if (!coverFor([{ ...cover }], asset, cmd.today)) refuse('This record does not cover that asset today.', 409);
    const jobId = clean(body.workOrderId, 140);
    if (jobId && queryAll(cmd.db, 'warranty_claims').some(claim => claim.workOrderId === jobId)) refuse('This job already has a claim.', 409);
    const claimId = newId('CLM');
    const ref = nextAssetRef(cmd.db, tableRows(cmd.db, 'warranty_claims').map(claim => claim.ref), 'CL-');
    saveRow(cmd.db, 'warranty_claims', claimId, { ref, warrantyId: id, assetId: asset.id, workOrderId: jobId, amount: amountField(body.amount, 'amount'), savedAmount: 0, status: 'Filed', filedAt: cmd.now, notes: clean(body.problem, 1000) || refuse('Describe the problem.'), createdBy: cmd.username });
    saveAssetFiles(cmd, body.files, claimId);
    if (jobId) saveRow(cmd.db, 'work_orders', jobId, { claimId });
    log(cmd, 'warranty_claim', claimId, ref, 'Filed', text(asset.name));
    return done(claimId, `${ref} · ${text(asset.name)}`, ['warranty_claims'], { ref });
  }
  return unknown();
};

/* ── Stock count ───────────────────────────────────────────────────────── */

const stockCount: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'start') {
    const sites = list<string>(body.sites).map(site => clean(site, 160)).filter(Boolean);
    const counters = list<string>(body.counters).map(name => clean(name, 160)).filter(Boolean);
    if (!sites.length) refuse('Choose the sites.');
    if (!counters.length) refuse('Choose who counts.');
    if (tableRows(cmd.db, 'asset_stock_counts').some(countOpen)) refuse('Close the open count first.', 409);
    const from = dateField(body.startDate, 'start date', true);
    const to = dateField(body.finishBy, 'finish date', true);
    if (to < from) refuse('The finish date is before the start date.');
    const assets = tableRows(cmd.db, 'assets').filter(asset => !isGone(asset) && sites.includes(siteOf(asset)));
    if (!assets.length) refuse('There is no asset at these sites.');
    const id = newId('SC');
    const ref = nextAssetRef(cmd.db, tableRows(cmd.db, 'asset_stock_counts').map(count => count.ref), 'SC-');
    saveRow(cmd.db, 'asset_stock_counts', id, { ref, sites: sites.join(', '), siteList: sites, counters: counters.join(', '), startDate: from, finishBy: to, status: 'Open', notes: clean(body.notes, 1000), createdBy: cmd.username, createdAt: cmd.now });
    for (const asset of assets) saveRow(cmd.db, 'asset_stock_count_lines', newId('SCL'), { countId: id, assetId: asset.id, expectedAt: placeText(placeOf(asset.location)), status: 'Not counted' });
    log(cmd, 'stock_count', id, ref, 'Count started', sites.join(', '));
    alertUsers(cmd, counters, 'Stock count', `${ref} · ${sites.join(', ')} · finish by ${to}`);
    return done(id, `${ref} · ${assets.length} assets`, ['asset_stock_counts', 'asset_stock_count_lines'], { ref, count: assets.length });
  }
  if (cmd.action === 'count') {
    const count = tableRows(cmd.db, 'asset_stock_counts').find(item => countOpen(item) && (!body.countId || item.id === body.countId)) || refuse('No count is open.', 409);
    const asset = findAsset(cmd.db, body.tag || body.assetId) || refuse('No asset has this tag.', 404);
    const place = placeText(placeOf(clean(body.foundAt, 200))) || refuse('Choose where you are.');
    const tag = oneOf(body.tagState || 'Good', TAG_STATES, 'tag condition');
    const right = siteOf({ location: place }) === siteOf(asset);
    const status = !right ? 'Wrong place' : tag === 'No tag' ? 'No tag' : 'Found';
    const line = tableRows(cmd.db, 'asset_stock_count_lines').find(item => item.countId === count.id && item.assetId === asset.id);
    const id = text(line?.id) || newId('SCL');
    saveRow(cmd.db, 'asset_stock_count_lines', id, { countId: count.id, assetId: asset.id, expectedAt: text(line?.expectedAt) || placeText(placeOf(asset.location)), foundAt: place, status, tagCondition: tag, countedBy: cmd.actorName, countedAt: cmd.now, notes: clean(body.note, 500) });
    saveAssetFiles(cmd, body.photos, id);
    saveRow(cmd.db, 'assets', text(asset.id), { lastScannedAt: cmd.now, ...(/lost/i.test(text(asset.status)) ? { status: 'Active' } : {}) });
    return done(id, `${text(asset.name)} · ${status}`, ['asset_stock_count_lines'], { status, name: asset.name });
  }
  if (cmd.action === 'close') {
    const count = row(cmd, 'asset_stock_counts', idOf(cmd), 'Count');
    if (!countOpen(count)) refuse('This count is closed.', 409);
    const missing = tableRows(cmd.db, 'asset_stock_count_lines').filter(line => line.countId === count.id && line.status === 'Not counted');
    if (missing.length && !yes(body.confirm)) refuse(`${missing.length} asset(s) are not counted. Confirm that they are missing.`, 409);
    for (const line of missing) saveRow(cmd.db, 'asset_stock_count_lines', text(line.id), { status: 'Missing' });
    saveRow(cmd.db, 'asset_stock_counts', text(count.id), { status: 'Closed', closedAt: cmd.now, closedBy: cmd.actorName });
    log(cmd, 'stock_count', text(count.id), count.ref, 'Count closed', `${missing.length} missing`);
    return done(text(count.id), `${count.ref || count.id} · closed`, ['asset_stock_counts', 'asset_stock_count_lines'], { missing: missing.length });
  }
  const line = row(cmd, 'asset_stock_count_lines', idOf(cmd), 'Line');
  const asset = assetOf(cmd, line.assetId);
  const save = (patch: Row, action: string, reason = '') => { saveRow(cmd.db, 'asset_stock_count_lines', text(line.id), { countedBy: cmd.actorName, countedAt: cmd.now, ...patch }); log(cmd, 'stock_count_line', text(line.id), null, action, `${text(asset.name)}${reason ? `: ${reason}` : ''}`); return done(text(line.id), `${text(asset.name)} · ${action}`, ['asset_stock_count_lines']); };
  if (cmd.action === 'found') { saveRow(cmd.db, 'assets', text(asset.id), { lastScannedAt: cmd.now }); return save({ status: 'Found', foundAt: line.expectedAt, tagCondition: 'Good' }, 'Found', clean(body.note, 300)); }
  if (cmd.action === 'back') { if (line.status !== 'Wrong place') refuse('It is not in the wrong place.', 409); return save({ status: 'Found', movedBack: true }, 'Moved back'); }
  if (cmd.action === 'tagged') return save({ status: 'Found', tagCondition: 'Good' }, 'New tag fixed');
  return unknown();
};

/* ── Disposal ──────────────────────────────────────────────────────────── */

const disposal: Handler = cmd => {
  const { body } = cmd;
  if (cmd.action === 'save') {
    const before = body.id ? row(cmd, 'asset_disposals', idOf(cmd), 'Disposal') : null;
    if (before && !['Sent back', 'Requested'].includes(text(before.status))) refuse('This request can no longer be changed.', 409);
    const asset = assetOf(cmd, before?.assetId || body.assetId);
    if (assetStage(asset) === 'Issued') refuse('Take the asset back first.', 409);
    notOnTrip(cmd, asset);
    if (tableRows(cmd.db, 'asset_disposals').some(item => item.assetId === asset.id && item.id !== before?.id && ['Requested', 'Sent back', 'Approved'].includes(text(item.status)))) refuse('This asset already has a disposal request.', 409);
    const reason = oneOf(body.reason, DISPOSAL_REASONS, 'reason');
    const method = oneOf(body.method, DISPOSAL_METHODS, 'method');
    const id = text(before?.id) || newId('DSP');
    const ref = text(before?.ref) || nextAssetRef(cmd.db, tableRows(cmd.db, 'asset_disposals').map(item => item.ref), 'DSP-');
    const value = amountField(body.saleValue, 'sale value', { optional: true });
    saveRow(cmd.db, 'asset_disposals', id, { ref, assetId: asset.id, reason, method, saleValue: value, explanation: clean(body.explanation, 2000) || refuse('Explain why.'), status: 'Requested', stage: MANAGER, ...(before ? {} : { requestedBy: cmd.username, createdAt: cmd.now }) });
    saveAssetFiles(cmd, body.photos, id);
    // Nobody can photograph a lost asset.
    if (reason !== 'Lost' && !cmd.db.exec('SELECT 1 FROM asset_files WHERE recordId = ? LIMIT 1', [id]).length) refuse('Add a photo as proof.');
    log(cmd, 'asset_disposal', id, ref, before ? 'Sent again' : 'Requested', `${text(asset.name)}: ${reason}`);
    if (!waitingApproval(cmd.db, id)) askApproval(cmd, { type: 'Disposal', recordId: id, ref, title: `${text(asset.name)} · ${reason}`, asset, value: num(asset.purchaseCost), by: text(before?.requestedBy) || cmd.username, direct: true, safety: isSafety(asset) });
    return done(id, `${ref} · ${text(asset.name)}`, ['asset_disposals'], { ref });
  }
  const item = row(cmd, 'asset_disposals', idOf(cmd), 'Disposal');
  const id = text(item.id);
  if (cmd.action === 'record') {
    if (item.status !== 'Approved') refuse('Only an approved disposal can be recorded.', 409);
    const asset = assetOf(cmd, item.assetId);
    notOnTrip(cmd, asset);
    const date = dateField(body.date, 'date', true);
    if (date > cmd.today) refuse('The date is in the future.');
    const value = amountField(body.saleValue, 'sale value', { optional: true });
    if (item.method === 'Sell' && !value) refuse('Enter the sale value.');
    saveRow(cmd.db, 'asset_disposals', id, { status: 'Disposed', stage: '', saleValue: value, disposedAt: cmd.now, disposedOn: date, handedTo: clean(body.handedTo, 200), recordedBy: cmd.actorName });
    saveAssetFiles(cmd, body.photos, id);
    changeAsset(cmd, asset, { status: 'Disposed', disposalDate: date, disposalMethod: item.method, disposalProceeds: value, quarantineStatus: '', ...heldBy(cmd, '') }, 'Disposed', `${text(item.reason)} · ${text(item.method)}`);
    // What was planned for it ends with it.
    for (const job of jobRows(cmd.db).filter(one => one.assetId === asset.id && jobOpen(one))) saveRow(cmd.db, 'work_orders', text(job.id), { status: 'Cancelled', resolution: 'The asset was disposed.', upAt: job.downFrom ? cmd.now : null });
    for (const check of tableRows(cmd.db, 'asset_inspections').filter(one => one.assetId === asset.id && inspectionWaiting(one))) saveRow(cmd.db, 'asset_inspections', text(check.id), { status: 'Cancelled', findings: 'The asset was disposed.' });
    cmd.db.run('DELETE FROM asset_kit_items WHERE assetId = ?', [text(asset.id)]);
    log(cmd, 'asset_disposal', id, item.ref, 'Disposed', aed(value));
    return done(id, `${item.ref || id} · disposed`, ['asset_disposals', 'work_orders']);
  }
  if (cmd.action === 'cancel') {
    if (!['Requested', 'Sent back', 'Approved'].includes(text(item.status))) refuse('This request is finished.', 409);
    if (!cmd.manager && !isActor(cmd, item.requestedBy)) refuse('Only the person who asked can cancel it.', 403);
    const reason = reasonOf(cmd);
    const waiting = waitingApproval(cmd.db, id);
    if (waiting) saveApproval(cmd, text(waiting.id), { status: 'Returned', stage: '', closedNote: 'The request was cancelled.' });
    saveRow(cmd.db, 'asset_disposals', id, { status: 'Cancelled', stage: '', decisionNote: reason });
    log(cmd, 'asset_disposal', id, item.ref, 'Cancelled', reason);
    return done(id, `${item.ref || id} · cancelled`, ['asset_disposals']);
  }
  return unknown();
};

/* ── Approvals ─────────────────────────────────────────────────────────── */

const approvals: Handler = cmd => {
  const item = approvalRows(cmd.db).find(one => one.id === idOf(cmd)) || refuse('Approval not found.', 404);
  if (item.status !== 'Waiting') refuse('This is already decided.', 409);
  const named = [cmd.username, ...cmd.covering].some(who => normalizeAccess(who) === normalizeAccess(item.currentApprover) && !!text(item.currentApprover));
  if (item.stage === SUPERVISOR ? !named && !cmd.manager : !cmd.manager) refuse(`This waits for the ${item.stage === SUPERVISOR ? 'requester\'s line manager' : MANAGER}.`, 403);
  refuseOwnDecision(cmd, [item.createdBy, item.askedBy, item.empName]);
  const type = text(item.type);
  const recordId = text(item.recordId);
  const table = ({ Request: 'asset_requests', Disposal: 'asset_disposals', Repair: 'work_orders', Transfer: 'assets' } as Record<string, string>)[type];
  const record = row(cmd, table, recordId, 'Record');
  const ref = text(item.recordRef);
  const decide = (status: string, stage: string, action: string, note: string) => {
    saveApproval(cmd, text(item.id), { status, stage, currentApprover: '', ...(status === 'Waiting' ? {} : { decidedAt: cmd.now, decidedBy: cmd.actorName, note }) });
    logStep(cmd, item, action, text(item.stage), stage || status, note);
    logAsset(cmd, { entity: 'asset_approval', id: recordId, ref, action, reason: note });
  };
  const tell = (title: string, note = '') => alertUsers(cmd, [item.createdBy, item.empName], title, `${ref} · ${text(item.title)}${note ? `: ${note}` : ''}`);
  const stamps = ['asset_transactions', table];
  if (cmd.action === 'approve') {
    const note = clean(cmd.body.reason, 1000);
    if (item.stage === SUPERVISOR && !cmd.manager) {
      decide('Waiting', MANAGER, 'Supervisor approved', note);
      if (type === 'Request') saveRow(cmd.db, table, recordId, { managerApproval: JSON.stringify({ by: cmd.actorName, date: cmd.now }) });
      alertStage(cmd, { ...item, stage: MANAGER });
      return done(recordId, `${ref} · supervisor approved`, stamps);
    }
    if (type === 'Request') {
      const items = itemsOf(record);
      for (const one of items) {
        const clash = clashOf(tableRows(cmd.db, 'asset_requests'), one.assetId, text(record.requiredDate).slice(0, 10), text(record.returnDate).slice(0, 10), cmd.today, recordId);
        if (clash) refuse(`${one.name} is now booked for ${text(clash.tripName) || text(clash.empName)}. Return the request so other items can be chosen.`, 409);
      }
      const ready = items.length > 0 && !!text(record.returnDate);
      saveRow(cmd.db, table, recordId, { status: ready ? 'Ready to collect' : 'Approved', assetAdminApproval: JSON.stringify({ by: cmd.actorName, date: cmd.now }) });
      if (ready) bookItems(cmd, record, items);
      else alertTeam(cmd, 'Choose the items', `${ref} · ${text(item.title)}`);
      tell(ready ? 'Ready to collect' : 'Your request is approved');
    } else if (type === 'Disposal') { saveRow(cmd.db, table, recordId, { status: 'Approved', stage: '', approvedBy: cmd.actorName, approvedAt: cmd.now }); tell('Disposal approved'); }
    else if (type === 'Transfer') {
      if (assetStage(record) === 'Issued') refuse('The asset is handed out. Approve this after it comes back.', 409);
      changeAsset(cmd, record, item.patch as Row, 'Moved', `${ref} · ${text(item.reason)}`);
      tell('Transfer approved');
    } else tell('Repair approved');
    decide('Approved', '', 'Approved', note);
    return done(recordId, `${ref} · approved`, stamps);
  }
  if (cmd.action === 'return' || cmd.action === 'reject') {
    const reason = reasonOf(cmd);
    const back = cmd.action === 'return';
    if (type === 'Request' || type === 'Disposal') saveRow(cmd.db, table, recordId, { status: back ? 'Sent back' : 'Rejected', decisionNote: reason });
    if (type === 'Request' && !back) releaseBookings(cmd, recordId);
    decide(back ? 'Returned' : 'Rejected', '', back ? 'Returned' : 'Rejected', reason);
    tell(back ? 'More information needed' : `${type} rejected`, reason);
    return done(recordId, `${ref} · ${back ? 'returned' : 'rejected'}`, stamps);
  }
  return unknown();
};

/* ── Reports, settings, notes ──────────────────────────────────────────── */

const reports: Handler = cmd => {
  const { body } = cmd;
  const report = oneOf(body.report, REPORTS.map(item => item.name), 'report');
  const found = tableRows(cmd.db, 'asset_report_schedules').find(item => item.report === report);
  const id = text(found?.id) || newId('RPT');
  if (cmd.action === 'ran') { saveRow(cmd.db, 'asset_report_schedules', id, { report, ranAt: cmd.now, ranBy: cmd.actorName, ...(found ? {} : { status: 'Ready', createdAt: cmd.now }) }); return done(id, `${report} · run`, ['asset_report_schedules']); }
  if (cmd.action === 'schedule') {
    const owner = clean(body.owner, 160) || refuse('Choose who receives it.');
    if (!cmd.accounts.some(user => user.name === owner)) refuse('Choose someone with an ERP login.');
    const values = { report, owner, schedule: oneOf(body.schedule, REPORT_SCHEDULES, 'schedule'), format: oneOf(body.format, REPORT_FORMATS, 'format'), status: 'Scheduled', updatedAt: cmd.now, lastRun: cmd.now, createdAt: found?.createdAt || cmd.now };
    saveRow(cmd.db, 'asset_report_schedules', id, values);
    log(cmd, 'asset_report', id, null, 'Scheduled', `${report} · ${values.schedule} to ${owner}`);
    return done(id, `${report} · ${values.schedule}`, ['asset_report_schedules']);
  }
  if (cmd.action === 'stop') { if (found?.status !== 'Scheduled') refuse('This report has no schedule.', 409); saveRow(cmd.db, 'asset_report_schedules', id, { status: 'Ready', updatedAt: cmd.now }); log(cmd, 'asset_report', id, null, 'Schedule stopped', report); return done(id, `${report} · stopped`, ['asset_report_schedules']); }
  return unknown();
};

const settings: Handler = cmd => {
  mustManage(cmd, 'change the address in the QR codes');
  const value = clean(cmd.body.address, 200).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(value)) refuse('Enter an address that starts with http:// or https://.');
  saveAssetRecord(cmd.db, 'settings', SETTINGS_ID, { address: value }, cmd.now);
  log(cmd, 'assets_settings', SETTINGS_ID, null, 'QR address changed', value);
  return done(SETTINGS_ID, `QR address: ${value}`, ['asset_records']);
};

const NOTE_TABLES = ['assets', 'asset_requests', 'work_orders', 'maintenance_plans', 'asset_inspections', 'warranties', 'service_contracts', 'asset_stock_count_lines', 'asset_disposals', 'asset_transactions'];
const notes: Handler = cmd => {
  const recordId = clean(cmd.body.recordId, 140) || refuse('Select a record.');
  if (!REPORTS.some(item => item.name === recordId) && !NOTE_TABLES.some(table => queryById(cmd.db, table, recordId))) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    putRow(cmd.db, 'asset_comments', { id: newId('ACM'), entity: 'record', entityId: recordId, author: cmd.actorName, text: clean(cmd.body.text, 2000) || refuse('Write a comment.'), createdAt: cmd.now });
    return done(recordId, 'Comment added', ['asset_comments']);
  }
  if (cmd.action === 'attach') { const files = saveAssetFiles(cmd, cmd.body.files, recordId); if (!files.length) refuse('Choose a file.'); return done(recordId, `${files.length} file(s) added`, ['asset_files']); }
  return unknown();
};

/* ── Custody: who has what ─────────────────────────────────────────────── */

const custody: Handler = cmd => {
  const { body } = cmd;
  const ids = [...new Set(list<string>(body.ids).map(String))].slice(0, 500);
  const answers = custodyAnswers(cmd.db);
  if (cmd.action === 'confirm' || cmd.action === 'deny') {
    // The person is the account that asks, never a name sent with the request.
    const me = employeeOf(cmd.db, { ...cmd.user, username: cmd.username }) || refuse('Your account is not linked to an employee. Ask HR.', 403);
    const mine = new Map(assetsHeldBy(cmd.db, text(me.id)).map(asset => [text(asset.id), asset]));
    if (!ids.length) refuse('Choose the assets.');
    if (ids.some(id => !mine.has(id))) refuse('An asset you chose is not in your name.', 403);
    const have = cmd.action === 'confirm';
    const note = have ? clean(body.note, 500) : clean(body.note, 500) || refuse('Say where it is, or who has it.');
    for (const id of ids) {
      const asset = mine.get(id)!;
      saveAssetRecord(cmd.db, 'custody', custodyId(id), { assetId: id, holder: holderOf(asset), answer: have ? 'Yes' : 'No', note, answeredAt: cmd.now, answeredBy: cmd.actorName }, cmd.now);
      if (!have) log(cmd, 'asset', id, asset.assetTag, 'Not with the holder', `${cmd.actorName}: ${note}`);
    }
    if (have) log(cmd, 'custody', text(me.id), null, 'Assets confirmed', `${ids.length} asset(s) by ${cmd.actorName}`);
    else alertTeam(cmd, 'An asset is not with its holder', `${cmd.actorName}: ${text(mine.get(ids[0])!.name)}${ids.length > 1 ? ` and ${ids.length - 1} more` : ''}. ${note}`);
    return done(text(me.id), `${ids.length} asset(s) ${have ? 'confirmed' : 'not with the holder'}`, ['asset_records'], { count: ids.length });
  }
  const people = knownNames(cmd.db);
  if (cmd.action === 'ask') {
    const wanted = list<string>(body.people).map(String);
    if (!wanted.length) refuse('Choose who to ask.');
    let asked = 0;
    const silent: string[] = [];
    for (const empId of wanted) {
      const person = people.find(row => row.id === empId) || refuse('Employee not found.', 404);
      const open = assetsHeldBy(cmd.db, empId).filter(asset => custodyOf(asset, answers.get(custodyId(asset.id))) !== CUSTODY[0]);
      if (!open.length) continue;
      const email = queryById(cmd.db, 'employees', empId)?.email;
      const account = cmd.accounts.find(user => !!text(email) && normalizeAccess(user.email) === normalizeAccess(email));
      if (!account) { silent.push(person.name); continue; }
      for (const asset of open) saveAssetRecord(cmd.db, 'custody', custodyId(asset.id), { assetId: asset.id, holder: holderOf(asset), answer: '', note: '', askedAt: cmd.now, askedBy: cmd.actorName }, cmd.now);
      alertUsers(cmd, [account.username], 'Confirm the assets in your name', `${open.length} asset(s). Open "My Assets and Faults" and say whether you have them.`, `ast-custody:${empId}:${cmd.today}`);
      asked++;
    }
    if (!asked) refuse(silent.length ? `${silent.join(', ')} cannot be asked: no ERP login.` : 'Everything is already confirmed.', 409);
    log(cmd, 'custody', 'round', null, 'Asked to confirm', `${asked} person(s)`);
    return done('custody', `${asked} person(s) asked to confirm`, ['asset_records'], { count: asked, silent });
  }
  if (cmd.action === 'link') {
    const name = clean(body.name, 200) || refuse('Choose the name in the register.');
    if (!queryAll(cmd.db, 'assets').some(asset => holderOf(asset) === name)) refuse('No asset has this holder.', 404);
    const empId = clean(body.empId, 140);
    const person = empId ? people.find(row => row.id === empId) || refuse('Employee not found.', 404) : null;
    const owner = holderPerson(people, name);
    const id = `holder-link:${name}`;
    const linked = assetRecords(cmd.db, 'holder-link').some(row => row.id === id && row.empId);
    if (owner && !linked) refuse(`HR already keeps this name for ${owner.name}.`, 409);
    if (!person && !linked) refuse('This name is not linked.', 409);
    saveAssetRecord(cmd.db, 'holder-link', id, { name, empId, by: cmd.actorName, at: cmd.now }, cmd.now);
    log(cmd, 'custody', id, null, person ? 'Holder linked' : 'Holder link removed', person ? `${name} is ${person.name}` : name);
    return done(id, person ? `${name} linked to ${person.name}` : `${name} is no longer linked`, ['asset_records']);
  }
  if (cmd.action === 'handover') {
    if (!ids.length) refuse('Choose the assets.');
    const to = clean(body.person, 160) && (staffName(cmd, body.person) as string);
    if (/^contractor/i.test(to)) refuse('Choose a person from the list.');
    const reason = reasonOf(cmd);
    const condition = body.condition ? oneOf(body.condition, CONDITIONS, 'condition') : '';
    for (const id of ids) {
      const asset = assetOf(cmd, id);
      const from = holderOf(asset) || refuse(`${text(asset.name)} is in nobody's name.`, 409);
      if (assetStage(asset) === 'Issued') refuse(`${text(asset.name)} is handed out for a trip. Use Return on Requests & Check-out.`, 409);
      if (to && holds(asset, people.find(row => row.name === to)!)) refuse(`${to} already holds ${text(asset.name)}.`, 409);
      if (condition === CONDITIONS[3] && asset.condition !== CONDITIONS[3]) openDamage(cmd, { asset, kind: DAMAGE_KINDS[0], what: reason, person: from });
      // The status stays: an asset under repair or in quarantine does not go back to use because somebody gave it back.
      changeAsset(cmd, asset, { ...heldBy(cmd, to), ...(condition ? { condition } : {}) }, to ? 'Handed over' : 'Taken back', `From ${from}${to ? ` to ${to}` : ''}. ${reason}`);
    }
    if (to) alertUsers(cmd, [to], 'Assets are now in your name', `${ids.length} asset(s). Open "My Assets and Faults" and confirm them.`);
    return done('custody', `${ids.length} asset(s) ${to ? `handed over to ${to}` : 'taken back'}`, [], { count: ids.length });
  }
  return unknown();
};

export const ASSET_HANDLERS: Record<string, Handler> = { custody, register, requests, 'work-orders': workOrders, maintenance, inspections, warranties, 'stock-count': stockCount, disposal, approvals, reports, settings, notes };
