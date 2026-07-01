'use client';

export type PermitAppStatus = 'Draft' | 'Submitted' | 'Docs Verified' | 'Manager Approved' | 'Payment Pending' | 'Issued' | 'Rejected' | 'Expired';

export interface PermitApplication {
  id: string;
  type: 'new' | 'renewal';
  category: 'One Year' | 'One Day';
  company: string;
  tradeLicense: string;
  permitNo: string;
  contact: string;
  email: string;
  mobile: string;
  activities: string;
  expiryDate: string;
  attachments: string[];
  status: PermitAppStatus;
  submittedDate: string;
  issuedDate: string;
  paymentDate: string;
  notes: string;
  revenue: number;
  invoice: string;
}

export const LETTERHEAD = {
  orgEn: 'FUJAIRAH ADVENTURES CENTRE',
  orgAr: 'مركز الفجيرة للمغامرات',
  dept: 'Administration Department',
  address: 'P.O. Box 4567, Fujairah, UAE',
  phone: '+971 9 222 1234',
  email: 'admin@fujairahadventures.ae',
  logo: '🏔️',
};

export function today() { return new Date().toISOString().slice(0, 10); }
