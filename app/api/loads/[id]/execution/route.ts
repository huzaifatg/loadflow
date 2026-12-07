import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import {
  validatePathId,
  unauthorizedResponse,
  invalidIdResponse,
} from '@/lib/security';
import { actorFromAuth } from '@/lib/services/activity';
import {
  recordDeliveryExecutionOutcome,
  recordBulkDeliveredOutcomes,
} from '@/lib/services/delivery-execution';
import { revalidateLoadPlanViews, revalidateDeliveryViews } from '@/lib/cache';

// POST /api/loads/[id]/execution
// Record or correct a delivery execution outcome on a DISPATCHED load plan,
// or bulk-confirm selected awaiting stops as DELIVERED.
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
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const actor = actorFromAuth(auth);

    if (body.mode === 'bulk_delivered') {
      const result = await recordBulkDeliveredOutcomes(
        prisma,
        auth.companyId,
        id,
        {
          deliveryIds: body.deliveryIds,
          notes: body.notes,
          occurredAt: body.occurredAt,
        },
        actor
      );
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, ...(result.details ?? {}) },
          { status: result.status }
        );
      }

      revalidateLoadPlanViews(id);
      for (const deliveryId of result.data.updatedIds) {
        revalidateDeliveryViews(deliveryId);
      }

      return NextResponse.json(result.data);
    }

    if (typeof body.deliveryId !== 'string') {
      return NextResponse.json(
        { error: 'A deliveryId string is required.' },
        { status: 400 }
      );
    }

    const result = await recordDeliveryExecutionOutcome(
      prisma,
      auth.companyId,
      id,
      body.deliveryId,
      {
        outcome: body.outcome,
        reasonCode: body.reasonCode,
        reasonDetail: body.reasonDetail,
        notes: body.notes,
        occurredAt: body.occurredAt,
      },
      actor
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.details ?? {}) },
        { status: result.status }
      );
    }

    revalidateLoadPlanViews(id);
    revalidateDeliveryViews(body.deliveryId);

    return NextResponse.json(result.data);
  } catch (error) {
    console.error('[load_execution_POST]', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
