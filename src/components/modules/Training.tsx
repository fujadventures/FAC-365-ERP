'use client';

import type { ComponentType } from 'react';
import DeptHome from '@/components/ui/DeptHome';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useERP } from '@/context/ERPContext';
import { TRAINING_OLD_VIEWS, type TrainingPage } from '@/data/training-navigation';
import { useModuleView } from '@/lib/use-module-view';
import AssessmentsV2 from './training/AssessmentsV2';
import BudgetV2 from './training/BudgetV2';
import CertificatesV2 from './training/CertificatesV2';
import CoursesV2 from './training/CoursesV2';
import EnrolmentsV2 from './training/EnrolmentsV2';
import ReportsV2 from './training/ReportsV2';
import SessionsV2 from './training/SessionsV2';
import SettingsV2 from './training/SettingsV2';
import SkillsV2 from './training/SkillsV2';
import TraineesV2 from './training/TraineesV2';
import TrainersV2 from './training/TrainersV2';

/* Training: the dashboard and the approved inner pages. Each page brings its own header. */

const PAGES: Record<TrainingPage, ComponentType> = {
  courses: CoursesV2, batches: SessionsV2, enrollments: EnrolmentsV2, students: TraineesV2, trainers: TrainersV2, assessments: AssessmentsV2,
  certificates: CertificatesV2, competencies: SkillsV2, budget: BudgetV2, reports: ReportsV2, settings: SettingsV2,
};
type View = 'dashboard' | TrainingPage;

const VIEWS = (['dashboard', ...Object.keys(PAGES)] as View[]).map(id => ({ id }));
export const VIEW_MAP: Record<string, View> = {
  training: 'dashboard',
  ...Object.fromEntries(VIEWS.map(({ id }) => ['training-' + id, id])),
  ...Object.fromEntries(Object.entries(TRAINING_OLD_VIEWS).map(([old, page]) => ['training-' + old, page])),
};

export default function Training() {
  const activeModule = useERP().activeModule as string;
  const [view] = useModuleView<View>('training', 'dashboard', VIEWS, undefined, VIEW_MAP[activeModule] || 'dashboard', VIEW_MAP);
  if (view === 'dashboard') return <div className="module-content"><ModuleHeader moduleId="training" display /><DeptHome id="training" /></div>;
  const Page = PAGES[view];
  return <div className="module-content"><Page /></div>;
}
