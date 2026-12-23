import { coversAsset, coverType, COVER_TYPES, daysFrom, ENDING_DAYS, groupOf, jobCost, jobDone, num, text, type Row } from '@/lib/asset-rules';

/*
 * The vehicle log, the spare parts and the damage records, without the
 * database: the pages, the server and the tests read the same rules.
 */

/* ── Vehicles ──────────────────────────────────────────────────────────── */

export const isVehicle = (asset: Row) => groupOf(asset) === 'Vehicles';
export const LOG_TYPES = ['Trip', 'Fuel', 'Fine'];
export const driverId = (empId: unknown) => `driver:${text(empId)}`;
const kept = (entry: Row) => entry.status !== 'Cancelled';
/** The UAE day of a moment. */
export const dayOf = (moment: unknown) => { const at = Date.parse(text(moment)); return Number.isNaN(at) ? '' : new Date(at + 4 * 3_600_000).toISOString().slice(0, 10); };
export const tripOpen = (log: Row[], assetId: unknown) => log.find(entry => entry.type === LOG_TYPES[0] && entry.status === 'Out' && entry.assetId === assetId);

export const LICENCE = ['Valid', 'Ending soon', 'Ended', 'Not written'];
export const licenceState = (driver: Row | undefined, today: string) => {
  const until = text(driver?.until);
  return !until ? LICENCE[3] : until < today ? LICENCE[2] : daysFrom(today, until) <= ENDING_DAYS ? LICENCE[1] : LICENCE[0];
};

/** Who drove at that moment. Without a time, only when one person drove that day. */
export function tripAt(log: Row[], assetId: unknown, day: string, moment = ''): Row | undefined {
  const trips = log.filter(entry => entry.type === LOG_TYPES[0] && kept(entry) && entry.assetId === assetId);
  if (moment) { const at = Date.parse(moment); return trips.find(trip => Date.parse(text(trip.outAt)) <= at && (!trip.inAt || at <= Date.parse(text(trip.inAt)))); }
  const that = trips.filter(trip => dayOf(trip.outAt) <= day && (!trip.inAt || day <= dayOf(trip.inAt)));
  return new Set(that.map(trip => trip.driverId)).size === 1 ? that[0] : undefined;
}

export interface VehicleFacts { trip?: Row; km: number; litres: number; fuelCost: number; per100: number | null; unpaid: number; owed: number; unlogged: number }
/** What the log says about one vehicle: this month, and the fuel use between the first and the last fill. */
export function vehicleFacts(log: Row[], assetId: unknown, today: string): VehicleFacts {
  const month = today.slice(0, 7);
  const own = log.filter(entry => entry.assetId === assetId && kept(entry));
  const trips = own.filter(entry => entry.type === LOG_TYPES[0]).sort((a, b) => text(a.outAt).localeCompare(text(b.outAt)));
  const back = trips.filter(trip => dayOf(trip.inAt).startsWith(month));
  const fuel = own.filter(entry => entry.type === LOG_TYPES[1]);
  const now = fuel.filter(entry => text(entry.day).startsWith(month));
  const fills = fuel.filter(entry => num(entry.km)).sort((a, b) => num(a.km) - num(b.km));
  const distance = fills.length > 1 ? num(fills[fills.length - 1].km) - num(fills[0].km) : 0;
  const fines = own.filter(entry => entry.type === LOG_TYPES[2] && entry.status === 'To pay');
  const sum = (rows: Row[], key: string) => rows.reduce((total, entry) => total + num(entry[key]), 0);
  return {
    trip: tripOpen(own, assetId), km: back.reduce((total, trip) => total + num(trip.endKm) - num(trip.startKm), 0), litres: sum(now, 'litres'), fuelCost: sum(now, 'cost'),
    per100: distance > 0 ? Math.round(sum(fills.slice(1), 'litres') / distance * 1000) / 10 : null, unpaid: fines.length, owed: sum(fines, 'amount'),
    // Km between the end of one trip and the start of the next: somebody drove without writing it down.
    unlogged: trips.slice(1).reduce((total, trip, i) => total + (dayOf(trip.outAt).startsWith(month) && trips[i].endKm ? Math.max(0, num(trip.startKm) - num(trips[i].endKm)) : 0), 0),
  };
}

/* ── Spare parts ───────────────────────────────────────────────────────── */

export const PART_UNITS = ['Piece', 'Set', 'Litre', 'Metre', 'Box'];
export const partState = (part: Row) => part.status === 'Stopped' ? 'Stopped' : num(part.qty) <= 0 ? 'None left' : num(part.minimum) && num(part.qty) <= num(part.minimum) ? 'Order now' : 'In stock';
export const partToBuy = (part: Row) => part.status !== 'Stopped' && num(part.minimum) > 0 && num(part.qty) <= num(part.minimum);
export const partLabel = (part: Row) => [text(part.name), text(part.partNo), text(part.ref)].filter(Boolean).join(' · ');
/** The average price after more came in. */
export const averageCost = (qty: number, cost: number, more: number, price: number) => qty + more > 0 ? Math.round((Math.max(0, qty) * cost + more * price) / (Math.max(0, qty) + more) * 100) / 100 : cost;

/* ── Damage and accidents ──────────────────────────────────────────────── */

export const WHO_PAYS = ['The centre', 'Insurance', 'The other party', 'The person who had it', 'Nobody: normal wear'];
export const CLAIM_WAITING = 'Claim sent';
export const damageClosed = (damage: Row) => damage.status === 'Closed';
/** The insurance that covered an asset on the day it happened, also when it has ended since. */
export const insuranceOn = (covers: Row[], asset: Row, day: string) => covers.find(cover => coverType(cover) === COVER_TYPES[3] && coversAsset(cover, asset)
  && text(cover.startDate).slice(0, 10) <= day && day <= (text(cover.endedAt) || text(cover.endDate)).slice(0, 10));
/** The cost of the finished job when there is one, else what was typed. */
export const damageCost = (damage: Row, job?: Row) => job && jobDone(job) ? jobCost(job) : num(damage.cost) || num(job?.estimatedCost);
