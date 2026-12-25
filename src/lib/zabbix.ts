/* A read-only Zabbix client (5.4 and later, where API tokens exist), and what the ERP works out from its problems. */

export class ZabbixError extends Error {}
export interface Watch { hostId: string; host: string; triggerId: string; trigger: string }
export interface ZOutage { eventId: string; triggerId: string; from: number; /** 0 while the problem is still open. */ to: number }
type Rec = Record<string, unknown>;
const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const DAY = 86400;

/** The address of the API, whichever Zabbix page was pasted. */
export function zabbixUrl(value: string): string {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `http://${value.trim()}`); } catch { throw new ZabbixError('Enter the Zabbix address, for example http://server/zabbix.'); }
  if (/^(?!https?:)[a-z][\w+.-]*:\/\//i.test(value.trim()) || url.username || url.password) throw new ZabbixError('Enter the Zabbix address, for example http://server/zabbix.');
  return `${url.origin}${url.pathname.replace(/\/[^/]*\.php$/i, '').replace(/\/+$/, '')}/api_jsonrpc.php`;
}

export class Zabbix {
  private version = '';
  constructor(private url: string, private token: string) {}

  private async send(method: string, params: unknown, signed: boolean): Promise<unknown> {
    const byHeader = signed && this.atLeast(6, 4);
    let response: Response;
    let body: Rec;
    try {
      response = await fetch(this.url, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json-rpc', ...(byHeader ? { Authorization: `Bearer ${this.token}` } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1, ...(signed && !byHeader ? { auth: this.token } : {}) }),
      });
    } catch (cause) {
      const code = text((cause as { cause?: { code?: string } }).cause?.code);
      if (/CERT|SIGNED|TLS|SSL/i.test(code)) throw new ZabbixError('The certificate of Zabbix is not trusted by the ERP computer.');
      throw new ZabbixError('Zabbix did not answer. Check the address and the network.');
    }
    try { body = await response.json() as Rec; } catch { throw new ZabbixError('This address is not Zabbix. Copy it from the browser when Zabbix is open.'); }
    const error = body?.error as Rec | undefined;
    if (error) {
      const why = `${text(error.message)} ${text(error.data)}`;
      throw new ZabbixError(/authori[sz]|token|re-?login|session/i.test(why) ? 'Zabbix refused the token. Check that it is correct, enabled and not expired.' : `Zabbix said: ${why.trim().slice(0, 200)}`);
    }
    if (!response.ok || body?.result === undefined) throw new ZabbixError('This address is not Zabbix. Copy it from the browser when Zabbix is open.');
    return body.result;
  }
  private atLeast(major: number, minor: number) { const [a, b] = this.version.split('.').map(Number); return a > major || (a === major && b >= minor); }

  /** The version, asked once; no token is sent before Zabbix has answered. */
  async open(): Promise<string> {
    if (this.version) return this.version;
    const version = text(await this.send('apiinfo.version', [], false));
    if (!/^\d+\.\d+/.test(version)) throw new ZabbixError('This address is not Zabbix. Copy it from the browser when Zabbix is open.');
    this.version = version;
    if (!this.atLeast(5, 4)) throw new ZabbixError(`Zabbix ${version} is too old for a token. Version 5.4 or later is needed.`);
    return version;
  }
  private async ask(method: string, params: Rec): Promise<Rec[]> {
    await this.open();
    const result = await this.send(method, params, true);
    return Array.isArray(result) ? result as Rec[] : [];
  }

  async hosts() {
    return (await this.ask('host.get', { output: ['hostid', 'name'], filter: { status: 0 }, sortfield: 'name' })).map(row => ({ id: text(row.hostid), name: text(row.name) }));
  }
  async triggers(hostId: string) {
    const rows = await this.ask('trigger.get', { hostids: [hostId], output: ['triggerid', 'description', 'priority'], filter: { status: 0 }, expandDescription: true });
    return rows.map(row => ({ id: text(row.triggerid), name: text(row.description), down: DOWN.test(text(row.description)) })).sort((a, b) => Number(b.down) - Number(a.down) || a.name.localeCompare(b.name));
  }

  /** Every problem of these triggers that touches the time between the two clocks. */
  async outages(triggerIds: string[], from: number, to: number): Promise<ZOutage[]> {
    if (!triggerIds.length) return [];
    const wanted = { objectids: triggerIds, source: 0, object: 0 };
    const fields = ['eventid', 'objectid', 'clock', 'r_eventid'];
    // Long problems began before the period: a month back by their events, older ones only while they are open.
    const [events, open] = [await this.ask('event.get', { ...wanted, output: fields, value: 1, time_from: from - 31 * DAY, time_till: to }), await this.ask('problem.get', { ...wanted, output: fields })];
    const all = new Map([...events, ...open].map(row => [text(row.eventid), row]));
    const closing = [...all.values()].map(row => text(row.r_eventid)).filter(id => id && id !== '0');
    const ends = new Map((closing.length ? await this.ask('event.get', { eventids: closing, output: ['eventid', 'clock'] }) : []).map(row => [text(row.eventid), Number(row.clock)]));
    return [...all.values()].map(row => {
      const closed = text(row.r_eventid);
      const end = closed && closed !== '0' ? ends.get(closed) : 0;
      // The end of an old problem can be gone from Zabbix. It is not open, so it must not be read as open.
      if (end === undefined) throw new ZabbixError('Zabbix no longer keeps the end of a problem, so the outages are not complete.');
      return { eventId: text(row.eventid), triggerId: text(row.objectid), from: Number(row.clock), to: end };
    }).filter(item => item.from < to && (!item.to || item.to > from)).sort((a, b) => a.from - b.from);
  }

  /** The hours (as clocks) in which each trigger really had measurements. */
  async measured(triggerIds: string[], from: number, to: number): Promise<Map<string, Set<number>>> {
    const out = new Map(triggerIds.map(id => [id, new Set<number>()]));
    const rows = await this.ask('trigger.get', { triggerids: triggerIds, output: ['triggerid'], selectItems: ['itemid', 'value_type'] });
    const owner = new Map<string, string[]>();
    for (const row of rows) for (const item of (Array.isArray(row.items) ? row.items : []) as Rec[]) if (['0', '3'].includes(text(item.value_type))) owner.set(text(item.itemid), [...owner.get(text(item.itemid)) || [], text(row.triggerid)]);
    if (!owner.size) return out;
    for (const row of await this.ask('trend.get', { itemids: [...owner.keys()], output: ['itemid', 'clock'], time_from: from, time_till: to - 1 }))
      for (const id of owner.get(text(row.itemid)) || []) out.get(id)?.add(Math.floor(Number(row.clock) / 3600) * 3600);
    return out;
  }
}
/** Triggers that say a device or service does not answer. */
const DOWN = /unavailable|unreachable|not (?:available|reachable|responding)|no answer|\bdown\b|\bping\b|icmp|web scenario|failed step/i;

export interface SystemMonth { watch: Watch; watched: number; hours: number; stopped: number }
/** Hours of a period that were watched: measured, or known to be stopped. */
export function coverage(watches: Watch[], outages: ZOutage[], measured: Map<string, Set<number>>, from: number, to: number): SystemMonth[] {
  return watches.map(watch => {
    const own = outages.filter(item => item.triggerId === watch.triggerId).map(item => [Math.max(from, item.from), Math.min(to, item.to || to)]);
    let watched = 0;
    for (let hour = from; hour < to; hour += 3600) if (measured.get(watch.triggerId)?.has(hour) || own.some(([a, b]) => a < hour + 3600 && b > hour)) watched++;
    return { watch, watched, hours: Math.round((to - from) / 3600), stopped: own.reduce((sum, [a, b]) => sum + b - a, 0) / 3600 };
  });
}
