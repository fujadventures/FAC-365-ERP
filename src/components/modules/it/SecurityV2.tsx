'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { IT_SECURITY_SEVERITIES } from '@/data/it';
import { useIt, uid, nowStr, today, nextRef, decodeRows } from './shared';
import type { ITAccessReview, ITBackupRecord, ITSecurityIncident, ITSecurityPolicy, ITVulnerability } from './shared';
import SecurityView from './SecurityView';

/*
 * IT · Security & Compliance in the approved design (08-IT--security.html).
 * One list over the existing security registers: access reviews,
 * vulnerabilities, backups (restore tests), incidents and policies. Each row
 * keeps its own table and save path. Incidents come from the server-gated
 * incident route, so people without security access never receive them.
 * MFA and leaver numbers are counted on the server.
 */

type Area = 'Access review' | 'Vulnerability' | 'Backup' | 'Incident' | 'Policy';
interface Item {
  id: string;
  area: Area;
  title: string;
  ref: string;
  severity: string;
  owner: string;
  due: string;
  stage: string;
  status: string;
  details: string;
  vuln?: ITVulnerability;
  review?: ITAccessReview;
  backup?: ITBackupRecord;
  incident?: ITSecurityIncident;
  policy?: ITSecurityPolicy;
}
interface Summary { accounts: number; mfaOn: number; leaverOpen: number }

const AREAS: Area[] = ['Access review', 'Vulnerability', 'Backup', 'Incident', 'Policy'];
const DAY = 86_400_000;
const TONE: Record<string, Tone> = { Open: 'in', 'In progress': 'at', Done: 'ok', Checked: 'ok', Overdue: 'cr', 'Risk accepted': 'nu' };
const SEV_RANK: Record<string, number> = { Low: 1, Medium: 2, High: 3, Critical: 4 };
const ms = (d?: string | null) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).getTime() : NaN);
const todayMs = () => ms(today());
const addDays = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const shortDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/* Each register keeps its own status words; the page shows the design's stages. */
const VULN_STAGE: Record<string, string> = { Open: 'Open', Mitigated: 'In progress', Fixed: 'Done', Verified: 'Checked', 'Risk Accepted': 'Risk accepted' };
const INC_STAGE: Record<string, string> = {
  Reported: 'Open', 'Under Investigation': 'In progress', Containment: 'In progress', Remediation: 'In progress',
  Recovery: 'In progress', Monitoring: 'Done', Closed: 'Checked',
};
const REVIEW_STAGE: Record<string, string> = { Pending: 'Open', 'In Progress': 'In progress', Completed: 'Done', Verified: 'Checked' };
const withOverdue = (stage: string, due: string) => (['Open', 'In progress'].includes(stage) && due && ms(due) < todayMs() ? 'Overdue' : stage);

function items(v: ITVulnerability[], r: ITAccessReview[], b: ITBackupRecord[], inc: ITSecurityIncident[], p: ITSecurityPolicy[]): Item[] {
  return [
    ...r.map(x => ({
      id: x.id, area: 'Access review' as Area, title: `Access review · ${x.system}${x.userAccount ? ` · ${x.userAccount}` : ''}`, ref: x.reviewNo,
      severity: x.severity || '—', owner: x.reviewer || '—', due: x.nextReviewDate || '', status: x.status, details: x.findings || '',
      stage: withOverdue(REVIEW_STAGE[x.status] || 'Open', x.nextReviewDate), review: x,
    })),
    ...v.map(x => ({
      id: x.id, area: 'Vulnerability' as Area, title: x.title || `${x.source || 'Finding'}${x.assetRef ? ` · ${x.assetRef}` : ''}`, ref: x.vulnNo,
      severity: x.severity || '—', owner: x.owner || '—', due: x.dueDate || '', status: x.status, details: x.mitigation || '',
      stage: withOverdue(VULN_STAGE[x.status] || 'Open', x.dueDate), vuln: x,
    })),
    ...b.map(x => {
      const stage = x.restoreTestResult === 'Passed' ? 'Done' : 'Open';
      return {
        id: x.id, area: 'Backup' as Area, title: `Restore test · ${x.system}`, ref: `BK-${x.id.slice(-6).toUpperCase()}`,
        severity: x.severity || '—', owner: x.owner || '—', due: x.restoreTestDate || '', status: x.status, details: x.notes || '',
        stage: x.restoreTestResult === 'Failed' ? 'Open' : stage, backup: x,
      };
    }),
    ...inc.map(x => ({
      id: x.id, area: 'Incident' as Area, title: x.title || `${x.type}${x.affectedSystems ? ` · ${x.affectedSystems}` : ''}`, ref: x.incidentNo,
      severity: x.severity || '—', owner: x.owner || '—', due: x.dueDate || '', status: x.status, details: x.businessImpact || '',
      stage: withOverdue(INC_STAGE[x.status] || 'Open', x.dueDate || ''), incident: x,
    })),
    ...p.filter(x => x.status !== 'Retired').map(x => {
      const reviewed = x.status === 'Active' && x.reviewDate && ms(x.reviewDate) >= todayMs();
      const stage = reviewed ? 'Done' : x.status === 'Active' ? 'Overdue' : withOverdue(x.status === 'Draft' ? 'In progress' : 'Open', x.reviewDate);
      return {
        id: x.id, area: 'Policy' as Area, title: x.title, ref: `POL-${x.id.slice(-6).toUpperCase()}`,
        severity: x.severity || '—', owner: x.owner || '—', due: x.reviewDate || '', status: x.status, details: x.summary || '',
        stage, policy: x,
      };
    }),
  ];
}

export default function SecurityV2() {
  const it = useIt();
  const vulns = it.datasets.vulns;
  const reviews = it.datasets.accessReviews;
  const backups = it.datasets.backups;
  const policies = it.datasets.policies;
  const [incidents, setIncidents] = useState<ITSecurityIncident[]>([]);
  const [incidentsAllowed, setIncidentsAllowed] = useState(true);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [showRegisters, setShowRegisters] = useState(false);

  const loadServer = useCallback(() => {
    apiFetch('/api/it?action=security')
      .then(r => { if (r.status === 403) { setIncidentsAllowed(false); return []; } return r.ok ? r.json() : []; })
      .then((d: unknown) => { if (Array.isArray(d)) setIncidents(decodeRows<ITSecurityIncident>(d as Record<string, unknown>[])); })
      .catch(() => setIncidents([]));
    apiFetch('/api/it?action=security-summary')
      .then(r => (r.ok ? r.json() : null))
      .then((d: unknown) => setSummary(d && typeof d === 'object' ? d as Summary : null))
      .catch(() => setSummary(null));
  }, []);
  useEffect(() => { loadServer(); }, [loadServer]);

  const rows = useMemo(
    () => items(vulns.rows as ITVulnerability[], reviews.rows as ITAccessReview[], backups.rows as ITBackupRecord[], incidents, policies.rows as ITSecurityPolicy[])
      .sort((a, b) => (Number.isNaN(ms(a.due)) ? 1 : 0) - (Number.isNaN(ms(b.due)) ? 1 : 0) || ms(a.due) - ms(b.due)),
    [vulns.rows, reviews.rows, backups.rows, incidents, policies.rows],
  );

  const owners = useMemo(() => [...new Set([...it.technicians.filter(t => t !== 'IT Support'), it.currentUser?.name || ''].filter(Boolean))].sort(), [it.technicians, it.currentUser?.name]);

  /* Saves one row back to its own register. */
  function saveIncident(x: ITSecurityIncident, patch: Partial<ITSecurityIncident>) {
    const next = { ...x, ...patch, updatedDate: nowStr() };
    setIncidents(prev => prev.map(r => (r.id === x.id ? next : r)));
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_security_incidents', data: { ...next, timeline: JSON.stringify(next.timeline || []), relatedTickets: JSON.stringify(next.relatedTickets || []) } }) }).catch(() => { /* ignore */ });
  }
  function save(item: Item, patch: Record<string, unknown>, what: string) {
    if (item.vuln) { const n = { ...item.vuln, ...patch, updatedDate: nowStr() } as ITVulnerability; vulns.setRows(p => p.map(r => (r.id === n.id ? n : r))); vulns.pushRow(n); }
    if (item.review) { const n = { ...item.review, ...patch } as ITAccessReview; reviews.setRows(p => p.map(r => (r.id === n.id ? n : r))); reviews.pushRow(n); }
    if (item.backup) { const n = { ...item.backup, ...patch } as ITBackupRecord; backups.setRows(p => p.map(r => (r.id === n.id ? n : r))); backups.pushRow(n); }
    if (item.policy) { const n = { ...item.policy, ...patch } as ITSecurityPolicy; policies.setRows(p => p.map(r => (r.id === n.id ? n : r))); policies.pushRow(n); }
    if (item.incident) saveIncident(item.incident, patch as Partial<ITSecurityIncident>);
    it.audit(what, 'it_security', item.ref, String(patch.status || patch.severity || ''));
  }
  const timeline = (x: ITSecurityIncident, text: string) => [...(x.timeline || []), { date: nowStr(), text, by: it.currentUser?.name || '' }];

  function startPatch(item: Item): Record<string, unknown> {
    switch (item.area) {
      case 'Vulnerability': return { status: 'Mitigated' };
      case 'Access review': return { status: 'In Progress' };
      case 'Policy': return { status: 'Draft' };
      case 'Incident': return { status: 'Under Investigation', timeline: timeline(item.incident as ITSecurityIncident, 'Investigation started') };
      default: return {};
    }
  }
  function donePatch(item: Item, note: string): Record<string, unknown> {
    switch (item.area) {
      case 'Vulnerability': return { status: 'Fixed', mitigation: [item.vuln?.mitigation, note].filter(Boolean).join('\n') };
      case 'Access review': return { status: 'Completed', lastReviewDate: today(), findings: [item.review?.findings, note].filter(Boolean).join('\n') };
      case 'Policy': return { status: 'Active', reviewDate: addDays(365), summary: [item.policy?.summary, note].filter(Boolean).join('\n') };
      case 'Incident': return { status: 'Monitoring', recovery: note, timeline: timeline(item.incident as ITSecurityIncident, `Done: ${note}`) };
      default: return {};
    }
  }
  function checkedPatch(item: Item, note: string): Record<string, unknown> {
    switch (item.area) {
      case 'Vulnerability': return { status: 'Verified', evidence: [item.vuln?.evidence, note].filter(Boolean).join('\n') };
      case 'Access review': return { status: 'Verified', findings: [item.review?.findings, `Checked: ${note}`].filter(Boolean).join('\n') };
      case 'Incident': return { status: 'Closed', closureSummary: note, timeline: timeline(item.incident as ITSecurityIncident, `Closed: ${note}`) };
      default: return {};
    }
  }

  function create(v: Record<string, string>) {
    const area = v.area as Area;
    const sev = v.severity || 'Medium';
    const owner = v.owner || it.currentUser?.name || '';
    let evidence = '';
    try { evidence = (JSON.parse(v.evidence || '[]') as { name: string }[]).map(f => f.name).join(', '); } catch { evidence = ''; }
    if (area === 'Vulnerability') {
      const n: ITVulnerability = {
        id: `ITVUL-${uid()}`, vulnNo: nextRef(vulns.rows as unknown as Record<string, unknown>[], 'vulnNo', 'VUL-'), title: v.title.trim(),
        assetRef: '', severity: sev, source: 'Logged by IT', discoveredDate: today(), owner, dueDate: v.due, mitigation: v.details || '',
        status: 'Open', evidence, createdDate: today(), updatedDate: nowStr(),
      };
      vulns.setRows(p => [n, ...p]); vulns.pushRow(n);
    } else if (area === 'Access review') {
      const n: ITAccessReview = {
        id: `ITACR-${uid()}`, reviewNo: nextRef(reviews.rows as unknown as Record<string, unknown>[], 'reviewNo', 'AR-'), userAccount: '',
        system: v.title.trim(), lastReviewDate: '', nextReviewDate: v.due, reviewer: owner, status: 'Pending', findings: v.details || '',
        createdDate: today(), severity: sev, evidence,
      };
      reviews.setRows(p => [n, ...p]); reviews.pushRow(n);
    } else if (area === 'Backup') {
      const n: ITBackupRecord = {
        id: `ITBKP-${uid()}`, system: v.title.trim(), policy: '', lastSuccess: '', lastFailed: '', retention: '', rpo: '', rto: '',
        restoreTestDate: v.due, restoreTestResult: '', owner, status: 'Configured', notes: v.details || '', createdDate: today(), severity: sev,
      };
      backups.setRows(p => [n, ...p]); backups.pushRow(n);
    } else if (area === 'Policy') {
      const n: ITSecurityPolicy = {
        id: `ITPOL-${uid()}`, title: v.title.trim(), category: 'Security', owner, reviewDate: v.due, status: 'Open', ackRequired: 0,
        summary: v.details || '', createdDate: today(), severity: sev,
      };
      policies.setRows(p => [n, ...p]); policies.pushRow(n);
    } else if (area === 'Incident') {
      const n: ITSecurityIncident = {
        id: `ITSEC-${uid()}`, incidentNo: nextRef(incidents as unknown as Record<string, unknown>[], 'incidentNo', 'SEC-'), title: v.title.trim(),
        type: 'Security incident', severity: sev, source: 'Logged by IT', reportedBy: it.currentUser?.name || '', owner,
        affectedSystems: '', detectionTime: nowStr(), status: 'Reported', businessImpact: v.details || '', evidence, containment: '',
        recovery: '', rootCause: '', closureSummary: '', timeline: [{ date: nowStr(), text: 'Logged', by: it.currentUser?.name || '' }],
        restricted: 1, relatedTickets: [], createdBy: it.currentUser?.username || '', createdDate: today(), updatedDate: nowStr(), dueDate: v.due,
      };
      setIncidents(p => [n, ...p]);
      apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_security_incidents', data: { ...n, timeline: JSON.stringify(n.timeline), relatedTickets: '[]' } }) }).catch(() => { /* ignore */ });
    }
    it.audit('security item logged', 'it_security', v.title.trim(), `${area} · ${sev}`);
  }

  const config = useMemo<PageConfig<Item>>(() => ({
    title: 'Security & Compliance',
    purpose: 'IT · access reviews, vulnerabilities, backups with restore tests, security incidents and policies, mapped to the UAE Information Assurance Standard',
    titleFirst: true,
    crumb: 'Security & Compliance',
    home: { label: 'IT', href: '/it' },
    icon: 'shield',
    idOf: r => r.id,
    detailRef: r => r.ref,
    detailTitle: r => r.title,
    statusOf: r => r.status,
    stageOf: r => r.stage,
    statusTone: TONE,
    dateOf: r => r.due || undefined,
    searchText: r => [r.title, r.ref, r.area, r.severity, r.owner, r.details].join(' '),
    listTitle: 'Security items',
    listSub: 'Click a row to open it',
    emptyText: 'No security items yet',
    columns: [
      { key: 'title', label: 'Item' },
      { key: 'ref', label: 'Ref', kind: 'ref', value: r => r.ref },
      { key: 'area', label: 'Area', value: r => r.area },
      { key: 'severity', label: 'Severity', value: r => r.severity },
      { key: 'owner', label: 'Owner', kind: 'person', value: r => r.owner },
      { key: 'due', label: 'Due', kind: 'date', value: r => r.due },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.stage },
    ],
    notes: incidentsAllowed ? [] : [{ text: <>Security incidents are restricted to security staff, so they are not in this list.</>, tone: 'nu' as Tone }],
    kpis: list => {
      const q0 = Date.UTC(new Date().getUTCFullYear(), Math.floor(new Date().getUTCMonth() / 3) * 3, 1);
      const revs = list.filter(r => r.area === 'Access review' && (Number.isNaN(ms(r.due)) || ms(r.due) >= q0 || ['Open', 'In progress', 'Overdue'].includes(r.stage)));
      const revDone = revs.filter(r => ['Done', 'Checked'].includes(r.stage)).length;
      const nextRev = revs.filter(r => !['Done', 'Checked'].includes(r.stage) && r.due).sort((a, b) => ms(a.due) - ms(b.due))[0];
      const bks = list.filter(r => r.area === 'Backup').map(r => r.backup as ITBackupRecord);
      const bkOk = bks.filter(x => x.lastSuccess && ms(x.lastSuccess) >= todayMs() - 30 * DAY && !(x.lastFailed && x.lastFailed > x.lastSuccess)).length;
      const lastTest = bks.map(x => x.restoreTestResult ? x.restoreTestDate : '').filter(Boolean).sort().pop();
      const high = list.filter(r => r.area === 'Vulnerability' && ['Open', 'In progress', 'Overdue'].includes(r.stage) && (SEV_RANK[r.severity] || 0) >= 3);
      const mfa = summary && summary.accounts ? Math.round((summary.mfaOn / summary.accounts) * 100) : NaN;
      return [
        { label: 'MFA on', value: Number.isNaN(mfa) ? '—' : `${mfa}%`, note: summary ? `${summary.accounts - summary.mfaOn} account${summary.accounts - summary.mfaOn === 1 ? '' : 's'} missing` : 'Security access needed', tone: Number.isNaN(mfa) ? 'nu' : mfa < 95 ? 'cr' : 'ok', icon: 'lock' },
        { label: 'Access review', value: revs.length ? `${Math.round((revDone / revs.length) * 100)}%` : '—', note: nextRev ? `Next due ${shortDate(nextRev.due)}` : revs.length ? 'All done this quarter' : 'No access reviews yet', tone: revs.length && revDone < revs.length ? 'at' : 'ok', icon: 'users', tab: 'Access review' },
        { label: 'Backups OK · 30 days', value: bks.length ? `${bkOk} / ${bks.length}` : '—', note: lastTest ? `Restore test ${shortDate(lastTest)}` : bks.length ? 'No restore test yet' : 'No backups recorded yet', tone: bks.length && bkOk < bks.length ? 'at' : 'ok', icon: 'db', tab: 'Backup' },
        { label: 'High vulnerabilities', value: String(high.length), note: high[0] ? high[0].title.slice(0, 30) : 'None open', tone: high.length ? 'cr' : 'ok', icon: 'alert', tab: 'Vulnerability' },
        { label: 'Phishing test click rate', value: '—', note: 'No phishing test recorded', tone: 'nu', icon: 'mail' },
        { label: 'Leaver accounts open', value: summary ? String(summary.leaverOpen) : '—', note: !summary ? 'Security access needed' : summary.leaverOpen ? 'Close them today' : 'All closed', tone: summary && summary.leaverOpen ? 'cr' : 'ok', icon: 'user' },
      ];
    },
    panels: list => {
      const pct = (area: Area, good: (r: Item) => boolean) => {
        const rs = list.filter(r => r.area === area);
        return rs.length ? Math.round((rs.filter(good).length / rs.length) * 100) : NaN;
      };
      const checks: [string, number][] = [
        ['Access control', pct('Access review', r => ['Done', 'Checked'].includes(r.stage))],
        ['Backup and recovery', pct('Backup', r => r.backup?.restoreTestResult === 'Passed' && ms(r.backup.restoreTestDate) >= todayMs() - 90 * DAY)],
        ['Vulnerability management', pct('Vulnerability', r => ['Done', 'Checked', 'Risk accepted'].includes(r.stage))],
        ['Incident management', pct('Incident', r => ['Done', 'Checked'].includes(r.stage))],
        ['Policies reviewed', pct('Policy', r => r.stage === 'Done')],
      ];
      const bks = list.filter(r => r.area === 'Backup').map(r => r.backup as ITBackupRecord)
        .sort((a, b) => String(b.lastSuccess || '').localeCompare(String(a.lastSuccess || ''))).slice(0, 5);
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="shield" size={19} /></span>
              <div><h3>Compliance checks</h3><p>From the UAE Information Assurance Standard areas</p></div>
            </header>
            {checks.map(([label, p]) => (
              <div className="hbar" key={label}>
                <span>{Number.isNaN(p) ? `${label} · no records` : label}</span>
                <div><i className={Number.isNaN(p) ? 'nu' : p >= 90 ? 'ok' : p >= 75 ? 'at' : 'cr'} style={{ width: `${Number.isNaN(p) ? 0 : Math.max(4, p)}%` }} /></div>
                <b>{Number.isNaN(p) ? '—' : `${p}%`}</b>
              </div>
            ))}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="db" size={19} /></span>
              <div><h3>Backups</h3><p>Last good copy and restore test, per system</p></div>
            </header>
            <dl className="dlg rdl">
              {bks.length ? bks.map(x => {
                const failed = !!x.lastFailed && (!x.lastSuccess || x.lastFailed > x.lastSuccess);
                return (
                  <div key={x.id} style={{ display: 'contents' }}>
                    <dt>{x.system}</dt>
                    <dd>{failed ? `Failed ${shortDate(x.lastFailed)}` : x.lastSuccess ? `OK · ${shortDate(x.lastSuccess)}` : 'No copy recorded'}{x.restoreTestDate && x.restoreTestResult ? ` · restore test ${x.restoreTestResult.toLowerCase()} ${shortDate(x.restoreTestDate)}` : ''}</dd>
                  </div>
                );
              }) : <><dt>No backups recorded yet</dt><dd>Use Log backup test to add a system</dd></>}
            </dl>
          </article>
        </>
      );
    },
    tabs: [
      ...AREAS.map(a => ({ label: a, match: (r: Item) => r.area === a })),
      { label: 'Overdue', match: r => r.stage === 'Overdue' },
    ],
    filters: [
      { key: 'area', label: 'Area', value: r => r.area },
      { key: 'severity', label: 'Severity', value: r => r.severity },
      { key: 'owner', label: 'Owner', value: r => r.owner },
    ],
    flow: ['Open', 'In progress', 'Done', 'Checked'],
    extraButtons: it.isItAdmin ? [
      { label: 'Start access review', icon: 'users', preset: { area: 'Access review', severity: 'Medium' } },
      { label: 'Log backup test', icon: 'db', preset: { area: 'Backup', severity: 'Medium' } },
      { label: 'All registers', icon: 'list', run: () => setShowRegisters(true) },
    ] : [],
    actions: [
      { label: 'Start', tone: 'primary', show: r => it.isItAdmin && r.area !== 'Backup' && ['Open', 'Overdue'].includes(r.stage) && !(r.area === 'Policy' && r.status === 'Active'),
        run: r => save(r, startPatch(r), 'security item started') },
      { label: 'Log restore test', tone: 'primary', show: r => it.isItAdmin && r.area === 'Backup',
        ask: {
          title: 'Restore test', submit: 'Save test',
          fields: [
            { name: 'result', label: 'Result', kind: 'select', options: ['Passed', 'Failed'], required: true },
            { name: 'date', label: 'Tested on', kind: 'date', required: true },
            { name: 'copy', label: 'Last good copy', kind: 'date' },
            { name: 'note', label: 'Note', kind: 'textarea' },
          ],
          initial: r => ({ result: 'Passed', date: today(), copy: r.backup?.lastSuccess || '' }),
        },
        run: (r, v) => save(r, {
          restoreTestResult: v?.result || '', restoreTestDate: v?.date || today(), status: v?.result === 'Failed' ? 'Failed' : 'OK',
          ...(v?.copy ? { lastSuccess: v.copy } : {}),
          ...(v?.result === 'Failed' ? { lastFailed: v?.date || today() } : {}),
          notes: [r.backup?.notes, v?.note].filter(Boolean).join('\n'),
        }, 'restore test logged') },
      { label: 'Mark done', tone: 'primary', show: r => it.isItAdmin && r.area !== 'Backup' && ['Open', 'In progress', 'Overdue'].includes(r.stage),
        ask: { title: 'Mark done', submit: 'Mark done', fields: [{ name: 'note', label: 'What was done', kind: 'textarea', required: true }] },
        run: (r, v) => save(r, donePatch(r, v?.note || ''), 'security item done') },
      { label: 'Mark checked', show: r => it.isItAdmin && r.stage === 'Done' && ['Vulnerability', 'Access review', 'Incident'].includes(r.area),
        ask: { title: 'Check the work', submit: 'Mark checked', fields: [{ name: 'note', label: 'How it was checked', kind: 'textarea', required: true }] },
        run: (r, v) => save(r, checkedPatch(r, v?.note || ''), 'security item checked') },
      { label: 'Accept risk', show: r => it.isItAdmin && r.area === 'Vulnerability' && ['Open', 'In progress', 'Overdue'].includes(r.stage),
        ask: { title: 'Accept the risk', submit: 'Accept risk', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => save(r, { status: 'Risk Accepted', evidence: [r.vuln?.evidence, `Risk accepted: ${v?.reason || ''}`].filter(Boolean).join('\n') }, 'risk accepted') },
      { label: 'Escalate', tone: 'danger', show: r => it.isItAdmin && !['Done', 'Checked', 'Risk accepted'].includes(r.stage) && r.severity !== 'Critical',
        ask: {
          title: 'Escalate', submit: 'Escalate',
          fields: [
            { name: 'severity', label: 'New severity', kind: 'select', options: IT_SECURITY_SEVERITIES, required: true },
            { name: 'reason', label: 'Reason', kind: 'textarea', required: true },
          ],
          initial: r => ({ severity: IT_SECURITY_SEVERITIES[Math.min(3, (SEV_RANK[r.severity] || 2))] }),
        },
        run: (r, v) => {
          save(r, { severity: v?.severity || r.severity, ...(r.incident ? { timeline: timeline(r.incident, `Escalated to ${v?.severity}: ${v?.reason}`) } : {}) }, 'security item escalated');
          it.notify('Security', `Escalated: ${r.ref}`, `${r.title} · ${v?.severity} · ${v?.reason || ''}`, r.ref, 'security');
        } },
    ],
    canEdit: () => false,
    canDelete: () => 'Security items are kept for the audit trail.',
    history: r => r.incident
      ? (r.incident.timeline || []).map(t => ({ title: t.text, meta: `${t.by || '—'} · ${String(t.date).slice(0, 16)}` }))
      : [{ title: `${r.area} · ${r.status || r.stage}`, meta: r.due ? `Due ${r.due}` : '' }],
    more: r => [
      ['Details', (r.details || '—').slice(0, 1200)],
      ...(r.backup ? [
        ['Last good copy', r.backup.lastSuccess || '—'], ['Last failure', r.backup.lastFailed || '—'],
        ['Restore test', r.backup.restoreTestDate ? `${r.backup.restoreTestDate} · ${r.backup.restoreTestResult || '—'}` : 'Not tested'],
      ] as [string, string][] : []),
      ...(r.vuln ? [['Evidence', r.vuln.evidence || '—']] as [string, string][] : []),
      ...(r.incident ? [['Recovery', r.incident.recovery || '—'], ['Closure', r.incident.closureSummary || '—']] as [string, string][] : []),
      ['Register status', r.status || '—'],
    ],
    createLabel: 'Log security item',
    ...(it.isItAdmin ? {
      onCreate: () => {},
      form: {
        title: 'Log security item',
        sections: [{
          legend: 'Item',
          fields: [
            { name: 'title', label: 'Title', required: true, wide: true },
            { name: 'area', label: 'Area', kind: 'select' as const, options: incidentsAllowed ? AREAS : AREAS.filter(a => a !== 'Incident'), required: true },
            { name: 'severity', label: 'Severity', kind: 'select' as const, options: IT_SECURITY_SEVERITIES, required: true },
            { name: 'owner', label: 'Owner', kind: 'select' as const, options: owners, required: true },
            { name: 'due', label: 'Due date', kind: 'date' as const, required: true },
            { name: 'details', label: 'Details', kind: 'textarea' as const, required: true, wide: true },
            { name: 'evidence', label: 'Evidence', kind: 'file' as const, wide: true },
          ],
        }],
        submit: 'Save',
        flowNote: 'Open → In progress → Done → Checked',
        hint: (v: Record<string, string>) => (v.area === 'Backup'
          ? <p className="fnote"><Icon name="info" size={15} />For a backup, the title is the system (for example ERP database) and the due date is the next restore test.</p>
          : v.area === 'Access review' ? <p className="fnote"><Icon name="info" size={15} />For an access review, the title is the system or the roles to review.</p> : null),
        onSubmit: (v: Record<string, string>) => create(v),
      },
    } : {}),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, summary, incidentsAllowed, owners]);

  return (
    <>
      <ProtoV2 label="Security & Compliance">
        <PageV2 config={config} rows={rows} />
      </ProtoV2>
      {showRegisters ? createPortal(
        <div className="modal-overlay" onClick={() => { setShowRegisters(false); loadServer(); }}>
          <div className="modal" style={{ maxWidth: 1100, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>Security registers</strong>
              <button type="button" className="btn-sm" onClick={() => { setShowRegisters(false); loadServer(); }}>Close</button>
            </div>
            <SecurityView />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
