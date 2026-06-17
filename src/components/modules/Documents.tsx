'use client';

export default function Documents() {
  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#2A2510,#4B471A)' }}>
        <div>
          <div className="dept-hero-title">Document Management</div>
          <div className="dept-hero-sub">Centralized Document Repository</div>
        </div>
      </div>

      {/* Placeholder */}
      <div className="card" style={{ marginTop: 32 }}>
        <div className="placeholder">
          <div className="ph-icon">📁</div>
          <div className="ph-title">Document Management System</div>
          <div className="ph-desc">
            Integrated document management coming in the next release. Upload, organize, and share documents across all departments.
          </div>
        </div>
      </div>
    </div>
  );
}
