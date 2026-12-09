// ─── Sprint 22 Validated Workflow Templates & Safe Sample Event Contexts ────
// Every template uses the exact same schema, validator, builder, and engine.

import type { AutomationTemplateSpec, TriggerType } from './types';

export const AUTOMATION_TEMPLATES: readonly AutomationTemplateSpec[] = [
  {
    key: 'automatic-load-planning',
    name: 'Automatic Load Planning',
    category: 'Planning',
    tagline: 'Draft vehicle load proposals right after bulk CSV imports.',
    description:
      'When a CSV import succeeds and eligible unassigned deliveries reach your threshold, run the Load Optimizer to stage a reviewable multi-truck proposal.',
    definition: {
      schemaVersion: 1,
      trigger: { type: 'CSV_IMPORT_COMPLETED' },
      conditions: [
        {
          id: 'cond-eligible-count',
          field: 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
          operator: 'gte',
          value: 2,
        },
      ],
      actions: [
        {
          id: 'act-generate-proposal',
          type: 'GENERATE_LOAD_PROPOSAL',
          label: 'Generate optimized load proposal',
          config: { targetDateMode: 'today' },
        },
        {
          id: 'act-notify-planning',
          type: 'SEND_INTERNAL_NOTIFICATION',
          label: 'Notify dispatchers to review proposal',
          config: {
            title: 'Load Proposal Ready for Review',
            messageTemplate: 'New optimized load proposal generated from CSV import.',
            severity: 'info',
          },
        },
      ],
    },
  },
  {
    key: 'failed-delivery-followup',
    name: 'Failed Delivery Follow-up',
    category: 'Recovery',
    tagline: 'Alert dispatch and stage follow-up context on failed stops.',
    description:
      'When a delivery attempt is recorded as failed, create an internal notification and structured follow-up summary linking directly to recovery.',
    definition: {
      schemaVersion: 1,
      trigger: { type: 'DELIVERY_OUTCOME_RECORDED' },
      conditions: [
        {
          id: 'cond-outcome-failed',
          field: 'DELIVERY_OUTCOME',
          operator: 'equals',
          value: 'FAILED_ATTEMPT',
        },
      ],
      actions: [
        {
          id: 'act-followup-summary',
          type: 'GENERATE_FOLLOWUP_SUMMARY',
          label: 'Build failed stop follow-up brief',
          config: { title: 'Failed Stop Follow-up Brief', includeFollowUpLinks: true },
        },
        {
          id: 'act-notify-recovery',
          type: 'SEND_INTERNAL_NOTIFICATION',
          label: 'Alert dispatch team',
          config: {
            title: 'Delivery Attempt Failed',
            messageTemplate: 'Failed delivery recorded — review recovery options in Deliveries.',
            severity: 'warning',
          },
        },
      ],
    },
  },
  {
    key: 'capacity-efficiency-review',
    name: 'Capacity Efficiency Review',
    category: 'Utilization',
    tagline: 'Flag under-utilized trucks early while loads are still Draft.',
    description:
      'When a load plan is created under 60% payload utilization, alert dispatchers so additional pending stops can be consolidated before dispatch.',
    definition: {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [
        {
          id: 'cond-low-util',
          field: 'LOAD_UTILIZATION_PCT',
          operator: 'lt',
          value: 60,
        },
      ],
      actions: [
        {
          id: 'act-notify-util',
          type: 'SEND_INTERNAL_NOTIFICATION',
          label: 'Send low-utilization review alert',
          config: {
            title: 'Low Capacity Utilization Review',
            messageTemplate: 'Draft load plan created below 60% capacity — review pending orders.',
            severity: 'info',
          },
        },
      ],
    },
  },
  {
    key: 'post-trip-summary',
    name: 'Post-Trip Summary',
    category: 'Reconciliation',
    tagline: 'Summarize mixed delivery outcomes whenever a run closes.',
    description:
      'When a dispatched load finishes reconciliation with unsuccessful deliveries, produce a structured outcome summary with direct links to each follow-up order.',
    definition: {
      schemaVersion: 1,
      trigger: { type: 'LOAD_RECONCILED' },
      conditions: [
        {
          id: 'cond-has-unsuccessful',
          field: 'RECONCILIATION_HAS_UNSUCCESSFUL',
          operator: 'equals',
          value: true,
        },
      ],
      actions: [
        {
          id: 'act-post-trip-summary',
          type: 'GENERATE_FOLLOWUP_SUMMARY',
          label: 'Generate reconciliation follow-up summary',
          config: { title: 'Post-Trip Reconciliation Summary', includeFollowUpLinks: true },
        },
      ],
    },
  },
];

export function getAutomationTemplate(key: string | null | undefined): AutomationTemplateSpec | null {
  if (!key) return null;
  return AUTOMATION_TEMPLATES.find((t) => t.key === key) ?? null;
}

/** Realistic default sample event payload used in Safe Dry-Run Testing when mode === 'sample'. */
export function buildSampleEventPayload(triggerType: TriggerType, now: Date = new Date()): {
  entityType: string;
  entityId: string;
  occurredAt: Date;
  description: string;
  payload: Record<string, unknown>;
} {
  const todayIso = now.toISOString();
  switch (triggerType) {
    case 'CSV_IMPORT_COMPLETED':
      return {
        entityType: 'IMPORT_JOB',
        entityId: '00000000-0000-4000-8000-000000000101',
        occurredAt: now,
        description: 'Sample committed CSV import (morning-wholesale-orders.csv, 12 deliveries imported)',
        payload: {
          importJobId: '00000000-0000-4000-8000-000000000101',
          filename: 'morning-wholesale-orders.csv',
          inserted: 12,
          updated: 0,
          skipped: 0,
          totalCommitted: 12,
          targetDate: todayIso.slice(0, 10),
        },
      };
    case 'DELIVERY_OUTCOME_RECORDED':
      return {
        entityType: 'DELIVERY',
        entityId: '00000000-0000-4000-8000-000000000102',
        occurredAt: now,
        description: 'Sample stop outcome (Valley Grocers marked FAILED_ATTEMPT — RECIPIENT_UNAVAILABLE)',
        payload: {
          deliveryId: '00000000-0000-4000-8000-000000000102',
          customerName: 'Valley Grocers',
          loadPlanId: '00000000-0000-4000-8000-000000000201',
          loadPlanRef: '#SAMPLE1',
          attemptNumber: 1,
          outcome: 'FAILED_ATTEMPT',
          reasonCode: 'RECIPIENT_UNAVAILABLE',
          deliveryStatus: 'FAILED',
        },
      };
    case 'LOAD_PLAN_CREATED':
      return {
        entityType: 'LOAD_PLAN',
        entityId: '00000000-0000-4000-8000-000000000103',
        occurredAt: now,
        description: 'Sample Draft load plan (Box Truck 02 at 38% utilization, no driver assigned)',
        payload: {
          loadPlanId: '00000000-0000-4000-8000-000000000103',
          loadPlanRef: '#SAMPLE2',
          planDate: todayIso.slice(0, 10),
          truckName: 'Box Truck 02',
          truckCapacity: 8000,
          totalWeight: 3040,
          utilizationPct: 38,
          hasDriver: false,
          stopCount: 2,
        },
      };
    case 'LOAD_DISPATCHED':
      return {
        entityType: 'LOAD_PLAN',
        entityId: '00000000-0000-4000-8000-000000000104',
        occurredAt: now,
        description: 'Sample dispatched load (Flatbed 03, 78% capacity utilization, 4 stops in transit)',
        payload: {
          loadPlanId: '00000000-0000-4000-8000-000000000104',
          loadPlanRef: '#SAMPLE3',
          planDate: todayIso.slice(0, 10),
          truckName: 'Flatbed 03',
          driverName: 'Maria Santos',
          totalWeight: 11700,
          utilizationPct: 78,
          stopCount: 4,
        },
      };
    case 'LOAD_RECONCILED':
      return {
        entityType: 'LOAD_PLAN',
        entityId: '00000000-0000-4000-8000-000000000105',
        occurredAt: now,
        description: 'Sample closed load reconciliation (10 delivered, 1 failed attempt, 1 returned)',
        payload: {
          loadPlanId: '00000000-0000-4000-8000-000000000105',
          loadPlanRef: '#SAMPLE4',
          planDate: todayIso.slice(0, 10),
          totalDeliveries: 12,
          deliveredCount: 10,
          failedAttemptCount: 1,
          returnedCount: 1,
          notAttemptedCount: 0,
          unsuccessfulCount: 2,
          hasUnsuccessful: true,
          unsuccessfulDeliveries: [
            {
              deliveryId: '00000000-0000-4000-8000-000000000102',
              customerName: 'Valley Grocers',
              status: 'FAILED',
              reasonLabel: 'Recipient unavailable',
            },
            {
              deliveryId: '00000000-0000-4000-8000-000000000106',
              customerName: 'Crescent Pharma Distribution',
              status: 'RETURNED',
              reasonLabel: 'Damaged goods',
            },
          ],
        },
      };
  }
}
