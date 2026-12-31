'use client';

import { useMemo } from 'react';
import { Card } from '@/components/proto-v2/desk';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import {
  assetStage, checkDue, coverStage, retireDate, coverType, daysFrom, groupOf, holderOf, inspectionWaiting, isGone, isLost, isSafety, issueBlocks, itemsOf, jobCost, jobDone, jobLate, jobOpen, lineStage, num, plusDays, quarantineReason, requestOpen, requestStage, siteOf, text, type Row,
} from '@/lib/asset-rules';
import { goto, money, plural, short, sum } from '../../projects/shared';
import { percent } from '../../marketing/useMarketing';
import { tagOf } from '../useAssets';
import { DeskPage, goDesk, Grid, MiniTable, Pill, requestWhat, Section, siteName, useDesk, type MiniRow, type Report } from './shared';

/* Assets · Dashboard: what needs action today, and what is at risk this week. */

interface Work { key: string; item: string; gear: string; owner: string; due: string; status: string; tone: Tone; date: string; run: () => void }
interface Happening { key: string; date: string; item: string; where: string; status: string; tone: Tone; run: () => void }
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => `${DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8, 10))} ${new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
const dueWords = (date: string, today: string) => { const d = daysFrom(today, date); return d === 0 ? 'Today' : d === -1 ? 'Yesterday' : d < 0 ? `${-d} days ago` : d === 1 ? 'Tomorrow' : `In ${d} days`; };

export default function DashboardDesk({ tab }: { tab: string }) {
  const desk = useDesk('dashboard');
  const { assets: page, openAsset, actions } = desk;
  const { data, today, live, usable } = page;

  const facts = useMemo(() => {
    const blocked = (a: Row) => issueBlocks(a, today).length > 0 && assetStage(a) !== 'Issued';
    const safety = usable.filter(isSafety);
    const boats = usable.filter(a => groupOf(a) === 'Boats');
    const down = (a: Row) => ['Under repair', 'Quarantined'].includes(assetStage(a));
    const risk = live.filter(a => down(a) || isLost(a));
    const open = data.jobs.filter(jobOpen);

    // What waits for this person today.
    const work: Work[] = [];
    for (const row of data.approvals.filter(r => page.decides(r))) {
      const days = Math.max(0, daysFrom(row.createdAt, today));
      work.push({ key: `apv:${text(row.id)}`, item: `${text(row.type)} waits for your decision`, gear: text(row.assetName) || text(row.title), owner: 'You', due: 'Today', status: days ? `Waiting ${plural(days, 'day')}` : 'New today', tone: days > 2 ? 'cr' : 'at', date: today, run: () => goto('/assets/approvals') });
    }
    if (page.staff) {
      for (const a of usable.filter(a => isSafety(a) && assetStage(a) === 'Quarantined')) work.push({ key: `q:${text(a.id)}`, item: text(a.quarantineReason) || quarantineReason(a, today) || 'Locked until it passes a check', gear: `${text(a.name)} · ${tagOf(a)}`, owner: holderOf(a) || 'Assets team', due: 'Today', status: 'Locked', tone: 'cr', date: today, run: () => openAsset(a) });
      for (const r of data.requests.filter(r => requestStage(r, today) === 'Overdue')) work.push({ key: `late:${text(r.id)}`, item: 'Return is late', gear: requestWhat(r, data.kits), owner: text(r.empName), due: dueWords(text(r.returnDate).slice(0, 10), today), status: `Late ${plural(daysFrom(r.returnDate, today), 'day')}`, tone: 'cr', date: text(r.returnDate).slice(0, 10), run: () => actions('requests', text(r.id)) });
      for (const c of data.covers.filter(c => coverStage(c, today) !== 'Expired' && text(c.endDate) && daysFrom(today, c.endDate) <= 30)) {
        const one = c.assetId ? page.asset(c.assetId) : undefined;
        work.push({ key: `cov:${text(c.id)}`, item: `${coverType(c)} ends`, gear: one ? text(one.name) : text(c.group) || text(c.title) || '—', owner: text(c.provider) || '—', due: dueWords(text(c.endDate).slice(0, 10), today), status: 'Renew', tone: 'at', date: text(c.endDate).slice(0, 10), run: () => goto('/assets/warranties') });
      }
      const counts = new Map(data.counts.map(c => [text(c.id), c]));
      for (const line of data.lines.filter(l => lineStage(l, counts.get(text(l.countId))) === 'Missing')) {
        const one = page.asset(line.assetId);
        if (!one || isGone(one)) continue;
        work.push({ key: `miss:${text(line.id)}`, item: 'Missing in the count', gear: `${text(one.name)} · ${tagOf(one)}`, owner: page.person(counts.get(text(line.countId))?.createdBy), due: 'Today', status: 'Find it', tone: 'cr', date: today, run: () => goto('/assets/stock-count') });
      }
      for (const s of page.running.filter(s => s.state === 'Overdue')) work.push({ key: `svc:${text(s.plan.id)}:${text(s.asset.id)}`, item: `Service: ${text(s.plan.name)}`, gear: `${text(s.asset.name)} · ${tagOf(s.asset)}`, owner: text(s.plan.assignedTo) || 'Workshop', due: s.next ? dueWords(s.due, today) : s.due, status: 'Overdue', tone: 'cr', date: s.next ? s.due : today, run: () => goto('/assets/maintenance') });
      for (const c of data.inspections.filter(c => inspectionWaiting(c) && text(c.date).slice(0, 10) < today)) {
        const one = page.asset(c.assetId);
        work.push({ key: `chk:${text(c.id)}`, item: 'Inspection is late', gear: one ? `${text(one.name)} · ${tagOf(one)}` : '—', owner: text(c.inspector) || 'Assets team', due: dueWords(text(c.date).slice(0, 10), today), status: 'Late', tone: 'cr', date: text(c.date).slice(0, 10), run: () => goto('/assets/inspections') });
      }
    }
    work.sort((a, b) => Number(b.tone === 'cr') - Number(a.tone === 'cr') || a.date.localeCompare(b.date));

    // What happens in the next 35 days, for the week list and the calendar.
    const last = plusDays(today, 35);
    const coming: Happening[] = [];
    const inRange = (date: string) => !!date && date >= today && date <= last;
    for (const s of page.running) if (s.next && inRange(s.due)) coming.push({ key: `svc:${text(s.plan.id)}:${text(s.asset.id)}`, date: s.due, item: `Service: ${text(s.asset.name)}`, where: siteName(s.asset), status: s.state, tone: s.state === 'Overdue' ? 'cr' : s.state === 'Due soon' ? 'at' : 'ok', run: () => goto('/assets/maintenance') });
    for (const c of data.inspections.filter(inspectionWaiting)) { const date = text(c.date).slice(0, 10); const one = page.asset(c.assetId); if (inRange(date)) coming.push({ key: `chk:${text(c.id)}`, date, item: `Inspection: ${one ? text(one.name) : 'asset'}`, where: one ? siteName(one) : '—', status: 'Planned', tone: 'in', run: () => goto('/assets/inspections') }); }
    for (const r of data.requests.filter(requestOpen)) {
      const from = text(r.requiredDate).slice(0, 10), back = text(r.returnDate).slice(0, 10);
      if (r.status !== 'Issued' && inRange(from)) coming.push({ key: `out:${text(r.id)}`, date: from, item: `Give out: ${text(r.tripName) || requestWhat(r, data.kits)}`, where: text(r.empName), status: requestStage(r, today), tone: 'in', run: () => actions('requests', text(r.id)) });
      if (r.status === 'Issued' && inRange(back)) coming.push({ key: `back:${text(r.id)}`, date: back, item: `Comes back: ${text(r.tripName) || requestWhat(r, data.kits)}`, where: text(r.empName), status: `${plural(itemsOf(r).length, 'item')}`, tone: 'ok', run: () => actions('requests', text(r.id)) });
    }
    for (const c of data.counts.filter(c => text(c.status) !== 'Closed')) { const date = text(c.startDate).slice(0, 10); if (inRange(date)) coming.push({ key: `cnt:${text(c.id)}`, date, item: `Count: ${text(c.sites) || 'all sites'}`, where: text(c.sites) || 'All sites', status: text(c.status) || 'Planned', tone: 'in', run: () => goto('/assets/stock-count') }); }
    for (const c of data.covers.filter(c => coverStage(c, today) !== 'Expired')) { const date = text(c.endDate).slice(0, 10); if (inRange(date)) coming.push({ key: `cov:${text(c.id)}`, date, item: `${coverType(c)} ends: ${text(c.provider) || text(c.title) || ''}`.trim(), where: text(c.group) || (c.assetId ? text(page.asset(c.assetId)?.name) : '—'), status: 'Renew first', tone: 'cr', run: () => goto('/assets/warranties') }); }
    // Safety checks and last days of use, one line for the same gear on the same day.
    const gearDays = new Map<string, Happening & { n: number }>();
    for (const a of usable) {
      const check = checkDue(a), last = retireDate(a);
      for (const [date, word, tone] of [[check, 'Check due', 'at'], [last, 'Last day', 'cr']] as const) {
        if (!date || !inRange(date)) continue;
        const key = `${word}:${date}:${text(a.name)}`;
        const seen = gearDays.get(key);
        if (seen) { seen.n++; seen.item = `${word}: ${text(a.name)} ×${seen.n}`; continue; }
        gearDays.set(key, { key, n: 1, date, item: `${word}: ${text(a.name)}`, where: siteName(a), status: word === 'Check due' ? 'Book the check' : 'Replace', tone, run: () => word === 'Check due' ? goto('/assets/inspections') : goDesk('assets', { tab: 'life' }) });
      }
    }
    coming.push(...gearDays.values());
    coming.sort((a, b) => a.date.localeCompare(b.date));

    // The next seven days, by activity.
    const soon = plusDays(today, 7);
    const booked = new Set(data.requests.filter(r => requestOpen(r) && r.status !== 'Issued' && text(r.requiredDate).slice(0, 10) <= soon).flatMap(r => itemsOf(r).map(item => item.assetId)));
    const kinds = new Map<string, { ready: number; booked: number; out: number }>();
    for (const a of usable) {
      const kind = text(a.activity) || groupOf(a);
      const k = kinds.get(kind) || { ready: 0, booked: 0, out: 0 };
      if (assetStage(a) === 'Issued') k.out++; else if (booked.has(text(a.id))) k.booked++; else if (!blocked(a)) k.ready++;
      kinds.set(kind, k);
    }
    const sites = new Map<string, { gear: number; faults: number }>();
    const faulty = new Set(open.map(job => text(job.assetId)));
    for (const a of usable) { const s = sites.get(siteName(a)) || { gear: 0, faults: 0 }; s.gear++; if (faulty.has(text(a.id))) s.faults++; sites.set(siteName(a), s); }
    const nextCount = (site: string) => data.counts.filter(c => text(c.status) !== 'Closed' && text(c.startDate).slice(0, 10) >= today && (!text(c.sites) || text(c.sites).includes(site))).map(c => text(c.startDate).slice(0, 10)).sort()[0];
    const year = today.slice(0, 4);
    const repairs = new Map<string, number>();
    for (const job of data.jobs.filter(job => jobDone(job) && text(job.completedDate || job.closedAt || job.updatedAt).startsWith(year))) repairs.set(text(job.assetId), (repairs.get(text(job.assetId)) || 0) + jobCost(job));

    const kpis: Kpi[] = [
      { label: 'Needs me today', value: String(work.length), note: work.length ? `${work.filter(w => w.tone === 'cr').length} urgent` : 'Nothing waits for you', tone: work.length ? 'at' : 'ok', icon: 'inbox' },
      { label: 'Value at risk', value: short(sum(risk, a => num(a.purchaseCost))), note: `${plural(risk.length, 'item')} locked, in repair or missing`, tone: risk.length ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Safety gear ready', value: percent(safety.filter(a => !blocked(a)).length, safety.length), note: safety.length ? `${safety.filter(a => !blocked(a)).length} of ${safety.length} items` : 'No life-safety gear registered', tone: !safety.length ? 'nu' : safety.every(a => !blocked(a)) ? 'ok' : 'at', icon: 'shield' },
      { label: 'Boats ready', value: boats.length ? `${boats.filter(a => !down(a)).length} of ${boats.length}` : '—', note: boats.length ? `${boats.filter(down).length} in the workshop` : 'No boats registered', tone: !boats.length ? 'nu' : boats.some(down) ? 'at' : 'ok', icon: 'compass' },
      { label: 'Open work orders', value: String(open.length), note: `${open.filter(job => jobLate(job, today)).length} late`, tone: open.some(job => jobLate(job, today)) ? 'at' : 'ok', icon: 'tool' },
      { label: 'Book value', value: short(sum(live, a => num(a.netBookValue))), note: 'Net book value in the register', tone: 'in', icon: 'coins' },
    ];
    return { work, coming, kinds, sites, nextCount, repairs, kpis };
  }, [data, today, live, usable, page, openAsset, actions]);

  const week = facts.coming.filter(c => c.date <= plusDays(today, 7));
  const report: Report = tab === 'week'
    ? { title: 'Assets this week', headers: ['Day', 'Item', 'Where', 'Status'], rows: week.map(w => [w.date, w.item, w.where, w.status]) }
    : { title: 'Assets work for today', headers: ['Item', 'Gear', 'Owner', 'Due', 'Status'], rows: facts.work.map(w => [w.item, w.gear, w.owner, w.due, w.status]) };
  const buttons = [
    { label: 'Start a count', icon: 'qr' as const, run: () => goto('/assets/stock-count') },
    ...(page.staff ? [{ label: 'Register gear', icon: 'plus' as const, primary: true, run: () => goDesk('assets', { view: 'table', new: String(Date.now()) }) }] : []),
  ];

  return (
    <DeskPage page="dashboard" tab={tab} assets={page} kpis={tab === 'today' ? facts.kpis : undefined} report={report} buttons={buttons} windows={desk.windows}>
      {tab === 'week' ? <Week coming={facts.coming} week={week} today={today} /> : <>
        <Grid>
          <Card icon="inbox" title="Work for you" sub={`Click a row to open it. Needs you today: ${facts.work.length}`} span="s12">
            <MiniTable head={[{ label: 'Item' }, { label: 'Gear' }, { label: 'Owner' }, { label: 'Due' }, { label: 'Status' }]} empty="Nothing waits for you today."
              rows={facts.work.map((w): MiniRow => ({ key: w.key, words: `${w.item} ${w.gear} ${w.owner} ${w.status}`, run: w.run, cells: [w.item, w.gear, w.owner, w.due, <Pill key="s" tone={w.tone}>{w.status}</Pill>] }))} />
          </Card>
        </Grid>
        <Grid>
          <Card icon="compass" title="Ready for the next 7 days" sub="Gear by activity" span="s4">
            <MiniTable head={[{ label: 'Activity' }, { label: 'Ready', num: true }, { label: 'Booked', num: true }, { label: 'Out', num: true }]} empty="No gear is registered yet." size={8}
              rows={[...facts.kinds].sort((a, b) => (b[1].ready + b[1].booked + b[1].out) - (a[1].ready + a[1].booked + a[1].out)).map(([kind, k]): MiniRow => ({ key: kind, words: kind, run: () => goDesk('assets'), cells: [kind, k.ready, k.booked, k.out] }))} />
          </Card>
          <Card icon="pin" title="By site" sub="Gear, open faults, next count" span="s4">
            <MiniTable head={[{ label: 'Site' }, { label: 'Gear', num: true }, { label: 'Faults', num: true }, { label: 'Next count' }]} empty="No gear has a place written." size={8}
              rows={[...facts.sites].sort((a, b) => b[1].gear - a[1].gear).map(([site, s]): MiniRow => { const next = facts.nextCount(site); return { key: site, words: site, run: () => goto('/assets/stock-count'), cells: [site, s.gear.toLocaleString('en-US'), s.faults, next ? weekday(next) : 'None planned'] }; })} />
          </Card>
          <Card icon="coins" title="Costliest repairs this year" sub="Top gear by repair cost" span="s4">
            <MiniTable head={[{ label: 'Gear' }, { label: 'Repairs this year', num: true }]} empty={`No repair was finished in ${today.slice(0, 4)} yet.`} size={5}
              rows={[...facts.repairs].filter(([, cost]) => cost > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, cost]): MiniRow => ({ key: id, words: page.nameOf(id), run: () => openAsset(id), cells: [page.nameOf(id), money(cost)] }))} />
          </Card>
        </Grid>
      </>}
    </DeskPage>
  );
}

function Week({ coming, week, today }: { coming: Happening[]; week: Happening[]; today: string }) {
  // Five weeks from the Sunday of this week.
  const start = plusDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
  const days = Array.from({ length: 35 }, (_, i) => plusDays(start, i));
  const byDay = new Map<string, Happening[]>();
  for (const c of coming) byDay.set(c.date, [...(byDay.get(c.date) || []), c]);
  return <>
    <Section>This week</Section>
    <Grid>
      <Card icon="cal" title="This week" sub={`${plural(week.length, 'job')}, ${weekday(today)} to ${weekday(plusDays(today, 7))}`} span="s12">
        <MiniTable head={[{ label: 'Item' }, { label: 'Where' }, { label: 'Day' }, { label: 'Status' }]} empty="Nothing is planned for the next 7 days."
          rows={week.map((w): MiniRow => ({ key: w.key, words: `${w.item} ${w.where}`, run: w.run, cells: [w.item, w.where, weekday(w.date), <Pill key="s" tone={w.tone}>{w.status}</Pill>] }))} />
      </Card>
    </Grid>
    <Section>30-day calendar</Section>
    <Grid>
      <Card icon="cal" title={`${weekday(today)} to ${weekday(plusDays(start, 34))}`} sub="Every check, count, service, cover and trip that needs gear" span="s12">
        <div className="zz-scroll">
          <div className="zz-cal" style={{ minWidth: 640 }}>
            {DAY_NAMES.map(d => <b key={d}>{d}</b>)}
            {days.map(day => {
              const items = byDay.get(day) || [];
              return (
                <div key={day} className={day < today ? 'o' : day === today ? 'td' : ''}>
                  <em>{Number(day.slice(8, 10))}</em>
                  {items.slice(0, 3).map(item => <span key={item.key} className={item.tone === 'cr' ? 'cr' : item.tone === 'ok' ? 'ok' : ''} title={`${item.item} · ${item.where}`} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={item.run} onKeyDown={e => { if (e.key === 'Enter') item.run(); }}>{item.item}</span>)}
                  {items.length > 3 ? <small>+ {items.length - 3} more</small> : null}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </Grid>
  </>;
}
