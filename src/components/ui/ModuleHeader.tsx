'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { findNavItem } from '@/data/constants';
import type { ModuleId } from '@/types';

interface ModuleHeaderProps {
  moduleId: ModuleId;
  title?: string;
  children?: React.ReactNode;
}

export default function ModuleHeader({ moduleId, title, children }: ModuleHeaderProps) {
  const { currentUser } = useERP();
  const nav = findNavItem(moduleId);
  const color = nav?.color || '#005172';
  const label = title || nav?.label || moduleId;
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
        }} dangerouslySetInnerHTML={{ __html: nav?.icon || '' }} />
        <div>
          <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: "'FuturaCyrillic', sans-serif" }}>
            {label}
          </div>
          {currentUser && (
            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}>
              {dateTime} · {currentUser.name} · {currentUser.role}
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
