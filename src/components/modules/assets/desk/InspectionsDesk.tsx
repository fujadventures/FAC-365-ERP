'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Card, Facts, Steps } from '@/components/proto-v2/desk';
import { FileField, pickedFiles } from '@/components/proto-v2/PageV2';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import { licenceState } from '@/lib/asset-care-rules';
import {
  assetStage, coverStage, coverType, daysFrom, inspectionStage, inspectionWaiting, isQuarantined, isSafety, jobDone, jobOpen, limitReached, plusDays, retired, text, type Answer, type Checklist, type Row,
} from '@/lib/asset-rules';
import { navigateTo } from '@/lib/erp-routes';
import { percent } from '../../marketing/useMarketing';
import { average, dayText, plural, type Saved } from '../../projects/shared';
import { tagOf } from '../useAssets';
import { Actions, Btn, DeskPage, goDesk, Grid, List, Pill, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Inspections & Safety: check it, photograph it and sign. A fail locks the item at once. */

type Desk = ReturnType<typeof useDesk>;
type Result = Answer['result'];
interface Given { result: Result; note?: string; photo?: string }
const day = (value: unknown) => text(value).slice(0, 10);
const refOf = (i: Row) => text(i.ref) || text(i.id);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const short = (date: string) => `${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8, 10))}`;
const finished = (i: Row, today: string) => ['Passed', 'Failed'].includes(inspectionStage(i, today));
const done = (result: Saved, say: string): Saved => result.error ? result : { message: say };
const FIELD = { font: 'inherit', fontSize: 13, border: '1px solid #E6E2D6', borderRadius: 10, padding: '6px 8px', background: '#fff' } as const;

export default function InspectionsDesk({ tab }: { tab: string }) {
  const desk = useDesk('inspections');
  const { assets: page } = desk;
  const { data, today } = page;

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'now') return undefined;
    const all = data.inspections;
    const safety = (i: Row) => { const a = page.asset(i.assetId); return !!a && isSafety(a); };
    const week = all.filter(i => inspectionWaiting(i) && day(i.date) >= today && day(i.date) <= plusDays(today, 6));
    const recent = all.filter(i => finished(i, today) && daysFrom(day(i.date), today) <= 90);
    const passed = recent.filter(i => inspectionStage(i, today) === 'Passed').length;
    const failed = all.filter(i => inspectionStage(i, today) === 'Failed' && day(i.date).startsWith(today.slice(0, 7)));
    const late = all.filter(i => inspectionStage(i, today) === 'Overdue');
    const proof = all.filter(i => finished(i, today));
    const photos = proof.filter(i => page.filesOf(i.id).length).length;
    const times = proof.map(i => i.startedAt && i.finishedAt ? (Date.parse(text(i.finishedAt)) - Date.parse(text(i.startedAt))) / 60000 : 0).filter(n => n > 0 && n < 480);
    return [
      { label: 'Due this week', value: String(week.length), note: `${week.filter(safety).length} life-safety`, tone: week.length ? 'in' : 'nu', icon: 'cal' },
      { label: 'Passed', value: percent(passed, recent.length), note: recent.length ? `${passed} of ${recent.length} in 90 days` : 'None finished in 90 days', tone: !recent.length ? 'nu' : passed / recent.length >= 0.9 ? 'ok' : 'at', icon: 'check' },
      { label: 'Failed this month', value: String(failed.length), note: failed.length ? 'Locked at once' : 'None', tone: failed.length ? 'cr' : 'ok', icon: 'x' },
      { label: 'Overdue', value: String(late.length), note: late.length ? `${late.filter(safety).length} life-safety, cannot be given out` : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock' },
      { label: 'Photo proof', value: percent(photos, proof.length), note: proof.length ? `${photos} of ${proof.length} finished checks` : 'None finished yet', tone: !proof.length ? 'nu' : photos === proof.length ? 'ok' : 'at', icon: 'camera' },
      { label: 'Average time', value: times.length ? `${Math.round(average(times))} min` : '—', note: 'Per inspection', tone: 'nu', icon: 'clock' },
    ];
  }, [tab, data.inspections, today, page]);

  const report: Report = {
    title: 'Inspections', headers: ['Inspection', 'Asset', 'Tag', 'Checklist', 'Inspector', 'Date', 'Result', 'Next', 'Status'],
    rows: data.inspections.map(i => { const a = page.asset(i.assetId); return [refOf(i), page.nameOf(i.assetId, i.assetName), a ? tagOf(a) : '', text(i.checklist), text(i.inspector), day(i.date), text(i.result), day(i.nextInspection), inspectionStage(i, today)]; }),
  };
  const buttons = page.staff ? [
    { label: 'Scan a tag', icon: 'qr' as const, run: desk.scan },
    { label: 'Book an inspection', icon: 'plus' as const, primary: true, run: () => book(desk) },
  ] : [{ label: 'Scan a tag', icon: 'qr' as const, run: desk.scan }];
  return (
    <DeskPage page="inspections" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'cage' ? <CageTab desk={desk} /> : tab === 'lists' ? <ListsTab desk={desk} /> : <NowTab desk={desk} />}
    </DeskPage>
  );
}

/** Books a check: the asset, its checklist, the day and the person. */
function book({ assets: page, ask }: Desk, asset?: Row, inspection?: Row, except = '') {
  const label = (a: Row) => `${text(a.name)} · ${tagOf(a)}`;
  const items = asset ? [asset] : page.usable;
  const date = inspection ? (day(inspection.date) < page.today ? page.today : day(inspection.date)) : page.today;
  ask({
    title: inspection ? `Choose another inspector for ${refOf(inspection)}` : asset ? `Book the check of ${text(asset.name)}` : 'Book an inspection', submit: inspection ? 'Save' : 'Book',
    note: inspection ? `${except} repaired it, so another person checks it.` : 'The inspector is told. The check is answered on the phone, with a photo of every fail.',
    fields: [
      ...(asset ? [] : [{ name: 'asset', label: 'Asset', kind: 'select' as const, options: items.map(label), required: true }]),
      { name: 'checklist', label: 'Checklist', kind: 'select', options: page.checklists.map(c => c.name), required: true },
      { name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'inspector', label: 'Inspector', kind: 'select', options: page.people.filter(p => p !== except), required: true },
    ],
    initial: { date, checklist: inspection ? page.checklists.find(c => c.id === (inspection.checklistId || inspection.templateId))?.name || '' : '', ...(asset ? { asset: label(asset) } : {}) },
    onSave: async v => {
      const a = asset || items.find(x => label(x) === v.asset);
      const c = page.checklists.find(x => x.name === v.checklist);
      if (!a || !c) return { error: 'Choose the asset and the checklist.' };
      return done(await page.save('inspections', { action: 'schedule', ...(inspection ? { id: inspection.id } : {}), assetId: a.id, checklistId: c.id, date: v.date, inspector: v.inspector }), `${text(a.name)} · ${c.name} on ${dayText(v.date)}`);
    },
  });
}

/* ── Check now and many at once ────────────────────────────────────────── */

function NowTab({ desk }: { desk: Desk }) {
  const { assets: page, query } = desk;
  const { data, today } = page;
  const listOf = (i: Row) => page.checklists.find(c => c.id === (i.checklistId || i.templateId));
  const waiting = useMemo(() => data.inspections.filter(i => inspectionWaiting(i) && listOf(i)).sort((a, b) => text(a.date).localeCompare(text(b.date))), [data.inspections, page.checklists]);
  const [pick, setPick] = useState(query.get('check') || '');
  const current = waiting.find(i => i.id === pick) || waiting.find(i => day(i.date) <= today) || waiting[0];
  const soon = waiting.filter(i => day(i.date) <= plusDays(today, 7));
  const locked = page.usable.filter(isQuarantined);

  // The person who repaired an item does not pass it.
  const second = useMemo(() => waiting.map(i => {
    const fixer = data.jobs.find(j => j.assetId === i.assetId && jobDone(j) && text(j.assignedTo) && text(j.assignedTo) === text(i.inspector) && daysFrom(text(j.doneAt) || text(j.completedDate), today) <= 60);
    return fixer ? { check: i, job: fixer } : null;
  }).filter((x): x is { check: Row; job: Row } => !!x), [waiting, data.jobs, today]);

  // New items with no check yet: they cannot be given out before their first one.
  const firstCheck = page.usable.filter(a => isSafety(a) && !data.inspections.some(i => i.assetId === a.id && (inspectionWaiting(i) || finished(i, today))) && !text(a.lastInspected));

  const week = Array.from({ length: 7 }, (_, i) => plusDays(today, i));
  const inspectors = useMemo(() => {
    const names = new Map<string, Row[]>();
    waiting.filter(i => day(i.date) <= week[6]).forEach(i => names.set(text(i.inspector) || 'Nobody', [...(names.get(text(i.inspector) || 'Nobody') || []), i]));
    return [...names].sort((a, b) => b[1].length - a[1].length);
  }, [waiting, week]);

  return <>
    <Section>Check now</Section>
    <Grid>
      {current ? <Runner key={text(current.id)} desk={desk} check={current} checklist={listOf(current)!} /> : <Card icon="shield" title="No check waits" sub="Book one with Book an inspection" span="s5"><p className="zz-note">Every booked check is finished.</p></Card>}
      <Card icon="cal" title="Due now and this week" sub="Press one to answer it here" span="s7">
        <List empty="No check is due in the next 7 days." max={8} items={soon.map((i): ListItem => {
          const stage = inspectionStage(i, today); const a = page.asset(i.assetId);
          return { key: text(i.id), icon: 'shield', tone: stage === 'Overdue' ? 'cr' : a && isSafety(a) ? 'at' : 'in', title: `${page.nameOf(i.assetId, i.assetName)}${a ? ` · ${tagOf(a)}` : ''}`, text: `${text(i.checklist)} · ${text(i.inspector) || 'Nobody'} · ${refOf(i)}`, pill: stage === 'Overdue' ? `Late ${plural(daysFrom(i.date, today), 'day')}` : day(i.date) === today ? 'Today' : dayText(i.date), action: i.id === current?.id ? 'Open above' : 'Check', primary: stage === 'Overdue' && i.id !== current?.id, onAction: () => setPick(text(i.id)) };
        })} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="users" title="A second person must look" sub="Whoever repaired an item does not pass it" span="s6">
        <List empty="No check is booked for the person who repaired the item." items={second.map(({ check, job }): ListItem => ({
          key: text(check.id), icon: 'user', tone: 'at', title: page.nameOf(check.assetId, check.assetName), text: `${text(job.assignedTo)} repaired it (${text(job.ref) || text(job.woNo)}) and is also its inspector`,
          ...(page.staff ? { action: 'Choose another', primary: true, onAction: () => book(desk, page.asset(check.assetId), check, text(job.assignedTo)) } : {}),
        }))} />
      </Card>
      <Card icon="lock" title="Locked: nobody can take these" sub="Until they pass a check again" span="s6">
        <List empty="Nothing is locked." max={5} items={locked.map((a): ListItem => ({ key: text(a.id), icon: 'lock', tone: limitReached(a) || retired(a, today) ? 'cr' : 'at', title: `${text(a.name)} · ${tagOf(a)}`, text: text(a.quarantineReason) || 'Locked', pill: limitReached(a) || retired(a, today) ? 'Retire' : 'Check', run: () => goDesk('inspections', { tab: 'cage' }) }))} />
      </Card>
    </Grid>
    <Section>Many at once</Section>
    <Grid>
      <Many desk={desk} waiting={waiting} listOf={listOf} />
      <Card icon="sparkle" title="New gear waits for its first check" sub="Life-safety gear is not given out before it" span="s4">
        <List empty="Every life-safety item has had or has booked a check." max={6} items={firstCheck.map((a): ListItem => ({ key: text(a.id), icon: 'shield', tone: 'cr', title: `${text(a.name)} · ${tagOf(a)}`, text: text(a.madeOn) ? `Made ${dayText(a.madeOn)}` : 'No made-on date from the maker', pill: 'First check', ...(page.staff ? { action: 'Book', primary: true, onAction: () => book(desk, a) } : {}) }))} />
        {firstCheck.length ? <Tip title="No check, no trip">The counter refuses life-safety gear whose check is missing or late.</Tip> : null}
      </Card>
    </Grid>
    <Grid>
      <Card icon="cal" title="This week" sub="Booked checks of each inspector" span="s12">
        {inspectors.length ? <div className="zz-scroll"><div className="ax-gw" style={{ '--n': 7, '--w': '150px', '--cw': '96px' } as CSSProperties}><div>
          <div className="ax-gd"><span />{week.map(d => <b key={d} className={d === today ? 'on' : ''}>{short(d)}</b>)}</div>
          {inspectors.map(([name, checks]) => {
            const byDay = week.map(d => checks.filter(i => day(i.date) === d || (d === today && day(i.date) < today)));
            return (
              <div key={name} className="ax-gr"><div><b>{name}</b><small>{plural(checks.length, 'check')}</small></div>
                <div className="ax-gt" style={{ '--d': 7 } as CSSProperties}>{byDay.map((list, n) => list.length ? <i key={n} className={list.some(i => day(i.date) < today) ? 'at' : ''} style={{ insetInlineStart: `${n / 7 * 100}%`, width: `${100 / 7}%` }} title={list.map(i => `${page.nameOf(i.assetId, i.assetName)} · ${text(i.checklist)}`).join('\n')} tabIndex={0} role="button" onClick={() => setPick(text(list[0].id))} onKeyDown={e => { if (e.key === 'Enter') setPick(text(list[0].id)); }}>{list.length > 1 ? `${list.length} checks` : page.nameOf(list[0].assetId, list[0].assetName)}</i> : null)}</div>
              </div>
            );
          })}
          <div className="hx-c" style={{ marginTop: 10 }}><span><i className="hx-dot in" />Booked</span><span><i className="hx-dot at" />Late, shown today</span></div>
        </div></div></div> : <p className="zz-note">No check is booked for the next 7 days.</p>}
      </Card>
    </Grid>
  </>;
}

/** One checklist, line by line, on the phone or the tablet. */
function Runner({ desk, check, checklist }: { desk: Desk; check: Row; checklist: Checklist }) {
  const { assets: page, say } = desk;
  const [given, setGiven] = useState<Record<string, Given>>({});
  const [photos, setPhotos] = useState('');
  const [findings, setFindings] = useState(text(check.findings));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const a = page.asset(check.assetId);
  const may = page.staff;
  const answered = checklist.items.filter(item => given[item]).length;
  const next = checklist.items.find(item => !given[item]);
  const fails = checklist.items.filter(item => given[item]?.result === 'Fail');
  const set = (item: string, patch: Partial<Given>) => setGiven(g => ({ ...g, [item]: { ...(g[item] ?? { result: 'Pass' as Result }), ...patch } }));
  const hasPhoto = pickedFiles(photos).length > 0 || page.filesOf(check.id).length > 0;
  const ready = answered === checklist.items.length && hasPhoto && fails.every(item => pickedFiles(given[item]?.photo).length);
  const send = async () => {
    setBusy(true); setError('');
    const answers = checklist.items.map(item => ({ item, result: given[item].result, note: given[item].note || '', photo: given[item].photo || '' }));
    const r = await page.save('inspections', { action: 'finish', id: check.id, answers: JSON.stringify(answers), photos, findings });
    setBusy(false);
    if (r.error) { setError(r.error); return; }
    say(r.data?.ok ? r.data.kept ? `Passed, but it stays locked. ${text(r.data.kept)}` : `Passed. Next check ${dayText(r.data.next)}` : `Failed. ${a ? text(a.name) : 'The item'} is locked and ${text(r.data?.job)} is made`);
  };
  return (
    <Card icon="shield" title={`${page.nameOf(check.assetId, check.assetName)}${a ? ` · ${tagOf(a)}` : ''}`} sub={`${checklist.name} · line ${Math.min(answered + 1, checklist.items.length)} of ${checklist.items.length} · ${text(check.inspector) || 'Nobody'}`} span="s5"
      side={<Pill tone={inspectionStage(check, page.today) === 'Overdue' ? 'cr' : 'in'}>{inspectionStage(check, page.today) === 'Overdue' ? 'Late' : dayText(check.date)}</Pill>}>
      <i className="dk-pb ok"><i style={{ width: `${Math.max(2, answered / checklist.items.length * 100)}%` }} /></i>
      <ol className="ax-ck">{checklist.items.map(item => {
        const g = given[item];
        return (
          <li key={item} className={item === next ? 'now' : ''} style={g?.result === 'Fail' ? { flexWrap: 'wrap' } : undefined}>
            <b>{item}</b>
            <span>{(['Pass', 'Fail', 'Not used'] as Result[]).map(r => <button key={r} type="button" className={g?.result === r ? (r === 'Fail' ? 'bad' : 'on') : ''} aria-pressed={g?.result === r} disabled={!may} onClick={() => set(item, { result: r })}>{r}</button>)}</span>
            {g?.result === 'Fail' ? <div style={{ flexBasis: '100%', display: 'grid', gap: 6 }}>
              <input aria-label={`What is wrong: ${item}`} placeholder="What is wrong?" value={g.note || ''} onChange={e => set(item, { note: e.target.value })} style={FIELD} />
              <FileField id={`f-${text(check.id)}-${checklist.items.indexOf(item)}`} value={g.photo} onChange={photo => set(item, { photo })} onTooBig={names => setError(`${names.join(', ')} is over 10 MB.`)} />
            </div> : null}
          </li>
        );
      })}</ol>
      <small>A fail asks for a photo, locks the item and opens a work order.</small>
      {may ? <>
        <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>Photo of the item{page.filesOf(check.id).length ? ' (one is kept already)' : ''}<FileField id={`p-${text(check.id)}`} value={photos} onChange={setPhotos} onTooBig={names => setError(`${names.join(', ')} is over 10 MB.`)} /></label>
        <textarea aria-label="Findings" placeholder="Findings" value={findings} onChange={e => setFindings(e.target.value)} rows={2} style={{ ...FIELD, resize: 'vertical' }} />
        {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : null}
        <Actions>
          <Btn label={busy ? 'Saving…' : fails.length ? `Finish: ${plural(fails.length, 'fail')}, lock it` : 'Finish and sign'} primary run={() => void send()} disabled={busy ? 'Saving' : !ready ? (answered < checklist.items.length ? 'Answer every line first' : !hasPhoto ? 'Add a photo of the item' : 'Add a photo of each fail') : undefined} />
          <Btn label="Pass all lines" run={() => setGiven(Object.fromEntries(checklist.items.map(item => [item, { result: 'Pass' as Result }])))} />
        </Actions>
      </> : <Tip title="The Assets team signs">You can read the check. An inspector of the Assets team answers it.</Tip>}
    </Card>
  );
}

/** A delivery of the same gear with the same checklist: all pass together, the bad ones are pressed. */
function Many({ desk, waiting, listOf }: { desk: Desk; waiting: Row[]; listOf: (i: Row) => Checklist | undefined }) {
  const { assets: page, confirm } = desk;
  const { today, data } = page;
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; checks: Row[]; list: Checklist }>();
    for (const i of waiting.filter(x => day(x.date) <= plusDays(today, 14))) {
      const a = page.asset(i.assetId);
      const c = listOf(i);
      if (!a || !c) continue;
      const batch = data.batches.find(b => b.id === a.batchId);
      const key = `${c.id}|${batch ? text(batch.id) : text(a.name)}`;
      const g = map.get(key) || { label: `${batch ? `${text(batch.ref)} · ${text(batch.name)}` : text(a.name)} · ${c.name}`, checks: [], list: c };
      g.checks.push(i);
      map.set(key, g);
    }
    return [...map.entries()].filter(([, g]) => g.checks.length > 1).sort((a, b) => b[1].checks.length - a[1].checks.length);
  }, [waiting, today, data.batches, page, listOf]);
  const [key, setKey] = useState('');
  const group = groups.find(([k]) => k === key)?.[1] || groups[0]?.[1];
  const [bad, setBad] = useState<Record<string, { line: string; note: string; photo: string }>>({});
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  if (!group) return <Card icon="layers" title="Many at once" sub="The same gear with the same checklist, due in the next 14 days" span="s8"><p className="zz-note">No two items of the same kind have a check due in the next 14 days.</p></Card>;
  const checks = [...group.checks].sort((a, b) => tagOf(page.asset(a.assetId) || {}).localeCompare(tagOf(page.asset(b.assetId) || {}), 'en', { numeric: true }));
  const failed = checks.filter(i => bad[text(i.id)]);
  const ready = pickedFiles(photo).length > 0 && failed.every(i => bad[text(i.id)].line && pickedFiles(bad[text(i.id)].photo).length);
  const sign = () => confirm({
    title: `Sign for ${plural(checks.length, 'item')}`, text: `${checks.length - failed.length} pass and ${failed.length} fail. Each one is saved as its own inspection with the same photo. ${failed.length ? 'The failed ones are locked and get a work order.' : ''}`, yes: 'Sign', danger: failed.length > 0,
    run: async () => {
      let ok = 0; const errors: string[] = [];
      for (const i of checks) {
        const b = bad[text(i.id)];
        const answers = group.list.items.map(item => b && item === b.line ? { item, result: 'Fail', note: b.note, photo: b.photo } : { item, result: 'Pass' });
        const r = await page.save('inspections', { action: 'finish', id: i.id, answers: JSON.stringify(answers), photos: photo, findings: b ? `${b.line}: ${b.note}` : 'Checked with the others of the same delivery' });
        if (r.error) errors.push(`${tagOf(page.asset(i.assetId) || {})}: ${r.error}`); else ok++;
      }
      setBad({}); setPhoto('');
      return errors.length ? { error: `${ok} signed. ${errors.join(' · ')}` } : { message: `${plural(ok, 'item')} signed` };
    },
  });
  return (
    <Card icon="layers" title={`${plural(checks.length, 'item')}, one page`} sub="Press an item that is not good. All the others pass together" span="s8"
      side={groups.length > 1 ? <select value={key || groups[0][0]} onChange={e => { setKey(e.target.value); setBad({}); }} aria-label="Which group" style={{ ...FIELD, maxWidth: 260 }}>{groups.map(([k, g]) => <option key={k} value={k}>{g.label} · {g.checks.length}</option>)}</select> : <Pill tone="in">{group.label}</Pill>}>
      <div className="ax-hm">{checks.map((i, n) => { const a = page.asset(i.assetId); const off = !!bad[text(i.id)]; return (
        <button key={text(i.id)} type="button" className={off ? 'bad' : ''} aria-pressed={off} disabled={!page.staff} title={a ? `${text(a.name)} · ${tagOf(a)}${text(a.size) ? ` · size ${text(a.size)}` : ''}` : ''}
          onClick={() => setBad(b => { const next = { ...b }; if (off) delete next[text(i.id)]; else next[text(i.id)] = { line: group.list.items[0], note: '', photo: '' }; return next; })}>
          <b>{n + 1}</b><small>{off ? 'Fail' : a ? tagOf(a).split('-').pop() : 'Pass'}</small></button>
      ); })}</div>
      <p className="ax-q">{checks.length - failed.length} pass, {failed.length} {failed.length === 1 ? 'fails' : 'fail'}</p>
      {failed.map(i => { const b = bad[text(i.id)]; const a = page.asset(i.assetId); return (
        <div key={text(i.id)} style={{ display: 'grid', gap: 6, border: '1px solid #efd2cc', borderRadius: 12, padding: 10, background: '#fbf6f4' }}>
          <b style={{ fontSize: 13 }}>{a ? `${text(a.name)} · ${tagOf(a)}` : refOf(i)}</b>
          <select value={b.line} onChange={e => setBad(x => ({ ...x, [text(i.id)]: { ...b, line: e.target.value } }))} aria-label="Which line failed" style={FIELD}>{group.list.items.map(item => <option key={item}>{item}</option>)}</select>
          <input placeholder="What is wrong?" aria-label="What is wrong" value={b.note} onChange={e => setBad(x => ({ ...x, [text(i.id)]: { ...b, note: e.target.value } }))} style={FIELD} />
          <FileField id={`m-${text(i.id)}`} value={b.photo} onChange={value => setBad(x => ({ ...x, [text(i.id)]: { ...b, photo: value } }))} onTooBig={names => setError(`${names.join(', ')} is over 10 MB.`)} />
        </div>
      ); })}
      <ul className="hx-k"><li><span>You still look at each one: {group.list.items.slice(0, 3).join(', ').toLowerCase()}</span></li><li className="at"><span>A fail asks for its own photo and is locked</span></li></ul>
      {page.staff ? <>
        <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>One photo of all of them<FileField id="m-all" value={photo} onChange={setPhoto} onTooBig={names => setError(`${names.join(', ')} is over 10 MB.`)} /></label>
        {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : null}
        <Actions><Btn label={`Sign for ${plural(checks.length, 'item')}`} primary run={sign} disabled={ready ? undefined : !pickedFiles(photo).length ? 'Add one photo of all of them' : 'Choose the line and add a photo of each fail'} /></Actions>
      </> : null}
    </Card>
  );
}

/* ── Quarantine and clearance ──────────────────────────────────────────── */

function CageTab({ desk }: { desk: Desk }) {
  const { assets: page, actions } = desk;
  const { data, today } = page;
  const locked = page.usable.filter(isQuarantined).sort((a, b) => text(b.quarantinedAt).localeCompare(text(a.quarantinedAt)));
  const checkOf = (a: Row) => data.inspections.filter(i => i.assetId === a.id && inspectionWaiting(i)).sort((x, y) => text(x.date).localeCompare(text(y.date)))[0];
  const jobOf = (a: Row) => data.jobs.find(j => j.assetId === a.id && jobOpen(j));
  const gone = (a: Row) => limitReached(a) || retired(a, today);
  const stepOf = (a: Row) => gone(a) ? 'retire' : jobOf(a) ? 'repair' : checkOf(a) ? 'check' : 'locked';
  const count = (step: string) => locked.filter(a => stepOf(a) === step).length;
  const failedLately = data.inspections.filter(i => inspectionStage(i, today) === 'Failed' && daysFrom(day(i.date), today) <= 90).sort((a, b) => text(b.date).localeCompare(text(a.date)));
  return <>
    <Grid>
      <Card icon="lock" title="In the locked cage" sub="Nothing leaves the cage before it passes a check" span="s12">
        {locked.length ? <div className="zz-cage">{locked.map(a => {
          const check = checkOf(a); const job = jobOf(a); const step = stepOf(a);
          return (
            <article key={text(a.id)}>
              <div className="hd"><span className="lk" aria-hidden="true">✕</span><div><b>{text(a.name)} · {tagOf(a)}</b><small>{text(a.quarantineReason) || assetStage(a)}</small></div></div>
              <div className="zz-sig"><span className="ok">Locked{text(a.quarantinedAt) ? ` ${dayText(a.quarantinedAt)}` : ''}</span><span className={check ? 'ok' : ''}>{step === 'retire' ? 'Cannot come back' : job ? `Repair ${text(job.ref) || text(job.woNo)} open` : check ? `Check ${dayText(check.date)}, ${text(check.inspector)}` : 'Cleared: nobody yet'}</span></div>
              {step === 'retire' ? <Btn label="Send to disposal" run={() => navigateTo('/assets/disposal')} />
                : job ? <Btn label="Open the repair" run={() => actions('work-orders', text(job.id))} />
                  : check ? <Btn label="Check it now" primary run={() => goDesk('inspections', { check: text(check.id) })} />
                    : page.staff ? <Btn label="Book the check" primary run={() => book(desk, a)} /> : null}
            </article>
          );
        })}</div> : <p className="zz-note">Nothing is locked.</p>}
      </Card>
    </Grid>
    <Grid>
      <Card icon="route" title="How an item comes back" sub="Only a passed check lifts the lock. It cannot be the person who repaired it" span="s7">
        <Steps items={[
          { label: 'Locked', text: `${count('locked')} with no step yet`, state: count('locked') ? 'c' : 'd' },
          { label: 'Repaired', text: `${count('repair')} being repaired`, state: count('repair') ? 'c' : 'd' },
          { label: 'Checked again', text: `${count('check')} have a check booked`, state: count('check') ? 'c' : 'd' },
          { label: 'Back in use', text: 'When the check passes', state: '' },
        ]} />
        <Facts rows={[['Locked now', String(locked.length)], ['Use limit or last day reached', `${count('retire')}, these go to disposal`], ['Failed checks, 90 days', String(failedLately.length)]]} />
        <Tip title="Who clears it">The inspector who passes the check clears it. A pass never lifts the lock of an item past its use limit or last day.</Tip>
      </Card>
      <Card icon="x" title="Failed checks" sub="The last 90 days, with the work order each one made" span="s5">
        <List empty="No check failed in the last 90 days." max={6} items={failedLately.map((i): ListItem => {
          const job = data.jobs.find(j => j.inspectionId === i.id);
          return { key: text(i.id), icon: 'alert', tone: 'cr', title: page.nameOf(i.assetId, i.assetName), text: `${dayText(i.date)} · ${text(i.result)} · ${text(i.doneBy) || text(i.inspector)}${job ? ` · ${text(job.ref) || text(job.woNo)}` : ''}`, pill: job ? (jobOpen(job) ? 'Repair open' : 'Repaired') : 'Failed', run: () => actions('inspections', text(i.id)) };
        })} />
      </Card>
    </Grid>
  </>;
}

/* ── Checklists, certificates and permits ──────────────────────────────── */

function ListsTab({ desk }: { desk: Desk }) {
  const { assets: page, ask } = desk;
  const { data, today, checklists } = page;
  const [pick, setPick] = useState('');
  const checklist = checklists.find(c => c.id === pick) || checklists[0];
  const used = (c: Checklist) => data.inspections.filter(i => (i.checklistId || i.templateId) === c.id && finished(i, today)).length;
  const edit = (c?: Checklist) => ask({
    title: c ? `Change ${c.name}` : 'New checklist', submit: 'Save checklist', note: 'Check that the lines match the maker’s manual. Checks already done keep the lines they were answered with.',
    initial: c ? { name: c.name, days: String(c.days), items: c.items.join('\n') } : undefined,
    fields: [{ name: 'name', label: 'Checklist name', required: true }, { name: 'days', label: 'Check again every (days)', kind: 'number', required: true }, { name: 'items', label: 'Lines, one check each', kind: 'textarea', required: true }],
    onSave: async v => done(await page.save('inspections', { action: 'save-checklist', ...(c ? { id: c.id } : {}), ...v }), `Checklist ${v.name} saved`),
  });

  // Every paper with an end date: warranties, contracts, registrations, insurance and driving licences.
  const papers = useMemo(() => {
    const items: { key: string; title: string; text: string; end: string; tone: Tone }[] = [];
    for (const c of data.covers) {
      const end = day(c.endDate);
      if (!end || coverStage(c, today) === 'Expired') continue;
      items.push({ key: text(c.id), title: coverType(c), text: `${text(c.assetName) || text(c.name).split(' · ')[0] || text(c.group)} · ${text(c.provider) || text(c.vendorName)}`, end, tone: daysFrom(today, end) <= 30 ? 'cr' : daysFrom(today, end) <= 60 ? 'at' : 'ok' });
    }
    for (const d of data.drivers) {
      const end = day(d.until);
      if (!end) continue;
      const state = licenceState(d, today);
      items.push({ key: `d${text(d.id)}`, title: 'Driving licence', text: text(d.name) || text(d.empName) || 'Driver', end, tone: state === 'Ended' || daysFrom(today, end) <= 30 ? 'cr' : state === 'Ending soon' ? 'at' : 'ok' });
    }
    return items.sort((a, b) => a.end.localeCompare(b.end));
  }, [data.covers, data.drivers, today]);
  const seal = (end: string) => { const left = daysFrom(today, end); return left < 0 ? 'Ended' : left <= 60 ? plural(left, 'day') : end.slice(0, 4) === today.slice(0, 4) ? new Date(`${end}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) : end.slice(0, 4); };
  const until = (end: string) => new Date(`${end}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

  return <>
    <Section>Checklists</Section>
    <Grid>
      <Card icon="checks" title={checklist ? checklist.name : 'No checklist'} sub={checklist ? `Used ${plural(used(checklist), 'time')} · ${plural(checklist.items.length, 'line')} · checked again every ${checklist.days} days` : 'Add the first checklist'} span="s7">
        {checklist ? <ol className="ax-cl2">{checklist.items.map(item => <li key={item}><b>{item}</b><span><Pill tone="at">Must answer</Pill><Pill>Photo if it fails</Pill></span></li>)}</ol> : <p className="zz-note">No checklist yet.</p>}
        {page.staff ? <Actions>{checklist ? <Btn label="Change the lines" primary run={() => edit(checklist)} /> : null}<Btn label="New checklist" run={() => edit()} /></Actions> : null}
      </Card>
      <div className="dk-col s5">
        <Card icon="info" title="What a line does" sub="The same on the phone and here" span="">
          <ul className="hx-k">
            <li><span>Every line gets Pass, Fail or Not used</span></li>
            <li><span>A fail needs a photo of what is wrong</span></li>
            <li><span>One fail locks the item and opens a work order</span></li>
            <li><span>A pass books the next check by itself</span></li>
          </ul>
          <Tip title="A change is for the next checks">Checks already done keep the lines they were answered with.</Tip>
        </Card>
        <Card icon="list" title="All checklists" sub="Choose one to see it" span="">
          <List empty="No checklist yet." items={checklists.map((c): ListItem => ({ key: c.id, icon: 'checks', tone: c.id === checklist?.id ? 'ok' : 'nu', title: c.name, text: `${plural(c.items.length, 'line')} · every ${c.days} days`, pill: `Used ${used(c)}`, action: c.id === checklist?.id ? undefined : 'Open', onAction: () => setPick(c.id) }))} />
        </Card>
      </div>
    </Grid>
    <Section>Certificates and permits</Section>
    <Grid>
      <Card icon="award" title="Certificates and permits" sub="Each one shows how long it is valid" span="s8">
        {papers.length ? <div className="zz-cert">{papers.slice(0, 12).map(p => (
          <article key={p.key} className={p.tone === 'ok' ? '' : p.tone}><div className="zz-seal">{seal(p.end)}</div><b>{p.title}</b><small>{p.text}</small><Pill tone={p.tone}>{p.tone === 'cr' ? 'Renew now' : `Until ${until(p.end)}`}</Pill></article>
        ))}</div> : <p className="zz-note">No warranty, contract, registration, insurance or driving licence with an end date is kept yet.</p>}
        {papers.length > 12 ? <p className="zz-note">{papers.length - 12} more are on the Warranties page.</p> : null}
      </Card>
      <Card icon="clock" title="Ending in 60 days" sub="Renew them before the end date" span="s4">
        <List empty="Nothing ends in the next 60 days." items={papers.filter(p => p.tone !== 'ok').map((p): ListItem => ({ key: p.key, icon: 'file', tone: p.tone, title: p.title, text: `${p.text} · ends ${dayText(p.end)}`, pill: seal(p.end) }))} />
        <Actions><Btn label="Open the warranties" run={() => navigateTo('/assets/warranties')} /></Actions>
      </Card>
    </Grid>
  </>;
}

