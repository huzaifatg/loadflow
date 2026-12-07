import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NonDemoCompanyError,
  resetDemoCompany,
  type DemoResetDb,
  type DemoResetTx,
} from '../demo-reset';
import { demoRestrictionResponse, isDemoWorkspace } from '@/lib/security/demo';
import { isPrismaSchemaSyncError } from '@/lib/prisma';

const DEMO_COMP = '90000000-0000-4000-8000-000000000001';
const REAL_COMP = '90000000-0000-4000-8000-000000000099';

function makeFakeDemoDb(isDemo: boolean): DemoResetDb & {
  deletedScopes: { table: string; where: Record<string, unknown> }[];
} {
  const deletedScopes: { table: string; where: Record<string, unknown> }[] = [];
  let seq = 0;
  const nextUuid = () => `80000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

  const tx: DemoResetTx = {
    company: {
      findUnique: async ({ where }) => ({
        id: where.id,
        name: isDemo ? 'Northwind Demo' : 'Real Customer Co',
        isDemo,
      }),
      update: async () => ({}),
    },
    deliveryTrackingEvent: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'deliveryTrackingEvent', where });
        return { count: 0 };
      },
      createMany: async () => ({ count: 3 }),
    },
    shipmentTrackingLink: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'shipmentTrackingLink', where });
        return { count: 0 };
      },
      create: async () => ({ id: nextUuid() }),
    },
    activityEvent: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'activityEvent', where });
        return { count: 0 };
      },
      createMany: async () => ({ count: 3 }),
    },
    notificationState: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'notificationState', where });
        return { count: 0 };
      },
    },
    savedView: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'savedView', where });
        return { count: 0 };
      },
      createMany: async () => ({ count: 2 }),
    },
    loadPlanItem: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'loadPlanItem', where });
        return { count: 0 };
      },
      createMany: async () => ({ count: 1 }),
    },
    deliveryExecutionAttempt: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'deliveryExecutionAttempt', where });
        return { count: 0 };
      },
      createMany: async () => ({ count: 7 }),
    },
    loadPlan: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'loadPlan', where });
        return { count: 0 };
      },
      create: async () => ({ id: nextUuid() }),
    },
    deliveryItem: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'deliveryItem', where });
        return { count: 0 };
      },
    },
    delivery: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'delivery', where });
        return { count: 0 };
      },
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        return { id: nextUuid(), customerName: String(data.customerName) };
      },
    },
    importRow: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'importRow', where });
        return { count: 0 };
      },
    },
    importJob: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'importJob', where });
        return { count: 0 };
      },
      create: async () => ({ id: nextUuid() }),
    },
    truck: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'truck', where });
        return { count: 0 };
      },
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        return { id: nextUuid(), plateNumber: String(data.plateNumber) };
      },
    },
    driver: {
      deleteMany: async ({ where }) => {
        deletedScopes.push({ table: 'driver', where });
        return { count: 0 };
      },
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        return { id: nextUuid(), name: String(data.name) };
      },
    },
  };

  return {
    company: tx.company,
    $transaction: async (fn) => fn(tx),
    deletedScopes,
  };
}

describe('Sprint 20 — Demo Isolation & Company-Scoped Reset', () => {
  it('refuses to reset any company where isDemo is false and touches zero tables', async () => {
    const db = makeFakeDemoDb(false);
    await assert.rejects(
      () => resetDemoCompany(db, REAL_COMP),
      (err: unknown) => err instanceof NonDemoCompanyError
    );
    assert.equal(db.deletedScopes.length, 0);
  });

  it('scopes every delete to the demo companyId and seeds realistic records', async () => {
    const db = makeFakeDemoDb(true);
    const result = await resetDemoCompany(db, DEMO_COMP, {
      demoUserId: '70000000-0000-4000-8000-000000000001',
      now: new Date('2026-11-26T09:00:00Z'),
    });

    assert.equal(result.companyId, DEMO_COMP);
    assert.equal(result.counts.trucks, 7);
    assert.equal(result.counts.drivers, 9);
    assert.equal(result.counts.deliveries, 19);
    assert.equal(result.counts.loadPlans, 7);
    assert.equal(result.counts.executionAttempts, 7);
    assert.equal(result.counts.trackingLinks, 3);
    assert.ok(result.counts.trackingEvents >= 9);
    assert.ok(result.counts.activityEvents >= 3);
    assert.equal(result.counts.savedViews, 2);
    assert.equal(result.counts.importJobs, 1);

    // Every deleteMany must strictly filter by DEMO_COMP
    assert.equal(db.deletedScopes.length, 14);
    for (const op of db.deletedScopes) {
      const serialized = JSON.stringify(op.where);
      assert.equal(
        serialized.includes(DEMO_COMP),
        true,
        `Delete on ${op.table} missing companyId scope`
      );
    }
  });

  it('returns clear 403 DEMO_RESTRICTED response and detects demo workspaces', async () => {
    assert.equal(isDemoWorkspace({ company: { isDemo: true } }), true);
    assert.equal(isDemoWorkspace({ company: { isDemo: false }, email: 'user@real.co' }), false);

    const res = demoRestrictionResponse('Deleting trucks');
    assert.equal(res.status, 403);
    const json = (await res.json()) as { code: string; error: { message: string } };
    assert.equal(json.code, 'DEMO_RESTRICTED');
    assert.ok(json.error.message.includes('public demo workspace'));

    assert.equal(isPrismaSchemaSyncError({ code: 'P2022' }), true);
    assert.equal(isPrismaSchemaSyncError({ code: 'P2021' }), true);
    assert.equal(
      isPrismaSchemaSyncError({ message: 'The column `companies.is_demo` does not exist' }),
      true
    );
    assert.equal(isPrismaSchemaSyncError({ code: 'P2002', message: 'Unique constraint' }), false);
  });
});
