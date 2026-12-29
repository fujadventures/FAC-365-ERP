import { IT_DATA_TABLES, isItProject } from '@/lib/it-workflow';
import {isHrAdmin} from '@/lib/hr-roles';
import { NextRequest, NextResponse } from 'next/server';
import { getAll, createOrUpdate, deleteById, bumpDataStamp } from '@/app/api/sync/store';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limiter';
import { getDb, queryById, remove, saveDb, upsert } from '@/lib/db';
import {canReadFinance,isFinanceStaff} from '@/lib/finance-access';
import { eventBudgetHold } from '@/lib/event-finance';
import { budgetCodec } from '@/lib/finance-datasets';
import { budgetPlanWrite, isBudgetPlanRow } from '@/lib/budget-plan';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import {
  stripSecretColumns, ASSET_READ_ONLY, DESTINATION_READ_ONLY, EVENT_DATA_TABLES, EXPLORATION_READ_ONLY, SERVICES_READ_ONLY, MARKETING_READ_ONLY, STRATEGY_READ_ONLY, TRAINING_READ_ONLY, tableAccessDenial, BRIDGE_TABLES,
} from '@/lib/table-access';
import { payrollProjection, adoptedPayrollIds } from '@/lib/hr-payroll-store';
import { saveHrRecord, withHrVersions } from '@/lib/hr-record-store';
import { hrTableDenial, resolveHrScope, scopeHrRows, hrWriteDenial, logHrWrite, isOwnHrRow, coverHrScopes, coveredHrRows, DELEGABLE_HR_TABLES, stampGmApproval } from '@/lib/hr-access';
import { dubaiToday } from '@/lib/marketing-server';
import { markOnBehalfOf } from '@/lib/change-log';
import { activeDelegatorsFor, findProfile } from '@/lib/approval-engine';
import { checkedMeetings, openMeetings } from '@/lib/meeting-guard';
import { readableLetters, saveLetters } from '@/lib/letter-server';

/** Registers a delegate may read while covering (decisions still go through their own routes). */
const DELEGABLE_READ_TABLES = ['events', 'event_requests', 'event_approvals', 'project_change_requests', 'projects'];

/* The gateway and the access policy share one list, in src/lib/table-access.ts:
   when they drifted, whole modules were answered with 400 "Invalid table". */
const ALLOWED_TABLES = BRIDGE_TABLES;

/** Tables whose rows the HR policy scopes to own/team/HR administration. */
const HR_TABLES = [
  'employees', 'leave_requests', 'attendance', 'payroll', 'performance_reviews',
  'job_postings', 'candidates', 'hr_service_requests', 'hr_doc_requests',
  'leave_balances', 'hr_activities', 'hr_calendar_events',
];

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  if (!table || (!ALLOWED_TABLES.includes(table) && table !== 'finance_purchase_postings')) {
    return NextResponse.json({ error: 'Invalid table' }, { status: 400 });
  }
  let denial = tableAccessDenial({ username: auth.username, role: auth.user.role, dept: auth.user.dept }, table, 'read');
  // Out of office (B4b): reading the registers of the person being covered for,
  // so their waiting decisions can be opened. Writing stays with each route.
  if (denial && DELEGABLE_READ_TABLES.includes(table)) {
    for (const name of await activeDelegatorsFor(auth.username)) {
      const p = await findProfile(name);
      if (p && !tableAccessDenial({ username: p.username, role: String(p.role || ''), dept: String(p.dept || '') }, table, 'read')) { denial = null; break; }
    }
  }
  if (table === 'admin_letters') {
    const letters = await readableLetters(await getAll(table), { ...auth.user, username: auth.username }, !!denial);
    return letters ? NextResponse.json(letters) : NextResponse.json({ error: denial, restricted: true }, { status: 403 });
  }
  if (denial) return NextResponse.json({ error: denial, restricted: true }, { status: 403 });
  // A confidential meeting and its actions reach only the people in it and the managers who run Administration.
  if (table === 'admin_meetings' || table === 'admin_action_items') return NextResponse.json(openMeetings(await getDb(), table, await getAll(table), { ...auth.user, username: auth.username }));
  let data = (await getAll(table)).map(stripSecretColumns);
  if (table === 'project_tasks') data = data.filter(row => !row.isDeleted);
  if(table==='payroll'){const adopted=adoptedPayrollIds(await getDb());data=data.filter(r=>!adopted.has(String(r.id)));}
  if(table==='payroll')data.push(...payrollProjection(await getDb()));
  if(['finance_budgets','finance_activities','finance_petty_cash','finance_calendar','finance_petty_reconciliations','finance_purchase_postings','finance_budget_history','lpos','purchase_requests'].includes(table) && !canReadFinance(auth.user)){
    return NextResponse.json(data.filter((r:Record<string,unknown>)=>{
      if(table==='finance_budgets'||table==='finance_budget_history')return r.dept===auth.user.dept||r.department===auth.user.dept;
      return r.reqBy===auth.username||r.requester===auth.username;
    }));
  }
  if(table==='employees'&&!isHrAdmin(auth.user)){const fields=['id','employeeId','name','email','dept','department','position','designation','status','avatar','managerUsername'];return NextResponse.json(data.map(row=>(String(row.email||'').toLowerCase()===String(auth.user.email||'').toLowerCase()&&!!auth.user.email||String(row.employeeId||'')===auth.username)?row:Object.fromEntries(Object.entries(row).filter(([key])=>fields.includes(key)))));}
  if (HR_TABLES.includes(table)) {
    const scope = await resolveHrScope({ ...auth.user, username: auth.username });
    const own = scopeHrRows(table, data, scope);
    // Out of office (B4b): open requests waiting on the approver being covered for.
    if (DELEGABLE_HR_TABLES.includes(table)) {
      const ids = new Set(own.map(r => String(r.id)));
      for (const r of coveredHrRows(table, data, await coverHrScopes(auth.username, table))) if (!ids.has(String(r.id))) { ids.add(String(r.id)); own.push(r); }
    }
    return NextResponse.json(withHrVersions(await getDb(), table, own));
  }
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`data-post:${auth.username.toLowerCase()}:${ip}`, 300, 60000)) {
    return NextResponse.json({ error: 'Too many requests. Try again in 1 minute.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const { table, data } = body;
    if (!table || !ALLOWED_TABLES.includes(table) || !data) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    const writeDenial = tableAccessDenial({ username: auth.username, role: auth.user.role, dept: auth.user.dept }, table, 'write');
    // Letters check each change themselves, so that an approver's delegate from another department can decide.
    if (table === 'admin_letters') {
      const { savedRows, rejected } = await saveLetters((Array.isArray(data) ? data : [data]) as Record<string, unknown>[], { ...auth.user, username: auth.username });
      if (savedRows.length) bumpDataStamp(table);
      return NextResponse.json(
        { success: savedRows.length > 0, saved: savedRows.length, savedRows, rejected, ...(rejected.length ? { error: rejected[0].reason } : {}) },
        { status: savedRows.length || !rejected.length ? 200 : rejected[0].status },
      );
    }
    if (writeDenial) return NextResponse.json({ error: writeDenial, restricted: true }, { status: 403 });
    /* finance_budgets is decided per row below: a department may prepare its
       own budget plan there, while every other finance record stays with
       Finance. */
    if(['finance_activities','finance_petty_cash','finance_calendar','finance_petty_reconciliations','finance_budget_history','lpos'].includes(table) && !isFinanceStaff(auth.user))return NextResponse.json({error:'Only Finance staff may change these financial records.'},{status:403});
    if(table==='finance_petty_cash')return NextResponse.json({error:'Record petty cash through its controlled posting endpoint.'},{status:409});
    /* event_budgets and event_expenses are the two registers the Events screens
       used to keep their own money in, beside the Finance records that money
       actually moves. They are kept readable as history and closed to writes,
       so an event cannot have a budget line here and an allocation there. */
    if(table==='event_budgets'||table==='event_expenses')return NextResponse.json({error:'Event money is recorded through Event Finance - the allocation, LPO, advance and invoice flow. This register is history only.'},{status:409});
    if (MARKETING_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Marketing page.' }, { status: 409 });
    if (EVENT_DATA_TABLES.includes(table)) return NextResponse.json({ error: 'Change this record on its Events page.' }, { status: 409 });
    if (DESTINATION_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Destinations page.' }, { status: 409 });
    if (TRAINING_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Training page.' }, { status: 409 });
    if (EXPLORATION_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Exploration page.' }, { status: 409 });
    if (SERVICES_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Services page.' }, { status: 409 });
    if (STRATEGY_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Strategy page.' }, { status: 409 });
    if (ASSET_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Assets page.' }, { status: 409 });
    // A list lets a screen sync a whole dataset in one request instead of one
    // request per row (the per-IP rate limit makes the latter fail).
    let list = (Array.isArray(data) ? data : [data]) as Record<string, unknown>[];
    let roomTaken = '';
    if (table === 'admin_meetings') ({ list, roomTaken } = checkedMeetings(await getDb(), list, { ...auth.user, username: auth.username }));
    if (table === 'it_audit_log') {
      const db = await getDb();
      if (list.some(row => !row?.id || queryById(db, table, String(row.id)))) return NextResponse.json({ error: 'The audit record cannot be changed.' }, { status: 409 });
      const date = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
      for (const row of list) upsert(db, table, { ...row, user: auth.user.name || auth.username, date });
      if (list.length) { saveDb(); bumpDataStamp(table); }
      return NextResponse.json({ success: list.length > 0, saved: list.length });
    }
    if (['it_requests', 'it_change_requests', 'tickets'].includes(table)) {
      const db = await getDb();
      for (const row of list) {
        const initial = table === 'tickets' ? 'New' : 'Submitted';
        if (!row?.id || row.status !== initial || queryById(db, table, String(row.id))) {
          return NextResponse.json({ error: 'Use the IT workflow to update existing records.' }, { status: 409 });
        }
        if (table === 'it_change_requests' && row.projectRef) {
          const project = queryById(db, 'projects', String(row.projectRef));
          if (!project || !isItProject(project)) return NextResponse.json({ error: 'Select an IT project.' }, { status: 400 });
        }
        if (table === 'it_change_requests' && Array.isArray(row.relatedTickets) &&
            row.relatedTickets.some(id => !queryById(db, 'tickets', String(id)))) {
          return NextResponse.json({ error: 'The related ticket could not be found.' }, { status: 400 });
        }
      }
      let saved = 0;
      for (const row of list) {
        const record = { ...row, createdBy: auth.username };
        if (table === 'it_requests') Object.assign(record, { requester: auth.user.name, dept: auth.user.dept, managerApproval: null, managerBy: '', managerDate: '', itApproval: null, itBy: '', fulfilmentRef: '', fulfilmentType: '' });
        if (table === 'it_change_requests') Object.assign(record, { approvals: '', approvedBy: '', approvedDate: '', review: '' });
        if (upsert(db, table, record)) saved++;
      }
      if (saved) { saveDb(); bumpDataStamp(table); }
      return NextResponse.json({ success: saved > 0, saved });
    }
    if (table === 'purchase_requests' || table === 'finance_budgets') {
      const db = await getDb();
      let saved = 0;
      for (const row of list) {
        if (!row?.id) continue;
        const current = queryById(db, table, String(row.id));
        if (table === 'finance_budgets') {
          // A background sync from an older browser snapshot cannot undo a purchase posting.
          if (current && (budgetCodec.fromRow(current).purchasePostingVersion || 0) >
            (budgetCodec.fromRow(row).purchasePostingVersion || 0)) continue;
          const eventHold = eventBudgetHold(db, String(row.id));
          if (row.isDeleted && db.exec('SELECT 1 FROM event_finance_allocations WHERE budgetId = ? LIMIT 1', [String(row.id)]).length) continue;
          if (row.isDeleted && db.exec(
            "SELECT 1 FROM finance_purchase_postings WHERE budgetId = ? AND action = 'Commitment' AND actualInvoiceId IS NULL LIMIT 1",
            [String(row.id)]
          ).length) continue;
          /* A budget plan is a department preparing its own money: the author
             moves it through Draft → Submitted → Returned, and only Finance
             signs it off. Committed spend is carried over from the stored row
             inside budgetPlanWrite, so a stale browser cannot rewrite it. */
          if (isBudgetPlanRow(row)) {
            const write = budgetPlanWrite(
              { username: auth.username, role: auth.user.role, dept: auth.user.dept, name: auth.user.name },
              current,
              row,
            );
            if (write.skip) continue;
            if (write.error) {
              return NextResponse.json({ error: write.error, restricted: write.status === 403 }, { status: write.status });
            }
            if (eventHold > 0 && Number(write.row?.remaining || 0) < eventHold) continue;
            if (upsert(db, table, write.row ?? {})) saved += 1;
            continue;
          }
          if (!isFinanceStaff(auth.user)) {
            return NextResponse.json({ error: 'Only Finance staff may change these financial records.' }, { status: 403 });
          }
          /* Approval is a server-owned state: only a Finance manager acting
             through /api/finance/budgets/approve moves a line out of Draft,
             and the creator is stamped from the authenticated session. */
          const incoming = budgetCodec.fromRow(row);
          const existing = current ? budgetCodec.fromRow(current) : null;
          if (!existing) incoming.createdBy = auth.username;
          if (!canProcessPurchase(auth.user)) {
            incoming.approvedBy = existing?.approvedBy ?? '';
            incoming.approvedAt = existing?.approvedAt ?? '';
            incoming.status = existing && existing.status !== 'Draft' ? existing.status : 'Draft';
          }
          if (upsert(db, table, { ...row, ...budgetCodec.toRow(incoming) })) saved += 1;
          continue;
        }
        if (row.isDeleted) continue;
        if (current) {
          if (current.status !== 'Draft' || row.status !== 'Draft' || current.isDeleted) continue;
          const privileged = isFinanceStaff(auth.user);
          if (!privileged && current.requester !== auth.username && current.requester !== auth.user.name) continue;
        } else if (row.status !== 'Draft' && row.status !== 'Pending Manager Approval') {
          continue;
        }
        if(table==='purchase_requests'&&!current&&!isFinanceStaff(auth.user)&&(row.dept!==auth.user.dept||![auth.username,auth.user.name].includes(String(row.requester||''))))continue;
        if (upsert(db, table, row)) saved += 1;
      }
      if (saved) { saveDb(); bumpDataStamp(table); }
      return NextResponse.json({ success: saved > 0, saved });
    }
    if(table==='lpos'){
      const db=await getDb();
      for(const row of list){
        const prior=queryById(db,'lpos',String(row.id));
        if(!prior)return NextResponse.json({error:'Create LPO documents from an approved workflow request.'},{status:409});
        // A browser that still has the old list cannot bring a cancelled order back.
        if(prior.status==='Cancelled'){Object.assign(row,prior);continue;}
        const original=JSON.parse(String(prior.data||'{}')),incoming=JSON.parse(String(row.data||'{}'));
        for(const key of ['requestId','lpoNumber','amount','managerApproval','financeApproval','paymentStatus']){
          if(incoming[key]!==undefined&&JSON.stringify(incoming[key])!==JSON.stringify(original[key]))return NextResponse.json({error:'LPO financial and approval fields must be updated through their workflow.'},{status:409});
        }
        if(row.isDeleted&&original.docStatus!=='Draft')return NextResponse.json({error:'Issued LPOs cannot be removed. Retain them for audit.'},{status:409});
      }
    }
    if(table==='fixed_assets'){
      const db=await getDb();
      let saved=0;
      for(const row of list){
        if(!row?.id)continue;
        const current=queryById(db,'fixed_assets',String(row.id)) as Record<string,unknown>|null;
        if(!current)return NextResponse.json({error:'Create fixed assets through the asset register.'},{status:409});
        if(String(current.status)==='Disposed')return NextResponse.json({error:'Disposed assets are read-only; they are retained for the audit trail.'},{status:409});
        /* Depreciation and net book value are derived by the posting engine. */
        const patch={...row,accumulatedDepreciation:current.accumulatedDepreciation,netBookValue:current.netBookValue,status:current.status,purchaseCost:current.purchaseCost,usefulLife:current.usefulLife,salvageValue:current.salvageValue,depreciationMethod:current.depreciationMethod,depreciationRate:current.depreciationRate,glAssetAccountId:current.glAssetAccountId,glDepreciationAccountId:current.glDepreciationAccountId,glAccumDepAccountId:current.glAccumDepAccountId};
        const changedFields=['purchaseCost','usefulLife','salvageValue','depreciationMethod','depreciationRate','glAssetAccountId','glDepreciationAccountId','glAccumDepAccountId'];
        const changed=changedFields.some(k=>row[k]!==undefined&&JSON.stringify(row[k])!==JSON.stringify(current[k]??''));
        if(changed){
          if(Number(current.accumulatedDepreciation||0)>0)return NextResponse.json({error:'This asset already carries posted depreciation. Revalue it through a fixed-asset adjustment so the change is approved and journaled.'},{status:409});
          if(!canProcessPurchase(auth.user))return NextResponse.json({error:'Only a Finance manager may change an asset’s cost, life or GL accounts.'},{status:403});
          Object.assign(patch,{purchaseCost:row.purchaseCost??current.purchaseCost,usefulLife:row.usefulLife??current.usefulLife,salvageValue:row.salvageValue??current.salvageValue,depreciationMethod:row.depreciationMethod??current.depreciationMethod,depreciationRate:row.depreciationRate??current.depreciationRate,glAssetAccountId:row.glAssetAccountId??current.glAssetAccountId,glDepreciationAccountId:row.glDepreciationAccountId??current.glDepreciationAccountId,glAccumDepAccountId:row.glAccumDepAccountId??current.glAccumDepAccountId});
        }
        if(upsert(db,table,patch))saved+=1;
      }
      if(saved){saveDb();bumpDataStamp(table);}
      return NextResponse.json({success:saved>0,saved});
    }
    let saved = 0;
    if (HR_TABLES.includes(table)) {
      // HR rows are validated row by row: the bridge is the only write path a
      // requester can reach without the UI, so approvals must be checked here.
      const scope = await resolveHrScope({ ...auth.user, username: auth.username });
      // Out of office (B4b): the HR scopes of the people this account covers for.
      const coverScopes = DELEGABLE_HR_TABLES.includes(table) ? await coverHrScopes(auth.username, table) : [];
      const denial = hrTableDenial(scope, table, 'write') && (coverScopes.find(c => !hrTableDenial(c.scope, table, 'write')) ? null : hrTableDenial(scope, table, 'write'));
      if (denial) return NextResponse.json({ error: denial, restricted: true }, { status: 403 });
      const db = await getDb();
      const rejected: { id: unknown; reason: string }[] = [];
      const savedRows: Record<string,unknown>[]=[];
      for (const row of list) {
        if (!row?.id) continue;
        if(table==='performance_reviews'){row.reviewedBy=auth.user.name||auth.username;row.reviewDate=new Date().toISOString().slice(0,10);}
        const existing = queryById(db, table, String(row.id)) as Record<string, unknown> | null;
        let rowScope = scope;
        markOnBehalfOf(null);
        let blocked = hrWriteDenial({ table, incoming: row, existing, scope });
        // A decision (status change) on someone else's request may use the
        // authority of the approver being covered for — never on that
        // approver's own request (their scope refuses it) nor on one's own.
        if (blocked && existing && row.status !== undefined && row.status !== existing.status && !isOwnHrRow(scope, table, existing)) {
          for (const c of coverScopes) {
            if (!hrWriteDenial({ table, incoming: row, existing, scope: c.scope })) { rowScope = c.scope; blocked = null; markOnBehalfOf(c.name); break; }
          }
        }
        if (blocked) { rejected.push({ id: row.id, reason: blocked }); continue; }
        if (table === 'leave_requests') stampGmApproval(row, existing, auth.user.name || auth.username, dubaiToday());
        try {
          db.run('BEGIN');
          savedRows.push(saveHrRecord(db, table, row, existing, rowScope.isHrAdmin));
          db.run('COMMIT'); saveDb(); saved += 1;
        } catch (error) {
          db.run('ROLLBACK');
          rejected.push({id:row.id,reason:error instanceof Error?error.message:'HR save failed.'}); continue;
        }
        await logHrWrite(table, row, existing, auth.username, 'update');
      }
      if (rejected.length) {
        return NextResponse.json({
          success: saved > 0, saved, savedRows, rejected,
          error: rejected[0].reason,
        }, { status: saved ? 200 : 409 });
      }
      if (saved) bumpDataStamp(table);
      return NextResponse.json({ success: true, saved, savedRows });
    }
    if (table === 'projects') {
      const db = await getDb();
      const workflowFields = [
        'workflowStage', 'workflowHistory', 'currentApprover', 'assignedApprover', 'submittedBy',
        'submittedAt', 'approverDueDate', 'delegatedTo', 'delegatedBy', 'delegatedUntil',
        'reassignmentReason', 'lastReassignedAt', 'escalationLevel', 'escalatedBy', 'escalatedAt',
        'escalationReason', 'returnedReason', 'rejectionReason', 'holdReason', 'cancelledReason',
        'baselineLocked', 'budgetBaseline', 'pendingBudgetIncrease', 'changeRequestCount', 'scheduleSetAt',
        'closureApprovedBy', 'closureApprovedAt',
      ];
      for (const row of list) {
        if (!row?.id) continue;
        const current = queryById(db, table, String(row.id));
        const patch = { ...row };
        workflowFields.forEach(field => delete patch[field]);
        if (current?.workflowStage || row.workflowStage) {
          if (current) delete patch.status;
          else Object.assign(patch, { status: 'Draft', workflowStage: 'draft' });
        }
        if (upsert(db, table, patch)) saved += 1;
      }
      if (saved) saveDb();
    } else if (table === 'project_tasks') {
      const db = await getDb();
      for (const row of list) {
        if (!row?.id) continue;
        const current = queryById(db, table, String(row.id));
        const update = queryById(db, 'project_workspace_records', 'task:' + String(row.id));
        const project = queryById(db, 'projects', String(current?.projectId || row.projectId || ''));
        const destination = row.projectId && row.projectId !== current?.projectId ? queryById(db, 'projects', String(row.projectId)) : null;
        if (current?.assignmentVersion || current?.isDeleted) continue;
        const patch = { ...row };
        delete patch.assignmentVersion;
        delete patch.assigneeUsername;
        delete patch.assigneeEmployeeId;
        if (update || project?.workflowStage || destination?.workflowStage) {
          if (!current || row.isDeleted) continue;
          for (const field of ['status', 'progress', 'actualHrs', 'dependencies', 'projectId', 'assignee', 'isDeleted']) delete patch[field];
        }
        if (upsert(db, table, patch)) saved += 1;
      }
      if (saved) saveDb();
    } else {
      for (const row of list) {
        if (row && await createOrUpdate(table, row)) saved += 1;
      }
    }
    if (saved) bumpDataStamp(table);
    if (roomTaken) return NextResponse.json({ error: roomTaken, saved }, { status: 409 });
    return NextResponse.json({ success: saved > 0, saved });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin', 'Manager']);
  if (auth instanceof NextResponse) return auth;
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`data-delete:${auth.username.toLowerCase()}:${ip}`, 120, 60000)) {
    return NextResponse.json({ error: 'Too many requests. Try again in 1 minute.' }, { status: 429 });
  }
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  if(['finance_budgets','finance_activities','finance_petty_cash','finance_calendar','finance_petty_reconciliations','finance_budget_history','lpos'].includes(table||'')&&!isFinanceStaff(auth.user))return NextResponse.json({error:'Finance access required.'},{status:403});
  const id = searchParams.get('id');
  if (!table || !ALLOWED_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (table === 'tickets') return NextResponse.json({ error: 'Close or cancel this ticket through IT.' }, { status: 409 });
  if (table === 'admin_letters') return NextResponse.json({ error: 'Official letters stay on file. Archive the letter instead.' }, { status: 409 });
  /* History is not deleted to make a screen tidy; it is corrected by the flow
     that owns the money. */
  if (table === 'event_budgets' || table === 'event_expenses') {
    return NextResponse.json({ error: 'Event money is recorded through Event Finance. This history register cannot be deleted.' }, { status: 409 });
  }
  if (MARKETING_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Marketing page.' }, { status: 409 });
  if (EVENT_DATA_TABLES.includes(table)) return NextResponse.json({ error: 'Change this record on its Events page.' }, { status: 409 });
  if (DESTINATION_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Destinations page.' }, { status: 409 });
  if (TRAINING_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Training page.' }, { status: 409 });
  if (EXPLORATION_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Exploration page.' }, { status: 409 });
  if (SERVICES_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Services page.' }, { status: 409 });
  if (STRATEGY_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Strategy page.' }, { status: 409 });
    if (ASSET_READ_ONLY.includes(table)) return NextResponse.json({ error: 'Change this record on its Assets page.' }, { status: 409 });
  const deleteDenial = tableAccessDenial({ username: auth.username, role: auth.user.role, dept: auth.user.dept }, table, 'delete')
    || (HR_TABLES.includes(table)
      ? hrTableDenial(await resolveHrScope({ ...auth.user, username: auth.username }), table, 'delete')
      : null);
  if (deleteDenial) return NextResponse.json({ error: deleteDenial, restricted: true }, { status: 403 });
  if (table === 'project_tasks') {
    const db = await getDb();
    const task = queryById(db, table, id);
    const project = queryById(db, 'projects', String(task?.projectId || ''));
    if (task?.assignmentVersion || project?.workflowStage || queryById(db, 'project_workspace_records', 'task:' + id)) {
      return NextResponse.json({ error: 'Remove this task through Project Management.' }, { status: 409 });
    }
  }
  if (table === 'finance_budgets' || table === 'purchase_requests') {
    const db = await getDb();
    if (table === 'finance_budgets' && db.exec(
      'SELECT 1 FROM event_finance_allocations WHERE budgetId = ? LIMIT 1', [id]
    ).length) return NextResponse.json({ error: 'This budget has an event allocation.' }, { status: 409 });
    const linkedColumn = table === 'finance_budgets' ? 'budgetId' : 'requestId';
    if (db.exec(
      "SELECT 1 FROM finance_purchase_postings WHERE " + linkedColumn +
        " = ? AND action = 'Commitment' AND actualInvoiceId IS NULL LIMIT 1",
      [id]
    ).length) return NextResponse.json({ error: 'This record has an open purchase commitment.' }, { status: 409 });
    const success = remove(db, table, id);
    if (success) { saveDb(); bumpDataStamp(table); }
    return NextResponse.json({ success });
  }
  // The stage a record was sitting in is part of the audit trail, so read it
  // before it is gone.
  const hrExisting = HR_TABLES.includes(table)
    ? queryById(await getDb(), table, id) as Record<string, unknown> | null
    : null;
  if(table==='leave_requests') return NextResponse.json({error:'Retain leave requests for audit; reject a pending request instead of deleting it.'},{status:409});
  const result = await deleteById(table, id);
  if (result && hrExisting) await logHrWrite(table, hrExisting, hrExisting, auth.username, 'delete');
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
