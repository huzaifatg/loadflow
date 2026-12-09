// ─── Sprint 22 Strict Workflow Definition Validation ─────────────────────────
// Shared client + server structural, type, compatibility, and size checks.
// Treats every persisted/submitted workflow definition as untrusted input.

import { AUTOMATION_LIMITS } from './limits';
import {
  ACTION_REGISTRY,
  CONDITION_REGISTRY,
  OPERATOR_REGISTRY,
  TRIGGER_REGISTRY,
} from './registry';
import {
  ACTION_TYPES,
  CONDITION_FIELDS,
  CONDITION_OPERATORS,
  TRIGGER_TYPES,
  type ValidationIssue,
  type WorkflowConditionNode,
  type WorkflowDefinitionV1,
  type WorkflowValidationResult,
} from './types';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const DANGEROUS_URL_OR_SCRIPT_RE =
  /(javascript:|data:|<\s*script|\beval\b|\bFunction\s*\()/i;

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function utf8ByteSize(value: unknown): number {
  const json = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  return new TextEncoder().encode(json).length;
}

export function validateConditionNode(
  raw: unknown,
  triggerType: WorkflowDefinitionV1['trigger']['type'] | null,
  index: number
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const prefix = `conditions[${index}]`;

  if (!isRecord(raw)) {
    issues.push({ path: prefix, message: 'Condition must be an object.' });
    return issues;
  }

  const nodeId = typeof raw.id === 'string' ? raw.id : undefined;
  if (!nodeId || !SAFE_ID_RE.test(nodeId)) {
    issues.push({
      path: `${prefix}.id`,
      nodeId,
      message: 'Each condition requires a valid identifier.',
    });
  }

  const field = raw.field;
  if (typeof field !== 'string' || !CONDITION_FIELDS.includes(field as never)) {
    issues.push({
      path: `${prefix}.field`,
      nodeId,
      message: `Unsupported condition field "${String(field)}".`,
    });
    return issues;
  }

  const condMeta = CONDITION_REGISTRY[field as WorkflowConditionNode['field']];

  if (triggerType && !condMeta.compatibleTriggers.includes(triggerType)) {
    issues.push({
      path: `${prefix}.field`,
      nodeId,
      message: `"${condMeta.label}" cannot be used with trigger "${TRIGGER_REGISTRY[triggerType].label}".`,
    });
  }

  const operator = raw.operator;
  if (
    typeof operator !== 'string' ||
    !CONDITION_OPERATORS.includes(operator as never)
  ) {
    issues.push({
      path: `${prefix}.operator`,
      nodeId,
      message: `Unsupported operator "${String(operator)}".`,
    });
    return issues;
  }

  if (!condMeta.allowedOperators.includes(operator as never)) {
    issues.push({
      path: `${prefix}.operator`,
      nodeId,
      message: `Operator "${OPERATOR_REGISTRY[operator as WorkflowConditionNode['operator']].label}" is not valid for "${condMeta.label}".`,
    });
    return issues;
  }

  const opMeta = OPERATOR_REGISTRY[operator as WorkflowConditionNode['operator']];
  if (!opMeta.requiresValue) {
    return issues;
  }

  const val = raw.value;
  if (val === undefined || val === null || val === '') {
    issues.push({
      path: `${prefix}.value`,
      nodeId,
      message: `"${condMeta.label}" requires a comparison value.`,
    });
    return issues;
  }

  if (condMeta.valueKind === 'number') {
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) {
      issues.push({
        path: `${prefix}.value`,
        nodeId,
        message: `"${condMeta.label}" requires a valid finite number.`,
      });
      return issues;
    }
    if (condMeta.min !== undefined && num < condMeta.min) {
      issues.push({
        path: `${prefix}.value`,
        nodeId,
        message: `"${condMeta.label}" must be at least ${condMeta.min}.`,
      });
    }
    if (condMeta.max !== undefined && num > condMeta.max) {
      issues.push({
        path: `${prefix}.value`,
        nodeId,
        message: `"${condMeta.label}" must be at most ${condMeta.max}.`,
      });
    }
  } else if (condMeta.valueKind === 'boolean') {
    if (typeof val !== 'boolean' && val !== 'true' && val !== 'false') {
      issues.push({
        path: `${prefix}.value`,
        nodeId,
        message: `"${condMeta.label}" requires a true/false value.`,
      });
    }
  } else if (condMeta.valueKind === 'enum') {
    const allowed = new Set((condMeta.options ?? []).map((o) => o.value));
    if (typeof val !== 'string' || !allowed.has(val)) {
      issues.push({
        path: `${prefix}.value`,
        nodeId,
        message: `Select a valid option for "${condMeta.label}".`,
      });
    }
  }

  return issues;
}

export function validateWorkflowDefinition(raw: unknown): WorkflowValidationResult {
  const issues: ValidationIssue[] = [];
  const byteSize = utf8ByteSize(raw);

  if (byteSize > AUTOMATION_LIMITS.MAX_DEFINITION_BYTES) {
    issues.push({
      path: 'definition',
      message: `Workflow definition exceeds maximum size (${AUTOMATION_LIMITS.MAX_DEFINITION_BYTES} bytes).`,
    });
    return { valid: false, issues, byteSize };
  }

  if (!isRecord(raw)) {
    issues.push({ path: 'definition', message: 'Workflow definition must be an object.' });
    return { valid: false, issues, byteSize };
  }

  if (raw.schemaVersion !== 1) {
    issues.push({
      path: 'schemaVersion',
      message: 'Unsupported workflow schemaVersion (expected 1).',
    });
  }

  // Trigger validation
  let triggerType: WorkflowDefinitionV1['trigger']['type'] | null = null;
  if (!isRecord(raw.trigger) || typeof raw.trigger.type !== 'string') {
    issues.push({ path: 'trigger.type', message: 'Select a valid trigger event.' });
  } else if (!TRIGGER_TYPES.includes(raw.trigger.type as never)) {
    issues.push({
      path: 'trigger.type',
      message: `Unsupported trigger "${raw.trigger.type}".`,
    });
  } else {
    triggerType = raw.trigger.type as WorkflowDefinitionV1['trigger']['type'];
  }

  // Conditions validation
  if (!Array.isArray(raw.conditions)) {
    issues.push({ path: 'conditions', message: 'Conditions must be a list.' });
  } else {
    if (raw.conditions.length > AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW) {
      issues.push({
        path: 'conditions',
        message: `Workflows can include at most ${AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW} conditions.`,
      });
    }
    const seenConditionIds = new Set<string>();
    raw.conditions.forEach((cond, idx) => {
      if (isRecord(cond) && typeof cond.id === 'string') {
        if (seenConditionIds.has(cond.id)) {
          issues.push({
            path: `conditions[${idx}].id`,
            nodeId: cond.id,
            message: 'Duplicate condition ID.',
          });
        }
        seenConditionIds.add(cond.id);
      }
      issues.push(...validateConditionNode(cond, triggerType, idx));
    });
  }

  // Actions validation
  if (!Array.isArray(raw.actions)) {
    issues.push({ path: 'actions', message: 'Actions must be a list.' });
  } else {
    if (raw.actions.length === 0) {
      issues.push({
        path: 'actions',
        message: 'Add at least one action so the workflow performs a result.',
      });
    } else if (raw.actions.length > AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW) {
      issues.push({
        path: 'actions',
        message: `Workflows can include at most ${AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW} actions.`,
      });
    }

    const seenActionIds = new Set<string>();
    raw.actions.forEach((act, idx) => {
      const prefix = `actions[${idx}]`;
      if (!isRecord(act)) {
        issues.push({ path: prefix, message: 'Action must be an object.' });
        return;
      }
      const nodeId = typeof act.id === 'string' ? act.id : undefined;
      if (!nodeId || !SAFE_ID_RE.test(nodeId)) {
        issues.push({
          path: `${prefix}.id`,
          nodeId,
          message: 'Each action requires a valid identifier.',
        });
      } else {
        if (seenActionIds.has(nodeId)) {
          issues.push({
            path: `${prefix}.id`,
            nodeId,
            message: 'Duplicate action ID.',
          });
        }
        seenActionIds.add(nodeId);
      }

      if (typeof act.type !== 'string' || !ACTION_TYPES.includes(act.type as never)) {
        issues.push({
          path: `${prefix}.type`,
          nodeId,
          message: `Unsupported action "${String(act.type)}".`,
        });
        return;
      }

      const actMeta = ACTION_REGISTRY[act.type as WorkflowDefinitionV1['actions'][number]['type']];
      if (triggerType && !actMeta.compatibleTriggers.includes(triggerType)) {
        issues.push({
          path: `${prefix}.type`,
          nodeId,
          message: `"${actMeta.label}" cannot be used with trigger "${TRIGGER_REGISTRY[triggerType].label}".`,
        });
      }

      if (act.label !== undefined && typeof act.label !== 'string') {
        issues.push({ path: `${prefix}.label`, nodeId, message: 'Action label must be text.' });
      }

      if (act.config !== undefined) {
        if (!isRecord(act.config)) {
          issues.push({
            path: `${prefix}.config`,
            nodeId,
            message: 'Action config must be an object.',
          });
          return;
        }
        const cfg = act.config;
        if (cfg.targetDateMode !== undefined) {
          if (cfg.targetDateMode !== 'event_date' && cfg.targetDateMode !== 'today') {
            issues.push({
              path: `${prefix}.config.targetDateMode`,
              nodeId,
              message: 'targetDateMode must be "event_date" or "today".',
            });
          }
        }
        if (cfg.severity !== undefined && cfg.severity !== 'info' && cfg.severity !== 'warning') {
          issues.push({
            path: `${prefix}.config.severity`,
            nodeId,
            message: 'Notification severity must be "info" or "warning".',
          });
        }
        if (cfg.title !== undefined) {
          if (typeof cfg.title !== 'string' || cfg.title.length > 80) {
            issues.push({
              path: `${prefix}.config.title`,
              nodeId,
              message: 'Custom title must be <= 80 characters.',
            });
          } else if (DANGEROUS_URL_OR_SCRIPT_RE.test(cfg.title)) {
            issues.push({
              path: `${prefix}.config.title`,
              nodeId,
              message: 'Custom title contains disallowed content.',
            });
          }
        }
        if (cfg.messageTemplate !== undefined) {
          if (
            typeof cfg.messageTemplate !== 'string' ||
            cfg.messageTemplate.length > AUTOMATION_LIMITS.MAX_MESSAGE_LENGTH
          ) {
            issues.push({
              path: `${prefix}.config.messageTemplate`,
              nodeId,
              message: `Custom message must be <= ${AUTOMATION_LIMITS.MAX_MESSAGE_LENGTH} characters.`,
            });
          } else if (DANGEROUS_URL_OR_SCRIPT_RE.test(cfg.messageTemplate)) {
            issues.push({
              path: `${prefix}.config.messageTemplate`,
              nodeId,
              message: 'Custom message contains disallowed content.',
            });
          }
        }
        if (
          act.type === 'SEND_INTERNAL_NOTIFICATION' &&
          cfg.messageTemplate !== undefined &&
          typeof cfg.messageTemplate === 'string' &&
          cfg.messageTemplate.trim().length === 0
        ) {
          issues.push({
            path: `${prefix}.config.messageTemplate`,
            nodeId,
            message: 'Enter a non-empty notification message (or clear to use default text).',
          });
        }
      }
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    byteSize,
  };
}

/** Normalize validated numeric fields cleanly so numbers stored as strings behave consistently. */
export function normalizeWorkflowDefinition(def: WorkflowDefinitionV1): WorkflowDefinitionV1 {
  return {
    schemaVersion: 1,
    trigger: { type: def.trigger.type },
    conditions: def.conditions.map((c) => {
      const meta = CONDITION_REGISTRY[c.field];
      const op = OPERATOR_REGISTRY[c.operator];
      let value = c.value ?? null;
      if (!op.requiresValue) {
        value = null;
      } else if (meta.valueKind === 'number' && value !== null) {
        value = Number(value);
      } else if (meta.valueKind === 'boolean' && value !== null) {
        value = value === true || value === 'true';
      }
      return {
        id: c.id.trim(),
        field: c.field,
        operator: c.operator,
        value,
      };
    }),
    actions: def.actions.map((a) => ({
      id: a.id.trim(),
      type: a.type,
      ...(a.label ? { label: a.label.trim().slice(0, 80) } : {}),
      ...(a.config
        ? {
            config: {
              ...(a.config.targetDateMode ? { targetDateMode: a.config.targetDateMode } : {}),
              ...(a.config.title ? { title: a.config.title.trim() } : {}),
              ...(a.config.messageTemplate
                ? { messageTemplate: a.config.messageTemplate.trim() }
                : {}),
              ...(a.config.severity ? { severity: a.config.severity } : {}),
              ...(typeof a.config.includeFollowUpLinks === 'boolean'
                ? { includeFollowUpLinks: a.config.includeFollowUpLinks }
                : {}),
            },
          }
        : {}),
    })),
  };
}
