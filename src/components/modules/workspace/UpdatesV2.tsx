'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { canOpen } from '@/lib/can-open';
import type { UpdateRow } from '@/lib/workspace-updates';
import { addDays, dayText, goto, Panel, stampText, Steps, todayIso } from '../projects/shared';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · Announcements & Alerts (02-My-workspace--updates.html). HR's notices and the person's own alerts, each read where it is kept. */

const EMPTY = { items: [] as UpdateRow[], muted: [] as string[], email: false, emailProblem: '', sources: [] as string[], reportLang: undefined as 'en' | 'ar' | undefined };
const TONE: Record<string, Tone> = { 'Must confirm': 'cr', Unread: 'at', Read: 'nu', Confirmed: 'ok', Muted: 'nu' };
const RECORDS = '/api/workspace/records';
const dubaiDay = (at: string) => at.length > 10 && !Number.isNaN(Date.parse(at)) ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }) : at.slice(0, 10);
const size = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
/** The bell reads its list again. */
const bell = () => window.dispatchEvent(new Event('erp:reload-notifications'));

export default function UpdatesV2() {
  const page = useWorkspace('updates', EMPTY);
  const { currentUser, lang } = useERP();
  const { data, send } = page;
  const { muted, email, emailProblem, sources, reportLang } = data;
  const items = useMemo(() => lang === 'ar' ? data.items.map(row => row.titleAr ? { ...row, title: row.titleAr } : row) : data.items, [data.items, lang]);

  const config = useMemo<PageConfig<UpdateRow>>(() => {
    const today = todayIso();
    const open = (row: UpdateRow) => row.status === 'Unread' || row.status === 'Must confirm';
    const count = (match: (row: UpdateRow) => boolean) => items.filter(match).length;
    const reach = (row: UpdateRow) => !!row.url && canOpen(currentUser, row.url);
    const unread = (row: UpdateRow) => row.status === 'Unread' || row.status === 'Muted';
    const settle = async (body: Record<string, unknown>, message: string) => { const saved = await send(RECORDS, 'POST', body, message); bell(); return saved; };
    /** A notice is marked in My workspace, an alert in the bell's own list. */
    const markRead = async (rows: UpdateRow[], message?: string) => {
      const [notices, alerts] = [rows.filter(row => row.notice && unread(row)), rows.filter(row => !row.notice && unread(row))];
      const saved = [];
      for (let i = 0; i < alerts.length; i += 400) saved.push(await send('/api/sync/notifs', 'PATCH', { ids: alerts.slice(i, i + 400).map(row => row.id) }, message));
      if (notices.length) saved.push(await send(RECORDS, 'POST', { action: 'read-notices', ids: notices.map(row => row.id.slice('notice:'.length)) }, message));
      bell();
      return saved.find(one => one.error) || { message };
    };
    const mute = (source: string, on: boolean) => settle({ action: on ? 'mute' : 'unmute', source }, on ? `${source} alerts are muted` : `${source} alerts are on again`);
    const confirm = count(row => row.status === 'Must confirm');
    const safety = items.filter(row => row.kind === 'Safety');
    const recent = count(row => row.kind === 'Announcement' && dubaiDay(row.at) >= addDays(today, -30));
    const urgent = items.filter(row => row.status === 'Must confirm' || (row.kind === 'Safety' && row.status === 'Unread'));
    return {
      title: 'Announcements & Alerts', purpose: 'My workspace · company announcements, alerts from every module and safety notices. Some must be confirmed as read', crumb: 'Announcements & Alerts', home: HOME, icon: 'bell', titleFirst: true, onRefresh: async () => { await page.reload(); bell(); },
      idOf: row => row.id, detailRef: row => row.ref || row.from, detailTitle: row => row.title, statusOf: row => row.status, statusTone: TONE, dateOf: row => dubaiDay(row.at), searchText: row => [row.title, row.body, row.from, row.kind, row.type, row.ref].join(' '),
      listTitle: 'Updates', emptyText: 'No announcements or alerts for you.',
      columns: [
        { key: 'title', label: 'Message', clamp: true }, { key: 'kind', label: 'Kind' }, { key: 'from', label: 'From' }, { key: 'when', label: 'When', value: row => row.at.length > 10 ? stampText(row.at) : dayText(row.at) },
        { key: 'needs', label: 'Needs action', value: row => row.needs || '—' }, { key: 'status', label: 'Status', kind: 'status', value: row => row.status },
      ],
      kpis: () => [
        { label: 'Unread', value: String(count(open)), note: count(open) ? 'Not opened yet' : 'All read', tone: count(open) ? 'at' : 'ok', icon: 'inbox', tab: 'Unread' },
        { label: 'Must confirm', value: String(confirm), note: confirm ? 'Read and confirm' : 'None', tone: confirm ? 'cr' : 'ok', icon: 'check', tab: 'Must confirm' },
        { label: 'Safety notices', value: String(safety.length), note: safety.some(open) ? `${safety.filter(open).length} not read` : safety.length ? 'All read' : 'None', tone: safety.some(open) ? 'cr' : 'ok', icon: 'shield', tab: 'Safety' },
        { label: "Announce\u00ADments · 30 days" /* a soft hyphen: the word is wider than the card */, value: String(recent), note: recent ? 'From HR' : 'None', tone: 'ok', icon: 'bell', tab: 'Announcement' },
        { label: 'Alerts by email', value: email ? 'On' : 'Off', note: email ? 'One summary a day' : 'Off until you turn it on', tone: email ? 'ok' : 'nu', icon: 'mail' },
        { label: 'Muted', value: String(muted.length), note: muted.length ? muted.join(', ') : 'Nothing muted', tone: muted.length ? 'at' : 'ok', icon: 'eye' },
      ],
      panels: urgent.length ? () => <Panel title="Read these first" sub="Notices to confirm, and safety" icon="alert">
        <Steps items={urgent.slice(0, 6).map(row => ({ key: row.id, date: dayText(dubaiDay(row.at), false), text: row.title, tone: 'cr' as Tone }))} />
      </Panel> : undefined, panelColumns: 1,
      tabs: [{ label: 'Unread', match: open }, { label: 'Must confirm', match: row => row.status === 'Must confirm' }, ...(['Announcement', 'Alert', 'Safety'] as const).map(kind => ({ label: kind, match: (row: UpdateRow) => row.kind === kind }))],
      filters: [{ key: 'from', label: 'From', value: row => row.from }],
      extraButtons: [
        email ? { label: 'Turn daily email off', icon: 'mail', run: () => settle({ action: 'email', on: false }, 'The daily email is off') }
          : { label: 'Turn daily email on', icon: 'mail', run: () => settle({ action: 'email', on: true }, 'You get one summary a day, from 07:00'), ...(emailProblem ? { disabledReason: emailProblem } : {}) },
        ...(reportLang ? [{ label: reportLang === 'ar' ? 'Morning report in English' : 'Morning report in Arabic', icon: 'mail' as const, run: () => settle({ action: 'report-language', lang: reportLang === 'ar' ? 'en' : 'ar' }, 'The language of the email is changed') }] : []),
        { label: 'Choose what to mute', icon: 'settings', ...(sources.length ? { form: {
          title: 'Choose what to mute', submit: 'Save', hint: () => <p className="rnote in"><span>{'Muted alerts stay on this page but do not ring the bell and are not in the email. Safety notices and announcements cannot be muted.'}</span></p>,
          sections: [{ legend: 'Alerts from', fields: sources.map(source => ({ name: source, label: source, kind: 'select' as const, options: ['On', 'Muted'] })) }],
          onSubmit: async (v: Record<string, string>) => {
            for (const source of sources) {
              const want = (v[source] || (muted.includes(source) ? 'Muted' : 'On')) === 'Muted';
              if (want !== muted.includes(source)) { const saved = await mute(source, want); if (saved.error) return saved; }
            }
            return { message: 'Your choices are saved' };
          },
        }, preset: Object.fromEntries(sources.map(source => [source, muted.includes(source) ? 'Muted' : 'On'])) } : { disabledReason: 'You have no alerts yet, so there is nothing to mute.' }) },
        { label: 'Mark all as read', icon: 'check', ...(items.some(unread) ? { run: () => markRead(items, 'All marked as read') } : { disabledReason: 'Everything is read.' }) },
      ],
      actions: [
        { label: 'I have read this', tone: 'primary', show: row => row.status === 'Must confirm', ask: { title: 'Confirm that you read this', submit: 'Confirm', fields: [], note: 'HR sees your name and the time.' }, run: row => send('/api/hr/announcements', 'POST', { action: 'acknowledge', id: row.id.slice('notice:'.length) }, 'Confirmed') },
        { label: 'Open the record', tone: 'primary', show: row => !row.notice && reach(row), run: async row => { if (unread(row)) await markRead([row]); goto(row.url); } },
        { label: 'Mark as read', show: unread, run: row => markRead([row], 'Marked as read') },
        { label: 'Mute this source', show: row => row.kind === 'Alert' && !muted.includes(row.from), run: row => mute(row.from, true) },
        { label: 'Unmute this source', show: row => row.kind === 'Alert' && muted.includes(row.from), run: row => mute(row.from, false) },
      ],
      bulkActions: [{ label: 'Mark as read', icon: 'check', tone: 'primary', applies: unread, run: rows => markRead(rows, 'Marked as read') }],
      documents: row => row.files.map(file => ({ name: file.name, meta: size(file.size), href: file.url })),
      more: row => ([
        ['Message', row.body], ['Notice type', row.type], ['Written by', row.by], ['Priority', row.urgent ? 'Urgent' : ''], ['Valid until', row.until ? dayText(dubaiDay(row.until)) : ''],
        [row.status === 'Confirmed' ? 'Confirmed on' : 'Read on', row.doneAt ? stampText(row.doneAt) : ''],
      ] as [string, string][]).filter(entry => !!entry[1]),
    };
  }, [page, send, currentUser, items, muted, email, emailProblem, sources, reportLang]);

  return <ProtoV2 label="Announcements & Alerts"><PageV2 config={config} rows={items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
