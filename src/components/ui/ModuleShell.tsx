'use client';

import React from 'react';
import ModuleHeader from './ModuleHeader';
import type { ModuleId } from '@/types';

export interface ModuleShellProps {
  moduleId: ModuleId;
  title?: string;
  subtitle?: string;
  /** Vertical ModuleNav. Omit for full-width modules. */
  nav?: React.ReactNode;
  /** Right-side header actions. */
  headerActions?: React.ReactNode;
  /** Render content at the full 1232px width (no nav column). */
  fullWidth?: boolean;
  children: React.ReactNode;
}

/**
 * Standard module frame: 22px header, optional 236px nav column and a
 * 976px content column with a 20px gutter (1232px total).
 */
export function ModuleShell({ moduleId, title, subtitle, nav, headerActions, fullWidth, children }: ModuleShellProps) {
  return (
    <div style={fullWidth ? { maxWidth: 1232, margin: '0 auto', width: '100%' } : undefined}>
      <ModuleHeader moduleId={moduleId} title={title} subtitle={subtitle}>
        {headerActions}
      </ModuleHeader>
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
        {nav}
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}

export default ModuleShell;
