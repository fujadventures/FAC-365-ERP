'use client';
import { useEffect } from 'react';
import { installTableColumnResize } from '@/lib/table-column-resize';

/** One installer covers existing and lazily mounted department registers. */
export default function ERPTableColumnResize() {
  useEffect(() => {
    const root = document.getElementById('content');
    if (root) return installTableColumnResize(root);
  }, []);
  return null;
}
