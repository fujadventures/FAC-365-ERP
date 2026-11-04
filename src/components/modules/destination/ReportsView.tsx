'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Modal, formatMoney, shortMoney,
  toNum, today, addDays, daysUntil, pct, printReport, downloadCsv,
  COST_CATEGORIES,
} from './shared';
import type { DestinationDatasets, View, DestinationCtx } from './shared';

/* ────────────────────────────────────────────────────────────────────────────
 * Reports & Analytics
 *
 * Every report is derived from live ERP/destination records at render time.
 * Nothing is fabricated: a report with no matching records renders an empty
 * state. Money figures reconcile with the Finance ledger and the shared asset
 * register. Filters, totals, CSV, print and drill-down are all wired.
 * ──────────────────────────────────────────────────────────────────────────── */

type ReportRow = Record<string, string | number>;

interface Column {
  key: string;
  label: string;
  money?: boolean;
  total?: boolean;
}

interface ReportDef {
  id: string;
  title: string;
  group: string;
  description: string;
  view: View;
  columns: Column[];
  build: (d: DestinationDatasets, assets: DestinationCtx['assets']) => ReportRow[];
}

const round2 = (n: number): number => Math.round((toNum(n) || 0) * 100) / 100;
const pctLabel = (a: number, b: number): string => (b > 0 ? `${pct(a, b)}%` : '—');

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  rows.forEach(r => {
    const k = key(r) || '—';
    m.set(k, [...(m.get(k) || []), r]);
  });
  return m;
}

export const REPORTS: ReportDef[] = [
  {
    id: 'destination-register', title: 'Destination Register', group: 'Destinations', view: 'destinations',
    description: 'Master list of destinations with classification, region, condition and operating constraints.',
    columns: [
      { key: 'destNo', label: 'No.' }, { key: 'name', label: 'Destination' }, { key: 'category', label: 'Category' },
      { key: 'type', label: 'Type' }, { key: 'region', label: 'Region' }, { key: 'manager', label: 'Manager' },
      { key: 'status', label: 'Status' }, { key: 'condition', label: 'Condition' },
      { key: 'visitorCapacity', label: 'Capacity', total: true }, { key: 'openRisks', label: 'Open risks', total: true },
      { key: 'cumulativeCosts', label: 'Cumulative cost', money: true, total: true },
    ],
    build: d => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.id, __date: x.createdDate, destNo: x.destNo, name: x.name, category: x.category, type: x.type,
      region: x.region, manager: x.manager, status: x.status, condition: x.condition,
      visitorCapacity: toNum(x.visitorCapacity), openRisks: toNum(x.openRisks), cumulativeCosts: round2(toNum(x.cumulativeCosts)),
    })),
  },
  {
    id: 'destination-condition', title: 'Destination Condition & Risk', group: 'Destinations', view: 'destinations',
    description: 'Condition rating, inspection recency, next maintenance and open risk exposure per destination.',
    columns: [
      { key: 'name', label: 'Destination' }, { key: 'condition', label: 'Condition' }, { key: 'status', label: 'Status' },
      { key: 'lastInspection', label: 'Last inspection' }, { key: 'nextMaintenance', label: 'Next maintenance' },
      { key: 'openRisks', label: 'Open risks', total: true }, { key: 'operationalRestrictions', label: 'Restrictions' },
    ],
    build: d => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.id, __date: x.lastInspection || x.updatedDate, name: x.name, condition: x.condition, status: x.status,
      lastInspection: x.lastInspection || '—', nextMaintenance: x.nextMaintenance || '—',
      openRisks: toNum(x.openRisks), operationalRestrictions: x.operationalRestrictions || 'None',
    })),
  },
  {
    id: 'maintenance-requests', title: 'Maintenance Request Log', group: 'Maintenance', view: 'maintenance',
    description: 'Every request raised, its priority, safety/operational impact and current workflow state.',
    columns: [
      { key: 'requestNo', label: 'Request' }, { key: 'destName', label: 'Destination' }, { key: 'category', label: 'Category' },
      { key: 'priority', label: 'Priority' }, { key: 'severity', label: 'Severity' }, { key: 'safetyImpact', label: 'Safety' },
      { key: 'status', label: 'Status' }, { key: 'requestDate', label: 'Raised' },
      { key: 'estimatedCost', label: 'Estimate', money: true, total: true },
    ],
    build: d => d.requests.rows.map(x => ({
      __dest: x.destId, __date: x.requestDate, requestNo: x.requestNo, destName: x.destName, category: x.category,
      priority: x.priority, severity: x.severity, safetyImpact: x.safetyImpact, status: x.status,
      requestDate: x.requestDate, estimatedCost: round2(toNum(x.estimatedCost)),
    })),
  },
  {
    id: 'work-orders', title: 'Work Order Register', group: 'Maintenance', view: 'maintenance',
    description: 'All work orders with assignment, schedule, type and current status.',
    columns: [
      { key: 'workOrderNo', label: 'WO' }, { key: 'destName', label: 'Destination' }, { key: 'maintenanceType', label: 'Type' },
      { key: 'priority', label: 'Priority' }, { key: 'assignedTo', label: 'Assigned' }, { key: 'scheduledStart', label: 'Start' },
      { key: 'scheduledEnd', label: 'Target end' }, { key: 'status', label: 'Status' }, { key: 'actualCost', label: 'Actual cost', money: true, total: true },
    ],
    build: d => d.workOrders.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.destId, __date: x.scheduledStart || x.createdDate, workOrderNo: x.workOrderNo, destName: x.destName,
      maintenanceType: x.maintenanceType || '—', priority: x.priority, assignedTo: x.assignedTo || '—',
      scheduledStart: x.scheduledStart || '—', scheduledEnd: x.scheduledEnd || '—', status: x.status,
      actualCost: round2(toNum(x.actualCost)),
    })),
  },
  {
    id: 'wo-cost-variance', title: 'Work Order Cost & Variance', group: 'Maintenance', view: 'finance',
    description: 'Estimated vs approved vs actual cost per work order, with variance and closure state.',
    columns: [
      { key: 'workOrderNo', label: 'WO' }, { key: 'destName', label: 'Destination' },
      { key: 'estimatedCost', label: 'Estimate', money: true, total: true }, { key: 'approvedCost', label: 'Approved', money: true, total: true },
      { key: 'actualCost', label: 'Actual', money: true, total: true }, { key: 'variance', label: 'Variance', money: true, total: true },
      { key: 'variancePct', label: 'Variance %' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.workOrders.rows.filter(x => !Number(x.softDeleted || 0)).map(x => {
      const actual = toNum(x.actualCost);
      const estimate = toNum(x.estimatedCost);
      return {
        __dest: x.destId, __date: x.actualEnd || x.createdDate, workOrderNo: x.workOrderNo, destName: x.destName,
        estimatedCost: round2(estimate), approvedCost: round2(toNum(x.approvedCost)), actualCost: round2(actual),
        variance: round2(actual - estimate), variancePct: estimate > 0 ? `${Math.round(((actual - estimate) / estimate) * 100)}%` : '—',
        status: x.status,
      };
    }),
  },
  {
    id: 'wo-labour-breakdown', title: 'Work Order Labour & Charges', group: 'Maintenance', view: 'finance',
    description: 'Labour hours, contractor charges and transport costs captured against each work order.',
    columns: [
      { key: 'workOrderNo', label: 'WO' }, { key: 'destName', label: 'Destination' },
      { key: 'labourHours', label: 'Labour hrs', total: true }, { key: 'contractorCharges', label: 'Contractor', money: true, total: true },
      { key: 'transportCosts', label: 'Transport', money: true, total: true }, { key: 'actualCost', label: 'Actual', money: true, total: true },
      { key: 'status', label: 'Status' },
    ],
    build: d => d.workOrders.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.destId, __date: x.actualEnd || x.createdDate, workOrderNo: x.workOrderNo, destName: x.destName,
      labourHours: round2(toNum(x.labourHours)), contractorCharges: round2(toNum(x.contractorCharges)),
      transportCosts: round2(toNum(x.transportCosts)), actualCost: round2(toNum(x.actualCost)), status: x.status,
    })),
  },
  {
    id: 'preventive-compliance', title: 'Preventive Maintenance Compliance', group: 'Maintenance', view: 'maintenance',
    description: 'Recurring schedules with last completion, next due date and overdue flag.',
    columns: [
      { key: 'scheduleNo', label: 'Schedule' }, { key: 'destName', label: 'Destination' }, { key: 'checklist', label: 'Task' },
      { key: 'frequency', label: 'Frequency' }, { key: 'lastCompletion', label: 'Last done' }, { key: 'nextDue', label: 'Next due' },
      { key: 'overdue', label: 'Overdue' }, { key: 'responsibleTeam', label: 'Team' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.schedules.rows.map(x => ({
      __dest: x.destId, __date: x.nextDue, scheduleNo: x.scheduleNo, destName: x.destName,
      checklist: String(x.checklist || '').slice(0, 70), frequency: x.frequency, lastCompletion: x.lastCompletion || '—',
      nextDue: x.nextDue || '—', overdue: Number(x.overdue || 0) ? 'YES' : 'No', responsibleTeam: x.responsibleTeam,
      status: x.status,
    })),
  },
  {
    id: 'overdue-maintenance', title: 'Overdue Maintenance', group: 'Maintenance', view: 'maintenance',
    description: 'Open work orders and schedules past their target date, ranked by days overdue.',
    columns: [
      { key: 'workOrderNo', label: 'WO' }, { key: 'destName', label: 'Destination' }, { key: 'assignedTo', label: 'Assigned' },
      { key: 'scheduledEnd', label: 'Target end' }, { key: 'daysOverdue', label: 'Days overdue', total: true },
      { key: 'priority', label: 'Priority' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.workOrders.rows.filter(x => !Number(x.softDeleted || 0) && x.scheduledEnd && x.scheduledEnd < today() && !['Completed', 'Closed', 'Cancelled'].includes(x.status)).map(x => ({
      __dest: x.destId, __date: x.scheduledEnd, workOrderNo: x.workOrderNo, destName: x.destName,
      assignedTo: x.assignedTo || 'Unassigned', scheduledEnd: x.scheduledEnd,
      daysOverdue: Math.max(0, -(daysUntil(x.scheduledEnd) ?? 0)), priority: x.priority, status: x.status,
    })),
  },
  {
    id: 'maintenance-cost-destination', title: 'Maintenance Cost by Destination', group: 'Finance', view: 'finance',
    description: 'Actual maintenance cost ledger aggregated per destination, reconciled with work orders and invoices.',
    columns: [
      { key: 'destName', label: 'Destination' }, { key: 'workOrders', label: 'Work orders', total: true },
      { key: 'estimates', label: 'Estimates', money: true, total: true }, { key: 'actual', label: 'Actual cost', money: true, total: true },
      { key: 'invoiced', label: 'Invoiced', money: true, total: true }, { key: 'paid', label: 'Paid', money: true, total: true },
      { key: 'outstanding', label: 'Outstanding', money: true, total: true },
    ],
    build: d => {
      const grouped = groupBy(d.workOrders.rows.filter(x => !Number(x.softDeleted || 0)), w => w.destName || '—');
      const rows: ReportRow[] = [];
      grouped.forEach((list, destName) => {
        const destIds = new Set(list.map(w => w.destId));
        const costs = d.costs.rows.filter(c => destIds.has(c.destId) || list.some(w => w.id === c.workOrderId));
        const invoices = d.invoices.rows.filter(i => destIds.has(i.destId) || list.some(w => w.id === i.workOrderId));
        const actual = costs.reduce((s, c) => s + toNum(c.amount), 0);
        const paid = costs.reduce((s, c) => s + toNum(c.paidAmount), 0);
        const invoiced = invoices.reduce((s, i) => s + toNum(i.amount), 0);
        rows.push({
          __dest: list[0]?.destId || '', __date: list[0]?.createdDate || '',
          destName, workOrders: list.length,
          estimates: round2(list.reduce((s, w) => s + toNum(w.estimatedCost), 0)),
          actual: round2(actual), invoiced: round2(invoiced), paid: round2(paid),
          outstanding: round2(Math.max(0, invoiced - invoices.reduce((s, i) => s + toNum(i.paidAmount), 0))),
        });
      });
      return rows.sort((a, b) => toNum(b.actual) - toNum(a.actual));
    },
  },
  {
    id: 'maintenance-cost-category', title: 'Maintenance Cost by Category', group: 'Finance', view: 'finance',
    description: 'Cost records grouped by category with paid and outstanding split.',
    columns: [
      { key: 'category', label: 'Category' }, { key: 'records', label: 'Records', total: true },
      { key: 'amount', label: 'Amount', money: true, total: true }, { key: 'paid', label: 'Paid', money: true, total: true },
      { key: 'outstanding', label: 'Outstanding', money: true, total: true }, { key: 'approved', label: 'Approved', total: true },
    ],
    build: d => {
      const grouped = groupBy(d.costs.rows, c => c.category || 'Uncategorised');
      const rows: ReportRow[] = [];
      grouped.forEach((list, category) => {
        const amount = list.reduce((s, c) => s + toNum(c.amount), 0);
        const paid = list.reduce((s, c) => s + toNum(c.paidAmount), 0);
        rows.push({
          __dest: list[0]?.destId || '', __date: list[0]?.createdDate || '', category, records: list.length,
          amount: round2(amount), paid: round2(paid), outstanding: round2(Math.max(0, amount - paid)),
          approved: list.filter(c => !!c.approvedBy).length,
        });
      });
      return rows.sort((a, b) => toNum(b.amount) - toNum(a.amount));
    },
  },
  {
    id: 'modification-register', title: 'Modification Project Register', group: 'Modifications', view: 'modifications',
    description: 'All improvement projects with stage, budget, progress and handover state.',
    columns: [
      { key: 'modNo', label: 'Project' }, { key: 'destName', label: 'Destination' }, { key: 'projectManager', label: 'Manager' },
      { key: 'estimatedBudget', label: 'Budget', money: true, total: true }, { key: 'actualCost', label: 'Actual', money: true, total: true },
      { key: 'progress', label: 'Progress' }, { key: 'status', label: 'Status' }, { key: 'handoverDate', label: 'Handover' },
    ],
    build: d => d.modifications.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.destId, __date: x.createdDate, modNo: x.modNo, destName: x.destName,
      projectManager: x.projectManager || '—', estimatedBudget: round2(toNum(x.estimatedBudget)),
      actualCost: round2(toNum(x.actualCost)), progress: `${toNum(x.progress)}%`, status: x.status,
      handoverDate: x.handoverDate || '—',
    })),
  },
  {
    id: 'modification-budget', title: 'Modification Budget vs Actual', group: 'Modifications', view: 'modifications',
    description: 'Approved project budget compared with actual spend, variance and funding source.',
    columns: [
      { key: 'modNo', label: 'Project' }, { key: 'destName', label: 'Destination' }, { key: 'fundingSource', label: 'Funding' },
      { key: 'estimatedBudget', label: 'Budget', money: true, total: true }, { key: 'actualCost', label: 'Actual', money: true, total: true },
      { key: 'variance', label: 'Variance', money: true, total: true }, { key: 'utilisation', label: 'Utilisation' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.modifications.rows.filter(x => !Number(x.softDeleted || 0)).map(x => ({
      __dest: x.destId, __date: x.createdDate, modNo: x.modNo, destName: x.destName, fundingSource: x.fundingSource || '—',
      estimatedBudget: round2(toNum(x.estimatedBudget)), actualCost: round2(toNum(x.actualCost)),
      variance: round2(toNum(x.estimatedBudget) - toNum(x.actualCost)),
      utilisation: pctLabel(toNum(x.actualCost), toNum(x.estimatedBudget)), status: x.status,
    })),
  },
  {
    id: 'modification-milestones', title: 'Modification Milestones', group: 'Modifications', view: 'modifications',
    description: 'Project milestones with owners, due dates and completion evidence.',
    columns: [
      { key: 'modNo', label: 'Project' }, { key: 'title', label: 'Milestone' }, { key: 'owner', label: 'Owner' },
      { key: 'dueDate', label: 'Due' }, { key: 'status', label: 'Status' }, { key: 'evidence', label: 'Evidence' },
    ],
    build: d => d.milestones.rows.map(m => ({
      __dest: d.modifications.rows.find(x => x.id === m.modId)?.destId || '', __date: m.dueDate,
      modNo: m.modNo, title: m.title, owner: m.owner || '—', dueDate: m.dueDate || '—', status: m.status,
      evidence: m.completionEvidence ? 'Recorded' : 'Pending',
    })),
  },
  {
    id: 'inspection-register', title: 'Inspection Register', group: 'Inspections', view: 'inspections',
    description: 'All inspections with type, inspector, result, severity and sign-off state.',
    columns: [
      { key: 'inspectionNo', label: 'Inspection' }, { key: 'destName', label: 'Destination' }, { key: 'inspectionType', label: 'Type' },
      { key: 'inspector', label: 'Inspector' }, { key: 'inspectionDate', label: 'Date' }, { key: 'result', label: 'Result' },
      { key: 'severity', label: 'Severity' }, { key: 'signoff', label: 'Sign-off' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.inspections.rows.map(x => ({
      __dest: x.destId, __date: x.inspectionDate, inspectionNo: x.inspectionNo, destName: x.destName,
      inspectionType: x.inspectionType, inspector: x.inspector, inspectionDate: x.inspectionDate,
      result: x.result || '—', severity: x.severity || '—', signoff: x.signoff ? 'Signed' : 'Pending', status: x.status,
    })),
  },
  {
    id: 'inspection-findings', title: 'Inspection Findings & Corrective Actions', group: 'Inspections', view: 'inspections',
    description: 'Observations, corrective actions and linked maintenance requests from inspections.',
    columns: [
      { key: 'inspectionNo', label: 'Inspection' }, { key: 'destName', label: 'Destination' }, { key: 'result', label: 'Result' },
      { key: 'observations', label: 'Observations' }, { key: 'correctiveActions', label: 'Corrective action' },
      { key: 'linkedRequest', label: 'Linked request' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.inspections.rows.filter(x => x.observations || x.correctiveActions).map(x => ({
      __dest: x.destId, __date: x.inspectionDate, inspectionNo: x.inspectionNo, destName: x.destName,
      result: x.result || '—', observations: String(x.observations || '').slice(0, 90),
      correctiveActions: String(x.correctiveActions || '').slice(0, 90),
      linkedRequest: d.requests.rows.find(r => r.id === x.linkedRequestId)?.requestNo || '—', status: x.status,
    })),
  },
  {
    id: 'inspection-due', title: 'Inspections Due', group: 'Inspections', view: 'inspections',
    description: 'Scheduled and overdue re-inspections derived from next inspection dates.',
    columns: [
      { key: 'inspectionNo', label: 'Last inspection' }, { key: 'destName', label: 'Destination' }, { key: 'inspectionType', label: 'Type' },
      { key: 'nextInspectionDate', label: 'Next due' }, { key: 'days', label: 'Days until due', total: true },
      { key: 'lastResult', label: 'Last result' },
    ],
    build: d => d.inspections.rows.filter(x => !!x.nextInspectionDate).map(x => ({
      __dest: x.destId, __date: x.nextInspectionDate, inspectionNo: x.inspectionNo, destName: x.destName,
      inspectionType: x.inspectionType, nextInspectionDate: x.nextInspectionDate,
      days: daysUntil(x.nextInspectionDate) ?? 0, lastResult: x.result || '—',
    })).sort((a, b) => toNum(a.days) - toNum(b.days)),
  },
  {
    id: 'ranger-register', title: 'Ranger Register', group: 'Rangers', view: 'rangers',
    description: 'Ranger workforce with designation, region, certification and availability.',
    columns: [
      { key: 'rangerNo', label: 'Ranger' }, { key: 'name', label: 'Name' }, { key: 'designation', label: 'Designation' },
      { key: 'region', label: 'Region' }, { key: 'certificationExpiry', label: 'Certification expiry' },
      { key: 'availability', label: 'Availability' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.rangers.rows.map(x => ({
      __dest: x.destinations || '', __date: x.createdDate, rangerNo: x.rangerNo, name: x.name, designation: x.designation,
      region: x.region, certificationExpiry: x.certificationExpiry || '—', availability: x.availability, status: x.status,
    })),
  },
  {
    id: 'ranger-assignments', title: 'Ranger Field Assignments', group: 'Rangers', view: 'rangers',
    description: 'Patrols, inspections and field duties assigned to rangers with completion findings.',
    columns: [
      { key: 'assignmentNo', label: 'Assignment' }, { key: 'rangerName', label: 'Ranger' }, { key: 'destName', label: 'Destination' },
      { key: 'type', label: 'Type' }, { key: 'scheduledDate', label: 'Scheduled' }, { key: 'status', label: 'Status' },
      { key: 'labourHours', label: 'Hours', total: true }, { key: 'followUp', label: 'Follow-up' },
    ],
    build: d => d.rangerAssignments.rows.map(x => ({
      __dest: x.destId, __date: x.scheduledDate, assignmentNo: x.assignmentNo, rangerName: x.rangerName,
      destName: x.destName, type: x.type, scheduledDate: x.scheduledDate || '—', status: x.status,
      labourHours: round2(toNum(x.labourHours)), followUp: x.followUp || '—',
    })),
  },
  {
    id: 'ranger-certifications', title: 'Ranger Certification Expiry', group: 'Rangers', view: 'rangers',
    description: 'Certification dates ranked by urgency; expired and expiring rangers are flagged.',
    columns: [
      { key: 'rangerNo', label: 'Ranger' }, { key: 'name', label: 'Name' }, { key: 'designation', label: 'Designation' },
      { key: 'certificationExpiry', label: 'Expiry' }, { key: 'days', label: 'Days remaining', total: true },
      { key: 'flag', label: 'Status' },
    ],
    build: d => d.rangers.rows.filter(x => !!x.certificationExpiry).map(x => {
      const days = daysUntil(x.certificationExpiry) ?? 0;
      return {
        __dest: x.destinations || '', __date: x.certificationExpiry, rangerNo: x.rangerNo, name: x.name,
        designation: x.designation, certificationExpiry: x.certificationExpiry, days,
        flag: days < 0 ? 'EXPIRED' : days <= 30 ? 'Expiring' : 'Valid',
      };
    }).sort((a, b) => toNum(a.days) - toNum(b.days)),
  },
  {
    id: 'contractor-assignments', title: 'Contractor Assignments', group: 'Contractors', view: 'contractors',
    description: 'Contractor work linked to work orders with rate, status, rating and compliance.',
    columns: [
      { key: 'assignmentNo', label: 'Assignment' }, { key: 'contractorName', label: 'Contractor' },
      { key: 'destName', label: 'Destination' }, { key: 'serviceCategory', label: 'Service' }, { key: 'workOrderNo', label: 'WO' },
      { key: 'agreedRate', label: 'Rate', money: true, total: true }, { key: 'qualityRating', label: 'Rating' },
      { key: 'complianceStatus', label: 'Compliance' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.contractorAssignments.rows.map(x => ({
      __dest: x.destId, __date: x.assignedDate, assignmentNo: x.assignmentNo, contractorName: x.contractorName,
      destName: x.destName, serviceCategory: x.serviceCategory, workOrderNo: x.workOrderNo || '—',
      agreedRate: round2(toNum(x.agreedRate)), qualityRating: toNum(x.qualityRating) ? `${toNum(x.qualityRating)}/5` : '—',
      complianceStatus: x.complianceStatus || '—', status: x.status,
    })),
  },
  {
    id: 'contractor-performance', title: 'Contractor Performance', group: 'Contractors', view: 'contractors',
    description: 'Delivery record per contractor: assignments, completion, rework, average rating and value.',
    columns: [
      { key: 'contractorName', label: 'Contractor' }, { key: 'assignments', label: 'Assignments', total: true },
      { key: 'completed', label: 'Completed', total: true }, { key: 'rework', label: 'Rework', total: true },
      { key: 'avgRating', label: 'Avg. rating' }, { key: 'totalValue', label: 'Total value', money: true, total: true },
      { key: 'open', label: 'Open', total: true },
    ],
    build: d => {
      const grouped = groupBy(d.contractorAssignments.rows, a => a.contractorName || 'Unassigned');
      const rows: ReportRow[] = [];
      grouped.forEach((list, contractorName) => {
        const ratings = list.map(a => toNum(a.qualityRating)).filter(n => n > 0);
        rows.push({
          __dest: list[0]?.destId || '', __date: list[0]?.assignedDate || '', contractorName,
          assignments: list.length,
          completed: list.filter(a => a.status === 'Completed').length,
          rework: list.filter(a => a.status === 'Rework Required').length,
          avgRating: ratings.length ? `${Math.round((ratings.reduce((s, n) => s + n, 0) / ratings.length) * 10) / 10}/5` : '—',
          totalValue: round2(list.reduce((s, a) => s + toNum(a.agreedRate), 0)),
          open: list.filter(a => ['Assigned', 'Accepted', 'In Progress'].includes(a.status)).length,
        });
      });
      return rows.sort((a, b) => toNum(b.totalValue) - toNum(a.totalValue));
    },
  },
  {
    id: 'budget-position', title: 'Budget Position by Line', group: 'Budget', view: 'budget',
    description: 'Allocation, commitment, actual, paid and outstanding by destination budget line.',
    columns: [
      { key: 'budgetNo', label: 'Budget' }, { key: 'destName', label: 'Destination' }, { key: 'category', label: 'Category' },
      { key: 'allocation', label: 'Allocation', money: true, total: true }, { key: 'committed', label: 'Committed', money: true, total: true },
      { key: 'actual', label: 'Actual', money: true, total: true }, { key: 'paid', label: 'Paid', money: true, total: true },
      { key: 'outstanding', label: 'Outstanding', money: true, total: true }, { key: 'utilisation', label: 'Utilisation' },
      { key: 'status', label: 'Status' },
    ],
    build: d => d.budgets.rows.map(x => {
      const allocation = toNum(x.revised) || toNum(x.planned);
      return {
        __dest: x.destId, __date: x.createdDate, budgetNo: x.budgetNo, destName: x.destName, category: x.category,
        allocation: round2(allocation), committed: round2(toNum(x.committed)), actual: round2(toNum(x.actual)),
        paid: round2(toNum(x.paid)), outstanding: round2(toNum(x.outstanding)),
        utilisation: pctLabel(toNum(x.actual) + toNum(x.committed), allocation), status: x.status,
      };
    }),
  },
  {
    id: 'budget-alerts', title: 'Budget Utilisation Alerts', group: 'Budget', view: 'budget',
    description: 'Lines at or above 75% utilisation, with the alert band applied by Finance.',
    columns: [
      { key: 'destName', label: 'Destination' }, { key: 'category', label: 'Category' },
      { key: 'allocation', label: 'Allocation', money: true, total: true }, { key: 'spend', label: 'Actual + committed', money: true, total: true },
      { key: 'utilisation', label: 'Utilisation' }, { key: 'band', label: 'Alert' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.budgets.rows.filter(x => {
      const allocation = toNum(x.revised) || toNum(x.planned);
      return allocation > 0 && pct(toNum(x.actual) + toNum(x.committed), allocation) >= 75;
    }).map(x => {
      const allocation = toNum(x.revised) || toNum(x.planned);
      const spend = toNum(x.actual) + toNum(x.committed);
      const u = pct(spend, allocation);
      return {
        __dest: x.destId, __date: x.updatedDate, destName: x.destName, category: x.category,
        allocation: round2(allocation), spend: round2(spend), utilisation: `${u}%`,
        band: u >= 100 ? 'Exceeded' : u >= 90 ? '90% alert' : '75% watch', status: x.status,
      };
    }),
  },
  {
    id: 'cost-ledger', title: 'Cost Ledger', group: 'Finance', view: 'finance',
    description: 'Every destination cost record with approval and payment state (single ledger source).',
    columns: [
      { key: 'costNo', label: 'Cost' }, { key: 'destName', label: 'Destination' }, { key: 'workOrderNo', label: 'WO' },
      { key: 'category', label: 'Category' }, { key: 'vendorName', label: 'Vendor' },
      { key: 'amount', label: 'Amount', money: true, total: true }, { key: 'paidAmount', label: 'Paid', money: true, total: true },
      { key: 'paymentStatus', label: 'Payment' }, { key: 'approvedBy', label: 'Approved by' }, { key: 'createdDate', label: 'Created' },
    ],
    build: d => d.costs.rows.map(x => ({
      __dest: x.destId, __date: x.createdDate, costNo: x.costNo, destName: x.destName, workOrderNo: x.workOrderNo || '—',
      category: x.category, vendorName: x.vendorName || 'Internal', amount: round2(toNum(x.amount)),
      paidAmount: round2(toNum(x.paidAmount)), paymentStatus: x.paymentStatus,
      approvedBy: x.approvedBy || 'Pending', createdDate: x.createdDate,
    })),
  },
  {
    id: 'invoice-status', title: 'Invoice Status', group: 'Finance', view: 'finance',
    description: 'Vendor invoices with validation/approval state, payments and balances.',
    columns: [
      { key: 'invoiceNo', label: 'Invoice' }, { key: 'destName', label: 'Destination' }, { key: 'vendor', label: 'Vendor' },
      { key: 'amount', label: 'Amount', money: true, total: true }, { key: 'paidAmount', label: 'Paid', money: true, total: true },
      { key: 'balance', label: 'Balance', money: true, total: true }, { key: 'status', label: 'Status' },
      { key: 'date', label: 'Invoice date' }, { key: 'poRef', label: 'PO' },
    ],
    build: d => d.invoices.rows.map(x => ({
      __dest: x.destId, __date: x.date, invoiceNo: x.invoiceNo, destName: x.destName, vendor: x.vendor,
      amount: round2(toNum(x.amount)), paidAmount: round2(toNum(x.paidAmount)),
      balance: round2(Math.max(0, toNum(x.amount) - toNum(x.paidAmount))), status: x.status,
      date: x.date, poRef: x.poRef || '—',
    })),
  },
  {
    id: 'payables-outstanding', title: 'Outstanding Payables', group: 'Finance', view: 'finance',
    description: 'Approved or validated invoices with an unpaid balance, oldest first.',
    columns: [
      { key: 'invoiceNo', label: 'Invoice' }, { key: 'destName', label: 'Destination' }, { key: 'vendor', label: 'Vendor' },
      { key: 'amount', label: 'Amount', money: true, total: true }, { key: 'paidAmount', label: 'Paid', money: true, total: true },
      { key: 'balance', label: 'Balance', money: true, total: true }, { key: 'ageDays', label: 'Age (days)', total: true },
      { key: 'status', label: 'Status' },
    ],
    build: d => d.invoices.rows.filter(x => toNum(x.amount) - toNum(x.paidAmount) > 0.005 && !['Rejected', 'Cancelled'].includes(x.status)).map(x => ({
      __dest: x.destId, __date: x.date, invoiceNo: x.invoiceNo, destName: x.destName, vendor: x.vendor,
      amount: round2(toNum(x.amount)), paidAmount: round2(toNum(x.paidAmount)),
      balance: round2(toNum(x.amount) - toNum(x.paidAmount)), ageDays: Math.max(0, -(daysUntil(x.date) ?? 0)), status: x.status,
    })).sort((a, b) => toNum(b.ageDays) - toNum(a.ageDays)),
  },
  {
    id: 'fines-register', title: 'Fines & Penalties Register', group: 'Safety', view: 'fines',
    description: 'Violation notices with amount, authorisation, appeal and collection state.',
    columns: [
      { key: 'fineNo', label: 'Fine' }, { key: 'destName', label: 'Destination' }, { key: 'violationCategory', label: 'Violation' },
      { key: 'amount', label: 'Amount', money: true, total: true }, { key: 'paidAmount', label: 'Paid', money: true, total: true },
      { key: 'outstanding', label: 'Outstanding', money: true, total: true }, { key: 'appealStatus', label: 'Appeal' },
      { key: 'status', label: 'Status' }, { key: 'dateTime', label: 'Date' },
    ],
    build: d => d.fines.rows.map(x => ({
      __dest: x.destId, __date: x.dateTime, fineNo: x.fineNo, destName: x.destName, violationCategory: x.violationCategory,
      amount: round2(toNum(x.amount)), paidAmount: round2(toNum(x.paidAmount)),
      outstanding: round2(Math.max(0, toNum(x.amount) - toNum(x.paidAmount))),
      appealStatus: x.appealStatus || 'None', status: x.status, dateTime: x.dateTime,
    })),
  },
  {
    id: 'fine-collection', title: 'Fine Collection Summary', group: 'Safety', view: 'fines',
    description: 'Collection performance per destination with issued value and outstanding balance.',
    columns: [
      { key: 'destName', label: 'Destination' }, { key: 'count', label: 'Fines', total: true },
      { key: 'issued', label: 'Issued value', money: true, total: true }, { key: 'collected', label: 'Collected', money: true, total: true },
      { key: 'outstanding', label: 'Outstanding', money: true, total: true }, { key: 'rate', label: 'Collection rate' },
    ],
    build: d => {
      const grouped = groupBy(d.fines.rows.filter(f => f.status !== 'Cancelled'), f => f.destName || '—');
      const rows: ReportRow[] = [];
      grouped.forEach((list, destName) => {
        const issued = list.reduce((s, f) => s + toNum(f.amount), 0);
        const collected = list.reduce((s, f) => s + toNum(f.paidAmount), 0);
        rows.push({
          __dest: list[0]?.destId || '', __date: list[0]?.createdDate || '', destName, count: list.length,
          issued: round2(issued), collected: round2(collected), outstanding: round2(Math.max(0, issued - collected)),
          rate: pctLabel(collected, issued),
        });
      });
      return rows.sort((a, b) => toNum(b.issued) - toNum(a.issued));
    },
  },
  {
    id: 'safety-warnings', title: 'Safety Warning Register', group: 'Safety', view: 'warnings',
    description: 'Hazard warnings with severity, access restriction, review date and closure evidence.',
    columns: [
      { key: 'warningNo', label: 'Warning' }, { key: 'destName', label: 'Destination' }, { key: 'severity', label: 'Severity' },
      { key: 'dateIdentified', label: 'Identified' }, { key: 'accessRestriction', label: 'Access' },
      { key: 'reviewDate', label: 'Review' }, { key: 'responsibleManager', label: 'Owner' },
      { key: 'evidence', label: 'Evidence' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.warnings.rows.map(x => ({
      __dest: x.destId, __date: x.dateIdentified, warningNo: x.warningNo, destName: x.destName, severity: x.severity,
      dateIdentified: x.dateIdentified, accessRestriction: x.accessRestriction || 'None', reviewDate: x.reviewDate || '—',
      responsibleManager: x.responsibleManager || '—', evidence: x.resolutionEvidence ? 'Recorded' : 'Pending', status: x.status,
    })),
  },
  {
    id: 'safety-exposure', title: 'Safety Exposure by Destination', group: 'Safety', view: 'dashboard',
    description: 'Open warnings, critical hazards, restricted access and open incidents per destination.',
    columns: [
      { key: 'destName', label: 'Destination' }, { key: 'openWarnings', label: 'Open warnings', total: true },
      { key: 'critical', label: 'Critical / high', total: true }, { key: 'restricted', label: 'Restricted access', total: true },
      { key: 'openIncidents', label: 'Open incidents', total: true }, { key: 'failedInspections', label: 'Failed inspections', total: true },
      { key: 'riskRating', label: 'Exposure' },
    ],
    build: d => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)).map(x => {
      const openW = d.warnings.rows.filter(w => w.destId === x.id && ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status));
      const critical = openW.filter(w => ['Critical', 'High'].includes(w.severity)).length;
      const restricted = openW.filter(w => ['Restricted', 'Closed', 'Partial Closure'].includes(w.accessRestriction)).length;
      const openI = d.incidents.rows.filter(i => i.destId === x.id && i.status !== 'Closed').length;
      const failed = d.inspections.rows.filter(i => i.destId === x.id && ['Fail', 'Needs Attention'].includes(i.result)).length;
      const score = critical * 3 + restricted * 2 + openI * 2 + failed;
      return {
        __dest: x.id, __date: x.updatedDate, destName: x.name, openWarnings: openW.length, critical, restricted,
        openIncidents: openI, failedInspections: failed,
        riskRating: score >= 10 ? 'Severe' : score >= 5 ? 'High' : score >= 2 ? 'Moderate' : 'Low',
      };
    }),
  },
  {
    id: 'incident-register', title: 'Incident Register', group: 'Safety', view: 'incidents',
    description: 'All incidents with type, severity, investigation and closure state.',
    columns: [
      { key: 'incidentNo', label: 'Incident' }, { key: 'destName', label: 'Destination' }, { key: 'type', label: 'Type' },
      { key: 'severity', label: 'Severity' }, { key: 'dateTime', label: 'Date' }, { key: 'reportedBy', label: 'Reported by' },
      { key: 'linkedWo', label: 'Work order' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.incidents.rows.map(x => ({
      __dest: x.destId, __date: x.dateTime, incidentNo: x.incidentNo, destName: x.destName, type: x.type,
      severity: x.severity, dateTime: x.dateTime, reportedBy: x.reportedBy,
      linkedWo: d.workOrders.rows.find(w => w.id === x.linkedWorkOrderId)?.workOrderNo || '—', status: x.status,
    })),
  },
  {
    id: 'incident-capa', title: 'Incident Corrective Actions (CAPA)', group: 'Safety', view: 'incidents',
    description: 'Investigation findings, corrective and preventive actions for every incident.',
    columns: [
      { key: 'incidentNo', label: 'Incident' }, { key: 'destName', label: 'Destination' }, { key: 'severity', label: 'Severity' },
      { key: 'findings', label: 'Findings' }, { key: 'corrective', label: 'Corrective' }, { key: 'preventive', label: 'Preventive' },
      { key: 'closure', label: 'Closure approval' }, { key: 'status', label: 'Status' },
    ],
    build: d => d.incidents.rows.map(x => ({
      __dest: x.destId, __date: x.dateTime, incidentNo: x.incidentNo, destName: x.destName, severity: x.severity,
      findings: String(x.investigationFindings || '').slice(0, 80) || 'Pending',
      corrective: String(x.correctiveActions || '').slice(0, 80) || 'Pending',
      preventive: String(x.preventiveActions || '').slice(0, 80) || '—',
      closure: x.closureApproval || '—', status: x.status,
    })),
  },
  {
    id: 'inventory-usage', title: 'Inventory Usage & Consumption', group: 'Inventory', view: 'inventory',
    description: 'Spare parts and materials issued to work orders with cost and return state.',
    columns: [
      { key: 'usageNo', label: 'Usage' }, { key: 'itemName', label: 'Item' }, { key: 'destName', label: 'Destination' },
      { key: 'workOrderNo', label: 'WO' }, { key: 'quantity', label: 'Qty', total: true }, { key: 'unitCost', label: 'Unit cost', money: true },
      { key: 'totalCost', label: 'Total', money: true, total: true }, { key: 'returnedQty', label: 'Returned', total: true },
      { key: 'status', label: 'Status' }, { key: 'issuedBy', label: 'Issued by' },
    ],
    build: d => d.inventoryUsage.rows.map(x => ({
      __dest: x.destId, __date: x.issuedDate, usageNo: x.usageNo, itemName: x.itemName, destName: x.destName,
      workOrderNo: x.workOrderNo || '—', quantity: toNum(x.quantity), unitCost: round2(toNum(x.unitCost)),
      totalCost: round2(toNum(x.totalCost)), returnedQty: toNum(x.returnedQty), status: x.status || 'Issued',
      issuedBy: x.issuedBy || '—',
    })),
  },
  {
    id: 'stock-reorder', title: 'Stock Reorder Position', group: 'Inventory', view: 'inventory',
    description: 'Shared ERP stock register compared with minimum levels, with reorder need.',
    columns: [
      { key: 'name', label: 'Item' }, { key: 'cat', label: 'Category' }, { key: 'location', label: 'Location' },
      { key: 'qty', label: 'On hand', total: true }, { key: 'minStock', label: 'Minimum', total: true },
      { key: 'unit', label: 'Unit' }, { key: 'value', label: 'Value', money: true, total: true }, { key: 'status', label: 'Status' },
    ],
    build: (_d, assets) => assets.map(a => {
      const qty = Number(a.qty || 0);
      const min = Number(a.minStock || 0);
      return {
        __dest: '', __date: '', name: a.name, cat: a.cat || '—', location: a.location || '—',
        qty, minStock: min, unit: a.unit || '—', value: round2(Number(a.value || 0)),
        status: qty <= 0 ? 'Out of stock' : qty <= min ? 'Reorder' : 'In stock',
      };
    }),
  },
  {
    id: 'document-register', title: 'Document & Permit Register', group: 'Documents', view: 'documents',
    description: 'Controlled documents, versions and expiry position across destinations.',
    columns: [
      { key: 'documentNo', label: 'Document' }, { key: 'name', label: 'Title' }, { key: 'destName', label: 'Destination' },
      { key: 'category', label: 'Category' }, { key: 'version', label: 'Version' }, { key: 'expiryDate', label: 'Expiry' },
      { key: 'days', label: 'Days to expiry', total: true }, { key: 'uploadedBy', label: 'Owner' },
    ],
    build: d => d.documents.rows.map(x => ({
      __dest: x.destId, __date: x.uploadedDate || x.createdDate, documentNo: x.documentNo, name: x.name,
      destName: x.destName, category: x.category, version: `v${toNum(x.version) || 1}`,
      expiryDate: x.expiryDate || '—', days: x.expiryDate ? (daysUntil(x.expiryDate) ?? 0) : '',
      uploadedBy: x.uploadedBy || '—',
    })),
  },
  {
    id: 'approvals-register', title: 'Approval Register', group: 'Governance', view: 'settings',
    description: 'Immutable record of every approval or rejection with approver, role and decision.',
    columns: [
      { key: 'approvalNo', label: 'Approval' }, { key: 'destName', label: 'Destination' }, { key: 'approver', label: 'Approver' },
      { key: 'approverRole', label: 'Role' }, { key: 'decision', label: 'Decision' }, { key: 'previousStatus', label: 'From' },
      { key: 'newStatus', label: 'To' }, { key: 'timestamp', label: 'When' }, { key: 'comments', label: 'Comments' },
    ],
    build: d => d.approvals.rows.map(x => ({
      __dest: x.destId, __date: x.timestamp, approvalNo: x.approvalNo, destName: x.destName, approver: x.approver,
      approverRole: x.approverRole, decision: x.decision, previousStatus: x.previousStatus || '—',
      newStatus: x.newStatus || '—', timestamp: x.timestamp, comments: x.comments || '—',
    })),
  },
  {
    id: 'audit-trail', title: 'Audit Trail', group: 'Governance', view: 'settings',
    description: 'Chronological audit log of every create, update, decision and workflow transition.',
    columns: [
      { key: 'action', label: 'Action' }, { key: 'entity', label: 'Entity' }, { key: 'entityId', label: 'Record' },
      { key: 'user', label: 'User' }, { key: 'date', label: 'Date' }, { key: 'details', label: 'Details' },
    ],
    build: d => d.auditLog.rows.map(x => ({
      __dest: '', __date: x.date, action: x.action, entity: x.entity, entityId: x.entityId,
      user: x.user, date: x.date, details: x.details || '—',
    })),
  },
];

const GROUPS = Array.from(new Set(REPORTS.map(r => r.group)));

export default function ReportsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [reportId, setReportId] = useState<string>(REPORTS[0].id);
  const [destFilter, setDestFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<ReportRow | null>(null);

  const report = REPORTS.find(r => r.id === reportId) || REPORTS[0];
  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);

  const rawRows = useMemo(() => {
    try { return report.build(d, ctx.assets || []); } catch { return []; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, d, ctx.assets]);

  const rows = useMemo(() => {
    const fromD = from || '';
    const toD = to || '9999-12-31';
    return rawRows.filter(r => {
      if (destFilter && String(r.__dest || '') !== destFilter) return false;
      const date = String(r.__date || '');
      if ((from || to) && date && (date < fromD || date > toD)) return false;
      if ((from || to) && !date) return false;
      if (q) {
        const hay = report.columns.map(c => String(r[c.key] ?? '')).join(' ').toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    });
  }, [rawRows, destFilter, from, to, q, report]);

  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    report.columns.filter(c => c.total).forEach(c => {
      t[c.key] = round2(rows.reduce((s, r) => s + toNum(r[c.key]), 0));
    });
    return t;
  }, [rows, report]);

  const moneyColumns = report.columns.filter(c => c.money);

  const exportRows = () => {
    const map: Record<string, string | number> = {};
    report.columns.forEach(c => { map[c.label] = toNum(totals[c.key]) && c.total ? toNum(totals[c.key]) : ''; });
    const data = rows.map(r => {
      const out: Record<string, string | number> = {};
      report.columns.forEach(c => { out[c.label] = c.money ? round2(toNum(r[c.key])) : String(r[c.key] ?? ''); });
      return out;
    });
    void map;
    downloadCsv(`destination-report-${report.id}`, [
      report.columns.map(c => c.label),
      ...data.map(r => report.columns.map(c => r[c.label])),
    ]);
  };

  const print = () => {
    const head = report.columns.map(c => `<th>${c.label}</th>`).join('');
    const body = rows.map(r => `<tr>${report.columns.map(c => `<td>${c.money ? formatMoney(toNum(r[c.key])) : String(r[c.key] ?? '')}</td>`).join('')}</tr>`).join('');
    const totalRow = report.columns.some(c => c.total)
      ? `<tr style="font-weight:600">${report.columns.map(c => `<td>${c.total ? formatMoney(totals[c.key]) : c.key === report.columns[0].key ? 'TOTAL' : ''}</td>`).join('')}</tr>` : '';
    printReport(report.title, `
      <div style="font-size:11px;margin-bottom:8px">${report.description}</div>
      <div style="font-size:10px;margin-bottom:8px">Destination: ${destFilter ? (dests.find(x => x.id === destFilter)?.name || destFilter) : 'All'} · Period: ${from || 'start'} → ${to || 'today'} · ${rows.length} row(s) · Generated ${today()}</div>
      <table><thead><tr>${head}</tr></thead><tbody>${body}${totalRow}</tbody></table>
    `);
  };

  const clearFilters = () => { setDestFilter(''); setFrom(''); setTo(''); setQ(''); };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Reports & Analytics</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
            {REPORTS.length} live reports across destinations, maintenance, finance, safety, inventory and governance. All figures reconcile with the source registers.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={exportRows}>Export CSV</button>
          <button className="btn-sm" onClick={print}>Print / PDF</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Reports available" value={REPORTS.length} />
        <Kpi label="Rows in view" value={rows.length} />
        {moneyColumns.slice(0, 4).map(c => (
          <Kpi key={c.key} label={c.label} value={shortMoney(totals[c.key] || 0)} hint={formatMoney(totals[c.key] || 0)} />
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 260px) 1fr', gap: 10, alignItems: 'start' }}>
        <div className="card" style={{ padding: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-sub)', padding: '4px 6px' }}>Report library</div>
          <div style={{ maxHeight: 520, overflowY: 'auto' }}>
            {GROUPS.map(g => (
              <div key={g} style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--text-sub)', padding: '6px 6px 2px', textTransform: 'uppercase' }}>{g}</div>
                {REPORTS.filter(r => r.group === g).map(r => (
                  <button key={r.id} onClick={() => { setReportId(r.id); setDetail(null); }} style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '5px 8px', borderRadius: 5,
                    fontSize: 10.5, border: 'none', cursor: 'pointer',
                    background: r.id === report.id ? 'var(--primary, #006B97)' : 'transparent',
                    color: r.id === report.id ? '#fff' : 'var(--text-main, #1e293b)',
                  }}>{r.title}</button>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="card" style={{ padding: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 14 }}>{report.title}</h3>
              <div style={{ fontSize: 10.5, color: 'var(--text-sub)', maxWidth: 620 }}>{report.description}</div>
            </div>
            <span className={`badge badge-blue`} style={{ fontSize: 9 }}>{rows.length} row(s)</span>
          </div>

          <Toolbar>
            <select className="form-select" value={destFilter} onChange={e => setDestFilter(e.target.value)}>
              <option value="">All destinations</option>
              {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <input className="form-input" type="date" value={from} onChange={e => setFrom(e.target.value)} title="From date" />
            <input className="form-input" type="date" value={to} onChange={e => setTo(e.target.value)} title="To date" />
            <input className="form-input" placeholder="Search in report…" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 170 }} />
            {(destFilter || from || to || q) && <button className="btn-sm" onClick={clearFilters}>Clear</button>}
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="btn-sm" onClick={() => { setFrom(addDays(today(), -30)); setTo(today()); }}>30d</button>
              <button className="btn-sm" onClick={() => { setFrom(addDays(today(), -90)); setTo(today()); }}>90d</button>
              <button className="btn-sm" onClick={() => { setFrom(`${today().slice(0, 4)}-01-01`); setTo(today()); }}>YTD</button>
            </div>
          </Toolbar>

          <div style={{ fontSize: 10, color: 'var(--text-sub)', margin: '6px 0' }}>
            Period: {from || 'all records'} → {to || 'today'} · Destination: {destFilter ? (dests.find(x => x.id === destFilter)?.name || destFilter) : 'all'} ·
            Generated from live records on {today()}.
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {report.columns.map(c => (
                    <th key={c.key} style={{ padding: 6, fontSize: 10, textAlign: c.money || c.total ? 'right' : 'left', whiteSpace: 'nowrap' }}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((r, idx) => (
                  <tr key={idx} onClick={() => setDetail(r)} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }}>
                    {report.columns.map(c => (
                      <td key={c.key} style={{
                        padding: 6, fontSize: 10.5, whiteSpace: c.key === 'details' || c.key === 'description' ? 'normal' : 'nowrap',
                        textAlign: c.money || c.total ? 'right' : 'left', maxWidth: c.key === 'details' ? 320 : undefined,
                      }}>
                        {c.money ? formatMoney(toNum(r[c.key])) : String(r[c.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
                {!!rows.length && (
                  <tr style={{ borderTop: '2px solid var(--border-color, #cbd5e1)', background: 'var(--input-bg, #f8fafc)' }}>
                    {report.columns.map((c, i) => (
                      <td key={c.key} style={{ padding: 6, fontSize: 10.5, fontWeight: 700, textAlign: c.money || c.total ? 'right' : 'left' }}>
                        {c.total ? formatMoney(totals[c.key]) : i === 0 ? `TOTAL (${rows.length})` : ''}
                      </td>
                    ))}
                  </tr>
                )}
                {!rows.length && <EmptyRow colSpan={report.columns.length} msg="No records match this report's filters." />}
              </tbody>
            </table>
          </div>
          {rows.length > 300 && (
            <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 4 }}>
              Showing the first 300 of {rows.length} rows on screen. Export CSV for the complete dataset.
            </div>
          )}
        </div>
      </div>

      {detail && (
        <Modal title={`${report.title} — row detail`} onClose={() => setDetail(null)} width={640}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button>
            <button className="btn-submit" onClick={() => { setDetail(null); ctx.goto(report.view); }}>Open source module</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {report.columns.map(c => (
              <div key={c.key} style={c.key === 'details' || c.key === 'description' ? { gridColumn: '1 / -1' } : undefined}>
                <div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{c.label}</div>
                <div style={{ fontSize: 11 }}>{c.money ? formatMoney(toNum(detail[c.key])) : String(detail[c.key] ?? '—')}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10 }}>
            <EvBadge s={report.group} />
            <span style={{ fontSize: 10, color: 'var(--text-sub)', marginLeft: 8 }}>Source: {report.view} module · filtered live data</span>
          </div>
        </Modal>
      )}

      <div style={{ height: 10 }} />
      <Panel title="Data sources used by these reports">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 6, fontSize: 10.5 }}>
          {[
            ['Destinations', d.destinations.rows.length], ['Work orders', d.workOrders.rows.length],
            ['Maintenance requests', d.requests.rows.length], ['Preventive schedules', d.schedules.rows.length],
            ['Inspections', d.inspections.rows.length], ['Modifications', d.modifications.rows.length],
            ['Budget lines', d.budgets.rows.length], ['Cost ledger', d.costs.rows.length],
            ['Invoices', d.invoices.rows.length], ['Warnings', d.warnings.rows.length],
            ['Incidents', d.incidents.rows.length], ['Fines', d.fines.rows.length],
            ['Contractor assignments', d.contractorAssignments.rows.length], ['Inventory usage', d.inventoryUsage.rows.length],
            ['Documents', d.documents.rows.length], ['Approvals', d.approvals.rows.length],
            ['Audit entries', d.auditLog.rows.length], ['ERP stock items', (ctx.assets || []).length],
          ].map(([label, count]) => (
            <div key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
              <span>{label}</span><strong>{count}</strong>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>
          COST_CATEGORIES in use: {COST_CATEGORIES.length}. Reports never write data — they are read-only projections, so they cannot create duplicate postings.
        </div>
      </Panel>
    </div>
  );
}
