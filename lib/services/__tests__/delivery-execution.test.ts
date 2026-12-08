// ─── Sprint 21 Delivery Execution, Reconciliation & Recovery Tests ────────────
// Verifies state transitions, structured reasons, idempotency, corrections,
// concurrency safety, reconciliation blocking/closure, exception recovery,
// multi-attempt re-planning, public tracking privacy, Operational Exceptions,
// and legacy historical compatibility.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLoadPlan,
  updateLoadPlan,
  type LoadPlanDb,
} from '../load-plan-service';
import {
  recordDeliveryExecutionOutcome,
  recordBulkDeliveredOutcomes,
  reconcileAndCloseLoadPlan,
  recoverDeliveryAfterFailure,
  computeReconciliationSummary,
  validateOutcomeInput,
  evaluateDeliveryRecoveryEligibility,
  type CorrectionHistoryEntry,
} from '../delivery-execution';
import { deriveExceptions } from '../operational-exceptions';
import {
  hashTrackingToken,
  resolvePublicTrackingByToken,
  derivePublicProgress,
} from '../tracking';

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMPANY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const TRUCK_A1 = '00000000-0000-4000-8000-000000000101';
const TRUCK_A2 = '00000000-0000-4000-8000-000000000102';
const DRIVER_A1 = '00000000-0000-4000-8000-000000000201';
const DRIVER_A2 = '00000000-0000-4000-8000-000000000202';

const DEL_1 = '00000000-0000-4000-8000-000000001001';
const DEL_2 = '00000000-0000-4000-8000-000000001002';
const DEL_3 = '00000000-0000-4000-8000-000000001003';
const DEL_4 = '00000000-0000-4000-8000-000000001004';
const DEL_B = '00000000-0000-4000-8000-000000002001';

const ACTOR = {
  userId: '11111111-1111-4111-8111-111111111111',
  label: 'dispatcher@example.com',
};

const FIXED_NOW = new Date('2026-12-07T14:00:00.000Z');
const PLAN_DATE = new Date('2026-12-07T08:00:00.000Z');
const NEXT_DAY_DATE = new Date('2026-12-08T08:00:00.000Z');
const RAW_TOKEN = 'ValidSprint21Token1234567890abcd';

interface MockPlan {
  id: string;
  companyId: string;
  truckId: string;
  driverId: string | null;
  status: string;
  date: Date;
  dispatchedAt?: Date | null;
  reconciledAt?: Date | null;
  reconciledByUserId?: string | null;
  reconciliationSummary?: unknown;
  notes?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface MockPlanItem {
  loadPlanId: string;
  deliveryId: string;
  sortOrder: number;
  createdAt: Date;
}

interface MockAttempt {
  id: string;
  companyId: string;
  deliveryId: string;
  loadPlanId: string;
  attemptNumber: number;
  outcome: string;
  reasonCode?: string | null;
  reasonDetail?: string | null;
  notes?: string | null;
  occurredAt?: Date | null;
  recordedAt: Date;
  recordedByUserId?: string | null;
  recordedByLabel?: string | null;
  correctionHistory?: CorrectionHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

interface MockTrackingEvent {
  id: string;
  companyId: string;
  deliveryId: string;
  eventType: string;
  title: string;
  description: string | null;
  locationLabel: string | null;
  occurredAt: Date;
  customerVisible: boolean;
}

type WhereArg = Record<string, unknown>;

function createExecutionMockDb() {
  const companies = [
    { id: COMPANY_A, name: 'Northwind Dist' },
    { id: COMPANY_B, name: 'Other Carrier' },
  ];
  let trucks = [
    { id: TRUCK_A1, companyId: COMPANY_A, name: 'Box Truck 01', status: 'AVAILABLE', weightCapacity: 8000, isArchived: false },
    { id: TRUCK_A2, companyId: COMPANY_A, name: 'Box Truck 02', status: 'AVAILABLE', weightCapacity: 8000, isArchived: false },
  ];
  let drivers = [
    { id: DRIVER_A1, companyId: COMPANY_A, name: 'James Rodriguez', status: 'AVAILABLE', isArchived: false },
    { id: DRIVER_A2, companyId: COMPANY_A, name: 'Maria Santos', status: 'AVAILABLE', isArchived: false },
  ];
  let deliveries = [
    {
      id: DEL_1,
      companyId: COMPANY_A,
      customerName: 'FreshMart',
      pickupAddress: 'Central Depot',
      deliveryAddress: '10 Main St',
      weight: 500,
      status: 'PENDING',
      isArchived: false,
      scheduledDate: PLAN_DATE,
      notes: 'Front dock',
      externalId: 'ORD-101',
      sourceReference: null as string | null,
      createdAt: new Date('2026-12-06T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    },
    {
      id: DEL_2,
      companyId: COMPANY_A,
      customerName: 'Harbor Market',
      pickupAddress: 'Central Depot',
      deliveryAddress: '20 Pier Rd',
      weight: 600,
      status: 'PENDING',
      isArchived: false,
      scheduledDate: PLAN_DATE,
      notes: null as string | null,
      externalId: 'ORD-102',
      sourceReference: null as string | null,
      createdAt: new Date('2026-12-06T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    },
    {
      id: DEL_3,
      companyId: COMPANY_A,
      customerName: 'Valley Pharma',
      pickupAddress: 'Central Depot',
      deliveryAddress: '30 Oak Blvd',
      weight: 400,
      status: 'PENDING',
      isArchived: false,
      scheduledDate: PLAN_DATE,
      notes: null as string | null,
      externalId: 'ORD-103',
      sourceReference: null as string | null,
      createdAt: new Date('2026-12-06T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    },
    {
      id: DEL_4,
      companyId: COMPANY_A,
      customerName: 'Atlas Parts',
      pickupAddress: 'Central Depot',
      deliveryAddress: '40 Industrial Way',
      weight: 700,
      status: 'PENDING',
      isArchived: false,
      scheduledDate: PLAN_DATE,
      notes: null as string | null,
      externalId: 'ORD-104',
      sourceReference: null as string | null,
      createdAt: new Date('2026-12-06T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    },
    {
      id: DEL_B,
      companyId: COMPANY_B,
      customerName: 'Cross Tenant',
      pickupAddress: 'Other Depot',
      deliveryAddress: '99 Other Ave',
      weight: 300,
      status: 'PENDING',
      isArchived: false,
      scheduledDate: PLAN_DATE,
      notes: null as string | null,
      externalId: 'ORD-B1',
      sourceReference: null as string | null,
      createdAt: new Date('2026-12-06T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    },
  ];
  let plans: MockPlan[] = [];
  let planItems: MockPlanItem[] = [];
  let executionAttempts: MockAttempt[] = [];
  let activities: Record<string, unknown>[] = [];
  let trackingEvents: MockTrackingEvent[] = [];
  const trackingLinks = [
    {
      id: 'trk-link-del2',
      companyId: COMPANY_A,
      deliveryId: DEL_2,
      tokenHash: hashTrackingToken(RAW_TOKEN),
      tokenCiphertext: null as string | null,
      tokenPreview: 'Valid…abcd',
      status: 'ACTIVE',
      estimatedDeliveryAt: new Date('2026-12-07T16:00:00.000Z'),
      createdByUserId: ACTOR.userId,
      createdAt: new Date('2026-12-06T10:00:00.000Z'),
      updatedAt: new Date('2026-12-06T10:00:00.000Z'),
      expiresAt: new Date('2026-12-20T00:00:00.000Z'),
      revokedAt: null as Date | null,
      lastAccessedAt: null as Date | null,
    },
  ];

  let uuidSeq = 1;
  const nextUuid = () => `30000000-0000-4000-8000-${String(++uuidSeq).padStart(12, '0')}`;

  function buildTx() {
    return {
      truck: {
        findFirst: async ({ where }: { where: WhereArg }) =>
          trucks.find(
            (t) =>
              (where.id === undefined || t.id === where.id) &&
              (where.companyId === undefined || t.companyId === where.companyId) &&
              (where.isArchived === undefined || t.isArchived === where.isArchived)
          ) ?? null,
        updateMany: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          let count = 0;
          for (const t of trucks) {
            if (
              (where.id === undefined || t.id === where.id) &&
              (where.companyId === undefined || t.companyId === where.companyId) &&
              (where.status === undefined || t.status === where.status)
            ) {
              Object.assign(t, data);
              count++;
            }
          }
          return { count };
        },
      },
      driver: {
        findFirst: async ({ where }: { where: WhereArg }) =>
          drivers.find(
            (d) =>
              (where.id === undefined || d.id === where.id) &&
              (where.companyId === undefined || d.companyId === where.companyId) &&
              (where.isArchived === undefined || d.isArchived === where.isArchived)
          ) ?? null,
        updateMany: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          let count = 0;
          for (const d of drivers) {
            if (
              (where.id === undefined || d.id === where.id) &&
              (where.companyId === undefined || d.companyId === where.companyId) &&
              (where.status === undefined || d.status === where.status)
            ) {
              Object.assign(d, data);
              count++;
            }
          }
          return { count };
        },
      },
      delivery: {
        findFirst: async ({
          where,
          include,
        }: {
          where: WhereArg;
          include?: Record<string, unknown>;
        }) => {
          const found =
            deliveries.find(
              (d) =>
                (where.id === undefined || d.id === where.id) &&
                (where.companyId === undefined || d.companyId === where.companyId)
            ) ?? null;
          if (!found) return null;
          const res: Record<string, unknown> = { ...found, items: [] };
          if (include?.company) {
            res.company = companies.find((c) => c.id === found.companyId) ?? null;
          }
          if (include?.loadPlanItems) {
            res.loadPlanItems = planItems
              .filter((pi) => pi.deliveryId === found.id)
              .map((pi) => ({
                ...pi,
                loadPlan: plans.find((p) => p.id === pi.loadPlanId) ?? null,
              }));
          }
          if (include?.executionAttempts) {
            res.executionAttempts = executionAttempts
              .filter((a) => a.deliveryId === found.id)
              .sort((a, b) => b.attemptNumber - a.attemptNumber);
          }
          return res;
        },
        findMany: async ({
          where,
          select,
        }: {
          where: WhereArg;
          select?: Record<string, unknown>;
        }) => {
          const idFilter = where.id as { in?: string[] } | string | undefined;
          const matched = deliveries.filter((d) => {
            if (where.companyId !== undefined && d.companyId !== where.companyId) return false;
            if (typeof idFilter === 'object' && idFilter?.in && !idFilter.in.includes(d.id)) return false;
            if (where.isArchived !== undefined && d.isArchived !== where.isArchived) return false;
            return true;
          });
          return matched.map((d) => {
            const res: Record<string, unknown> = { ...d };
            if (select?.loadPlanItems) {
              res.loadPlanItems = planItems
                .filter((pi) => pi.deliveryId === d.id)
                .map((pi) => ({
                  loadPlanId: pi.loadPlanId,
                  loadPlan: { status: plans.find((p) => p.id === pi.loadPlanId)?.status ?? 'DRAFT' },
                }));
            }
            return res;
          });
        },
        updateMany: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          const idFilter = where.id as { in?: string[] } | string | undefined;
          const statusFilter = where.status as { not?: string } | string | undefined;
          let count = 0;
          for (const d of deliveries) {
            const idOk =
              typeof idFilter === 'object' && idFilter?.in
                ? idFilter.in.includes(d.id)
                : typeof idFilter === 'string'
                  ? d.id === idFilter
                  : true;
            const coOk = where.companyId === undefined || d.companyId === where.companyId;
            const stOk =
              statusFilter === undefined ||
              (typeof statusFilter === 'object' && statusFilter.not
                ? d.status !== statusFilter.not
                : d.status === statusFilter);
            if (idOk && coOk && stOk) {
              Object.assign(d, data, { updatedAt: new Date() });
              count++;
            }
          }
          return { count };
        },
      },
      loadPlan: {
        findFirst: async ({
          where,
          include,
        }: {
          where: WhereArg;
          include?: Record<string, unknown>;
        }) => {
          const idWhere = where.id as { not?: string } | string | undefined;
          const dateWhere = where.date as { gte?: Date; lte?: Date } | undefined;
          const p =
            plans.find((pl) => {
              if (idWhere !== undefined) {
                if (typeof idWhere === 'object' && idWhere.not !== undefined) {
                  if (pl.id === idWhere.not) return false;
                } else if (pl.id !== idWhere) {
                  return false;
                }
              }
              if (where.companyId !== undefined && pl.companyId !== where.companyId) return false;
              if (where.truckId !== undefined && pl.truckId !== where.truckId) return false;
              if (where.driverId !== undefined && pl.driverId !== where.driverId) return false;
              if (dateWhere !== undefined) {
                const t = new Date(pl.date).getTime();
                if (dateWhere.gte && t < new Date(dateWhere.gte).getTime()) return false;
                if (dateWhere.lte && t > new Date(dateWhere.lte).getTime()) return false;
              }
              return true;
            }) ?? null;
          if (!p) return null;
          const res: Record<string, unknown> = { ...p };
          if (include?.items) {
            res.items = planItems
              .filter((pi) => pi.loadPlanId === p.id)
              .map((pi) => ({
                ...pi,
                delivery: deliveries.find((d) => d.id === pi.deliveryId) ?? null,
              }));
          }
          if (include?.executionAttempts) {
            res.executionAttempts = executionAttempts.filter((a) => a.loadPlanId === p.id);
          }
          if (include?.truck) {
            res.truck = trucks.find((t) => t.id === p.truckId) ?? null;
          }
          if (include?.driver) {
            res.driver = drivers.find((d) => d.id === p.driverId) ?? null;
          }
          return res;
        },
        count: async ({ where }: { where: WhereArg }) => {
          const idWhere = where.id as { not?: string } | undefined;
          return plans.filter((pl) => {
            if (where.companyId !== undefined && pl.companyId !== where.companyId) return false;
            if (where.truckId !== undefined && pl.truckId !== where.truckId) return false;
            if (where.driverId !== undefined && pl.driverId !== where.driverId) return false;
            if (where.status !== undefined && pl.status !== where.status) return false;
            if (idWhere?.not !== undefined && pl.id === idWhere.not) return false;
            return true;
          }).length;
        },
        create: async ({ data }: { data: Omit<MockPlan, 'id'> }) => {
          const row: MockPlan = {
            id: nextUuid(),
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          plans.push(row);
          return row;
        },
        updateMany: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          let count = 0;
          for (const pl of plans) {
            if (
              (where.id === undefined || pl.id === where.id) &&
              (where.companyId === undefined || pl.companyId === where.companyId) &&
              (where.status === undefined || pl.status === where.status)
            ) {
              Object.assign(pl, data, { updatedAt: new Date() });
              count++;
            }
          }
          return { count };
        },
      },
      loadPlanItem: {
        createMany: async ({ data }: { data: Omit<MockPlanItem, 'createdAt'>[] }) => {
          for (const row of data) {
            planItems.push({ ...row, createdAt: new Date() });
          }
          return { count: data.length };
        },
        deleteMany: async ({ where }: { where: WhereArg }) => {
          const before = planItems.length;
          planItems = planItems.filter((pi) => pi.loadPlanId !== where.loadPlanId);
          return { count: before - planItems.length };
        },
      },
      deliveryExecutionAttempt: {
        findFirst: async ({ where }: { where: WhereArg }) =>
          executionAttempts.find(
            (a) =>
              (where.loadPlanId === undefined || a.loadPlanId === where.loadPlanId) &&
              (where.deliveryId === undefined || a.deliveryId === where.deliveryId) &&
              (where.companyId === undefined || a.companyId === where.companyId)
          ) ?? null,
        count: async ({ where }: { where: WhereArg }) =>
          executionAttempts.filter(
            (a) =>
              (where.companyId === undefined || a.companyId === where.companyId) &&
              (where.deliveryId === undefined || a.deliveryId === where.deliveryId)
          ).length,
        create: async ({ data }: { data: Omit<MockAttempt, 'id' | 'createdAt' | 'updatedAt'> }) => {
          const conflict = executionAttempts.find(
            (a) => a.loadPlanId === data.loadPlanId && a.deliveryId === data.deliveryId
          );
          if (conflict) {
            const err = new Error('Unique constraint failed') as Error & { code: string };
            err.code = 'P2002';
            throw err;
          }
          const row: MockAttempt = {
            id: nextUuid(),
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          executionAttempts.push(row);
          return row;
        },
        update: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          const found = executionAttempts.find((a) => a.id === where.id);
          if (found) Object.assign(found, data, { updatedAt: new Date() });
          return found;
        },
      },
      activityEvent: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          for (const e of data) {
            activities.push({ id: nextUuid(), ...e, createdAt: new Date() });
          }
          return { count: data.length };
        },
      },
      deliveryTrackingEvent: {
        create: async ({ data }: { data: Omit<MockTrackingEvent, 'id' | 'occurredAt'> }) => {
          const row: MockTrackingEvent = { id: nextUuid(), ...data, occurredAt: new Date() };
          trackingEvents.push(row);
          return row;
        },
        findMany: async ({ where }: { where: WhereArg }) =>
          trackingEvents.filter(
            (e) =>
              e.companyId === where.companyId &&
              e.deliveryId === where.deliveryId &&
              (where.customerVisible === undefined || e.customerVisible === where.customerVisible)
          ),
      },
      shipmentTrackingLink: {
        findUnique: async ({ where }: { where: WhereArg }) =>
          trackingLinks.find((l) => l.tokenHash === where.tokenHash) ?? null,
        update: async ({ where, data }: { where: WhereArg; data: Record<string, unknown> }) => {
          const l = trackingLinks.find((x) => x.id === where.id);
          if (l) Object.assign(l, data);
          return l;
        },
      },
    };
  }

  const rootTx = buildTx();

  const db = {
    ...rootTx,
    $transaction: async <T>(fn: (tx: ReturnType<typeof buildTx>) => Promise<T>): Promise<T> => {
      const snap = {
        trucks: JSON.parse(JSON.stringify(trucks)) as typeof trucks,
        drivers: JSON.parse(JSON.stringify(drivers)) as typeof drivers,
        deliveries: deliveries.map((d) => ({ ...d })),
        plans: plans.map((p) => ({ ...p })),
        planItems: JSON.parse(JSON.stringify(planItems)) as typeof planItems,
        executionAttempts: JSON.parse(JSON.stringify(executionAttempts)) as typeof executionAttempts,
        activities: [...activities],
        trackingEvents: [...trackingEvents],
      };
      try {
        return await fn(buildTx());
      } catch (err) {
        trucks = snap.trucks;
        drivers = snap.drivers;
        deliveries = snap.deliveries;
        plans = snap.plans;
        planItems = snap.planItems;
        executionAttempts = snap.executionAttempts;
        activities = snap.activities;
        trackingEvents = snap.trackingEvents;
        throw err;
      }
    },
  };

  return {
    db,
    loadPlanDb: db as unknown as LoadPlanDb,
    getState: () => ({
      trucks,
      drivers,
      deliveries,
      plans,
      planItems,
      executionAttempts,
      activities,
      trackingEvents,
    }),
    seedLegacyCompletedPlan: () => {
      const id = '99999999-0000-4000-8000-000000000001';
      plans.push({
        id,
        companyId: COMPANY_A,
        truckId: TRUCK_A1,
        driverId: DRIVER_A1,
        status: 'COMPLETED',
        date: new Date('2026-11-15T08:00:00.000Z'),
        dispatchedAt: null,
        reconciledAt: null,
        reconciledByUserId: null,
        reconciliationSummary: null,
        notes: 'Legacy pre-Sprint-21 plan',
      });
      return id;
    },
  };
}

async function createAndDispatchPlan(
  loadPlanDb: LoadPlanDb,
  companyId: string,
  deliveryIds: string[],
  truckId = TRUCK_A1,
  driverId = DRIVER_A1,
  date: Date = PLAN_DATE
): Promise<string> {
  const created = await createLoadPlan(
    loadPlanDb,
    companyId,
    { truckId, driverId, date, items: deliveryIds },
    ACTOR
  );
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error('Failed to create test plan');
  const planId = created.data.id;

  const ready = await updateLoadPlan(loadPlanDb, companyId, planId, { status: 'READY' }, ACTOR);
  assert.equal(ready.ok, true);
  const dispatched = await updateLoadPlan(loadPlanDb, companyId, planId, { status: 'DISPATCHED' }, ACTOR);
  assert.equal(dispatched.ok, true);
  return planId;
}

describe('Sprint 21 — Individual Delivery Execution Outcomes', () => {
  it('validates structured failure reasons, OTHER explanation length, and occurredAt bounds', () => {
    const missingReason = validateOutcomeInput({ outcome: 'FAILED_ATTEMPT' }, PLAN_DATE, FIXED_NOW);
    assert.equal(missingReason.ok, false);

    const missingOtherDetail = validateOutcomeInput(
      { outcome: 'RETURNED', reasonCode: 'OTHER', reasonDetail: 'No' },
      PLAN_DATE,
      FIXED_NOW
    );
    assert.equal(missingOtherDetail.ok, false);

    const validOther = validateOutcomeInput(
      { outcome: 'NOT_ATTEMPTED', reasonCode: 'OTHER', reasonDetail: 'Street closed by parade' },
      PLAN_DATE,
      FIXED_NOW
    );
    assert.equal(validOther.ok, true);

    const futureTs = validateOutcomeInput(
      { outcome: 'DELIVERED', occurredAt: new Date('2026-12-07T16:00:00.000Z') },
      PLAN_DATE,
      FIXED_NOW
    );
    assert.equal(futureTs.ok, false);

    const invalidOutcome = validateOutcomeInput({ outcome: 'BOGUS' }, PLAN_DATE, FIXED_NOW);
    assert.equal(invalidOutcome.ok, false);
  });

  it('records all four outcomes cleanly on DISPATCHED plans and rejects pre-dispatch / cross-tenant stops', async () => {
    const mock = createExecutionMockDb();

    const draft = await createLoadPlan(mock.loadPlanDb, COMPANY_A, {
      truckId: TRUCK_A1,
      driverId: DRIVER_A1,
      date: PLAN_DATE,
      items: [DEL_1],
    });
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const preDispatchAttempt = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_1,
      { outcome: 'DELIVERED' },
      ACTOR
    );
    assert.equal(preDispatchAttempt.ok, false);
    if (!preDispatchAttempt.ok) assert.equal(preDispatchAttempt.status, 400);

    await updateLoadPlan(mock.loadPlanDb, COMPANY_A, draft.data.id, {
      items: [DEL_1, DEL_2, DEL_3, DEL_4],
    });
    await updateLoadPlan(mock.loadPlanDb, COMPANY_A, draft.data.id, { status: 'READY' });
    await updateLoadPlan(mock.loadPlanDb, COMPANY_A, draft.data.id, { status: 'DISPATCHED' });

    const crossCompany = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_B,
      draft.data.id,
      DEL_1,
      { outcome: 'DELIVERED' },
      ACTOR
    );
    assert.equal(crossCompany.ok, false);
    if (!crossCompany.ok) assert.equal(crossCompany.status, 404);

    const crossDelivery = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_B,
      { outcome: 'DELIVERED' },
      ACTOR
    );
    assert.equal(crossDelivery.ok, false);
    if (!crossDelivery.ok) assert.equal(crossDelivery.status, 404);

    const r1 = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_1,
      { outcome: 'DELIVERED', notes: 'Signed at front bay' },
      ACTOR,
      { now: FIXED_NOW }
    );
    const r2 = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_2,
      {
        outcome: 'FAILED_ATTEMPT',
        reasonCode: 'RECIPIENT_UNAVAILABLE',
        notes: 'INTERNAL ONLY: Guard Joe refused entry without badge #442',
      },
      ACTOR,
      { now: FIXED_NOW }
    );
    const r3 = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_3,
      { outcome: 'RETURNED', reasonCode: 'DAMAGED_GOODS', notes: 'Wet outer boxes' },
      ACTOR,
      { now: FIXED_NOW }
    );
    const r4 = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      draft.data.id,
      DEL_4,
      { outcome: 'NOT_ATTEMPTED', reasonCode: 'INSUFFICIENT_TIME' },
      ACTOR,
      { now: FIXED_NOW }
    );

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r3.ok, true);
    assert.equal(r4.ok, true);

    const state = mock.getState();
    assert.equal(state.deliveries.find((d) => d.id === DEL_1)?.status, 'DELIVERED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_2)?.status, 'FAILED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_3)?.status, 'RETURNED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_4)?.status, 'FAILED');
    assert.equal(state.executionAttempts.length, 4);
  });

  it('handles idempotent duplicate submissions and pre-closure corrections with correctionHistory', async () => {
    const mock = createExecutionMockDb();
    const planId = await createAndDispatchPlan(mock.loadPlanDb, COMPANY_A, [DEL_1, DEL_2]);

    const first = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'BUSINESS_CLOSED', notes: 'Gate locked' },
      ACTOR,
      { now: FIXED_NOW }
    );
    assert.equal(first.ok, true);
    const attemptsBeforeReplay = mock.getState().executionAttempts.length;
    const eventsBeforeReplay = mock.getState().trackingEvents.length;

    const replay = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'BUSINESS_CLOSED', notes: 'Gate locked' },
      ACTOR,
      { now: FIXED_NOW }
    );
    assert.equal(replay.ok, true);
    if (replay.ok) assert.equal(replay.data.idempotent, true);
    assert.equal(mock.getState().executionAttempts.length, attemptsBeforeReplay);
    assert.equal(mock.getState().trackingEvents.length, eventsBeforeReplay);

    const corrected = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'DELIVERED', notes: 'Driver circled back and completed delivery' },
      ACTOR,
      { now: new Date('2026-12-07T15:00:00.000Z') }
    );
    assert.equal(corrected.ok, true);
    if (corrected.ok) {
      assert.equal(corrected.data.corrected, true);
      assert.equal(corrected.data.deliveryStatus, 'DELIVERED');
      const hist = corrected.data.attempt.correctionHistory as CorrectionHistoryEntry[];
      assert.equal(hist.length, 1);
      assert.equal(hist[0].previousOutcome, 'FAILED_ATTEMPT');
      assert.equal(hist[0].previousReasonCode, 'BUSINESS_CLOSED');
    }
    assert.equal(mock.getState().deliveries.find((d) => d.id === DEL_2)?.status, 'DELIVERED');
  });

  it('bulk-confirms only selected awaiting deliveries without overwriting unselected or failed stops', async () => {
    const mock = createExecutionMockDb();
    const planId = await createAndDispatchPlan(mock.loadPlanDb, COMPANY_A, [DEL_1, DEL_2, DEL_3]);

    await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'RECIPIENT_UNAVAILABLE' },
      ACTOR,
      { now: FIXED_NOW }
    );

    const bulk = await recordBulkDeliveredOutcomes(
      mock.db,
      COMPANY_A,
      planId,
      { deliveryIds: [DEL_1, DEL_2] },
      ACTOR,
      { now: FIXED_NOW }
    );
    assert.equal(bulk.ok, true);
    if (!bulk.ok) return;

    assert.deepEqual(bulk.data.updatedIds, [DEL_1]);
    assert.equal(bulk.data.skipped.length, 1);
    assert.equal(bulk.data.skipped[0].id, DEL_2);

    const state = mock.getState();
    assert.equal(state.deliveries.find((d) => d.id === DEL_1)?.status, 'DELIVERED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_2)?.status, 'FAILED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_3)?.status, 'IN_TRANSIT');
  });
});

describe('Sprint 21 — Load Reconciliation & Closure', () => {
  it('prevents closing with unresolved stops, closes mixed-outcome loads cleanly, and prevents duplicate closure', async () => {
    const mock = createExecutionMockDb();
    const planId = await createAndDispatchPlan(mock.loadPlanDb, COMPANY_A, [DEL_1, DEL_2, DEL_3]);

    await recordDeliveryExecutionOutcome(mock.db, COMPANY_A, planId, DEL_1, { outcome: 'DELIVERED' }, ACTOR, { now: FIXED_NOW });
    await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'FAILED_ATTEMPT', reasonCode: 'RECIPIENT_UNAVAILABLE' },
      ACTOR,
      { now: FIXED_NOW }
    );

    const blocked = await reconcileAndCloseLoadPlan(mock.db, COMPANY_A, planId, {}, ACTOR, { now: FIXED_NOW });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.status, 409);
      const unresolved = (blocked.details as { unresolvedDeliveries?: unknown[] } | undefined)?.unresolvedDeliveries;
      assert.equal(unresolved?.length, 1);
    }

    await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_3,
      { outcome: 'RETURNED', reasonCode: 'DELIVERY_REFUSED' },
      ACTOR,
      { now: FIXED_NOW }
    );

    const closed = await reconcileAndCloseLoadPlan(mock.db, COMPANY_A, planId, {}, ACTOR, { now: FIXED_NOW });
    assert.equal(closed.ok, true);
    if (!closed.ok) return;

    assert.equal(closed.data.summary.totalDispatched, 3);
    assert.equal(closed.data.summary.deliveredCount, 1);
    assert.equal(closed.data.summary.failedAttemptCount, 1);
    assert.equal(closed.data.summary.returnedCount, 1);
    assert.equal(closed.data.summary.awaitingOutcomeCount, 0);

    const state = mock.getState();
    assert.equal(state.plans.find((p) => p.id === planId)?.status, 'COMPLETED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_1)?.status, 'DELIVERED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_2)?.status, 'FAILED');
    assert.equal(state.deliveries.find((d) => d.id === DEL_3)?.status, 'RETURNED');
    assert.equal(state.trucks.find((t) => t.id === TRUCK_A1)?.status, 'AVAILABLE');
    assert.equal(state.drivers.find((d) => d.id === DRIVER_A1)?.status, 'AVAILABLE');
    assert.equal(state.planItems.filter((pi) => pi.loadPlanId === planId).length, 3);

    const duplicate = await reconcileAndCloseLoadPlan(mock.db, COMPANY_A, planId, {}, ACTOR, { now: FIXED_NOW });
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.equal(duplicate.status, 409);

    const lockedEdit = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      planId,
      DEL_2,
      { outcome: 'DELIVERED' },
      ACTOR,
      { now: FIXED_NOW }
    );
    assert.equal(lockedEdit.ok, false);
    if (!lockedEdit.ok) assert.equal(lockedEdit.status, 409);
  });

  it('computes reconciliation summary accurately for all-delivered loads', () => {
    const s = computeReconciliationSummary(
      [
        { deliveryId: DEL_1, customerName: 'A', status: 'DELIVERED' },
        { deliveryId: DEL_2, customerName: 'B', status: 'DELIVERED' },
        { deliveryId: DEL_3, customerName: 'C', status: 'CANCELLED' },
      ],
      [
        { deliveryId: DEL_1, outcome: 'DELIVERED' },
        { deliveryId: DEL_2, outcome: 'DELIVERED' },
      ]
    );
    assert.equal(s.totalDispatched, 2);
    assert.equal(s.cancelledCount, 1);
    assert.equal(s.allDelivered, true);
    assert.equal(s.canReconcile, true);
  });
});

describe('Sprint 21 — Exception Recovery, Re-planning & Tracking Privacy', () => {
  it('recovers failed & damaged/returned deliveries, enforces review guard, re-dispatches with Attempt #2, and preserves Attempt #1', async () => {
    const mock = createExecutionMockDb();
    const load1Id = await createAndDispatchPlan(mock.loadPlanDb, COMPANY_A, [DEL_1, DEL_2, DEL_3]);

    await recordDeliveryExecutionOutcome(mock.db, COMPANY_A, load1Id, DEL_1, { outcome: 'DELIVERED' }, ACTOR, { now: FIXED_NOW });
    await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      load1Id,
      DEL_2,
      {
        outcome: 'FAILED_ATTEMPT',
        reasonCode: 'RECIPIENT_UNAVAILABLE',
        notes: 'PRIVATE INTERNAL NOTE: Guard J. Doe was away',
      },
      ACTOR,
      { now: FIXED_NOW }
    );
    await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      load1Id,
      DEL_3,
      { outcome: 'RETURNED', reasonCode: 'DAMAGED_GOODS', notes: 'Crushed corner pallet' },
      ACTOR,
      { now: FIXED_NOW }
    );

    const blockedRecovery = await recoverDeliveryAfterFailure(
      mock.db,
      COMPANY_A,
      DEL_2,
      { action: 'reopen_for_replanning' },
      ACTOR
    );
    assert.equal(blockedRecovery.ok, false);
    if (!blockedRecovery.ok) assert.equal(blockedRecovery.status, 409);

    const closed = await reconcileAndCloseLoadPlan(mock.db, COMPANY_A, load1Id, {}, ACTOR, { now: FIXED_NOW });
    assert.equal(closed.ok, true);

    const trackingFailed = await resolvePublicTrackingByToken(mock.db, RAW_TOKEN, FIXED_NOW);
    assert.equal(trackingFailed.ok, true);
    if (trackingFailed.ok) {
      assert.equal(trackingFailed.data.tracking.status, 'FAILED');
      assert.equal(trackingFailed.data.tracking.deliveredAt, null);
      assert.equal(trackingFailed.data.tracking.estimatedDeliveryAt, null);
      const serialized = JSON.stringify(trackingFailed.data);
      assert.equal(serialized.includes('PRIVATE INTERNAL NOTE'), false);
      assert.equal(serialized.includes('RECIPIENT_UNAVAILABLE'), false);
      assert.equal(serialized.includes('dispatcher@example.com'), false);
    }

    const exBefore = deriveExceptions(
      {
        plans: [],
        pendingDeliveries: [],
        followUpDeliveries: [
          { id: DEL_2, customerName: 'Harbor Market', status: 'FAILED', updatedAt: FIXED_NOW },
          { id: DEL_3, customerName: 'Valley Pharma', status: 'RETURNED', updatedAt: FIXED_NOW },
        ],
      },
      FIXED_NOW
    );
    assert.equal(exBefore.some((e) => e.type === 'DELIVERY_FAILED_FOLLOWUP' && e.entity.id === DEL_2), true);
    assert.equal(exBefore.some((e) => e.type === 'DELIVERY_RETURNED_FOLLOWUP' && e.entity.id === DEL_3), true);

    const reopenDelivered = await recoverDeliveryAfterFailure(
      mock.db,
      COMPANY_A,
      DEL_1,
      { action: 'reopen_for_replanning' },
      ACTOR
    );
    assert.equal(reopenDelivered.ok, false);
    if (!reopenDelivered.ok) assert.equal(reopenDelivered.status, 409);

    const unackedReturn = await recoverDeliveryAfterFailure(
      mock.db,
      COMPANY_A,
      DEL_3,
      { action: 'reopen_for_replanning' },
      ACTOR
    );
    assert.equal(unackedReturn.ok, false);
    if (!unackedReturn.ok) assert.equal(unackedReturn.status, 409);

    const reopened2 = await recoverDeliveryAfterFailure(
      mock.db,
      COMPANY_A,
      DEL_2,
      { action: 'reopen_for_replanning', scheduledDate: NEXT_DAY_DATE },
      ACTOR
    );
    assert.equal(reopened2.ok, true);
    assert.equal(mock.getState().deliveries.find((d) => d.id === DEL_2)?.status, 'PENDING');

    const cancelled3 = await recoverDeliveryAfterFailure(
      mock.db,
      COMPANY_A,
      DEL_3,
      { action: 'cancel' },
      ACTOR
    );
    assert.equal(cancelled3.ok, true);
    assert.equal(mock.getState().deliveries.find((d) => d.id === DEL_3)?.status, 'CANCELLED');

    const load2Id = await createAndDispatchPlan(
      mock.loadPlanDb,
      COMPANY_A,
      [DEL_2],
      TRUCK_A2,
      DRIVER_A2,
      NEXT_DAY_DATE
    );

    const attempt2 = await recordDeliveryExecutionOutcome(
      mock.db,
      COMPANY_A,
      load2Id,
      DEL_2,
      { outcome: 'DELIVERED', notes: 'Delivered on Attempt #2' },
      ACTOR,
      { now: new Date('2026-12-08T12:00:00.000Z') }
    );
    assert.equal(attempt2.ok, true);
    if (attempt2.ok) assert.equal(attempt2.data.attempt.attemptNumber, 2);

    const closed2 = await reconcileAndCloseLoadPlan(
      mock.db,
      COMPANY_A,
      load2Id,
      {},
      ACTOR,
      { now: new Date('2026-12-08T13:00:00.000Z') }
    );
    assert.equal(closed2.ok, true);

    const del2Attempts = mock
      .getState()
      .executionAttempts.filter((a) => a.deliveryId === DEL_2)
      .sort((a, b) => a.attemptNumber - b.attemptNumber);
    assert.equal(del2Attempts.length, 2);
    assert.equal(del2Attempts[0].attemptNumber, 1);
    assert.equal(del2Attempts[0].outcome, 'FAILED_ATTEMPT');
    assert.equal(del2Attempts[0].reasonCode, 'RECIPIENT_UNAVAILABLE');
    assert.equal(del2Attempts[0].loadPlanId, load1Id);
    assert.equal(del2Attempts[1].attemptNumber, 2);
    assert.equal(del2Attempts[1].outcome, 'DELIVERED');
    assert.equal(del2Attempts[1].loadPlanId, load2Id);

    const trackingFinal = await resolvePublicTrackingByToken(
      mock.db,
      RAW_TOKEN,
      new Date('2026-12-08T13:05:00.000Z')
    );
    assert.equal(trackingFinal.ok, true);
    if (trackingFinal.ok) {
      assert.equal(trackingFinal.data.tracking.status, 'DELIVERED');
      assert.ok(trackingFinal.data.tracking.deliveredAt);
      const types = trackingFinal.data.milestones.map((m) => m.eventType);
      assert.ok(types.includes('DELIVERY_ATTEMPT_FAILED'));
      assert.ok(types.includes('DELIVERY_REOPENED'));
      assert.ok(types.includes('DELIVERED'));
      assert.equal(JSON.stringify(trackingFinal.data).includes('PRIVATE INTERNAL NOTE'), false);
    }
  });

  it('keeps legacy COMPLETED loads readable without inventing attempt history and maps RETURNED progress truthfully', () => {
    const mock = createExecutionMockDb();
    const legacyId = mock.seedLegacyCompletedPlan();
    const legacy = mock.getState().plans.find((p) => p.id === legacyId);
    assert.equal(legacy?.reconciledAt, null);
    assert.equal(mock.getState().executionAttempts.filter((a) => a.loadPlanId === legacyId).length, 0);

    const failedProgress = derivePublicProgress('FAILED');
    assert.equal(failedProgress.isDelivered, false);
    assert.equal(failedProgress.status, 'FAILED');
    assert.match(failedProgress.headline, /Further updates will follow/);

    const returnedProgress = derivePublicProgress('RETURNED');
    assert.equal(returnedProgress.isDelivered, false);
    assert.equal(returnedProgress.status, 'RETURNED');

    const elReturned = evaluateDeliveryRecoveryEligibility({
      status: 'RETURNED',
      isArchived: false,
      activePlanCount: 0,
      latestAttempt: { outcome: 'RETURNED', reasonCode: 'DELIVERY_REFUSED' },
    });
    assert.equal(elReturned.requiresReview, true);
  });
});
