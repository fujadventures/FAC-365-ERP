import { sanitizeRichHtml } from '@/lib/crypto';

/**
 * Sanitise stored rich text before it is rendered with innerHTML.
 * Canonical implementation lives in `@/lib/crypto` (DOMPurify client-side,
 * fail-closed plain text on server/SSR).
 */
export function sanitizeHtml(dirty: unknown): string {
  return sanitizeRichHtml(String(dirty ?? ''));
}

export { sanitizeRichHtml };
