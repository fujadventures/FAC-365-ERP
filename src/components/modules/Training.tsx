'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useTraining, TrainingContext } from './training/shared';
import { TrainingDatasets } from './training/shared';
import * as Sh from './training/shared';

// View components
import DashboardView from './training/DashboardView';
import CoursesView from './training/CoursesView';
import EnrollmentsView from './training/EnrollmentsView';
import StudentsView from './training/StudentsView';
import TrainersView from './training/TrainersView';
import ClassroomView from './training/ClassroomView';
import PracticalView from './training/PracticalView';
import AttendanceView from './training/AttendanceView';
import LogbookView from './training/LogbookView';
import AssessmentsView from './training/AssessmentsView';
import CompetenciesView from './training/CompetenciesView';
import CertificatesView from './training/CertificatesView';
import MaterialsView from './training/MaterialsView';
import FinanceView from './training/FinanceView';
import BatchesView from './training/BatchesView';
import BudgetView from './training/BudgetView';
import ReportsView from './training/ReportsView';
import NotificationsView from './training/NotificationsView';
import SettingsView from './training/SettingsView';

export default function Training() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Sh.View>('dashboard');

  // datasets
  const courses = Sh.makeDataset<Sh.TrainingCourse>('training_courses');
  const batches = Sh.makeDataset<Sh.TrainingBatch>('training_batches');
  const students = Sh.makeDataset<Sh.Student>('training_students');
  const trainers = Sh.makeDataset<Sh.Trainer>('training_trainers');
  const enrollments = Sh.makeDataset<Sh.Enrollment>('training_enrollments');
  const classroom = Sh.makeDataset<Sh.ClassroomSession>('training_classroom_sessions');
  const practical = Sh.makeDataset<Sh.PracticalSession>('training_practical_sessions');
  const attendance = Sh.makeDataset<Sh.AttendanceRecord>('training_attendance');
  const logbook = Sh.makeDataset<Sh.LogbookEntry>('training_logbook_entries');
  const assessments = Sh.makeDataset<Sh.Assessment>('training_assessments');
  const assessmentResults = Sh.makeDataset<Sh.AssessmentResult>('training_assessment_results');
  const competencies = Sh.makeDataset<Sh.Competency>('training_competencies');
  const studentCompetencies = Sh.makeDataset<Sh.StudentCompetency>('training_student_competencies');
  const certificates = Sh.makeDataset<Sh.Certificate>('training_certificates');
  const materials = Sh.makeDataset<Sh.TrainingMaterial>('training_materials');
  const invoices = Sh.makeDataset<Sh.TrainingInvoice>('training_invoices');
  const payments = Sh.makeDataset<Sh.TrainingPayment>('training_payments');
  const expenses = Sh.makeDataset<Sh.TrainingExpense>('training_expenses');
  const budgets = Sh.makeDataset<Sh.TrainingBudget>('training_budgets');
  const notifications = Sh.makeDataset<Sh.TrainingNotification>('training_notifications');
  const auditLog = Sh.makeDataset<Sh.TrainingAuditEntry>('training_audit_log');
  const settings = Sh.makeDataset<Sh.TrainingSettings>('training_settings');

  const datasets: Sh.TrainingDatasets = {
    courses, batches, students, trainers, enrollments, classroom, practical, attendance,
    logbook, assessments, assessmentResults, competencies, studentCompetencies, certificates,
    materials, invoices, payments, expenses, budgets, notifications, auditLog, settings,
  };

  const role = currentUser?.role; const dept = currentUser?.dept;
  const ctx: Sh.TrainingCtx = {
    currentUser: currentUser ? { username: currentUser.username, name: currentUser.name, role: currentUser.role, dept: currentUser.dept } : null,
    isAdmin: Sh.canManageTraining(role, dept),
    isTrainer: dept === 'Training' || role === 'Super Admin' || role === 'Manager',
    isFinance: Sh.canFinanceTraining(role, dept),
    isManagement: role === 'Super Admin' || role === 'Manager',
    isStudent: false,
    canEdit: Sh.canManageTraining(role, dept),
    canApprove: role === 'Super Admin' || role === 'Manager' || dept === 'Training',
    canFinance: Sh.canFinanceTraining(role, dept),
  };

  const pending = Sh.countPendingApprovals(datasets);

  const navView: Sh.View = Sh.GROUPED_VIEW_PARENT[tab] ?? tab;
  const groupTabs = Sh.VIEW_GROUPS.find(g => g.tabs.some(t => t.id === tab))?.tabs ?? [];

  const renderView = () => {
    const props = { datasets, setTab } as any;
    switch (tab) {
      case 'dashboard': return <DashboardView {...props} />;
      case 'courses': return <CoursesView {...props} />;
      case 'batches': return <BatchesView {...props} />;
      case 'enrollments': return <EnrollmentsView {...props} />;
      case 'students': return <StudentsView {...props} />;
      case 'trainers': return <TrainersView {...props} />;
      case 'classroom': return <ClassroomView {...props} />;
      case 'practical': return <PracticalView {...props} />;
      case 'attendance': return <AttendanceView {...props} />;
      case 'logbook': return <LogbookView {...props} />;
      case 'assessments': return <AssessmentsView {...props} />;
      case 'competencies': return <CompetenciesView {...props} />;
      case 'certificates': return <CertificatesView {...props} />;
      case 'materials': return <MaterialsView {...props} />;
      case 'finance': return <FinanceView {...props} />;
      case 'budget': return <BudgetView {...props} />;
      case 'reports': return <ReportsView {...props} />;
      case 'notifications': return <NotificationsView {...props} />;
      case 'settings': return <SettingsView {...props} />;
      default: return <DashboardView {...props} />;
    }
  };

  return (
    <TrainingContext.Provider value={ctx}>
      <div>
        <ModuleHeader moduleId="training" />
        <div style={{ display: 'flex', gap: 20 }}>
          <nav className="module-nav">
            <div className="mn-label">Training</div>
            {Sh.VIEWS.map(v => (
              <div key={v.id} className={`mn-item${tab === v.id ? ' active' : ''}`} onClick={() => setTab(v.id)} title={v.label}>
                <span dangerouslySetInnerHTML={{ __html: v.icon }} />
                <span style={{ flex: 1 }}>{v.label}</span>
                {v.id === 'classroom' && pending > 0 && <span className="badge badge-amber" style={{ fontSize: 10 }}>{pending}</span>}
              </div>
            ))}
          </nav>
          <div style={{ flex: 1, minWidth: 0 }}>
            
            {renderView()}
          </div>
        </div>
      </div>
    </TrainingContext.Provider>
  );
}
