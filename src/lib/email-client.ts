const API = '/api/email/send';

export async function triggerEmail(payload: { to: string[]; subject: string; html: string; cc?: string[] }) {
  try {
    await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn('Email trigger failed:', err);
  }
}
