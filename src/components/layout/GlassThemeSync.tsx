'use client';

import { useEffect } from 'react';
import { useERP } from '@/context/ERPContext';

/** Keeps Glassy UI's `data-lg-theme` on <html> in step with the ERP dark mode toggle. */
export function GlassThemeSync(): null {
  const { darkMode } = useERP();
  useEffect(() => {
    document.documentElement.dataset.lgTheme = darkMode ? 'dark' : 'light';
  }, [darkMode]);
  return null;
}
