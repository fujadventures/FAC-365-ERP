import type { Rec, Case } from '@/lib/it-plan-rules';
import { KINDS } from '@/lib/it-plan-rules';
import type { KeptRow } from '@/lib/it-plan-server';

/* The service level (SLA) and the SWOT of an operational plan report. */

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
export interface SlaPolicy { priority: string; response: number; resolution: number; business: boolean }
export interface SlaTicket { ref: string; title: string; priority: string; due: string; done: string; ok: boolean; response: 'met' | 'late' | 'none'; cause: string; fix: string }
export interface Sla { policies: SlaPolicy[]; tickets: SlaTicket[] }

/** UTC wall-clock text to the minute, whichever way it was stored. */
const minute = (value: unknown) => text(value).replace('T', ' ').slice(0, 16);

/** The faults and requests of the report that ran on a ticket, against the SLA policy of their priority. */
export function slaOf(cases: Case[], tickets: Rec[], requests: Rec[], policies: Rec[]): Sla {
  const byId = new Map(tickets.map(row => [text(row.id), row]));
  const linked = new Map(requests.map(row => [text(row.requestNo) || text(row.id), text(row.fulfilmentRef)]));
  return {
    policies: PRIORITIES.flatMap(priority => { const row = policies.find(item => Number(item.active) === 1 && item.priority === priority); return row ? [{ priority, response: Number(row.responseHours), resolution: Number(row.resolutionHours), business: !!Number(row.businessHoursOnly) }] : []; }),
    tickets: cases.flatMap(item => {
      const row = byId.get(item.ref) || byId.get(linked.get(item.ref) || '');
      if (!row) return [];
      const [answered, limit] = [minute(row.firstResponded), minute(row.responseDue)];
      return [{ ref: item.ref, title: item.title, priority: text(row.priority), due: item.due, done: item.done, ok: item.ok, response: !answered || !limit ? 'none' as const : answered <= limit ? 'met' as const : 'late' as const, cause: text(row.rootCause), fix: text(row.resolutionNotes) }];
    }),
  };
}

const lines = (value: unknown) => text(value).split(/\n+/).map(line => line.replace(/^[\s•*-]+/, '').trim()).filter(Boolean);
const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
const show = (row: KeptRow, n: number) => KINDS[row.kpi.kind].mode === 'count' ? String(n) : pct(n);

/** What the results say by themselves: the best supported strengths, and every weakness. */
export function swotOf(rows: KeptRow[]): { strengths: string[]; weaknesses: string[] } {
  const name = (row: KeptRow) => row.kpi.kpiAr || row.kpi.kpi;
  // One from each main process, so the four show different sides of the work.
  const good = [...Map.groupBy(rows.filter(row => row.result.status === 'On target'), row => row.kpi.process).values()].map(group => group[0]).slice(0, 4);
  const bad = rows.filter(row => row.result.status === 'Below target');
  const missing = rows.filter(row => ['Missing', 'Open'].includes(row.result.status));
  return {
    strengths: good.map(row => `${name(row)}: ${show(row, row.result.actual!)} (المؤشر ${row.kpi.no})`),
    weaknesses: [...bad.map(row => `${name(row)}: ${show(row, row.result.actual!)} والمستهدف ${show(row, row.kpi.target)} (المؤشر ${row.kpi.no})`), ...(missing.length ? [`لم يكتمل إدخال بيانات ${missing.length} من المؤشرات`] : [])],
  };
}

export const SWOT_FIELDS = ['strengths', 'weaknesses', 'opportunities', 'threats', 'swotActions'] as const;
/** The four lists of a report. Strengths and weaknesses follow the results until somebody writes their own. */
export function swotWords(words: Rec, rows: KeptRow[]) {
  const own = swotOf(rows);
  return {
    strengths: lines(words.strengths).length ? lines(words.strengths) : own.strengths, weaknesses: lines(words.weaknesses).length ? lines(words.weaknesses) : own.weaknesses,
    opportunities: lines(words.opportunities), threats: lines(words.threats),
    actions: lines(words.swotActions).map(line => { const [action = '', who = '', due = ''] = line.split('|').map(part => part.trim()); return { action, who, due }; }),
  };
}
/** Required in quarterly, half-year and yearly reports; a monthly one shows it when IT asks for it. */
export const hasSwot = (monthly: boolean, words: Rec) => !monthly || words.swot === 'Yes';
/** A day written as 31/12/2027 or 2027-12-31, stored as 2027-12-31. */
export function dayOf(value: string): string {
  const [, d, m, y] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value) || [];
  const day = y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : value;
  return /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day ? day : '';
}
