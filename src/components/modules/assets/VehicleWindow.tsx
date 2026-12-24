'use client';

import { useMemo, useState } from 'react';
import { isVehicle, LICENCE, licenceState, LOG_TYPES, tripAt, vehicleFacts } from '@/lib/asset-care-rules';
import { assetStage, meterNow, num, text, type Row } from '@/lib/asset-rules';
import { REASON } from '../marketing/useMarketing';
import { Window, type Ask } from '../events/useEvents';
import { dayText, money, plural, stampText, type Values } from '../projects/shared';
import { Find, idAfter, LogTable, RowButtons, Small, Switch, timeField } from './careParts';
import { fileHref, tagOf, type AssetsPage } from './useAssets';

/* Who drove which vehicle, how far, what fuel it took, the fines, and until when each driver may drive. */

const TABS = [{ key: 'vehicles', label: 'Vehicles' }, { key: 'Trip', label: 'Trips' }, { key: 'Fuel', label: 'Fuel' }, { key: 'Fine', label: 'Fines' }, { key: 'drivers', label: 'Drivers' }];
const SHOWN = 30;
const TONE: Record<string, string> = { Out: 'at', 'To pay': 'cr', Paid: 'ok', Cancelled: 'nu', [LICENCE[0]]: 'ok', [LICENCE[1]]: 'at', [LICENCE[2]]: 'cr', [LICENCE[3]]: 'nu' };
const km = (value: unknown) => `${num(value).toLocaleString('en-US')} km`;

export default function VehicleWindow({ page, ask, only, onClose }: { page: AssetsPage; ask: (next: Ask) => void; only?: string; onClose: () => void }) {
  const { data, save, staff, today, live } = page;
  const [tab, setTab] = useState('vehicles');
  const [find, setFind] = useState(only ? tagOf(page.asset(only)) : '');
  const [all, setAll] = useState(false);
  const vehicles = useMemo(() => live.filter(isVehicle), [live]);
  const facts = useMemo(() => new Map(vehicles.map(asset => [text(asset.id), vehicleFacts(data.vehicleLog, asset.id, today)])), [vehicles, data.vehicleLog, today]);
  const words = find.trim().toLowerCase();
  const log = [...data.vehicleLog].sort((a, b) => text(b.outAt || b.day).localeCompare(text(a.outAt || a.day)) || text(b.createdAt).localeCompare(text(a.createdAt)));
  const about = (entry: Row) => { const asset = page.asset(entry.assetId); return `${text(entry.assetName)} ${asset ? `${tagOf(asset)} ${text(asset.serialNo)}` : ''} ${text(entry.driver)} ${text(entry.fineNo)} ${text(entry.purpose)}`; };
  const hit = (value: string) => !words || value.toLowerCase().includes(words);

  const people = data.people.map(row => `${text(row.name)} · ${text(row.id)}`).sort((a, b) => a.localeCompare(b));
  const act = (action: string, body: Values, message: string) => save('vehicles', { action, ...body, ...(body.driver ? { driver: idAfter(body.driver) } : {}) }, message);
  const vehicleFields = { name: 'driver', label: 'Driver', kind: 'select', options: people } as const;

  const start = (asset: Row) => ask({
    title: `Start a trip: ${text(asset.name)}`, submit: 'Start trip', note: 'Leave the date and time empty when it leaves now. The licence date is needed only the first time, or after a renewal.',
    initial: { startKm: meterNow(asset) ? String(meterNow(asset)) : '', backBy: today },
    fields: [{ ...vehicleFields, required: true }, { name: 'licenceUntil', label: 'Driving licence ends', kind: 'date' }, { name: 'purpose', label: 'Where to and why', required: true }, { name: 'startKm', label: 'Km now', kind: 'number', required: true }, { name: 'backBy', label: 'Back by', kind: 'date', required: true }, { name: 'date', label: 'Left on', kind: 'date' }, timeField('time', 'Left at')],
    onSave: v => act('trip-out', { ...v, assetId: text(asset.id) }, 'Trip started'),
  });
  const end = (trip: Row) => ask({
    title: `End the trip: ${text(trip.assetName)}`, submit: 'End trip', note: `${text(trip.driver)} left with ${km(trip.startKm)}. If it is damaged, a work order and a damage record are made for you.`, initial: { damaged: 'No' },
    fields: [{ name: 'endKm', label: 'Km now', kind: 'number', required: true }, { name: 'date', label: 'Came back on (empty: now)', kind: 'date' }, timeField('time', 'Came back at'), { name: 'damaged', label: 'Is it damaged?', kind: 'select', options: ['No', 'Yes'], required: true }, { name: 'note', label: 'Note, or what is damaged', kind: 'textarea' }, { name: 'photos', label: 'Photo (needed if damaged)', kind: 'file' }],
    onSave: async v => { const result = await act('trip-in', { ...v, id: text(trip.id) }, ''); return result.error ? result : { message: `Trip ended, ${km(result.data?.km)}` }; },
  });
  const fuel = (asset: Row) => ask({
    title: `Add fuel: ${text(asset.name)}`, submit: 'Save fuel', note: 'With the km at every fill, the ERP works out the litres per 100 km.', initial: { date: today },
    fields: [{ name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'litres', label: 'Litres', kind: 'number', required: true }, { name: 'cost', label: 'Cost (AED)', kind: 'money', required: true }, { name: 'km', label: 'Km at the pump', kind: 'number' }, { ...vehicleFields, label: 'Driver (empty: the driver of that day)' }, { name: 'note', label: 'Note' }, { name: 'files', label: 'Receipt', kind: 'file' }],
    onSave: v => act('fuel', { ...v, assetId: text(asset.id) }, 'Fuel saved'),
  });
  const fine = (asset: Row) => ask({
    title: `Add a fine: ${text(asset.name)}`, submit: 'Save fine', note: 'The driver is found from the trip at that time. Choose the driver only when no trip was written.', initial: { date: today },
    fields: [{ name: 'fineNo', label: 'Fine number', required: true }, { name: 'date', label: 'Date of the fine', kind: 'date', required: true }, timeField('time', 'Time of the fine'), { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'note', label: 'What for', required: true },
      { name: 'driver', label: 'Driver', render: ({ id, value, onChange, values }) => {
        const trip = tripAt(data.vehicleLog, asset.id, values.date || '', values.date && values.time ? `${values.date}T${values.time}:00+04:00` : '');
        return <><select id={id} value={value} onChange={e => onChange(e.target.value)}><option value="">{trip ? `From the log: ${text(trip.driver)}` : 'Not known'}</option>{people.map(name => <option key={name}>{name}</option>)}</select></>;
      } }, { name: 'files', label: 'Copy of the fine', kind: 'file' }],
    onSave: async v => { const result = await act('fine', { ...v, assetId: text(asset.id) }, ''); return result.error ? result : { message: result.data?.driver ? `Fine saved for ${text(result.data.driver)}` : 'Fine saved without a driver' }; },
  });
  const licence = (driver?: Row) => ask({
    title: 'Driving licence', submit: 'Save', note: 'The team and the driver are told 60, 30 and 7 days before it ends.', initial: driver ? { driver: `${text(driver.name)} · ${text(driver.empId)}`, until: text(driver.until) } : {},
    fields: [{ ...vehicleFields, required: true }, { name: 'until', label: 'Licence ends', kind: 'date', required: true }], onSave: v => act('licence', v, 'Licence saved'),
  });
  const cancel = (entry: Row) => ask({ title: `Cancel this ${text(entry.type).toLowerCase()} line`, submit: 'Cancel the line', note: 'It stays in the log as cancelled. If it gave the vehicle its last km reading, the earlier reading comes back.', fields: REASON, onSave: v => act('cancel', { ...v, id: text(entry.id) }, 'Line cancelled') });
  const pay = (entry: Row) => ask({ title: `Fine ${text(entry.fineNo)} is paid`, submit: 'Save', note: 'This writes down that it was paid. No money moves here.', initial: { date: today }, fields: [{ name: 'date', label: 'Paid on', kind: 'date', required: true }, { name: 'note', label: 'Note' }], onSave: v => act('fine-paid', { ...v, id: text(entry.id) }, 'Marked paid') });

  const name = (entry: Row) => <><b><bdi>{text(entry.assetName)}</bdi></b><Small>{tagOf(page.asset(entry.assetId))}</Small></>;
  const files = (entry: Row) => page.filesOf(entry.id).map((file, i) => <a key={text(file.id)} href={fileHref(file.id)} style={{ display: 'inline-block', padding: '4px 0', marginInlineEnd: 8, fontSize: 12, color: 'var(--ocean)' }}>{`File ${i + 1}`}</a>);
  const state = (entry: Row) => <><span className={`pill ${TONE[text(entry.status)] || 'nu'}`}>{text(entry.status)}</span>{entry.cancelled ? <Small>{text(entry.cancelled)}</Small> : null}</>;
  const open = (entry: Row) => entry.status !== 'Cancelled' && staff;
  const cut = <T,>(rows: T[]) => all ? rows : rows.slice(0, SHOWN);

  const lines = log.filter(entry => entry.type === tab && hit(about(entry)));
  const cars = vehicles.filter(asset => hit(`${text(asset.name)} ${tagOf(asset)} ${text(asset.serialNo)} ${text(facts.get(text(asset.id))?.trip?.driver)}`)).sort((a, b) => Number(!!facts.get(text(b.id))?.trip) - Number(!!facts.get(text(a.id))?.trip));
  const drivers = [...data.drivers].filter(driver => hit(text(driver.name))).sort((a, b) => text(a.until).localeCompare(text(b.until)));
  const total = tab === 'vehicles' ? cars.length : tab === 'drivers' ? drivers.length : lines.length;
  const sums = [...facts.values()];
  const add = (key: 'km' | 'fuelCost' | 'unpaid' | 'owed') => sums.reduce((n, one) => n + one[key], 0);

  return (
    <Window wide title="Vehicle log" onClose={onClose} footer={staff && tab === 'drivers' ? <button type="button" className="btn btn-primary" onClick={() => licence()}>Add a driver</button> : undefined}>
      <p className="fnote">{plural(vehicles.length, 'vehicle')}, {sums.filter(one => one.trip).length} out now. This month: {km(add('km'))}, fuel {money(add('fuelCost'))}. {add('unpaid') ? `${plural(add('unpaid'), 'fine')} to pay, ${money(add('owed'))}.` : 'No fine to pay.'}</p>
      <Switch label="What to show" options={TABS} value={tab} onChange={key => { setTab(key); setAll(false); if ((key === 'drivers') !== (tab === 'drivers')) setFind(''); }} />
      <Find id="vehicle-find" label={tab === 'drivers' ? 'Find a driver' : 'Find a vehicle, a driver or a fine'} value={find} onChange={setFind} />
      {tab === 'vehicles' ? <LogTable head={['Vehicle', 'Now', 'Km', 'This month', '']} empty="No vehicle has this name." rows={cut(cars).map(asset => {
        const fact = facts.get(text(asset.id))!;
        const stage = assetStage(asset);
        return { key: text(asset.id), cells: [
          <><b><bdi>{text(asset.name)}</bdi></b><Small>{tagOf(asset)}</Small></>,
          fact.trip ? <><span className={`pill ${text(fact.trip.backBy) < today ? 'cr' : 'at'}`}>{text(fact.trip.backBy) < today ? 'Late' : 'Out'}</span><Small>{text(fact.trip.driver)} · back by {dayText(fact.trip.backBy)}</Small></> : <span className={`pill ${/In s/.test(stage) ? 'ok' : 'at'}`}>{/In s/.test(stage) ? 'Here' : stage}</span>,
          meterNow(asset) ? km(meterNow(asset)) : 'No reading',
          <>{km(fact.km)}{fact.per100 ? ` · ${fact.per100} L per 100 km` : ''}<Small>{[fact.fuelCost && `Fuel ${money(fact.fuelCost)}`, fact.unlogged && `${km(fact.unlogged)} driven without a trip`, fact.unpaid && `${plural(fact.unpaid, 'fine')} to pay`].filter(Boolean).join(' · ')}</Small></>,
          <RowButtons key="b" items={staff ? [fact.trip ? { label: 'End trip', run: () => end(fact.trip!) } : { label: 'Start trip', run: () => start(asset) }, { label: 'Add fuel', run: () => fuel(asset) }, { label: 'Add fine', run: () => fine(asset) }] : []} />,
        ] };
      })} /> : null}
      {tab === 'Trip' ? <LogTable head={['Vehicle', 'Driver', 'Trip', 'Km', 'Status', '']} empty={words ? 'No trip matches.' : 'No trip yet. Start one on the Vehicles tab.'} rows={cut(lines).map(trip => ({ key: text(trip.id), cells: [
        name(trip), text(trip.driver), <>{text(trip.purpose)}<Small>{stampText(trip.outAt)}{trip.inAt ? ` to ${stampText(trip.inAt)}` : ` · back by ${dayText(trip.backBy)}`}</Small>{trip.note ? <Small>{text(trip.note)}</Small> : null}{files(trip)}</>, trip.endKm ? <>{km(num(trip.endKm) - num(trip.startKm))}<Small>{num(trip.startKm).toLocaleString('en-US')} to {num(trip.endKm).toLocaleString('en-US')}</Small></> : `From ${km(trip.startKm)}`, state(trip),
        <RowButtons key="b" items={[open(trip) && trip.status === 'Out' && { label: 'End trip', run: () => end(trip) }, open(trip) && { label: 'Cancel', run: () => cancel(trip) }]} />,
      ] }))} /> : null}
      {tab === 'Fuel' ? <LogTable head={['Vehicle', 'Date', 'Fuel', 'Driver', '']} empty={words ? 'No fuel line matches.' : 'No fuel yet. Add it on the Vehicles tab.'} rows={cut(lines).map(entry => ({ key: text(entry.id), cells: [
        name(entry), dayText(entry.day), <>{num(entry.litres)} litres · {money(num(entry.cost))}<Small>{entry.km ? `at ${km(entry.km)}` : 'No km written'}{entry.note ? ` · ${text(entry.note)}` : ''}</Small>{entry.status === 'Cancelled' ? state(entry) : files(entry)}</>, text(entry.driver) || 'Not known', <RowButtons key="b" items={[open(entry) && { label: 'Cancel', run: () => cancel(entry) }]} />,
      ] }))} /> : null}
      {tab === 'Fine' ? <LogTable head={['Vehicle', 'Fine', 'Amount', 'Driver', 'Status', '']} empty={words ? 'No fine matches.' : 'No fine is written down.'} rows={cut(lines).map(entry => ({ key: text(entry.id), cells: [
        name(entry), <>{text(entry.fineNo)}<Small>{entry.at ? stampText(entry.at) : dayText(entry.day)} · {text(entry.note)}</Small>{files(entry)}</>, money(num(entry.amount)), text(entry.driver) || 'Not known', <>{state(entry)}{entry.paidOn ? <Small>{dayText(entry.paidOn)}</Small> : null}</>, <RowButtons key="b" items={[open(entry) && entry.status === 'To pay' && { label: 'Mark paid', run: () => pay(entry) }, open(entry) && { label: 'Cancel', run: () => cancel(entry) }]} />,
      ] }))} /> : null}
      {tab === 'drivers' ? <LogTable head={['Driver', 'Licence ends', 'State', 'Driving course', '']} empty={words ? 'No driver has this name.' : 'No driver yet. A driver is added with the first trip, or with the button below.'} rows={cut(drivers).map(driver => { const now = licenceState(driver, today); return { key: text(driver.id), cells: [<b key="n">{text(driver.name)}</b>, dayText(driver.until), <span key="s" className={`pill ${TONE[now]}`}>{now}</span>, driver.courseState === 'none' || !driver.courseState ? 'No course in Training' : <>{text(driver.course)}<Small>{driver.courseState === 'expired' ? 'ended ' : driver.courseUntil ? 'until ' : 'no end date'}{driver.courseUntil ? dayText(driver.courseUntil) : ''}</Small></>, <RowButtons key="b" items={[staff && { label: 'New date', run: () => licence(driver) }]} />] }; })} /> : null}
      {!all && total > SHOWN ? <button type="button" className="btn btn-secondary btn-xs" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show {total - SHOWN} more</button> : null}
    </Window>
  );
}
/** What the drawer of a vehicle says about its log. */
export function vehicleLines(page: AssetsPage, asset: Row): [string, string][] {
  if (!isVehicle(asset)) return [];
  const fact = vehicleFacts(page.data.vehicleLog, asset.id, page.today);
  return [['Vehicle log', [fact.trip ? `Out with ${text(fact.trip.driver)}, back by ${dayText(fact.trip.backBy)}` : 'Not out', `${km(fact.km)} this month`, fact.per100 && `${fact.per100} litres per 100 km`, fact.unpaid && `${plural(fact.unpaid, 'fine')} to pay`].filter(Boolean).join(' · ')]];
}
