'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminDocument, AdminMeeting, AdvancedLetter } from '@/types';

/*
 * Administration · Search & Reports in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--search-new.html).
 * The table is one search over the real letters, meetings and documents.
 * The report buttons call the existing Administration report export.
 */

interface Hit {
  kind: 'Outgoing' | 'Incoming' | 'Meeting' | 'Document';
  ref: string;
  title: string;
  date: string;
  person: string;
  organisation: string;
  status: string;
  done: boolean;
}

const OPEN_TONE: Record<string, Tone> = { Open: 'at', Done: 'ok' };

export default function AdminSearchV2({
  letters, meetings, documents, onOpenLetter, onOpenMeeting, onOpenDocument, onReport,
}: {
  letters: AdvancedLetter[];
  meetings: AdminMeeting[];
  documents: AdminDocument[];
  onOpenLetter: (id: string) => void;
  onOpenMeeting: (id: string) => void;
  onOpenDocument: (id: string) => void;
  onReport: (title: string) => void;
}) {
  const rows = useMemo<Hit[]>(() => {
    const list: Hit[] = [];
    for (const l of letters) {
      if (l.archivedAt) continue;
      const done = ['Sent', 'Completed', 'Archived'].includes(l.status);
      list.push({
        kind: l.direction === 'Incoming' ? 'Incoming' : 'Outgoing',
        ref: l.letterNo || l.id,
        title: l.subject,
        date: l.date || '',
        person: l.direction === 'Incoming' ? (l.senderName || '—') : (l.createdByName || l.createdBy || '—'),
        organisation: l.direction === 'Incoming' ? (l.senderDept || '—') : (l.recipient || '—'),
        status: done ? 'Done' : 'Open',
        done,
      });
    }
    for (const m of meetings) {
      const done = ['Closed', 'Cancelled'].includes(m.status);
      list.push({
        kind: 'Meeting', ref: m.refNo || m.id, title: m.title, date: m.date || '',
        person: m.organizer || '—', organisation: m.location || '—',
        status: done ? 'Done' : 'Open', done,
      });
    }
    for (const d of documents) {
      const done = ['Approved', 'Published', 'Archived'].includes(d.status);
      list.push({
        kind: 'Document', ref: d.id, title: d.name, date: d.uploadDate || '',
        person: d.uploadedBy || '—', organisation: d.category || '—',
        status: done ? 'Done' : 'Open', done,
      });
    }
    return list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [documents, letters, meetings]);

  const reports: { title: string; sub: string }[] = [
    { title: 'Correspondence Log', sub: 'All outgoing and incoming letters' },
    { title: 'Approval Summary Report', sub: 'Approvals, returns and pending' },
    { title: 'Meetings Overview', sub: 'Meetings, minutes and attendance' },
    { title: 'Document Inventory', sub: 'Documents with folder and status' },
    { title: 'Department Performance', sub: 'Administration KPIs' },
    { title: 'Export All Reports', sub: 'All Administration reports' },
  ];

  const SAVED_KEY = 'adm-saved-searches';
  const [saved, setSaved] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); } catch { return []; } });

  const config = useMemo<PageConfig<Hit>>(() => ({
    title: 'Search & Reports',
    purpose: 'Administration · find any letter, meeting or document in seconds, and run the standard reports',
    crumb: 'Search & Reports',
    home: { label: 'Administration', href: '/administration' },
    icon: 'search',
    idOf: h => `${h.kind}:${h.ref}`,
    detailTitle: h => h.title,
    statusOf: h => h.status,
    statusTone: OPEN_TONE,
    searchText: h => [h.ref, h.title, h.person, h.organisation, h.kind, h.status].join(' '),
    emptyText: 'Nothing found',
    columns: [
      { key: 'ref', label: 'Ref', kind: 'ref' },
      { key: 'title', label: 'Title' },
      { key: 'kind', label: 'Type' },
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'person', label: 'Person', kind: 'person' },
      { key: 'organisation', label: 'Organisation' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: () => {
      const year = new Date().getFullYear();
      const inYear = (d: string) => d && new Date(d).getFullYear() === year;
      const out = letters.filter(l => l.direction !== 'Incoming' && inYear(l.date));
      const inc = letters.filter(l => l.direction === 'Incoming' && inYear(l.date));
      const replied = inc.filter(l => ['Sent', 'Completed', 'Archived'].includes(l.status));
      return [
        { label: `Letters out ${year}`, value: String(out.length), note: 'On the server', tone: 'ok', icon: 'send' },
        { label: `Letters in ${year}`, value: String(inc.length), note: `${replied.length} answered`, tone: 'ok', icon: 'mail' },
        { label: `Meetings ${year}`, value: String(meetings.filter(m => inYear(m.date)).length), note: 'Held or planned', tone: 'ok', icon: 'users' },
        { label: 'Documents', value: String(documents.length), note: 'In the library', tone: 'ok', icon: 'folder' },
        { label: 'Saved searches', value: String(saved.length), note: saved[0] ? `Last: ${saved[0]}` : 'Save one from the toolbar', tone: 'ok', icon: 'search' },
        { label: 'Reports scheduled', value: '0', note: 'Scheduling comes later; download now', tone: 'nu', icon: 'mail' },
      ];
    },
    tabs: [
      { label: 'Open', match: h => !h.done },
      { label: 'Done', match: h => h.done },
    ],
    chips: ['Type', 'Organisation', 'Year'],
    extraButtons: [{
      label: 'Save this search', icon: 'plus',
      run: ({ query }) => {
        const q = query.trim();
        if (!q) return;
        const next = [q, ...saved.filter(x => x !== q)].slice(0, 20);
        setSaved(next);
        try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* preference only */ }
      },
    }],
    panels: () => {
      const byMonth = Object.entries(letters.reduce<Record<string, number>>((m, l) => {
        if (!l.date || !l.date.startsWith(String(new Date().getFullYear()))) return m;
        const key = l.date.slice(0, 7);
        m[key] = (m[key] || 0) + 1;
        return m;
      }, {})).sort((a, b) => a[0].localeCompare(b[0])).slice(-6)
        .map(([label, value]) => ({ label, value }));
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="chart" size={19} /></span>
              <div><h3>Standard reports</h3><p>Download the report as Excel</p></div>
            </header>
            <ul className="ls">
              {reports.map(r => (
                <li key={r.title}>
                  <div className="lt"><strong>{r.title}</strong><small>{r.sub}</small></div>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => onReport(r.title)}>Excel</button>
                </li>
              ))}
            </ul>
          </article>
          <BarsPanel title={`Letters by month · ${new Date().getFullYear()}`} sub="Out and in" icon="chart" items={byMonth} />
        </>
      );
    },
    actions: [
      {
        label: 'Open record',
        run: h => {
          if (h.kind === 'Outgoing' || h.kind === 'Incoming') {
            const found = letters.find(l => (l.letterNo || l.id) === h.ref);
            if (found) onOpenLetter(found.id);
          } else if (h.kind === 'Meeting') {
            const found = meetings.find(m => (m.refNo || m.id) === h.ref);
            if (found) onOpenMeeting(found.id);
          } else {
            const found = documents.find(d => d.id === h.ref);
            if (found) onOpenDocument(found.id);
          }
        },
      },
    ],
    more: h => [
      ['Ref', h.ref],
      ['Type', h.kind],
      ['Date', h.date || '—'],
      ['Person', h.person],
      ['Organisation', h.organisation],
      ['Status', h.status],
    ],
    comments: h => {
      const l = letters.find(x => (x.letterNo || x.id) === h.ref);
      return (l?.comments ?? []).map(c => ({ who: c.userName || c.user || '—', when: c.date, text: c.text }));
    },
    listTitle: 'Results for your search',
    listSub: 'Type in the search box to narrow the list',
  }), [documents, letters, meetings, onOpenDocument, onOpenLetter, onOpenMeeting, onReport, rows, saved]);

  return (
    <ProtoV2 label="Search and reports">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
