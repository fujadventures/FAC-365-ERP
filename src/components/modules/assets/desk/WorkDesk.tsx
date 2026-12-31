'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Board, Card, Facts, Ring, type BoardCard } from '@/components/proto-v2/desk';
import type { FormField, Kpi, Tone } from '@/components/proto-v2/types';
import { partLabel, partToBuy } from '@/lib/asset-care-rules';
import {
  CAUSES, CONDITIONS, daysFrom, downtimeOf, FAULT, jobCost, jobDone, jobLate, jobOpen, jobStage, jobType, JOB_TYPES, list, num, partsTotal, placeOf, placeText, plusDays, priorityOf, PRIORITIES, REMEDIES, REPAIR_LIMIT, SYMPTOMS, text, type Row, type UsedPart,
} from '@/lib/asset-rules';
import { average, dayText, money, plural, sum, type Saved } from '../../projects/shared';
import PartsWindow from '../PartsWindow';
import { outText } from '../useAssets';
import { Actions, Btn, DeskPage, goDesk, Grid, List, MiniTable, Pill, Section, Tip, useDesk, type ListItem, type MiniRow, type Report } from './shared';

/* Assets · Work Orders & Parts: the repair board, the week of each person, the technician's job and the parts shelf. */

type Desk = ReturnType<typeof useDesk>;
const day = (value: unknown) => text(value).slice(0, 10);
const refOf = (j: Row) => text(j.ref) || text(j.woNo) || text(j.id);
const started = (j: Row) => text(j.createdAt) || text(j.requestedDate);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '—';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const short = (date: string) => `${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8, 10))}`;
const PRIORITY_TONE: Record<string, Tone> = { [PRIORITIES[3]]: 'cr', High: 'cr', Medium: 'at', Low: 'nu' };
/** The board's four steps, as the design names them. */
const COLUMNS: { label: string; tone: Tone; stages: string[]; empty: string }[] = [
  { label: 'Reported', tone: 'at', stages: [FAULT], empty: 'No new fault report.' },
  { label: 'With a person', tone: 'in', stages: ['Open', 'Assigned', 'In progress'], empty: 'Nobody is working on a job.' },
  { label: 'Waiting for parts', tone: 'cr', stages: ['Waiting for parts'], empty: 'No job waits for a part.' },
  { label: 'Done, to close', tone: 'ok', stages: ['Done'], empty: 'Nothing waits to be closed.' },
];
const otherCost = (j: Row) => Math.max(0, Math.round((num(j.actualCost) - num(j.partsCost)) * 100) / 100);
const costOf = (j: Row) => jobDone(j) ? jobCost(j) : num(j.partsCost);

export default function WorkDesk({ tab }: { tab: string }) {
  const desk = useDesk('work-orders');
  const { assets: page } = desk;
  const { data, today, now } = page;
  const [store, setStore] = useState(false);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'board') return undefined;
    const jobs = data.jobs;
    const faults = jobs.filter(j => jobStage(j) === FAULT);
    const open = jobs.filter(j => jobOpen(j) && jobStage(j) !== FAULT);
    const urgent = open.filter(j => ['High', PRIORITIES[3]].includes(priorityOf(j))).length;
    const late = open.filter(j => jobLate(j, today)).length;
    const fixed = jobs.filter(j => jobDone(j) && text(j.doneAt) && jobType(j) !== JOB_TYPES[1] && daysFrom(j.doneAt, today) <= 90).map(j => (Date.parse(text(j.doneAt)) - Date.parse(started(j))) / 86_400_000).filter(n => n >= 0);
    const monthStart = Date.parse(`${today.slice(0, 7)}-01T00:00:00+04:00`);
    const down = sum(jobs.filter(j => jobStage(j) !== 'Rejected'), j => downtimeOf(j, now, monthStart));
    const parts = open.filter(j => jobStage(j) === 'Waiting for parts');
    const again = new Map<string, number>();
    jobs.filter(j => jobType(j) !== JOB_TYPES[1] && daysFrom(started(j), today) <= 30).forEach(j => again.set(text(j.assetId), (again.get(text(j.assetId)) || 0) + 1));
    const repeat = [...again.values()].filter(n => n > 2).length;
    return [
      { label: 'New fault reports', value: String(faults.length), note: `${faults.filter(j => day(started(j)) === today).length} today`, tone: faults.length ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Open work orders', value: String(open.length), note: `${urgent} high or urgent${late ? ` · ${late} late` : ''}`, tone: late ? 'cr' : urgent ? 'at' : open.length ? 'in' : 'ok', icon: 'tool' },
      { label: 'Time to fix', value: fixed.length ? average(fixed) < 1 ? 'Under 1 day' : `${average(fixed).toFixed(1)} days` : '—', note: fixed.length ? 'Average · target 3 days' : 'No repair finished in 90 days', tone: !fixed.length ? 'nu' : average(fixed) <= 3 ? 'ok' : 'at', icon: 'clock' },
      { label: 'Downtime this month', value: outText(down), note: 'Time out of use because of a job', tone: down ? 'at' : 'ok', icon: 'cal' },
      { label: 'Waiting for parts', value: String(parts.length), note: parts.length ? `Oldest ${plural(Math.max(...parts.map(j => daysFrom(j.updatedAt || started(j), today))), 'day')}` : 'None', tone: parts.length ? 'at' : 'ok', icon: 'box' },
      { label: 'Repeat faults', value: String(repeat), note: 'Same asset 3 times in 30 days', tone: repeat ? 'cr' : 'ok', icon: 'refresh' },
    ];
  }, [tab, data.jobs, today, now]);

  const report: Report = {
    title: 'Work orders', headers: ['Work order', 'Job', 'Asset', 'Type', 'Priority', 'Assigned to', 'Due', 'Parts (AED)', 'Total (AED)', 'Status'],
    rows: data.jobs.map(j => [refOf(j), text(j.title), page.nameOf(j.assetId, j.assetName), jobType(j), priorityOf(j), text(j.assignedTo), day(j.dueDate), num(j.partsCost), costOf(j), jobStage(j)]),
  };
  const buttons = [
    { label: 'Scan a tag', icon: 'qr' as const, run: desk.scan },
    { label: 'Spare parts store', icon: 'box' as const, run: () => setStore(true) },
    ...(page.staff ? [{ label: 'Raise work order', icon: 'plus' as const, primary: true, run: () => goDesk('work-orders', { view: 'table', new: '1' }) }] : []),
  ];
  return (
    <DeskPage page="work-orders" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={<>{desk.windows}{store ? <PartsWindow page={page} ask={desk.ask} onClose={() => setStore(false)} /> : null}</>}>
      {tab === 'tech' ? <TechTab desk={desk} /> : tab === 'parts' ? <PartsTab desk={desk} openStore={() => setStore(true)} /> : <BoardTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Questions that change a job ───────────────────────────────────────── */

const done = (result: Saved, say: string): Saved => result.error ? result : { message: say };

function assign({ assets: page, ask }: Desk, job: Row) {
  ask({
    title: `Who does ${refOf(job)}?`, submit: 'Assign', note: `${text(job.title)} · ${page.nameOf(job.assetId, job.assetName)}. The person is told.`,
    fields: [{ name: 'assignedTo', label: 'Assign to', kind: 'select', options: page.people, required: true }], initial: { assignedTo: text(job.assignedTo) },
    onSave: async v => done(await page.save('work-orders', { action: 'assign', id: job.id, assignedTo: v.assignedTo }), `${refOf(job)} assigned to ${v.assignedTo}`),
  });
}
function usePart({ assets: page, ask }: Desk, job: Row) {
  const shelf = page.data.parts.filter(p => p.status !== 'Stopped' && num(p.qty) > 0);
  const label = (p: Row) => `${partLabel(p)} · ${num(p.qty)} left`;
  ask({
    title: `Use a part on ${refOf(job)}`, submit: 'Take it from the shelf', note: 'The part leaves the store against this job, and its price is added to the job.',
    fields: [{ name: 'part', label: 'Part', kind: 'select', options: shelf.map(label), required: true }, { name: 'qty', label: 'How many', kind: 'number', required: true }],
    onSave: async v => { const part = shelf.find(p => label(p) === v.part); if (!part) return { error: 'Choose a part that is on the shelf.' }; return done(await page.save('work-orders', { action: 'use-part', id: job.id, partId: part.id, qty: v.qty }), `${v.qty} × ${text(part.name)} used on ${refOf(job)}`); },
  });
}
function waitPart({ assets: page, ask }: Desk, job: Row) {
  ask({
    title: `${refOf(job)} waits for a part`, submit: 'Save', note: 'The job moves to Waiting for parts. When the part is received in the store, the person is told.',
    fields: [{ name: 'part', label: 'Which part', required: true }, { name: 'due', label: 'Expected on', kind: 'date', required: true }],
    onSave: async v => done(await page.save('work-orders', { action: 'parts', id: job.id, ...v }), `${refOf(job)} waits for ${v.part}`),
  });
}
function finish({ assets: page, ask }: Desk, job: Row) {
  const repair = jobType(job) === JOB_TYPES[0];
  const parts = partsTotal(list<UsedPart>(job.partsUsed));
  const fields: FormField[] = [
    { name: 'resolution', label: 'What was done', kind: 'textarea', required: true, wide: true }, { name: 'cost', label: 'Other cost: outside work, garage (AED)', kind: 'money' }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS },
    ...(repair ? [{ name: 'symptom', label: 'What it did', kind: 'select', options: SYMPTOMS }, { name: 'cause', label: 'Cause', kind: 'select', options: CAUSES }, { name: 'remedy', label: 'Fix', kind: 'select', options: REMEDIES }] as FormField[] : []),
    { name: 'photos', label: 'Photo after the work', kind: 'file' },
  ];
  ask({
    title: `Finish ${refOf(job)}`, submit: 'Mark done', note: `Parts already on the job: ${money(parts)}. A total above ${money(REPAIR_LIMIT)} needs an approval first. The asset goes back in use unless another job or a failed check keeps it out.`,
    fields, onSave: async v => done(await page.save('work-orders', { action: 'done', id: job.id, ...v }), `${refOf(job)} done`),
  });
}

/* ── Repair board and week plan ────────────────────────────────────────── */

function BoardTab({ desk }: { desk: Desk }) {
  const { assets: page, actions } = desk;
  const { data, today } = page;
  const open = (j: Row) => actions('work-orders', text(j.id));
  const place = (j: Row) => { const a = page.asset(j.assetId); return a ? placeText(placeOf(a.location)) || page.nameOf(j.assetId, j.assetName) : text(j.assetName); };
  const card = (j: Row): BoardCard => {
    const stage = jobStage(j);
    const late = jobLate(j, today);
    const waiting = stage === 'Waiting for parts';
    const pill = stage === 'Done' ? `Done ${dayText(j.doneAt || j.completedDate)}` : stage === FAULT ? priorityOf(j) : waiting ? (j.partsDue ? (day(j.partsDue) <= today ? 'Part due now' : `Part ${dayText(j.partsDue)}`) : 'No date') : late ? `Late ${plural(daysFrom(j.dueDate, today), 'day')}` : j.dueDate ? (day(j.dueDate) === today ? 'Today' : dayText(j.dueDate)) : priorityOf(j);
    const tone: Tone = stage === FAULT ? PRIORITY_TONE[priorityOf(j)] ?? 'nu' : late || waiting ? 'cr' : stage === 'Done' ? 'ok' : 'at';
    return { key: text(j.id), code: refOf(j), title: text(j.title) || 'Work order', text: waiting ? text(j.partsNote) || place(j) : `${page.nameOf(j.assetId, j.assetName)} · ${place(j)}`, mark: text(j.assignedTo) ? initials(text(j.assignedTo)) : undefined, pill, tone, run: () => open(j) };
  };
  const rank = (j: Row) => [FAULT].includes(jobStage(j)) ? 0 : 1;
  const columns = COLUMNS.map(c => ({ label: c.label, tone: c.tone, empty: c.empty, cards: data.jobs.filter(j => c.stages.includes(jobStage(j))).sort((a, b) => rank(a) - rank(b) || text(a.dueDate || '9').localeCompare(text(b.dueDate || '9'))).map(card) }));

  // Two or more open jobs on one asset: often the same fault told twice.
  const twice = useMemo(() => {
    const byAsset = new Map<string, Row[]>();
    data.jobs.filter(jobOpen).forEach(j => byAsset.set(text(j.assetId), [...(byAsset.get(text(j.assetId)) || []), j]));
    return [...byAsset].filter(([, jobs]) => jobs.length > 1).sort((a, b) => b[1].length - a[1].length);
  }, [data.jobs]);
  const nobody = data.jobs.filter(j => jobOpen(j) && jobStage(j) !== FAULT && !text(j.assignedTo)).sort((a, b) => text(a.dueDate).localeCompare(text(b.dueDate)));
  const late = data.jobs.filter(j => jobLate(j, today) && jobStage(j) !== FAULT).sort((a, b) => text(a.dueDate).localeCompare(text(b.dueDate)));

  const week = Array.from({ length: 7 }, (_, i) => plusDays(today, i));
  const people = useMemo(() => {
    const names = new Map<string, Row[]>();
    data.jobs.filter(j => jobOpen(j) && jobStage(j) !== FAULT && text(j.assignedTo)).forEach(j => names.set(text(j.assignedTo), [...(names.get(text(j.assignedTo)) || []), j]));
    return [...names].map(([name, jobs]) => ({ name, jobs, week: jobs.filter(j => day(j.dueDate) && day(j.dueDate) <= week[6]), late: jobs.filter(j => jobLate(j, today)).length })).sort((a, b) => b.week.length - a.week.length);
  }, [data.jobs, today, week]);
  const busiest = Math.max(1, ...people.map(p => p.week.length));

  return <>
    <Section>Repair board</Section>
    <Grid>
      <Card icon="kanban" title="Repair board" sub="Press a card to open the job and move it to the next step" span="s12">
        {data.jobs.some(jobOpen) || columns[3].cards.length ? <Board columns={columns} max={5} /> : <p className="zz-note">No open work order. A fault reported by scanning a QR code comes here first.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="refresh" title="Is it the same fault?" sub="Open jobs on one asset, told more than once" span="s6">
        <List empty="No asset has two open jobs." items={twice.slice(0, 6).map(([id, jobs]): ListItem => ({
          key: id, icon: 'alert', tone: 'at', title: page.nameOf(id, jobs[0].assetName), text: jobs.map(j => `${refOf(j)} “${text(j.title)}” ${dayText(started(j))}`).join(' · '), pill: plural(jobs.length, 'job'), action: 'Open the first', onAction: () => open(jobs[0]),
        }))} />
        {twice.length ? <Tip title="Same asset, more than one job">One work order is often enough. Open each one and reject the fault report that repeats it, with the reason.</Tip> : null}
      </Card>
      <Card icon="alert" title="Late jobs" sub="Past the date they should be finished" span="s6">
        <List empty="No job is late." items={late.slice(0, 8).map((j): ListItem => ({ key: text(j.id), icon: 'clock', tone: 'cr', title: `${refOf(j)} · ${text(j.title)}`, text: `${page.nameOf(j.assetId, j.assetName)} · ${text(j.assignedTo) || 'Nobody yet'} · due ${dayText(j.dueDate)}`, pill: plural(daysFrom(j.dueDate, today), 'day'), run: () => open(j) }))} />
      </Card>
    </Grid>
    <Section>Week plan</Section>
    <Grid>
      <Card icon="users" title={`Who has room, ${dayText(week[0])} to ${dayText(week[6])}`} sub="Open jobs of each person that are due in the next 7 days" span="s12">
        {people.length ? <div className="zz-cap">{people.map(p => (
          <article key={p.name}><Ring share={p.week.length / busiest * 100} tone={p.late ? 'cr' : p.week.length === busiest && p.week.length > 1 ? 'at' : 'ok'}><b>{p.week.length}</b></Ring>
            <div><b>{p.name}</b><small>{plural(p.jobs.length, 'open job')}{p.late ? ` · ${p.late} late` : ''}</small><Pill tone={p.late ? 'cr' : p.week.length === busiest && p.week.length > 1 ? 'at' : 'ok'}>{p.late ? 'Has late jobs' : p.week.length === busiest && p.week.length > 1 ? 'Busiest' : 'Has room'}</Pill></div></article>
        ))}</div> : <p className="zz-note">No open job has a person yet.</p>}
        {people.length ? <div className="zz-scroll" style={{ marginTop: 14 }}><div className="ax-gw" style={{ '--n': 7, '--w': '150px', '--cw': '96px' } as CSSProperties}><div>
          <div className="ax-gd"><span />{week.map(d => <b key={d} className={d === today ? 'on' : ''}>{short(d)}</b>)}</div>
          {people.map(p => {
            const byDay = week.map(d => p.jobs.filter(j => day(j.dueDate) === d || (d === today && jobLate(j, today))));
            return (
              <div key={p.name} className="ax-gr"><div><b>{p.name}</b><small>{plural(p.week.length, 'job')} this week</small></div>
                <div className="ax-gt" style={{ '--d': 7 } as CSSProperties}>{byDay.map((jobs, i) => jobs.length ? <i key={i} className={jobs.some(j => jobLate(j, today)) ? 'at' : ''} style={{ insetInlineStart: `${i / 7 * 100}%`, width: `${100 / 7}%` }} title={jobs.map(j => `${refOf(j)} · ${text(j.title)}`).join('\n')} tabIndex={0} role="button" onClick={() => open(jobs[0])} onKeyDown={e => { if (e.key === 'Enter') open(jobs[0]); }}>{jobs.length > 1 ? `${jobs.length} jobs` : refOf(jobs[0])}</i> : null)}</div>
              </div>
            );
          })}
          <div className="hx-c" style={{ marginTop: 10 }}><span><i className="hx-dot in" />Due that day</span><span><i className="hx-dot at" />Late, shown today</span></div>
        </div></div></div> : null}
      </Card>
    </Grid>
    <Grid>
      <Card icon="user" title="Jobs without a person" sub="They wait until somebody is chosen" span="s12">
        <List empty="Every open job has a person." items={nobody.slice(0, 10).map((j): ListItem => ({
          key: text(j.id), icon: 'tool', tone: PRIORITY_TONE[priorityOf(j)] ?? 'nu', title: `${refOf(j)} · ${text(j.title)}`, text: `${page.nameOf(j.assetId, j.assetName)} · ${priorityOf(j)}${j.dueDate ? ` · due ${dayText(j.dueDate)}` : ''}`, pill: jobLate(j, today) ? 'Late' : priorityOf(j),
          ...(page.staff ? { action: 'Choose a person', primary: ['High', PRIORITIES[3]].includes(priorityOf(j)), onAction: () => assign(desk, j) } : {}), run: () => open(j),
        }))} />
        {nobody.length && !page.staff ? <Tip title="The Assets team chooses">Only the Assets team gives a job to a person.</Tip> : null}
      </Card>
    </Grid>
  </>;
}

/* ── Technician jobs and cost per job ──────────────────────────────────── */

function TechTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, confirm } = desk;
  const { data, today } = page;
  const mine = useMemo(() => {
    const names = new Map<string, Row[]>();
    data.jobs.filter(j => jobOpen(j) && jobStage(j) !== FAULT && text(j.assignedTo)).forEach(j => names.set(text(j.assignedTo), [...(names.get(text(j.assignedTo)) || []), j]));
    return names;
  }, [data.jobs]);
  const names = [...mine.keys()].sort((a, b) => (mine.get(b)!.length - mine.get(a)!.length) || a.localeCompare(b));
  const [who, setWho] = useState('');
  const person = who || names.find(n => page.isMe(n)) || names[0] || '';
  const jobs = (mine.get(person) || []).sort((a, b) => Number(jobStage(b) === 'In progress') - Number(jobStage(a) === 'In progress') || text(a.dueDate || '9').localeCompare(text(b.dueDate || '9')));
  const [pick, setPick] = useState('');
  const job = jobs.find(j => j.id === pick) || jobs[0];
  const may = page.staff || (job && page.isMe(job.assignedTo));

  const used = job ? list<UsedPart>(job.partsUsed) : [];
  // Only a job made from a plan has steps; any other job has the problem as it was told.
  const steps = job && (job.planId || text(job.description).includes('\n')) ? text(job.description).split('\n').map(s => s.replace(/^[-•\d.)\s]+/, '').trim()).filter(Boolean) : [];
  const stage = job ? jobStage(job) : '';
  const days = job && text(job.startedDate) ? daysFrom(job.startedDate, today) : null;
  const rows: MiniRow[] = jobs.map(j => ({
    key: text(j.id), words: `${refOf(j)} ${text(j.title)} ${page.nameOf(j.assetId, j.assetName)}`, run: () => setPick(text(j.id)),
    cells: [j.dueDate ? dayText(j.dueDate) : '—', refOf(j), <span key="t">{text(j.title)}<small style={{ display: 'block', color: 'var(--mu)' }}>{page.nameOf(j.assetId, j.assetName)}</small></span>, (() => { const a = page.asset(j.assetId); return a ? placeText(placeOf(a.location)) || '—' : '—'; })(),
      <Pill key="s" tone={jobLate(j, today) ? 'cr' : jobStage(j) === 'In progress' ? 'at' : jobStage(j) === 'Waiting for parts' ? 'cr' : 'nu'}>{jobLate(j, today) ? 'Late' : j.id === job?.id ? 'Open here' : jobStage(j)}</Pill>],
  }));

  // Cost: jobs started or finished this month.
  const month = today.slice(0, 7);
  const monthJobs = data.jobs.filter(j => jobStage(j) !== 'Rejected' && (started(j).startsWith(month) || text(j.doneAt).startsWith(month)) && costOf(j) > 0).sort((a, b) => costOf(b) - costOf(a));
  const top = monthJobs.slice(0, 6);
  const tallest = Math.max(1, ...top.map(costOf));
  const thirty = useMemo(() => {
    const byAsset = new Map<string, Row[]>();
    data.jobs.filter(j => jobStage(j) !== 'Rejected' && costOf(j) > 0 && daysFrom(text(j.doneAt) || started(j), today) <= 30).forEach(j => byAsset.set(text(j.assetId), [...(byAsset.get(text(j.assetId)) || []), j]));
    return [...byAsset].map(([id, list]) => ({ id, jobs: list, total: sum(list, costOf) })).sort((a, b) => b.total - a.total)[0];
  }, [data.jobs, today]);

  return <>
    <Section>Technician jobs</Section>
    <div className="zz-flt" style={{ marginBottom: 12 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>Jobs of
        <select value={person} onChange={e => { setWho(e.target.value); setPick(''); }} aria-label="Whose jobs" style={{ font: 'inherit', fontSize: 13, border: '1px solid #E6E2D6', borderRadius: 10, padding: '6px 8px', background: '#fff' }}>
          {names.length ? names.map(n => <option key={n} value={n}>{n} · {plural(mine.get(n)!.length, 'job')}</option>) : <option value="">Nobody has an open job</option>}
        </select>
      </label>
    </div>
    <Grid>
      {job ? <Card icon="tool" title={`Job ${refOf(job)} · ${page.nameOf(job.assetId, job.assetName)}, ${text(job.title)}`} sub={`${text(job.assignedTo)} · ${stage}${text(job.startedDate) ? ` · started ${dayText(job.startedDate)}` : ''}`} span="s12" side={<Pill tone={jobLate(job, today) ? 'cr' : 'at'}>{jobLate(job, today) ? 'Late' : stage}</Pill>}>
        <div className="zz-job">
          <div className="zz-tm"><small>{days === null ? 'Not started' : 'Working for'}</small><b>{days === null ? '—' : plural(days, 'day')}</b><small>{job.dueDate ? `Promise: done on ${dayText(job.dueDate)}` : 'No date given'}</small><small>{priorityOf(job)} priority</small></div>
          <div>
            {!steps.length && job && text(job.description) ? <Facts rows={[['Problem', text(job.description)]]} /> : null}
            {steps.length ? <ol className="ax-ck">{steps.map((s, i) => <li key={i} className={i === 0 && stage === 'In progress' ? 'now' : ''}><b>{s}</b><small>Step {i + 1}</small></li>)}</ol> : null}
            <h4 className="ax-h">Parts used</h4>
            <Facts rows={[...used.map((p, i): [string, string] => [`${i + 1}. ${p.name}`, `${p.qty} ${text(p.unit).toLowerCase()} · ${money(num(p.qty) * num(p.cost))}`]), ['Total so far', `${money(partsTotal(used))} parts${text(job.coverText) ? ' · covered by warranty: claim, do not pay' : ''}`]]} />
            {may ? <Actions>
              {['Open', 'Assigned'].includes(stage) ? <Btn label="Start the job" primary run={() => confirm({ title: `Start ${refOf(job)}`, text: `${text(job.title)} on ${page.nameOf(job.assetId, job.assetName)} moves to In progress, with today as its start.`, yes: 'Start', run: () => page.save('work-orders', { action: 'start', id: job.id }, `${refOf(job)} started`) })} /> : null}
              {['In progress', 'Waiting for parts', 'Assigned', 'Open'].includes(stage) ? <Btn label="Finish" primary={stage === 'In progress'} run={() => finish(desk, job)} /> : null}
              <Btn label="Add a part" run={() => usePart(desk, job)} />
              {stage !== 'Waiting for parts' ? <Btn label="Waiting for a part" run={() => waitPart(desk, job)} /> : null}
              <Btn label="Open the full job" run={() => actions('work-orders', text(job.id))} />
            </Actions> : <Tip title="Only the person on the job or the Assets team">You can read the job. The person on it, or the Assets team, moves it on.</Tip>}
          </div>
        </div>
      </Card> : <Card icon="tool" title="No open job" sub="Jobs given to a person show here" span="s12"><p className="zz-note">Choose a person on the repair board first.</p></Card>}
    </Grid>
    <Grid>
      <Card icon="list" title={person ? `Open jobs, ${person}` : 'Open jobs'} sub="Press a row to open it above" span="s12">
        <MiniTable head={[{ label: 'Due' }, { label: 'Job' }, { label: 'What' }, { label: 'Where' }, { label: 'Status' }]} rows={rows} empty="This person has no open job." />
      </Card>
    </Grid>
    <Section>Cost per job</Section>
    <Grid>
      <Card icon="coins" title="Cost of each job" sub={`Parts and other work, ${new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}. Totals for the year are in Reports`} span="s12">
        {top.length ? <>
          <div className="zz-stack">{top.map(j => { const parts = num(j.partsCost); const other = jobDone(j) ? otherCost(j) : 0; return (
            <article key={text(j.id)}><b>{money(costOf(j))}</b><div className="col"><i className="p" style={{ height: Math.round(parts / tallest * 90) }} /><i className="l" style={{ height: Math.round(other / tallest * 90) }} /></div><span>{refOf(j)} · {page.nameOf(j.assetId, j.assetName)}</span><small>{text(j.coverText) ? 'Covered: claim it' : jobDone(j) ? 'Finished' : 'Still open'}</small></article>
          ); })}</div>
          <div className="zz-gk"><span><i style={{ background: '#C87A45' }} />Parts</span><span><i style={{ background: '#8f4718' }} />Other work and garage</span></div>
        </> : <p className="zz-note">No job has a cost this month yet.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="scale" title="Small bills, one big cost" sub={thirty ? `${page.nameOf(thirty.id)}, all jobs in 30 days` : 'All jobs of one asset in 30 days'} span="s6">
        {thirty ? <>
          {thirty.jobs.map(j => <div key={text(j.id)} className="dk-hb1"><span>{refOf(j)} · {text(j.title)}</span><i className="dk-pb ok"><i style={{ width: `${Math.max(2, costOf(j) / thirty.total * 100)}%` }} /></i><b>{money(costOf(j))}</b></div>)}
          <div className="ax-sum"><small>Together</small><b className="ax-tt">{money(thirty.total)}</b></div>
          {thirty.total > REPAIR_LIMIT ? <Tip tone="at" title={`More than ${money(REPAIR_LIMIT)} in 30 days`}>Each bill alone was small. Think about whether to repair it again or replace it.</Tip> : <Tip title="Below the limit">Together it is below {money(REPAIR_LIMIT)}.</Tip>}
        </> : <p className="zz-note">No asset had a job with a cost in the last 30 days.</p>}
      </Card>
      <Card icon="receipt" title="What did a repair really cost?" sub={monthJobs.find(jobDone) ? `${refOf(monthJobs.find(jobDone)!)} · ${text(monthJobs.find(jobDone)!.title)}` : 'The biggest finished job of the month'} span="s6">
        {(() => { const j = monthJobs.find(jobDone); if (!j) return <p className="zz-note">No job with a cost was finished this month.</p>; return <>
          <Facts rows={[['Parts from the store', money(num(j.partsCost))], ['Other work and garage', money(otherCost(j))], [`${page.nameOf(j.assetId, j.assetName)} stood still`, outText(num(j.downtimeHours))], ['Warranty', text(j.coverText) ? 'Covered: claim it' : 'Not covered']]} />
          <div className="ax-sum"><small>Our cost</small><b className="ax-tt">{money(jobCost(j))}</b></div>
        </>; })()}
      </Card>
    </Grid>
    <Grid>
      <Card icon="list" title="Jobs this month" sub="Each job with parts, other work and the total" span="s12">
        <MiniTable head={[{ label: 'Job' }, { label: 'Item' }, { label: 'Parts', num: true }, { label: 'Other work', num: true }, { label: 'Total', num: true }, { label: 'Warranty' }, { label: 'Status' }]} empty="No job has a cost this month yet."
          rows={monthJobs.map(j => ({ key: text(j.id), words: `${refOf(j)} ${page.nameOf(j.assetId, j.assetName)}`, run: () => actions('work-orders', text(j.id)), cells: [refOf(j), page.nameOf(j.assetId, j.assetName), money(num(j.partsCost)), money(jobDone(j) ? otherCost(j) : 0), money(costOf(j)), text(j.coverText) ? 'Covered' : 'No', jobStage(j)] }))} />
      </Card>
    </Grid>
  </>;
}

/* ── Spare parts ───────────────────────────────────────────────────────── */

function PartsTab({ desk, openStore }: { desk: Desk; openStore: () => void }) {
  const { assets: page, actions, ask } = desk;
  const { data, today } = page;
  const kept = data.parts.filter(p => p.status !== 'Stopped');
  const bins = [...kept].sort((a, b) => Number(partToBuy(b)) - Number(partToBuy(a)) || text(a.name).localeCompare(text(b.name)));
  const buy = kept.filter(partToBuy);
  const coming = data.jobs.filter(j => jobStage(j) === 'Waiting for parts').sort((a, b) => text(a.partsDue || '9').localeCompare(text(b.partsDue || '9')));
  const working = data.jobs.filter(j => jobOpen(j) && ['Assigned', 'In progress', 'Waiting for parts'].includes(jobStage(j)));
  const byId = new Map(data.parts.map(p => [text(p.id), p]));
  const moves = [...data.partMoves].sort((a, b) => text(b.at).localeCompare(text(a.at)));
  const need = (p: Row) => Math.max(0, num(p.minimum) * 2 - num(p.qty));
  const receive = () => {
    const label = (p: Row) => `${partLabel(p)} · ${num(p.qty)} now`;
    ask({
      title: 'Receive parts', submit: 'Put on the shelf', note: 'The stock goes up, the price of one is averaged, and anyone whose job waits for this part is told.',
      fields: [{ name: 'part', label: 'Part', kind: 'select', options: kept.map(label), required: true }, { name: 'qty', label: 'How many came', kind: 'number', required: true }, { name: 'cost', label: 'Price of one (AED)', kind: 'money', required: true }, { name: 'note', label: 'Delivery note or order' }],
      onSave: async v => { const part = kept.find(p => label(p) === v.part); if (!part) return { error: 'Choose the part.' }; return done(await page.save('parts', { action: 'receive', id: part.id, qty: v.qty, cost: v.cost, note: v.note }), `${v.qty} × ${text(part.name)} received`); },
    });
  };
  return <>
    <Section>Parts stock</Section>
    <Grid>
      <Card icon="box" title="Parts bins" sub="The dashed line is the minimum. At or below it, the part is on the buying list" span="s12">
        {bins.length ? <div className="zz-bins">{bins.slice(0, 18).map(p => { const top = Math.max(num(p.qty), num(p.minimum) * 2, 1); return (
          <article key={text(p.id)}><div className={`zz-bin ${partToBuy(p) ? 'cr' : ''}`} style={{ '--min': `${Math.round(num(p.minimum) / top * 100)}%` } as CSSProperties}><i style={{ height: `${Math.round(num(p.qty) / top * 100)}%` }} /></div><b>{text(p.name)}</b><small>{num(p.qty).toLocaleString('en-US')} left{num(p.minimum) ? ` · min ${num(p.minimum)}` : ''}{text(p.place) ? ` · ${text(p.place)}` : ''}</small></article>
        ); })}</div> : <p className="zz-note">No spare part is kept yet. Add the parts in the store.</p>}
        {bins.length > 18 ? <p className="zz-note">{bins.length - 18} more parts are in the store.</p> : null}
        <Actions>{page.staff && kept.length ? <Btn label="Receive parts" primary run={receive} /> : null}<Btn label="Open the store" run={openStore} /></Actions>
      </Card>
    </Grid>
    <Grid>
      <Card icon="truck" title="On the way" sub="Jobs start again when the part is here" span="s6">
        <List empty="No job waits for a part." items={coming.map((j): ListItem => { const left = j.partsDue ? daysFrom(today, j.partsDue) : null; return { key: text(j.id), icon: 'box', tone: left !== null && left < 0 ? 'cr' : 'at', title: text(j.partsNote) || 'A part', text: `${refOf(j)} · ${page.nameOf(j.assetId, j.assetName)}${j.partsDue ? ` · comes ${dayText(j.partsDue)}` : ''}`, pill: left === null ? 'No date' : left < 0 ? `${plural(-left, 'day')} late` : left === 0 ? 'Today' : plural(left, 'day'), run: () => actions('work-orders', text(j.id)) }; })} />
        {coming.length ? <Tip title="When it is received in the store">The person on the job is told that the part is here.</Tip> : null}
      </Card>
      <Card icon="cart" title="What to order now" sub="At or below the minimum. The amount brings it to twice the minimum" span="s6">
        {buy.length ? <>
          {buy.map(p => <div key={text(p.id)} className="dk-hb1"><span>{text(p.name)}</span><i className={`dk-pb ${num(p.qty) <= 0 ? 'cr' : 'at'}`}><i style={{ width: `${Math.max(2, num(p.qty) / Math.max(1, num(p.minimum) * 2) * 100)}%` }} /></i><b>{num(p.qty)} of {num(p.minimum) * 2} · order {need(p)}</b></div>)}
          <Tip title={`${plural(buy.length, 'part')} to order`}>About {money(sum(buy, p => need(p) * num(p.cost)))} at the last prices{[...new Set(buy.map(p => text(p.supplier)).filter(Boolean))].length ? `, from ${[...new Set(buy.map(p => text(p.supplier)).filter(Boolean))].join(', ')}` : ''}. Ask for them through a purchase request.</Tip>
        </> : <p className="zz-note">Every part is above its minimum.</p>}
      </Card>
    </Grid>
    <Section>Issue to jobs</Section>
    <Grid>
      <Card icon="tool" title="Issue parts to a job" sub="Parts leave the store only against a work order" span="s12">
        <List empty="No job is being worked on." items={working.slice(0, 12).map((j): ListItem => { const used = list<UsedPart>(j.partsUsed); return {
          key: text(j.id), icon: 'tool', tone: used.length ? 'ok' : 'at', title: `${refOf(j)} · ${text(j.title)}`, text: `${used.length ? used.map(p => `${text(p.name)} ${num(p.qty)}`).join(', ') : 'No part taken yet'} · ${text(j.assignedTo) || 'Nobody yet'}`, pill: used.length ? money(partsTotal(used)) : jobStage(j),
          ...(page.staff || page.isMe(j.assignedTo) ? { action: 'Issue a part', primary: !used.length, onAction: () => usePart(desk, j) } : {}), run: () => actions('work-orders', text(j.id)),
        }; })} />
      </Card>
    </Grid>
    <Section>Stock movements</Section>
    <Grid>
      <Card icon="history" title="Stock movements" sub="Every part in and out, with the job or delivery behind it" span="s12">
        {moves.length ? <div className="zz-mv">{moves.slice(0, 20).map(m => { const part = byId.get(text(m.partId)); const qty = num(m.qty); return (
          <div key={text(m.id)}><time>{dayText(m.at)}</time><div><b>{text(part?.name) || 'Part'}</b><small>{m.jobRef ? `To ${text(m.jobRef)} · ${text(m.assetName)}` : text(m.note) || text(m.type)} · {text(m.by)}</small></div><span className={qty < 0 ? 'out' : 'in'}>{qty > 0 ? '+' : '−'}{Math.abs(qty)}</span><span>{money(Math.abs(qty) * num(m.cost))}</span></div>
        ); })}</div> : <p className="zz-note">No part has moved yet.</p>}
      </Card>
    </Grid>
  </>;
}
