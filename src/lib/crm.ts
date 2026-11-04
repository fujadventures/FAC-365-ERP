import type { Lead, Opportunity, Quote } from '@/types';

const toCents = (n: number): number => Math.round(Number(n) * 100);
const fromCents = (c: number): number => Math.round(c) / 100;
export const round2 = (n: number): number => fromCents(toCents(n));

export type LeadStatus = 'New' | 'Contacted' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Closed Won' | 'Closed Lost' | 'Nurturing';
export type OpportunityStage = 'Prospecting' | 'Qualification' | 'Needs Analysis' | 'Proposal' | 'Negotiation' | 'Closed Won' | 'Closed Lost';

/* ═════════════════════════════════════════════════════════════════════════════════
   LEADS
══════════════════════════════════════════════════════════════════════════════════ */

export function createLead({
  id,
  firstName,
  lastName,
  email,
  phone,
  company,
  source,
  owner,
  estimatedValue = 0,
  notes = '',
}: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  owner: string;
  estimatedValue?: number;
  notes?: string;
}): Lead {
  return {
    id,
    leadNo: `LEAD-${Date.now().toString(36).toUpperCase()}`,
    firstName, lastName, email, phone, company, source,
    status: 'New' as LeadStatus,
    owner,
    estimatedValue: round2(estimatedValue),
    probability: 0,
    notes,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function updateLeadStatus(lead: Lead, status: LeadStatus): Lead {
  const probabilityMap: Record<LeadStatus, number> = {
    'New': 0, 'Contacted': 10, 'Qualified': 30, 'Proposal': 50, 'Negotiation': 75,
    'Closed Won': 100, 'Closed Lost': 0, 'Nurturing': 15,
  };
  return {
    ...lead,
    status,
    probability: probabilityMap[status],
    updatedAt: new Date().toISOString(),
    lastContacted: new Date().toISOString(),
  };
}

/* ═════════════════════════════════════════════════════════════════════════════════
   OPPORTUNITIES
══════════════════════════════════════════════════════════════════════════════════ */

export function createOpportunity({
  id,
  leadId,
  customerName,
  customerCompany,
  contactEmail,
  contactPhone,
  stage,
  amount,
  probability = 0,
  expectedCloseDate,
  owner,
  description = '',
}: {
  id: string;
  leadId?: string;
  customerName: string;
  customerCompany?: string;
  contactEmail?: string;
  contactPhone?: string;
  stage: OpportunityStage;
  amount: number;
  probability?: number;
  expectedCloseDate: string;
  owner: string;
  description?: string;
}): Opportunity {
  return {
    id,
    oppNo: `OPP-${Date.now().toString(36).toUpperCase()}`,
    leadId, customerName, customerCompany, contactEmail, contactPhone,
    stage, amount: round2(amount), probability: Math.min(100, Math.max(0, probability)),
    expectedCloseDate, owner, description,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function updateOpportunityStage(opp: Opportunity, stage: OpportunityStage): Opportunity {
  const probabilityMap: Record<OpportunityStage, number> = {
    'Prospecting': 10, 'Qualification': 30, 'Needs Analysis': 50, 'Proposal': 70, 'Negotiation': 85,
    'Closed Won': 100, 'Closed Lost': 0,
  };
  return {
    ...opp,
    stage,
    probability: probabilityMap[stage],
    updatedAt: new Date().toISOString(),
  };
}

export function weightedPipeline(opps: Opportunity[]): { weighted: number; unweighted: number; count: number } {
  const open = opps.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
  const unweighted = round2(open.reduce((s, o) => s + o.amount, 0));
  const weighted = round2(open.reduce((s, o) => s + o.amount * (o.probability / 100), 0));
  return { weighted, unweighted, count: open.length };
}

/* ═════════════════════════════════════════════════════════════════════════════════
   QUOTES
══════════════════════════════════════════════════════════════════════════════════ */

export interface QuoteItemInput {
  description: string;
  qty: number;
  unitPrice: number;
}

export function createQuote({
  id,
  opportunityId,
  customerName,
  customerCompany,
  items,
  currency = 'AED',
  validUntil,
  createdBy,
}: {
  id: string;
  opportunityId?: string;
  customerName: string;
  customerCompany?: string;
  items: QuoteItemInput[];
  currency?: string;
  validUntil: string;
  createdBy: string;
}): Quote {
  const lineItems = items.map(i => ({ ...i, total: round2(i.qty * i.unitPrice) }));
  const subtotal = round2(lineItems.reduce((s, i) => s + i.total, 0));
  const taxAmount = round2(subtotal * 0.05); // 5% VAT default
  const total = round2(subtotal + taxAmount);

  return {
    id,
    quoteNo: `QT-${Date.now().toString(36).toUpperCase()}`,
    opportunityId, customerName, customerCompany,
    items: lineItems, subtotal, taxAmount, total, currency,
    status: 'Draft',
    validUntil, createdBy,
    createdAt: new Date().toISOString(),
  };
}

export function sendQuote(quote: Quote): Quote {
  return { ...quote, status: 'Sent', sentAt: new Date().toISOString() };
}

export function acceptQuote(quote: Quote): Quote {
  return { ...quote, status: 'Accepted' };
}

export function rejectQuote(quote: Quote): Quote {
  return { ...quote, status: 'Rejected' };
}

/* ═════════════════════════════════════════════════════════════════════════════════
   CRM DASHBOARD STATS
══════════════════════════════════════════════════════════════════════════════════ */

export interface CRMStats {
  totalLeads: number;
  newLeads: number;
  qualifiedLeads: number;
  totalOpportunities: number;
  pipelineWeighted: number;
  pipelineUnweighted: number;
  totalQuotes: number;
  sentQuotes: number;
  acceptedQuotes: number;
  winRate: number;
}

export function computeCRMStats(
  leads: Lead[],
  opportunities: Opportunity[],
  quotes: Quote[],
): CRMStats {
  const totalLeads = leads.length;
  const newLeads = leads.filter(l => l.status === 'New').length;
  const qualifiedLeads = leads.filter(l => l.status === 'Qualified').length;
  const totalOpportunities = opportunities.length;
  const { weighted, unweighted } = weightedPipeline(opportunities);
  const totalQuotes = quotes.length;
  const sentQuotes = quotes.filter(q => q.status === 'Sent').length;
  const acceptedQuotes = quotes.filter(q => q.status === 'Accepted').length;
  const closedWon = opportunities.filter(o => o.stage === 'Closed Won').length;
  const closedLost = opportunities.filter(o => o.stage === 'Closed Lost').length;
  const winRate = (closedWon + closedLost) > 0 ? round2((closedWon / (closedWon + closedLost)) * 100) : 0;

  return {
    totalLeads, newLeads, qualifiedLeads, totalOpportunities,
    pipelineWeighted: weighted, pipelineUnweighted: unweighted,
    totalQuotes, sentQuotes, acceptedQuotes, winRate,
  };
}
