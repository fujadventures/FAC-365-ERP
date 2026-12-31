'use client';

import { useMemo, useState } from 'react';
import { Card, Facts } from '@/components/proto-v2/desk';
import type { Kpi } from '@/components/proto-v2/types';
import {
  assetStage, CATEGORIES, checkDue, countOpen, daysFrom, downtimeOf, groupOf, holderOf, isSafety, itemsOf, jobCost, jobDone, jobOpen, jobStage, lineStage, num, placeOf, placeText, REPORTS, reportTable, siteOf, text, type Row,
} from '@/lib/asset-rules';
import { downloadReportTable } from '@/lib/report-export';
import { esc, htmlTable, printPage } from '../../events/useEvents';
import { percent } from '../../marketing/useMarketing';
import { dayText, money, plural, stampText, sum } from '../../projects/shared';
import { outText, tagOf } from '../useAssets';
import { Actions, Btn, DeskPage, excel, Grid, List, MiniTable, Pill, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Reports & Insights: quick answers, the whole cost of each group, a report you make yourself and the audit folder. */

type Desk = ReturnType<typeof useDesk>;
const day = (value: unknown) => text(value).slice(0, 10);
const bar = (label: string, value: string, share: number, tone = 'ok') => <div key={label} className="dk-hb1"><span>{label}</span><i className={`dk-pb ${tone}`}><i style={{ width: `${Math.max(2, Math.min(100, share))}%` }} /></i><b>{value}</b></div>;

export default function ReportsDesk({ tab }: { tab: string }) {
  const desk = useDesk('reports');
  const { assets: page } = desk;
  const { data, today, live } = page;
  const year = today.slice(0, 4);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'answers') return undefined;
    const value = sum(live, a => num(a.purchaseCost));
    const book = sum(live, a => num(a.netBookValue));
    const care = sum(data.jobs.filter(j => jobDone(j) && text(j.completedDate).startsWith(year)), jobCost);
    const safety = live.filter(isSafety);
    const late = safety.filter(a => { const due = checkDue(a); return !!due && due < today; });
    const scheduled = data.schedules.filter(s => s.status === 'Scheduled').length;
    return [
      { label: 'Assets in the register', value: live.length.toLocaleString('en-US'), note: `${new Set(live.map(groupOf)).size} groups`, tone: 'in', icon: 'layers' },
      { label: 'Cost when bought', value: money(value), note: 'Every item in the register', tone: 'nu', icon: 'coins' },
      { label: 'Net book value', value: money(book), note: value ? `${percent(book, value)} of the cost` : 'No cost written', tone: 'nu', icon: 'receipt' },
      { label: `Care cost ${year}`, value: money(care), note: 'Finished repairs and services', tone: care ? 'at' : 'nu', icon: 'tool' },
      { label: 'Life-safety checks late', value: String(late.length), note: `${safety.length} life-safety items`, tone: late.length ? 'cr' : 'ok', icon: 'shield' },
      { label: 'Reports sent by themselves', value: String(scheduled), note: `${REPORTS.length} standard reports`, tone: 'nu', icon: 'mail' },
    ];
  }, [tab, live, data.jobs, data.schedules, today, year]);

  const report: Report = {
    title: 'Asset register', headers: ['Tag', 'Item', 'Group', 'Site', 'Holder', 'Cost (AED)', 'Net book value (AED)', 'Status'],
    rows: live.map(a => [tagOf(a), text(a.name), groupOf(a), siteOf(a), holderOf(a), num(a.purchaseCost), num(a.netBookValue), assetStage(a)]),
  };
  return (
    <DeskPage page="reports" tab={tab} assets={page} kpis={kpis} report={report} table windows={desk.windows}>
      {tab === 'cost' ? <CostTab desk={desk} /> : tab === 'builder' ? <BuilderTab desk={desk} /> : tab === 'audit' ? <AuditTab desk={desk} /> : <AnswersTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Answers ───────────────────────────────────────────────────────────── */

function AnswersTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset } = desk;
  const { data, today, live, now } = page;
  const month = today.slice(0, 7);
  const monthName = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const [ask, setAsk] = useState('cost');
  const byAsset = useMemo(() => {
    const m = new Map<string, number>();
    data.jobs.filter(j => jobStage(j) !== 'Rejected').forEach(j => m.set(text(j.assetId), (m.get(text(j.assetId)) || 0) + (jobDone(j) ? jobCost(j) : num(j.partsCost))));
    return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [data.jobs]);
  const out = live.filter(a => assetStage(a) === 'Issued');
  const late = live.filter(a => isSafety(a) && checkDue(a) && checkDue(a) < today);
  const count = data.counts.find(countOpen) || [...data.counts].sort((a, b) => text(b.createdAt).localeCompare(text(a.createdAt)))[0];
  const missing = count ? data.lines.filter(l => l.countId === count.id && lineStage(l, count) === 'Missing') : [];
  const QUESTIONS: { id: string; q: string; items: ListItem[]; empty: string }[] = [
    { id: 'cost', q: 'Which 5 assets cost the most to keep?', empty: 'No job has a cost yet.', items: byAsset.map(([id, v]): ListItem => ({ key: id, icon: 'coins', tone: 'at', title: page.nameOf(id), text: `${plural(data.jobs.filter(j => j.assetId === id).length, 'job')}`, pill: money(v), run: () => { const a = page.asset(id); if (a) openAsset(a); } })) },
    { id: 'out', q: 'What is out with people now?', empty: 'Nothing is out.', items: out.map((a): ListItem => ({ key: text(a.id), icon: 'users', tone: 'in', title: `${text(a.name)} · ${tagOf(a)}`, text: holderOf(a) || '—', run: () => openAsset(a) })) },
    { id: 'late', q: 'Which life-safety gear is late for its check?', empty: 'No life-safety check is late.', items: late.map((a): ListItem => ({ key: text(a.id), icon: 'shield', tone: 'cr', title: `${text(a.name)} · ${tagOf(a)}`, text: `Due ${dayText(checkDue(a))}`, pill: plural(daysFrom(checkDue(a), today), 'day'), run: () => openAsset(a) })) },
    { id: 'missing', q: 'What did the last count not find?', empty: count ? 'The last count found everything.' : 'No count yet.', items: missing.map((l): ListItem => { const a = page.asset(l.assetId) || {}; return { key: text(l.id), icon: 'search', tone: 'cr', title: `${text(a.name)} · ${tagOf(a)}`, text: `Expected at ${text(l.expectedAt)}`, pill: money(num(a.purchaseCost)) }; }) },
  ];
  const current = QUESTIONS.find(q => q.id === ask) || QUESTIONS[0];
  const jobsMonth = data.jobs.filter(j => text(j.createdAt || j.requestedDate).startsWith(month));
  const doneMonth = data.jobs.filter(j => jobDone(j) && text(j.completedDate).startsWith(month));
  const monthStart = Date.parse(`${month}-01T00:00:00+04:00`);
  const gm: [string, string][] = [
    ['Assets in the register', live.length.toLocaleString('en-US')], ['Cost when bought', money(sum(live, a => num(a.purchaseCost)))], ['Net book value', money(sum(live, a => num(a.netBookValue)))],
    ['New items this month', String(live.filter(a => text(a.createdAt).startsWith(month)).length)], ['Faults and jobs opened', String(jobsMonth.length)], ['Jobs finished', `${doneMonth.length} · ${money(sum(doneMonth, jobCost))}`],
    ['Time out of use because of jobs', outText(sum(data.jobs, j => downtimeOf(j, now, monthStart)))], ['Life-safety checks late', String(late.length)], ['Out with people now', String(out.length)],
    ['Waiting for a decision', String(data.approvals.filter(a => a.status === 'Waiting').length)], ['Gone this month', String(data.disposals.filter(d => text(d.disposedOn || d.disposedAt).startsWith(month)).length)],
  ];
  const print = () => printPage(`Assets in ${monthName}`, `<h1>Assets in ${esc(monthName)}</h1>${htmlTable(['Measure', 'Value'], gm)}`);
  return <>
    <Grid>
      <Card icon="sparkle" title="Questions" sub="Press a question to see its answer from the records" span="s5">
        <List empty="" items={QUESTIONS.map((q): ListItem => ({ key: q.id, icon: 'search', tone: q.id === current.id ? 'ok' : 'nu', title: q.q, pill: String(q.items.length), ...(q.id === current.id ? {} : { action: 'Answer', onAction: () => setAsk(q.id) }) }))} />
      </Card>
      <Card icon="chart" title={current.q} sub="From the records, now" span="s7">
        <List empty={current.empty} max={8} items={current.items} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="file" title="The page for the General Manager" sub={`Assets in ${monthName}, on one page`} span="s12">
        <Facts rows={gm} />
        <Actions><Btn label="Print or save as PDF" primary run={print} /><Btn label="Excel" run={() => void excel({ title: `Assets in ${monthName}`, headers: ['Measure', 'Value'], rows: gm })} /></Actions>
      </Card>
    </Grid>
  </>;
}

/* ── Cost and use ──────────────────────────────────────────────────────── */

function CostTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset } = desk;
  const { data, today, live, now } = page;
  const year = today.slice(0, 4);
  const since = Date.parse(`${year}-01-01T00:00:00+04:00`);
  const groups = useMemo(() => {
    const m = new Map<string, { items: Row[]; bought: number; care: number; down: number; out: number }>();
    for (const a of live) { const g = groupOf(a); if (!m.has(g)) m.set(g, { items: [], bought: 0, care: 0, down: 0, out: 0 }); const x = m.get(g)!; x.items.push(a); if (text(a.purchaseDate).startsWith(year)) x.bought += num(a.purchaseCost); }
    for (const j of data.jobs) { const a = page.asset(j.assetId); if (!a) continue; const x = m.get(groupOf(a)); if (!x) continue; if (jobDone(j) && text(j.completedDate).startsWith(year)) x.care += jobCost(j); else if (jobOpen(j)) x.care += num(j.partsCost); x.down += downtimeOf(j, now, since); }
    const from = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
    for (const r of data.requests) { if (text(r.requiredDate).slice(0, 10) < from || !['Issued', 'Returned'].includes(text(r.status))) continue; for (const it of itemsOf(r)) { const a = page.asset(it.assetId); const x = a && m.get(groupOf(a)); if (x) x.out++; } }
    return [...m].sort((a, b) => (b[1].bought + b[1].care) - (a[1].bought + a[1].care));
  }, [live, data.jobs, data.requests, page, year, now, since]);
  const topCost = Math.max(1, ...groups.map(([, g]) => g.bought + g.care));
  const topUse = Math.max(1, ...groups.map(([, g]) => g.out / Math.max(1, g.items.length)));
  const topDown = Math.max(1, ...groups.map(([, g]) => g.down));
  const used = new Set(data.requests.flatMap(r => itemsOf(r).map(i => i.assetId)));
  const idle = page.usable.filter(a => !used.has(text(a.id)) && !['Vehicles', 'Furniture', 'IT'].includes(groupOf(a)) && daysFrom(a.purchaseDate || a.createdAt, today) > 90);
  const idleGroups = new Map<string, Row[]>();
  idle.forEach(a => idleGroups.set(text(a.name), [...(idleGroups.get(text(a.name)) || []), a]));
  return <>
    <Section>Whole cost</Section>
    <Grid>
      <Card icon="coins" title={`Cost of each gear group, ${year}`} sub="Bought this year plus the care: repairs, services and parts" span="s7">
        {groups.length ? groups.map(([g, x]) => bar(g, `${money(x.bought + x.care)}${x.care ? ` · care ${money(x.care)}` : ''}`, (x.bought + x.care) / topCost * 100, x.care > x.bought && x.care ? 'at' : 'ok')) : <p className="zz-note">No asset yet.</p>}
      </Card>
      <Card icon="receipt" title="One item, four ways" sub="What a whole group costs to own" span="s5">
        {groups[0] ? (() => { const [g, x] = groups[0]; const cost = sum(x.items, a => num(a.purchaseCost)); const book = sum(x.items, a => num(a.netBookValue)); return <Facts rows={[['Group', `${g} · ${plural(x.items.length, 'item')}`], ['Cost when bought', money(cost)], ['Net book value now', money(book)], [`Care in ${year}`, money(x.care)], ['Care for each item', money(x.care / Math.max(1, x.items.length))]]} />; })() : <p className="zz-note">No asset yet.</p>}
      </Card>
    </Grid>
    <Section>How much we use it</Section>
    <Grid>
      <Card icon="chart" title="How often each group goes out" sub="Times handed out in the last 90 days, for each item of the group" span="s7">
        {groups.some(([, x]) => x.out) ? groups.filter(([, x]) => x.out).map(([g, x]) => bar(g, `${x.out} times · ${(x.out / Math.max(1, x.items.length)).toFixed(1)} each`, x.out / Math.max(1, x.items.length) / topUse * 100, 'ok')) : <p className="zz-note">Nothing was handed out through a request in the last 90 days.</p>}
      </Card>
      <Card icon="eye" title="Least used gear" sub="Never handed out through a request, bought more than 90 days ago" span="s5">
        <List empty="Every item of trip gear has been out." max={7} items={[...idleGroups].sort((a, b) => b[1].length - a[1].length).map(([name, items]): ListItem => ({ key: name, icon: 'box', tone: 'at', title: name, text: `${groupOf(items[0])} · ${money(sum(items, a => num(a.purchaseCost)))}`, pill: plural(items.length, 'item'), run: () => openAsset(items[0]) }))} />
        {idle.length ? <Tip title="Before buying more">Check these first. They may be enough, or they may be the wrong kind.</Tip> : null}
      </Card>
    </Grid>
    <Section>Downtime & lifecycle</Section>
    <Grid>
      <Card icon="clock" title={`Time out of use, ${year}`} sub="Days each group stood still because of a job" span="s12">
        {groups.some(([, x]) => x.down) ? groups.filter(([, x]) => x.down).sort((a, b) => b[1].down - a[1].down).map(([g, x]) => bar(g, outText(x.down), x.down / topDown * 100, 'at')) : <p className="zz-note">Nothing stood still because of a job this year.</p>}
      </Card>
    </Grid>
  </>;
}

/* ── Report builder and standard reports ───────────────────────────────── */

const COLUMNS: { id: string; label: string; value: (a: Row) => string | number }[] = [
  { id: 'tag', label: 'Tag', value: a => tagOf(a) }, { id: 'name', label: 'Item', value: a => text(a.name) }, { id: 'group', label: 'Group', value: a => groupOf(a) }, { id: 'activity', label: 'Activity', value: a => text(a.activity) },
  { id: 'site', label: 'Site', value: a => siteOf(a) }, { id: 'place', label: 'Place', value: a => placeText(placeOf(a.location)) }, { id: 'holder', label: 'Holder', value: a => holderOf(a) }, { id: 'status', label: 'Status', value: a => assetStage(a) },
  { id: 'condition', label: 'Condition', value: a => text(a.condition) }, { id: 'serial', label: 'Serial No.', value: a => text(a.serialNo) }, { id: 'supplier', label: 'Supplier', value: a => text(a.supplier) }, { id: 'invoice', label: 'Invoice No.', value: a => text(a.invoiceNo) },
  { id: 'bought', label: 'In-service date', value: a => day(a.purchaseDate) }, { id: 'cost', label: 'Current cost', value: a => num(a.purchaseCost) }, { id: 'book', label: 'Net book value', value: a => num(a.netBookValue) }, { id: 'check', label: 'Next check', value: a => checkDue(a) },
];

function BuilderTab({ desk }: { desk: Desk }) {
  const { assets: page, say } = desk;
  const { data, today, live, staff } = page;
  const [cols, setCols] = useState<string[]>(['tag', 'name', 'group', 'site', 'holder', 'cost', 'status']);
  const [group, setGroup] = useState('');
  const [site, setSite] = useState('');
  const [status, setStatus] = useState('');
  const rows = live.filter(a => (!group || groupOf(a) === group) && (!site || siteOf(a) === site) && (!status || assetStage(a) === status));
  const chosen = COLUMNS.filter(c => cols.includes(c.id));
  const statuses = [...new Set(live.map(assetStage))];
  const FIELD = { font: 'inherit', fontSize: 13, border: '1px solid #E6E2D6', borderRadius: 10, padding: '6px 8px', background: '#fff' } as const;
  const run = async (name: string) => {
    const r = REPORTS.find(x => x.name === name)!;
    const table = reportTable(r.name, { today, now: data.now, assets: data.assets, jobs: data.jobs, lines: data.lines, counts: data.counts });
    if (!table.rows.length) { say(`There is nothing to report yet in ${r.name}.`); return; }
    await downloadReportTable({ title: r.name, subtitle: `Assets · ${dayText(today)}`, orientation: 'landscape', ...table }, r.format === 'PDF' ? 'pdf' : 'xlsx', 'Assets');
    if (staff) await page.save('reports', { action: 'ran', report: r.name });
  };
  return <>
    <Section>Custom report builder</Section>
    <Grid>
      <Card icon="filter" title="Make your own report" sub="Choose the columns and the filters. The table below is the report" span="s12">
        <div className="zz-flt" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <select value={group} onChange={e => setGroup(e.target.value)} aria-label="Group" style={FIELD}><option value="">Every group</option>{CATEGORIES.filter(c => live.some(a => groupOf(a) === c)).map(c => <option key={c}>{c}</option>)}</select>
          <select value={site} onChange={e => setSite(e.target.value)} aria-label="Site" style={FIELD}><option value="">Every site</option>{page.sites.map(s => <option key={s}>{s}</option>)}</select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status" style={FIELD}><option value="">Every status</option>{statuses.map(s => <option key={s}>{s}</option>)}</select>
        </div>
        <div className="zz-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>{COLUMNS.map(c => (
          <button key={c.id} type="button" className={`btn btn-xs ${cols.includes(c.id) ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={cols.includes(c.id)} onClick={() => setCols(x => x.includes(c.id) ? x.filter(k => k !== c.id) : [...x, c.id])}>{c.label}</button>
        ))}</div>
        <MiniTable head={chosen.map(c => ({ label: c.label, num: ['cost', 'book'].includes(c.id) }))} empty="No item fits these filters." rows={rows.map(a => ({ key: text(a.id), words: `${text(a.name)} ${tagOf(a)}`, cells: chosen.map(c => { const v = c.value(a); return ['cost', 'book'].includes(c.id) ? money(num(v)) : v === '' ? '—' : String(v); }) }))} />
        <Actions>
          <Btn label={`Excel · ${plural(rows.length, 'row')}`} primary run={() => void excel({ title: 'My asset report', headers: chosen.map(c => c.label), rows: rows.map(a => chosen.map(c => c.value(a))) })} disabled={chosen.length && rows.length ? undefined : 'Choose at least one column and one row'} />
          <Btn label="PDF" run={() => printPage('My asset report', `<h1>My asset report</h1>${htmlTable(chosen.map(c => c.label), rows.map(a => chosen.map(c => c.value(a))))}`)} disabled={chosen.length && rows.length ? undefined : 'Choose at least one column and one row'} />
        </Actions>
      </Card>
    </Grid>
    <Section>Standard reports</Section>
    <Grid>
      <Card icon="list" title="Standard reports" sub="Made from the live records when you download them" span="s12">
        <List empty="" items={REPORTS.map((r): ListItem => { const s = data.schedules.find(x => x.report === r.name); return {
          key: r.name, icon: 'file', tone: s?.status === 'Scheduled' ? 'in' : 'nu', title: r.name, text: `${r.shows}${s?.ranAt ? ` · last run ${stampText(s.ranAt)}` : ''}${s?.status === 'Scheduled' ? ` · ${text(s.schedule)} to ${text(s.owner)}` : ''}`, pill: s?.status === 'Scheduled' ? text(s.schedule) : r.format, action: `Download ${r.format}`, onAction: () => void run(r.name),
        }; })} />
        <Tip title="To send a report by itself">Open the table view and press Schedule on the report.</Tip>
      </Card>
    </Grid>
  </>;
}

/* ── Audit folder ──────────────────────────────────────────────────────── */

function AuditTab({ desk }: { desk: Desk }) {
  const { assets: page } = desk;
  const { data, today, live } = page;
  const year = today.slice(0, 4);
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    live.forEach(a => m.set(groupOf(a), [...(m.get(groupOf(a)) || []), a]));
    return [...m].sort((a, b) => b[1].length - a[1].length);
  }, [live]);
  const share = (items: Row[], ok: (a: Row) => boolean) => items.length ? Math.round(items.filter(ok).length / items.length * 100) : 0;
  const photo = (a: Row) => page.filesOf(a.id).length > 0 || page.filesOf(a.batchId).length > 0;
  const invoice = (a: Row) => !!text(a.invoiceNo) || !!page.data.batches.find(b => b.id === a.batchId && text(b.invoiceNo));
  const placed = (a: Row) => !!siteOf(a);
  const checked = (a: Row) => { const due = checkDue(a); return !isSafety(a) || (!!due && due >= today); };
  const changes = data.history.slice(0, 25);
  const all = live.length;
  return <>
    <Grid>
      <Card icon="folder" title={`Audit folders for ${year}`} sub="For each group: how many items have their proof" span="s12">
        {groups.length ? <div className="zz-cert">{groups.slice(0, 10).map(([g, items]) => { const p = share(items, photo), i = share(items, invoice), c = share(items, checked); const worst = Math.min(p, i, c); return (
          <article key={g} className={worst < 50 ? 'cr' : worst < 90 ? 'at' : ''}><div className="zz-seal">{worst}%</div><b>{g}</b><small>{plural(items.length, 'item')} · photo {p}% · invoice {i}% · {isSafety(items[0]) ? `checked ${c}%` : `place ${share(items, placed)}%`}</small><Pill tone={worst >= 90 ? 'ok' : worst >= 50 ? 'at' : 'cr'}>{worst >= 90 ? 'Ready' : 'Proof missing'}</Pill></article>
        ); })}</div> : <p className="zz-note">No asset yet.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="checks" title="Ready for the audit" sub="The whole register" span="s5">
        {bar('Photo or delivery photo', percent(live.filter(photo).length, all), share(live, photo), share(live, photo) >= 90 ? 'ok' : 'at')}
        {bar('Invoice number', percent(live.filter(invoice).length, all), share(live, invoice), share(live, invoice) >= 90 ? 'ok' : 'at')}
        {bar('Site written', percent(live.filter(placed).length, all), share(live, placed), share(live, placed) >= 90 ? 'ok' : 'at')}
        {bar('Life-safety checked on time', percent(live.filter(a => isSafety(a) && checked(a)).length, live.filter(isSafety).length), share(live.filter(isSafety), checked), share(live.filter(isSafety), checked) >= 90 ? 'ok' : 'cr')}
        {bar('Joined to Finance', percent(live.filter(a => text(a.fixedAssetId)).length, all), share(live, a => !!text(a.fixedAssetId)), 'in')}
      </Card>
      <Card icon="history" title="Every change has a name" sub="The last changes, with who made them" span="s7">
        <List empty="No change is recorded yet." max={8} items={changes.map((h, i): ListItem => ({ key: `${text(h.recordId)}${i}`, icon: 'edit', tone: 'nu', title: `${text(h.action)}${text(h.field) ? ` · ${words(text(h.field))}` : ''}${recordName(page.nameOf(h.recordId, h.recordId))}`, text: `${page.person(h.actor)} · ${stampText(h.date)}${text(h.oldValue) || text(h.newValue) ? ` · ${text(h.oldValue) || 'empty'} to ${text(h.newValue) || 'empty'}` : text(h.reason) ? ` · ${text(h.reason)}` : ''}` }))} />
      </Card>
    </Grid>
  </>;
}
/** "replaceYear" reads as "Replace year". */
function words(field: string) {
  const spaced = field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** A record's name, but never a long internal id. */
function recordName(name: unknown) {
  const value = text(name);
  return !value || /^[A-Z]+-[0-9a-f]{8}-/i.test(value) || /^[0-9a-f-]{30,}$/i.test(value) ? '' : ` · ${value}`;
}

