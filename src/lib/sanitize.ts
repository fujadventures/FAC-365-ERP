import DOMPurify from 'dompurify';

/**
 * Sanitise stored rich text before it is rendered with innerHTML.
 *
 * Rich text (budget justifications, letter bodies) is authored in a
 * contentEditable field and comes back from the database/localStorage. A
 * crafted value used to execute script in every viewer's browser and could
 * read the 12-hour API token from localStorage. DOMPurify strips scripts,
 * event handlers, iframes and other active content.
 */
export function sanitizeHtml(dirty: unknown): string {
  const input = String(dirty ?? '');
  if (!input) return '';
  if (typeof window === 'undefined') {
    // Server render: no DOM available. Render plain text; the client replaces
    // it with sanitised rich text after hydration.
    return input.replace(/<[^>]*>/g, '');
  }
  return DOMPurify.sanitize(input, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
  });
}
