// ─── Sprint 22 Action Handler B: Internal Notification Integration ──────────
// Feeds LoadFlow's existing Notification Center (ActivityEvent + NotificationState)
// cleanly instead of building a competing inbox. Respects company privacy.

import type { NotificationOutputPayload } from '../types';
import type { ActionHandlerContext, ActionHandlerResult } from './types';

function defaultNotificationContext(ctx: ActionHandlerContext): {
  title: string;
  message: string;
  targetHref: string;
} {
  switch (ctx.triggerType) {
    case 'CSV_IMPORT_COMPLETED': {
      const count = Number(ctx.payload.totalCommitted ?? 0);
      return {
        title: 'CSV Import Automation Alert',
        message: `CSV import committed ${count} delivery ${count === 1 ? 'record' : 'records'}.`,
        targetHref: `/import/history/${ctx.entityId}`,
      };
    }
    case 'DELIVERY_OUTCOME_RECORDED': {
      const name = String(ctx.payload.customerName ?? 'Delivery');
      const outcome = String(ctx.payload.outcome ?? 'UPDATED').replace(/_/g, ' ').toLowerCase();
      return {
        title: 'Delivery Execution Alert',
        message: `${name} was recorded as ${outcome}.`,
        targetHref: `/deliveries/${ctx.entityId}`,
      };
    }
    case 'LOAD_PLAN_CREATED': {
      const ref = String(ctx.payload.loadPlanRef ?? '');
      const util = Number(ctx.payload.utilizationPct ?? 0);
      return {
        title: 'Load Plan Created Alert',
        message: `Draft load plan ${ref} created at ${util}% capacity utilization.`,
        targetHref: `/loads/${ctx.entityId}`,
      };
    }
    case 'LOAD_DISPATCHED': {
      const ref = String(ctx.payload.loadPlanRef ?? '');
      return {
        title: 'Load Dispatched Alert',
        message: `Load plan ${ref} transitioned to Dispatched.`,
        targetHref: `/loads/${ctx.entityId}`,
      };
    }
    case 'LOAD_RECONCILED': {
      const ref = String(ctx.payload.loadPlanRef ?? '');
      const unsucc = Number(ctx.payload.unsuccessfulCount ?? 0);
      return {
        title: 'Load Reconciliation Alert',
        message:
          unsucc > 0
            ? `Load ${ref} closed with ${unsucc} unsuccessful stop(s) requiring follow-up.`
            : `Load ${ref} reconciled and closed with all deliveries completed.`,
        targetHref: `/loads/${ctx.entityId}`,
      };
    }
  }
}

export async function handleSendInternalNotification(
  ctx: ActionHandlerContext
): Promise<ActionHandlerResult> {
  const now = ctx.now ?? new Date();
  const defaults = defaultNotificationContext(ctx);
  const title = ctx.actionNode.config?.title?.trim() || defaults.title;
  const body = ctx.actionNode.config?.messageTemplate?.trim() || defaults.message;
  const severity = ctx.actionNode.config?.severity ?? 'info';

  const payload: NotificationOutputPayload = {
    kind: 'INTERNAL_NOTIFICATION',
    title,
    message: body,
    severity,
    entityType: 'AUTOMATION',
    entityId: ctx.automationId,
    targetHref: defaults.targetHref,
    recordedAt: now.toISOString(),
  };

  return {
    status: 'SUCCEEDED',
    summary: `Internal notification "${title}" queued for Notification Center.`,
    outputType: 'INTERNAL_NOTIFICATION',
    outputPayload: payload,
    targetHref: defaults.targetHref,
    activityToRecord: ctx.dryRun
      ? undefined
      : {
          entityType: 'AUTOMATION',
          entityId: ctx.automationId,
          type: 'AUTOMATION_NOTIFICATION',
          message: `[${ctx.automationName}] ${title}: ${body}`,
          metadata: {
            automationId: ctx.automationId,
            executionId: ctx.executionId,
            severity,
            targetHref: defaults.targetHref,
            triggerEntityType: ctx.entityType,
            triggerEntityId: ctx.entityId,
          },
        },
  };
}
