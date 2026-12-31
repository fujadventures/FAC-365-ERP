'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import {
  checklistsOf, completeness, coverFor, custodyId, custodyOf,  holderOf, inspectionWaiting, isGone, isLost, issueBlocks, clashOf, num, placeOf, placeText, planAssets, planDue, siteOf, SUPERVISOR, text, worstDue, type PlanDue, type Row,
} from '@/lib/asset-rules';
import { tripOpen } from '@/lib/asset-care-rules';
import { generateQRDataURL, QR_BASE_URL } from '@/lib/qr';
import { esc, printPage } from '../events/useEvents';
import { dayText, post, sentence, stampText, todayIso, type Saved } from '../projects/shared';
import { lighten, tagOf } from './parts';

/*
 * What every Assets page shares: the one snapshot from /api/assets/pages,
 * saving through /api/assets/command/<area>, names, who may decide, the
 * drawer's Documents, History and Comments, and the QR labels.
 */

export const HOME = { label: 'Assets', href: '/assets' };
export { tagOf };

const LISTS = ['approvals', 'files', 'assets', 'jobs', 'requests', 'kits', 'plans', 'planAssets', 'inspections', 'checklists', 'drafts', 'covers', 'claims', 'counts', 'lines', 'disposals', 'schedules', 'people', 'comments', 'history', 'custody', 'leavers', 'holders', 'links', 'vehicleLog', 'drivers', 'parts', 'partMoves', 'damages', 'batches', 'qrCodes', 'fixedAssets'] as const;
export type Snapshot = Record<typeof LISTS[number], Row[]> & { today: string; now: string; staff: boolean; manager: boolean; covered: string[]; names: Record<string, string>; settings: { address: string } };
const EMPTY = { today: todayIso(), now: new Date().toISOString(), staff: false, manager: false, covered: [], names: {}, settings: { address: '' }, ...Object.fromEntries(LISTS.map(key => [key, []])) } as unknown as Snapshot;

export const fileHref = (id: unknown, show = false) => `/api/assets/pages?file=${encodeURIComponent(text(id))}${show ? '&show=1' : ''}`;
const sizeText = (size: unknown) => num(size) >= 1048576 ? `${(num(size) / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(num(size) / 1024))} KB`;
const FIELD: Record<string, string> = { purchaseCost: 'purchase cost', replaceYear: 'year to replace', replacePrice: 'new price', purchaseDate: 'purchase date', assetTag: 'tag', serialNo: 'serial number', custodian: 'custodian', warrantyEnd: 'warranty end', useLimit: 'use limit', retireBy: 'retire by', isLifeSafety: 'life-safety', assignedEmp: 'employee number', assignedTo: 'holder', group: 'category', cat: 'government category', usageCount: 'uses', meterValue: 'reading' };
/** Hours out of use as the design writes them. */
export const outText = (hours: number) => !hours ? '0 days' : hours < 24 ? `${Math.max(1, Math.round(hours))} h` : `${Math.round(hours / 24 * 10) / 10} days`;
export const unique = (values: unknown[]) => [...new Set(values.map(text).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** The address printed in the codes. Never this computer's own address, which no phone can open. */
export function qrBase(saved: string): string {
  const own = saved.replace(/\/+$/, '');
  if (own) return own.endsWith('/assets/view') ? own : `${own}/assets/view`;
  const here = typeof window === 'undefined' ? '' : window.location;
  return here && !/^(localhost|127\.|\[?::1|0\.0\.0\.0)/.test(here.hostname) ? `${here.origin}/assets/view` : QR_BASE_URL;
}
async function printTags(assets: Row[], base: string) {
  const cards = await Promise.all(assets.map(async asset => `<div class="card"><img alt="" src="${await generateQRDataURL(`${base}/${encodeURIComponent(tagOf(asset))}`, 260)}"><b>${esc(tagOf(asset))}</b><p>${esc(asset.name)}</p><p>${esc(siteOf(asset))}</p></div>`));
  printPage('QR tags', `<div class="cards">${cards.join('')}</div>`);
}

export type AssetsPage = ReturnType<typeof useAssets>;
export interface Service extends PlanDue { plan: Row; asset: Row; link?: Row }

export function useAssets() {
  const { currentUser } = useERP();
  const covering = useCoveringFor(currentUser?.username);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Partial<Snapshot>>('/api/assets/pages');
      if (mine !== turn.current) return;
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  return useMemo(() => {
    const { today } = data;
    const same = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);
    const mine = [currentUser?.username, currentUser?.name];
    const isMe = (who: unknown) => mine.some(name => same(name, who));
    const covers = [...covering.flatMap(user => [user.username, user.name]), ...data.covered];
    const manager = data.manager || covering.some(user => hasOrganizationAccess(user) || (inDepartment(user, 'Assets', 'Asset Management') && normalizeAccess(user.role) === 'manager'));
    const byId = new Map(data.assets.map(asset => [text(asset.id), asset]));
    const live = data.assets.filter(asset => !isGone(asset));
    const usable = live.filter(asset => !isLost(asset));
    const person = (who: unknown) => data.names[text(who)] || text(who) || '—';
    const filesBy = new Map<string, Row[]>();
    for (const file of data.files) filesBy.set(text(file.recordId), [...(filesBy.get(text(file.recordId)) || []), file]);
    const filesOf = (id: unknown) => filesBy.get(text(id)) || [];
    const photo = (asset: Row) => filesOf(asset.id).some(file => /\.(jpe?g|png|webp)$/i.test(text(file.name)));
    const complete = new Map(live.map(asset => [text(asset.id), completeness(asset, photo(asset), data.covers)]));
    const answers = new Map(data.custody.map(row => [text(row.id), row]));
    const late = new Set(data.inspections.filter(check => inspectionWaiting(check) && text(check.date).slice(0, 10) < today).map(check => text(check.assetId)));

    // When each asset is due under every running plan.
    const links = new Map(data.planAssets.map(link => [`${text(link.planId)}|${text(link.assetId)}`, link]));
    const servicesOf = (plan: Row): Service[] => planAssets(plan, data.assets).map(asset => { const link = links.get(`${text(plan.id)}|${text(asset.id)}`); return { ...planDue(plan, link, asset, today), plan, asset, link }; });
    const running = data.plans.filter(plan => plan.status !== 'Paused').flatMap(servicesOf);
    const byAsset = new Map<string, Service[]>();
    for (const service of running) byAsset.set(text(service.asset.id), [...(byAsset.get(text(service.asset.id)) || []), service]);

    const save = async (area: string, body: Row, message?: string): Promise<Saved> => {
      const result = await post(`/api/assets/command/${area}`, await lighten(body) as Row, message);
      if (!result.error) await reload().catch(() => undefined);
      return result;
    };
    const base = qrBase(text(data.settings?.address));
    return {
      data, today, now: Date.parse(data.now), loading, error, reload, save, staff: data.staff, manager, isMe, person, me: text(currentUser?.name), live, usable, filesOf, running, servicesOf, base,
      people: unique(data.people.map(row => row.name)), accounts: unique(Object.values(data.names)), checklists: checklistsOf(data.checklists),
      asset: (id: unknown): Row | undefined => byId.get(text(id)), nameOf: (id: unknown, fallback: unknown = '') => text(byId.get(text(id))?.name) || text(fallback) || '—',
      places: unique(live.map(asset => placeText(placeOf(asset.location)))), sites: unique(live.map(siteOf)), holders: unique(live.map(holderOf)),
      serviceOf: (id: unknown) => worstDue(byAsset.get(text(id)) || []) as Service | undefined,
      completeOf: (id: unknown) => complete.get(text(id)), custodyOf: (asset: Row) => custodyOf(asset, answers.get(custodyId(asset.id))), answerOf: (id: unknown) => answers.get(custodyId(id)),
      coverOf: (asset?: Row) => asset ? coverFor(data.covers, asset, today) : undefined,
      /** Why an asset cannot be handed out on these dates, or ''. */
      blocked: (asset: Row, from = today, to = today, except = '') => {
        const why = issueBlocks(from > today && asset.status === 'Issued' ? { ...asset, status: 'Active' } : asset, today, late.has(text(asset.id)));
        const clash = clashOf(data.requests, text(asset.id), from, to, today, except);
        const trip = tripOpen(data.vehicleLog, asset.id);
        if (trip && (from <= today || from <= text(trip.backBy))) why.push(`Out with ${text(trip.driver)} until ${dayText(trip.backBy)}.`);
        return [...why, ...(clash && !why.length ? [`Booked for ${text(clash.tripName) || text(clash.empName)}.`] : [])].join(' ');
      },
      approvalOf: (recordId: unknown) => data.approvals.filter(row => row.recordId === recordId).pop(),
      /** Whether this account may decide an approval. The server checks again. */
      decides: (row?: Row) => !!row && row.status === 'Waiting' && (manager || (row.stage === SUPERVISOR && [...mine, ...covers].some(name => same(name, row.currentApprover))))
        && (isSystemAdministrator(currentUser) || ![row.createdBy, row.askedBy, row.empName].some(who => isMe(who) || covers.some(name => same(name, who)))),
      decide: (action: string, message: string) => (approval: Row | undefined, values?: Record<string, string>) => save('approvals', { action, id: approval?.id, reason: values?.reason }, message),
      print: async (assets: Row[]): Promise<Saved> => {
        if (!assets.length) return { error: 'No asset matches. Change the choice.' };
        if (assets.length > 200) return { error: `${assets.length} tags is too many for one print. Choose up to 200.` };
        await printTags(assets, base);
        return save('register', { action: 'tags', ids: assets.map(asset => asset.id), address: base }, `${assets.length} tag${assets.length === 1 ? '' : 's'} sent to the printer`);
      },
      extras: (idOf: (row: Row) => string = row => text(row.id), others: (row: Row) => unknown[] = () => []) => {
        const keys = (row: Row) => [idOf(row), ...others(row).map(text)].filter(Boolean);
        return {
          documents: (row: Row) => keys(row).flatMap(filesOf).map(file => ({ name: text(file.name), href: fileHref(file.id), meta: `${text(file.uploadedBy)} · ${dayText(file.uploadedAt)} · ${sizeText(file.size)}` })),
          history: (row: Row) => {
            const wanted = keys(row);
            return data.history.filter(item => wanted.includes(text(item.recordId))).slice(0, 60).map(item => ({
              title: [sentence(text(item.action)), text(item.field) ? `${FIELD[text(item.field)] || sentence(text(item.field)).toLowerCase()}: ${text(item.oldValue) || 'empty'} → ${text(item.newValue) || 'empty'}` : text(item.reason)].filter(Boolean).join(' · '), meta: `${person(item.actor)} · ${stampText(item.date)}`,
            }));
          },
          comments: (row: Row) => data.comments.filter(item => item.entityId === idOf(row)).map(item => ({ who: text(item.author), when: stampText(item.createdAt), text: text(item.text) })),
          ...(data.staff ? {
            onComment: (row: Row, words: string) => save('notes', { action: 'comment', recordId: idOf(row), text: words }, 'Comment posted'),
            onAttach: (row: Row, files: string) => save('notes', { action: 'attach', recordId: idOf(row), files }, 'Document added'),
          } : {}),
        };
      },
    };
  }, [data, loading, error, reload, currentUser, covering]);
}
