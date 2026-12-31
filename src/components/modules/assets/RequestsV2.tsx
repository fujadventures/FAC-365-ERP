'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { assetStage, CONDITIONS, daysFrom, isSafety, itemsOf, itemsOut, list, num, requestOpen, requestStage, RETURN_CONDITIONS, text, type Row } from '@/lib/asset-rules';
import { PanelButtons, useAsk } from '../events/useEvents';
import { oldest, percent, REASON } from '../marketing/useMarketing';
import { dayText, Panel, plural, stampText, sum, type Values } from '../projects/shared';
import { byCode, itemsField, pickAsset, pickAssets, SIGNATURE } from './parts';
import { HOME, useAssets } from './useAssets';

/* Assets · Requests & Check-out (07-Assets--requests.html). */

const TONE: Record<string, Tone> = { Submitted: 'at', 'Sent back': 'at', Approved: 'in', 'Ready to collect': 'in', Issued: 'ok', Overdue: 'cr', Returned: 'nu', Rejected: 'cr', Cancelled: 'nu' };

export default function RequestsV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, asset, live, staff } = page;
  const { ask, node } = useAsk();

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (r: Row) => requestStage(r, today);
    const trip = (r: Row) => text(r.tripName) || text(r.purpose) || '—';
    const what = (r: Row) => { const items = itemsOf(r); const kit = data.kits.find(k => k.id === r.kitId); return kit ? `${text(kit.name)} · ${plural(items.length, 'item')}` : items.length > 1 ? `${items[0].name} and ${items.length - 1} more` : items[0]?.name || text(r.assetType) || 'Equipment'; };
    const day = (value: unknown) => text(value).slice(0, 10);
    /** A booking that can no longer be kept: another one took the item, or it is out of use. */
    const clash = (r: Row) => {
      if (!requestOpen(r) || itemsOut(r).length) return '';
      if (!itemsOf(r).length) return 'Items not chosen';
      const bad = itemsOf(r).map(item => { const row = asset(item.assetId); return row ? { name: item.name, why: page.blocked(row, day(r.requiredDate), day(r.returnDate), text(r.id)) } : { name: item.name, why: 'No longer in the register.' }; }).filter(item => item.why);
      return bad.length ? `${bad[0].name}: ${bad[0].why}${bad.length > 1 ? ` And ${bad.length - 1} more.` : ''}` : '';
    };
    const kitOptions = data.kits.map(k => text(k.name));
    const kitId = (name?: string) => text(data.kits.find(k => k.name === name)?.id);
    const lent = page.usable;
    const formFields: FormField[] = [
      { name: 'tripName', label: 'Trip or event', required: true }, { name: 'empName', label: 'For', kind: 'select', options: page.people, required: true }, { name: 'kit', label: 'Kit', kind: 'select', options: kitOptions }, { name: 'people', label: 'People', kind: 'number' },
      { name: 'requiredDate', label: 'Needed from', kind: 'date', required: true }, { name: 'returnDate', label: 'Return by', kind: 'date', required: true }, { name: 'assetIds', label: 'Extra items', wide: true, render: pickAssets(lent) }, { name: 'purpose', label: 'Notes', kind: 'textarea', wide: true },
    ];
    const body = (v: Values) => ({ ...v, action: 'save', kitId: kitId(v.kit), assetIds: v.assetIds || '[]' });
    const check = (v: Values) => {
      if (!v.requiredDate || !v.returnDate) return null;
      const ids = [...new Set([...((data.kits.find(k => k.name === v.kit)?.items as string[]) || []), ...list<string>(v.assetIds)])];
      if (!ids.length) return null;
      const bad = ids.flatMap(id => { const row = asset(id); const why = row && page.blocked(row, v.requiredDate, v.returnDate); return why ? [`${text(row!.name)}: ${why}`] : []; });
      return <p className={`rnote ${bad.length ? 'cr' : 'ok'}`}><Icon name={bad.length ? 'alert' : 'check'} /><span>{bad.length ? bad.join(' ') : `${plural(ids.length, 'item')} free on these dates.`}</span></p>;
    };
    const kitWindow = (kit?: Row) => ask({
      title: kit ? `Change ${text(kit.name)}` : 'New trip kit', submit: 'Save kit', initial: kit ? { name: text(kit.name), description: text(kit.description), assetIds: JSON.stringify(kit.items || []) } : undefined,
      fields: [{ name: 'name', label: 'Kit name', required: true }, { name: 'assetIds', label: 'What is in it', required: true, render: pickAssets(lent) }, { name: 'description', label: 'Notes', kind: 'textarea' }], onSave: v => save('requests', { action: 'save-kit', ...(kit ? { id: kit.id } : {}), ...v }, 'Kit saved'),
    });
    const kitRequest = (kit: Row) => ask({
      title: `Request ${text(kit.name)}`, submit: 'Check and submit', note: `All ${plural((kit.items as string[]).length, 'item')} are checked and booked together.`,
      fields: formFields.filter(f => ['tripName', 'empName', 'people', 'requiredDate', 'returnDate'].includes(f.name)), onSave: v => save('requests', { ...v, action: 'save', kitId: kit.id, assetIds: '[]' }, 'Request sent for approval'),
    });
    const base = page.extras();
    const act = (action: string, message: string) => (r: Row, v?: Values) => save('requests', { action, id: r.id, ...v }, message);
    const returned = (r: { error?: string; data?: Row }) => r.error || !list(r.data?.jobs).length ? r : { message: `Returned. Work order ${list<string>(r.data?.jobs).join(', ')} made` };
    return {
      ...(start ? { start } : {}),
      title: 'Requests & Check-out', purpose: 'Assets · borrow, issue and return equipment — trip kits, clash check and QR handover', crumb: 'Requests & Check-out', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      note: 'Handover: scan every QR and sign on the phone. Return: scan, choose the condition, add a photo if damaged — a work order is made for you.',
      idOf: r => text(r.id), detailRef: r => text(r.ref) || text(r.facRef) || text(r.id), detailTitle: what, statusOf: stage, statusTone: TONE, dateOf: r => day(r.requiredDate) || day(r.submittedDate), listTitle: 'Equipment requests', emptyText: 'No request yet. Start with Request equipment.',
      searchText: r => [what(r), r.ref, r.facRef, r.empName, trip(r), ...itemsOf(r).map(i => `${i.name} ${i.tag || ''}`)].map(text).join(' '),
      columns: [
        { key: 'what', label: 'Request', value: what, clamp: true }, { key: 'ref', label: 'Reference', kind: 'ref', value: r => text(r.ref) || text(r.facRef) || text(r.id) }, { key: 'empName', label: 'Requested by', kind: 'person' }, { key: 'trip', label: 'Trip or event', value: trip },
        { key: 'requiredDate', label: 'Needed', kind: 'date', value: r => day(r.requiredDate) ? dayText(r.requiredDate) : '—' }, { key: 'returnDate', label: 'Return by', kind: 'date', value: r => day(r.returnDate) ? dayText(r.returnDate) : '—' },
        { key: 'clash', label: 'Clash check', value: r => clash(r) || (requestOpen(r) && !itemsOut(r).length ? 'Free' : '—') }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const waiting = all.filter(r => stage(r) === 'Submitted');
        const out = all.filter(r => itemsOut(r).length);
        const late = all.filter(r => stage(r) === 'Overdue');
        const lateGear = sum(late, r => itemsOut(r).filter(i => { const a = asset(i.assetId); return a && isSafety(a); }).length);
        const bad = all.filter(r => clash(r) && clash(r) !== 'Items not chosen');
        const back = all.filter(r => r.status === 'Returned');
        const damaged = sum(back.filter(r => day(r.returnedDate).startsWith(today.slice(0, 7))), r => itemsOf(r).filter(i => i.conditionIn === 'Damaged').length);
        const quarter = back.filter(r => r.onTime !== undefined && day(r.returnedDate) && daysFrom(r.returnedDate, today) <= 90);
        const wait = oldest(waiting, 'submittedDate', today);
        return [
          { label: 'Waiting approval', value: String(waiting.length), note: waiting.length ? `Oldest ${plural(wait, 'day')}` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'inbox', tab: 'Submitted' },
          { label: 'Out now', value: plural(sum(out, r => itemsOut(r).length), 'item'), note: out.length ? `On ${plural(new Set(out.map(trip)).size, 'trip')}` : 'Everything is in', tone: 'in', icon: 'box', tab: 'Issued' },
          { label: 'Overdue returns', value: String(late.length), note: lateGear ? `${lateGear} life-safety item${lateGear === 1 ? '' : 's'}` : late.length ? 'No life-safety gear' : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock', tab: 'Overdue' },
          { label: 'Booking clashes', value: String(bad.length), note: bad[0] ? trip(bad[0]) : 'None', tone: bad.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Returned damaged', value: String(damaged), note: 'This month', tone: damaged ? 'at' : 'ok', icon: 'tool' },
          { label: 'Returned on time', value: percent(quarter.filter(r => r.onTime).length, quarter.length), note: quarter.length ? `${plural(quarter.length, 'return')} in 90 days` : 'No return in 90 days', tone: quarter.length ? 'ok' : 'nu', icon: 'check' },
        ];
      },
      panels: all => {
        const late = all.filter(r => stage(r) === 'Overdue').sort((a, b) => day(a.returnDate).localeCompare(day(b.returnDate)));
        return <>
          <Panel title="Trip kits" sub="Issue a whole kit in one go" icon="box">
            {data.kits.length ? data.kits.slice(0, 6).map(kit => {
              const items = (kit.items as string[]).map(id => asset(id)).filter((a): a is Row => !!a);
              const short = items.filter(a => page.blocked(a)).length;
              return <div key={text(kit.id)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ flex: 1, minWidth: 140 }}><b>{text(kit.name)}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{plural(items.length, 'item')} · {short ? `${short} not free today` : 'all ready'}</small></span>
                {staff ? <><button type="button" className="btn btn-secondary btn-xs" onClick={() => kitWindow(kit)}>Change</button><button type="button" className="btn btn-primary btn-xs" onClick={() => kitRequest(kit)}>Request kit</button></> : null}
              </div>;
            }) : <p className="muted">No kit yet. A kit keeps the things of one trip together, so they are booked in one step.</p>}
            {staff ? <PanelButtons items={[{ label: 'New kit', run: () => kitWindow() }]} /> : null}
          </Panel>
          <Panel title="Overdue returns" sub="Reminder sent every morning" icon="clock" empty={!late.length && 'Nothing is late.'}>
            {late.slice(0, 6).map(r => <div key={text(r.id)} style={{ display: 'flex', gap: 10, justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}><span><b>{what(r)}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{text(r.empName)}</small></span><span className="pill cr" style={{ alignSelf: 'center' }}>{plural(daysFrom(r.returnDate, today), 'day')} late</span></div>)}
          </Panel>
        </>;
      },
      tabs: ['Submitted', 'Approved', 'Issued', 'Overdue', 'Returned', ...['Sent back', 'Rejected', 'Cancelled'].filter(label => data.requests.some(r => stage(r) === label))].map(label => ({ label, match: (r: Row) => stage(r) === label || (label === 'Approved' && stage(r) === 'Ready to collect') })),
      filters: [{ key: 'by', label: 'Requested by', value: r => text(r.empName) }, { key: 'trip', label: 'Trip or event', value: trip }],
      flow: ['Submitted', 'Approved', 'Ready to collect', 'Issued', 'Returned'], flowStage: r => stage(r) === 'Overdue' ? 'Issued' : stage(r),
      extraButtons: [{ label: 'Scan to return', icon: 'qr', ...(staff ? {} : { disabledReason: 'The Assets team takes equipment back.' }), form: {
        title: 'Scan to return', submit: 'Return', sections: [{ legend: 'What came back', fields: [{ name: 'assetId', label: 'Asset', required: true, wide: true, render: pickAsset(live.filter(a => assetStage(a) === 'Issued')) }, { name: 'condition', label: 'Condition', kind: 'select', options: RETURN_CONDITIONS, required: true }, { name: 'note', label: 'What is wrong with it' }, { name: 'photos', label: 'Photo (needed if damaged)', kind: 'file', wide: true }] }],
        hint: v => { const a = v.assetId ? byCode(live, v.assetId) : undefined; const r = a && data.requests.find(one => itemsOut(one).some(i => i.assetId === a.id)); return r ? <p className="fnote">{text(r.empName)} has it for {trip(r)}, due {dayText(r.returnDate)}.</p> : null; },
        onSubmit: async v => returned(await save('register', { action: 'return', id: v.assetId, condition: v.condition, note: v.note, photos: v.photos }, 'Returned')),
      } }],
      createLabel: 'Request equipment', onCreate: staff ? () => undefined : undefined,
      form: { title: 'Request equipment', submit: 'Check and submit', flowNote: 'Submitted → Approved → Ready to collect → Issued → Returned', sections: [{ legend: 'Request', fields: formFields }], hint: check, onSubmit: v => save('requests', body(v), 'Request sent for approval') },
      edit: {
        title: 'Edit request', submit: 'Save', sections: [{ legend: 'Request', fields: formFields }],
        values: r => ({ tripName: text(r.tripName) || text(r.purpose), empName: text(r.empName), kit: text(data.kits.find(k => k.id === r.kitId)?.name), people: text(r.people), requiredDate: day(r.requiredDate), returnDate: day(r.returnDate), purpose: text(r.purpose), assetIds: (() => { const inKit = (data.kits.find(k => k.id === r.kitId)?.items as string[]) || []; const own = itemsOf(r).map(i => i.assetId).filter(id => !inKit.includes(id)); return own.length ? JSON.stringify(own) : ''; })() }),
        onSave: (r, v) => save('requests', { ...body(v), id: r.id }, r.status === 'Sent back' ? 'Sent for approval again' : 'Saved'),
      },
      canEdit: r => staff && ['Submitted', 'Sent back'].includes(stage(r)),
      actions: [
        { label: 'Approve', tone: 'primary', show: r => page.decides(page.approvalOf(r.id)), run: r => page.decide('approve', 'Approved')(page.approvalOf(r.id)) },
        { label: 'Reject', tone: 'danger', show: r => page.decides(page.approvalOf(r.id)), ask: { title: 'Reject request', submit: 'Reject', fields: REASON }, run: (r, v) => page.decide('reject', 'Rejected')(page.approvalOf(r.id), v) },
        { label: 'Choose the items', tone: 'primary', show: r => staff && stage(r) === 'Approved', ask: { title: 'Choose the items', submit: 'Ready to collect', note: 'This request came in words. Pick the assets that will be handed over.', initial: r => ({ requiredDate: day(r.requiredDate) || today, returnDate: day(r.returnDate) }), fields: [{ name: 'assetIds', label: 'Items', required: true, render: pickAssets(lent) }, { name: 'requiredDate', label: 'Needed from', kind: 'date', required: true }, { name: 'returnDate', label: 'Return by', kind: 'date', required: true }] }, run: act('choose', 'Ready to collect') },
        { label: 'Issue with QR scan', tone: 'primary', show: r => staff && stage(r) === 'Ready to collect', ask: { title: 'Issue with QR scan', submit: 'Issue', note: 'Items you do not tick stay here and are free for others.', fields: r => [itemsField('What is handed over', itemsOf(r), CONDITIONS), SIGNATURE, { name: 'photos', label: 'Photos', kind: 'file' }] }, run: act('issue', 'Issued') },
        { label: 'Return', tone: 'primary', show: r => staff && itemsOut(r).length > 0, ask: { title: 'Return equipment', submit: 'Return', note: 'Tick what came back. The rest stays out.', fields: r => [itemsField('What came back', itemsOut(r), RETURN_CONDITIONS, true), { name: 'photos', label: 'Photo (needed if something is damaged)', kind: 'file' }] }, run: async (r, v) => returned(await act('return', 'Returned')(r, v)) },
        { label: 'Move return date', show: r => staff && itemsOut(r).length > 0, ask: { title: 'Move the return date', submit: 'Save', initial: r => ({ returnDate: day(r.returnDate) }), fields: [{ name: 'returnDate', label: 'Return by', kind: 'date', required: true }] }, run: act('extend', 'Return date moved') },
        { label: 'Send reminder', show: r => staff && stage(r) === 'Overdue', run: r => act('remind', 'Reminder sent')(r) },
        { label: 'Cancel request', tone: 'danger', show: r => staff && requestOpen(r) && !itemsOut(r).length || (staff && r.status === 'Sent back'), ask: { title: 'Cancel request', submit: 'Cancel request', fields: REASON }, run: act('cancel', 'Cancelled') },
      ],
      ...base,
      more: r => {
        const approval = page.approvalOf(r.id);
        return [
          ['Items', itemsOf(r).map(i => `${i.name} (${i.tag || i.assetId})${i.conditionIn ? ` · back: ${i.conditionIn}` : i.conditionOut ? ` · given: ${i.conditionOut}` : ''}`).join('; ') || text(r.assetType) || '—'], ['Notes', text(r.purpose) || '—'], ...(r.people ? [['People', text(r.people)] as [string, string]] : []),
          ...(clash(r) ? [['Clash check', clash(r)] as [string, string]] : []), ...(approval?.status === 'Waiting' ? [['Waiting for', approval.stage === 'Supervisor' ? `${page.person(approval.currentApprover)} (line manager)` : 'Assets manager'] as [string, string]] : []), ...(r.decisionNote || r.cancelReason ? [['Reason given', text(r.decisionNote || r.cancelReason)] as [string, string]] : []),
          ...(r.issuedBy ? [['Handed over', `${text(r.issuedBy)} · ${stampText(r.issuedAt)}`] as [string, string]] : []), ...(r.notTaken ? [['Not taken', text(r.notTaken)] as [string, string]] : []), ...(num(r.quantity) > 1 && !itemsOf(r).length ? [['Quantity', text(r.quantity)] as [string, string]] : []),
        ];
      },
    };
  }, [page, data, today, save, asset, live, staff, ask, start]);

  const rows = useMemo(() => [...data.requests].sort((a, b) => Number(requestOpen(b)) - Number(requestOpen(a)) || text(b.requiredDate || b.submittedDate).localeCompare(text(a.requiredDate || a.submittedDate))), [data.requests]);
  return <ProtoV2 label="Asset requests"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
