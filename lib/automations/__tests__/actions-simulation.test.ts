import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAutomationTestDb } from './mock-automation-db';
import { AUTOMATION_TEMPLATES } from '../templates';
import { testWorkflowDefinition } from '../simulator';
import { handleGenerateLoadProposal, revalidateLoadProposal } from '../handlers/load-proposal';
import { handleGenerateFollowUpSummary } from '../handlers/followup-summary';
import type { LoadProposalOutputPayload } from '../types';

const COMP_A = '11111111-1111-4111-8111-111111111111';

describe('Sprint 22 — Action Handlers, Proposal Revalidation & Dry-Run Simulation', () => {
  it('reuses Load Optimizer safely without modifying DB and revalidates stale proposals', async () => {
    const db = createAutomationTestDb();
    const res = await handleGenerateLoadProposal({
      db,
      companyId: COMP_A,
      automationId: '00000000-0000-4000-8000-000000000010',
      automationName: 'Auto Planning',
      executionId: '00000000-0000-4000-8000-000000000020',
      triggerType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000030',
      payload: { targetDate: '2026-12-09' },
      occurredAt: new Date('2026-12-09T10:00:00Z'),
      dryRun: false,
      actionNode: {
        id: 'act-1',
        type: 'GENERATE_LOAD_PROPOSAL',
        config: { targetDateMode: 'today' },
      },
      now: new Date('2026-12-09T10:00:00Z'),
    });

    assert.equal(res.status, 'SUCCEEDED');
    assert.equal(res.outputType, 'LOAD_PROPOSAL');
    const proposal = res.outputPayload as LoadProposalOutputPayload;
    assert.equal(proposal.stats.assignedCount, 2);
    assert.equal(proposal.stats.plansCreated, 1);
    // Zero automatic LoadPlan writes
    assert.equal(db.state.loadPlans.length, 0);

    // Live revalidation passes while deliveries stay PENDING & truck AVAILABLE
    const validCheck = await revalidateLoadProposal(db, COMP_A, proposal);
    assert.equal(validCheck.stillValid, true);
    assert.equal(validCheck.staleReasons.length, 0);

    // Once one delivery becomes ASSIGNED, revalidation flags staleness accurately
    db.state.deliveries[0].status = 'ASSIGNED';
    const staleCheck = await revalidateLoadProposal(db, COMP_A, proposal);
    assert.equal(staleCheck.stillValid, false);
    assert.ok(staleCheck.staleReasons.some((r) => r.includes('FreshMart')));
  });

  it('Scenario D: builds deterministic reconciliation summary with follow-up links', async () => {
    const res = await handleGenerateFollowUpSummary({
      db: null,
      companyId: COMP_A,
      automationId: '00000000-0000-4000-8000-000000000011',
      automationName: 'Post-Trip Summary',
      executionId: '00000000-0000-4000-8000-000000000021',
      triggerType: 'LOAD_RECONCILED',
      entityType: 'LOAD_PLAN',
      entityId: '00000000-0000-4000-8000-000000000040',
      payload: {
        loadPlanId: '00000000-0000-4000-8000-000000000040',
        loadPlanRef: '#2C1255',
        totalDeliveries: 12,
        deliveredCount: 9,
        failedAttemptCount: 2,
        returnedCount: 1,
        notAttemptedCount: 0,
        unsuccessfulDeliveries: [
          { deliveryId: 'd1', customerName: 'Valley Grocers', status: 'FAILED', reasonLabel: 'Recipient unavailable' },
          { deliveryId: 'd2', customerName: 'Crescent Pharma', status: 'RETURNED', reasonLabel: 'Damaged goods' },
        ],
      },
      occurredAt: new Date('2026-12-09T17:00:00Z'),
      dryRun: false,
      actionNode: { id: 'a1', type: 'GENERATE_FOLLOWUP_SUMMARY', config: { includeFollowUpLinks: true } },
    });

    assert.equal(res.status, 'SUCCEEDED');
    assert.equal(res.outputType, 'FOLLOWUP_SUMMARY');
    assert.ok(res.summary.includes('9/12 delivered'));
    assert.ok(res.summary.includes('2 failed'));
    assert.ok(res.summary.includes('1 returned'));
  });

  it('dry-run simulator tests passing and skipped branches cleanly with ZERO mutations or live events', async () => {
    const db = createAutomationTestDb();
    const tpl = AUTOMATION_TEMPLATES[0];

    const okPreview = await testWorkflowDefinition(db, COMP_A, {
      definition: tpl.definition,
      mode: 'sample',
      sampleOverrides: { eligibleCount: 12 },
    });
    assert.equal(okPreview.valid, true);
    assert.equal(okPreview.isDryRun, true);
    assert.equal(okPreview.overallStatus, 'WOULD_SUCCEED');
    assert.equal(okPreview.allConditionsPassed, true);
    assert.equal(okPreview.actions.length, 2);
    assert.equal(okPreview.actions[0].status, 'PREVIEW_READY');

    // Non-matching threshold skips all actions cleanly
    const skipPreview = await testWorkflowDefinition(db, COMP_A, {
      definition: {
        ...tpl.definition,
        conditions: [
          {
            id: 'cond-eligible-count',
            field: 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
            operator: 'gte',
            value: 10,
          },
        ],
      },
      mode: 'sample',
      sampleOverrides: { eligibleCount: 3 },
    });
    assert.equal(skipPreview.overallStatus, 'WOULD_SKIP');
    assert.equal(skipPreview.allConditionsPassed, false);
    assert.ok(skipPreview.conditions[0].explanation.includes('3 eligible'));
    assert.equal(skipPreview.actions[0].status, 'SKIPPED');

    // Verify ZERO mutations occurred during dry-runs
    assert.equal(db.state.automationEvents.length, 0);
    assert.equal(db.state.automationExecutions.length, 0);
    assert.equal(db.state.automationActionExecutions.length, 0);
    assert.equal(db.state.activityEvents.length, 0);
    assert.equal(db.state.loadPlans.length, 0);
  });
});
