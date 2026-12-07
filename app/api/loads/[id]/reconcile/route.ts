import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import {
  validatePathId,
  unauthorizedResponse,
  invalidIdResponse,
} from '@/lib/security';
import { actorFromAuth } from '@/lib/services/activity';
import { reconcileAndCloseLoadPlan } from '@/lib/services/delivery-execution';
import { revalidateLoadPlanViews, revalidateDeliveryViews } from '@/lib/cache';

// POST /api/loads/[id]/reconcile
// Verify all stops on a DISPATCHED load have recorded execution outcomes and
// atomically close the load plan as COMPLETED without silently overwriting failures.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();

    const id = validatePathId((await params).id);
    if (!id) return invalidIdResponse();

    let notes: unknown = undefined;
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const rawText = await request.text();
      if (rawText.trim().length > 0) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
        }
        notes = parsed.notes;
      }
    }

    const result = await reconcileAndCloseLoadPlan(
      prisma,
      auth.companyId,
      id,
      { notes },
      actorFromAuth(auth)
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.details ?? {}) },
        { status: result.status }
      );
    }

    revalidateLoadPlanViews(id);
    revalidateDeliveryViews();

    return NextResponse.json(result.data);
  } catch (error) {
    console.error('[load_reconcile_POST]', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
