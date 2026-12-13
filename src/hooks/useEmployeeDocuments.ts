'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { EmployeeDocument } from '@/types';

/**
 * Reads the employee document register from the guarded API.
 *
 * The generic `/api/data` endpoint is intentionally not used here: documents
 * are permission-filtered and audit-logged by `/api/hr/documents`.
 */
export function useEmployeeDocuments(reloadKey?: unknown) {
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/hr/documents');
      const data = await res.json().catch(() => null);
      if (!mounted.current) return;
      if (!res.ok) {
        setError((data && (data.error || data.message)) || `Could not load employee documents (HTTP ${res.status}).`);
        setDocuments([]);
      } else {
        setError('');
        setDocuments(Array.isArray(data) ? (data as EmployeeDocument[]) : []);
      }
    } catch {
      if (mounted.current){setDocuments([]);setError('Could not reach the document service.');}
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {setDocuments([]);void reload(); }, [reload, reloadKey]);

  return { documents, setDocuments, loading, error, reload };
}
