'use client';

import ModuleHeader from '@/components/ui/ModuleHeader';
import FinanceRequestPortal from '@/components/modules/FinanceRequestPortal';

export default function FinanceRequests() {
  return (
    <div className="module-content">
      <ModuleHeader moduleId="finance-requests" />
      <div id="module-body">
        <FinanceRequestPortal />
      </div>
    </div>
  );
}
