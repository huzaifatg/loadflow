// ─── Sprint 22 Action Handler A: Optimized Load Proposal (Read-Only) ─────────
// Reuses LoadFlow's actual FFD Load Optimizer service to stage a reviewable
// multi-truck proposal. NEVER allocates deliveries or commits Load Plans.

import { format } from 'date-fns';
import {
  generateOptimizedLoadProposal,
  optimizeLoads,
  type OptimizeProposalDb,
} from '@/lib/services/load-optimizer';
import type { ActivityInput } from '@/lib/services/activity';
import type {
  ActionHandlerContext,
  ActionHandlerResult,
} from './types';
import type { LoadProposalOutputPayload, ProposalRevalidationResult } from '../types';

export type { ProposalRevalidationResult };

function resolveTargetDate(ctx: ActionHandlerContext): Date {
  const now = ctx.now ?? new Date();
  if (ctx.actionNode.config?.targetDateMode === 'today') {
    return now;
  }
  const rawDate =
    typeof ctx.payload.targetDate === 'string'
      ? ctx.payload.targetDate
      : typeof ctx.payload.planDate === 'string'
        ? ctx.payload.planDate
        : null;
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return now;
}

export async function handleGenerateLoadProposal(
  ctx: ActionHandlerContext
): Promise<ActionHandlerResult> {
  const now = ctx.now ?? new Date();
  const targetDate = resolveTargetDate(ctx);
  const dateStr = format(targetDate, 'yyyy-MM-dd');
  const dateLabel = format(targetDate, 'MMM d, yyyy');

  // Safe synthetic sample simulation pathway (never modifies workspace DB)
  if (ctx.dryRun && ctx.sampleOptimizerInput) {
    const res = optimizeLoads(ctx.sampleOptimizerInput);
    const payload: LoadProposalOutputPayload = {
      kind: 'LOAD_PROPOSAL',
      generatedAt: now.toISOString(),
      targetDate: targetDate.toISOString(),
      targetDateLabel: dateLabel,
      stats: res.stats,
      plans: res.plans.map((p) => ({
        truckId: p.truckId,
        truckName: p.truckName,
        truckPlateNumber: p.truckPlateNumber,
        truckCapacity: p.truckCapacity,
        totalWeight: p.totalWeight,
        utilizationPct: p.utilizationPct,
        deliveries: p.deliveries.map((d) => ({
          id: d.id,
          customerName: d.customerName,
          deliveryAddress: d.deliveryAddress,
          weight: d.weight,
        })),
      })),
      unassigned: res.unassigned.map((u) => ({
        id: u.id,
        customerName: u.customerName,
        weight: u.weight,
        reason: u.reason,
      })),
      assumptions: `Simulated FFD packing for ${dateLabel} across ${res.stats.trucksAvailable} sample trucks. No records modified.`,
      reviewHref: `/loads/optimize?date=${dateStr}`,
    };

    return {
      status: 'SUCCEEDED',
      summary: `Preview ready: ${res.stats.assignedCount} deliveries fit across ${res.stats.plansCreated} truck(s) (${res.stats.avgUtilization}% avg capacity).`,
      outputType: 'LOAD_PROPOSAL',
      outputPayload: payload,
      targetHref: `/loads/optimize?date=${dateStr}`,
    };
  }

  const proposal = await generateOptimizedLoadProposal(
    ctx.db as OptimizeProposalDb,
    ctx.companyId,
    targetDate
  );

  if (!proposal.ok) {
    if (ctx.dryRun) {
      return {
        status: 'UNAVAILABLE',
        summary: proposal.error,
        targetHref: `/loads/optimize?date=${dateStr}`,
      };
    }

    const emptyPayload: LoadProposalOutputPayload = {
      kind: 'LOAD_PROPOSAL',
      generatedAt: now.toISOString(),
      targetDate: targetDate.toISOString(),
      targetDateLabel: dateLabel,
      stats: {
        totalDeliveries: 0,
        assignedCount: 0,
        unassignedCount: 0,
        plansCreated: 0,
        trucksUsed: 0,
        trucksAvailable: 0,
        avgUtilization: 0,
      },
      plans: [],
      unassigned: [],
      assumptions: `No proposal generated on ${dateLabel}: ${proposal.error}`,
      reviewHref: `/loads/optimize?date=${dateStr}`,
    };

    return {
      status: 'SUCCEEDED',
      summary: `Completed with no eligible capacity or orders: ${proposal.error}`,
      outputType: 'LOAD_PROPOSAL',
      outputPayload: emptyPayload,
      targetHref: `/loads/optimize?date=${dateStr}`,
    };
  }

  const outputPayload: LoadProposalOutputPayload = {
    kind: 'LOAD_PROPOSAL',
    generatedAt: now.toISOString(),
    targetDate: targetDate.toISOString(),
    targetDateLabel: dateLabel,
    stats: proposal.stats,
    plans: proposal.plans.map((p) => ({
      truckId: p.truckId,
      truckName: p.truckName,
      truckPlateNumber: p.truckPlateNumber,
      truckCapacity: p.truckCapacity,
      totalWeight: p.totalWeight,
      utilizationPct: p.utilizationPct,
      deliveries: p.deliveries.map((d) => ({
        id: d.id,
        customerName: d.customerName,
        deliveryAddress: d.deliveryAddress,
        weight: d.weight,
      })),
    })),
    unassigned: proposal.unassigned.map((u) => ({
      id: u.id,
      customerName: u.customerName,
      weight: u.weight,
      reason: u.reason,
    })),
    assumptions: `Evaluated live PENDING deliveries (scheduled for ${dateLabel} or unscheduled) against ${proposal.stats.trucksAvailable} available truck(s). Review required before creating Draft Load Plans.`,
    reviewHref: `/loads/optimize?date=${dateStr}`,
  };

  const targetHref =
    ctx.executionId
      ? `/automations/${ctx.automationId}?execution=${ctx.executionId}`
      : `/loads/optimize?date=${dateStr}`;

  const summary = `Proposal generated for ${dateLabel}: ${proposal.stats.assignedCount}/${proposal.stats.totalDeliveries} deliveries across ${proposal.stats.plansCreated} truck(s) (${proposal.stats.avgUtilization}% avg load).`;

  const activityToRecord: ActivityInput | undefined = ctx.dryRun
    ? undefined
    : {
        entityType: 'AUTOMATION',
        entityId: ctx.automationId,
        type: 'AUTOMATION_PROPOSAL_GENERATED',
        message: `${ctx.automationName}: ${summary}`,
        metadata: {
          automationId: ctx.automationId,
          executionId: ctx.executionId,
          targetHref,
          reviewHref: outputPayload.reviewHref,
          plansCreated: proposal.stats.plansCreated,
          assignedCount: proposal.stats.assignedCount,
        },
      };

  return {
    status: 'SUCCEEDED',
    summary,
    outputType: 'LOAD_PROPOSAL',
    outputPayload,
    targetHref,
    activityToRecord,
  };
}

export interface RevalidateProposalDb {
  delivery: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string;
        customerName: string;
        status: string;
        isArchived: boolean;
        loadPlanItems?: { loadPlan: { status: string } }[];
      }[]
    >;
  };
  truck: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string;
        name: string;
        status: string;
        isArchived: boolean;
      }[]
    >;
  };
}

/** Revalidate a previously persisted proposal against current live company entities. */
export async function revalidateLoadProposal(
  db: RevalidateProposalDb,
  companyId: string,
  proposal: LoadProposalOutputPayload
): Promise<ProposalRevalidationResult> {
  const checkedAt = new Date().toISOString();
  const truckIds = Array.from(new Set(proposal.plans.map((p) => p.truckId)));
  const deliveryIds = Array.from(
    new Set(proposal.plans.flatMap((p) => p.deliveries.map((d) => d.id)))
  );

  if (truckIds.length === 0 || deliveryIds.length === 0) {
    return {
      stillValid: false,
      checkedAt,
      staleReasons: ['This proposal contains no proposed vehicle allocations.'],
    };
  }

  const [trucks, deliveries] = await Promise.all([
    db.truck.findMany({
      where: { companyId, id: { in: truckIds } },
      select: { id: true, name: true, status: true, isArchived: true },
    }),
    db.delivery.findMany({
      where: { companyId, id: { in: deliveryIds } },
      select: {
        id: true,
        customerName: true,
        status: true,
        isArchived: true,
        loadPlanItems: { select: { loadPlan: { select: { status: true } } } },
      },
    }),
  ]);

  const staleReasons: string[] = [];
  const truckById = new Map(trucks.map((t) => [t.id, t]));
  const delById = new Map(deliveries.map((d) => [d.id, d]));

  for (const plan of proposal.plans) {
    const t = truckById.get(plan.truckId);
    if (!t) {
      staleReasons.push(`Truck "${plan.truckName}" no longer exists in this workspace.`);
    } else if (t.isArchived || t.status !== 'AVAILABLE') {
      staleReasons.push(`Truck "${t.name}" is now ${t.isArchived ? 'archived' : t.status}.`);
    }
    for (const dItem of plan.deliveries) {
      const d = delById.get(dItem.id);
      if (!d) {
        staleReasons.push(`Delivery "${dItem.customerName}" no longer exists.`);
      } else if (d.isArchived || d.status !== 'PENDING') {
        staleReasons.push(
          `Delivery "${d.customerName}" is now ${d.isArchived ? 'archived' : d.status}.`
        );
      } else if (
        d.loadPlanItems?.some((li) => ['DRAFT', 'READY', 'DISPATCHED'].includes(li.loadPlan.status))
      ) {
        staleReasons.push(`Delivery "${d.customerName}" is already allocated on an active load plan.`);
      }
    }
  }

  return {
    stillValid: staleReasons.length === 0,
    checkedAt,
    staleReasons,
  };
}
