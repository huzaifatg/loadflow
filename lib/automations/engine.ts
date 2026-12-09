// ─── Sprint 22 Automation Execution Engine ───────────────────────────────────
// Lease-claimed event dispatching & execution engine with:
//   - DB-enforced execution & per-step idempotency
//   - Safe lease claiming + abandonment recovery + stale worker guards
//   - Revision pinning (`activeRevisionId`) + `activatedAt` cutoff
//   - Loop prevention (`origin === 'AUTOMATION'` ignored)
//   - Bounded batch + wall-clock runtime + exponential transient retries
//   - Strict tenant, subscription, and demo workspace enforcement

import { addMilliseconds, addSeconds } from 'date-fns';
import { Prisma } from '@prisma/client';
import { isWorkspaceAccessibleForSubscription } from '@/lib/services/subscription';
import { recordActivity } from '@/lib/services/activity';
import { AUTOMATION_LIMITS } from './limits';
import { evaluateWorkflowConditions } from './conditions';
import { resolveActionHandler } from './handlers';
import { validateWorkflowDefinition, normalizeWorkflowDefinition, utf8ByteSize } from './validation';
import type { ActionOutputPayload, WorkflowDefinitionV1 } from './types';

export interface ProcessEventsResult {
  eventsClaimed: number;
  executionsCreated: number;
  ignoredOriginCount: number;
  skippedWorkspaceCount: number;
}

export interface ProcessExecutionsResult {
  executionsClaimed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  retried: number;
  cancelled: number;
}

const STALE_LEASE_ERROR = 'Worker claim lease expired or lost.';

export function sanitizeAutomationError(err: unknown): string {
  let raw = err instanceof Error ? err.message : String(err ?? 'Execution failed.');
  raw = raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted-url]')
    .replace(/https?:\/\/[^\s@]+@[^\s]+/gi, '[redacted-url]')
    .replace(/[A-Za-z]:\\[^\s"']+/g, '[path]')
    .replace(/\/(?:Users|home|var|srv|app|tmp)\/[^\s"']+/g, '[path]')
    .replace(/(?:bearer|password|secret|token)\s*[:=]\s*\S+/gi, '[redacted]')
    .replace(/\s+at\s+[\s\S]*/g, '')
    .trim();
  if (!raw) return 'Automation step failed unexpectedly.';
  return raw.slice(0, 240);
}

export function classifyExecutionError(err: unknown): 'transient' | 'permanent' {
  const code = (err as { code?: unknown } | null)?.code;
  if (
    typeof code === 'string' &&
    ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED'].includes(
      code
    )
  ) {
    return 'transient';
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  if (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('connection terminated') ||
    msg.includes('econnreset') ||
    msg.includes('pooler') ||
    msg.includes('too many connections')
  ) {
    return 'transient';
  }
  return 'permanent';
}

function makeWorkerId(): string {
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function boundOutputPayload(payload: ActionOutputPayload): Prisma.InputJsonValue {
  if (utf8ByteSize(payload) <= AUTOMATION_LIMITS.MAX_OUTPUT_PAYLOAD_BYTES) {
    return payload as unknown as Prisma.InputJsonValue;
  }
  if (payload.kind === 'LOAD_PROPOSAL') {
    return {
      ...payload,
      plans: payload.plans.slice(0, 5).map((p) => ({
        ...p,
        deliveries: p.deliveries.slice(0, 15),
      })),
      unassigned: payload.unassigned.slice(0, 15),
    } as unknown as Prisma.InputJsonValue;
  }
  return payload as unknown as Prisma.InputJsonValue;
}

// ─── Stage 1: Match Pending Outbox Events to Active Automations ──────────────

export async function processAutomationEvents(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  options?: {
    workerId?: string;
    now?: Date;
    maxEvents?: number;
    maxRuntimeMs?: number;
  }
): Promise<ProcessEventsResult> {
  const now = options?.now ?? new Date();
  const startedAtMs = Date.now();
  const maxRuntimeMs = options?.maxRuntimeMs ?? AUTOMATION_LIMITS.PROCESSOR_MAX_RUNTIME_MS;
  const maxEvents = Math.min(
    options?.maxEvents ?? AUTOMATION_LIMITS.PROCESSOR_MAX_EVENTS_PER_RUN,
    AUTOMATION_LIMITS.PROCESSOR_MAX_EVENTS_PER_RUN
  );
  const workerId = options?.workerId ?? makeWorkerId();
  const leaseExpiresAt = addMilliseconds(now, AUTOMATION_LIMITS.PROCESSOR_LEASE_DURATION_MS);

  const candidates = (await db.automationEvent.findMany({
    where: {
      OR: [
        { status: 'PENDING' },
        {
          status: 'PROCESSING',
          leaseExpiresAt: { lt: now },
          attemptCount: { lt: 5 },
        },
      ],
    },
    orderBy: { occurredAt: 'asc' },
    take: maxEvents,
    select: { id: true },
  })) as { id: string }[];

  let eventsClaimed = 0;
  let executionsCreated = 0;
  let ignoredOriginCount = 0;
  let skippedWorkspaceCount = 0;

  for (const cand of candidates) {
    if (Date.now() - startedAtMs >= maxRuntimeMs) break;

    const claim = await db.automationEvent.updateMany({
      where: {
        id: cand.id,
        OR: [
          { status: 'PENDING' },
          { status: 'PROCESSING', leaseExpiresAt: { lt: now } },
        ],
      },
      data: {
        status: 'PROCESSING',
        claimedBy: workerId,
        claimedAt: now,
        leaseExpiresAt,
        attemptCount: { increment: 1 },
      },
    });
    if (claim.count !== 1) continue;
    eventsClaimed++;

    let claimedAttemptCount = 1;
    try {
      const event = await db.automationEvent.findFirst({
        where: { id: cand.id, claimedBy: workerId },
        include: {
          company: {
            select: { id: true, isDemo: true, subscriptionStatus: true },
          },
        },
      });
      if (!event) continue;
      claimedAttemptCount = Number(event.attemptCount ?? 1);

      if (event.origin === 'AUTOMATION') {
        ignoredOriginCount++;
        await db.automationEvent.updateMany({
          where: { id: event.id, claimedBy: workerId },
          data: {
            status: 'PROCESSED',
            processedAt: now,
            claimedBy: null,
            leaseExpiresAt: null,
            errorMessage: 'Ignored automation-origin event to prevent loops.',
          },
        });
        continue;
      }

      if (
        !event.company ||
        event.company.isDemo === true ||
        !isWorkspaceAccessibleForSubscription(event.company.subscriptionStatus)
      ) {
        skippedWorkspaceCount++;
        await db.automationEvent.updateMany({
          where: { id: event.id, claimedBy: workerId },
          data: {
            status: 'PROCESSED',
            processedAt: now,
            claimedBy: null,
            leaseExpiresAt: null,
            errorMessage: 'Skipped demo or inactive subscription workspace.',
          },
        });
        continue;
      }

      const activeAutomations = (await db.automation.findMany({
        where: {
          companyId: event.companyId,
          status: 'ACTIVE',
          triggerType: event.eventType,
          activeRevisionId: { not: null },
          OR: [{ activatedAt: null }, { activatedAt: { lte: event.occurredAt } }],
        },
        take: AUTOMATION_LIMITS.MAX_ACTIVE_AUTOMATIONS_PER_COMPANY,
        select: {
          id: true,
          activeRevisionId: true,
          triggerType: true,
        },
      })) as { id: string; activeRevisionId: string | null; triggerType: string }[];

      const revisionIds = activeAutomations
        .map((a) => a.activeRevisionId)
        .filter((id): id is string => Boolean(id));

      const revisions =
        revisionIds.length > 0
          ? ((await db.automationRevision.findMany({
              where: { id: { in: revisionIds }, companyId: event.companyId },
              select: { id: true, humanSummary: true },
            })) as { id: string; humanSummary: string }[])
          : [];
      const revSummaryById = new Map(revisions.map((r) => [r.id, r.humanSummary]));

      const executionRows: Prisma.AutomationExecutionCreateManyInput[] = [];
      for (const auto of activeAutomations) {
        if (!auto.activeRevisionId) continue;
        const summary = revSummaryById.get(auto.activeRevisionId) ?? 'Workflow run';
        executionRows.push({
          companyId: event.companyId,
          automationId: auto.id,
          revisionId: auto.activeRevisionId,
          eventId: event.id,
          triggerType: event.eventType,
          status: 'QUEUED',
          humanSummary: summary,
          maxRetries: AUTOMATION_LIMITS.EXECUTION_MAX_RETRIES,
          nextRetryAt: now,
        });
      }

      if (executionRows.length > 0) {
        if (typeof db.automationExecution.createMany === 'function') {
          const created = await db.automationExecution.createMany({
            data: executionRows,
            skipDuplicates: true,
          });
          executionsCreated += created?.count ?? 0;
        } else {
          for (const row of executionRows) {
            try {
              await db.automationExecution.create({ data: row });
              executionsCreated++;
            } catch (err: unknown) {
              if ((err as { code?: string } | null)?.code !== 'P2002') throw err;
            }
          }
        }
      }

      await db.automationEvent.updateMany({
        where: { id: event.id, claimedBy: workerId },
        data: {
          status: 'PROCESSED',
          processedAt: now,
          claimedBy: null,
          leaseExpiresAt: null,
          errorMessage: null,
        },
      });
    } catch (err) {
      const sanitized = sanitizeAutomationError(err);
      const isTransient = classifyExecutionError(err) === 'transient';
      await db.automationEvent.updateMany({
        where: { id: cand.id, claimedBy: workerId },
        data: {
          status: isTransient && claimedAttemptCount < 5 ? 'PENDING' : 'FAILED',
          claimedBy: null,
          leaseExpiresAt: null,
          errorMessage: isTransient && claimedAttemptCount < 5 ? `${sanitized} (Retrying dispatch)` : sanitized,
        },
      });
    }
  }

  return {
    eventsClaimed,
    executionsCreated,
    ignoredOriginCount,
    skippedWorkspaceCount,
  };
}

// ─── Stage 2: Execute Queued & Recoverable Automation Runs ───────────────────

export async function processAutomationExecutions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  options?: {
    workerId?: string;
    now?: Date;
    maxExecutions?: number;
    maxRuntimeMs?: number;
  }
): Promise<ProcessExecutionsResult> {
  const now = options?.now ?? new Date();
  const startedAtMs = Date.now();
  const maxRuntimeMs = options?.maxRuntimeMs ?? AUTOMATION_LIMITS.PROCESSOR_MAX_RUNTIME_MS;
  const maxExecutions = Math.min(
    options?.maxExecutions ?? AUTOMATION_LIMITS.PROCESSOR_MAX_EXECUTIONS_PER_RUN,
    AUTOMATION_LIMITS.PROCESSOR_MAX_EXECUTIONS_PER_RUN
  );
  const workerId = options?.workerId ?? makeWorkerId();
  const leaseExpiresAt = addMilliseconds(now, AUTOMATION_LIMITS.PROCESSOR_LEASE_DURATION_MS);

  const candidates = (await db.automationExecution.findMany({
    where: {
      OR: [
        { status: 'QUEUED', nextRetryAt: { lte: now } },
        { status: 'RUNNING', leaseExpiresAt: { lt: now } },
      ],
    },
    orderBy: [{ nextRetryAt: 'asc' }, { createdAt: 'asc' }],
    take: maxExecutions,
    select: { id: true },
  })) as { id: string }[];

  let executionsClaimed = 0;
  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  let retried = 0;
  let cancelled = 0;

  for (const cand of candidates) {
    if (Date.now() - startedAtMs >= maxRuntimeMs) break;

    const claim = await db.automationExecution.updateMany({
      where: {
        id: cand.id,
        OR: [
          { status: 'QUEUED', nextRetryAt: { lte: now } },
          { status: 'RUNNING', leaseExpiresAt: { lt: now } },
        ],
      },
      data: {
        status: 'RUNNING',
        claimedBy: workerId,
        leaseExpiresAt,
        startedAt: now,
      },
    });
    if (claim.count !== 1) continue;
    executionsClaimed++;

    const exec = await db.automationExecution.findFirst({
      where: { id: cand.id, claimedBy: workerId },
      include: {
        company: { select: { id: true, isDemo: true, subscriptionStatus: true } },
        automation: {
          select: { id: true, name: true, status: true, createdByUserId: true },
        },
        revision: { select: { id: true, triggerType: true, definition: true, humanSummary: true } },
        event: true,
        actionRuns: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!exec) continue;

    // 1. Security / lifecycle cutoff check
    if (
      !exec.company ||
      exec.company.isDemo === true ||
      !isWorkspaceAccessibleForSubscription(exec.company.subscriptionStatus) ||
      !exec.automation ||
      exec.automation.status !== 'ACTIVE'
    ) {
      await db.automationExecution.updateMany({
        where: { id: exec.id, companyId: exec.companyId, claimedBy: workerId },
        data: {
          status: 'CANCELLED',
          claimedBy: null,
          leaseExpiresAt: null,
          completedAt: now,
          errorMessage:
            exec.automation?.status !== 'ACTIVE'
              ? 'Automation was paused or archived before execution finished.'
              : 'Workspace is demo-restricted or inactive.',
        },
      });
      cancelled++;
      continue;
    }

    // 2. Validate pinned revision definition strictly as untrusted data
    const validation = validateWorkflowDefinition(exec.revision?.definition);
    if (!validation.valid) {
      await finalizePermanentFailure(
        db,
        exec,
        workerId,
        now,
        `Invalid persisted workflow definition: ${validation.issues[0]?.message ?? 'schema mismatch'}`
      );
      failed++;
      continue;
    }
    const def: WorkflowDefinitionV1 = normalizeWorkflowDefinition(
      exec.revision.definition as WorkflowDefinitionV1
    );
    const payload = (exec.event?.payload as Record<string, unknown> | null) ?? {};

    // 3. Evaluate conditions (AND logic; unmet -> clean SKIPPED outcome)
    let conditionEval;
    try {
      conditionEval = await evaluateWorkflowConditions(
        {
          db,
          companyId: exec.companyId,
          payload,
          now: exec.event?.occurredAt ? new Date(exec.event.occurredAt) : now,
        },
        def.conditions
      );
    } catch (err) {
      const outcome = await handleExecutionError(db, exec, workerId, now, err);
      if (outcome === 'retried') retried++;
      else if (outcome === 'failed') failed++;
      continue;
    }

    if (!conditionEval.allPassed) {
      const unmet = conditionEval.results.find((r) => !r.passed);
      const skipMsg = unmet?.explanation ?? 'Conditions were not met.';
      const finalized = await db.automationExecution.updateMany({
        where: {
          id: exec.id,
          companyId: exec.companyId,
          claimedBy: workerId,
          status: 'RUNNING',
        },
        data: {
          status: 'SKIPPED',
          conditionResults: conditionEval.results as unknown as Prisma.InputJsonValue,
          outputSummary: skipMsg,
          errorMessage: null,
          claimedBy: null,
          leaseExpiresAt: null,
          completedAt: now,
        },
      });
      if (finalized.count === 1) {
        await db.automation.updateMany({
          where: { id: exec.automationId, companyId: exec.companyId },
          data: { lastExecutedAt: now, lastExecutionStatus: 'SKIPPED' },
        });
        skipped++;
      }
      continue;
    }

    // 4. Execute ordered action steps idempotently
    const priorRuns = new Map<string, { status: string; summary: string | null }>(
      (exec.actionRuns ?? []).map((r: { stepId: string; status: string; summary: string | null }) => [
        r.stepId,
        r,
      ])
    );
    const stepSummaries: string[] = [];
    let currentStepId: string | null = null;
    let currentStepSort = 0;
    let currentActionType = '';

    try {
      for (let idx = 0; idx < def.actions.length; idx++) {
        const actionNode = def.actions[idx];
        currentStepId = actionNode.id;
        currentStepSort = idx;
        currentActionType = actionNode.type;

        const existingStep = priorRuns.get(actionNode.id);
        if (existingStep?.status === 'SUCCEEDED') {
          if (existingStep.summary) stepSummaries.push(existingStep.summary);
          continue;
        }

        const handler = resolveActionHandler(actionNode.type);
        if (!handler) {
          throw new Error(`Unsupported action "${actionNode.type}".`);
        }

        const actionRes = await handler({
          db,
          companyId: exec.companyId,
          automationId: exec.automationId,
          automationName: exec.automation.name,
          executionId: exec.id,
          triggerType: exec.triggerType,
          entityType: exec.event.entityType,
          entityId: exec.event.entityId,
          payload,
          occurredAt: exec.event?.occurredAt ? new Date(exec.event.occurredAt) : now,
          dryRun: false,
          actionNode,
          now,
        });

        // Persist step result + any internal activity atomically while verifying lease ownership
        await db.$transaction(async (tx: typeof db) => {
          const leaseOwned = await tx.automationExecution.findFirst({
            where: {
              id: exec.id,
              companyId: exec.companyId,
              claimedBy: workerId,
              status: 'RUNNING',
            },
            select: { id: true },
          });
          if (!leaseOwned) {
            throw new Error(STALE_LEASE_ERROR);
          }

          const existingInTx = await tx.automationActionExecution.findFirst({
            where: { executionId: exec.id, stepId: actionNode.id },
            select: { id: true, status: true },
          });
          if (existingInTx?.status === 'SUCCEEDED') {
            return;
          }

          const boundedPayload = actionRes.outputPayload
            ? boundOutputPayload(actionRes.outputPayload)
            : Prisma.JsonNull;

          if (existingInTx) {
            await tx.automationActionExecution.updateMany({
              where: {
                id: existingInTx.id,
                executionId: exec.id,
                status: { not: 'SUCCEEDED' },
              },
              data: {
                status: 'SUCCEEDED',
                summary: actionRes.summary,
                outputType: actionRes.outputType ?? null,
                outputPayload: boundedPayload,
                targetHref: actionRes.targetHref ?? null,
                errorMessage: null,
                completedAt: now,
              },
            });
          } else {
            await tx.automationActionExecution.create({
              data: {
                companyId: exec.companyId,
                executionId: exec.id,
                stepId: actionNode.id,
                sortOrder: idx,
                actionType: actionNode.type,
                status: 'SUCCEEDED',
                summary: actionRes.summary,
                outputType: actionRes.outputType ?? null,
                outputPayload: boundedPayload,
                targetHref: actionRes.targetHref ?? null,
                errorMessage: null,
                completedAt: now,
              },
            });
          }

          if (actionRes.activityToRecord) {
            await recordActivity(
              tx,
              exec.companyId,
              {
                userId: exec.event.actorUserId ?? exec.automation.createdByUserId ?? exec.companyId,
                label: 'LoadFlow Studio',
              },
              [actionRes.activityToRecord]
            );
          }
        });

        stepSummaries.push(actionRes.summary);
      }

      const finalized = await db.automationExecution.updateMany({
        where: {
          id: exec.id,
          companyId: exec.companyId,
          claimedBy: workerId,
          status: 'RUNNING',
        },
        data: {
          status: 'SUCCEEDED',
          conditionResults: conditionEval.results as unknown as Prisma.InputJsonValue,
          outputSummary: stepSummaries.join(' ').slice(0, 500) || 'Automation completed.',
          errorMessage: null,
          claimedBy: null,
          leaseExpiresAt: null,
          completedAt: now,
        },
      });
      if (finalized.count === 1) {
        await db.automation.updateMany({
          where: { id: exec.automationId, companyId: exec.companyId },
          data: { lastExecutedAt: now, lastExecutionStatus: 'SUCCEEDED' },
        });
        succeeded++;
      }
    } catch (err) {
      if (err instanceof Error && err.message === STALE_LEASE_ERROR) {
        continue;
      }
      const sanitized = sanitizeAutomationError(err);
      if (currentStepId) {
        await persistFailedActionStep(
          db,
          exec.companyId,
          exec.id,
          currentStepId,
          currentStepSort,
          currentActionType,
          sanitized
        ).catch(() => null);
      }
      const outcome = await handleExecutionError(db, exec, workerId, now, err, conditionEval.results);
      if (outcome === 'retried') retried++;
      else if (outcome === 'failed') failed++;
    }
  }

  return {
    executionsClaimed,
    succeeded,
    skipped,
    failed,
    retried,
    cancelled,
  };
}

async function persistFailedActionStep(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  executionId: string,
  stepId: string,
  sortOrder: number,
  actionType: string,
  errorMessage: string
) {
  const existing = await db.automationActionExecution.findFirst({
    where: { executionId, stepId },
    select: { id: true, status: true },
  });
  if (existing?.status === 'SUCCEEDED') return;
  if (existing) {
    await db.automationActionExecution.updateMany({
      where: { id: existing.id, executionId, status: { not: 'SUCCEEDED' } },
      data: { status: 'FAILED', errorMessage },
    });
  } else {
    await db.automationActionExecution.create({
      data: {
        companyId,
        executionId,
        stepId,
        sortOrder,
        actionType,
        status: 'FAILED',
        errorMessage,
      },
    });
  }
}

async function finalizePermanentFailure(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  exec: { id: string; companyId: string; automationId: string },
  workerId: string,
  now: Date,
  errorMessage: string,
  conditionResults?: unknown
) {
  const res = await db.automationExecution.updateMany({
    where: { id: exec.id, companyId: exec.companyId, claimedBy: workerId, status: 'RUNNING' },
    data: {
      status: 'FAILED',
      ...(conditionResults ? { conditionResults } : {}),
      errorMessage,
      claimedBy: null,
      leaseExpiresAt: null,
      completedAt: now,
    },
  });
  if (res.count === 1) {
    await db.automation.updateMany({
      where: { id: exec.automationId, companyId: exec.companyId },
      data: { lastExecutedAt: now, lastExecutionStatus: 'FAILED' },
    });
  }
}

async function handleExecutionError(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  exec: { id: string; companyId: string; automationId: string; retryCount: number; maxRetries: number },
  workerId: string,
  now: Date,
  err: unknown,
  conditionResults?: unknown
): Promise<'retried' | 'failed' | 'stale'> {
  const sanitized = sanitizeAutomationError(err);
  const kind = classifyExecutionError(err);

  if (kind === 'transient' && exec.retryCount < exec.maxRetries) {
    const backoffSeconds = AUTOMATION_LIMITS.RETRY_BACKOFF_BASE_SECONDS * Math.pow(4, exec.retryCount);
    const nextRetryAt = addSeconds(now, backoffSeconds);
    const res = await db.automationExecution.updateMany({
      where: { id: exec.id, companyId: exec.companyId, claimedBy: workerId, status: 'RUNNING' },
      data: {
        status: 'QUEUED',
        ...(conditionResults ? { conditionResults } : {}),
        retryCount: { increment: 1 },
        nextRetryAt,
        errorMessage: `${sanitized} (Retry scheduled)`,
        claimedBy: null,
        leaseExpiresAt: null,
      },
    });
    return res.count === 1 ? 'retried' : 'stale';
  }

  await finalizePermanentFailure(db, exec, workerId, now, sanitized, conditionResults);
  return 'failed';
}
