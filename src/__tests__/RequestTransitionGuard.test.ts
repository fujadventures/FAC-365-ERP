import {describe, expect, it} from 'vitest';
import {requestTransitionDenial} from '@/lib/request-access';

const actor = (username: string, role = 'Employee', dept = 'IT') =>
  ({username, name: username, role, dept});

const base = {
  id: 'REQ-1', status: 'Pending Department Approval', targetDept: 'it',
  submittedBy: 'staff.one', submittedName: 'Staff One',
  submittedDept: 'HR', deptHeadApproval: 'Pending', managerApproval: null,
  assignedTo: null, assignedName: '', assignedOfficer: null, officerName: '',
};

describe('request transition guard — P0 self-approval fix', () => {
  it('requester cannot approve their own request', () => {
    expect(requestTransitionDenial(actor('staff.one'), {status: 'Approved', managerApproval: 'Approved', deptHeadApproval: 'Approved'}, base)).not.toBeNull();
    expect(requestTransitionDenial(actor('staff.one'), {deptHeadApproval: 'Approved'}, base)).not.toBeNull();
  });

  it('same-department colleague cannot approve or assign', () => {
    expect(requestTransitionDenial(actor('hr.assistant', 'Employee', 'IT'), {managerApproval: 'Approved'}, base)).not.toBeNull();
    expect(requestTransitionDenial(actor('it.colleague', 'Employee', 'IT'), {assignedOfficer: 'it.colleague', status: 'Assigned'}, base)).not.toBeNull();
  });

  it('target department manager approves and assigns', () => {
    expect(requestTransitionDenial(actor('it.mgr', 'Manager', 'IT'), {
      status: 'Assigned', assignedOfficer: 'it.staff', officerName: 'IT Staff',
      assignedTo: 'it.staff', assignedName: 'IT Staff', deptHeadApproval: 'Approved', managerApproval: 'Approved',
    }, base)).toBeNull();
  });

  it('only the submitter line manager can finalise, not other managers', () => {
    const assigned = {...base, status: 'Pending Final Approval', deptHeadApproval: 'Approved'};
    expect(requestTransitionDenial(actor('finance.mgr', 'Manager', 'Finance'), {status: 'Completed', managerApproval: 'Approved'}, assigned)).not.toBeNull();
  });

  it('assigned officer progresses the work and can transfer while holding it', () => {
    const assigned = {...base, status: 'In Progress', assignedOfficer: 'it.staff'};
    expect(requestTransitionDenial(actor('it.staff'), {status: 'Under Review'}, assigned)).toBeNull();
    expect(requestTransitionDenial(actor('it.staff'), {targetDept: 'hr', status: 'Pending Department Approval'}, assigned)).toBeNull();
    expect(requestTransitionDenial(actor('it.staff'), {managerApproval: 'Approved'}, assigned)).not.toBeNull();
    expect(requestTransitionDenial(actor('it.staff'), {status: 'Completed', managerApproval: 'Approved'}, assigned)).not.toBeNull();
  });

  it('linked-letter reviewer (any manager) approves the mirrored request', () => {
    const letterReq = {...base, notes: 'LINKED_LETTER:LT-9', targetDept: 'administration', status: 'Pending Department Approval'};
    expect(requestTransitionDenial(actor('letter.mgr', 'Manager', 'Marketing'), {status: 'Approved', managerApproval: 'Approved', deptHeadApproval: 'Approved'}, letterReq)).toBeNull();
    expect(requestTransitionDenial(actor('letter.mgr', 'Manager', 'Marketing'), {status: 'Approved', managerApproval: 'Approved'}, base)).not.toBeNull();
  });

  it('requester may withdraw and resubmit, not forge approvals', () => {
    expect(requestTransitionDenial(actor('staff.one'), {status: 'Withdrawn'}, base)).toBeNull();
    expect(requestTransitionDenial(actor('staff.one'), {status: 'Pending Department Approval'}, {...base, status: 'Returned for Correction'})).toBeNull();
    expect(requestTransitionDenial(actor('staff.one'), {status: 'Pending Final Approval'}, base)).not.toBeNull();
  });

  it('payment details need Finance and prior approval', () => {
    expect(requestTransitionDenial(actor('finance.user', 'Employee', 'Finance'), {paymentRef: 'TT-001'}, base)).not.toBeNull();
    expect(requestTransitionDenial(actor('staff.one'), {paymentRef: 'TT-001'}, {...base, managerApproval: 'Approved'})).not.toBeNull();
    const approved = {...base, managerApproval: 'Approved'};
    expect(requestTransitionDenial(actor('finance.user', 'Employee', 'Finance'), {paymentRef: 'TT-001'}, approved)).toBeNull();
  });

  it('super admin keeps full authority', () => {
    expect(requestTransitionDenial(actor('admin', 'Super Admin'), {status: 'Approved', managerApproval: 'Approved', paymentRef: 'XX'}, base)).toBeNull();
  });

  it('organisation manager keeps full authority', () => {
    expect(requestTransitionDenial(actor('omar.zain', 'Manager', 'Management'), {status: 'Approved', managerApproval: 'Approved', deptHeadApproval: 'Approved'}, base)).toBeNull();
  });

  it('Finance document statuses remain available to Finance while requests wait', () => {
    const finance = {...base, managerApproval: 'Approved', status: 'Pending Manager Approval'};
    expect(requestTransitionDenial(actor('finance.user', 'Employee', 'Finance'), {status: 'Under Finance Review'}, finance)).toBeNull();
    expect(requestTransitionDenial(actor('finance.user', 'Employee', 'Finance'), {status: 'LPO Created'}, finance)).toBeNull();
  });

  it('closed requests stay closed', () => {
    expect(requestTransitionDenial(actor('staff.one'), {title: 'changed'}, {...base, status: 'Completed'})).not.toBeNull();
  });
});
