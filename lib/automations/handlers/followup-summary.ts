// ─── Sprint 22 Action Handler C: Reconciliation & Follow-Up Summary ────────
// Builds deterministic operational summaries using committed Sprint 21
// execution & reconciliation records without inventing contradictory metrics.

import { FAILURE_REASON_META, type FailureReasonValue } from '@/lib/services/delivery-execution';
import type { FollowUpSummaryOutputPayload } from '../types';
import type { ActionHandlerContext, ActionHandlerResult } from './types';

function formatReasonLabel(reasonCode: unknown): string | null {
  if (typeof reasonCode === 'string' && reasonCode in FAILURE_REASON_META) {
    return FAILURE_REASON_META[reasonCode as FailureReasonValue].label;
  }
  return null;
}

export async function handleGenerateFollowUpSummary(
  ctx: ActionHandlerContext
): Promise<ActionHandlerResult> {
  const now = ctx.now ?? new Date();
  const includeLinks = ctx.actionNode.config?.includeFollowUpLinks !== false;

  if (ctx.triggerType === 'DELIVERY_OUTCOME_RECORDED') {
    const customerName = String(ctx.payload.customerName ?? 'Customer Order');
    const deliveryId = String(ctx.payload.deliveryId ?? ctx.entityId);
    const loadPlanId =
      typeof ctx.payload.loadPlanId === 'string' ? ctx.payload.loadPlanId : undefined;
    const loadPlanRef =
      typeof ctx.payload.loadPlanRef === 'string' ? ctx.payload.loadPlanRef : undefined;
    const outcome = String(ctx.payload.outcome ?? 'FAILED_ATTEMPT');
    const reasonLabel = formatReasonLabel(ctx.payload.reasonCode);
    const deliveryStatus = String(ctx.payload.deliveryStatus ?? 'FAILED');
    const href = `/deliveries/${deliveryId}`;

    const headline =
      outcome === 'DELIVERED'
        ? `${customerName} delivered${loadPlanRef ? ` on plan ${loadPlanRef}` : ''}.`
        : `${customerName} marked ${outcome.replace(/_/g, ' ').toLowerCase()}${reasonLabel ? ` (${reasonLabel})` : ''} — follow-up available.`;

    const outputPayload: FollowUpSummaryOutputPayload = {
      kind: 'FOLLOWUP_SUMMARY',
      generatedAt: now.toISOString(),
      sourceTrigger: ctx.triggerType,
      headline,
      loadPlanId,
      loadPlanRef,
      deliveryId,
      customerName,
      outcome,
      reasonLabel: reasonLabel ?? undefined,
      followUpItems:
        outcome === 'DELIVERED'
          ? []
          : [
              {
                deliveryId,
                customerName,
                status: deliveryStatus,
                reasonLabel,
                href: includeLinks ? href : '/dashboard#exception-center',
              },
            ],
      primaryHref: includeLinks ? href : '/dashboard#exception-center',
    };

    const targetHref = includeLinks ? href : '/dashboard#exception-center';
    return {
      status: 'SUCCEEDED',
      summary: headline,
      outputType: 'FOLLOWUP_SUMMARY',
      outputPayload,
      targetHref,
      activityToRecord: ctx.dryRun
        ? undefined
        : {
            entityType: 'AUTOMATION',
            entityId: ctx.automationId,
            type: 'AUTOMATION_SUMMARY_GENERATED',
            message: `${ctx.automationName}: ${headline}`,
            metadata: {
              automationId: ctx.automationId,
              executionId: ctx.executionId,
              targetHref,
              deliveryId,
            },
          },
    };
  }

  // LOAD_RECONCILED deterministic summary from authoritative reconciliation payload
  const loadPlanId = String(ctx.payload.loadPlanId ?? ctx.entityId);
  const loadPlanRef = String(ctx.payload.loadPlanRef ?? `#${loadPlanId.slice(-6).toUpperCase()}`);
  const totalDeliveries = Number(ctx.payload.totalDeliveries ?? 0);
  const deliveredCount = Number(ctx.payload.deliveredCount ?? 0);
  const failedAttemptCount = Number(ctx.payload.failedAttemptCount ?? 0);
  const returnedCount = Number(ctx.payload.returnedCount ?? 0);
  const notAttemptedCount = Number(ctx.payload.notAttemptedCount ?? 0);

  const rawUnsuccessful = Array.isArray(ctx.payload.unsuccessfulDeliveries)
    ? (ctx.payload.unsuccessfulDeliveries as {
        deliveryId?: unknown;
        customerName?: unknown;
        status?: unknown;
        reasonLabel?: unknown;
      }[])
    : [];

  const followUpItems = rawUnsuccessful
    .filter((u) => typeof u.deliveryId === 'string')
    .slice(0, 20)
    .map((u) => {
      const id = String(u.deliveryId);
      return {
        deliveryId: id,
        customerName: String(u.customerName ?? 'Delivery'),
        status: String(u.status ?? 'FAILED'),
        reasonLabel: typeof u.reasonLabel === 'string' ? u.reasonLabel : null,
        href: `/deliveries/${id}`,
      };
    });

  const unsuccessfulTotal = failedAttemptCount + returnedCount + notAttemptedCount;
  const headline =
    unsuccessfulTotal > 0
      ? `Plan ${loadPlanRef} closed: ${deliveredCount}/${totalDeliveries} delivered, ${failedAttemptCount} failed, ${returnedCount} returned${notAttemptedCount > 0 ? `, ${notAttemptedCount} not attempted` : ''}.`
      : `Plan ${loadPlanRef} closed cleanly: all ${deliveredCount}/${totalDeliveries} stops delivered.`;

  const targetHref = `/loads/${loadPlanId}`;
  const outputPayload: FollowUpSummaryOutputPayload = {
    kind: 'FOLLOWUP_SUMMARY',
    generatedAt: now.toISOString(),
    sourceTrigger: ctx.triggerType,
    headline,
    loadPlanId,
    loadPlanRef,
    breakdown: {
      totalDeliveries,
      deliveredCount,
      failedAttemptCount,
      returnedCount,
      notAttemptedCount,
    },
    followUpItems,
    primaryHref: includeLinks && followUpItems.length > 0 ? '/dashboard#exception-center' : targetHref,
  };

  return {
    status: 'SUCCEEDED',
    summary: headline,
    outputType: 'FOLLOWUP_SUMMARY',
    outputPayload,
    targetHref,
    activityToRecord: ctx.dryRun
      ? undefined
      : {
          entityType: 'AUTOMATION',
          entityId: ctx.automationId,
          type: 'AUTOMATION_SUMMARY_GENERATED',
          message: `${ctx.automationName}: ${headline}`,
          metadata: {
            automationId: ctx.automationId,
            executionId: ctx.executionId,
            targetHref,
            loadPlanId,
          },
        },
  };
}
