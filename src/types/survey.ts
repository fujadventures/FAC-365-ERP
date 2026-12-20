// ── Survey & Feedback Management — Core Types ──────────────────────────────

export type SurveyStatus = 'Draft' | 'Scheduled' | 'Review' | 'Published' | 'Paused' | 'Closed' | 'Archived';
export type SurveyType =
  | 'Customer Satisfaction' | 'Service Quality' | 'Event Experience' | 'Training Evaluation'
  | 'Destination Experience' | 'Post-Service' | 'General Feedback' | 'Internal Survey'
  | 'Partner / Company Survey' | 'NPS' | 'CES' | 'Custom';

// Expanded question type set (20 supported types)
export type QuestionType =
  | 'short_text' | 'long_text' | 'single_choice' | 'multiple_choice' | 'dropdown'
  | 'rating_1_5' | 'rating_1_10' | 'star_rating' | 'emoji' | 'nps' | 'likert'
  | 'yes_no' | 'date' | 'time' | 'number' | 'email' | 'phone' | 'file_upload'
  | 'ranking' | 'matrix' | 'ces' | 'csat'
  // Structural (non-answerable) types
  | 'section' | 'heading' | 'information_text';

export type TriggerType =
  | 'after_completion' | 'after_payment' | 'after_certificate' | 'after_registration'
  | 'after_attendance' | 'after_visit' | 'after_approval' | 'manual' | 'qr_code'
  | 'popup' | 'email' | 'sms' | 'whatsapp' | 'notification';

export type PlatformTab =
  | 'Destinations' | 'Services' | 'Training Programs' | 'Events'
  | 'Development & Investment' | 'Digital Library';

export type SentimentType = 'Positive' | 'Neutral' | 'Negative';
export type ConditionOperator =
  | 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'greater_or_equal'
  | 'less_or_equal' | 'contains' | 'not_contains' | 'is_empty' | 'is_not_empty';

export type LogicAction = 'show' | 'hide' | 'skip_to' | 'go_to_section' | 'end_survey';

export type QuestionCategory =
  | 'Customer Satisfaction' | 'Digital Services' | 'Events' | 'Training' | 'Destinations'
  | 'Trails' | 'Safety' | 'Staff Service' | 'General Satisfaction' | 'Payment'
  | 'Accessibility' | 'Facilities';

export type SurveyCategory =
  | 'Destinations' | 'Services' | 'Training Programs' | 'Events'
  | 'Development & Investment' | 'Digital Library' | 'Customer Satisfaction'
  | 'General Feedback' | 'Internal Survey' | 'Partner / Company Survey';

export type Role = 'Super Admin' | 'Survey Administrator' | 'Department User' | 'Viewer';
export type AccessType = 'public' | 'logged_in' | 'department' | 'user_group' | 'qr_code' | 'direct_url';

export interface SurveyCondition {
  id: string;
  sourceQuestionId: string;
  operator: ConditionOperator;
  value: string;
  action: LogicAction;
  targetId: string; // question id, section id, or '' for end_survey
}

export interface SurveySection {
  id: string;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  order: number;
}

export interface SurveyQuestion {
  id: string;
  type: QuestionType;
  text: string;
  textAr: string;
  description: string;
  descriptionAr: string;
  required: boolean;
  order: number;
  sectionId: string; // '' = no section
  options: string[];
  optionsAr: string[];
  conditions: SurveyCondition[];
  matrixRows: string[];
  matrixRowsAr: string[];
  matrixCols: string[];
  matrixColsAr: string[];
  likertScale: string[];
  likertScaleAr: string[];
  minRating: number;
  maxRating: number;
  placeholder: string;
  placeholderAr: string;
  defaultText: string; // default value
  validationRegex: string;
  validationMessage: string;
  validationMessageAr: string;
  minValue: number;
  maxValue: number;
  minChars: number;
  maxChars: number;
  minSelections: number;
  maxSelections: number;
  randomizeOptions: boolean;
  allowOther: boolean;
  code: string; // internal question code
  emojiOptions: string[];
  emojiLabels: string[];
  emojiLabelsAr: string[];
  libraryId?: string;
}

export interface SurveyAssignment {
  tabs: PlatformTab[];
  specificService: string;
  specificServiceAr: string;
  specificDestination: string;
  specificEvent: string;
  specificTraining: string;
}

// Survey response settings
export interface SurveySettings {
  acceptResponses: boolean;
  allowAnonymous: boolean;
  requireLogin: boolean;
  oneResponsePerUser: boolean;
  allowEditResponse: boolean;
  allowIncomplete: boolean;
  saveProgress: boolean;
  showProgressBar: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  accessType: AccessType;
  accessDepartment: string;
  accessUserGroup: string;
  maxResponses: number;
  startDate: string;
  endDate: string;
}

// Survey appearance
export interface SurveyAppearance {
  themeColor: string;
  backgroundPattern: string;
  headerImage: string;
  showLogo: boolean;
  showQuestionNumber: boolean;
  fontFamily: string;
  layout: 'single' | 'paginated';
  progressStyle: 'bar' | 'steps' | 'none';
  showRespondentInfo: boolean;
  thankYouPage: {
    enabled: boolean;
    message: string;
    messageAr: string;
    showResponseNumber: boolean;
    showQrCode: boolean;
    redirectUrl: string;
    redirectToSurveyId: string;
  };
}

export interface Survey {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  category: SurveyCategory;
  department: string;
  surveyType: SurveyType;
  service: string;
  destination: string;
  event: string;
  training: string;
  status: SurveyStatus;
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  questions: SurveyQuestion[];
  sections: SurveySection[];
  assignment: SurveyAssignment;
  triggers: TriggerType[];
  settings: SurveySettings;
  appearance: SurveyAppearance;
  responseCount: number;
  averageScore: number;
  completionRate: number;
  version: number;
  responseSeq: number;
  archivedAt: string;
  role: Role;
}

export interface SurveyResponse {
  id: string;
  responseNo: number;
  surveyId: string;
  surveyName: string;
  department: string;
  tab: PlatformTab;
  service: string;
  customerId: string;
  customerName: string;
  nationality: string;
  transactionId: string;
  channel: string;
  language: string;
  submittedAt: string;
  answers: SurveyAnswer[];
  totalScore: number;
  maxScore: number;
  percentageScore: number;
  sentiment: SentimentType;
  completionTime: number;
  deviceInfo: string;
  ipAddress: string;
  status: 'Complete' | 'Partial' | 'Abandoned';
  flagged: boolean;
}

export interface SurveyAnswer {
  questionId: string;
  questionText: string;
  questionType: QuestionType;
  value: string | number | string[];
  score: number;
  maxScore: number;
  sentiment?: SentimentType;
  textResponse?: string;
}

export interface QuestionLibraryItem {
  id: string;
  text: string;
  textAr: string;
  type: QuestionType;
  category: QuestionCategory;
  department: string;
  tags: string[];
  options: string[];
  optionsAr: string[];
  usageCount: number;
  averageScore: number;
  createdBy: string;
  createdAt: string;
  status: 'Active' | 'Inactive';
}

export interface SurveyTemplate {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  category: string;
  surveyType: SurveyType;
  questions: Omit<SurveyQuestion, 'id' | 'libraryId'>[];
  usageCount: number;
  createdBy: string;
  createdAt: string;
  isSystem: boolean;
}

export interface SurveyAnalytics {
  surveyId: string;
  totalResponses: number;
  completionRate: number;
  averageScore: number;
  npsScore: number;
  csatScore: number;
  cesScore: number;
  sentimentBreakdown: { positive: number; neutral: number; negative: number };
  questionAnalytics: QuestionAnalytics[];
  responseByChannel: Record<string, number>;
  responseByLanguage: Record<string, number>;
  responseByDate: Record<string, number>;
  topIssues: string[];
  topPositives: string[];
  aiInsights: AIInsight[];
}

export interface QuestionAnalytics {
  questionId: string;
  questionText: string;
  questionType: QuestionType;
  totalResponses: number;
  averageScore: number;
  distribution: Record<string, number>;
  sentiment: SentimentType;
  comments: string[];
}

export interface AIInsight {
  id: string;
  type: 'sentiment' | 'topic' | 'issue' | 'recommendation' | 'trend';
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  confidence: number;
  generatedAt: string;
  relatedQuestions: string[];
}

export interface DepartmentSurveyStats {
  department: string;
  activeSurveys: number;
  totalResponses: number;
  satisfactionRate: number;
  npsScore: number;
  averageScore: number;
  topIssue: string;
  topPositive: string;
  responseRate: number;
  trend: 'up' | 'down' | 'stable';
}

export interface AuditEntry {
  id: string;
  surveyId: string;
  user: string;
  action: string;
  date: string;
  details: string;
}

export const SURVEY_STATUS_COLORS: Record<SurveyStatus, string> = {
  Draft: '#5C7787',
  Scheduled: '#3A89B3',
  Review: '#A85622',
  Published: '#1F6E43',
  Paused: '#C46A34',
  Closed: '#B83128',
  Archived: '#787760',
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'Short Answer',
  long_text: 'Long Answer',
  single_choice: 'Single Choice',
  multiple_choice: 'Multiple Choice',
  dropdown: 'Dropdown',
  rating_1_5: 'Rating 1-5',
  rating_1_10: 'Rating 1-10',
  star_rating: 'Star Rating',
  emoji: 'Emoji Rating',
  nps: 'NPS 0-10',
  likert: 'Likert Scale',
  yes_no: 'Yes / No',
  date: 'Date',
  time: 'Time',
  number: 'Number',
  email: 'Email',
  phone: 'Phone Number',
  file_upload: 'File Upload',
  ranking: 'Ranking',
  matrix: 'Matrix/Grid',
  ces: 'CES',
  csat: 'CSAT',
  section: 'Section',
  heading: 'Heading',
  information_text: 'Information Text',
};

export const QUESTION_TYPE_ICONS: Record<QuestionType, string> = {
  short_text: '📝',
  long_text: '📄',
  single_choice: '🔘',
  multiple_choice: '☑️',
  dropdown: '▼',
  rating_1_5: '⭐',
  rating_1_10: '🔢',
  star_rating: '🌟',
  emoji: '😊',
  nps: '📈',
  likert: '📊',
  yes_no: '👍',
  date: '📅',
  time: '🕐',
  number: '🔢',
  email: '✉️',
  phone: '📞',
  file_upload: '📎',
  ranking: '🏆',
  matrix: '📊',
  ces: '📊',
  csat: '⭐',
  section: '📑',
  heading: '🏷️',
  information_text: 'ℹ️',
};

// Question types that render answer options
export const OPTION_TYPES: QuestionType[] = [
  'single_choice', 'multiple_choice', 'dropdown', 'likert', 'matrix', 'ranking',
];

// Question types that are numeric-scaled
export const SCALED_TYPES: QuestionType[] = [
  'rating_1_5', 'rating_1_10', 'star_rating', 'nps', 'csat', 'ces',
];

// Structural / non-answerable types
export const STRUCTURAL_TYPES: QuestionType[] = ['section', 'heading', 'information_text'];

export const PLATFORM_TABS: PlatformTab[] = [
  'Destinations', 'Services', 'Training Programs', 'Events', 'Development & Investment', 'Digital Library',
];

export const TRIGGER_OPTIONS: { value: TriggerType; label: string; icon: string }[] = [
  { value: 'after_completion', label: 'After Service Completion', icon: '✅' },
  { value: 'after_payment', label: 'After Payment', icon: '💳' },
  { value: 'after_certificate', label: 'After Certificate Issued', icon: '📜' },
  { value: 'after_registration', label: 'After Event Registration', icon: '📋' },
  { value: 'after_attendance', label: 'After Event Attendance', icon: '🎪' },
  { value: 'after_visit', label: 'After Destination/Trail Visit', icon: '🏔️' },
  { value: 'after_approval', label: 'After Application Approval', icon: '✔️' },
  { value: 'manual', label: 'Manual Link', icon: '🔗' },
  { value: 'qr_code', label: 'QR Code', icon: '📱' },
  { value: 'popup', label: 'Popup', icon: '💬' },
  { value: 'email', label: 'Email', icon: '📧' },
  { value: 'sms', label: 'SMS', icon: '💬' },
  { value: 'whatsapp', label: 'WhatsApp', icon: '📱' },
  { value: 'notification', label: 'Mobile Notification', icon: '🔔' },
];

export const SURVEY_TYPE_OPTIONS: SurveyType[] = [
  'Customer Satisfaction', 'Service Quality', 'Event Experience', 'Training Evaluation',
  'Destination Experience', 'Post-Service', 'General Feedback', 'Internal Survey',
  'Partner / Company Survey', 'NPS', 'CES', 'Custom',
];

export const SURVEY_CATEGORIES: SurveyCategory[] = [
  'Destinations', 'Services', 'Training Programs', 'Events', 'Development & Investment',
  'Digital Library', 'Customer Satisfaction', 'General Feedback', 'Internal Survey',
  'Partner / Company Survey',
];

export const QUESTION_CATEGORIES: QuestionCategory[] = [
  'Customer Satisfaction', 'Digital Services', 'Events', 'Training', 'Destinations',
  'Trails', 'Safety', 'Staff Service', 'General Satisfaction', 'Payment',
  'Accessibility', 'Facilities',
];

export const DEPARTMENTS_LIST = [
  'Administration', 'Finance', 'HR', 'IT', 'Marketing', 'Projects', 'Destination',
  'Exploration', 'Training', 'Services', 'Management', 'Strategy', 'Assets',
];

export const LIKERT_DEFAULTS = ['Strongly Disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly Agree'];
export const LIKERT_DEFAULTS_AR = ['أعارض بشدة', 'أعارض', 'محايد', 'أوافق', 'أوافق بشدة'];
export const EMOJI_OPTIONS = ['😍', '😊', '😐', '😟', '😠'];
export const EMOJI_LABELS = ['Excellent', 'Good', 'Average', 'Poor', 'Terrible'];
export const EMOJI_LABELS_AR = ['ممتاز', 'جيد', 'متوسط', 'ضعيف', 'سيء'];
export const ROLES: Role[] = ['Super Admin', 'Survey Administrator', 'Department User', 'Viewer'];
