'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { MEDIA_RIGHTS, MEDIA_TYPES, mediaStage, type Rec } from '@/lib/marketing-rules';
import { CardsView, dayText, Facts, iso, Panel, plural } from '../projects/shared';
import { fileHref, HOME, REASON, recent, saveFile, text, useMarketing } from './useMarketing';

/* Marketing · Media & Brand (09-Marketing--media.html), over /api/marketing/media. */

const TONE: Record<string, Tone> = { Draft: 'nu', 'Permission asked': 'at', 'Waiting approval': 'at', Approved: 'ok', 'Rights expiring': 'at', Expired: 'cr', Archived: 'nu' };
const PLACES = ['Wadi Wurayah', 'Snoopy Island', 'Al Aqah beach', 'Fujairah Fort', 'Masafi'];
const usedIn = (m: Rec) => Array.isArray(m.usedIn) ? m.usedIn as string[] : [];

export default function MediaV2() {
  const page = useMarketing();
  const { data, today, manager, mayChange, save, campaigns, filesOf } = page;
  const [kit, setKit] = useState(false);

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (m: Rec) => mediaStage(m, today);
    const approved = (m: Rec) => ['Approved', 'Rights expiring', 'Expired'].includes(stage(m));
    const decides = (m: Rec) => stage(m) === 'Waiting approval' && page.decides('Marketing Manager', m.createdBy, m.uploadedBy);
    const mine = (m: Rec) => mayChange(m, m.uploadedBy);
    const names = (m: Rec) => usedIn(m).map(id => campaigns.label(id)).filter(Boolean);
    const fields = (editing: boolean): FormField[] => [
      { name: 'name', label: 'Title', required: true }, { name: 'kind', label: 'Type', kind: 'select', options: MEDIA_TYPES, required: true },
      { name: 'place', label: 'Place', kind: 'select', options: PLACES }, { name: 'tags', label: 'Tags' },
      { name: 'rights', label: 'Rights', kind: 'select', options: MEDIA_RIGHTS, required: true }, { name: 'expiry', label: 'Rights end', kind: 'date' }, { name: 'people', label: 'People in it' },
      { name: 'files', label: editing ? 'Add files' : 'Files', kind: 'file', video: true, required: !editing, wide: true },
    ];
    const download = async (m: Rec) => {
      const [file] = filesOf(m.id);
      if (!file) return { error: 'This asset has no file yet.' };
      const saved = await save('media', { action: 'download', id: m.id }, 'Downloaded');
      if (!saved.error) saveFile(fileHref(file.id), text(file.name));
      return saved;
    };
    const logo = filesOf('settings:logo')[0];
    const expired = data.media.filter(m => stage(m) === 'Expired' && usedIn(m).length);
    return {
      title: 'Media & Brand', purpose: 'Marketing · approved photos, videos and the brand kit, with who owns them and when the right to use them ends',
      crumb: 'Media & Brand', home: HOME, icon: 'image', titleFirst: true, onRefresh: page.reload, attachVideo: true,
      notes: expired.map(m => ({ tone: 'cr' as Tone, text: `${text(m.name)} rights ended on ${dayText(m.expiry)} but it is still used in ${names(m).join(', ') || plural(usedIn(m).length, 'campaign')}. Remove it or renew the licence.` })),
      idOf: m => text(m.id), detailRef: m => text(m.ref || m.id), detailTitle: m => text(m.name), statusOf: stage, statusTone: TONE, dateOf: m => iso(m.uploadDate),
      searchText: m => [m.name, m.kind, m.place, m.tags, m.rights, m.people, m.uploadedBy, stage(m)].join(' '),
      listTitle: 'Media', emptyText: 'No media yet. Add the first file with Upload media.',
      columns: [
        { key: 'name', label: 'Asset' }, { key: 'kind', label: 'Type' }, { key: 'place', label: 'Place' }, { key: 'uploadedBy', label: 'By', kind: 'person' }, { key: 'rights', label: 'Rights' },
        { key: 'expiry', label: 'Rights end', kind: 'date' }, { key: 'usedIn', label: 'Used in', kind: 'num', value: m => String(usedIn(m).length) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const count = (...stages: string[]) => list.filter(m => stages.includes(stage(m))).length;
        const ids = new Set(list.map(m => m.id));
        const risky = list.filter(m => stage(m) === 'Expired' && usedIn(m).length);
        const loads = data.downloads.filter(d => ids.has(d.mediaId) && recent(d.date, today)).length;
        return [
          { label: 'Approved assets', value: String(count('Approved', 'Rights expiring')), note: 'Ready to use', tone: 'ok', icon: 'image' },
          { label: 'Waiting approval', value: String(count('Waiting approval')), note: count('Permission asked') ? `${count('Permission asked')} waiting for a guest` : 'At the Marketing Manager', tone: count('Waiting approval') ? 'at' : 'ok', icon: 'clock' },
          { label: 'Rights ending · 60 days', value: String(count('Rights expiring')), note: count('Rights expiring') ? 'Renew or stop using' : 'None ending soon', tone: count('Rights expiring') ? 'at' : 'ok', icon: 'cal', tab: 'Rights expiring' },
          { label: 'Expired but used', value: String(risky.length), note: risky.length ? text(risky[0].name) : 'None', tone: risky.length ? 'cr' : 'ok', icon: 'alert', tab: 'Expired' },
          { label: 'Guest photos with permission', value: String(list.filter(m => m.rights === 'Guest permission saved' && approved(m)).length), note: 'Proof saved with each one', tone: 'in', icon: 'camera' },
          { label: 'Downloads · 30 days', value: String(loads), note: 'Counted on each download', tone: 'nu', icon: 'download' },
        ];
      },
      tabs: [...['Photo', 'Video', 'Brand'].map(label => ({ label, match: (m: Rec) => m.kind === label })), ...['Rights expiring', 'Expired'].map(label => ({ label, match: (m: Rec) => stage(m) === label }))],
      filters: [{ key: 'place', label: 'Place', value: m => text(m.place) }, { key: 'kind', label: 'Type', value: m => text(m.kind) }],
      panels: kit ? () => {
        const brand = data.media.filter(m => m.kind === 'Brand' && approved(m));
        return <>
          <Panel title="Brand kit" sub="Set in Marketing settings" icon="award">
            <Facts items={[
              ['Primary colour', <span key="c"><i aria-hidden="true" style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 4, marginRight: 8, verticalAlign: '-2px', background: data.settings.primaryColour }} />{data.settings.primaryColour}</span>],
              ['Hashtags', data.settings.hashtags || 'Not set yet'],
              ['Logo', logo ? <a key="l" href={fileHref(logo.id)}>{text(logo.name)}</a> : 'No logo file saved yet'],
            ]} />
          </Panel>
          <Panel title="Brand files" sub="Approved logos and templates" icon="image" empty={!brand.length && 'No approved brand files yet. Upload one with the type Brand.'}>
            <Facts items={brand.map(m => [text(m.name), filesOf(m.id)[0] ? <a key="f" href={fileHref(filesOf(m.id)[0].id)}>Download</a> : 'No file'])} />
          </Panel>
        </>;
      } : undefined,
      firstView: 'Cards', viewOrder: ['Cards', 'Table'],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={m => {
        const picture = filesOf(m.id).find(f => /\.(png|jpe?g)$/i.test(text(f.name)));
        return { id: text(m.id), title: text(m.name), ref: [text(m.kind), text(m.place)].filter(Boolean).join(' · '), status: stage(m), tone: TONE[stage(m)] || 'nu', image: picture && fileHref(picture.id, true),
          lines: [['By', text(m.uploadedBy) || '—'], ['Rights', text(m.rights) || '—'], ['Rights end', dayText(m.expiry)], ['Used in', String(usedIn(m).length)]] };
      }} /> }],
      flow: ['Uploaded', 'Marketing Manager', 'Approved', 'Rights end', 'Archived'],
      flowStage: m => ({ Draft: 'Uploaded', 'Permission asked': 'Uploaded', 'Waiting approval': 'Marketing Manager', 'Rights expiring': 'Rights end', Expired: 'Rights end' })[stage(m)] || stage(m),
      extraButtons: [
        { label: 'Brand kit', icon: 'award', run: () => setKit(now => !now) },
        { label: 'Ask guest for permission', icon: 'user', form: {
          title: 'Ask guest for permission', submit: 'Save request', sections: [{ legend: 'Guest photo', fields: [{ name: 'name', label: 'Photo title', required: true }, { name: 'guest', label: 'Guest name', required: true }, { name: 'contact', label: 'Email or phone', required: true }, { name: 'files', label: 'Photo', kind: 'file', required: true, wide: true }] }],
          hint: () => <p className="fnote">Write to the guest yourself. When they agree, open the photo and press Guest agreed. It cannot be used before that.</p>,
          onSubmit: v => save('media', { action: 'ask', ...v }, 'Saved. The photo waits for the guest.'),
        } },
      ],
      createLabel: 'Upload media', onCreate: () => undefined,
      form: { title: 'Upload media', submit: 'Upload', sections: [{ legend: 'Media', fields: fields(false) }], flowNote: 'Uploaded → Marketing Manager → Approved → Rights end → Archived',
        hint: v => v.rights === 'Licensed' && !v.expiry ? <p className="rnote at"><span>Enter when the licence ends, so the ERP can warn you 60 days before.</span></p> : null,
        onSubmit: v => save('media', { action: 'create', ...v }, 'Sent for approval'), onDraft: v => save('media', { action: 'draft', ...v }, 'Saved as draft') },
      edit: { title: 'Edit media', submit: 'Save changes', sections: [{ legend: 'Media', fields: fields(true) }], values: m => ({ name: text(m.name), kind: text(m.kind), place: text(m.place), tags: text(m.tags), rights: text(m.rights), expiry: iso(m.expiry), people: text(m.people) }),
        onSave: (m, v) => save('media', { action: 'update', id: m.id, ...v }, 'Asset saved') },
      canEdit: m => mine(m) && stage(m) !== 'Archived',
      canDelete: m => !mayChange(m) ? false : ['Draft', 'Permission asked'].includes(stage(m)) || 'Archive this asset instead of deleting it.', onDelete: m => save('media', { action: 'delete', id: m.id }, 'Deleted'),
      downloadRow: download,
      actions: [
        ...page.decisions('media', decides),
        { label: 'Reject', tone: 'danger', show: decides, ask: { title: 'Reject this asset', submit: 'Reject', fields: REASON }, run: (m, v) => save('media', { action: 'reject', id: m.id, reason: v?.reason }, 'Rejected') },
        { label: 'Send for approval', tone: 'primary', show: m => stage(m) === 'Draft' && mine(m), run: m => save('media', { action: 'submit', id: m.id }, 'Sent for approval') },
        { label: 'Guest agreed', tone: 'primary', show: m => stage(m) === 'Permission asked', ask: { title: 'Guest agreed', submit: 'Save permission', fields: [{ name: 'proof', label: 'How and when they agreed', kind: 'textarea', required: true }] },
          run: (m, v) => save('media', { action: 'permission', id: m.id, proof: v?.proof }, 'Permission saved, sent for approval') },
        { label: 'Download', show: m => filesOf(m.id).length > 0, run: download },
        { label: 'Use in campaign', show: m => ['Approved', 'Rights expiring'].includes(stage(m)), ask: { title: 'Use in campaign', submit: 'Save', fields: [{ name: 'campaign', label: 'Campaign', kind: 'select', options: page.campaignLabels(), required: true }] },
          run: (m, v) => save('media', { action: 'use', id: m.id, campaignId: campaigns.id(v?.campaign) }, 'Saved') },
        { label: 'Renew rights', show: m => manager && approved(m) && !!iso(m.expiry), ask: { title: 'Renew rights', submit: 'Renew', fields: [{ name: 'expiry', label: 'New end date', kind: 'date', required: true }, { name: 'proof', label: 'Proof of the renewal', kind: 'textarea', required: true }] },
          run: (m, v) => save('media', { action: 'renew', id: m.id, ...v }, 'Rights renewed') },
        { label: 'Archive', show: m => approved(m) && mine(m), run: m => save('media', { action: 'archive', id: m.id }, 'Archived') },
      ],
      ...page.extras(),
      more: m => [
        ['Tags', text(m.tags) || '—'], ['People in it', text(m.people) || 'None'], ['Campaigns', names(m).join(', ') || 'Not used yet'], ['Uploaded', dayText(m.uploadDate)],
        ...(text(m.contact) ? [['Guest contact', text(m.contact)] as [string, string]] : []), ...(text(m.copyrightInfo) ? [['Proof of rights', text(m.copyrightInfo)] as [string, string]] : []),
        ...(text(m.approvedBy) ? [['Approved by', text(m.approvedBy)] as [string, string]] : []), ...(text(m.decisionReason) ? [['Reason given', text(m.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, kit, manager, mayChange, save, campaigns, filesOf]);

  return <ProtoV2 label="Media and brand"><PageV2 config={config} rows={data.media} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
