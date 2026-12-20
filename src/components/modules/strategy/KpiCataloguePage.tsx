'use client';

/* Strategy → KPI Catalogue.
   The official KPIs from the CFA-HR job descriptions, with the target the
   Strategy office sets, the readings departments submit with evidence, and
   the review that turns a reading into the KPI's value. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3, Check, CircleAlert, ClipboardCheck, Database, Download, FileText, Gauge, Inbox,
  RefreshCw, RotateCcw, Search, Upload,
} from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { readTableReport } from '@/components/ui/ViewExport';
import { downloadReportTable } from '@/lib/report-export';
import { RAG_LABELS, STRATEGY_PILLARS, pillarLabel } from '@/lib/strategy-kpi-rules';
import './kpi-catalogue.css';

type Row = Record<string, unknown>;
const str = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const fmtDate = (value: string) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

type Summary = { total: number; withTarget: number; onTarget: number; atRisk: number; offTarget: number; noReading: number; pending: number; units: number; avgAchievement: number };
type Modal = '' | 'target' | 'reading' | 'review';

const PAGE_SIZE = 15;

/** One catalogue serves every KPI page; each page opens on its own filter (audit A4, Dec 2026). */
export default function KpiCataloguePage({ initialTab = 'all', title = 'KPI Catalogue', subtitle = 'Strategy · the official indicators of every unit, with targets, readings and evidence' }: { initialTab?: string; title?: string; subtitle?: string } = {}) {
  const [items, setItems] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState('');
  const [unit, setUnit] = useState('All');
  const [pillar, setPillar] = useState('All');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Row | null>(null);
  const [readings, setReadings] = useState<Row[]>([]);
  const [modal, setModal] = useState<Modal>('');
  const [target, setTarget] = useState({ targetValue: '', direction: 'higher', frequency: 'Quarterly', owner: '', pillar: 'people', unit: '%' });
  const [reading, setReading] = useState({ period: new Date().toISOString().slice(0, 7), value: '', note: '', evidence: [] as { name: string; data: string }[] });
  const [reviewNote, setReviewNote] = useState('');
  const [reviewReadingId, setReviewReadingId] = useState('');
  const [saving, setSaving] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(current => (current === message ? '' : current)), 4000);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const data = await apiJson<{ items: Row[]; summary: Summary; canManage: boolean }>('/api/strategy/kpis');
      setItems(Array.isArray(data.items) ? data.items : []);
      setSummary(data.summary);
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the KPI catalogue.');
    } finally {
      setBusy(false);
    }
  }, []);

  const loadOne = useCallback(async (row: Row) => {
    try {
      const data = await apiJson<{ kpi: Row; readings: Row[] }>(`/api/strategy/kpis?id=${encodeURIComponent(str(row.id))}`);
      setSelected(data.kpi);
      setReadings(Array.isArray(data.readings) ? data.readings : []);
    } catch { setReadings([]); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [tab, query, unit, pillar]);

  const units = useMemo(() => [...new Set(items.map(item => str(item.unitName)).filter(Boolean))].sort(), [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter(item => {
      if (tab !== 'all') {
        if (tab === 'pending') { if (!num(item.pending)) return false; }
        else if (str(item.rag) !== tab) return false;
      }
      if (unit !== 'All' && str(item.unitName) !== unit) return false;
      if (pillar !== 'All' && str(item.pillar) !== pillar) return false;
      if (!needle) return true;
      return `${str(item.name)} ${str(item.owner)} ${str(item.unitName)} ${str(item.jdRef)}`.toLowerCase().includes(needle);
    });
  }, [items, tab, unit, pillar, query]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const openRow = (row: Row) => {
    setSelected(row);
    setReadings([]);
    void loadOne(row);
  };

  function openTarget(row: Row) {
    setTarget({
      targetValue: str(row.targetValue) || '',
      direction: str(row.direction) || 'higher',
      frequency: str(row.frequency) || 'Quarterly',
      owner: str(row.owner),
      pillar: str(row.pillar) || 'people',
      unit: str(row.unit) || '%',
    });
    setModal('target');
  }

  function openReading() {
    setReading({ period: new Date().toISOString().slice(0, 7), value: '', note: '', evidence: [] });
    setModal('reading');
  }

  async function post(body: Row, message: string) {
    setSaving(true);
    try {
      await apiJson('/api/strategy/kpis', { method: 'POST', body: JSON.stringify(body) });
      notify(message);
      setModal('');
      await load(true);
      if (selected) await loadOne(selected);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  async function seed() {
    setSaving(true);
    try {
      const data = await apiJson<{ result?: { inserted: number; skipped: number } }>('/api/strategy/kpis', { method: 'POST', body: JSON.stringify({ action: 'seed' }) });
      notify(`Imported ${data.result?.inserted ?? 0} KPIs from the job descriptions (${data.result?.skipped ?? 0} already there).`);
      await load(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setSaving(false);
    }
  }

  async function exportRows(format: 'xlsx' | 'pdf') {
    const report = readTableReport(tableRef.current, 'KPI catalogue');
    if (!report) { notify('There is no table to export yet.'); return; }
    try {
      await downloadReportTable(report, format, 'Strategy');
      notify(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  const tiles = summary ? [
    { key: 'all', label: 'KPIs in the catalogue', value: summary.total, foot: `${summary.withTarget} with a target` },
    { key: 'ok', label: 'On target', value: summary.onTarget, foot: 'Achievement 100% or more' },
    { key: 'at', label: 'At risk', value: summary.atRisk, foot: 'Between 75% and 99%' },
    { key: 'cr', label: 'Off target', value: summary.offTarget, foot: 'Below 75%' },
    { key: 'nu', label: 'No reading', value: summary.noReading, foot: 'Nothing measured yet' },
    { key: 'pending', label: 'Waiting review', value: summary.pending, foot: `${summary.units} units covered` },
  ] : [];

  return (
    <div className="kpic">
      <section className="kp-head">
        <div className="kp-title">
          <span className="kp-icon" aria-hidden="true"><Gauge size={26} /></span>
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
        </div>
        <div className="kp-actions">
          <button type="button" className="kp-btn" disabled={busy} onClick={() => { void load(); notify('Refreshed.'); }}><RefreshCw size={15} />Refresh</button>
          <button type="button" className="kp-btn kp-xs" onClick={() => void exportRows('xlsx')}><Download size={14} />Excel</button>
          <button type="button" className="kp-btn kp-xs" onClick={() => void exportRows('pdf')}><FileText size={14} />PDF</button>
          {canManage && <button type="button" className="kp-btn kp-primary" disabled={saving} onClick={() => void seed()}><Database size={15} />Import from job descriptions</button>}
        </div>
      </section>

      {error && <p className="kp-note" style={{ background: 'rgba(167,86,35,.1)', color: '#6b3512' }}><CircleAlert size={16} />{error}</p>}

      <section className="kp-tiles">
        {tiles.map(tile => (
          <button key={tile.key} type="button" className={`kp-tile${tab === tile.key ? ' on' : ''}`} onClick={() => setTab(current => current === tile.key ? 'all' : tile.key)}>
            <small>{tile.label}</small>
            <b>{tile.value}</b>
            <span>{tile.foot}</span>
          </button>
        ))}
      </section>

      <article className="kp-card">
        <header>
          <span className="kp-icon" style={{ width: 38, height: 38, borderRadius: 11 }} aria-hidden="true"><BarChart3 size={19} /></span>
          <div>
            <h2>Indicators</h2>
            <p>Click a row to open its readings</p>
          </div>
        </header>

        <div className="kp-tabs" role="tablist">
          {[
            ['all', 'All', summary?.total ?? 0],
            ['ok', 'On target', summary?.onTarget ?? 0],
            ['at', 'At risk', summary?.atRisk ?? 0],
            ['cr', 'Off target', summary?.offTarget ?? 0],
            ['nu', 'No reading', summary?.noReading ?? 0],
            ['pending', 'Waiting review', summary?.pending ?? 0],
          ].map(([key, label, count]) => (
            <button key={String(key)} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(String(key))}>
              {label}<b>{count}</b>
            </button>
          ))}
        </div>

        <div className="kp-toolbar">
          <label className="kp-search">
            <Search size={15} aria-hidden="true" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search…" aria-label="Search KPIs" />
          </label>
          <label className="kp-select">
            <select value={unit} onChange={event => setUnit(event.target.value)} aria-label="Unit">
              <option value="All">All units</option>
              {units.map(option => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label className="kp-select">
            <select value={pillar} onChange={event => setPillar(event.target.value)} aria-label="Pillar">
              <option value="All">All pillars</option>
              {STRATEGY_PILLARS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <span className="kp-sp" />
          <span className="kp-pill nu">{filtered.length} KPIs</span>
        </div>

        <div className="kp-table-wrap" ref={tableRef}>
          {visible.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th style={{ width: '32%' }}>KPI</th>
                  <th style={{ width: '17%' }}>Unit</th>
                  <th style={{ width: '16%' }}>Pillar</th>
                  <th style={{ width: '12%' }}>Owner</th>
                  <th style={{ width: '7%' }}>Target</th>
                  <th style={{ width: '7%' }}>Latest</th>
                  <th style={{ width: '9%' }}>Achieved</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(row => (
                  <tr key={str(row.id)} onClick={() => openRow(row)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') openRow(row); }}>
                    <td>
                      <div className="kp-name">{str(row.name)}</div>
                      <div className="kp-sub">{str(row.jdRef) || str(row.code)}{num(row.pending) ? ` · ${num(row.pending)} reading waiting` : ''}</div>
                    </td>
                    <td>{str(row.unitName) || '—'}</td>
                    <td>{pillarLabel(str(row.pillar))}</td>
                    <td>{str(row.owner) || '—'}</td>
                    <td>{num(row.targetValue) ? num(row.targetValue).toLocaleString('en-GB') : '—'}</td>
                    <td>{str(row.lastReading) ? `${num(row.currentValue).toLocaleString('en-GB')}` : '—'}</td>
                    <td>
                      {str(row.rag) === 'nu' ? <span className="kp-pill nu">No reading</span> : (
                        <>
                          <span className="kp-bar"><i className={str(row.rag) === 'ok' ? '' : str(row.rag)} style={{ width: `${Math.min(100, num(row.achievementPct))}%` }} /></span>
                          <span className={`kp-pill ${str(row.rag)}`}>{num(row.achievementPct)}%</span>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="kp-empty">
              <Search size={22} aria-hidden="true" />
              <b>{items.length ? 'No records match' : 'The catalogue is empty'}</b>
              <span>{items.length ? 'Change the search or the filters.' : canManage ? 'Import the official KPIs from the job descriptions to begin.' : 'The Strategy office has not imported the official KPIs yet.'}</span>
            </div>
          )}
        </div>

        {visible.length > 0 && (
          <div className="kp-pager">
            <span>Showing {safePage * PAGE_SIZE + 1}–{safePage * PAGE_SIZE + visible.length} of {filtered.length}</span>
            <div>
              <button type="button" className="kp-btn kp-xs" aria-label="Previous page" disabled={safePage <= 0} onClick={() => setPage(safePage - 1)}>‹</button>
              <b>{safePage + 1}</b>
              <button type="button" className="kp-btn kp-xs" aria-label="Next page" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>›</button>
            </div>
          </div>
        )}

        <p className="kp-foot">KPI catalogue · FAC 360 Enterprise ERP · ERP page <code>/strategy/kpis-catalogue</code></p>
      </article>

      {selected && (
        <div className="kp-ov" role="dialog" aria-modal="true" aria-label="KPI record" onClick={() => setSelected(null)}>
          <aside className="kp-drawer" onClick={event => event.stopPropagation()}>
            <header>
              <div>
                <small>{str(selected.jdRef) || str(selected.code)}</small>
                <h2>{str(selected.name)}</h2>
                <span className={`kp-pill ${str(selected.rag)}`}>{RAG_LABELS[(str(selected.rag) || 'nu') as keyof typeof RAG_LABELS] || 'No reading'}</span>
              </div>
              <button type="button" className="kp-x" onClick={() => setSelected(null)} aria-label="Close">✕</button>
            </header>

            <div className="kp-body">
              <dl className="kp-dl">
                <dt>Unit</dt><dd>{str(selected.unitName) || '—'}</dd>
                <dt>Pillar</dt><dd>{pillarLabel(str(selected.pillar))}</dd>
                <dt>Owner</dt><dd>{str(selected.owner) || '—'}</dd>
                <dt>Target</dt><dd>{num(selected.targetValue) ? `${num(selected.targetValue).toLocaleString('en-GB')} ${str(selected.direction) === 'lower' ? '(lower is better)' : ''}` : 'Not set'}</dd>
                <dt>Latest approved</dt><dd>{str(selected.lastReading) ? `${num(selected.currentValue).toLocaleString('en-GB')} · ${str(selected.lastReading)}` : 'No reading'}</dd>
                <dt>Achieved</dt><dd>{str(selected.rag) === 'nu' ? '—' : `${num(selected.achievementPct)}%`}</dd>
                <dt>Frequency</dt><dd>{str(selected.frequency) || 'Quarterly'}</dd>
                <dt>Official source</dt><dd>{str(selected.jdRef) || '—'}</dd>
              </dl>

              <div className="kp-sec">Readings</div>
              {readings.length === 0 && <p className="kp-note">No readings yet. Enter the first one below.</p>}
              <ul className="kp-readings">
                {readings.map(entry => (
                  <li key={str(entry.id)}>
                    <span className="kp-r-main">
                      <b>{num(entry.value).toLocaleString('en-GB')} · {str(entry.period)}</b>
                      <small>
                        {str(entry.status) === 'approved' ? 'Approved' : str(entry.status) === 'returned' ? 'Returned' : 'Waiting review'}
                        {' · '}{str(entry.enteredBy)}{' · '}{fmtDate(str(entry.enteredAt))}
                        {str(entry.reviewNote) ? ` · ${str(entry.reviewNote)}` : ''}
                        {str(entry.note) ? ` · ${str(entry.note)}` : ''}
                      </small>
                    </span>
                    {str(entry.status) === 'submitted' && canManage && (
                      <>
                        <button type="button" className="kp-btn kp-xs" onClick={() => { setReviewReadingId(str(entry.id)); setReviewNote(''); setModal('review'); }}>Review</button>
                      </>
                    )}
                    {str(entry.status) === 'approved' && <span className="kp-pill ok">Approved</span>}
                    {str(entry.status) === 'returned' && <span className="kp-pill cr">Returned</span>}
                  </li>
                ))}
              </ul>
            </div>

            <footer>
              <button type="button" className="kp-btn" onClick={() => openTarget(selected)} disabled={!canManage}><ClipboardCheck size={15} />Set target</button>
              <button type="button" className="kp-btn kp-primary" onClick={() => openReading()} disabled={num(selected.targetValue) <= 0}><Upload size={15} />Add reading</button>
              <span className="kp-sp" />
              <button type="button" className="kp-btn" onClick={() => setSelected(null)}>Close</button>
            </footer>
          </aside>
        </div>
      )}

      {modal === 'target' && selected && (
        <div className="kp-ov" role="dialog" aria-modal="true" aria-label="KPI target" onClick={() => setModal('')}>
          <aside className="kp-drawer" style={{ width: 'min(520px, 100%)' }} onClick={event => event.stopPropagation()}>
            <header><div><small>{str(selected.name)}</small><h2>Target and ownership</h2></div><button type="button" className="kp-x" onClick={() => setModal('')} aria-label="Close">✕</button></header>
            <div className="kp-body">
              <div className="kp-form">
                <div className="kp-ff"><label htmlFor="t-value">Target value</label><input id="t-value" inputMode="decimal" value={target.targetValue} onChange={event => setTarget({ ...target, targetValue: event.target.value })} /></div>
                <div className="kp-ff"><label htmlFor="t-unit">Unit of measure</label><input id="t-unit" value={target.unit} onChange={event => setTarget({ ...target, unit: event.target.value })} /></div>
                <div className="kp-ff"><label htmlFor="t-dir">Direction</label>
                  <select id="t-dir" value={target.direction} onChange={event => setTarget({ ...target, direction: event.target.value })}>
                    <option value="higher">Higher is better</option>
                    <option value="lower">Lower is better</option>
                  </select>
                </div>
                <div className="kp-ff"><label htmlFor="t-freq">Frequency</label>
                  <select id="t-freq" value={target.frequency} onChange={event => setTarget({ ...target, frequency: event.target.value })}>
                    {['Monthly', 'Quarterly', 'Annual'].map(option => <option key={option}>{option}</option>)}
                  </select>
                </div>
                <div className="kp-ff"><label htmlFor="t-owner">Owner</label><input id="t-owner" value={target.owner} onChange={event => setTarget({ ...target, owner: event.target.value })} /></div>
                <div className="kp-ff"><label htmlFor="t-pillar">Pillar</label>
                  <select id="t-pillar" value={target.pillar} onChange={event => setTarget({ ...target, pillar: event.target.value })}>
                    {STRATEGY_PILLARS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                </div>
              </div>
              <p className="kp-note">Only the Strategy office sets targets. Departments enter readings against them.</p>
            </div>
            <footer>
              <button type="button" className="kp-btn" onClick={() => setModal('')}>Cancel</button>
              <span className="kp-sp" />
              <button
                type="button" className="kp-btn kp-primary" disabled={saving}
                onClick={() => void post({ action: 'target', id: str(selected.id), targetValue: Number(target.targetValue), direction: target.direction, frequency: target.frequency, owner: target.owner, pillar: target.pillar, unit: target.unit }, 'Target saved.')}
              >Save target</button>
            </footer>
          </aside>
        </div>
      )}

      {modal === 'reading' && selected && (
        <div className="kp-ov" role="dialog" aria-modal="true" aria-label="Add reading" onClick={() => setModal('')}>
          <aside className="kp-drawer" style={{ width: 'min(520px, 100%)' }} onClick={event => event.stopPropagation()}>
            <header><div><small>{str(selected.name)}</small><h2>Add a reading</h2></div><button type="button" className="kp-x" onClick={() => setModal('')} aria-label="Close">✕</button></header>
            <div className="kp-body">
              <div className="kp-form">
                <div className="kp-ff"><label htmlFor="r-period">Period</label><input id="r-period" type="month" value={reading.period} onChange={event => setReading({ ...reading, period: event.target.value })} /></div>
                <div className="kp-ff"><label htmlFor="r-value">Value</label><input id="r-value" inputMode="decimal" value={reading.value} onChange={event => setReading({ ...reading, value: event.target.value })} /></div>
                <div className="kp-ff wide"><label htmlFor="r-note">Note</label><textarea id="r-note" value={reading.note} onChange={event => setReading({ ...reading, note: event.target.value })} /></div>
                <div className="kp-ff wide">
                  <label>Evidence</label>
                  <label className="kp-note" style={{ cursor: 'pointer', marginTop: 0 }}>
                    <Upload size={16} /> Attach a file (PDF, JPG, PNG up to 1.5 MB)
                    <input type="file" hidden onChange={async event => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      if (file.size > 1_500_000) { notify('That file is larger than 1.5 MB.'); return; }
                      const data = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.readAsDataURL(file); });
                      setReading(current => ({ ...current, evidence: [...current.evidence, { name: file.name, data }] }));
                      event.target.value = '';
                    }} />
                  </label>
                  {reading.evidence.map(file => <small key={file.name}>{file.name}</small>)}
                </div>
              </div>
              <p className="kp-note">Your reading goes to the Strategy office for review before it changes the KPI value.</p>
            </div>
            <footer>
              <button type="button" className="kp-btn" onClick={() => setModal('')}>Cancel</button>
              <span className="kp-sp" />
              <button
                type="button" className="kp-btn kp-primary" disabled={saving || !reading.value}
                onClick={() => void post({ action: 'reading', id: str(selected.id), period: reading.period, value: Number(reading.value), note: reading.note, evidence: reading.evidence }, 'Reading submitted for review.')}
              >Submit reading</button>
            </footer>
          </aside>
        </div>
      )}

      {modal === 'review' && (
        <div className="kp-ov" role="dialog" aria-modal="true" aria-label="Review reading" onClick={() => setModal('')}>
          <aside className="kp-drawer" style={{ width: 'min(460px, 100%)' }} onClick={event => event.stopPropagation()}>
            <header><div><h2>Review the reading</h2></div><button type="button" className="kp-x" onClick={() => setModal('')} aria-label="Close">✕</button></header>
            <div className="kp-body">
              <div className="kp-ff wide"><label htmlFor="rv-note">Note (required when you return it)</label><textarea id="rv-note" value={reviewNote} onChange={event => setReviewNote(event.target.value)} /></div>
            </div>
            <footer>
              <button type="button" className="kp-btn" disabled={saving} onClick={() => void post({ action: 'review', readingId: reviewReadingId, decision: 'return', note: reviewNote }, 'Reading returned.')}><RotateCcw size={15} />Return</button>
              <span className="kp-sp" />
              <button type="button" className="kp-btn kp-primary" disabled={saving} onClick={() => void post({ action: 'review', readingId: reviewReadingId, decision: 'approve', note: reviewNote }, 'Reading approved.')}><Check size={15} />Approve</button>
            </footer>
          </aside>
        </div>
      )}

      {toast && <div className="kp-toast" role="status"><Inbox size={15} />{toast}</div>}
    </div>
  );
}
