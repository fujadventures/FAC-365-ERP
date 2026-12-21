'use client';

import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';

const AVATAR_OPTIONS = [
  { initials: '', color: '#005172' },
  { initials: '', color: '#A85622' },
  { initials: '', color: '#282313' },
  { initials: '', color: '#1F6E43' },
  { initials: '', color: '#7A3B13' },
  { initials: '', color: '#126B93' },
  { initials: '', color: '#C46A34' },
  { initials: '', color: '#7A3B13' },
  { initials: '', color: '#A32A22' },
  { initials: '', color: '#0A3E56' },
  { initials: '', color: '#7A3B13' },
  { initials: '', color: '#005172' },
];

export function ProfileModal() {
  const { profileModalOpen, closeProfileModal, currentUser, updateCurrentUser } = useERP();
  const [editMode, setEditMode] = useState(false);
  const [name, setName] = useState(currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState('');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [avatarColor, setAvatarColor] = useState('#005172');
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!profileModalOpen || !currentUser) return null;

  const handleSave = () => {
    updateCurrentUser({ name, email, avatar });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    setEditMode(false);
  };

  return (
    <div className="modal-overlay" onClick={closeProfileModal}>
      <div className="emp-modal-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="emp-modal-head" style={{ padding: '20px 24px' }}>
          <div style={{ position: 'relative' }}>
            <div
              className="emp-modal-avatar"
              style={{
                width: 64, height: 64, fontSize: 28,
                background: `linear-gradient(135deg, ${avatarColor}, ${avatarColor}88)`,
                cursor: editMode ? 'pointer' : 'default',
              }}
              onClick={() => editMode && setShowAvatarPicker(!showAvatarPicker)}
            >
              {avatar}
            </div>
            {editMode && (
              <button
                style={{
                  position: 'absolute', bottom: -2, right: -2,
                  background: '#fff', border: '2px solid var(--border)',
                  borderRadius: '50%', width: 24, height: 24, fontSize: 12,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
                onClick={() => setShowAvatarPicker(!showAvatarPicker)}
                title="Change picture"
              >
                
              </button>
            )}
            {showAvatarPicker && (
              <div style={{
                position: 'absolute', top: '100%', left: 0, marginTop: 8,
                background: 'var(--card)', border: '1px solid var(--card-border)',
                borderRadius: 14, boxShadow: '0 8px 32px rgba(0,0,0,.2)',
                padding: 12, zIndex: 10, width: 220, display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)', gap: 6,
              }}>
                {AVATAR_OPTIONS.map(opt => (
                  <button key={opt.initials}
                    style={{
                      width: 44, height: 44, borderRadius: '50%', border: avatar === opt.initials ? '3px solid var(--burnt)' : '2px solid transparent',
                      cursor: 'pointer', fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: `${opt.color}22`,
                    }}
                    onClick={() => { setAvatar(opt.initials); setAvatarColor(opt.color); setShowAvatarPicker(false); }}
                  >
                    {opt.initials}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="emp-modal-info" style={{ flex: 1 }}>
            {editMode ? (
              <input className="form-input" value={name} onChange={e => setName(e.target.value)}
                style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }} placeholder="Full name" />
            ) : (
              <div className="emp-modal-name" style={{ fontSize: 20 }}>{currentUser.name}</div>
            )}
            <div className="emp-modal-role">{currentUser.role} — {currentUser.dept}</div>
            {editMode ? (
              <input className="form-input" value={email} onChange={e => setEmail(e.target.value)}
                style={{ fontSize: 12, marginTop: 4 }} placeholder="Email" />
            ) : (
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{currentUser.email}</div>
            )}
          </div>
          <button className="emp-modal-close" onClick={closeProfileModal}>✕</button>
        </div>

        {/* Body */}
        <div className="emp-modal-body">
          <div className="emp-modal-section">
            <div className="emp-modal-section-title">Account Information</div>
            <div className="emp-modal-details">
              <div className="emp-detail-item">
                <span className="emp-detail-label">Username</span>
                <span className="emp-detail-value">{currentUser.username}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Role</span>
                <span className="emp-detail-value">{currentUser.role}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Department</span>
                <span className="emp-detail-value">{currentUser.dept}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Email</span>
                <span className="emp-detail-value">{currentUser.email}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Phone</span>
                <span className="emp-detail-value">{phone || 'Not set'}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Status</span>
                <span className="emp-detail-value" style={{ color: '#1F6E43' }}>{currentUser.status}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">Last Login</span>
                <span className="emp-detail-value" style={{ fontSize: 12 }}>{currentUser.lastLogin || 'First login'}</span>
              </div>
              <div className="emp-detail-item">
                <span className="emp-detail-label">User ID</span>
                <span className="emp-detail-value td-mono" style={{ fontSize: 12 }}>{currentUser.id}</span>
              </div>
            </div>
          </div>

          {editMode && (
            <div className="emp-modal-section">
              <div className="emp-modal-section-title">Edit Profile</div>
              <div className="form-row" style={{ marginBottom: 10 }}>
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input className="form-input" value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input className="form-input" value={email} onChange={e => setEmail(e.target.value)} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input className="form-input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+971 XX XXX XXXX" />
                </div>
                <div className="form-group">
                  <label className="form-label">Profile Picture</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {AVATAR_OPTIONS.slice(0, 6).map(opt => (
                      <button key={opt.initials} onClick={() => { setAvatar(opt.initials); setAvatarColor(opt.color); }}
                        style={{
                          width: 36, height: 36, borderRadius: '50%', border: avatar === opt.initials ? '3px solid var(--burnt)' : '2px solid var(--border)',
                          cursor: 'pointer', fontSize: 16, background: `${opt.color}22`,
                        }}>{opt.initials}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* AI Assistant Info */}
          <div className="emp-modal-section">
            <div className="emp-modal-section-title">AI Assistant Access</div>
            <div style={{ padding: '10px 14px', background: 'linear-gradient(135deg, #2A2514, #A85622)', borderRadius: 10, color: '#fff', fontSize: 12, lineHeight: 1.6 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}> Your AI Assistant</div>
              <div>Ask me about budgets, KPIs, employee data, permits, projects, or generate department reports. My data is limited to {currentUser.dept} department.</div>
              <div style={{ marginTop: 6, opacity: 0.8, fontSize: 12 }}>Click the  AI Assistant button in the header to start.</div>
            </div>
          </div>

          {/* Security - MFA */}
          <div className="emp-modal-section">
            <div className="emp-modal-section-title">Security — Two-Factor Authentication</div>
            <MfaSection user={currentUser} onUpdate={updateCurrentUser} />
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          {editMode ? (
            <>
              <button className="btn-cancel" onClick={() => { setEditMode(false); setName(currentUser.name); setEmail(currentUser.email); setAvatar(currentUser.avatar); }}>Cancel</button>
              <button className="btn-submit" onClick={handleSave}>
                {saved ? ' Saved!' : 'Save Changes'}
              </button>
            </>
          ) : (
            <button className="btn-primary" onClick={() => setEditMode(true)}> Edit Profile</button>
          )}
        </div>
      </div>
    </div>
  );
}

function MfaSection({ user, onUpdate }: { user: { mfaEnabled?: boolean; mfaSecret?: string; username: string; name: string }; onUpdate: (u: Partial<{ mfaEnabled: boolean; mfaSecret: string }>) => void }) {
  const [step, setStep] = useState<'idle' | 'setup' | 'verify' | 'disable'>('idle');
  const [secret, setSecret] = useState('');
  const [uri, setUri] = useState('');
  const [otp, setOtp] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const apiHeaders = () => {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('erp_api_token') : '';
    const csrf = typeof localStorage !== 'undefined' ? localStorage.getItem('erp_api_csrf') : '';
    return {
      Authorization: token ? `Bearer ${token}` : '',
      'X-CSRF-Token': csrf || '',
    };
  };

  const handleSetup = async () => {
    setLoading(true); setErr(''); setMsg('');
    try {
      const res = await fetch('/api/auth/mfa/setup', {
        method: 'POST',
        headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setErr(data.error || 'Setup failed'); setLoading(false); return; }
      setSecret(data.secret);
      setUri(data.uri);
      setStep('setup');
    } catch { setErr('Network error. Try again.'); }
    setLoading(false);
  };

  const handleVerify = async () => {
    if (!otp || otp.length !== 6) { setErr('Enter a 6-digit code'); return; }
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/auth/mfa/enable', {
        method: 'POST',
        headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otp }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setErr(data.error || 'Invalid code'); setLoading(false); return; }
      onUpdate({ mfaSecret: secret, mfaEnabled: true });
      setMsg('Two-factor authentication enabled successfully!');
      setErr(''); setStep('idle'); setOtp('');
    } catch { setErr('Network error. Try again.'); }
    setLoading(false);
  };

  const handleDisable = async () => {
    if (!otp || otp.length !== 6) { setErr('Enter the 6-digit code from your authenticator app'); return; }
    setLoading(true); setErr(''); setMsg('');
    try {
      const res = await fetch('/api/auth/mfa/disable', {
        method: 'POST',
        headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otp }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setErr(data.error || 'Disable failed'); setLoading(false); return; }
      onUpdate({ mfaSecret: '', mfaEnabled: false });
      setMsg('Two-factor authentication disabled.');
      setStep('idle'); setOtp('');
    } catch { setErr('Network error. Try again.'); }
    setLoading(false);
  };

  return (
    <div style={{ padding: '8px 0' }}>
      {user.mfaEnabled ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#1F6E43' }}> Enabled</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Microsoft Authenticator configured</div>
          </div>
          {step === 'disable' ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="text" inputMode="numeric" aria-label="Authenticator code" placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} style={{ width: 110, fontSize: 16, letterSpacing: 4, textAlign: 'center', padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 6, fontFamily: 'monospace' }} />
              <button className="btn-cancel" onClick={handleDisable} style={{ fontSize: 12, opacity: loading ? 0.6 : 1 }} disabled={loading || otp.length !== 6}>Confirm disable</button>
              <button className="btn-cancel" onClick={() => { setStep('idle'); setOtp(''); setErr(''); }} style={{ fontSize: 12 }}>Cancel</button>
            </div>
          ) : (
            <button className="btn-cancel" onClick={() => { setStep('disable'); setOtp(''); setErr(''); setMsg(''); }} style={{ fontSize: 12, opacity: loading ? 0.6 : 1 }} disabled={loading}>Disable</button>
          )}
        </div>
      ) : step === 'idle' ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Add an extra layer of security to your account</div>
          <button className="btn-primary" onClick={handleSetup} style={{ fontSize: 12, padding: '6px 14px', opacity: loading ? 0.6 : 1 }} disabled={loading}>Enable 2FA</button>
        </div>
      ) : step === 'setup' ? (
        <div>
          <p style={{ fontSize: 12, marginBottom: 10, color: 'var(--text)' }}>Open Microsoft Authenticator, tap + → Work or school account → Scan QR code, then scan the code below. Enter the 6-digit code it shows to verify.</p>
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 10, fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all', color: '#333', maxWidth: 300 }}>{uri}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <input type="text" placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} style={{ width: 120, fontSize: 20, letterSpacing: 6, textAlign: 'center', padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 6, fontFamily: 'monospace' }} />
            <button className="btn-submit" onClick={handleVerify} style={{ fontSize: 12, padding: '8px 16px', opacity: loading ? 0.6 : 1 }} disabled={loading || otp.length !== 6}>Verify & Enable</button>
            <button className="btn-cancel" onClick={() => setStep('idle')} style={{ fontSize: 12 }}>Cancel</button>
          </div>
          {err && <div style={{ fontSize: 12, color: 'var(--fac-danger)' }}>{err}</div>}
          {msg && <div style={{ fontSize: 12, color: '#1F6E43' }}>{msg}</div>}
        </div>
      ) : null}
      {step !== 'setup' && err && <div role="alert" style={{ fontSize: 12, color: 'var(--fac-danger)', marginTop: 6 }}>{err}</div>}
      {step !== 'setup' && msg && <div style={{ fontSize: 12, color: '#1F6E43', marginTop: 6 }}>{msg}</div>}
    </div>
  );
}
