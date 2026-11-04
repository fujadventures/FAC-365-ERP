'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow,
  Pager, usePaged, formatMoney, toNum, today, nowStr, uid, nextRef, addDays, daysUntil,
  MAINTENANCE_CATEGORIES, PRIORITIES, SEVERITIES, IMPACT_LEVELS, REQUEST_STATUSES,
  WORK_ORDER_STATUSES, FREQUENCIES, MAINTENANCE_TYPES, COST_CATEGORIES,
  canCloseWorkOrder, safetyRequiredFor, statusColor, priorityColor, printReport,
} from './shared';
import type { MaintenanceRequest, WorkOrder, MaintenanceSchedule, FieldDef } from './shared';

type Tab = 'requests' | 'workorders' | 'preventive' | 'reports';

const categoryToCost = (category: string, contractor: number): string => {
  if (contractor > 0) return 'Contractor Labour';
  if (category.includes('Material') || category === 'Equipment') return 'Materials';
  if (category === 'Transport' || category === 'Access Roads') return 'Transport & Fuel';
  if (category === 'Electrical' || category === 'Plumbing' || category === 'Air Conditioning') return 'Specialist Services';
  return 'Internal Labour';
};

export default function MaintenanceView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [tab, setTab] = useState<Tab>('requests');
  const [destFilter, setDestFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [q, setQ] = useState('');
  const [reqForm, setReqForm] = useState<{ mode: 'new' | 'edit'; row?: MaintenanceRequest } | null>(null);
  const [woForm, setWoForm] = useState<WorkOrder | null>(null);
  const [scheduleForm, setScheduleForm] = useState<{ mode: 'new' | 'edit'; row?: MaintenanceSchedule } | null>(null);
  const [report, setReport] = useState<WorkOrder | null>(null);
  const [decisionRow, setDecisionRow] = useState<{ table: string; row: MaintenanceRequest | WorkOrder; entity: string; previous: string; next: string; submittedBy: string; destId: string; destName: string; patch?: Record<string, unknown> } | null>(null);
  const [decisionComments, setDecisionComments] = useState('');
  const { page, size, skip, setPage } = usePaged(12);
  const { page: rPage, size: rSize, skip: rSkip, setPage: setRPage } = usePaged(12);
  const { page: sPage, size: sSize, skip: sSkip, setPage: setSPage } = usePaged(12);

  const liveDests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);

  const requests = useMemo(() => d.requests.rows.filter(r =>
    (!destFilter || r.destId === destFilter) && (!statusFilter || r.status === statusFilter) &&
    (!priorityFilter || r.priority === priorityFilter) &&
    (!q || `${r.requestNo} ${r.description} ${r.destName} ${r.category}`.toLowerCase().includes(q.toLowerCase()))
  ).sort((a, b) => String(b.requestDate).localeCompare(String(a.requestDate))), [d.requests.rows, destFilter, statusFilter, priorityFilter, q]);

  const workOrders = useMemo(() => d.workOrders.rows.filter(w => !Number(w.softDeleted || 0) &&
    (!destFilter || w.destId === destFilter) && (!statusFilter || w.status === statusFilter) &&
    (!priorityFilter || w.priority === priorityFilter) &&
    (!q || `${w.workOrderNo} ${w.scopeOfWork} ${w.destName} ${w.assignedTo}`.toLowerCase().includes(q.toLowerCase()))
  ).sort((a, b) => String(b.createdDate).localeCompare(String(a.createdDate))), [d.workOrders.rows, destFilter, statusFilter, priorityFilter, q]);

  const schedules = useMemo(() => d.schedules.rows.filter(s =>
    (!destFilter || s.destId === destFilter) && (!statusFilter || s.status === statusFilter)
  ).sort((a, b) => String(a.nextDue).localeCompare(String(b.nextDue))), [d.schedules.rows, destFilter, statusFilter]);

  const completed = workOrders.filter(w => ['Completed', 'Quality Inspection', 'Safety Verification', 'Cost Approval', 'Closed'].includes(w.status));
  const overdue = workOrders.filter(w => w.scheduledEnd && w.scheduledEnd < today() && !['Completed', 'Closed', 'Cancelled'].includes(w.status));

  const zonePairs = useMemo(() => d.zones.rows.map(z => ({ value: z.id, label: `${z.destName || ''} — ${z.name}` })), [d.zones.rows]);
  const facilityPairs = useMemo(() => d.facilities.rows.map(f => ({ value: f.id, label: `${f.destName || ''} — ${f.name}` })), [d.facilities.rows]);
  const assetPairs = useMemo(() => d.assets.rows.filter(a => !Number(a.softDeleted || 0)).map(a => ({ value: a.id, label: `${a.destName || ''} — ${a.name} (${a.assetNo || ''})` })), [d.assets.rows]);

  const requestFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: zonePairs },
    { key: 'facilityId', label: 'Facility', type: 'select', optionPairs: facilityPairs },
    { key: 'assetId', label: 'Asset', type: 'select', optionPairs: assetPairs },
    { key: 'requestDate', label: 'Request date', type: 'date', required: true },
    { key: 'reportedBy', label: 'Reported by', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'category', label: 'Maintenance category', type: 'select', options: MAINTENANCE_CATEGORIES, required: true },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES },
    { key: 'severity', label: 'Severity', type: 'select', options: SEVERITIES },
    { key: 'safetyImpact', label: 'Safety impact', type: 'select', options: IMPACT_LEVELS },
    { key: 'operationalImpact', label: 'Operational impact', type: 'select', options: IMPACT_LEVELS },
    { key: 'requestedCompletionDate', label: 'Requested completion', type: 'date' },
    { key: 'estimatedCost', label: 'Estimated cost', type: 'money' },
    { key: 'assignedManager', label: 'Assigned manager', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'description', label: 'Problem description', type: 'textarea', required: true },
    { key: 'suggestedAction', label: 'Suggested corrective action', type: 'textarea' },
    { key: 'attachments', label: 'Photograph / attachment references', type: 'textarea' },
    { key: 'comments', label: 'Comments', type: 'textarea' },
  ];

  const saveRequest = (data: Record<string, unknown>) => {
    const existing = reqForm?.mode === 'edit' ? reqForm.row : undefined;
    const dest = liveDests.find(x => x.id === data.destId);
    const id = existing?.id || `MR-${uid()}`;
    const row: MaintenanceRequest = {
      ...(existing || {} as MaintenanceRequest),
      id, requestNo: existing?.requestNo || nextRef(d.requests.rows, 'requestNo', 'MR-'),
      destId: String(data.destId || ''), destName: dest?.name || String(data.destName || ''),
      zoneId: String(data.zoneId || ''), facilityId: String(data.facilityId || ''), assetId: String(data.assetId || ''),
      requestDate: String(data.requestDate || today()), reportedBy: String(data.reportedBy || ctx.currentUser?.name || ''),
      category: String(data.category || ''), description: String(data.description || ''),
      priority: String(data.priority || 'Medium'), severity: String(data.severity || 'Medium'),
      safetyImpact: String(data.safetyImpact || 'None'), operationalImpact: String(data.operationalImpact || 'Low'),
      attachments: String(data.attachments || ''), requestedCompletionDate: String(data.requestedCompletionDate || ''),
      estimatedCost: toNum(data.estimatedCost), suggestedAction: String(data.suggestedAction || ''),
      assignedManager: String(data.assignedManager || ''), status: existing?.status || 'Draft',
      comments: String(data.comments || ''), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.requests.setRows(prev => existing ? prev.map(x => x.id === id ? row : x) : [row, ...prev]);
    d.requests.pushRow(row);
    ctx.audit(existing ? 'Maintenance request updated' : 'Maintenance request created', 'maintenance_requests', id, `${row.requestNo} · ${row.category} · ${dest?.name || ''}`);
    ctx.toast(existing ? 'Maintenance request updated.' : 'Maintenance request created as draft.');
    setReqForm(null);
  };

  const submitRequest = (r: MaintenanceRequest) => {
    d.requests.mutateField(r.id, { status: 'Submitted', updatedDate: today() } as Partial<MaintenanceRequest>);
    ctx.audit('Maintenance request submitted', 'maintenance_requests', r.id, r.requestNo);
    ctx.notify('Maintenance', `Request ${r.requestNo} submitted`, `${r.destName}: ${r.description.slice(0, 90)}`, r.id, 'maintenance_requests', r.priority === 'Critical' ? 'High' : 'Normal');
    ctx.toast('Request submitted for review.');
  };

  const openDecision = (table: string, row: MaintenanceRequest | WorkOrder, entity: string, next: string, submittedBy: string, destId: string, destName: string, patch?: Record<string, unknown>) => {
    setDecisionRow({ table, row, entity, previous: row.status, next, submittedBy, destId, destName, patch });
    setDecisionComments('');
  };

  const submitDecision = (decision: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    if (!decisionRow) return;
    const { table, row, entity, previous, next, submittedBy, destId, destName, patch } = decisionRow;
    const ok = decide({
      table, id: row.id, entity, entityId: (row as MaintenanceRequest).requestNo || (row as WorkOrder).workOrderNo || row.id,
      destId, destName, decision, previousStatus: previous, newStatus: next, comments: decisionComments,
      submittedBy, patch: { ...(patch || {}), status: decision === 'Approved' ? next : decision === 'Rejected' ? 'Rejected' : previous },
      apply: () => {
        const newStatus = decision === 'Approved' ? next : decision === 'Rejected' ? 'Rejected' : previous;
        if (table === 'maintenance_requests') d.requests.mutateField(row.id, { status: newStatus, updatedDate: today() } as Partial<MaintenanceRequest>);
        else d.workOrders.mutateField(row.id, { status: newStatus, updatedDate: today() } as Partial<WorkOrder>);
      },
    });
    if (ok) setDecisionRow(null);
  };

  const convertToWorkOrder = (r: MaintenanceRequest) => {
    if (r.status !== 'Approved') { ctx.toast('Only approved requests can be converted to work orders.'); return; }
    if (d.workOrders.rows.some(w => w.requestId === r.id && !Number(w.softDeleted || 0))) { ctx.toast('A work order already exists for this request.'); return; }
    const wo: WorkOrder = {
      id: `WO-${uid()}`, workOrderNo: nextRef(d.workOrders.rows, 'workOrderNo', 'WO-'),
      requestId: r.id, requestNo: r.requestNo, destId: r.destId, destName: r.destName, zoneId: r.zoneId,
      facilityId: r.facilityId, assetId: r.assetId, scopeOfWork: r.description, assignedTo: r.assignedManager,
      assignedRole: 'Maintenance', priority: r.priority, maintenanceType: 'Corrective',
      scheduledStart: r.requestedCompletionDate || '', scheduledEnd: r.requestedCompletionDate || '',
      actualStart: '', actualEnd: '', labourHours: 0, materials: '', equipment: '',
      contractorCharges: 0, transportCosts: 0, estimatedCost: toNum(r.estimatedCost), approvedCost: 0, actualCost: 0,
      beforePhotos: r.attachments || '', afterPhotos: '', completionChecklist: '', technicalNotes: '',
      inspectionResults: '', supervisorApproval: '', safetyVerification: '', poRef: '', invoiceRef: '',
      completionReport: '', status: 'Approved', createdBy: ctx.currentUser?.username || '', createdDate: today(),
      updatedDate: today(), updatedBy: ctx.currentUser?.username || '', softDeleted: 0,
    };
    d.workOrders.setRows(prev => [wo, ...prev]);
    d.workOrders.pushRow(wo);
    d.requests.mutateField(r.id, { status: 'Converted', updatedDate: today() } as Partial<MaintenanceRequest>);
    ctx.audit('Work order created from request', 'destination_work_orders', wo.id, `${wo.workOrderNo} ← ${r.requestNo}`);
    ctx.notify('Maintenance', `Work order ${wo.workOrderNo} created`, `${r.destName}: ${r.description.slice(0, 90)}`, wo.id, 'destination_work_orders', r.priority === 'Critical' ? 'High' : 'Normal');
    ctx.toast(`Work order ${wo.workOrderNo} created.`);
    setTab('workorders');
  };

  const woFields: FieldDef[] = [
    { key: 'status', label: 'Workflow status', type: 'select', options: WORK_ORDER_STATUSES, required: true },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES },
    { key: 'maintenanceType', label: 'Maintenance type', type: 'select', options: MAINTENANCE_TYPES },
    { key: 'assignedTo', label: 'Assigned ranger / technician / contractor', type: 'select', optionPairs: [...ctx.employeeOptions, ...ctx.vendorOptions] },
    { key: 'assignedRole', label: 'Assigned role' },
    { key: 'scheduledStart', label: 'Scheduled start', type: 'date' },
    { key: 'scheduledEnd', label: 'Scheduled end', type: 'date' },
    { key: 'actualStart', label: 'Actual start', type: 'date' },
    { key: 'actualEnd', label: 'Actual completion', type: 'date' },
    { key: 'labourHours', label: 'Labour hours', type: 'number' },
    { key: 'estimatedCost', label: 'Estimated cost', type: 'money' },
    { key: 'approvedCost', label: 'Approved cost', type: 'money' },
    { key: 'actualCost', label: 'Actual cost', type: 'money' },
    { key: 'contractorCharges', label: 'Contractor charges', type: 'money' },
    { key: 'transportCosts', label: 'Transport costs', type: 'money' },
    { key: 'poRef', label: 'Purchase order reference' },
    { key: 'invoiceRef', label: 'Invoice reference' },
    { key: 'beforePhotos', label: 'Before-work photograph references', type: 'textarea' },
    { key: 'afterPhotos', label: 'After-work photograph references', type: 'textarea' },
    { key: 'completionChecklist', label: 'Work completion checklist', type: 'textarea' },
    { key: 'materials', label: 'Materials and spare parts used', type: 'textarea' },
    { key: 'equipment', label: 'Equipment used', type: 'textarea' },
    { key: 'technicalNotes', label: 'Technical notes / findings', type: 'textarea' },
    { key: 'inspectionResults', label: 'Quality inspection findings', type: 'textarea' },
    { key: 'supervisorApproval', label: 'Supervisor approval (name / reference)' },
    { key: 'safetyVerification', label: 'Safety verification (name / reference)' },
    { key: 'completionReport', label: 'Completion report', type: 'textarea' },
    { key: 'scopeOfWork', label: 'Scope of work', type: 'textarea', required: true },
  ];

  const saveWo = (data: Record<string, unknown>) => {
    if (!woForm) return;
    const next: WorkOrder = { ...woForm, ...data, status: String(data.status || woForm.status), updatedDate: today(), updatedBy: ctx.currentUser?.username || '' } as WorkOrder;
    const safetyReq = safetyRequiredFor(next, d.requests.rows);
    if (next.status === 'Closed') {
      if (!ctx.canFinance) { ctx.toast('Cost approval / closure requires a finance role.'); return; }
      const check = canCloseWorkOrder(next, safetyReq);
      if (!check.ok) { ctx.toast(`Cannot close: missing ${check.missing.join(', ')}.`); return; }
    }
    if (next.status === 'Safety Verification' && safetyReq && !next.safetyVerification) { ctx.toast('Safety verification evidence is required for this work order.'); return; }
    d.workOrders.setRows(prev => prev.map(x => x.id === next.id ? next : x));
    d.workOrders.pushRow(next);
    ctx.audit(`Work order status → ${next.status}`, 'destination_work_orders', next.id, `${next.workOrderNo} · cost ${formatMoney(toNum(next.actualCost))}`);

    /* On closure create a single cost record (no duplicate ledger entries). */
    if (next.status === 'Closed' && !d.costs.rows.some(c => c.workOrderId === next.id)) {
      const costId = `DC-${uid()}`;
      const cost = {
        id: costId, costNo: nextRef(d.costs.rows, 'costNo', 'COST-'), destId: next.destId, destName: next.destName,
        workOrderId: next.id, workOrderNo: next.workOrderNo,
        category: categoryToCost(d.requests.rows.find(r => r.id === next.requestId)?.category || '', toNum(next.contractorCharges)),
        description: `Maintenance closure — ${next.workOrderNo}`, amount: toNum(next.actualCost),
        vendorId: '', vendorName: next.assignedTo, invoiceRef: next.invoiceRef, poRef: next.poRef,
        paymentStatus: 'Pending', paidAmount: 0, paymentDate: '', approvedBy: ctx.currentUser?.name || '',
        approvedDate: today(), createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
      };
      d.costs.setRows(prev => [cost, ...prev]); d.costs.pushRow(cost);
      if (!d.invoices.rows.some(i => i.workOrderId === next.id && i.invoiceNo === next.invoiceRef && next.invoiceRef)) {
        ctx.notify('Finance', `Cost recorded for ${next.workOrderNo}`, `${next.destName}: ${formatMoney(toNum(next.actualCost))} awaiting invoice validation.`, costId, 'destination_costs', 'Normal');
      }
      /* Reflect cumulative cost on the destination profile. */
      const dest = d.destinations.rows.find(x => x.id === next.destId);
      if (dest) d.destinations.mutateField(dest.id, { cumulativeCosts: toNum(dest.cumulativeCosts) + toNum(next.actualCost), updatedDate: today() } as never);
    }
    if (next.status === 'Scheduled' && next.assignedTo) {
      ctx.notify('Maintenance', `Work order ${next.workOrderNo} scheduled`, `${next.destName}: assigned to ${next.assignedTo}.`, next.id, 'destination_work_orders');
    }
    ctx.toast('Work order updated.');
    setWoForm(null);
  };

  /* Preventive schedules */
  const scheduleFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'assetId', label: 'Asset', type: 'select', optionPairs: assetPairs },
    { key: 'facilityId', label: 'Facility', type: 'select', optionPairs: facilityPairs },
    { key: 'checklist', label: 'Maintenance checklist / task', type: 'textarea', required: true },
    { key: 'frequency', label: 'Frequency', type: 'select', options: FREQUENCIES, required: true },
    { key: 'lastCompletion', label: 'Last completion', type: 'date' },
    { key: 'nextDue', label: 'Next due', type: 'date', required: true },
    { key: 'responsibleTeam', label: 'Responsible team', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'estimatedCost', label: 'Estimated cost', type: 'money' },
    { key: 'requiredMaterials', label: 'Required materials', type: 'textarea' },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Paused', 'Completed', 'Cancelled'] },
  ];

  const saveSchedule = (data: Record<string, unknown>) => {
    const existing = scheduleForm?.mode === 'edit' ? scheduleForm.row : undefined;
    const dest = liveDests.find(x => x.id === data.destId);
    const row: MaintenanceSchedule = {
      ...(existing || {} as MaintenanceSchedule),
      id: existing?.id || `MS-${uid()}`, scheduleNo: existing?.scheduleNo || nextRef(d.schedules.rows, 'scheduleNo', 'MS-'),
      destId: String(data.destId || ''), destName: dest?.name || '', assetId: String(data.assetId || ''),
      facilityId: String(data.facilityId || ''), zoneId: existing?.zoneId || '', checklist: String(data.checklist || ''),
      frequency: String(data.frequency || ''), lastCompletion: String(data.lastCompletion || ''),
      nextDue: String(data.nextDue || ''), responsibleTeam: String(data.responsibleTeam || ''),
      estimatedCost: toNum(data.estimatedCost), requiredMaterials: String(data.requiredMaterials || ''),
      overdue: String(data.nextDue || '') < today() ? 1 : 0, completionEvidence: existing?.completionEvidence || '',
      status: String(data.status || 'Active'), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.schedules.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.schedules.pushRow(row);
    ctx.audit(existing ? 'Preventive schedule updated' : 'Preventive schedule created', 'maintenance_schedules', row.id, `${row.scheduleNo} · ${row.frequency}`);
    ctx.toast('Preventive schedule saved.');
    setScheduleForm(null);
  };

  const generateFromSchedule = (s: MaintenanceSchedule) => {
    const exists = d.workOrders.rows.some(w => w.requestId === s.id && w.maintenanceType === 'Preventive' && !Number(w.softDeleted || 0));
    if (exists) { ctx.toast('A preventive work order already exists for this schedule.'); return; }
    const wo: WorkOrder = {
      id: `WO-${uid()}`, workOrderNo: nextRef(d.workOrders.rows, 'workOrderNo', 'WO-'), requestId: s.id, requestNo: s.scheduleNo,
      destId: s.destId, destName: s.destName, zoneId: s.zoneId, facilityId: s.facilityId, assetId: s.assetId,
      scopeOfWork: `Preventive maintenance: ${s.checklist}`, assignedTo: s.responsibleTeam, assignedRole: 'Preventive Maintenance',
      priority: s.overdue ? 'High' : 'Medium', maintenanceType: 'Preventive', scheduledStart: s.nextDue, scheduledEnd: s.nextDue,
      actualStart: '', actualEnd: '', labourHours: 0, materials: s.requiredMaterials, equipment: '', contractorCharges: 0,
      transportCosts: 0, estimatedCost: toNum(s.estimatedCost), approvedCost: 0, actualCost: 0, beforePhotos: '',
      afterPhotos: '', completionChecklist: '', technicalNotes: '', inspectionResults: '', supervisorApproval: '',
      safetyVerification: '', poRef: '', invoiceRef: '', completionReport: '', status: 'Scheduled',
      createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(), updatedBy: '', softDeleted: 0,
    };
    d.workOrders.setRows(prev => [wo, ...prev]); d.workOrders.pushRow(wo);
    ctx.audit('Preventive work order generated', 'destination_work_orders', wo.id, `${wo.workOrderNo} ← ${s.scheduleNo}`);
    ctx.notify('Maintenance', `Preventive job ${wo.workOrderNo} generated`, `${s.destName}: ${s.checklist.slice(0, 90)}`, wo.id, 'destination_work_orders', s.overdue ? 'High' : 'Normal');
    ctx.toast(`Generated ${wo.workOrderNo}.`);
    setTab('workorders');
  };

  const generateAllDue = () => {
    const due = schedules.filter(s => s.status === 'Active' && s.nextDue && s.nextDue <= today() && !d.workOrders.rows.some(w => w.requestId === s.id && w.maintenanceType === 'Preventive' && !Number(w.softDeleted || 0)));
    if (!due.length) { ctx.toast('No due preventive schedules without an existing work order.'); return; }
    due.forEach(generateFromSchedule);
    ctx.toast(`${due.length} preventive work order(s) generated.`);
  };

  const completeSchedule = (s: MaintenanceSchedule, evidence: string) => {
    const next = addDays(today(), s.frequency === 'Daily' ? 1 : s.frequency === 'Weekly' ? 7 : s.frequency === 'Quarterly' ? 90 : s.frequency === 'Annual' ? 365 : 30);
    d.schedules.mutateField(s.id, { lastCompletion: today(), nextDue: next, overdue: 0, completionEvidence: evidence, updatedDate: today() } as Partial<MaintenanceSchedule>);
    ctx.audit('Preventive schedule completed', 'maintenance_schedules', s.id, `Evidence: ${evidence.slice(0, 120)} · next ${next}`);
    ctx.toast('Schedule completion recorded with evidence.');
  };

  /* Report */
  const reportRowsFor = (wo: WorkOrder) => {
    const costRows = d.costs.rows.filter(c => c.workOrderId === wo.id);
    const invRows = d.invoices.rows.filter(i => i.workOrderId === wo.id);
    const req = d.requests.rows.find(r => r.id === wo.requestId);
    const invoiced = invRows.reduce((s, i) => s + toNum(i.amount), 0);
    const paid = invRows.reduce((s, i) => s + toNum(i.paidAmount), 0);
    return { costRows, invRows, req, invoiced, paid, outstanding: Math.max(0, invoiced - paid), costTotal: costRows.reduce((s, c) => s + toNum(c.amount), 0) };
  };

  const reportHtml = (wo: WorkOrder) => {
    const r = reportRowsFor(wo);
    const req = r.req;
    const rows = (label: string, value: React.ReactNode) => `<tr><th style="width:220px">${label}</th><td>${value ?? '—'}</td></tr>`;
    return `<h1>Maintenance Completion Report</h1><div class="muted">Report ID RPT-${wo.workOrderNo} · Work order ${wo.workOrderNo}</div>
      <h2>Job details</h2><table>${rows('Destination', wo.destName)}${rows('Location / asset', `${d.zones.rows.find(z => z.id === wo.zoneId)?.name || ''} ${d.assets.rows.find(a => a.id === wo.assetId)?.name || ''}`)}${rows('Category', req?.category || '')}${rows('Priority', wo.priority)}${rows('Assigned team / contractor', wo.assignedTo)}</table>
      <h2>Problem details</h2><table>${rows('Original issue', req?.description || wo.scopeOfWork)}${rows('Date reported', req?.requestDate || '')}${rows('Initial condition', req?.severity || '')}${rows('Risk identified', req?.safetyImpact || 'None')}${rows('Before photographs', wo.beforePhotos)}</table>
      <h2>Work performed</h2><table>${rows('Work description', wo.scopeOfWork)}${rows('Completion checklist', wo.completionChecklist)}${rows('Findings / root cause', wo.technicalNotes)}${rows('Materials used', wo.materials)}${rows('Labour hours', wo.labourHours)}${rows('Equipment used', wo.equipment)}${rows('Completion date', wo.actualEnd)}${rows('Completion report', wo.completionReport)}</table>
      <h2>Financial breakdown</h2><table>${rows('Initial estimate', formatMoney(toNum(wo.estimatedCost)))}${rows('Approved amount', formatMoney(toNum(wo.approvedCost)))}${rows('Contractor charges', formatMoney(toNum(wo.contractorCharges)))}${rows('Transport charges', formatMoney(toNum(wo.transportCosts)))}${rows('Recorded cost ledger', formatMoney(r.costTotal))}${rows('Total actual cost', formatMoney(toNum(wo.actualCost)))}${rows('Budget variance', formatMoney(toNum(wo.actualCost) - toNum(wo.estimatedCost)))}${rows('Amount invoiced', formatMoney(r.invoiced))}${rows('Amount paid', formatMoney(r.paid))}${rows('Outstanding amount', formatMoney(r.outstanding))}</table>
      <h2>Verification</h2><table>${rows('After-work photographs', wo.afterPhotos)}${rows('Inspection findings', wo.inspectionResults)}${rows('Safety verification', wo.safetyVerification)}${rows('Supervisor approval', wo.supervisorApproval)}${rows('Approver / date', `${ctx.currentUser?.name || ''} · ${today()}`)}${rows('Status', wo.status)}</table>`;
  };

  const reportFields: FieldDef[] = [
    { key: 'actualEnd', label: 'Completion date', type: 'date' },
    { key: 'actualCost', label: 'Actual cost', type: 'money' },
    { key: 'completionReport', label: 'Correction note / completion report', type: 'textarea', required: true },
  ];

  const correctReport = (data: Record<string, unknown>) => {
    if (!report) return;
    const next = { ...report, actualEnd: String(data.actualEnd || report.actualEnd), actualCost: toNum(data.actualCost), completionReport: String(data.completionReport || ''), updatedDate: today() };
    d.workOrders.setRows(prev => prev.map(w => w.id === next.id ? next : w));
    d.workOrders.pushRow(next);
    ctx.audit('Maintenance report corrected', 'destination_work_orders', next.id, `Actual cost → ${formatMoney(toNum(next.actualCost))} · ${String(data.completionReport).slice(0, 120)}`);
    ctx.toast('Report corrected with revision history.');
    setReport(null);
  };

  const exportRegister = () => {
    if (tab === 'requests') ctx.exportCsv('maintenance-requests', requests, r => ({ Request: r.requestNo, Destination: r.destName, Category: r.category, Priority: r.priority, Status: r.status, Requested: r.requestDate, Estimate: toNum(r.estimatedCost) }));
    else if (tab === 'workorders') ctx.exportCsv('work-orders', workOrders, w => ({ WorkOrder: w.workOrderNo, Destination: w.destName, Assigned: w.assignedTo, Priority: w.priority, Status: w.status, ScheduledEnd: w.scheduledEnd, ActualCost: toNum(w.actualCost) }));
    else ctx.exportCsv('preventive-schedules', schedules, s => ({ Schedule: s.scheduleNo, Destination: s.destName, Frequency: s.frequency, NextDue: s.nextDue, Overdue: s.overdue ? 'Yes' : 'No', Estimate: toNum(s.estimatedCost) }));
  };

  const reqPaged = requests.slice(skip, skip + size);
  const woPaged = workOrders.slice(rSkip, rSkip + rSize);
  const schPaged = schedules.slice(sSkip, sSkip + sSize);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Maintenance & CMMS</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Requests → approved work orders → evidence → quality/safety verification → cost approval → closure.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {tab === 'requests' && <button className="btn-submit" onClick={() => setReqForm({ mode: 'new' })}>+ New Request</button>}
          {tab === 'preventive' && <><button className="btn-sm" onClick={generateAllDue}>Generate due work orders</button><button className="btn-submit" onClick={() => setScheduleForm({ mode: 'new' })}>+ New Schedule</button></>}
          <button className="btn-sm" onClick={exportRegister}>Export CSV</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4, marginTop: 10, marginBottom: 8, flexWrap: 'wrap' }}>
        {([['requests', 'Maintenance Requests'], ['workorders', 'Work Orders'], ['preventive', 'Preventive Schedules'], ['reports', 'Maintenance Reports']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #006B97)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginBottom: 10 }}>
        <Kpi label="Open requests" value={requests.filter(r => ['Submitted', 'Review'].includes(r.status)).length} onClick={() => setTab('requests')} />
        <Kpi label="Approved requests" value={requests.filter(r => r.status === 'Approved').length} onClick={() => setTab('requests')} />
        <Kpi label="Active work orders" value={workOrders.filter(w => ['Approved', 'Scheduled', 'In Progress', 'Awaiting Materials', 'On Hold', 'Emergency Work', 'Reopened'].includes(w.status)).length} onClick={() => setTab('workorders')} />
        <Kpi label="Overdue jobs" value={overdue.length} warn onClick={() => setTab('workorders')} />
        <Kpi label="Completed jobs" value={completed.length} onClick={() => setTab('workorders')} />
        <Kpi label="Overdue preventive" value={schedules.filter(s => s.overdue || (s.nextDue && s.nextDue < today() && s.status === 'Active')).length} warn onClick={() => setTab('preventive')} />
        <Kpi label="Actual cost" value={formatMoney(workOrders.reduce((s, w) => s + toNum(w.actualCost), 0))} onClick={() => setTab('reports')} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search records…" value={q} onChange={e => { setQ(e.target.value); setPage(0); setRPage(0); }} style={{ minWidth: 200 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); setRPage(0); setSPage(0); }}>
            <option value="">All destinations</option>
            {liveDests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); setRPage(0); setSPage(0); }}>
            <option value="">All statuses</option>
            {(tab === 'preventive' ? ['Active', 'Paused', 'Completed', 'Cancelled'] : tab === 'workorders' ? WORK_ORDER_STATUSES : REQUEST_STATUSES).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="form-select" value={priorityFilter} onChange={e => { setPriorityFilter(e.target.value); setPage(0); setRPage(0); }}>
            <option value="">All priorities</option>
            {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </Toolbar>

        {tab === 'requests' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Request', 'Destination', 'Category', 'Priority', 'Safety', 'Status', 'Requested', 'Estimate', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {reqPaged.map(r => (
                    <tr key={r.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11 }}>{r.requestNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{r.reportedBy}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{r.destName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{r.category}</td>
                      <td style={{ padding: 6 }}><EvBadge s={r.priority} /></td>
                      <td style={{ padding: 6, fontSize: 10.5, color: r.safetyImpact === 'High' || r.safetyImpact === 'Severe' ? '#A32A22' : undefined }}>{r.safetyImpact}</td>
                      <td style={{ padding: 6 }}><EvBadge s={r.status} /></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{r.requestDate}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(r.estimatedCost))}</td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        {r.status === 'Draft' && <button className="btn-sm" onClick={() => submitRequest(r)}>Submit</button>}
                        {['Submitted', 'Review'].includes(r.status) && <button className="btn-sm" onClick={() => openDecision('maintenance_requests', r, 'maintenance request', 'Approved', r.reportedBy || r.createdBy, r.destId, r.destName)}>Decide</button>}
                        {r.status === 'Approved' && <button className="btn-sm" onClick={() => convertToWorkOrder(r)}>→ Work order</button>}
                        {!['Converted', 'Cancelled', 'Rejected'].includes(r.status) && <button className="btn-sm" onClick={() => setReqForm({ mode: 'edit', row: r })}>Edit</button>}
                      </td>
                    </tr>
                  ))}
                  {!reqPaged.length && <EmptyRow colSpan={9} msg="No maintenance requests match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={size} total={requests.length} setPage={setPage} />
          </>
        )}

        {tab === 'workorders' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['WO', 'Destination', 'Scope', 'Assigned', 'Scheduled', 'Status', 'Actual cost', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {woPaged.map(w => (
                    <tr key={w.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11 }}>{w.workOrderNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{w.maintenanceType || 'Corrective'}</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{w.destName}</td>
                      <td style={{ padding: 6, fontSize: 11, maxWidth: 240 }}>{String(w.scopeOfWork || '').slice(0, 80)}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{w.assignedTo || '—'}</td>
                      <td style={{ padding: 6, fontSize: 11, color: w.scheduledEnd && w.scheduledEnd < today() && !['Closed', 'Cancelled'].includes(w.status) ? '#A32A22' : undefined }}>{w.scheduledEnd || '—'}</td>
                      <td style={{ padding: 6 }}><EvBadge s={w.status} /></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(w.actualCost))}</td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        <button className="btn-sm" onClick={() => setWoForm(w)}>Update</button>{' '}
                        {['Completed', 'Quality Inspection', 'Safety Verification', 'Cost Approval', 'Closed'].includes(w.status) && <button className="btn-sm" onClick={() => { setReport(w); setTab('reports'); }}>Report</button>}
                      </td>
                    </tr>
                  ))}
                  {!woPaged.length && <EmptyRow colSpan={8} msg="No work orders match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={rPage} size={rSize} total={workOrders.length} setPage={setRPage} />
          </>
        )}

        {tab === 'preventive' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Schedule', 'Destination', 'Checklist', 'Frequency', 'Next due', 'Team', 'Estimate', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {schPaged.map(s => (
                    <tr key={s.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.scheduleNo}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.destName}</td>
                      <td style={{ padding: 6, fontSize: 11, maxWidth: 220 }}>{String(s.checklist || '').slice(0, 60)}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.frequency}</td>
                      <td style={{ padding: 6, fontSize: 11, color: s.nextDue && s.nextDue < today() ? '#A32A22' : undefined }}>{s.nextDue}{s.nextDue && s.nextDue < today() ? ' (overdue)' : ''}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.responsibleTeam}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(s.estimatedCost))}</td>
                      <td style={{ padding: 6 }}><EvBadge s={s.status} /></td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        <button className="btn-sm" onClick={() => generateFromSchedule(s)}>Generate WO</button>{' '}
                        <button className="btn-sm" onClick={() => {
                          const evidence = prompt('Completion evidence reference (photograph, report or inspection ID):');
                          if (evidence && evidence.trim()) completeSchedule(s, evidence.trim());
                        }}>Complete</button>{' '}
                        <button className="btn-sm" onClick={() => setScheduleForm({ mode: 'edit', row: s })}>Edit</button>
                      </td>
                    </tr>
                  ))}
                  {!schPaged.length && <EmptyRow colSpan={9} msg="No preventive schedules created." />}
                </tbody>
              </table>
            </div>
            <Pager page={sPage} size={sSize} total={schedules.length} setPage={setSPage} />
          </>
        )}

        {tab === 'reports' && (
          <ReportTable rows={completed} requests={d.requests.rows} costs={d.costs.rows} invoices={d.invoices.rows} onOpen={setReport} />
        )}
      </div>

      {reqForm && <RecordForm title={reqForm.mode === 'edit' ? 'Edit maintenance request' : 'New maintenance request'} fields={requestFields}
        initial={reqForm.mode === 'edit' && reqForm.row ? { ...reqForm.row } : { destId: destFilter, requestDate: today(), priority: 'Medium', severity: 'Medium', safetyImpact: 'None', operationalImpact: 'Low', reportedBy: ctx.currentUser?.name || '' }}
        onSubmit={saveRequest} onClose={() => setReqForm(null)} submitLabel={reqForm.mode === 'edit' ? 'Save' : 'Create draft'} width={780} />}

      {woForm && <RecordForm title={`Update work order ${woForm.workOrderNo}`} fields={woFields} initial={{ ...woForm }} onSubmit={saveWo} onClose={() => setWoForm(null)} submitLabel="Save work order" width={820} />}

      {scheduleForm && <RecordForm title={scheduleForm.mode === 'edit' ? 'Edit preventive schedule' : 'New preventive schedule'} fields={scheduleFields}
        initial={scheduleForm.mode === 'edit' && scheduleForm.row ? { ...scheduleForm.row } : { destId: destFilter, frequency: 'Monthly', nextDue: addDays(today(), 30), status: 'Active' }}
        onSubmit={saveSchedule} onClose={() => setScheduleForm(null)} width={720} />}

      {decisionRow && (
        <Modal title={`${decisionRow.entity} decision`} onClose={() => setDecisionRow(null)}
          footer={<>
            <button className="btn-cancel" onClick={() => setDecisionRow(null)}>Cancel</button>
            <button className="btn-sm" onClick={() => submitDecision('Returned for Revision')}>Return</button>
            <button className="btn-sm" style={{ color: '#A32A22' }} onClick={() => submitDecision('Rejected')}>Reject</button>
            <button className="btn-submit" onClick={() => submitDecision('Approved')}>Approve → {decisionRow.next}</button>
          </>}>
          <div style={{ fontSize: 11.5, marginBottom: 8 }}>
            {decisionRow.entity} <strong>{((decisionRow.row as MaintenanceRequest).requestNo || (decisionRow.row as WorkOrder).workOrderNo)}</strong> will move from <strong>{decisionRow.previous}</strong> to <strong>{decisionRow.next}</strong>.
          </div>
          <div className="form-group">
            <label className="form-label">Decision comments</label>
            <textarea className="form-input" style={{ width: '100%', minHeight: 60 }} value={decisionComments} onChange={e => setDecisionComments(e.target.value)} />
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Approvals are written to the immutable approval trail and audit log. You cannot approve a record you created.</div>
        </Modal>
      )}

      {report && (
        <Modal title={`Maintenance report ${report.workOrderNo}`} onClose={() => setReport(null)} width={860}
          footer={<>
            <button className="btn-cancel" onClick={() => setReport(null)}>Close</button>
            <button className="btn-sm" onClick={() => printReport(`Maintenance report ${report.workOrderNo}`, reportHtml(report))}>Print / PDF</button>
            <button className="btn-sm" onClick={() => {
              const r = reportRowsFor(report);
              ctx.exportCsv(`maintenance-report-${report.workOrderNo}`, [{ ...report, invoiced: r.invoiced, paid: r.paid, outstanding: r.outstanding }], x => ({
                WorkOrder: x.workOrderNo, Destination: x.destName, Status: x.status, Category: x.maintenanceType || '', Assigned: x.assignedTo,
                Estimated: toNum(x.estimatedCost), Approved: toNum(x.approvedCost), Actual: toNum(x.actualCost), Invoiced: x.invoiced, Paid: x.paid, Outstanding: x.outstanding,
              }));
            }}>CSV</button>
            <button className="btn-submit" onClick={() => {
              const form = document.getElementById('report-correction-anchor');
              if (form) form.scrollIntoView({ behavior: 'smooth' });
            }}>Correct report</button>
          </>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <h4 style={{ margin: '4px 0' }}>Job details</h4>
              {[['Work order', report.workOrderNo], ['Destination', report.destName], ['Category', d.requests.rows.find(r => r.id === report.requestId)?.category || '—'], ['Priority', report.priority], ['Assigned', report.assignedTo], ['Completion', report.actualEnd || '—']].map(([k, v]) => <div key={k} style={{ fontSize: 11 }}><span style={{ color: 'var(--text-sub)' }}>{k}: </span>{v}</div>)}
              <h4 style={{ margin: '12px 0 4px' }}>Problem & work performed</h4>
              <div style={{ fontSize: 11 }}>{d.requests.rows.find(r => r.id === report.requestId)?.description || report.scopeOfWork}</div>
              <div style={{ fontSize: 11, marginTop: 6 }}>{report.technicalNotes || 'No technical notes recorded.'}</div>
              <div style={{ fontSize: 11, marginTop: 6 }}>{report.completionReport || 'No completion narrative recorded.'}</div>
            </div>
            <div>
              <h4 style={{ margin: '4px 0' }}>Financial breakdown</h4>
              {(() => { const r = reportRowsFor(report); return (
                <table style={{ width: '100%', fontSize: 11 }}>
                  <tbody>
                    {[['Initial estimate', toNum(report.estimatedCost)], ['Approved amount', toNum(report.approvedCost)], ['Contractor charges', toNum(report.contractorCharges)], ['Transport', toNum(report.transportCosts)], ['Cost ledger', r.costTotal], ['Total actual', toNum(report.actualCost)], ['Amount invoiced', r.invoiced], ['Amount paid', r.paid], ['Outstanding', r.outstanding]].map(([k, v]) => (
                      <tr key={String(k)}><td style={{ padding: '2px 4px', color: 'var(--text-sub)' }}>{k}</td><td style={{ padding: '2px 4px', textAlign: 'right' }}>{formatMoney(Number(v))}</td></tr>
                    ))}
                  </tbody>
                </table>
              ); })()}
              <h4 style={{ margin: '12px 0 4px' }}>Verification</h4>
              {[['After photos', report.afterPhotos], ['Inspection findings', report.inspectionResults], ['Safety verification', report.safetyVerification], ['Supervisor approval', report.supervisorApproval], ['Status', report.status]].map(([k, v]) => <div key={k} style={{ fontSize: 11 }}><span style={{ color: 'var(--text-sub)' }}>{k}: </span>{v || '—'}</div>)}
              <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>Revision history is retained in the destination audit log.</div>
            </div>
          </div>
          <div id="report-correction-anchor" style={{ marginTop: 14 }}>
            <CorrectReport fields={reportFields} initial={{ actualEnd: report.actualEnd, actualCost: report.actualCost, completionReport: '' }} onSubmit={correctReport} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function ReportTable({ rows, requests, costs, invoices, onOpen }: {
  rows: WorkOrder[]; requests: MaintenanceRequest[]; costs: { id: string; workOrderId: string; amount: number }[];
  invoices: { id: string; workOrderId: string; amount: number; paidAmount: number }[]; onOpen: (w: WorkOrder) => void;
}) {
  const [q, setQ] = useState('');
  const filtered = rows.filter(w => !q || `${w.workOrderNo} ${w.destName} ${w.assignedTo}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <Toolbar><input className="form-input" placeholder="Search reports by WO, destination or contractor…" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 280 }} /></Toolbar>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Report', 'Destination', 'Category', 'Completed', 'Assigned', 'Actual cost', 'Invoiced', 'Paid', 'Outstanding', ''].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
          <tbody>
            {filtered.map(w => {
              const inv = invoices.filter(i => i.workOrderId === w.id);
              const invoiced = inv.reduce((s, i) => s + toNum(i.amount), 0);
              const paid = inv.reduce((s, i) => s + toNum(i.paidAmount), 0);
              const req = requests.find(r => r.id === w.requestId);
              return (
                <tr key={w.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                  <td style={{ padding: 6, fontSize: 11 }}>RPT-{w.workOrderNo}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{w.destName}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{req?.category || w.maintenanceType || '—'}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{w.actualEnd || '—'}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{w.assignedTo}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(w.actualCost))}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(invoiced)}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(paid)}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(Math.max(0, invoiced - paid))}</td>
                  <td style={{ padding: 6 }}><button className="btn-sm" onClick={() => onOpen(w)}>Open</button></td>
                </tr>
              );
            })}
            {!filtered.length && <EmptyRow colSpan={10} msg="No completed maintenance reports." />}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>
        Totals: actual {formatMoney(filtered.reduce((s, w) => s + toNum(w.actualCost), 0))} ·
        invoiced {formatMoney(filtered.reduce((s, w) => s + invoices.filter(i => i.workOrderId === w.id).reduce((a, i) => a + toNum(i.amount), 0), 0))} ·
        cost ledger {formatMoney(costs.filter(c => filtered.some(w => w.id === c.workOrderId)).reduce((s, c) => s + toNum(c.amount), 0))}
      </div>
    </div>
  );
}

function CorrectReport({ fields, initial, onSubmit }: { fields: FieldDef[]; initial: Record<string, unknown>; onSubmit: (d: Record<string, unknown>) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button className="btn-sm" onClick={() => setOpen(v => !v)}>{open ? 'Hide correction form' : 'Correct report (authorised)'}</button>
      {open && <div style={{ marginTop: 8 }}><RecordForm title="Correct maintenance report" fields={fields} initial={initial} onSubmit={onSubmit} onClose={() => setOpen(false)} submitLabel="Save correction" /></div>}
    </div>
  );
}
