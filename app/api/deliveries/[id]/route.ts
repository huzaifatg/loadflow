import { type NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { validatePathId, unauthorizedResponse, invalidIdResponse } from '@/lib/security'
import { demoRestrictionResponse } from '@/lib/security/demo'
import type { UpdateDeliveryInput } from '@/types'
import { computeItemWeight, recomputeDeliveryWeight } from '@/lib/delivery-items'
import { recordActivity, actorFromAuth, type ActivityInput } from '@/lib/services/activity'
import { recordLifecycleTrackingEvent } from '@/lib/services/tracking'
import { revalidateDeliveryViews } from '@/lib/cache'
import { format } from 'date-fns'

// ─── Valid delivery status values ────────────────────────────────────────────
const VALID_DELIVERY_STATUSES = [
  'PENDING',
  'ASSIGNED',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED',
  'RETURNED',
  'CANCELLED',
] as const
type ValidDeliveryStatus = typeof VALID_DELIVERY_STATUSES[number]

// ─── Allowed direct status transitions for delivery (from DeliveriesTable) ──
// Execution outcomes and re-planning recovery run via /api/loads/[id]/execution
// and /api/deliveries/[id]/recover so attempt history and review rules hold.
const ALLOWED_DIRECT_TRANSITIONS: Record<string, string[]> = {
  'PENDING': ['CANCELLED'],
  'ASSIGNED': ['CANCELLED'],
  'IN_TRANSIT': [],   // Only via load execution recording
  'DELIVERED': [],    // Terminal state
  'FAILED': ['CANCELLED'],
  'RETURNED': ['CANCELLED'],
  'CANCELLED': [],    // Terminal state
}

// ─── GET /api/deliveries/[id] ────────────────────────────────────────────────
// Get single delivery with load plan items (include loadPlan with truck info)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = validatePathId((await params).id)
    if (!id) return invalidIdResponse()
    const auth = await getAuthContext()
    if (!auth) return unauthorizedResponse()

    const delivery = await prisma.delivery.findFirst({
      where: { id, companyId: auth.companyId },
      include: {
        items: {
          orderBy: { sortOrder: 'asc' },
        },
        loadPlanItems: {
          include: {
            loadPlan: {
              include: {
                truck: true,
                driver: true,
              },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
        executionAttempts: {
          include: {
            loadPlan: {
              select: {
                id: true,
                date: true,
                status: true,
                truck: { select: { id: true, name: true, plateNumber: true } },
                driver: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { attemptNumber: 'asc' },
        },
      },
    })

    if (!delivery) {
      return NextResponse.json(
        { data: null, error: { message: 'Delivery not found' } },
        { status: 404 }
      )
    }

    return NextResponse.json({ data: delivery, error: null })
  } catch (error) {
    console.error('GET /api/deliveries/[id] error:', error)
    return NextResponse.json(
      { data: null, error: { message: 'Failed to fetch delivery' } },
      { status: 500 }
    )
  }
}

// ─── PUT /api/deliveries/[id] ────────────────────────────────────────────────
// Update delivery. Prevent editing if status is IN_TRANSIT or DELIVERED (unless updating status or archiving).
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = validatePathId((await params).id)
    if (!id) return invalidIdResponse()
    const auth = await getAuthContext()
    if (!auth) return unauthorizedResponse()

    // Find existing delivery
    const existing = await prisma.delivery.findFirst({
      where: { id, companyId: auth.companyId },
      include: {
        _count: { select: { loadPlanItems: true, executionAttempts: true } },
        loadPlanItems: {
          where: { loadPlan: { status: { in: ['DRAFT', 'READY', 'DISPATCHED'] } } },
          select: { loadPlanId: true },
        },
      },
    })

    if (!existing) {
      return NextResponse.json(
        { data: null, error: { message: 'Delivery not found' } },
        { status: 404 }
      )
    }

    const body = (await request.json()) as UpdateDeliveryInput & { isArchived?: boolean }

    if (auth.isDemo && body.isArchived === true) {
      return demoRestrictionResponse('Archiving deliveries')
    }

    // ── Validate status enum if provided ──
    if (body.status !== undefined) {
      if (!VALID_DELIVERY_STATUSES.includes(body.status as ValidDeliveryStatus)) {
        return NextResponse.json(
          { data: null, error: { message: `Invalid status: ${body.status}. Must be one of: ${VALID_DELIVERY_STATUSES.join(', ')}` } },
          { status: 400 }
        )
      }

      // ── Validate direct status transitions ──
      if (body.status !== existing.status) {
        const allowed = ALLOWED_DIRECT_TRANSITIONS[existing.status] || []
        if (!allowed.includes(body.status)) {
          return NextResponse.json(
            { data: null, error: { message: `Cannot change status from ${existing.status} to ${body.status} directly. ${existing.status === 'ASSIGNED' && body.status === 'IN_TRANSIT' ? 'Use the Load Plan dispatch flow instead.' : (existing.status === 'FAILED' || existing.status === 'RETURNED') && body.status === 'PENDING' ? 'Use the delivery recovery workflow to reopen for re-planning.' : `Allowed transitions: ${allowed.join(', ') || 'none'}.`}` } },
            { status: 400 }
          )
        }
        if (
          (existing.status === 'FAILED' || existing.status === 'RETURNED') &&
          existing.loadPlanItems.length > 0
        ) {
          return NextResponse.json(
            { data: null, error: { message: 'Reconcile and close the active load plan before cancelling this delivery.' } },
            { status: 409 }
          )
        }
      }
    }

    // ── Block archive if delivery is assigned to an active load plan ──
    if (body.isArchived === true && existing.loadPlanItems.length > 0) {
      return NextResponse.json(
        { data: null, error: { message: 'Cannot archive a delivery that is assigned to an active load plan. Remove it from the load plan first.' } },
        { status: 400 }
      )
    }

    const isFinalized = existing.status === 'IN_TRANSIT' || existing.status === 'DELIVERED';
    const isUpdatingCoreFields = 
      body.customerName !== undefined || 
      body.pickupAddress !== undefined || 
      body.deliveryAddress !== undefined || 
      body.weight !== undefined ||
      body.items !== undefined;

    if (isFinalized && isUpdatingCoreFields) {
      return NextResponse.json(
        { data: null, error: { message: `Cannot edit core fields of a delivery that is ${existing.status.replace('_', ' ').toLowerCase()}` } },
        { status: 400 }
      )
    }

    // Build update data — only include fields that were provided
    const updateData: Record<string, unknown> = {}

    if (body.customerName !== undefined) {
      if (!body.customerName.trim()) {
        return NextResponse.json(
          { data: null, error: { message: 'Customer name cannot be empty' } },
          { status: 400 }
        )
      }
      updateData.customerName = body.customerName.trim()
    }
    if (body.pickupAddress !== undefined) {
      if (!body.pickupAddress.trim()) {
        return NextResponse.json(
          { data: null, error: { message: 'Pickup address cannot be empty' } },
          { status: 400 }
        )
      }
      updateData.pickupAddress = body.pickupAddress.trim()
    }
    if (body.deliveryAddress !== undefined) {
      if (!body.deliveryAddress.trim()) {
        return NextResponse.json(
          { data: null, error: { message: 'Delivery address cannot be empty' } },
          { status: 400 }
        )
      }
      updateData.deliveryAddress = body.deliveryAddress.trim()
    }
    if (body.weight !== undefined) {
      if (body.weight <= 0) {
        return NextResponse.json(
          { data: null, error: { message: 'Weight must be a positive number' } },
          { status: 400 }
        )
      }
      updateData.weight = body.weight
    }
    if (body.status !== undefined) {
      updateData.status = body.status
    }
    if (body.scheduledDate !== undefined) {
      updateData.scheduledDate = body.scheduledDate ? new Date(body.scheduledDate) : null
    }
    if (body.notes !== undefined) {
      updateData.notes = body.notes?.trim() || null
    }
    if (body.isArchived !== undefined) {
      updateData.isArchived = body.isArchived
      updateData.archivedAt = body.isArchived ? new Date() : null
    }

    const events: ActivityInput[] = []
    if (body.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
      events.push({
        entityType: 'DELIVERY',
        entityId: id,
        type: 'DELIVERY_CANCELLED',
        message: `Delivery for ${existing.customerName} was cancelled.`,
      })
    } else if (body.isArchived === true && !existing.isArchived) {
      events.push({
        entityType: 'DELIVERY',
        entityId: id,
        type: 'DELIVERY_ARCHIVED',
        message: `Delivery for ${existing.customerName} was archived.`,
      })
    } else if (body.isArchived === false && existing.isArchived) {
      events.push({
        entityType: 'DELIVERY',
        entityId: id,
        type: 'DELIVERY_RESTORED',
        message: `Delivery for ${existing.customerName} was restored from archive.`,
      })
    } else if (body.scheduledDate !== undefined) {
      const nextDate = updateData.scheduledDate as Date | null
      const prevTime = existing.scheduledDate ? existing.scheduledDate.getTime() : null
      const nextTime = nextDate ? nextDate.getTime() : null
      if (prevTime !== nextTime) {
        events.push({
          entityType: 'DELIVERY',
          entityId: id,
          type: 'DELIVERY_RESCHEDULED',
          message: nextDate
            ? `Scheduled date updated to ${format(nextDate, 'MMM d, yyyy')}.`
            : 'Scheduled date cleared (marked unscheduled).',
        })
      }
    }
    if (events.length === 0 && Object.keys(updateData).length > 0) {
      events.push({
        entityType: 'DELIVERY',
        entityId: id,
        type: 'DELIVERY_UPDATED',
        message: `Delivery details updated for ${ (updateData.customerName as string) || existing.customerName }.`,
      })
    }

    // ── Handle items upsert (TRANSACTIONAL) ──
    // FIX C-7: Wrapping delete + create in a transaction to prevent data loss
    if (body.items !== undefined) {
      const delivery = await prisma.$transaction(async (tx) => {
        // Delete existing items
        await tx.deliveryItem.deleteMany({ where: { deliveryId: id } })

        if (body.items!.length > 0) {
          const itemsToCreate = body.items!.map((item, i) => {
            const computedWeight = computeItemWeight({
              unitType: item.unitType || 'STANDARD_WEIGHT',
              quantity: item.quantity,
              unitWeight: item.unitWeight ?? null,
              totalWeight: item.totalWeight ?? null,
            })
            return {
              deliveryId: id,
              productName: item.productName.trim(),
              sku: item.sku?.trim() || null,
              quantity: item.quantity,
              quantityUnit: item.quantityUnit || 'cartons',
              unitType: (item.unitType || 'STANDARD_WEIGHT') as 'STANDARD_WEIGHT' | 'VARIABLE_WEIGHT' | 'PIECE_BASED',
              unitWeight: item.unitWeight ?? null,
              totalWeight: computedWeight,
              notes: item.notes?.trim() || null,
              sortOrder: item.sortOrder ?? i,
            }
          })

          await tx.deliveryItem.createMany({ data: itemsToCreate })

          // Recompute delivery weight from items
          updateData.weight = recomputeDeliveryWeight(itemsToCreate)
        }

        // Update the delivery itself
        // Defense-in-depth: include companyId in the update WHERE clause
        const updated = await tx.delivery.update({
          where: { id, companyId: auth.companyId },
          data: updateData,
          include: {
            items: { orderBy: { sortOrder: 'asc' } },
          },
        })
        await recordActivity(tx, auth.companyId, actorFromAuth(auth), events)
        return updated
      })

      revalidateDeliveryViews(id);

      return NextResponse.json({ data: delivery, error: null })
    }

    // No items change — simple update
    // Defense-in-depth: include companyId in the update WHERE clause
    const delivery = await prisma.$transaction(async (tx) => {
      const updated = await tx.delivery.update({
        where: { id, companyId: auth.companyId },
        data: updateData,
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
        },
      })
      await recordActivity(tx, auth.companyId, actorFromAuth(auth), events)
      if (body.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
        await recordLifecycleTrackingEvent(tx, {
          companyId: auth.companyId,
          deliveryId: id,
          eventType: 'DELIVERY_CANCELLED',
          title: 'Shipment Cancelled',
          description: 'This delivery order has been cancelled.',
          createdByUserId: auth.userId,
        })
      }
      return updated
    })

    revalidateDeliveryViews(id);

    return NextResponse.json({ data: delivery, error: null })
  } catch (error) {
    console.error('PUT /api/deliveries/[id] error:', error)
    return NextResponse.json(
      { data: null, error: { message: 'Failed to update delivery' } },
      { status: 500 }
    )
  }
}

// ─── DELETE /api/deliveries/[id] ─────────────────────────────────────────────
// Delete delivery. Prevent if allocated to a load plan.
// FIX C-5: Wrapped in transaction to prevent TOCTOU race.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = validatePathId((await params).id)
    if (!id) return invalidIdResponse()
    const auth = await getAuthContext()
    if (!auth) return unauthorizedResponse()
    if (auth.isDemo) return demoRestrictionResponse('Deleting deliveries')

    await prisma.$transaction(async (tx) => {
      // Check and delete atomically
      const existing = await tx.delivery.findFirst({
        where: { id, companyId: auth.companyId },
        include: {
          _count: { select: { loadPlanItems: true, executionAttempts: true } },
        },
      })

      if (!existing) {
        throw new Error('NOT_FOUND')
      }

      // Prevent deletion if allocated to a load plan or has execution attempt history
      if (existing._count.loadPlanItems > 0 || existing._count.executionAttempts > 0) {
        throw new Error('HAS_LOAD_PLANS')
      }

      // Defense-in-depth: include companyId in the delete WHERE clause
      await tx.delivery.delete({ where: { id, companyId: auth.companyId } })
    })

    revalidateDeliveryViews();

    return NextResponse.json({ data: { id }, error: null })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'NOT_FOUND') {
        return NextResponse.json(
          { data: null, error: { message: 'Delivery not found' } },
          { status: 404 }
        )
      }
      if (error.message === 'HAS_LOAD_PLANS') {
        return NextResponse.json(
          { data: null, error: { message: 'Cannot delete a delivery that is allocated to a load plan. Remove it from the load plan first.' } },
          { status: 400 }
        )
      }
    }
    console.error('DELETE /api/deliveries/[id] error:', error)
    return NextResponse.json(
      { data: null, error: { message: 'Failed to delete delivery' } },
      { status: 500 }
    )
  }
}
