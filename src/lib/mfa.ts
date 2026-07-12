import { generateSecret as otpGenSecret, generate, verify } from 'otplib';

export function generateSecret(): string {
  return otpGenSecret();
}

export async function verifyTOTP(secret: string, token: string): Promise<boolean> {
  try {
    const result = await verify({ secret, token });
    return result.valid === true;
  } catch {
    return false;
  }
}

export function getOtpAuthURI(secret: string, username: string, issuer: string = 'Fujairah ERP'): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateBackupCodes(count: number = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const hex = Array.from({ length: 4 }, () =>
      Math.floor(Math.random() * 65536).toString(16).padStart(4, '0')
    ).join('-').toUpperCase();
    codes.push(hex);
  }
  return codes;
}