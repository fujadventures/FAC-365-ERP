'use client';

import OrganizationDashboard from './OrganizationDashboard';

/* The Manager Dashboard is the organization command center. The legacy
 * bespoke card set was retired in favour of the shared OrganizationDashboard
 * so every module dashboard speaks one surface language. This file stays as
 * the stable entry point used by ClientApp and the module registry. */
export default function ManagerDashboard() {
  return <OrganizationDashboard />;
}
