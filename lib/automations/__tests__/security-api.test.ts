import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canManageAutomations, canViewAutomations } from '../../security/roles';
import { demoRestrictionResponse } from '../../security/demo';
import {
  isAutomationProcessingEnabled,
  isAuthorizedProcessorCaller,
  hasConfiguredProcessorSecret,
} from '../processor';
import { POST as processPost, GET as processGet } from '../../../app/api/internal/automations/process/route';
import {
  createAutomation,
  getAutomationDetail,
  listAutomations,
  getAutomationExecutionDetail,
  retryAutomationExecution,
} from '../service';
import { AUTOMATION_TEMPLATES } from '../templates';
import { createAutomationTestDb } from './mock-automation-db';

const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '77777777-7777-4777-8777-777777777771';

describe('Sprint 22 — Security, Role Guards, Cross-Company Isolation & Processor Auth', () => {
  it('enforces OWNER/ADMIN management permissions and MEMBER read-only access', () => {
    assert.equal(canManageAutomations('OWNER'), true);
    assert.equal(canManageAutomations('ADMIN'), true);
    assert.equal(canManageAutomations('MEMBER'), false);
    assert.equal(canManageAutomations(null), false);

    assert.equal(canViewAutomations('OWNER'), true);
    assert.equal(canViewAutomations('ADMIN'), true);
    assert.equal(canViewAutomations('MEMBER'), true);
    assert.equal(canViewAutomations(null), false);
  });

  it('returns consistent 403 DEMO_RESTRICTED payload for demo mutation blocks', async () => {
    const res = demoRestrictionResponse('Creating or saving persistent automations');
    assert.equal(res.status, 403);
    const json = await res.json();
    assert.equal(json.code, 'DEMO_RESTRICTED');
    assert.ok(String(json.error?.message).includes('demo'));
  });

  it('enforces company isolation across automation CRUD, invalid UUIDs, and invalid definitions', async () => {
    const db = createAutomationTestDb();
    const tpl = AUTOMATION_TEMPLATES[0];

    const created = await createAutomation(db, COMPANY_A, USER_A, {
      name: 'Acme Load Proposal',
      templateKey: tpl.key,
      definition: tpl.definition,
    });
    assert.equal(created.ok, true);
    const autoId = String(created.data.id);

    // Company A sees its automation
    const listA = await listAutomations(db, COMPANY_A);
    assert.equal(listA.length, 1);
    const detailA = await getAutomationDetail(db, COMPANY_A, autoId);
    assert.equal(detailA.ok, true);

    // Company B cannot list or inspect Company A's automation
    const listB = await listAutomations(db, COMPANY_B);
    assert.equal(listB.length, 0);
    const detailB = await getAutomationDetail(db, COMPANY_B, autoId);
    assert.equal(detailB.ok, false);
    if (!detailB.ok) assert.equal(detailB.status, 404);

    // Invalid UUIDs fail fast with 400
    const badUuid = await getAutomationDetail(db, COMPANY_A, 'not-a-uuid');
    assert.equal(badUuid.ok, false);
    if (!badUuid.ok) assert.equal(badUuid.status, 400);

    // Cross-company execution lookup/retry returns 404 or 400
    const fakeExecId = '99999999-9999-4999-8999-999999999999';
    const execDetail = await getAutomationExecutionDetail(db, COMPANY_B, fakeExecId);
    assert.equal(execDetail.ok, false);
    if (!execDetail.ok) assert.equal(execDetail.status, 404);

    const retryMissing = await retryAutomationExecution(db, COMPANY_B, fakeExecId);
    assert.equal(retryMissing.ok, false);
    if (!retryMissing.ok) assert.equal(retryMissing.status, 404);

    // Invalid name / definition rejected with 400
    const badDef = await createAutomation(db, COMPANY_A, USER_A, {
      name: 'Bad Flow',
      definition: { schemaVersion: 1, trigger: { type: 'UNSUPPORTED' }, conditions: [], actions: [] },
    });
    assert.equal(badDef.ok, false);
    if (!badDef.ok) assert.equal(badDef.status, 400);
  });

  it('fails closed on /api/internal/automations/process for kill switch, missing secret, and bad Bearer tokens', async () => {
    const prevEnabled = process.env.AUTOMATION_PROCESSING_ENABLED;
    const prevProcSecret = process.env.AUTOMATION_PROCESSOR_SECRET;
    const prevCronSecret = process.env.CRON_SECRET;

    try {
      // 1. Kill switch disabled -> 503
      process.env.AUTOMATION_PROCESSING_ENABLED = 'false';
      assert.equal(isAutomationProcessingEnabled(), false);
      const disabledRes = await processPost(new Request('http://localhost/api/internal/automations/process', { method: 'POST' }));
      assert.equal(disabledRes.status, 503);
      const disabledJson = await disabledRes.json();
      assert.equal(disabledJson.code, 'PROCESSING_DISABLED');

      // 2. Enabled, no secret configured -> 500
      delete process.env.AUTOMATION_PROCESSING_ENABLED;
      delete process.env.AUTOMATION_PROCESSOR_SECRET;
      delete process.env.CRON_SECRET;
      assert.equal(hasConfiguredProcessorSecret(), false);
      const noSecretRes = await processGet(new Request('http://localhost/api/internal/automations/process'));
      assert.equal(noSecretRes.status, 500);

      // 3. Configured secret -> wrong/missing/short Bearer -> 401
      process.env.AUTOMATION_PROCESSOR_SECRET = 'super-secret-processor-token-123456';
      assert.equal(hasConfiguredProcessorSecret(), true);
      assert.equal(isAuthorizedProcessorCaller(null), false);
      assert.equal(isAuthorizedProcessorCaller('Bearer short'), false);
      assert.equal(isAuthorizedProcessorCaller('Bearer wrong-secret-processor-token-000000'), false);
      assert.equal(isAuthorizedProcessorCaller('Bearer super-secret-processor-token-123456'), true);

      const unauthRes = await processPost(
        new Request('http://localhost/api/internal/automations/process', {
          method: 'POST',
          headers: { Authorization: 'Bearer wrong-secret-processor-token-000000' },
        })
      );
      assert.equal(unauthRes.status, 401);

      // 4. CRON_SECRET fallback works only when >= 16 chars
      delete process.env.AUTOMATION_PROCESSOR_SECRET;
      process.env.CRON_SECRET = 'cron-fallback-secret-abcdef123456';
      assert.equal(isAuthorizedProcessorCaller('Bearer cron-fallback-secret-abcdef123456'), true);
      assert.equal(isAuthorizedProcessorCaller('Bearer bad-cron-secret-abcdef123456'), false);
    } finally {
      if (prevEnabled === undefined) delete process.env.AUTOMATION_PROCESSING_ENABLED;
      else process.env.AUTOMATION_PROCESSING_ENABLED = prevEnabled;

      if (prevProcSecret === undefined) delete process.env.AUTOMATION_PROCESSOR_SECRET;
      else process.env.AUTOMATION_PROCESSOR_SECRET = prevProcSecret;

      if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCronSecret;
    }
  });
});
