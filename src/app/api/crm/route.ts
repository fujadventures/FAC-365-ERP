import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf, authenticate } from '@/lib/auth';
import { getAll, createOrUpdate, deleteById, bumpDataStamp } from '@/app/api/sync/store';
import {
  createLead, updateLeadStatus,
  createOpportunity, updateOpportunityStage, weightedPipeline,
  createQuote, sendQuote, acceptQuote, rejectQuote,
  computeCRMStats, round2,
} from '@/lib/crm';
import type { Lead, Opportunity, Quote } from '@/types';

const CRM_TABLES = ['crm_leads', 'crm_opportunities', 'crm_quotes'];

async function requireAuth(req: NextRequest, roles?: string[]) {
  const auth = await authenticateCsrf(req, roles);
  if (auth instanceof NextResponse) return auth;
  return null;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'list';
  const table = searchParams.get('table');

  if (action === 'list' && table && CRM_TABLES.includes(table)) {
    const data = await getAll(table);
    return NextResponse.json(data);
  }

  // CRM dashboard stats
  if (action === 'stats') {
    const leads = (await getAll('crm_leads')) as unknown as Lead[];
    const opportunities = (await getAll('crm_opportunities')) as unknown as Opportunity[];
    const quotes = (await getAll('crm_quotes')) as unknown as Quote[];
    return NextResponse.json(computeCRMStats(leads, opportunities, quotes));
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin', 'Manager', 'admin']);
  if (err) return err;
  try {
    const body = await req.json();
    const { action, table, data } = body;

    // Create lead
    if (action === 'create-lead' && table === 'crm_leads' && data) {
      const lead = createLead({
        id: data.id || `LEAD-${Date.now().toString(36).toUpperCase()}`,
        firstName: data.firstName || '',
        lastName: data.lastName || '',
        email: data.email || '',
        phone: data.phone || '',
        company: data.company || '',
        source: data.source || '',
        owner: data.owner || '',
        estimatedValue: data.estimatedValue || 0,
        notes: data.notes || '',
      });
      const ok = await createOrUpdate(table, lead as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save lead' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: lead.id, leadNo: lead.leadNo });
    }

    // Update lead status
    if (action === 'update-lead-status' && data && data.id && data.status) {
      const leads = (await getAll('crm_leads')) as unknown as Lead[];
      const lead = leads.find(l => l.id === data.id);
      if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
      const updated = updateLeadStatus(lead, data.status);
      const ok = await createOrUpdate(table, updated as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to update lead' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: lead.id, status: updated.status });
    }

    // Create opportunity
    if (action === 'create-opportunity' && table === 'crm_opportunities' && data) {
      const opp = createOpportunity({
        id: data.id || `OPP-${Date.now().toString(36).toUpperCase()}`,
        leadId: data.leadId,
        customerName: data.customerName || '',
        customerCompany: data.customerCompany,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        stage: data.stage || 'Prospecting',
        amount: data.amount || 0,
        probability: data.probability,
        expectedCloseDate: data.expectedCloseDate || new Date().toISOString().slice(0, 10),
        owner: data.owner || '',
        description: data.description || '',
      });
      const ok = await createOrUpdate(table, opp as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save opportunity' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: opp.id, oppNo: opp.oppNo });
    }

    // Update opportunity stage
    if (action === 'update-opportunity-stage' && data && data.id && data.stage) {
      const opportunities = (await getAll('crm_opportunities')) as unknown as Opportunity[];
      const opp = opportunities.find(o => o.id === data.id);
      if (!opp) return NextResponse.json({ error: 'Opportunity not found' }, { status: 404 });
      const updated = updateOpportunityStage(opp, data.stage);
      const ok = await createOrUpdate(table, updated as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to update opportunity' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: opp.id, stage: updated.stage });
    }

    // Create quote
    if (action === 'create-quote' && table === 'crm_quotes' && data) {
      const quote = createQuote({
        id: data.id || `QT-${Date.now().toString(36).toUpperCase()}`,
        opportunityId: data.opportunityId,
        customerName: data.customerName || '',
        customerCompany: data.customerCompany,
        items: data.items || [],
        currency: data.currency || 'AED',
        validUntil: data.validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        createdBy: data.createdBy || '',
      });
      const ok = await createOrUpdate(table, quote as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save quote' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: quote.id, quoteNo: quote.quoteNo, total: quote.total });
    }

    // Send / accept / reject quote
    if (action === 'send-quote' && data && data.id) {
      const quotes = (await getAll('crm_quotes')) as unknown as Quote[];
      const q = quotes.find(x => x.id === data.id);
      if (!q) return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
      const updated = sendQuote(q);
      await createOrUpdate(table, updated as unknown as Record<string, unknown>);
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: q.id, status: updated.status });
    }
    if (action === 'accept-quote' && data && data.id) {
      const quotes = (await getAll('crm_quotes')) as unknown as Quote[];
      const q = quotes.find(x => x.id === data.id);
      if (!q) return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
      const updated = acceptQuote(q);
      await createOrUpdate(table, updated as unknown as Record<string, unknown>);
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: q.id, status: updated.status });
    }
    if (action === 'reject-quote' && data && data.id) {
      const quotes = (await getAll('crm_quotes')) as unknown as Quote[];
      const q = quotes.find(x => x.id === data.id);
      if (!q) return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
      const updated = rejectQuote(q);
      await createOrUpdate(table, updated as unknown as Record<string, unknown>);
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: q.id, status: updated.status });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin']);
  if (err) return err;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !CRM_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
