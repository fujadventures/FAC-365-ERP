import type {
  Survey, SurveyQuestion, QuestionLibraryItem, SurveyTemplate,
  SurveyResponse, QuestionType, SentimentType, DepartmentSurveyStats,
  SurveyAnalytics, AIInsight,
} from '@/types/survey';

export const LS_SURVEYS = 'cx_surveys';
export const LS_RESPONSES = 'cx_responses';
export const LS_LIBRARY = 'cx_question_library';
export const LS_TEMPLATES = 'cx_templates';
export const LS_AUDIT = 'cx_survey_audit';

export function uid(): string {
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function num(n: number): string {
  return n.toLocaleString('en-US');
}

export function loadData<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch { return fallback; }
}

export function saveData<T>(key: string, data: T) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
}

export function defaultQuestion(type: QuestionType, order: number, id?: string): SurveyQuestion {
  return {
    id: id || uid(),
    type,
    text: '',
    textAr: '',
    description: '',
    descriptionAr: '',
    required: false,
    order,
    sectionId: '',
    options: type === 'single_choice' || type === 'multiple_choice' || type === 'dropdown' || type === 'ranking'
      ? (type === 'ranking' ? ['Option 1', 'Option 2', 'Option 3'] : ['Option 1', 'Option 2']) : [],
    optionsAr: [],
    conditions: [],
    matrixRows: type === 'matrix' ? ['Row 1', 'Row 2'] : [],
    matrixRowsAr: [],
    matrixCols: type === 'matrix' ? ['Column 1', 'Column 2'] : [],
    matrixColsAr: [],
    likertScale: type === 'likert' ? ['Strongly Disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly Agree'] : [],
    likertScaleAr: type === 'likert' ? ['أعارض بشدة', 'أعارض', 'محايد', 'أوافق', 'أوافق بشدة'] : [],
    minRating: type === 'rating_1_5' || type === 'csat' || type === 'star_rating' ? 1 : 0,
    maxRating: type === 'rating_1_10' || type === 'nps' || type === 'ces' ? 10 : 5,
    placeholder: '',
    placeholderAr: '',
    defaultText: '',
    validationRegex: '',
    validationMessage: '',
    validationMessageAr: '',
    minValue: 0,
    maxValue: 0,
    minChars: 0,
    maxChars: 0,
    minSelections: 0,
    maxSelections: 0,
    randomizeOptions: false,
    allowOther: false,
    code: '',
    emojiOptions: ['😍', '😊', '😐', '😟', '😠'],
    emojiLabels: ['Excellent', 'Good', 'Average', 'Poor', 'Terrible'],
    emojiLabelsAr: ['ممتاز', 'جيد', 'متوسط', 'ضعيف', 'سيء'],
  };
}

export function defaultSettings() {
  return {
    acceptResponses: true,
    allowAnonymous: true,
    requireLogin: false,
    oneResponsePerUser: false,
    allowEditResponse: false,
    allowIncomplete: false,
    saveProgress: false,
    showProgressBar: true,
    shuffleQuestions: false,
    shuffleOptions: false,
    accessType: 'public' as const,
    accessDepartment: '',
    accessUserGroup: '',
    maxResponses: 0,
    startDate: '',
    endDate: '',
  };
}

export function defaultAppearance() {
  return {
    themeColor: '#005172',
    backgroundPattern: 'none',
    headerImage: '',
    showLogo: true,
    showQuestionNumber: true,
    fontFamily: 'Poppins',
    layout: 'paginated' as const,
    progressStyle: 'bar' as const,
    showRespondentInfo: false,
    thankYouPage: {
      enabled: true,
      message: 'Thank you for sharing your feedback with Fujairah Adventures. Your feedback helps us improve our services and customer experience.',
      messageAr: 'شكرًا لمشاركتكم ملاحظاتكم مع مغامرات الفجيرة. تساعدنا ملاحظاتكم على تحسين خدماتنا وتجربة المتعاملين.',
      showResponseNumber: true,
      showQrCode: false,
      redirectUrl: '',
      redirectToSurveyId: '',
    },
  };
}

export function normalizeQuestion(raw: Partial<SurveyQuestion>): SurveyQuestion {
  const base = defaultQuestion(raw.type || 'short_text', raw.order || 1, raw.id);
  const merged: SurveyQuestion = { ...base, ...raw };
  merged.type = merged.type || base.type;
  merged.options = Array.isArray(merged.options) ? merged.options : base.options;
  merged.optionsAr = Array.isArray(merged.optionsAr) ? merged.optionsAr : base.optionsAr;
  merged.conditions = Array.isArray(merged.conditions) ? merged.conditions : base.conditions;
  merged.matrixRows = Array.isArray(merged.matrixRows) ? merged.matrixRows : base.matrixRows;
  merged.matrixRowsAr = Array.isArray(merged.matrixRowsAr) ? merged.matrixRowsAr : base.matrixRowsAr;
  merged.matrixCols = Array.isArray(merged.matrixCols) ? merged.matrixCols : base.matrixCols;
  merged.matrixColsAr = Array.isArray(merged.matrixColsAr) ? merged.matrixColsAr : base.matrixColsAr;
  merged.likertScale = Array.isArray(merged.likertScale) ? merged.likertScale : base.likertScale;
  merged.likertScaleAr = Array.isArray(merged.likertScaleAr) ? merged.likertScaleAr : base.likertScaleAr;
  merged.emojiOptions = Array.isArray(merged.emojiOptions) ? merged.emojiOptions : base.emojiOptions;
  merged.emojiLabels = Array.isArray(merged.emojiLabels) ? merged.emojiLabels : base.emojiLabels;
  merged.emojiLabelsAr = Array.isArray(merged.emojiLabelsAr) ? merged.emojiLabelsAr : base.emojiLabelsAr;
  return merged;
}

export function normalizeSurvey(raw: Partial<Survey>): Survey {
  const base = makeSurvey();
  const safe: Survey = { ...base, ...raw };
  safe.questions = Array.isArray(safe.questions) ? safe.questions.map(q => normalizeQuestion(q)) : [];
  safe.sections = Array.isArray(safe.sections) ? safe.sections : [];
  safe.triggers = Array.isArray(safe.triggers) ? safe.triggers : [];
  safe.assignment = { ...base.assignment, ...(safe.assignment || {}) };
  safe.settings = { ...defaultSettings(), ...(safe.settings || {}) };
  safe.appearance = { ...defaultAppearance(), ...(safe.appearance || {}) };
  return safe;
}

export function normalizeTemplate(raw: Partial<SurveyTemplate>): SurveyTemplate {
  const t = raw as SurveyTemplate;
  return { ...t, questions: (Array.isArray(t.questions) ? t.questions : []).map(q => normalizeQuestion(q)) };
}

export function makeSurvey(partial?: Partial<Survey>): Survey {
  return {
    id: uid(),
    slug: 'survey-' + Math.random().toString(36).slice(2, 8),
    name: '',
    nameAr: '',
    description: '',
    descriptionAr: '',
    category: 'Customer Satisfaction',
    department: 'Destinations',
    surveyType: 'Customer Satisfaction',
    service: '',
    destination: '',
    event: '',
    training: '',
    status: 'Draft',
    startDate: today(),
    endDate: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'Admin',
    questions: [],
    sections: [],
    assignment: { tabs: ['Destinations'], specificService: '', specificServiceAr: '', specificDestination: '', specificEvent: '', specificTraining: '' },
    triggers: ['after_completion'],
    settings: defaultSettings(),
    appearance: defaultAppearance(),
    responseCount: 0,
    averageScore: 0,
    completionRate: 0,
    version: 1,
    responseSeq: 0,
    archivedAt: '',
    role: 'Survey Administrator',
    ...partial,
  };
}

const makeQ = (
  type: QuestionType, order: number, text: string, textAr: string,
  extra?: Partial<SurveyQuestion>,
): SurveyQuestion => ({
  ...defaultQuestion(type, order),
  text, textAr,
  ...extra,
});

export const INITIAL_SURVEYS: Survey[] = [];

export const INITIAL_RESPONSES: SurveyResponse[] = [];

export const INITIAL_LIBRARY: QuestionLibraryItem[] = [
  { id: uid(), text: 'How easy was it to complete the service?', textAr: 'ما مدى سهولة إتمام الخدمة؟', type: 'ces', category: 'Customer Satisfaction', department: 'Services', tags: ['ease', 'usability'], options: [], optionsAr: [], usageCount: 12, averageScore: 7.5, createdBy: 'Admin', createdAt: '2026-01-15', status: 'Active' },
  { id: uid(), text: 'How satisfied are you with the overall experience?', textAr: 'ما مدى رضاك عن التجربة العامة؟', type: 'rating_1_5', category: 'Customer Satisfaction', department: 'Services', tags: ['satisfaction'], options: [], optionsAr: [], usageCount: 20, averageScore: 8.1, createdBy: 'Admin', createdAt: '2026-01-15', status: 'Active' },
  { id: uid(), text: 'How likely are you to recommend us to others? (NPS)', textAr: 'ما مدى احتمالية أن توصي بنا للآخرين؟', type: 'nps', category: 'General Satisfaction', department: 'Management', tags: ['nps', 'recommendation'], options: [], optionsAr: [], usageCount: 15, averageScore: 8.0, createdBy: 'Admin', createdAt: '2026-02-01', status: 'Active' },
  { id: uid(), text: 'How was the customer service you received?', textAr: 'كيف كانت خدمة العملاء التي تلقيتها؟', type: 'emoji', category: 'Staff Service', department: 'Services', tags: ['staff', 'service'], options: [], optionsAr: [], usageCount: 10, averageScore: 8.4, createdBy: 'Admin', createdAt: '2026-02-10', status: 'Active' },
  { id: uid(), text: 'How easy was the digital service to navigate?', textAr: 'ما مدى سهولة التنقل في الخدمة الرقمية؟', type: 'rating_1_5', category: 'Digital Services', department: 'Services', tags: ['digital', 'usability'], options: [], optionsAr: [], usageCount: 8, averageScore: 7.2, createdBy: 'Admin', createdAt: '2026-03-01', status: 'Active' },
  { id: uid(), text: 'How satisfied were you with the training content?', textAr: 'ما مدى رضاك عن محتوى التدريب؟', type: 'likert', category: 'Training', department: 'Training', tags: ['training', 'content'], options: [], optionsAr: [], usageCount: 9, averageScore: 8.6, createdBy: 'Admin', createdAt: '2026-03-15', status: 'Active' },
  { id: uid(), text: 'How would you rate the trail facilities and signage?', textAr: 'كيف تقيم مرافق المسار واللافتات؟', type: 'rating_1_5', category: 'Trails', department: 'Destinations', tags: ['trail', 'facilities'], options: [], optionsAr: [], usageCount: 6, averageScore: 7.0, createdBy: 'Admin', createdAt: '2026-04-01', status: 'Active' },
  { id: uid(), text: 'How safe did you feel during the activity?', textAr: 'ما مدى شعورك بالأمان أثناء النشاط؟', type: 'rating_1_5', category: 'Safety', department: 'Destinations', tags: ['safety'], options: [], optionsAr: [], usageCount: 11, averageScore: 9.0, createdBy: 'Admin', createdAt: '2026-04-10', status: 'Active' },
  { id: uid(), text: 'Was the payment process smooth?', textAr: 'هل كانت عملية الدفع سلسة؟', type: 'yes_no', category: 'Payment', department: 'Finance', tags: ['payment'], options: [], optionsAr: [], usageCount: 7, averageScore: 8.2, createdBy: 'Admin', createdAt: '2026-05-01', status: 'Active' },
  { id: uid(), text: 'How accessible were the facilities for people with disabilities?', textAr: 'ما مدى سهولة الوصول للمرافق لذوي الإعاقة؟', type: 'rating_1_5', category: 'Accessibility', department: 'Services', tags: ['accessibility'], options: [], optionsAr: [], usageCount: 4, averageScore: 6.8, createdBy: 'Admin', createdAt: '2026-05-15', status: 'Active' },
  { id: uid(), text: 'How satisfied were you with the event organization?', textAr: 'ما مدى رضاك عن تنظيم الفعالية؟', type: 'rating_1_5', category: 'Events', department: 'Marketing', tags: ['events', 'organization'], options: [], optionsAr: [], usageCount: 8, averageScore: 8.3, createdBy: 'Admin', createdAt: '2026-06-01', status: 'Active' },
  { id: uid(), text: 'Were the facilities clean and well maintained?', textAr: 'هل كانت المرافق نظيفة وجيدة الصيانة؟', type: 'yes_no', category: 'Facilities', department: 'Services', tags: ['facilities', 'cleanliness'], options: [], optionsAr: [], usageCount: 5, averageScore: 7.9, createdBy: 'Admin', createdAt: '2026-06-10', status: 'Active' },
];

export const INITIAL_TEMPLATES: SurveyTemplate[] = [
  {
    id: uid(), name: 'Customer Satisfaction Survey', nameAr: 'استبيان رضا العملاء',
    description: 'How satisfied are you with our service?', descriptionAr: 'ما مدى رضاك عن خدمتنا؟',
    category: 'Satisfaction', surveyType: 'Customer Satisfaction', usageCount: 25, createdBy: 'System', createdAt: '2026-01-01', isSystem: true,
    questions: [
      makeQ('csat', 1, 'How satisfied are you with our service?', 'ما مدى رضاك عن خدمتنا؟', { required: true }),
      makeQ('rating_1_5', 2, 'How easy was it to use the service?', 'ما مدى سهولة استخدام الخدمة؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 3, 'How satisfied are you with the response time?', 'ما مدى رضاك عن وقت الاستجابة؟', { maxRating: 5 }),
      makeQ('rating_1_5', 4, 'How satisfied are you with the staff?', 'ما مدى رضاك عن الموظفين؟', { maxRating: 5 }),
      makeQ('yes_no', 5, 'Would you recommend our service?', 'هل توصي بخدمتنا؟', { required: true }),
      makeQ('long_text', 6, 'What can we improve?', 'ما الذي يمكننا تحسينه؟'),
    ],
  },
  {
    id: uid(), name: 'Event Feedback Survey', nameAr: 'استبيان ملاحظات الفعاليات',
    description: 'Event organization feedback', descriptionAr: 'ملاحظات تنظيم الفعاليات',
    category: 'Events', surveyType: 'Event Experience', usageCount: 14, createdBy: 'System', createdAt: '2026-01-01', isSystem: true,
    questions: [
      makeQ('single_choice', 1, 'How did you hear about the event?', 'كيف سمعت عن الفعالية؟', { options: ['Social Media', 'Website', 'Word of Mouth', 'Email', 'Billboard', 'Other'], optionsAr: ['وسائل التواصل', 'الموقع', 'الأصدقاء', 'البريد', 'لوحات الإعلانات', 'أخرى'], randomizeOptions: true }),
      makeQ('rating_1_5', 2, 'How satisfied are you with the event?', 'ما مدى رضاك عن الفعالية؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 3, 'How satisfied are you with the registration process?', 'ما مدى رضاك عن عملية التسجيل؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 4, 'How satisfied are you with the venue?', 'ما مدى رضاك عن المكان؟', { maxRating: 5 }),
      makeQ('rating_1_5', 5, 'How satisfied are you with the activities?', 'ما مدى رضاك عن الأنشطة؟', { maxRating: 5 }),
      makeQ('rating_1_5', 6, 'How satisfied are you with the organization?', 'ما مدى رضاك عن التنظيم؟', { maxRating: 5 }),
      makeQ('nps', 7, 'Would you recommend this event?', 'هل توصي بهذه الفعالية؟', { required: true }),
      makeQ('long_text', 8, 'Additional comments', 'تعليقات إضافية'),
    ],
  },
  {
    id: uid(), name: 'Training Evaluation', nameAr: 'تقييم التدريب',
    description: 'Training program evaluation', descriptionAr: 'تقييم البرنامج التدريبي',
    category: 'Training', surveyType: 'Training Evaluation', usageCount: 22, createdBy: 'System', createdAt: '2026-01-01', isSystem: true,
    questions: [
      makeQ('rating_1_5', 1, 'How satisfied are you with the training program?', 'ما مدى رضاك عن البرنامج التدريبي؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 2, 'How would you rate the trainer?', 'كيف تقيم المدرب؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 3, 'How useful was the course content?', 'ما مدى فائدة محتوى الدورة؟', { maxRating: 5 }),
      makeQ('rating_1_5', 4, 'How would you rate the training facilities?', 'كيف تقيم مرافق التدريب؟', { maxRating: 5 }),
      makeQ('yes_no', 5, 'Was the training duration appropriate?', 'هل كانت مدة التدريب مناسبة؟', { required: true }),
      makeQ('nps', 6, 'Would you recommend this training?', 'هل توصي بهذا التدريب؟', { required: true }),
      makeQ('long_text', 7, 'What can we improve?', 'ما الذي يمكننا تحسينه؟'),
    ],
  },
  {
    id: uid(), name: 'Destination Experience', nameAr: 'تجربة الوجهات',
    description: 'Destination experience feedback', descriptionAr: 'ملاحظات تجربة الوجهات',
    category: 'Destinations', surveyType: 'Destination Experience', usageCount: 16, createdBy: 'System', createdAt: '2026-01-01', isSystem: true,
    questions: [
      makeQ('single_choice', 1, 'How did you find information about the destination?', 'كيف وجدت معلومات عن الوجهة؟', { options: ['Website', 'Social Media', 'App', 'Word of Mouth', 'Travel Agent'], optionsAr: ['الموقع', 'وسائل التواصل', 'التطبيق', 'الأصدقاء', 'وكيل سفر'] }),
      makeQ('rating_1_5', 2, 'How easy was the booking process?', 'ما مدى سهولة عملية الحجز؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 3, 'How would you rate the destination?', 'كيف تقيم الوجهة؟', { required: true, maxRating: 5 }),
      makeQ('rating_1_5', 4, 'How would you rate the facilities?', 'كيف تقيم المرافق؟', { maxRating: 5 }),
      makeQ('rating_1_5', 5, 'How would you rate safety arrangements?', 'كيف تقيم ترتيبات السلامة؟', { maxRating: 5 }),
      makeQ('rating_1_5', 6, 'How satisfied are you overall?', 'ما مدى رضاك العام؟', { required: true, maxRating: 5 }),
      makeQ('nps', 7, 'Would you recommend the destination?', 'هل توصي بالوجهة؟', { required: true }),
      makeQ('long_text', 8, 'Suggestions', 'الاقتراحات'),
    ],
  },
];

export function sampleDeparmentStats(): DepartmentSurveyStats[] {
  return [
    { department: 'Destinations', activeSurveys: 4, totalResponses: 2340, satisfactionRate: 91, npsScore: 64, averageScore: 8.6, topIssue: 'Trail information', topPositive: 'Trail experience', responseRate: 76, trend: 'up' },
    { department: 'Training', activeSurveys: 6, totalResponses: 1280, satisfactionRate: 88, npsScore: 55, averageScore: 8.2, topIssue: 'Course schedule', topPositive: 'Trainer quality', responseRate: 82, trend: 'up' },
    { department: 'Marketing', activeSurveys: 3, totalResponses: 890, satisfactionRate: 84, npsScore: 48, averageScore: 7.9, topIssue: 'Venue parking', topPositive: 'Event organization', responseRate: 71, trend: 'stable' },
    { department: 'Services', activeSurveys: 5, totalResponses: 1670, satisfactionRate: 86, npsScore: 52, averageScore: 8.1, topIssue: 'Processing time', topPositive: 'Digital ease', responseRate: 79, trend: 'up' },
    { department: 'Management', activeSurveys: 2, totalResponses: 340, satisfactionRate: 90, npsScore: 60, averageScore: 8.5, topIssue: 'Investment info', topPositive: 'Opportunity clarity', responseRate: 68, trend: 'stable' },
    { department: 'IT', activeSurveys: 2, totalResponses: 210, satisfactionRate: 82, npsScore: 45, averageScore: 7.7, topIssue: 'System speed', topPositive: 'Support response', responseRate: 64, trend: 'down' },
  ];
}

export function buildAnalytics(survey: Survey, responses: SurveyResponse[]): SurveyAnalytics {
  const totalResponses = responses.length;
  const completed = responses.filter(r => r.status === 'Complete').length;
  const completionRate = totalResponses > 0 ? Math.round((completed / totalResponses) * 100) : 0;
  const avgScore = totalResponses > 0 ? responses.reduce((s, r) => s + (r.percentageScore || 0), 0) / totalResponses : 0;

  const promoters = responses.filter(r => {
    const npsAns = r.answers.find(a => a.questionType === 'nps');
    return npsAns && Number(npsAns.value) >= 9;
  }).length;
  const detractors = responses.filter(r => {
    const npsAns = r.answers.find(a => a.questionType === 'nps');
    return npsAns && Number(npsAns.value) <= 6;
  }).length;
  const npsScore = totalResponses > 0 ? Math.round(((promoters - detractors) / totalResponses) * 100) : 0;

  const csatResponses = responses.flatMap(r => r.answers.filter(a => a.questionType === 'csat' || a.questionType === 'rating_1_5'));
  const csatScore = csatResponses.length > 0
    ? +(csatResponses.reduce((s, a) => s + a.score / Math.max(1, a.maxScore), 0) / csatResponses.length * 100).toFixed(1)
    : 0;

  const cesResponses = responses.flatMap(r => r.answers.filter(a => a.questionType === 'ces'));
  const cesScore = cesResponses.length > 0
    ? +(cesResponses.reduce((s, a) => s + a.score, 0) / cesResponses.length).toFixed(1)
    : 0;

  const pos = responses.filter(r => r.sentiment === 'Positive').length;
  const neu = responses.filter(r => r.sentiment === 'Neutral').length;
  const neg = responses.filter(r => r.sentiment === 'Negative').length;

  const questionAnalytics = survey.questions.map(q => {
    const qAnswers = responses.flatMap(r => r.answers.filter(a => a.questionId === q.id || a.questionText === q.text));
    const numericScores = qAnswers.map(a => Number(a.value)).filter(v => !isNaN(v));
    const avg = numericScores.length > 0 ? +(numericScores.reduce((s, v) => s + v, 0) / numericScores.length).toFixed(1) : 0;
    const dist: Record<string, number> = {};
    qAnswers.forEach(a => {
      const key = String(a.value);
      dist[key] = (dist[key] || 0) + 1;
    });
    const comments = qAnswers.filter(a => a.textResponse && typeof a.value === 'string').map(a => a.textResponse as string);
    return {
      questionId: q.id,
      questionText: q.text,
      questionType: q.type,
      totalResponses: qAnswers.length,
      averageScore: avg,
      distribution: dist,
      sentiment: avg >= 4 ? 'Positive' as SentimentType : avg <= 2 ? 'Negative' as SentimentType : 'Neutral' as SentimentType,
      comments,
    };
  });

  const channel: Record<string, number> = {};
  responses.forEach(r => { channel[r.channel] = (channel[r.channel] || 0) + 1; });
  const lang: Record<string, number> = {};
  responses.forEach(r => { lang[r.language] = (lang[r.language] || 0) + 1; });
  const byDate: Record<string, number> = {};
  responses.forEach(r => {
    const d = r.submittedAt.slice(0, 10);
    byDate[d] = (byDate[d] || 0) + 1;
  });

  const allComments = responses.flatMap(r => r.answers.filter(a => a.textResponse).map(a => a.textResponse as string));
  const keyTopics = ['Payment', 'Usability', 'Information', 'Staff', 'Facilities', 'Safety', 'Technical Issue', 'Speed'];
  const topicCounts: Record<string, number> = {};
  keyTopics.forEach(t => {
    topicCounts[t] = allComments.filter(c => c.toLowerCase().includes(t.toLowerCase())).length;
  });

  const topIssues = Object.entries(topicCounts).sort((a, b) => b[1] - a[1]).filter(([, n]) => n > 0).slice(0, 3).map(([t]) => t);
  const topPositives = questionAnalytics.filter(q => q.averageScore >= 4).slice(0, 3).map(q => q.questionText);

  const aiInsights: AIInsight[] = [
    {
      id: uid(), type: 'sentiment', title: 'Sentiment Overview', titleAr: 'نظرة عامة على المشاعر',
      description: `${pos} (${Math.round(pos / Math.max(1, totalResponses) * 100)}%) of respondents expressed positive sentiment, while ${neg} expressed negative sentiment.`,
      descriptionAr: `أعرب ${pos} (${Math.round(pos / Math.max(1, totalResponses) * 100)}%) من المشاركين عن مشاعر إيجابية، بينما أعرب ${neg} عن مشاعر سلبية.`,
      confidence: 0.92, generatedAt: new Date().toISOString(), relatedQuestions: [],
    },
    {
      id: uid(), type: 'topic', title: 'Top Mentioned Topics', titleAr: 'أكثر المواضيع ذكراً',
      description: Object.entries(topicCounts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${t} (${n})`).join(', ') || 'No recurring topics detected',
      descriptionAr: 'لا توجد مواضيع متكررة',
      confidence: 0.85, generatedAt: new Date().toISOString(), relatedQuestions: [],
    },
  ];
  if (topIssues.length) {
    aiInsights.push({
      id: uid(), type: 'issue', title: 'Recurring Issue Detected', titleAr: 'تم اكتشاف مشكلة متكررة',
      description: `${topicCounts[topIssues[0]] || 0} customers mentioned difficulty with "${topIssues[0]}". Consider improving visibility and adding clearer guidance.`,
      descriptionAr: `ذكر ${topicCounts[topIssues[0]] || 0} من العملاء صعوبة في "${topIssues[0]}". يرجى النظر في تحسين الوضوح وإضافة إرشادات أوضح.`,
      confidence: 0.78, generatedAt: new Date().toISOString(), relatedQuestions: [],
    });
    aiInsights.push({
      id: uid(), type: 'recommendation', title: 'AI Recommendation', titleAr: 'توصية الذكاء الاصطناعي',
      description: `Consider improving "${topIssues[0]}" visibility and adding a clearer navigation path to reduce negative feedback.`,
      descriptionAr: `يرجى النظر في تحسين وضوح "${topIssues[0]}" وإضافة مسار تنقل أوضح لتقليل الملاحظات السلبية.`,
      confidence: 0.72, generatedAt: new Date().toISOString(), relatedQuestions: [],
    });
  }
  if (responses.length >= 2) {
    aiInsights.push({
      id: uid(), type: 'trend', title: 'Response Trend', titleAr: 'اتجاه الاستجابات',
      description: `Responses are ${responseTrend(byDate)} with ${totalResponses} total submissions captured.`,
      descriptionAr: `الاستجابات ${responseTrend(byDate)} مع ${totalResponses} من التقديمات الإجمالية.`,
      confidence: 0.65, generatedAt: new Date().toISOString(), relatedQuestions: [],
    });
  }

  return {
    surveyId: survey.id,
    totalResponses,
    completionRate,
    averageScore: +avgScore.toFixed(1),
    npsScore,
    csatScore,
    cesScore,
    sentimentBreakdown: { positive: pos, neutral: neu, negative: neg },
    questionAnalytics,
    responseByChannel: channel,
    responseByLanguage: lang,
    responseByDate: byDate,
    topIssues,
    topPositives,
    aiInsights,
  };
}

function responseTrend(byDate: Record<string, number>): string {
  const dates = Object.keys(byDate).sort();
  if (dates.length < 2) return 'stable';
  const recent = dates.slice(-3).map(d => byDate[d] || 0);
  const sum = recent.reduce((s, v) => s + v, 0);
  if (sum >= 6) return 'increasing';
  if (sum <= 2) return 'decreasing';
  return 'stable';
}
