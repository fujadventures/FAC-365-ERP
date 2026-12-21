'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminAttachment, AdminDocument } from '@/types';
import type { AdminOutgoingUser } from './AdminOutgoingPage';
import { USERS } from '@/data/users';

/*
 * Administration · Documents in the approved layout
 * (Desktop "erp design/15-Administration/15-Administration--documents.html").
 * Real server documents. The design's extra fields (version, valid until, who can
 * see, version history) are kept on the same record, so nothing else changes.
 * ERP statuses are kept: Pending shows as Review, Approved as Published.
 */

type Doc = AdminDocument & {
  owner?: string;
  version?: number;
  validUntil?: string;
  audience?: string;
  history?: { title: string; meta: string }[];
};

const STAGE_TONE: Record<string, Tone> = { Draft: 'nu', Review: 'at', Published: 'ok', Expiring: 'cr', Archived: 'nu' };
const FOLDERS = ['Policies', 'Licences', 'Insurance', 'Templates', 'Contracts', 'Minutes'];
const AUDIENCES = ['All staff', 'Managers', 'Administration'];
const DAY = 86_400_000;

const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const shortDate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

function stageOf(d: Doc): string {
  const s = d.status || 'Draft';
  if (s === 'Archived' || s === 'Rejected') return 'Archived';
  if (s === 'Pending' || s === 'Review') return 'Review';
  if (s === 'Approved' || s === 'Published') {
    if (d.validUntil && Date.parse(d.validUntil) - Date.now() <= 30 * DAY) return 'Expiring';
    return 'Published';
  }
  return 'Draft';
}

export default function AdminDocumentsV2({
  documents, setDocuments, currentUser, isManager, isAdmin,
}: {
  documents: AdminDocument[];
  setDocuments: Dispatch<SetStateAction<AdminDocument[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  onNew?: () => void;
}) {
  const rows = documents as Doc[];
  const who = currentUser?.name || currentUser?.username || 'System';

  const update = (d: Doc, patch: Partial<Doc>, title: string) => {
    setDocuments(prev => prev.map(x => (x.id === d.id
      ? { ...x, ...patch, history: [{ title: `${title} · ${who}`, meta: stamp() }, ...(((x as Doc).history) ?? [])] } as AdminDocument
      : x)));
  };

  const config = useMemo<PageConfig<Doc>>(() => ({
    title: 'Documents',
    purpose: 'Administration · company documents with an owner, a version history and a review before publishing',
    crumb: 'Documents',
    home: { label: 'Administration', href: '/administration' },
    icon: 'folder',
    idOf: d => d.id,
    detailTitle: d => d.name,
    statusOf: stageOf,
    statusTone: STAGE_TONE,
    searchText: d => [d.id, d.name, d.category, d.owner, d.uploadedBy, d.audience, d.description, (d.tags ?? []).join(' ')].join(' '),
    emptyText: 'No documents yet',
    columns: [
      { key: 'id', label: 'Doc no.', kind: 'ref' },
      { key: 'name', label: 'Document' },
      { key: 'category', label: 'Folder', value: d => d.category || '—' },
      { key: 'version', label: 'Version', value: d => `v${d.version || 1}` },
      { key: 'owner', label: 'Owner', kind: 'person', value: d => d.owner || d.uploadedBy || '—' },
      { key: 'validUntil', label: 'Valid until', value: d => (d.validUntil ? shortDate(d.validUntil) : 'No end date') },
      { key: 'audience', label: 'Who can see', value: d => d.audience || 'All staff' },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf },
    ],
    kpis: list => {
      const month = new Date().toISOString().slice(0, 7);
      const folders = new Set(list.map(d => d.category).filter(Boolean));
      const expiring = list.filter(d => stageOf(d) === 'Expiring');
      const review = list.filter(d => stageOf(d) === 'Review');
      const overdue = review.filter(d => Date.now() - Date.parse(d.uploadDate || today()) > 5 * DAY);
      return [
        { label: 'Documents', value: String(list.length), note: `${folders.size} folders`, tone: 'ok', icon: 'folder' },
        { label: 'In review', value: String(review.length), note: 'Waiting approval', tone: 'at', icon: 'checks', tab: 'Review' },
        { label: 'Expiring in 30\u200Bdays', value: String(expiring.length), note: expiring[0]?.name || 'None', tone: expiring.length ? 'cr' : 'ok', icon: 'alert', tab: 'Expiring' },
        { label: 'Updated this month', value: String(list.filter(d => (d.uploadDate || '').startsWith(month)).length), note: 'New versions', tone: 'ok', icon: 'refresh' },
        { label: 'Restricted', value: String(list.filter(d => d.audience && d.audience !== 'All staff').length), note: 'Managers or Administration only', tone: 'ok', icon: 'lock' },
        { label: 'Reviews overdue', value: String(overdue.length), note: overdue[0] ? `${overdue[0].name}` : 'None', tone: overdue.length ? 'cr' : 'ok', icon: 'clock' },
      ];
    },
    tabs: ['Draft', 'Review', 'Published', 'Expiring', 'Archived'].map(label => ({ label, match: (d: Doc) => stageOf(d) === label })),
    chips: ['Folder', 'Owner'],
    notes: [{ text: 'Licences and insurance remind the owner 60 and 30 days before they expire. A new version keeps the old ones in the history.', tone: 'at' }],
    extraButtons: [{
      label: 'Bulk download', icon: 'download',
      run: () => {
        for (const d of rows) for (const a of d.attachments ?? []) {
          if (!a.url) continue;
          const link = document.createElement('a'); link.href = a.url; link.download = a.name; link.click();
        }
      },
    }],
    flow: ['Draft', 'Review', 'Published'],
    actions: [
      { label: 'Send for review', tone: 'primary', show: d => stageOf(d) === 'Draft', run: d => update(d, { status: 'Pending' }, 'Sent for review') },
      { label: 'Approve and publish', tone: 'primary', show: d => stageOf(d) === 'Review' && (isAdmin || isManager), run: d => update(d, { status: 'Approved' }, 'Approved and published') },
      { label: 'Return', show: d => stageOf(d) === 'Review' && (isAdmin || isManager), run: d => update(d, { status: 'Draft' }, 'Returned for correction') },
      { label: 'Archive', tone: 'danger', show: d => stageOf(d) !== 'Archived' && isAdmin, run: d => update(d, { status: 'Archived' }, 'Archived') },
    ],
    history: d => [...(d.history ?? []), { title: `Uploaded · ${d.uploadedBy || '—'}`, meta: d.uploadDate || '—' }],
    documents: d => (d.attachments ?? []).map((a, i, all) => ({
      name: a.name, meta: `${i === all.length - 1 ? 'Current version' : 'Earlier version'}${a.size ? ' · ' + Math.round(a.size / 1024) + ' KB' : ''}`, href: a.url,
    })),
    more: d => [
      ['Owner', d.owner || d.uploadedBy || '—'],
      ['Uploaded', d.uploadDate || '—'],
      ['File type', d.type || '—'],
      ['Tags', (d.tags ?? []).join(', ') || '—'],
      ['Description', (d.description || '—').slice(0, 400)],
    ],
    comments: d => ((d as Doc & { comments?: { userName: string; date: string; text: string }[] }).comments ?? []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    onComment: (d, text) => setDocuments(prev => prev.map(x => (x.id === d.id ? { ...x, comments: [...((x as { comments?: unknown[] }).comments ?? []), { id: Math.random().toString(36).slice(2, 8).toUpperCase(), user: currentUser?.username || '', userName: currentUser?.name || '', text, date: new Date().toISOString().slice(0, 16).replace('T', ' ') }] } as AdminDocument : x))),
    listTitle: 'Documents',
    listSub: 'Click a row to open it',
    canDelete: d => (stageOf(d) !== 'Draft'
      ? 'Documents in review or published are archived, not deleted'
      : (isAdmin || isManager || [currentUser?.name, currentUser?.username].includes(d.owner || d.uploadedBy)) ? true : 'Only the owner can delete this draft'),
    onDelete: d => setDocuments(prev => prev.filter(x => x.id !== d.id)),
    createLabel: 'Upload document',
    onCreate: () => {},
    form: {
      title: 'Upload document',
      sections: [{
        legend: 'Document',
        fields: [
          { name: 'title', label: 'Title', required: true },
          { name: 'folder', label: 'Folder', kind: 'select', options: FOLDERS, required: true },
          { name: 'owner', label: 'Owner', kind: 'select', options: USERS.map(u => u.name), required: true },
          { name: 'validUntil', label: 'Valid until', kind: 'date' },
          { name: 'audience', label: 'Who can see', kind: 'select', options: AUDIENCES, required: true },
          { name: 'file', label: 'File', kind: 'file', required: true, wide: true },
        ],
      }],
      submit: 'Send for review',
      flowNote: 'Review → Published',
      onSubmit: v => {
        const files = (() => { try { return JSON.parse(v.file || '[]') as { name: string; size: number; data: string }[]; } catch { return []; } })();
        const attachments: AdminAttachment[] = files.map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data }));
        const year = new Date().getFullYear();
        const n = rows.filter(d => d.id.startsWith(`DOC-${year}`)).length + 1;
        const doc: Doc = {
          id: `DOC-${year}-${String(n).padStart(3, '0')}`, name: v.title?.trim() || 'Untitled', type: files[0]?.name.split('.').pop()?.toUpperCase() || '',
          category: v.folder || '', uploadedBy: who, uploadDate: today(), size: files.reduce((s, f) => s + f.size, 0), status: 'Pending',
          description: '', tags: [], attachments, owner: v.owner || who, version: 1, validUntil: v.validUntil || undefined, audience: v.audience || 'All staff',
          history: [{ title: `Sent for review · ${who}`, meta: stamp() }],
        };
        setDocuments(prev => [doc as AdminDocument, ...prev]);
      },
    },
  }), [currentUser, isAdmin, isManager, rows, setDocuments, who]);

  return (
    <ProtoV2 label="Documents">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
