import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkflowDefinition, normalizeWorkflowDefinition } from '../validation';
import { generateHumanSummary } from '../summary';
import { AUTOMATION_TEMPLATES, buildSampleEventPayload } from '../templates';
import { AUTOMATION_LIMITS } from '../limits';
import { TRIGGER_TYPES, type WorkflowDefinitionV1 } from '../types';

describe('Sprint 22 — Workflow Configuration Validation & Templates', () => {
  it('validates all built-in templates and generates readable deterministic summaries', () => {
    for (const tpl of AUTOMATION_TEMPLATES) {
      const res = validateWorkflowDefinition(tpl.definition);
      assert.equal(res.valid, true, `Template ${tpl.key} failed validation: ${JSON.stringify(res.issues)}`);
      const summary = generateHumanSummary(tpl.definition);
      assert.ok(summary.length > 20, `Summary too short for ${tpl.key}`);
      assert.ok(summary.endsWith('.'));
    }

    for (const t of TRIGGER_TYPES) {
      const sample = buildSampleEventPayload(t);
      assert.ok(sample.entityId);
      assert.ok(sample.payload);
    }
  });

  it('rejects unsupported trigger, unsupported action, and empty action list', () => {
    const badTrigger = {
      schemaVersion: 1,
      trigger: { type: 'EXCEPTION_REFRESHED' },
      conditions: [],
      actions: [{ id: 'a1', type: 'SEND_INTERNAL_NOTIFICATION' }],
    };
    const r1 = validateWorkflowDefinition(badTrigger);
    assert.equal(r1.valid, false);
    assert.ok(r1.issues.some((i) => i.path === 'trigger.type'));

    const badAction = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [],
      actions: [{ id: 'a1', type: 'EXECUTE_SHELL_SCRIPT' }],
    };
    const r2 = validateWorkflowDefinition(badAction);
    assert.equal(r2.valid, false);
    assert.ok(r2.issues.some((i) => i.path === 'actions[0].type'));

    const emptyActions: WorkflowDefinitionV1 = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [],
      actions: [],
    };
    const r3 = validateWorkflowDefinition(emptyActions);
    assert.equal(r3.valid, false);
    assert.ok(r3.issues.some((i) => i.path === 'actions'));
  });

  it('rejects incompatible trigger-condition and trigger-action pairs', () => {
    const incompatibleCondition = {
      schemaVersion: 1,
      trigger: { type: 'CSV_IMPORT_COMPLETED' },
      conditions: [
        { id: 'c1', field: 'FAILURE_REASON', operator: 'equals', value: 'DAMAGED_GOODS' },
      ],
      actions: [{ id: 'a1', type: 'GENERATE_LOAD_PROPOSAL' }],
    };
    const r1 = validateWorkflowDefinition(incompatibleCondition);
    assert.equal(r1.valid, false);
    assert.ok(r1.issues.some((i) => i.message.includes('cannot be used with trigger')));

    const incompatibleAction = {
      schemaVersion: 1,
      trigger: { type: 'CSV_IMPORT_COMPLETED' },
      conditions: [],
      actions: [{ id: 'a1', type: 'GENERATE_FOLLOWUP_SUMMARY' }],
    };
    const r2 = validateWorkflowDefinition(incompatibleAction);
    assert.equal(r2.valid, false);
    assert.ok(r2.issues.some((i) => i.path === 'actions[0].type'));
  });

  it('rejects invalid operators, invalid thresholds, missing values, and script content', () => {
    const badOp = {
      schemaVersion: 1,
      trigger: { type: 'DELIVERY_OUTCOME_RECORDED' },
      conditions: [
        { id: 'c1', field: 'DELIVERY_OUTCOME', operator: 'gt', value: 'FAILED_ATTEMPT' },
      ],
      actions: [{ id: 'a1', type: 'SEND_INTERNAL_NOTIFICATION' }],
    };
    assert.equal(validateWorkflowDefinition(badOp).valid, false);

    const outOfRange = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [
        { id: 'c1', field: 'LOAD_UTILIZATION_PCT', operator: 'lt', value: -5 },
      ],
      actions: [{ id: 'a1', type: 'SEND_INTERNAL_NOTIFICATION' }],
    };
    assert.equal(validateWorkflowDefinition(outOfRange).valid, false);

    const missingVal = {
      schemaVersion: 1,
      trigger: { type: 'CSV_IMPORT_COMPLETED' },
      conditions: [
        { id: 'c1', field: 'IMPORT_COMMITTED_COUNT', operator: 'gte', value: '' },
      ],
      actions: [{ id: 'a1', type: 'GENERATE_LOAD_PROPOSAL' }],
    };
    assert.equal(validateWorkflowDefinition(missingVal).valid, false);

    const xssPayload = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [],
      actions: [
        {
          id: 'a1',
          type: 'SEND_INTERNAL_NOTIFICATION',
          config: { title: '<script>alert(1)</script>' },
        },
      ],
    };
    assert.equal(validateWorkflowDefinition(xssPayload).valid, false);
  });

  it('enforces max conditions, max actions, and max definition payload byte size', () => {
    const tooManyConds = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_RECONCILED' },
      conditions: Array.from({ length: AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW + 1 }, (_, i) => ({
        id: `c-${i}`,
        field: 'RECONCILIATION_UNSUCCESSFUL_COUNT',
        operator: 'gte',
        value: i + 1,
      })),
      actions: [{ id: 'a1', type: 'GENERATE_FOLLOWUP_SUMMARY' }],
    };
    assert.equal(validateWorkflowDefinition(tooManyConds).valid, false);

    const tooManyActions = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_RECONCILED' },
      conditions: [],
      actions: Array.from({ length: AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW + 1 }, (_, i) => ({
        id: `a-${i}`,
        type: 'SEND_INTERNAL_NOTIFICATION',
      })),
    };
    assert.equal(validateWorkflowDefinition(tooManyActions).valid, false);

    const hugePayload = {
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [],
      actions: [
        {
          id: 'a1',
          type: 'SEND_INTERNAL_NOTIFICATION',
          label: 'X'.repeat(AUTOMATION_LIMITS.MAX_DEFINITION_BYTES + 100),
        },
      ],
    };
    assert.equal(validateWorkflowDefinition(hugePayload).valid, false);
  });

  it('normalizes numeric condition strings and clears unneeded presence values cleanly', () => {
    const normalized = normalizeWorkflowDefinition({
      schemaVersion: 1,
      trigger: { type: 'LOAD_PLAN_CREATED' },
      conditions: [
        { id: 'c1', field: 'LOAD_UTILIZATION_PCT', operator: 'lt', value: '55' as unknown as number },
        { id: 'c2', field: 'DRIVER_MISSING', operator: 'is_missing', value: 'ignored' },
      ],
      actions: [
        {
          id: 'a1',
          type: 'SEND_INTERNAL_NOTIFICATION',
          config: { title: '  Under-loaded plan  ', messageTemplate: '  Add more stops  ' },
        },
      ],
    });

    assert.equal(normalized.conditions[0].value, 55);
    assert.equal(normalized.conditions[1].value, null);
    assert.equal(normalized.actions[0].config?.title, 'Under-loaded plan');
  });
});
