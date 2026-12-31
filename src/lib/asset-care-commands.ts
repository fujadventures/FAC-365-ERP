import { queryAll, queryById } from '@/lib/db';
import { gear } from '@/lib/asset-gear-commands';
import { damageClosed, damageCost, dayOf, driverId, insuranceOn, isVehicle, CLAIM_WAITING, LICENCE, licenceState, LOG_TYPES, partLabel, PART_UNITS, tripAt, WHO_PAYS } from '@/lib/asset-care-rules';
import { damages, LOG_READING, movePart, openDamage, openTripOf, partOf, qtyField, saveReading, undoReading, vehicleLog } from '@/lib/asset-care';
import { aed, assetOf, done, idOf, log, momentField, mustManage, newId, oneOf, reasonOf, row, staffName, tagOf, unknown, yes, type Handler } from '@/lib/asset-command-kit';
import { ASSET_HANDLERS, openJob } from '@/lib/asset-commands';
import { assetStage, CATEGORIES, clashOf, DAMAGE_KINDS, holderOf, inspectionWaiting, issueBlocks, jobOpen, jobStage, list, meterNow, num, text, type Row } from '@/lib/asset-rules';
import { alertUsers, assetRecords, coverRows, findAsset, jobRows, nextAssetRef, saveAssetFiles, saveAssetRecord, type AssetCommand } from '@/lib/asset-server';
import { amountField, refuseOwnDecision, tableRows } from '@/lib/marketing-server';
import { dutyState } from '@/lib/training-links';
import { clean, dateField, refuse } from '@/lib/project-records';

/* The vehicle log, the spare parts and the damage records: who may change what, and when it is refused. */

const RECORDS = ['asset_records'];
const personOf = (cmd: AssetCommand, value: unknown): Row => queryById(cmd.db, 'employees', clean(value, 140)) || refuse('Choose a person from the list.');
const pastDay = (cmd: AssetCommand, value: unknown, label: string) => { const day = dateField(value, label, true); return day > cmd.today ? refuse(`The ${label} is in the future.`) : day; };

/* ── Vehicle log ───────────────────────────────────────────────────────── */

const vehicles: Handler = cmd => {
  const { body, db } = cmd;
  const entries = vehicleLog(db);
  const write = (id: string, patch: Row) => saveAssetRecord(db, 'vehicle-log', id, patch, cmd.now);
  const vehicleOf = () => { const asset = assetOf(cmd); return isVehicle(asset) ? asset : refuse('Only a vehicle has a vehicle log.'); };
  const saveLicence = (person: Row, until: string) => saveAssetRecord(db, 'driver', driverId(person.id), { empId: person.id, name: person.name, until, by: cmd.actorName, at: cmd.now }, cmd.now);
  const finish = (id: string, asset: Row, words: string, more: Row = {}) => { log(cmd, 'vehicle_log', id, asset.assetTag, words, text(asset.name)); return done(id, `${text(asset.name)} · ${words}`, [...RECORDS, 'work_orders'], more); };

  if (cmd.action === 'licence') {
    const person = personOf(cmd, body.driver);
    const until = dateField(body.until, 'end date of the licence', true);
    saveLicence(person, until);
    log(cmd, 'driver', driverId(person.id), null, 'Driving licence', `${text(person.name)} until ${until}`);
    return done(driverId(person.id), `${text(person.name)} · licence until ${until}`, RECORDS);
  }
  if (cmd.action === 'trip-out') {
    const asset = vehicleOf();
    const out = openTripOf(db, asset.id);
    if (out) refuse(`${text(asset.name)} is already out with ${text(out.driver)}.`, 409);
    const person = personOf(cmd, body.driver);
    const busy = entries.find(entry => entry.type === LOG_TYPES[0] && entry.status === 'Out' && entry.driverId === person.id);
    if (busy) refuse(`${text(person.name)} is still out with ${text(busy.assetName)}. End that trip first.`, 409);
    if (clean(body.licenceUntil, 10)) saveLicence(person, dateField(body.licenceUntil, 'end date of the licence', true));
    const licence = licenceState(assetRecords(db, 'driver').find(row => row.id === driverId(person.id)), cmd.today);
    if (licence === LICENCE[3]) refuse(`Write the end date of the driving licence of ${text(person.name)} first.`, 409);
    if (licence === LICENCE[2]) refuse(`The driving licence of ${text(person.name)} has ended.`, 409);
    const course = dutyState(db, person.id, 'Driving', cmd.today);
    if (course.state === 'expired') refuse(`The ${course.course} certificate of ${text(person.name)} ended on ${course.until}. Renew it in Training first.`, 409);
    const handed = assetStage(asset) === 'Issued';
    const late = tableRows(db, 'asset_inspections').some(check => check.assetId === asset.id && inspectionWaiting(check) && text(check.date).slice(0, 10) < cmd.today);
    const why = issueBlocks(handed ? { ...asset, status: 'Active' } : asset, cmd.today, late);
    if (why.length) refuse(`${text(asset.name)} cannot go out. ${why.join(' ')}`, 409);
    const backBy = dateField(body.backBy, 'back-by date', true);
    if (backBy < cmd.today) refuse('The back-by date has passed.');
    const booked = handed ? undefined : clashOf(tableRows(db, 'asset_requests'), text(asset.id), cmd.today, backBy, cmd.today);
    if (booked) refuse(`${text(asset.name)} is booked for ${text(booked.tripName) || text(booked.empName)}. Hand it over on Requests & Check-out first.`, 409);
    const outAt = momentField(cmd, body.date, body.time, 'leaving');
    if (entries.some(entry => entry.type === LOG_TYPES[0] && entry.status === 'Back' && entry.assetId === asset.id && text(entry.inAt) > outAt)) refuse('An earlier trip of this vehicle ended after that time.', 409);
    const before = meterNow(asset);
    const startKm = saveReading(cmd, asset, body.startKm, '', LOG_READING);
    const id = newId('trip');
    write(id, { type: LOG_TYPES[0], assetId: asset.id, assetName: asset.name, driverId: person.id, driver: person.name, purpose: clean(body.purpose, 300) || refuse('Say where to and why.'), outAt, backBy, startKm, before, status: 'Out', by: cmd.actorName });
    return finish(id, asset, `trip started by ${text(person.name)}`);
  }
  if (cmd.action === 'fuel') {
    const asset = vehicleOf();
    const day = pastDay(cmd, body.date, 'date');
    const litres = amountField(body.litres, 'litres', { max: 1000 }) || refuse('Enter the litres.');
    const cost = amountField(body.cost, 'cost', { max: 1e5 }) || refuse('Enter the cost.');
    const before = meterNow(asset);
    const km = text(body.km) ? amountField(body.km, 'km', { max: 1e8 }) : 0;
    // A receipt typed in later may show less than the vehicle has now.
    if (km && (day === cmd.today || km > before)) saveReading(cmd, asset, km, '', LOG_READING);
    const person = clean(body.driver, 140) ? personOf(cmd, body.driver) : null;
    const trip = tripAt(entries, asset.id, day);
    const id = newId('fuel');
    write(id, { type: LOG_TYPES[1], assetId: asset.id, assetName: asset.name, day, litres, cost, km, before, driverId: person?.id || trip?.driverId || '', driver: person?.name || trip?.driver || '', note: clean(body.note, 300), status: 'Saved', by: cmd.actorName });
    saveAssetFiles(cmd, body.files, id);
    return finish(id, asset, `fuel ${litres} litres, ${aed(cost)}`);
  }
  if (cmd.action === 'fine') {
    const asset = findAsset(db, body.assetId) || refuse('Asset not found.', 404);
    if (!isVehicle(asset)) refuse('Only a vehicle has a vehicle log.');
    const day = pastDay(cmd, body.date, 'date');
    const moment = clean(body.time, 5) ? momentField(cmd, day, body.time, 'fine') : '';
    const fineNo = clean(body.fineNo, 60) || refuse('Enter the fine number.');
    if (entries.some(entry => entry.type === LOG_TYPES[2] && entry.status !== 'Cancelled' && text(entry.fineNo).toLowerCase() === fineNo.toLowerCase())) refuse(`Fine ${fineNo} is already in the log.`, 409);
    const person = clean(body.driver, 140) ? personOf(cmd, body.driver) : null;
    const trip = person ? undefined : tripAt(entries, asset.id, day, moment);
    const driver = text(person?.name) || text(trip?.driver);
    const amount = amountField(body.amount, 'amount', { max: 1e6 }) || refuse('Enter the amount.');
    const id = newId('fine');
    write(id, { type: LOG_TYPES[2], assetId: asset.id, assetName: asset.name, day, at: moment, fineNo, amount, note: clean(body.note, 300) || refuse('Say what the fine is for.'), driverId: person?.id || trip?.driverId || '', driver, tripId: trip?.id || '', status: 'To pay', by: cmd.actorName });
    saveAssetFiles(cmd, body.files, id);
    if (driver) alertUsers(cmd, [driver], 'A traffic fine has your name', `${fineNo} · ${text(asset.name)} · ${day} · ${aed(amount)}. Tell the Assets team if you did not drive.`);
    return finish(id, asset, `fine ${fineNo}, ${aed(amount)}`, { driver });
  }
  const id = idOf(cmd);
  const entry = entries.find(item => item.id === id) || refuse('This line is not in the log.', 404);
  if (entry.status === 'Cancelled') refuse('This line is cancelled.', 409);
  // The asset may have left the register since.
  const asset = findAsset(db, entry.assetId) || refuse('Asset not found.', 404);
  if (cmd.action === 'trip-in') {
    if (entry.type !== LOG_TYPES[0] || entry.status !== 'Out') refuse('This trip has already ended.', 409);
    const inAt = momentField(cmd, body.date, body.time, 'return');
    if (inAt < text(entry.outAt)) refuse('It cannot come back before it left.');
    const damaged = yes(body.damaged);
    const note = clean(body.note, 1000);
    if (damaged && !note) refuse('Say what is damaged.');
    if (damaged && !list(body.photos).length) refuse('Add a photo of the damage.');
    const endKm = saveReading(cmd, asset, body.endKm, '', LOG_READING);
    write(id, { status: 'Back', inAt, endKm, note });
    saveAssetFiles(cmd, body.photos, id);
    if (damaged) {
      const job = openJob(cmd, { asset, title: `Damaged on a trip: ${note.split('\n')[0]}`, description: note, priority: 'High', out: true, source: 'trip' });
      openDamage(cmd, { asset, job, kind: DAMAGE_KINDS[0], what: note, person: text(entry.driver), on: dayOf(inAt), extra: { tripId: id }, files: body.photos });
    }
    return finish(id, asset, `trip ended, ${(endKm - num(entry.startKm)).toLocaleString('en-US')} km`, { km: endKm - num(entry.startKm) });
  }
  if (cmd.action === 'fine-paid') {
    if (entry.type !== LOG_TYPES[2] || entry.status !== 'To pay') refuse('This fine is already paid.', 409);
    const paidOn = pastDay(cmd, body.date || cmd.today, 'date');
    write(id, { status: 'Paid', paidOn, paidNote: clean(body.note, 300) });
    return finish(id, asset, `fine ${text(entry.fineNo)} paid`);
  }
  if (cmd.action === 'cancel') {
    const reason = reasonOf(cmd);
    write(id, { status: 'Cancelled', cancelled: reason, cancelledBy: cmd.actorName, cancelledAt: cmd.now });
    undoReading(cmd, asset, entry);
    return finish(id, asset, `${text(entry.type).toLowerCase()} cancelled: ${reason}`);
  }
  return unknown();
};

/* ── Spare parts ───────────────────────────────────────────────────────── */

const parts: Handler = cmd => {
  const { body, db } = cmd;
  const end = (part: Row, action: string, words = '') => { log(cmd, 'spare_part', text(part.id), part.ref, action, `${text(part.name)}${words ? ` · ${words}` : ''}`); return done(text(part.id), `${text(part.ref)} · ${text(part.name)} · ${action.toLowerCase()}`, RECORDS, { ref: part.ref }); };
  if (cmd.action === 'save') {
    const all = assetRecords(db, 'part');
    const before = body.id ? partOf(cmd, body.id) : null;
    const values: Row = { name: clean(body.name, 160) || refuse('Enter the name of the part.'), partNo: clean(body.partNo, 80), group: body.group ? oneOf(body.group, CATEGORIES, 'category') : '', unit: oneOf(body.unit, PART_UNITS, 'unit'), minimum: amountField(body.minimum, 'minimum', { optional: true, max: 1e6 }), place: clean(body.place, 200), supplier: clean(body.supplier, 200) };
    const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();
    if (all.some(part => part.id !== before?.id && same(part.name, values.name) && same(part.partNo, values.partNo))) refuse('This part is already in the list.', 409);
    const id = text(before?.id) || newId('part');
    const ref = text(before?.ref) || nextAssetRef(db, all.map(part => part.ref), 'SP-');
    saveAssetRecord(db, 'part', id, { ...values, ref, ...(before ? { status: 'Kept' } : { qty: 0, cost: 0, status: 'Kept', by: cmd.actorName }) }, cmd.now);
    const part = partOf(cmd, id);
    if (!before && num(body.qty)) {
      const qty = qtyField(body.qty);
      movePart(cmd, part, { type: 'In', qty, price: amountField(body.cost, 'price of one'), note: 'Opening stock' });
    }
    return end(part, before ? 'Edited' : 'Added');
  }
  const part = partOf(cmd, body.id);
  if (part.status === 'Stopped') refuse('This part is no longer kept. Edit it to keep it again.', 409);
  if (cmd.action === 'receive') {
    const qty = qtyField(body.qty);
    movePart(cmd, part, { type: 'In', qty, price: amountField(body.cost, 'price of one'), note: clean(body.note, 300) });
    saveAssetFiles(cmd, body.files, text(part.id));
    // The people who wait for this very part.
    for (const job of jobRows(db).filter(one => jobStage(one) === 'Waiting for parts' && text(one.partsNote) === partLabel(part))) alertUsers(cmd, [job.assignedTo], 'The part you wait for is here', `${text(job.ref) || text(job.woNo)} · ${text(part.name)}`);
    return end(part, 'Received', `${qty} in, ${num(part.qty)} now`);
  }
  if (cmd.action === 'count') {
    const reason = reasonOf(cmd);
    const qty = amountField(body.qty, 'counted quantity', { max: 1e6 });
    if (qty === num(part.qty)) refuse('The count is the same as the stock.', 409);
    const was = num(part.qty);
    movePart(cmd, part, { type: 'Count', qty: Math.round((qty - was) * 100) / 100, note: reason });
    return end(part, 'Counted', `${was} to ${qty}. ${reason}`);
  }
  if (cmd.action === 'stop') {
    if (num(part.qty)) refuse('There is still stock. Use it or correct the count first.', 409);
    saveAssetRecord(db, 'part', text(part.id), { status: 'Stopped' }, cmd.now);
    return end(part, 'No longer kept');
  }
  return unknown();
};

/* ── Damage and accidents ──────────────────────────────────────────────── */

const damage: Handler = cmd => {
  const { body, db } = cmd;
  if (cmd.action === 'save') {
    const all = damages(db);
    const before = body.id ? all.find(item => item.id === body.id) || refuse('Damage record not found.', 404) : null;
    if (before && damageClosed(before)) refuse('This record is closed.', 409);
    const job = clean(body.jobId, 140) ? row(cmd, 'work_orders', clean(body.jobId, 140), 'Work order') : null;
    if (job && all.some(item => item.id !== before?.id && item.jobId === job.id)) refuse('This work order already has a damage record.', 409);
    const asset = before ? findAsset(db, before.assetId) || refuse('Asset not found.', 404) : assetOf(cmd, job?.assetId || body.assetId);
    if (job && job.assetId !== asset.id) refuse('The work order belongs to another asset.');
    const kind = oneOf(body.kind, DAMAGE_KINDS, 'kind');
    const what = clean(body.what, 1000) || refuse('Say what happened.');
    const on = pastDay(cmd, body.on, 'date');
    if (before?.claimNo && before.on !== on) refuse('The date cannot change after the claim was sent.', 409);
    // A holder from the register may be no employee; that name may stay.
    const typed = before && text(body.person) === text(before.person) ? text(before.person) : staffName(cmd, body.person);
    // Nobody chosen: the driver of that day, else the holder.
    const person = typed || (before ? '' : text(tripAt(vehicleLog(db), asset.id, on)?.driver) || holderOf(asset));
    const extra = { place: clean(body.place, 200), policeNo: clean(body.policeNo, 80), otherParty: clean(body.otherParty, 200), cost: amountField(body.cost, 'cost', { optional: true }) };
    if (before) {
      saveAssetRecord(db, 'damage', text(before.id), { kind, what, on, person, ...extra, ...(job ? { jobId: job.id } : {}) }, cmd.now);
      saveAssetFiles(cmd, body.files, text(before.id));
      log(cmd, 'damage', text(before.id), before.ref, 'Edited', text(asset.name));
      return done(text(before.id), `${text(before.ref)} · edited`, RECORDS);
    }
    const made = openDamage(cmd, { asset, job, kind, what, on, person, extra, files: body.files });
    return done(text(made.id), `${text(made.ref)} · ${text(asset.name)}`, RECORDS, { ref: made.ref });
  }
  const item = damages(db).find(one => one.id === idOf(cmd)) || refuse('Damage record not found.', 404);
  const id = text(item.id);
  const save = (patch: Row, action: string, words = '') => { saveAssetRecord(db, 'damage', id, patch, cmd.now); log(cmd, 'damage', id, item.ref, action, words); return done(id, `${text(item.ref)} · ${action.toLowerCase()}`, RECORDS); };
  if (damageClosed(item)) refuse('This record is closed.', 409);
  const asset = findAsset(db, item.assetId) || refuse('Asset not found.', 404);
  if (cmd.action === 'claim') {
    if (item.status === CLAIM_WAITING) refuse('A claim already waits for an answer.', 409);
    if (num(item.paid)) refuse('The insurance already paid.', 409);
    const cover = insuranceOn(coverRows(db), asset, text(item.on)) || refuse(`No insurance covered ${text(asset.name)} on ${text(item.on)}. Add it on Warranties & Contracts first.`, 409);
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const claimNo = clean(body.claimNo, 80) || refuse('Enter the claim number.');
    saveAssetFiles(cmd, body.files, id);
    return save({ status: CLAIM_WAITING, coverId: cover.id, insurer: cover.provider, claimNo, claimed: amount, claimedOn: cmd.today, answer: '' }, 'Claim sent', `${text(cover.provider)} · ${claimNo} · ${aed(amount)}`);
  }
  if (cmd.action === 'claim-result') {
    if (item.status !== CLAIM_WAITING) refuse('No claim waits for an answer.', 409);
    const paid = oneOf(body.result, ['Paid', 'Refused'], 'answer') === 'Paid';
    const amount = paid ? amountField(body.amount, 'amount paid') || refuse('Enter the amount paid.') : 0;
    if (amount > num(item.claimed)) refuse(`The claim was for ${aed(item.claimed)}.`);
    return save({ status: 'Open', answer: paid ? 'Paid' : 'Refused', paid: amount, answeredOn: cmd.today, answerNote: clean(body.note, 500) }, paid ? 'Insurance paid' : 'Claim refused', paid ? aed(amount) : clean(body.note, 300));
  }
  if (cmd.action === 'close') {
    mustManage(cmd, 'close a damage record');
    refuseOwnDecision(cmd, [item.person]);
    if (item.status === CLAIM_WAITING) refuse('The claim still waits for an answer.', 409);
    const job = jobRows(db).find(one => one.id === item.jobId);
    if (job && jobOpen(job)) refuse('Finish the work order first, so the cost is known.', 409);
    const whoPays = oneOf(body.whoPays, WHO_PAYS, 'answer to who pays');
    if (whoPays === WHO_PAYS[1] && !num(item.paid)) refuse('The insurance has not paid this.', 409);
    const cost = damageCost(item, job);
    return save({ status: 'Closed', whoPays, closeNote: clean(body.note, 1000) || refuse('Write why.'), finalCost: cost, closedAt: cmd.now, closedBy: cmd.actorName }, 'Closed', `${whoPays} · ${aed(cost)}`);
  }
  return unknown();
};

/** Every register the command route knows. */
export const ASSET_AREAS: Record<string, Handler> = { ...ASSET_HANDLERS, vehicles, parts, damage, gear };
