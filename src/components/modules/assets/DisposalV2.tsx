'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { assetStage, DISPOSAL_METHODS, DISPOSAL_REASONS, isLost, num, pastLife, replaceNotRepair, text, type Row } from '@/lib/asset-rules';
import { percent, REASON } from '../marketing/useMarketing';
import { average, dayText, money, plural, short, sum, type Values } from '../projects/shared';
import { pickAsset } from './parts';
import { HOME, tagOf, useAssets } from './useAssets';

/* Assets · Disposal (07-Assets--disposal.html). */

const TONE: Record<string, Tone> = { Requested: 'at', 'Sent back': 'at', Approved: 'in', Disposed: 'ok', Rejected: 'cr', Cancelled: 'nu' };

export default function DisposalV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, asset, live, staff, manager } = page;

  const config = useMemo<PageConfig<Row>>(() => {
    const year = today.slice(0, 4);
    const stage = (d: Row) => ({ Pending: 'Requested', Submitted: 'Requested', Completed: 'Disposed' } as Record<string, string>)[text(d.status)] || text(d.status) || 'Requested';
    const it = (d: Row): Row => asset(d.assetId) || {};
    const approval = (d: Row) => page.approvalOf(d.id);
    const day = (value: unknown) => text(value).slice(0, 10);
    const gone = (d: Row) => day(d.disposedOn || d.disposedAt);
    const act = (action: string, message: string) => (d: Row, v?: Values) => save('disposal', { action, id: d.id, ...v }, message);
    const taken = new Set(data.disposals.filter(d => ['Requested', 'Sent back', 'Approved'].includes(stage(d))).map(d => text(d.assetId)));
    const suggested = live.filter(a => !taken.has(text(a.id)) && (isLost(a) || pastLife(a, today) || (a.health !== undefined && num(a.health) < 40) || replaceNotRepair(a, num(a.repairsTotal))));
    const fields = (add: boolean): FormField[] => [
      ...(add ? [{ name: 'assetId', label: 'Asset', required: true, wide: true, render: pickAsset(live.filter(a => !taken.has(text(a.id)) && assetStage(a) !== 'Issued')) } as FormField] : []), { name: 'reason', label: 'Reason', kind: 'select', options: DISPOSAL_REASONS, required: true }, { name: 'method', label: 'Method', kind: 'select', options: DISPOSAL_METHODS, required: true },
      { name: 'saleValue', label: 'Sale value (AED)', kind: 'money' }, { name: 'explanation', label: 'Explanation', kind: 'textarea', required: true, wide: true }, { name: 'photos', label: add ? 'Photo proof (not needed for a lost asset)' : 'More photos', kind: 'file', wide: true },
    ];
    return {
      title: 'Disposal', purpose: 'Assets · retire assets that are worn out, lost or no longer needed — approved by the Assets manager with photo proof', crumb: 'Disposal', home: HOME, icon: 'trash', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      note: 'Approval stays inside Assets: the asset team member requests, the Assets manager approves. The asset leaves the register only after the disposal is recorded.',
      idOf: d => text(d.id), detailRef: d => text(d.ref) || text(d.id), detailTitle: d => text(it(d).name) || 'Asset', statusOf: stage, statusTone: TONE, dateOf: d => day(d.createdAt || d.requestedAt), listTitle: 'Disposal requests', emptyText: 'No disposal request yet.',
      searchText: d => [it(d).name, tagOf(it(d)), d.ref, d.reason, d.method, page.person(d.requestedBy)].map(text).join(' '),
      columns: [
        { key: 'name', label: 'Asset', value: d => text(it(d).name) || '—', clamp: true }, { key: 'tag', label: 'Tag', kind: 'ref', value: d => tagOf(it(d)) || '—' }, { key: 'reason', label: 'Reason' }, { key: 'method', label: 'Method' }, { key: 'health', label: 'Health', kind: 'progress', value: d => it(d).health === undefined ? '—' : `${text(it(d).health)}%` },
        { key: 'by', label: 'Requested by', kind: 'person', value: d => page.person(d.requestedBy) }, { key: 'saleValue', label: 'Sale value', kind: 'money', value: d => money(num(d.saleValue)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const mine = all.filter(d => page.decides(approval(d)));
        const waiting = all.filter(d => stage(d) === 'Requested');
        const done = all.filter(d => stage(d) === 'Disposed' && gone(d).startsWith(year));
        const sold = done.filter(d => num(d.saleValue) > 0);
        const ended = all.filter(d => stage(d) === 'Disposed');
        const proof = all.filter(d => page.filesOf(d.id).length).length;
        const days = ended.filter(d => d.createdAt && gone(d)).map(d => Math.max(0, (Date.parse(gone(d)) - Date.parse(day(d.createdAt))) / 86400000));
        return [
          { label: 'Waiting my approval', value: String(mine.length), note: mine.length ? 'Decide these' : waiting.length ? `${waiting.length} with the Assets manager` : 'Nothing waiting', tone: mine.length ? 'at' : 'ok', icon: 'inbox', tab: 'Requested' },
          { label: 'Disposed this year', value: String(done.length), note: `${short(sum(done, d => num(it(d).purchaseCost)))} purchase value`, tone: 'nu', icon: 'trash', tab: 'Disposed' },
          { label: 'Recovered by sale', value: short(sum(sold, d => num(d.saleValue))), note: `${plural(sold.length, 'item')} sold`, tone: sold.length ? 'ok' : 'nu', icon: 'coins' },
          { label: 'Suggested to replace', value: String(suggested.length), note: 'Past life, lost or low health', tone: suggested.length ? 'at' : 'ok', icon: 'alert' },
          { label: 'Photo proof', value: percent(proof, all.length), note: 'Required before approval', tone: !all.length ? 'nu' : proof === all.length ? 'ok' : 'at', icon: 'camera' },
          { label: 'Days to close', value: days.length ? String(Math.round(average(days))) : '—', note: 'Average · request to disposed', tone: 'nu', icon: 'clock' },
        ];
      },
      tabs: ['Requested', 'Approved', 'Disposed', 'Rejected', ...['Sent back', 'Cancelled'].filter(label => data.disposals.some(d => stage(d) === label))].map(label => ({ label, match: (d: Row) => stage(d) === label })),
      filters: [{ key: 'reason', label: 'Reason', value: d => text(d.reason) }, { key: 'method', label: 'Method', value: d => text(d.method) }],
      flow: ['Requested', 'Assets manager', 'Approved', 'Disposed'], flowStage: d => stage(d) === 'Requested' ? 'Assets manager' : ['Approved', 'Disposed'].includes(stage(d)) ? stage(d) : 'Requested',
      createLabel: 'Request disposal', onCreate: staff ? () => undefined : undefined,
      form: { title: 'Request disposal', submit: 'Send for approval', flowNote: 'Requested → Assets manager → Approved → Disposed', sections: [{ legend: 'Disposal', fields: fields(true) }], hint: v => { const a = asset(v.assetId); return a ? <p className="fnote">{text(a.name)}: bought for {num(a.purchaseCost) ? money(num(a.purchaseCost)) : 'an unknown price'}{a.purchaseDate ? ` on ${dayText(a.purchaseDate)}` : ''}, health {a.health === undefined ? 'unknown' : `${text(a.health)} of 100`}.</p> : null; }, onSubmit: v => save('disposal', { ...v, action: 'save' }, 'Sent for approval') },
      edit: { title: 'Edit disposal', submit: 'Send for approval', sections: [{ legend: 'Disposal', fields: fields(false) }], values: d => ({ reason: text(d.reason), method: text(d.method), saleValue: text(d.saleValue), explanation: text(d.explanation) }), onSave: (d, v) => save('disposal', { ...v, action: 'save', id: d.id }, 'Sent for approval') },
      canEdit: d => staff && ['Requested', 'Sent back'].includes(stage(d)),
      actions: [
        { label: 'Approve', tone: 'primary', show: d => page.decides(approval(d)), run: d => page.decide('approve', 'Approved')(approval(d)) },
        { label: 'Reject', tone: 'danger', show: d => page.decides(approval(d)), ask: { title: 'Reject disposal', submit: 'Reject', fields: REASON }, run: (d, v) => page.decide('reject', 'Rejected')(approval(d), v) },
        { label: 'Record disposal', tone: 'primary', show: d => staff && stage(d) === 'Approved', ask: { title: 'Record disposal', submit: 'Record disposal', note: 'The asset leaves the register. Its history stays.', initial: d => ({ saleValue: text(d.saleValue) }), fields: d => [{ name: 'date', label: 'Date it left', kind: 'date', required: true }, { name: 'saleValue', label: 'Sale value (AED)', kind: 'money', required: d.method === 'Sell' }, { name: 'handedTo', label: 'Given to' }, { name: 'photos', label: 'Receipt or photo', kind: 'file' }] }, run: act('record', 'Disposal recorded') },
        { label: 'Cancel request', tone: 'danger', show: d => ['Requested', 'Sent back', 'Approved'].includes(stage(d)) && (manager || page.isMe(d.requestedBy)), ask: { title: 'Cancel request', submit: 'Cancel request', fields: REASON }, run: act('cancel', 'Cancelled') },
      ],
      ...page.extras(),
      more: d => [
        ['Explanation', text(d.explanation) || text(d.notes) || '—'], ['Bought', [it(d).purchaseDate ? dayText(it(d).purchaseDate) : 'No date', num(it(d).purchaseCost) ? money(num(it(d).purchaseCost)) : 'no cost written'].join(' · ')], ['Requested on', d.createdAt ? dayText(d.createdAt) : '—'],
        ...(d.approvedBy ? [['Approved by', `${page.person(d.approvedBy)}${d.approvedAt ? ` · ${dayText(d.approvedAt)}` : ''}`] as [string, string]] : []), ...(d.decisionNote ? [['Reason given', text(d.decisionNote)] as [string, string]] : []), ...(gone(d) && stage(d) === 'Disposed' ? [['Left on', `${dayText(gone(d))}${d.handedTo ? ` · to ${text(d.handedTo)}` : ''}`] as [string, string]] : []),
      ],
    };
  }, [page, data, today, save, asset, live, staff, manager, start]);

  const rows = useMemo(() => [...data.disposals].sort((a, b) => text(b.createdAt || b.requestedAt).localeCompare(text(a.createdAt || a.requestedAt))), [data.disposals]);
  return <ProtoV2 label="Asset disposal"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
