// ─── Sprint 22 Company-Scoped Automation CRUD, Revision & History Service ────
// Enforces company isolation, draft/active revision separation, limits, and
// safe retry invariants for REST handlers and Server Components.

import { isValidUuid } from '@/lib/security/constants';
import { Prisma } from '@prisma/client';
import { AUTOMATION_LIMITS } from './limits';
import { generateHumanSummary } from './summary';
import { normalizeWorkflowDefinition, validateWorkflowDefinition } from './validation';
import type { WorkflowDefinitionV1 } from './types';

export type AutomationServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; issues?: { path: string; message: string }[] };

function parseNameAndDescription(rawName: unknown, rawDesc: unknown): AutomationServiceResult<{
  name: string;
  description: string | null;
}> {
  if (typeof rawName !== 'string' || rawName.trim().length < 2) {
    return { ok: false, status: 400, error: 'Automation name must be at least 2 characters.' };
  }
  const name = rawName.trim();
  if (name.length > AUTOMATION_LIMITS.MAX_NAME_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Automation name must be <= ${AUTOMATION_LIMITS.MAX_NAME_LENGTH} characters.`,
    };
  }
  let description: string | null = null;
  if (typeof rawDesc === 'string' && rawDesc.trim().length > 0) {
    description = rawDesc.trim().slice(0, AUTOMATION_LIMITS.MAX_DESCRIPTION_LENGTH);
  }
  return { ok: true, data: { name, description } };
}

export async function listAutomations(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string
) {
  const automations = await db.automation.findMany({
    where: { companyId, status: { not: 'ARCHIVED' } },
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    take: AUTOMATION_LIMITS.MAX_TOTAL_AUTOMATIONS_PER_COMPANY,
    include: {
      revisions: {
        orderBy: { versionNumber: 'desc' },
        take: 4,
      },
      _count: {
        select: { executions: true },
      },
    },
  });

  return automations.map((a: Record<string, unknown>) => {
    const revisions = (a.revisions as { id: string; humanSummary: string; isPublished: boolean; versionNumber: number; definition: unknown }[]) ?? [];
    const activeRev = revisions.find((r) => r.id === a.activeRevisionId) ?? null;
    const draftRev = revisions.find((r) => r.id === a.draftRevisionId) ?? revisions[0] ?? null;
    return {
      ...a,
      humanSummary: (draftRev ?? activeRev)?.humanSummary ?? '',
      hasUnpublishedChanges: Boolean(a.activeRevisionId && a.draftRevisionId && a.activeRevisionId !== a.draftRevisionId),
      activeRevision: activeRev,
      draftRevision: draftRev,
    };
  });
}

export async function getAutomationDetail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }

  const automation = await db.automation.findFirst({
    where: { id: automationId, companyId },
    include: {
      revisions: {
        orderBy: { versionNumber: 'desc' },
        take: 10,
      },
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          actionRuns: { orderBy: { sortOrder: 'asc' } },
          event: {
            select: { id: true, eventType: true, entityType: true, entityId: true, occurredAt: true, payload: true },
          },
        },
      },
    },
  });

  if (!automation) {
    return { ok: false, status: 404, error: 'Automation not found.' };
  }

  const revisions = (automation.revisions as { id: string; humanSummary: string }[]) ?? [];
  const activeRevision = revisions.find((r) => r.id === automation.activeRevisionId) ?? null;
  const draftRevision = revisions.find((r) => r.id === automation.draftRevisionId) ?? revisions[0] ?? null;

  return {
    ok: true,
    data: {
      ...automation,
      activeRevision,
      draftRevision,
      humanSummary: (draftRevision ?? activeRevision)?.humanSummary ?? '',
      hasUnpublishedChanges: Boolean(
        automation.activeRevisionId &&
          automation.draftRevisionId &&
          automation.activeRevisionId !== automation.draftRevisionId
      ),
    },
  };
}

export async function createAutomation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  userId: string | null,
  input: {
    name?: unknown;
    description?: unknown;
    templateKey?: unknown;
    definition?: unknown;
  }
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  const meta = parseNameAndDescription(input.name, input.description);
  if (!meta.ok) return meta;

  const val = validateWorkflowDefinition(input.definition);
  if (!val.valid) {
    return {
      ok: false,
      status: 400,
      error: val.issues[0]?.message ?? 'Invalid workflow definition.',
      issues: val.issues,
    };
  }
  const normalized = normalizeWorkflowDefinition(input.definition as WorkflowDefinitionV1);
  const humanSummary = generateHumanSummary(normalized);
  const templateKey =
    typeof input.templateKey === 'string' && input.templateKey.trim()
      ? input.templateKey.trim().slice(0, 64)
      : null;

  const totalCount = await db.automation.count({ where: { companyId } });
  if (totalCount >= AUTOMATION_LIMITS.MAX_TOTAL_AUTOMATIONS_PER_COMPANY) {
    return {
      ok: false,
      status: 400,
      error: `Workspace limit reached (${AUTOMATION_LIMITS.MAX_TOTAL_AUTOMATIONS_PER_COMPANY} automations max). Archive unused workflows first.`,
    };
  }

  const created = await db.$transaction(async (tx: typeof db) => {
    const auto = await tx.automation.create({
      data: {
        companyId,
        name: meta.data.name,
        description: meta.data.description,
        triggerType: normalized.trigger.type,
        status: 'DRAFT',
        templateKey,
        createdByUserId: userId,
        updatedByUserId: userId,
      },
    });

    const rev = await tx.automationRevision.create({
      data: {
        companyId,
        automationId: auto.id,
        versionNumber: 1,
        schemaVersion: 1,
        triggerType: normalized.trigger.type,
        definition: normalized as unknown as Prisma.InputJsonValue,
        humanSummary,
        isPublished: false,
        createdByUserId: userId,
      },
    });

    const updated = await tx.automation.update({
      where: { id: auto.id },
      data: { draftRevisionId: rev.id },
      include: { revisions: { orderBy: { versionNumber: 'desc' } } },
    });
    return updated;
  });

  return {
    ok: true,
    data: {
      ...created,
      draftRevision: created.revisions?.[0] ?? null,
      activeRevision: null,
      humanSummary,
      hasUnpublishedChanges: false,
    },
  };
}

export async function updateAutomationDraft(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string,
  userId: string | null,
  input: { name?: unknown; description?: unknown; definition?: unknown }
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }

  const existing = await db.automation.findFirst({
    where: { id: automationId, companyId },
    include: { revisions: { orderBy: { versionNumber: 'desc' }, take: 5 } },
  });
  if (!existing) return { ok: false, status: 404, error: 'Automation not found.' };
  if (existing.status === 'ARCHIVED') {
    return { ok: false, status: 409, error: 'Archived automations cannot be edited.' };
  }

  let nextName = existing.name as string;
  let nextDesc = existing.description as string | null;
  if (input.name !== undefined || input.description !== undefined) {
    const meta = parseNameAndDescription(
      input.name !== undefined ? input.name : existing.name,
      input.description !== undefined ? input.description : existing.description
    );
    if (!meta.ok) return meta;
    nextName = meta.data.name;
    nextDesc = meta.data.description;
  }

  let normalized: WorkflowDefinitionV1 | null = null;
  let humanSummary: string | null = null;
  if (input.definition !== undefined) {
    const val = validateWorkflowDefinition(input.definition);
    if (!val.valid) {
      return {
        ok: false,
        status: 400,
        error: val.issues[0]?.message ?? 'Invalid workflow definition.',
        issues: val.issues,
      };
    }
    normalized = normalizeWorkflowDefinition(input.definition as WorkflowDefinitionV1);
    humanSummary = generateHumanSummary(normalized);
  }

  const updated = await db.$transaction(async (tx: typeof db) => {
    let nextDraftRevisionId = existing.draftRevisionId as string | null;
    const latestRev = existing.revisions?.[0] as
      | { id: string; versionNumber: number; isPublished: boolean }
      | undefined;
    const currentDraft = (existing.revisions as { id: string; versionNumber: number; isPublished: boolean }[])?.find(
      (r) => r.id === existing.draftRevisionId
    );

    if (normalized && humanSummary) {
      if (currentDraft && !currentDraft.isPublished && currentDraft.id !== existing.activeRevisionId) {
        await tx.automationRevision.update({
          where: { id: currentDraft.id },
          data: {
            triggerType: normalized.trigger.type,
            definition: normalized as unknown as Prisma.InputJsonValue,
            humanSummary,
          },
        });
      } else {
        const nextVersion = (latestRev?.versionNumber ?? 0) + 1;
        const createdRev = await tx.automationRevision.create({
          data: {
            companyId,
            automationId,
            versionNumber: nextVersion,
            schemaVersion: 1,
            triggerType: normalized.trigger.type,
            definition: normalized as unknown as Prisma.InputJsonValue,
            humanSummary,
            isPublished: false,
            createdByUserId: userId,
          },
        });
        nextDraftRevisionId = createdRev.id;
      }
    }

    return tx.automation.update({
      where: { id: automationId },
      data: {
        name: nextName,
        description: nextDesc,
        draftRevisionId: nextDraftRevisionId,
        // Note: if already ACTIVE, preserve existing triggerType until explicit Activate/Publish!
        ...(existing.status !== 'ACTIVE' && normalized
          ? { triggerType: normalized.trigger.type }
          : {}),
        updatedByUserId: userId,
      },
      include: { revisions: { orderBy: { versionNumber: 'desc' }, take: 5 } },
    });
  });

  return getAutomationDetail(db, companyId, updated.id);
}

export async function activateAutomation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string,
  userId: string | null,
  options?: { now?: Date }
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }
  const now = options?.now ?? new Date();

  const existing = await db.automation.findFirst({
    where: { id: automationId, companyId },
    include: { revisions: { orderBy: { versionNumber: 'desc' }, take: 5 } },
  });
  if (!existing) return { ok: false, status: 404, error: 'Automation not found.' };
  if (existing.status === 'ARCHIVED') {
    return { ok: false, status: 409, error: 'Archived automations cannot be activated.' };
  }

  const targetRev =
    (existing.revisions as { id: string; definition: unknown; triggerType: string }[])?.find(
      (r) => r.id === existing.draftRevisionId
    ) ?? existing.revisions?.[0];
  if (!targetRev) {
    return { ok: false, status: 400, error: 'Automation has no workflow configuration to activate.' };
  }

  const validation = validateWorkflowDefinition(targetRev.definition);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: `Cannot activate invalid workflow: ${validation.issues[0]?.message ?? 'check configuration.'}`,
      issues: validation.issues,
    };
  }

  if (existing.status !== 'ACTIVE') {
    const activeCount = await db.automation.count({
      where: { companyId, status: 'ACTIVE' },
    });
    if (activeCount >= AUTOMATION_LIMITS.MAX_ACTIVE_AUTOMATIONS_PER_COMPANY) {
      return {
        ok: false,
        status: 400,
        error: `Active automation limit reached (${AUTOMATION_LIMITS.MAX_ACTIVE_AUTOMATIONS_PER_COMPANY} max). Pause an existing workflow first.`,
      };
    }
  }

  const normalized = normalizeWorkflowDefinition(targetRev.definition as WorkflowDefinitionV1);
  await db.$transaction(async (tx: typeof db) => {
    await tx.automationRevision.update({
      where: { id: targetRev.id },
      data: {
        isPublished: true,
        publishedAt: now,
      },
    });
    await tx.automation.update({
      where: { id: automationId },
      data: {
        status: 'ACTIVE',
        triggerType: normalized.trigger.type,
        activeRevisionId: targetRev.id,
        draftRevisionId: targetRev.id,
        // Set activatedAt cutoff when moving into ACTIVE from DRAFT/PAUSED so historical backlog doesn't replay
        activatedAt: existing.status === 'ACTIVE' && existing.activatedAt ? existing.activatedAt : now,
        pausedAt: null,
        updatedByUserId: userId,
      },
    });
  });

  return getAutomationDetail(db, companyId, automationId);
}

export async function pauseAutomation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string,
  userId: string | null,
  options?: { now?: Date }
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }
  const now = options?.now ?? new Date();
  const existing = await db.automation.findFirst({
    where: { id: automationId, companyId },
    select: { id: true, status: true },
  });
  if (!existing) return { ok: false, status: 404, error: 'Automation not found.' };
  if (existing.status === 'ARCHIVED') {
    return { ok: false, status: 409, error: 'Archived automations cannot be paused.' };
  }

  await db.automation.update({
    where: { id: automationId },
    data: {
      status: 'PAUSED',
      pausedAt: now,
      updatedByUserId: userId,
    },
  });

  return getAutomationDetail(db, companyId, automationId);
}

export async function duplicateAutomation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string,
  userId: string | null
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }
  const source = await getAutomationDetail(db, companyId, automationId);
  if (!source.ok) return source;
  const rev = (source.data.draftRevision ?? source.data.activeRevision) as
    | { definition?: unknown }
    | null;
  if (!rev?.definition) {
    return { ok: false, status: 400, error: 'Source automation has no configuration to duplicate.' };
  }
  const baseName = String(source.data.name ?? 'Automation').slice(0, AUTOMATION_LIMITS.MAX_NAME_LENGTH - 7);
  return createAutomation(db, companyId, userId, {
    name: `${baseName} (Copy)`,
    description: source.data.description,
    templateKey: source.data.templateKey,
    definition: rev.definition,
  });
}

export async function archiveOrDeleteAutomation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  automationId: string,
  userId: string | null,
  options?: { now?: Date }
): Promise<AutomationServiceResult<{ deleted: boolean; archived: boolean }>> {
  if (!isValidUuid(automationId)) {
    return { ok: false, status: 400, error: 'Invalid automation ID format.' };
  }
  const now = options?.now ?? new Date();
  const existing = await db.automation.findFirst({
    where: { id: automationId, companyId },
    include: { _count: { select: { executions: true } } },
  });
  if (!existing) return { ok: false, status: 404, error: 'Automation not found.' };

  if (existing.status === 'DRAFT' && (existing._count?.executions ?? 0) === 0) {
    await db.automation.delete({ where: { id: automationId } });
    return { ok: true, data: { deleted: true, archived: false } };
  }

  await db.automation.update({
    where: { id: automationId },
    data: {
      status: 'ARCHIVED',
      archivedAt: now,
      updatedByUserId: userId,
    },
  });
  return { ok: true, data: { deleted: false, archived: true } };
}

export async function listAutomationExecutions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  options?: { automationId?: string; status?: string; take?: number }
) {
  const take = Math.min(Math.max(options?.take ?? 30, 1), 100);
  return db.automationExecution.findMany({
    where: {
      companyId,
      ...(options?.automationId && isValidUuid(options.automationId)
        ? { automationId: options.automationId }
        : {}),
      ...(options?.status ? { status: options.status } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take,
    include: {
      automation: { select: { id: true, name: true, status: true } },
      actionRuns: { orderBy: { sortOrder: 'asc' } },
      event: { select: { id: true, eventType: true, entityType: true, entityId: true, occurredAt: true } },
    },
  });
}

export async function getAutomationExecutionDetail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  executionId: string
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(executionId)) {
    return { ok: false, status: 400, error: 'Invalid execution ID format.' };
  }
  const execution = await db.automationExecution.findFirst({
    where: { id: executionId, companyId },
    include: {
      automation: { select: { id: true, name: true, status: true } },
      revision: { select: { id: true, versionNumber: true, humanSummary: true, definition: true } },
      actionRuns: { orderBy: { sortOrder: 'asc' } },
      event: { select: { id: true, eventType: true, entityType: true, entityId: true, occurredAt: true, payload: true } },
    },
  });
  if (!execution) {
    return { ok: false, status: 404, error: 'Execution record not found.' };
  }
  return { ok: true, data: execution };
}

export async function retryAutomationExecution(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  companyId: string,
  executionId: string,
  options?: { now?: Date }
): Promise<AutomationServiceResult<Record<string, unknown>>> {
  if (!isValidUuid(executionId)) {
    return { ok: false, status: 400, error: 'Invalid execution ID format.' };
  }
  const now = options?.now ?? new Date();
  const execution = await db.automationExecution.findFirst({
    where: { id: executionId, companyId },
    include: { automation: { select: { status: true } } },
  });
  if (!execution) return { ok: false, status: 404, error: 'Execution record not found.' };
  if (execution.status !== 'FAILED') {
    return {
      ok: false,
      status: 409,
      error: `Only FAILED executions can be retried (currently ${execution.status}).`,
    };
  }
  if (execution.automation?.status !== 'ACTIVE') {
    return {
      ok: false,
      status: 409,
      error: 'Activate this automation before retrying failed executions.',
    };
  }

  const res = await db.automationExecution.updateMany({
    where: { id: executionId, companyId, status: 'FAILED' },
    data: {
      status: 'QUEUED',
      nextRetryAt: now,
      claimedBy: null,
      leaseExpiresAt: null,
      errorMessage: null,
      completedAt: null,
    },
  });
  if (res.count !== 1) {
    return { ok: false, status: 409, error: 'Execution was modified concurrently. Refresh and try again.' };
  }
  return getAutomationExecutionDetail(db, companyId, executionId);
}
