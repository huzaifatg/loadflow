import React from 'react';
import { redirect } from 'next/navigation';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { canManageAutomations, canViewAutomations } from '@/lib/security/roles';
import { listAutomations, listAutomationExecutions } from '@/lib/automations/service';
import { AUTOMATION_TEMPLATES } from '@/lib/automations/templates';
import {
  AutomationsOverviewClient,
  type AutomationOverviewItem,
} from '@/components/automations/AutomationsOverviewClient';
import type { AutomationExecutionRecord } from '@/components/automations/ExecutionHistoryPanel';
import type { ActionOutputPayload, ActionType, AutomationStatus, TriggerType } from '@/lib/automations/types';

export const dynamic = 'force-dynamic';

function serializeExecution(raw: Record<string, unknown>): AutomationExecutionRecord {
  const automation = raw.automation as { id: string; name: string; status: string } | null | undefined;
  const evt = raw.event as
    | { id: string; eventType: TriggerType; entityType: string; entityId: string; occurredAt: Date | string }
    | null
    | undefined;
  const actionRunsRaw = (raw.actionRuns as Record<string, unknown>[] | undefined) ?? [];

  const condResultsRaw = Array.isArray(raw.conditionResults)
    ? (raw.conditionResults as AutomationExecutionRecord['conditionResults'])
    : null;

  return {
    id: String(raw.id),
    automationId: String(raw.automationId),
    status: String(raw.status),
    retryCount: Number(raw.retryCount ?? 0),
    maxRetries: Number(raw.maxRetries ?? 3),
    outputSummary: (raw.outputSummary as string | null) ?? null,
    conditionResults: condResultsRaw ?? undefined,
    errorMessage: (raw.errorMessage as string | null) ?? null,
    createdAt: new Date(raw.createdAt as string | Date).toISOString(),
    startedAt: raw.startedAt ? new Date(raw.startedAt as string | Date).toISOString() : null,
    completedAt: raw.completedAt ? new Date(raw.completedAt as string | Date).toISOString() : null,
    automation: automation ?? null,
    event: evt
      ? {
          id: evt.id,
          eventType: evt.eventType,
          entityType: evt.entityType,
          entityId: evt.entityId,
          occurredAt: new Date(evt.occurredAt).toISOString(),
        }
      : null,
    actionRuns: actionRunsRaw.map((step) => ({
      id: String(step.id),
      stepId: String(step.stepId),
      sortOrder: Number(step.sortOrder ?? 0),
      actionType: step.actionType as ActionType,
      status: String(step.status),
      summary: (step.summary as string | null) ?? null,
      targetHref: (step.targetHref as string | null) ?? null,
      outputType: (step.outputType as string | null) ?? null,
      outputPayload: (step.outputPayload as ActionOutputPayload | null) ?? null,
      errorMessage: (step.errorMessage as string | null) ?? null,
      completedAt: step.completedAt ? new Date(step.completedAt as string | Date).toISOString() : null,
    })),
  };
}

export default async function AutomationsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect('/login');
  if (!canViewAutomations(auth.role)) redirect('/dashboard');

  if (auth.isDemo) {
    return (
      <AutomationsOverviewClient
        initialAutomations={[]}
        initialExecutions={[]}
        templates={AUTOMATION_TEMPLATES}
        canManage={false}
        isDemo
      />
    );
  }

  let schemaPending = false;
  let automations: AutomationOverviewItem[] = [];
  let executions: AutomationExecutionRecord[] = [];

  try {
    const [rawAutomations, rawExecutions] = await Promise.all([
      listAutomations(prisma, auth.companyId),
      listAutomationExecutions(prisma, auth.companyId, { take: 25 }),
    ]);

    automations = rawAutomations.map((a: Record<string, unknown>) => ({
      id: String(a.id),
      name: String(a.name),
      description: (a.description as string | null) ?? null,
      triggerType: a.triggerType as TriggerType,
      status: a.status as AutomationStatus,
      templateKey: (a.templateKey as string | null) ?? null,
      humanSummary: String(a.humanSummary ?? ''),
      hasUnpublishedChanges: Boolean(a.hasUnpublishedChanges),
      executionsCount: Number((a._count as { executions?: number } | undefined)?.executions ?? 0),
      updatedAt: new Date(a.updatedAt as string | Date).toISOString(),
    }));

    executions = (rawExecutions as Record<string, unknown>[]).map(serializeExecution);
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      schemaPending = true;
    } else {
      throw err;
    }
  }

  return (
    <AutomationsOverviewClient
      initialAutomations={automations}
      initialExecutions={executions}
      templates={AUTOMATION_TEMPLATES}
      canManage={canManageAutomations(auth.role)}
      isDemo={false}
      schemaPending={schemaPending}
    />
  );
}
