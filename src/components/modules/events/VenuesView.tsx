/*
 * Venues & locations plus bookings. Includes availability/conflict detection
 * (same venue, overlapping dates, non-cancelled booking) before a booking can
 * be requested. Persisted to `venues` / `venue_bookings`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, nowStr, daysUntil,
  VENUE_TYPES, VENUE_STATUSES,
} from './shared';
import type { Venue, VenueBooking } from './shared';

type Tab = 'venues' | 'bookings';

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!aStart || !aEnd || !bStart || !bEnd) return false;
  return aStart <= bEnd && bStart <= aEnd;
}

export default function VenuesView() {
  const ctx = useEvents();
  const venues = ctx.datasets.venues;
  const bookings = ctx.datasets.bookings;
  const decide = useDecision();

  const [tab, setTab] = useState<Tab>(ctx.selectedEventId ? 'bookings' : 'venues');
  const [search, setSearch] = useState('');
  const [editingVenue, setEditingVenue] = useState<Record<string, unknown> | null>(null);
  const [editingBooking, setEditingBooking] = useState<Record<string, unknown> | null>(null);
  const [conflict, setConflict] = useState<string>('');

  const rows = useMemo(() => venues.rows
    .filter(v => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [v.name, v.venueNo, v.address, v.contactPerson].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  [venues.rows, search]);

  const pending = bookings.rows.filter(b => b.status === 'Requested');
  const confirmed = bookings.rows.filter(b => ['Approved', 'Confirmed'].includes(b.status));
  const totalCapacity = venues.rows.filter(v => v.status === 'Active').reduce((s, v) => s + (Number(v.maxCapacity) || 0), 0);

  const venueName = (id: string) => venues.rows.find(v => v.id === id)?.name || id;
  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const saveVenue = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingVenue || {};
    const rec: Venue = {
      ...(base as unknown as Venue),
      ...(data as unknown as Venue),
      id: isNew ? uid() : String(data.id),
      venueNo: String(base.venueNo || nextRef(venues.rows as unknown as Record<string, unknown>[], 'venueNo', 'VEN-')),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
      documents: Array.isArray(base.documents) ? base.documents : [],
    };
    if (isNew) venues.setRows(prev => [rec, ...prev]); else venues.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    venues.pushRow(rec);
    ctx.audit(isNew ? 'Venue created' : 'Venue updated', 'venues', rec.id, rec.name);
    ctx.toast(isNew ? 'Venue added.' : 'Venue updated.');
    setEditingVenue(null);
  };

  const saveBooking = (data: Record<string, unknown>) => {
    const venueId = String(data.venueId || '');
    const eventId = String(data.eventId || '');
    const start = String(data.startDate || '');
    const end = String(data.endDate || start);
    if (!venueId || !start) { ctx.toast('Venue and start date are required.'); return; }
    const clash = bookings.rows.find(b => b.venueId === venueId && b.status !== 'Cancelled'
      && overlaps(start, end, b.startDate, b.endDate || b.startDate)
      && b.id !== String(data.id || ''));
    if (clash) {
      setConflict(`Conflict: ${venueName(venueId)} is already booked ${clash.startDate} → ${clash.endDate || clash.startDate} (${clash.bookingNo}, ${eventTitle(clash.eventId)}).`);
      return;
    }
    setConflict('');
    const isNew = !data.id;
    const base = editingBooking || {};
    const rec: VenueBooking = {
      ...(base as unknown as VenueBooking),
      ...(data as unknown as VenueBooking),
      id: isNew ? uid() : String(data.id),
      bookingNo: String(base.bookingNo || nextRef(bookings.rows as unknown as Record<string, unknown>[], 'bookingNo', 'VNB-')),
      venueId, venueName: venueName(venueId),
      eventId, eventTitle: eventTitle(eventId),
      status: String(base.status || 'Requested'),
      approvedBy: String(base.approvedBy || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) {
      bookings.setRows(prev => [rec, ...prev]);
      ctx.notify('Venues', 'Venue booking requested', `${rec.venueName} requested for ${rec.eventTitle}.`, rec.id, 'venue_bookings');
    } else {
      bookings.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    }
    bookings.pushRow(rec);
    ctx.audit(isNew ? 'Venue booking requested' : 'Venue booking updated', 'venue_bookings', rec.id, `${rec.venueName} · ${rec.eventTitle}`);
    ctx.toast(isNew ? 'Booking requested.' : 'Booking updated.');
    setEditingBooking(null);
  };

  const decideBooking = (b: VenueBooking, action: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    let status = 'Approved';
    if (action === 'Rejected') status = 'Cancelled';
    if (action === 'Returned for Revision') status = 'Requested';
    const ok = decide({
      table: 'venue_bookings', id: b.id,
      patch: { status },
      entity: 'Venue booking', entityId: b.id, eventId: b.eventId, eventTitle: b.eventTitle,
      decision: action, previousStatus: b.status, newStatus: status, submittedBy: b.createdBy,
      apply: () => {
        const patch = { status, approvedBy: ctx.currentUser?.name || '', updatedDate: nowStr() };
        bookings.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
        ctx.audit(`Venue booking ${action.toLowerCase()}`, 'venue_bookings', b.id, b.venueName);
      },
    });
    if (ok) ctx.toast(`Booking ${action.toLowerCase()}.`);
  };

  const confirmBooking = (b: VenueBooking) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can confirm bookings.'); return; }
    const patch = { status: 'Confirmed', updatedDate: nowStr() };
    bookings.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
    bookings.pushRow({ ...b, ...patch });
    ctx.audit('Venue booking confirmed', 'venue_bookings', b.id, b.venueName);
    ctx.notify('Venues', 'Venue booking confirmed', `${b.venueName} confirmed for ${b.eventTitle}.`, b.id, 'venue_bookings');
    ctx.toast('Booking confirmed.');
  };

  const cancelBooking = (b: VenueBooking) => {
    if (!window.confirm(`Cancel booking ${b.bookingNo}?`)) return;
    const patch = { status: 'Cancelled', updatedDate: nowStr() };
    bookings.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
    bookings.pushRow({ ...b, ...patch });
    ctx.audit('Venue booking cancelled', 'venue_bookings', b.id, b.venueName);
    ctx.toast('Booking cancelled.');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Venues & Locations</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Venue register, capacity and booking calendar with conflict detection.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('venues', (tab === 'venues' ? rows : bookings.rows) as unknown as Record<string, unknown>[], r => ({
              Name: (r as unknown as Venue).name || (r as unknown as VenueBooking).venueName,
              Reference: (r as unknown as Venue).venueNo || (r as unknown as VenueBooking).bookingNo,
              Capacity: (r as unknown as Venue).maxCapacity || '',
              Status: String(r.status ?? ''), Notes: (r as unknown as Venue).address || (r as unknown as VenueBooking).notes,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'venues' ? setEditingVenue({ type: 'Indoor', status: 'Active', indoorOutdoor: 'Indoor', internalExternal: 'Internal' })
              : setEditingBooking({ venueId: venues.rows[0]?.id || '', eventId: ctx.eventOptions[0]?.id || '', status: 'Requested' })}>
            {tab === 'venues' ? '+ New Venue' : '+ New Booking'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['venues', 'Venue register'], ['bookings', 'Bookings']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Venues" value={venues.rows.length} />
        <Kpi label="Active venues" value={venues.rows.filter(v => v.status === 'Active').length} />
        <Kpi label="Total capacity" value={totalCapacity} />
        <Kpi label="Pending bookings" value={pending.length} warn={pending.length > 0} />
        <Kpi label="Confirmed bookings" value={confirmed.length} />
        <Kpi label="Under maintenance" value={venues.rows.filter(v => v.status === 'Under Maintenance').length} />
      </div>

      {tab === 'venues' && (
        <>
          <Toolbar>
            <input className="form-input" style={{ maxWidth: 240 }} placeholder="Search venues…" value={search} onChange={e => setSearch(e.target.value)} />
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} venue(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Venue</th><th style={thStyle}>Type</th>
                  <th style={thStyle}>Capacity</th><th style={thStyle}>Facilities</th><th style={thStyle}>Contact</th>
                  <th style={thStyle}>Rental</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={9} msg="No venues yet." />}
                  {rows.map(v => (
                    <tr key={v.id}>
                      <td style={tdStyle}><strong>{v.venueNo}</strong></td>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{v.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{v.address || '—'} · {v.internalExternal}</div></td>
                      <td style={tdStyle}>{v.type}</td>
                      <td style={tdStyle}>{v.maxCapacity || 0}</td>
                      <td style={tdStyle}>{(v.facilities || []).slice(0, 3).join(', ') || '—'}</td>
                      <td style={tdStyle}>{v.contactPerson || '—'}</td>
                      <td style={tdStyle}>{formatMoney(Number(v.rentalCost) || 0)}</td>
                      <td style={tdStyle}><EvBadge s={v.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingVenue(v as unknown as Record<string, unknown>)}>Edit</button>
                          <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => { setTab('bookings'); setEditingBooking({ venueId: v.id, eventId: ctx.eventOptions[0]?.id || '', status: 'Requested' }); }}>Book</button>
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

      {tab === 'bookings' && (
        <>
          {conflict && <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 8 }}>{conflict}</div>}
          {pending.length > 0 && (
            <div className="badge badge-gold" style={{ display: 'block', padding: 8, marginBottom: 8 }}>
              {pending.length} booking request(s) awaiting approval.
            </div>
          )}
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Booking #</th><th style={thStyle}>Venue</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Dates</th><th style={thStyle}>Status</th><th style={thStyle}>Approved by</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {bookings.rows.length === 0 && <EmptyRow colSpan={7} msg="No bookings yet." />}
                  {bookings.rows.map(b => (
                    <tr key={b.id}>
                      <td style={tdStyle}><strong>{b.bookingNo}</strong></td>
                      <td style={tdStyle}>{b.venueName || venueName(b.venueId)}</td>
                      <td style={tdStyle}>{b.eventTitle || eventTitle(b.eventId)}</td>
                      <td style={tdStyle}>{b.startDate} → {b.endDate || b.startDate}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{b.startTime || ''}{b.endTime ? `–${b.endTime}` : ''}</div></td>
                      <td style={tdStyle}><EvBadge s={b.status} /></td>
                      <td style={tdStyle}>{b.approvedBy || '—'}</td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {b.status === 'Requested' && ctx.canApprove && <>
                            <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => decideBooking(b, 'Approved')}>Approve</button>
                            <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => decideBooking(b, 'Rejected')}>Reject</button>
                          </>}
                          {b.status === 'Approved' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => confirmBooking(b)}>Confirm</button>}
                          {!['Cancelled', 'Completed'].includes(b.status) && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => cancelBooking(b)}>Cancel</button>}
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

      {editingVenue && (
        <RecordForm title={editingVenue.id ? 'Edit venue' : 'New venue'}
          fields={[
            { key: 'name', label: 'Venue name', type: 'text', required: true, span: 2 },
            { key: 'address', label: 'Address', type: 'text', span: 2 },
            { key: 'type', label: 'Type', type: 'select', options: VENUE_TYPES },
            { key: 'indoorOutdoor', label: 'Indoor / outdoor', type: 'select', options: ['Indoor', 'Outdoor', 'Mixed'] },
            { key: 'maxCapacity', label: 'Max capacity', type: 'number' },
            { key: 'rentalCost', label: 'Rental cost (AED)', type: 'money' },
            { key: 'internalExternal', label: 'Internal / external', type: 'select', options: ['Internal', 'External'] },
            { key: 'status', label: 'Status', type: 'select', options: VENUE_STATUSES },
            { key: 'contactPerson', label: 'Contact person', type: 'text' },
            { key: 'facilities', label: 'Facilities (comma separated)', type: 'list' },
            { key: 'accessibility', label: 'Accessibility', type: 'text' },
            { key: 'parking', label: 'Parking', type: 'text' },
            { key: 'powerAvailability', label: 'Power availability', type: 'text' },
            { key: 'avFacilities', label: 'AV facilities', type: 'text' },
            { key: 'setupRequirements', label: 'Setup requirements', type: 'textarea' },
            { key: 'bookingConditions', label: 'Booking conditions', type: 'textarea' },
            { key: 'blackoutDates', label: 'Blackout dates', type: 'text' },
            { key: 'maintenanceDates', label: 'Maintenance dates', type: 'text' },
          ]}
          initial={{ ...editingVenue, facilities: Array.isArray(editingVenue.facilities) ? (editingVenue.facilities as string[]).join(', ') : String(editingVenue.facilities || '') }}
          onSubmit={saveVenue} onClose={() => setEditingVenue(null)}
          submitLabel={editingVenue.id ? 'Save venue' : 'Add venue'} width={760} />
      )}

      {editingBooking && (
        <RecordForm title={editingBooking.id ? 'Edit booking' : 'New venue booking'} fields={[
            { key: 'venueId', label: 'Venue', type: 'select', required: true, span: 2, optionPairs: venues.rows.map(v => ({ value: v.id, label: `${v.name} (capacity ${v.maxCapacity || 0})` })) },
            { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
            { key: 'startDate', label: 'Start date', type: 'date', required: true },
            { key: 'endDate', label: 'End date', type: 'date' },
            { key: 'startTime', label: 'Start time', type: 'time' },
            { key: 'endTime', label: 'End time', type: 'time' },
            { key: 'setupStart', label: 'Setup start', type: 'date' },
            { key: 'dismantlingEnd', label: 'Dismantling end', type: 'date' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]} initial={editingBooking} onSubmit={saveBooking} onClose={() => { setEditingBooking(null); setConflict(''); }} submitLabel={editingBooking.id ? 'Save booking' : 'Request booking'} width={600} />
      )}
    </div>
  );
}
