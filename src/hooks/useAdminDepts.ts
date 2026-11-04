'use client';

import { useERP } from '@/context/ERPContext';

export interface AdminDeptView {
  id: string;
  name: string;
  nameAr: string;
  icon: string;
  color: string;
}

/**
 * Departments as configured in the Super Admin panel (admin_departments).
 * Returns [] until the admin config has loaded, so callers should fall back
 * to their static list while this is empty.
 */
export function useAdminDepts(): AdminDeptView[] {
  const { departments } = useERP();
  return (departments || [])
    .filter(d => d.enabled !== false)
    .map(d => ({
      id: d.id,
      name: d.name,
      nameAr: d.nameAr || '',
      icon: d.icon || d.name.charAt(0),
      color: d.color || '#005172',
    }));
}

/** Department display names from the admin panel, falling back to the static list. */
export function useAdminDeptNames(fallback: string[]): string[] {
  const depts = useAdminDepts();
  return depts.length > 0 ? depts.map(d => d.name) : fallback;
}