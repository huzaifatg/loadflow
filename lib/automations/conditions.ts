// ─── Sprint 22 Condition Evaluator ───────────────────────────────────────────
// Evaluates typed conditions against event-time snapshot payload or live
// execution-time workspace queries, returning clear human explanations.

import { CONDITION_REGISTRY } from './registry';
import type {
  ConditionEvaluationResult,
  ConditionOperator,
  WorkflowConditionNode,
} from './types';
import {
  countEligiblePendingDeliveries,
  type OptimizeProposalDb,
} from '@/lib/services/load-optimizer';

export interface ConditionEvaluationContext {
  db: Pick<OptimizeProposalDb, 'delivery'> | null;
  companyId: string;
  payload: Record<string, unknown>;
  now?: Date;
  /** Optional explicit override used in deterministic synthetic dry-run tests. */
  sampleEligibleCount?: number;
}

function compareValues(
  operator: ConditionOperator,
  actual: string | number | boolean | null,
  expected: string | number | boolean | null
): boolean {
  switch (operator) {
    case 'is_present':
      return actual !== null && actual !== undefined && actual !== '' && actual !== false;
    case 'is_missing':
      return actual === null || actual === undefined || actual === '' || actual === false;
    case 'equals':
      return actual === expected;
    case 'not_equals':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
  }
}

function formatReadableValue(
  field: WorkflowConditionNode['field'],
  val: string | number | boolean | null
): string {
  if (val === null || val === undefined || val === '') return 'none';
  const meta = CONDITION_REGISTRY[field];
  if (meta?.options) {
    const opt = meta.options.find((o) => o.value === String(val));
    if (opt) return opt.label;
  }
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (meta?.unit) return `${val} ${meta.unit}`;
  return String(val);
}

export async function evaluateWorkflowConditions(
  ctx: ConditionEvaluationContext,
  conditions: WorkflowConditionNode[]
): Promise<{
  allPassed: boolean;
  results: ConditionEvaluationResult[];
}> {
  const results: ConditionEvaluationResult[] = [];
  let cachedEligibleCount: number | null = null;

  for (const cond of conditions) {
    const meta = CONDITION_REGISTRY[cond.field];
    let actual: string | number | boolean | null = null;

    switch (cond.field) {
      case 'DELIVERY_OUTCOME':
        actual = typeof ctx.payload.outcome === 'string' ? ctx.payload.outcome : null;
        break;
      case 'FAILURE_REASON':
        actual = typeof ctx.payload.reasonCode === 'string' ? ctx.payload.reasonCode : null;
        break;
      case 'LOAD_UTILIZATION_PCT':
        actual =
          typeof ctx.payload.utilizationPct === 'number'
            ? ctx.payload.utilizationPct
            : Number.isFinite(Number(ctx.payload.utilizationPct))
              ? Number(ctx.payload.utilizationPct)
              : null;
        break;
      case 'DRIVER_MISSING': {
        const hasDriver = Boolean(ctx.payload.hasDriver);
        // For DRIVER_MISSING: is_missing checks "!hasDriver" (missing=true), is_present checks "hasDriver"
        actual = cond.operator === 'is_missing' ? hasDriver : hasDriver;
        break;
      }
      case 'RECONCILIATION_HAS_UNSUCCESSFUL':
        actual = Boolean(ctx.payload.hasUnsuccessful);
        break;
      case 'RECONCILIATION_UNSUCCESSFUL_COUNT':
        actual =
          typeof ctx.payload.unsuccessfulCount === 'number'
            ? ctx.payload.unsuccessfulCount
            : Number(ctx.payload.unsuccessfulCount ?? 0);
        break;
      case 'IMPORT_COMMITTED_COUNT':
        actual =
          typeof ctx.payload.totalCommitted === 'number'
            ? ctx.payload.totalCommitted
            : Number(ctx.payload.inserted ?? 0) + Number(ctx.payload.updated ?? 0);
        break;
      case 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT': {
        if (cachedEligibleCount === null) {
          if (typeof ctx.sampleEligibleCount === 'number') {
            cachedEligibleCount = ctx.sampleEligibleCount;
          } else if (ctx.db) {
            const rawDate =
              typeof ctx.payload.targetDate === 'string'
                ? new Date(ctx.payload.targetDate)
                : typeof ctx.payload.planDate === 'string'
                  ? new Date(ctx.payload.planDate)
                  : ctx.now ?? new Date();
            const targetDate = isNaN(rawDate.getTime()) ? (ctx.now ?? new Date()) : rawDate;
            cachedEligibleCount = await countEligiblePendingDeliveries(
              ctx.db,
              ctx.companyId,
              targetDate
            );
          } else {
            cachedEligibleCount = 0;
          }
        }
        actual = cachedEligibleCount;
        break;
      }
    }

    let expected: string | number | boolean | null = cond.value ?? null;
    if (meta.valueKind === 'boolean' && expected !== null) {
      expected = expected === true || expected === 'true';
    } else if (meta.valueKind === 'number' && expected !== null) {
      expected = Number(expected);
    }

    const passed =
      cond.field === 'DRIVER_MISSING'
        ? cond.operator === 'is_missing'
          ? actual === false
          : actual === true
        : compareValues(cond.operator, actual, expected);

    const explanation = buildConditionExplanation(cond, actual, expected, passed);
    results.push({
      conditionId: cond.id,
      field: cond.field,
      operator: cond.operator,
      evaluationTiming: meta.evaluationTiming,
      passed,
      actualValue: actual,
      expectedValue: expected,
      explanation,
    });
  }

  return {
    allPassed: results.every((r) => r.passed),
    results,
  };
}

function buildConditionExplanation(
  cond: WorkflowConditionNode,
  actual: string | number | boolean | null,
  expected: string | number | boolean | null,
  passed: boolean
): string {
  const prefix = passed ? 'Condition met' : 'Condition not met';

  if (cond.field === 'DRIVER_MISSING') {
    const hasDriver = actual === true;
    return `${prefix}: ${hasDriver ? 'a driver is assigned to the plan' : 'no driver is assigned to the plan'}.`;
  }

  if (cond.field === 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT') {
    return `${prefix}: ${actual ?? 0} eligible unassigned deliveries found (${cond.operator} ${expected ?? 0} expected).`;
  }

  const meta = CONDITION_REGISTRY[cond.field];
  if (cond.operator === 'is_present' || cond.operator === 'is_missing') {
    return `${prefix}: ${meta.label.toLowerCase()} was ${actual ? formatReadableValue(cond.field, actual) : 'empty'}.`;
  }

  return `${prefix}: ${meta.label.toLowerCase()} was ${formatReadableValue(cond.field, actual)} (expected ${cond.operator.replace('_', ' ')} ${formatReadableValue(cond.field, expected)}).`;
}
