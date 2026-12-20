import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * Server-side gateway for the FAC assistant.
 *
 * The assistant used to call the model provider straight from the browser, with
 * ERP data assembled in the page and no key, audit or limit. Requests now come
 * here: the caller must be signed in, each request is rate limited and written
 * to the audit log (question length only, never the content), and the provider
 * key lives only on the server (ANTHROPIC_API_KEY). Without a key the assistant
 * answers that it is not set up, instead of failing silently.
 */
const MODEL = process.env.FAC_AI_MODEL || 'claude-sonnet-4-6';

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const username = auth.username;

  if (!checkRateLimit('ai:' + username, 20)) {
    return NextResponse.json({ error: 'Too many questions in a short time. Try again in a minute.' }, { status: 429 });
  }

  let body: { system?: string; messages?: { role: string; content: string }[] };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  const messages = (body.messages || [])
    .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-12)
    .map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!messages.length) return NextResponse.json({ error: 'Ask a question first.' }, { status: 400 });

  try {
    const db = await getDb();
    db.run(`INSERT INTO audit_logs (id, action, user, date, details, module) VALUES (?,?,?,?,?,?)`, [
      `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      'Assistant question', username, new Date().toISOString(),
      `chars=${messages[messages.length - 1].content.length}`, 'Assistant',
    ]);
    saveDb();
  } catch { /* the audit write must not block the answer */ }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json({ configured: false, reply: 'The FAC assistant is not set up on this server yet. Ask IT to add the assistant key, then try again.' });
  }

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1000, system: String(body.system || '').slice(0, 8000), messages }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return NextResponse.json({ error: 'The assistant could not answer right now.' }, { status: 502 });
    const reply = (data?.content || []).map((c: { text?: string }) => c.text || '').join('') || 'The assistant returned no answer.';
    return NextResponse.json({ configured: true, reply });
  } catch {
    return NextResponse.json({ error: 'The assistant could not be reached. Check the server connection.' }, { status: 502 });
  }
}
