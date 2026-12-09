// ─── Sprint 22 Automation Types ─────────────────────────────────────────────
// Pure client- and server-safe TypeScript domain types for LoadFlow Studio.

export const AUTOMATION_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
export type AutomationStatus = (typeof AUTOMATION_STATUSES)[number];

export const TRIGGER_TYPES = [
  'CSV_IMPORT_COMPLETED',
  'DELIVERY_OUTCOME_RECORDED',
  'LOAD_PLAN_CREATED',
  'LOAD_DISPATCHED',
  'LOAD_RECONCILED',
] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

export const CONDITION_FIELDS = [
  'DELIVERY_OUTCOME',
  'FAILURE_REASON',
  'LOAD_UTILIZATION_PCT',
  'DRIVER_MISSING',
  'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
  'RECONCILIATION_HAS_UNSUCCESSFUL',
  'RECONCILIATION_UNSUCCESSFUL_COUNT',
  'IMPORT_COMMITTED_COUNT',
] as const;
export type ConditionField = (typeof CONDITION_FIELDS)[number];

export const CONDITION_OPERATORS = [
  'equals',
  'not_equals',
  'gt',
  'gte',
  'lt',
  'lte',
  'is_present',
  'is_missing',
] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export const ACTION_TYPES = [
  'GENERATE_LOAD_PROPOSAL',
  'SEND_INTERNAL_NOTIFICATION',
  'GENERATE_FOLLOWUP_SUMMARY',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const EXECUTION_STATUSES = [
  'QUEUED',
  'RUNNING',
  'SUCCEEDED',
  'SKIPPED',
  'FAILED',
  'CANCELLED',
] as const;
export type AutomationExecutionStatus = (typeof EXECUTION_STATUSES)[number];

export const ACTION_RUN_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'SKIPPED'] as const;
export type AutomationActionRunStatus = (typeof ACTION_RUN_STATUSES)[number];

export interface WorkflowConditionNode {
  id: string;
  field: ConditionField;
  operator: ConditionOperator;
  value?: string | number | boolean | null;
}

export interface WorkflowActionConfig {
  targetDateMode?: 'event_date' | 'today';
  title?: string;
  messageTemplate?: string;
  severity?: 'info' | 'warning';
  includeFollowUpLinks?: boolean;
}

export interface WorkflowActionNode {
  id: string;
  type: ActionType;
  label?: string;
  config?: WorkflowActionConfig;
}

export interface WorkflowDefinitionV1 {
  schemaVersion: 1;
  trigger: {
    type: TriggerType;
  };
  conditions: WorkflowConditionNode[];
  actions: WorkflowActionNode[];
}

export interface ValidationIssue {
  path: string;
  nodeId?: string;
  message: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  byteSize: number;
}

export interface ConditionEvaluationResult {
  conditionId: string;
  field: ConditionField;
  operator: ConditionOperator;
  evaluationTiming: 'event_time' | 'execution_time';
  passed: boolean;
  actualValue: string | number | boolean | null;
  expectedValue: string | number | boolean | null;
  explanation: string;
}

export interface LoadProposalOutputPayload {
  kind: 'LOAD_PROPOSAL';
  generatedAt: string;
  targetDate: string;
  targetDateLabel: string;
  revalidatedAt?: string;
  stats: {
    totalDeliveries: number;
    assignedCount: number;
    unassignedCount: number;
    plansCreated: number;
    trucksUsed: number;
    trucksAvailable: number;
    avgUtilization: number;
  };
  plans: {
    truckId: string;
    truckName: string;
    truckPlateNumber: string;
    truckCapacity: number;
    totalWeight: number;
    utilizationPct: number;
    deliveries: {
      id: string;
      customerName: string;
      deliveryAddress: string;
      weight: number;
    }[];
  }[];
  unassigned: {
    id: string;
    customerName: string;
    weight: number;
    reason: string;
  }[];
  assumptions: string;
  reviewHref: string;
}

export interface NotificationOutputPayload {
  kind: 'INTERNAL_NOTIFICATION';
  title: string;
  message: string;
  severity: 'info' | 'warning';
  entityType: 'AUTOMATION' | 'LOAD_PLAN' | 'DELIVERY';
  entityId: string;
  targetHref: string;
  recordedAt: string;
}

export interface FollowUpSummaryOutputPayload {
  kind: 'FOLLOWUP_SUMMARY';
  generatedAt: string;
  sourceTrigger: TriggerType;
  headline: string;
  loadPlanId?: string;
  loadPlanRef?: string;
  deliveryId?: string;
  customerName?: string;
  outcome?: string;
  reasonLabel?: string;
  breakdown?: {
    totalDeliveries: number;
    deliveredCount: number;
    failedAttemptCount: number;
    returnedCount: number;
    notAttemptedCount: number;
  };
  followUpItems: {
    deliveryId: string;
    customerName: string;
    status: string;
    reasonLabel?: string | null;
    href: string;
  }[];
  primaryHref: string;
}

export type ActionOutputPayload =
  | LoadProposalOutputPayload
  | NotificationOutputPayload
  | FollowUpSummaryOutputPayload;

export interface ActionPreviewResult {
  stepId: string;
  sortOrder: number;
  actionType: ActionType;
  status: 'PREVIEW_READY' | 'SKIPPED' | 'UNAVAILABLE';
  summary: string;
  outputType?: ActionOutputPayload['kind'];
  outputPayload?: ActionOutputPayload;
  targetHref?: string;
}

export interface SimulationResult {
  valid: boolean;
  validationIssues: ValidationIssue[];
  mode: 'sample' | 'workspace';
  isDryRun: true;
  humanSummary: string;
  trigger: {
    type: TriggerType;
    recognized: boolean;
    label: string;
    sourceLabel: string;
    eventOccurredAt: string;
    eventSummary: string;
  };
  conditions: ConditionEvaluationResult[];
  allConditionsPassed: boolean;
  actions: ActionPreviewResult[];
  overallStatus: 'WOULD_SUCCEED' | 'WOULD_SKIP' | 'INVALID' | 'DATA_UNAVAILABLE';
  summaryMessage: string;
}

export interface ProposalRevalidationResult {
  stillValid: boolean;
  checkedAt: string;
  staleReasons: string[];
}

export interface AutomationTemplateSpec {
  key: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  definition: WorkflowDefinitionV1;
}
