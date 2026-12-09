import React from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { canManageAutomations, canViewAutomations } from '@/lib/security/roles';
import { getAutomationDetail } from '@/lib/automations/service';
import { AUTOMATION_TEMPLATES } from '@/lib/automations/templates';
import { WorkflowBuilderClient } from '@/components/automations/WorkflowBuilderClient';
import { DemoAutomationLoader } from '@/components/automations/DemoAutomationLoader';
import { Card } from '@/components/ui/Card';
import type { AutomationExecutionRecord } from '@/components/automations/ExecutionHistoryPanel';
import type {
  ActionOutputPayload,
  ActionType,
  AutomationStatus,
  TriggerType,
  WorkflowDefinitionV1,
} from '@/lib/automations/types';

export const dynamic = 'force-dynamic';

function serializeExecution(raw: Record<string, unknown>): AutomationExecutionRecord {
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

export default async function AutomationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect('/login');
  if (!canViewAutomations(auth.role)) redirect('/dashboard');

  const { id } = await params;

  if (auth.isDemo) {
    const fallbackTpl = AUTOMATION_TEMPLATES[0];
    return (
      <DemoAutomationLoader
        automationId={id}
        fallback={{
          id,
          name: fallbackTpl.name,
          description: fallbackTpl.description,
          status: 'ACTIVE',
          templateKey: fallbackTpl.key,
          definition: JSON.parse(JSON.stringify(fallbackTpl.definition)) as WorkflowDefinitionV1,
          executions: [],
        }}
      />
    );
  }

  let detail;
  try {
    detail = await getAutomationDetail(prisma, auth.companyId, id);
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return (
        <Card padding="lg" className="space-y-3">
          <h1 className="text-base font-bold text-gray-900">
            Automation migration pending database sync
          </h1>
          <p className="text-xs text-gray-600">
            Persistent workflow rules become accessible once the Sprint 22 SQL migration runs on this environment.
          </p>
          <Link href="/automations" className="text-xs font-semibold text-primary-600 hover:underline">
            ← Back to Automations Studio
          </Link>
        </Card>
      );
    }
    throw err;
  }

  if (!detail.ok) {
    notFound();
  }

  const auto = detail.data;
  const draftRev = auto.draftRevision as { definition?: WorkflowDefinitionV1 } | null | undefined;
  const activeRev = auto.activeRevision as { definition?: WorkflowDefinitionV1 } | null | undefined;
  const rawDef = (draftRev?.definition ?? activeRev?.definition ?? AUTOMATION_TEMPLATES[0].definition) as WorkflowDefinitionV1;
  const rawExecs = (auto.executions as Record<string, unknown>[] | undefined) ?? [];

  return (
    <WorkflowBuilderClient
      mode="edit"
      initialAutomation={{
        id: String(auto.id),
        name: String(auto.name),
        description: (auto.description as string | null) ?? null,
        status: auto.status as AutomationStatus,
        templateKey: (auto.templateKey as string | null) ?? null,
        activeRevisionId: (auto.activeRevisionId as string | null) ?? null,
        draftRevisionId: (auto.draftRevisionId as string | null) ?? null,
        hasUnpublishedChanges: Boolean(auto.hasUnpublishedChanges),
        definition: rawDef,
        executions: rawExecs.map(serializeExecution),
      }}
      canManage={canManageAutomations(auth.role)}
      isDemo={false}
    />
  );
}
