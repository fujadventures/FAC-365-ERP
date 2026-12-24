import { navigateTo } from '@/lib/erp-routes';

/** Opens the shared approval rules from any page (mounted once in ClientApp). */
export const OPEN_APPROVAL_RULES = 'erp:open-approval-rules';
/** Setting out of office has one place: the form of the Delegations page. */
export const openOutOfOffice = () => { if (typeof window !== 'undefined') navigateTo('/delegations?new=1'); };
export const openApprovalRules = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_APPROVAL_RULES)); };
