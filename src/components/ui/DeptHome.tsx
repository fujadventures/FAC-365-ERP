'use client';

import DeptDashboard, { type QuickAction } from './DeptDashboard';

/** Per-department settings for the shared dashboard: quick actions open the
    department's own pages, and with ?add=1 their empty form; request codes match ERPRequest.targetDept. */
const L = (en: string, ar: string) => ({ en, ar });
export const DEPT_HOME: Record<string, { actions: QuickAction[]; requestDepts: string[]; approvalsGo?: string }> = {
  assets: {
    requestDepts: ['assets', 'asset management'],
    approvalsGo: '/assets/approvals',
    actions: [
      { label: L('Register asset', 'تسجيل أصل'), icon: 'plus', go: '/assets/register?add=1' },
      { label: L('Asset requests', 'طلبات الأصول'), icon: 'inbox', go: '/assets/requests' },
      { label: L('Work orders', 'أوامر العمل'), icon: 'wrench', go: '/assets/work-orders' },
      { label: L('Maintenance', 'الصيانة'), icon: 'cal', go: '/assets/maintenance' },
      { label: L('Disposal', 'الاستبعاد'), icon: 'trash', go: '/assets/disposal' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/assets/reports' },
    ],
  },
  events: {
    requestDepts: ['events', 'event management'], approvalsGo: '/events/approvals',
    actions: [
      { label: L('New event', 'فعالية جديدة'), icon: 'plus', go: '/events/all?add=1' },
      { label: L('Planning', 'التخطيط'), icon: 'list', go: '/events/workspace' },
      { label: L('Approvals', 'الاعتمادات'), icon: 'inbox', go: '/events/approvals' },
      { label: L('Event finance', 'مالية الفعاليات'), icon: 'cash', go: '/finance/event-finance' },
      { label: L('Calendar', 'التقويم'), icon: 'cal', go: '/events/all?view=calendar' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/events/reports' },
    ],
  },
  hr: {
    requestDepts: ['hr', 'human resources'], approvalsGo: '/hr/approvals',
    actions: [
      { label: L('Employees', 'الموظفون'), icon: 'users', go: '/hr/employees' },
      { label: L('New leave', 'إجازة جديدة'), icon: 'cal', go: '/hr/leave?add=1' },
      { label: L('Attendance', 'الحضور'), icon: 'check', go: '/hr/attendance' },
      { label: L('Recruitment', 'التوظيف'), icon: 'user', go: '/hr/recruitment' },
      { label: L('HR requests', 'طلبات الموارد البشرية'), icon: 'inbox', go: '/hr/requests' },
      { label: L('Payroll', 'الرواتب'), icon: 'cash', go: '/hr/payroll' },
    ],
  },
  finance: {
    requestDepts: ['finance', 'accounting', 'procurement'], approvalsGo: '/finance/approvals',
    actions: [
      { label: L('Purchase request', 'طلب شراء'), icon: 'plus', go: '/finance/purchase-requests?add=1' },
      { label: L('Purchase orders', 'أوامر الشراء'), icon: 'file', go: '/finance/lpos' },
      { label: L('Payables', 'الدائنون'), icon: 'cash', go: '/finance/payables' },
      { label: L('Budgets', 'الميزانيات'), icon: 'swap', go: '/finance/budget' },
      { label: L('Banking', 'البنوك'), icon: 'layers', go: '/finance/banking' },
      { label: L('Statements', 'القوائم المالية'), icon: 'chart', go: '/finance/statements' },
    ],
  },
  administration: {
    requestDepts: ['administration'], approvalsGo: '/administration/approvals',
    actions: [
      { label: L('Official letter', 'خطاب رسمي'), icon: 'mail', go: '/administration/fac-official?add=1' },
      { label: L('Outgoing letters', 'الخطابات الصادرة'), icon: 'file', go: '/administration/outgoing-letters' },
      { label: L('Incoming', 'الوارد'), icon: 'inbox', go: '/administration/incoming' },
      { label: L('Meetings', 'الاجتماعات'), icon: 'users', go: '/administration/meetings' },
      { label: L('Approvals', 'الاعتمادات'), icon: 'check', go: '/administration/approvals' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/administration/reports' },
    ],
  },
  projects: {
    requestDepts: ['projects', 'project management'], approvalsGo: 'projects-approvals',
    actions: [
      { label: L('New project request', 'طلب مشروع جديد'), icon: 'plus', go: '/projects/projects?add=1' },
      { label: L('My tasks', 'مهامي'), icon: 'check', go: 'projects-mytasks' },
      { label: L('Gantt', 'مخطط جانت'), icon: 'list', go: '/projects/gantt' },
      { label: L('Approvals', 'الاعتمادات'), icon: 'inbox', go: 'projects-approvals' },
      { label: L('Project budget', 'ميزانية المشاريع'), icon: 'cash', go: 'projects-budget' },
      { label: L('Risks', 'المخاطر'), icon: 'alert', go: '/projects/risks' },
    ],
  },
  it: {
    requestDepts: ['it', 'ict'], approvalsGo: 'approvals-inbox',
    actions: [
      { label: L('New ticket', 'تذكرة جديدة'), icon: 'ticket', go: '/it/tickets?add=1' },
      { label: L('IT requests', 'طلبات التقنية'), icon: 'inbox', go: '/it/requests' },
      { label: L('IT equipment', 'المعدات التقنية'), icon: 'box', go: '/it/assets' },
      { label: L('Security and access', 'الأمن والصلاحيات'), icon: 'shield', go: '/it/security' },
      { label: L('Changes', 'التغييرات'), icon: 'swap', go: '/it/changes' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/it/reports' },
    ],
  },
  marketing: {
    requestDepts: ['marketing', 'design', 'designers'], approvalsGo: 'marketing-approvals',
    actions: [
      { label: L('New campaign', 'حملة جديدة'), icon: 'flag', go: '/marketing/campaigns?add=1' },
      { label: L('Requests', 'الطلبات'), icon: 'inbox', go: 'marketing-requests' },
      { label: L('Content & Social', 'المحتوى والتواصل'), icon: 'users', go: 'marketing-social' },
      { label: L('Spend & Budget', 'الصرف والميزانية'), icon: 'cash', go: 'marketing-expenses' },
      { label: L('Media & Brand', 'الوسائط والهوية'), icon: 'image', go: 'marketing-gallery' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: 'marketing-reports' },
    ],
  },
  services: {
    requestDepts: ['services', 'permits'], approvalsGo: 'approvals-inbox',
    actions: [
      { label: L('New permit', 'تصريح جديد'), icon: 'file', go: '/services/permits?add=1' },
      { label: L('Inspections', 'التفتيش'), icon: 'check', go: '/services/inspections' },
      { label: L('Guides', 'المرشدون'), icon: 'user', go: '/services/guides' },
      { label: L('Operators', 'المشغلون'), icon: 'layers', go: '/services/tourism' },
      { label: L('Gov requests', 'الطلبات الحكومية'), icon: 'inbox', go: '/services/government' },
      { label: L('Complaints', 'الشكاوى'), icon: 'alert', go: '/services/complaints' },
    ],
  },
  destination: {
    requestDepts: ['destination', 'rangers'], approvalsGo: 'approvals-inbox',
    actions: [
      { label: L('Sites', 'المواقع'), icon: 'map', go: 'destination-sites' },
      { label: L('Log incident', 'تسجيل حادث'), icon: 'alert', go: '/destination/incidents?add=1' },
      { label: L('Inspections', 'التفتيش'), icon: 'check', go: 'destination-inspections' },
      { label: L('Fines', 'المخالفات'), icon: 'cash', go: 'destination-fines' },
      { label: L('Rangers', 'الحراس'), icon: 'shield', go: 'destination-rangers' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: 'destination-reports' },
    ],
  },
  exploration: {
    requestDepts: ['exploration'], approvalsGo: '/exploration/approvals',
    actions: [
      { label: L('Plan expedition', 'تخطيط مهمة'), icon: 'compass', go: '/exploration/missions?add=1' },
      { label: L('Sites', 'المواقع'), icon: 'map', go: '/exploration/sites' },
      { label: L('Heritage finds', 'المكتشفات التراثية'), icon: 'image', go: '/exploration/petroglyphs' },
      { label: L('Team', 'الفريق'), icon: 'users', go: '/exploration/team' },
      { label: L('Check-ins', 'تسجيل الوصول'), icon: 'cal', go: '/exploration/tracking' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/exploration/reports' },
    ],
  },
  strategy: {
    requestDepts: ['strategy'], approvalsGo: 'approvals-inbox',
    actions: [
      { label: L('Strategic goals', 'الأهداف الاستراتيجية'), icon: 'target', go: '/strategy/goals' },
      { label: L('Initiatives', 'المبادرات'), icon: 'flag', go: '/strategy/initiatives' },
      { label: L('Indicators', 'المؤشرات'), icon: 'chart', go: '/strategy/kpis-strategic' },
      { label: L('Enter readings', 'إدخال القراءات'), icon: 'plus', go: '/strategy/kpis-enter-readings?add=1' },
      { label: L('Risks and actions', 'المخاطر والإجراءات'), icon: 'alert', go: '/strategy/risks' },
      { label: L('Reports', 'التقارير'), icon: 'chart', go: '/strategy/reports' },
    ],
  },
  training: {
    requestDepts: ['training'], approvalsGo: 'approvals-inbox',
    actions: [
      { label: L('Courses', 'الدورات'), icon: 'book', go: '/training/courses' },
      { label: L('Sessions', 'الجلسات'), icon: 'layers', go: '/training/batches' },
      { label: L('Trainees', 'المتدربون'), icon: 'users', go: '/training/students' },
      { label: L('Nominate employee', 'ترشيح موظف'), icon: 'plus', go: '/training/enrollments?add=1' },
      { label: L('Certificates', 'الشهادات'), icon: 'check', go: '/training/certificates' },
      { label: L('Assessments', 'التقييمات'), icon: 'check', go: '/training/assessments' },
    ],
  },
};

/** ?legacy=1 keeps each department's previous dashboard reachable. */
export const isLegacyView = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('legacy') === '1';

export default function DeptHome({ id }: { id: string }) {
  const c = DEPT_HOME[id];
  if (!c) return null;
  return <DeptDashboard dept={id} actions={c.actions} requestDepts={c.requestDepts} approvalsGo={c.approvalsGo} />;
}
