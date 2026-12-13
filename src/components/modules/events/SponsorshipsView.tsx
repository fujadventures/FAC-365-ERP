/*
 * Sponsorships — sponsor register and per-event sponsorship agreements with
 * cash/in-kind contribution tracking and fulfilment status. Persisted to
 * `event_sponsors` and `event_sponsorships`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, formatMoney, nextRef, uid, nowStr, daysUntil,
  SPONSORSHIP_STATUSES, SPONSORSHIP_TIERS, sponsorTierColor,
} from './shared';
import type { EventSponsor, EventSponsorship } from './shared';

type Tab = 'sponsors' | 'sponsorships';

export default function SponsorshipsView() {
  const ctx = useEvents();
  const sponsors = ctx.datasets.sponsors;
  const deals = ctx.datasets.sponsorships;

  const [tab, setTab] = useState<Tab>(ctx.selectedEventId ? 'sponsorships' : 'sponsors');
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [editingSponsor, setEditingSponsor] = useState<Record<string, unknown> | null>(null);
  const [editingDeal, setEditingDeal] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;
  const sponsorName = (id: string) => sponsors.rows.find(s => s.id === id)?.name || id;

  const rows = useMemo(() => sponsors.rows
    .filter(s => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [s.name, s.sponsorNo, s.tier, s.contactPerson, s.email].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name))), [sponsors.rows, search]);

  const dealRows = useMemo(() => deals.rows
    .filter(d => !eventFilter || d.eventId === eventFilter)
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))), [deals.rows, eventFilter]);

  const pledged = deals.rows.reduce((s, d) => s + (Number(d.proposedContribution) || 0), 0);
  const cash = deals.rows.reduce((s, d) => s + (Number(d.cashContribution) || 0), 0);
  const inKind = deals.rows.reduce((s, d) => s + (Number(d.inKindContribution) || 0), 0);
  const outstanding = sponsors.rows.reduce((s, x) => s + (Number(x.outstandingContributions) || 0), 0);
  const activeDeals = deals.rows.filter(d => ['Agreement', 'Delivery'].includes(d.status));

  const saveSponsor = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingSponsor || {};
    const proposed = Number(data.proposedContribution) || 0;
    const cashN = Number(data.cashContribution) || 0;
    const inKindN = Number(data.inKindContribution) || 0;
    const rec: EventSponsor = {
      ...(base as unknown as EventSponsor),
      ...(data as unknown as EventSponsor),
      id: isNew ? uid() : String(data.id),
      sponsorNo: String(base.sponsorNo || nextRef(sponsors.rows as unknown as Record<string, unknown>[], 'sponsorNo', 'SPN-')),
      proposedContribution: proposed, cashContribution: cashN, inKindContribution: inKindN,
      outstandingContributions: Math.max(0, proposed - cashN - inKindN),
      status: String(data.status || base.status || 'Prospect'),
      agreementStatus: String(data.agreementStatus || base.agreementStatus || 'Pending'),
      contractDocuments: Array.isArray(base.contractDocuments) ? base.contractDocuments : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) sponsors.setRows(prev => [rec, ...prev]); else sponsors.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    sponsors.pushRow(rec);
    ctx.audit(isNew ? 'Sponsor created' : 'Sponsor updated', 'event_sponsors', rec.id, rec.name);
    ctx.toast(isNew ? 'Sponsor created.' : 'Sponsor updated.');
    setEditingSponsor(null);
  };

  const saveDeal = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingDeal || {};
    const eventId = String(data.eventId || base.eventId || '');
    const sponsorId = String(data.sponsorId || base.sponsorId || '');
    const sponsor = sponsors.rows.find(s => s.id === sponsorId);
    const rec: EventSponsorship = {
      ...(base as unknown as EventSponsorship),
      ...(data as unknown as EventSponsorship),
      id: isNew ? uid() : String(data.id),
      sponsorshipNo: String(base.sponsorshipNo || nextRef(deals.rows as unknown as Record<string, unknown>[], 'sponsorshipNo', 'SPO-')),
      eventId, eventTitle: eventTitle(eventId),
      sponsorId, sponsorName: sponsor?.name || String(data.sponsorName || ''),
      tier: String(data.tier || sponsor?.tier || 'Custom'),
      proposedContribution: Number(data.proposedContribution) || 0,
      cashContribution: Number(data.cashContribution) || 0,
      inKindContribution: Number(data.inKindContribution) || 0,
      agreementStatus: String(data.agreementStatus || base.agreementStatus || 'Pending'),
      status: String(data.status || base.status || 'Proposal'),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) deals.setRows(prev => [rec, ...prev]); else deals.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    deals.pushRow(rec);
    ctx.audit(isNew ? 'Sponsorship agreement created' : 'Sponsorship agreement updated', 'event_sponsorships', rec.id, `${rec.sponsorName} · ${rec.eventTitle}`);
    ctx.toast(isNew ? 'Sponsorship recorded.' : 'Sponsorship updated.');
    setEditingDeal(null);
  };

  const advanceDeal = (d: EventSponsorship, status: string) => {
    const patch = { status, updatedDate: nowStr() };
    deals.setRows(prev => prev.map(x => x.id === d.id ? { ...x, ...patch } : x));
    deals.pushRow({ ...d, ...patch });
    ctx.audit(`Sponsorship ${status.toLowerCase()}`, 'event_sponsorships', d.id, d.sponsorshipNo);
    ctx.notify('Sponsorships', 'Sponsorship status updated', `${d.sponsorName} → ${status} for ${d.eventTitle}.`, d.id, 'event_sponsorships');
    ctx.toast(`Sponsorship marked ${status}.`);
  };

  const recordCash = (d: EventSponsorship) => {
    const value = window.prompt(`Cash received from ${d.sponsorName} (AED). Cash to date: ${d.cashContribution || 0}`, '0');
    if (value === null) return;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) { ctx.toast('Enter a valid amount.'); return; }
    const patch = { cashContribution: (Number(d.cashContribution) || 0) + amount, status: d.status, updatedDate: nowStr() };
    deals.setRows(prev => prev.map(x => x.id === d.id ? { ...x, ...patch } : x));
    deals.pushRow({ ...d, ...patch });
    ctx.audit('Sponsorship cash received', 'event_sponsorships', d.id, `${formatMoney(amount)} from ${d.sponsorName}`);
    ctx.notify('Sponsorships', 'Sponsorship contribution received', `${formatMoney(amount)} received from ${d.sponsorName}.`, d.id, 'event_sponsorships');
    ctx.toast(`Recorded ${formatMoney(amount)} received.`);
  };

  const fulfill = (s: EventSponsor) => {
    const patch = { fulfillmentStatus: 'Fulfilled', updatedDate: nowStr() };
    sponsors.setRows(prev => prev.map(x => x.id === s.id ? { ...x, ...patch } : x));
    sponsors.pushRow({ ...s, ...patch });
    ctx.audit('Sponsor fulfilment completed', 'event_sponsors', s.id, s.name);
    ctx.toast('Sponsor fulfilment marked complete.');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Sponsorships</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Sponsor register, tiered agreements and contribution tracking.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv(tab === 'sponsors' ? 'event-sponsors' : 'event-sponsorships',
              (tab === 'sponsors' ? rows : dealRows) as unknown as Record<string, unknown>[], (r: Record<string, unknown>): Record<string, string | number> => {
                if (tab === 'sponsors') { const s = r as unknown as EventSponsor; return { Ref: s.sponsorNo, Name: s.name, Tier: s.tier, Status: s.status, Proposed: s.proposedContribution, Cash: s.cashContribution, InKind: s.inKindContribution, Outstanding: s.outstandingContributions, Fulfilment: s.fulfillmentStatus }; }
                const d = r as unknown as EventSponsorship;
                return { Ref: d.sponsorshipNo, Sponsor: d.sponsorName, Event: d.eventTitle, Tier: d.tier, Proposed: d.proposedContribution, Cash: d.cashContribution, InKind: d.inKindContribution, Agreement: d.agreementStatus, Status: d.status };
              })}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'sponsors' ? setEditingSponsor({ status: 'Prospect', tier: 'Gold', agreementStatus: 'Pending' })
              : setEditingDeal({ eventId: ctx.eventOptions[0]?.id || '', sponsorId: sponsors.rows[0]?.id || '', status: 'Proposal', agreementStatus: 'Pending', tier: 'Gold' })}>
            {tab === 'sponsors' ? '+ New Sponsor' : '+ New Sponsorship'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['sponsors', 'Sponsor register'], ['sponsorships', 'Event sponsorships']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Sponsors" value={sponsors.rows.length} />
        <Kpi label="Active agreements" value={activeDeals.length} />
        <Kpi label="Pledged" value={formatMoney(pledged)} />
        <Kpi label="Cash received" value={formatMoney(cash)} />
        <Kpi label="In-kind value" value={formatMoney(inKind)} />
        <Kpi label="Outstanding" value={formatMoney(outstanding)} warn={outstanding > 0} />
        <Kpi label="Prospects" value={sponsors.rows.filter(s => s.status === 'Prospect').length} />
      </div>

      {tab === 'sponsors' && (
        <>
          <Toolbar>
            <input className="form-input" style={{ maxWidth: 250 }} placeholder="Search sponsors…" value={search} onChange={e => setSearch(e.target.value)} />
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} sponsor(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Sponsor</th><th style={thStyle}>Tier</th>
                  <th style={thStyle}>Proposed</th><th style={thStyle}>Cash</th><th style={thStyle}>In-kind</th>
                  <th style={thStyle}>Outstanding</th><th style={thStyle}>Fulfilment</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={10} msg="No sponsors yet." />}
                  {rows.map(s => (
                    <tr key={s.id}>
                      <td style={tdStyle}><strong>{s.sponsorNo}</strong></td>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{s.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.contactPerson || '—'} · {s.email || '—'}</div></td>
                      <td style={tdStyle}><span style={{ color: sponsorTierColor(s.tier), fontWeight: 700 }}>{s.tier}</span></td>
                      <td style={tdStyle}>{formatMoney(Number(s.proposedContribution) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(s.cashContribution) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(s.inKindContribution) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(s.outstandingContributions) || 0)}</td>
                      <td style={tdStyle}><EvBadge s={s.fulfillmentStatus || 'Pending'} /></td>
                      <td style={tdStyle}><EvBadge s={s.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingSponsor(s as unknown as Record<string, unknown>)}>Edit</button>
                          {ctx.isEventsAdmin && s.fulfillmentStatus !== 'Fulfilled' && s.status !== 'Declined' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => fulfill(s)}>Fulfilled</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'sponsorships' && (
        <>
          <Toolbar>
            <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
              <option value="">All events</option>
              {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{dealRows.length} agreement(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Sponsor</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Tier</th><th style={thStyle}>Proposed</th><th style={thStyle}>Cash</th>
                  <th style={thStyle}>In-kind</th><th style={thStyle}>Agreement</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {dealRows.length === 0 && <EmptyRow colSpan={10} msg="No sponsorship agreements yet." />}
                  {dealRows.map(d => (
                    <tr key={d.id}>
                      <td style={tdStyle}><strong>{d.sponsorshipNo}</strong></td>
                      <td style={tdStyle}>{d.sponsorName || sponsorName(d.sponsorId)}</td>
                      <td style={tdStyle}>{d.eventTitle || eventTitle(d.eventId)}</td>
                      <td style={tdStyle}><span style={{ color: sponsorTierColor(d.tier), fontWeight: 700 }}>{d.tier}</span></td>
                      <td style={tdStyle}>{formatMoney(Number(d.proposedContribution) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(d.cashContribution) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(d.inKindContribution) || 0)}</td>
                      <td style={tdStyle}><EvBadge s={d.agreementStatus || 'Pending'} /></td>
                      <td style={tdStyle}><EvBadge s={d.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {d.status !== 'Agreement' && d.status !== 'Closed' && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => advanceDeal(d, 'Agreement')}>Agreement</button>}
                          {d.status === 'Agreement' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => advanceDeal(d, 'Delivery')}>Delivery</button>}
                          {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => recordCash(d)}>Record cash</button>}
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingDeal(d as unknown as Record<string, unknown>)}>Edit</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div style={{ marginTop: 10 }}>
        <Panel title="Sponsorship deliverables">
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
            Deliverables, branding commitments, exhibition space and logo placement are captured per sponsor.
            Fulfilment is tracked independently from contribution status so finance and marketing can reconcile obligations.
          </div>
        </Panel>
      </div>

      {editingSponsor && (
        <RecordForm title={editingSponsor.id ? 'Edit sponsor' : 'New sponsor'} fields={[
          { key: 'name', label: 'Sponsor name', type: 'text', required: true, span: 2 },
          { key: 'tier', label: 'Tier', type: 'select', options: SPONSORSHIP_TIERS },
          { key: 'status', label: 'Status', type: 'select', options: SPONSORSHIP_STATUSES },
          { key: 'contactPerson', label: 'Contact person', type: 'text' },
          { key: 'email', label: 'Email', type: 'email' },
          { key: 'phone', label: 'Phone', type: 'text' },
          { key: 'agreementStatus', label: 'Agreement status', type: 'select', options: ['Pending', 'Signed', 'Declined', 'Expired'] },
          { key: 'proposedContribution', label: 'Proposed contribution (AED)', type: 'money' },
          { key: 'cashContribution', label: 'Cash contribution (AED)', type: 'money' },
          { key: 'inKindContribution', label: 'In-kind contribution (AED)', type: 'money' },
          { key: 'fulfillmentStatus', label: 'Fulfilment status', type: 'select', options: ['Pending', 'Partial', 'Fulfilled'] },
          { key: 'deliverables', label: 'Deliverables', type: 'textarea' },
          { key: 'brandingCommitments', label: 'Branding commitments', type: 'textarea' },
          { key: 'exhibitionSpace', label: 'Exhibition space', type: 'text' },
          { key: 'logoPlacement', label: 'Logo placement', type: 'text' },
          { key: 'paymentMilestones', label: 'Payment milestones', type: 'textarea' },
        ]} initial={editingSponsor} onSubmit={saveSponsor} onClose={() => setEditingSponsor(null)} submitLabel={editingSponsor.id ? 'Save sponsor' : 'Create sponsor'} width={720} />
      )}

      {editingDeal && (
        <RecordForm title={editingDeal.id ? 'Edit sponsorship' : 'New sponsorship'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'sponsorId', label: 'Sponsor', type: 'select', required: true, span: 2, optionPairs: sponsors.rows.map(s => ({ value: s.id, label: `${s.name} (${s.tier})` })) },
          { key: 'tier', label: 'Tier', type: 'select', options: SPONSORSHIP_TIERS },
          { key: 'status', label: 'Status', type: 'select', options: SPONSORSHIP_STATUSES },
          { key: 'agreementStatus', label: 'Agreement status', type: 'select', options: ['Pending', 'Signed', 'Declined', 'Expired'] },
          { key: 'proposedContribution', label: 'Proposed contribution (AED)', type: 'money' },
          { key: 'cashContribution', label: 'Cash contribution (AED)', type: 'money' },
          { key: 'inKindContribution', label: 'In-kind contribution (AED)', type: 'money' },
        ]} initial={editingDeal} onSubmit={saveDeal} onClose={() => setEditingDeal(null)} submitLabel={editingDeal.id ? 'Save sponsorship' : 'Create sponsorship'} width={680} />
      )}
    </div>
  );
}
