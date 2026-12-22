'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RowAction, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { hasOrganizationAccess, inDepartment, isMarketingManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import { bookingsByChannel, campaignStage, leadStage, num, SETTINGS, type LineMoney, type MarketingSettings, type Rec } from '@/lib/marketing-rules';
import { Bars, dayText, daysBetween, iso, Panel, post, sentence, stampText, sum, todayIso, type Saved } from '../projects/shared';

/*
 * What every Marketing page shares: the one snapshot from /api/marketing, saving
 * through /api/marketing/<area>, names, who may decide, the drawer's Documents,
 * History and Comments, and the numbers of a campaign.
 */

export const HOME = { label: 'Marketing', href: '/marketing' };
export const text = (value: unknown) => String(value ?? '').trim();
export const REASON = [{ name: 'reason', label: 'Reason', kind: 'textarea' as const, required: true }];

interface Snapshot {
  today: string; settings: MarketingSettings; names: Record<string, string>; lines: LineMoney[]; financeBudget: number;
  campaigns: Rec[]; transfers: Rec[]; approvals: Rec[]; files: Rec[]; comments: Rec[]; history: Rec[];
  expenses: Rec[]; posts: Rec[]; messages: Rec[]; replies: Rec[]; figures: Rec[]; reviewAsks: Rec[]; audiences: Rec[]; contacts: Rec[]; consents: Rec[];
  leads: Rec[]; quotes: Rec[]; bookings: Rec[]; requests: Rec[]; media: Rec[]; downloads: Rec[]; partners: Rec[]; jobs: Rec[]; reports: Rec[]; nps: Rec[]; events: Rec[];
}
const EMPTY: Snapshot = {
  today: todayIso(), settings: SETTINGS, names: {}, lines: [], financeBudget: 0, campaigns: [], transfers: [], approvals: [], files: [], comments: [], history: [],
  expenses: [], posts: [], messages: [], replies: [], figures: [], reviewAsks: [], audiences: [], contacts: [], consents: [], leads: [], quotes: [], bookings: [],
  requests: [], media: [], downloads: [], partners: [], jobs: [], reports: [], nps: [], events: [],
};

/** One label per record; the reference is added when two share a name. */
export function labelsOf(rows: Rec[], nameOf: (row: Rec) => string) {
  const seen = new Map<string, number>();
  rows.forEach(row => seen.set(nameOf(row), (seen.get(nameOf(row)) || 0) + 1));
  const label = new Map(rows.map(row => [text(row.id), (seen.get(nameOf(row)) || 0) > 1 ? `${nameOf(row)} (${text(row.ref || row.id)})` : nameOf(row)]));
  const id = new Map([...label].map(([key, value]) => [value, key]));
  return { all: [...label.values()], label: (key: unknown) => label.get(text(key)) || '', id: (value: unknown) => id.get(text(value)) || '' };
}

export const agoDays = (value: unknown, today: string) => iso(value) ? Math.max(0, daysBetween(iso(value), today)) : 0;
/** Within the last `days` days, today included. */
export const recent = (value: unknown, today: string, days = 30) => { const gap = daysBetween(iso(value), today); return gap >= 0 && gap < days; };
export const oldest = (rows: Rec[], key: string, today: string) => Math.max(0, ...rows.map(row => agoDays(row[key], today)));
/** 42 min / 3 h / 2 days between two moments. */
export function gapText(from: unknown, to: unknown = new Date().toISOString()): string {
  const minutes = Math.round((Date.parse(text(to)) - Date.parse(text(from))) / 60000);
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.max(0, minutes)} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} days`;
}
export const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '—';
export const compact = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K` : n.toLocaleString('en-US');

/** The newest value typed in for a monthly figure, and the one before it. */
export function figure(figures: Rec[], name: string): { value: number; month: string; before: number } | null {
  const rows = figures.filter(f => f.figure === name).sort((a, b) => text(b.month).localeCompare(text(a.month)));
  return rows.length ? { value: num(rows[0].value), month: text(rows[0].month), before: num(rows[1]?.value) } : null;
}
export function followers(figures: Rec[]) {
  const nets = [...new Set(figures.map(f => text(f.figure)).filter(name => name.startsWith('Followers')))].map(name => figure(figures, name)!);
  return { any: nets.length > 0, total: sum(nets, n => n.value), change: sum(nets.filter(n => n.before), n => n.value - n.before) };
}

/** A campaign's channels, from the saved list or an older single name. */
export function channelsOf(campaign: Rec): string[] {
  const raw = text(campaign.channels);
  try { return ((raw.startsWith('[') ? JSON.parse(raw) : raw.split(',')) as unknown[]).map(text).filter(Boolean); } catch { return []; }
}

export interface CampaignNumbers { bookings: number; value: number; leads: number; spent: number; reach: number; reached: number; best: string }
/** What a campaign brought in and cost. `reached` counts what its goal is measured in. */
export function campaignNumbers(data: Snapshot, campaign: Rec): CampaignNumbers {
  const mine = (rows: Rec[]) => rows.filter(row => row.campaignId === campaign.id);
  const booked = mine(data.bookings);
  const bookings = sum(booked, b => num(b.count));
  const leads = mine(data.leads).length;
  const reach = sum(mine(data.posts), p => num(p.reach));
  const [top] = bookingsByChannel(booked, 'last touch');
  return {
    bookings, leads, reach, value: sum(booked, b => num(b.value)), spent: sum(mine(data.expenses).filter(e => e.stage === 'Paid'), e => num(e.paidAmount ?? e.amount)),
    reached: campaign.goal === 'Leads' ? leads : campaign.goal === 'Awareness' ? reach : bookings, best: top ? `${top[0]} · ${percent(top[1], bookings)} of bookings` : '—',
  };
}

export type MarketingPage = ReturnType<typeof useMarketing>;

export function useMarketing() {
  const { currentUser, employees } = useERP();
  const covering = useCoveringFor(currentUser?.username);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/marketing');
      if (mine !== turn.current) return;
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  return useMemo(() => {
    const today = data.today;
    const me = [currentUser?.username, currentUser?.name].map(normalizeAccess).filter(Boolean);
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const seats = [...(currentUser ? [currentUser] : []), ...covering];
    const manager = seats.some(u => isMarketingManager(u) || hasOrganizationAccess(u));
    const finance = seats.some(u => isSystemAdministrator(u) || (inDepartment(u, 'Finance', 'Accounting') && normalizeAccess(u.role) === 'manager'));
    const covered = covering.flatMap(u => [u.username, u.name]).map(normalizeAccess);
    const active = (employees || []).filter(e => normalizeAccess(e.status || 'active') === 'active' && e.name);
    const names = (list: typeof active) => [...new Set(list.map(e => e.name))].sort((a, b) => a.localeCompare(b));
    const save = async (area: string, body: Rec, message?: string): Promise<Saved> => {
      const result = await post('/api/marketing/' + area, body, message);
      if (!result.error) await reload();
      return result;
    };
    const people = names(active);
    const team = names(active.filter(e => /marketing|design|photo/i.test(text(e.dept))));
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';
    const campaigns = labelsOf(data.campaigns, row => text(row.name));
    /** Whether this account may decide something waiting at `stage` and made by `owners`. The server checks again. */
    const decides = (stage: string, ...owners: unknown[]) => (stage === 'Finance' ? finance : manager)
      && (isSystemAdministrator(currentUser) || !owners.some(who => who && (isMe(who) || covered.includes(normalizeAccess(who)))));
    return {
      data, today, year: today.slice(0, 4), month: today.slice(0, 7), loading, error, reload, save, manager, finance, isMe, decides, person, people,
      staff: hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Marketing', 'Marketing Management'),
      /** Marketing's own people first; everyone when none are recorded. */
      team: team.length ? team : people,
      depts: [...new Set(active.map(e => text(e.dept)).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
      mayChange: (row: Rec, ...others: unknown[]) => manager || [row.createdBy, row.owner, ...others].some(isMe),
      campaigns,
      campaignLabels: (stages?: string[]) => data.campaigns.filter(c => (stages ?? ['Draft', 'In approval', 'Approved', 'Live', 'Paused']).includes(campaignStage(c, today))).map(c => campaigns.label(c.id)),
      filesOf: (id: unknown) => data.files.filter(f => f.recordId === id),
      extras: (idOf: (row: Rec) => string = row => text(row.id)) => ({
        documents: (row: Rec) => data.files.filter(f => f.recordId === idOf(row)).map(f => ({
          name: text(f.name), href: fileHref(f.id),
          meta: `${text(f.uploadedBy)} · ${dayText(f.uploadedAt)} · ${num(f.size) >= 1048576 ? (num(f.size) / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(num(f.size) / 1024)) + ' KB'}`,
        })),
        history: (row: Rec) => data.history.filter(h => h.recordId === idOf(row)).map(h => ({ title: [sentence(text(h.action)), text(h.details)].filter(Boolean).join(' · '), meta: `${person(h.actor)} · ${stampText(h.date)}` })),
        comments: (row: Rec) => data.comments.filter(c => c.recordId === idOf(row)).map(c => ({ who: text(c.who), when: stampText(c.date), text: text(c.text) })),
        onComment: (row: Rec, words: string) => save('notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
        onAttach: (row: Rec, files: string) => save('notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
      }),
      /** The Approve, Return and Reject buttons of a register. */
      decisions: (area: string, waiting: (row: Rec) => boolean): RowAction<Rec>[] => [
        { label: 'Approve', tone: 'primary', show: waiting, run: row => save(area, { action: 'approve', id: row.id }, 'Approved') },
        { label: 'Return', show: waiting, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (row, v) => save(area, { action: 'return', id: row.id, reason: v?.reason }, 'Returned') },
      ],
    };
  }, [data, loading, error, reload, currentUser, employees, covering]);
}

export const fileHref = (id: unknown, show = false) => `/api/marketing?file=${encodeURIComponent(text(id))}${show ? '&show=1' : ''}`;
/** Saves a file from a link without leaving the page. */
export function saveFile(href: string, name: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
}

export const leadName = (lead: Rec) => text(lead.company) || text(lead.contact) || [text(lead.firstName), text(lead.lastName)].filter(Boolean).join(' ') || 'Lead';
export const openLead = (lead: Rec) => !['Won', 'Lost'].includes(leadStage(lead));

/** Bookings that came in through each channel, under the chosen way of counting. */
export function ChannelPanel({ bookings, model }: { bookings: Rec[]; model: string }) {
  const rows = bookingsByChannel(bookings, model);
  return (
    <Panel title="Bookings by channel · 30 days" sub={`Counted from the tracking link at booking · ${model}`} icon="chart" empty={!rows.length && 'No bookings recorded in the last 30 days. Use Record results on a live campaign.'}>
      <Bars items={rows.map(([label, n]) => ({ label, share: n / rows[0][1], text: String(n), tone: 'in' as Tone }))} />
    </Panel>
  );
}
