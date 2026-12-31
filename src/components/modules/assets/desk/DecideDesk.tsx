'use client';

import { useMemo, useState } from 'react';
import { Card, Facts, Steps } from '@/components/proto-v2/desk';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import { partToBuy } from '@/lib/asset-care-rules';
import {
  assetStage, daysFrom, DISPOSAL_METHODS, DISPOSAL_REASONS, isLost, isSafety, MANAGER, num, pastLife, REPAIR_LIMIT, replaceNotRepair, SUPERVISOR, text, type Row,
} from '@/lib/asset-rules';
import { percent } from '../../marketing/useMarketing';
import { dayText, money, plural, sum, type Saved } from '../../projects/shared';
import { fileHref, tagOf } from '../useAssets';
import { Actions, Btn, DeskPage, goDesk, Grid, List, MiniTable, Pill, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Disposal and Approvals: the decisions, from the proposal to the day it leaves. */

type Desk = ReturnType<typeof useDesk>;
const day = (value: unknown) => text(value).slice(0, 10);
const done = (result: Saved, say: string): Saved => result.error ? result : { message: say };
const refOf = (r: Row) => text(r.ref) || text(r.recordRef) || text(r.id);
const stageOf = (d: Row) => ({ Pending: 'Requested', Submitted: 'Requested', Completed: 'Disposed' } as Record<string, string>)[text(d.status)] || text(d.status) || 'Requested';
const TONE: Record<string, Tone> = { Requested: 'at', 'Sent back': 'at', Approved: 'in', Disposed: 'ok', Cancelled: 'nu', Rejected: 'cr' };
const waitText = (from: unknown, today: string) => { const d = daysFrom(from, today); return d <= 0 ? 'Today' : plural(d, 'day'); };

/* ═══ Disposal ═════════════════════════════════════════════════════════ */

export function DisposalDesk({ tab }: { tab: string }) {
  const desk = useDesk('disposal');
  const { assets: page } = desk;
  const { data, today } = page;
  const year = today.slice(0, 4);
  const gone = (d: Row) => day(d.disposedOn || d.disposedAt);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'proposals') return undefined;
    const all = data.disposals;
    const waiting = all.filter(d => ['Requested', 'Sent back'].includes(stageOf(d)));
    const approved = all.filter(d => stageOf(d) === 'Approved');
    const thisYear = all.filter(d => stageOf(d) === 'Disposed' && gone(d).startsWith(year));
    const sold = sum(thisYear, d => num(d.saleValue));
    const book = sum(thisYear, d => num(page.asset(d.assetId)?.netBookValue));
    const proof = all.filter(d => page.filesOf(d.id).length).length;
    return [
      { label: 'Waiting for a yes', value: String(waiting.length), note: waiting.length ? `${waiting.filter(d => { const a = page.asset(d.assetId); return !!a && isSafety(a); }).length} life-safety` : 'None', tone: waiting.length ? 'at' : 'ok', icon: 'inbox' },
      { label: 'Approved, to record', value: String(approved.length), note: 'Leave the register when recorded', tone: approved.length ? 'in' : 'ok', icon: 'route' },
      { label: `Gone in ${year}`, value: String(thisYear.length), note: thisYear.length ? `${thisYear.filter(d => d.method === 'Sell').length} sold` : 'None yet', tone: 'nu', icon: 'trash' },
      { label: 'Money from sales', value: money(sold), note: `${year}, to Finance`, tone: sold ? 'ok' : 'nu', icon: 'coins' },
      { label: 'Book value written off', value: money(book), note: `${year}, by Finance`, tone: book ? 'at' : 'nu', icon: 'receipt' },
      { label: 'Photo proof', value: percent(proof, all.length), note: all.length ? `${proof} of ${all.length}` : 'No request yet', tone: !all.length ? 'nu' : proof === all.length ? 'ok' : 'at', icon: 'camera' },
    ];
  }, [tab, data.disposals, page, year]);

  const report: Report = {
    title: 'Disposals', headers: ['Ref', 'Tag', 'Item', 'Reason', 'Method', 'Requested by', 'Sale value (AED)', 'Disposed on', 'Handed to', 'Status'],
    rows: data.disposals.map(d => { const a = page.asset(d.assetId) || {}; return [refOf(d), tagOf(a), text(a.name), text(d.reason), text(d.method), page.person(d.requestedBy), num(d.saleValue), gone(d), text(d.handedTo), stageOf(d)]; }),
  };
  const buttons = page.staff ? [{ label: 'Propose disposal', icon: 'plus' as const, primary: true, run: () => propose(desk) }] : [];
  return (
    <DeskPage page="disposal" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'gone' ? <GoneTab desk={desk} /> : <ProposalsTab desk={desk} />}
    </DeskPage>
  );
}

function propose({ assets: page, ask }: Desk, asset?: Row, reason = '') {
  const taken = new Set(page.data.disposals.filter(d => ['Requested', 'Sent back', 'Approved'].includes(stageOf(d))).map(d => text(d.assetId)));
  const items = asset ? [asset] : page.live.filter(a => !taken.has(text(a.id)) && assetStage(a) !== 'Issued');
  const label = (a: Row) => `${text(a.name)} · ${tagOf(a)}`;
  ask({
    title: asset ? `Propose disposal of ${text(asset.name)}` : 'Propose disposal', submit: 'Send for approval', note: 'The Assets manager decides. The item leaves the register only when the disposal is recorded. A photo is the proof, except for a lost item.',
    fields: [
      ...(asset ? [] : [{ name: 'asset', label: 'Item', kind: 'select' as const, options: items.map(label), required: true }]),
      { name: 'reason', label: 'Reason', kind: 'select', options: DISPOSAL_REASONS, required: true }, { name: 'method', label: 'How it leaves', kind: 'select', options: DISPOSAL_METHODS, required: true },
      { name: 'saleValue', label: 'Sale value (AED)', kind: 'money' }, { name: 'explanation', label: 'Why, in a few words', kind: 'textarea', required: true }, { name: 'photos', label: 'Photo proof', kind: 'file' },
    ],
    initial: { ...(reason ? { reason } : {}), ...(asset ? {} : {}) },
    onSave: async v => { const a = asset || items.find(x => label(x) === v.asset); if (!a) return { error: 'Choose the item.' }; return done(await page.save('disposal', { action: 'save', assetId: a.id, reason: v.reason, method: v.method, saleValue: v.saleValue, explanation: v.explanation, photos: v.photos }), `${text(a.name)} sent for approval`); },
  });
}

function decideOne(desk: Desk, approval: Row, words: string) {
  const { assets: page, ask, confirm } = desk;
  return {
    yes: () => confirm({ title: `Approve ${refOf(approval)}`, text: words, yes: 'Approve', run: () => page.decide('approve', 'Approved')(approval) }),
    back: () => ask({ title: `Send ${refOf(approval)} back`, submit: 'Send back', note: 'The person who asked sees your reason and can change the request.', fields: [{ name: 'reason', label: 'What is missing', kind: 'textarea', required: true }], onSave: v => page.decide('return', 'Sent back')(approval, v) }),
    no: () => ask({ title: `Reject ${refOf(approval)}`, submit: 'Reject', note: 'The person who asked sees your reason.', fields: [{ name: 'reason', label: 'Why not', kind: 'textarea', required: true }], onSave: v => page.decide('reject', 'Rejected')(approval, v) }),
  };
}

function ProposalsTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset, actions } = desk;
  const { data, today } = page;
  const taken = new Set(data.disposals.filter(d => ['Requested', 'Sent back', 'Approved'].includes(stageOf(d))).map(d => text(d.assetId)));
  const candidates = page.live.filter(a => !taken.has(text(a.id)) && (isLost(a) || pastLife(a, today) || replaceNotRepair(a, num(a.repairsTotal)) || (num(a.useLimit) > 0 && num(a.usageCount) >= num(a.useLimit))));
  const why = (a: Row) => isLost(a) ? 'Lost' : num(a.useLimit) > 0 && num(a.usageCount) >= num(a.useLimit) ? 'Use limit reached' : pastLife(a, today) ? 'Past its life' : 'Damaged beyond repair';
  const whyText = (a: Row) => isLost(a) ? `Marked ${text(a.status).toLowerCase()}` : num(a.useLimit) > 0 && num(a.usageCount) >= num(a.useLimit) ? `${num(a.usageCount)} of ${num(a.useLimit)} uses` : pastLife(a, today) ? 'Its last day of use has passed' : `Repairs ${money(num(a.repairsTotal))} on a cost of ${money(num(a.purchaseCost))}`;
  const waiting = data.disposals.filter(d => ['Requested', 'Sent back'].includes(stageOf(d))).sort((a, b) => text(a.createdAt).localeCompare(text(b.createdAt)));
  const all = data.disposals;
  const count = (s: string) => all.filter(d => stageOf(d) === s).length;
  return <>
    <Section>Proposals</Section>
    <Grid>
      <Card icon="scale" title="Keep it or let it go?" sub="Past its life, at its use limit, lost, or repairs above 60% of its cost" span="s7">
        <List empty="No item needs a decision about disposal." max={8} items={candidates.map((a): ListItem => ({
          key: text(a.id), icon: isSafety(a) ? 'shield' : 'box', tone: isSafety(a) || isLost(a) ? 'cr' : 'at', title: `${text(a.name)} · ${tagOf(a)}`, text: `${whyText(a)} · book value ${money(num(a.netBookValue))}`, pill: why(a),
          ...(page.staff ? { action: 'Propose', primary: isSafety(a), onAction: () => propose(desk, a, why(a)) } : {}), run: () => openAsset(a),
        }))} />
      </Card>
      <Card icon="inbox" title="Waiting for a yes" sub="Requests with the Assets manager" span="s5">
        <List empty="No disposal waits for a decision." items={waiting.map((d): ListItem => {
          const a = page.asset(d.assetId) || {}; const approval = page.approvalOf(d.id); const mine = page.decides(approval);
          return { key: text(d.id), icon: 'trash', tone: stageOf(d) === 'Sent back' ? 'at' : isSafety(a) ? 'cr' : 'in', title: `${refOf(d)} · ${text(a.name)}`, text: `${text(d.reason)} · ${text(d.method)} · ${page.person(d.requestedBy)} · ${waitText(d.createdAt, today)}`, pill: stageOf(d) === 'Sent back' ? 'Sent back' : mine ? 'Yours' : 'With the manager',
            ...(mine && approval ? { action: 'Decide', primary: true, onAction: () => goDesk('approvals', {}) } : {}), run: () => actions('disposal', text(d.id)) };
        })} />
      </Card>
    </Grid>
    <Section>Assessment & committee</Section>
    <Grid>
      <Card icon="route" title="Who approves" sub="The same road for every disposal" span="s7">
        <Steps items={[
          { label: 'Requested', text: `${count('Requested') + count('Sent back')} now`, state: count('Requested') + count('Sent back') ? 'c' : 'd' },
          { label: MANAGER, text: 'Decides with the photo', state: count('Requested') ? 'c' : 'd' },
          { label: 'Approved', text: `${count('Approved')} to record`, state: count('Approved') ? 'c' : 'd' },
          { label: 'Gone', text: `${count('Disposed')} recorded`, state: '' },
        ]} />
        <Tip title="The register keeps it until it is recorded">An approved item stays on every list until somebody records the day it left, how and to whom.</Tip>
      </Card>
      <Card icon="shield" title="Before life-safety gear leaves" sub="What the ERP does by itself" span="s5">
        <ul className="hx-k">
          <li><span>Its open work orders are cancelled when it is recorded</span></li>
          <li><span>Its booked checks are cancelled</span></li>
          <li><span>It is taken out of every kit</span></li>
          <li className="at"><span>It cannot leave while it is out on a trip</span></li>
        </ul>
      </Card>
    </Grid>
  </>;
}

function GoneTab({ desk }: { desk: Desk }) {
  const { assets: page, ask, openAsset } = desk;
  const { data, today } = page;
  const year = today.slice(0, 4);
  const gone = (d: Row) => day(d.disposedOn || d.disposedAt);
  const approved = data.disposals.filter(d => stageOf(d) === 'Approved');
  const disposed = data.disposals.filter(d => stageOf(d) === 'Disposed').sort((a, b) => gone(b).localeCompare(gone(a)));
  const thisYear = disposed.filter(d => gone(d).startsWith(year));
  const record = (d: Row) => { const a = page.asset(d.assetId) || {}; ask({
    title: `Record that ${text(a.name)} left`, submit: 'Record', note: `${text(d.reason)} · ${text(d.method)}. It leaves the register now; its open jobs and checks are cancelled.`,
    fields: [{ name: 'date', label: 'Day it left', kind: 'date', required: true }, { name: 'handedTo', label: 'Handed to (buyer, scrap yard, charity)' }, { name: 'saleValue', label: 'Sale value (AED)', kind: 'money', required: d.method === 'Sell' }, { name: 'photos', label: 'Photo or note of the hand-over', kind: 'file' }],
    initial: { date: today, saleValue: num(d.saleValue) ? String(num(d.saleValue)) : '' },
    onSave: async v => done(await page.save('disposal', { action: 'record', id: d.id, ...v }), `${text(a.name)} recorded as gone`),
  }); };
  return <>
    <Section>From yes to gone</Section>
    <Grid>
      <Card icon="route" title="Every step until it leaves" sub="Approved, and waiting to be recorded" span="s12">
        <List empty="No approved disposal waits to be recorded." items={approved.map((d): ListItem => { const a = page.asset(d.assetId) || {}; return {
          key: text(d.id), icon: 'trash', tone: 'in', title: `${refOf(d)} · ${text(a.name)} · ${tagOf(a)}`, text: `${text(d.reason)} · ${text(d.method)}${num(d.saleValue) ? ` · ${money(num(d.saleValue))}` : ''} · approved ${dayText(d.approvedAt)} by ${text(d.approvedBy) || 'the manager'}`, pill: text(d.method),
          ...(page.staff ? { action: 'Record it', primary: true, onAction: () => record(d) } : {}),
        }; })} />
      </Card>
    </Grid>
    <Section>Money and Finance</Section>
    <Grid>
      <Card icon="coins" title={`Sales and write-offs, ${year}`} sub="The same list for Assets and Finance" span="s6">
        <Facts rows={[
          ['Items gone', String(thisYear.length)], ['Sold', `${thisYear.filter(d => d.method === 'Sell').length} · ${money(sum(thisYear, d => num(d.saleValue)))}`],
          ['Scrapped', String(thisYear.filter(d => d.method === 'Scrap').length)], ['Donated or returned', String(thisYear.filter(d => ['Donate', 'Return to supplier'].includes(text(d.method))).length)],
          ['Cost when bought', money(sum(thisYear, d => num(page.asset(d.assetId)?.purchaseCost)))], ['Book value on the day', money(sum(thisYear, d => num(page.asset(d.assetId)?.netBookValue)))],
        ]} />
        <Tip title="Finance closes the fixed asset">An item joined to a Finance fixed asset is closed there by Finance with this list.</Tip>
      </Card>
      <Card icon="folder" title="Proof folders" sub="Photos and notes kept with each disposal" span="s6">
        <List empty="No disposal has proof yet." max={6} items={data.disposals.filter(d => page.filesOf(d.id).length).map((d): ListItem => { const a = page.asset(d.assetId) || {}; const files = page.filesOf(d.id); return { key: text(d.id), icon: 'camera', tone: 'ok', title: `${refOf(d)} · ${text(a.name)}`, text: files.map(f => text(f.name)).slice(0, 3).join(', '), pill: plural(files.length, 'file'), action: 'Open', onAction: () => window.open(fileHref(files[0].id, true), '_blank', 'noopener') }; })} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="trash" title="Things that are gone" sub="Press a row to open the item's file" span="s12">
        <MiniTable head={[{ label: 'Ref' }, { label: 'Tag' }, { label: 'Item' }, { label: 'Reason' }, { label: 'How' }, { label: 'Day' }, { label: 'Sale', num: true }, { label: 'Handed to' }]} empty="Nothing has left the register yet."
          rows={disposed.map(d => { const a = page.asset(d.assetId) || {}; return { key: text(d.id), words: `${refOf(d)} ${text(a.name)} ${tagOf(a)}`, run: () => a.id && openAsset(a), cells: [refOf(d), tagOf(a), text(a.name), text(d.reason), text(d.method), dayText(gone(d)), num(d.saleValue) ? money(num(d.saleValue)) : '—', text(d.handedTo) || '—'] }; })} />
      </Card>
    </Grid>
  </>;
}

/* ═══ Approvals ════════════════════════════════════════════════════════ */

const TYPE_ICON = { Request: 'inbox', Disposal: 'trash', Repair: 'tool', Transfer: 'truck' } as const;
const SMALL = 1000;

export function ApprovalsDesk({ tab }: { tab: string }) {
  const desk = useDesk('approvals');
  const { assets: page } = desk;
  const { data, today } = page;
  const mine = data.approvals.filter(a => page.decides(a));

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'decide') return undefined;
    const safety = mine.filter(a => a.safety === true).length;
    const repairs = mine.filter(a => a.type === 'Repair');
    const week = data.approvals.filter(a => a.decidedAt && daysFrom(a.decidedAt, today) < 7);
    const hours = week.map(a => (Date.parse(text(a.decidedAt)) - Date.parse(text(a.createdAt))) / 3_600_000).filter(n => n >= 0);
    const back = data.approvals.filter(a => a.status === 'Returned');
    const oldest = [...mine].sort((a, b) => text(a.createdAt).localeCompare(text(b.createdAt)))[0];
    return [
      { label: 'Waiting on me', value: String(mine.length), note: oldest ? `Oldest ${waitText(oldest.createdAt, today)}` : 'Nothing waiting', tone: mine.length ? 'at' : 'ok', icon: 'inbox' },
      { label: 'Life-safety', value: String(safety), note: safety ? 'Decide these first' : 'None waiting', tone: safety ? 'cr' : 'ok', icon: 'shield' },
      { label: `Repairs over ${money(REPAIR_LIMIT)}`, value: String(repairs.length), note: repairs.length ? money(sum(repairs, a => num(a.transactionValue))) : 'None waiting', tone: repairs.length ? 'at' : 'ok', icon: 'tool' },
      { label: 'With others', value: String(data.approvals.filter(a => a.status === 'Waiting' && !page.decides(a)).length), note: 'Waiting for another person', tone: 'nu', icon: 'users' },
      { label: 'Decided this week', value: String(week.length), note: hours.length ? `Average ${hours.reduce((x, y) => x + y, 0) / hours.length < 48 ? plural(Math.max(1, Math.round(hours.reduce((x, y) => x + y, 0) / hours.length)), 'hour') : `${Math.round(hours.reduce((x, y) => x + y, 0) / hours.length / 24)} days`}` : 'None yet', tone: week.length ? 'ok' : 'nu', icon: 'check' },
      { label: 'Sent back', value: String(back.length), note: back.length ? 'Waiting on the person who asked' : 'None', tone: back.length ? 'at' : 'nu', icon: 'undo' },
    ];
  }, [tab, mine, data.approvals, today, page]);

  const report: Report = {
    title: 'Approvals', headers: ['Ref', 'Type', 'Request', 'From', 'Value (AED)', 'Asked on', 'Stage', 'Status', 'Decided by', 'Decided on'],
    rows: data.approvals.map(a => [refOf(a), text(a.type), text(a.title), page.person(a.createdBy), num(a.transactionValue), day(a.createdAt), text(a.stage), text(a.status), text(a.decidedBy), day(a.decidedAt)]),
  };
  return (
    <DeskPage page="approvals" tab={tab} assets={page} kpis={kpis} report={report} table windows={desk.windows}>
      {tab === 'buy' ? <BuyTab desk={desk} /> : <DecideTab desk={desk} mine={mine} />}
    </DeskPage>
  );
}

function DecideTab({ desk, mine }: { desk: Desk; mine: Row[] }) {
  const { assets: page, confirm, actions } = desk;
  const { data, today } = page;
  const order = [...mine].sort((a, b) => Number(b.safety === true) - Number(a.safety === true) || text(a.createdAt).localeCompare(text(b.createdAt)));
  const [pick, setPick] = useState('');
  const current = order.find(a => a.id === pick) || order[0];
  const small = order.filter(a => num(a.transactionValue) <= SMALL && a.safety !== true && a.type !== 'Disposal');
  const decided = data.approvals.filter(a => a.decidedAt).sort((a, b) => text(b.decidedAt).localeCompare(text(a.decidedAt)));
  const others = data.approvals.filter(a => a.status === 'Waiting' && !page.decides(a));
  const PAGE = { Request: 'requests', Disposal: 'disposal', Repair: 'work-orders', Transfer: 'assets' } as const;
  const openRecord = (a: Row) => { const where = PAGE[text(a.type) as keyof typeof PAGE]; if (where) actions(where, text(a.recordId)); };
  const asked = (a: Row) => page.person(a.createdBy || a.askedBy || a.empName);
  return <>
    <Grid>
      {current ? (() => { const d = decideOne(desk, current, `${text(current.title)}${num(current.transactionValue) ? `, ${money(num(current.transactionValue))}` : ''}. ${asked(current)} is told.`); return (
        <Card icon={TYPE_ICON[text(current.type) as keyof typeof TYPE_ICON] ?? 'checks'} title={`Decide: ${text(current.title)}`} sub={`${refOf(current)} · ${text(current.type)} · asked by ${asked(current)} ${waitText(current.createdAt, today).toLowerCase() === 'today' ? 'today' : `${waitText(current.createdAt, today)} ago`}`} span="s7" side={current.safety === true ? <Pill tone="cr">Life-safety</Pill> : undefined}>
          <Facts rows={[
            ['Type', text(current.type)], ['Value', num(current.transactionValue) ? money(num(current.transactionValue)) : '—'], ['Item', text(current.assetName) || '—'],
            ['Stage', text(current.stage) === SUPERVISOR ? 'Line manager, then the Assets manager' : MANAGER],
            ...(current.type === 'Transfer' ? [['From', text(current.from) || '—'], ['To', text(current.to) || '—']] as [string, string][] : []),
            ...(text(current.reason) ? [['Why', text(current.reason)] as [string, string]] : []),
          ]} />
          {(current.steps as Row[] | undefined)?.length ? <Steps items={(current.steps as Row[]).slice(-4).map(s => ({ label: text(s.action) || text(s.stage), text: `${text(s.actor) || ''} ${dayText(s.date)}`.trim(), state: 'd' as const }))} /> : null}
          <Actions><Btn label="Approve" primary run={d.yes} /><Btn label="Send back" run={d.back} /><Btn label="Reject" run={d.no} /><Btn label="Open the record" run={() => openRecord(current)} /></Actions>
        </Card>
      ); })() : <Card icon="checks" title="Nothing waits for you" sub="Decisions you can make show here" span="s7"><p className="zz-note">No request, repair, move or disposal waits for your decision.</p></Card>}
      <Card icon="inbox" title="Waiting for you" sub="Life-safety first, then the oldest" span="s5">
        <List empty="Nothing waits for you." items={order.map((a): ListItem => ({ key: text(a.id), icon: TYPE_ICON[text(a.type) as keyof typeof TYPE_ICON] ?? 'checks', tone: a.safety === true ? 'cr' : 'at', title: `${refOf(a)} · ${text(a.title)}`, text: `${text(a.type)} · ${asked(a)}${num(a.transactionValue) ? ` · ${money(num(a.transactionValue))}` : ''}`, pill: waitText(a.createdAt, today), action: a.id === current?.id ? undefined : 'Open', onAction: () => setPick(text(a.id)) }))} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="checks" title="Small and safe: approve together" sub={`Up to ${money(SMALL)}, no life-safety gear and no disposal`} span="s6">
        <List empty="No small request waits for you." items={small.map((a): ListItem => ({ key: text(a.id), icon: 'check', tone: 'ok', title: `${refOf(a)} · ${text(a.title)}`, text: `${text(a.type)} · ${asked(a)}`, pill: num(a.transactionValue) ? money(num(a.transactionValue)) : 'No cost' }))} />
        {small.length > 1 ? <Actions><Btn label={`Approve ${small.length} together`} primary run={() => confirm({ title: `Approve ${plural(small.length, 'request')}`, text: `${small.map(refOf).join(', ')}. Each person is told.`, yes: 'Approve all', run: async () => {
          const errors: string[] = []; let ok = 0;
          for (const a of small) { const r = await page.decide('approve', '')(a); if (r.error) errors.push(`${refOf(a)}: ${r.error}`); else ok++; }
          return errors.length ? { error: `${ok} approved. ${errors.join(' · ')}` } : { message: `${plural(ok, 'request')} approved` };
        } })} /></Actions> : null}
      </Card>
      <Card icon="history" title="Decided lately" sub="Who said what, and when" span="s6">
        <List empty="Nothing was decided yet." max={7} items={decided.map((a): ListItem => ({ key: text(a.id), icon: TYPE_ICON[text(a.type) as keyof typeof TYPE_ICON] ?? 'checks', tone: a.status === 'Approved' ? 'ok' : a.status === 'Rejected' ? 'cr' : 'at', title: `${refOf(a)} · ${text(a.title)}`, text: `${text(a.decidedBy) || '—'} · ${dayText(a.decidedAt)}${text(a.note) ? ` · ${text(a.note)}` : ''}`, pill: text(a.status) }))} />
      </Card>
    </Grid>
    {others.length ? <Grid>
      <Card icon="users" title="Waiting for other people" sub="You can see them, another person decides" span="s12">
        <List empty="" max={6} items={others.map((a): ListItem => ({ key: text(a.id), icon: 'users', tone: 'nu', title: `${refOf(a)} · ${text(a.title)}`, text: `${text(a.stage) === SUPERVISOR ? `Line manager ${text(a.currentApprover)}` : MANAGER} · ${waitText(a.createdAt, today)}`, pill: text(a.type) }))} />
      </Card>
    </Grid> : null}
  </>;
}

function BuyTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset } = desk;
  const { data, today } = page;
  const year = Number(today.slice(0, 4));
  const replace = page.live.filter(a => num(a.replaceYear) && num(a.replaceYear) <= year + 1).sort((a, b) => num(a.replaceYear) - num(b.replaceYear));
  const parts = data.parts.filter(partToBuy);
  const partNeed = (p: Row) => Math.max(0, num(p.minimum) * 2 - num(p.qty));
  const received = [...data.batches].sort((a, b) => text(b.purchaseDate || b.createdAt).localeCompare(text(a.purchaseDate || a.createdAt)));
  const groups = new Map<string, Row[]>();
  replace.forEach(a => groups.set(String(num(a.replaceYear)), [...(groups.get(String(num(a.replaceYear))) || []), a]));
  return <>
    <Section>Purchase requests</Section>
    <Grid>
      <Card icon="cart" title="What the Assets records say to buy" sub="Planned replacements and parts below their minimum" span="s7">
        <List empty="No replacement is planned and every part is above its minimum." items={[
          ...[...groups].map(([y, list]): ListItem => ({ key: `r${y}`, icon: 'refresh', tone: Number(y) <= year ? 'cr' : 'at', title: `Replace in ${y}: ${plural(list.length, 'item')}`, text: list.slice(0, 4).map(a => `${text(a.name)} ${tagOf(a)}`).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : ''), pill: money(sum(list, a => num(a.replacePrice) || num(a.purchaseCost))), run: () => openAsset(list[0]) })),
          ...parts.map((p): ListItem => ({ key: `p${text(p.id)}`, icon: 'box', tone: num(p.qty) <= 0 ? 'cr' : 'at', title: `${text(p.name)}: order ${partNeed(p)}`, text: `${num(p.qty)} left · minimum ${num(p.minimum)}${text(p.supplier) ? ` · ${text(p.supplier)}` : ''}`, pill: money(partNeed(p) * num(p.cost)) })),
        ]} />
        <Tip title="The request itself is made in Procurement">This list is what to ask for. The purchase request, quotations and order are made in the Procurement pages.</Tip>
      </Card>
      <Card icon="coins" title="Together" sub="At the last prices the ERP knows" span="s5">
        <Facts rows={[
          ['Replacements this year', money(sum(replace.filter(a => num(a.replaceYear) <= year), a => num(a.replacePrice) || num(a.purchaseCost)))],
          ['Replacements next year', money(sum(replace.filter(a => num(a.replaceYear) === year + 1), a => num(a.replacePrice) || num(a.purchaseCost)))],
          ['Parts to order', money(sum(parts, p => partNeed(p) * num(p.cost)))],
          ['Life-safety among them', String(replace.filter(isSafety).length)],
        ]} />
      </Card>
    </Grid>
    <Section>Goods received</Section>
    <Grid>
      <Card icon="truck" title="Deliveries registered" sub="Each delivery with its invoice and goods received note" span="s12">
        <MiniTable head={[{ label: 'Batch' }, { label: 'What' }, { label: 'Items', num: true }, { label: 'Supplier' }, { label: 'Invoice' }, { label: 'Goods received' }, { label: 'Bought on' }, { label: 'Total', num: true }]} empty="No delivery was registered yet."
          rows={received.map(b => ({ key: text(b.id), words: `${text(b.ref)} ${text(b.name)} ${text(b.supplier)} ${text(b.invoiceNo)}`, run: () => goDesk('assets', { batch: text(b.id) }), cells: [text(b.ref), text(b.name), num(b.qty), text(b.supplier) || '—', text(b.invoiceNo) || '—', text(b.grnRef) || <Pill key="g" tone="at">Missing</Pill>, dayText(b.purchaseDate), money(num(b.totalCost) || num(b.unitCost) * num(b.qty))] }))} />
        {received.some(b => !text(b.grnRef)) ? <Tip tone="at" title="Before it counts as received">A delivery without its goods received note is not yet matched with Finance.</Tip> : null}
      </Card>
    </Grid>
  </>;
}
