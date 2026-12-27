import {requestIdentityDenial} from '@/lib/request-access';
import {canSeeRequest,requestDecisionCheck,requestVisibility} from '@/lib/request-delegation';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getAllRequests, saveRequest, getRequestById } from '../store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const data = await getAllRequests();
  const actor={...auth.user,username:auth.username};
  const canSee=await requestVisibility(actor);
  return NextResponse.json(data.filter(row=>canSee(row)));
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    const id = body.id as string;
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Missing id' }, { status: 400 });
    }
    const existing=await getRequestById(id);const actor={...auth.user,username:auth.username};
    if(existing&&!(await canSeeRequest(actor,existing)))return NextResponse.json({error:'Request access denied.'},{status:403});
    if(existing?.serviceId||body.serviceId)return NextResponse.json({error:'This request is handled on the Requests page.'},{status:409});
    const denial=requestIdentityDenial(actor,body,existing);if(denial)return NextResponse.json({error:denial},{status:403});
    // Updating an existing request through this endpoint must pass the same
    // decision rules as PUT /api/sync/requests/[id] (it used to skip them).
    if(existing){const decision=await requestDecisionCheck(actor,body,existing);if(decision.denial)return NextResponse.json({error:decision.denial},{status:403});
      if(decision.onBehalfOf)body.lastDecisionOnBehalfOf={by:auth.username,for:decision.onBehalfOf,at:new Date().toISOString()};}
    await saveRequest(id, body);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
