'use client';

import ModuleHeader from '@/components/ui/ModuleHeader';

export default function Documents() {
  return (
    <div>
      <ModuleHeader moduleId="document-management" />

      {/* Placeholder */}
      <div className="card" style={{ marginTop: 32 }}>
        <div className="placeholder">
          <div className="ph-icon"></div>
          <div className="ph-title">Document Management System</div>
          <div className="ph-desc">
            Integrated document management coming in the next release. Upload, organize, and share documents across all departments.
          </div>
        </div>
      </div>
    </div>
  );
}
