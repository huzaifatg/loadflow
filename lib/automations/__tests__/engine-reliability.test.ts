import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addMilliseconds, addMinutes, subMinutes } from 'date-fns';
import { createAutomationTestDb } from './mock-automation-db';
import { AUTOMATION_TEMPLATES } from '../templates';
import { recordAutomationEvent } from '../events';
import {
  createAutomation,
  updateAutomationDraft,
  activateAutomation,
  pauseAutomation,
  retryAutomationExecution,
} from '../service';
import {
  processAutomationEvents,
  processAutomationExecutions,
  sanitizeAutomationError,
  classifyExecutionError,
} from '../engine';

const COMP_A = '11111111-1111-4111-8111-111111111111';
const COMP_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '77777777-7777-4777-8777-777777777771';

describe('Sprint 22 — Engine Matching, Concurrency, Revisions, Recovery & Loop Guards', () => {
  it('runs Scenario A end-to-end: CSV import -> optimizer proposal -> idempotent replay -> pause cutoff', async () => {
    const db = createAutomationTestDb();
    const tpl = AUTOMATION_TEMPLATES[0]; // Automatic Load Planning (eligible >= 2)
    const t0 = new Date('2026-12-09T10:00:00Z');

    const created = await createAutomation(db, COMP_A, USER_A, {
      name: tpl.name,
      templateKey: tpl.key,
      definition: tpl.definition,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const autoId = String(created.data.id);

    // Draft workflow must NOT execute before activation
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000801',
      dedupeKey: 'CSV_IMPORT_COMPLETED:old-draft',
      occurredAt: t0,
      payload: { inserted: 5, totalCommitted: 5 },
    });
    await processAutomationEvents(db, { now: t0 });
    assert.equal(db.state.automationExecutions.length, 0);

    // Activate workflow at t1 — old event t0 (< activatedAt) must NOT execute retroactively
    const t1 = addMinutes(t0, 5);
    const activated = await activateAutomation(db, COMP_A, autoId, USER_A, { now: t1 });
    assert.equal(activated.ok, true);

    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000802',
      dedupeKey: 'CSV_IMPORT_COMPLETED:pre-activate',
      occurredAt: subMinutes(t1, 1),
      payload: { inserted: 5, totalCommitted: 5 },
    });
    await processAutomationEvents(db, { now: t1 });
    assert.equal(db.state.automationExecutions.length, 0);

    // Emit valid event at t2 >= activatedAt
    const t2 = addMinutes(t1, 2);
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000803',
      dedupeKey: 'CSV_IMPORT_COMPLETED:live-1',
      occurredAt: t2,
      payload: { inserted: 5, totalCommitted: 5 },
    });

    const evRes = await processAutomationEvents(db, { now: t2 });
    assert.equal(evRes.executionsCreated, 1);

    // Concurrent execution claims on the same queued job -> strictly ONE executes
    const [exec1, exec2] = await Promise.all([
      processAutomationExecutions(db, { workerId: 'worker-1', now: t2 }),
      processAutomationExecutions(db, { workerId: 'worker-2', now: t2 }),
    ]);
    assert.equal(exec1.succeeded + exec2.succeeded, 1);
    assert.equal(db.state.automationActionExecutions.length, 2); // proposal + internal notification
    // Optimizer never mutates real LoadPlan rows
    assert.equal(db.state.loadPlans.length, 0);
    // Internal notification recorded via existing ActivityEvent table
    assert.equal(db.state.activityEvents.length, 2);

    // Replay exact same dedupeKey -> zero new events/executions/actions
    const dupWrite = await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000803',
      dedupeKey: 'CSV_IMPORT_COMPLETED:live-1',
      occurredAt: t2,
      payload: { inserted: 5, totalCommitted: 5 },
    });
    assert.equal(dupWrite.recorded, false);
    assert.equal(db.state.automationExecutions.length, 1);

    // Pause stops new events from queueing runs
    const t3 = addMinutes(t2, 5);
    await pauseAutomation(db, COMP_A, autoId, USER_A, { now: t3 });
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000804',
      dedupeKey: 'CSV_IMPORT_COMPLETED:after-pause',
      occurredAt: addMinutes(t3, 1),
      payload: { inserted: 5, totalCommitted: 5 },
    });
    const evAfterPause = await processAutomationEvents(db, { now: addMinutes(t3, 1) });
    assert.equal(evAfterPause.executionsCreated, 0);
  });

  it('runs Scenario B: marks execution SKIPPED (never FAILED) when conditions fail', async () => {
    const db = createAutomationTestDb();
    const t0 = new Date('2026-12-09T11:00:00Z');

    const created = await createAutomation(db, COMP_A, USER_A, {
      name: 'Need 10 Deliveries',
      definition: {
        schemaVersion: 1,
        trigger: { type: 'CSV_IMPORT_COMPLETED' },
        conditions: [
          {
            id: 'c1',
            field: 'ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT',
            operator: 'gte',
            value: 10,
          },
        ],
        actions: [{ id: 'a1', type: 'GENERATE_LOAD_PROPOSAL' }],
      },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    await activateAutomation(db, COMP_A, String(created.data.id), USER_A, { now: t0 });

    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: '00000000-0000-4000-8000-000000000811',
      dedupeKey: 'CSV_IMPORT_COMPLETED:skip-case',
      occurredAt: addMinutes(t0, 1),
      payload: { totalCommitted: 2 },
    });
    await processAutomationEvents(db, { now: addMinutes(t0, 1) });
    const execRes = await processAutomationExecutions(db, { now: addMinutes(t0, 1) });
    assert.equal(execRes.skipped, 1);
    assert.equal(db.state.automationExecutions[0].status, 'SKIPPED');
    assert.ok(String(db.state.automationExecutions[0].outputSummary).includes('2 eligible'));
    assert.equal(db.state.automationActionExecutions.length, 0);
  });

  it('preserves active revision while draft edits are saved (no premature change to live runs)', async () => {
    const db = createAutomationTestDb();
    const t0 = new Date('2026-12-09T12:00:00Z');
    const created = await createAutomation(db, COMP_A, USER_A, {
      name: 'Capacity Review',
      definition: AUTOMATION_TEMPLATES[2].definition, // threshold lt 60
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const autoId = String(created.data.id);
    await activateAutomation(db, COMP_A, autoId, USER_A, { now: t0 });

    // Edit draft threshold to < 20 (do NOT re-activate)
    const edited = await updateAutomationDraft(db, COMP_A, autoId, USER_A, {
      definition: {
        ...AUTOMATION_TEMPLATES[2].definition,
        conditions: [{ id: 'cond-low-util', field: 'LOAD_UTILIZATION_PCT', operator: 'lt', value: 20 }],
      },
    });
    assert.equal(edited.ok, true);
    if (!edited.ok) return;
    assert.equal(edited.data.hasUnpublishedChanges, true);
    assert.notEqual(edited.data.activeRevisionId, edited.data.draftRevisionId);

    // Event at 45% utilization STILL matches active published revision (< 60), NOT draft (< 20)
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'LOAD_PLAN_CREATED',
      entityType: 'LOAD_PLAN',
      entityId: '00000000-0000-4000-8000-000000000812',
      dedupeKey: 'LOAD_PLAN_CREATED:rev-test',
      occurredAt: addMinutes(t0, 1),
      payload: { loadPlanId: '00000000-0000-4000-8000-000000000812', loadPlanRef: '#REV1', utilizationPct: 45 },
    });
    await processAutomationEvents(db, { now: addMinutes(t0, 1) });
    const execRes = await processAutomationExecutions(db, { now: addMinutes(t0, 1) });
    assert.equal(execRes.succeeded, 1);
    assert.equal(db.state.automationExecutions[0].revisionId, edited.data.activeRevisionId);
  });

  it('Scenario E: recovers lease-expired run, skips already-succeeded step #1, and respects stale-worker & loop guards', async () => {
    const db = createAutomationTestDb();
    const t0 = new Date('2026-12-09T13:00:00Z');

    // Create 2-action automation
    const created = await createAutomation(db, COMP_A, USER_A, {
      name: 'Failed Follow-up Two Step',
      definition: AUTOMATION_TEMPLATES[1].definition, // [followup summary, internal notification]
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const autoId = String(created.data.id);
    await activateAutomation(db, COMP_A, autoId, USER_A, { now: t0 });

    // Automation-origin event MUST be ignored cleanly (loop prevention)
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'DELIVERY_OUTCOME_RECORDED',
      entityType: 'DELIVERY',
      entityId: '00000000-0000-4000-8000-000000000815',
      dedupeKey: 'LOOP-TEST',
      origin: 'AUTOMATION',
      occurredAt: addMinutes(t0, 1),
      payload: { outcome: 'FAILED_ATTEMPT' },
    });
    const loopEv = await processAutomationEvents(db, { now: addMinutes(t0, 1) });
    assert.equal(loopEv.ignoredOriginCount, 1);
    assert.equal(loopEv.executionsCreated, 0);

    // Emit user-origin event and simulate crash mid-run: step 1 succeeded, lease expired
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'DELIVERY_OUTCOME_RECORDED',
      entityType: 'DELIVERY',
      entityId: '00000000-0000-4000-8000-000000000816',
      dedupeKey: 'CRASH-RECOVER',
      origin: 'USER',
      occurredAt: addMinutes(t0, 2),
      payload: { deliveryId: '00000000-0000-4000-8000-000000000816', customerName: 'Valley Grocers', outcome: 'FAILED_ATTEMPT', reasonCode: 'RECIPIENT_UNAVAILABLE' },
    });
    await processAutomationEvents(db, { now: addMinutes(t0, 2) });
    const execRow = db.state.automationExecutions[0];
    execRow.status = 'RUNNING';
    execRow.claimedBy = 'crashed-worker';
    execRow.leaseExpiresAt = subMinutes(t0, 5); // expired
    await db.automationActionExecution.create({
      data: {
        companyId: COMP_A,
        executionId: execRow.id,
        stepId: 'act-followup-summary', // step 1 already succeeded
        sortOrder: 0,
        actionType: 'GENERATE_FOLLOWUP_SUMMARY',
        status: 'SUCCEEDED',
        summary: 'Already generated summary',
      },
    });

    const recovered = await processAutomationExecutions(db, { workerId: 'recovery-worker', now: addMinutes(t0, 3) });
    assert.equal(recovered.succeeded, 1);
    // Only 2 action executions total (step 1 reused idempotently, step 2 newly executed)
    assert.equal(db.state.automationActionExecutions.length, 2);
    // Only 1 new activity event for step 2 notification (step 1 was NOT duplicated!)
    assert.equal(db.state.activityEvents.length, 1);

    // Manual retry rejects SUCCEEDED runs; accepts FAILED runs cleanly
    const retryBad = await retryAutomationExecution(db, COMP_A, String(execRow.id));
    assert.equal(retryBad.ok, false);
    execRow.status = 'FAILED';
    const retryOk = await retryAutomationExecution(db, COMP_A, String(execRow.id));
    assert.equal(retryOk.ok, true);
    assert.equal(execRow.status, 'QUEUED');
  });

  it('sanitizes errors cleanly, distinguishes transient vs permanent errors, and isolates tenants (Scenario F)', async () => {
    const sanitized = sanitizeAutomationError(
      new Error('Failed postgresql://user:pass@db.example.com:5432/prod at C:\\Users\\admin\\app\\engine.ts:44')
    );
    assert.equal(sanitized.includes('postgresql://'), false);
    assert.equal(sanitized.includes('pass'), false);
    assert.equal(sanitized.includes('C:\\Users'), false);
    assert.equal(classifyExecutionError({ code: 'P2024', message: 'Pool timeout' }), 'transient');
    assert.equal(classifyExecutionError(new Error('Entity not found')), 'permanent');

    // Tenant B events NEVER fire Tenant A automations; Demo & Suspended workspaces never execute background runs
    const db = createAutomationTestDb({
      companies: [
        { id: COMP_A, name: 'Co A', isDemo: false, subscriptionStatus: 'ACTIVE' },
        { id: COMP_B, name: 'Co B', isDemo: true, subscriptionStatus: 'PILOT' },
      ],
    });
    const t0 = new Date('2026-12-09T14:00:00Z');
    const autoA = await createAutomation(db, COMP_A, USER_A, {
      name: 'Company A Plan Trigger',
      definition: AUTOMATION_TEMPLATES[2].definition,
    });
    assert.equal(autoA.ok, true);
    if (!autoA.ok) return;
    await activateAutomation(db, COMP_A, String(autoA.data.id), USER_A, { now: t0 });

    await recordAutomationEvent(db, {
      companyId: COMP_B, // demo company B
      eventType: 'LOAD_PLAN_CREATED',
      entityType: 'LOAD_PLAN',
      entityId: '00000000-0000-4000-8000-000000000900',
      dedupeKey: 'DEMO-EVENT',
      occurredAt: addMilliseconds(t0, 1000),
      payload: { utilizationPct: 10 },
    });
    const res = await processAutomationEvents(db, { now: addMilliseconds(t0, 2000) });
    assert.equal(res.skippedWorkspaceCount, 1);
    assert.equal(res.executionsCreated, 0);
  });

  it('returns Stage 1 transient errors to PENDING while failing permanent Stage 1 errors cleanly', async () => {
    const db = createAutomationTestDb();
    const t0 = new Date('2026-12-09T15:00:00Z');
    await recordAutomationEvent(db, {
      companyId: COMP_A,
      eventType: 'LOAD_PLAN_CREATED',
      entityType: 'LOAD_PLAN',
      entityId: '00000000-0000-4000-8000-000000000901',
      dedupeKey: 'STAGE1-TRANSIENT',
      occurredAt: t0,
      payload: { utilizationPct: 30 },
    });

    const origFindMany = db.automation.findMany;
    db.automation.findMany = async () => {
      throw Object.assign(new Error('Pool timeout reaching primary'), { code: 'P2024' });
    };
    await processAutomationEvents(db, { now: t0 });
    assert.equal(db.state.automationEvents[0].status, 'PENDING');
    assert.equal(db.state.automationEvents[0].claimedBy, null);

    db.automation.findMany = async () => {
      throw new Error('Malformed invalid database constraint');
    };
    await processAutomationEvents(db, { now: addMinutes(t0, 1) });
    assert.equal(db.state.automationEvents[0].status, 'FAILED');
    db.automation.findMany = origFindMany;
  });
});
