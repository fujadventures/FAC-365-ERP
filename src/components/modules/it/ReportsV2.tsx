'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { useIt, useItSetting, today } from './shared';
import type { ReportCard } from '@/lib/it-plan-report';
import PlanV2 from './PlanV2';
import PlanReportsV2, { REPORTS_PATH } from './PlanReportsV2';
import ReportsView, { REPORT_GROUPS, type ReportId } from './ReportsView';

/*
 * IT · Reports in the approved design (08-IT--reports.html).
 * Rows are the IT report centre's own reports; "Run now" opens the report on
 * live records. "Last run" comes from the IT audit log. Reports run on demand:
 * there is no scheduler, so Schedule says so. The on-call rota is a short list
 * of names and dates kept in IT settings (no phone numbers).
 */

interface Rep { id: ReportId; label: string; group: string; tab: string; restricted: boolean }
interface Shift { id: string; from: string; to: string; person: string; note: string }

const DAY = 86400000;
const isoWeek = (d: Date) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const n = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - n);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y.getTime()) / DAY + 1) / 7);
};
const ms = (s?: string) => (s ? Date.parse(s.length <= 10 ? `${s}T00:00:00Z` : `${s.replace(' ', 'T').slice(0, 16)}:00Z`) : NaN);
const shortDay = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const span = (s: Shift) => (s.from === s.to ? shortDay(s.from) : `${shortDay(s.from)} – ${shortDay(s.to)}`);

/** IT staff see the operational plan first; the report centre is one button away. */
export default function ReportsV2() {
  const it = useIt();
  const [view, setView] = useState<'plan' | 'word' | 'centre' | ''>(it.isItAdmin ? 'plan' : '');
  // A plan report may wait for somebody outside IT: they see the reports sent to them.
  useEffect(() => {
    let on = true;
    apiFetch(`${REPORTS_PATH}?mine`).then(r => (r.ok ? r.json() : null)).then((d: { me?: string; reports?: ReportCard[] } | null) => {
      if (!on) return;
      const sent = (d?.reports || []).filter(row => row.approver && row.approver.toLowerCase() === d?.me?.toLowerCase());
      setView(now => (it.isItAdmin ? sent.some(row => row.status === 'Waiting approval') && now === 'plan' ? 'word' : now : sent.length ? 'word' : 'centre'));
    }).catch(() => { if (on && !it.isItAdmin) setView('centre'); });
    return () => { on = false; };
  }, [it.isItAdmin]);
  if (view === 'plan') return <PlanV2 onReports={() => setView('centre')} onWord={() => setView('word')} />;
  if (view === 'word') return <PlanReportsV2 onPlan={it.isItAdmin ? () => setView('plan') : undefined} />;
  return view ? <ReportCentre onPlan={it.isItAdmin ? () => setView('plan') : undefined} /> : null;
}

function ReportCentre({ onPlan }: { onPlan?: () => void }) {
  const it = useIt();
  const tickets = it.datasets.tickets.rows;
  const [runs, setRuns] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Rep | null>(null);
  const [rotaOpen, setRotaOpen] = useState(false);
  const [rotaRaw, setRotaRaw] = useItSetting('onCallRota', '[]');
  const rota = useMemo<Shift[]>(() => { try { const l = JSON.parse(rotaRaw); return Array.isArray(l) ? l : []; } catch { return []; } }, [rotaRaw]);
  const [draft, setDraft] = useState<Shift>({ id: '', from: today(), to: today(), person: '', note: '' });

  useEffect(() => {
    apiFetch('/api/data?table=it_audit_log')
      .then(r => (r.ok ? r.json() : []))
      .then((d: unknown) => {
        const last: Record<string, string> = {};
        (Array.isArray(d) ? d as { action?: string; entityId?: string; date?: string }[] : [])
          .filter(a => a.action === 'IT report run' && a.entityId)
          .forEach(a => { if (String(a.date || '') > (last[a.entityId as string] || '')) last[a.entityId as string] = String(a.date || ''); });
        setRuns(last);
      })
      .catch(() => setRuns({}));
  }, []);

  const rows = useMemo<Rep[]>(() => REPORT_GROUPS.flatMap(g => g.items.map(i => ({
    id: i.id, label: i.label, group: g.title, tab: g.tab, restricted: !!i.restricted && !it.isSecurityRole,
  }))), [it.isSecurityRole]);

  const shifts = useMemo(() => rota.filter(s => s && s.from && s.to && s.person).sort((a, b) => a.from.localeCompare(b.from)), [rota]);
  const now = today();
  const onCall = shifts.find(s => s.from <= now && s.to >= now);
  const coming = shifts.filter(s => s.to >= now).slice(0, 4);

  function run(r: Rep) {
    if (r.restricted) { it.toast('This report is for the security team.'); return; }
    setOpen(r);
    const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setRuns(prev => ({ ...prev, [r.id]: at }));
    it.audit('IT report run', 'reports', r.id, r.label);
  }

  function saveRota(next: Shift[], what: string) {
    setRotaRaw(JSON.stringify(next));
    it.audit('On-call rota updated', 'it_settings', 'onCallRota', what);
  }

  const config = useMemo<PageConfig<Rep>>(() => ({
    title: 'Reports',
    purpose: 'IT · service, assets and security reports on live records',
    titleFirst: true,
    crumb: 'Reports',
    home: { label: 'IT', href: '/it' },
    icon: 'chart',
    idOf: r => r.id,
    detailTitle: r => r.label,
    statusOf: r => (r.restricted ? 'Restricted' : 'Ready'),
    statusTone: { Ready: 'ok', Restricted: 'nu' } as Record<string, Tone>,
    searchText: r => [r.label, r.group].join(' '),
    listTitle: 'Reports',
    listSub: 'Click a row to open it',
    emptyText: 'No reports',
    columns: [
      { key: 'label', label: 'Report' },
      { key: 'group', label: 'Owner', value: r => `IT · ${r.group}` },
      { key: 'last', label: 'Last run', value: r => (runs[r.id] ? `${shortDay(runs[r.id])} ${runs[r.id].slice(11, 16)}` : 'Not run yet') },
      { key: 'schedule', label: 'Schedule', value: () => 'On demand' },
      { key: 'status', label: 'Status', kind: 'status', value: r => (r.restricted ? 'Restricted' : 'Ready') },
    ],
    kpis: () => {
      const month = now.slice(0, 7);
      const done = tickets.filter(t => String(t.resolvedDate || t.closedDate || '').startsWith(month));
      const withSla = tickets.filter(t => ['Met', 'Breached'].includes(String(t.slaStatus)) && String(t.resolvedDate || t.closedDate || t.updatedDate || '').startsWith(month));
      const met = withSla.filter(t => t.slaStatus === 'Met').length;
      const hours = done.map(t => (ms(t.resolvedDate || t.closedDate) - ms(t.createdDate)) / 3600000).filter(h => Number.isFinite(h) && h >= 0);
      const avg = hours.length ? hours.reduce((s, h) => s + h, 0) / hours.length : NaN;
      const alerts = it.notifications.filter(n => String(n.createdDate || '').startsWith(now));
      const unread = alerts.filter(n => !n.read).length;
      return [
        { label: 'Tickets resolved · month', value: String(done.length), note: done.length ? `${tickets.length} tickets in total` : 'None resolved this month', tone: 'ok', icon: 'check' },
        { label: 'SLA met', value: withSla.length ? `${Math.round((met / withSla.length) * 100)}%` : '—', note: withSla.length ? `${met} of ${withSla.length} this month` : 'No SLA results this month', tone: withSla.length && met < withSla.length ? 'at' : 'ok', icon: 'clock' },
        { label: 'Average fix time', value: Number.isNaN(avg) ? '—' : avg < 24 ? `${Math.round(avg * 10) / 10} h` : `${Math.round((avg / 24) * 10) / 10} d`, note: hours.length ? `From ${hours.length} resolved this month` : 'Nothing resolved this month', tone: 'nu', icon: 'history' },
        { label: 'On call now', value: onCall ? onCall.person.split(' ')[0] : '—', note: onCall ? `Until ${shortDay(onCall.to)}` : shifts.length ? 'Nobody on call today' : 'No rota set yet', tone: onCall ? 'in' : 'at', icon: 'users' },
        { label: 'Alerts today', value: String(alerts.length), note: alerts.length ? `${unread} unread` : 'No IT alerts today', tone: unread ? 'at' : 'ok', icon: 'alert' },
        { label: 'Scheduled reports', value: '—', note: 'Reports run on demand', tone: 'nu', icon: 'cal' },
      ];
    },
    panels: () => {
      const weeks = Array.from({ length: 6 }, (_, k) => {
        const end = Date.parse(`${now}T00:00:00Z`) + DAY - (5 - k) * 7 * DAY;
        const start = end - 7 * DAY;
        const opened = tickets.filter(t => { const v = ms(t.createdDate); return v >= start && v < end; }).length;
        const resolved = tickets.filter(t => { const v = ms(t.resolvedDate || t.closedDate); return v >= start && v < end; }).length;
        return { label: `W${isoWeek(new Date(end - DAY))}`, opened, resolved };
      });
      const top = Math.max(1, ...weeks.map(w => Math.max(w.opened, w.resolved)));
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="chart" size={19} /></span>
              <div><h3>Tickets opened vs resolved</h3><p>Last 6 weeks · bar is resolved, number is resolved of opened</p></div>
            </header>
            {weeks.map(w => (
              <div className="hbar" key={w.label}>
                <span>{w.label}</span>
                <div><i className={w.resolved < w.opened ? 'at' : 'ok'} style={{ width: `${Math.round((w.resolved / top) * 100)}%` }} /></div>
                <b>{w.resolved}/{w.opened}</b>
              </div>
            ))}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="users" size={19} /></span>
              <div><h3>On-call rota</h3><p>Out of hours for Critical tickets</p></div>
            </header>
            <dl className="dlg rdl">
              {coming.length ? coming.map(s => (
                <div key={s.id} style={{ display: 'contents' }}><dt>{s === onCall ? `Now · ${span(s)}` : span(s)}</dt><dd>{s.person}{s.note ? ` · ${s.note}` : ''}</dd></div>
              )) : <><dt>No rota yet</dt><dd>{it.isItAdmin ? 'Add who is on call with the On-call rota button' : 'IT has not set a rota yet'}</dd></>}
            </dl>
          </article>
        </>
      );
    },
    tabs: ['Service', 'Assets', 'Security', 'Audit'].map(t => ({ label: t, match: (r: Rep) => r.tab === t })),
    filters: [{ key: 'group', label: 'Area', value: r => r.group }],
    extraButtons: [
      ...(onPlan ? [{ label: 'Operational plan', icon: 'check' as const, run: onPlan }] : []),
      { label: 'On-call rota', icon: 'users' as const, ...(it.isItAdmin ? { run: () => setRotaOpen(true) } : { disabledReason: 'Only IT staff can change the rota.' }) },
      { label: 'New report', icon: 'plus' as const, disabledReason: 'New report types are added to the IT report centre by the developer. Ask IT for the report you need.' },
    ],
    actions: [
      { label: 'Run now', tone: 'primary', show: r => !r.restricted, run: r => run(r) },
    ],
    canEdit: () => false,
    canDelete: () => 'Reports are part of the IT report centre.',
    more: r => [['Area', r.group], ['Last run', runs[r.id] || 'Not run yet'], ['Schedule', 'On demand'], ['Access', r.restricted ? 'Security team only' : 'IT staff']],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tickets, it, runs, shifts, onCall, coming, now]);

  return (
    <>
      <ProtoV2 label="IT reports">
        <PageV2 config={config} rows={rows} error={undefined} />
      </ProtoV2>
      {open ? createPortal(
        <div className="modal-overlay" onClick={() => setOpen(null)}>
          <div className="modal" style={{ maxWidth: 980, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>{open.label}</strong>
              <button type="button" className="btn-sm" onClick={() => setOpen(null)}>Close</button>
            </div>
            <ReportsView key={open.id} initial={open.id} embedded />
          </div>
        </div>,
        document.body,
      ) : null}
      {rotaOpen ? createPortal(
        <div className="modal-overlay" onClick={() => setRotaOpen(false)}>
          <div className="modal" style={{ maxWidth: 760, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>On-call rota</strong>
              <button type="button" className="btn-sm" onClick={() => setRotaOpen(false)}>Close</button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-sub)', margin: '0 0 10px' }}>Who answers Critical tickets out of hours. Phone numbers stay in the staff records.</p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginBottom: 12 }}>
              <thead><tr>{['From', 'To', 'Person', 'Note', ''].map(h => <th key={h} style={{ textAlign: 'left', padding: 6 }}>{h}</th>)}</tr></thead>
              <tbody>
                {shifts.length ? shifts.map(s => (
                  <tr key={s.id} style={{ borderTop: '1px solid var(--fac-line)' }}>
                    <td style={{ padding: 6 }}>{s.from}</td><td style={{ padding: 6 }}>{s.to}</td>
                    <td style={{ padding: 6 }}>{s.person}</td><td style={{ padding: 6 }}>{s.note || '—'}</td>
                    <td style={{ padding: 6 }}>
                      <button type="button" className="btn-sm" onClick={() => saveRota(shifts.filter(x => x.id !== s.id), `Removed ${s.person} ${s.from}`)}>Remove</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={5} style={{ padding: 10, color: 'var(--text-sub)' }}>No one on the rota yet.</td></tr>}
              </tbody>
            </table>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr 1.4fr auto', gap: 8, alignItems: 'end' }}>
              <label style={{ fontSize: 12 }}>From<input className="form-input" type="date" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
              <label style={{ fontSize: 12 }}>To<input className="form-input" type="date" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
              <label style={{ fontSize: 12 }}>Person
                <select className="form-select" value={draft.person} onChange={e => setDraft({ ...draft, person: e.target.value })}>
                  <option value="">Choose</option>
                  {it.technicians.filter(t => t !== 'IT Support').map(t => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12 }}>Note<input className="form-input" value={draft.note} maxLength={80} placeholder="e.g. on site at Winter Camp" onChange={e => setDraft({ ...draft, note: e.target.value })} /></label>
              <button type="button" className="btn-sm" disabled={!draft.person || !draft.from || !draft.to || draft.to < draft.from}
                onClick={() => {
                  saveRota([...shifts, { ...draft, id: `OC-${Date.now().toString(36)}`, note: draft.note.trim() }], `Added ${draft.person} ${draft.from} to ${draft.to}`);
                  setDraft({ id: '', from: draft.to, to: draft.to, person: '', note: '' });
                }}>Add</button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
