import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Training menu, in its order. */
export const TRAINING_SIDEBAR_VIEWS = [
  { id: 'courses', label: 'Courses', icon: iconSvg('book') },
  { id: 'batches', label: 'Sessions & Attendance', icon: iconSvg('cal') },
  { id: 'enrollments', label: 'Enrolments', icon: iconSvg('inbox') },
  { id: 'students', label: 'Trainees', icon: iconSvg('users') },
  { id: 'trainers', label: 'Trainers', icon: iconSvg('user') },
  { id: 'assessments', label: 'Assessments', icon: iconSvg('check') },
  { id: 'certificates', label: 'Certificates', icon: iconSvg('award') },
  { id: 'competencies', label: 'Compliance & Skills', icon: iconSvg('grid') },
  { id: 'budget', label: 'Fees & Budget', icon: iconSvg('wallet') },
  { id: 'reports', label: 'Reports', icon: iconSvg('chart') },
  { id: 'settings', label: 'Settings', icon: iconSvg('settings') },
] as const;

export type TrainingPage = typeof TRAINING_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const TRAINING_OLD_VIEWS: Record<string, TrainingPage> = {
  classroom: 'batches', attendance: 'batches', practical: 'batches', logbook: 'assessments', materials: 'courses', finance: 'budget', notifications: 'reports',
};

export function trainingSidebarSection(view: string): 'dashboard' | TrainingPage {
  const page = TRAINING_OLD_VIEWS[view] || view;
  return TRAINING_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
