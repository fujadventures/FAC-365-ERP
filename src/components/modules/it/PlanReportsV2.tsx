'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiFetch, apiJson } from '@/lib/api-client';
import { periodName, PREPARER_TITLE, type ReportCard } from '@/lib/it-plan-report';
import { dayText, post, stampText, type Rec, type Saved } from '../projects/shared';

/*
 * IT · Reports: the Word reports of the operational plan. IT makes a draft and
 * sends it to one person. That person approves it here, and then it is locked.
 */

interface Data { today: string; me: string; staff: boolean; manager: boolean; reports: ReportCard[]; free: string[]; approvers: { id: string; label: string }[]; approver: string; titles: { preparerTitle: string; approverTitle: string } }
const EMPTY: Data = { today: '', me: '', staff: false, manager: false, reports: [], free: [], approvers: [], approver: '', titles: { preparerTitle: PREPARER_TITLE, approverTitle: '' } };
export const REPORTS_PATH = '/api/it/plan/reports';
const TONE: Record<string, Tone> = { Draft: 'nu', Returned: 'cr', 'Waiting approval': 'at', Approved: 'ok', Replaced: 'nu', Cancelled: 'nu' };
const pct = (n: number | null) => n === null ? '—' : `${Math.round(n * 10000) / 100}%`;
const text = (value: unknown) => value === null || value === undefined ? '' : String(value);
const isDraft = (row: ReportCard) => ['Draft', 'Returned'].includes(row.status);
const PAGES = 3;
const EDGE = 1300;

/** Draws the first pages of the PDF and picture proofs, so the Word file can show them. A file that cannot be drawn is still listed by name. */
async function drawProofs(id: string): Promise<string> {
  const { files } = await apiJson<{ files: { id: string; name: string }[] }>(`${REPORTS_PATH}?pages=${encodeURIComponent(id)}`);
  let batch: Rec[] = [];
  let failed = 0;
  const flush = async () => {
    if (!batch.length) return;
    const result = await post(REPORTS_PATH, { action: 'pages', id, pages: batch });
    batch = [];
    if (result.error) throw new Error(result.error);
  };
  const snap = async (fileId: string, page: number, width: number, height: number, draw: (ctx: CanvasRenderingContext2D, scale: number) => unknown) => {
    const scale = Math.min(EDGE / Math.max(width, height), 3);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await draw(ctx, scale);
    batch.push({ fileId, page, width: canvas.width, height: canvas.height, data: canvas.toDataURL('image/jpeg', 0.82) });
    if (batch.length >= 12) await flush();
  };
  for (const file of files) {
    try {
      const response = await apiFetch(`/api/it/plan?file=${encodeURIComponent(file.id)}`);
      if (!response.ok) throw new Error();
      const bytes = await response.arrayBuffer();
      if (/\.pdf$/i.test(file.name)) {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const pdf = await pdfjs.getDocument({ data: bytes }).promise;
        for (let n = 1; n <= Math.min(PAGES, pdf.numPages); n++) {
          const page = await pdf.getPage(n);
          const { width, height } = page.getViewport({ scale: 1 });
          await snap(file.id, n, width, height, (ctx, scale) => page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), canvas: ctx.canvas }).promise);
        }
      } else {
        const image = await createImageBitmap(new Blob([bytes]));
        await snap(file.id, 1, image.width, image.height, ctx => ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height));
      }
    } catch { failed++; }
  }
  await flush();
  return failed ? `${failed} ${failed === 1 ? 'proof' : 'proofs'} could not be shown as a picture. The Word file lists the name.` : '';
}

export default function PlanReportsV2({ onPlan }: { onPlan?: () => void }) {
  const { lang } = useERP();
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Data>(`${REPORTS_PATH}?mine`);
      if (mine === turn.current) { setData({ ...EMPTY, ...next }); setError(''); }
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load the reports.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const config = useMemo<PageConfig<ReportCard>>(() => {
    const ar = lang === 'ar';
    const nameOf = (row: { period: string }) => periodName(row.period, ar);
    const { staff, manager, me } = data;
    const save = async (body: Rec): Promise<Saved> => {
      const result = await post(REPORTS_PATH, body);
      if (!result.error) await reload().catch(() => undefined);
      return result.error ? result : { ...result, message: text(result.data?.message) || 'Saved' };
    };
    const get = (row: ReportCard, what: 'docx' | 'evidence') => async () => {
      let note = '';
      if (staff && (isDraft(row) || row.status === 'Waiting approval')) note = await drawProofs(row.id).catch(cause => cause instanceof Error ? cause.message : '');
      const response = await apiFetch(`${REPORTS_PATH}?${what}=${encodeURIComponent(row.id)}`);
      if (!response.ok) return { error: text((await response.json().catch(() => ({})) as Rec).error) || 'The file could not be made.' };
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = `${row.ref} v${row.version}${what === 'evidence' ? ' evidence.zip' : `${isDraft(row) ? ' draft' : ''}.docx`}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      return { message: note || (what === 'evidence' ? 'Evidence downloaded' : 'Word file downloaded') };
    };
    const words: FormField[] = [
      { name: 'summary', label: 'More for the summary (optional)', kind: 'textarea', wide: true }, { name: 'work', label: 'Main work done, one on each line (optional)', kind: 'textarea', wide: true },
      { name: 'risks', label: 'Risks and support needed, one on each line (optional)', kind: 'textarea', wide: true }, { name: 'next', label: 'Plan for the next period, one on each line (optional)', kind: 'textarea', wide: true },
      { name: 'preparerTitle', label: 'Your title in the report', required: true, wide: true },
    ];
    const textOf = (row: ReportCard) => Object.fromEntries(words.map(field => [field.name, text(row.words[field.name]) || (field.name === 'preparerTitle' ? data.titles.preparerTitle : '')]));
    const mineToDecide = (row: ReportCard) => row.status === 'Waiting approval' && row.approver.toLowerCase() === me.toLowerCase();
    const waiting = data.reports.filter(mineToDecide);
    const months = data.free.filter(period => /^\d{4}-\d\d$/.test(period));
    return {
      title: 'Operational plan reports', purpose: 'IT · Word reports with their evidence, one approval, then locked', titleFirst: true, crumb: 'Reports', home: { label: 'IT', href: '/it' }, icon: 'file', onRefresh: reload,
      idOf: row => row.id, detailRef: row => `${row.ref} · v${row.version}.0`, detailTitle: nameOf, statusOf: row => row.status, statusTone: TONE, dateOf: () => undefined,
      searchText: row => [row.ref, periodName(row.period), periodName(row.period, true), row.type, row.approverName].join(' '),
      listTitle: 'Reports', listSub: 'Click a report to check, send or approve it', emptyText: loading ? 'Loading…' : staff ? 'No report yet. Use New report.' : 'No report was sent to you.',
      notes: [
        ...waiting.map(row => ({ tone: 'at' as Tone, text: `${row.ref} waits for your approval. Download the Word file, then open the report to approve or return it.` })),
        ...data.reports.filter(row => row.outdated).map(row => ({ tone: 'at' as Tone, text: `A monthly report inside ${row.ref} was corrected after this one was approved. Open a correction if its figures must change.` })),
      ],
      columns: [
        { key: 'name', label: 'Report', value: nameOf }, { key: 'ref', label: 'No.', kind: 'ref', value: row => row.ref }, { key: 'type', label: 'Type', value: row => row.type }, { key: 'version', label: 'Version', value: row => `${row.version}.0` },
        { key: 'score', label: 'Plan score', kind: 'num', value: row => pct(row.score) }, { key: 'target', label: 'On target', value: row => `${row.counts['On target'] || 0} of ${row.due}` }, { key: 'approver', label: 'Approver', value: row => row.approverName || '—' }, { key: 'status', label: 'Status', kind: 'status', value: row => row.status },
      ],
      kpis: list => {
        const count = (status: string) => list.filter(row => row.status === status).length;
        const last = data.reports.find(row => row.status === 'Approved');
        const drafts = list.filter(isDraft).length;
        return [
          { label: 'Waiting approval', value: String(count('Waiting approval')), note: waiting.length ? 'Your decision is needed' : count('Waiting approval') ? 'Sent, not decided yet' : 'None', tone: count('Waiting approval') ? 'at' : 'ok', icon: 'clock', tab: 'Waiting' },
          { label: 'Approved', value: String(count('Approved')), note: 'Locked', tone: 'ok', icon: 'check', tab: 'Approved' },
          { label: 'Drafts', value: String(drafts), note: count('Returned') ? 'Some were returned' : drafts ? 'Not sent yet' : 'None', tone: count('Returned') ? 'cr' : 'in', icon: 'file', tab: 'Drafts' },
          { label: 'Months to report', value: staff ? String(months.length) : '—', note: !staff ? 'IT makes the reports' : months.length ? 'Ended, no report yet' : 'Every ended month has one', tone: months.length ? 'at' : 'ok', icon: 'cal' },
          { label: 'Last score', value: pct(last?.score ?? null), note: last ? nameOf(last) : 'No approved report yet', tone: 'in', icon: 'chart' },
          { label: 'Corrections', value: String(list.filter(row => row.version > 1 && row.status !== 'Cancelled').length), note: 'Older versions are kept', tone: 'nu', icon: 'refresh' },
        ];
      },
      tabs: [{ label: 'Waiting', match: row => row.status === 'Waiting approval' }, { label: 'Drafts', match: isDraft }, { label: 'Approved', match: row => row.status === 'Approved' }, { label: 'Older versions', match: row => ['Replaced', 'Cancelled'].includes(row.status) }],
      filters: [{ key: 'type', label: 'Type', value: row => row.type }, { key: 'year', label: 'Year', value: row => row.period.slice(0, 4) }],
      extraButtons: onPlan ? [{ label: 'Operational plan', icon: 'chart', run: onPlan }] : undefined,
      ...(staff ? { createLabel: 'New report', onCreate: () => undefined, createPreset: { preparerTitle: data.titles.preparerTitle, ...(months[0] ? { period: periodName(months[0], ar) } : {}) }, form: {
        title: 'New report', submit: 'Make the draft', flowNote: 'The figures and the evidence come from the plan. What you write here goes into the Arabic report as it is.',
        sections: [{ legend: 'Period', fields: [{ name: 'period', label: 'Period', kind: 'select' as const, required: true, options: data.free.map(period => periodName(period, ar)) }] }, { legend: 'Text', fields: words }],
        hint: () => data.free.length ? null : 'Every ended period already has a report, or no plan is imported.',
        onSubmit: ({ period, ...values }: Record<string, string>) => save({ action: 'make', period: data.free.find(key => periodName(key, ar) === period) || '', ...values, preparerTitle: values.preparerTitle || data.titles.preparerTitle }),
      } } : {}),
      actions: [
        { label: 'Approve', tone: 'primary', show: mineToDecide, ask: { title: 'Approve this report', submit: 'Approve', note: 'After approval the report and its month are locked. Your name and the date go into the Word file.', fields: [] }, run: row => save({ action: 'approve', id: row.id }) },
        { label: 'Return', show: mineToDecide, ask: { title: 'Return this report', submit: 'Return', fields: [{ name: 'note', label: 'What must be changed', kind: 'textarea', required: true }] }, run: (row, values) => save({ action: 'return', id: row.id, ...values }) },
        { label: 'Send for approval', tone: 'primary', show: row => manager && isDraft(row),
          ask: { title: 'Send for approval', submit: 'Send', note: 'The figures are frozen when you send it. Check the Word file first.',
            fields: row => [{ name: 'approver', label: 'Who approves it', kind: 'select', required: true, options: data.approvers.map(person => person.label) }, { name: 'approverTitle', label: 'Their title in the report', required: true }, ...(row.missing.length ? [{ name: 'missingOk', label: `Send without a result for: ${row.missing.join('; ')}`, kind: 'select' as const, required: true, options: ['Yes', 'No'] }] : [])],
            initial: () => ({ approver: data.approver, approverTitle: data.titles.approverTitle }) },
          run: async (row, values) => { const note = row.unexplained.length ? '' : await drawProofs(row.id).catch(() => ''); const result = await save({ action: 'send', id: row.id, ...values }); return !result.error && note ? { ...result, message: `${result.message}. ${note}` } : result; } },
        { label: 'Word file', show: () => true, run: row => get(row, 'docx')() },
        { label: 'Word and evidence', show: () => true, run: row => get(row, 'evidence')() },
        { label: 'Change the text', show: row => staff && isDraft(row), ask: { title: 'Text of the report', submit: 'Save', fields: words, initial: textOf }, run: (row, values) => save({ action: 'edit', id: row.id, ...values }) },
        { label: 'SWOT', show: row => staff && isDraft(row),
          ask: { title: 'SWOT', submit: 'Save', note: 'Strengths and weaknesses come from the results. Change them only if needed. Opportunities and threats are your own judgement.',
            fields: row => [...(row.type === 'Monthly' ? [{ name: 'swot', label: 'Show the SWOT in this monthly report', kind: 'select' as const, required: true, options: ['Yes', 'No'] }] : []),
              { name: 'strengths', label: 'Strengths, one on each line', kind: 'textarea' }, { name: 'weaknesses', label: 'Weaknesses, one on each line', kind: 'textarea' }, { name: 'opportunities', label: 'Opportunities, one on each line', kind: 'textarea' }, { name: 'threats', label: 'Threats, one on each line', kind: 'textarea' },
              { name: 'swotActions', label: 'Actions, one on each line: action | who | date (31/12/2027)', kind: 'textarea' }],
            initial: row => ({ swot: text(row.words.swot) || 'Yes', strengths: text(row.words.strengths) || row.swot.strengths.join('\n'), weaknesses: text(row.words.weaknesses) || row.swot.weaknesses.join('\n'), opportunities: text(row.words.opportunities), threats: text(row.words.threats), swotActions: text(row.words.swotActions) }) },
          run: (row, values) => save({ action: 'swot', id: row.id, ...values }) },
        { label: 'Take it back', show: row => manager && row.status === 'Waiting approval', ask: { title: 'Take the report back', submit: 'Take it back', note: 'It becomes a draft again and its month opens for changes.', fields: [] }, run: row => save({ action: 'withdraw', id: row.id }) },
        { label: 'Open a correction', show: row => manager && row.status === 'Approved' && !data.reports.some(other => other.period === row.period && (isDraft(other) || other.status === 'Waiting approval')),
          ask: { title: 'Open a correction', submit: 'Open a correction', note: 'A new version starts as a draft and its month opens for changes. The approved version stays until the new one is approved.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (row, values) => save({ action: 'correct', id: row.id, ...values }) },
        { label: 'Cancel the draft', show: row => manager && isDraft(row), ask: { title: 'Cancel the draft', submit: 'Cancel the draft', note: 'The draft stays in Older versions with your reason.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (row, values) => save({ action: 'cancel', id: row.id, ...values }) },
      ],
      canEdit: () => false, canDelete: () => false,
      history: row => row.history,
      more: row => ([
        ['Below target', String(row.counts['Below target'] || 0)], ['Reason not written', row.unexplained.join('; ')], ['No result yet', row.missing.join('; ')],
        ['Prepared by', row.preparedName], ['Sent', row.sentAt ? stampText(row.sentAt) : ''], ['Approved', ['Approved', 'Replaced'].includes(row.status) ? stampText(row.decidedAt) : ''],
        [row.status === 'Returned' ? 'What must be changed' : 'Note', row.note], ['Reason for the new version', text(row.words.correction)], ['Made', dayText(row.createdAt.slice(0, 10))],
      ] as [string, string][]).filter(([, value]) => value),
    };
  }, [data, lang, loading, reload, onPlan]);

  return <ProtoV2 label="IT operational plan reports"><PageV2 config={config} rows={data.reports} loading={loading} error={error || undefined} /></ProtoV2>;
}
