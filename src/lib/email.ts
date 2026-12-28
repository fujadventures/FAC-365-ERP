import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

function decodePassword(encoded: string): string {
  try { return decodeURIComponent(encoded); } catch { return encoded; }
}

export interface EmailAttachment {
  filename: string;
  /** base64 data URL or raw base64 content. */
  content: string;
  contentType?: string;
  /** Set for raw base64. */
  encoding?: 'base64';
  /** Shown inside the email as <img src="cid:…">. */
  cid?: string;
}

export interface EmailPayload {
  to: string[];
  subject: string;
  html: string;
  cc?: string[];
  bcc?: string[];
  attachments?: EmailAttachment[];
}

const config = {
  host: process.env.SMTP_HOST || 'smtp.office365.com',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER || '',
    pass: decodePassword(process.env.SMTP_PASSWORD || ''),
  },
  from: process.env.SMTP_FROM || 'noreply@fujairahadventures.ae',
  fromName: process.env.SMTP_FROM_NAME || 'Fujairah ERP System',
};

let _transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!_transporter) {
    _transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth.user ? config.auth : undefined,
      tls: { rejectUnauthorized: process.env.NODE_ENV === 'development' ? false : true },
    });
  }
  return _transporter;
}

export function isEmailConfigured(): boolean {
  return !!config.auth.user && !!config.auth.pass;
}

export async function sendEmail(payload: EmailPayload): Promise<{ success: boolean; error?: string }> {
  if (!isEmailConfigured()) {
    return { success: false, error: 'SMTP not configured' };
  }
  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from: `"${config.fromName}" <${config.from}>`,
      to: payload.to.join(', '),
      cc: payload.cc?.join(', '),
      bcc: payload.bcc?.join(', '),
      subject: payload.subject,
      html: payload.html,
      ...(payload.attachments?.length ? { attachments: payload.attachments } : {}),
    });
    return { success: true };
  } catch (err: any) {
    console.error('Email send failed:', err);
    return { success: false, error: err?.message || 'Unknown error' };
  }
}
