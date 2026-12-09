// ─── Load Optimizer Service ──────────────────────────────────────────────────
// First-Fit Decreasing (FFD) bin-packing algorithm for distributing deliveries
// across available trucks by weight. This is a read-only computation — it does
// not write to the database.
//
// FFD guarantees:
//   - Uses at most ⌈11/9 × OPT + 6/9⌉ bins (within ~22% of optimal)
//   - Deterministic: same inputs always produce same outputs
//   - O(n log n + n × m) where n = deliveries, m = trucks

import { toNumber, getItemSummary } from '@/lib/delivery-items'
import { startOfDay, endOfDay } from 'date-fns'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface OptimizeInput {
  deliveries: {
    id: string
    customerName: string
    deliveryAddress: string
    weight: unknown // Prisma Decimal — resolved via toNumber()
    scheduledDate: Date | null
    items?: { productName: string }[]
  }[]
  trucks: {
    id: string
    name: string
    plateNumber: string
    weightCapacity: number
  }[]
}

export interface OptimizedDelivery {
  id: string
  customerName: string
  deliveryAddress: string
  weight: number
  scheduledDate: string | null
  itemSummary: string
}

export interface OptimizedPlan {
  truckId: string
  truckName: string
  truckPlateNumber: string
  truckCapacity: number
  totalWeight: number
  utilizationPct: number
  deliveries: OptimizedDelivery[]
}

export interface UnassignedDelivery {
  id: string
  customerName: string
  deliveryAddress: string
  weight: number
  reason: string
}

export interface OptimizeStats {
  totalDeliveries: number
  assignedCount: number
  unassignedCount: number
  plansCreated: number
  trucksUsed: number
  trucksAvailable: number
  avgUtilization: number
}

export interface OptimizeResult {
  plans: OptimizedPlan[]
  unassigned: UnassignedDelivery[]
  stats: OptimizeStats
}

// ─── FFD Algorithm ───────────────────────────────────────────────────────────

export function optimizeLoads(input: OptimizeInput): OptimizeResult {
  const { deliveries, trucks } = input

  // Resolve weights and sort deliveries by weight DESC (heaviest first)
  const resolvedDeliveries = deliveries.map(d => ({
    ...d,
    resolvedWeight: toNumber(d.weight),
  }))
  resolvedDeliveries.sort((a, b) => b.resolvedWeight - a.resolvedWeight)

  // Sort trucks by capacity DESC (largest first)
  const sortedTrucks = [...trucks].sort((a, b) => b.weightCapacity - a.weightCapacity)

  // Find max truck capacity (for oversized detection)
  const maxCapacity = sortedTrucks.length > 0 ? sortedTrucks[0].weightCapacity : 0

  // Initialize bins — one per truck
  const bins = sortedTrucks.map(truck => ({
    truck,
    items: [] as typeof resolvedDeliveries,
    remainingCapacity: truck.weightCapacity,
  }))

  const unassigned: UnassignedDelivery[] = []

  // First-Fit Decreasing: for each delivery, find the first bin where it fits
  for (const delivery of resolvedDeliveries) {
    // Skip zero-weight edge case — still assignable but flag if truly zero
    if (delivery.resolvedWeight > maxCapacity) {
      unassigned.push({
        id: delivery.id,
        customerName: delivery.customerName,
        deliveryAddress: delivery.deliveryAddress,
        weight: delivery.resolvedWeight,
        reason: `Exceeds capacity of all available trucks (max: ${maxCapacity.toLocaleString()} kg)`,
      })
      continue
    }

    let placed = false
    for (const bin of bins) {
      if (delivery.resolvedWeight <= bin.remainingCapacity) {
        bin.items.push(delivery)
        bin.remainingCapacity -= delivery.resolvedWeight
        placed = true
        break
      }
    }

    if (!placed) {
      unassigned.push({
        id: delivery.id,
        customerName: delivery.customerName,
        deliveryAddress: delivery.deliveryAddress,
        weight: delivery.resolvedWeight,
        reason: 'No remaining truck capacity',
      })
    }
  }

  // Build result plans from non-empty bins
  const plans: OptimizedPlan[] = bins
    .filter(bin => bin.items.length > 0)
    .map(bin => {
      const totalWeight = bin.truck.weightCapacity - bin.remainingCapacity
      return {
        truckId: bin.truck.id,
        truckName: bin.truck.name,
        truckPlateNumber: bin.truck.plateNumber,
        truckCapacity: bin.truck.weightCapacity,
        totalWeight,
        utilizationPct: bin.truck.weightCapacity > 0
          ? Math.round((totalWeight / bin.truck.weightCapacity) * 100)
          : 0,
        deliveries: bin.items.map(d => ({
          id: d.id,
          customerName: d.customerName,
          deliveryAddress: d.deliveryAddress,
          weight: d.resolvedWeight,
          scheduledDate: d.scheduledDate ? new Date(d.scheduledDate).toISOString() : null,
          itemSummary: getItemSummary(d.items || []),
        })),
      }
    })

  // Compute stats
  const assignedCount = plans.reduce((sum, p) => sum + p.deliveries.length, 0)
  const avgUtilization = plans.length > 0
    ? Math.round(plans.reduce((sum, p) => sum + p.utilizationPct, 0) / plans.length)
    : 0

  const stats: OptimizeStats = {
    totalDeliveries: deliveries.length,
    assignedCount,
    unassignedCount: unassigned.length,
    plansCreated: plans.length,
    trucksUsed: plans.length,
    trucksAvailable: trucks.length,
    avgUtilization,
  }

  return { plans, unassigned, stats }
}

export interface OptimizeProposalDb {
  delivery: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string
        customerName: string
        deliveryAddress: string
        weight: unknown
        scheduledDate: Date | null
        items?: { productName: string }[]
      }[]
    >
    count?: (args: Record<string, unknown>) => Promise<number>
  }
  truck: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string
        name: string
        plateNumber: string
        weightCapacity: number
      }[]
    >
  }
  loadPlan: {
    findMany: (args: Record<string, unknown>) => Promise<{ truckId: string }[]>
  }
}

export function buildEligiblePendingDeliveriesWhere(companyId: string, targetDate: Date) {
  const dayStart = startOfDay(targetDate)
  const dayEnd = endOfDay(targetDate)
  return {
    companyId,
    status: 'PENDING',
    isArchived: false,
    loadPlanItems: { none: { loadPlan: { status: { in: ['DRAFT', 'READY', 'DISPATCHED'] } } } },
    OR: [
      { scheduledDate: { gte: dayStart, lte: dayEnd } },
      { scheduledDate: null },
    ],
  }
}

export async function countEligiblePendingDeliveries(
  db: Pick<OptimizeProposalDb, 'delivery'>,
  companyId: string,
  targetDate: Date,
): Promise<number> {
  const where = buildEligiblePendingDeliveriesWhere(companyId, targetDate)
  if (typeof db.delivery.count === 'function') {
    return db.delivery.count({ where })
  }
  const rows = await db.delivery.findMany({ where, select: { id: true } })
  return rows.length
}

/**
 * Shared company-scoped entry point for generating an FFD optimized load proposal
 * without committing any load plans or allocating deliveries. Reused by both
 * POST /api/loads/optimize and Sprint 22 workflow automation actions/previews.
 */
export async function generateOptimizedLoadProposal(
  db: OptimizeProposalDb,
  companyId: string,
  targetDate: Date,
): Promise<
  | ({ ok: true; date: string } & OptimizeResult)
  | { ok: false; status: 400; error: string }
> {
  const dayStart = startOfDay(targetDate)
  const dayEnd = endOfDay(targetDate)

  const eligibleDeliveries = await db.delivery.findMany({
    where: buildEligiblePendingDeliveriesWhere(companyId, targetDate),
    include: {
      items: {
        orderBy: { sortOrder: 'asc' },
        take: 3,
        select: { productName: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  if (eligibleDeliveries.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'No eligible deliveries found. All deliveries are either assigned or not in PENDING status.',
    }
  }

  const allAvailableTrucks = await db.truck.findMany({
    where: {
      companyId,
      status: 'AVAILABLE',
      isArchived: false,
    },
    select: {
      id: true,
      name: true,
      plateNumber: true,
      weightCapacity: true,
    },
    orderBy: { weightCapacity: 'desc' },
  })

  const existingPlansOnDate = await db.loadPlan.findMany({
    where: {
      companyId,
      date: { gte: dayStart, lte: dayEnd },
    },
    select: { truckId: true },
  })

  const assignedTruckIds = new Set(existingPlansOnDate.map(p => p.truckId))
  const eligibleTrucks = allAvailableTrucks.filter(t => !assignedTruckIds.has(t.id))

  if (eligibleTrucks.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'No eligible trucks available. All trucks are either in use, archived, or already assigned to a plan on this date.',
    }
  }

  const result = optimizeLoads({
    deliveries: eligibleDeliveries,
    trucks: eligibleTrucks,
  })

  return {
    ok: true,
    date: targetDate.toISOString(),
    ...result,
  }
}
