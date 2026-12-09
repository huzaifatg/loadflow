// ─── Sprint 22 Typed Automation Capability Registry ──────────────────────────
// Single authoritative source for triggers, conditions, operators, actions,
// compatibility rules, value types, and evaluation timing semantics.
// Zero DB/server handler imports — safe to import cleanly from Client Components.

import type {
  ActionType,
  ConditionField,
  ConditionOperator,
  TriggerType,
} from './types';

export interface TriggerMeta {
  type: TriggerType;
  label: string;
  shortLabel: string;
  description: string;
  whenClause: string;
  entityType: 'IMPORT_JOB' | 'DELIVERY' | 'LOAD_PLAN';
  compatibleConditions: readonly ConditionField[];
  compatibleActions: readonly ActionType[];
  notes: string;
}

export type ConditionValueKind = 'enum' | 'number' | 'boolean' | 'presence';

export interface ConditionOption {
  value: string;
  label: string;
}

export interface ConditionMeta {
  field: ConditionField;
  label: string;
  description: string;
  evaluationTiming: 'event_time' | 'execution_time';
  timingExplanation: string;
  valueKind: ConditionValueKind;
  allowedOperators: readonly ConditionOperator[];
  compatibleTriggers: readonly TriggerType[];
  options?: readonly ConditionOption[];
  min?: number;
  max?: number;
  unit?: string;
  defaultOperator: ConditionOperator;
  defaultValue: string | number | boolean | null;
}

export interface OperatorMeta {
  operator: ConditionOperator;
  label: string;
  phrase: string;
  requiresValue: boolean;
}

export interface ActionMeta {
  type: ActionType;
  label: string;
  shortLabel: string;
  category: string;
  requiresReview: boolean;
  destinationLabel: string;
  description: string;
  sideEffectNotice: string;
  compatibleTriggers: readonly TriggerType[];
  supportsMessageTemplate: boolean;
  supportsTitle: boolean;
  supportsTargetDateMode: boolean;
  supportsFollowUpLinks: boolean;
}

export const OPERATOR_REGISTRY: Record<ConditionOperator, OperatorMeta> = {
  equals: {
    operator: 'equals',
    label: 'Equals',
    phrase: 'equals',
    requiresValue: true,
  },
  not_equals: {
    operator: 'not_equals',
    label: 'Does not equal',
    phrase: 'does not equal',
    requiresValue: true,
  },
  gt: {
    operator: 'gt',
    label: 'Greater than (>)',
    phrase: 'is greater than',
    requiresValue: true,
  },
  gte: {
    operator: 'gte',
    label: 'At least (>=)',
    phrase: 'is at least',
    requiresValue: true,
  },
  lt: {
    operator: 'lt',
    label: 'Less than (<)',
    phrase: 'is less than',
    requiresValue: true,
  },
  lte: {
    operator: 'lte',
    label: 'At most (<=)',
    phrase: 'is at most',
    requiresValue: true,
  },
  is_present: {
    operator: 'is_present',
    label: 'Is present / assigned',
    phrase: 'is present',
    requiresValue: false,
  },
  is_missing: {
    operator: 'is_missing',
    label: 'Is missing / unassigned',
    phrase: 'is missing',
    requiresValue: false,
  },
};

export const TRIGGER_REGISTRY: Record<TriggerType, TriggerMeta> = {
  CSV_IMPORT_COMPLETED: {
    type: 'CSV_IMPORT_COMPLETED',
    label: 'CSV Import Completed',
    shortLabel: 'CSV Import Succeeded',
    description:
      'Runs after a CSV delivery import has been committed successfully (never on preview, validation error, or rollback).',
    whenClause: 'when a CSV import succeeds',
    entityType: 'IMPORT_JOB',
    compatibleConditions: ['IMPORT_COMMITTED_COUNT', 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT'],
    compatibleActions: ['GENERATE_LOAD_PROPOSAL', 'SEND_INTERNAL_NOTIFICATION'],
    notes: 'Guaranteed committed records only.',
  },
  DELIVERY_OUTCOME_RECORDED: {
    type: 'DELIVERY_OUTCOME_RECORDED',
    label: 'Delivery Outcome Recorded',
    shortLabel: 'Delivery Outcome',
    description:
      'Runs when a stop outcome (Delivered, Failed Attempt, Returned, or Not Attempted) is recorded on a dispatched load.',
    whenClause: 'when a delivery outcome is recorded',
    entityType: 'DELIVERY',
    compatibleConditions: [
      'DELIVERY_OUTCOME',
      'FAILURE_REASON',
      'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
    ],
    compatibleActions: [
      'SEND_INTERNAL_NOTIFICATION',
      'GENERATE_FOLLOWUP_SUMMARY',
      'GENERATE_LOAD_PROPOSAL',
    ],
    notes: 'Re-edits / typo corrections on an already-recorded attempt do not re-fire normal workflow events.',
  },
  LOAD_PLAN_CREATED: {
    type: 'LOAD_PLAN_CREATED',
    label: 'Load Plan Created',
    shortLabel: 'Load Created',
    description:
      'Runs when a new draft load plan is created manually, via Recommendations, or via Load Optimizer.',
    whenClause: 'when a load plan is created',
    entityType: 'LOAD_PLAN',
    compatibleConditions: [
      'LOAD_UTILIZATION_PCT',
      'DRIVER_MISSING',
      'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
    ],
    compatibleActions: ['SEND_INTERNAL_NOTIFICATION', 'GENERATE_LOAD_PROPOSAL'],
    notes: 'Evaluates payload utilization and driver assignment snapshot at creation time.',
  },
  LOAD_DISPATCHED: {
    type: 'LOAD_DISPATCHED',
    label: 'Load Plan Dispatched',
    shortLabel: 'Load Dispatched',
    description:
      'Runs immediately after a ready load plan transitions to DISPATCHED and locks truck/driver resources.',
    whenClause: 'when a load plan is dispatched',
    entityType: 'LOAD_PLAN',
    compatibleConditions: ['LOAD_UTILIZATION_PCT', 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT'],
    compatibleActions: ['SEND_INTERNAL_NOTIFICATION', 'GENERATE_LOAD_PROPOSAL'],
    notes: 'Only fires once a READY load commits into DISPATCHED.',
  },
  LOAD_RECONCILED: {
    type: 'LOAD_RECONCILED',
    label: 'Load Plan Reconciled & Closed',
    shortLabel: 'Load Reconciled',
    description:
      'Runs when a dispatched load finishes reconciliation with every delivery outcome accounted for and transitions to COMPLETED.',
    whenClause: 'when a load plan is reconciled',
    entityType: 'LOAD_PLAN',
    compatibleConditions: [
      'RECONCILIATION_HAS_UNSUCCESSFUL',
      'RECONCILIATION_UNSUCCESSFUL_COUNT',
      'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
    ],
    compatibleActions: [
      'GENERATE_FOLLOWUP_SUMMARY',
      'SEND_INTERNAL_NOTIFICATION',
      'GENERATE_LOAD_PROPOSAL',
    ],
    notes: 'Carries authoritative delivered / failed / returned breakdown from reconciliation.',
  },
};

export const CONDITION_REGISTRY: Record<ConditionField, ConditionMeta> = {
  DELIVERY_OUTCOME: {
    field: 'DELIVERY_OUTCOME',
    label: 'Recorded delivery outcome',
    description: 'Checks the outcome recorded for the stop on dispatch.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the committed execution event snapshot.',
    valueKind: 'enum',
    allowedOperators: ['equals', 'not_equals'],
    compatibleTriggers: ['DELIVERY_OUTCOME_RECORDED'],
    options: [
      { value: 'DELIVERED', label: 'Delivered' },
      { value: 'FAILED_ATTEMPT', label: 'Failed attempt' },
      { value: 'RETURNED', label: 'Returned shipment' },
      { value: 'NOT_ATTEMPTED', label: 'Not attempted' },
    ],
    defaultOperator: 'equals',
    defaultValue: 'FAILED_ATTEMPT',
  },
  FAILURE_REASON: {
    field: 'FAILURE_REASON',
    label: 'Failure / return reason',
    description: 'Checks the structured reason selected when an outcome was unsuccessful.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the committed execution event snapshot.',
    valueKind: 'enum',
    allowedOperators: ['equals', 'not_equals', 'is_present', 'is_missing'],
    compatibleTriggers: ['DELIVERY_OUTCOME_RECORDED'],
    options: [
      { value: 'RECIPIENT_UNAVAILABLE', label: 'Recipient unavailable' },
      { value: 'BUSINESS_CLOSED', label: 'Business closed' },
      { value: 'INCORRECT_ADDRESS', label: 'Incorrect or incomplete address' },
      { value: 'DELIVERY_REFUSED', label: 'Delivery refused' },
      { value: 'DAMAGED_GOODS', label: 'Damaged goods' },
      { value: 'VEHICLE_OR_OPERATIONAL_ISSUE', label: 'Vehicle or operational issue' },
      { value: 'INSUFFICIENT_TIME', label: 'Insufficient time' },
      { value: 'OTHER', label: 'Other' },
    ],
    defaultOperator: 'equals',
    defaultValue: 'RECIPIENT_UNAVAILABLE',
  },
  LOAD_UTILIZATION_PCT: {
    field: 'LOAD_UTILIZATION_PCT',
    label: 'Load capacity utilization (%)',
    description: 'Checks truck payload utilization percentage allocated on the load plan.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the load payload snapshot when the event occurred.',
    valueKind: 'number',
    allowedOperators: ['lt', 'lte', 'gt', 'gte'],
    compatibleTriggers: ['LOAD_PLAN_CREATED', 'LOAD_DISPATCHED'],
    min: 0,
    max: 200,
    unit: '%',
    defaultOperator: 'lt',
    defaultValue: 60,
  },
  DRIVER_MISSING: {
    field: 'DRIVER_MISSING',
    label: 'Driver assignment',
    description: 'Checks whether a driver is missing or already assigned on the created load plan.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the load plan snapshot when created.',
    valueKind: 'presence',
    allowedOperators: ['is_missing', 'is_present'],
    compatibleTriggers: ['LOAD_PLAN_CREATED'],
    defaultOperator: 'is_missing',
    defaultValue: null,
  },
  ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT: {
    field: 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
    label: 'Eligible unassigned deliveries',
    description:
      'Counts live PENDING deliveries eligible for load planning on the operating date (or unscheduled).',
    evaluationTiming: 'execution_time',
    timingExplanation: 'Queried live against your workspace queue at execution time.',
    valueKind: 'number',
    allowedOperators: ['gte', 'gt', 'equals', 'lt', 'lte'],
    compatibleTriggers: [
      'CSV_IMPORT_COMPLETED',
      'DELIVERY_OUTCOME_RECORDED',
      'LOAD_PLAN_CREATED',
      'LOAD_DISPATCHED',
      'LOAD_RECONCILED',
    ],
    min: 0,
    max: 500,
    unit: 'deliveries',
    defaultOperator: 'gte',
    defaultValue: 5,
  },
  RECONCILIATION_HAS_UNSUCCESSFUL: {
    field: 'RECONCILIATION_HAS_UNSUCCESSFUL',
    label: 'Load has unsuccessful deliveries',
    description: 'True when one or more dispatched stops ended as failed, returned, or not attempted.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the authoritative reconciliation summary at closure.',
    valueKind: 'boolean',
    allowedOperators: ['equals', 'not_equals'],
    compatibleTriggers: ['LOAD_RECONCILED'],
    options: [
      { value: 'true', label: 'Yes (one or more unsuccessful)' },
      { value: 'false', label: 'No (all delivered cleanly)' },
    ],
    defaultOperator: 'equals',
    defaultValue: true,
  },
  RECONCILIATION_UNSUCCESSFUL_COUNT: {
    field: 'RECONCILIATION_UNSUCCESSFUL_COUNT',
    label: 'Unsuccessful delivery count',
    description: 'Counts failed, returned, and not-attempted stops in the reconciliation summary.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the authoritative reconciliation summary at closure.',
    valueKind: 'number',
    allowedOperators: ['gte', 'gt', 'equals', 'lt', 'lte'],
    compatibleTriggers: ['LOAD_RECONCILED'],
    min: 0,
    max: 500,
    unit: 'stops',
    defaultOperator: 'gte',
    defaultValue: 1,
  },
  IMPORT_COMMITTED_COUNT: {
    field: 'IMPORT_COMMITTED_COUNT',
    label: 'Imported delivery records',
    description: 'Counts deliveries newly inserted or updated during the committed CSV import.',
    evaluationTiming: 'event_time',
    timingExplanation: 'Evaluated from the committed CSV import statistics.',
    valueKind: 'number',
    allowedOperators: ['gte', 'gt', 'equals', 'lt', 'lte'],
    compatibleTriggers: ['CSV_IMPORT_COMPLETED'],
    min: 0,
    max: 2000,
    unit: 'records',
    defaultOperator: 'gte',
    defaultValue: 1,
  },
};

export const ACTION_REGISTRY: Record<ActionType, ActionMeta> = {
  GENERATE_LOAD_PROPOSAL: {
    type: 'GENERATE_LOAD_PROPOSAL',
    label: 'Generate Optimized Load Proposal',
    shortLabel: 'Load Proposal',
    category: 'Proposal for Review',
    requiresReview: true,
    destinationLabel: 'Load Optimizer & Output Review',
    description:
      'Runs LoadFlow’s FFD Load Optimizer on eligible pending deliveries and available trucks to produce a reviewable multi-truck packing proposal.',
    sideEffectNotice:
      'Read-only proposal only — never commits load plans, assigns trucks, or dispatches vehicles automatically.',
    compatibleTriggers: [
      'CSV_IMPORT_COMPLETED',
      'DELIVERY_OUTCOME_RECORDED',
      'LOAD_PLAN_CREATED',
      'LOAD_DISPATCHED',
      'LOAD_RECONCILED',
    ],
    supportsMessageTemplate: false,
    supportsTitle: false,
    supportsTargetDateMode: true,
    supportsFollowUpLinks: false,
  },
  SEND_INTERNAL_NOTIFICATION: {
    type: 'SEND_INTERNAL_NOTIFICATION',
    label: 'Send Internal Notification',
    shortLabel: 'Internal Alert',
    category: 'Internal Alert',
    requiresReview: false,
    destinationLabel: 'Notification Center',
    description:
      'Posts an operational alert into LoadFlow’s existing Notification Center linking directly to the affected load, delivery, or run.',
    sideEffectNotice: 'Internal team notification only — never exposes data publicly.',
    compatibleTriggers: [
      'CSV_IMPORT_COMPLETED',
      'DELIVERY_OUTCOME_RECORDED',
      'LOAD_PLAN_CREATED',
      'LOAD_DISPATCHED',
      'LOAD_RECONCILED',
    ],
    supportsMessageTemplate: true,
    supportsTitle: true,
    supportsTargetDateMode: false,
    supportsFollowUpLinks: false,
  },
  GENERATE_FOLLOWUP_SUMMARY: {
    type: 'GENERATE_FOLLOWUP_SUMMARY',
    label: 'Generate Follow-Up Summary',
    shortLabel: 'Follow-Up Summary',
    category: 'Operational Summary',
    requiresReview: true,
    destinationLabel: 'Execution Detail & Exception Center',
    description:
      'Compiles a structured operational breakdown of execution outcomes and follow-up candidates with direct links to recovery workflows.',
    sideEffectNotice:
      'Informational breakdown only — never alters delivery statuses or re-plans shipments automatically.',
    compatibleTriggers: ['DELIVERY_OUTCOME_RECORDED', 'LOAD_RECONCILED'],
    supportsMessageTemplate: false,
    supportsTitle: true,
    supportsTargetDateMode: false,
    supportsFollowUpLinks: true,
  },
};

export function getCompatibleConditions(triggerType: TriggerType): ConditionMeta[] {
  return TRIGGER_REGISTRY[triggerType].compatibleConditions.map((f) => CONDITION_REGISTRY[f]);
}

export function getCompatibleActions(triggerType: TriggerType): ActionMeta[] {
  return TRIGGER_REGISTRY[triggerType].compatibleActions.map((a) => ACTION_REGISTRY[a]);
}
