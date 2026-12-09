import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  recordAutomationEvent,
  sanitizeEventPayload,
  boundEventPayload,
  resetAutomationEventsTableCacheForTests,
} from '../events';
import { commitDocument } from '@/lib/import/commit/engine';
import { createLoadPlan, updateLoadPlan } from '@/lib/services/load-plan-service';
import {
  recordDeliveryExecutionOutcome,
  recordBulkDeliveredOutcomes,
  reconcileAndCloseLoadPlan,
} from '@/lib/services/delivery-execution';
import type { ImportDocument } from '@/lib/import/contract/types';
import { AUTOMATION_LIMITS } from '../limits';

const COMP = '10000000-0000-4000-8000-000000000001';
const USER = '10000000-0000-4000-8000-000000000002';
const JOB = '10000000-0000-4000-8000-000000000003';
const TRUCK = '10000000-0000-4000-8000-000000000004';
const DRIVER = '10000000-0000-4000-8000-000000000005';
const PLAN = '10000000-0000-4000-8000-000000000006';
const DEL1 = '10000000-0000-4000-8000-000000000007';
const DEL2 = '10000000-0000-4000-8000-000000000008';

describe('Sprint 22 — Durable Domain Event Outbox Integration', () => {
  it('strips sensitive fields, bounds payload size, and deduplicates skipDuplicates keys', async () => {
    const sanitized = sanitizeEventPayload({
      customerName: 'FreshMart',
      password: 'secret',
      tokenCiphertext: 'abc',
      privateNote: 'hidden',
      nested: { sessionCookie: 'xyz', ok: 1 },
    });
    assert.equal(sanitized.customerName, 'FreshMart');
    assert.equal('password' in sanitized, false);
    assert.equal('tokenCiphertext' in sanitized, false);
    assert.equal('privateNote' in sanitized, false);
    assert.deepEqual(sanitized.nested, { ok: 1 });

    const bounded = boundEventPayload({
      id: 'ok',
      unsuccessfulDeliveries: Array.from({ length: 200 }, (_, i) => ({
        deliveryId: `id-${i}`,
        customerName: `Very long customer name padding entry number ${i} `.repeat(4),
      })),
    });
    const size = new TextEncoder().encode(JSON.stringify(bounded)).length;
    assert.ok(size <= AUTOMATION_LIMITS.MAX_EVENT_PAYLOAD_BYTES);

    const seen = new Set<string>();
    const tx = {
      automationEvent: {
        createMany: async ({ data }: { data: { companyId: string; dedupeKey: string }[] }) => {
          let count = 0;
          for (const row of data) {
            const k = `${row.companyId}:${row.dedupeKey}`;
            if (!seen.has(k)) {
              seen.add(k);
              count++;
            }
          }
          return { count };
        },
      },
    };
    const r1 = await recordAutomationEvent(tx, {
      companyId: COMP,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: JOB,
      dedupeKey: `CSV_IMPORT_COMPLETED:${JOB}`,
      payload: { inserted: 4 },
    });
    const r2 = await recordAutomationEvent(tx, {
      companyId: COMP,
      eventType: 'CSV_IMPORT_COMPLETED',
      entityType: 'IMPORT_JOB',
      entityId: JOB,
      dedupeKey: `CSV_IMPORT_COMPLETED:${JOB}`,
      payload: { inserted: 4 },
    });
    assert.equal(r1.recorded, true);
    assert.equal(r2.recorded, false);
  });

  it('records CSV_IMPORT_COMPLETED on committed import only (never on rolled-back commit)', async () => {
    const outbox: Record<string, unknown>[] = [];
    const doc = {
      metadata: { filename: 'orders.csv', rowCount: 1 },
      headers: [],
      rows: [
        {
          rowId: 'r1',
          sourceRowNumber: 1,
          originalValues: { customer_name: 'Acme' },
          mappingState: {
            mappedValues: {
              customerName: 'Acme Corp',
              pickupAddress: 'Depot 1',
              deliveryAddress: '100 Main St',
              weight: 500,
            },
          },
          previewState: { action: 'create', matchedRecordId: null },
          rowDiagnostics: [],
        },
      ],
      diagnostics: [],
      statistics: {},
      timestamps: {},
      processingState: 'previewed',
    } as unknown as ImportDocument;

    const okTx = {
      delivery: {
        create: async () => ({ id: DEL1 }),
        update: async () => ({ id: DEL1 }),
        findFirst: async () => null,
      },
      importJob: { update: async () => ({}) },
      importRow: { create: async () => ({}) },
      automationEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          outbox.push(...data);
          return { count: data.length };
        },
      },
    };

    const okRes = await commitDocument(
      doc,
      { companyId: COMP, importJobId: JOB, uploadedBy: USER, matchKey: 'customerName', source: 'CSV' },
      okTx
    );
    assert.equal(okRes.success, true);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].eventType, 'CSV_IMPORT_COMPLETED');
    assert.equal(outbox[0].dedupeKey, `CSV_IMPORT_COMPLETED:${JOB}`);

    const failOutbox: Record<string, unknown>[] = [];
    const failTx = {
      delivery: {
        create: async () => {
          throw new Error('DB insert constraint failed');
        },
        update: async () => ({ id: DEL1 }),
        findFirst: async () => null,
      },
      importJob: { update: async () => ({}) },
      importRow: { create: async () => ({}) },
      automationEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          failOutbox.push(...data);
          return { count: data.length };
        },
      },
    };
    const failRes = await commitDocument(
      doc,
      { companyId: COMP, importJobId: JOB, uploadedBy: USER, matchKey: 'customerName', source: 'CSV' },
      failTx
    );
    assert.equal(failRes.success, false);
    assert.equal(failOutbox.length, 0);
  });

  it('records LOAD_PLAN_CREATED and LOAD_DISPATCHED inside load plan service transactions', async () => {
    const outbox: Record<string, unknown>[] = [];
    const tx = {
      truck: {
        findFirst: async () => ({ id: TRUCK, name: 'Box Truck 01', status: 'AVAILABLE', weightCapacity: 8000, isArchived: false }),
        updateMany: async () => ({ count: 1 }),
      },
      driver: {
        findFirst: async () => ({ id: DRIVER, name: 'Sarah', status: 'AVAILABLE', isArchived: false }),
        updateMany: async () => ({ count: 1 }),
      },
      loadPlan: {
        findMany: async () => [],
        findFirst: async ({ where }: { where: Record<string, unknown> }) => {
          if (typeof where.id === 'object' && where.id !== null) return null;
          if (where.truckId || where.driverId) return null;
          return {
            id: PLAN,
            companyId: COMP,
            truckId: TRUCK,
            driverId: DRIVER,
            status: 'READY',
            date: new Date('2026-12-10T08:00:00Z'),
            items: [{ id: 'li1', deliveryId: DEL1, sortOrder: 0 }],
          };
        },
        create: async () => ({
          id: PLAN,
          companyId: COMP,
          truckId: TRUCK,
          driverId: DRIVER,
          status: 'DRAFT',
          date: new Date('2026-12-10T08:00:00Z'),
        }),
        updateMany: async () => ({ count: 1 }),
      },
      delivery: {
        findMany: async () => [{ id: DEL1, customerName: 'Acme', status: 'ASSIGNED', weight: 2000, scheduledDate: null }],
        updateMany: async () => ({ count: 1 }),
      },
      loadPlanItem: {
        createMany: async () => ({ count: 1 }),
      },
      activityEvent: {
        createMany: async () => ({ count: 1 }),
      },
      deliveryTrackingEvent: {
        createMany: async () => ({ count: 0 }),
      },
      automationEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          outbox.push(...data);
          return { count: data.length };
        },
      },
    };
    const db = { $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx) };

    const created = await createLoadPlan(
      db as never,
      COMP,
      { truckId: TRUCK, driverId: DRIVER, date: '2026-12-10T08:00:00Z', items: [] },
      { userId: USER, label: 'ops@acme.test' }
    );
    assert.equal(created.ok, true);
    assert.equal(outbox[0].eventType, 'LOAD_PLAN_CREATED');

    const dispatched = await updateLoadPlan(
      db as never,
      COMP,
      PLAN,
      { status: 'DISPATCHED' },
      { userId: USER, label: 'ops@acme.test' }
    );
    assert.equal(dispatched.ok, true);
    assert.equal(outbox[1].eventType, 'LOAD_DISPATCHED');
    assert.equal((outbox[1].payload as Record<string, unknown>).utilizationPct, 25);
  });

  it('records DELIVERY_OUTCOME_RECORDED (once, excluding corrections) and LOAD_RECONCILED cleanly', async () => {
    const outbox: Record<string, unknown>[] = [];
    let attemptRow: Record<string, unknown> | null = null;
    let deliveryStatus1 = 'IN_TRANSIT';
    let deliveryStatus2 = 'IN_TRANSIT';
    let planStatus = 'DISPATCHED';

    const tx = {
      loadPlan: {
        findFirst: async () => ({
          id: PLAN,
          companyId: COMP,
          truckId: TRUCK,
          driverId: DRIVER,
          status: planStatus,
          date: new Date('2026-12-09T08:00:00Z'),
          items: [
            {
              deliveryId: DEL1,
              delivery: { id: DEL1, companyId: COMP, customerName: 'Acme', status: deliveryStatus1, deliveryAddress: '1 A' },
            },
            {
              deliveryId: DEL2,
              delivery: { id: DEL2, companyId: COMP, customerName: 'Beta', status: deliveryStatus2, deliveryAddress: '2 B' },
            },
          ],
          executionAttempts: attemptRow ? [attemptRow] : [],
        }),
        updateMany: async ({ data }: { data: { status?: string } }) => {
          if (data.status) planStatus = data.status;
          return { count: 1 };
        },
        count: async () => 0,
      },
      delivery: {
        updateMany: async ({ where, data }: { where: { id?: string | { in: string[] } }; data: { status: string } }) => {
          if (where.id === DEL1) deliveryStatus1 = data.status;
          else if (where.id === DEL2) deliveryStatus2 = data.status;
          else if (typeof where.id === 'object' && 'in' in where.id) {
            if (where.id.in.includes(DEL1)) deliveryStatus1 = data.status;
            if (where.id.in.includes(DEL2)) deliveryStatus2 = data.status;
          }
          return { count: typeof where.id === 'object' && 'in' in where.id ? where.id.in.length : 1 };
        },
      },
      deliveryExecutionAttempt: {
        findFirst: async () => attemptRow,
        findMany: async () => [],
        count: async () => (attemptRow ? 1 : 0),
        create: async ({ data }: { data: Record<string, unknown> }) => {
          attemptRow = { id: '10000000-0000-4000-8000-000000000099', ...data };
          return attemptRow;
        },
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => ({ count: data.length }),
        update: async ({ data }: { data: Record<string, unknown> }) => {
          attemptRow = { ...attemptRow, ...data };
          return attemptRow;
        },
      },
      truck: { updateMany: async () => ({ count: 1 }) },
      driver: { updateMany: async () => ({ count: 1 }) },
      activityEvent: { createMany: async () => ({ count: 1 }) },
      deliveryTrackingEvent: { createMany: async () => ({ count: 1 }) },
      automationEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          outbox.push(...data);
          return { count: data.length };
        },
      },
    };
    const db = { $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx) };

    // Fresh attempt records 1 event
    const r1 = await recordDeliveryExecutionOutcome(
      db,
      COMP,
      PLAN,
      DEL1,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'BUSINESS_CLOSED' },
      { userId: USER, label: 'ops@acme.test' }
    );
    assert.equal(r1.ok, true);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].eventType, 'DELIVERY_OUTCOME_RECORDED');

    // Correcting existing attempt must NOT fire a duplicate normal trigger
    const rCorr = await recordDeliveryExecutionOutcome(
      db,
      COMP,
      PLAN,
      DEL1,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'RECIPIENT_UNAVAILABLE' },
      { userId: USER, label: 'ops@acme.test' }
    );
    assert.equal(rCorr.ok, true);
    assert.equal(rCorr.ok && rCorr.data.corrected, true);
    assert.equal(outbox.length, 1);

    // Reconcile once remaining stop recorded (set DEL2 outcome)
    deliveryStatus2 = 'DELIVERED';
    (tx.loadPlan as unknown as { findFirst: () => Promise<unknown> }).findFirst = async () => ({
      id: PLAN,
      companyId: COMP,
      truckId: TRUCK,
      driverId: DRIVER,
      status: planStatus,
      date: new Date('2026-12-09T08:00:00Z'),
      items: [
        { deliveryId: DEL1, delivery: { id: DEL1, companyId: COMP, customerName: 'Acme', status: 'FAILED', deliveryAddress: '1 A' } },
        { deliveryId: DEL2, delivery: { id: DEL2, companyId: COMP, customerName: 'Beta', status: 'DELIVERED', deliveryAddress: '2 B' } },
      ],
      executionAttempts: [
        attemptRow!,
        { id: 'att-2', deliveryId: DEL2, outcome: 'DELIVERED', reasonCode: null },
      ],
    });

    const rec = await reconcileAndCloseLoadPlan(db, COMP, PLAN, {}, { userId: USER });
    assert.equal(rec.ok, true);
    assert.equal(outbox.length, 2);
    assert.equal(outbox[1].eventType, 'LOAD_RECONCILED');
    assert.equal((outbox[1].payload as Record<string, unknown>).hasUnsuccessful, true);

    // Bulk helper check cleanly resets state
    let bulkDelivery = 'IN_TRANSIT';
    const bulkOutbox: Record<string, unknown>[] = [];
    const bulkTx = {
      ...tx,
      loadPlan: {
        ...tx.loadPlan,
        findFirst: async () => ({
          id: PLAN,
          companyId: COMP,
          status: 'DISPATCHED',
          date: new Date('2026-12-09T08:00:00Z'),
          items: [{ deliveryId: DEL1, delivery: { id: DEL1, companyId: COMP, customerName: 'Acme', status: bulkDelivery, deliveryAddress: '1 A' } }],
          executionAttempts: [],
        }),
      },
      delivery: {
        updateMany: async () => {
          bulkDelivery = 'DELIVERED';
          return { count: 1 };
        },
      },
      automationEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          bulkOutbox.push(...data);
          return { count: data.length };
        },
      },
    };
    const bulkDb = { $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(bulkTx) };
    const bulkRes = await recordBulkDeliveredOutcomes(bulkDb, COMP, PLAN, { deliveryIds: [DEL1] }, { userId: USER });
    assert.equal(bulkRes.ok, true);
    assert.equal(bulkOutbox.length, 1);
    assert.equal(bulkOutbox[0].eventType, 'DELIVERY_OUTCOME_RECORDED');
  });

  it('never silently drops live events on transient probe errors or when automations are enabled', async () => {
    const prevEnabled = process.env.AUTOMATION_PROCESSING_ENABLED;
    const prevSecret = process.env.AUTOMATION_PROCESSOR_SECRET;
    const g = globalThis as { __loadflowCheckAutomationEventsTable?: () => Promise<string | boolean> };
    const prevProbe = g.__loadflowCheckAutomationEventsTable;

    try {
      resetAutomationEventsTableCacheForTests();
      const created: Record<string, unknown>[] = [];
      const liveLikeTx = {
        $executeRawUnsafe: async () => 0,
        automationEvent: {
          createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
            created.push(...data);
            return { count: data.length };
          },
        },
      };

      // 1. Transient probe error must NOT drop events or cache negative state
      g.__loadflowCheckAutomationEventsTable = async () => 'error';
      const transientRes = await recordAutomationEvent(liveLikeTx, {
        companyId: COMP,
        eventType: 'CSV_IMPORT_COMPLETED',
        entityType: 'IMPORT_JOB',
        entityId: JOB,
        dedupeKey: 'probe-error-1',
        payload: { inserted: 2 },
      });
      assert.equal(transientRes.recorded, true);
      assert.equal(created.length, 1);

      // 2. Missing table + automations enabled MUST fail loudly
      resetAutomationEventsTableCacheForTests();
      process.env.AUTOMATION_PROCESSING_ENABLED = 'true';
      g.__loadflowCheckAutomationEventsTable = async () => 'missing';
      await assert.rejects(
        () =>
          recordAutomationEvent(liveLikeTx, {
            companyId: COMP,
            eventType: 'CSV_IMPORT_COMPLETED',
            entityType: 'IMPORT_JOB',
            entityId: JOB,
            dedupeKey: 'missing-strict-1',
            payload: { inserted: 2 },
          }),
        /automation_events is missing while automations are enabled/i
      );

      // 3. Missing table when explicitly disabled warns and cleanly skips
      resetAutomationEventsTableCacheForTests();
      process.env.AUTOMATION_PROCESSING_ENABLED = 'false';
      delete process.env.AUTOMATION_PROCESSOR_SECRET;
      const disabledRes = await recordAutomationEvent(liveLikeTx, {
        companyId: COMP,
        eventType: 'CSV_IMPORT_COMPLETED',
        entityType: 'IMPORT_JOB',
        entityId: JOB,
        dedupeKey: 'missing-disabled-1',
        payload: { inserted: 2 },
      });
      assert.equal(disabledRes.recorded, false);
    } finally {
      resetAutomationEventsTableCacheForTests();
      g.__loadflowCheckAutomationEventsTable = prevProbe;
      if (prevEnabled === undefined) delete process.env.AUTOMATION_PROCESSING_ENABLED;
      else process.env.AUTOMATION_PROCESSING_ENABLED = prevEnabled;
      if (prevSecret === undefined) delete process.env.AUTOMATION_PROCESSOR_SECRET;
      else process.env.AUTOMATION_PROCESSOR_SECRET = prevSecret;
    }
  });
});
