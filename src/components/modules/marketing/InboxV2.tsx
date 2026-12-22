'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { FEELINGS, MESSAGE_SOURCES, num, TEAMS, topicsOf, type Rec } from '@/lib/marketing-rules';
import { average, Bars, CardsView, iso, Panel, plural, stampText, type Values } from '../projects/shared';
import { figure, gapText, HOME, percent, recent, text, useMarketing } from './useMarketing';

/* Marketing · Inbox & Reviews (09-Marketing--inbox.html), over /api/marketing/inbox. */

const TONE: Record<string, Tone> = { New: 'at', Replied: 'ok', 'Sent to team': 'in', Closed: 'nu' };
const FEELING_TONE: Record<string, Tone> = { Positive: 'ok', Mixed: 'at', Negative: 'cr', Question: 'in' };
const status = (m: Rec) => text(m.status) || 'New';
const HOUR = 3600000;
const replyHours = (m: Rec) => (Date.parse(text(m.repliedAt)) - Date.parse(text(m.receivedAt))) / HOUR;
const isReview = (m: Rec) => num(m.rating) > 0;

/** A first draft of the answer. The person who replies always edits it. */
function suggestReply(m: Rec): string {
  const name = text(m.from).split(/\s+/)[0] || 'there';
  const about = topicsOf(m.message)[0]?.toLowerCase();
  if (m.feeling === 'Negative') return `Dear ${name}, we are sorry about this${about ? ` (${about})` : ''}. We have passed it to the team responsible and will write to you again when it is solved. Thank you for telling us.`;
  if (m.feeling === 'Question') return `Dear ${name}, thank you for your question. `;
  if (m.feeling === 'Positive') return `Dear ${name}, thank you for your kind words${about ? ` about our ${about}` : ''}. We hope to see you again soon.`;
  return `Dear ${name}, thank you for writing to us. We have read your message and will use it to improve.`;
}

export default function InboxV2() {
  const page = useMarketing();
  const { data, today, person, save } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const open = (m: Rec) => status(m) !== 'Closed';
    const fields: FormField[] = [
      { name: 'source', label: 'Source', kind: 'select', options: MESSAGE_SOURCES, required: true }, { name: 'from', label: 'From', required: true },
      { name: 'message', label: 'Message', kind: 'textarea', required: true, wide: true }, { name: 'rating', label: 'Rating (1 to 5)', kind: 'number' },
    ];
    const replies = data.replies.map(r => text(r.title));
    const savedText = (title: unknown) => text(data.replies.find(r => r.title === title)?.text);
    const waiting = (m: Rec) => m.repliedAt || !open(m) ? '—' : gapText(m.receivedAt);
    return {
      title: 'Inbox & Reviews', purpose: 'Marketing · messages, comments and reviews from every channel in one place. Complaints go to the team that can fix them',
      crumb: 'Inbox & Reviews', home: HOME, icon: 'msg', titleFirst: true, onRefresh: page.reload,
      idOf: m => text(m.id), detailRef: m => text(m.ref || m.id), detailTitle: m => text(m.message), statusOf: status, statusTone: TONE, dateOf: m => iso(m.receivedAt),
      searchText: m => [m.message, m.source, m.from, m.feeling, person(m.assigned), m.ref].join(' '),
      listTitle: 'Messages', emptyText: 'No messages yet. Add the first one with Log message.',
      columns: [
        { key: 'message', label: 'Message', value: m => { const words = text(m.message); return words.length > 90 ? words.slice(0, 88) + '…' : words; } }, { key: 'source', label: 'Source' }, { key: 'from', label: 'From' },
        { key: 'rating', label: 'Rating', value: m => isReview(m) ? `${num(m.rating)} / 5` : '—' }, { key: 'feeling', label: 'Feeling' }, { key: 'waiting', label: 'Waiting', value: waiting },
        { key: 'assigned', label: 'Assigned', kind: 'person', value: m => text(m.assigned) ? person(m.assigned) : 'Not assigned' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const fresh = list.filter(m => status(m) === 'New');
        const answered = list.filter(m => m.repliedAt && recent(m.receivedAt, today));
        const hours = average(answered.map(replyHours));
        const rating = (name: string, source: string) => {
          const typed = figure(data.figures, `${name} rating`);
          const logged = list.filter(m => m.source === source && isReview(m));
          return { label: `${name} rating`, value: typed ? `${typed.value.toFixed(1)} / 5` : logged.length ? `${average(logged.map(m => num(m.rating))).toFixed(1)} / 5` : '—',
            note: typed ? `Figure of ${typed.month}` : logged.length ? `${plural(logged.length, 'review')} logged here` : 'Add monthly figures in Reports', tone: (typed || logged.length ? 'ok' : 'nu') as Tone, icon: 'star' as const };
        };
        const bad = list.filter(m => m.feeling === 'Negative');
        const good = bad.filter(m => m.repliedAt).length;
        const felt = list.filter(m => recent(m.receivedAt, today) && ['Positive', 'Mixed', 'Negative'].includes(text(m.feeling)));
        const happy = felt.filter(m => m.feeling === 'Positive').length;
        return [
          { label: 'New messages', value: String(fresh.length), note: `${fresh.filter(m => m.feeling === 'Negative').length} negative`, tone: fresh.length ? 'at' : 'ok', icon: 'inbox', tab: 'New' },
          { label: 'First reply time', value: !answered.length ? '—' : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : `${hours.toFixed(1).replace(/\.0$/, '')} h`, note: 'Target 2 h', tone: !answered.length ? 'nu' : hours <= 2 ? 'ok' : 'at', icon: 'clock' },
          rating('Google', 'Google review'), rating('TripAdvisor', 'TripAdvisor'),
          { label: 'Negative reviews answered', value: percent(good, bad.length), note: 'Target 100%', tone: !bad.length ? 'nu' : good === bad.length ? 'ok' : 'cr', icon: 'checks', tab: 'Negative' },
          { label: 'Feeling · 30 days', value: percent(happy, felt.length), note: felt.length ? 'positive' : 'No messages in 30 days', tone: !felt.length ? 'nu' : happy / felt.length >= 0.7 ? 'ok' : 'at', icon: 'heart', tab: 'Positive' },
        ];
      },
      tabs: [
        { label: 'New', match: m => status(m) === 'New' }, ...['Negative', 'Question', 'Positive'].map(label => ({ label, match: (m: Rec) => m.feeling === label })),
        { label: 'Replied', match: m => status(m) === 'Replied' },
      ],
      filters: [{ key: 'source', label: 'Source', value: m => text(m.source) }, { key: 'assigned', label: 'Assigned', value: m => text(m.assigned) ? person(m.assigned) : 'Not assigned' }],
      panels: list => {
        const counts = new Map<string, number>();
        list.filter(m => recent(m.receivedAt, today)).flatMap(m => topicsOf(m.message)).forEach(topic => counts.set(topic, (counts.get(topic) || 0) + 1));
        const topics = [...counts].sort((a, b) => b[1] - a[1]);
        const answered = ['Negative', 'Mixed', 'Positive'].map(feeling => { const rows = list.filter(m => m.feeling === feeling); return { feeling, all: rows.length, done: rows.filter(m => m.repliedAt).length }; }).filter(r => r.all);
        return <>
          <Panel title="What reviews talk about · 30 days" sub="Mentions" icon="msg" empty={!topics.length && 'No messages in the last 30 days name a known topic.'}>
            <Bars items={topics.map(([label, n]) => ({ label, share: n / topics[0][1], text: String(n), tone: ['Parking', 'Toilets and cleaning', 'Booking website'].includes(label) ? 'at' : 'ok' }))} />
          </Panel>
          <Panel title="Reviews answered" sub="Answer every negative review and about half of the positive ones" icon="checks" empty={!answered.length && 'No reviews logged yet.'}>
            <Bars items={answered.map(r => ({ label: `${r.feeling} · ${r.done} of ${r.all}`, share: r.done / r.all, text: percent(r.done, r.all), tone: r.done === r.all || (r.feeling !== 'Negative' && r.done / r.all >= 0.5) ? 'ok' : r.feeling === 'Negative' ? 'cr' : 'at' }))} />
          </Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (list, show) => <CardsView rows={list} open={show} face={m => ({
        id: text(m.id), title: text(m.message).slice(0, 110), ref: `${text(m.source)} · ${text(m.from)}`, status: status(m), tone: TONE[status(m)] || 'nu',
        lines: [['Feeling', text(m.feeling)], ['Rating', isReview(m) ? `${num(m.rating)} / 5` : '—'], ['Waiting', waiting(m)], ['Assigned', text(m.assigned) ? person(m.assigned) : 'Not assigned']],
      })} /> }],
      flow: ['New', 'Assigned', 'Replied', 'Closed'], flowStage: m => status(m) === 'Sent to team' || (status(m) === 'New' && text(m.assigned)) ? 'Assigned' : status(m),
      extraButtons: [
        { label: 'Saved replies', icon: 'book', form: {
          title: 'Saved replies', submit: 'Save reply',
          sections: [{ legend: 'Reply', fields: [{ name: 'old', label: 'Change a saved reply', kind: 'select', options: replies }, { name: 'title', label: 'Name', required: true }, { name: 'text', label: 'Reply', kind: 'textarea', required: true, wide: true }] }],
          onValue: (name, v): Values => name === 'old' && v.old ? { title: v.old, text: savedText(v.old) } : {},
          hint: () => <p className="fnote">{replies.length ? `${replies.length === 1 ? '1 saved reply' : replies.length + ' saved replies'}. They are offered when you answer a message.` : 'No saved replies yet. The ones you save are offered when you answer a message.'}</p>,
          onSubmit: v => save('inbox', { action: 'saved-reply', title: v.title, text: v.text }, 'Reply saved'),
        } },
        { label: 'Ask guests for a review', icon: 'star', form: {
          title: 'Ask a guest for a review', submit: 'Save and open email', sections: [{ legend: 'Guest', fields: [{ name: 'guest', label: 'Guest name', required: true }, { name: 'email', label: 'Email', required: true }] }],
          hint: () => <p className="fnote">Your email program opens with the message ready. The ERP keeps who was asked, {plural(data.reviewAsks.length, 'guest')} so far.</p>,
          onSubmit: async v => {
            const saved = await save('inbox', { action: 'ask-review', guest: v.guest, email: v.email }, 'Saved. Send the message from your email program.');
            if (!saved.error) window.location.href = `mailto:${encodeURIComponent(v.email.trim())}?subject=${encodeURIComponent('How was your visit to Fujairah Adventures?')}&body=${encodeURIComponent(`Dear ${v.guest},\n\nThank you for visiting Fujairah Adventures. We would be grateful for a short review on Google or TripAdvisor. It helps other guests and our team.\n\nFujairah Adventures`)}`;
            return saved;
          },
        } },
      ],
      createLabel: 'Log message', onCreate: () => undefined,
      form: { title: 'Log message', submit: 'Save message', sections: [{ legend: 'Message', fields }], flowNote: 'New → Assigned → Replied → Closed', onSubmit: v => save('inbox', { action: 'create', ...v }, 'Message saved') },
      edit: {
        title: 'Edit message', submit: 'Save changes', sections: [{ legend: 'Message', fields: [...fields, { name: 'feeling', label: 'Feeling', kind: 'select', options: FEELINGS }] }],
        values: m => ({ source: text(m.source), from: text(m.from), message: text(m.message), rating: isReview(m) ? text(m.rating) : '', feeling: text(m.feeling) }), onSave: (m, v) => save('inbox', { action: 'update', id: m.id, ...v }, 'Message saved'),
      },
      canEdit: open,
      actions: [
        { label: 'Reply', tone: 'primary', show: open, ask: {
          title: 'Reply', submit: 'Save reply', note: 'Send the answer on the same channel. The ERP keeps it and stops the reply clock.', initial: m => ({ reply: text(m.reply) || suggestReply(m) }),
          fields: [...(replies.length ? [{ name: 'saved', label: 'Use a saved reply', kind: 'select' as const, options: replies }] : []), { name: 'reply', label: 'Reply', kind: 'textarea', required: true }],
          onValue: (name, v): Values => name === 'saved' && v.saved ? { reply: savedText(v.saved) } : {},
        }, run: (m, v) => save('inbox', { action: 'reply', id: m.id, reply: v?.reply }, 'Reply saved') },
        { label: 'Assign', show: open, ask: { title: 'Assign', submit: 'Assign', initial: m => ({ assigned: text(m.assigned) }), fields: [{ name: 'assigned', label: 'Person', kind: 'select', options: page.team, required: true }] },
          run: (m, v) => save('inbox', { action: 'assign', id: m.id, assigned: v?.assigned }, 'Assigned') },
        { label: 'Send to team', show: m => open(m) && !m.teamRef, ask: {
          title: 'Send to team', submit: 'Send', note: 'IT gets a support ticket. The other departments get a request in their own list.',
          fields: [{ name: 'team', label: 'Team', kind: 'select', options: Object.keys(TEAMS), required: true }, { name: 'note', label: 'What should they do', kind: 'textarea', required: true }],
        }, run: (m, v) => save('inbox', { action: 'team', id: m.id, ...v }, 'Sent to the team') },
        { label: 'Close', show: open, run: m => save('inbox', { action: 'close', id: m.id }, 'Closed') },
      ],
      ...page.extras(),
      more: m => [
        ['Full message', text(m.message)], ['Received', stampText(m.receivedAt)], ['Sent to', text(m.team) ? `${text(m.team)} · ${text(m.teamRef)}` : '—'], ...(text(m.teamNote) ? [['Asked the team to', text(m.teamNote)] as [string, string]] : []),
        ...(text(m.reply) ? [['Our reply', text(m.reply)], ['Replied by', `${person(m.repliedBy)} · after ${gapText(m.receivedAt, m.repliedAt)}`]] as [string, string][] : [['Suggested reply', suggestReply(m)] as [string, string]]),
      ],
    };
  }, [page, data, today, person, save]);

  return <ProtoV2 label="Inbox and reviews"><PageV2 config={config} rows={data.messages} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
