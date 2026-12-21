'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { kbState } from '@/lib/it-service-desk';
import { useIt, uid, nowStr, today, nextRef } from './shared';
import type { ITKbArticle } from './shared';

/*
 * IT · Knowledge Base in the approved design (08-IT--knowledge.html).
 * Rows are the real `it_kb_articles` table. Views are counted when an article
 * is opened; Helpful and Not helpful are the readers' own votes.
 */

const TONE: Record<string, Tone> = { Published: 'ok', 'In review': 'at', Draft: 'nu', 'Out of date': 'cr', Retired: 'nu' };
const CATEGORIES = ['Access', 'Network', 'Software', 'Hardware', 'Printer', 'Email'];
const AUDIENCES = ['Everyone', 'Site staff', 'Front desk', 'Engineers', 'IT staff'];
const DAY = 86_400_000;
/* IT stamps are UTC: ISO with Z, or "YYYY-MM-DD HH:mm" from nowStr(). */
const parse = (s?: string) => (!s ? NaN : s.includes('T') ? new Date(s).getTime() : new Date(`${s.length <= 10 ? `${s}T00:00` : s.replace(' ', 'T')}Z`).getTime());
const viewsOf = (a: ITKbArticle, since: number) => (Array.isArray(a.viewLog) ? a.viewLog : []).filter(d => parse(d) >= since).length;
const helpfulPct = (a: ITKbArticle) => {
  const votes = Number(a.helpful || 0) + Number(a.notHelpful || 0);
  return votes ? Math.round((Number(a.helpful || 0) / votes) * 100) : NaN;
};
const inAYear = () => new Date(Date.now() + 365 * DAY).toISOString().slice(0, 10);

export default function KnowledgeV2() {
  const it = useIt();
  const ds = it.datasets.kb;
  const rows = useMemo(
    () => [...ds.rows].filter(a => kbState(a) !== 'Retired')
      .sort((a, b) => String(b.updatedDate || '').localeCompare(String(a.updatedDate || ''))),
    [ds.rows],
  );

  /* One vote per person and article. */
  const meKey = it.currentUser?.username || it.currentUser?.name || '';
  const votersOf = (a: ITKbArticle) => (Array.isArray(a.voters) ? a.voters : []);
  const votedBy = (a: ITKbArticle) => !meKey || votersOf(a).includes(meKey);
  const save = (a: ITKbArticle, patch: Partial<ITKbArticle>, what?: string) => {
    const next = { ...a, ...patch };
    ds.setRows(prev => prev.map(x => (x.id === a.id ? next : x)));
    ds.pushRow(next);
    if (what) it.audit(what, 'it_kb_articles', a.articleNo, String(patch.status || ''));
  };

  const config = useMemo<PageConfig<ITKbArticle>>(() => ({
    title: 'Knowledge Base',
    purpose: 'IT · short how-to articles. The help desk links them to tickets and staff see them before they log a ticket',
    titleFirst: true,
    crumb: 'Knowledge',
    home: { label: 'IT', href: '/it' },
    icon: 'book',
    idOf: a => a.id,
    detailRef: a => a.articleNo,
    detailTitle: a => a.title,
    statusOf: a => a.status,
    stageOf: a => kbState(a),
    statusTone: TONE,
    dateOf: a => a.updatedDate,
    searchText: a => [a.articleNo, a.title, a.category, a.tags, a.body, a.audience].join(' '),
    listTitle: 'Articles',
    listSub: 'Click a row to open it',
    emptyText: 'No articles yet',
    columns: [
      { key: 'title', label: 'Article' },
      { key: 'ref', label: 'Ref', kind: 'ref', value: a => a.articleNo },
      { key: 'category', label: 'Category', value: a => a.category || '—' },
      { key: 'for', label: 'For', value: a => a.audience || 'Everyone' },
      { key: 'views', label: 'Views · 30 days', kind: 'num', value: a => String(viewsOf(a, Date.now() - 30 * DAY)) },
      { key: 'helpful', label: 'Helpful', value: a => (Number.isNaN(helpfulPct(a)) ? '—' : `${helpfulPct(a)}%`) },
      { key: 'updated', label: 'Updated', kind: 'date', value: a => String(a.updatedDate || '').slice(0, 10) },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const published = list.filter(a => kbState(a) === 'Published');
      const views30 = list.reduce((s, a) => s + viewsOf(a, Date.now() - 30 * DAY), 0);
      const yes = list.reduce((s, a) => s + Number(a.helpful || 0), 0);
      const no = list.reduce((s, a) => s + Number(a.notHelpful || 0), 0);
      const old = list.filter(a => kbState(a) === 'Out of date');
      const q = Math.floor(new Date().getMonth() / 3);
      const qStart = new Date(new Date().getFullYear(), q * 3, 1).getTime();
      const fromTickets = list.filter(a => a.sourceTicket && parse(a.createdDate || a.updatedDate) >= qStart);
      return [
        { label: 'Published articles', value: String(published.length), note: `${list.length - published.length} not published`, tone: 'ok', icon: 'book', tab: 'Published' },
        { label: 'Views · 30 days', value: views30.toLocaleString('en-GB'), note: 'Articles opened', tone: 'in', icon: 'eye' },
        { label: 'Solved without a ticket', value: String(yes), note: yes ? 'Readers who said it solved it' : 'No reader votes yet', tone: 'nu', icon: 'check' },
        { label: 'Helpful rating', value: yes + no ? `${Math.round((yes / (yes + no)) * 100)}%` : '—', note: `${yes + no} vote${yes + no === 1 ? '' : 's'}`, tone: yes + no && yes / (yes + no) < 0.7 ? 'at' : 'ok', icon: 'star' },
        { label: 'Out of date', value: String(old.length), note: 'Past the review date', tone: old.length ? 'cr' : 'ok', icon: 'alert', tab: 'Out of date' },
        { label: 'Made from tickets', value: String(fromTickets.length), note: 'This quarter', tone: 'nu', icon: 'ticket' },
      ];
    },
    tabs: [
      { label: 'Published', match: a => kbState(a) === 'Published' },
      { label: 'In review', match: a => ['In review', 'Draft'].includes(kbState(a)) },
      { label: 'Out of date', match: a => kbState(a) === 'Out of date' },
    ],
    filters: [
      { key: 'category', label: 'Category', value: a => a.category || '' },
      { key: 'for', label: 'For', value: a => a.audience || 'Everyone' },
    ],
    flow: ['Draft', 'In review', 'Published'],
    onOpen: a => {
      const log = [...(Array.isArray(a.viewLog) ? a.viewLog : []), nowStr()].slice(-500);
      save(a, { viewLog: log, views: Number(a.views || 0) + 1 });
    },
    actions: [
      { label: 'Publish', tone: 'primary', show: a => it.isItAdmin && kbState(a) !== 'Published',
        run: a => save(a, { status: 'Approved', reviewDate: inAYear(), updatedDate: nowStr(), version: Number(a.version || 1) + (kbState(a) === 'Out of date' ? 1 : 0) }, 'article published') },
      { label: 'Send for review', show: a => kbState(a) === 'Draft', run: a => save(a, { status: 'In review', updatedDate: nowStr() }, 'article sent for review') },
      { label: 'Helpful', show: a => kbState(a) === 'Published' && !votedBy(a), run: a => save(a, { helpful: Number(a.helpful || 0) + 1, voters: [...votersOf(a), meKey] }) },
      { label: 'Not helpful', show: a => kbState(a) === 'Published' && !votedBy(a), run: a => save(a, { notHelpful: Number(a.notHelpful || 0) + 1, voters: [...votersOf(a), meKey] }) },
      { label: 'Mark out of date', show: a => it.isItAdmin && kbState(a) === 'Published', run: a => save(a, { status: 'Out of date', updatedDate: nowStr() }, 'article marked out of date') },
      { label: 'Archive', tone: 'danger', show: a => it.isItAdmin,
        ask: { title: 'Archive article', submit: 'Archive', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (a, v) => { save(a, { status: 'Archived', updatedDate: nowStr() }, 'article archived'); it.audit('article archive reason', 'it_kb_articles', a.articleNo, v?.reason || ''); } },
    ],
    canEdit: () => false,
    canDelete: () => 'Articles are archived, not deleted. Use Archive.',
    documents: a => (Array.isArray(a.files) ? a.files : []).map(f => ({ name: f.name, meta: f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : 'Attached', href: f.data })),
    history: a => [
      { title: `Written by ${a.author || '—'}${a.sourceTicket ? ' from ticket ' + a.sourceTicket : ''}`, meta: String(a.createdDate || '') },
      { title: `Last updated · version ${a.version || 1}`, meta: String(a.updatedDate || '').slice(0, 16) },
    ],
    more: a => [
      ['Ref', a.articleNo],
      ['Category', a.category || '—'],
      ['For', a.audience || 'Everyone'],
      ['Steps', (a.body || '—').slice(0, 1200)],
      ['Tags', a.tags || '—'],
      ['Review by', a.reviewDate || '—'],
      ['Views', String(a.views || 0)],
      ['Votes', `${a.helpful || 0} helpful · ${a.notHelpful || 0} not helpful`],
    ],
    createLabel: 'New article',
    onCreate: () => {},
    form: {
      title: 'New article',
      sections: [{
        legend: 'Article',
        fields: [
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true },
          { name: 'audience', label: 'For', kind: 'select', options: AUDIENCES, required: true },
          { name: 'body', label: 'Steps', kind: 'textarea', required: true, wide: true },
          { name: 'files', label: 'Screenshots', kind: 'file', wide: true },
        ],
      }],
      submit: 'Send for review',
      flowNote: 'Draft → Review → Published → Review every 12 months',
      onSubmit: v => create(v, 'In review'),
      onDraft: v => { if (v.title?.trim()) create(v, 'Draft'); },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it]);

  function create(v: Record<string, string>, status: string) {
    let files: ITKbArticle['files'] = [];
    try { files = (JSON.parse(v.files || '[]') as { name: string; size: number; data: string }[]).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), data: f.data })); } catch { files = []; }
    const articleNo = nextRef(ds.rows as unknown as Record<string, unknown>[], 'articleNo', 'KB-');
    const a: ITKbArticle = {
      id: `ITKB-${uid()}`, articleNo, title: v.title.trim(), category: v.category || '', type: 'How-to', body: v.body || '',
      tags: '', status, version: 1, reviewDate: '', author: it.currentUser?.name || '', updatedDate: nowStr(),
      createdDate: today(), audience: v.audience || 'Everyone', files, views: 0, helpful: 0, notHelpful: 0,
    };
    ds.setRows(prev => [a, ...prev]);
    ds.pushRow(a);
    it.audit('knowledge article created', 'it_kb_articles', articleNo, a.title);
  }

  return (
    <ProtoV2 label="Knowledge Base">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
