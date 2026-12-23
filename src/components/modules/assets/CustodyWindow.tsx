'use client';

import { useMemo, useState } from 'react';
import { CONDITIONS, CUSTODY, custodyId, custodyOf, holderOf, num, placeOf, placeText, text, type Row } from '@/lib/asset-rules';
import { sameName } from '@/lib/hr-profile-rules';
import { esc, htmlTable, printPage, Window, type Ask } from '../events/useEvents';
import { dayText, goto, plural } from '../projects/shared';
import { ticks } from './parts';
import { tagOf, type AssetsPage } from './useAssets';

/*
 * Who holds what: the people who are leaving first, then every name in the
 * register with what that person answered. A name written in Arabic belongs to
 * an employee only after somebody here says so; nothing is guessed.
 */

interface Group { key: string; label: string; names: string[]; empId: string; login: boolean; leaving: string; assets: Row[]; yes: number; no: number; wait: number }
const SHOWN = 25;

export function custodyGroups({ data, live }: Pick<AssetsPage, 'data' | 'live'>): Group[] {
  const facts = new Map(data.holders.map(row => [text(row.name), row]));
  const answers = new Map(data.custody.map(row => [text(row.id), row]));
  const groups = new Map<string, Group>();
  for (const asset of live) {
    const name = holderOf(asset);
    if (!name) continue;
    const fact = facts.get(name);
    const empId = text(fact?.empId);
    const key = empId || name;
    const group = groups.get(key) || { key, label: text(fact?.person) || name, names: [], empId, login: fact?.login === true, leaving: text(data.leavers.find(row => !!empId && row.empId === empId)?.why), assets: [], yes: 0, no: 0, wait: 0 };
    if (!group.names.includes(name)) group.names.push(name);
    const answer = custodyOf(asset, answers.get(custodyId(asset.id)));
    group.assets.push(asset);
    if (answer === CUSTODY[0]) group.yes++; else if (answer === CUSTODY[1]) group.no++; else if (answer === CUSTODY[2]) group.wait++;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(!!b.leaving) - Number(!!a.leaving) || b.no - a.no || b.assets.length - a.assets.length);
}

function printForm(group: Group, today: string) {
  printPage('Custody form', `<h1>Custody form</h1><p><bdi>${esc(group.label)}</bdi>${group.names.some(name => !sameName(name, group.label)) ? ` · <bdi>${esc(group.names.join(', '))}</bdi>` : ''} · ${esc(dayText(today))}</p>
    ${htmlTable(['Tag', 'Asset', 'Serial number', 'Place', 'Condition', 'I have it'], group.assets.map(asset => [tagOf(asset), asset.name, asset.serialNo || '', placeText(placeOf(asset.location)), asset.condition || '', '']))}
    <p>I have the assets above and I return them when I leave or change my job.</p><p style="margin-top:36px">Name and signature: ______________________________ Date: ______________</p><p style="margin-top:24px">Assets team: ______________________________ Date: ______________</p>`);
}

export default function CustodyWindow({ page, ask, say, onClose }: { page: AssetsPage; ask: (next: Ask) => void; say: (words: string) => void; onClose: () => void }) {
  const { data, save, staff, today } = page;
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const groups = useMemo(() => custodyGroups(page), [page]);
  const words = find.trim().toLowerCase();
  const hits = groups.filter(group => !words || `${group.label} ${group.names.join(' ')}`.toLowerCase().includes(words));
  const shown = all || words ? hits : hits.slice(0, SHOWN);
  const linked = groups.filter(group => group.empId);
  const total = (of: (group: Group) => number) => groups.reduce((sum, group) => sum + of(group), 0);
  const askable = linked.filter(group => group.login && group.yes < group.assets.length);

  const askThem = async (people: string[]) => {
    setError('');
    const result = await save('custody', { action: 'ask', people });
    if (result.error) { setError(result.error); return; }
    const silent = (result.data?.silent || []) as string[];
    say(`${plural(num(result.data?.count), 'person').replace('persons', 'people')} asked${silent.length ? `. No login: ${silent.join(', ')}` : ''}`);
  };
  const link = (group: Group) => ask({
    title: 'Who is this?', submit: 'Save', note: `The register writes ${group.names.join(', ')}. Choose the employee only when you are sure: HR uses this when somebody leaves.`,
    fields: [{ name: 'empId', label: 'Employee', kind: 'select', required: true, optionsOf: () => data.people.map(row => `${text(row.name)} · ${text(row.id)}`) }],
    onSave: v => save('custody', { action: 'link', name: group.names[0], empId: v.empId.split(' · ').pop() }, 'Linked'),
  });
  const unlink = (group: Group) => ask({
    title: 'Remove the link', submit: 'Remove link', note: `The register's name will not belong to ${group.label} any more. The assets do not change.`,
    fields: [{ name: 'name', label: 'Name in the register', kind: 'select', required: true, options: group.names.filter(name => !sameName(name, group.label)) }],
    onSave: v => save('custody', { action: 'link', name: v.name, empId: '' }, 'Link removed'),
  });
  const takeBack = (group: Group) => {
    const out = group.assets.filter(asset => asset.status !== 'Issued');
    ask({
      title: `Take back from ${group.label}`, submit: 'Save', note: 'Leave "Hand over to" empty when the asset goes back to the Assets team. Assets out on a trip come back on Requests & Check-out.',
      fields: [
        { name: 'ids', label: 'Assets', required: true, render: ticks(out.map(asset => ({ key: text(asset.id), label: `${text(asset.name)} · ${tagOf(asset)}` }))) },
        { name: 'person', label: 'Hand over to', kind: 'select', options: page.people }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true },
      ],
      initial: { reason: group.leaving ? 'Leaving the centre' : '' },
      onSave: async v => { const result = await save('custody', { ...v, action: 'handover', ids: JSON.parse(v.ids) }); return result.error ? result : { message: `${plural(num(result.data?.count), 'asset')} ${v.person ? `handed over to ${v.person}` : 'taken back'}` }; },
    });
  };

  const cell = { textAlign: 'start', padding: '8px 10px 8px 0', borderBottom: '1px solid var(--line)', verticalAlign: 'top' } as const;
  return (
    <Window wide title="Custody" onClose={onClose} footer={<>
      <button type="button" className="btn btn-secondary" onClick={() => goto('/assets/report-fault')}>My own assets</button>
      {staff ? <button type="button" className="btn btn-primary" disabled={!askable.length} title={askable.length ? undefined : 'Nobody with an ERP login still has to answer. Link the names first.'} onClick={() => void askThem(askable.map(group => group.empId))}>Ask everyone to confirm</button> : null}
    </>}>
      <p className="fnote">{plural(total(group => group.assets.length), 'asset')} are in {plural(groups.length, 'name')}. {total(group => group.yes)} confirmed, {total(group => group.wait)} waiting for an answer, {total(group => group.no)} not with the holder. {groups.length - linked.length ? `${groups.length - linked.length} names are not linked to an employee yet, so they cannot be asked and HR cannot check them.` : ''}</p>
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : null}
      <div className="ff" style={{ margin: '12px 0' }}><label htmlFor="custody-find">Find a person</label><input id="custody-find" autoComplete="off" value={find} onChange={e => setFind(e.target.value)} /></div>
      <div style={{ overflowX: 'auto' }}>
        <style>{'@media(max-width:600px){.cus-t thead{display:none}.cus-t tr{display:flex;flex-wrap:wrap;border-bottom:1px solid var(--line)}.cus-t td{border:0!important}.cus-t td:first-child,.cus-t td:last-child{flex:1 1 100%}.cus-t td:nth-child(2)::after{content:" assets"}}'}</style>
        <table className="cus-t" style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead><tr>{['Holder', 'Assets', 'Answers', 'Actions'].map(label => <th key={label} style={cell}>{label}</th>)}</tr></thead>
          <tbody>{shown.map(group => (
            <tr key={group.key}>
              <td style={cell}><b><bdi>{group.label}</bdi></b>{group.leaving ? <> <span className="pill cr">Leaving</span></> : null}<small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{group.leaving ? `${group.leaving}. ` : ''}{group.empId ? group.names.some(name => !sameName(name, group.label)) ? <bdi>{group.names.join(', ')}</bdi> : 'Employee' : 'Not linked to an employee'}{group.empId && !group.login ? ' · no ERP login' : ''}</small></td>
              <td style={cell}>{group.assets.length}</td>
              <td style={cell}>{[group.yes && `${group.yes} confirmed`, group.wait && `${group.wait} waiting`, group.no && `${group.no} not with them`].filter(Boolean).join(', ') || 'Not asked'}</td>
              <td style={cell}><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {staff && !group.empId ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => link(group)}>Link to employee</button> : null}
                {staff && group.empId && group.login && group.yes < group.assets.length ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => void askThem([group.empId])}>Ask to confirm</button> : null}
                {staff ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => takeBack(group)}>Take back</button> : null}
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => printForm(group, today)}>Print form</button>
                {staff && group.empId && data.links.some(row => row.empId === group.empId && group.names.includes(text(row.name))) ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => unlink(group)}>Remove link</button> : null}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {shown.length ? null : <p className="muted">{words ? 'Nobody here has this name.' : 'No asset is in anybody’s name.'}</p>}
      {shown.length < hits.length ? <button type="button" className="btn btn-secondary btn-xs" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show {hits.length - shown.length} more</button> : null}
    </Window>
  );
}
