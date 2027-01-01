'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { DeskFrame, DeskProvider, type DeskButton, type DeskSetup } from '@/components/proto-v2/desk';
import type { Kpi, PageConfig, Tone } from '@/components/proto-v2/types';
import { assetViewHref, type AssetView } from '@/data/asset-navigation';
import {
  assetStage, checkDue, groupOf, holderOf, isSafety, itemsOf, lifeEnd, num, placeOf, placeText, retireDate, siteOf, text, type Row,
} from '@/lib/asset-rules';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { esc, htmlTable, printPage, useAsk } from '../../events/useEvents';
import { dayText, money, plural, stampText, type Saved } from '../../projects/shared';
import { byCode } from '../parts';
import { STAGE_TONE } from '../stages';
import { fileHref, tagOf, useAssets, type AssetsPage } from '../useAssets';
import { assetsDeskCss } from './assetsDeskCss';

/*
 * The new Assets pages (approved design, 31 Dec 2026): a page with its own tab bar,
 * cards that do one job each, and the full table one press away ("Table view"),
 * which is the register page itself with every column, the columns chooser, the
 * pages, the drawer and all its actions. Any row opens the asset file.
 */

export type DeskPageId = Extract<AssetView, 'dashboard' | 'assets' | 'requests' | 'work-orders' | 'maintenance' | 'inspections' | 'warranties' | 'stock-count' | 'disposal' | 'approvals' | 'reports' | 'settings'>;
interface TabDef { id: string; label: string; icon: IconName }
export const DESK_TABS: Record<DeskPageId, TabDef[]> = {
  dashboard: [{ id: 'today', label: 'Today', icon: 'sun' }, { id: 'week', label: 'This week', icon: 'cal' }],
  assets: [{ id: 'gear', label: 'Gear & batches', icon: 'layers' }, { id: 'life', label: 'Life left', icon: 'clock' }, { id: 'fleet', label: 'Vehicles & boats', icon: 'truck' }, { id: 'finance', label: 'Finance value', icon: 'coins' }],
  requests: [{ id: 'counter', label: 'Counter', icon: 'inbox' }, { id: 'booking', label: 'Booking', icon: 'cal' }, { id: 'kits', label: 'Kits', icon: 'box' }, { id: 'people', label: 'People & clearance', icon: 'users' }],
  'work-orders': [{ id: 'board', label: 'Repair board', icon: 'kanban' }, { id: 'tech', label: 'Technician jobs', icon: 'user' }, { id: 'parts', label: 'Spare parts', icon: 'box' }],
  maintenance: [{ id: 'year', label: 'Year plan', icon: 'cal' }, { id: 'summer', label: 'Before the summer', icon: 'sun' }, { id: 'howto', label: 'How to do it', icon: 'book' }],
  inspections: [{ id: 'now', label: 'Check now', icon: 'shield' }, { id: 'cage', label: 'Quarantine & clearance', icon: 'lock' }, { id: 'lists', label: 'Checklists & certificates', icon: 'checks' }],
  warranties: [{ id: 'cover', label: 'Cover & claims', icon: 'award' }, { id: 'contracts', label: 'Contracts & suppliers', icon: 'file' }],
  'stock-count': [{ id: 'count', label: 'Count', icon: 'qr' }, { id: 'missing', label: 'Missing & wrong place', icon: 'search' }, { id: 'transfers', label: 'Transfers', icon: 'truck' }, { id: 'places', label: 'Locations & stores', icon: 'pin' }],
  disposal: [{ id: 'proposals', label: 'Proposals & assessment', icon: 'scale' }, { id: 'gone', label: 'From yes to gone', icon: 'route' }],
  approvals: [{ id: 'decide', label: 'Decide', icon: 'checks' }, { id: 'buy', label: 'Purchase requests', icon: 'cart' }],
  reports: [{ id: 'answers', label: 'Answers', icon: 'sparkle' }, { id: 'cost', label: 'Cost & use', icon: 'chart' }, { id: 'builder', label: 'Report builder', icon: 'filter' }, { id: 'audit', label: 'Audit folder', icon: 'folder' }],
  settings: [{ id: 'categories', label: 'Categories & numbering', icon: 'tag' }, { id: 'approvals', label: 'Approvals & workflow', icon: 'route' }, { id: 'automation', label: 'Automation & notifications', icon: 'bell' }, { id: 'roles', label: 'Roles & permissions', icon: 'key' }],
};
const HEAD: Record<DeskPageId, { title: string; purpose: string; icon: IconName }> = {
  dashboard: { title: 'Dashboard', purpose: 'What needs action today, and what is at risk this week.', icon: 'home' },
  assets: { title: 'Assets & Gear', purpose: 'Every harness, helmet, rope and paddle: where it is, who has it and how much life it has left', icon: 'layers' },
  requests: { title: 'Requests & Check-out', purpose: 'Prepare the trip, hand over at the counter and take everything back', icon: 'inbox' },
  'work-orders': { title: 'Work Orders & Parts', purpose: 'From the first word about a fault to a tested repair', icon: 'tool' },
  maintenance: { title: 'Maintenance', purpose: 'The whole year of care, on days when nobody needs the asset', icon: 'cal' },
  inspections: { title: 'Inspections & Safety', purpose: 'Check it, photograph it and sign. Unsafe things are locked at once', icon: 'shield' },
  warranties: { title: 'Warranties & Contracts', purpose: 'Never pay for a repair that is covered, and renew before the end date', icon: 'award' },
  'stock-count': { title: 'Stock Count & Locations', purpose: 'Count what is on the shelf, find what is missing and move things between stores', icon: 'qr' },
  disposal: { title: 'Disposal', purpose: 'Keep it or let it go: from the proposal to the day it leaves, with proof', icon: 'trash' },
  approvals: { title: 'Approvals', purpose: 'Everything in Assets that waits for a yes, life-safety first', icon: 'checks' },
  reports: { title: 'Reports & Insights', purpose: 'Answers for the managers, the whole cost of the gear and the audit folder', icon: 'chart' },
  settings: { title: 'Settings & Automation', purpose: 'Numbers, groups, who approves, what runs by itself and who hears about it', icon: 'settings' },
};

/* ── Where the page is: tab, table view, open asset ──────────────────── */

const getSearch = () => window.location.search;
export function useQuery() {
  const search = useSyncExternalStore(subscribeToNavigation, getSearch, () => '');
  return useMemo(() => new URLSearchParams(search), [search]);
}
export const deskHref = (page: DeskPageId, query: Record<string, string | undefined> = {}) => {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => !!entry[1]));
  const words = params.toString();
  return assetViewHref(page) + (words ? `?${words}` : '');
};
export const goDesk = (page: DeskPageId, query: Record<string, string | undefined> = {}) => navigateTo(deskHref(page, query));

/* ── Search inside one tab ─────────────────────────────────────────────── */

const SearchContext = createContext('');
const fits = (query: string, words: string) => !query || words.toLowerCase().includes(query.toLowerCase());

/* ── The page frame ────────────────────────────────────────────────────── */

export interface Report { title: string; headers: string[]; rows: (string | number)[][] }

export async function excel(report: Report) {
  const { utils, writeFile } = await import('xlsx');
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([report.headers, ...report.rows]), report.title.slice(0, 30).replace(/[\\/?*[\]:]/g, ' '));
  writeFile(book, `${report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`);
}

interface FrameProps {
  page: DeskPageId; tab: string; assets: AssetsPage; kpis?: Kpi[]; report?: Report;
  /** Buttons of this page, after Refresh, Excel and PDF. */
  buttons?: DeskButton[];
  /** The page has a full table behind "Table view". */
  table?: boolean;
  /** The asset file and the question windows, drawn inside the page. */
  windows?: ReactNode;
  children: ReactNode;
}
/** The head, the tab bar and the cards of one tab, with the asset file and the windows of the page. */
export function DeskPage({ page, tab, assets, kpis, report, buttons = [], table, windows, children }: FrameProps) {
  const [query, setQuery] = useState('');
  useEffect(() => setQuery(''), [tab]);
  const head = HEAD[page];
  const setup: DeskSetup = {
    ...head, active: tab, kpis,
    tabs: DESK_TABS[page].map((t, i) => ({ id: t.id, label: t.label, icon: t.icon, href: deskHref(page, { tab: i ? t.id : undefined }) })),
    buttons: [
      ...(table ? [{ label: 'Table view', icon: 'list' as IconName, run: () => goDesk(page, { tab: tab === DESK_TABS[page][0].id ? undefined : tab, view: 'table' }) }] : []),
      { label: 'Refresh', icon: 'refresh', run: () => void assets.reload() },
      ...(report ? [
        { label: 'Excel', look: 'btn-excel' as const, run: () => void excel(report) },
        { label: 'PDF', look: 'btn-pdf' as const, run: () => printPage(report.title, `<h1>${esc(report.title)}</h1>${htmlTable(report.headers, report.rows)}`) },
      ] : []),
      ...buttons,
    ],
  };
  return (
    <ProtoV2 label={head.title}>
      <style>{assetsDeskCss}</style>
      <DeskFrame desk={setup}>
        <div className="zz-tsr"><input type="search" placeholder="Search this tab" aria-label="Search this tab" value={query} onChange={e => setQuery(e.target.value)} />{assets.loading ? <small>Loading…</small> : assets.error ? <small role="alert">{assets.error}</small> : null}</div>
        <SearchContext.Provider value={query.trim()}>{children}</SearchContext.Provider>
      </DeskFrame>
      {windows}
    </ProtoV2>
  );
}

/** "Table view": the register page itself, with the desk head and the same tab bar. */
export function TableView({ page, tab, children }: { page: DeskPageId; tab: string; children: ReactNode }) {
  const head = HEAD[page];
  const setup: DeskSetup = {
    ...head, active: tab,
    tabs: DESK_TABS[page].map((t, i) => ({ id: t.id, label: t.label, icon: t.icon, href: deskHref(page, { tab: i ? t.id : undefined }) })),
    buttons: [{ label: 'Card view', icon: 'grid', run: () => goDesk(page, { tab: tab === DESK_TABS[page][0].id ? undefined : tab }) }],
  };
  return <DeskProvider value={setup}>{children}</DeskProvider>;
}

/* ── Cards and lists ───────────────────────────────────────────────────── */

export const Grid = ({ children }: { children: ReactNode }) => <div className="dk-g">{children}</div>;
export const Section = ({ children }: { children: ReactNode }) => <div className="zz-sec">{children}</div>;
export const Tip = ({ tone, title, children }: { tone?: Tone; title: string; children?: ReactNode }) => <div className={`dk-tip ${tone ?? ''}`}><b><Icon name={tone === 'cr' || tone === 'at' ? 'alert' : 'info'} size={16} />{title}</b>{children}</div>;
export const Actions = ({ children }: { children: ReactNode }) => <div className="dk-r">{children}</div>;
export const Btn = ({ label, run, primary, icon, disabled }: { label: string; run: () => void; primary?: boolean; icon?: IconName; disabled?: string }) =>
  <button type="button" className={`btn btn-xs ${primary ? 'btn-primary' : 'btn-secondary'}`} onClick={run} disabled={!!disabled} title={disabled || undefined}>{icon ? <Icon name={icon} size={14} /> : null}{label}</button>;

export interface MiniRow { key: string; cells: ReactNode[]; words: string; run?: () => void }
/** A small table inside a card: rows open what they are about, long lists come in pages. */
export function MiniTable({ head, rows, empty, size = 10 }: { head: { label: string; num?: boolean }[]; rows: MiniRow[]; empty: string; size?: number }) {
  const query = useContext(SearchContext);
  const shown = rows.filter(row => fits(query, row.words));
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [query, rows.length]);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const first = Math.min(at, pages - 1) * size;
  if (!shown.length) return <p className="zz-note">{query ? `Nothing in this card matches “${query}”.` : empty}</p>;
  return (
    <>
      <div className="zz-scroll">
        <table className="zz-mini">
          <thead><tr>{head.map(h => <th key={h.label} className={h.num ? 'n' : ''}>{h.label}</th>)}</tr></thead>
          <tbody>{shown.slice(first, first + size).map(row => (
            <tr key={row.key} {...(row.run ? { tabIndex: 0, role: 'button', style: { cursor: 'pointer' }, onClick: row.run, onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.run!(); } } } : {})}>
              {row.cells.map((cell, i) => <td key={i} className={head[i]?.num ? 'n' : ''}>{cell}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="zz-pg">
          <span>Showing {first + 1} to {Math.min(shown.length, first + size)} of {shown.length}</span>
          <span className="dk-r"><Btn label="Previous" run={() => setAt(Math.max(0, at - 1))} disabled={at ? undefined : 'This is the first page'} /><Btn label="Next" run={() => setAt(Math.min(pages - 1, at + 1))} disabled={at < pages - 1 ? undefined : 'This is the last page'} /></span>
        </div>
      ) : null}
    </>
  );
}

export interface ListItem { key: string; icon?: IconName; tone?: Tone; title: string; text?: string; pill?: string; pillTone?: Tone; words?: string; run?: () => void; action?: string; onAction?: () => void; primary?: boolean }
/** A list of lines with an icon, a pill and one button, filtered by the tab's search. */
export function List({ items, empty, max }: { items: ListItem[]; empty: string; max?: number }) {
  const query = useContext(SearchContext);
  const shown = items.filter(item => fits(query, item.words ?? `${item.title} ${item.text ?? ''} ${item.pill ?? ''}`));
  const [all, setAll] = useState(false);
  if (!shown.length) return <p className="zz-note">{query ? `Nothing in this card matches “${query}”.` : empty}</p>;
  const cut = max && !all ? shown.slice(0, max) : shown;
  return (
    <>
      <ul className="dk-l">
        {cut.map(it => {
          const words = <><b>{it.title}</b>{it.text ? <small>{it.text}</small> : null}</>;
          return (
            <li key={it.key}>
              <i className={`dk-ic ${it.tone ?? 'in'}`}><Icon name={it.icon ?? 'box'} size={17} /></i>
              {it.run ? <button type="button" className="dk-tap" onClick={it.run}>{words}</button> : <div>{words}</div>}
              {it.pill ? <span className={`pill ${it.pillTone ?? it.tone ?? 'nu'}`}>{it.pill}</span> : null}
              {it.action ? <button type="button" className={`btn btn-xs ${it.primary ? 'btn-primary' : 'btn-secondary'}`} onClick={it.onAction}>{it.action}</button> : null}
            </li>
          );
        })}
      </ul>
      {cut.length < shown.length ? <Actions><Btn label={`Show all ${shown.length}`} run={() => setAll(true)} /></Actions> : null}
    </>
  );
}

export const Pill = ({ tone = 'nu', children }: { tone?: Tone; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;

/* ── Asking before a step that changes something ───────────────────────── */

interface Question { title: string; text: string; yes: string; danger?: boolean; run: () => Promise<Saved> }
/** A confirm window: says what will happen, and runs it only after Yes. */
export function useConfirm(say: (words: string) => void) {
  const [open, setOpen] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setOpen(null); setError(''); setBusy(false); };
  const node = open ? (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget && !busy) close(); }}>
      <div className="mdl cfm" role="alertdialog" aria-modal="true" aria-labelledby="dk-cfm-h">
        <header><h2 id="dk-cfm-h">{open.title}</h2><button type="button" className="xb" aria-label="Close" onClick={close} disabled={busy}><Icon name="x" size={18} /></button></header>
        <div className="mb"><p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{open.text}</p>{error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}</div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className={`btn ${open.danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} aria-busy={busy} onClick={async () => {
            setBusy(true); setError('');
            const result = await open.run();
            setBusy(false);
            if (result.error) setError(result.error); else { close(); say(result.message || 'Saved'); }
          }}>{busy ? 'Saving…' : open.yes}</button>
        </footer>
      </div>
    </div>
  ) : null;
  return { confirm: setOpen, node };
}

/* ── The asset file ────────────────────────────────────────────────────── */

const TABS_FILE = ['Overview', 'Assignments', 'Maintenance', 'Inspections', 'Documents', 'Financials', 'History'] as const;
const kv = (rows: [string, ReactNode][]) => <dl className="dlg">{rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>;

/** Life left of one item: years, uses and days to the next check, whichever ends first. */
export function lifeOf(asset: Row, today: string) {
  const last = retireDate(asset) || text(asset.retireBy).slice(0, 10) || lifeEnd(asset);
  const days = last ? Math.round((Date.parse(last) - Date.parse(today)) / 86_400_000) : null;
  const limit = num(asset.useLimit);
  const uses = limit ? limit - num(asset.usageCount) : null;
  const check = checkDue(asset);
  const toCheck = check ? Math.round((Date.parse(check) - Date.parse(today)) / 86_400_000) : null;
  return { last, days, limit, uses, check, toCheck };
}

export function AssetFile({ page, id, onClose, onActions }: { page: AssetsPage; id: string; onClose: () => void; onActions: () => void }) {
  const [tab, setTab] = useState<typeof TABS_FILE[number]>('Overview');
  const { confirm, node: asking } = useConfirm(() => undefined);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  const asset = page.asset(id);
  if (!asset) return null;
  const { data, today } = page;
  const stage = assetStage(asset);
  const life = lifeOf(asset, today);
  const hasQr = data.qrCodes.some(code => code.assetId === asset.id);
  const batch = data.batches.find(b => b.id === asset.batchId);
  const requests = data.requests.filter(r => itemsOf(r).some(item => item.assetId === asset.id) || r.assetId === asset.id);
  const jobs = data.jobs.filter(job => job.assetId === asset.id);
  const checks = data.inspections.filter(check => check.assetId === asset.id);
  const fixed = data.fixedAssets.find(item => item.id === asset.fixedAssetId);
  const extras = page.extras();
  const docs = extras.documents(asset);
  const history = extras.history(asset);
  const service = page.serviceOf(asset.id);
  const count = { Assignments: requests.length, Maintenance: jobs.length, Inspections: checks.length, Documents: docs.length, History: history.length } as Record<string, number>;
  return (
    <div className="ov dr" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drw" role="dialog" aria-modal="true" aria-labelledby="af-h">
        <header>
          <div>
            <small>{tagOf(asset)}{asset.facRef || !/^AST-/.test(text(asset.id)) ? ` · Asset No. ${text(asset.facRef) || text(asset.id)}` : ''}</small>
            <h2 id="af-h">{text(asset.name)}</h2>
            <div><span className={`pill ${STAGE_TONE[stage] ?? 'nu'}`}>{stage}</span>{isSafety(asset) ? <span className="pill at" style={{ marginInlineStart: 6 }}>Life-safety</span> : null}</div>
          </div>
          <button type="button" className="xb" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button>
        </header>
        <div className="tabs2 dtabs" role="tablist" style={{ overflowX: 'auto' }}>
          {TABS_FILE.map(t => <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{count[t] ? <b>{count[t]}</b> : null}</button>)}
        </div>
        <div className="dbody">
          {tab === 'Overview' ? <section>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 12 }}>
              {hasQr ? <img src={`/api/assets/pages?qr=${encodeURIComponent(text(asset.id))}`} alt={`QR code of ${tagOf(asset)}`} width={104} height={104} style={{ border: '1px solid var(--line)', borderRadius: 10, flex: 'none' }} />
                : <div className="zz-note" style={{ maxWidth: 220 }}>No QR code yet. Make one with Make QR codes in the table.</div>}
              {kv([['Life left', life.days === null ? 'No last day known' : life.days < 0 ? `Ended ${dayText(life.last)}` : `${plural(life.days, 'day')} · until ${dayText(life.last)}`], ['Uses', life.limit ? `${num(asset.usageCount)} of ${life.limit}` : String(num(asset.usageCount))], ['Next check', life.check ? `${dayText(life.check)}${life.toCheck !== null && life.toCheck < 0 ? ' · late' : ''}` : '—']])}
            </div>
            {kv([
              ['Category', groupOf(asset)], ['Activity', text(asset.activity)], ['Place', placeText(placeOf(asset.location))], ['Assigned to', holderOf(asset)], ['Condition', text(asset.condition)],
              ['Brand & model', [asset.manufacturer, asset.model].map(text).filter(Boolean).join(' ')], ['Serial No.', text(asset.serialNo)], ['Size', text(asset.size)], ['Batch', batch ? `${text(batch.ref)} · ${text(batch.name)} · ${plural(num(batch.qty), 'item')}` : ''],
              ['Next service', service ? `${service.state} · ${service.next ? dayText(service.due) : service.due}` : ''], ['Warranty until', text(asset.warrantyEnd) ? dayText(asset.warrantyEnd) : ''], ['Notes', text(asset.notes)],
            ])}
          </section> : null}
          {tab === 'Assignments' ? <section>{requests.length ? <ul className="hist">{requests.map(r => <li key={text(r.id)}><i /><div><b>{text(r.tripName) || text(r.purpose) || 'Request'} · {text(r.empName)}</b><small>{text(r.ref) || text(r.id)} · {dayText(r.requiredDate)} to {dayText(r.returnDate)} · {text(r.status)}</small></div></li>)}</ul> : <p className="zz-note">It was never booked or handed out through a request.</p>}</section> : null}
          {tab === 'Maintenance' ? <section>{jobs.length ? <ul className="hist">{jobs.map(job => <li key={text(job.id)}><i /><div><b>{text(job.title) || text(job.description) || 'Work order'}</b><small>{text(job.ref) || text(job.id)} · {text(job.status)} · {dayText(job.createdAt || job.reportedDate)}{num(job.actualCost) ? ` · ${money(num(job.actualCost))}` : ''}</small></div></li>)}</ul> : <p className="zz-note">No work order for this item yet.</p>}</section> : null}
          {tab === 'Inspections' ? <section>{checks.length ? <ul className="hist">{checks.map(check => <li key={text(check.id)}><i /><div><b>{text(check.result) || text(check.status)}</b><small>{dayText(check.date)} · {text(check.inspector) || '—'}{text(check.findings) ? ` · ${text(check.findings)}` : ''}</small></div></li>)}</ul> : <p className="zz-note">No inspection is recorded.{life.check ? ` The next one is due ${dayText(life.check)}.` : ''}</p>}</section> : null}
          {tab === 'Documents' ? <section>{docs.length ? <ul className="hist">{docs.map(doc => <li key={doc.href}><i /><div><a href={doc.href}>{doc.name}</a><small>{doc.meta}</small></div></li>)}</ul> : <p className="zz-note">No photo or document yet. Add them from the table view.</p>}
            {batch ? <p className="zz-note">Files of the whole delivery are on batch {text(batch.ref)}: {page.filesOf(batch.id).map(file => text(file.name)).join(', ') || 'none'}.</p> : null}</section> : null}
          {tab === 'Financials' ? <section>
            {kv([
              ['Current cost', num(asset.purchaseCost) ? money(num(asset.purchaseCost)) : ''], ['Net book value', asset.netBookValue !== undefined ? money(num(asset.netBookValue)) : ''], ['Depreciation expense', num(asset.depreciationExpense) ? money(num(asset.depreciationExpense)) : ''],
              ['In-service date', text(asset.purchaseDate) ? dayText(asset.purchaseDate) : ''], ['Invoice No.', text(asset.invoiceNo)], ['Supplier', text(asset.supplier)], ['Asset cost account', text(asset.assetAccount)], ['Accumulated depreciation account', text(asset.account)],
              ['Finance fixed asset', fixed ? `${text(fixed.assetNo) || text(fixed.id)} · ${text(fixed.name)} · book value ${money(num(fixed.netBookValue))}` : 'Not joined'],
            ])}
            {page.staff ? <Actions>
              {fixed ? <Btn label="Remove the Finance link" run={() => confirm({ title: 'Remove the Finance link', text: `${text(asset.name)} will no longer point to ${text(fixed.assetNo) || text(fixed.id)}. Finance keeps its record.`, yes: 'Remove link', danger: true, run: () => page.save('gear', { action: 'unlink-finance', id: asset.id }, 'Finance link removed') })} />
                : <Btn label="Join to a Finance asset" primary run={() => goDesk('assets', { tab: 'finance' })} />}
            </Actions> : null}
          </section> : null}
          {tab === 'History' ? <section>{history.length ? <ul className="hist">{history.map((item, i) => <li key={i}><i /><div><b>{item.title}</b><small>{item.meta}</small></div></li>)}</ul> : <p className="zz-note">No change is recorded yet.</p>}</section> : null}
        </div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={onActions}>Issue, move or repair</button>
        </footer>
      </aside>
      {asking}
    </div>
  );
}

/* ── One page's shared state ───────────────────────────────────────────── */

/** The data, the open asset file, the question windows and the scan box of a desk page. */
export function useDesk(page: DeskPageId) {
  const assets = useAssets();
  const { ask, say, node } = useAsk();
  const { confirm, node: asking } = useConfirm(say);
  const query = useQuery();
  const [fileId, setFileId] = useState('');
  const openAsset = useCallback((row: Row | string) => setFileId(typeof row === 'string' ? row : text(row.id)), []);
  /** Opens the full table on this record, where its actions are. */
  const actions = useCallback((pageId: DeskPageId, id: string, tab?: string) => goDesk(pageId, { tab, view: 'table', open: id }), []);
  const scan = () => ask({
    title: 'Scan a tag', submit: 'Open', note: 'Scan the QR code with a scanner, or type the tag, the asset number or the serial number.',
    fields: [{ name: 'code', label: 'Tag, asset number or serial number', required: true }],
    onSave: async v => {
      const found = byCode(assets.data.assets, v.code) || assets.data.assets.find(a => [a.id, a.serialNo, a.facRef].some(value => text(value).toLowerCase() === v.code.trim().toLowerCase()));
      if (!found) return { error: `No asset has the tag ${v.code}.` };
      setFileId(text(found.id));
      return { message: `${text(found.name)} · ${tagOf(found)}` };
    },
  });
  const file = fileId ? <AssetFile page={assets} id={fileId} onClose={() => setFileId('')} onActions={() => { const id = fileId; setFileId(''); actions('assets', id); }} /> : null;
  return { assets, ask, say, confirm, query, openAsset, actions, scan, windows: <>{file}{asking}{node}</>, page };
}

/** A record of the page, opened in its table when the link asks for it (`?open=`). */
export const startOf = <T,>(query: URLSearchParams): PageConfig<T>['start'] => {
  const id = query.get('open');
  if (id) return { key: `open:${id}`, id };
  return query.get('new') ? { key: `new:${query.get('new')}`, form: {} } : undefined;
};

/** What a request lends, in a few words. */
export const requestWhat = (request: Row, kits: Row[]) => {
  const items = itemsOf(request);
  const kit = kits.find(k => k.id === request.kitId);
  return kit ? `${text(kit.name)} · ${plural(items.length, 'item')}` : items.length > 1 ? `${items[0].name} and ${items.length - 1} more` : items[0]?.name || text(request.assetType) || 'Equipment';
};
export const siteName = (asset: Row) => siteOf(asset) || 'No place written';
export const photoHref = (page: AssetsPage, id: unknown) => page.filesOf(id).filter(f => /\.(jpe?g|png|webp)$/i.test(text(f.name))).map(f => fileHref(f.id, true))[0];
export { stampText };
