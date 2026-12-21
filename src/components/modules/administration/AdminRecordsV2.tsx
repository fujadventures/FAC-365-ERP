'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminRecordClass } from '@/types';
import type { AdminOutgoingUser } from './AdminOutgoingPage';

/*
 * Administration · Records & Retention (new page, see the department brief).
 * File plan on the server (`admin_record_classes`). Nothing is deleted: a
 * disposal is a decision written on the class, and an item on legal hold
 * cannot change until the hold is lifted. No sample rows: the owner fills the
 * file plan, and the page is empty until then.
 */

const RECORD_TONE: Record<string, Tone> = {
  Active: 'ok', 'Disposal review': 'at', 'On legal hold': 'cr', Draft: 'nu', Archived: 'nu',
};

const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

export default function AdminRecordsV2({
  classes, setClasses, currentUser, isManager, isAdmin, otherRecords = { total: 0, classified: 0, scanned: 0 },
}: {
  classes: AdminRecordClass[];
  setClasses: Dispatch<SetStateAction<AdminRecordClass[]>>;
  currentUser: AdminOutgoingUser | null;
  /** Letters and documents held by Administration: how many have a record class, how many have a scanned file. */
  otherRecords?: { total: number; classified: number; scanned: number };
  isManager: boolean;
  isAdmin: boolean;
}) {
  const log = (c: AdminRecordClass, action: string, details: string): AdminRecordClass => ({
    ...c,
    history: [{ id: uid(), action, user: currentUser?.name || currentUser?.username || 'System', date: stamp(), details }, ...(c.history ?? [])],
    updatedAt: stamp(),
  });

  const holdBlocked = (c: AdminRecordClass) => c.status === 'On legal hold';

  const config = useMemo<PageConfig<AdminRecordClass>>(() => ({
    title: 'Records & Retention',
    purpose: 'Administration · how long each kind of record is kept, what happens after, and nothing is deleted without review or while on legal hold',
    crumb: 'Records & Retention',
    home: { label: 'Administration', href: '/administration' },
    icon: 'db',
    idOf: c => c.id,
    detailTitle: c => c.name,
    statusOf: c => c.status,
    statusTone: RECORD_TONE,
    searchText: c => [c.code, c.name, c.examples, c.keepFor, c.keepThen, c.owner, c.status].join(' '),
    emptyText: 'The file plan is empty. Add the first record class.',
    columns: [
      { key: 'name', label: 'Record class' },
      { key: 'code', label: 'Code', kind: 'ref' },
      { key: 'examples', label: 'Examples' },
      { key: 'keepFor', label: 'Keep for' },
      { key: 'keepThen', label: 'Then' },
      { key: 'itemsDue', label: 'Items due', kind: 'num', value: c => String(c.itemsDue ?? 0) },
      { key: 'owner', label: 'Owner', kind: 'person', value: c => c.owner || '—' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const due = list.reduce((s, c) => s + (Number(c.itemsDue) || 0), 0);
      const hold = list.filter(holdBlocked);
      const year = new Date().getFullYear();
      const destroyed = list.filter(c => (c.certificateNo || '').startsWith(`DC-${year}`)).length;
      const unclassified = Math.max(0, otherRecords.total - otherRecords.classified);
      const scanned = otherRecords.total ? Math.round((otherRecords.scanned / otherRecords.total) * 100) : 0;
      return [
        { label: 'Record classes', value: String(list.length), note: 'File plan', tone: 'in', icon: 'db' },
        { label: 'Items due for review', value: String(due), note: 'This quarter', tone: due ? 'at' : 'ok', icon: 'clock' },
        { label: 'On legal hold', value: `${hold.length} ${hold.length === 1 ? 'class' : 'classes'}`, note: hold[0]?.hold?.reason || 'None', tone: hold.length ? 'cr' : 'ok', icon: 'lock' },
        { label: `Destroyed · ${year}`, value: String(destroyed), note: 'With certificates', tone: 'nu', icon: 'trash' },
        { label: 'Records without a class', value: String(unclassified), note: 'Classify them', tone: unclassified ? 'at' : 'ok', icon: 'search' },
        { label: 'Scanned paper archive', value: otherRecords.total ? `${scanned}%` : '—', note: 'Every page kept', tone: 'ok', icon: 'file' },
      ];
    },
    tabs: ['Active', 'Disposal review', 'On legal hold'].map(label => ({
      label, match: (c: AdminRecordClass) => c.status === label,
    })),
    chips: ['Owner', 'Then'],
    notes: [{ text: 'A record is never deleted by one person: the owner, then the Administration Manager decide, and a disposal certificate is kept. Items on legal hold cannot be deleted or changed by anyone.', tone: 'cr' }],
    extraButtons: [
      { label: 'Disposal certificate', icon: 'file', run: () => {
        const done = classes.filter(c => c.certificateNo);
        const text = done.length ? done.map(c => `${c.certificateNo} · ${c.code} ${c.name}`).join('\n') : 'No disposal certificates yet.';
        const blob = new Blob([`FAC disposal certificates\n\n${text}\n`], { type: 'text/plain' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'disposal-certificates.txt'; a.click();
      } },
      { label: 'Place legal hold', icon: 'lock', disabledReason: 'Open a record class and use "Place legal hold" in its drawer' },
    ],
    flow: ['Kept', 'Due', 'Owner review', 'Administration Manager', 'Destroyed or archived'],
    actions: [
      {
        label: 'Approve disposal', tone: 'primary',
        show: c => isManager && c.status === 'Disposal review' && !holdBlocked(c),
        run: c => setClasses(prev => prev.map(x => (x.id === c.id
          ? log({ ...x, status: 'Archived', certificateNo: `DC-${new Date().getFullYear()}-${uid()}` }, 'Disposal approved', 'Disposal certificate written')
          : x))),
      },
      {
        label: 'Keep longer',
        show: c => isManager && c.status === 'Disposal review' && !holdBlocked(c),
        run: c => setClasses(prev => prev.map(x => (x.id === c.id
          ? log({ ...x, status: 'Active', keepThen: 'Review' }, 'Kept longer', 'Disposal deferred to the next review')
          : x))),
      },
      {
        label: 'Place legal hold', tone: 'danger',
        show: c => isAdmin && !holdBlocked(c),
        run: c => setClasses(prev => prev.map(x => (x.id === c.id
          ? log({ ...x, status: 'On legal hold', hold: { by: currentUser?.name || 'Admin', at: stamp(), reason: 'Placed from the file plan' } }, 'Legal hold placed', 'No change allowed until the hold is lifted')
          : x))),
      },
      {
        label: 'Lift legal hold',
        show: c => isAdmin && holdBlocked(c),
        run: c => setClasses(prev => prev.map(x => (x.id === c.id
          ? log({ ...x, status: 'Active', hold: undefined }, 'Legal hold lifted', 'Record can change again')
          : x))),
      },
    ],
    history: c => (c.history ?? []).map(h => ({ title: `${h.action}${h.user ? ' · ' + h.user : ''}`, meta: `${h.details ? h.details + ' · ' : ''}${h.date}` })),
    more: c => [
      ['Code', c.code],
      ['Examples', c.examples || '—'],
      ['Keep for', c.keepFor || '—'],
      ['Then', c.keepThen || '—'],
      ['Items due', String(c.itemsDue ?? 0)],
      ['Owner', c.owner || '—'],
      ['Legal hold', c.hold ? `${c.hold.by} · ${c.hold.at} · ${c.hold.reason}` : 'None'],
      ['Certificate', c.certificateNo || '—'],
      ['Notes', c.notes || '—'],
    ],
    comments: c => ((c as AdminRecordClass & { comments?: { userName: string; date: string; text: string }[] }).comments ?? []).map(m => ({ who: m.userName, when: m.date, text: m.text })),
    onComment: (c, text) => setClasses(prev => prev.map(x => (x.id === c.id ? { ...x, comments: [...((x as { comments?: unknown[] }).comments ?? []), { id: Math.random().toString(36).slice(2, 8).toUpperCase(), user: currentUser?.username || '', userName: currentUser?.name || '', text, date: new Date().toISOString().slice(0, 16).replace('T', ' ') }] } as AdminRecordClass : x))),
    listTitle: 'File plan',
    listSub: 'Click a row to open it',
    canDelete: c => (c.status === 'On legal hold'
      ? 'A class on legal hold cannot be deleted'
      : (c.itemsDue ?? 0) > 0 ? 'This class still has records in it'
      : isManager ? true : 'Only a manager can delete a record class'),
    onDelete: c => setClasses(prev => prev.filter(x => x.id !== c.id)),
    createLabel: 'New record class',
    onCreate: () => {},
    form: {
      title: 'New record class',
      sections: [{
        legend: 'Record class',
        fields: [
          { name: 'name', label: 'Record class', required: true },
          { name: 'code', label: 'Code', required: true },
          { name: 'examples', label: 'Examples', wide: true },
          { name: 'keepFor', label: 'Keep for', required: true },
          { name: 'keepThen', label: 'Then', kind: 'select', options: ['Archive', 'Destroy', 'Review', 'Keep for ever'], required: true },
          { name: 'itemsDue', label: 'Items due', kind: 'number' },
          { name: 'owner', label: 'Owner', required: true },
        ],
      }],
      submit: 'Save record class',
      flowNote: 'Disposal review goes to the owner, then the Administration Manager',
      onSubmit: values => {
        const row: AdminRecordClass = {
          id: `RC-${uid()}`,
          code: values.code.trim(),
          name: values.name.trim(),
          examples: values.examples?.trim() || '',
          keepFor: values.keepFor.trim(),
          keepThen: values.keepThen,
          itemsDue: Number(values.itemsDue) || 0,
          owner: values.owner.trim(),
          status: 'Active',
          notes: values.notes?.trim() || '',
          history: [{ id: uid(), action: 'Created', user: currentUser?.name || 'System', date: stamp(), details: 'Added to the file plan' }],
          updatedAt: stamp(),
        };
        setClasses(prev => [row, ...prev]);
      },
    },
  }), [classes, currentUser, isAdmin, isManager, otherRecords, setClasses]);

  return (
    <ProtoV2 label="Records and retention">
      <PageV2 config={config} rows={classes} />
    </ProtoV2>
  );
}
