'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import type { Survey, SurveyQuestion, SurveyResponse, SurveyAnswer, SentimentType } from '@/types/survey';
import { LS_SURVEYS, LS_RESPONSES, loadData, saveData, normalizeSurvey } from '@/data/survey-data';
import { patternBackground, hexToRgba, type SurveyPatternKey } from '@/lib/survey-patterns';

const STRUCT = ['section', 'heading', 'information_text'];

function sentimentOf(pct: number): SentimentType {
  return pct >= 70 ? 'Positive' : pct <= 40 ? 'Negative' : 'Neutral';
}

function scoreFor(q: SurveyQuestion, val: string | string[] | number): { score: number; max: number } {
  switch (q.type) {
    case 'nps': case 'csat': case 'ces':
    case 'rating_1_5': case 'rating_1_10': case 'star_rating': {
      const n = Number(val);
      const min = q.minRating || 0;
      const max = q.maxRating || 5;
      return { score: isNaN(n) ? 0 : Math.max(0, n - min), max: Math.max(1, max - min) };
    }
    case 'yes_no':
      return { score: val === 'Yes' ? 1 : 0, max: 1 };
    case 'single_choice': case 'dropdown': {
      const idx = q.options.indexOf(val as string);
      return { score: idx >= 0 ? idx + 1 : 0, max: Math.max(1, q.options.length) };
    }
    case 'matrix': {
      const rows = Array.isArray(val) ? val : [];
      let sc = 0; const max = Math.max(1, q.matrixRows.length);
      rows.forEach((r, ri) => { const n = Number(r); if (!isNaN(n)) sc += Math.min(Math.max(0, n + 1), q.matrixCols.length); });
      return { score: sc, max };
    }
    case 'likert': {
      const n = Number(val as string);
      return { score: isNaN(n) ? 0 : Math.max(0, n - 1), max: Math.max(1, (q.likertScale.length || 5) - 1) };
    }
    default:
      return { score: 0, max: 0 };
  }
}

export default function SurveyPlayer() {
  const params = useParams();
  const id = (params?.id as string) || '';
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string | string[] | number>>({});
  const [otherText, setOtherText] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<{ no: number } | null>(null);
  const [respondent, setRespondent] = useState({ name: '', email: '', phone: '', nationality: '' });

  useEffect(() => {
    if (!id) return;
    const all = loadData<Survey[]>(LS_SURVEYS, []);
    const found = all.map(s => normalizeSurvey(s)).find(s => s.slug === id || s.id === id);
    if (found) {
      if (found.status !== 'Published' && found.status !== 'Scheduled') {
        setNotFound(true);
        return;
      }
      setSurvey(found);
      const init: Record<string, string | string[] | number> = {};
      found.questions.forEach(q => {
        if (q.type === 'multiple_choice') init[q.id] = [];
      });
      setAnswers(init);
    } else {
      setNotFound(true);
    }
  }, [id]);

  const theme = survey?.appearance.themeColor || '#005172';
  const questions = useMemo(() => (survey ? [...survey.questions].sort((a, b) => a.order - b.order) : []), [survey]);

  const set = (qid: string, v: string | string[] | number) => {
    setAnswers(prev => ({ ...prev, [qid]: v }));
    setError('');
  };

  const addMulti = (qid: string, v: string) => {
    setAnswers(prev => {
      const arr = (Array.isArray(prev[qid]) ? prev[qid] as string[] : []).slice();
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      return { ...prev, [qid]: arr };
    });
  };

  const renderQuestion = (q: SurveyQuestion, idx: number) => {
    const styleBase: React.CSSProperties = {
      width: '100%', padding: '10px 14px', borderRadius: 10, border: `1.5px solid #e5e7eb`,
      fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box', background: '#fff',
    };
    const val = answers[q.id];
    const label = (showNum: boolean) => (
      <>
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--fac-text)' }}>{showNum ? `${idx + 1}. ` : ''}{q.text || 'Untitled question'}</span>
        {q.required && <span style={{ color: 'var(--fac-danger)' }}> *</span>}
        {q.description && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 3, fontWeight: 400 }}>{q.description}</div>}
      </>
    );
    const showNum = survey?.appearance.showQuestionNumber ?? true;

    switch (q.type) {
      case 'section':
        return <div style={{ margin: '18px 0', padding: '14px 18px', background: theme + '0a', borderRadius: 10, borderLeft: `4px solid ${theme}` }}><div style={{ fontWeight: 800, fontSize: 16, color: 'var(--fac-text)' }}>📑 {q.text}</div>{q.description && <div style={{ fontSize: 13, color: 'var(--fac-text-sub)', marginTop: 4 }}>{q.description}</div>}</div>;
      case 'heading':
        return <h3 style={{ margin: '16px 0 6px', fontSize: 18, fontWeight: 800, color: 'var(--fac-text)' }}>{q.text}</h3>;
      case 'information_text':
        return <div style={{ padding: '12px 16px', background: 'var(--fac-surface-2)', borderRadius: 10, fontSize: 13, color: '#374151', margin: '6px 0' }}>ℹ️ {q.text}</div>;
      case 'long_text':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><textarea rows={3} value={typeof val === 'string' ? val : ''} placeholder={q.placeholder || 'Write your answer...'} onChange={e => set(q.id, e.target.value)} style={styleBase} /></div>;
      case 'single_choice':
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {q.options.map((o, i) => (
              <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', border: '1px solid var(--fac-line)', borderRadius: 10, cursor: 'pointer', fontSize: 14, background: val === o ? theme + '0f' : '#fff', fontWeight: val === o ? 700 : 500 }}>
                <input type="radio" name={q.id} checked={val === o} onChange={() => set(q.id, o)} style={{ accentColor: theme }} /> {o}
              </label>
            ))}
            {q.allowOther && <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="radio" name={q.id} checked={val === '__other__'} onChange={() => set(q.id, '__other__')} style={{ accentColor: theme }} /> Other: <input value={otherText[q.id] || ''} onChange={e => { setOtherText(p => ({ ...p, [q.id]: e.target.value })); if (!val) set(q.id, '__other__'); }} placeholder="Type here..." style={{ ...styleBase, width: 'auto', flex: 1, padding: '6px 10px' }} /></label>}
          </div></div>
        );
      case 'dropdown':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><select value={typeof val === 'string' ? val : ''} onChange={e => set(q.id, e.target.value)} style={{ ...styleBase, background: '#fff' }}><option value="">Select...</option>{q.options.map((o, i) => <option key={i} value={o}>{o}</option>)}</select></div>;
      case 'multiple_choice':
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {q.options.map((o, i) => {
              const checked = Array.isArray(val) && (val as string[]).includes(o);
              return (
                <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', border: '1px solid var(--fac-line)', borderRadius: 10, cursor: 'pointer', fontSize: 14, background: checked ? theme + '0f' : '#fff', fontWeight: checked ? 700 : 500 }}>
                  <input type="checkbox" checked={checked} onChange={() => addMulti(q.id, o)} style={{ accentColor: theme }} /> {o}
                </label>
              );
            })}
          </div></div>
        );
      case 'nps':
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {Array.from({ length: 11 }, (_, n) => n).map(n => (
                <button key={n} type="button" onClick={() => set(q.id, n)} style={{ width: 40, height: 40, borderRadius: 10, border: '1.5px solid var(--fac-line)', background: val === n ? theme : '#fff', color: val === n ? '#fff' : '#111827', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>{n}</button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 4 }}><span>Not likely</span><span>Very likely</span></div>
          </div>
        );
      case 'rating_1_5': case 'rating_1_10': case 'csat': case 'ces': {
        const min = q.minRating || 0; const max = q.maxRating || 5;
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {Array.from({ length: max - min + 1 }, (_, i) => min + i).map(n => (
                <button key={n} type="button" onClick={() => set(q.id, n)} style={{ minWidth: 40, height: 40, padding: '0 8px', borderRadius: 10, border: '1.5px solid var(--fac-line)', background: val === n ? theme : '#fff', color: val === n ? '#fff' : '#111827', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>{n}</button>
              ))}
            </div>
          </div>
        );
      }
      case 'star_rating': {
        const max = q.maxRating || 5;
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', gap: 4 }}>
            {Array.from({ length: max }, (_, i) => i + 1).map(n => <button key={n} type="button" onClick={() => set(q.id, n)} style={{ fontSize: 28, background: 'none', border: 'none', cursor: 'pointer', filter: n <= Number(val) ? 'none' : 'grayscale(1)', opacity: n <= Number(val) ? 1 : 0.4 }}>★</button>)}
          </div></div>
        );
      }
      case 'emoji':
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', gap: 8 }}>
            {(q.emojiOptions.length ? q.emojiOptions : ['😞', '😕', '😐', '🙂', '😍']).map((em, i) => (
              <button key={i} type="button" onClick={() => set(q.id, i)} style={{ fontSize: 30, padding: '8px', borderRadius: 10, border: '2px solid ' + (val === i ? theme : '#e5e7eb'), background: val === i ? theme + '0f' : '#fff', cursor: 'pointer' }}>{em}</button>
            ))}
          </div></div>
        );
      case 'yes_no':
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', gap: 10 }}>
            {['Yes', 'No'].map(o => <button key={o} type="button" onClick={() => set(q.id, o)} style={{ padding: '8px 28px', borderRadius: 10, border: '1.5px solid var(--fac-line)', background: val === o ? theme : '#fff', color: val === o ? '#fff' : '#111827', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>{o}</button>)}
          </div></div>
        );
      case 'likert': {
        const scale = q.likertScale.length ? q.likertScale : ['Strongly Disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly Agree'];
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {scale.map((pt, i) => (
                <button key={i} type="button" onClick={() => set(q.id, i + 1)} style={{ padding: '6px 10px', borderRadius: 10, border: '1.5px solid var(--fac-line)', background: val === i + 1 ? theme : '#fff', color: val === i + 1 ? '#fff' : '#111827', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>{pt}</button>
              ))}
            </div>
          </div>
        );
      }
      case 'matrix': {
        const rows = q.matrixRows.length ? q.matrixRows : ['Row 1', 'Row 2'];
        const cols = q.matrixCols.length ? q.matrixCols : ['Column 1', 'Column 2'];
        const matrixVal = Array.isArray(val) ? val as string[] : [];
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
                <thead><tr style={{ background: 'var(--fac-surface-2)' }}><th style={{ padding: 8, textAlign: 'left', color: 'var(--fac-text-sub)' }}></th>{cols.map((c, ci) => <th key={ci} style={{ padding: 8, fontWeight: 700, color: '#374151' }}>{c}</th>)}</tr></thead>
                <tbody>{rows.map((r, ri) => (
                  <tr key={ri} style={{ borderTop: '1px solid #F3F4F6' }}>
                    <td style={{ padding: 8, fontWeight: 600 }}>{r}</td>
                    {cols.map((c, ci) => (
                      <td key={ci} style={{ padding: 8, textAlign: 'center' }}>
                        <input type="radio" name={`m-${q.id}-${ri}`} checked={matrixVal[ri] === String(ci)} onChange={() => { const na = matrixVal.slice(); na[ri] = String(ci); set(q.id, na); }} style={{ accentColor: theme }} />
                      </td>
                    ))}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        );
      }
      case 'ranking': {
        const opts = q.options.length ? q.options : ['Option 1', 'Option 2', 'Option 3'];
        return (
          <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {opts.map((o, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', border: '1px solid var(--fac-line)', borderRadius: 10, fontSize: 14 }}>
                <span>{i + 1}. {o}</span>
                <select value={(Array.isArray(val) && val[i]) || ''} onChange={e => { const na = (Array.isArray(val) ? val as string[] : []).slice(); na[i] = e.target.value; set(q.id, na); }} style={{ marginLeft: 'auto', width: 90, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, background: '#fff' }}>
                  <option value="">Rank...</option>
                  {opts.map((_, r) => <option key={r} value={String(r + 1)}>{r + 1}</option>)}
                </select>
              </div>
            ))}
          </div></div>
        );
      }
      case 'file_upload':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input type="file" onChange={e => set(q.id, e.target.files?.[0]?.name || '')} style={{ ...styleBase, padding: 8 }} /></div>;
      case 'date': case 'time':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input type={q.type === 'date' ? 'date' : 'time'} value={typeof val === 'string' ? val : ''} onChange={e => set(q.id, e.target.value)} style={styleBase} /></div>;
      case 'email':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input type="email" value={typeof val === 'string' ? val : ''} placeholder={q.placeholder || 'you@example.com'} onChange={e => set(q.id, e.target.value)} style={styleBase} /></div>;
      case 'phone':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input type="tel" value={typeof val === 'string' ? val : ''} placeholder={q.placeholder || '+971...'} onChange={e => set(q.id, e.target.value)} style={styleBase} /></div>;
      case 'number':
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input type="number" value={typeof val === 'string' ? val : ''} onChange={e => set(q.id, e.target.value)} style={styleBase} /></div>;
      case 'short_text':
      default:
        return <div><div style={{ marginBottom: 6 }}>{label(showNum)}</div><input value={typeof val === 'string' ? val : ''} placeholder={q.placeholder || 'Type here...'} onChange={e => set(q.id, e.target.value)} style={styleBase} maxLength={q.maxChars || undefined} /></div>;
    }
  };

  const submit = () => {
    if (!survey) return;
    const answerable = questions.filter(q => !STRUCT.includes(q.type));
    const missing: string[] = [];
    answerable.forEach(q => {
      const v = answers[q.id];
      const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && (v as string[]).every(x => !x) && v.length === 0);
      if (q.required && empty) missing.push(q.text || `Question ${q.order}`);
    });
    if (missing.length) {
      setError(`Please answer the required questions: ${missing.slice(0, 3).join(', ')}`);
      return;
    }

    const ans: SurveyAnswer[] = answerable.map(q => {
      let raw = answers[q.id];
      let value: string | number | string[] = raw;
      if (raw === '__other__') value = `Other: ${otherText[q.id] || ''}`;
      else if (raw === undefined || raw === null || raw === '') value = '';
      const { score, max } = scoreFor(q, Array.isArray(value) ? value : String(value));
      let textResponse: string | undefined;
      if (q.type === 'file_upload' || q.type === 'long_text' || q.type === 'short_text') textResponse = String(value);
      return {
        questionId: q.id,
        questionText: q.text || q.type,
        questionType: q.type,
        value,
        score,
        maxScore: max,
        textResponse,
      };
    });

    const totalScore = ans.reduce((s, a) => s + (a.score || 0), 0);
    const maxScore = ans.reduce((s, a) => s + (a.maxScore || 0), 0);
    const pct = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

    const allSurveys = loadData<Survey[]>(LS_SURVEYS, []).map(s => normalizeSurvey(s));
    const existing = allSurveys.find(s => s.id === survey.id);
    const seq = (existing ? existing.responseSeq : survey.responseSeq) + 1;
    const responseNo = seq;

    const resp: SurveyResponse = {
      id: 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      responseNo,
      surveyId: survey.id,
      surveyName: survey.name,
      department: survey.department,
      tab: survey.assignment.tabs[0] || 'Services',
      service: survey.service || '',
      customerId: '',
      customerName: respondent.name || 'Anonymous',
      nationality: respondent.nationality || '—',
      transactionId: '',
      channel: 'direct_url',
      language: 'en',
      submittedAt: new Date().toISOString(),
      answers: ans,
      totalScore,
      maxScore,
      percentageScore: pct,
      sentiment: sentimentOf(pct),
      completionTime: 0,
      deviceInfo: navigator.userAgent.slice(0, 80),
      ipAddress: '',
      status: 'Complete',
      flagged: false,
    };

    const allResponses = loadData<SurveyResponse[]>(LS_RESPONSES, []);
    saveData(LS_RESPONSES, [...allResponses, resp]);

    const updated = allSurveys.map(s => s.id === survey.id ? { ...s, responseCount: (s.responseCount || 0) + 1, responseSeq: seq, updatedAt: new Date().toISOString() } : s);
    saveData(LS_SURVEYS, updated);
    setSurvey({ ...survey, responseCount: (survey.responseCount || 0) + 1, responseSeq: seq });
    setSubmitted({ no: responseNo });
  };

  if (notFound) return (
    <div style={{ maxWidth: 560, margin: '60px auto', padding: 40, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>🔍</div>
      <h1 style={{ fontSize: 22, color: 'var(--fac-danger)', fontWeight: 700, marginBottom: 8 }}>Survey Not Found</h1>
      <p style={{ fontSize: 14, color: '#666', marginBottom: 24 }}>This survey does not exist or is no longer accepting responses.</p>
      <Link href="/" style={{ padding: '10px 24px', background: 'var(--fac-primary)', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>Go to Fujairah Adventures</Link>
    </div>
  );

  if (!survey) return (
    <div style={{ maxWidth: 560, margin: '60px auto', padding: 40, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>⏳</div>
      <h1 style={{ fontSize: 22, color: 'var(--fac-primary)', fontWeight: 700 }}>Loading Survey...</h1>
    </div>
  );

  if (submitted) {
    const tp = survey.appearance.thankYouPage;
    const message = tp?.enabled && tp?.message ? tp.message : 'Thank you for your feedback! Your response has been recorded.';
    return (
      <div style={{ maxWidth: 620, margin: '60px auto', padding: 40, textAlign: 'center', fontFamily: 'system-ui' }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
        <h1 style={{ fontSize: 24, color: theme, fontWeight: 800, marginBottom: 8 }}>Thank You!</h1>
        <p style={{ fontSize: 15, color: '#374151', marginBottom: 8 }}>{message}</p>
        {tp?.enabled && tp?.showResponseNumber && <p style={{ fontSize: 13, color: 'var(--fac-text-sub)' }}>Your response number is <strong style={{ color: theme }}>#{submitted.no}</strong></p>}
        <div style={{ marginTop: 24 }}>
          <Link href="/" style={{ padding: '10px 24px', background: theme, color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>Back to Website</Link>
        </div>
      </div>
    );
  }

  const showRespondentInfo = survey.appearance.showRespondentInfo;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--fac-surface-2)', fontFamily: 'system-ui', padding: '24px 12px' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ background: theme, borderRadius: 14, padding: 16, color: '#fff', marginBottom: 16, textAlign: 'center', boxShadow: '0 6px 18px rgba(0,0,0,.12)', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...patternBackground(survey.appearance.backgroundPattern as SurveyPatternKey, hexToRgba('#ffffff', 0.14)) }} />
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ fontSize: 22, marginBottom: 4 }}>📋</div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{survey.name}</h1>
            {survey.nameAr && <div style={{ fontSize: 13, opacity: 0.9, marginTop: 3, direction: 'rtl' }}>{survey.nameAr}</div>}
            {survey.description && <p style={{ fontSize: 12.5, opacity: 0.95, marginTop: 6 }}>{survey.description}</p>}
            <div style={{ fontSize: 12.5, opacity: 0.95, marginTop: 8, lineHeight: 1.5, maxWidth: 560, margin: '8px auto 0' }}><strong>Dear Adventurer,</strong> Kindly give us a few minutes to share your feedback. Your notes help us shape safer trails and better guided experiences at Fujairah Adventures.</div>
            <div style={{ fontSize: 12, opacity: 0.8, marginTop: 6 }}>{survey.department} • {survey.category} • {survey.surveyType}</div>
          </div>
        </div>

        {survey.appearance.progressStyle !== 'none' && (
          <div style={{ background: '#fff', borderRadius: 14, padding: '10px 16px', marginBottom: 18, fontSize: 12, color: 'var(--fac-text-sub)', display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--fac-line)' }}>
            <span style={{ fontWeight: 700 }}>{answeredCount()}/{answerableCount()} answered</span>
            <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--fac-surface-2)', overflow: 'hidden' }}>
              <div style={{ width: (answeredCount() / Math.max(1, answerableCount())) * 100 + '%', height: '100%', background: theme, borderRadius: 3 }} />
            </div>
          </div>
        )}

        {showRespondentInfo && (
          <div style={{ background: '#fff', borderRadius: 14, padding: 20, marginBottom: 18, border: '1px solid var(--fac-line)' }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, color: 'var(--fac-text)' }}>About you (optional)</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <input value={respondent.name} onChange={e => setRespondent({ ...respondent, name: e.target.value })} placeholder="Full name" style={{ padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)', fontSize: 14, fontFamily: 'inherit' }} />
              <input value={respondent.nationality} onChange={e => setRespondent({ ...respondent, nationality: e.target.value })} placeholder="Nationality" style={{ padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)', fontSize: 14, fontFamily: 'inherit' }} />
              <input value={respondent.email} onChange={e => setRespondent({ ...respondent, email: e.target.value })} placeholder="Email" type="email" style={{ padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)', fontSize: 14, fontFamily: 'inherit', gridColumn: '1 / -1' }} />
            </div>
          </div>
        )}

        {/* Questions */}
        <div style={{ background: '#fff', borderRadius: 14, padding: 24, border: '1px solid var(--fac-line)', boxShadow: '0 2px 12px rgba(0,0,0,.05)' }}>
          {questions.filter(q => !STRUCT.includes(q.type)).map((q, i) => (
            <div key={q.id} style={{ padding: '16px 0', borderBottom: i < questions.length - 1 ? '1px solid #F3F4F6' : 'none' }}>
              {renderQuestion(q, i)}
            </div>
          ))}
          {questions.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--fac-text-sub)' }}>This survey has no questions yet.</div>}

          <div style={{ marginTop: 20 }}>
            {error && <div style={{ padding: '10px 14px', background: '#FEF2F2', color: 'var(--fac-danger)', borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>⚠️ {error}</div>}
            <button onClick={submit} style={{ width: '100%', padding: '14px', background: theme, color: '#fff', border: 'none', borderRadius: 14, fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', boxShadow: `0 6px 16px ${theme}40` }}>Submit Response</button>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 12, color: 'var(--fac-text-mute)' }}>
          Fujairah Adventures Centre • Survey #{id}
        </div>
      </div>
    </div>
  );

  function answeredCount(): number {
    if (!survey) return 0;
    return questions.filter(q => {
      if (STRUCT.includes(q.type)) return false;
      const v = answers[q.id];
      return v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
    }).length;
  }
  function answerableCount(): number {
    if (!survey) return 0;
    return questions.filter(q => !STRUCT.includes(q.type)).length;
  }
}