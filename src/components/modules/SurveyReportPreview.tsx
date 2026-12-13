'use client';

import { useMemo, type ReactNode, type CSSProperties } from 'react';
import type { ReportData, DistPoint, TimePoint } from '@/lib/survey-report';
import { REPORT_BRAND, fmtDateTime } from '@/lib/survey-report';

const B = REPORT_BRAND;

// ── Page CSS (kept inline so offscreen/print capture always sees it) ────────
const REPORT_CSS = `
  .rp-root{--navy:${B.navy};--teal:${B.teal};--gold:${B.gold};--rust:${B.rust};--ink:${B.ink};--sub:${B.sub};--line:${B.line};
    width:794px;background:#fff;font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif;color:var(--ink);}
  .rp-page{position:relative;width:794px;min-height:1123px;box-sizing:border-box;background:#fff;page-break-after:always;overflow:hidden}
  .rp-body{box-sizing:border-box;padding:30px 46px 74px}
  .rp-head{display:flex;align-items:center;gap:14px;padding-bottom:14px;border-bottom:2px solid var(--navy);margin-bottom:20px}
  .rp-brandmark{width:44px;height:44px;border-radius:11px;background:linear-gradient(150deg,var(--navy),#0B6B8C);display:flex;align-items:center;justify-content:center;color:#fff;font-size:22px;flex:none}
  .rp-br-l1{font-size:17px;font-weight:800;letter-spacing:1.4px;color:var(--navy);line-height:1.05}
  .rp-br-l2{font-size:10px;font-weight:600;color:var(--sub);letter-spacing:.5px;margin-top:3px}
  .rp-head-right{margin-left:auto;text-align:right;font-size:11px;color:var(--sub);font-weight:600;letter-spacing:.4px}
  .rp-foot{position:absolute;left:46px;right:46px;bottom:26px;display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:10px;font-size:9.5px;color:var(--sub)}
  .rp-foot b{color:var(--navy);letter-spacing:.8px}
  .rp-h1{font-size:20px;font-weight:800;color:var(--navy);margin:0 0 2px;letter-spacing:-.2px}
  .rp-h2{font-size:13px;font-weight:700;color:var(--ink);margin:18px 0 8px}
  .rp-sub{font-size:11px;color:var(--sub);font-weight:500}
  .rp-rule{width:56px;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--gold),#E7C267);margin:8px 0 14px}
  .rp-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
  .rp-kpi{border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:linear-gradient(180deg,#fff,#FAFBFD);position:relative;overflow:hidden}
  .rp-kpi::after{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--kc,var(--navy))}
  .rp-kpi .v{font-size:26px;font-weight:800;color:var(--kc,var(--navy));line-height:1.05}
  .rp-kpi .l{font-size:9.5px;font-weight:700;color:var(--sub);text-transform:uppercase;letter-spacing:.6px;margin-top:5px}
  .rp-kpi .s{font-size:9.5px;color:var(--sub);margin-top:3px}
  .rp-card{border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-top:12px;background:#fff}
  .rp-card-title{font-size:12px;font-weight:800;color:var(--navy);margin-bottom:10px;display:flex;align-items:center;gap:8px}
  .rp-bar-row{display:flex;align-items:center;gap:10px;margin:6px 0}
  .rp-bar-lab{width:132px;font-size:10px;font-weight:600;color:var(--ink);flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rp-bar-track{flex:1;height:16px;background:var(--soft,#F1F5F9);border-radius:8px;overflow:hidden}
  .rp-bar-fill{height:100%;border-radius:8px;background:linear-gradient(90deg,var(--navy),#2C8FAE)}
  .rp-bar-val{width:64px;text-align:right;font-size:10.5px;font-weight:700;color:var(--ink);flex:none}
  .rp-pct{color:var(--sub);font-weight:600}
  .rp-vbars{display:flex;align-items:flex-end;gap:6px;height:148px;margin-top:10px;border-bottom:1px solid var(--line)}
  .rp-vbar{flex:1;background:linear-gradient(180deg,#2C8FAE,var(--navy));border-radius:4px 4px 0 0;min-width:3px;position:relative}
  .rp-vbar span{position:absolute;bottom:-16px;left:50%;transform:translateX(-50%);font-size:8.5px;color:var(--sub);white-space:nowrap}
  .rp-vlab{font-size:8.5px;color:var(--sub);text-align:center;margin-top:20px}
  .rp-pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:9px;font-weight:800;letter-spacing:.3px}
  .rp-chip{display:inline-block;border:1px solid var(--line);background:#fff;border-radius:999px;padding:3px 10px;font-size:9.5px;font-weight:700;margin:0 6px 6px 0}
  .rp-q{border:1px solid var(--line);border-radius:12px;padding:13px 15px;margin:0 0 12px;page-break-inside:avoid}
  .rp-q-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:8px}
  .rp-q-num{width:24px;height:24px;border-radius:7px;background:var(--navy);color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px}
  .rp-q-txt{font-size:12px;font-weight:700;color:var(--ink);line-height:1.35;flex:1}
  .rp-q-meta{font-size:9.5px;color:var(--sub);margin-top:2px}
  .rp-comment{font-size:10px;color:var(--ink);background:var(--soft,#F6F8FA);border-left:3px solid var(--line);padding:6px 9px;border-radius:0 6px 6px 0;margin:5px 0}
  .rp-neg{font-size:10px;color:#7A1D15;background:#FDE8E6;border-left:3px solid #B4432E;padding:6px 9px;border-radius:0 6px 6px 0;margin:5px 0}
  .rp-pos{font-size:10px;color:#14532D;background:#EAF7EE;border-left:3px solid #2E6B4F;padding:6px 9px;border-radius:0 6px 6px 0;margin:5px 0}
  .rp-tbl{width:100%;border-collapse:collapse;font-size:9.5px}
  .rp-tbl th{background:var(--navy);color:#fff;font-weight:700;text-align:left;padding:6px 8px}
  .rp-tbl td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
  .rp-tbl tr:nth-child(even) td{background:var(--soft,#F8FAFC)}
  .rp-reco{border:1px solid var(--line);border-left:4px solid var(--rc,#B8860B);border-radius:10px;padding:10px 13px;margin:8px 0;background:#fff}
  .rp-reco .t{font-size:10.5px;font-weight:800;color:var(--ink)}
  .rp-reco .d{font-size:10.5px;color:#3A4756;margin-top:3px;line-height:1.5}
  .rp-sent-pos{color:#2E6B4F}.rp-sent-neu{color:#B45309}.rp-sent-neg{color:#B4432E}
  .rp-cover{width:794px;height:1123px;position:relative;overflow:hidden;background:linear-gradient(158deg,#012F42 0%,${B.navy} 45%,#0B6E90 100%);color:#fff}
  .rp-cover-dec{position:absolute;border-radius:50%;background:rgba(255,255,255,.055)}
  .rp-cover-sun{position:absolute;border-radius:50%;background:radial-gradient(circle at 35% 30%,#F3D684,#C99A2E);box-shadow:0 0 90px rgba(230,190,80,.55)}
  .rp-cover-mtn{position:absolute;bottom:-2px;width:0;height:0}
  .rp-cover-inner{position:relative;z-index:2;height:100%;box-sizing:border-box;padding:64px 74px;display:flex;flex-direction:column}
  .rp-cover-logo{width:86px;height:86px;border-radius:22px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);display:flex;align-items:center;justify-content:center;font-size:46px;backdrop-filter:blur(2px)}
  .rp-cover-org{font-size:30px;font-weight:900;letter-spacing:4px;margin-top:26px}
  .rp-cover-orgar{font-size:14px;font-weight:500;letter-spacing:1px;color:rgba(255,255,255,.72);margin-top:6px;direction:rtl}
  .rp-cover-rule{width:96px;height:5px;border-radius:3px;background:linear-gradient(90deg,#F3D684,#C99A2E);margin:22px 0}
  .rp-cover-title{font-size:13px;letter-spacing:6px;font-weight:700;color:#F3D684;text-transform:uppercase}
  .rp-cover-survey{font-size:22px;font-weight:800;line-height:1.35;margin-top:12px;max-width:560px}
  .rp-cover-meta{margin-top:34px;border-top:1px solid rgba(255,255,255,.25);padding-top:20px;display:grid;grid-template-columns:auto auto;gap:14px 44px;justify-content:start;font-size:12px}
  .rp-cover-meta b{color:#F3D684;font-size:10px;letter-spacing:2px;text-transform:uppercase;display:block;margin-bottom:4px}
  .rp-cover-bottom{margin-top:auto;display:flex;align-items:center;justify-content:space-between;padding-top:26px;border-top:1px solid rgba(255,255,255,.2)}
  .rp-conf{border:1.5px solid #E0A800;background:rgba(224,168,0,.14);color:#FFE08A;border-radius:999px;padding:6px 16px;font-size:11px;font-weight:800;letter-spacing:1px}
  .rp-gauge{height:12px;border-radius:6px;overflow:hidden;display:flex;margin-top:8px}
  .rp-gauge div{height:100%}
`;

export function ReportStyle(_: {}) {
  return <style dangerouslySetInnerHTML={{ __html: REPORT_CSS }} />;
}

// ── Small primitives ────────────────────────────────────────────────────────
function PctBar({ data, maxLabelW = 132 }: { data: DistPoint[]; maxLabelW?: number }) {
  if (!data.length) return <div style={{ fontSize: 12, color: 'var(--sub)', padding: 6 }}>No distribution data.</div>;
  return (
    <div>
      {data.slice(0, 10).map((d, i) => (
        <div className="rp-bar-row" key={i}>
          <span className="rp-bar-lab" style={{ width: maxLabelW }}>{d.label}</span>
          <span className="rp-bar-track"><span className="rp-bar-fill" style={{ width: Math.max(1.5, d.pct) + '%' }} /></span>
          <span className="rp-bar-val">{d.count} <span className="rp-pct">({d.pct}%)</span></span>
        </div>
      ))}
    </div>
  );
}

function VBars({ data, color = 'linear-gradient(180deg,#2C8FAE,#005172)' }: { data: TimePoint[]; color?: string }) {
  const max = Math.max(1, ...data.map(p => p.count));
  const step = Math.max(1, Math.ceil(data.length / 12));
  return (
    <div>
      <div className="rp-vbars">
        {data.map((p, i) => (
          <div key={i} className="rp-vbar" style={{ height: Math.max(3, Math.round((p.count / max) * 134)), background: color, display: i % 2 === 0 ? undefined : undefined }}>
            <span>{i % step === 0 || i === data.length - 1 ? p.label : ''}</span>
          </div>
        ))}
      </div>
      <div className="rp-vlab">Responses over time</div>
    </div>
  );
}

function Kpi({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="rp-kpi" style={{ '--kc': color } as CSSProperties}>
      <div className="v">{value}</div>
      <div className="l">{label}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  );
}

function Head(_: {}) {
  return (
    <div className="rp-head">
      <div className="rp-brandmark">🏔️</div>
      <div>
        <div className="rp-br-l1">FUJAIRAH ADVENTURE</div>
        <div className="rp-br-l2">{BORG()}</div>
      </div>
      <div className="rp-head-right">{B.tagline}<br />Customer Experience &amp; Intelligence Division</div>
    </div>
  );
}

function BORG() {
  return B.org === 'Fujairah Adventure' ? 'Centre for Adventure & Tourism' : B.org;
}

// ── Page builders ────────────────────────────────────────────────────────────
function CoverPage({ d }: { d: ReportData }) {
  return (
    <div className="rp-page" data-page="cover">
      <div className="rp-cover">
        <div className="rp-cover-dec" style={{ width: 460, height: 460, right: -140, top: -120 }} />
        <div className="rp-cover-dec" style={{ width: 300, height: 300, left: -110, bottom: 80, opacity: .8 }} />
        <div className="rp-cover-sun" style={{ width: 130, height: 130, right: 90, top: 120, opacity: .9 }} />
        <div className="rp-cover-mtn" style={{ left: -40, bottom: -80, borderLeft: '230px solid transparent', borderRight: '300px solid transparent', borderBottom: '240px solid rgb(9,52,72)', opacity: .95 }} />
        <div className="rp-cover-mtn" style={{ left: 260, bottom: -120, borderLeft: '230px solid transparent', borderRight: '300px solid transparent', borderBottom: '300px solid rgb(6,40,58)', opacity: .9 }} />
        <div className="rp-cover-mtn" style={{ left: 540, bottom: -60, borderLeft: '190px solid transparent', borderRight: '240px solid transparent', borderBottom: '210px solid rgb(10,58,80)' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 26, background: 'linear-gradient(90deg,#0F6E92,#0A5474,#0F6E92)', opacity: .9, zIndex: 1 }} />
        <div className="rp-cover-inner">
          <div className="rp-cover-logo">🏔️</div>
          <div className="rp-cover-org">FUJAIRAH ADVENTURE</div>
          <div className="rp-cover-orgar">مغامرات الفجيرة</div>
          <div className="rp-cover-rule" />
          <div className="rp-cover-title">Survey Analytics &amp; Intelligence Report</div>
          <div className="rp-cover-survey">{d.surveyName}</div>
          <div className="rp-cover-meta">
            <div><b>Reporting Period</b><span style={{ fontSize: 13, fontWeight: 600 }}>{d.periodLabel}</span></div>
            <div><b>Generated</b><span style={{ fontSize: 13, fontWeight: 600 }}>{fmtDateTime(d.generatedAt)}</span></div>
            <div><b>Responses Analysed</b><span style={{ fontSize: 13, fontWeight: 600 }}>{d.kpis.totalResponses.toLocaleString('en-US')}</span></div>
            <div><b>Filter Scope</b><span style={{ fontSize: 12, fontWeight: 600, opacity: .92 }}>{d.filtersLabel.length > 70 ? d.filtersLabel.slice(0, 70) + '…' : d.filtersLabel}</span></div>
          </div>
          <div className="rp-cover-bottom">
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,.75)' }}>Prepared by {B.system} · Fujairah Adventure</div>
            {d.confidential && <div className="rp-conf">🔒 CONFIDENTIAL / INTERNAL USE</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function ExecPage({ d }: { d: ReportData }) {
  const k = d.kpis;
  return (
    <div className="rp-page" data-page="exec">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">Executive Summary</div>
        <div className="rp-sub">{d.surveyName} · {d.periodLabel}</div>
        <div className="rp-rule" />
        <div className="rp-kpis">
          <Kpi label="Total Responses" value={k.totalResponses.toLocaleString('en-US')} sub={k.responseStatusLabel} color="#7C3AED" />
          <Kpi label="Completion Rate" value={k.completionRate + '%'} sub="Completed vs total" color="#2E6B4F" />
          <Kpi label="CSAT" value={k.csat ? k.csat + '%' : '—'} sub={k.avgRatingLabel !== '—' ? `Avg rating ${k.avgRatingLabel}` : 'No rating data'} color="#C46A35" />
          <Kpi label="Average Rating" value={k.avgRatingLabel} sub="Normalised to 5 stars" color="#005172" />
          <Kpi label="Net Promoter Score" value={k.npsLabel === '—' ? '—' : String(k.nps)} sub={k.npsLabel === '—' ? 'No NPS question' : k.npsLabel} color={k.nps >= 50 ? '#2E6B4F' : k.nps >= 0 ? '#B45309' : '#B4432E'} />
          <Kpi label="Avg Completion Time" value={k.avgCompletionMin} sub="Per submitted response" color="#0891B2" />
        </div>
        <div className="rp-card">
          <div className="rp-card-title">Overall Survey Performance</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18 }}>
            <div style={{ fontSize: 46, fontWeight: 900, color: B.navy, lineHeight: 1 }}>{d.overallPerformance.score || '—'}<span style={{ fontSize: 18, opacity: .6 }}>{d.overallPerformance.score ? '%' : ''}</span></div>
            <div style={{ paddingBottom: 4 }}>
              <span className="rp-pill" style={{ background: gradeBg(d.overallPerformance.grade) + '1A', color: gradeFg(d.overallPerformance.grade), border: '1px solid ' + gradeBg(d.overallPerformance.grade) }}>{d.overallPerformance.grade}</span>
            </div>
          </div>
          <div className="rp-gauge">
            <div style={{ width: '50%', background: '#E0603F' }} />
            <div style={{ width: '20%', background: '#E0A800' }} />
            <div style={{ width: '30%', background: '#2E6B4F' }} />
            <div style={{ position: 'absolute', left: 46, top: 0 }} />
          </div>
          <div style={{ position: 'relative', height: 14, marginTop: 6 }}>
            <div style={{ position: 'absolute', left: Math.min(96, Math.max(0, d.overallPerformance.score)) + '%', top: -2, width: 2, height: 18, background: '#111' , marginLeft: -1 }} />
          </div>
          <div style={{ fontSize: 12, color: '#3A4756', marginTop: 8, lineHeight: 1.6 }}>{d.overallPerformance.statement}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">🔑 Key Findings</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#374151', lineHeight: 1.55 }}>
              {d.keyFindings.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
            <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {d.trends.map((t, i) => (
                <span key={i} className="rp-chip" style={{ borderColor: '#DBE2EA' }}>{t.label}: {t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '►'} {t.dir === 'up' ? 'Improving' : t.dir === 'down' ? 'Declining' : 'Stable'}</span>
              ))}
            </div>
          </div>
          <div className="rp-card">
            <div className="rp-card-title">🤖 AI-Generated Summary</div>
            <div style={{ fontSize: 12, color: '#3A4756', lineHeight: 1.6 }}>{d.aiSummary}</div>
          </div>
        </div>
        <Foot />
      </div>
    </div>
  );
}

function ResponsePage({ d }: { d: ReportData }) {
  return (
    <div className="rp-page" data-page="responses">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">Response Analytics</div>
        <div className="rp-sub">{d.surveyName} · {d.periodLabel}</div>
        <div className="rp-rule" />
        <div className="rp-kpis" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
          <Kpi label="Total Responses" value={d.kpis.totalResponses.toLocaleString('en-US')} sub="After current filters" color="#005172" />
          <Kpi label="Growth vs First Half" value={d.growth.value} sub={d.growth.period} color={d.growth.dir === 'up' ? '#2E6B4F' : d.growth.dir === 'down' ? '#B4432E' : '#4D5F64'} />
          <Kpi label="Responses Today's Trend" value={d.trends[0]?.dir === 'up' ? '▲' : d.trends[0]?.dir === 'down' ? '▼' : '►'} sub="Response volume" color="#0891B2" />
        </div>
        <div className="rp-card">
          <div className="rp-card-title">📈 Responses Over Time</div>
          {d.timeSeries.length ? <VBars data={d.timeSeries} /> : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No time-series data in selected window.</div>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">🏁 Completion Analysis</div>
            {d.completionAnalysis.map((c, i) => (
              <div className="rp-bar-row" key={i}>
                <span className="rp-bar-lab" style={{ width: 96 }}>{c.label}</span>
                <span className="rp-bar-track"><span className="rp-bar-fill" style={{ width: Math.max(1.5, c.pct) + '%', background: c.color }} /></span>
                <span className="rp-bar-val" style={{ width: 56 }}>{c.count} <span className="rp-pct">({c.pct}%)</span></span>
              </div>
            ))}
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--fac-text-mute)' }}>Completion rate across all responses: <b style={{ color: B.navy }}>{d.kpis.completionRate}%</b></div>
          </div>
          <div className="rp-card">
            <div className="rp-card-title">📡 Channel Breakdown</div>
            {d.channelBreakdown.length ? <PctBar data={d.channelBreakdown} maxLabelW={110} /> : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No channel data.</div>}
          </div>
        </div>
        <Foot />
      </div>
    </div>
  );
}

function QuestionsPage({ d, start }: { d: ReportData; start: number }) {
  const chunk = d.questions.slice(start, start + 6);
  return (
    <div className="rp-page" data-page="questions">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">Question-by-Question Analysis</div>
        <div className="rp-sub">{d.surveyName} · {start + 1}–{start + chunk.length} of {d.questions.length}</div>
        <div className="rp-rule" />
        {chunk.map((q, i) => (
          <div className="rp-q" key={q.questionId}>
            <div className="rp-q-head">
              <div className="rp-q-num">{start + i + 1}</div>
              <div style={{ flex: 1 }}>
                <div className="rp-q-txt">{q.questionText}</div>
                <div className="rp-q-meta">
                  {q.totalResponses} response{q.totalResponses === 1 ? '' : 's'}
                  {q.average > 0 && <> · Avg <b style={{ color: B.navy }}>{q.averageLabel}</b></>}
                  {q.topAnswer !== '—' && <> · Most selected: <b>“{q.topAnswer}”</b> ({q.topPct}%)</>}
                  {' '}<span className="rp-pill" style={{ background: q.sentiment === 'High' ? '#2E6B4F1A' : q.sentiment === 'Low' ? '#B4432E1A' : q.sentiment === 'Medium' ? '#B453091A' : '#F1F5F9', color: q.sentiment === 'High' ? '#2E6B4F' : q.sentiment === 'Low' ? '#B4432E' : q.sentiment === 'Medium' ? '#B45309' : '#4D5F64' }}>{q.sentiment}</span>
                </div>
              </div>
            </div>
            {q.type === 'short_text' || q.type === 'long_text' || q.type === 'email' || q.type === 'phone' || q.type === 'date' || q.type === 'time' || q.type === 'file_upload' || q.type === 'number' ? (
              q.comments.length ? <div>{q.comments.slice(0, 4).map((c, ci) => <div className="rp-comment" key={ci}>“{c}”</div>)}</div> : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Open text / file responses recorded ({q.totalResponses}).</div>
            ) : (
              <PctBar data={q.distribution} />
            )}
          </div>
        ))}
        <Foot />
      </div>
    </div>
  );
}

function SatisfactionPage({ d }: { d: ReportData }) {
  const s = d.satisfaction;
  return (
    <div className="rp-page" data-page="satisfaction">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">Customer Satisfaction Analysis</div>
        <div className="rp-sub">{d.surveyName} · {d.periodLabel}</div>
        <div className="rp-rule" />
        <div className="rp-kpis" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
          <Kpi label="Overall Satisfaction" value={s.overall ? s.overall + '%' : '—'} sub="All scaled questions" color="#005172" />
          <Kpi label="High-Performing Areas" value={String(s.high.length)} sub="Score ≥ 60%" color="#2E6B4F" />
          <Kpi label="Attention Areas" value={String(s.low.length)} sub="Score < 60%" color={s.low.length ? '#B4432E' : '#2E6B4F'} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">⭐ Rating Distribution</div>
            {s.distribution.length ? <PctBar data={s.distribution} maxLabelW={70} /> : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No rating responses.</div>}
          </div>
          <div className="rp-card">
            <div className="rp-card-title">📉 Satisfaction Trend</div>
            {s.trend.length ? <VBars data={s.trend} /> : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No trend data.</div>}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">✅ High Satisfaction Areas</div>
            {s.high.length ? s.high.map((h, i) => (
              <div className="rp-bar-row" key={i}>
                <span className="rp-bar-lab" style={{ width: 150 }}>{h.label}</span>
                <span className="rp-bar-track"><span className="rp-bar-fill" style={{ width: h.score + '%', background: '#2E6B4F' }} /></span>
                <span className="rp-bar-val" style={{ width: 48 }}>{h.score}%</span>
              </div>
            )) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No high performers identified.</div>}
          </div>
          <div className="rp-card">
            <div className="rp-card-title">⚠️ Low Satisfaction Areas</div>
            {s.low.length ? s.low.map((l, i) => (
              <div className="rp-bar-row" key={i}>
                <span className="rp-bar-lab" style={{ width: 150 }}>{l.label}</span>
                <span className="rp-bar-track"><span className="rp-bar-fill" style={{ width: l.score + '%', background: '#E0603F' }} /></span>
                <span className="rp-bar-val" style={{ width: 48 }}>{l.score}%</span>
              </div>
            )) : <div style={{ fontSize: 12, color: '#2E6B4F', fontWeight: 700 }}>No low-performing areas detected — all scored areas are ≥ 60%.</div>}
          </div>
        </div>
        <Foot />
      </div>
    </div>
  );
}

function FeedbackPage({ d }: { d: ReportData }) {
  const f = d.feedback;
  const col = (title: string, fg: string, bg: string, group: { count: number; items: string[] }, icon: string) => (
    <div className="rp-card" style={{ borderColor: fg + '55' }}>
      <div className="rp-card-title" style={{ color: fg }}>{icon} {title} <span className="rp-pill" style={{ background: fg + '1A', color: fg, marginLeft: 'auto' }}>{group.count}</span></div>
      {group.items.length ? group.items.map((c, i) => (
        <div className={title === 'Negative' ? 'rp-neg' : title === 'Positive' ? 'rp-pos' : 'rp-comment'} key={i}>“{c}”</div>
      )) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No {title.toLowerCase()} comments.</div>}
    </div>
  );
  return (
    <div className="rp-page" data-page="feedback">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">Feedback &amp; Comments Analysis</div>
        <div className="rp-sub">{d.surveyName} · Open-text responses analysed from {d.kpis.totalResponses} responses</div>
        <div className="rp-rule" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {col('Positive Feedback', '#2E6B4F', '#EAF7EE', f.positive, '👍')}
          {col('Negative Feedback', '#B4432E', '#FDE8E6', f.negative, '👎')}
        </div>
        {col('Neutral Feedback', '#B45309', '#FDF6E9', f.neutral, '😐')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">🏷️ Most Common Topics</div>
            {f.topics.length ? f.topics.map((t, i) => (
              <div className="rp-bar-row" key={i}>
                <span className="rp-bar-lab" style={{ width: 150 }}>{t.term}</span>
                <span className="rp-bar-track"><span className="rp-bar-fill" style={{ width: Math.max(2, (t.count / Math.max(1, f.topics[0].count)) * 100) + '%', background: '#7C3AED' }} /></span>
                <span className="rp-bar-val" style={{ width: 40 }}>{t.count}</span>
              </div>
            )) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No recurring topics.</div>}
          </div>
          <div className="rp-card">
            <div className="rp-card-title">🔑 Frequently Mentioned Keywords</div>
            <div style={{ paddingTop: 4 }}>
              {f.keywords.length ? f.keywords.map((k, i) => <span className="rp-chip" key={i}>{k.term} <b style={{ color: B.navy }}>× {k.count}</b></span>) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No keywords detected.</div>}
            </div>
            <div style={{ marginTop: 12 }}>
              <div className="rp-card-title">💡 Customer Suggestions</div>
              {f.suggestions.length ? f.suggestions.map((s2, i) => <div className="rp-comment" key={i}>“{s2}”</div>) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No explicit suggestions captured.</div>}
            </div>
          </div>
        </div>
        <Foot />
      </div>
    </div>
  );
}

function InsightsPage({ d }: { d: ReportData }) {
  const i = d.insights;
  return (
    <div className="rp-page" data-page="insights">
      <div className="rp-body">
        <Head />
        <div className="rp-h1">AI Insights &amp; Recommendations</div>
        <div className="rp-sub">Automatically derived from {d.kpis.totalResponses} actual submissions · {d.surveyName}</div>
        <div className="rp-rule" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title">🔎 Key Findings</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#374151', lineHeight: 1.6 }}>
              {i.findings.map((f2, ix) => <li key={ix}>{f2}</li>)}
            </ul>
          </div>
          <div className="rp-card" style={{ borderColor: '#E8B4AD' }}>
            <div className="rp-card-title" style={{ color: 'var(--fac-danger)' }}>🚨 Customer Issues</div>
            {i.issues.length ? i.issues.map((s2, ix) => <div className="rp-neg" key={ix}>“{s2}”</div>) : <div style={{ fontSize: 12, color: '#2E6B4F', fontWeight: 700 }}>No significant issues detected in the reporting window.</div>}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="rp-card">
            <div className="rp-card-title" style={{ color: '#2E6B4F' }}>📈 Positive Trends</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#374151', lineHeight: 1.6 }}>{i.positiveTrends.map((p, ix) => <li key={ix}>{p}</li>).length ? i.positiveTrends.map((p, ix) => <li key={ix}>{p}</li>) : <li style={{ color: 'var(--fac-text-mute)' }}>Pending sufficient data.</li>}</ul>
          </div>
          <div className="rp-card">
            <div className="rp-card-title" style={{ color: '#B45309' }}>📉 Negative / Watch Trends</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#374151', lineHeight: 1.6 }}>{i.negativeTrends.length ? i.negativeTrends.map((p, ix) => <li key={ix}>{p}</li>) : <li style={{ color: 'var(--fac-text-mute)' }}>No adverse trends observed.</li>}</ul>
          </div>
        </div>
        <div className="rp-card">
          <div className="rp-card-title">🎯 Recommended Actions</div>
          {i.recommendations.map((r, ix) => (
            <div className="rp-reco" key={ix} style={{ '--rc': r.grade === 'High' ? '#B4432E' : r.grade === 'Medium' ? '#B8860B' : '#2E6B4F' } as CSSProperties}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="rp-pill" style={{ background: (r.grade === 'High' ? '#B4432E' : r.grade === 'Medium' ? '#B8860B' : '#2E6B4F') + '1A', color: r.grade === 'High' ? '#B4432E' : r.grade === 'Medium' ? '#B8860B' : '#2E6B4F' }}>{r.grade} PRIORITY</span>
                <span className="t">Recommendation {ix + 1}</span>
              </div>
              <div className="d">{r.action}</div>
            </div>
          ))}
        </div>
        <Foot />
      </div>
    </div>
  );
}

function AppendixPage({ rows, pageNo, totalPages, surveyName }: { rows: ReportData['appendix']; pageNo: number; totalPages: number; surveyName: string }) {
  return (
    <div className="rp-page" data-page="appendix" style={{ minHeight: 1123 }}>
      <div className="rp-body" style={{ padding: '30px 40px 70px' }}>
        <Head />
        <div className="rp-h1">Appendix — Detailed Responses</div>
        <div className="rp-sub">{surveyName} · Page {pageNo} of {totalPages}</div>
        <div className="rp-rule" />
        <table className="rp-tbl">
          <thead>
            <tr>
              <th style={{ width: 40 }}>#</th>
              <th style={{ width: 92 }}>Date</th>
              <th style={{ width: 72 }}>Customer</th>
              <th>Responses</th>
              <th style={{ width: 52 }}>Score</th>
              <th style={{ width: 66 }}>Sentiment</th>
              <th style={{ width: 70 }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td style={{ color: B.navy, fontWeight: 700 }}>{r.no}</td>
                <td>{r.date}</td>
                <td style={{ fontWeight: 600 }}>{r.customer}</td>
                <td style={{ maxWidth: 300 }}>{r.answers || '—'}</td>
                <td style={{ fontWeight: 700, color: r.score >= 70 ? '#2E6B4F' : r.score >= 40 ? '#B45309' : '#B4432E' }}>{r.score}%</td>
                <td style={{ fontWeight: 700 }} className={r.sentiment === 'Positive' ? 'rp-sent-pos' : r.sentiment === 'Negative' ? 'rp-sent-neg' : 'rp-sent-neu'}>{r.sentiment}</td>
                <td style={{ fontWeight: 600 }}>{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Foot />
      </div>
    </div>
  );
}

function Foot(_: {}) {
  return (
    <div className="rp-foot">
      <b>FUJAIRAH ADVENTURE</b>
      <span style={{ opacity: .8 }}>| {B.system}</span>
      <span style={{ marginLeft: 'auto', opacity: .85 }}>Generated automatically from the Fujairah Adventure Survey Management Platform</span>
    </div>
  );
}

function gradeBg(g: string) {
  if (g === 'Excellent' || g === 'Very Good') return '#2E6B4F';
  if (g === 'Good' || g === 'Fair') return '#B8860B';
  return '#B4432E';
}
function gradeFg(g: string) {
  return gradeBg(g);
}

// ── Main report component ───────────────────────────────────────────────────
export default function SurveyReportPreview({ data }: { data: ReportData }) {
  const pages = useMemo(() => buildPages(data), [data]);
  return (
    <div className="rp-root">
      <ReportStyle />
      {pages.map((p, i) => <div key={i}>{p}</div>)}
    </div>
  );
}

function buildPages(d: ReportData): ReactNode[] {
  const out: ReactNode[] = [];
  out.push(<CoverPage key="cover" d={d} />);
  out.push(<ExecPage key="exec" d={d} />);
  if (d.mode !== 'exec') {
    out.push(<ResponsePage key="resp" d={d} />);
    const perPage = 6;
    const qCount = d.questions.length;
    const qPages = Math.max(1, Math.ceil(qCount / perPage));
    for (let i = 0; i < qPages; i++) out.push(<QuestionsPage key={'q' + i} d={d} start={i * perPage} />);
    out.push(<SatisfactionPage key="sat" d={d} />);
    out.push(<FeedbackPage key="fb" d={d} />);
    out.push(<InsightsPage key="ins" d={d} />);
  }
  if (d.mode === 'full' || d.mode === 'filtered' || d.mode === 'single') {
    const per = 18;
    if (d.appendix.length) {
      for (let i = 0; i < d.appendix.length; i += per) {
        const rows = d.appendix.slice(i, i + per);
        const total = Math.ceil(d.appendix.length / per);
        out.push(<AppendixPage key={'ap' + i} rows={rows} pageNo={i / per + 1} totalPages={total} surveyName={d.surveyName} />);
      }
    }
  }
  return out;
}

// ── PDF exporter (jsPDF multi-page capture) ─────────────────────────────────
// `scaleHostMap` is a function returning the element owning any CSS scale
// transform (the preview scaler). We temporarily neutralise it so the DOM is
// captured at natural pixel size (crisp A4), then restore it.
export async function reportToPdf(
  host: HTMLElement,
  fileName: string,
  scaleHost: () => HTMLElement | null = () => host.querySelector('[data-rp-scale]') as HTMLElement | null,
): Promise<void> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const root = host.querySelector('.rp-root') as HTMLElement | null;
  if (!root) throw new Error('Report root not found');
  const pages = Array.from(root.querySelectorAll<HTMLElement>('.rp-page'));
  if (!pages.length) throw new Error('No report pages found');

  const scaler = scaleHost();
  const origTransform = scaler ? scaler.style.transform : '';

  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;

  try {
    if (scaler) scaler.style.transform = 'none';
    for (let i = 0; i < pages.length; i++) {
      if (i > 0) doc.addPage();
      const elPage = pages[i];
      await new Promise<void>((resolve, reject) => {
        doc.html(elPage, {
          callback: () => resolve(),
          x: 0, y: 0,
          width: pageW,
          windowWidth: 794,
          autoPaging: 'slice',
          margin: [0, 0, 0, 0],
          html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: '#FFFFFF' },
        }).catch(reject);
      });
    }
    // Stamp footer + page numbers
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(0, 81, 114);
      doc.text('FUJAIRAH ADVENTURE', 14, 291);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('| Survey Analytics & Intelligence Report', 39, 291);
      doc.text('Page ' + i + ' of ' + total, 196, 291, { align: 'right' });
    }
    doc.save(fileName);
  } finally {
    if (scaler) scaler.style.transform = origTransform;
  }
}
