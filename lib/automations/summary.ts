// ─── Sprint 22 Deterministic Human-Readable Workflow Summary ─────────────────
// Converts a validated WHEN -> IF -> THEN workflow definition into clear English
// without any AI/LLM dependency. Safe for both client and server bundles.

import {
  CONDITION_REGISTRY,
  OPERATOR_REGISTRY,
  TRIGGER_REGISTRY,
} from './registry';
import type { WorkflowConditionNode, WorkflowDefinitionV1 } from './types';

function formatConditionValue(cond: WorkflowConditionNode): string {
  const meta = CONDITION_REGISTRY[cond.field];
  if (!meta) return String(cond.value ?? '');

  if (cond.field === 'DRIVER_MISSING') {
    return cond.operator === 'is_missing' ? 'driver is missing' : 'driver is assigned';
  }

  if (meta.valueKind === 'boolean') {
    const boolVal = cond.value === true || cond.value === 'true';
    const positive = cond.operator === 'equals' ? boolVal : !boolVal;
    return positive
      ? 'one or more deliveries were unsuccessful'
      : 'all deliveries were delivered cleanly';
  }

  if (meta.valueKind === 'enum' && meta.options) {
    const match = meta.options.find((o) => o.value === String(cond.value));
    const display = match ? match.label.toLowerCase() : String(cond.value ?? '');
    if (cond.operator === 'is_present') return 'a failure reason is recorded';
    if (cond.operator === 'is_missing') return 'no failure reason is recorded';
    const opPhrase = cond.operator === 'not_equals' ? 'is not' : 'is';
    return `${meta.label.toLowerCase()} ${opPhrase} ${display}`;
  }

  if (cond.field === 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT') {
    const opPhrase = OPERATOR_REGISTRY[cond.operator]?.phrase ?? cond.operator;
    return `${opPhrase} ${cond.value ?? 0} eligible deliveries remain unassigned`;
  }

  if (cond.field === 'IMPORT_COMMITTED_COUNT') {
    const opPhrase = OPERATOR_REGISTRY[cond.operator]?.phrase ?? cond.operator;
    return `${opPhrase} ${cond.value ?? 0} deliveries were imported`;
  }

  if (cond.field === 'LOAD_UTILIZATION_PCT') {
    const opPhrase = OPERATOR_REGISTRY[cond.operator]?.phrase ?? cond.operator;
    return `capacity utilization ${opPhrase} ${cond.value ?? 0}%`;
  }

  if (cond.field === 'RECONCILIATION_UNSUCCESSFUL_COUNT') {
    const opPhrase = OPERATOR_REGISTRY[cond.operator]?.phrase ?? cond.operator;
    return `unsuccessful stops ${opPhrase} ${cond.value ?? 0}`;
  }

  return `${meta.label} ${OPERATOR_REGISTRY[cond.operator]?.phrase ?? cond.operator} ${cond.value ?? ''}`;
}

export function formatActionPhrase(action: WorkflowDefinitionV1['actions'][number]): string {
  switch (action.type) {
    case 'GENERATE_LOAD_PROPOSAL': {
      const mode = action.config?.targetDateMode === 'today' ? "for today's queue" : 'for the event date';
      return `generate an optimized load proposal for review (${mode})`;
    }
    case 'SEND_INTERNAL_NOTIFICATION':
      return action.config?.title
        ? `send internal alert "${action.config.title}"`
        : 'send an internal team alert in Notification Center';
    case 'GENERATE_FOLLOWUP_SUMMARY':
      return 'generate a structured follow-up summary';
    default: {
      const unreachableType: string = action.type;
      return unreachableType;
    }
  }
}

export function generateHumanSummary(def: WorkflowDefinitionV1): string {
  const triggerMeta = TRIGGER_REGISTRY[def.trigger.type];
  const whenPart = triggerMeta ? capitalizeFirst(triggerMeta.whenClause) : 'When event occurs';

  const ifParts = def.conditions.map(formatConditionValue);
  const ifClause =
    ifParts.length > 0 ? `, if ${ifParts.join(' and ')}` : '';

  const thenParts = def.actions.map(formatActionPhrase);
  const thenClause =
    thenParts.length === 0
      ? ', take no actions yet'
      : thenParts.length === 1
        ? `, ${thenParts[0]}`
        : `, ${thenParts.slice(0, -1).join(', ')} and ${thenParts[thenParts.length - 1]}`;

  return `${whenPart}${ifClause}${thenClause}.`;
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
