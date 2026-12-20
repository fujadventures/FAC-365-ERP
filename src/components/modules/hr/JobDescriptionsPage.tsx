'use client';

/* HR → Job Descriptions.
   The 38 approved role cards (7 units) as role cards and as an org chart.
   Read-only: the cards come from /api/hr/job-descriptions. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, FileText, Network, Printer, RefreshCw, Search, Users } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import {
  buildOrgTree, groupByUnit, matchDocuments, splitAuthority, statsOf, treeDepth,
  type JobDocument, type JobPayload, type OrgNode,
} from '@/lib/job-description-tree';
import './job-descriptions.css';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

function printCard(doc: JobDocument) {
  const w = window.open('', '_blank');
  if (!w) return;
  const list = (items: string[]) => items.map(item => `<li>${esc(item)}</li>`).join('');
  const pairs = (record: Record<string, string>) => Object.entries(record)
    .filter(([, value]) => value).map(([key, value]) => `<tr><th>${esc(key)}</th><td>${esc(value)}</td></tr>`).join('');
  const comp = (items: { competency: string; level: string; definition: string }[]) => items
    .map(item => `<li><b>${esc(item.competency)}</b> <i>${esc(item.level)}</i><br>${esc(item.definition)}</li>`).join('');
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(doc.title)} · ${esc(doc.code)}</title>
    <style>
      body{font-family:"Segoe UI",Tahoma,sans-serif;padding:28px 34px;color:#252525;font-size:13px;line-height:1.6}
      h1{font-size:19px;margin:0 0 2px;color:#004D72} h2{font-size:14px;margin:18px 0 6px;color:#004D72;border-bottom:1px solid #E9E6DD;padding-bottom:4px}
      .sub{color:#6B6464;margin-bottom:12px} table{border-collapse:collapse;width:100%} th,td{border:1px solid #E9E6DD;padding:6px 8px;text-align:right;vertical-align:top}
      th{background:#F6F5F0;width:180px;font-weight:600} ul{margin:4px 0;padding-right:18px} li{margin-bottom:3px} i{color:#004D72;font-style:normal;font-size:11px}
      @media print { body{padding:16px} h2{break-after:avoid} }
    </style></head><body>
    <h1>${esc(doc.title)}</h1>
    <div class="sub">${esc(doc.code)} · ${esc(doc.unit)}${doc.section && doc.section !== 'لا ينطبق' ? ' · ' + esc(doc.section) : ''} · ${esc(doc.reportsTo)}</div>
    <h2>ملخص الوظيفة</h2><p>${esc(doc.summary)}</p>
    <h2>المسؤوليات والمهام</h2><ul>${list(doc.responsibilities)}</ul>
    <h2>الصلاحيات</h2><table>
      <tr><th>اعتماد نهائي (A)</th><td>${esc(doc.authorities.finalApproval) || '—'}</td></tr>
      <tr><th>إعداد وتنفيذ (R)</th><td>${esc(doc.authorities.preparation) || '—'}</td></tr>
      <tr><th>حدود الصلاحية</th><td>${esc(doc.authorities.limits) || '—'}</td></tr>
      <tr><th>الحد المالي</th><td>${esc(doc.authorities.financialLimit) || '—'}</td></tr>
    </table>
    <h2>المؤهلات والخبرات</h2><table>
      <tr><th>الشهادة العلمية</th><td>${esc(doc.qualifications.degree) || '—'}</td></tr>
      <tr><th>المفضلة</th><td>${esc(doc.qualifications.preferred) || '—'}</td></tr>
      ${pairs(doc.experience)}
    </table>
    <h2>الكفاءات</h2>
    <ul>${comp(doc.competencies.behavioral)}${comp(doc.competencies.technical)}${comp(doc.competencies.leadership)}</ul>
    <h2>مؤشرات الأداء الرئيسية</h2><ul>${list(doc.kpis)}</ul>
    <script>window.print()</script></body></html>`);
  w.document.close();
}

export default function JobDescriptionsPage() {
  const [payload, setPayload] = useState<JobPayload | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'cards' | 'org' | 'authority'>('cards');
  const [query, setQuery] = useState('');
  const [unit, setUnit] = useState('All');
  const [selected, setSelected] = useState<JobDocument | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setPayload(await apiJson<JobPayload>('/api/hr/job-descriptions'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the job descriptions.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const docs = useMemo(() => payload?.documents ?? [], [payload]);
  const visible = useMemo(() => matchDocuments(docs, query, unit), [docs, query, unit]);
  const groups = useMemo(() => groupByUnit(visible), [visible]);
  const tree = useMemo(() => buildOrgTree(docs), [docs]);
  const depth = useMemo(() => treeDepth(tree), [tree]);
  const stats = useMemo(() => statsOf(docs), [docs]);
  const units = useMemo(() => [...new Set(docs.map(doc => doc.unit))].sort(), [docs]);

  const tiles = [
    { label: 'Roles', value: stats.roles, foot: 'Approved job cards' },
    { label: 'Units', value: stats.units, foot: 'Organizational units' },
    { label: 'Sections', value: stats.sections, foot: 'Distinct sections' },
    { label: 'Responsibilities', value: stats.responsibilities, foot: 'Duties recorded' },
    { label: 'Official KPIs', value: stats.kpis, foot: 'Feeding the Strategy catalogue' },
    { label: 'Competencies', value: stats.competencies, foot: 'Behavioural, technical, leadership' },
  ];

  return (
    <div className="jdc">
      <section className="jdc-head">
        <div className="jdc-title">
          <span className="jdc-icon" aria-hidden="true"><FileText size={24} /></span>
          <div>
            <h1>Job Descriptions</h1>
            <p>Human Resources · the approved role cards of the 7 units, as cards or as the org chart</p>
          </div>
        </div>
        <div className="jdc-actions">
          <button type="button" className="jdc-btn" disabled={busy} onClick={() => void load()}><RefreshCw size={14} />Refresh</button>
        </div>
      </section>

      {error && <p className="rnote at" style={{ color: '#6b3512' }}>{error}</p>}

      <section className="jdc-tiles">
        {tiles.map(tile => (
          <div className="jdc-tile" key={tile.label}>
            <small>{tile.label}</small>
            <b>{tile.value}</b>
            <small>{tile.foot}</small>
          </div>
        ))}
      </section>

      <div className="jdc-seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'cards'} className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>Job cards</button>
        <button type="button" role="tab" aria-selected={tab === 'org'} className={tab === 'org' ? 'on' : ''} onClick={() => setTab('org')}>Org chart</button>
        <button type="button" role="tab" aria-selected={tab === 'authority'} className={tab === 'authority' ? 'on' : ''} onClick={() => setTab('authority')}>Authority matrix</button>
      </div>

      {tab === 'cards' && (
        <>
          <div className="jdc-toolbar">
            <label className="jdc-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search a role, code or family" aria-label="Search job descriptions" />
            </label>
            <label className="jdc-select">
              <Building2 size={14} aria-hidden="true" />
              <select value={unit} onChange={event => setUnit(event.target.value)} aria-label="Unit">
                <option value="All">All units</option>
                {units.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            <span style={{ flex: 1 }} />
            <span className="jdc-select" style={{ cursor: 'default' }}><Users size={14} aria-hidden="true" />{visible.length} roles</span>
          </div>

          {groups.length === 0 && <div className="jdc-empty">No role matches your search.</div>}
          {groups.map(group => (
            <section key={group.unit}>
              <div className="jdc-unit"><h2>{group.unit}</h2><span>{group.docs.length} roles</span></div>
              <div className="jdc-grid">
                {group.docs.map(doc => (
                  <button key={doc.code} type="button" className="jdc-role" onClick={() => setSelected(doc)}>
                    <b>{doc.title}</b>
                    <small>{doc.code} · reports to {doc.reportsTo || '—'}</small>
                    <span>{doc.kpis.length} KPIs · {doc.responsibilities.length} duties</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {tab === 'org' && (
        <section className="jdc-org" aria-label="Organization chart">
          <ul>
            {tree.map(node => <OrgBranch key={node.doc.code} node={node} onOpen={setSelected} />)}
          </ul>
          <p className="jdc-legend"><Network size={13} aria-hidden="true" /> {stats.units} units · {stats.roles} roles · {depth} levels of reporting. Click a role to open its card.</p>
        </section>
      )}

      {tab === 'authority' && (
        <section className="jdc-org" aria-label="Authority matrix">
          <div className="jdc-toolbar" style={{ margin: '0 0 10px' }}>
            <label className="jdc-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search a role or an approval" aria-label="Search the authority matrix" />
            </label>
            <span style={{ flex: 1 }} />
            <span className="jdc-select" style={{ cursor: 'default' }}>A = final approval · R = prepares and executes</span>
          </div>
          <table className="jdc-matrix">
            <thead>
              <tr><th style={{ width: '22%' }}>Role</th><th style={{ width: '16%' }}>Unit</th><th style={{ width: '34%' }}>Final approval (A)</th><th style={{ width: '22%' }}>Prepares (R)</th><th style={{ width: '6%' }}>Open</th></tr>
            </thead>
            <tbody>
              {visible.map(doc => {
                const approvals = splitAuthority(doc.authorities.finalApproval);
                const prepares = splitAuthority(doc.authorities.preparation);
                return (
                  <tr key={doc.code} onClick={() => setSelected(doc)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setSelected(doc); }}>
                    <td><b>{doc.title}</b><div className="jdc-sub">{doc.code}</div></td>
                    <td>{doc.unit}</td>
                    <td>{approvals.length ? `${approvals.slice(0, 2).join(' · ')}${approvals.length > 2 ? ` +${approvals.length - 2} more` : ''}` : '—'}</td>
                    <td>{prepares.length ? `${prepares.length} activities` : '—'}</td>
                    <td style={{ color: '#8a8580' }}>›</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && <div className="jdc-empty">No role matches your search.</div>}
          <p className="jdc-legend">The matrix comes from section 4 of each approved card. The financial limit is shown when the card states one.</p>
        </section>
      )}

      <p className="jdc-foot">Job descriptions · FAC 360 Enterprise ERP · ERP page <code>/hr/job-descriptions</code></p>

      {selected && (
        <div className="jdc-ov" role="dialog" aria-modal="true" aria-label="Job description" onClick={() => setSelected(null)}>
          <aside className="jdc-drawer" onClick={event => event.stopPropagation()}>
            <header>
              <div>
                <small>{selected.code} · {selected.unit}{selected.section && selected.section !== 'لا ينطبق' ? ` · ${selected.section}` : ''}</small>
                <h2>{selected.title}</h2>
                <p>Reports to {selected.reportsTo || '—'}{selected.subordinates && selected.subordinates !== 'لا ينطبق' ? ` · supervises ${selected.subordinates}` : ''}</p>
              </div>
              <button type="button" className="jdc-x" onClick={() => setSelected(null)} aria-label="Close">✕</button>
            </header>
            <div className="jdc-body">
              <div className="jdc-sec">Summary</div>
              <p className="jdc-p">{selected.summary || 'No summary recorded.'}</p>

              <div className="jdc-sec">Responsibilities ({selected.responsibilities.length})</div>
              {selected.responsibilities.length
                ? <ol className="jdc-list">{selected.responsibilities.map((item, index) => <li key={index}>{item}</li>)}</ol>
                : <p className="jdc-p">None recorded.</p>}

              <div className="jdc-sec">Authorities</div>
              <dl className="jdc-dl">
                <dt>Final approval (A)</dt><dd>{selected.authorities.finalApproval || '—'}</dd>
                <dt>Preparation (R)</dt><dd>{selected.authorities.preparation || '—'}</dd>
                <dt>Limits</dt><dd>{selected.authorities.limits || '—'}</dd>
                <dt>Financial limit</dt><dd>{selected.authorities.financialLimit || '—'}</dd>
                <dt>Reference</dt><dd>{selected.authorities.reference || '—'}</dd>
              </dl>

              <div className="jdc-sec">Qualifications and experience</div>
              <dl className="jdc-dl">
                <dt>Degree</dt><dd>{selected.qualifications.degree || '—'}</dd>
                <dt>Preferred</dt><dd>{selected.qualifications.preferred || '—'}</dd>
                <dt>Certificates</dt><dd>{selected.qualifications.certificates || '—'}</dd>
                {Object.entries(selected.experience).filter(([, value]) => value).map(([key, value]) => (
                  <div key={key} style={{ display: 'contents' }}><dt>{key}</dt><dd>{value}</dd></div>
                ))}
              </dl>

              <div className="jdc-sec">Competencies</div>
              {[
                ['Behavioural', selected.competencies.behavioral],
                ['Technical', selected.competencies.technical],
                ['Leadership', selected.competencies.leadership],
              ].map(([label, list]) => (list as JobDocument['competencies']['behavioral']).length > 0 && (
                <div key={String(label)} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 12, color: '#6b6464', marginBottom: 4 }}>{String(label)}</div>
                  {(list as JobDocument['competencies']['behavioral']).map(item => (
                    <div className="jdc-comp" key={item.competency}>
                      <b>{item.competency}</b><em>{item.level}</em>
                      <small>{item.definition}</small>
                    </div>
                  ))}
                </div>
              ))}

              <div className="jdc-sec">Official KPIs ({selected.kpis.length})</div>
              {selected.kpis.length
                ? <ol className="jdc-list">{selected.kpis.map((kpi, index) => <li key={index}>{kpi}</li>)}</ol>
                : <p className="jdc-p">None recorded.</p>}

              <div className="jdc-sec">Work conditions</div>
              <dl className="jdc-dl">
                {Object.entries(selected.workConditions).filter(([, value]) => value).map(([key, value]) => (
                  <div key={key} style={{ display: 'contents' }}><dt>{key}</dt><dd>{value}</dd></div>
                ))}
              </dl>

              <div className="jdc-sec">Relationships</div>
              <dl className="jdc-dl">
                <dt>Internal</dt><dd>{selected.relationships.internal.join(' · ') || '—'}</dd>
                <dt>External</dt><dd>{selected.relationships.external.join(' · ') || '—'}</dd>
              </dl>
            </div>
            <footer>
              <button type="button" className="jdc-btn" onClick={() => printCard(selected)}><Printer size={14} />Print card</button>
              <span style={{ flex: 1 }} />
              <button type="button" className="jdc-btn" onClick={() => setSelected(null)}>Close</button>
            </footer>
          </aside>
        </div>
      )}
    </div>
  );
}

function OrgBranch({ node, onOpen }: { node: OrgNode; onOpen: (doc: JobDocument) => void }) {
  return (
    <li>
      <button type="button" className="jdc-node" onClick={() => onOpen(node.doc)}>
        <span className="jdc-dot" aria-hidden="true" />
        <b>{node.doc.title}</b>
        <small>{node.doc.unit}</small>
      </button>
      {node.children.length > 0 && (
        <ul>
          {node.children.map(child => <OrgBranch key={child.doc.code} node={child} onOpen={onOpen} />)}
        </ul>
      )}
    </li>
  );
}
