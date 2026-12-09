// ─── Delivery Execution, Reconciliation & Recovery Service (Sprint 21) ────────
// Server-authoritative orchestration for recording per-stop delivery outcomes
// on dispatched load plans, reconciling and closing loads without silently
// faking delivery completion, and safely recovering unsuccessful deliveries
// for re-planning or cancellation while preserving full attempt history.

import type { Prisma } from '@prisma/client';
import { addMinutes, subDays } from 'date-fns';
import { isValidUuid } from '@/lib/security/constants';
import { planRef, recordActivity, summarizeNames, type ActivityActor, type ActivityInput } from './activity';
import {
  recordLifecycleTrackingEvent,
  recordLifecycleTrackingEvents,
} from './tracking';
import {
  recordAutomationEvent,
  recordAutomationEvents,
  type AutomationEventWriter,
} from '@/lib/automations/events';

export const EXECUTION_OUTCOMES = [
  'DELIVERED',
  'FAILED_ATTEMPT',
  'RETURNED',
  'NOT_ATTEMPTED',
] as const;
export type ExecutionOutcomeValue = (typeof EXECUTION_OUTCOMES)[number];

export const FAILURE_REASONS = [
  'RECIPIENT_UNAVAILABLE',
  'BUSINESS_CLOSED',
  'INCORRECT_ADDRESS',
  'DELIVERY_REFUSED',
  'DAMAGED_GOODS',
  'VEHICLE_OR_OPERATIONAL_ISSUE',
  'INSUFFICIENT_TIME',
  'OTHER',
] as const;
export type FailureReasonValue = (typeof FAILURE_REASONS)[number];

export const REQUIRES_REASON_OUTCOMES: readonly ExecutionOutcomeValue[] = [
  'FAILED_ATTEMPT',
  'RETURNED',
  'NOT_ATTEMPTED',
];

export const REQUIRES_REVIEW_REASONS: readonly FailureReasonValue[] = ['DAMAGED_GOODS'];

export const RECOVERY_ACTIONS = ['reopen_for_replanning', 'cancel'] as const;
export type RecoveryActionValue = (typeof RECOVERY_ACTIONS)[number];

export const OUTCOME_TO_DELIVERY_STATUS: Record<
  ExecutionOutcomeValue,
  'DELIVERED' | 'FAILED' | 'RETURNED'
> = {
  DELIVERED: 'DELIVERED',
  FAILED_ATTEMPT: 'FAILED',
  NOT_ATTEMPTED: 'FAILED',
  RETURNED: 'RETURNED',
};

export const FAILURE_REASON_META: Record<FailureReasonValue, { label: string; description: string }> = {
  RECIPIENT_UNAVAILABLE: {
    label: 'Recipient unavailable',
    description: 'No authorized person available to receive shipment.',
  },
  BUSINESS_CLOSED: {
    label: 'Business closed',
    description: 'Receiving dock or premises closed upon arrival.',
  },
  INCORRECT_ADDRESS: {
    label: 'Incorrect or incomplete address',
    description: 'Address missing unit/dock info or could not be located.',
  },
  DELIVERY_REFUSED: {
    label: 'Delivery refused',
    description: 'Customer declined the shipment at destination.',
  },
  DAMAGED_GOODS: {
    label: 'Damaged goods',
    description: 'Cargo damage observed — requires inspection before re-dispatch.',
  },
  VEHICLE_OR_OPERATIONAL_ISSUE: {
    label: 'Vehicle or operational issue',
    description: 'Mechanical delay, equipment issue, or depot restriction.',
  },
  INSUFFICIENT_TIME: {
    label: 'Insufficient time',
    description: 'Route window ended before stop could be completed.',
  },
  OTHER: {
    label: 'Other',
    description: 'Custom reason provided by dispatch.',
  },
};

const CONCURRENT_MODIFICATION =
  'The load plan or delivery was modified concurrently. Refresh and try again.';

export interface CorrectionHistoryEntry {
  previousOutcome: ExecutionOutcomeValue | string;
  previousReasonCode: FailureReasonValue | string | null;
  previousReasonDetail: string | null;
  previousNotes: string | null;
  previousOccurredAt: string | null;
  correctedAt: string;
  correctedByUserId: string | null;
  correctedByLabel: string | null;
}

export interface ExecutionAttemptDTO {
  id: string;
  companyId: string;
  deliveryId: string;
  loadPlanId: string;
  attemptNumber: number;
  outcome: ExecutionOutcomeValue | string;
  reasonCode: FailureReasonValue | string | null;
  reasonDetail: string | null;
  notes: string | null;
  occurredAt: Date | null;
  recordedAt: Date;
  recordedByUserId: string | null;
  recordedByLabel: string | null;
  correctionHistory: unknown;
}

export interface ReconciliationSummary {
  totalDispatched: number;
  deliveredCount: number;
  failedAttemptCount: number;
  returnedCount: number;
  notAttemptedCount: number;
  unsuccessfulCount: number;
  awaitingOutcomeCount: number;
  followUpRequiredCount: number;
  cancelledCount: number;
  allDelivered: boolean;
  canReconcile: boolean;
  unresolvedDeliveries: { id: string; customerName: string; status: string }[];
}

export type ExecutionServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; details?: Record<string, unknown> };

const TX_OPTIONS = { timeout: 30000, maxWait: 15000 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = Record<string, any>;

function sanitizeText(raw: unknown, maxLength: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
  return cleaned.length > 0 ? cleaned : null;
}

export function isExecutionOutcome(value: unknown): value is ExecutionOutcomeValue {
  return typeof value === 'string' && (EXECUTION_OUTCOMES as readonly string[]).includes(value);
}

export function isFailureReason(value: unknown): value is FailureReasonValue {
  return typeof value === 'string' && (FAILURE_REASONS as readonly string[]).includes(value);
}

export function formatFailureReasonText(
  reasonCode: string | null | undefined,
  reasonDetail?: string | null
): string | null {
  if (!reasonCode) return null;
  const meta = FAILURE_REASON_META[reasonCode as FailureReasonValue];
  const base = meta ? meta.label : reasonCode.replace(/_/g, ' ').toLowerCase();
  if (reasonCode === 'OTHER' && reasonDetail) {
    return `${base}: ${reasonDetail}`;
  }
  return reasonDetail ? `${base} (${reasonDetail})` : base;
}

export interface ValidatedOutcomeInput {
  outcome: ExecutionOutcomeValue;
  reasonCode: FailureReasonValue | null;
  reasonDetail: string | null;
  notes: string | null;
  occurredAt: Date | null;
}

export function validateOccurredAt(
  raw: unknown,
  planDate?: Date | null,
  now: Date = new Date()
): { ok: true; value: Date | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string' && !(raw instanceof Date)) {
    return { ok: false, error: 'Invalid occurredAt timestamp format.' };
  }
  const d = new Date(raw);
  if (isNaN(d.getTime())) {
    return { ok: false, error: 'Invalid occurredAt timestamp format.' };
  }
  const maxFuture = addMinutes(now, 5);
  if (d.getTime() > maxFuture.getTime()) {
    return { ok: false, error: 'Actual occurrence time cannot be in the future.' };
  }
  const lowerBound = planDate ? subDays(new Date(planDate), 30) : subDays(now, 365);
  if (d.getTime() < lowerBound.getTime()) {
    return {
      ok: false,
      error: 'Actual occurrence time is outside the valid operational window for this load plan.',
    };
  }
  return { ok: true, value: d };
}

export function validateOutcomeInput(
  input: {
    outcome?: unknown;
    reasonCode?: unknown;
    reasonDetail?: unknown;
    notes?: unknown;
    occurredAt?: unknown;
  },
  planDate?: Date | null,
  now: Date = new Date()
): { ok: true; data: ValidatedOutcomeInput } | { ok: false; error: string } {
  if (!isExecutionOutcome(input.outcome)) {
    return {
      ok: false,
      error: `Invalid execution outcome. Must be one of: ${EXECUTION_OUTCOMES.join(', ')}.`,
    };
  }
  const outcome = input.outcome;

  if (input.notes !== undefined && input.notes !== null && typeof input.notes !== 'string') {
    return { ok: false, error: 'Operational notes must be a text string.' };
  }
  if (typeof input.notes === 'string' && input.notes.trim().length > 1000) {
    return { ok: false, error: 'Operational notes must be 1,000 characters or fewer.' };
  }
  const notes = sanitizeText(input.notes, 1000);

  const occurredResult = validateOccurredAt(input.occurredAt, planDate, now);
  if (!occurredResult.ok) {
    return { ok: false, error: occurredResult.error };
  }

  let reasonCode: FailureReasonValue | null = null;
  let reasonDetail: string | null = null;

  if (outcome === 'DELIVERED') {
    if (
      input.reasonCode !== undefined &&
      input.reasonCode !== null &&
      input.reasonCode !== '' &&
      !isFailureReason(input.reasonCode)
    ) {
      return { ok: false, error: 'Invalid failure reason code.' };
    }
    reasonCode = null;
    reasonDetail = null;
  } else {
    if (!isFailureReason(input.reasonCode)) {
      return {
        ok: false,
        error: `A structured reason is required when recording ${outcome.replace(/_/g, ' ').toLowerCase()}.`,
      };
    }
    reasonCode = input.reasonCode;
    if (
      input.reasonDetail !== undefined &&
      input.reasonDetail !== null &&
      typeof input.reasonDetail !== 'string'
    ) {
      return { ok: false, error: 'Reason explanation must be text.' };
    }
    const detail = sanitizeText(input.reasonDetail, 300);
    if (reasonCode === 'OTHER' && (!detail || detail.length < 3)) {
      return {
        ok: false,
        error: 'A brief explanation (at least 3 characters) is required when selecting Other.',
      };
    }
    reasonDetail = detail;
  }

  return {
    ok: true,
    data: {
      outcome,
      reasonCode,
      reasonDetail,
      notes,
      occurredAt: occurredResult.value,
    },
  };
}

export function computeReconciliationSummary(
  items: { deliveryId: string; customerName: string; status: string }[],
  attempts: { deliveryId: string; outcome: string }[]
): ReconciliationSummary {
  const attemptByDelivery = new Map(attempts.map((a) => [a.deliveryId, a]));

  let totalDispatched = 0;
  let deliveredCount = 0;
  let failedAttemptCount = 0;
  let returnedCount = 0;
  let notAttemptedCount = 0;
  let awaitingOutcomeCount = 0;
  let followUpRequiredCount = 0;
  let cancelledCount = 0;
  const unresolvedDeliveries: { id: string; customerName: string; status: string }[] = [];

  for (const item of items) {
    if (item.status === 'CANCELLED') {
      cancelledCount++;
      continue;
    }

    totalDispatched++;
    const attempt = attemptByDelivery.get(item.deliveryId);
    if (!attempt) {
      awaitingOutcomeCount++;
      unresolvedDeliveries.push({
        id: item.deliveryId,
        customerName: item.customerName,
        status: item.status,
      });
      continue;
    }

    if (attempt.outcome === 'DELIVERED') {
      deliveredCount++;
    } else if (attempt.outcome === 'FAILED_ATTEMPT') {
      failedAttemptCount++;
    } else if (attempt.outcome === 'RETURNED') {
      returnedCount++;
    } else if (attempt.outcome === 'NOT_ATTEMPTED') {
      notAttemptedCount++;
    }

    if (item.status === 'FAILED' || item.status === 'RETURNED') {
      followUpRequiredCount++;
    }
  }

  const unsuccessfulCount = failedAttemptCount + returnedCount + notAttemptedCount;
  const allDelivered =
    totalDispatched > 0 && awaitingOutcomeCount === 0 && deliveredCount === totalDispatched;
  const canReconcile = awaitingOutcomeCount === 0 && totalDispatched > 0;

  return {
    totalDispatched,
    deliveredCount,
    failedAttemptCount,
    returnedCount,
    notAttemptedCount,
    unsuccessfulCount,
    awaitingOutcomeCount,
    followUpRequiredCount,
    cancelledCount,
    allDelivered,
    canReconcile,
    unresolvedDeliveries,
  };
}

export interface RecoveryEligibilityResult {
  canRecover: boolean;
  canReopen: boolean;
  canCancel: boolean;
  requiresReview: boolean;
  blockedReason: string | null;
}

export function evaluateDeliveryRecoveryEligibility(input: {
  status: string;
  isArchived: boolean;
  activePlanCount: number;
  latestAttempt?: { outcome: string; reasonCode: string | null } | null;
}): RecoveryEligibilityResult {
  if (input.isArchived) {
    return {
      canRecover: false,
      canReopen: false,
      canCancel: false,
      requiresReview: false,
      blockedReason: 'Archived deliveries cannot be recovered. Restore from archive first.',
    };
  }
  if (input.status !== 'FAILED' && input.status !== 'RETURNED') {
    return {
      canRecover: false,
      canReopen: false,
      canCancel: false,
      requiresReview: false,
      blockedReason:
        input.status === 'DELIVERED'
          ? 'Successfully delivered shipments cannot be reopened for re-planning.'
          : input.status === 'CANCELLED'
            ? 'Cancelled deliveries cannot be recovered.'
            : `Delivery is currently ${input.status}; only FAILED or RETURNED deliveries require recovery.`,
    };
  }
  if (input.activePlanCount > 0) {
    return {
      canRecover: false,
      canReopen: false,
      canCancel: false,
      requiresReview: false,
      blockedReason:
        'Reconcile and close the active dispatched load plan before reopening or cancelling this delivery.',
    };
  }

  const requiresReview =
    input.status === 'RETURNED' ||
    input.latestAttempt?.outcome === 'RETURNED' ||
    (input.latestAttempt?.reasonCode !== null &&
      input.latestAttempt?.reasonCode !== undefined &&
      (REQUIRES_REVIEW_REASONS as readonly string[]).includes(input.latestAttempt.reasonCode));

  return {
    canRecover: true,
    canReopen: true,
    canCancel: true,
    requiresReview,
    blockedReason: null,
  };
}

function sameInstant(a: Date | null | undefined, b: Date | null | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return new Date(a).getTime() === new Date(b).getTime();
}

function buildCustomerSafeOutcomeMilestone(
  outcome: ExecutionOutcomeValue
): {
  eventType: 'DELIVERED' | 'DELIVERY_ATTEMPT_FAILED' | 'DELIVERY_RETURNED';
  title: string;
  description: string;
} {
  if (outcome === 'DELIVERED') {
    return {
      eventType: 'DELIVERED',
      title: 'Delivered',
      description: 'Shipment delivered to destination.',
    };
  }
  if (outcome === 'RETURNED') {
    return {
      eventType: 'DELIVERY_RETURNED',
      title: 'Returned to Dispatch Facility',
      description: 'Delivery could not be completed and was returned to sender. Further updates will follow.',
    };
  }
  return {
    eventType: 'DELIVERY_ATTEMPT_FAILED',
    title: 'Delivery Attempt Unsuccessful',
    description: 'Delivery could not be completed. Further updates will follow.',
  };
}

function outcomeDisplayLabel(outcome: ExecutionOutcomeValue): string {
  if (outcome === 'DELIVERED') return 'Delivered';
  if (outcome === 'FAILED_ATTEMPT') return 'Failed attempt';
  if (outcome === 'RETURNED') return 'Returned shipment';
  return 'Not attempted';
}

function runExecutionError(err: unknown): ExecutionServiceResult<never> {
  if (err instanceof ExecutionError) {
    return {
      ok: false,
      status: err.status,
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    };
  }
  throw err;
}

export class ExecutionError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ExecutionError';
  }
}

function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && (err as { code?: unknown }).code === 'P2002'
  );
}

// ─── 1. Record / Correct Individual Delivery Outcome ─────────────────────────

export interface RecordExecutionOutcomeInput {
  deliveryId?: unknown;
  outcome?: unknown;
  reasonCode?: unknown;
  reasonDetail?: unknown;
  notes?: unknown;
  occurredAt?: unknown;
}

export async function recordDeliveryExecutionOutcome(
  db: AnyDb,
  companyId: string,
  loadPlanId: string,
  deliveryId: string,
  input: RecordExecutionOutcomeInput,
  actor?: ActivityActor | null,
  options?: { now?: Date }
): Promise<
  ExecutionServiceResult<{
    attempt: ExecutionAttemptDTO;
    deliveryStatus: 'DELIVERED' | 'FAILED' | 'RETURNED';
    corrected: boolean;
    idempotent: boolean;
  }>
> {
  if (!isValidUuid(loadPlanId) || !isValidUuid(deliveryId)) {
    return { ok: false, status: 400, error: 'Invalid load plan or delivery ID format.' };
  }

  const now = options?.now ?? new Date();

  try {
    const data = await db.$transaction(async (tx: AnyDb) => {
      const plan = await tx.loadPlan.findFirst({
        where: { id: loadPlanId, companyId },
        include: {
          items: {
            include: {
              delivery: {
                select: {
                  id: true,
                  companyId: true,
                  customerName: true,
                  status: true,
                  deliveryAddress: true,
                },
              },
            },
          },
        },
      });

      if (!plan) {
        throw new ExecutionError(404, 'Load plan not found.');
      }
      if (plan.status === 'COMPLETED') {
        throw new ExecutionError(
          409,
          'This load plan is already closed. Reconciled execution records cannot be altered.'
        );
      }
      if (plan.status !== 'DISPATCHED') {
        throw new ExecutionError(
          400,
          `Delivery execution outcomes can only be recorded on DISPATCHED load plans (currently ${plan.status}).`
        );
      }

      const planItem = (plan.items || []).find(
        (i: { deliveryId: string }) => i.deliveryId === deliveryId
      );
      if (!planItem || !planItem.delivery || planItem.delivery.companyId !== companyId) {
        throw new ExecutionError(
          404,
          'Delivery is not part of this load plan or does not belong to your company.'
        );
      }

      const delivery = planItem.delivery;
      if (delivery.status === 'CANCELLED') {
        throw new ExecutionError(409, 'Cancelled deliveries cannot receive execution outcomes.');
      }

      const validated = validateOutcomeInput(input, plan.date, now);
      if (!validated.ok) {
        throw new ExecutionError(400, validated.error);
      }
      const clean = validated.data;
      const nextDeliveryStatus = OUTCOME_TO_DELIVERY_STATUS[clean.outcome];

      const existing = (await tx.deliveryExecutionAttempt.findFirst({
        where: { loadPlanId, deliveryId, companyId },
      })) as ExecutionAttemptDTO | null;

      if (existing) {
        // Idempotent replay check
        const matchesExisting =
          existing.outcome === clean.outcome &&
          (existing.reasonCode ?? null) === clean.reasonCode &&
          (existing.reasonDetail ?? null) === clean.reasonDetail &&
          (existing.notes ?? null) === clean.notes &&
          sameInstant(existing.occurredAt, clean.occurredAt) &&
          delivery.status === nextDeliveryStatus;

        if (matchesExisting) {
          return {
            attempt: existing,
            deliveryStatus: nextDeliveryStatus,
            corrected: false,
            idempotent: true,
          };
        }

        // Pre-closure correction
        const priorHistory: CorrectionHistoryEntry[] = Array.isArray(existing.correctionHistory)
          ? ([...existing.correctionHistory] as CorrectionHistoryEntry[])
          : [];
        priorHistory.push({
          previousOutcome: existing.outcome,
          previousReasonCode: existing.reasonCode ?? null,
          previousReasonDetail: existing.reasonDetail ?? null,
          previousNotes: existing.notes ?? null,
          previousOccurredAt: existing.occurredAt
            ? new Date(existing.occurredAt).toISOString()
            : null,
          correctedAt: now.toISOString(),
          correctedByUserId: actor?.userId ?? null,
          correctedByLabel: actor?.label ?? null,
        });

        const updatedDelivery = await tx.delivery.updateMany({
          where: { id: deliveryId, companyId, status: { not: 'CANCELLED' } },
          data: { status: nextDeliveryStatus },
        });
        if (updatedDelivery.count !== 1) {
          throw new ExecutionError(409, CONCURRENT_MODIFICATION);
        }

        const updatedAttempt = (await tx.deliveryExecutionAttempt.update({
          where: { id: existing.id },
          data: {
            outcome: clean.outcome,
            reasonCode: clean.reasonCode,
            reasonDetail: clean.reasonDetail,
            notes: clean.notes,
            occurredAt: clean.occurredAt,
            recordedAt: now,
            recordedByUserId: actor?.userId ?? null,
            recordedByLabel: actor?.label ?? null,
            correctionHistory: priorHistory as unknown as Prisma.InputJsonValue,
          },
        })) as ExecutionAttemptDTO;

        const reasonSummary = formatFailureReasonText(clean.reasonCode, clean.reasonDetail);
        const ref = planRef(loadPlanId);
        const detailMsg = `${outcomeDisplayLabel(clean.outcome)}${reasonSummary ? ` (${reasonSummary})` : ''}`;

        const events: ActivityInput[] = [
          {
            entityType: 'DELIVERY',
            entityId: deliveryId,
            type: 'DELIVERY_OUTCOME_CORRECTED',
            message: `Attempt #${existing.attemptNumber} outcome corrected from ${outcomeDisplayLabel(existing.outcome as ExecutionOutcomeValue)} to ${detailMsg} on plan ${ref}.`,
            metadata: {
              loadPlanId,
              attemptId: existing.id,
              previousOutcome: existing.outcome,
              outcome: clean.outcome,
              reasonCode: clean.reasonCode,
            },
          },
          {
            entityType: 'LOAD_PLAN',
            entityId: loadPlanId,
            type: 'DELIVERY_OUTCOME_CORRECTED',
            message: `Corrected outcome for ${delivery.customerName}: ${detailMsg}.`,
            metadata: {
              deliveryId,
              attemptId: existing.id,
              outcome: clean.outcome,
            },
          },
        ];
        await recordActivity(tx, companyId, actor, events);

        if (existing.outcome !== clean.outcome) {
          const milestone = buildCustomerSafeOutcomeMilestone(clean.outcome);
          await recordLifecycleTrackingEvent(tx, {
            companyId,
            deliveryId,
            eventType: milestone.eventType,
            title: milestone.title,
            description: milestone.description,
            locationLabel:
              clean.outcome === 'DELIVERED' ? delivery.deliveryAddress || null : null,
            createdByUserId: actor?.userId ?? null,
          });
        }

        return {
          attempt: updatedAttempt,
          deliveryStatus: nextDeliveryStatus,
          corrected: true,
          idempotent: false,
        };
      }

      // Fresh attempt recording: require delivery currently IN_TRANSIT
      const statusGuard = await tx.delivery.updateMany({
        where: { id: deliveryId, companyId, status: 'IN_TRANSIT' },
        data: { status: nextDeliveryStatus },
      });
      if (statusGuard.count !== 1) {
        throw new ExecutionError(409, CONCURRENT_MODIFICATION);
      }

      const priorAttemptsCount: number = await tx.deliveryExecutionAttempt.count({
        where: { companyId, deliveryId },
      });
      const attemptNumber = priorAttemptsCount + 1;

      let createdAttempt: ExecutionAttemptDTO;
      try {
        createdAttempt = (await tx.deliveryExecutionAttempt.create({
          data: {
            companyId,
            deliveryId,
            loadPlanId,
            attemptNumber,
            outcome: clean.outcome,
            reasonCode: clean.reasonCode,
            reasonDetail: clean.reasonDetail,
            notes: clean.notes,
            occurredAt: clean.occurredAt,
            recordedAt: now,
            recordedByUserId: actor?.userId ?? null,
            recordedByLabel: actor?.label ?? null,
          },
        })) as ExecutionAttemptDTO;
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new ExecutionError(409, CONCURRENT_MODIFICATION);
        }
        throw err;
      }

      const reasonSummary = formatFailureReasonText(clean.reasonCode, clean.reasonDetail);
      const ref = planRef(loadPlanId);
      const detailMsg = `${outcomeDisplayLabel(clean.outcome)}${reasonSummary ? ` (${reasonSummary})` : ''}`;

      await recordActivity(tx, companyId, actor, [
        {
          entityType: 'DELIVERY',
          entityId: deliveryId,
          type: 'DELIVERY_OUTCOME_RECORDED',
          message: `Attempt #${attemptNumber} recorded on plan ${ref}: ${detailMsg}.`,
          metadata: {
            loadPlanId,
            attemptId: createdAttempt.id,
            attemptNumber,
            outcome: clean.outcome,
            reasonCode: clean.reasonCode,
          },
        },
        {
          entityType: 'LOAD_PLAN',
          entityId: loadPlanId,
          type: 'DELIVERY_OUTCOME_RECORDED',
          message: `${delivery.customerName}: ${detailMsg}.`,
          metadata: {
            deliveryId,
            attemptId: createdAttempt.id,
            outcome: clean.outcome,
          },
        },
      ]);

      const milestone = buildCustomerSafeOutcomeMilestone(clean.outcome);
      await recordLifecycleTrackingEvent(tx, {
        companyId,
        deliveryId,
        eventType: milestone.eventType,
        title: milestone.title,
        description: milestone.description,
        locationLabel:
          clean.outcome === 'DELIVERED' ? delivery.deliveryAddress || null : null,
        createdByUserId: actor?.userId ?? null,
      });

      await recordAutomationEvent(tx as unknown as AutomationEventWriter, {
        companyId,
        eventType: 'DELIVERY_OUTCOME_RECORDED',
        entityType: 'DELIVERY',
        entityId: deliveryId,
        dedupeKey: `DELIVERY_OUTCOME_RECORDED:${loadPlanId}:${deliveryId}:${attemptNumber}`,
        origin: 'USER',
        actorUserId: actor?.userId ?? null,
        actorLabel: actor?.label ?? null,
        occurredAt: now,
        payload: {
          deliveryId,
          customerName: delivery.customerName,
          loadPlanId,
          loadPlanRef: ref,
          attemptNumber,
          outcome: clean.outcome,
          reasonCode: clean.reasonCode,
          deliveryStatus: nextDeliveryStatus,
        },
      });

      return {
        attempt: createdAttempt,
        deliveryStatus: nextDeliveryStatus,
        corrected: false,
        idempotent: false,
      };
    }, TX_OPTIONS);

    return { ok: true, data };
  } catch (err) {
    return runExecutionError(err);
  }
}

// ─── 2. Explicit Bulk Mark Selected Deliveries Delivered ─────────────────────

export async function recordBulkDeliveredOutcomes(
  db: AnyDb,
  companyId: string,
  loadPlanId: string,
  input: { deliveryIds?: unknown; notes?: unknown; occurredAt?: unknown },
  actor?: ActivityActor | null,
  options?: { now?: Date }
): Promise<
  ExecutionServiceResult<{
    updatedIds: string[];
    alreadyRecordedIds: string[];
    skipped: { id: string; customerName: string; reason: string }[];
  }>
> {
  if (!isValidUuid(loadPlanId)) {
    return { ok: false, status: 400, error: 'Invalid load plan ID format.' };
  }
  if (!Array.isArray(input.deliveryIds) || input.deliveryIds.length === 0) {
    return { ok: false, status: 400, error: 'Select at least one delivery to confirm.' };
  }
  if (input.deliveryIds.length > 200) {
    return { ok: false, status: 400, error: 'Bulk confirmation is limited to 200 deliveries.' };
  }

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const raw of input.deliveryIds) {
    if (typeof raw !== 'string' || !isValidUuid(raw)) {
      return { ok: false, status: 400, error: `Invalid delivery ID format: ${String(raw)}` };
    }
    if (!seen.has(raw)) {
      seen.add(raw);
      uniqueIds.push(raw);
    }
  }

  const now = options?.now ?? new Date();

  try {
    const data = await db.$transaction(async (tx: AnyDb) => {
      const plan = await tx.loadPlan.findFirst({
        where: { id: loadPlanId, companyId },
        include: {
          items: {
            include: {
              delivery: {
                select: {
                  id: true,
                  companyId: true,
                  customerName: true,
                  status: true,
                  deliveryAddress: true,
                },
              },
            },
          },
          executionAttempts: true,
        },
      });

      if (!plan) {
        throw new ExecutionError(404, 'Load plan not found.');
      }
      if (plan.status === 'COMPLETED') {
        throw new ExecutionError(409, 'This load plan is already reconciled and closed.');
      }
      if (plan.status !== 'DISPATCHED') {
        throw new ExecutionError(
          400,
          'Bulk delivery confirmation is only available after the load plan is dispatched.'
        );
      }

      const validated = validateOutcomeInput(
        {
          outcome: 'DELIVERED',
          notes: input.notes,
          occurredAt: input.occurredAt,
        },
        plan.date,
        now
      );
      if (!validated.ok) {
        throw new ExecutionError(400, validated.error);
      }
      const clean = validated.data;

      const itemsByDelivery = new Map<
        string,
        { id: string; companyId: string; customerName: string; status: string; deliveryAddress: string }
      >(
        (plan.items || [])
          .filter((i: { delivery?: { companyId: string } }) => i.delivery?.companyId === companyId)
          .map((i: { delivery: { id: string; companyId: string; customerName: string; status: string; deliveryAddress: string } }) => [
            i.delivery.id,
            i.delivery,
          ])
      );

      for (const id of uniqueIds) {
        if (!itemsByDelivery.has(id)) {
          throw new ExecutionError(
            404,
            'One or more selected deliveries do not belong to this load plan.'
          );
        }
      }

      const attemptsByDelivery = new Map<string, ExecutionAttemptDTO>(
        (plan.executionAttempts || []).map((a: ExecutionAttemptDTO) => [a.deliveryId, a])
      );

      const eligible: {
        id: string;
        customerName: string;
        deliveryAddress: string;
      }[] = [];
      const alreadyRecordedIds: string[] = [];
      const skipped: { id: string; customerName: string; reason: string }[] = [];

      for (const id of uniqueIds) {
        const d = itemsByDelivery.get(id)!;
        const existingAttempt = attemptsByDelivery.get(id);

        if (d.status === 'CANCELLED') {
          skipped.push({ id, customerName: d.customerName, reason: 'Delivery is cancelled' });
        } else if (existingAttempt) {
          if (existingAttempt.outcome === 'DELIVERED') {
            alreadyRecordedIds.push(id);
          } else {
            skipped.push({
              id,
              customerName: d.customerName,
              reason: `Already recorded as ${outcomeDisplayLabel(existingAttempt.outcome as ExecutionOutcomeValue)} — update individually if correcting`,
            });
          }
        } else if (d.status !== 'IN_TRANSIT') {
          skipped.push({
            id,
            customerName: d.customerName,
            reason: `Delivery is ${d.status}, not awaiting execution outcome`,
          });
        } else {
          eligible.push({
            id: d.id,
            customerName: d.customerName,
            deliveryAddress: d.deliveryAddress,
          });
        }
      }

      if (eligible.length === 0 && alreadyRecordedIds.length === 0) {
        throw new ExecutionError(
          409,
          `No selected deliveries are eligible: ${skipped
            .slice(0, 3)
            .map((s) => `${s.customerName} (${s.reason})`)
            .join('; ')}.`
        );
      }

      const updatedIds = eligible.map((e) => e.id);
      if (updatedIds.length > 0) {
        const updateRes = await tx.delivery.updateMany({
          where: { id: { in: updatedIds }, companyId, status: 'IN_TRANSIT' },
          data: { status: 'DELIVERED' },
        });
        if (updateRes.count !== updatedIds.length) {
          throw new ExecutionError(409, CONCURRENT_MODIFICATION);
        }

        const ref = planRef(loadPlanId);
        const events: ActivityInput[] = [
          {
            entityType: 'LOAD_PLAN',
            entityId: loadPlanId,
            type: 'DELIVERY_OUTCOME_RECORDED',
            message: `Confirmed Delivered for ${updatedIds.length} selected ${updatedIds.length === 1 ? 'delivery' : 'deliveries'}: ${summarizeNames(eligible.map((e) => e.customerName))}.`,
            metadata: { deliveryIds: updatedIds, outcome: 'DELIVERED', bulk: true },
          },
        ];

        const priorCountByDelivery = new Map<string, number>();
        if (typeof tx.deliveryExecutionAttempt.findMany === 'function') {
          const priorRows = (await tx.deliveryExecutionAttempt.findMany({
            where: { companyId, deliveryId: { in: updatedIds } },
            select: { deliveryId: true },
          })) as { deliveryId: string }[];
          for (const row of priorRows) {
            priorCountByDelivery.set(
              row.deliveryId,
              (priorCountByDelivery.get(row.deliveryId) ?? 0) + 1
            );
          }
        } else {
          for (const item of eligible) {
            const c: number = await tx.deliveryExecutionAttempt.count({
              where: { companyId, deliveryId: item.id },
            });
            priorCountByDelivery.set(item.id, c);
          }
        }

        const attemptRows = eligible.map((item) => {
          const attemptNumber = (priorCountByDelivery.get(item.id) ?? 0) + 1;
          events.push({
            entityType: 'DELIVERY',
            entityId: item.id,
            type: 'DELIVERY_OUTCOME_RECORDED',
            message: `Attempt #${attemptNumber} recorded on plan ${ref}: Delivered.`,
            metadata: { loadPlanId, attemptNumber, outcome: 'DELIVERED', bulk: true },
          });
          return {
            companyId,
            deliveryId: item.id,
            loadPlanId,
            attemptNumber,
            outcome: 'DELIVERED' as const,
            reasonCode: null,
            reasonDetail: null,
            notes: clean.notes,
            occurredAt: clean.occurredAt,
            recordedAt: now,
            recordedByUserId: actor?.userId ?? null,
            recordedByLabel: actor?.label ?? null,
          };
        });

        try {
          if (typeof tx.deliveryExecutionAttempt.createMany === 'function') {
            await tx.deliveryExecutionAttempt.createMany({ data: attemptRows });
          } else {
            for (const row of attemptRows) {
              await tx.deliveryExecutionAttempt.create({ data: row });
            }
          }
        } catch (err) {
          if (isUniqueConstraintError(err)) {
            throw new ExecutionError(409, CONCURRENT_MODIFICATION);
          }
          throw err;
        }

        const trackingEvents: Parameters<typeof recordLifecycleTrackingEvents>[1] = eligible.map(
          (item) => ({
            companyId,
            deliveryId: item.id,
            eventType: 'DELIVERED',
            title: 'Delivered',
            description: 'Shipment delivered to destination.',
            locationLabel: item.deliveryAddress || null,
            createdByUserId: actor?.userId ?? null,
          })
        );
        await recordLifecycleTrackingEvents(tx, trackingEvents);

        await recordActivity(tx, companyId, actor, events);

        await recordAutomationEvents(
          tx as unknown as AutomationEventWriter,
          attemptRows.map((row, idx) => ({
            companyId,
            eventType: 'DELIVERY_OUTCOME_RECORDED' as const,
            entityType: 'DELIVERY' as const,
            entityId: row.deliveryId,
            dedupeKey: `DELIVERY_OUTCOME_RECORDED:${loadPlanId}:${row.deliveryId}:${row.attemptNumber}`,
            origin: 'USER' as const,
            actorUserId: actor?.userId ?? null,
            actorLabel: actor?.label ?? null,
            occurredAt: now,
            payload: {
              deliveryId: row.deliveryId,
              customerName: eligible[idx].customerName,
              loadPlanId,
              loadPlanRef: ref,
              attemptNumber: row.attemptNumber,
              outcome: 'DELIVERED',
              reasonCode: null,
              deliveryStatus: 'DELIVERED',
              bulk: true,
            },
          }))
        );
      }

      return {
        updatedIds,
        alreadyRecordedIds,
        skipped,
      };
    }, TX_OPTIONS);

    return { ok: true, data };
  } catch (err) {
    return runExecutionError(err);
  }
}

// ─── 3. Reconcile & Close Load Plan ──────────────────────────────────────────

/**
 * Shared transaction-level reconciliation & closure helper. Can be called directly
 * via `reconcileAndCloseLoadPlan()` or from `load-plan-service.ts` when completing
 * a DISPATCHED plan so both entry points enforce the exact same invariants.
 */
export async function executeReconciliationInTx(
  tx: AnyDb,
  companyId: string,
  loadPlanId: string,
  options: {
    notes?: string | null;
    actor?: ActivityActor | null;
    now?: Date;
  } = {}
): Promise<{
  summary: ReconciliationSummary;
  reconciledAt: Date;
}> {
  const now = options.now ?? new Date();
  const plan = await tx.loadPlan.findFirst({
    where: { id: loadPlanId, companyId },
    include: {
      items: {
        include: {
          delivery: {
            select: { id: true, companyId: true, customerName: true, status: true },
          },
        },
        orderBy: { sortOrder: 'asc' },
      },
      executionAttempts: true,
    },
  });

  if (!plan) {
    throw new ExecutionError(404, 'Load plan not found.');
  }
  if (plan.status === 'COMPLETED') {
    throw new ExecutionError(409, 'This load plan has already been reconciled and closed.');
  }
  if (plan.status !== 'DISPATCHED') {
    throw new ExecutionError(
      400,
      `Cannot reconcile a load plan in ${plan.status} status. Only DISPATCHED load plans can be reconciled and closed.`
    );
  }

  const validItems = (plan.items || [])
    .filter((i: { delivery?: { companyId: string } }) => i.delivery?.companyId === companyId)
    .map((i: { delivery: { id: string; customerName: string; status: string } }) => ({
      deliveryId: i.delivery.id,
      customerName: i.delivery.customerName,
      status: i.delivery.status,
    }));

  if (validItems.length !== (plan.items || []).length) {
    throw new ExecutionError(409, 'Load plan references deliveries outside the workspace.');
  }

  const attempts = (plan.executionAttempts || []).map((a: { deliveryId: string; outcome: string }) => ({
    deliveryId: a.deliveryId,
    outcome: a.outcome,
  }));

  const summary = computeReconciliationSummary(validItems, attempts);

  if (summary.awaitingOutcomeCount > 0) {
    const names = summary.unresolvedDeliveries
      .slice(0, 3)
      .map((d) => d.customerName)
      .join(', ');
    throw new ExecutionError(
      409,
      `Cannot close load plan: ${summary.awaitingOutcomeCount} ${summary.awaitingOutcomeCount === 1 ? 'delivery is' : 'deliveries are'} still awaiting an execution outcome (${names}${summary.awaitingOutcomeCount > 3 ? ', ...' : ''}). Record outcomes for every dispatched stop first.`,
      {
        summary,
        unresolvedDeliveries: summary.unresolvedDeliveries,
      }
    );
  }

  const updateData: Record<string, unknown> = {
    status: 'COMPLETED',
    reconciledAt: now,
    reconciledByUserId: options.actor?.userId ?? null,
    reconciliationSummary: summary as unknown as Prisma.InputJsonValue,
  };
  if (options.notes !== undefined) {
    updateData.notes = options.notes;
  }

  const guard = await tx.loadPlan.updateMany({
    where: { id: loadPlanId, companyId, status: 'DISPATCHED' },
    data: updateData,
  });
  if (guard.count !== 1) {
    throw new ExecutionError(409, CONCURRENT_MODIFICATION);
  }

  // Safely release truck & driver only if they are not actively dispatched on another plan
  let otherTruckPlans = 0;
  if (typeof tx.loadPlan.count === 'function') {
    otherTruckPlans = await tx.loadPlan.count({
      where: {
        companyId,
        truckId: plan.truckId,
        status: 'DISPATCHED',
        id: { not: loadPlanId },
      },
    });
  }
  if (otherTruckPlans === 0) {
    await tx.truck.updateMany({
      where: { id: plan.truckId, companyId, status: 'IN_USE' },
      data: { status: 'AVAILABLE' },
    });
  }

  if (plan.driverId) {
    let otherDriverPlans = 0;
    if (typeof tx.loadPlan.count === 'function') {
      otherDriverPlans = await tx.loadPlan.count({
        where: {
          companyId,
          driverId: plan.driverId,
          status: 'DISPATCHED',
          id: { not: loadPlanId },
        },
      });
    }
    if (otherDriverPlans === 0) {
      await tx.driver.updateMany({
        where: { id: plan.driverId, companyId, status: 'ON_TRIP' },
        data: { status: 'AVAILABLE' },
      });
    }
  }

  const parts: string[] = [];
  if (summary.deliveredCount > 0) parts.push(`${summary.deliveredCount} delivered`);
  if (summary.failedAttemptCount > 0) parts.push(`${summary.failedAttemptCount} failed attempt`);
  if (summary.returnedCount > 0) parts.push(`${summary.returnedCount} returned`);
  if (summary.notAttemptedCount > 0) parts.push(`${summary.notAttemptedCount} not attempted`);

  const ref = planRef(loadPlanId);
  await recordActivity(tx, companyId, options.actor, [
    {
      entityType: 'LOAD_PLAN',
      entityId: loadPlanId,
      type: 'LOAD_PLAN_COMPLETED',
      message: `Plan ${ref} reconciled and closed (${parts.join(', ') || '0 stops'}); truck and driver released.`,
      metadata: {
        reconciliationSummary: summary,
      },
    },
  ]);

  const attemptByDeliveryId = new Map<string, { outcome: string; reasonCode?: string | null }>(
    (plan.executionAttempts || []).map((a: { deliveryId: string; outcome: string; reasonCode?: string | null }) => [
      a.deliveryId,
      a,
    ])
  );
  await recordAutomationEvent(tx as unknown as AutomationEventWriter, {
    companyId,
    eventType: 'LOAD_RECONCILED',
    entityType: 'LOAD_PLAN',
    entityId: loadPlanId,
    dedupeKey: `LOAD_RECONCILED:${loadPlanId}`,
    origin: 'USER',
    actorUserId: options.actor?.userId ?? null,
    actorLabel: options.actor?.label ?? null,
    occurredAt: now,
    payload: {
      loadPlanId,
      loadPlanRef: ref,
      planDate: plan.date ? new Date(plan.date).toISOString().slice(0, 10) : now.toISOString().slice(0, 10),
      totalDeliveries: summary.totalDispatched,
      deliveredCount: summary.deliveredCount,
      failedAttemptCount: summary.failedAttemptCount,
      returnedCount: summary.returnedCount,
      notAttemptedCount: summary.notAttemptedCount,
      unsuccessfulCount: summary.unsuccessfulCount,
      hasUnsuccessful: summary.unsuccessfulCount > 0,
      unsuccessfulDeliveries: validItems
        .filter((v: { status: string }) => v.status === 'FAILED' || v.status === 'RETURNED')
        .slice(0, 20)
        .map((v: { deliveryId: string; customerName: string; status: string }) => {
          const att = attemptByDeliveryId.get(v.deliveryId);
          const rc = att?.reasonCode;
          return {
            deliveryId: v.deliveryId,
            customerName: v.customerName,
            status: v.status,
            reasonLabel: rc && rc in FAILURE_REASON_META ? FAILURE_REASON_META[rc as FailureReasonValue].label : null,
          };
        }),
    },
  });

  return { summary, reconciledAt: now };
}

export async function reconcileAndCloseLoadPlan(
  db: AnyDb,
  companyId: string,
  loadPlanId: string,
  input: { notes?: unknown } = {},
  actor?: ActivityActor | null,
  options?: { now?: Date }
): Promise<
  ExecutionServiceResult<{
    loadPlanId: string;
    status: 'COMPLETED';
    reconciledAt: string;
    summary: ReconciliationSummary;
  }>
> {
  if (!isValidUuid(loadPlanId)) {
    return { ok: false, status: 400, error: 'Invalid load plan ID format.' };
  }
  if (input.notes !== undefined && input.notes !== null && typeof input.notes !== 'string') {
    return { ok: false, status: 400, error: 'Notes must be a string.' };
  }
  const cleanNotes =
    input.notes === undefined
      ? undefined
      : input.notes === null
        ? null
        : sanitizeText(input.notes, 1000);

  try {
    const result = await db.$transaction(async (tx: AnyDb) => {
      return executeReconciliationInTx(tx, companyId, loadPlanId, {
        notes: cleanNotes,
        actor,
        now: options?.now,
      });
    }, TX_OPTIONS);

    return {
      ok: true,
      data: {
        loadPlanId,
        status: 'COMPLETED',
        reconciledAt: result.reconciledAt.toISOString(),
        summary: result.summary,
      },
    };
  } catch (err) {
    return runExecutionError(err);
  }
}

// ─── 4. Recovery After Unsuccessful Execution ────────────────────────────────

export interface RecoverDeliveryInput {
  action?: unknown;
  acknowledgeReturnReview?: unknown;
  scheduledDate?: unknown;
  notes?: unknown;
}

export async function recoverDeliveryAfterFailure(
  db: AnyDb,
  companyId: string,
  deliveryId: string,
  input: RecoverDeliveryInput,
  actor?: ActivityActor | null
): Promise<
  ExecutionServiceResult<{
    deliveryId: string;
    previousStatus: string;
    status: 'PENDING' | 'CANCELLED';
    scheduledDate: string | null;
  }>
> {
  if (!isValidUuid(deliveryId)) {
    return { ok: false, status: 400, error: 'Invalid delivery ID format.' };
  }
  if (
    typeof input.action !== 'string' ||
    !(RECOVERY_ACTIONS as readonly string[]).includes(input.action)
  ) {
    return {
      ok: false,
      status: 400,
      error: `Invalid recovery action. Must be one of: ${RECOVERY_ACTIONS.join(', ')}.`,
    };
  }
  const action = input.action as RecoveryActionValue;

  let nextScheduledDate: Date | null | undefined = undefined;
  if (input.scheduledDate !== undefined) {
    if (input.scheduledDate === null || input.scheduledDate === '') {
      nextScheduledDate = null;
    } else if (typeof input.scheduledDate === 'string' || input.scheduledDate instanceof Date) {
      const parsed = new Date(input.scheduledDate);
      if (isNaN(parsed.getTime())) {
        return { ok: false, status: 400, error: 'Invalid scheduledDate format.' };
      }
      nextScheduledDate = parsed;
    } else {
      return { ok: false, status: 400, error: 'Invalid scheduledDate format.' };
    }
  }

  if (input.notes !== undefined && input.notes !== null && typeof input.notes !== 'string') {
    return { ok: false, error: 'Notes must be a string.', status: 400 };
  }
  const cleanNotes =
    input.notes === undefined
      ? undefined
      : input.notes === null
        ? null
        : sanitizeText(input.notes, 1000);

  try {
    const data = await db.$transaction(async (tx: AnyDb) => {
      const delivery = await tx.delivery.findFirst({
        where: { id: deliveryId, companyId },
        include: {
          loadPlanItems: {
            include: {
              loadPlan: {
                select: { id: true, status: true },
              },
            },
          },
          executionAttempts: {
            orderBy: { attemptNumber: 'desc' },
            take: 1,
          },
        },
      });

      if (!delivery) {
        throw new ExecutionError(404, 'Delivery not found.');
      }

      const activePlans = (delivery.loadPlanItems || []).filter(
        (i: { loadPlan?: { status: string } }) =>
          i.loadPlan && ['DRAFT', 'READY', 'DISPATCHED'].includes(i.loadPlan.status)
      );

      const latestAttempt = (delivery.executionAttempts?.[0] ?? null) as
        | { attemptNumber: number; outcome: string; reasonCode: string | null }
        | null;

      const eligibility = evaluateDeliveryRecoveryEligibility({
        status: delivery.status,
        isArchived: delivery.isArchived,
        activePlanCount: activePlans.length,
        latestAttempt,
      });

      if (!eligibility.canRecover) {
        throw new ExecutionError(409, eligibility.blockedReason || 'Delivery cannot be recovered.');
      }

      if (action === 'reopen_for_replanning') {
        if (eligibility.requiresReview && input.acknowledgeReturnReview !== true) {
          throw new ExecutionError(
            409,
            'This returned or damaged shipment requires manual review confirmation before re-planning.'
          );
        }

        const updatePayload: Record<string, unknown> = { status: 'PENDING' };
        if (nextScheduledDate !== undefined) {
          updatePayload.scheduledDate = nextScheduledDate;
        }
        if (cleanNotes !== undefined) {
          updatePayload.notes = cleanNotes;
        }

        const guard = await tx.delivery.updateMany({
          where: { id: deliveryId, companyId, status: delivery.status },
          data: updatePayload,
        });
        if (guard.count !== 1) {
          throw new ExecutionError(409, CONCURRENT_MODIFICATION);
        }

        await recordActivity(tx, companyId, actor, [
          {
            entityType: 'DELIVERY',
            entityId: deliveryId,
            type: 'DELIVERY_REOPENED_FOR_REPLANNING',
            message: `Delivery for ${delivery.customerName} reopened from ${delivery.status} to PENDING for re-planning${nextScheduledDate ? ` (target date updated)` : ''}.`,
            metadata: {
              previousStatus: delivery.status,
              attemptCountPreserved: latestAttempt?.attemptNumber ?? 0,
              acknowledgedReview: eligibility.requiresReview ? true : undefined,
            },
          },
        ]);

        await recordLifecycleTrackingEvent(tx, {
          companyId,
          deliveryId,
          eventType: 'DELIVERY_REOPENED',
          title: 'Queued for Re-dispatch',
          description: nextScheduledDate
            ? 'Shipment has been rescheduled for dispatch planning.'
            : 'Shipment has been cleared for follow-up dispatch planning. Further updates will follow.',
          createdByUserId: actor?.userId ?? null,
        });

        const finalDate =
          nextScheduledDate !== undefined ? nextScheduledDate : delivery.scheduledDate;

        return {
          deliveryId,
          previousStatus: delivery.status,
          status: 'PENDING' as const,
          scheduledDate: finalDate ? new Date(finalDate).toISOString() : null,
        };
      }

      // action === 'cancel'
      const cancelPayload: Record<string, unknown> = { status: 'CANCELLED' };
      if (cleanNotes !== undefined) {
        cancelPayload.notes = cleanNotes;
      }

      const guard = await tx.delivery.updateMany({
        where: { id: deliveryId, companyId, status: delivery.status },
        data: cancelPayload,
      });
      if (guard.count !== 1) {
        throw new ExecutionError(409, CONCURRENT_MODIFICATION);
      }

      await recordActivity(tx, companyId, actor, [
        {
          entityType: 'DELIVERY',
          entityId: deliveryId,
          type: 'DELIVERY_CANCELLED',
          message: `Delivery for ${delivery.customerName} cancelled after ${delivery.status.toLowerCase()} execution outcome.`,
          metadata: {
            previousStatus: delivery.status,
          },
        },
      ]);

      await recordLifecycleTrackingEvent(tx, {
        companyId,
        deliveryId,
        eventType: 'DELIVERY_CANCELLED',
        title: 'Shipment Cancelled',
        description: 'This delivery order has been cancelled.',
        createdByUserId: actor?.userId ?? null,
      });

      return {
        deliveryId,
        previousStatus: delivery.status,
        status: 'CANCELLED' as const,
        scheduledDate: delivery.scheduledDate
          ? new Date(delivery.scheduledDate).toISOString()
          : null,
      };
    }, TX_OPTIONS);

    return { ok: true, data };
  } catch (err) {
    return runExecutionError(err);
  }
}
