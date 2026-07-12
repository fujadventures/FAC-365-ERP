import bcrypt from 'bcryptjs';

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
    }
    return bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function sanitizeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function sanitizeRichHtml(html: string): string {
  return html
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
