import bcrypt from 'bcryptjs';
import DOMPurify from 'dompurify';

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    // Check if it's a legacy SHA-256 hash (64 hex chars)
    if (/^[0-9a-f]{64}$/i.test(hash)) {
      const { createHash } = await import('crypto');
      const inputHash = createHash('sha256').update(password).digest('hex');
      if (inputHash !== hash) return false;
      return true;
    }
    return bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function sanitizeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Rich-text sanitiser used at every innerHTML sink (letters, budgets, print).
 *
 * The previous implementation was a set of regexes, which is easy to bypass
 * with malformed markup. In the browser we now use DOMPurify; the server/SSR
 * path falls back to the legacy regex pass because there is no DOM to parse.
 */
export function sanitizeRichHtml(html: string): string {
  const input = String(html ?? '');
  if (!input) return '';
  if (typeof window === 'undefined' || typeof DOMPurify.sanitize !== 'function') {
    return input
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[^>]*>[\s\S]*?<\/iframe>/gi, '')
      .replace(/<object[^>]*>[\s\S]*?<\/object>/gi, '')
      .replace(/<embed[^>]*>[\s\S]*?<\/embed>/gi, '')
      .replace(/on\w+=["'][^"']*["']/gi, '')
      .replace(/on\w+=\S+/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<link[^>]*>/gi, '')
      .replace(/<meta[^>]*>/gi, '')
      .replace(/<base[^>]*>/gi, '');
  }
  return DOMPurify.sanitize(input, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
  });
}
