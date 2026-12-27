import { NextResponse, type NextRequest } from 'next/server';
import { isSystemAdministrator } from '@/lib/access-policy';
import { authenticateCsrf } from '@/lib/auth';
import { giveItem, itemGrants } from '@/lib/approval-engine';
import { inboxFor } from '@/lib/approval-inbox';
import { getDb } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { forgetWaiting, ledgerNow } from '@/lib/org-ledger';
import { isPerson, same } from '@/lib/org-records';
import { text } from '@/lib/org-rules';

const deny = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Gives one approval to somebody else: POST { key, to, reason }. By the person it waits for, or by whoever it moved up to. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const key = text(body?.key);
  const reason = text(body?.reason).slice(0, 500);
  if (!key || !reason) return deny(key ? 'Enter the reason.' : 'Select an item.');
  const accounts = await accountList();
  const to = accounts.find(user => same(user.username, body?.to));
  if (!to || isSystemAdministrator(to)) return deny('Choose a colleague.');
  if (same(to.username, auth.username)) return deny('Choose somebody else.');
  const own = (await inboxFor({ username: auth.username, name: auth.user.name || '', role: String(auth.user.role || ''), dept: String(auth.user.dept || '') })).find(item => item.key === key && !item.preparedByMe);
  // An item somebody lent you goes back to its owner; it is not passed on again.
  if (own?.holder) return deny('You decide this for somebody else. Only that person can give it to another.', 403);
  const raised = own ? null : (await ledgerNow(await getDb(), accounts)).live.find(item => item.key === key && item.raised && same(item.raised.to, auth.username));
  const item = own || raised;
  if (!item) return deny('This item does not wait for you.', 403);
  if (!item.decide) return deny('This decision needs its own page, so it cannot be given to somebody else here.', 409);
  if (isPerson(to, item.submittedBy)) return deny('The person who asked cannot decide it.', 403);
  const from = own ? auth.username : raised!.holders[0];
  if (same(to.username, from)) return deny('It waits for this person already.', 409);
  if ((await itemGrants()).some(grant => grant.key === key && same(grant.from, from) && same(grant.to, to.username))) return NextResponse.json({ ok: true });
  await giveItem({ key, from, to: to.username, reason, title: item.title }, auth.username);
  forgetWaiting();
  return NextResponse.json({ ok: true });
}
