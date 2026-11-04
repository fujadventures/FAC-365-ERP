import type {
  Survey, SurveyResponse, SurveyAnswer, QuestionType, SentimentType,
} from '@/types/survey';

// ── Report filters ──────────────────────────────────────────────────────────
export interface ReportFilters {
  surveyId: string;          // '' = all surveys
  dateFrom: string;          // ISO date (yyyy-mm-dd)
  dateTo: string;
  surveyStatus: string;      // 'All' | SurveyStatus
  responseStatus: string;    // 'All' | 'Complete' | 'Partial' | 'Abandoned'
  location: string;          // destination key
  service: string;
  userType: string;          // 'All' | 'Named' | 'Anonymous'
  confidential: boolean;
  includeAppendix: boolean;
}

export type ReportMode = 'full' | 'exec' | 'detailed' | 'filtered' | 'single';

// ── Public report model ─────────────────────────────────────────────────────
export interface TimePoint { label: string; count: number; }
export interface DistPoint { label: string; count: number; pct: number; }
export interface QuestionReport {
  questionId: string;
  questionText: string;
  type: QuestionType;
  totalResponses: number;
  distribution: DistPoint[];
  topAnswer: string;
  topPct: number;
  average: number;       // normalized 0-100 for scaled; else 0
  averageLabel: string;  // e.g. "4.3 / 5"
  comments: string[];
  sentiment: 'High' | 'Medium' | 'Low' | 'N/A';
}
export interface SatisfactionRank { label: string; score: number; }
export interface KeywordHit { term: string; count: number; }
export interface Recommendation { grade: 'High' | 'Medium' | 'Low'; action: string; }
export interface FeedbackGroup { count: number; items: string[]; }
export interface AppendixRow {
  no: number; id: string; date: string; survey: string;
  customer: string; answers: string; score: number; sentiment: SentimentType; status: string;
}
export interface InsightSection {
  findings: string[];
  issues: string[];
  positiveTrends: string[];
  negativeTrends: string[];
  lowAreas: string[];
  highAreas: string[];
  recommendations: Recommendation[];
}
export interface ReportData {
  mode: ReportMode;
  generatedAt: string;
  surveyName: string;
  periodLabel: string;
  filtersLabel: string;
  confidential: boolean;
  kpis: {
    totalResponses: number;
    completionRate: number;
    csat: number;
    avgRatingLabel: string;
    nps: number;
    npsLabel: string;
    avgCompletionMin: string;
    responseStatusLabel: string;
  };
  overallPerformance: { score: number; grade: string; statement: string };
  keyFindings: string[];
  trends: { label: string; dir: 'up' | 'down' | 'flat' }[];
  aiSummary: string;
  timeSeries: TimePoint[];
  growth: { label: string; value: string; dir: 'up' | 'down' | 'flat'; period: string };
  completionAnalysis: { label: string; count: number; pct: number; color: string }[];
  channelBreakdown: DistPoint[];
  questions: QuestionReport[];
  satisfaction: {
    overall: number;
    distribution: DistPoint[];
    trend: TimePoint[];
    high: SatisfactionRank[];
    low: SatisfactionRank[];
  };
  feedback: {
    positive: FeedbackGroup;
    neutral: FeedbackGroup;
    negative: FeedbackGroup;
    topics: KeywordHit[];
    keywords: KeywordHit[];
    suggestions: string[];
  };
  insights: InsightSection;
  appendix: AppendixRow[];
  appendixTrimmed: boolean;
}

// ── Branding & formatting helpers ───────────────────────────────────────────
export const REPORT_BRAND = {
  org: 'Fujairah Adventure',
  orgAr: 'مغامرات الفجيرة',
  system: 'Survey Management System',
  tagline: 'Survey Analytics & Intelligence Report',
  navy: '#005172',
  teal: '#0D9488',
  gold: '#B8860B',
  rust: '#A85622',
  ink: '#1F2937',
  sub: '#64748B',
  line: '#E5E7EB',
  bg: '#F8FAFC',
  soft: '#F1F5F9',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 16);
  let h = d.getHours(); const m = d.getMinutes();
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h}:${String(m).padStart(2, '0')} ${ap}`;
}

function pct(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}

// ── Filtering ───────────────────────────────────────────────────────────────
export function filterSurveysForReport(surveys: Survey[], f: ReportFilters): Survey[] {
  const q = f.surveyStatus;
  return surveys.filter(s => {
    if (f.surveyId && s.id !== f.surveyId) return false;
    if (q !== 'All' && s.status !== q) return false;
    if (f.location && f.location !== 'All' && !hasMatch(s.destination, f.location) && !hasMatch(s.name, f.location)) return false;
    if (f.service && f.service !== 'All' && !hasMatch(s.service, f.service) && !hasMatch(s.name, f.service)) return false;
    return true;
  });
}

export function filterResponsesForReport(responses: SurveyResponse[], f: ReportFilters): SurveyResponse[] {
  return responses.filter(r => {
    if (f.surveyId && r.surveyId !== f.surveyId) return false;
    if (f.responseStatus !== 'All' && r.status !== f.responseStatus) return false;
    const d = r.submittedAt.slice(0, 10);
    if (f.dateFrom && d < f.dateFrom) return false;
    if (f.dateTo && d > f.dateTo) return false;
    if (f.service && f.service !== 'All' && !hasMatch(r.service, f.service) && !hasMatch(r.tab, f.service)) return false;
    if (f.userType !== 'All') {
      const named = !!(r.customerName && r.customerName.trim() && r.customerName.trim().toLowerCase() !== 'anonymous');
      if (f.userType === 'Named' && !named) return false;
      if (f.userType === 'Anonymous' && named) return false;
    }
    return true;
  });
}

function hasMatch(v: string, key: string): boolean {
  if (!v) return false;
  const a = v.trim().toLowerCase();
  const b = key.trim().toLowerCase();
  return a === b || a.includes(b) || b.includes(a);
}

// ── Sentiment / topic dictionaries ──────────────────────────────────────────
const POSITIVE_LEX = ['great', 'good', 'excellent', 'amazing', 'awesome', 'love', 'loved', 'best', 'nice', 'wonderful', 'perfect', 'thank', 'helpful', 'friendly', 'smooth', 'easy', 'recommend', 'fantastic', 'enjoy', 'enjoyed', 'pleasant', 'professional', 'clean', 'safe', 'quick', 'ممتاز', 'رائع', 'جيد', 'جميل', 'أنيق', 'ممتازة', 'رائعة', 'جيدة', 'شكراً', 'شكرا', 'مريح', 'سهل', 'أحب', 'نظيف', 'آمن', 'ممتاز جدا', 'اكثر من رائع', 'سريع'];
const NEGATIVE_LEX = ['bad', 'poor', 'terrible', 'worst', 'slow', 'late', 'unhelpful', 'rude', 'dirty', 'broken', 'issue', 'issues', 'problem', 'problems', 'difficult', 'hard', 'delay', 'delayed', 'expensive', 'crowded', 'unavailable', 'worse', 'fail', 'failed', 'awful', 'disappointed', 'confusing', 'not good', 'never', 'sucks', 'سيء', 'سيئة', 'سيئ', 'بطيء', 'بطيئة', 'متأخر', 'قذر', 'مكسور', 'صعب', 'صعبة', 'مشكلة', 'مشاكل', 'شكوى', 'شكاوي', 'صعوبة', 'فاشل', 'غير نظيف', 'غالي', 'مزدحم', 'خيبة أمل', 'لم يعجبني', 'متأخرة', 'مزعج'];

const TOPIC_LEX: Record<string, string[]> = {
  'Booking & Registration': ['book', 'booked', 'booking', 'register', 'registration', 'reserv', 'حجز', 'تسجيل', 'الحجز', 'التسجيل'],
  'Payment & Pricing': ['pay', 'payment', 'price', 'pricing', 'expensive', 'refund', 'fee', 'cost', 'دفع', 'الدفع', 'السعر', 'سعر', 'أسعار', 'رسوم', 'تكلفة'],
  'Staff & Service': ['staff', 'employee', 'team', 'guide', 'instructor', 'service', 'reception', 'friendly', 'rude', 'موظف', 'الموظفون', 'الهداة', 'المرشد', 'خدمة', 'الخدمة', 'موظفين'],
  'Cleanliness & Facilities': ['clean', 'dirty', 'facilities', 'toilet', 'toilets', 'restroom', 'shower', 'locker', 'نظافة', 'نظيف', 'قذر', 'المرافق', 'دورات مياه', 'حمام'],
  'Safety & Equipment': ['safety', 'safe', 'helmet', 'harness', 'gear', 'rope', 'equipment', 'first aid', 'أمان', 'آمن', 'السلامة', 'خوذة', 'أحزمة', 'معدات', 'العُدد', 'إسعاف'],
  'Trails & Destinations': ['trail', 'trails', 'hiking', 'view', 'scenery', 'signage', 'signs', 'parking', 'map', 'path', 'مسار', 'المسارات', 'مشاهد', 'لافتات', 'مواقف', 'خرائط'],
  'Timing & Queue': ['wait', 'waiting', 'queue', 'line', 'slow', 'late', 'duration', 'schedule', 'time', 'انتظار', 'الانتظار', 'طابور', 'بطيء', 'متأخر', 'مدة', 'موعد', 'الوقت'],
  'Digital / App / Website': ['website', 'app', 'online', 'digital', 'portal', 'link', 'system', 'مواقع', 'الموقع', 'التطبيق', 'بوابة', 'إلكتروني', 'رابط', 'نظام'],
  'Content & Information': ['info', 'information', 'communication', 'clear', 'details', 'معلوم', 'معلومة', 'المعلومات', 'تواصل', 'واضح', 'التفاصيل'],
};

const SUGGESTION_LEX = ['please', 'suggest', 'suggested', 'recommend', 'should', 'could improve', 'would be great', 'need', 'add', 'provide', 'enhance', 'introduce', 'more', 'يرجى', 'نقترح', 'نوصي', 'ينبغي', 'يمكن تحسين', 'أضيفوا', 'إضافة', 'تحسين', 'نحتاج'];

function classifyText(text: string): SentimentType {
  const t = text.toLowerCase();
  let pos = 0; let neg = 0;
  POSITIVE_LEX.forEach(w => { if (t.includes(w)) pos += 1; });
  NEGATIVE_LEX.forEach(w => { if (t.includes(w)) neg += 1; });
  if (pos === 0 && neg === 0) return 'Neutral';
  return pos >= neg ? 'Positive' : 'Negative';
}

function grabComments(responses: SurveyResponse[]): string[] {
  const out: string[] = [];
  responses.forEach(r => r.answers.forEach(a => {
    const t = (a.textResponse || '').trim();
    if (t && a.questionType !== 'file_upload') out.push(t);
  }));
  return out;
}

// ── Time series ─────────────────────────────────────────────────────────────
function aggregateTime(responses: SurveyResponse[]): TimePoint[] {
  const dates = responses.map(r => r.submittedAt.slice(0, 10)).sort();
  if (!dates.length) return [];
  const first = dates[0];
  const last = dates[dates.length - 1];
  let span = (new Date(last).getTime() - new Date(first).getTime()) / 86400000;
  if (isNaN(span)) span = 0;

  const buckets: Record<string, number> = {};
  responses.forEach(r => {
    const d = new Date(r.submittedAt.slice(0, 10));
    let key = r.submittedAt.slice(0, 10);
    if (span > 240) {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    } else if (span > 45) {
      const dow = (d.getDay() + 6) % 7; // Monday start
      const monday = new Date(d); monday.setDate(d.getDate() - dow);
      key = monday.toISOString().slice(0, 10);
    }
    buckets[key] = (buckets[key] || 0) + 1;
  });

  const keys = Object.keys(buckets).sort();
  return keys.map(k => ({ label: fmtAxis(k, span > 240, span > 45), count: buckets[k] }))
    .filter(p => p.count > 0 || true);
}

function fmtAxis(key: string, monthly: boolean, weekly: boolean): string {
  if (monthly) {
    const d = new Date(key + '-01T00:00:00');
    return `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  }
  const d = new Date((key.length === 10 ? key : key) + 'T00:00:00');
  if (isNaN(d.getTime())) return key;
  if (weekly) return `w/c ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

// ── Question analysis ───────────────────────────────────────────────────────
const STRUCT = ['section', 'heading', 'information_text'];

function buildQuestionReports(survey: Survey | null, responses: SurveyResponse[]): QuestionReport[] {
  if (!survey) return [];
  const all = responses.flatMap(r => r.answers);
  const reports: QuestionReport[] = [];
  survey.questions.filter(q => !STRUCT.includes(q.type)).forEach(q => {
    const qA = all.filter(a => a.questionId === q.id || a.questionText === q.text);
    const dist: Record<string, number> = {};
    let scaledValues: number[] = [];
    let total = 0;
    qA.forEach(a => {
      total += 1;
      if (a.questionType === 'nps' || a.questionType === 'ces' || a.questionType === 'csat' || a.questionType === 'rating_1_5' || a.questionType === 'rating_1_10' || a.questionType === 'star_rating') {
        const v = Number(a.value);
        if (!isNaN(v)) {
          scaledValues.push(a.maxScore > 0 ? (v / a.maxScore) * 100 : v);
        }
      }
      const key = a.value === '' || a.value === null || a.value === undefined ? '(not answered)' : String(a.value);
      dist[key] = (dist[key] || 0) + 1;
    });
    // normalize distribution keys for choice questions
    const parts = Object.entries(dist).map(([k, c]) => ({ label: k, count: c, pct: pct(c, qA.length) }));
    if (q.type === 'multiple_choice') {
      // keep raw options order, aggregate paritals
      const ordered = (q.options.length ? q.options : []).map(o => ({ label: o, count: dist[o] || 0, pct: pct(dist[o] || 0, qA.length) }))
        .concat(Object.entries(dist).filter(([k]) => !q.options.includes(k)).map(([k, c]) => ({ label: k, count: c, pct: pct(c, qA.length) })));
      ordered.sort((a, b) => b.count - a.count);
      parts.splice(0, parts.length, ...ordered);
    }
    const avg = scaledValues.length ? scaledValues.reduce((s, v) => s + v, 0) / scaledValues.length : 0;
    const avgLabel = scaledValues.length ? `${(avg / 20).toFixed(1)} / 5` : (q.type === 'number' && qA.length ? `${+(qA.reduce((s, a) => s + Number(a.value), 0) / qA.length).toFixed(1)}` : (total ? '—' : '—'));
    const top = parts.slice().sort((a, b) => b.count - a.count)[0];
    const comments = qA.filter(a => a.textResponse).map(a => a.textResponse as string).slice(0, 8);
    const sentiment = total === 0 ? 'N/A' as const : avg >= 75 ? 'High' as const : avg >= 50 ? 'Medium' as const : 'Low' as const;
    reports.push({
      questionId: q.id,
      questionText: q.text || q.type,
      type: q.type,
      totalResponses: qA.length,
      distribution: parts,
      topAnswer: top ? top.label : '—',
      topPct: top ? top.pct : 0,
      average: total ? Math.round(avg) : 0,
      averageLabel: avgLabel,
      comments,
      sentiment,
    });
  });
  return reports;
}

// ── Satisfaction ────────────────────────────────────────────────────────────
function buildSatisfaction(questions: QuestionReport[], responses: SurveyResponse[], timeSeries: TimePoint[]) {
  const answerable = questions.filter(q => q.average > 0 || q.totalResponses > 0);
  const scored = answerable.filter(q => q.average > 0);
  const overall = scored.length ? Math.round(scored.reduce((s, q) => s + q.average, 0) / scored.length) : 0;

  // rating distribution across all scaled answers
  const ratingBuckets: Record<string, number> = {};
  responses.forEach(r => r.answers.forEach(a => {
    if (a.questionType === 'nps' || a.questionType === 'ces' || a.questionType === 'csat' || a.questionType === 'rating_1_5' || a.questionType === 'rating_1_10' || a.questionType === 'star_rating') {
      const v = Number(a.value); if (isNaN(v)) return;
      const star = a.maxScore > 0 ? Math.min(5, Math.max(1, Math.round((v / a.maxScore) * 5))) : 1;
      ratingBuckets[star] = (ratingBuckets[star] || 0) + 1;
    }
  }));
  const dist = Object.keys(ratingBuckets).sort((a, b) => Number(b) - Number(a))
    .map(k => ({ label: `${k}★`, count: ratingBuckets[k], pct: pct(ratingBuckets[k], responses.length) }));

  const ranks = scored.map(q => ({ label: q.questionText, score: q.average })).sort((a, b) => b.score - a.score);
  const high = ranks.filter(r => r.score >= 60).slice(0, 4);
  const low = ranks.slice().sort((a, b) => a.score - b.score).filter(r => r.score < 60).slice(0, 4);

  return {
    overall,
    distribution: dist,
    trend: timeSeries,
    high: high.length ? high : ranks.slice(0, 3),
    low,
  };
}

// ── Feedback ────────────────────────────────────────────────────────────────
function buildFeedback(responses: SurveyResponse[]) {
  const pos: string[] = []; const neu: string[] = []; const neg: string[] = [];
  const topics: Record<string, number> = {};
  const keywords: Record<string, number> = {};
  const suggestions: string[] = [];
  const seen = new Set<string>();

  const comments = grabComments(responses);
  comments.forEach(c => {
    const id = c.toLowerCase();
    if (seen.has(id)) return; seen.add(id);
    const s = classifyText(c);
    if (s === 'Positive') pos.push(c); else if (s === 'Negative') neg.push(c); else neu.push(c);
    Object.entries(TOPIC_LEX).forEach(([topic, lex]) => {
      if (lex.some(w => c.toLowerCase().includes(w))) topics[topic] = (topics[topic] || 0) + 1;
    });
    (s === 'Positive' ? POSITIVE_LEX : NEGATIVE_LEX).forEach(w => {
      if (c.toLowerCase().includes(w)) keywords[w] = (keywords[w] || 0) + 1;
    });
    if (SUGGESTION_LEX.some(w => c.toLowerCase().includes(w))) suggestions.push(c);
  });

  return {
    positive: { count: pos.length, items: pos.slice(0, 10) },
    neutral: { count: neu.length, items: neu.slice(0, 6) },
    negative: { count: neg.length, items: neg.slice(0, 12) },
    topics: Object.entries(topics).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([term, count]) => ({ term, count })),
    keywords: Object.entries(keywords).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([term, count]) => ({ term, count })),
    suggestions: suggestions.slice(0, 8),
  };
}

// ── AI insights (rule-based, derived from actual data) ──────────────────────
function buildInsights(data: {
  kpis: ReportData['kpis'];
  overall: number;
  questions: QuestionReport[];
  feedback: ReturnType<typeof buildFeedback>;
  timeSeries: TimePoint[];
}): InsightSection {
  const { kpis, overall, questions, feedback, timeSeries } = data;
  const findings: string[] = [];
  const issues: string[] = [];
  const positiveTrends: string[] = [];
  const negativeTrends: string[] = [];
  const lowAreas: string[] = [];
  const highAreas: string[] = [];
  const recommendations: Recommendation[] = [];

  findings.push(`${kpis.totalResponses} response${kpis.totalResponses === 1 ? '' : 's'} were collected with an overall performance score of ${overall}%.`);
  findings.push(`Survey completion rate stands at ${kpis.completionRate}%.`);
  if (kpis.npsLabel !== '—') {
    findings.push(`NPS reached ${kpis.nps}, placing the service in the ${kpis.nps >= 50 ? 'excellent' : kpis.nps >= 0 ? 'good but improvable' : 'needs urgent attention'} range.`);
  }
  if (kpis.avgCompletionMin !== '—') findings.push(`Average completion time was ${kpis.avgCompletionMin}.`);

  const neg = feedback.negative;
  if (neg.count > 0) {
    issues.push(`${neg.count} feedback entries expressed negative sentiment (${Math.round(neg.count / Math.max(1, neg.count + feedback.positive.count) * 100)}% of commenters).`);
    if (feedback.topics.length) issues.push(`Frequently flagged topics: ${feedback.topics.slice(0, 3).map(t => `${t.term} (${t.count})`).join(', ')}.`);
    if (neg.items.length) issues.push(`Example concern: "${neg.items[0].slice(0, 140)}"${neg.items[0].length > 140 ? '…' : ''}"`);
  } else {
    positiveTrends.push('No significant negative feedback was detected in the reporting window.');
  }

  if (feedback.positive.count > 0) {
    positiveTrends.push(`${feedback.positive.count} comment${feedback.positive.count === 1 ? '' : 's'} praised the experience.`);
    if (feedback.topics.length && feedback.topics[0].count > 0) positiveTrends.push(`Top positive area referenced: ${feedback.topics[0].term}.`);
  }

  const scored = questions.filter(q => q.average > 0 && q.totalResponses > 0).sort((a, b) => b.average - a.average);
  const top3 = scored.slice(0, 3);
  const bottom3 = scored.slice(-3);
  if (top3.length) {
    highAreas.push(...top3.map(q => q.questionText));
    positiveTrends.push(`Highest-rated areas: ${top3.map(q => q.questionText).join('; ')}.`);
  }
  if (bottom3.length) {
    lowAreas.push(...bottom3.map(q => q.questionText));
    issues.push(`Lowest-rated areas: ${bottom3.map(q => q.questionText).join('; ')}.`);
  }

  const series = timeSeries.map(p => p.count);
  if (series.length >= 2) {
    const firstHalf = series.slice(0, Math.floor(series.length / 2)).reduce((s, v) => s + v, 0);
    const secondHalf = series.slice(Math.floor(series.length / 2)).reduce((s, v) => s + v, 0);
    if (secondHalf > firstHalf && firstHalf > 0) {
      positiveTrends.push(`Response volume grew by ${pct(secondHalf - firstHalf, firstHalf)}% across the reporting period.`);
      findings.push(`Response volume is trending upward — a sign of growing engagement.`);
    } else if (firstHalf > secondHalf && secondHalf > 0) {
      negativeTrends.push(`Response volume declined by ${pct(firstHalf - secondHalf, firstHalf)}% across the reporting period.`);
      findings.push(`Response volume declined in the second half of the reporting period; consider reactivation campaigns.`);
    } else {
      findings.push('Response volume remained stable throughout the reporting period.');
    }
  }

  if (issues.length) {
    issues.forEach(issue => {
      recommendations.push({
        grade: feedback.negative.count > 4 ? 'High' : 'Medium',
        action: `Prioritise addressing: ${issue.replace(/^[0-9]+ feedback.*?\./, '')} Establish a documented action plan and a follow-up review.`,
      });
    });
  }
  if (lowAreas.length) {
    recommendations.push({
      grade: lowAreas.length >= 2 ? 'High' : 'Medium',
      action: `Conduct a root-cause analysis on low-performing areas: ${lowAreas.join('; ')}. Involve the relevant department leads.`,
    });
  }
  if (feedback.suggestions.length) {
    recommendations.push({
      grade: 'Medium',
      action: `Review submitted suggestions — ${feedback.suggestions.slice(0, 3).map(s => `"${s.slice(0, 90)}"`).join(', ')}.`,
    });
  }
  if (scored.some(q => q.sentiment === 'High')) {
    recommendations.push({
      grade: 'Low',
      action: 'Maintain and reward what is working well — share best practices from high-performing areas across departments.',
    });
  }
  if (!recommendations.length) {
    recommendations.push({ grade: 'Medium', action: 'Collect more responses to enable deeper analysis and evidence-based recommendations.' });
  }

  return { findings, issues, positiveTrends, negativeTrends, lowAreas, highAreas, recommendations };
}

// ── Completion analysis ─────────────────────────────────────────────────────
function buildCompletion(responses: SurveyResponse[]) {
  const map: Record<string, string> = {
    Complete: '#1A6B4A', Partial: '#C46A35', Abandoned: '#B83030',
  };
  const done = responses.length ? responses.filter(r => r.status === 'Complete').length : 0;
  const part = responses.length ? responses.filter(r => r.status === 'Partial').length : 0;
  const aban = responses.length ? responses.filter(r => r.status === 'Abandoned').length : 0;
  return [
    { label: 'Complete', count: done, pct: pct(done, responses.length), color: map.Complete },
    { label: 'Partial', count: part, pct: pct(part, responses.length), color: map.Partial },
    { label: 'Abandoned', count: aban, pct: pct(aban, responses.length), color: map.Abandoned },
  ];
}

// ── Appendices ──────────────────────────────────────────────────────────────
function buildAppendix(responses: SurveyResponse[], mode: ReportMode) {
  const rows: AppendixRow[] = responses.slice().sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).map(r => {
    const answers = r.answers.filter(a => a.questionType !== 'section' && a.questionType !== 'heading' && a.questionType !== 'information_text')
      .map(a => {
        const v = Array.isArray(a.value) ? a.value.join(', ') : String(a.value);
        return `${a.questionText || a.questionType}: ${v}`;
      }).join('  |  ');
    return {
      no: r.responseNo,
      id: r.id,
      date: r.submittedAt.slice(0, 10),
      survey: r.surveyName,
      customer: (r.customerName && r.customerName !== 'Anonymous' ? r.customerName : 'Anonymous'),
      answers: answers.slice(0, 260),
      score: r.percentageScore,
      sentiment: r.sentiment,
      status: r.status,
    };
  });
  const maxRows = mode === 'full' ? 80 : 0;
  return { rows: rows.slice(0, maxRows), trimmed: rows.length > maxRows };
}

// ── Master build ────────────────────────────────────────────────────────────
export function buildReportData(
  surveysIn: Survey[],
  responsesIn: SurveyResponse[],
  filters: ReportFilters,
  mode: ReportMode,
): ReportData {
  const surveys = filterSurveysForReport(surveysIn, filters);
  const responses = filterResponsesForReport(responsesIn, filters);
  const cond = { dateFrom: filters.dateFrom, dateTo: filters.dateTo, service: filters.service, userType: filters.userType, responseStatus: filters.responseStatus };

  const survey = filters.surveyId ? surveys.find(s => s.id === filters.surveyId) || surveys[0] || null : surveys[0] || null;
  const surveyName = survey ? survey.name : (surveys.length ? surveys.length + ' Active Surveys' : 'Selected Surveys');
  const periodLabel = buildPeriod(filters);
  const filtersLabel = buildFiltersLabel(filters, surveys, responses);

  const npsAns = responses.flatMap(r => r.answers.filter(a => a.questionType === 'nps'));
  const promoters = npsAns.filter(a => Number(a.value) >= 9).length;
  const detractors = npsAns.filter(a => Number(a.value) <= 6).length;
  const npsScore = responses.length ? Math.round(((promoters - detractors) / Math.max(1, npsAns.length)) * 100) : 0;
  const npsLabel = npsAns.length ? `${promoters} promoters · ${detractors} detractors` : '—';

  const scaled = responses.flatMap(r => r.answers.filter(a => a.questionType === 'csat' || a.questionType === 'rating_1_5' || a.questionType === 'rating_1_10' || a.questionType === 'star_rating'));
  const csat = scaled.length ? Math.round((scaled.reduce((s, a) => s + (a.maxScore ? a.score / a.maxScore : 0), 0) / scaled.length) * 100) : 0;
  const rawVals = scaled.map(a => a.maxScore ? (a.score / a.maxScore) * 5 : 0);
  const avgRating = rawVals.length ? rawVals.reduce((s, v) => s + v, 0) / rawVals.length : 0;

  const done = responses.filter(r => r.status === 'Complete').length;
  const completionRate = responses.length ? Math.round((done / responses.length) * 100) : 0;

  const times = responses.map(r => r.completionTime).filter(t => typeof t === 'number' && t > 0);
  const avgMin = times.length ? (times.reduce((s, t) => s + t, 0) / times.length) : 0;
  const avgCompletionMin = times.length ? `${avgMin < 60 ? Math.round(avgMin) + ' min' : (avgMin / 60).toFixed(1) + ' hrs'}` : '—';

  const kpis = {
    totalResponses: responses.length,
    completionRate,
    csat,
    avgRatingLabel: rawVals.length ? `${avgRating.toFixed(1)} / 5` : '—',
    nps: npsScore,
    npsLabel,
    avgCompletionMin,
    responseStatusLabel: `${done} complete · ${responses.length - done} incomplete`,
  };

  const overallPerformanceScore = kpis.csat || kpis.nps || 0;
  const grade = overallPerformanceScore >= 85 ? 'Excellent' : overallPerformanceScore >= 75 ? 'Very Good' : overallPerformanceScore >= 65 ? 'Good' : overallPerformanceScore >= 50 ? 'Fair' : overallPerformanceScore > 0 ? 'Needs Improvement' : 'No Data';

  const timeSeries = aggregateTime(responses);
  const questions = buildQuestionReports(survey, responses);
  const feedback = buildFeedback(responses);
  const satisfaction = buildSatisfaction(questions, responses, timeSeries);
  const completion = buildCompletion(responses);
  const { rows, trimmed } = buildAppendix(responses, mode);

  const growth = computeGrowth(timeSeries);
  const channelMap: Record<string, number> = {};
  responses.forEach(r => { channelMap[r.channel || 'Unknown'] = (channelMap[r.channel || 'Unknown'] || 0) + 1; });
  const channel = Object.entries(channelMap).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, count: v, pct: pct(v, responses.length) }));

  return {
    mode,
    generatedAt: new Date().toISOString(),
    surveyName,
    periodLabel,
    filtersLabel,
    confidential: filters.confidential,
    kpis,
    overallPerformance: {
      score: overallPerformanceScore,
      grade,
      statement: gradeStatement(overallPerformanceScore, responses.length),
    },
    keyFindings: buildKeyFindings({ kpis, timeSeries, feedback, satisfaction, overall: overallPerformanceScore }),
    trends: buildTrends(timeSeries, responses),
    aiSummary: buildAiSummary({ kpis, feedback, satisfaction, timeSeries, overall: overallPerformanceScore }),
    timeSeries,
    growth,
    completionAnalysis: completion,
    channelBreakdown: channel,
    questions,
    satisfaction,
    feedback,
    insights: buildInsights({ kpis, overall: overallPerformanceScore, questions, feedback, timeSeries }),
    appendix: mode === 'exec' || mode === 'detailed' ? [] : rows,
    appendixTrimmed: trimmed,
  };
  // eslint-disable-next-line no-unused-vars
  void cond;
}

function gradeStatement(score: number, total: number) {
  if (!total) return 'No responses were captured within the selected reporting window.';
  if (score >= 85) return 'Overall performance is excellent, indicating strong customer satisfaction and effective service delivery.';
  if (score >= 75) return 'Overall performance is very good, with minor opportunities for targeted improvement.';
  if (score >= 65) return 'Overall performance is good; systematic improvements are recommended to raise satisfaction.';
  if (score >= 50) return 'Overall performance is fair; a structured action plan is required.';
  return 'Overall performance requires urgent attention and a comprehensive improvement program.';
}

function buildPeriod(f: ReportFilters): string {
  const from = f.dateFrom || 'All time';
  const to = f.dateTo || 'Present';
  if (f.dateFrom && f.dateTo) return `${fmtDate(f.dateFrom)} — ${fmtDate(f.dateTo)}`;
  if (f.dateFrom) return `From ${fmtDate(f.dateFrom)}`;
  if (f.dateTo) return `Until ${fmtDate(f.dateTo)}`;
  return from + ' — ' + to;
}

function buildFiltersLabel(f: ReportFilters, surveys: Survey[], responses: SurveyResponse[]): string {
  const parts: string[] = [];
  parts.push(f.surveyId ? (surveys.find(s => s.id === f.surveyId)?.name || 'Selected survey') : (surveys.length === 1 ? surveys[0].name : `${surveys.length} surveys`));
  if (f.dateFrom || f.dateTo) parts.push(buildPeriod(f));
  if (f.responseStatus !== 'All') parts.push(`Status: ${f.responseStatus.replace(/_/g, ' ')}`);
  if (f.userType !== 'All') parts.push(`Respondents: ${f.userType}`);
  if (f.service && f.service !== 'All') parts.push(`Service: ${f.service}`);
  if (f.location && f.location !== 'All') parts.push(`Location: ${f.location}`);
  parts.push(`${responses.length} response${responses.length === 1 ? '' : 's'}`);
  return parts.join('  |  ');
}

function computeGrowth(series: TimePoint[]): ReportData['growth'] {
  if (series.length < 2) return { label: 'No comparison available', value: '—', dir: 'flat', period: '—' };
  const mid = Math.floor(series.length / 2);
  const a = series.slice(0, mid).reduce((s, p) => s + p.count, 0);
  const b = series.slice(mid).reduce((s, p) => s + p.count, 0);
  const period = `${series[0].label} → ${series[series.length - 1].label}`;
  if (a === 0 && b === 0) return { label: 'Flat', value: '0%', dir: 'flat', period };
  const diff = ((b - a) / Math.max(1, a)) * 100;
  const dir = diff > 0.5 ? 'up' as const : diff < -0.5 ? 'down' as const : 'flat' as const;
  return { label: dir === 'up' ? 'Growing' : dir === 'down' ? 'Declining' : 'Stable', value: `${Math.abs(Math.round(diff))}%`, dir, period };
}

function buildTrends(series: TimePoint[], responses: SurveyResponse[]): ReportData['trends'] {
  const trends: ReportData['trends'] = [];
  if (series.length >= 2) {
    const mid = Math.floor(series.length / 2);
    const a = series.slice(0, mid).reduce((s, p) => s + p.count, 0);
    const b = series.slice(mid).reduce((s, p) => s + p.count, 0);
    trends.push({ label: 'Response volume', dir: b > a * 1.05 ? 'up' : b < a * 0.95 ? 'down' : 'flat' });
  }
  const done = responses.filter(r => r.status === 'Complete').length;
  trends.push({ label: 'Completion rate', dir: responses.length && done / responses.length >= 0.8 ? 'up' : responses.length && done / responses.length <= 0.5 ? 'down' : 'flat' });
  return trends;
}

function buildKeyFindings(opts: {
  kpis: ReportData['kpis'];
  timeSeries: TimePoint[];
  feedback: ReturnType<typeof buildFeedback>;
  satisfaction: ReturnType<typeof buildSatisfaction>;
  overall: number;
}): string[] {
  const { kpis, feedback, satisfaction, overall, timeSeries } = opts;
  const out: string[] = [];
  out.push(`Overall satisfaction stands at ${overall}% across ${kpis.totalResponses} collected response${kpis.totalResponses === 1 ? '' : 's'}.`);
  out.push(`Completion rate of ${kpis.completionRate}% reflects respondent engagement with the survey.`);
  if (kpis.csat) out.push(`CSAT is ${kpis.csat}%, and the average rating is ${kpis.avgRatingLabel}.`);
  if (kpis.npsLabel !== '—') out.push(`NPS is ${kipsLabel(kpis.nps, kpis.npsLabel)}.`);
  if (feedback.positive.count || feedback.negative.count) {
    out.push(`${feedback.positive.count} positive comment${feedback.positive.count === 1 ? '' : 's'} and ${feedback.negative.count} negative comment${feedback.negative.count === 1 ? '' : 's'} were captured.`);
  }
  if (satisfaction.high.length) out.push(`High-performing areas include ${satisfaction.high.slice(0, 2).map(h => `"${h.label}"`).join(' and ')}.`);
  if (satisfaction.low.length) out.push(`Attention is needed in ${satisfaction.low.slice(0, 2).map(l => `"${l.label}"`).join(' and ')}.`);
  if (timeSeries.length >= 2) out.push(`Response volume ${timeSeries[timeSeries.length - 1].count > timeSeries[0].count ? 'increased' : timeSeries[timeSeries.length - 1].count < timeSeries[0].count ? 'decreased' : 'remained stable'} during the period.`);
  return out.slice(0, 6);
}

function kipsLabel(nps: number, label: string): string {
  return String(nps) + ' (' + label + ')';
}

function buildAiSummary(opts: {
  kpis: ReportData['kpis'];
  feedback: ReturnType<typeof buildFeedback>;
  satisfaction: ReturnType<typeof buildSatisfaction>;
  timeSeries: TimePoint[];
  overall: number;
}): string {
  const { kpis, feedback, satisfaction, timeSeries } = opts;
  const parts: string[] = [];
  parts.push(`This intelligence summary is generated from ${kpis.totalResponses} real responses.`);
  if (kpis.totalResponses === 0) {
    parts.push('No responses were available in the selected window, so trends and recommendations are limited.');
  } else {
    parts.push(`Overall performance is ${kpis.csat}% (${kipsLabel(kpis.nps, kpis.npsLabel.split(' · ')[0] || 'no NPS data')}), with a completion rate of ${kpis.completionRate}%.`);
    if (satisfaction.high.length) parts.push(`Customers are most satisfied with ${satisfaction.high[0].label}.`);
    if (satisfaction.low.length) parts.push(`Areas requiring improvement include ${satisfaction.low[0].label}.`);
    if (feedback.negative.count > feedback.positive.count && feedback.negative.count > 0) {
      parts.push('Negative sentiment outweighs positive sentiment — early intervention is strongly advised.');
    } else if (feedback.positive.count > feedback.negative.count) {
      parts.push('Positive sentiment dominates the open-text feedback.');
    }
    if (timeSeries.length >= 2) {
      const last = timeSeries[timeSeries.length - 1].count;
      const first = timeSeries[0].count;
      parts.push(`Response momentum is ${last > first ? 'building' : last < first ? 'cooling' : 'steady'}.`);
    }
  }
  return parts.join(' ');
}