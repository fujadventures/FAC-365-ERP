'use client';

import { useState, useEffect } from 'react';
import { computeCRMStats } from '@/lib/crm';
import type { Lead, Opportunity, Quote } from '@/types';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export default function CRMPipeline() {
  const [tab, setTab] = useState<'leads' | 'opps' | 'quotes'>('leads');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [newLead, setNewLead] = useState<Partial<Lead>>({ status: 'New' });
  const [newOpp, setNewOpp] = useState<Partial<Opportunity>>({ stage: 'Prospecting', amount: 0, probability: 0 });
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');

  /* One action line per tab: its search drives the table on screen and the
     register download. Each tab owns the download only while it is active. */
  const shownLeads = filterByQuery(leads, query);
  const shownOpps = filterByQuery(opps, query);
  const shownQuotes = filterByQuery(quotes, query);
  useFinanceReport(() => financeReport('CRM Leads', shownLeads, [
    ['Lead No', 'leadNo'], ['Name', (r: Lead) => `${r.firstName} ${r.lastName}`], ['Company', 'company'],
    ['Source', 'source'], ['Status', 'status'], ['Value', 'estimatedValue'], ['Owner', 'owner'],
  ]), tab === 'leads');
  useFinanceReport(() => financeReport('CRM Opportunities', shownOpps, [
    ['Opp No', 'oppNo'], ['Customer', 'customerName'], ['Stage', 'stage'],
    ['Amount', 'amount'], ['Probability', 'probability'], ['Owner', 'owner'],
  ]), tab === 'opps');
  useFinanceReport(() => financeReport('CRM Quotes', shownQuotes, [
    ['Quote No', 'quoteNo'], ['Customer', 'customerName'], ['Total', 'total'], ['Status', 'status'],
  ]), tab === 'quotes');

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const [lds, ops, qts, st] = await Promise.all([
        api('/api/crm?action=list&table=crm_leads'),
        api('/api/crm?action=list&table=crm_opportunities'),
        api('/api/crm?action=list&table=crm_quotes'),
        api('/api/crm?action=stats'),
      ]);
      setLeads(lds || []);
      setOpps(ops || []);
      setQuotes(qts || []);
      setStats(st);
    } catch { setMsg('Failed to load CRM data'); }
  }

  async function saveLead() {
    try {
      await api('/api/crm', { method: 'POST', body: JSON.stringify({ action: 'create-lead', table: 'crm_leads', data: newLead }) });
      setMsg('Lead created');
      setNewLead({ status: 'New' });
      load();
    } catch { setMsg('Failed to create lead'); }
  }

  async function saveOpp() {
    try {
      await api('/api/crm', { method: 'POST', body: JSON.stringify({ action: 'create-opportunity', table: 'crm_opportunities', data: newOpp }) });
      setMsg('Opportunity created');
      setNewOpp({ stage: 'Prospecting', amount: 0, probability: 0 });
      load();
    } catch { setMsg('Failed to create opportunity'); }
  }

  return (
    <div className="p-4">
      <ModuleHeader moduleId="crm" />
      {stats && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div data-inner-kpi className="bg-gray-100 p-3 rounded"><div data-metric-label className="text-xs text-gray-500">Total Leads</div><div data-metric-value className="text-xl font-bold">{stats.totalLeads}</div></div>
          <div data-inner-kpi className="bg-gray-100 p-3 rounded"><div data-metric-label className="text-xs text-gray-500">Opportunities</div><div data-metric-value className="text-xl font-bold">{stats.totalOpportunities}</div></div>
          <div data-inner-kpi className="bg-gray-100 p-3 rounded"><div data-metric-label className="text-xs text-gray-500">Weighted Pipeline</div><div data-metric-value className="text-xl font-bold">AED {stats.pipelineWeighted.toLocaleString()}</div></div>
          <div data-inner-kpi className="bg-gray-100 p-3 rounded"><div data-metric-label className="text-xs text-gray-500">Win Rate</div><div data-metric-value className="text-xl font-bold">{stats.winRate}%</div></div>
        </div>
      )}
      <div className="flex gap-2 mb-4">
        <button onClick={() => setTab('leads')} className={`px-4 py-2 rounded border ${tab === 'leads' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Leads</button>
        <button onClick={() => setTab('opps')} className={`px-4 py-2 rounded border ${tab === 'opps' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Opportunities</button>
        <button onClick={() => setTab('quotes')} className={`px-4 py-2 rounded border ${tab === 'quotes' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Quotes</button>
      </div>
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search leads, opportunities, quotes…" />
        {tab === 'leads' && <button className="btn-primary btn-sm" onClick={saveLead}>Add Lead</button>}
        {tab === 'opps' && <button className="btn-primary btn-sm" onClick={saveOpp}>Add Opportunity</button>}
      </PageActionBar>
      {msg && <div className="mb-3 text-sm text-green-700">{msg}</div>}

      {tab === 'leads' && (
        <>
          <h3 className="font-semibold mb-2">Leads</h3>
          <div className="grid grid-cols-4 gap-2 mb-4">
            <input className="border p-2 rounded" placeholder="First name" value={newLead.firstName || ''} onChange={e => setNewLead({ ...newLead, firstName: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Last name" value={newLead.lastName || ''} onChange={e => setNewLead({ ...newLead, lastName: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Email" value={newLead.email || ''} onChange={e => setNewLead({ ...newLead, email: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Company" value={newLead.company || ''} onChange={e => setNewLead({ ...newLead, company: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Source" value={newLead.source || ''} onChange={e => setNewLead({ ...newLead, source: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Owner" value={newLead.owner || ''} onChange={e => setNewLead({ ...newLead, owner: e.target.value })} />
            <input className="border p-2 rounded" type="number" placeholder="Est. value" value={newLead.estimatedValue || ''} onChange={e => setNewLead({ ...newLead, estimatedValue: Number(e.target.value) || 0 })} />
          </div>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Lead No</th><th className="border p-2">Name</th><th className="border p-2">Company</th><th className="border p-2">Source</th><th className="border p-2">Status</th><th className="border p-2">Value</th><th className="border p-2">Owner</th></tr></thead>
            <tbody>
              {shownLeads.map(l => (
                <tr key={l.id}><td className="border p-2">{l.leadNo}</td><td className="border p-2">{l.firstName} {l.lastName}</td><td className="border p-2">{l.company}</td><td className="border p-2">{l.source}</td><td className="border p-2">{l.status}</td><td className="border p-2">{l.estimatedValue.toLocaleString()}</td><td className="border p-2">{l.owner}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'opps' && (
        <>
          <h3 className="font-semibold mb-2">Opportunities</h3>
          <div className="grid grid-cols-4 gap-2 mb-4">
            <input className="border p-2 rounded" placeholder="Customer" value={newOpp.customerName || ''} onChange={e => setNewOpp({ ...newOpp, customerName: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Stage" value={newOpp.stage} onChange={e => setNewOpp({ ...newOpp, stage: e.target.value as any })} />
            <input className="border p-2 rounded" type="number" placeholder="Amount" value={newOpp.amount || ''} onChange={e => setNewOpp({ ...newOpp, amount: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Probability %" value={newOpp.probability || ''} onChange={e => setNewOpp({ ...newOpp, probability: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" placeholder="Owner" value={newOpp.owner || ''} onChange={e => setNewOpp({ ...newOpp, owner: e.target.value })} />
          </div>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Opp No</th><th className="border p-2">Customer</th><th className="border p-2">Stage</th><th className="border p-2">Amount</th><th className="border p-2">Prob.</th><th className="border p-2">Owner</th></tr></thead>
            <tbody>
              {shownOpps.map(o => (
                <tr key={o.id}><td className="border p-2">{o.oppNo}</td><td className="border p-2">{o.customerName}</td><td className="border p-2">{o.stage}</td><td className="border p-2">{o.amount.toLocaleString()}</td><td className="border p-2">{o.probability}%</td><td className="border p-2">{o.owner}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'quotes' && (
        <>
          <h3 className="font-semibold mb-2">Quotes</h3>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Quote No</th><th className="border p-2">Customer</th><th className="border p-2">Total</th><th className="border p-2">Status</th></tr></thead>
            <tbody>
              {shownQuotes.map(q => (
                <tr key={q.id}><td className="border p-2">{q.quoteNo}</td><td className="border p-2">{q.customerName}</td><td className="border p-2">{q.total.toLocaleString()}</td><td className="border p-2">{q.status}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
