import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import {
  validatePathId,
  unauthorizedResponse,
  invalidIdResponse,
} from '@/lib/security';
import { actorFromAuth } from '@/lib/services/activity';
import { recoverDeliveryAfterFailure } from '@/lib/services/delivery-execution';
import { revalidateDeliveryViews } from '@/lib/cache';

// POST /api/deliveries/[id]/recover
// Reopen a FAILED/RETURNED delivery to PENDING for re-planning (preserving
// attempt history) or cancel it after unsuccessful execution.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();

    const id = validatePathId((await params).id);
    if (!id) return invalidIdResponse();

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid request body.' } },
        { status: 400 }
      );
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid request body.' } },
        { status: 400 }
      );
    }

    const result = await recoverDeliveryAfterFailure(
      prisma,
      auth.companyId,
      id,
      {
        action: body.action,
        acknowledgeReturnReview: body.acknowledgeReturnReview,
        scheduledDate: body.scheduledDate,
        notes: body.notes,
      },
      actorFromAuth(auth)
    );

    if (!result.ok) {
      return NextResponse.json(
        { data: null, error: { message: result.error } },
        { status: result.status }
      );
    }

    revalidateDeliveryViews(id);

    return NextResponse.json({ data: result.data, error: null });
  } catch (error) {
    console.error('[delivery_recover_POST]', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to recover delivery' } },
      { status: 500 }
    );
  }
}
