import {requestIdentityDenial} from '@/lib/request-access';
import {canSeeRequest,requestDecisionCheck} from '@/lib/request-delegation';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { saveRequest, getRequestById } from '../../store';
import type { RequestComment } from '@/types';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json({ ok: false, error: 'Invalid id' }, { status: 400 });
    }
    const body = await req.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }

    const current=await getRequestById(id);const actor={...auth.user,username:auth.username};
    if(!current||!(await canSeeRequest(actor,current)))return NextResponse.json({error:'Request access denied.'},{status:403});
    if(current.serviceId||body.serviceId)return NextResponse.json({error:'This request is handled on the Requests page.'},{status:409});
    const denial=requestIdentityDenial(actor,body,current);if(denial)return NextResponse.json({error:denial},{status:403});
    const decision=await requestDecisionCheck(actor,body,current);if(decision.denial)return NextResponse.json({error:decision.denial},{status:403});
    // A decision taken while covering for an absent approver records on whose behalf.
    if(decision.onBehalfOf)(body as Record<string,unknown>).lastDecisionOnBehalfOf={by:auth.username,for:decision.onBehalfOf,at:new Date().toISOString()};

    // A reply posted from any service desk must be appended to the existing
    // thread, not stored as a bare `comment` field on the request record.
    const { comment, ...updates } = body as Record<string, unknown> & { comment?: Partial<RequestComment> };
    if (comment && typeof comment === 'object') {
      const existing = await getRequestById(id);
      const comments = Array.isArray(existing?.comments) ? (existing.comments as RequestComment[]) : [];
      const entry: RequestComment = {
        id: `C${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
        requestId: id,
        user: auth.username,
        userName: auth.user.name,
        message: String(comment.message ?? '').trim(),
        date: String(comment.date ?? new Date().toISOString()),
      };
      if (!entry.message) {
        return NextResponse.json({ ok: false, error: 'Comment message is required' }, { status: 400 });
      }
      await saveRequest(id, { ...updates, comments: [...comments, entry] });
      return NextResponse.json({ ok: true, comment: entry });
    }

    await saveRequest(id, updates);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
