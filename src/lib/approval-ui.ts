/** Opens the shared approval dialogs from any page (they are mounted once in ClientApp). */
export const OPEN_OUT_OF_OFFICE = 'erp:open-out-of-office';
export const OPEN_APPROVAL_RULES = 'erp:open-approval-rules';
export const openOutOfOffice = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_OUT_OF_OFFICE)); };
export const openApprovalRules = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_APPROVAL_RULES)); };
