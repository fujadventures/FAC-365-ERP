/*
 * Attendees, registrations, tickets and check-in. Records persist to
 * `event_attendees`, `event_tickets` and `event_checkins`; duplicate check-ins
 * are detected (and never counted twice in KPIs).
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr, daysUntil,
  ATTENDEE_CATEGORIES, REGISTRATION_STATUSES,
} from './shared';
import type { Attendee, EventTicket, CheckInRecord } from './shared';

type Tab = 'attendees' | 'tickets' | 'checkin';

export default function AttendeesView() {
  const ctx = useEvents();
  const ds = ctx.datasets.attendees;
  const tickets = ctx.datasets.tickets;
  const checkins = ctx.datasets.checkins;
  const [tab, setTab] = useState<Tab>('attendees');
  const [eventFilter, setEventFilter] = useState('');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [ticketFor, setTicketFor] = useState<Attendee | null>(null);
  const [ticketForm, setTicketForm] = useState({ category: 'General', type: 'Complimentary', price: '0' });
  const [checkinEvent, setCheckinEvent] = useState('');
  const [scanCode, setScanCode] = useState('');

  const titleOf = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(a => !eventFilter || a.eventId === eventFilter)
    .filter(a => !cat || a.category === cat)
    .filter(a => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [a.fullName, a.organization, a.email, a.registrationNo].some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName))),
  [ds.rows, eventFilter, cat, search]);

  const eventAttendees = ds.rows.filter(a => !checkinEvent || a.eventId === checkinEvent);
  const checkedSet = new Set(checkins.rows.filter(c => !c.duplicate).map(c => c.attendeeId));
  const totalReg = rows.filter(a => a.registrationStatus !== 'Cancelled').length;
  const confirmed = rows.filter(a => a.registrationStatus === 'Confirmed').length;
  const vip = rows.filter(a => a.category === 'VIP').length;
  const checkedInCount = rows.filter(a => checkedSet.has(a.id)).length;

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const rec: Attendee = {
      ...(base as unknown as Attendee),
      ...(data as unknown as Attendee),
      id: isNew ? uid() : String(data.id),
      registrationNo: String(base.registrationNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'registrationNo', 'REG-')),
      eventId: String(data.eventId || base.eventId || ''),
      attendanceStatus: String(base.attendanceStatus || 'Not Checked In'),
      checkInTime: String(base.checkInTime || ''),
      checkOutTime: String(base.checkOutTime || ''),
      badgeId: String(base.badgeId || ''),
      ticketId: String(base.ticketId || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Attendee registered' : 'Attendee updated', 'event_attendees', rec.id, `${rec.fullName} · ${titleOf(rec.eventId)}`);
    ctx.toast(isNew ? 'Attendee registered.' : 'Attendee updated.');
    setEditing(null);
  };

  const issueTicket = () => {
    if (!ticketFor) return;
    const t: EventTicket = {
      id: uid(),
      ticketNo: nextRef(tickets.rows as unknown as Record<string, unknown>[], 'ticketNo', 'TKT-'),
      eventId: ticketFor.eventId,
      attendeeId: ticketFor.id,
      category: ticketForm.category,
      type: ticketForm.type,
      price: Number(ticketForm.price) || 0,
      qrCode: `EVQR-${uid()}`,
      status: 'Issued',
      issuedDate: today(),
      usedDate: '',
    };
    tickets.setRows(prev => [t, ...prev]); tickets.pushRow(t);
    const a = { ...ticketFor, ticketId: t.id, badgeId: `BADGE-${t.ticketNo}` };
    ds.setRows(prev => prev.map(x => x.id === a.id ? a : x)); ds.pushRow(a);
    ctx.audit('Ticket issued', 'event_tickets', t.id, `${t.ticketNo} → ${ticketFor.fullName}`);
    ctx.notify('Attendees', 'Ticket issued', `${t.ticketNo} issued to ${ticketFor.fullName}.`, t.id, 'event_tickets');
    ctx.toast(`Ticket ${t.ticketNo} issued.`);
    setTicketFor(null);
  };

  const doCheckIn = (a: Attendee, method: 'QR' | 'Manual') => {
    const dup = checkins.rows.some(c => c.attendeeId === a.id && c.eventId === a.eventId && !c.duplicate);
    const rec: CheckInRecord = {
      id: uid(), eventId: a.eventId, attendeeId: a.id, timestamp: nowStr(),
      method, checkedBy: ctx.currentUser?.name || '', duplicate: dup ? 1 : 0,
    };
    checkins.setRows(prev => [rec, ...prev]); checkins.pushRow(rec);
    if (dup) { ctx.toast(`Duplicate check-in detected for ${a.fullName} — not counted twice.`); return; }
    const upd = { ...a, attendanceStatus: 'Checked In', checkInTime: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === a.id ? upd : x)); ds.pushRow(upd);
    ctx.audit('Attendee checked in', 'event_checkins', rec.id, `${a.fullName} via ${method}`);
    ctx.toast(`${a.fullName} checked in.`);
  };

  const doCheckOut = (a: Attendee) => {
    const upd = { ...a, attendanceStatus: 'Checked Out', checkOutTime: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === a.id ? upd : x)); ds.pushRow(upd);
    ctx.audit('Attendee checked out', 'event_checkins', a.id, a.fullName);
    ctx.toast(`${a.fullName} checked out.`);
  };

  const scan = () => {
    if (!scanCode) return;
    const t = tickets.rows.find(x => x.qrCode === scanCode || x.ticketNo === scanCode);
    if (!t) { ctx.toast('No ticket matches that code.'); return; }
    const a = ds.rows.find(x => x.id === t.attendeeId);
    if (!a) { ctx.toast('Ticket found but attendee record is missing.'); return; }
    doCheckIn(a, 'QR');
    if (t.status === 'Issued') {
      const upd = { ...t, status: 'Used', usedDate: today() };
      tickets.setRows(prev => prev.map(x => x.id === t.id ? upd : x)); tickets.pushRow(upd);
    }
    setScanCode('');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Attendees & Registrations</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Registration, ticketing and on-site check-in.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => ctx.exportCsv('event-attendees', rows, r => ({
            Registration: r.registrationNo, Name: r.fullName, Organisation: r.organization, Email: r.email,
            Phone: r.contactNumber, Event: titleOf(r.eventId), Category: r.category,
            RegistrationStatus: r.registrationStatus, Attendance: r.attendanceStatus, CheckIn: r.checkInTime,
          }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', registrationStatus: 'Confirmed', category: 'General', invitationStatus: 'Sent' })}>+ Register attendee</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['attendees', 'Attendees'], ['tickets', 'Tickets'], ['checkin', 'Check-in desk']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Registrations" value={totalReg} />
        <Kpi label="Confirmed" value={confirmed} />
        <Kpi label="VIPs" value={vip} />
        <Kpi label="Checked in" value={checkedInCount} />
        <Kpi label="Attendance rate" value={`${confirmed > 0 ? Math.round((checkedInCount / confirmed) * 1000) / 10 : 0}%`} />
        <Kpi label="Tickets issued" value={tickets.rows.length} />
        <Kpi label="Check-in records" value={checkins.rows.filter(c => !c.duplicate).length} />
      </div>

      {tab === 'attendees' && (
        <>
          <Toolbar>
            <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
              <option value="">All events</option>
              {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <select className="form-select" style={{ maxWidth: 150 }} value={cat} onChange={e => setCat(e.target.value)}>
              <option value="">All categories</option>
              {ATTENDEE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search name / email…" value={search} onChange={e => setSearch(e.target.value)} />
            <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} attendee(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Reg #</th><th style={thStyle}>Attendee</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Category</th><th style={thStyle}>Registration</th><th style={thStyle}>Attendance</th>
                  <th style={thStyle}>Check-in</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={8} msg="No attendees registered yet." />}
                  {rows.map(a => (
                    <tr key={a.id}>
                      <td style={tdStyle}><strong>{a.registrationNo}</strong></td>
                      <td style={tdStyle}>
                        <div style={{ fontWeight: 600 }}>{a.fullName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{a.organization || '—'} · {a.email || '—'}</div>
                      </td>
                      <td style={tdStyle}>{titleOf(a.eventId)}</td>
                      <td style={tdStyle}><EvBadge s={a.category || 'General'} /></td>
                      <td style={tdStyle}><EvBadge s={a.registrationStatus} /></td>
                      <td style={tdStyle}><EvBadge s={a.attendanceStatus || 'Not Checked In'} /></td>
                      <td style={tdStyle}>{a.checkInTime || '—'}</td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(a as unknown as Record<string, unknown>)}>Edit</button>
                          <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => { setTicketFor(a); setTicketForm({ category: a.category || 'General', type: 'Complimentary', price: '0' }); }}>
                            {a.ticketId ? 'Ticket' : 'Issue ticket'}
                          </button>
                          {!checkedSet.has(a.id) && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => doCheckIn(a, 'Manual')}>Check in</button>}
                          {checkedSet.has(a.id) && a.attendanceStatus !== 'Checked Out' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => doCheckOut(a)}>Check out</button>}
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

      {tab === 'tickets' && (
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Ticket #</th><th style={thStyle}>Attendee</th><th style={thStyle}>Event</th>
                <th style={thStyle}>Category</th><th style={thStyle}>Type</th><th style={thStyle}>Price</th>
                <th style={thStyle}>Status</th><th style={thStyle}>QR</th><th style={thStyle}>Issued</th>
              </tr></thead>
              <tbody>
                {tickets.rows.length === 0 && <EmptyRow colSpan={9} msg="No tickets issued yet." />}
                {tickets.rows.map(t => {
                  const a = ds.rows.find(x => x.id === t.attendeeId);
                  return (
                    <tr key={t.id}>
                      <td style={tdStyle}><strong>{t.ticketNo}</strong></td>
                      <td style={tdStyle}>{a?.fullName || t.attendeeId}</td>
                      <td style={tdStyle}>{a ? titleOf(a.eventId) : '—'}</td>
                      <td style={tdStyle}>{t.category}</td>
                      <td style={tdStyle}>{t.type}</td>
                      <td style={tdStyle}>{formatMoney(Number(t.price) || 0)}</td>
                      <td style={tdStyle}><EvBadge s={t.status} /></td>
                      <td style={tdStyle}><code style={{ fontSize: 9 }}>{t.qrCode}</code></td>
                      <td style={tdStyle}>{t.issuedDate}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'checkin' && (
        <>
          <Toolbar>
            <select className="form-select" style={{ maxWidth: 300 }} value={checkinEvent} onChange={e => setCheckinEvent(e.target.value)}>
              <option value="">All events</option>
              {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <input className="form-input" style={{ maxWidth: 240 }} placeholder="Scan / enter ticket no or QR code…" value={scanCode} onChange={e => setScanCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') scan(); }} />
            <button className="btn-submit" style={{ fontSize: 12 }} onClick={scan}>Check in ticket</button>
          </Toolbar>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 10 }}>
            {eventAttendees.length === 0 && <div className="empty-state" style={{ fontSize: 12 }}>No attendees for this filter.</div>}
            {eventAttendees.map(a => {
              const isIn = checkedSet.has(a.id);
              return (
                <div key={a.id} className="card" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <div>
                      <strong style={{ fontSize: 12 }}>{a.fullName}</strong>
                      <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{a.registrationNo} · {a.organization || '—'}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{titleOf(a.eventId)}</div>
                    </div>
                    <EvBadge s={isIn ? 'Checked In' : (a.registrationStatus || 'Registered')} />
                  </div>
                  <div style={{ display: 'flex', gap: 5, marginTop: 8 }}>
                    {!isIn
                      ? <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)' }} onClick={() => doCheckIn(a, 'Manual')}>Check in</button>
                      : a.attendanceStatus !== 'Checked Out' && <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => doCheckOut(a)}>Check out</button>}
                    <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => setTicketFor(a)}>Issue ticket</button>
                  </div>
                  {(a.dietaryRequirements || a.accessibilityRequirements) && (
                    <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 6 }}>
                      {a.dietaryRequirements && <div>Dietary: {a.dietaryRequirements}</div>}
                      {a.accessibilityRequirements && <div>Accessibility: {a.accessibilityRequirements}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {editing && (
        <RecordForm title={editing.id ? 'Edit attendee' : 'Register attendee'}
          fields={[
            { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
            { key: 'fullName', label: 'Full name', type: 'text', required: true },
            { key: 'organization', label: 'Organisation', type: 'text' },
            { key: 'email', label: 'Email', type: 'email' },
            { key: 'contactNumber', label: 'Contact number', type: 'text' },
            { key: 'category', label: 'Category', type: 'select', options: ATTENDEE_CATEGORIES },
            { key: 'registrationStatus', label: 'Registration status', type: 'select', options: REGISTRATION_STATUSES },
            { key: 'invitationStatus', label: 'Invitation status', type: 'select', options: ['Not Sent', 'Sent', 'Confirmed', 'Declined'] },
            { key: 'dietaryRequirements', label: 'Dietary requirements', type: 'text' },
            { key: 'accessibilityRequirements', label: 'Accessibility requirements', type: 'text', span: 2 },
          ]}
          initial={editing} onSubmit={save} onClose={() => setEditing(null)}
          submitLabel={editing.id ? 'Save attendee' : 'Register'} width={680} />
      )}

      {ticketFor && (
        <Modal title={`Issue ticket — ${ticketFor.fullName}`} onClose={() => setTicketFor(null)} width={420}
          footer={<><button className="btn-cancel" onClick={() => setTicketFor(null)}>Cancel</button><button className="btn-submit" onClick={issueTicket}>Issue ticket</button></>}>
          <div style={{ display: 'grid', gap: 10 }}>
            <div><label className="form-label">Ticket category</label>
              <select className="form-select" value={ticketForm.category} onChange={e => setTicketForm(f => ({ ...f, category: e.target.value }))}>
                {ATTENDEE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label className="form-label">Ticket type</label>
              <select className="form-select" value={ticketForm.type} onChange={e => setTicketForm(f => ({ ...f, type: e.target.value }))}>
                {['Complimentary', 'Paid'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label className="form-label">Price (AED)</label>
              <input className="form-input" type="number" value={ticketForm.price} onChange={e => setTicketForm(f => ({ ...f, price: e.target.value }))} />
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>A unique QR code and badge ID are generated automatically.</div>
          </div>
        </Modal>
      )}
    </div>
  );
}
