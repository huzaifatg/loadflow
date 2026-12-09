// ─── Sprint 22 Safe Dry-Run Automation Simulator ─────────────────────────────
// Validates definitions and evaluates conditions + action previews against either
// realistic template samples or read-only live company data.
// GUARANTEES ZERO DB WRITES, ZERO NOTIFICATIONS, AND ZERO LIVE EVENTS.

import type { OptimizeInput } from '@/lib/services/load-optimizer';
import { FAILURE_REASON_META, type FailureReasonValue } from '@/lib/services/delivery-execution';
import { evaluateWorkflowConditions } from './conditions';
import { resolveActionHandler } from './handlers';
import { TRIGGER_REGISTRY } from './registry';
import { generateHumanSummary } from './summary';
import { buildSampleEventPayload } from './templates';
import { validateWorkflowDefinition, normalizeWorkflowDefinition } from './validation';
import type {
  ActionPreviewResult,
  SimulationResult,
  TriggerType,
  WorkflowDefinitionV1,
} from './types';

export interface SimulatorDb {
  delivery: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string;
        customerName: string;
        deliveryAddress: string;
        weight: unknown;
        scheduledDate: Date | null;
        items?: { productName: string }[];
      }[]
    >;
    count?: (args: Record<string, unknown>) => Promise<number>;
  };
  truck: {
    findMany: (args: Record<string, unknown>) => Promise<
      {
        id: string;
        name: string;
        plateNumber: string;
        weightCapacity: number;
      }[]
    >;
  };
  loadPlan: {
    findMany: (args: Record<string, unknown>) => Promise<unknown[]>;
    findFirst?: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
  importJob?: {
    findFirst?: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
  deliveryExecutionAttempt?: {
    findFirst?: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
}

export interface SimulateWorkflowOptions {
  definition: unknown;
  mode?: 'sample' | 'workspace';
  automationId?: string;
  automationName?: string;
  now?: Date;
  sampleOverrides?: {
    eligibleCount?: number;
    outcome?: string;
    reasonCode?: string | null;
    utilizationPct?: number;
    hasDriver?: boolean;
    inserted?: number;
    unsuccessfulCount?: number;
    hasUnsuccessful?: boolean;
  };
}

const SAMPLE_OPTIMIZER_INPUT: OptimizeInput = {
  deliveries: [
    {
      id: '00000000-0000-4000-8000-000000000301',
      customerName: 'Metro Office Supplies',
      deliveryAddress: '120 Market St, Suite 400',
      weight: 780,
      scheduledDate: null,
      items: [{ productName: 'Copy Paper Cases' }],
    },
    {
      id: '00000000-0000-4000-8000-000000000302',
      customerName: 'Oakridge Hardware Co.',
      deliveryAddress: '550 Timber Mill Rd',
      weight: 1080,
      scheduledDate: null,
      items: [{ productName: 'Fastener Kegs' }],
    },
    {
      id: '00000000-0000-4000-8000-000000000303',
      customerName: 'Pacific Paper & Packaging',
      deliveryAddress: '18 Mill Way',
      weight: 1980,
      scheduledDate: null,
      items: [{ productName: 'Corrugated Box Pallets' }],
    },
  ],
  trucks: [
    {
      id: '00000000-0000-4000-8000-000000000401',
      name: 'Box Truck 01',
      plateNumber: 'NWR-101',
      weightCapacity: 8000,
    },
    {
      id: '00000000-0000-4000-8000-000000000402',
      name: 'Sprinter Van 05',
      plateNumber: 'NWR-401',
      weightCapacity: 3500,
    },
  ],
};

async function resolveWorkspaceSampleEvent(
  db: SimulatorDb,
  companyId: string,
  triggerType: TriggerType,
  now: Date
): Promise<
  | {
      found: true;
      entityType: string;
      entityId: string;
      occurredAt: Date;
      description: string;
      payload: Record<string, unknown>;
    }
  | { found: false; reason: string }
> {
  if (triggerType === 'CSV_IMPORT_COMPLETED') {
    const job = await db.importJob?.findFirst?.({
      where: { companyId, status: 'COMPLETED' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, filename: true, summary: true, completedAt: true, createdAt: true },
    });
    if (!job) {
      return {
        found: false,
        reason: 'No completed CSV import exists in this workspace yet. Try "Sample Event" mode or commit a CSV import first.',
      };
    }
    const summary = (job.summary as Record<string, unknown> | null) ?? {};
    const inserted = Number(summary.inserted ?? summary.importedRows ?? 0);
    const updated = Number(summary.updated ?? 0);
    return {
      found: true,
      entityType: 'IMPORT_JOB',
      entityId: String(job.id),
      occurredAt: new Date(String(job.completedAt ?? job.createdAt ?? now.toISOString())),
      description: `Latest workspace CSV import "${String(job.filename ?? 'import.csv')}" (${inserted} inserted, ${updated} updated)`,
      payload: {
        importJobId: job.id,
        filename: job.filename ?? 'import.csv',
        inserted,
        updated,
        totalCommitted: inserted + updated,
        targetDate: now.toISOString().slice(0, 10),
      },
    };
  }

  if (triggerType === 'DELIVERY_OUTCOME_RECORDED') {
    const att = await db.deliveryExecutionAttempt?.findFirst?.({
      where: { companyId },
      orderBy: { recordedAt: 'desc' },
      include: {
        delivery: { select: { id: true, customerName: true, status: true } },
      },
    });
    if (!att) {
      return {
        found: false,
        reason: 'No delivery execution attempt has been recorded in this workspace yet. Try "Sample Event" mode.',
      };
    }
    const del = (att.delivery as { id: string; customerName: string; status: string } | undefined) ?? {
      id: String(att.deliveryId),
      customerName: 'Delivery',
      status: 'FAILED',
    };
    return {
      found: true,
      entityType: 'DELIVERY',
      entityId: del.id,
      occurredAt: new Date(String(att.recordedAt ?? now.toISOString())),
      description: `Latest execution attempt for ${del.customerName} (${String(att.outcome)})`,
      payload: {
        deliveryId: del.id,
        customerName: del.customerName,
        loadPlanId: att.loadPlanId,
        loadPlanRef: `#${String(att.loadPlanId).slice(-6).toUpperCase()}`,
        attemptNumber: att.attemptNumber,
        outcome: att.outcome,
        reasonCode: att.reasonCode ?? null,
        deliveryStatus: del.status,
      },
    };
  }

  if (triggerType === 'LOAD_PLAN_CREATED' || triggerType === 'LOAD_DISPATCHED' || triggerType === 'LOAD_RECONCILED') {
    const where: Record<string, unknown> = { companyId };
    if (triggerType === 'LOAD_DISPATCHED') where.status = 'DISPATCHED';
    if (triggerType === 'LOAD_RECONCILED') {
      where.status = 'COMPLETED';
      where.reconciledAt = { not: null };
    }
    const plan = await db.loadPlan.findFirst?.({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        truck: { select: { name: true, weightCapacity: true } },
        driver: { select: { name: true } },
        items: { include: { delivery: { select: { id: true, customerName: true, status: true, weight: true } } } },
        executionAttempts: { select: { deliveryId: true, outcome: true, reasonCode: true } },
      },
    });
    if (!plan) {
      return {
        found: false,
        reason: `No matching load plan found in this workspace for ${TRIGGER_REGISTRY[triggerType].label}. Try "Sample Event" mode.`,
      };
    }
    const planId = String(plan.id);
    const ref = `#${planId.slice(-6).toUpperCase()}`;
    const truck = plan.truck as { name?: string; weightCapacity?: number } | null;
    const driver = plan.driver as { name?: string } | null;
    const items = (plan.items as { delivery: { id: string; customerName: string; status: string; weight: unknown } }[] | undefined) ?? [];
    const totalWeight = items.reduce((s, i) => s + Number(i.delivery.weight ?? 0), 0);
    const cap = Number(truck?.weightCapacity ?? 0);
    const util = cap > 0 ? Math.round((totalWeight / cap) * 100) : 0;
    const planDateIso = plan.date ? new Date(String(plan.date)).toISOString().slice(0, 10) : now.toISOString().slice(0, 10);

    if (triggerType === 'LOAD_RECONCILED') {
      const rec = (plan.reconciliationSummary as Record<string, unknown> | null) ?? {};
      const atts = (plan.executionAttempts as { deliveryId: string; reasonCode?: string | null }[] | undefined) ?? [];
      const reasonByDel = new Map(atts.map((a) => [a.deliveryId, a.reasonCode ?? null]));
      const unsuccessfulDeliveries = items
        .filter((i) => i.delivery.status === 'FAILED' || i.delivery.status === 'RETURNED')
        .map((i) => {
          const rc = reasonByDel.get(i.delivery.id);
          return {
            deliveryId: i.delivery.id,
            customerName: i.delivery.customerName,
            status: i.delivery.status,
            reasonLabel: rc && rc in FAILURE_REASON_META ? FAILURE_REASON_META[rc as FailureReasonValue].label : null,
          };
        });
      const failedCount = Number(rec.failedAttemptCount ?? items.filter((i) => i.delivery.status === 'FAILED').length);
      const returnedCount = Number(rec.returnedCount ?? items.filter((i) => i.delivery.status === 'RETURNED').length);
      const notAttemptedCount = Number(rec.notAttemptedCount ?? 0);
      const unsuccCount = failedCount + returnedCount + notAttemptedCount;
      return {
        found: true,
        entityType: 'LOAD_PLAN',
        entityId: planId,
        occurredAt: new Date(String(plan.reconciledAt ?? now.toISOString())),
        description: `Latest reconciled workspace load Plan ${ref} (${unsuccCount} unsuccessful stop(s))`,
        payload: {
          loadPlanId: planId,
          loadPlanRef: ref,
          planDate: planDateIso,
          totalDeliveries: Number(rec.totalDispatched ?? items.length),
          deliveredCount: Number(rec.deliveredCount ?? items.filter((i) => i.delivery.status === 'DELIVERED').length),
          failedAttemptCount: failedCount,
          returnedCount,
          notAttemptedCount,
          unsuccessfulCount: unsuccCount,
          hasUnsuccessful: unsuccCount > 0,
          unsuccessfulDeliveries,
        },
      };
    }

    return {
      found: true,
      entityType: 'LOAD_PLAN',
      entityId: planId,
      occurredAt: new Date(String(plan.dispatchedAt ?? plan.createdAt ?? now.toISOString())),
      description: `Workspace Plan ${ref} (${truck?.name ?? 'Truck'}, ${util}% utilized)`,
      payload: {
        loadPlanId: planId,
        loadPlanRef: ref,
        planDate: planDateIso,
        truckName: truck?.name ?? 'Truck',
        driverName: driver?.name ?? null,
        hasDriver: Boolean(driver),
        utilizationPct: util,
        totalWeight,
        truckCapacity: cap,
        stopCount: items.length,
      },
    };
  }

  return { found: false, reason: 'Unsupported trigger.' };
}

export async function testWorkflowDefinition(
  db: SimulatorDb,
  companyId: string,
  options: SimulateWorkflowOptions
): Promise<SimulationResult> {
  const now = options.now ?? new Date();
  const mode = options.mode === 'workspace' ? 'workspace' : 'sample';
  const validation = validateWorkflowDefinition(options.definition);

  if (!validation.valid) {
    const raw = (options.definition as Partial<WorkflowDefinitionV1>) ?? {};
    const trigType = (raw.trigger?.type && TRIGGER_REGISTRY[raw.trigger.type] ? raw.trigger.type : 'CSV_IMPORT_COMPLETED');
    return {
      valid: false,
      validationIssues: validation.issues,
      mode,
      isDryRun: true,
      humanSummary: 'Fix the validation issues below before testing this workflow.',
      trigger: {
        type: trigType,
        recognized: false,
        label: TRIGGER_REGISTRY[trigType].label,
        sourceLabel: mode === 'workspace' ? 'Workspace snapshot' : 'Sample event',
        eventOccurredAt: now.toISOString(),
        eventSummary: 'Workflow configuration is incomplete.',
      },
      conditions: [],
      allConditionsPassed: false,
      actions: [],
      overallStatus: 'INVALID',
      summaryMessage: validation.issues[0]?.message ?? 'Workflow configuration is invalid.',
    };
  }

  const def = normalizeWorkflowDefinition(options.definition as WorkflowDefinitionV1);
  const humanSummary = generateHumanSummary(def);
  const trigMeta = TRIGGER_REGISTRY[def.trigger.type];

  let eventEntityType = '';
  let eventEntityId = '';
  let occurredAt = now;
  let eventSummary = '';
  let eventPayload: Record<string, unknown> = {};

  if (mode === 'workspace') {
    const wsEvent = await resolveWorkspaceSampleEvent(db, companyId, def.trigger.type, now);
    if (!wsEvent.found) {
      return {
        valid: true,
        validationIssues: [],
        mode,
        isDryRun: true,
        humanSummary,
        trigger: {
          type: def.trigger.type,
          recognized: true,
          label: trigMeta.label,
          sourceLabel: 'Real workspace snapshot (read-only)',
          eventOccurredAt: now.toISOString(),
          eventSummary: wsEvent.reason,
        },
        conditions: [],
        allConditionsPassed: false,
        actions: def.actions.map((a, idx) => ({
          stepId: a.id,
          sortOrder: idx,
          actionType: a.type,
          status: 'UNAVAILABLE',
          summary: wsEvent.reason,
        })),
        overallStatus: 'DATA_UNAVAILABLE',
        summaryMessage: wsEvent.reason,
      };
    }
    eventEntityType = wsEvent.entityType;
    eventEntityId = wsEvent.entityId;
    occurredAt = wsEvent.occurredAt;
    eventSummary = wsEvent.description;
    eventPayload = wsEvent.payload;
  } else {
    const sample = buildSampleEventPayload(def.trigger.type, now);
    eventEntityType = sample.entityType;
    eventEntityId = sample.entityId;
    occurredAt = sample.occurredAt;
    eventSummary = sample.description;
    eventPayload = { ...sample.payload };
    const ov = options.sampleOverrides;
    if (ov) {
      if (ov.outcome !== undefined) eventPayload.outcome = ov.outcome;
      if (ov.reasonCode !== undefined) eventPayload.reasonCode = ov.reasonCode;
      if (ov.utilizationPct !== undefined) eventPayload.utilizationPct = ov.utilizationPct;
      if (ov.hasDriver !== undefined) eventPayload.hasDriver = ov.hasDriver;
      if (ov.inserted !== undefined) {
        eventPayload.inserted = ov.inserted;
        eventPayload.totalCommitted = ov.inserted;
      }
      if (ov.unsuccessfulCount !== undefined) {
        eventPayload.unsuccessfulCount = ov.unsuccessfulCount;
        eventPayload.hasUnsuccessful = ov.unsuccessfulCount > 0;
      }
      if (ov.hasUnsuccessful !== undefined) eventPayload.hasUnsuccessful = ov.hasUnsuccessful;
    }
  }

  const evalRes = await evaluateWorkflowConditions(
    {
      db: mode === 'workspace' ? db : null,
      companyId,
      payload: eventPayload,
      now,
      sampleEligibleCount:
        mode === 'sample' ? (options.sampleOverrides?.eligibleCount ?? 12) : undefined,
    },
    def.conditions
  );

  if (!evalRes.allPassed) {
    const failedCond = evalRes.results.find((c) => !c.passed);
    return {
      valid: true,
      validationIssues: [],
      mode,
      isDryRun: true,
      humanSummary,
      trigger: {
        type: def.trigger.type,
        recognized: true,
        label: trigMeta.label,
        sourceLabel: mode === 'workspace' ? 'Real workspace snapshot (read-only)' : 'Sample event context',
        eventOccurredAt: occurredAt.toISOString(),
        eventSummary,
      },
      conditions: evalRes.results,
      allConditionsPassed: false,
      actions: def.actions.map((a, idx) => ({
        stepId: a.id,
        sortOrder: idx,
        actionType: a.type,
        status: 'SKIPPED',
        summary: 'Skipped because one or more workflow conditions were not met.',
      })),
      overallStatus: 'WOULD_SKIP',
      summaryMessage: failedCond?.explanation ?? 'Workflow skipped because conditions were not met.',
    };
  }

  const actionPreviews: ActionPreviewResult[] = [];
  for (let i = 0; i < def.actions.length; i++) {
    const actionNode = def.actions[i];
    const handler = resolveActionHandler(actionNode.type);
    if (!handler) {
      actionPreviews.push({
        stepId: actionNode.id,
        sortOrder: i,
        actionType: actionNode.type,
        status: 'UNAVAILABLE',
        summary: `Unsupported action "${actionNode.type}".`,
      });
      continue;
    }

    const res = await handler({
      db,
      companyId,
      automationId: options.automationId ?? '00000000-0000-4000-8000-000000000000',
      automationName: options.automationName ?? 'Draft Automation Preview',
      executionId: null,
      triggerType: def.trigger.type,
      entityType: eventEntityType,
      entityId: eventEntityId,
      payload: eventPayload,
      occurredAt,
      dryRun: true,
      actionNode,
      now,
      sampleOptimizerInput: mode === 'sample' ? SAMPLE_OPTIMIZER_INPUT : undefined,
    });

    actionPreviews.push({
      stepId: actionNode.id,
      sortOrder: i,
      actionType: actionNode.type,
      status: res.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'PREVIEW_READY',
      summary: res.summary,
      outputType: res.outputType,
      outputPayload: res.outputPayload,
      targetHref: res.targetHref,
    });
  }

  return {
    valid: true,
    validationIssues: [],
    mode,
    isDryRun: true,
    humanSummary,
    trigger: {
      type: def.trigger.type,
      recognized: true,
      label: trigMeta.label,
      sourceLabel: mode === 'workspace' ? 'Real workspace snapshot (read-only)' : 'Sample event context',
      eventOccurredAt: occurredAt.toISOString(),
      eventSummary,
    },
    conditions: evalRes.results,
    allConditionsPassed: true,
    actions: actionPreviews,
    overallStatus: 'WOULD_SUCCEED',
    summaryMessage: `Dry-run completed (${mode === 'workspace' ? 'live read-only data' : 'sample event'}): ${actionPreviews.length} action preview(s) ready with zero workspace changes.`,
  };
}
