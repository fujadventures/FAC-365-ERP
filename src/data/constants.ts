import { hasCrossDepartmentProjectReview, hasOrganizationAccess, isMarketingManager } from '@/lib/access-policy';
import { ORGANIZATION_EVERYBODY, ORGANIZATION_MANAGERS } from '@/data/organization-navigation';
import type { NavItem } from '@/types';

const S = {
  dash: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="3" width="8" height="3" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="9" width="8" height="12" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  strategy: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  finance: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18" stroke="currentColor" stroke-width="1.8"/></svg>',
  hr: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="7.5" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" stroke-width="1.8"/><path d="M16 5.5c1.7.4 3 2 3 3.9s-1.3 3.5-3 3.9M18.5 14.5c2 .6 3.5 2.5 3.5 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  assets: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="4" width="6" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="14" width="7" height="6" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="14" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  mkt: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  it: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  dest: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>',
  explore: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  training: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 7h8M8 11h8M8 15h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  projects: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8 12h8M8 8h8M8 16h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  requests: '<svg viewBox="0 0 24 24" fill="none"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 2v6h6" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="6" width="16" height="14" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="1.8"/></svg>',
  emp: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" stroke-width="1.8"/></svg>',
  design: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="3.5" stroke="currentColor" stroke-width="1.8"/><path d="M9 3h6v2H9z" stroke="currentColor" stroke-width="1.8"/></svg>',
  kpi: '<svg viewBox="0 0 24 24" fill="none"><polygon points="12 2 15.5 8.5 22 9.5 17 14.5 18.5 21 12 17.5 5.5 21 7 14.5 2 9.5 8.5 8.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>',
  planner: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M3 9h18M8 2v3M16 2v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  adv: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 21V4h10l1.5 4H20v9H10l-1.5-4H4" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  budget: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18" stroke="currentColor" stroke-width="1.8"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="1.8"/></svg>',
  cx: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" stroke-width="1.6"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Manager Dashboard', labelAr: 'لوحة التحكم', icon: S.dash, color: '#005172', group: 'main' },
  { id: 'administration', label: 'Administration', labelAr: 'الإدارة', icon: S.admin, color: '#5F5B50', group: 'main' },

  { id: 'strategy', label: 'Strategy & Innovation', labelAr: 'الاستراتيجية', icon: S.strategy, color: '#0A3E56', group: 'main' },
  { id: 'finance', label: 'Finance & Accounts', labelAr: 'المالية والحسابات', icon: S.finance, color: '#A85622', group: 'main' },
  { id: 'hr', label: 'Human Resources', labelAr: 'الموارد البشرية', icon: S.hr, color: '#1F6E43', group: 'main', children: [
    { id: 'hr-dashboard', label: 'HR Dashboard', labelAr: 'لوحة الموارد البشرية', icon: S.hr, group: 'main' },
    { id: 'hr-employees', label: 'Employees', labelAr: 'الموظفون', icon: S.hr, group: 'main' },
    { id: 'hr-documents', label: 'Documents', labelAr: 'المستندات', icon: S.hr, group: 'main' },
    { id: 'hr-attendance', label: 'Attendance', labelAr: 'الحضور والغياب', icon: S.hr, group: 'main' },
    { id: 'hr-leave', label: 'Leave', labelAr: 'الإجازات', icon: S.hr, group: 'main' },
    { id: 'hr-requests', label: 'Requests', labelAr: 'الطلبات', icon: S.hr, group: 'main' },
    { id: 'hr-recruitment', label: 'Recruitment', labelAr: 'التوظيف', icon: S.hr, group: 'main' },
    { id: 'hr-onboarding', label: 'Onboarding', labelAr: 'الإعداد والتأهيل', icon: S.hr, group: 'main' },
    { id: 'hr-performance', label: 'Performance', labelAr: 'الأداء', icon: S.hr, group: 'main' },
    { id: 'hr-self-service', label: 'Self-Service', labelAr: 'الخدمة الذاتية', icon: S.hr, group: 'main' },
    { id: 'hr-payroll', label: 'Payroll', labelAr: 'الرواتب', icon: S.hr, group: 'main' },
    { id: 'hr-wps', label: 'Payroll & WPS', labelAr: 'حماية الأجور', icon: S.hr, group: 'main' },
    { id: 'hr-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.hr, group: 'main' },
    { id: 'hr-calendar', label: 'HR Calendar', labelAr: 'التقويم', icon: S.hr, group: 'main' },
    { id: 'hr-executive', label: 'Executive View', labelAr: 'تقارير الإدارة', icon: S.hr, group: 'main' },
    { id: 'hr-budget', label: 'HR Budget', labelAr: 'ميزانية الموارد البشرية', icon: S.hr, group: 'main' },
    { id: 'hr-users', label: 'Users', labelAr: 'المستخدمون', icon: S.hr, group: 'main' },
    { id: 'hr-settings', label: 'Settings', labelAr: 'الإعدادات', icon: S.hr, group: 'main' },
  ] },
  { id: 'assets', label: 'Asset Management', labelAr: 'إدارة الأصول', icon: S.assets, color: '#7A3B13', group: 'main' },
  { id: 'marketing', label: 'Marketing Management', labelAr: 'إدارة التسويق', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z"/><path d="M9.5 11l1.8 1.8L15 9"/></svg>', color: '#7A3B13', group: 'main', children: [
    { id: 'marketing-dashboard', label: 'Marketing Dashboard', labelAr: 'لوحة التسويق', icon: S.mkt, group: 'main' },
    { id: 'marketing-campaigns', label: 'Campaigns', labelAr: 'الحملات', icon: S.mkt, group: 'main' },
    { id: 'marketing-social', label: 'Content & Social', labelAr: 'المحتوى والتواصل', icon: S.mkt, group: 'main' },
    { id: 'marketing-inbox', label: 'Inbox & Reviews', labelAr: 'الرسائل والتقييمات', icon: S.mkt, group: 'main' },
    { id: 'marketing-audiences', label: 'Audiences & Consent', labelAr: 'الجمهور والموافقات', icon: S.mkt, group: 'main' },
    { id: 'marketing-leads', label: 'Leads', labelAr: 'العملاء المحتملون', icon: S.mkt, group: 'main' },
    { id: 'marketing-requests', label: 'Requests', labelAr: 'الطلبات', icon: S.mkt, group: 'main' },
    { id: 'marketing-gallery', label: 'Media & Brand', labelAr: 'الوسائط والهوية', icon: S.mkt, group: 'main' },
    { id: 'marketing-expenses', label: 'Spend & Budget', labelAr: 'الصرف والميزانية', icon: S.mkt, group: 'main' },
    { id: 'marketing-vendors', label: 'Partners & Influencers', labelAr: 'الشركاء والمؤثرون', icon: S.mkt, group: 'main' },
    { id: 'marketing-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.mkt, group: 'main' },
    { id: 'marketing-reports', label: 'Reports', labelAr: 'التقارير', icon: S.mkt, group: 'main' },
    { id: 'marketing-settings', label: 'Settings', labelAr: 'الإعدادات', icon: S.mkt, group: 'main' },
  ] },
  { id: 'events', label: 'Event Management', labelAr: 'إدارة الفعاليات', icon: S.mkt, color: '#7A3B13', group: 'main', children: [
    { id: 'events-dashboard', label: 'Events Dashboard', labelAr: 'لوحة الفعاليات', icon: S.mkt, group: 'main' },
    { id: 'events-all', label: 'All Events', labelAr: 'جميع الفعاليات', icon: S.mkt, group: 'main' },
    { id: 'events-workspace', label: 'Event Workspace', labelAr: 'مساحة عمل الفعالية', icon: S.mkt, group: 'main' },
    { id: 'events-requests', label: 'Requests', labelAr: 'الطلبات', icon: S.mkt, group: 'main' },
    { id: 'events-registrations', label: 'Registrations', labelAr: 'التسجيل', icon: S.mkt, group: 'main' },
    { id: 'events-venues', label: 'Venues', labelAr: 'الأماكن', icon: S.mkt, group: 'main' },
    { id: 'events-vendors', label: 'Vendors & Purchasing', labelAr: 'الموردون والمشتريات', icon: S.mkt, group: 'main' },
    { id: 'events-budget', label: 'Budget', labelAr: 'الميزانية', icon: S.mkt, group: 'main' },
    { id: 'events-safety', label: 'Safety & Permits', labelAr: 'السلامة والتصاريح', icon: S.mkt, group: 'main' },
    { id: 'events-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.mkt, group: 'main' },
    { id: 'events-reports', label: 'Reports', labelAr: 'التقارير', icon: S.mkt, group: 'main' },
    { id: 'events-settings', label: 'Settings', labelAr: 'الإعدادات', icon: S.mkt, group: 'main' },
  ] },
  { id: 'it', label: 'IT & System Admin', labelAr: 'تقنية المعلومات', icon: S.it, color: '#282313', group: 'main', children: [
    { id: 'it-dashboard', label: 'Dashboard', labelAr: 'لوحة المعلومات', icon: S.it, group: 'main' },
    { id: 'it-tickets', label: 'Tickets', labelAr: 'التذاكر', icon: S.it, group: 'main' },
    { id: 'it-projects', label: 'Projects', labelAr: 'المشاريع', icon: S.it, group: 'main' },
    { id: 'it-digital', label: 'Digital', labelAr: 'التحول الرقمي', icon: S.it, group: 'main' },
    { id: 'it-assets', label: 'Assets', labelAr: 'أصول تقنية المعلومات', icon: S.it, group: 'main' },
    { id: 'it-security', label: 'Security', labelAr: 'الأمن السيبراني', icon: S.it, group: 'main' },
    { id: 'it-requests', label: 'Requests', labelAr: 'الطلبات', icon: S.it, group: 'main' },
    { id: 'it-calendar', label: 'Calendar', labelAr: 'التقويم', icon: S.it, group: 'main' },
    { id: 'it-notifications', label: 'Notifications', labelAr: 'الإشعارات', icon: S.it, group: 'main' },
    { id: 'it-budget', label: 'My Budget', labelAr: 'ميزانيتي', icon: S.it, group: 'main' },
    { id: 'it-reports', label: 'Reports', labelAr: 'التقارير', icon: S.it, group: 'main' },
    { id: 'it-settings', label: 'Settings', labelAr: 'الإعدادات', icon: S.it, group: 'main' },
  ] },
  { id: 'destination', label: 'Destination Admin', labelAr: 'إدارة الوجهات', icon: S.dest, color: '#126B93', group: 'main', children: [
    { id: 'destination-dashboard', label: 'Dashboard', labelAr: 'لوحة التحكم', icon: S.dest, group: 'main' },
    { id: 'destination-sites', label: 'Sites', labelAr: 'المواقع', icon: S.dest, group: 'main' },
    { id: 'destination-rangers', label: 'Rangers', labelAr: 'الحراس', icon: S.dest, group: 'main' },
    { id: 'destination-incidents', label: 'Incidents', labelAr: 'الحوادث', icon: S.dest, group: 'main' },
    { id: 'destination-fines', label: 'Fines', labelAr: 'المخالفات', icon: S.dest, group: 'main' },
    { id: 'destination-inspections', label: 'Inspections', labelAr: 'التفتيش', icon: S.dest, group: 'main' },
    { id: 'destination-maintenance', label: 'Maintenance', labelAr: 'الصيانة', icon: S.dest, group: 'main' },
    { id: 'destination-facilities', label: 'Facilities & Stock', labelAr: 'المرافق والمخزون', icon: S.dest, group: 'main' },
    { id: 'destination-budget', label: 'Budget', labelAr: 'الميزانية', icon: S.dest, group: 'main' },
    { id: 'destination-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.dest, group: 'main' },
    { id: 'destination-reports', label: 'Reports', labelAr: 'التقارير', icon: S.dest, group: 'main' },
    { id: 'destination-settings', label: 'Settings', labelAr: 'الإعدادات', icon: S.dest, group: 'main' },
  ] },
  { id: 'exploration', label: 'Exploration Office', labelAr: 'مكتب الاستكشاف', icon: S.explore, color: '#C46A34', group: 'main', children: [
    { id: 'exploration-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.explore, group: 'main' },
  ] },
  { id: 'training', label: 'Training Management', labelAr: 'إدارة التدريب', icon: S.training, color: '#126B93', group: 'main', children: [
    { id: 'training-budget', label: 'Fees & Budget', labelAr: 'الرسوم والميزانية', icon: S.training, group: 'main' },
  ] },
  { id: 'projects', label: 'Project Management', labelAr: 'إدارة المشاريع', icon: S.projects, color: '#126B93', group: 'main', children: [
    { id: 'projects-myprojects', label: 'My Projects', labelAr: 'مشاريعي', icon: S.projects, group: 'main' },
    { id: 'projects-mytasks', label: 'My Tasks', labelAr: 'مهامي', icon: S.projects, group: 'main' },
    { id: 'projects-budget', label: 'Project Budget', labelAr: 'ميزانية المشروع', icon: S.projects, group: 'main' },
    { id: 'projects-approvals', label: 'Approvals', labelAr: 'الموافقات', icon: S.projects, group: 'main' },
  ] },
  { id: 'services', label: 'Services Portal', labelAr: 'بوابة الخدمات', icon: S.services, color: '#126B93', group: 'main', children: [
    { id: 'services-my-budget', label: 'My Budget', labelAr: 'ميزانيتي', icon: S.services, group: 'main' },
  ] },
  { id: 'requests', label: 'Request Management', labelAr: 'إدارة الطلبات', icon: S.requests, color: '#126B93', group: 'system' },
  { id: 'employee-strategy', label: 'My Strategy', labelAr: 'استراتيجيتي', icon: S.emp, color: '#0A3E56', group: 'system' },
  { id: 'designers', label: 'Design Studio', labelAr: 'استوديو التصميم', icon: S.design, color: '#0A3E56', group: 'system' },
  { id: 'photographers', label: 'Photography Unit', labelAr: 'وحدة التصوير', icon: S.photo, color: '#126B93', group: 'system' },
  { id: 'kpi', label: 'KPI Management', labelAr: 'إدارة المؤشرات', icon: S.kpi, color: '#282313', group: 'system' },
  { id: 'my-work-reports', label: 'My Work Reports', labelAr: 'تقاريري', icon: S.report, color: '#005172', group: 'system' },
  { id: 'my-job', label: 'My Job & KPIs', labelAr: 'وظيفتي ومؤشراتي', icon: S.budget, color: '#005172', group: 'system' },
  { id: 'my-training', label: 'My Training', labelAr: 'تدريبي', icon: S.training, color: '#005172', group: 'system' },
  { id: 'my-budget', label: 'My Budget', labelAr: 'ميزانيتي', icon: S.budget, color: '#A85622', group: 'system' },
  { id: 'employee-grievances', label: 'Employee Grievances', labelAr: 'تظلمات الموظفين', icon: S.requests, color: '#005172', group: 'system' },
  { id: 'hr-announcements', label: 'HR Announcements', labelAr: 'إعلانات الموارد البشرية', icon: S.report, color: '#005172', group: 'system' },
  { id: 'planner', label: 'My Tasks & Daily Work', labelAr: 'مهامي والعمل اليومي', icon: S.planner, color: '#005172', group: 'system' },
  { id: 'journeys', label: 'My Journeys', labelAr: 'رحلاتي', icon: S.report, color: '#005172', group: 'system' },
  { id: 'calendar', label: 'My Calendar', labelAr: 'تقويمي', icon: S.planner, color: '#005172', group: 'system' },
  { id: 'notifications', label: 'Announcements & Alerts', labelAr: 'الإعلانات والتنبيهات', icon: S.report, color: '#005172', group: 'system' },
  { id: 'procurement', label: 'Procurement', labelAr: 'المشتريات', icon: S.finance, color: '#A85622', group: 'system' },
  { id: 'accounting', label: 'Accounting', labelAr: 'المحاسبة', icon: S.finance, color: '#1F6E43', group: 'system' },
  { id: 'lpo-system', label: 'LPO System', labelAr: 'نظام أمر الشراء', icon: S.finance, color: '#A85622', group: 'system' },
  { id: 'client-experience', label: 'Customer Experience', labelAr: 'تجربة العملاء', icon: S.cx, color: '#126B93', group: 'system' },
  { id: 'reports', label: 'Reports & Analytics', labelAr: 'التقارير والتحليلات', icon: S.report, color: '#126B93', group: 'system' },
  { id: 'employee-management', label: 'Employee Management', labelAr: 'إدارة الموظفين', icon: S.hr, color: '#1F6E43', group: 'system' },
  { id: 'budget-management', label: 'Budget Control', labelAr: 'مراقبة الميزانية', icon: S.budget, color: '#A85622', group: 'system' },
  { id: 'device-management', label: 'Device Management', labelAr: 'إدارة الأجهزة', icon: S.it, color: '#282313', group: 'system' },
  { id: 'help-desk', label: 'Help Desk', labelAr: 'مكتب المساعدة', icon: S.services, color: '#5F5B50', group: 'system' },
  { id: 'document-management', label: 'Documents', labelAr: 'إدارة المستندات', icon: S.requests, color: '#126B93', group: 'system' },
  { id: 'official-letters', label: 'Official Letters', labelAr: 'الرسائل الرسمية', icon: S.admin, color: '#A32A22', group: 'system' },
  { id: 'approvals-inbox', label: 'My Approvals', labelAr: 'موافقاتي', icon: S.requests, color: '#005172', group: 'system' },
  { id: 'delegations', label: 'Delegations', labelAr: 'التفويضات', icon: S.requests, color: '#005172', group: 'system' },
  { id: 'services-catalogue', label: 'Service Catalogue', labelAr: 'دليل الخدمات', icon: S.services, color: '#005172', group: 'system' },
  { id: 'department-status', label: 'Department Status', labelAr: 'حالة الإدارات', icon: S.kpi, color: '#005172', group: 'system' },
  { id: 'admin-panel', label: 'Admin Panel', labelAr: 'لوحة الإدارة', icon: S.admin, color: '#005172', group: 'system' },
  { id: 'vat', label: 'VAT Compliance', labelAr: 'الامتثال لضريبة القيمة المضافة', icon: S.finance, color: '#A85622', group: 'system' },
  { id: 'payroll', label: 'Payroll & WPS', labelAr: 'الرواتب ونظام حماية الأجور', icon: S.hr, color: '#1F6E43', group: 'system' },
  { id: 'crm', label: 'CRM Pipeline', labelAr: 'إدارة علاقات العملاء', icon: S.mkt, color: '#7A3B13', group: 'system' },
];

export const DEPT_COLORS: Record<string, string> = {
  Management: '#A85622',
  Finance: '#1F6E43',
  Marketing: '#7A3B13',
  Rangers: '#282313',
  Training: '#005172',
  Permits: '#C46A34',
  IT: '#282313',
  Projects: '#A32A22',
  Strategy: '#0A3E56',
  Assets: '#126B93',
  Support: '#5F5B50',
  Administration: '#5F5B50',
  Exploration: '#C46A34',
  Designers: '#7A3B13',
  Photographers: '#B8AD72',
  Services: '#1F6E43',
  Destination: '#126B93',
  HR: '#1F6E43',
};

export const ACCESS_LVLS: Record<string, string> = {
  admin: 'Full Access',
  edit: 'Edit',
  view: 'View Only',
  none: 'No Access',
};

export const MODULE_ICONS: Record<string, string> = {
  dashboard: S.dash, finance: S.finance, hr: S.hr, marketing: S.mkt,
  training: S.training, assets: S.assets, projects: S.projects,
  destination: S.dest, strategy: S.strategy, it: S.it,
  requests: S.requests, services: S.services, adventure: S.adv,
  admin: S.admin, 'employee-strategy': S.emp,
  'client-experience': S.cx,
};

export const DEPT_TO_MODULE: Record<string, string> = {
  Administration: 'administration',
  Strategy: 'strategy',
  Finance: 'finance',
  Marketing: 'marketing',
  IT: 'it',
  Projects: 'projects',
  Training: 'training',
  Assets: 'assets',
  'Asset Management': 'assets',
  Destination: 'destination',
  Exploration: 'exploration',
  Services: 'services',
  Support: 'support',
  Permits: 'services',
  Rangers: 'destination',
  Management: 'administration',
  HR: 'hr',
  'Human Resources': 'hr',
  Designers: 'designers',
  Photographers: 'photographers',
  KPI: 'kpi',
  Maintenance: 'assets',
  Procurement: 'procurement',
  Accounting: 'accounting',
  'Customer Experience': 'client-experience',
  /* Event staff open their own Event Management door - never Marketing. */
  Events: 'events',
  'Event Management': 'events',
  'Event Coordination': 'events',
};

// Personal workspace: available to every employee regardless of department.
// Department screens are granted only through DEPT_TO_MODULE so an employee
// never sees another department's module door. Company-wide reporting stays
// with Manager / Super Admin.
const EMPLOYEE_BASE_MODULES = [
  'dashboard', 'requests', 'employee-strategy', 'kpi',
  'my-work-reports', 'my-job', 'planner', 'journeys', 'calendar', 'notifications', 'my-budget', 'employee-grievances', 'hr-announcements',
  'hr-self-service', // My HR & Pay: the person's own record only.
  'my-training', // Own courses and certificates, and the answers managers and trainers give.
  'events-requests', // Every department may propose an event.
  'approvals-inbox', 'delegations', 'services-catalogue', // Anybody may cover for somebody, or be given one approval.
];

/** Personal workspace plus the user's own department screen. */
function getDepartmentModules(dept: string): string[] {
  const modules = [...EMPLOYEE_BASE_MODULES];
  const deptModule = DEPT_TO_MODULE[dept];
  if (deptModule) {
    modules.push(deptModule);
    // Sub-navigation ids of the department module (children are deep-linkable).
    const parent = NAV_ITEMS.find(n => n.id === deptModule);
    for (const c of parent?.children ?? []) modules.push(c.id);
  }
  return [...new Set(modules)];
}

/**
 * Department managers are department managers, not
 * organisation managers: they get their finance screens (and personal
 * workspace) but never another department's modules. The organisation manager
 * and Super Admin keep company-wide access.
 */
export function getAllowedModules(dept: string, role: string): string[] {
  const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.flatMap(c => [c.id, ...(c.children?.map(gc => gc.id) ?? [])]) ?? [])]);
  if (hasOrganizationAccess({role,dept})) return allIds;
  // Finance managers are department-scoped: Finance only, never the
  // organisation dashboard or another department's screens.
  const financeManager = role === 'Manager' && dept === 'Finance';
  const modules = financeManager
    ? ['finance', 'planner', 'journeys', 'calendar', 'notifications', 'my-work-reports', 'hr-self-service', 'my-job', 'employee-grievances', 'hr-announcements', ...ORGANIZATION_EVERYBODY, 'my-training', 'events-requests']
    : getDepartmentModules(dept);
  // Department managers see the budgets, status and reports of their own department; the server decides which rows.
  if (role === 'Manager') modules.push(...ORGANIZATION_MANAGERS);
  const hasDepartmentModule = modules.some(id => id !== 'dashboard' && !EMPLOYEE_BASE_MODULES.includes(id));
  if (!financeManager && hasDepartmentModule) {
    if (!modules.includes('projects-mytasks')) modules.push('projects-mytasks');
    if (!modules.includes('projects-approvals') && (role === 'Manager' || hasCrossDepartmentProjectReview({ dept }))) modules.push('projects-approvals');
  }
  // Finance gates a project budget without owning the Projects workspace, so the
  // screen must be reachable for a Finance manager too (mirrors canSee() on
  // /api/projects/finance).
  if (!modules.includes('projects-budget') && ['Finance', 'Accounting'].includes(dept)) modules.push('projects-budget');
  // Finance signs the larger campaigns and new Marketing money without owning Marketing.
  if (!modules.includes('marketing-approvals') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('marketing-approvals');
  // Event budgets, purchases and cash advances pass through Finance as well.
  if (!modules.includes('events-approvals') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('events-approvals');
  // Finance checks a Destinations budget change before the Main Manager signs it.
  if (!modules.includes('destination-approvals') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('destination-approvals');
  // Finance signs a transfer between Training budget lines before the Main Manager.
  if (!modules.includes('training-budget') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('training-budget');
  // Finance signs mission budgets, equipment and budget transfers of Exploration.
  if (!modules.includes('exploration-approvals') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('exploration-approvals');
  // Finance signs budget transfers and refunds of Services.
  if (!modules.includes('services-my-budget') && role === 'Manager' && ['Finance', 'Accounting'].includes(dept)) modules.push('services-my-budget');
  if (modules.includes('events') || isMarketingManager({ role, dept })) {
    /* Event Management belongs to the event department. Marketing is not an
       event workspace: its manager is reached only because the event approval
       chain names the Marketing Manager as a signing seat. */
    if (!modules.includes('events')) modules.push('events');
    const eventsParent = NAV_ITEMS.find(n => n.id === 'events');
    for (const c of eventsParent?.children ?? []) if (!modules.includes(c.id)) modules.push(c.id);
  }
  return modules;
}

export function findNavItem(id: string): NavItem | null {
  for (const item of NAV_ITEMS) {
    if (item.id === id) return item;
    if (item.children) {
      const child = item.children.find(c => c.id === id);
      if (child) return { ...item, ...child, color: item.color, group: item.group };
    }
  }
  return null;
}

export const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  finance: 'Finance',
  hr: 'HR',
  marketing: 'Marketing',
  training: 'Training',
  assets: 'Assets',
  projects: 'Projects',
  destination: 'Destination',
  strategy: 'Strategy',
  it: 'IT',
  requests: 'Requests',
  services: 'Services Portal',
  admin: 'Admin',
  'employee-strategy': 'My Strategy',
  kpi: 'KPI Management',
  planner: 'My Tasks & Daily Work',
  journeys: 'My Journeys',
  calendar: 'My Calendar',
  notifications: 'Announcements & Alerts',
  'my-work-reports': 'My Work Reports',
  'my-job': 'My Job & KPIs',
  'my-training': 'My Training',
  reports: 'Reports',
  procurement: 'Procurement',
  accounting: 'Accounting',
  'lpo-system': 'LPO System',
  'client-experience': 'Customer Experience',
};

export const ASSET_CATS = [
  'IT Equipment', 'Vehicles', 'Hiking & Climbing', 'Safety & Medical',
  'Office Furniture', 'Outdoor & Camping', 'Tools & Machinery',
  'Furniture & Fixtures', 'Sporting Goods', 'Other',
];

export const ASSET_SUBCATS: Record<string, string[]> = {
  'IT Equipment': ['Servers', 'Workstations', 'Networking', 'Peripherals', 'Software'],
  Vehicles: ['4x4', 'ATV', 'Utility', 'Boat'],
  'Hiking & Climbing': ['Ropes', 'Harnesses', 'Carabiners', 'Helmets', 'Trekking Poles'],
  'Safety & Medical': ['First Aid', 'Fire Safety', 'PPE', 'AED'],
  'Office Furniture': ['Desks', 'Chairs', 'Cabinets', 'Lighting'],
  'Outdoor & Camping': ['Tents', 'Sleeping Bags', 'Camp Stoves', 'Coolers'],
  'Tools & Machinery': ['Power Tools', 'Hand Tools', 'Generators', 'Pumps'],
  'Furniture & Fixtures': ['Sofas', 'Tables', 'Shelving', 'Decor'],
  'Sporting Goods': ['Bikes', 'Kayaks', 'Paddle Boards', 'Fitness'],
  Other: ['General'],
};

export const ASSET_LOCS = [
  'Store Room A', 'Store Room B', 'IT Lab', 'Ranger Base', 'Admin Office',
  'Marketing Office', 'Training Centre', 'Vehicle Bay', 'Camping Store',
  'Water Sports Shed', 'Climbing Gear Room', 'First Aid Station',
];

export const PROJECT_STATUSES = ['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled'];
export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
