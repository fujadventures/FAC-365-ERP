'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { findNavItem } from '@/data/constants';
import type { ModuleId } from '@/types';

interface ModuleHeaderProps {
  moduleId: ModuleId;
  title?: string;
  /** Replaces the date · user · role line. */
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}

export default function ModuleHeader({ moduleId, title, subtitle, children }: ModuleHeaderProps) {
  const { currentUser, adminModules } = useERP();
  const configured = adminModules?.find(m => m.id === moduleId);
  const nav = findNavItem(moduleId);
  const color = configured?.color || nav?.color || '#005172';
  const label = title || configured?.label || nav?.label || moduleId;
  const icon = configured?.icon || nav?.icon || '';
  const dateTime = useMemo(() =>
    new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  []);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12, borderBottom: '2px solid var(--border)', paddingBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12,
          background: `linear-gradient(135deg,${color},${color}dd)`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22, color: '#fff',
          boxShadow: `0 4px 14px ${color}40`,
        }} dangerouslySetInnerHTML={{ __html: icon }} />
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', margin: 0 }}>
            {label}
          </h1>
          {subtitle ? (
            <div style={{ fontSize: 11.5, color: 'var(--text-sub)', marginTop: 2 }}>{subtitle}</div>
          ) : currentUser && (
            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}>
              {dateTime} · {currentUser.name}{currentUser.role && currentUser.role !== currentUser.name ? ` · ${currentUser.role}` : ''}
            </div>
          )}
        </div>
      </div>
      {children && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {children}
        </div>
      )}
    </div>
  );
}
