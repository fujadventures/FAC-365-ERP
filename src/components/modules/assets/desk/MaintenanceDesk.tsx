'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Card, Facts, Steps } from '@/components/proto-v2/desk';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import {
  coverStage, coverType, daysFrom, groupOf, inspectionStage, inspectionWaiting, isMotor, isPaper, isSafety, jobDone, jobStage, jobType, JOB_TYPES, list, meterNow, meterOf, num, plusDays, text, unitOf, type Row,
} from '@/lib/asset-rules';
import { isVehicle } from '@/lib/asset-care-rules';
import { percent } from '../../marketing/useMarketing';
import { dayText, plural, type Saved } from '../../projects/shared';
import { fileHref, tagOf, type Service } from '../useAssets';
import { navigateTo } from '@/lib/erp-routes';
import { Actions, Btn, DeskPage, goDesk, Grid, List, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Maintenance: the year of care, the meters, the run-up to the summer and how each job is done. */

type Desk = ReturnType<typeof useDesk>;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STATE_TONE: Record<string, Tone> = { Overdue: 'cr', 'Due soon': 'at', 'On track': 'ok' };
const day = (value: unknown) => text(value).slice(0, 10);
const providerOf = (c: Row) => text(c.provider) || text(c.vendorName);
const coverName = (c: Row) => `${coverType(c)} · ${text(c.assetName) || text(c.name).split(' · ')[0] || text(c.group) || providerOf(c)}`;
const everyText = (plan: Row) => `Every ${num(plan.interval).toLocaleString('en-US')} ${unitOf(plan)}`;
const done = (result: Saved, say: string): Saved => result.error ? result : { message: say };

export default function MaintenanceDesk({ tab }: { tab: string }) {
  const desk = useDesk('maintenance');
  const { assets: page } = desk;
  const { data, today, running } = page;

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'year') return undefined;
    const planned = data.jobs.filter(j => jobType(j) === JOB_TYPES[1] && jobStage(j) !== 'Rejected');
    const finished = planned.filter(j => jobDone(j) && j.dueDate && j.completedDate && daysFrom(j.completedDate, today) <= 365);
    const onTime = finished.filter(j => day(j.completedDate) <= day(j.dueDate)).length;
    const week = running.filter(s => s.state !== 'Overdue' && (s.next ? s.left <= 7 : s.state === 'Due soon'));
    const late = running.filter(s => s.state === 'Overdue');
    const active = data.plans.filter(p => p.status !== 'Paused');
    const month = planned.filter(j => j.source === 'maintenance plan' && text(j.createdAt).startsWith(today.slice(0, 7))).length;
    const care = data.jobs.filter(j => jobStage(j) !== 'Rejected' && daysFrom(j.createdAt || j.requestedDate, today) <= 365);
    const share = care.length ? Math.round(care.filter(j => jobType(j) === JOB_TYPES[1]).length / care.length * 100) : 0;
    const worst = [...late].sort((a, b) => a.left - b.left)[0];
    return [
      { label: 'Done on time', value: percent(onTime, finished.length), note: finished.length ? `${onTime} of ${finished.length} this year` : 'No planned job finished yet', tone: !finished.length ? 'nu' : onTime / finished.length >= 0.95 ? 'ok' : 'at', icon: 'check' },
      { label: 'Due in 7 days', value: String(week.length), note: `${week.filter(s => !s.next).length} by hours, km or uses`, tone: week.length ? 'at' : 'ok', icon: 'cal' },
      { label: 'Overdue', value: String(late.length), note: worst ? `${text(worst.asset.name)}, ${worst.next ? plural(-worst.left, 'day') : `${Math.abs(worst.left).toLocaleString('en-US')} ${unitOf(worst.plan)}`}` : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Plans running', value: String(active.length), note: `Cover ${plural(new Set(running.map(s => text(s.asset.id))).size, 'asset')}`, tone: active.length ? 'in' : 'nu', icon: 'layers' },
      { label: 'Made automatically', value: String(month), note: 'Work orders this month', tone: 'nu', icon: 'tool' },
      { label: 'Planned vs repair', value: care.length ? `${share} / ${100 - share}` : '—', note: '% of work, goal 70 / 30', tone: !care.length ? 'nu' : share >= 70 ? 'ok' : 'at', icon: 'scale' },
    ];
  }, [tab, data.jobs, data.plans, running, today]);

  const report: Report = {
    title: 'Maintenance plans', headers: ['Plan', 'Ref', 'Applies to', 'Trigger', 'Asset', 'Tag', 'Next due', 'State', 'Assigned to'],
    rows: running.map(s => [text(s.plan.name), text(s.plan.ref), text(s.plan.appliesTo), everyText(s.plan), text(s.asset.name), tagOf(s.asset), s.next ? s.next : s.due, s.state, text(s.plan.assignedTo)]),
  };
  const buttons = page.staff ? [
    { label: 'Make due work orders', icon: 'tool' as const, run: () => desk.confirm({ title: 'Make the work orders that are due', text: 'Every running plan that is due or late gets its work order now. A plan whose last job is still open is left alone.', yes: 'Make them', run: async () => { const r = await page.save('maintenance', { action: 'run' }); return r.error ? r : { message: `${plural(num(r.data?.count), 'work order')} made` }; } }) },
    { label: 'New plan', icon: 'plus' as const, primary: true, run: () => goDesk('maintenance', { view: 'table', new: '1' }) },
  ] : [];
  return (
    <DeskPage page="maintenance" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'summer' ? <SummerTab desk={desk} /> : tab === 'howto' ? <HowTab desk={desk} /> : <YearTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Year plan, meters and what is due ─────────────────────────────────── */

interface Mark { month: number; letter: 'S' | 'I' | 'L'; tone: '' | 'at' | 'cr'; title: string; run: () => void }

function YearTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, ask, confirm } = desk;
  const { data, today, running } = page;
  const first = today.slice(5, 7) === '12' ? Number(today.slice(0, 4)) + 1 : Number(today.slice(0, 4));
  const [year, setYear] = useState(first);
  const inYear = (date: string) => date.startsWith(String(year));

  const rows = useMemo(() => {
    const lines: { key: string; name: string; sub: string; marks: Mark[] }[] = [];
    for (const plan of data.plans.filter(p => p.status !== 'Paused')) {
      const services = page.servicesOf(plan);
      if (!services.length) continue;
      const marks: Mark[] = [];
      if (unitOf(plan) === 'days') {
        // A plan by date repeats: every turn of the year is marked.
        for (const s of services) {
          let next = s.next;
          // A turn already late shows in the first month of the first year on the page.
          if (next && next < `${year}-01-01` && year === first) marks.push({ month: 0, letter: 'S', tone: 'cr', title: `${text(plan.name)} · ${text(s.asset.name)} · late since ${dayText(next)}`, run: () => actions('maintenance', text(plan.id)) });
          for (let turn = 0; next && turn < 60 && next <= `${year}-12-31`; turn++) {
            if (inYear(next)) marks.push({ month: Number(next.slice(5, 7)) - 1, letter: 'S', tone: next < today ? 'cr' : daysFrom(today, next) <= 30 ? 'at' : '', title: `${text(plan.name)} · ${text(s.asset.name)} · ${dayText(next)}`, run: () => actions('maintenance', text(plan.id)) });
            next = plusDays(next, Math.max(1, num(plan.interval)));
          }
        }
      } else {
        for (const s of services.filter(x => x.state !== 'On track')) marks.push({ month: year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : 0, letter: 'S', tone: s.state === 'Overdue' ? 'cr' : 'at', title: `${text(plan.name)} · ${text(s.asset.name)} · ${s.state} at ${s.due}`, run: () => actions('maintenance', text(plan.id)) });
      }
      lines.push({ key: `p${text(plan.id)}`, name: services.length > 1 ? `${text(plan.name)}, ${services.length}` : `${text(plan.name)} · ${text(services[0].asset.name)}`, sub: everyText(plan), marks: year === first || unitOf(plan) === 'days' ? marks : [] });
    }
    const checks = new Map<string, Row[]>();
    data.inspections.filter(i => inspectionWaiting(i) && inYear(day(i.date))).forEach(i => checks.set(text(i.checklist) || 'Inspection', [...(checks.get(text(i.checklist) || 'Inspection') || []), i]));
    for (const [name, list] of checks) lines.push({ key: `i${name}`, name: `${name}, ${list.length}`, sub: 'Inspections booked', marks: list.map(i => ({ month: Number(day(i.date).slice(5, 7)) - 1, letter: 'I' as const, tone: inspectionStage(i, today) === 'Overdue' ? 'cr' as const : '' as const, title: `${page.nameOf(i.assetId, i.assetName)} · ${dayText(i.date)} · ${text(i.inspector)}`, run: () => actions('inspections', text(i.id)) })) });
    const papers = data.covers.filter(c => isPaper(c) && inYear(day(c.endDate)) && coverStage(c, today) !== 'Expired');
    if (papers.length) lines.push({ key: 'papers', name: `Licences and insurance, ${papers.length}`, sub: 'Renew before the end date', marks: papers.map(c => ({ month: Number(day(c.endDate).slice(5, 7)) - 1, letter: 'L' as const, tone: coverStage(c, today) === 'Ending soon' ? 'at' as const : '' as const, title: `${coverName(c)} · ends ${dayText(c.endDate)}`, run: () => navigateCover() })) });
    return lines;
  }, [data.plans, data.inspections, data.covers, page, year, first, today, actions]);

  const meters = running.filter(s => unitOf(s.plan) !== 'days' && meterOf(s.asset) && (isVehicle(s.asset) || isMotor(s.asset) || unitOf(s.plan) === 'uses' || groupOf(s.asset) === 'Generators'));
  const soon = running.filter(s => s.state !== 'On track' || (s.next && s.left <= 30)).sort((a, b) => Number(b.state === 'Overdue') - Number(a.state === 'Overdue') || a.left - b.left);
  const motors = page.usable.filter(a => meterOf(a) && meterOf(a) !== 'uses' && (isVehicle(a) || isMotor(a) || groupOf(a) === 'Generators'));
  const writeMeter = () => {
    const label = (a: Row) => `${text(a.name)} · ${tagOf(a)} · now ${meterNow(a).toLocaleString('en-US')} ${meterOf(a)}`;
    ask({
      title: 'Write a meter', submit: 'Save the reading', note: 'Plans by engine hours or km count from the reading. A reading lower than the last one is refused.',
      fields: [{ name: 'asset', label: 'Machine', kind: 'select', options: motors.map(label), required: true }, { name: 'value', label: 'Reading now', kind: 'number', required: true }, { name: 'note', label: 'Note' }],
      onSave: async v => { const a = motors.find(m => label(m) === v.asset); if (!a) return { error: 'Choose the machine.' }; return done(await page.save('register', { action: 'meter', id: a.id, value: v.value, note: v.note }), `${text(a.name)} · ${v.value} ${meterOf(a)}`); },
    });
  };
  const make = (s: Service) => confirm({ title: `Make the work order for ${text(s.asset.name)}`, text: `${text(s.plan.name)} · ${s.next ? `due ${dayText(s.next)}` : `due at ${s.due}`}. The work order goes to ${text(s.plan.assignedTo) || 'the Assets team'} with the plan's checklist.`, yes: 'Make the work order', run: () => page.save('maintenance', { action: 'make', id: s.plan.id, assetId: s.asset.id }, 'Work order made') });
  const open = (s: Service) => s.link?.openWorkOrderId ? data.jobs.find(j => j.id === s.link?.openWorkOrderId) : undefined;

  return <>
    <Section>Year plan</Section>
    <Grid>
      <Card icon="cal" title={String(year)} sub="S service · I inspection · L licence. Press one to open it" span="s12" side={<span className="dk-r"><Btn label={String(year - 1)} run={() => setYear(year - 1)} disabled={year <= Number(today.slice(0, 4)) ? 'Past years are in Reports' : undefined} /><Btn label={String(year + 1)} run={() => setYear(year + 1)} /></span>}>
        {rows.length ? <div className="zz-scroll"><div className="ax-y">
          <span />{MONTHS.map((m, i) => <b key={m} className={year === Number(today.slice(0, 4)) && i === Number(today.slice(5, 7)) - 1 ? 'on' : ''}>{m}</b>)}
          {rows.map(row => <RowCells key={row.key} name={row.name} sub={row.sub} marks={row.marks} />)}
        </div></div> : <p className="zz-note">No running plan, booked inspection or licence falls in {year}.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="tool" title="Due in the next 30 days" sub="From all running plans. Make the work order when the day is right" span="s7">
        <List empty="Nothing is due in the next 30 days." max={8} items={soon.map((s): ListItem => { const job = open(s); return {
          key: `${text(s.plan.id)}${text(s.asset.id)}`, icon: 'tool', tone: STATE_TONE[s.state] ?? 'ok', title: `${text(s.asset.name)} ${tagOf(s.asset)} · ${text(s.plan.name)}`, text: `${s.next ? `Due ${dayText(s.next)}` : `Due at ${s.due}`} · ${text(s.plan.assignedTo) || 'No person'}${job ? ` · ${text(job.ref) || text(job.woNo)} is open` : ''}`,
          pill: s.state === 'Overdue' ? 'Late' : s.next ? plural(s.left, 'day') : s.state, ...(job ? { action: 'Open the job', onAction: () => actions('work-orders', text(job.id)) } : page.staff ? { action: 'Make the work order', primary: s.state === 'Overdue', onAction: () => make(s) } : {}),
        }; })} />
      </Card>
      <Card icon="users" title="One visit, more jobs" sub="Jobs for the same asset in the next 30 days" span="s5">
        {(() => {
          const byAsset = new Map<string, Service[]>();
          soon.forEach(s => byAsset.set(text(s.asset.id), [...(byAsset.get(text(s.asset.id)) || []), s]));
          const together = [...byAsset.values()].filter(list => list.length > 1);
          return together.length ? <>
            <List empty="" items={together.flatMap(list => list.map((s): ListItem => ({ key: `${text(s.plan.id)}${text(s.asset.id)}`, icon: 'cal', tone: 'in', title: `${text(s.asset.name)} · ${text(s.plan.name)}`, text: s.next ? `Due ${dayText(s.next)}` : `Due at ${s.due}` })))} />
            <Tip title="Do them in one visit">The asset is out of use once, not once for each job.</Tip>
          </> : <p className="zz-note">No asset has two plans due in the next 30 days.</p>;
        })()}
      </Card>
    </Grid>
    <Section>Hours and uses</Section>
    <Grid>
      <Card icon="clock" title="Meters" sub="Hours, km and uses since the last service. The bar fills to the next one" span="s12">
        {meters.length ? <div className="zz-meter">{meters.slice(0, 12).map(s => {
          const now = meterNow(s.asset);
          const every = Math.max(1, num(s.plan.interval));
          const since = now - num(s.link?.lastMeter);
          const digits = String(Math.round(now)).padStart(4, '0').slice(-6).split('');
          return (
            <article key={`${text(s.plan.id)}${text(s.asset.id)}`}><small>{text(s.asset.name)} · {unitOf(s.plan)}</small>
              <div className="dg">{digits.map((d, i) => <span key={i}>{d}</span>)}</div>
              <div className={`nx ${s.state === 'Overdue' ? 'cr' : s.state === 'Due soon' ? 'at' : ''}`}><i style={{ width: `${Math.max(2, Math.min(102, since / every * 100))}%` }} /></div>
              <small>{s.state === 'Overdue' ? `Service was due at ${s.due}` : `Service at ${s.due}`}</small>
            </article>
          );
        })}</div> : <p className="zz-note">No plan counts engine hours, km or uses yet.</p>}
        {page.staff && motors.length ? <Actions><Btn label="Write a meter" primary run={writeMeter} /><Btn label="Open the plans" run={() => goDesk('maintenance', { view: 'table' })} /></Actions> : null}
      </Card>
    </Grid>
  </>;
}

function RowCells({ name, sub, marks }: { name: string; sub: string; marks: Mark[] }) {
  return <>
    <div><b>{name}</b><small>{sub}</small></div>
    {MONTHS.map((m, i) => {
      const here = marks.filter(k => k.month === i);
      const letters = [...new Set(here.map(k => k.letter))];
      const tone = here.some(k => k.tone === 'cr') ? 'cr' : here.some(k => k.tone === 'at') ? 'at' : '';
      const words = here.map(k => k.title).join('\n');
      return <span key={m} className="c">{here.length ? <button type="button" className={tone} title={words} aria-label={`${name}, ${m}: ${words}`} onClick={here[0].run}>{letters.join('')}{here.length > 1 && letters.length === 1 ? <sup>{here.length}</sup> : null}</button> : null}</span>;
    })}
  </>;
}
const navigateCover = () => navigateTo('/assets/warranties');

/* ── Before the summer ─────────────────────────────────────────────────── */

function SummerTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, confirm } = desk;
  const { data, today, running } = page;
  const may = `${today.slice(0, 4)}-05-01`;
  const target = today < may ? may : `${Number(today.slice(0, 4)) + 1}-05-01`;
  const left = daysFrom(today, target);
  const first = `${today.slice(0, 7)}-01`;
  const months: string[] = [];
  for (let d = first; d < target; d = plusDays(`${d.slice(0, 7)}-28`, 5).slice(0, 7) + '-01') months.push(d.slice(0, 7));
  const span = Math.max(1, months.length);
  const at = (date: string) => Math.max(0, months.indexOf(date.slice(0, 7)));

  const due = running.filter(s => s.next && s.next < target).sort((a, b) => a.next.localeCompare(b.next));
  const byMeter = running.filter(s => !s.next && s.state !== 'On track');
  const papers = data.covers.filter(c => day(c.endDate) && day(c.endDate) < target && coverStage(c, today) !== 'Expired').sort((a, b) => day(a.endDate).localeCompare(day(b.endDate)));
  const checks = data.inspections.filter(i => inspectionWaiting(i) && day(i.date) < target);
  const lateChecks = checks.filter(i => inspectionStage(i, today) === 'Overdue');
  const safetyNoCheck = page.usable.filter(a => isSafety(a) && !data.inspections.some(i => i.assetId === a.id && inspectionWaiting(i)));
  const paused = data.plans.filter(p => p.status === 'Paused');

  // One line for each plan: when its turns fall before the summer.
  const lines = useMemo(() => {
    const plans = new Map<string, Service[]>();
    due.forEach(s => plans.set(text(s.plan.id), [...(plans.get(text(s.plan.id)) || []), s]));
    return [...plans.values()].map(list => ({ plan: list[0].plan, list, from: list[0].next, to: list[list.length - 1].next }));
  }, [due]);

  return <>
    <Grid>
      <Card icon="sun" title={`Ready on 1 May ${target.slice(0, 4)}?`} sub="Counted back from the first hot day" span="s12">
        <div className="ax-big"><b>{left}</b><span>days left</span></div>
        <ul className="hx-k">
          <li className={due.length ? '' : 'at'}><span>{due.length ? `${plural(due.length, 'service')} from ${plural(lines.length, 'plan')} fall before then` : 'No plan has a service before then'}</span></li>
          <li className={lateChecks.length ? 'at' : ''}><span>{plural(checks.length, 'inspection')} booked before then{lateChecks.length ? `, ${lateChecks.length} already late` : ''}</span></li>
          <li className={papers.length ? 'at' : ''}><span>{papers.length ? `${papers.length} ${papers.length === 1 ? 'warranty, contract or licence ends' : 'warranties, contracts or licences end'} before then` : 'No warranty, contract or licence ends before then'}</span></li>
          <li className={safetyNoCheck.length ? 'at' : ''}><span>{safetyNoCheck.length ? `${safetyNoCheck.length === 1 ? '1 life-safety item has' : `${safetyNoCheck.length} life-safety items have`} no check booked` : 'Every life-safety item has a check booked'}</span></li>
          {byMeter.length ? <li className="at"><span>{byMeter.length === 1 ? '1 machine is' : `${byMeter.length} machines are`} due by hours or km now</span></li> : null}
        </ul>
        <Actions>
          <Btn label="Open the warranties" run={navigateCover} />
          <Btn label="Book the missing checks" run={() => goDesk('inspections', { tab: 'now' })} />
        </Actions>
      </Card>
    </Grid>
    <Grid>
      <Card icon="route" title="The way to the summer" sub="One line for each plan and each paper that ends" span="s12">
        {lines.length || papers.length ? <div className="zz-scroll"><div className="ax-gw" style={{ '--n': span, '--w': '190px', '--cw': '110px' } as CSSProperties}><div>
          <div className="ax-gd"><span />{months.map((m, i) => <b key={m} className={i === 0 ? 'on' : ''}>{LONG[Number(m.slice(5, 7)) - 1]}</b>)}</div>
          {lines.map(l => (
            <div key={text(l.plan.id)} className="ax-gr"><div><b>{text(l.plan.name)}</b><small>{plural(l.list.length, 'asset')} · {text(l.plan.assignedTo) || 'No person'}</small></div>
              <div className="ax-gt" style={{ '--d': span } as CSSProperties}><i className={l.list.some(s => s.state === 'Overdue') ? 'at' : ''} style={{ insetInlineStart: `${at(l.from) / span * 100}%`, width: `${(at(l.to) - at(l.from) + 1) / span * 100}%` }} title={l.list.map(s => `${text(s.asset.name)} · ${dayText(s.next)}`).join('\n')} tabIndex={0} role="button" onClick={() => actions('maintenance', text(l.plan.id))} onKeyDown={e => { if (e.key === 'Enter') actions('maintenance', text(l.plan.id)); }}>{l.list.length > 1 ? plural(l.list.length, 'asset') : text(l.list[0].asset.name)}</i></div>
            </div>
          ))}
          {papers.map(c => (
            <div key={text(c.id)} className="ax-gr"><div><b>{coverName(c)}</b><small>{providerOf(c)} · ends {dayText(c.endDate)}</small></div>
              <div className="ax-gt" style={{ '--d': span } as CSSProperties}><i className="at" style={{ insetInlineStart: `${at(day(c.endDate)) / span * 100}%`, width: `${100 / span}%` }} title={`Renew before ${dayText(c.endDate)}`} tabIndex={0} role="button" onClick={navigateCover} onKeyDown={e => { if (e.key === 'Enter') navigateCover(); }}>Renew</i></div>
            </div>
          ))}
          <div className="hx-c" style={{ marginTop: 10 }}><span><i className="hx-dot in" />Planned</span><span><i className="hx-dot at" />Late or to renew</span></div>
        </div></div></div> : <p className="zz-note">Nothing is planned and nothing ends before 1 May.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="clock" title="Plans that are paused" sub="They make no work order until they run again" span="s12">
        <List empty="No plan is paused." items={paused.map((p): ListItem => ({
          key: text(p.id), icon: 'tool', tone: 'nu', title: `${text(p.ref)} · ${text(p.name)}`, text: `${everyText(p)} · ${text(p.appliesTo) || 'One asset'}${p.makerChecked === 'Not yet' ? ' · the maker’s manual is not checked yet' : ''}`, pill: 'Paused',
          ...(page.staff && p.makerChecked !== 'Not yet' ? { action: 'Run it again', onAction: () => confirm({ title: `Run ${text(p.name)} again`, text: 'The plan makes its work orders again when they are due.', yes: 'Run it', run: () => page.save('maintenance', { action: 'resume', id: p.id }, 'Plan running') }) } : { action: 'Open', onAction: () => actions('maintenance', text(p.id)) }),
        }))} />
      </Card>
    </Grid>
  </>;
}

/* ── How to do it ──────────────────────────────────────────────────────── */

function HowTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, ask } = desk;
  const { data } = page;
  const plans = [...data.plans].sort((a, b) => text(a.name).localeCompare(text(b.name)));
  const [pick, setPick] = useState('');
  const plan = plans.find(p => p.id === pick) || plans[0];
  const steps = plan ? list<string>(plan.checklist).map(text).filter(Boolean) : [];
  const jobs = plan ? data.jobs.filter(j => j.planId === plan.id) : [];
  const doers = [...new Set(jobs.filter(jobDone).map(j => text(j.assignedTo)).filter(Boolean))];
  const services = plan ? page.servicesOf(plan) : [];
  const files = plan ? [...page.filesOf(plan.id), ...services.flatMap(s => page.filesOf(s.asset.id).filter(f => /\.pdf$/i.test(text(f.name))))] : [];
  const addPaper = () => plan && ask({
    title: `Add a paper to ${text(plan.name)}`, submit: 'Add', note: 'A maker’s book, a drawing or a short film. It is kept with the plan for everyone who does the job.',
    fields: [{ name: 'files', label: 'File', kind: 'file', required: true }], onSave: async v => done(await page.save('notes', { action: 'attach', recordId: plan.id, files: v.files }), 'Paper added'),
  });
  return <>
    <Grid>
      <Card icon="book" title={plan ? text(plan.name) : 'No plan yet'} sub={plan ? `${plural(steps.length, 'step')} · ${everyText(plan)} · show it on the tablet in the store` : 'Add a maintenance plan with its checklist first'} span="s12"
        side={plans.length ? <select value={text(plan?.id)} onChange={e => setPick(e.target.value)} aria-label="Which job" style={{ font: 'inherit', fontSize: 13, border: '1px solid #E6E2D6', borderRadius: 10, padding: '6px 8px', background: '#fff', maxWidth: 260 }}>{plans.map(p => <option key={text(p.id)} value={text(p.id)}>{text(p.name)}</option>)}</select> : undefined}>
        {steps.length ? <div className="zz-howto">{steps.map((s, i) => { const [head, ...rest] = s.split(/[:.–-]\s+/); return (
          <article key={i}><div className="zz-ph" aria-hidden="true" /><div className="zz-bd"><b>{head}</b>{rest.length ? <span>{(w => w.charAt(0).toUpperCase() + w.slice(1))(rest.join('. '))}</span> : null}</div></article>
        ); })}</div> : <p className="zz-note">This plan has no steps written.</p>}
        {plan && page.staff ? <Actions><Btn label="Change the steps" run={() => actions('maintenance', text(plan.id))} /></Actions> : null}
      </Card>
    </Grid>
    <Grid>
      <Card icon="users" title="Who does it" sub="From the plan and the jobs already finished" span="s5">
        {plan ? <>
          <Facts rows={[['Given to', text(plan.assignedTo) || 'Nobody on the plan'], ['Done before by', doers.join(', ') || 'Nobody yet'], ['Assets', services.length ? services.slice(0, 4).map(s => text(s.asset.name)).join(', ') + (services.length > 4 ? ` and ${services.length - 4} more` : '') : 'None'], ['Maker’s manual checked', text(plan.makerChecked) || '—']]} />
          {plan.makerChecked === 'Not yet' ? <Tip tone="at" title="Check the maker’s manual">The plan stays paused until somebody checks the steps against the maker’s book.</Tip> : null}
        </> : <p className="zz-note">No plan yet.</p>}
      </Card>
      <Card icon="file" title="Books, drawings and films" sub="The makers’ papers for this job and its assets" span="s7">
        <List empty="No paper is kept for this job yet." items={files.map((f): ListItem => ({ key: text(f.id), icon: 'file', tone: 'nu', title: text(f.name), text: `${text(f.uploadedBy)} · ${dayText(f.uploadedAt)}`, pill: (text(f.name).split('.').pop() || 'File').toUpperCase(), action: 'Open', onAction: () => window.open(fileHref(f.id, true), '_blank', 'noopener') }))} />
        {plan && page.staff ? <Actions><Btn label="Add a paper" primary run={addPaper} /></Actions> : null}
      </Card>
    </Grid>
    {jobs.length ? <Grid>
      <Card icon="history" title="Last times it was done" sub={text(plan?.name)} span="s12">
        <Steps items={jobs.slice(-5).map(j => ({ label: `${text(j.ref) || text(j.woNo)} · ${page.nameOf(j.assetId, j.assetName)}`, text: jobDone(j) ? `Done ${dayText(j.completedDate || j.doneAt)}` : `${jobStage(j)} · due ${dayText(j.dueDate)}`, state: jobDone(j) ? 'd' : 'c' }))} />
      </Card>
    </Grid> : null}
  </>;
}

