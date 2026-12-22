'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { num, POST_CHANNELS, POST_RIGHTS, postStage, type Rec } from '@/lib/marketing-rules';
import { addDays, Bars, BoardView, dayText, daysBetween, Facts, iso, MonthView, Panel, plural, Steps, sum, type CardFace, type Values } from '../projects/shared';
import { compact, followers, HOME, oldest, percent, recent, REASON, text, useMarketing } from './useMarketing';

/* Marketing · Content & Social (09-Marketing--content.html), over /api/marketing/content. */

const TONE: Record<string, Tone> = { Idea: 'nu', Drafting: 'in', 'Needs approval': 'at', Scheduled: 'in', Published: 'ok' };
const STAGES = Object.keys(TONE);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const languages = (p: Rec) => [text(p.content) && 'EN', text(p.captionAr) && 'AR'].filter(Boolean).join(' + ') || '—';
const publishDay = (p: Rec) => iso(p.postedDate) || iso(p.scheduledDate);
const timeOf = (p: Rec) => text(p.scheduledTime);
const rate = (list: Rec[]) => { const reach = sum(list, p => num(p.reach)); return reach ? sum(list, p => num(p.engagement)) / reach : 0; };
const share = (value: number) => `${(value * 100).toFixed(1)}%`;
const monthText = (month: string) => dayText(month + '-01').slice(2);

export default function ContentV2() {
  const page = useMarketing();
  const { data, today, mayChange, person, save, campaigns } = page;
  const [extra, setExtra] = useState<'' | 'best' | 'year'>('');

  const config = useMemo<PageConfig<Rec>>(() => {
    const campaignOf = (p: Rec) => campaigns.label(p.campaignId) || text(p.campaignName);
    const mine = (p: Rec) => page.decides('Marketing Manager', p.createdBy, p.owner);
    const decides = (p: Rec) => postStage(p) === 'Needs approval' && mine(p);
    const fields = (editing: boolean): FormField[] => [
      { name: 'platform', label: 'Channel', kind: 'select', options: POST_CHANNELS, required: true }, { name: 'campaign', label: 'Campaign', kind: 'select', options: page.campaignLabels() },
      { name: 'content', label: 'Caption (English)', kind: 'textarea', required: true, wide: true }, { name: 'captionAr', label: 'Caption (Arabic)', kind: 'textarea', required: true, wide: true },
      { name: 'scheduledDate', label: 'Publish on', kind: 'date', required: true }, { name: 'rights', label: 'Media rights', kind: 'select', options: POST_RIGHTS, required: true },
      { name: 'files', label: editing ? 'Add media' : 'Media', kind: 'file', video: true, required: !editing, wide: true },
    ];
    const body = (v: Values): Rec => { const { campaign, ...rest } = v; return { ...rest, campaignId: campaigns.id(campaign) }; };
    const face = (p: Rec): CardFace => ({
      id: text(p.id), title: text(p.title) || 'Post', ref: text(p.ref || p.id), status: postStage(p), tone: TONE[postStage(p)] || 'nu',
      lines: [['Channel', text(p.platform) || '—'], ['Publish', dayText(publishDay(p), false)], ['Languages', languages(p)], ['Owner', person(p.owner)]],
    });
    return {
      title: 'Content & Social', purpose: 'Marketing · every post, email and web item on one calendar, from idea to published, in English and Arabic',
      crumb: 'Content & Social', home: HOME, icon: 'share', titleFirst: true, onRefresh: page.reload, attachVideo: true,
      idOf: p => text(p.id), detailRef: p => text(p.ref || p.id), detailTitle: p => text(p.title) || 'Post', statusOf: postStage, statusTone: TONE, dateOf: publishDay,
      searchText: p => [p.title, p.ref, p.platform, p.content, p.captionAr, campaignOf(p), person(p.owner), postStage(p)].join(' '),
      listTitle: 'Posts', emptyText: 'No posts yet. Write the first one with New post.',
      columns: [
        { key: 'title', label: 'Post' }, { key: 'platform', label: 'Channel' }, { key: 'campaign', label: 'Campaign', value: p => campaignOf(p) || '—' },
        { key: 'publish', label: 'Publish', value: p => [dayText(publishDay(p), false), timeOf(p)].filter(Boolean).join(' · ') }, { key: 'languages', label: 'Languages', value: languages },
        { key: 'owner', label: 'Owner', kind: 'person', value: p => person(p.owner) }, { key: 'reach', label: 'Reach', kind: 'num', value: p => num(p.reach).toLocaleString('en-US') }, { key: 'status', label: 'Status', kind: 'status', value: postStage },
      ],
      kpis: list => {
        const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
        const soon = list.filter(p => postStage(p) === 'Scheduled' && week.includes(iso(p.scheduledDate)));
        const gaps = week.filter(day => !soon.some(p => iso(p.scheduledDate) === day)).length;
        const waiting = list.filter(p => postStage(p) === 'Needs approval');
        const out = list.filter(p => postStage(p) === 'Published');
        const now = out.filter(p => recent(publishDay(p), today));
        const before = sum(out.filter(p => recent(publishDay(p), addDays(today, -30))), p => num(p.reach));
        const reach = sum(now, p => num(p.reach));
        const growth = before ? Math.round((reach / before - 1) * 100) : 0;
        const fans = followers(data.figures);
        const both = list.filter(p => text(p.content) && text(p.captionAr)).length;
        return [
          { label: 'Scheduled · 7 days', value: String(soon.length), note: gaps ? `${plural(gaps, 'day')} without a post` : 'Every day covered', tone: gaps ? 'at' : 'ok', icon: 'cal', tab: 'Scheduled' },
          { label: 'Needs approval', value: String(waiting.length), note: waiting.length ? `Oldest ${plural(oldest(waiting, 'submittedAt', today), 'day')}` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Needs approval' },
          { label: 'Reach · 30 days', value: compact(reach), note: before ? `${growth >= 0 ? '+' : ''}${growth}% on the 30 days before` : 'From the results you save', tone: growth < 0 ? 'at' : 'ok', icon: 'eye', tab: 'Published' },
          { label: 'Engagement', value: rate(now) ? share(rate(now)) : '—', note: 'Interactions ÷ reach', tone: 'in', icon: 'heart' },
          { label: 'Followers', value: fans.any ? compact(fans.total) : '—', note: fans.any ? fans.change ? `${fans.change > 0 ? '+' : ''}${fans.change.toLocaleString('en-US')} on the month before` : 'Typed in once a month' : 'Add monthly figures in Reports', tone: !fans.any ? 'nu' : fans.change < 0 ? 'at' : 'ok', icon: 'users' },
          { label: 'Arabic and English', value: percent(both, list.length), note: 'Posts in both', tone: !list.length ? 'nu' : both === list.length ? 'ok' : 'at', icon: 'globe' },
        ];
      },
      tabs: STAGES.map(label => ({ label, match: p => postStage(p) === label })),
      filters: [{ key: 'platform', label: 'Channel', value: p => text(p.platform) }, { key: 'campaign', label: 'Campaign', value: campaignOf }, { key: 'owner', label: 'Owner', value: p => person(p.owner) }],
      panels: list => {
        const soon = (value: unknown) => { const gap = daysBetween(today, iso(value)); return gap >= 0 && gap < 7; };
        const next = list.filter(p => ['Scheduled', 'Needs approval', 'Drafting'].includes(postStage(p)) && soon(p.scheduledDate));
        const steps = [
          ...next.map(p => ({ key: text(p.id), at: iso(p.scheduledDate) + timeOf(p), date: dayText(p.scheduledDate, false), tone: TONE[postStage(p)], text: `${text(p.platform)} · ${text(p.title)}${postStage(p) === 'Scheduled' ? '' : ` (${postStage(p).toLowerCase()})`}` })),
          ...data.events.filter(e => soon(e.startDate)).map(e => ({ key: 'event-' + e.id, at: iso(e.startDate), date: dayText(e.startDate, false), tone: 'nu' as Tone, text: `Event · ${text(e.title)}` })),
        ].sort((a, b) => a.at.localeCompare(b.at));
        const slots = new Map<string, Rec[]>();
        list.filter(p => postStage(p) === 'Published' && num(p.reach) && publishDay(p)).forEach(p => {
          const slot = `${DAYS[new Date(publishDay(p)).getUTCDay()]}${timeOf(p) ? ` · ${timeOf(p).slice(0, 2)}:00` : ''}`;
          slots.set(slot, [...(slots.get(slot) || []), p]);
        });
        const best = [...slots].map(([label, posts]) => ({ label, posts, value: rate(posts) })).sort((a, b) => b.value - a.value).slice(0, 6);
        const month = today.slice(0, 7);
        const yearAgo = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
        const [now, then] = [month, yearAgo].map(m => list.filter(p => postStage(p) === 'Published' && publishDay(p).startsWith(m)));
        const reach = (posts: Rec[]) => compact(sum(posts, p => num(p.reach)));
        return <>
          <Panel title="This week" sub="Content calendar" icon="cal" empty={!steps.length && 'Nothing is planned for the next 7 days.'}><Steps items={steps} /></Panel>
          {extra === 'best' ? (
            <Panel title="Best time to post" sub="Engagement of your own published posts" icon="clock" empty={!best.length && 'Save the reach and interactions of published posts first. The best days then show here.'}>
              <Bars items={best.map(b => ({ label: `${b.label} · ${plural(b.posts.length, 'post')}`, share: best[0].value ? b.value / best[0].value : 0, text: share(b.value), tone: 'ok' }))} />
            </Panel>
          ) : extra === 'year' ? (
            <Panel title="Compare with last year" sub={`${monthText(month)} against ${monthText(yearAgo)}`} icon="history" empty={!now.length && !then.length && 'No published posts in this month or the same month last year.'}>
              <Facts items={[['Posts', `${now.length} (last year ${then.length})`], ['Reach', `${reach(now)} (last year ${reach(then)})`], ['Engagement', `${share(rate(now))} (last year ${share(rate(then))})`]]} />
            </Panel>
          ) : null}
        </>;
      },
      firstView: 'Calendar', viewOrder: ['Calendar', 'Board', 'Table'],
      views: [
        { label: 'Calendar', render: (list, open) => <MonthView items={list.filter(p => publishDay(p)).map(p => ({ id: text(p.id), date: publishDay(p), title: `${text(p.platform)} · ${text(p.title)}`, tone: TONE[postStage(p)] || 'nu', open: () => open(p) }))} /> },
        { label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={STAGES} stageOf={postStage} face={face} /> },
      ],
      flow: ['Idea', 'Drafting', 'Marketing Manager', 'Scheduled', 'Published'], flowStage: p => postStage(p) === 'Needs approval' ? 'Marketing Manager' : postStage(p),
      extraButtons: [
        { label: 'Best time to post', icon: 'clock', run: () => setExtra(now => now === 'best' ? '' : 'best') },
        { label: 'Compare with last year', icon: 'history', run: () => setExtra(now => now === 'year' ? '' : 'year') },
      ],
      createLabel: 'New post', onCreate: () => undefined,
      form: {
        title: 'New post', sections: [{ legend: 'Post', fields: fields(false) }], submit: data.settings.postsNeedApproval ? 'Send for approval' : 'Schedule', flowNote: data.settings.postsNeedApproval ? 'Marketing Manager → Scheduled → Published' : 'Scheduled → Published',
        hint: v => text(v.content) && !text(v.captionAr) ? <p className="rnote at"><span>Add the Arabic caption too. A post cannot be sent in one language only.</span></p> : null,
        onSubmit: v => save('content', { action: 'create', ...body(v) }, data.settings.postsNeedApproval ? 'Sent for approval' : 'Scheduled'), onDraft: v => save('content', { action: 'draft', ...body(v) }, 'Saved as draft'),
      },
      edit: {
        title: 'Edit post', submit: 'Save changes', sections: [{ legend: 'Post', fields: fields(true) }],
        values: p => ({ platform: text(p.platform), campaign: campaigns.label(p.campaignId), content: text(p.content), captionAr: text(p.captionAr), scheduledDate: iso(p.scheduledDate), rights: text(p.rights) }),
        onSave: (p, v) => save('content', { action: 'update', id: p.id, ...body(v) }, 'Post saved'),
      },
      canEdit: p => mayChange(p) && postStage(p) !== 'Published',
      canDelete: p => !mayChange(p) ? false : ['Idea', 'Drafting'].includes(postStage(p)) || 'Only an idea or a draft can be deleted.', onDelete: p => save('content', { action: 'delete', id: p.id }, 'Post deleted'),
      actions: [
        page.decisions('content', decides)[0],
        { label: 'Send for approval', tone: 'primary', show: p => ['Idea', 'Drafting'].includes(postStage(p)) && mayChange(p), run: p => save('content', { action: 'submit', id: p.id }, 'Sent for approval') },
        { label: 'Schedule', show: p => postStage(p) === 'Scheduled' && mayChange(p), ask: {
          title: 'Schedule', submit: 'Save time', initial: p => ({ date: iso(p.scheduledDate), time: timeOf(p) }), fields: [{ name: 'date', label: 'Publish on', kind: 'date', required: true }, { name: 'time', label: 'Time (HH:MM)' }],
        }, run: (p, v) => save('content', { action: 'schedule', id: p.id, ...v }, 'Scheduled') },
        { label: 'Publish now', tone: 'primary', show: p => postStage(p) === 'Scheduled' && mayChange(p), ask: {
          title: 'Mark as published', submit: 'Publish', note: 'Post it on the channel first: the ERP is not connected to it. Then paste the link here.', fields: [{ name: 'link', label: 'Link to the post' }],
        }, run: (p, v) => save('content', { action: 'publish', id: p.id, link: v?.link }, 'Published') },
        { label: 'Save results', tone: 'primary', show: p => postStage(p) === 'Published' && mayChange(p), ask: {
          title: 'Save results', submit: 'Save results', initial: p => ({ reach: num(p.reach) ? text(p.reach) : '', engagement: num(p.engagement) ? text(p.engagement) : '' }),
          fields: [{ name: 'reach', label: 'Reach', kind: 'number', required: true }, { name: 'engagement', label: 'Likes, comments and shares', kind: 'number', required: true }],
        }, run: (p, v) => save('content', { action: 'results', id: p.id, ...v }, 'Results saved') },
        { label: 'Return', show: p => ['Needs approval', 'Scheduled'].includes(postStage(p)) && mine(p), ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (p, v) => save('content', { action: 'return', id: p.id, reason: v?.reason }, 'Returned') },
      ],
      ...page.extras(),
      more: p => [
        ['Caption (English)', text(p.content) || '—'], ['Caption (Arabic)', text(p.captionAr) || '—'],
        ['Engagement', num(p.reach) ? `${share(rate([p]))} · ${plural(num(p.engagement), 'interaction')}` : '—'], ['Media rights', text(p.rights) || '—'], ['Approved by', text(p.reviewer) || 'Not approved yet'],
        ...(text(p.destinationUrl) ? [['Link', text(p.destinationUrl)] as [string, string]] : []), ...(text(p.decisionReason) ? [['Reason given', text(p.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, extra, mayChange, person, save, campaigns]);

  return <ProtoV2 label="Content and social"><PageV2 config={config} rows={data.posts} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
